import hashlib
import io
import json
from pathlib import Path
import shutil
import tempfile
import unittest
import wave

from PIL import Image

from courseware.tools import build, check


FIXTURE = Path(__file__).parent / 'fixtures' / 'build_lesson'


class BuildTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.lesson = self.root / 'lesson'
        shutil.copytree(FIXTURE, self.lesson)
        self.out = self.root / 'out'

    def prepare(self):
        return build.prepare(self.lesson, self.out, stage_id='stage-test', now_ms=123)

    def change(self, edit):
        path = self.lesson / 'lesson.json'
        lesson = json.loads(path.read_text(encoding='utf-8'))
        edit(lesson)
        path.write_text(json.dumps(lesson), encoding='utf-8')

    def clips(self, draft):
        files = {}
        for line in draft['lines']:
            data = line['id'].encode()
            name = 'tts-' + line['id'] + '-' + hashlib.sha256(data).hexdigest() + '.wav'
            (self.out / 'media' / name).write_bytes(data)
            files[line['id']] = name
        return files

    def test_prepare_finish_and_determinism(self):
        draft = self.prepare()
        scenes = draft['body']['scenes']
        self.assertEqual([s['type'] for s in scenes], ['slide', 'interactive', 'quiz'])
        self.assertEqual([s['order'] for s in scenes], [1, 2, 3])
        self.assertEqual([s['id'] for s in scenes], ['scene-intro', 'scene-play', 'scene-quiz'])
        self.assertEqual(draft['body']['stage']['agentIds'], ['gen-teacher', 'gen-student'])
        self.assertEqual([line['id'] for line in draft['lines']], ['intro-1', 'play-1', 'play-3', 'play-5', 'quiz_speech_1', 'quiz_speech_2', 'quiz_speech_3'])
        self.assertTrue(all(line['voice'] == 'Ethan' for line in draft['lines']))
        digest = hashlib.sha256((self.lesson / 'assets/picture.png').read_bytes()).hexdigest()
        url = '/api/classroom-media/stage-test/media/pic-' + digest + '.png'
        self.assertTrue((self.out / 'media' / ('pic-' + digest + '.png')).is_file())
        html = scenes[1]['content']['html']
        self.assertIn("K.ready({img:'" + url + "',", html)
        self.assertIn(url, html)
        self.assertNotIn('__IMG:', html)
        files = self.clips(draft)
        (self.out / 'media' / 'pic-unused.png').write_bytes(b'unused')
        (self.out / 'media' / 'keep.txt').write_text('keep')
        body = build.finish(draft, self.out, files)
        self.assertFalse((self.out / 'media' / 'pic-unused.png').exists())
        self.assertTrue((self.out / 'media' / 'keep.txt').exists())
        self.assertEqual([i for i in check.check_classroom(body, self.out / 'media', roster=draft['roster'], grade=1) if i['severity'] == 'error'], [])
        first = (self.out / 'body.json').read_bytes()
        build.finish(self.prepare(), self.out, files)
        self.assertEqual(first, (self.out / 'body.json').read_bytes())

    def test_error_codes(self):
        cases = [
            ('lesson_invalid', lambda x: x.update(grade=0)),
            ('roster_invalid', lambda x: x['roster']['teacher'].update(voice='Cherry')),
            ('image_missing', lambda x: x['images']['picture'].update(file='assets/missing.png')),
            ('page_missing', lambda x: x['scenes'][1].update(page='missing')),
            ('template_failed', lambda x: x['scenes'][0].update(template='missing')),
            ('target_missing', lambda x: x['scenes'][0]['script'].append({'laser':'missing'})),
            ('quiz_invalid', lambda x: x['scenes'][2]['questions'][0].update(skill='')),
        ]
        original = (self.lesson / 'lesson.json').read_text()
        for code, edit in cases:
            with self.subTest(code=code):
                (self.lesson / 'lesson.json').write_text(original)
                self.change(edit)
                with self.assertRaises(build.BuildError) as caught:
                    self.prepare()
                self.assertEqual(caught.exception.args[0], code)
        (self.lesson / 'lesson.json').write_text(original)
        play_html = (self.lesson / 'pages/play.html').read_text()
        (self.lesson / 'pages/play.html').write_text(play_html + '<div id="dots"></div>')
        with self.assertRaises(build.BuildError) as caught:
            self.prepare()
        self.assertEqual(caught.exception.args[0], 'id_reserved')
        self.assertIn('dots', caught.exception.args[1])
        (self.lesson / 'pages/play.html').write_text(play_html)
        (self.lesson / 'pages/play.js').write_text('var step = 1;')
        with self.assertRaises(build.BuildError) as caught:
            self.prepare()
        self.assertEqual(caught.exception.args[0], 'start_overlay_missing')
        (self.lesson / 'pages/play.js').write_text((FIXTURE / 'pages/play.js').read_text())
        draft = self.prepare()
        with self.assertRaises(build.BuildError) as caught:
            build.finish(draft, self.out, {})
        self.assertEqual(caught.exception.args[0], 'audio_missing')

    def test_build_passes_the_opt_in_only_to_a_teacher_demo_state(self):
        self.change(lambda lesson: lesson['scenes'][1]['script'].append(
            {'setState': {'pause': False}, 'waitForDemoResult': True}))
        actions = self.prepare()['body']['scenes'][1]['actions']
        self.assertEqual(actions[-1], {'id': actions[-1]['id'], 'type': 'widget_setState',
                                      'state': {'pause': False}, 'waitForDemoResult': True})
        self.assertTrue(all('waitForDemoResult' not in action for action in actions[:-1]))
        self.change(lambda lesson: lesson['scenes'][1]['script'][-1].update(setState={'demo': False}))
        with self.assertRaisesRegex(build.BuildError, 'waitForDemoResult'):
            self.prepare()

    def test_held_demo_binds_a_registered_recording_and_rejects_missing_hold(self):
        (self.lesson / 'pages/play.js').write_text("K.game({demoOnce: true, draw() {}}); K.ready({title:'开始'});")
        recording = self.lesson / 'assets/held.wav'
        with wave.open(str(recording), 'wb') as file:
            file.setparams((1, 2, 24000, 0, 'NONE', 'not compressed'))
            file.writeframes(b'\0\0' * 240)
        sha256 = hashlib.sha256(recording.read_bytes()).hexdigest()

        def add_cue(lesson):
            lesson['audio'] = {'first-demo': {'file': 'assets/held.wav', 'sha256': sha256}}
            lesson['scenes'][1]['script'] += [
                {'setState': {'demo': True, 'pause': True, 'level': 1}},
                {'setState': {'pause': False}, 'waitForDemoResult': True, 'demoRecording': 'first-demo'},
            ]
        self.change(add_cue)
        draft = self.prepare()
        body = build.finish(draft, self.out, self.clips(draft))
        action = body['scenes'][1]['actions'][-1]
        self.assertEqual(action['demoRecording'], {
            'sha256': sha256,
            'audioUrl': f'/api/classroom-media/stage-test/media/recording-{sha256}.wav',
        })
        self.assertEqual((self.out / 'media' / f'recording-{sha256}.wav').read_bytes(), recording.read_bytes())
        self.assertNotIn('widget_demo_recording_invalid', {i['code'] for i in check.check_classroom(body, self.out / 'media')})
        self.change(lambda lesson: lesson['scenes'][1]['script'][-1].update(demoRecording='unknown'))
        with self.assertRaisesRegex(build.BuildError, 'audio_asset_missing'):
            self.prepare()
        self.change(lambda lesson: lesson['scenes'][1]['script'].pop(-2))
        with self.assertRaisesRegex(build.BuildError, 'requires a held first demonstration'):
            self.prepare()

    def test_a_line_can_be_spoken_by_a_companion_with_its_own_voice(self):
        def add_lines(lesson):
            scene = lesson['scenes'][0]
            scene['script'] += [{'say': '小满问：为什么要数一数？', 'by': 'xiaoman'}, {'say': '站长猫头鹰提醒我们：数到几就是几。', 'by': 'owl'}]
        self.change(add_lines)
        draft = self.prepare()
        voices = {line['text'][:2]: line['voice'] for line in draft['lines']}
        self.assertEqual((voices['小满'], voices['站长']), ('Aiden', 'Cherry'))
        self.assertEqual(next(l['voice'] for l in draft['lines'] if l['id'] == 'intro-1'), 'Ethan')
        self.assertEqual(draft['body']['stage']['agentIds'], ['gen-teacher', 'gen-student', 'gen-owl', 'gen-xiaoman'])
        self.assertEqual(draft['roster']['小满'], 'male')
        speech = [a for s in draft['body']['scenes'] for a in s['actions'] if a['type'] == 'speech' and a['text'].startswith('小满')]
        self.assertNotIn('agentId', speech[0])

    def test_a_companion_line_must_name_its_speaker_and_the_speaker_must_exist(self):
        self.change(lambda lesson: lesson['scenes'][0]['script'].append({'say': '为什么要数一数？', 'by': 'xiaoman'}))
        with self.assertRaises(build.BuildError) as caught:
            self.prepare()
        self.assertEqual(caught.exception.args[0], 'speaker_unnamed')
        self.change(lambda lesson: lesson['scenes'][0]['script'].__setitem__(-1, {'say': '小满问：为什么？', 'by': 'nobody'}))
        with self.assertRaises(build.BuildError) as caught:
            self.prepare()
        self.assertEqual(caught.exception.args[0], 'roster_invalid')
        self.change(lambda lesson: lesson['scenes'][0]['script'].__setitem__(-1, {'highlight': '#x', 'by': 'owl'}))
        with self.assertRaises(build.BuildError) as caught:
            self.prepare()
        self.assertEqual(caught.exception.args[0], 'lesson_invalid')

    def test_quiz_options_can_use_a_lesson_picture(self):
        def use_picture(lesson):
            quiz = next(s for s in lesson['scenes'] if s['type'] == 'quiz')
            quiz['questions'][0]['options']['A']['visual'] = {'kind': 'asset', 'image': 'picture', 'alt': '一幅图'}
        self.change(use_picture)
        draft = self.prepare()
        quiz = next(s for s in draft['body']['scenes'] if s['type'] == 'quiz')
        visual = quiz['content']['questions'][0]['optionVisuals']['A']
        self.assertEqual(visual['kind'], 'image')
        self.assertEqual(visual['alt'], '一幅图')
        self.assertRegex(visual['src'], r'^/api/classroom-media/stage-test/media/pic-[0-9a-f]{64}\.png$')
        self.assertTrue((self.out / 'media' / visual['src'].rsplit('/', 1)[1]).is_file())

        def unknown_picture(lesson):
            quiz = next(s for s in lesson['scenes'] if s['type'] == 'quiz')
            quiz['questions'][0]['options']['A']['visual']['image'] = 'missing'
        self.change(unknown_picture)
        with self.assertRaises(build.BuildError) as caught:
            self.prepare()
        self.assertEqual(caught.exception.args[0], 'image_missing')

    def test_quiz_script_order_and_invalid_beats(self):
        self.change(lambda lesson: lesson['scenes'][2].update(script=[{'say': '先看一看'}, {'discuss': {'by': 'student', 'topic': '数量', 'prompt': '说一说'}}]))
        draft = self.prepare()
        actions = draft['body']['scenes'][2]['actions']
        self.assertEqual([a['id'] for a in actions[:3]], ['quiz-1', 'quiz-2', 'quiz_speech_1'])
        self.assertIn('quiz-1', [line['id'] for line in draft['lines']])
        self.change(lambda lesson: lesson['scenes'][2].update(script=[{'say': '看', 'laser': 'x'}]))
        with self.assertRaises(build.BuildError) as caught:
            self.prepare()
        self.assertEqual(caught.exception.args[0], 'lesson_invalid')
        self.change(lambda lesson: lesson['scenes'][2].update(script=[{'discuss': {'by': 'teacher', 'topic': '数量', 'prompt': '说'}}]))
        with self.assertRaises(build.BuildError) as caught:
            self.prepare()
        self.assertEqual(caught.exception.args[0], 'roster_invalid')

    def png_asset(self):
        output = io.BytesIO()
        Image.new('RGB', (32, 24), '#c07838').save(output, format='PNG')
        raw = output.getvalue()
        (self.lesson / 'assets/picture.png').write_bytes(raw)
        return raw

    def test_file_image_can_keep_either_exact_png_digest_name(self):
        raw = self.png_asset()
        sha = hashlib.sha256(raw).hexdigest()
        for name in (sha + '.png', 'pic-' + sha + '.png'):
            with self.subTest(name=name):
                self.out = self.root / name.removesuffix('.png')
                def edit(lesson):
                    lesson['images']['picture']['mediaName'] = name
                    lesson['scenes'][2]['questions'][0]['options']['A']['visual'] = {
                        'kind': 'asset', 'image': 'picture', 'alt': '原图'}
                self.change(edit)
                draft = self.prepare()
                url = '/api/classroom-media/stage-test/media/' + name
                self.assertIn(url, draft['body']['scenes'][1]['content']['html'])
                visual = draft['body']['scenes'][2]['content']['questions'][0]['optionVisuals']['A']
                self.assertEqual(visual, {'kind': 'image', 'src': url, 'alt': '原图'})
                self.assertEqual((self.out / 'media' / name).read_bytes(), raw)
                body = build.finish(draft, self.out, self.clips(draft))
                self.assertEqual(body['scenes'][2]['content']['questions'][0]['optionVisuals']['A'], visual)
                self.assertEqual((self.out / 'media' / name).read_bytes(), raw)

    def test_file_image_media_name_is_opt_in_and_default_remains_prefixed(self):
        raw = self.png_asset()
        draft = self.prepare()
        name = 'pic-' + hashlib.sha256(raw).hexdigest() + '.png'
        self.assertEqual((self.out / 'media' / name).read_bytes(), raw)
        self.assertIn('/media/' + name, draft['body']['scenes'][1]['content']['html'])

    def test_file_image_media_name_rejects_forgery_types_and_paths(self):
        raw = self.png_asset()
        sha = hashlib.sha256(raw).hexdigest()
        bad = [None, True, 7, [], {}, '', '0' * 64 + '.png', sha.upper() + '.png',
               sha + '.PNG', sha + '.jpg', sha + '.png?x=1', sha + '.png\n',
               '../' + sha + '.png', '/' + sha + '.png', 'media/' + sha + '.png',
               '..\\' + sha + '.png', '%2f' + sha + '.png']
        for value in bad:
            with self.subTest(value=value):
                self.change(lambda lesson: lesson['images']['picture'].update(mediaName=value))
                with self.assertRaises(build.BuildError) as caught:
                    self.prepare()
                self.assertEqual(caught.exception.args[0], 'image_missing')
        self.assertFalse((self.out / (sha + '.png')).exists())

    def test_media_name_cannot_enable_non_png_or_other_image_types(self):
        raw = self.png_asset()
        fake = b'\x89PNG\r\n\x1a\n' + b'\0\0\0\rIHDR' + (32).to_bytes(4, 'big') + (24).to_bytes(4, 'big')
        output = io.BytesIO()
        Image.new('RGB', (32, 24)).save(output, format='JPEG')
        for data in (b'not a PNG', output.getvalue(), fake):
            with self.subTest(data=data[:8]):
                (self.lesson / 'assets/picture.png').write_bytes(data)
                self.change(lambda lesson: lesson['images']['picture'].update(
                    mediaName=hashlib.sha256(data).hexdigest() + '.png'))
                with self.assertRaises(build.BuildError) as caught:
                    self.prepare()
                self.assertEqual(caught.exception.args[0], 'image_missing')
        (self.lesson / 'assets/picture.png').write_bytes(raw)
        self.change(lambda lesson: lesson['images'].update(picture={
            'glyph': {'text': '字'}, 'mediaName': hashlib.sha256(raw).hexdigest() + '.png'}))
        with self.assertRaises(build.BuildError) as caught:
            self.prepare()
        self.assertEqual(caught.exception.args[0], 'image_missing')

    def test_cli_round_trip(self):
        self.assertEqual(build.main(['prepare', '--lesson', str(self.lesson), '--out', str(self.out), '--stage-id', 'stage-test', '--now-ms', '123']), 0)
        draft = json.loads((self.out / 'draft.json').read_text())
        audio = self.root / 'audio.json'
        audio.write_text(json.dumps({'files': self.clips(draft)}))
        self.assertEqual(build.main(['finish', '--out', str(self.out), '--audio', str(audio)]), 0)
        self.assertTrue((self.out / 'body.json').is_file())

    def test_build_lesson_injects_voice(self):
        def voice(lines):
            return {'files': self.clips({'lines': lines})}
        body = build.build_lesson(self.lesson, self.out, stage_id='stage-test', voice=voice, now_ms=123)
        self.assertTrue(body['scenes'][0]['actions'][0]['audioUrl'])


if __name__ == '__main__':
    unittest.main()
