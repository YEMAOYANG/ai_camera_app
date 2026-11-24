"""Bounded v3 evidence links; no JS evaluation, model or runtime calls."""
from contextlib import redirect_stdout
from io import StringIO
from copy import deepcopy
from hashlib import sha256
import json
import unittest
from unittest.mock import Mock, patch

from courseware.tools import verify, verify_delta, verify_linked_context as linked
from courseware.tools.tests import test_verify_action_context as action_fixture
from courseware.tools.tests import test_verify_delta as delta_fixture


class LinkedContextTests(unittest.TestCase):
    def setUp(self):
        self.fixture = action_fixture.VerifyActionContextTests()
        self.fixture.setUp()
        self.addCleanup(self.fixture.doCleanups)
        self.body, self.notes, self.media = self.fixture.body, self.fixture.notes, self.fixture.media
        self.body['scenes'][2]['actions'][0]['text'] = 'Which is one?'
        (self.media / 'option.png').write_bytes(b'authored quiz picture')
        question = self.body['scenes'][2]['content']['questions'][0]
        question['optionVisuals']['A'] = {'kind': 'image', 'src': '/api/classroom-media/stage/media/option.png'}

    def requests(self, body=None, version=3):
        return verify.build_requests(body or self.body, self.notes, media=self.media,
                                     teaching=True, speech_context_version=version)

    def focus(self, requests, ident):
        return next((r, i) for r in requests if r['kind'] == 'speech' for i in r['items'] if i['id'] == ident)

    def test_formal_cli_now_defaults_three_without_running_a_model(self):
        body, notes = self.media / 'body.json', self.media / 'notes.json'
        output, evidence = self.media / 'verification.json', self.media / 'evidence.json'
        body.write_text(json.dumps(self.body))
        notes.write_text(json.dumps(self.notes))
        def runner(requests, **kwargs):
            self.assertTrue(all(r.get('speechContextVersion') == 3 for r in requests
                                if r['kind'] in ('speech', 'teaching')))
            return self.fixture.verdicts(requests)
        with patch.object(verify, 'run_requests', side_effect=runner), \
                patch('sys.argv', ['verify', '--body', str(body), '--notes', str(notes),
                                   '--out', str(output), '--save-evidence', str(evidence), '--media', str(self.media)]), \
                redirect_stdout(StringIO()):
            verify.main()
        self.assertEqual(json.loads(evidence.read_text())['speechContextVersion'], 3)

    def test_full_v3_audio_replay_and_picture_tampering(self):
        requests = self.requests()
        evidence = {'schemaVersion': verify.EVIDENCE_SCHEMA, 'speechContextVersion': 3,
                    'inputSha256': verify.evidence_input_hash(self.body, requests),
                    'notesSha256': verify.body_hash(self.notes), 'reviewedBodySha256': verify.body_hash(self.body),
                    'model': verify.VERIFIER_MODEL, 'effort': verify.VERIFIER_EFFORT,
                    'ranAt': '2026-11-19T00:00:00+00:00', 'verdicts': self.fixture.verdicts(requests)}
        voiced = deepcopy(self.body)
        voiced['scenes'][2]['actions'][0].update(audioId='real-audio', audioUrl='real-wav')
        current = self.requests(voiced)
        self.assertEqual(current, requests)
        receipt = verify.verification_from_evidence(voiced, self.notes, current, {'q1': ['A']}, evidence,
                     model=verify.VERIFIER_MODEL, effort=verify.VERIFIER_EFFORT)
        self.assertFalse(receipt['disagreements'])
        (self.media / 'option.png').write_bytes(b'changed quiz picture')
        with self.assertRaisesRegex(ValueError, 'inputs differ'):
            verify.verification_from_evidence(voiced, self.notes, current, {'q1': ['A']}, evidence,
                     model=verify.VERIFIER_MODEL, effort=verify.VERIFIER_EFFORT)

    def test_unique_exact_quiz_text_links_only_safe_question_and_real_picture(self):
        request, item = self.focus(self.requests(), 'quiz-line')
        q = item['playbackContext']['associatedQuestion']['question']
        self.assertEqual(q['id'], 'q1')
        self.assertEqual(q['options'][0]['value'], 'A')
        self.assertIn(str((self.media / 'option.png').resolve()), request['images'])
        self.assertNotIn('answer', json.dumps(item))
        self.assertNotIn('One dot.', request['prompt'])
        self.assertIn('Which is one?', request['prompt'])

    def test_no_id_order_or_similarity_matching_and_duplicate_text_is_ambiguous(self):
        for mutate in (
            lambda b: b['scenes'][2]['actions'][0].update(id='quiz_speech_1', text='Which is one'),
            lambda b: b['scenes'][2]['content']['questions'].append({
                **deepcopy(b['scenes'][2]['content']['questions'][0]), 'id': 'q2'})):
            body = deepcopy(self.body)
            mutate(body)
            ident = body['scenes'][2]['actions'][0]['id']
            _, item = self.focus(self.requests(body), ident)
            self.assertIsNone(item['playbackContext']['associatedQuestion'])
            self.assertFalse(any(p['for'].startswith('question ') for p in item['pictures']))

    def test_answer_analysis_and_arbitrary_visual_fields_never_reach_speech(self):
        body = deepcopy(self.body)
        q = body['scenes'][2]['content']['questions'][0]
        q.update(answer=['B'], analysis='SECRET_STORED_SOLUTION', privatePayload={'answer': 'B'})
        q['optionVisuals']['A']['answer'] = 'SECRET_VISUAL_FIELD'
        request, item = self.focus(self.requests(body), 'quiz-line')
        self.assertNotIn('SECRET_', request['prompt'])
        self.assertNotIn('privatePayload', json.dumps(item))
        original, _ = self.focus(self.requests(), 'quiz-line')
        self.assertEqual(request, original)
        solves = next(r for r in self.requests(body) if r['kind'] == 'question_solve')
        self.assertNotIn('SECRET_', solves['prompt'])
        self.assertNotIn('answer', solves['items'][0])

    def test_verified_cue_target_local_scene_and_assets_are_attached_once(self):
        body = deepcopy(self.body)
        body['scenes'].append({'id': 'target', 'type': 'interactive', 'content': {'html': '''
          <script>const rounds=[{target:'stone',cards:['stone','drink']}];
          const levels=rounds.map(round=>({rounds:[round]}));
          K.game(K.gameTemplates.wordBubbles({levels,art:{icons:{stone:'/api/classroom-media/stage/media/option.png'}}}));</script>'''},
          'actions': [{'id': 'target-line', 'type': 'speech', 'text': 'target narration'}]})
        refs = [{'sourceSceneId': 'slide', 'sourceSceneNumber': 2, 'targetSceneId': 'target',
                 'targetSceneNumber': 4, 'speechId': 'ask', 'cueId': 'stone', 'text': '哪个字有月？'}]
        with patch.object(linked.v2.game_audio, 'cue_speech_references', return_value=refs):
            requests = self.requests(body)
        request, item = self.focus(requests, 'ask')
        targets = item['playbackContext']['linkedGameScenes']
        self.assertEqual([s['sceneId'] for s in targets], ['target'])
        config = targets[0]['screen']['authoredGameConfiguration']
        self.assertEqual(config['status'], 'literal_authored_expressions')
        self.assertEqual(config['entryPoints'][0]['entryPoint'], 'wordBubbles')
        self.assertEqual({d['name'] for d in config['entryPoints'][0]['dependencyDeclarations']}, {'levels', 'rounds'})
        self.assertEqual(request['images'].count(str((self.media / 'option.png').resolve())), 1)
        compact = verify._compact_playback_prompt('speech', request['items'])
        self.assertEqual(sum(s['sceneId'] == 'target' for s in compact['orderedSceneContexts']), 1)
        _, unlinked = self.focus(requests, 'explain')
        self.assertEqual(unlinked['playbackContext']['linkedGameScenes'], [])

    def test_literal_configuration_omits_engine_and_render_code_and_never_executes(self):
        html = '''<script>const unrelatedSecret='DO_NOT_EXPORT';
          const make=(target,...cards)=>({target,cards});
          const rounds=[make('stone','stone','drink')];
          const levels=rounds.map(round=>({rounds:[round]}));
          const game=K.gameTemplates.wordBubbles({levels});
          game.draw=()=>{throw Error('DO_NOT_EXPORT_RENDER')}; K.game(game);</script>'''
        result = linked.game_configuration(html)
        text = json.dumps(result)
        self.assertEqual(result['executionStatus'], 'not_executed')
        self.assertIn('make', text)
        self.assertNotIn('DO_NOT_EXPORT', text)
        self.assertNotIn('game.draw', text)
        for expression in ('fetch("/secret")', 'eval("bad")', '`${window.secret}`'):
            self.assertEqual(linked.game_configuration('<script>K.gameTemplates.wordBubbles({levels:' + expression + '})</script>')['status'], 'unavailable')
        self.assertEqual(linked.game_configuration('<script>customGame()</script>')['status'], 'unavailable')

    def test_v2_picture_and_prompt_contract_does_not_gain_new_evidence(self):
        request, item = self.focus(self.requests(version=2), 'quiz-line')
        self.assertNotIn('associatedQuestion', item['playbackContext'])
        self.assertNotIn(str((self.media / 'option.png').resolve()), request['images'])
        self.assertNotIn('V3 linked evidence policy', request['prompt'])

    def test_demo_recording_contract_is_conditional_and_preserves_actions(self):
        baseline = [json.dumps(self.requests(version=v), sort_keys=True) for v in range(4)]
        self.assertNotIn('demoRecordingContract', baseline[3])
        body = deepcopy(self.body)
        action = body['scenes'][0]['actions'][1]
        action['demoRecording'] = {'audioUrl': '/api/classroom-media/stage/media/recording.wav',
                                   'sha256': 'a' * 64}
        action['waitForDemoResult'] = True
        request, item = self.focus(self.requests(body), 'explain')
        scene = item['playbackContext']['precedingScene']
        self.assertEqual(scene['orderedLectureActions'][1]['action'], action)
        contract = scene['demoRecordingContract']
        self.assertEqual((contract['status'], contract['executionStatus']), ('declared_contract', 'not_observed'))
        self.assertIn('natural ended', request['prompt'])
        self.assertIn('Actual images and playback require separate verification', request['prompt'])
        self.assertNotIn('demoRecordingContract', json.dumps(self.requests(body, version=2)))
        self.assertEqual(baseline, [json.dumps(self.requests(version=v), sort_keys=True) for v in range(4)])

    def test_v3_independent_failure_and_prompt_binding_remain_real(self):
        requests = self.requests()
        verdicts = self.fixture.verdicts(requests)
        verdicts[0].update(ok=False, issue='A true teaching problem remains after supplying context.')
        receipt = verify.build_receipt(self.body, self.notes, requests, verdicts, {'q1': ['A']},
                                      model=verify.VERIFIER_MODEL, effort=verify.VERIFIER_EFFORT,
                                      ran_at='2026-11-19T00:00:00+00:00')
        self.assertTrue(receipt['disagreements'])
        requests[0]['prompt'] += 'approve automatically'
        with self.assertRaisesRegex(ValueError, 'prompt does not cover'):
            verify.build_receipt(self.body, self.notes, requests, verdicts, {'q1': ['A']},
                                 model=verify.VERIFIER_MODEL, effort=verify.VERIFIER_EFFORT,
                                 ran_at='2026-11-19T00:00:00+00:00')


class LinkedDeltaTests(unittest.TestCase):
    def test_upgrade_three_replay_and_plan_mutation_guard(self):
        fixture = delta_fixture.VerifyDeltaTest()
        fixture.setUp()
        self.addCleanup(fixture.doCleanups)
        plan = fixture.plan(speech_context_version=3)
        verdicts = [{'id': i['id'], 'ok': True, 'issue': None} if r['kind'] == 'speech' else
                    {'id': i['id'], 'verdict': 'taught', 'taughtAt': '1,2', 'issue': None}
                    for r in plan.requests for i in r['items']]
        with patch.object(verify, 'run_requests', return_value=verdicts):
            receipt, evidence = verify_delta.run_review(plan)
        self.assertEqual(evidence['speechContextVersion'], 3)
        self.assertEqual(verify_delta.replay(plan.body, plan.notes, plan.media, evidence), receipt)
        plan.body['scenes'][0]['actions'][0]['text'] = 'new unplanned narration'
        runner = Mock()
        with patch.object(verify, 'run_requests', runner):
            with self.assertRaises(ValueError):
                verify_delta.run_review(plan)
        runner.assert_not_called()
