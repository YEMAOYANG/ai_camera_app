from copy import deepcopy
from contextlib import redirect_stderr
import hashlib
from io import StringIO
import json
from pathlib import Path
import shutil
import tempfile
import unittest

from backend.content.textbook_interactive_narration import bind_interactive_audio, interactive_cues
from courseware.tools import build, check, game_audio, preview, verify


class GameAudioTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name)
        self.lesson = root / 'lesson'
        self.out = root / 'out'
        shutil.copytree(Path(__file__).parent / 'fixtures' / 'build_lesson', self.lesson)
        page = self.lesson / 'pages' / 'play.js'
        page.write_text(page.read_text() + '\nK.game({});\n')
        self.spec = json.loads((self.lesson / 'lesson.json').read_text())
        self.spec['scenes'][1]['gameAudio'] = {'listen': 'intro-1'}

    def prepare(self):
        (self.lesson / 'lesson.json').write_text(json.dumps(self.spec))
        return build.prepare(self.lesson, self.out, stage_id='stage-test', now_ms=123)

    def finish(self, draft):
        clips = {}
        for line in draft['lines']:
            raw = line['id'].encode()
            name = f"tts-{line['id']}-{hashlib.sha256(raw).hexdigest()}.wav"
            (self.out / 'media' / name).write_bytes(raw)
            clips[line['id']] = name
        return build.finish(draft, self.out, clips)

    def test_game_reuses_an_existing_line_and_preserves_prevoice_review(self):
        self.spec['scenes'][0]['script'][0]['say'] = 'Look <here>!'
        draft = self.prepare()
        source = draft['body']['scenes'][1]['content']['html']
        self.assertIn(r'Look \u003chere>!', source)
        self.assertEqual(interactive_cues(source), [{'id': 'listen', 'text': 'Look <here>!'}])
        self.assertEqual(len(draft['lines']), 7)
        before = verify.evidence_input_hash(draft['body'], [])
        final = self.finish(draft)
        action = final['scenes'][0]['actions'][0]
        html = final['scenes'][1]['content']['html']
        self.assertIn(f'const clips={{"listen":"{action["audioUrl"]}"}};let active=null;', html)
        self.assertEqual(verify.evidence_input_hash(final, []), before)
        self.assertFalse(any(i['code'] == 'game_audio_invalid' for i in check.check_classroom(final)))

    def test_wrong_recording_or_unbound_finished_body_is_rejected(self):
        draft = self.prepare()
        final = self.finish(draft)
        for wrong in ('/api/classroom-media/another/media/tts.wav',
                      final['scenes'][1]['actions'][0]['audioUrl'], None):
            with self.subTest(wrong=wrong):
                changed = deepcopy(final)
                html = changed['scenes'][1]['content']['html']
                correct = final['scenes'][0]['actions'][0]['audioUrl']
                changed['scenes'][1]['content']['html'] = (
                    html.replace(correct, wrong) if wrong else draft['body']['scenes'][1]['content']['html'])
                self.assertTrue(any(i['code'] == 'game_audio_invalid' for i in check.check_classroom(changed)))
                with self.assertRaises(ValueError):
                    verify.evidence_input_hash(changed, [])

    def test_new_rendering_coalesces_identical_cues_and_legacy_rendering_replays_without_rebinding(self):
        draft = self.prepare()
        voiced = self.finish(draft)
        legacy = deepcopy(voiced)
        audio_url = voiced['scenes'][0]['actions'][0]['audioUrl']
        source = draft['body']['scenes'][1]['content']['html']
        old_html = bind_interactive_audio(source, {'listen': audio_url}, 'stage-test', source_media=True)
        current = voiced['scenes'][1]['content']['html']
        self.assertNotEqual(current, old_html)
        self.assertIn('if(activeCue===cueId)return true', current)
        legacy['scenes'][1]['content']['html'] = old_html
        game_audio.verify_recordings(legacy)
        game_audio.bind_recordings(legacy)
        self.assertEqual(legacy['scenes'][1]['content']['html'], old_html)
        self.assertEqual(verify._evidence_body(voiced), verify._evidence_body(legacy))
        altered = deepcopy(voiced)
        altered['scenes'][1]['content']['html'] = current.replace('if(activeCue===cueId)return true',
                                                                  'if(activeCue===cueId)return false')
        with self.assertRaisesRegex(ValueError, 'interactive_audio_helper_changed'):
            game_audio.verify_recordings(altered)

    def test_prevoice_game_cue_is_checked_without_changing_the_draft(self):
        draft = self.prepare()
        pristine = deepcopy(draft)
        before_voice = (set(), set())
        self.assertFalse(any(i['code'] == 'game_audio_invalid' for i in
                             check.check_classroom(draft['body'], pending_audio=before_voice)))
        self.assertEqual(draft, pristine)
        scene = draft['body']['scenes'][1]
        scene['content']['html'] = scene['content']['html'].replace('"speechId":"intro-1"',
                                                                  '"speechId":"nonexistent"')
        self.assertTrue(any(i['code'] == 'game_audio_invalid' for i in
                            check.check_classroom(draft['body'], pending_audio=before_voice)))

    def test_private_preview_retargets_both_uses_of_the_same_recording(self):
        self.finish(self.prepare())
        classrooms = self.out.parent / 'classrooms'
        saved = []

        def save(_url, payload):
            saved.append(payload)
            return 200, b'{}'

        preview.stage_preview(self.out, classrooms, stage_id='private-preview', post=save)
        teacher, game, _ = saved[0]['scenes']
        clip = teacher['actions'][0]['audioUrl']
        self.assertTrue(clip.startswith('/api/classroom-media/private-preview/media/'))
        self.assertIn(f'const clips={{"listen":"{clip}"}};let active=null;', game['content']['html'])
        self.assertEqual((classrooms / 'private-preview' / 'media' / clip.rsplit('/', 1)[1]).read_bytes(),
                         b'intro-1')

    def test_author_cannot_reference_missing_same_scene_or_duplicate_speech(self):
        for action in ('absent-1', 'play-1', 'intro-2', 'quiz_speech_1'):
            with self.subTest(action=action):
                self.spec['scenes'][1]['gameAudio']['listen'] = action
                with self.assertRaisesRegex(build.BuildError, 'game_audio_invalid'):
                    self.prepare()
        self.spec['scenes'][1]['gameAudio']['listen'] = 'intro-1'
        self.spec['scenes'][1]['script'][0]['say'] = self.spec['scenes'][0]['script'][0]['say']
        with self.assertRaisesRegex(build.BuildError, 'game_audio_invalid'):
            self.prepare()

    def add_local_cue(self, text='等图卡停稳，再把船开过去。', cue='help'):
        scene = self.spec['scenes'][1]
        scene['gameAudioVersion'] = 2
        scene['script'].append({'say': text})
        ident = 'play-' + str(len(scene['script']))
        scene['gameAudio'][cue] = ident
        return ident

    def test_validated_references_and_slide_warning_are_read_only_not_a_semantic_verdict(self):
        draft = self.prepare()
        before = deepcopy(draft)
        refs = game_audio.cue_speech_references(draft['body'])
        self.assertEqual(refs, [{'sourceSceneId': 'scene-intro', 'sourceSceneNumber': 1,
                                'sourceSceneType': 'slide', 'sourceContentType': 'slide',
                                'speechId': 'intro-1', 'actionOrdinal': 1, 'text': '看图',
                                'targetSceneId': 'scene-play', 'targetSceneNumber': 2, 'cueId': 'listen',
                                'recordingPolicy': 'teaching-v1'}])
        warning, = game_audio.authoring_warnings(draft['body'])
        self.assertEqual((warning['code'], warning['severity']), ('game_cue_spoken_on_slide', 'warn'))
        self.assertIn(check.body_hash(draft['body']), warning['detail'])
        self.assertIn('Dual-purpose teaching can be valid', warning['detail'])
        self.assertEqual(draft, before)
        self.assertEqual(game_audio.game_only_speech_ids(draft['body']), set())

    def test_explicit_v2_local_cue_and_cross_scene_teaching_reuse_survive_voice_and_review(self):
        ident = self.add_local_cue()
        draft = self.prepare()
        before = deepcopy(draft)
        manifest = json.loads(game_audio._MANIFEST.findall(draft['body']['scenes'][1]['content']['html'])[0])
        self.assertEqual(manifest['recordingPolicy'], 'scene-or-teaching-v2')
        self.assertEqual(game_audio.game_only_speech_ids(draft['body']), {('scene-play', ident)})
        before_hash = verify.evidence_input_hash(draft['body'], [])
        final = self.finish(draft)
        game_audio.verify_recordings(final)
        self.assertEqual(verify.evidence_input_hash(final, []), before_hash)
        self.assertEqual(game_audio.game_only_speech_ids(final), {('scene-play', ident)})
        local = next(a for a in final['scenes'][1]['actions'] if a['id'] == ident)
        self.assertIn('"help":"' + local['audioUrl'] + '"', final['scenes'][1]['content']['html'])
        speeches, _, _ = verify._items(final, speech_context_version=1)
        self.assertEqual(next(item['text'] for item in speeches if item['id'] == ident), local['text'])
        self.assertEqual(draft, before)

    def test_v2_cannot_silently_own_another_identical_teacher_demonstration(self):
        self.add_local_cue(self.spec['scenes'][1]['script'][0]['say'])
        with self.assertRaisesRegex(build.BuildError, 'game_audio_invalid'):
            self.prepare()

    def test_local_cues_do_not_count_as_teacher_explanation_or_three_opening_lines(self):
        scene = self.spec['scenes'][1]
        scene['script'] = [beat for beat in scene['script'] if 'say' not in beat] + [{'say': '这句才是老师自动讲的。'}]
        for number in range(5):
            self.add_local_cue('第%d句只在游戏需要时播放，不是老师当前的讲解。' % number, 'cue-' + str(number))
        draft = self.prepare()
        issues = check.check_classroom(draft['body'], teaching=True,
                                      pending_audio=({line['id'] for line in draft['lines']}, set()))
        page_issues = [item for item in issues if item['scene'] == 2]
        thin = next(item for item in page_issues if item['code'] == 'narration_thin')
        self.assertIn('1 lines', thin['detail'])
        self.assertTrue(any(item['code'] == 'interactive_speech_missing' for item in page_issues))
        # The cues still require recordings and remain in the full G7 speech inventory.
        self.assertEqual(len(verify._items(draft['body'])[0]), len(draft['lines']))
        self.assertTrue(any(item['code'] == 'speech_audio_missing'
                            for item in check.check_classroom(draft['body'])))

    def test_invalid_policy_or_reference_never_produces_partial_structural_provenance(self):
        self.add_local_cue()
        draft = self.prepare()
        for old, new in [('scene-or-teaching-v2', 'invented-policy'), ('"speechId":"intro-1"', '"speechId":"absent-1"')]:
            changed = deepcopy(draft['body'])
            content = changed['scenes'][1]['content']
            content['html'] = content['html'].replace(old, new)
            with self.assertRaises(ValueError):
                game_audio.cue_speech_references(changed)
            self.assertTrue(any(item['code'] == 'game_audio_invalid'
                                for item in check.check_classroom(changed, pending_audio=(set(), set()))))

    def test_version_is_explicit_and_a_manifest_is_required(self):
        for version in (True, '2', 0, 3):
            with self.subTest(version=version):
                self.spec['scenes'][1]['gameAudioVersion'] = version
                with self.assertRaisesRegex(build.BuildError, 'game_audio_invalid'):
                    self.prepare()
        self.spec['scenes'][1]['gameAudioVersion'] = 2
        del self.spec['scenes'][1]['gameAudio']
        with self.assertRaisesRegex(build.BuildError, 'game_audio_invalid'):
            self.prepare()

    def test_prevoice_entry_surfaces_slide_reuse_but_final_gate_does_not_add_new_legacy_warnings(self):
        from courseware.tools.tests.test_check_prevoice import notes
        draft = self.prepare()
        issues = check.check_prevoice(draft, notes(), self.out / 'media')
        self.assertEqual([item['severity'] for item in issues if item['code'] == 'game_cue_spoken_on_slide'], ['warn'])
        final = self.finish(draft)
        self.assertFalse(any(item['code'] == 'game_cue_spoken_on_slide' for item in check.check_classroom(final)))

    def test_prepare_cli_reports_authoring_warning_without_changing_the_frozen_draft_contract(self):
        expected = self.prepare()
        errors = StringIO()
        with redirect_stderr(errors):
            self.assertEqual(build.main(['prepare', '--lesson', str(self.lesson), '--out', str(self.out),
                                         '--stage-id', 'stage-test', '--now-ms', '123']), 0)
        self.assertIn('AuthoringWarning:', errors.getvalue())
        self.assertIn('game_cue_spoken_on_slide', errors.getvalue())
        self.assertEqual(json.loads((self.out / 'draft.json').read_text()), expected)
