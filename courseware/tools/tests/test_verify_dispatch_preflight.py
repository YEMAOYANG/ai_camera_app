from contextlib import redirect_stdout
from hashlib import sha256
from io import StringIO
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import Mock, patch

from courseware.tools import verify, verify_dispatch_preflight as guard


class GuardedVerifierTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.model, self.effort = 'gpt-6.1-terra', 'low'

    def write(self, path, value):
        path.write_text(json.dumps(value), encoding='utf-8')
        return path

    def pin(self, path):
        return {'path': str(path), 'sha256': sha256(path.read_bytes()).hexdigest()}

    def candidate(self, version, *, inserted=False, question='One plus one?'):
        home = self.root / version
        home.mkdir()
        media = home / 'media'
        media.mkdir()
        (media / 'picture.png').write_bytes(b'fixture picture bytes')
        slides = [{'id': 'opening', 'type': 'slide', 'title': 'Count',
                   'actions': [{'type': 'speech', 'id': 's1', 'text': 'Count.'}]}]
        if inserted:
            slides.append({'id': 'new-page', 'type': 'slide', 'title': 'Look',
                           'actions': [{'type': 'speech', 'id': 's2', 'text': 'Look.'}]})
        picture = {'kind': 'image', 'src': '/api/classroom-media/stage/media/picture.png',
                   'alt': 'Two objects'}
        quiz = {'id': 'quiz', 'type': 'quiz', 'title': 'Check', 'actions': [],
                'content': {'questions': [{'id': 'q1', 'question': question,
                    'options': [{'label': 'two', 'value': 'A'}, {'label': 'one', 'value': 'B'}],
                    'answer': ['A'], 'analysis': 'Two.', 'skill': 'addition', 'visual': picture}]}}
        body = {'stage': {'id': 'stage'}, 'scenes': [*slides, quiz]}
        notes = {'objectives': ['addition']}
        body_path, notes_path = self.write(home / 'body.json', body), self.write(home / 'notes.json', notes)
        requests = verify.build_requests(body, notes, media=media, teaching=True, strict_media=True,
                                         speech_context_version=3)
        plan_items = []
        for index, request in enumerate(requests, 1):
            attachment_pins = [self.pin(Path(path)) for path in request['images']]
            fingerprint = guard._fingerprint(request, [pin['sha256'] for pin in attachment_pins])
            plan_items.append({'index': index, 'kind': request['kind'], 'items': len(request['items']),
                               'requestSha256': fingerprint, 'attachments': attachment_pins})
        plan_path = self.write(home / 'plan.json', {
            'draftSha256': self.pin(body_path)['sha256'], 'notesSha256': self.pin(notes_path)['sha256'],
            'model': self.model, 'effort': self.effort, 'speechContextVersion': 3, 'requests': plan_items,
            'inputSha256': verify.evidence_input_hash(body, requests),
        })
        return {'home': home, 'media': media, 'journal': home / 'journal', 'body': body,
                'body_path': body_path, 'notes_path': notes_path, 'plan_path': plan_path, 'requests': requests}

    def config(self, candidate, *previous):
        return self.write(candidate['home'] / 'config.json', {
            'currentPlan': self.pin(candidate['plan_path']), 'journalDirectory': str(candidate['journal']),
            'priorJournals': [{'plan': self.pin(old['plan_path']), 'body': self.pin(old['body_path']),
                               'notes': self.pin(old['notes_path']), 'mediaDirectory': str(old['media']),
                               'journalDirectory': str(old['journal']),
                               'journalFiles': [self.pin(path) for path in old['journal'].glob('*.json')]}
                              for old in previous],
        })

    def response(self, prompt, schema, model, effort, images, *, attempts):
        self.assertEqual((model, effort, attempts), (self.model, self.effort, 1))
        fields = schema['properties']['verdicts']['items']['properties']
        if 'ok' in fields:
            ids = ['s1', 's2'] if '"id": "s2"' in prompt else ['s1']
            verdicts = [{'id': key, 'ok': True, 'issue': None} for key in ids]
        elif 'solved' in fields:
            verdicts = [{'id': 'q1', 'solved': 'A', 'skillMatchesObjectives': True,
                         'picturesMatch': True, 'issue': None}]
        elif 'analysisOk' in fields:
            verdicts = [{'id': 'q1', 'analysisOk': True, 'issue': None}]
        else:
            verdicts = [{'id': 'goal-1', 'verdict': 'taught', 'taughtAt': '1', 'issue': None}]
        return {'verdicts': verdicts}

    def process(self, candidate, config, runner):
        return guard.run_guarded(config, candidate['body_path'], candidate['notes_path'],
                                 candidate['body'], candidate['requests'], model=self.model,
                                 effort=self.effort, runner=runner)

    def create_versions(self):
        old, new = self.candidate('old'), self.candidate('new', inserted=True)
        self.process(old, self.config(old), self.response)
        return old, new

    def quiz_subset(self, candidate):
        plan = json.loads(candidate['plan_path'].read_text())
        paired = [(item, request) for item, request in zip(plan['requests'], candidate['requests'])
                  if request['kind'] in ('question_solve', 'question_analysis')]
        plan['requests'] = [{**item, 'fullPlanIndex': item['index'], 'index': index}
                            for index, (item, _) in enumerate(paired, 1)]
        quiz = candidate.copy()
        quiz['requests'] = [request for _, request in paired]
        plan['inputSha256'] = verify.evidence_input_hash(candidate['body'], quiz['requests'])
        quiz['plan_path'] = self.write(candidate['home'] / 'quiz-plan.json', plan)
        return quiz

    def quiz_prior_config(self, current, prior):
        path = self.config(current, prior)
        config = json.loads(path.read_text())
        config['priorJournals'][0]['requestScope'] = 'quiz'
        return self.write(path, config)

    def test_prior_plain_quiz_subset_only_replays_original_verdicts(self):
        old = self.quiz_subset(self.candidate('old'))
        new = self.candidate('new', inserted=True)
        self.process(old, self.config(old), self.response)
        original = {path.name: path.read_bytes() for path in old['journal'].glob('*.json')}
        runner = Mock(side_effect=self.response)
        self.process(new, self.quiz_prior_config(new, old), runner)
        self.assertEqual(runner.call_count, 2)
        for kind in ('question_solve', 'question_analysis'):
            response = json.loads(next(new['journal'].glob(f'*-{kind}-*.response.json')).read_text())
            self.assertEqual(response['dispatchStatus'], 'not_dispatched')
            self.assertEqual(response['rawResponse'],
                             json.loads(Path(response['origin']['path']).read_bytes())['rawResponse'])
        self.assertEqual(original, {path.name: path.read_bytes() for path in old['journal'].glob('*.json')})

    def test_prior_runtime_plan_replays_only_exact_settled_requests(self):
        for mode in ('settled', 'tampered_manifest', 'missing_intent', 'unknown'):
            with self.subTest(mode=mode):
                old = self.candidate(mode + '-old')
                current = self.candidate(mode + '-current', question='What is one plus one?')
                self.process(old, self.config(old), self.response)
                speech = next(old['journal'].glob('*-speech-*.intent.json'))
                response = speech.with_name(speech.name.replace('.intent.', '.response.'))
                if mode == 'unknown':
                    response.unlink()
                if mode == 'missing_intent':
                    response.unlink()
                    speech.unlink()
                config_path = self.config(current, old)
                config = json.loads(config_path.read_text())
                manifest = self.write(old['home'] / 'manifest.json', {'fixture': 'prior runtime'})
                config['priorJournals'][0]['runtimeSupplement'] = self.pin(manifest)
                self.write(config_path, config)
                if mode == 'tampered_manifest':
                    self.write(manifest, {'fixture': 'substituted'})
                runner = Mock(side_effect=self.response)
                with patch('courseware.tools.verify_runtime_supplement.load_bundle', return_value=None) as load:
                    if mode == 'settled':
                        self.process(current, config_path, runner)
                        load.assert_called_once_with(manifest, old['body'], {'objectives': ['addition']})
                        replay = json.loads(next(current['journal'].glob('*-speech-*.response.json')).read_text())
                        self.assertEqual(replay['dispatchStatus'], 'not_dispatched')
                        self.assertEqual(replay['origin'], self.pin(response))
                        self.assertGreater(runner.call_count, 0)
                        self.assertLess(runner.call_count, len(current['requests']))
                    else:
                        with self.assertRaises(ValueError):
                            self.process(current, config_path, runner)
                        runner.assert_not_called()
                        self.assertFalse(current['journal'].exists())
                        if mode == 'tampered_manifest':
                            load.assert_not_called()

    def test_prior_plain_quiz_subset_fails_closed(self):
        for mode in ('changed_image', 'changed_body', 'missing', 'unknown', 'order'):
            with self.subTest(mode=mode):
                old = self.quiz_subset(self.candidate(mode + '-old'))
                new = self.candidate(mode + '-new', inserted=True)
                self.process(old, self.config(old), self.response)
                source = next(old['journal'].glob('*.response.json'))
                if mode == 'changed_image':
                    (old['media'] / 'picture.png').write_bytes(b'different')
                if mode == 'changed_body':
                    self.write(old['body_path'], {**old['body'], 'extra': True})
                if mode in ('missing', 'unknown'):
                    record = json.loads(source.read_text())
                    source.unlink()
                    if mode == 'unknown':
                        self.write(source.with_name(source.name.replace('.response', '.unknown')),
                                   {'requestSha256': record['requestSha256']})
                if mode == 'order':
                    plan = json.loads(old['plan_path'].read_text())
                    plan['requests'].reverse()
                    self.write(old['plan_path'], plan)
                runner = Mock()
                with self.assertRaises(ValueError):
                    self.process(new, self.quiz_prior_config(new, old), runner)
                runner.assert_not_called()

    def first_quiz_cli_plan(self, candidate):
        args = ['verify', '--body', str(candidate['body_path']), '--notes', str(candidate['notes_path']),
                '--media', str(candidate['media'])]
        stdout = StringIO()
        with patch.object(sys, 'argv', [*args, '--emit-quiz-journal-plan']), redirect_stdout(stdout):
            with patch.object(verify, 'default_runner') as runner:
                self.assertEqual(verify.main(), 0)
            runner.assert_not_called()
        plan = json.loads(stdout.getvalue())
        self.assertEqual([r['fullPlanIndex'] for r in plan['requests']], [2, 3])
        self.assertEqual(plan['fullInputSha256'], verify.evidence_input_hash(candidate['body'], candidate['requests']))
        partition = dict(candidate, plan_path=self.write(candidate['home'] / 'cli-quiz-plan.json', plan))
        return partition, args

    def test_first_quiz_cli_journals_then_stock_complete_review_reuses(self):
        early, args = self.first_quiz_cli_plan(self.candidate('first'))
        config = self.config(early)
        with patch.object(sys, 'argv', [*args, '--quiz-journal-only', '--dispatch-journal-config', str(config)]):
            with patch.object(verify, 'default_runner', side_effect=self.response) as runner:
                self.assertEqual(verify.main(), 0)
            self.assertEqual(runner.call_count, 2)
        self.assertFalse(list(early['home'].glob('*evidence*.json')))
        self.assertFalse(list(early['home'].glob('*receipt*.json')))
        final = self.candidate('full', inserted=True)
        out, evidence = final['home'] / 'receipt.json', final['home'] / 'evidence.json'
        config = self.quiz_prior_config(final, early)
        args = ['verify', '--body', str(final['body_path']), '--notes', str(final['notes_path']),
                '--media', str(final['media']), '--out', str(out), '--save-evidence', str(evidence),
                '--dispatch-journal-config', str(config)]
        with patch.object(sys, 'argv', args), patch.object(verify, 'default_runner', side_effect=self.response) as runner:
            self.assertEqual(verify.main(), 0)
        self.assertEqual(runner.call_count, 2)
        result = json.loads(out.read_text())
        replayed = verify.verification_from_evidence(final['body'], {'objectives': ['addition']}, final['requests'],
                    {'q1': ['A']}, json.loads(evidence.read_text()), model=self.model, effort=self.effort)
        self.assertEqual(replayed['disagreements'], result['disagreements'])
        self.assertEqual(result['questionsChecked'], 1)

    def test_first_quiz_cli_and_final_fail_closed(self):
        for mode in ('early-image', 'early-notes', 'unpaired', 'final-quiz'):
            with self.subTest(mode=mode):
                early, args = self.first_quiz_cli_plan(self.candidate(mode + '-early'))
                config = self.config(early)
                def dispatch():
                    return guard.run_guarded_quiz(config, early['body_path'], early['notes_path'], early['body'],
                        early['requests'], model=self.model, effort=self.effort, runner=runner)
                runner = Mock(side_effect=self.response)
                if mode.startswith('early'):
                    if mode.endswith('image'):
                        (early['media'] / 'picture.png').write_bytes(b'changed bytes')
                    else:
                        self.write(early['notes_path'], {'objectives': ['other']})
                    with self.assertRaisesRegex(ValueError, 'does not match all current'):
                        dispatch()
                    runner.assert_not_called()
                    continue
                self.assertEqual(dispatch(), 2)
                if mode == 'unpaired':
                    next(early['journal'].glob('*.response.json')).unlink()
                current = self.candidate(mode + '-final', question='Two plus two?' if mode == 'final-quiz' else 'One plus one?')
                runner.reset_mock()
                with self.assertRaises(ValueError):
                    self.process(current, self.quiz_prior_config(current, early), runner)
                runner.assert_not_called()

    def partial_quiz_fixture(self):
        early, _ = self.first_quiz_cli_plan(self.candidate('early'))
        guard.run_guarded_quiz(self.config(early), early['body_path'], early['notes_path'],
                               early['body'], early['requests'], model=self.model,
                               effort=self.effort, runner=self.response)
        new = self.candidate('new')
        notes = json.loads(new['notes_path'].read_text())
        new['body']['scenes'][-1]['content']['questions'][0]['analysis'] = 'One more than one is two.'
        self.write(new['body_path'], new['body'])
        new['requests'] = verify.build_requests(new['body'], notes, media=new['media'],
                                               teaching=True, strict_media=True, speech_context_version=3)
        plan = json.loads(new['plan_path'].read_text())
        plan['draftSha256'] = self.pin(new['body_path'])['sha256']
        plan['inputSha256'] = verify.evidence_input_hash(new['body'], new['requests'])
        for item, request in zip(plan['requests'], new['requests'], strict=True):
            item['requestSha256'] = guard._fingerprint(request, [x['sha256'] for x in item['attachments']])
        self.write(new['plan_path'], plan)
        expected = next(item['requestSha256'] for item in plan['requests'] if item['kind'] == 'question_solve')
        return early, new, expected

    def test_opt_in_replays_only_named_exact_settled_quiz_fingerprints(self):
        early, new, expected = self.partial_quiz_fixture()
        config = self.quiz_prior_config(new, early)
        runner = Mock(side_effect=self.response)
        with self.assertRaisesRegex(ValueError, 'Prior quiz requests differ'):
            self.process(new, config, runner)
        runner.assert_not_called()
        self.write(config, {**json.loads(config.read_text()), 'partialQuizReplay': [expected]})
        self.process(new, config, runner)
        self.assertEqual(runner.call_count, 3)
        solve = json.loads(next(new['journal'].glob('*-question_solve-*.response.json')).read_text())
        analysis = json.loads(next(new['journal'].glob('*-question_analysis-*.intent.json')).read_text())
        self.assertEqual(solve['dispatchStatus'], 'not_dispatched')
        self.assertEqual(solve['origin'], self.pin(next(early['journal'].glob('*-question_solve-*.response.json'))))
        self.assertIn('requestedAt', analysis)
        self.assertNotIn('origin', analysis)

    def test_opt_in_rejects_incorrect_overlap_and_unsettled_prior_before_any_send(self):
        early, new, expected = self.partial_quiz_fixture()
        config = self.quiz_prior_config(new, early)
        runner = Mock()
        self.write(config, {**json.loads(config.read_text()), 'partialQuizReplay': ['0' * 64]})
        with self.assertRaisesRegex(ValueError, 'exact settled overlap'):
            self.process(new, config, runner)
        response = next(early['journal'].glob('*-question_analysis-*.response.json'))
        old = json.loads(response.read_text())
        response.unlink()
        self.write(response.with_name(response.name.replace('.response', '.unknown')),
                   {'requestSha256': old['requestSha256']})
        config = self.quiz_prior_config(new, early)
        self.write(config, {**json.loads(config.read_text()), 'partialQuizReplay': [expected]})
        with self.assertRaisesRegex(ValueError, 'must settle every original quiz request'):
            self.process(new, config, runner)
        runner.assert_not_called()
        self.assertFalse(new['journal'].exists())

    def test_cli_reuses_exact_quiz_after_scene_insertion(self):
        old, new = self.create_versions()
        config = self.config(new, old)
        args = ['verify', '--body', str(new['body_path']), '--notes', str(new['notes_path']),
                '--media', str(new['media']), '--model', self.model, '--effort', self.effort,
                '--out', str(new['home'] / 'receipt.json'),
                '--save-evidence', str(new['home'] / 'evidence.json'),
                '--dispatch-journal-config', str(config)]
        with patch.object(sys, 'argv', args), patch.object(verify, 'default_runner', side_effect=self.response) as runner:
            self.assertEqual(verify.main(), 0)
            self.assertEqual(runner.call_count, 2)
        for kind in ('question_solve', 'question_analysis'):
            response = next(new['journal'].glob(f'*-{kind}-*.response.json'))
            record = json.loads(response.read_text())
            self.assertEqual(record['dispatchStatus'], 'not_dispatched')
            original = Path(record['origin']['path'])
            self.assertEqual(record['origin'], self.pin(original))
        receipt = json.loads((new['home'] / 'receipt.json').read_text())
        self.assertEqual((receipt['speechChecked'], receipt['questionsChecked']), (2, 1))

    def test_prior_unknown_rejects_whole_plan_before_next_provider_call(self):
        old, new = self.candidate('old'), self.candidate('new', inserted=True)
        def fail_on_quiz(prompt, schema, model, effort, images, *, attempts):
            if 'solved' in schema['properties']['verdicts']['items']['properties']:
                raise RuntimeError('provider outcome unconfirmed')
            return self.response(prompt, schema, model, effort, images, attempts=attempts)
        with self.assertRaisesRegex(RuntimeError, 'outcome unconfirmed'):
            self.process(old, self.config(old), fail_on_quiz)
        self.assertEqual(len(list(old['journal'].glob('*.unknown.json'))), 1)
        runner = Mock()
        with self.assertRaisesRegex(ValueError, 'outcome unknown, no resend'):
            self.process(new, self.config(new, old), runner)
        runner.assert_not_called()

    def test_changed_prior_attachment_fails_before_dispatch(self):
        old, new = self.create_versions()
        (old['media'] / 'picture.png').write_bytes(b'changed picture bytes')
        runner = Mock()
        with self.assertRaisesRegex(ValueError, 'plan does not match'):
            self.process(new, self.config(new, old), runner)
        runner.assert_not_called()

    def test_invalid_settled_verdict_and_unmatched_file_fail_closed(self):
        for problem in ('invalid verdict', 'unmatched file', 'different model'):
            with self.subTest(problem=problem):
                old = self.candidate(problem + ' old')
                new = self.candidate(problem + ' new', inserted=True)
                self.process(old, self.config(old), self.response)
                if problem == 'unmatched file':
                    self.write(old['journal'] / 'unknown-batch.response.json', {})
                else:
                    response = next(old['journal'].glob('*-question_solve-*.response.json'))
                    saved = json.loads(response.read_text())
                    if problem == 'different model':
                        saved['model'] = 'another-model'
                    else:
                        saved['rawResponse']['verdicts'][0]['solved'] = 'neither option'
                    self.write(response, saved)
                runner = Mock()
                with self.assertRaises(ValueError):
                    self.process(new, self.config(new, old), runner)
                runner.assert_not_called()


if __name__ == '__main__':
    unittest.main()
