"""Pure preparation tests, never Native execution or a model receipt."""
from copy import deepcopy
from io import BytesIO
import json
from pathlib import Path
import shutil
import struct
import tempfile
import types
import unittest
from unittest.mock import Mock, patch
import wave

from courseware.tools import authored_action_excerpt as excerpt, build


class OriginalExcerptPreparationTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name).resolve()
        self.source = self.root / 'courseware/lessons/fixture'
        self.source.parent.mkdir(parents=True)
        shutil.copytree(Path(__file__).parent / 'fixtures/build_lesson', self.source)
        lesson_file = self.source / 'lesson.json'
        lesson = json.loads(lesson_file.read_bytes())
        lesson['scenes'][1]['script'] = [
            {'say': 'Watch first.'}, {'setState': {'demo': True, 'pause': True, 'level': 1}},
            {'highlight': '#go'}, {'say': 'This is the target.'},
            {'setState': {'pause': False}, 'waitForDemoResult': True},
            {'say': 'This is the result.'}, {'setState': {'demo': False, 'pause': False, 'level': 1}},
            {'say': 'Now you try.'}]
        lesson_file.write_text(json.dumps(lesson, ensure_ascii=False))
        (self.source / 'pages/play.js').write_text("K.ready({title:'Start'});K.game(K.gameTemplates.fallingTiles({levels:[{total:10}]}));")
        (self.source / 'official-notes.json').write_text('{}')
        self.work = self.root / 'output/courseware-lessons/fixture/readable'
        self.voiced = self.work.parent / 'voiced'
        self.voiced.mkdir(parents=True)
        self.draft = build.prepare(self.source, self.work, stage_id='fixture-source', now_ms=123)
        shutil.copytree(self.work / 'media', self.voiced / 'media')
        stream = BytesIO()
        with wave.open(stream, 'wb') as output:
            output.setnchannels(1); output.setsampwidth(2); output.setframerate(24000)
            output.writeframes(b'\0\0' * 12000)
        wav = stream.getvalue()
        filename = 'tts-fixture-' + excerpt.digest(wav) + '.wav'
        (self.voiced / 'media' / filename).write_bytes(wav)
        files = {line['id']: filename for line in self.draft['lines']}
        self.body = build.finish(self.draft, self.voiced, files)
        self.workspace = self.root / 'disposable'; self.workspace.mkdir(mode=0o700)

    def prepare(self, **changes):
        args = dict(source=self.source, work=self.work, body_path=self.voiced / 'body.json',
            draft_sha256=excerpt.file_ref(self.work / 'draft.json')['sha256'],
            body_sha256=excerpt.file_ref(self.voiced / 'body.json')['sha256'],
            notes_sha256=excerpt.file_ref(self.source / 'official-notes.json')['sha256'],
            through=[('scene-play', 'play-8')], highlights=[('scene-play', 'play-3')],
            workspace=self.workspace, root=self.root)
        return excerpt.prepare_excerpt(**(args | changes))

    def test_sibling_body_exact_pcm_finish_and_unmodified_inputs(self):
        before = {str(p): p.read_bytes() for p in self.root.rglob('*') if p.is_file()}
        payload = self.prepare()
        self.assertEqual({str(p): p.read_bytes() for p in self.root.rglob('*') if p.is_file()}, before)
        self.assertEqual(list(self.workspace.iterdir()), [])
        binding = payload['sourceBinding']
        self.assertEqual(binding['work'], str(self.work))
        self.assertEqual(binding['body']['path'], str(self.voiced / 'body.json'))
        self.assertTrue(any(p['path'].endswith('.wav') for p in binding['files']))
        scene = next(s for s in payload['classroom']['scenes'] if s['id'] == 'scene-play')
        self.assertEqual([a['id'] for a in scene['actions']], [a['id'] for a in self.body['scenes'][1]['actions']])
        self.assertTrue(all(not s['actions'] for s in payload['classroom']['scenes'] if s['id'] != 'scene-play'))
        for row in payload['originalRecordings']:
            self.assertEqual(row['servedAudioPath'], '/api/classroom-media/' + payload['release']['classroomId'] + '/audio/' + row['wave']['sha256'] + '.wav')

    def test_first_goal_projection_keeps_registration_order_and_original_source_bytes(self):
        path = self.source / 'lesson.json'
        lesson = json.loads(path.read_bytes())
        scene = lesson['scenes'][1]
        scene['script'].extend([{'say': 'Find the first card.'}, {'say': 'This round is complete.'}])
        scene['gameAudioVersion'] = 2
        scene['gameAudio'] = {'later-card': 'play-8', 'first-card': 'play-9', 'round-done': 'play-10'}
        path.write_text(json.dumps(lesson))
        self.draft = build.prepare(self.source, self.work, stage_id='fixture-source', now_ms=123)
        filename = next((self.voiced / 'media').glob('*.wav')).name
        self.body = build.finish(self.draft, self.voiced, {line['id']: filename for line in self.draft['lines']})
        plan = {'schemaVersion': excerpt.prevoice.INTERACTION_SCHEMA, 'scenes': [{'sceneId': 'scene-play',
            'steps': [{'input': 'left', 'holdMs': 90, 'settleMs': 380}],
            'captures': [{'afterStep': 0, 'phase': 'player-initial'}]}]}
        before = {str(p): p.read_bytes() for p in self.root.rglob('*') if p.is_file()}
        payload = self.prepare(interaction_plan=plan, capture_success_cues=[('scene-play', 'round-done')],
                               first_game_goals=[('scene-play', 'first-card')])
        case = payload['cases'][0]
        self.assertEqual(case['firstGameGoal']['goalOrdinal'], 9)
        self.assertEqual(case['firstGameGoal']['linearExcludedActionIds'], ['play-8'])
        self.assertEqual(case['originalScene'], self.body['scenes'][1])
        public_scene = next(s for s in payload['classroom']['scenes'] if s['id'] == 'scene-play')
        self.assertEqual([a['id'] for a in public_scene['actions']], [a['id'] for a in case['originalScene']['actions']])
        self.assertEqual({row['actionId'] for row in payload['originalRecordings']},
                         {'play-1', 'play-4', 'play-6', 'play-8', 'play-9', 'play-10'})
        self.assertEqual({str(p): p.read_bytes() for p in self.root.rglob('*') if p.is_file()}, before)

    def test_no_configuration_database_or_provider_construction(self):
        database = types.ModuleType('core.database'); database.Database = Mock(side_effect=AssertionError('DB'))
        config = types.ModuleType('core.config'); config.AppConfig = Mock(side_effect=AssertionError('config'))
        with patch.dict('sys.modules', {'core.database': database, 'core.config': config}):
            self.prepare()
        database.Database.assert_not_called(); config.AppConfig.assert_not_called()

    def test_stale_voiced_body_cannot_be_normalized_into_success(self):
        path = self.voiced / 'body.json'; body = deepcopy(self.body)
        body['scenes'][1]['actions'][0]['audioUrl'] = body['scenes'][1]['actions'][0]['audioUrl'].replace('tts-', 'different-')
        path.write_text(json.dumps(body))
        with self.assertRaises(ValueError): self.prepare()

    def test_changed_pcm_rejected_before_projection(self):
        wav = next((self.voiced / 'media').glob('*.wav')); wav.write_bytes(b'not PCM')
        with self.assertRaisesRegex(ValueError, 'WAV|PCM'): self.prepare()

    def test_valid_pcm_changed_under_original_hash_filename_is_not_original_audio(self):
        wav = next((self.voiced / 'media').glob('*.wav'))
        changed = bytearray(wav.read_bytes()); changed[44] ^= 1; wav.write_bytes(changed)
        excerpt.pcm_metadata(changed)  # Still a valid 500ms PCM; provenance is wrong.
        with self.assertRaisesRegex(ValueError, 'filename SHA'):
            self.prepare()

    def test_source_change_and_wrong_hash_reject(self):
        with self.assertRaisesRegex(ValueError, 'Frozen SHA'): self.prepare(body_sha256='0' * 64)
        path = self.source / 'lesson.json'; lesson = json.loads(path.read_bytes()); lesson['title'] += 'changed'
        path.write_text(json.dumps(lesson))
        with self.assertRaisesRegex(ValueError, 'compilation'): self.prepare()

    def test_quiz_slide_skipped_and_unselected_highlight_reject(self):
        for through, highlights in [([('scene-intro', 'intro-1')], []), ([('scene-quiz', 'quiz_speech_1')], []),
                ([('scene-play', 'play-2')], [('scene-play', 'play-3')]),
                ([('scene-play', 'play-8'), ('scene-play', 'play-8')], [])]:
            with self.subTest(through=through), self.assertRaises(ValueError):
                self.prepare(through=through, highlights=highlights)

    def test_interaction_requires_original_handoff_and_selected_scene(self):
        plan = {'schemaVersion': excerpt.prevoice.INTERACTION_SCHEMA, 'scenes': [{'sceneId': 'scene-play',
            'steps': [{'input': 'left', 'holdMs': 90, 'settleMs': 380}],
            'captures': [{'afterStep': 0, 'phase': 'player-initial'}, {'afterStep': 1, 'phase': 'player-result'}]}]}
        self.assertEqual(self.prepare(interaction_plan=plan)['interactionPlan'], plan)
        plan['scenes'][0]['sceneId'] = 'scene-unknown'
        with self.assertRaises(ValueError): self.prepare(interaction_plan=plan)

    def test_symlinked_explicit_body_rejected(self):
        alias = self.voiced / 'body-alias.json'; alias.symlink_to(self.voiced / 'body.json')
        with self.assertRaises(ValueError): self.prepare(body_path=alias)

    def test_pcm_metadata_and_duration_are_real(self):
        raw = next((self.voiced / 'media').glob('*.wav')).read_bytes()
        self.assertEqual(excerpt.pcm_metadata(raw), {'channels': 1, 'sampleWidth': 2,
            'sampleRate': 24000, 'frames': 12000, 'durationMs': 500.0})

    def test_absent_and_empty_speech_option_keep_the_default_projection_exactly_equal(self):
        default = self.prepare()
        self.assertEqual(self.prepare(capture_speeches=[]), default)
        self.assertNotIn('speechCaptureSpecs', default['cases'][0])
        self.assertEqual(set(default['cases'][0]), {'sceneId', 'throughOrdinal', 'highlightActionIds',
            'originalScene', 'authoredSceneSha256', 'authoredContentSha256'})

    def test_capture_speech_keeps_original_actions_and_derives_original_teacher_triggers(self):
        default = self.prepare()
        selected = self.prepare(capture_speeches=[('scene-play', 'play-4'), ('scene-play', 'play-6')])
        self.assertEqual(default['sourceBinding'], selected['sourceBinding'])
        self.assertEqual(default['cases'][0]['originalScene'], selected['cases'][0]['originalScene'])
        self.assertEqual(selected['cases'][0]['speechCaptureSpecs'], [
            {'speechActionId': 'play-4', 'triggerActionId': 'play-3', 'phase': 'authored-highlight', 'teacherPhase': 'initial'},
            {'speechActionId': 'play-6', 'triggerActionId': 'play-5', 'phase': 'teacher-first-result', 'teacherPhase': 'first-result'}])
        self.assertEqual([a['id'] for a in selected['classroom']['scenes'][1]['actions']],
                         [a['id'] for a in default['classroom']['scenes'][1]['actions']])

    def test_capture_speech_rejects_unknown_scene_non_speech_outside_prefix_and_player_narration(self):
        for requested in [[('scene-other', 'play-4')], [('scene-play', 'play-3')],
                          [('scene-play', 'play-1')], [('scene-play', 'play-8')],
                          [('scene-play', 'play-4'), ('scene-play', 'play-4')]]:
            with self.subTest(requested=requested), self.assertRaises(ValueError):
                self.prepare(capture_speeches=requested)
        with self.assertRaises(ValueError):
            self.prepare(through=[('scene-play', 'play-4')], capture_speeches=[('scene-play', 'play-6')])

    def test_game_managed_cue_cannot_be_relabelled_as_an_ordinary_teacher_speech(self):
        with patch('courseware.tools.game_audio.game_only_speech_ids', return_value={('scene-play', 'play-4')}):
            with self.assertRaisesRegex(ValueError, 'ordinary speech'):
                self.prepare(capture_speeches=[('scene-play', 'play-4')])

    def test_original_streaming_header_uses_actual_pcm_without_rewriting(self):
        raw = bytearray(next((self.voiced / 'media').glob('*.wav')).read_bytes())
        struct.pack_into('<I', raw, 4, 0x7fffffbf)
        struct.pack_into('<I', raw, 40, 0x7fffff9b)
        self.assertEqual(excerpt.pcm_metadata(raw)['durationMs'], 500.0)
        self.assertEqual(struct.unpack_from('<I', raw, 4)[0], 0x7fffffbf)
        with self.assertRaises(ValueError):
            excerpt.pcm_metadata(raw[:-1])
        canonical = next((self.voiced / 'media').glob('*.wav')).read_bytes()
        with self.assertRaisesRegex(ValueError, 'Truncated'):
            excerpt.pcm_metadata(canonical[:-2])


if __name__ == '__main__':
    unittest.main()
