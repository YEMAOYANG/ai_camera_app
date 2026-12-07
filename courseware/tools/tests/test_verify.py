import copy
from contextlib import redirect_stderr
import io
import json
import os
from pathlib import Path
import subprocess
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

from courseware.tools import check, verify


class VerifyTests(unittest.TestCase):
    def setUp(self):
        self.body = {'scenes': [
            {'type': 'slide', 'actions': [{'type': 'speech', 'id': 's1', 'text': 'Count.'},
                                         {'type': 'speech', 'id': 's2', 'text': 'Look.'}]},
            {'type': 'quiz', 'actions': [], 'content': {'questions': [
                {'id': 'q1', 'question': 'One plus one?', 'options': [
                    {'label': 'one', 'value': 'A'}, {'label': 'two', 'value': 'B'}],
                 'answer': ['B'], 'analysis': 'Two.', 'skill': 'addition'}]}}]}
        self.notes = {'objectives': ['addition'], 'keyPoint': 'count', 'difficultPoint': 'sum'}
        self.answers = {'q1': ['B']}
        self.requests = verify.build_requests(self.body, self.notes)

    def runner(self, prompt, schema, model, effort, images=()):
        if 'ok' in schema['properties']['verdicts']['items']['properties']:
            return {'verdicts': [{'id': 's1', 'ok': True, 'issue': None},
                                 {'id': 's2', 'ok': True, 'issue': None}]}
        if 'solved' in schema['properties']['verdicts']['items']['properties']:
            return {'verdicts': [{'id': 'q1', 'solved': 'B',
                                  'skillMatchesObjectives': True, 'picturesMatch': True, 'issue': None}]}
        return {'verdicts': [{'id': 'q1', 'analysisOk': True, 'issue': None}]}

    def receipt(self, verdicts):
        return verify.build_receipt(self.body, self.notes, self.requests, verdicts, self.answers,
                                    model='verifier', effort='low', ran_at='now')

    def test_agreement_and_gate(self):
        verdicts = verify.run_requests(self.requests, self.runner, model='verifier', effort='low')
        receipt = self.receipt(verdicts)
        self.assertEqual((receipt['speechChecked'], receipt['questionsChecked']), (2, 1))
        self.assertEqual(receipt['bodySha256'], check.body_hash(self.body))
        self.assertEqual(receipt['notesSha256'], check.body_hash(self.notes))
        self.assertEqual(receipt['disagreements'], [])
        self.assertEqual([issue for issue in check.check_classroom(self.body, verification=receipt)
                          if issue['gate'] == 'G7'], [])

    def teaching_runner(self, verdicts):
        def run(prompt, schema, model, effort, images=()):
            if 'verdict' in schema['properties']['verdicts']['items']['properties']:
                return {'verdicts': verdicts}
            return self.runner(prompt, schema, model, effort, images)
        return run

    def test_the_teaching_pass_checks_every_goal_of_the_notes_and_reports_what_is_not_taught(self):
        requests = verify.build_requests(self.body, self.notes, teaching=True)
        teaching = [r for r in requests if r['kind'] == 'teaching']
        self.assertEqual([(r['id'], r['kind']) for r in teaching[0]['items']],
                         [('goal-1', 'objective'), ('keyPoint', 'key point'), ('difficultPoint', 'difficult point')])
        self.assertIn('Count.', teaching[0]['prompt'])  # the narration is in the prompt
        self.assertEqual(teaching[0]['images'], [])
        good = [{'id': 'goal-1', 'verdict': 'taught', 'taughtAt': '1', 'issue': None},
                {'id': 'keyPoint', 'verdict': 'weak', 'taughtAt': '1', 'issue': 'one sentence, no example'},
                {'id': 'difficultPoint', 'verdict': 'missing', 'taughtAt': '', 'issue': 'never explained'}]
        verdicts = verify.run_requests(requests, self.teaching_runner(good), model='v', effort='low')
        receipt = verify.build_receipt(self.body, self.notes, requests, verdicts, self.answers, model='v', effort='low', ran_at='now')
        self.assertEqual(receipt['goalsChecked'], 3)
        self.assertEqual(receipt['disagreements'], [
            {'kind': 'teaching', 'id': 'keyPoint', 'issue': 'one sentence, no example'},
            {'kind': 'teaching', 'id': 'difficultPoint', 'issue': 'never explained'}])
        self.assertEqual(self.receipt(verify.run_requests(self.requests, self.runner, model='v', effort='low'))['goalsChecked'], 0)

    def test_teaching_verdicts_must_be_one_of_three_and_explain_a_gap(self):
        requests = [r for r in verify.build_requests(self.body, self.notes, teaching=True) if r['kind'] == 'teaching']
        base = [{'id': 'goal-1', 'verdict': 'taught', 'taughtAt': '1', 'issue': None},
                {'id': 'keyPoint', 'verdict': 'taught', 'taughtAt': '1', 'issue': None},
                {'id': 'difficultPoint', 'verdict': 'taught', 'taughtAt': '1', 'issue': None}]
        verify.run_requests(requests, self.teaching_runner(base), model='v', effort='low')
        for change in ({'verdict': 'great'}, {'verdict': 'weak', 'issue': ' '}):
            bad = [dict(base[0], **change)] + base[1:]
            with self.subTest(change=change), self.assertRaises(ValueError):
                verify.run_requests(requests, self.teaching_runner(bad), model='v', effort='low')

    def test_notes_without_goals_cannot_be_checked_for_teaching(self):
        with self.assertRaises(ValueError):
            verify.build_requests(self.body, {'resources': {}}, teaching=True)

    def test_teaching_requests_reject_nontext_objectives_before_building_any_batch(self):
        for objectives in ([{'goal': 'count'}], ['count', {'goal': 'compare'}]):
            notes = dict(self.notes, objectives=objectives)
            with self.subTest(objectives=objectives), patch.object(verify, '_items') as collect_items:
                with self.assertRaisesRegex(ValueError, 'objectives_invalid'):
                    verify.build_requests(self.body, notes, teaching=True)
                collect_items.assert_not_called()

    def test_teaching_requests_and_receipt_cover_four_objectives_and_both_key_points(self):
        objectives = ['count the objects', 'group into tens', 'compare the numbers', 'explain the comparison']
        notes = dict(self.notes, objectives=objectives)
        requests = verify.build_requests(self.body, notes, teaching=True)
        teaching = requests[-1]
        self.assertEqual(teaching['kind'], 'teaching')
        expected = [('goal-1', objectives[0]), ('goal-2', objectives[1]),
                    ('goal-3', objectives[2]), ('goal-4', objectives[3]),
                    ('keyPoint', notes['keyPoint']), ('difficultPoint', notes['difficultPoint'])]
        self.assertEqual([(item['id'], item['goal']) for item in teaching['items']], expected)
        teaching_verdicts = [dict(id=ident, verdict='taught', taughtAt='1', issue=None) for ident, _ in expected]
        verdicts = verify.run_requests(requests, self.teaching_runner(teaching_verdicts), model='v', effort='low')
        receipt = verify.build_receipt(self.body, notes, requests, verdicts, self.answers,
                                       model='v', effort='low', ran_at='now')
        self.assertEqual(receipt['goalsChecked'], 6)
        self.assertEqual(receipt['disagreements'], [])

    def test_disagreements(self):
        original = verify.run_requests(self.requests, self.runner, model='v', effort='low')
        for index, field, value, kind in [(0, 'ok', False, 'speech'), (2, 'solved', 'A', 'answer'),
                                          (3, 'analysisOk', False, 'analysis'),
                                          (2, 'skillMatchesObjectives', False, 'skill'),
                                          (2, 'picturesMatch', False, 'picture'),
                                          (2, 'solved', 'unknown', 'unsolved')]:
            with self.subTest(kind=kind):
                verdicts = copy.deepcopy(original)
                verdicts[index][field] = value
                verdicts[index]['issue'] = 'Review needed'
                self.assertEqual(self.receipt(verdicts)['disagreements'],
                                 [{'kind': kind, 'id': verdicts[index]['id'], 'issue': 'Review needed'}])

    def test_missing_extra_and_malformed_verdicts(self):
        valid = self.runner('', verify._schema('speech'), '', '')['verdicts']
        variants = [valid[:1], valid + [{'id': 'extra', 'ok': True, 'issue': None}],
                    [dict(valid[0], ok='yes'), valid[1]], [valid[0], dict(valid[1], extra=1)]]
        for variant in variants:
            with self.subTest(variant=variant), self.assertRaises(ValueError):
                verify.run_requests(self.requests[:1], lambda *args: {'verdicts': variant}, model='v', effort='low')
        for request in self.requests[1:]:
            valid_question = self.runner('', verify._schema(request['kind']), '', '')['verdicts'][0]
            for invalid in ([], [dict(valid_question, id='extra')], [dict(valid_question, issue=1)]):
                with self.subTest(kind=request['kind'], invalid=invalid), self.assertRaises(ValueError):
                    verify.run_requests([request], lambda *args: {'verdicts': invalid}, model='v', effort='low')
        verdicts = verify.run_requests(self.requests, self.runner, model='v', effort='low')
        with self.assertRaises(ValueError):
            self.receipt(verdicts[:-1])
        with self.assertRaises(ValueError):
            verify.build_receipt(self.body, self.notes, self.requests[:-1], verdicts[:-1], self.answers,
                                 model='v', effort='low', ran_at='now')

    def test_batching_and_answer_not_exposed(self):
        requests = verify.build_requests(self.body, self.notes, batch_size=1)
        self.assertEqual([len(request['items']) for request in requests], [1, 1, 1, 1])
        solve, analysis = requests[-2:]
        self.assertEqual((solve['kind'], analysis['kind']), ('question_solve', 'question_analysis'))
        self.assertNotIn('answer', solve['items'][0])
        self.assertNotIn('analysis', solve['items'][0])
        self.assertNotIn('\"answer\":', solve['prompt'])
        self.assertNotIn('Two.', solve['prompt'])
        self.assertNotIn('\"analysis\":', solve['prompt'])
        self.assertEqual(analysis['items'][0]['answer'], 'B')
        self.assertEqual(analysis['items'][0]['analysis'], 'Two.')
        self.assertIn('\"answer\": \"B\"', analysis['prompt'])
        self.assertIn('Two.', analysis['prompt'])
        body = copy.deepcopy(self.body)
        second = copy.deepcopy(body['scenes'][1]['content']['questions'][0])
        second['id'] = 'q2'
        body['scenes'][1]['content']['questions'].append(second)
        split = verify.build_requests(body, self.notes, batch_size=1)
        self.assertEqual([request['kind'] for request in split],
                         ['speech', 'speech', 'question_solve', 'question_solve',
                          'question_analysis', 'question_analysis'])
        self.assertEqual([request['items'][0]['id'] for request in split[-4:]], ['q1', 'q2', 'q1', 'q2'])
        with self.assertRaises(ValueError):
            verify.build_requests(self.body, self.notes, batch_size=0)

    def test_speech_scope_does_not_treat_an_unattached_page_as_a_disagreement(self):
        prompt = verify.PROMPT.read_text(encoding='utf-8')
        self.assertIn('Speech batches intentionally have no visual attachments', prompt)
        self.assertIn('Visual rendering is a separate release gate', prompt)

    def test_pictures_and_missing_files(self):
        body = copy.deepcopy(self.body)
        question = body['scenes'][1]['content']['questions'][0]
        question['visual'] = {'kind': 'image', 'src': '/api/classroom-media/stage/media/question.png',
                              'alt': 'secret answer'}
        question['optionVisuals'] = {
            'A': {'kind': 'quantity', 'count': 3, 'alt': 'secret quantity'},
            'B': {'kind': 'image', 'src': '/api/classroom-media/stage/media/option.png',
                  'alt': 'secret option'},
        }
        with tempfile.TemporaryDirectory() as directory:
            media = Path(directory)
            for name in ('question.png', 'option.png'):
                (media / name).write_bytes(b'image')
            requests = verify.build_requests(body, self.notes, media=media)
            solve, analysis = requests[1:]
            self.assertEqual(solve['items'][0]['pictures'], [
                {'for': 'question', 'attachment': 1}, {'for': 'option A', 'count': 3},
                {'for': 'option B', 'attachment': 2}])
            self.assertEqual(solve['images'], [str((media / 'question.png').resolve()), str((media / 'option.png').resolve())])
            self.assertEqual(analysis['items'][0]['pictures'], solve['items'][0]['pictures'])
            self.assertEqual(analysis['images'], solve['images'])
            self.assertNotIn('secret', analysis['prompt'])
            self.assertNotIn('secret', solve['prompt'])
            self.assertNotIn('"answer":', solve['prompt'])
            self.assertNotIn('"analysis":', solve['prompt'])
            calls = []
            def runner(prompt, schema, model, effort, images=()):
                calls.append(images)
                return self.runner(prompt, schema, model, effort, images)
            verdicts = verify.run_requests(requests, runner, model='v', effort='low')
            self.assertEqual(calls, [[], solve['images'], analysis['images']])
            verify.build_receipt(body, self.notes, requests, verdicts, self.answers,
                                 model='v', effort='low', ran_at='now')
            altered = copy.deepcopy(requests)
            altered[1]['items'][0]['pictures'][0]['attachment'] = 2
            with self.assertRaises(ValueError):
                verify.build_receipt(body, self.notes, altered, verdicts, self.answers,
                                     model='v', effort='low', ran_at='now')
            altered = copy.deepcopy(requests)
            altered[2]['items'][0]['pictures'][0]['attachment'] = 2
            with self.assertRaises(ValueError):
                verify.build_receipt(body, self.notes, altered, verdicts, self.answers,
                                     model='v', effort='low', ran_at='now')
            altered = copy.deepcopy(requests)
            altered[2]['images'].reverse()
            with self.assertRaises(ValueError):
                verify.build_receipt(body, self.notes, altered, verdicts, self.answers,
                                     model='v', effort='low', ran_at='now')
            (media / 'option.png').unlink()
            with self.assertRaisesRegex(ValueError, 'option.png'):
                verify.build_requests(body, self.notes, media=media)
            with self.assertRaisesRegex(ValueError, 'option.png'):
                verify.default_runner(analysis['prompt'], verify._schema('question_analysis'),
                                      'model', 'low', analysis['images'])

    def test_unsolved_and_invalid_values(self):
        request = self.requests[1]
        verdict = self.runner('', verify._schema('question_solve'), '', '')['verdicts'][0]
        for changes in ({'solved': 'unknown'}, {'solved': 'unknown', 'issue': '  '},
                        {'solved': 'invalid', 'issue': 'bad'}, {'picturesMatch': False}):
            with self.subTest(changes=changes), self.assertRaises(ValueError):
                verify.run_requests([request], lambda *args: {'verdicts': [dict(verdict, **changes)]})

    def test_solve_batches_at_most_four(self):
        body = copy.deepcopy(self.body)
        questions = body['scenes'][1]['content']['questions']
        for number in range(2, 10):
            question = copy.deepcopy(questions[0])
            question['id'] = 'q' + str(number)
            questions.append(question)
        requests = verify.build_requests(body, self.notes)
        self.assertEqual([len(r['items']) for r in requests if r['kind'] == 'question_solve'], [4, 4, 1])
        self.assertEqual([len(r['items']) for r in requests if r['kind'] == 'question_analysis'], [4, 4, 1])

    @patch('courseware.tools.verify.subprocess.run')
    def test_default_runner_images(self, run):
        with tempfile.TemporaryDirectory() as directory:
            paths = [Path(directory) / 'a.png', Path(directory) / 'b.png']
            for path in paths:
                path.write_bytes(b'image')
            def fake(command, **kwargs):
                Path(command[command.index('-o') + 1]).write_text('{"verdicts": []}')
                return subprocess.CompletedProcess(command, 0, stderr='')
            run.side_effect = fake
            verify.default_runner('prompt', verify._schema('question_analysis'), 'model', 'low', paths)
            command = run.call_args.args[0]
            index = command.index('--image')
            self.assertEqual(command[index:index + 4], ['--image', str(paths[0].resolve()), '--image', str(paths[1].resolve())])
            self.assertLess(index + 3, command.index('--output-schema'))
            self.assertEqual(command[-1], '-')
            paths[0].unlink()
            with self.assertRaisesRegex(ValueError, 'a.png'):
                verify.default_runner('prompt', verify._schema('question_solve'), 'model', 'low', paths)

    @patch('courseware.tools.verify.subprocess.run')
    def test_default_runner_command_and_retry(self, run):
        calls = []
        def fake(command, **kwargs):
            calls.append((command, kwargs))
            self.assertEqual(json.loads(Path(command[command.index('--output-schema') + 1]).read_text()),
                             verify._schema('speech'))
            if len(calls) == 1:
                raise subprocess.CalledProcessError(1, command)
            Path(command[command.index('-o') + 1]).write_text('{"verdicts": []}')
            return subprocess.CompletedProcess(command, 0, stderr='')
        run.side_effect = fake
        with patch.dict('os.environ', {'MIRA_CODEX_BIN': '/fake/codex'}):
            self.assertEqual(verify.default_runner('prompt', verify._schema('speech'), 'model', 'low'),
                             {'verdicts': []})
        command, kwargs = calls[-1]
        self.assertEqual(command[:8], ['/fake/codex', 'exec', '-m', 'model', '-c',
                                      'model_reasoning_effort=low', '-s', 'read-only'])
        self.assertEqual(command[8:10], ['--skip-git-repo-check', '--ephemeral'])
        self.assertEqual(command[-1], '-')
        self.assertEqual(kwargs['input'], 'prompt')
        self.assertEqual(len(calls), 2)
        self.assertFalse(Path(kwargs['cwd']).exists())

    @patch('courseware.tools.verify.subprocess.run')
    def test_default_runner_surfaces_stderr(self, run):
        stderr = 'x' * 301 + ' diagnostic cause'
        run.side_effect = subprocess.CalledProcessError(1, ['codex'], stderr=stderr)
        with self.assertRaises(RuntimeError) as caught:
            verify.default_runner('prompt', verify._schema('speech'), 'model', 'low')
        self.assertIn(stderr[-300:], str(caught.exception))
        self.assertNotIn(stderr, str(caught.exception))
        self.assertEqual(run.call_count, 2)


    @patch('courseware.tools.verify.subprocess.run')
    def test_review_floor_checks_workspace_before_creating_temporary_schema(self, run):
        floor = 5 * 1024**3
        with patch.dict(os.environ, {'MIRA_COURSEWARE_MIN_FREE_BYTES': str(floor)}), \
                patch.object(verify.shutil, 'disk_usage', return_value=SimpleNamespace(free=floor - 1)), \
                patch.object(verify.tempfile, 'TemporaryDirectory') as temporary:
            with self.assertRaisesRegex(RuntimeError, f'requires at least {floor} bytes'):
                verify.default_runner('prompt', verify._schema('speech'), 'model', 'low')
        temporary.assert_not_called()
        run.assert_not_called()

    @patch('courseware.tools.verify.subprocess.run')
    def test_review_floor_checks_actual_temp_directory_again_before_launch(self, run):
        floor = 5 * 1024**3
        checked_schema_dirs = []

        def disk_usage(path):
            if (Path(path) / 'schema.json').is_file():
                checked_schema_dirs.append(Path(path))
                return SimpleNamespace(free=floor - 1)
            return SimpleNamespace(free=floor)

        with patch.dict(os.environ, {'MIRA_COURSEWARE_MIN_FREE_BYTES': str(floor)}), \
                patch.object(verify.shutil, 'disk_usage', side_effect=disk_usage):
            with self.assertRaisesRegex(RuntimeError, f'requires at least {floor} bytes'):
                verify.default_runner('prompt', verify._schema('speech'), 'model', 'low')
        self.assertEqual(len(checked_schema_dirs), 1)
        self.assertFalse(checked_schema_dirs[0].exists())
        run.assert_not_called()

    @patch('courseware.tools.verify.subprocess.run')
    def test_review_floor_drop_after_failed_attempt_blocks_retry(self, run):
        floor = 5 * 1024**3
        free = floor

        def disk_usage(path):
            return SimpleNamespace(free=free)

        def failed(command, **kwargs):
            nonlocal free
            free = floor - 1
            raise subprocess.CalledProcessError(1, command)

        run.side_effect = failed
        with patch.dict(os.environ, {'MIRA_COURSEWARE_MIN_FREE_BYTES': str(floor)}), \
                patch.object(verify.shutil, 'disk_usage', side_effect=disk_usage):
            with self.assertRaisesRegex(RuntimeError, f'requires at least {floor} bytes'):
                verify.default_runner('prompt', verify._schema('speech'), 'model', 'low')
        run.assert_called_once()

    @patch('courseware.tools.verify.subprocess.run')
    def test_invalid_review_floor_fails_before_temporary_files_or_subprocess(self, run):
        for value in ('', '5 GiB', str(2 * 1024**3 - 1)):
            with self.subTest(value=value), patch.dict(os.environ, {'MIRA_COURSEWARE_MIN_FREE_BYTES': value}), \
                    patch.object(verify.tempfile, 'TemporaryDirectory') as temporary:
                with self.assertRaisesRegex(ValueError, 'MIRA_COURSEWARE_MIN_FREE_BYTES must be an integer'):
                    verify.default_runner('prompt', verify._schema('speech'), 'model', 'low')
                temporary.assert_not_called()
        run.assert_not_called()

    @patch('courseware.tools.verify.subprocess.run')
    def test_cli_no_retry_uses_one_subprocess_and_unset_floor_skips_disk_checks(self, run):
        run.side_effect = subprocess.CalledProcessError(1, ['codex'])
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            body, notes, output = (root / name for name in ('body.json', 'notes.json', 'verification.json'))
            body.write_text(json.dumps(self.body), encoding='utf-8')
            notes.write_text(json.dumps(self.notes), encoding='utf-8')
            args = ['verify', '--body', str(body), '--notes', str(notes), '--out', str(output), '--no-retry']
            with patch.dict(os.environ), patch('sys.argv', args), redirect_stderr(io.StringIO()), \
                    patch.object(verify.shutil, 'disk_usage') as disk_usage:
                os.environ.pop('MIRA_COURSEWARE_MIN_FREE_BYTES', None)
                with self.assertRaises(SystemExit) as caught:
                    verify.main()
            self.assertEqual(caught.exception.code, 2)
            self.assertFalse(output.exists())
        run.assert_called_once()
        disk_usage.assert_not_called()

    def test_export_requests_and_external_gemini_pro_verdicts_roundtrip_and_replay(self):
        from contextlib import redirect_stdout
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            body, notes = root / 'body.json', root / 'notes.json'
            exported, verdicts_file = root / 'requests.json', root / 'verdicts.json'
            out, evidence, replayed = root / 'verification.json', root / 'evidence.json', root / 'replayed.json'
            body.write_text(json.dumps(self.body), encoding='utf-8')
            notes.write_text(json.dumps(self.notes), encoding='utf-8')
            export_args = ['verify', '--body', str(body), '--notes', str(notes), '--export-requests', str(exported)]
            with patch('sys.argv', export_args), redirect_stdout(io.StringIO()):
                self.assertEqual(verify.main(), 0)
            plan = json.loads(exported.read_text(encoding='utf-8'))
            self.assertEqual(plan['schemaVersion'], 'mira.courseware.verification-requests.v1')
            stored_answers = {q['id']: (q['answer'][0] if isinstance(q['answer'], list) else q['answer'])
                              for s in self.body.get('scenes', []) if s.get('type') == 'quiz'
                              for q in s.get('content', {}).get('questions', [])}
            responses = []
            for req in plan['requests']:
                kind = req['kind']
                if kind == 'speech':
                    responses.append({'verdicts': [{'id': item['id'], 'ok': True, 'issue': None} for item in req['items']]})
                elif kind == 'question_solve':
                    responses.append({'verdicts': [{'id': item['id'], 'solved': stored_answers[item['id']],
                                                    'skillMatchesObjectives': True,
                                                    'picturesMatch': True, 'issue': None} for item in req['items']]})
                elif kind == 'question_analysis':
                    responses.append({'verdicts': [{'id': item['id'], 'analysisOk': True, 'issue': None}
                                                   for item in req['items']]})
                elif kind == 'teaching':
                    responses.append({'verdicts': [{'id': item['id'], 'verdict': 'taught', 'taughtAt': 's1',
                                                    'issue': None} for item in req['items']]})
            verdicts_file.write_text(json.dumps({'inputSha256': plan['inputSha256'], 'responses': responses}),
                                     encoding='utf-8')
            run_args = ['verify', '--body', str(body), '--notes', str(notes), '--out', str(out),
                        '--save-evidence', str(evidence), '--verdicts-file', str(verdicts_file),
                        '--model', verify.GEMINI_VERIFIER_MODEL, '--effort', 'high']
            with patch('sys.argv', run_args), redirect_stdout(io.StringIO()):
                self.assertEqual(verify.main(), 0)
            receipt = json.loads(out.read_text(encoding='utf-8'))
            self.assertEqual(receipt['verifier']['model'], 'gemini-pro')
            self.assertEqual(receipt['disagreements'], [])
            replay_args = ['verify', '--body', str(body), '--notes', str(notes), '--out', str(replayed),
                           '--reuse-evidence', str(evidence), '--model', verify.GEMINI_VERIFIER_MODEL,
                           '--effort', 'high']
            with patch('sys.argv', replay_args), redirect_stdout(io.StringIO()):
                self.assertEqual(verify.main(), 0)
            replayed_receipt = json.loads(replayed.read_text(encoding='utf-8'))
            self.assertEqual(replayed_receipt['verifier']['model'], 'gemini-pro')
            self.assertEqual(replayed_receipt['disagreements'], [])

if __name__ == '__main__':
    unittest.main()
