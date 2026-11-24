from contextlib import redirect_stdout
from copy import deepcopy
from hashlib import sha256
from io import StringIO
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from courseware.kit import game
from courseware.tools import verify, verify_action_context, verify_delta


class VerifyActionContextTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(dir=os.environ['MIRA_TASK_TMPDIR'])
        self.addCleanup(self.tmp.cleanup)
        self.media = Path(self.tmp.name)
        self.body = {'stage': {'id': 'stage'}, 'scenes': [
            {'id': 'game', 'type': 'interactive', 'content': {'type': 'interactive', 'html': game.GAME_JS},
             'actions': [
                 {'id': 'intro', 'type': 'speech', 'text': '先看老师示范。'},
                 {'id': 'hold', 'type': 'widget_setState', 'state': {'demo': True, 'pause': True, 'level': 1}},
                 {'id': 'example', 'type': 'speech', 'text': '它又蓝又像小狗。'},
                 {'id': 'run', 'type': 'widget_setState', 'state': {'pause': False}},
                 {'id': 'watch', 'type': 'speech', 'text': '我们只打一张。'},
                 {'id': 'handoff', 'type': 'widget_setState', 'state': {'demo': False, 'pause': False, 'level': 1}},
                 {'id': 'child', 'type': 'speech', 'text': '现在你来。'}]},
            {'id': 'slide', 'type': 'slide', 'content': {'type': 'slide'}, 'actions': [
                {'id': 'ask', 'type': 'speech', 'text': '哪个字有月？'},
                {'id': 'explain', 'type': 'speech', 'text': '腰字有月，在第三个位置。'}]},
            {'id': 'quiz', 'type': 'quiz', 'actions': [{'id': 'quiz-line', 'type': 'speech', 'text': '请你选一张。'}],
             'content': {'questions': [{'id': 'q1', 'question': 'Which is one?',
                 'options': [{'value': 'A', 'label': 'one'}, {'value': 'B', 'label': 'two'}],
                 'answer': ['A'], 'analysis': 'One dot.', 'skill': 'count',
                 'optionVisuals': {'A': {'kind': 'quantity', 'count': 1}, 'B': {'kind': 'quantity', 'count': 2}}}]}}]}
        self.notes = {'objectives': ['count']}

    def requests(self, body=None, version=1):
        return verify.build_requests(body or self.body, self.notes, media=self.media,
                                     teaching=True, speech_context_version=version)

    def verdicts(self, requests):
        result = []
        for request in requests:
            for item in request['items']:
                result.append({'speech': lambda: {'id': item['id'], 'ok': True, 'issue': None},
                    'question_solve': lambda: {'id': item['id'], 'solved': 'A', 'picturesMatch': True,
                                              'skillMatchesObjectives': True, 'issue': None},
                    'question_analysis': lambda: {'id': item['id'], 'analysisOk': True, 'issue': None},
                    'teaching': lambda: {'id': item['id'], 'verdict': 'taught', 'taughtAt': '1,2,3', 'issue': None},
                }[request['kind']]())
        return result

    def evidence(self, version):
        requests = self.requests(version=version)
        result = {'schemaVersion': verify.EVIDENCE_SCHEMA,
                  'inputSha256': verify.evidence_input_hash(self.body, requests),
                  'notesSha256': verify.body_hash(self.notes), 'reviewedBodySha256': verify.body_hash(self.body),
                  'model': verify.VERIFIER_MODEL, 'effort': verify.VERIFIER_EFFORT,
                  'ranAt': '2026-11-18T00:00:00+00:00', 'verdicts': self.verdicts(requests)}
        if version: result['speechContextVersion'] = version
        return result

    def test_raw_demo_hold_run_handoff_order_is_not_an_execution_verdict(self):
        item = next(item for item in self.requests()[0]['items'] if item['id'] == 'example')
        context = item['actionContext']
        self.assertEqual(context['speechActionOrdinal'], 3)
        self.assertEqual([row['actionOrdinal'] for row in context['widgetCommands']], [2, 4, 6])
        self.assertEqual(context['widgetCommands'][0]['action'], self.body['scenes'][0]['actions'][1])
        self.assertEqual(context['executionStatus'], 'not_observed')
        self.assertEqual(context['timeBasis'], 'authored_action_order_only')
        self.assertNotIn('verdict', context)
        self.assertEqual(context['neighborSpeech'][0]['id'], 'intro')
        self.assertEqual(context['neighborSpeech'][1]['id'], 'watch')

    def test_unknown_widget_and_preceding_intro_are_not_assumed_demonstrations(self):
        body = deepcopy(self.body)
        body['scenes'][0]['content']['html'] = '<script>customWidget()</script>'
        items = self.requests(body)[0]['items']
        intro = next(item for item in items if item['id'] == 'intro')['actionContext']
        self.assertEqual(intro['engineArtifact']['status'], 'unrecognized')
        self.assertGreater(intro['widgetCommands'][0]['actionOrdinal'], intro['speechActionOrdinal'])
        self.assertNotIn('demoActive', intro)
        self.assertIn('unverified semantics', self.requests(body)[0]['prompt'])

    def test_slide_self_question_and_real_quiz_have_distinct_frozen_scope(self):
        speeches = {item['id']: item for item in self.requests()[0]['items']}
        slide = speeches['explain']['actionContext']
        self.assertEqual(slide['sceneType'], 'slide')
        self.assertEqual(slide['neighborSpeech'][0]['text'], '哪个字有月？')
        self.assertEqual(slide['quizQuestionIds'], [])
        self.assertFalse(slide['hasWidgetStateCommands'])
        quiz = speeches['quiz-line']['actionContext']
        self.assertEqual(quiz['quizQuestionIds'], ['q1'])
        self.assertNotIn('answer', quiz)

    def test_question_requests_and_their_answer_hiding_contract_are_unchanged(self):
        old = [request for request in self.requests(version=0) if request['kind'] != 'speech']
        new = [request for request in self.requests() if request['kind'] != 'speech']
        self.assertEqual(old, new)
        solve = next(request for request in new if request['kind'] == 'question_solve')
        self.assertNotIn('answer', solve['items'][0])

    def test_context_is_body_verified_and_independent_failure_is_not_rewritten(self):
        requests = self.requests()
        verdicts = self.verdicts(requests)
        verdicts[1] = {'id': 'example', 'ok': False, 'issue': 'independent reviewer concern'}
        receipt = verify.build_receipt(self.body, self.notes, requests, verdicts, {'q1': ['A']},
            model=verify.VERIFIER_MODEL, effort=verify.VERIFIER_EFFORT, ran_at='now')
        self.assertEqual(receipt['disagreements'], [{'kind': 'speech', 'id': 'example',
                                                   'issue': 'independent reviewer concern'}])
        requests[0]['items'][1]['actionContext']['widgetCommands'][0]['action']['state']['demo'] = False
        with self.assertRaisesRegex(ValueError, 'cover the body exactly'):
            verify.build_receipt(self.body, self.notes, requests, verdicts, {'q1': ['A']},
                model=verify.VERIFIER_MODEL, effort=verify.VERIFIER_EFFORT, ran_at='now')

    def test_legacy_input_hash_and_replay_do_not_depend_on_current_kit_or_extractor(self):
        evidence = self.evidence(0)
        with patch.object(game, 'GAME_JS', 'future kit'), patch.object(verify_action_context, 'extract',
                side_effect=AssertionError('legacy must not extract context')):
            requests = self.requests(version=0)
            self.assertEqual(verify.evidence_input_hash(self.body, requests), evidence['inputSha256'])
            receipt = verify.verification_from_evidence(self.body, self.notes, requests, {'q1': ['A']},
                evidence, model=verify.VERIFIER_MODEL, effort=verify.VERIFIER_EFFORT)
        self.assertEqual(receipt['disagreements'], [])

    def test_versioned_context_hash_is_independent_of_current_kit_and_detects_action_changes(self):
        evidence = self.evidence(1)
        with patch.object(game, 'GAME_JS', 'future kit'):
            self.assertEqual(verify.evidence_input_hash(self.body, self.requests()), evidence['inputSha256'])
        changed = deepcopy(self.body)
        changed['scenes'][0]['actions'][1]['state']['pause'] = False
        with self.assertRaisesRegex(ValueError, 'inputs differ'):
            verify.verification_from_evidence(changed, self.notes, self.requests(changed), {'q1': ['A']},
                evidence, model=verify.VERIFIER_MODEL, effort=verify.VERIFIER_EFFORT)

    def test_marked_evidence_and_delta_inherit_the_same_context_policy(self):
        evidence = self.evidence(1)
        raw = json.dumps(evidence).encode()
        changed = deepcopy(self.body)
        changed['scenes'][1]['actions'][1]['text'] += '再一起看看。'
        plan = verify_delta.plan_review(body=changed, notes=self.notes, media=self.media,
            prior_body=self.body, prior_notes=self.notes, prior_media=self.media,
            prior_evidence=raw, prior_evidence_sha256=sha256(raw).hexdigest())
        self.assertEqual(verify._request_context_version(plan.full), 1)
        self.assertEqual(verify._request_context_version(plan.requests), 1)
        with patch.object(verify, 'run_requests', return_value=self.verdicts(plan.requests)):
            receipt, delta = verify_delta.run_review(plan)
        self.assertEqual(receipt['disagreements'], [])
        self.assertEqual(verify.speech_context_version(delta), 1)
        self.assertEqual(verify_delta.replay(changed, self.notes, self.media, delta), receipt)

    def test_explicit_fresh_cli_records_policy_and_replay_requires_no_model_call(self):
        draft, notes = self.media / 'draft.json', self.media / 'notes.json'
        evidence, receipt = self.media / 'evidence.json', self.media / 'receipt.json'
        draft.write_text(json.dumps(self.body)); notes.write_text(json.dumps(self.notes))
        args = ['verify', '--body', str(draft), '--notes', str(notes), '--media', str(self.media),
                '--out', str(receipt), '--speech-context-version', '1', '--save-evidence', str(evidence)]
        with (patch('sys.argv', args),
              patch.object(verify, 'run_requests', return_value=self.verdicts(self.requests())) as runner,
              redirect_stdout(StringIO())):
            self.assertEqual(verify.main(), 0)
        self.assertEqual(verify._request_context_version(runner.call_args.args[0]), 1)
        self.assertEqual(json.loads(evidence.read_text())['speechContextVersion'], 1)
        args = args[:-4] + ['--reuse-evidence', str(evidence)]
        with (patch('sys.argv', args),
              patch.object(verify, 'run_requests', side_effect=AssertionError('no model')),
              redirect_stdout(StringIO())):
            self.assertEqual(verify.main(), 0)
