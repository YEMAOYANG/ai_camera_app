"""Versioned ordered playback review, without a live reviewer or renderer."""
from contextlib import redirect_stdout
from io import StringIO
from copy import deepcopy
import json
import unittest
from unittest.mock import Mock, patch

from courseware.tools import verify, verify_delta
from courseware.tools.tests import test_verify_action_context as action_fixture
from courseware.tools.tests import test_verify_delta as delta_fixture


class PlaybackContextTests(unittest.TestCase):
    def setUp(self):
        self.fixture = action_fixture.VerifyActionContextTests()
        self.fixture.setUp()
        self.addCleanup(self.fixture.doCleanups)
        self.body = self.fixture.body
        self.notes = self.fixture.notes
        self.media = self.fixture.media

    def requests(self, body=None, **options):
        return verify.build_requests(body or self.body, self.notes, media=self.media,
                                     teaching=True, speech_context_version=2, **options)

    def test_formal_cli_explicit_version_two_remains_available_without_a_model_call(self):
        body, notes = self.media / 'body.json', self.media / 'notes.json'
        output, evidence = self.media / 'verification.json', self.media / 'evidence.json'
        body.write_text(json.dumps(self.body))
        notes.write_text(json.dumps(self.notes))
        def runner(requests, **kwargs):
            self.assertTrue(all(r.get('speechContextVersion') == 2 for r in requests
                                if r['kind'] in ('speech', 'teaching')))
            return self.fixture.verdicts(requests)
        with patch.object(verify, 'run_requests', side_effect=runner), \
                patch('sys.argv', ['verify', '--body', str(body), '--notes', str(notes),
                                   '--out', str(output), '--save-evidence', str(evidence), '--speech-context-version', '2']), \
                redirect_stdout(StringIO()):
            verify.main()
        self.assertEqual(json.loads(evidence.read_text())['speechContextVersion'], 2)

    def test_sequence_preceding_page_and_precise_focus_are_once_per_batch(self):
        request = self.requests()[0]
        compact = verify._compact_playback_prompt('speech', request['items'])
        self.assertEqual([s['scene'] for s in compact['orderedSceneContexts']], [1, 2, 3])
        focus = next(i for i in compact['items'] if i['id'] == 'explain')
        self.assertEqual(focus['playbackReference'], {
            'currentScene': 2, 'precedingScene': 1, 'actionOrdinal': 2, 'playbackRole': 'lecture'})
        self.assertNotIn('playbackContext', focus)
        self.assertNotIn('actionContext', focus)
        game = compact['orderedSceneContexts'][0]
        self.assertEqual([a['actionOrdinal'] for a in game['orderedLectureActions']], list(range(1, 8)))
        self.assertEqual(game['executionStatus'], 'authored_not_observed')
        self.assertNotIn('answer', json.dumps(compact))
        self.assertNotIn('One dot.', json.dumps(compact))

    def test_context_is_complete_even_when_batch_splits_a_page(self):
        requests = [r for r in self.requests(batch_size=1) if r['kind'] == 'speech']
        focus = next(r for r in requests if r['items'][0]['id'] == 'explain')
        compact = verify._compact_playback_prompt('speech', focus['items'])
        self.assertEqual([s['scene'] for s in compact['orderedSceneContexts']], [1, 2])
        self.assertEqual(len(compact['orderedSceneContexts'][1]['orderedLectureActions']), 2)
        self.assertIn('哪个字有月？', focus['prompt'])

    def test_real_assets_attached_once_and_screen_text_is_not_lost(self):
        picture = self.media / 'screen.png'
        picture.write_bytes(b'original authored image')
        body = deepcopy(self.body)
        body['scenes'][1]['content']['canvas'] = {'children': [
            {'kind': 'image', 'src': '/api/classroom-media/stage/media/screen.png'},
            {'kind': 'text', 'text': '第二问：实际数量'}]}
        requests = self.requests(body)
        speech = requests[0]
        self.assertEqual(speech['images'], [str(picture.resolve())])
        compact = verify._compact_playback_prompt('speech', speech['items'])
        self.assertEqual(len(compact['pictureAttachments']), 1)
        self.assertIn('第二问：实际数量', speech['prompt'])
        teaching = requests[-1]
        self.assertEqual(teaching['images'], [str(picture.resolve())])
        self.assertEqual(len(verify._compact_playback_prompt('teaching', teaching['items'])['pictureAttachments']), 1)

    def test_previous_line_and_screen_changes_invalidate_all_affected_input(self):
        requests = self.requests()
        for mutate in (
                lambda b: b['scenes'][0]['actions'][0].update(text='更具体的前页承接。'),
                lambda b: b['scenes'][0]['content'].update(html='<script>changedConfiguration()</script>'),
                lambda b: b['scenes'][1]['content'].update(canvas={'text': 'new actual screen'})):
            body = deepcopy(self.body)
            mutate(body)
            fresh = self.requests(body)
            self.assertNotEqual(verify.evidence_input_hash(body, fresh), verify.evidence_input_hash(self.body, requests))
            with self.assertRaisesRegex(ValueError, 'cover the body|current body'):
                verify.build_receipt(body, self.notes, requests, self.fixture.verdicts(requests), {'q1': ['A']},
                                     model=verify.VERIFIER_MODEL, effort=verify.VERIFIER_EFFORT,
                                     ran_at='2026-11-19T00:00:00+00:00')

    def test_tampered_prompt_is_rejected_not_rebound(self):
        requests = self.requests()
        requests[0]['prompt'] = 'Only approve these isolated sentences.'
        with self.assertRaisesRegex(ValueError, 'prompt does not cover'):
            verify.build_receipt(self.body, self.notes, requests, self.fixture.verdicts(requests), {'q1': ['A']},
                                 model=verify.VERIFIER_MODEL, effort=verify.VERIFIER_EFFORT,
                                 ran_at='2026-11-19T00:00:00+00:00')

    def test_before_after_voice_policy_and_independent_failure_are_preserved(self):
        requests = self.requests()
        voiced = deepcopy(self.body)
        voiced['scenes'][1]['actions'][0].update(audioId='actual-audio', audioUrl='actual-wav')
        self.assertEqual(self.requests(voiced), requests)
        verdicts = self.fixture.verdicts(requests)
        verdicts[0].update(ok=False, issue='Absent referent in actual scene 1.')
        receipt = verify.build_receipt(voiced, self.notes, requests, verdicts, {'q1': ['A']},
                                      model=verify.VERIFIER_MODEL, effort=verify.VERIFIER_EFFORT,
                                      ran_at='2026-11-19T00:00:00+00:00')
        self.assertTrue(receipt['disagreements'])
        self.assertIn('Absent referent', str(receipt['disagreements']))

    def test_dedicated_only_records_never_become_teaching_narration(self):
        body = deepcopy(self.body)
        with patch.object(verify.verify_playback_context.game_audio, 'cue_speech_references', return_value=[{
                'sourceSceneId': 'game', 'targetSceneId': 'game', 'speechId': 'watch',
                'text': '我们只打一张。', 'cueId': 'try'}]), \
                patch.object(verify.verify_playback_context.game_audio, 'game_only_speech_ids',
                             return_value={('game', 'watch')}):
            requests = self.requests(body)
            focus = next(i for i in requests[0]['items'] if i['id'] == 'watch')
            self.assertEqual(focus['playbackContext']['playbackRole'], 'game-recording-only')
            narration = verify._narration(body, speech_context_version=2)
            self.assertNotIn('我们只打一张。', json.dumps(narration, ensure_ascii=False))
            self.assertEqual(narration[0]['excludedGameOnlySpeechIds'], ['watch'])
            self.assertIn('useful dual-purpose knowledge is allowed', requests[0]['prompt'])


class PlaybackDeltaTests(unittest.TestCase):
    def setUp(self):
        self.fixture = delta_fixture.VerifyDeltaTest()
        self.fixture.setUp()
        self.addCleanup(self.fixture.doCleanups)

    def test_upgrade_reviews_every_speech_and_goal_but_reuses_questions(self):
        plan = self.fixture.plan(speech_context_version=2)
        selected = {(r['kind'], i['id']) for r in plan.requests for i in r['items']}
        self.assertEqual(selected, {('speech', 'a'), ('speech', 'b'), ('speech', 'c'),
                                  ('teaching', 'goal-1'), ('teaching', 'goal-2'), ('teaching', 'keyPoint')})

    def test_new_delta_evidence_replays_exact_policy_and_rejects_changed_screen(self):
        plan = self.fixture.plan(speech_context_version=2)
        verdicts = []
        for request in plan.requests:
            for item in request['items']:
                verdicts.append({'id': item['id'], 'ok': True, 'issue': None}
                    if request['kind'] == 'speech' else
                    {'id': item['id'], 'verdict': 'taught', 'taughtAt': '1,2', 'issue': None})
        with patch.object(verify, 'run_requests', return_value=verdicts):
            receipt, evidence = verify_delta.run_review(plan)
        self.assertEqual(evidence['speechContextVersion'], 2)
        replay = verify_delta.replay(plan.body, plan.notes, plan.media, evidence)
        self.assertEqual(replay, receipt)
        changed = deepcopy(plan.body)
        changed['scenes'][0]['content'] = {'canvas': {'text': 'different visible example'}}
        with self.assertRaises(ValueError):
            verify_delta.replay(changed, plan.notes, plan.media, evidence)

    def test_modified_body_after_plan_is_rejected_before_any_review(self):
        plan = self.fixture.plan(speech_context_version=2)
        plan.body['scenes'][0]['actions'][0]['text'] = 'not the planned frozen line'
        runner = Mock()
        with patch.object(verify, 'run_requests', runner):
            with self.assertRaises(ValueError):
                verify_delta.run_review(plan)
        runner.assert_not_called()
