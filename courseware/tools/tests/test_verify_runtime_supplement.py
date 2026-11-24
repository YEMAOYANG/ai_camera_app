"""Runtime review integration with synthetic pixels and a mocked model only."""
from copy import deepcopy
from hashlib import sha256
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
