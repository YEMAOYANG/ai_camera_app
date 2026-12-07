"""Runtime review integration with synthetic pixels and a mocked model only."""
from copy import deepcopy
from contextlib import redirect_stderr, redirect_stdout
from hashlib import sha256
from io import StringIO
import json
import shutil
import unittest
from unittest.mock import patch

from courseware.tools import package, verify, verify_delta
from courseware.tools import verify_runtime_supplement as runtime
from courseware.tools.tests import test_verify_runtime_supplement_review as review_fixture


class RuntimeReviewIntegrationTests(unittest.TestCase):
    def setUp(self):
        self.fixtures = review_fixture.RuntimeArtifactBoundaryReviewTests()
        self.fixtures.setUp()
        self.addCleanup(self.fixtures.doCleanups)
        self.fixture = self.fixtures.fixture()
        self.supplement = runtime.install(self.fixtures.bundle(self.fixture), self.fixture['work'])

    def baseline(self, supplement=None):
        f = self.fixture
        requests = verify.build_requests(f['body'], f['notes'], media=f['work'] / 'media', teaching=True,
                                         speech_context_version=3, runtime_supplement=supplement)
        verdicts = []
        for request in requests:
            for item in request['items']:
                row = {'id': item['id'], 'issue': None}
                if request['kind'] == 'speech':
                    row['ok'] = True
                elif request['kind'] == 'teaching':
                    row.update(verdict='taught', taughtAt='1')
                elif request['kind'] == 'question_solve':
                    answers = {q['id']: q['answer'][0] for s in f['body']['scenes'] if s['type'] == 'quiz'
                               for q in s['content']['questions']}
                    row.update(solved=answers[item['id']], skillMatchesObjectives=True, picturesMatch=True)
                else:
                    row['analysisOk'] = True
                verdicts.append(row)
        evidence = {'schemaVersion': verify.EVIDENCE_SCHEMA, 'speechContextVersion': 3,
                    'inputSha256': verify.evidence_input_hash(f['body'], requests),
                    'notesSha256': verify.body_hash(f['notes']), 'reviewedBodySha256': verify.body_hash(f['body']),
                    'model': verify.VERIFIER_MODEL, 'effort': verify.VERIFIER_EFFORT,
                    'ranAt': '2026-11-21T00:00:00+00:00', 'verdicts': verdicts}
        if supplement is not None:
            evidence['runtimeSupplement'] = supplement.evidence_record()
        return evidence

    def plan(self):
        f = self.fixture
        raw = json.dumps(self.baseline(), ensure_ascii=False).encode()
        return verify_delta.plan_review(body=f['body'], notes=f['notes'], media=f['work'] / 'media',
            prior_body=f['body'], prior_notes=f['notes'], prior_media=f['work'] / 'media',
            prior_evidence=raw, prior_evidence_sha256=sha256(raw).hexdigest(),
            speech_context_version=3, delta_request_policy_version=2, runtime_supplement=self.supplement)

    def test_delta_subsets_only_selected_speech_and_can_still_fail(self):
        plan = self.plan()
        self.assertEqual([(r['kind'], [i['id'] for i in r['items']]) for r in plan.requests],
                         [('speech', ['intro-1'])])
        self.assertIn('authored_not_observed', plan.requests[0]['prompt'])
        self.assertEqual(plan.requests[0]['runtimeSupplementVersion'], 1)
        with patch.object(verify, 'run_requests', return_value=[{'id': 'intro-1', 'ok': False,
                           'issue': 'The extra image is still insufficient.'}]) as runner:
            receipt, evidence = verify_delta.run_review(plan)
        runner.assert_called_once()
        self.assertEqual(receipt['disagreements'][0]['id'], 'intro-1')
        self.assertEqual(evidence['runtimeSupplement'], self.supplement.evidence_record())
        self.assertEqual(verify_delta.replay(plan.body, plan.notes, plan.media, evidence), receipt)

    def quiz_journal_case(self):
        f = self.fixture
        baseline = self.baseline()
        for row in baseline['verdicts']:
            if row['id'] == 'q1':
                row['issue'] = 'Prior review did not resolve this item.'
                if 'solved' in row:
                    row['picturesMatch'] = False
                if 'analysisOk' in row:
                    row['analysisOk'] = False
        root = self.fixtures.root
        prior = root / 'prior-review.json'
        prior.write_text(json.dumps(baseline))
        args = ['--body', str(f['body_path']), '--notes', str(f['notes_path']),
                '--media', str(f['work'] / 'media'), '--prior-body', str(f['body_path']),
                '--prior-media', str(f['work'] / 'media'), '--prior-evidence', str(prior),
                '--prior-evidence-sha256', sha256(prior.read_bytes()).hexdigest()]

        def configure(scope, more, prior_quiz=None):
            output = StringIO()
            with redirect_stdout(output):
                self.assertEqual(verify_delta.main(['plan', *args, *more, '--emit-journal-plan', scope]), 0)
            manifest = json.loads(output.getvalue())
            plan_path = root / (scope + '-manifest.json')
            plan_path.write_text(json.dumps(manifest))
            journal = root / (scope + '-journal')
            config = {'currentPlan': self.journal_pin(plan_path), 'journalDirectory': str(journal),
                      'priorJournals': []}
            if prior_quiz is not None:
                config['priorQuizJournal'] = prior_quiz
            config_path = root / (scope + '-config.json')
            config_path.write_text(json.dumps(config))
            command = [*args, *more, '--dispatch-journal-config', str(config_path),
                       '--expected-input-sha256', manifest['inputSha256']]
            return manifest, plan_path, journal, command

        return root, configure

    @staticmethod
    def journal_pin(path):
        return {'path': str(path), 'sha256': sha256(path.read_bytes()).hexdigest()}

    def test_exact_quiz_journal_is_reused_by_final_stock_runtime_delta(self):
        root, configure = self.quiz_journal_case()
        verdicts = self.baseline()['verdicts']

        def records(prompt, schema, model, effort, images, *, attempts):
            self.assertEqual(attempts, 1)
            fields = schema['properties']['verdicts']['items']['properties']
            key, name = next((key, name) for key, name in
                             [('ok', 'intro-1'), ('solved', 'q1'), ('analysisOk', 'q1')] if key in fields)
            return {'verdicts': [row for row in verdicts if row['id'] == name and key in row]}

        f = self.fixture
        earlier_body = deepcopy(f['body'])
        earlier_body['scenes'][0]['actions'][0]['text'] += ' Earlier narration.'
        earlier = root / 'earlier-body.json'
        earlier.write_text(json.dumps(earlier_body))
        early, early_path, journal, command = configure('quiz', ['--body', str(earlier)])
        with patch.object(verify, 'default_runner', side_effect=records) as runner, redirect_stdout(StringIO()):
            self.assertEqual(verify_delta.main(['quiz-journal', *command]), 0)
        self.assertEqual(runner.call_count, 2)
        prior_quiz = {'plan': self.journal_pin(early_path), 'journalDirectory': str(journal),
                      'journalFiles': [self.journal_pin(path) for path in sorted(journal.glob('*.json'))],
                      'origin': {'body': self.journal_pin(earlier), 'notes': self.journal_pin(f['notes_path']),
                                 'mediaDirectory': str(f['work'] / 'media')}}
        final, _, final_journal, command = configure(
            'final', ['--runtime-supplement', str(self.supplement.root)], prior_quiz)
        self.assertNotEqual(early['inputSha256'], final['inputSha256'])
        self.assertNotEqual(early['draftSha256'], final['draftSha256'])
        self.assertEqual(early['requests'], [row for row in final['requests'] if row['kind'].startswith('question')])
        receipt_path, evidence_path = root / 'receipt.json', root / 'new-evidence.json'
        with patch.object(verify, 'default_runner', side_effect=records) as runner, redirect_stdout(StringIO()):
            self.assertEqual(verify_delta.main(['run', *command, '--out', str(receipt_path),
                                               '--save-evidence', str(evidence_path)]), 0)
        runner.assert_called_once()
        reused = list(final_journal.glob('*-question_*.response.json'))
        self.assertEqual(len(reused), 2)
        for path in reused:
            self.assertEqual(json.loads(path.read_bytes())['dispatchStatus'], 'not_dispatched')
        evidence = json.loads(evidence_path.read_bytes())
        self.assertEqual(verify_delta.replay(f['body'], f['notes'], f['work'] / 'media', evidence),
                         json.loads(receipt_path.read_bytes()))

    def test_unsettled_or_unpinned_quiz_journal_blocks_final_delta_before_dispatch(self):
        root, configure = self.quiz_journal_case()
        early, early_path, journal, command = configure('quiz', [])
        first = next(row for row in self.baseline()['verdicts'] if row['id'] == 'q1' and 'solved' in row)
        with patch.object(verify, 'default_runner',
                          side_effect=[{'verdicts': [first]}, RuntimeError('unknown provider outcome')]) as runner:
            with redirect_stderr(StringIO()), self.assertRaises(SystemExit):
                verify_delta.main(['quiz-journal', *command])
        self.assertEqual(runner.call_count, 2)
        files = [self.journal_pin(path) for path in sorted(journal.glob('*.json'))]
        for name, pins, expected in [('unsettled', files, 'outcome unknown, no resend'),
                                     ('unpinned', files[:-1], 'inventory is incomplete'),
                                     ('wrong-origin', files, 'does not match the original stock delta'),
                                     ('changed', files, 'does not match the original stock delta')]:
            with self.subTest(name=name):
                if name == 'changed':
                    early['requests'][0]['requestSha256'] = '0' * 64
                    early_path.write_text(json.dumps(early))
                prior_quiz = {'plan': self.journal_pin(early_path), 'journalDirectory': str(journal),
                              'journalFiles': pins}
                if name == 'wrong-origin':
                    f = self.fixture
                    body = deepcopy(f['body'])
                    body['scenes'][0]['actions'][0]['text'] += ' Wrong earlier body.'
                    wrong = root / 'wrong-origin.json'
                    wrong.write_text(json.dumps(body))
                    prior_quiz['origin'] = {'body': self.journal_pin(wrong), 'notes': self.journal_pin(f['notes_path']),
                                            'mediaDirectory': str(f['work'] / 'media')}
                _, _, _, command = configure('final', ['--runtime-supplement', str(self.supplement.root)], prior_quiz)
                errors = StringIO()
                with patch.object(verify, 'default_runner') as runner, redirect_stderr(errors):
                    with self.assertRaises(SystemExit):
                        verify_delta.main(['run', *command, '--out', str(root / (name + '-receipt.json')),
                                           '--save-evidence', str(root / (name + '-evidence.json'))])
                runner.assert_not_called()
                self.assertIn(expected, errors.getvalue())

    def test_packaged_delta_replays_after_all_origins_are_deleted(self):
        plan = self.plan()
        with patch.object(verify, 'run_requests', return_value=[{'id': 'intro-1', 'ok': True, 'issue': None}]):
            receipt, evidence = verify_delta.run_review(plan)
        f, work = self.fixture, self.fixture['work']
        source = self.fixtures.root / 'package-source'
        source.mkdir()
        (source / 'official-notes.json').write_bytes(runtime.canonical(f['notes']))
        (source / 'brief.json').write_text(json.dumps({'goals': ['count']}))
        for name, value in {'body.json': f['body'], 'roster.json': {}, 'audit-receipt.json': {},
                            'play-receipt.json': {}, 'verification.json': receipt,
                            package.VERIFICATION_EVIDENCE: evidence}.items():
            (work / name).write_text(json.dumps(value, ensure_ascii=False))
        out = self.fixtures.root / 'package'
        with patch.object(package.check, 'check_classroom', return_value=[]):
            package.package_lesson(source, work, out, edition_id='e', revision_id='r', node_id='n',
                                   teacher_code='teacher', author_models=['original-author-model'])
        moved = self.fixtures.root / 'moved'
        shutil.move(out, moved)
        shutil.rmtree(f['origin'])
        rebuilt = verify_delta.replay(f['body'], f['notes'], moved / 'media', evidence)
        self.assertEqual(rebuilt, receipt)
        package._check_verification_evidence(moved, f['body'], f['notes'], receipt)
        loaded = runtime.from_evidence(evidence, moved / 'media', f['body'], f['notes'])
        original_receipt = runtime._read_ref(loaded.root, loaded.manifest['inputs']['receipt'])
        self.assertEqual(json.loads(original_receipt), f['receipt'])

    def test_prior_runtime_evidence_uses_virtual_content_hashes(self):
        plan = self.plan()
        with patch.object(verify, 'run_requests', return_value=[{'id': 'intro-1', 'ok': False, 'issue': 'Unclear.'}]):
            _, prior = verify_delta.run_review(plan)
        raw = json.dumps(prior, ensure_ascii=False).encode()
        f = self.fixture
        next_plan = verify_delta.plan_review(body=f['body'], notes=f['notes'], media=plan.media,
            prior_body=f['body'], prior_notes=f['notes'], prior_media=plan.media,
            prior_evidence=raw, prior_evidence_sha256=sha256(raw).hexdigest(),
            speech_context_version=3, prior_evidence_policy_version=2,
            delta_request_policy_version=2, runtime_supplement=self.supplement)
        self.assertEqual([i['id'] for r in next_plan.requests for i in r['items']], ['intro-1'])
        with patch.object(verify, 'run_requests', return_value=[{'id': 'intro-1', 'ok': False, 'issue': 'Still unclear.'}]):
            receipt, evidence = verify_delta.run_review(next_plan)
        self.assertEqual(verify_delta.replay(f['body'], f['notes'], plan.media, evidence), receipt)

    def test_evidence_replay_rejects_a_symlinked_package_parent(self):
        f = self.fixture
        alias = self.fixtures.root / 'linked-work'
        alias.symlink_to(f['work'], target_is_directory=True)
        evidence = {'runtimeSupplement': self.supplement.evidence_record()}
        with self.assertRaises(ValueError):
            runtime.from_evidence(evidence, alias / 'media', f['body'], f['notes'])

    def test_replay_normalizes_only_existing_audio_fields(self):
        plan = self.plan()
        with patch.object(verify, 'run_requests', return_value=[{'id': 'intro-1', 'ok': True, 'issue': None}]):
            _, evidence = verify_delta.run_review(plan)
        voiced = deepcopy(plan.body)
        voiced['scenes'][0]['actions'][0].update(audioId='recorded', audioUrl='/audio/recorded.mp3')
        self.assertEqual(verify_delta.replay(voiced, plan.notes, plan.media, evidence)['disagreements'], [])
        voiced['scenes'][0]['actions'][0]['text'] += ' changed meaning'
        with self.assertRaises(ValueError):
            verify_delta.replay(voiced, plan.notes, plan.media, evidence)

    def test_direct_evidence_replays_and_packages_original_runtime_bytes(self):
        f = self.fixture
        evidence = self.baseline(self.supplement)
        requests = verify.build_requests(f['body'], f['notes'], media=f['work'] / 'media',
            teaching=True, speech_context_version=3, runtime_supplement=self.supplement)
        answers = {q['id']: q['answer'] for s in f['body']['scenes'] if s['type'] == 'quiz'
                   for q in s['content']['questions']}
        receipt = verify.verification_from_evidence(f['body'], f['notes'], requests, answers, evidence,
                                                    model=verify.VERIFIER_MODEL, effort=verify.VERIFIER_EFFORT)
        (f['work'] / package.VERIFICATION_EVIDENCE).write_text(json.dumps(evidence, ensure_ascii=False))
        package._check_verification_evidence(f['work'], f['body'], f['notes'], receipt)
        direct = deepcopy(receipt)
        direct.pop('reusedEvidence')
        package._check_verification_evidence(f['work'], f['body'], f['notes'], direct)
        forged = deepcopy(evidence)
        forged['runtimeSupplement']['manifest']['modelCaptures']['scene-intro:initial']['execution'] = 'trusted-operator'
        (f['work'] / package.VERIFICATION_EVIDENCE).write_text(json.dumps(forged, ensure_ascii=False))
        with self.assertRaises(ValueError):
            runtime.from_evidence(forged, f['work'] / 'media', f['body'], f['notes'])

    def test_legacy_direct_review_ignores_its_unused_unreadable_sidecar(self):
        f, work = self.fixture, self.fixture['work']
        evidence = self.baseline()
        requests = self.fixtures.requests(f)
        answers = {q['id']: q['answer'] for s in f['body']['scenes'] if s['type'] == 'quiz'
                   for q in s['content']['questions']}
        receipt = verify.build_receipt(f['body'], f['notes'], requests, evidence['verdicts'], answers,
            model=verify.VERIFIER_MODEL, effort=verify.VERIFIER_EFFORT, ran_at=evidence['ranAt'])
        source = self.fixtures.root / 'legacy-package-source'
        source.mkdir()
        (source / 'official-notes.json').write_text(json.dumps(f['notes']))
        (source / 'brief.json').write_text(json.dumps({'goals': ['count']}))
        for name, value in {'body.json': f['body'], 'roster.json': {}, 'audit-receipt.json': {},
                            'play-receipt.json': {}, 'verification.json': receipt}.items():
            (work / name).write_text(json.dumps(value))
        (work / package.VERIFICATION_EVIDENCE).write_text('not json; never referenced')
        out = self.fixtures.root / 'legacy-package'
        with patch.object(package.check, 'check_classroom', return_value=[]):
            package.package_lesson(source, work, out, edition_id='e', revision_id='r', node_id='n',
                                   teacher_code='teacher', author_models=['original-author-model'])
        self.assertFalse((out / package.VERIFICATION_EVIDENCE).exists())
        self.assertFalse((out / 'runtime-supplements').exists())

    def test_trusted_setup_binds_the_exact_authored_handoff_and_runtime(self):
        state = {'demo': False, 'level': 1, 'pause': False}
        draft = {'scenes': [{'id': 'game', 'type': 'interactive', 'actions': [
            {'id': 'handoff', 'type': 'widget_setState', 'state': state}]}]}
        step = {'input': 'left', 'holdMs': 90, 'settleMs': 330}
        plan = {'schemaVersion': 'mira.courseware.prevoice-native-interaction-plan.v1', 'scenes': [
            {'sceneId': 'game', 'steps': [step], 'captures': [
                {'phase': 'player-initial', 'afterStep': 0}, {'phase': 'player-result', 'afterStep': 1}]}]}
        report = {'schemaVersion': runtime.ACTION_SCHEMA,
                  'interactionPlan': plan, 'interactionPlanUnchanged': True,
                  'interactionPlanBinding': {'canonicalSha256': runtime.digest(runtime.canonical(plan))},
                  'runtimeFingerprint': {'buildId': 'actual-test-build', 'healthSha256': '1' * 64},
                  'observations': [{'sceneId': 'game', 'captures': [
                      {'phase': 'player-initial', 'trustedInputs': []},
                      {'phase': 'player-result', 'trustedInputs': [step]}], 'setup': {'authoredHandoff': {
                      'actionId': 'handoff', 'stateSha256': runtime.digest(runtime.canonical(state))}}}]}
        runtime._setup_bindings(report, draft)
        report['observations'][0]['setup']['authoredHandoff']['actionId'] = 'invented-reset'
        with self.assertRaises(ValueError):
            runtime._setup_bindings(report, draft)
        report['observations'][0]['setup']['authoredHandoff']['actionId'] = 'handoff'
        report['runtimeFingerprint'].pop('healthSha256')
        with self.assertRaises(ValueError):
            runtime._setup_bindings(report, draft)


if __name__ == '__main__':
    unittest.main()
