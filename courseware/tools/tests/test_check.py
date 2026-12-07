import hashlib
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from courseware.tools.check import body_hash, check_classroom, traditional
from courseware.tools.check import prevoice_listen_match_disclosure_warnings
from courseware.tools import game_audio


SAMPLE = Path(__file__).parent / 'fixtures' / 'sample_body.json'


def valid_body():
    body = json.loads(SAMPLE.read_text(encoding='utf-8'))
    body['stage']['generatedAgentConfigs'] = [{'name': 'Teacher', 'voiceConfig': {'voiceId': 'Ethan'}}]
    body['scenes'] = [
        {'type': 'slide', 'actions': [], 'content': {'canvas': {'elements': [
            {'id': 'title', 'type': 'text', 'left': 20, 'top': 20, 'width': 300, 'content': '<p style="font-size:20px">Hello</p>'}]}}},
        {'type': 'interactive', 'actions': [
            *[{'type': 'speech', 'text': 'Hello', 'audioUrl': '/api/classroom-media/stage/media/a.wav'} for _ in range(3)],
            {'type': 'widget_highlight', 'target': '#cell-2-1'},
            {'type': 'widget_reveal', 'target': '#fixed'},
            {'type': 'widget_setState', 'state': {'currentStep': 1}}],
         'content': {'html': '<style>#cv{width:1280px;height:720px;}</style><div id="fixed"></div><script>var currentStep; var id="cell-";</script>'}},
        {'type': 'quiz', 'actions': [], 'content': {'questions': [{
            'id': 'q', 'question': 'How many?', 'options': [{'value': 'A', 'label': 'One'}, {'value': 'B', 'label': 'Two'}],
            'answer': ['A'], 'analysis': 'One', 'skill': 'count', 'questionAudioUrl': '/api/classroom-media/stage/media/a.wav',
            'optionVisuals': {'A': {'kind': 'quantity'}, 'B': {'kind': 'image'}}}]}}]
    return body


def codes(issues):
    return {issue['code'] for issue in issues}


class ListenMatchCueWarningTests(unittest.TestCase):
    def test_only_validated_listen_match_cues_with_concrete_descriptions_warn(self):
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory).resolve()
            (source / 'pages').mkdir()
            templates = {'match': 'wordBubbles', 'other': 'bubbleMaze'}
            (source / 'lesson.json').write_text(json.dumps({'scenes': [
                {'type': 'interactive', 'page': name, 'key': name} for name in templates
            ]}), encoding='utf-8')
            for name, template in templates.items():
                (source / 'pages' / f'{name}.js').write_text(
                    f'K.game(K.gameTemplates.{template}({{}}));', encoding='utf-8')

            lines = {
                'word-pictures-15': '听，采莲。找有人伸手摘取的画。',
                'word-pictures-17': '听，莲叶间。找几片叶子的中间。',
                'p04-14': '听，口。找用嘴巴说话的图。',
                'generic': '听，田田。找对应的图。',
                'only-term': '听，采莲。',
                'teacher-example': '听，目。找用眼睛仔细看的图。',
                'other-mode': '听，东边。找小鱼游到右边的图。',
            }
            scenes = [{'id': 'scene-' + name, 'outlineId': name, 'type': 'interactive',
                       'content': {'type': 'interactive', 'html': '<head></head>'}, 'actions': []}
                      for name in templates]
            for ident, text in lines.items():
                scene = scenes[1] if ident == 'other-mode' else scenes[0]
                scene['actions'].append({'id': ident, 'type': 'speech', 'text': text})
            body = {'scenes': scenes}
            bound = [ident for ident in lines if ident not in ('teacher-example', 'other-mode')]
            game_audio.compile_cues(body, {'scene-match': {ident: ident for ident in bound},
                                           'scene-other': {'other-mode': 'other-mode'}},
                                    set(lines), versions={'scene-match': 2, 'scene-other': 2})

            warnings = prevoice_listen_match_disclosure_warnings(body, source)
            self.assertEqual([w['detail'].split()[0] for w in warnings],
                             ['actionId=word-pictures-15', 'actionId=word-pictures-17', 'actionId=p04-14'])
            self.assertTrue(all(w['severity'] == 'warn' for w in warnings))

            scenes[0]['actions'][0]['text'] = '与实际绑定的文字不一致。'
            self.assertEqual([], prevoice_listen_match_disclosure_warnings(body, source))


class CheckTests(unittest.TestCase):
    def setUp(self):
        self.body = valid_body()
        self.notes = {'resources': {name: {'findings': ['a'], 'pageRefs': ['1']} for name in ('teachingDesign', 'courseware', 'learningTaskSheet', 'afterClassExercise')}}
        self.receipt = {'bodySha256': body_hash(self.body), 'ok': True, 'viewports': ['1280x720', '1000x563', '640x360']}
        self.play_receipt = {'schemaVersion': 'mira.courseware.autoplay-receipt.v1', 'bodySha256': body_hash(self.body),
            'ok': True, 'pages': [{'scene': 2, 'finished': True, 'finishedAgain': True, 'errors': [], 'stuck': None, 'ok': True}]}
        self.verification = {'bodySha256': body_hash(self.body), 'notesSha256': body_hash(self.notes),
            'speechChecked': 3, 'questionsChecked': 1, 'goalsChecked': 0, 'disagreements': []}

    def test_all_gates_pass(self):
        with tempfile.TemporaryDirectory() as directory:
            Path(directory, 'a.wav').write_bytes(b'a')
            self.assertEqual([], check_classroom(self.body, directory, notes=self.notes, roster={'Teacher': 'male'},
                receipt=self.receipt, play_receipt=self.play_receipt, verification=self.verification, grade=1, require_play=True))

    def test_notes(self):
        self.notes['resources']['courseware']['pageRefs'] = []
        self.assertIn('notes_incomplete', codes(check_classroom(self.body, notes=self.notes)))

    def test_teaching_notes_require_all_objectives_as_text(self):
        self.assertIn('objectives_invalid', codes(check_classroom(self.body, notes=self.notes, teaching=True)))
        notes = dict(self.notes, keyPoint='count', difficultPoint='explain')
        for objectives in (None, [], 'count', ['count', ' '], ['count', {'goal': 'explain'}]):
            with self.subTest(objectives=objectives):
                issues = check_classroom(self.body, notes=dict(notes, objectives=objectives), teaching=True)
                self.assertEqual([(i['gate'], i['severity']) for i in issues if i['code'] == 'objectives_invalid'],
                                 [('G0', 'error')])
        self.assertNotIn('objectives_invalid', codes(check_classroom(
            self.body, notes=dict(notes, objectives=['count', 'explain']), teaching=True)))

    def test_notes_not_provided_needs_evidence(self):
        item = self.notes['resources']['afterClassExercise']
        item.update(status='not_provided', findings=[], pageRefs=[], evidence='lesson details sha256 ab12 lists no after-class exercise')
        self.assertNotIn('notes_incomplete', codes(check_classroom(self.body, notes=self.notes)))
        item['evidence'] = ' '
        self.assertIn('notes_incomplete', codes(check_classroom(self.body, notes=self.notes)))
        item.update(status='reviewed', evidence='kept but ignored')
        self.assertIn('notes_incomplete', codes(check_classroom(self.body, notes=self.notes)))

    def test_traditional_chinese_is_refused_in_lines_slides_and_quizzes(self):
        self.assertNotIn('traditional_chinese', codes(check_classroom(self.body)))
        self.body['scenes'][0]['content']['canvas']['elements'][0]['content'] = '<p style="font-size:20px">開始</p>'
        self.body['scenes'][1]['actions'][0]['text'] = '這個很簡單'
        self.body['scenes'][2]['content']['questions'][0]['analysis'] = '數一數'
        issues = [i for i in check_classroom(self.body) if i['code'] == 'traditional_chinese']
        self.assertEqual(sorted((i['gate'], i['scene'], i['severity']) for i in issues), [('G3', 1, 'error'), ('G3', 2, 'error'), ('G3', 3, 'error')])
        self.assertIn('開', next(i['detail'] for i in issues if i['scene'] == 1))
        self.assertEqual(traditional('今天学习数一数，书、爱、门'), '')
        # Characters that Simplified Chinese keeps in ordinary use must never be flagged.
        self.assertEqual(traditional('历史著名，瞭望，紫色，繁花，警察，迎接，鞋子，餐桌，首先，骨头，魔法，擦黑板，支持，瓶子，素食，索引，角落，近处，啊，嘛'), '')
        self.assertEqual(traditional('嘗一嘗，總結，記住'), ''.join(sorted('嘗總結記')))

    def test_a_teaching_lesson_needs_enough_spoken_explanation_on_every_slide_and_page(self):
        def speech(count, characters):
            return [{'id': 's%d' % i, 'type': 'speech', 'text': 'x' * (characters // count), 'audioUrl': '/a.wav'} for i in range(count)]
        self.body['scenes'][0]['actions'] = speech(6, 120)
        self.body['scenes'][1]['actions'] = self.body['scenes'][1]['actions'][:1] + speech(5, 100)
        thin = [i for i in check_classroom(self.body, teaching=True) if i['code'] == 'narration_thin']
        self.assertEqual(thin, [])
        self.body['scenes'][0]['actions'] = speech(5, 400)          # enough characters, too few lines
        self.body['scenes'][1]['actions'] = speech(8, 40)           # enough lines, too few characters
        thin = [i for i in check_classroom(self.body, teaching=True) if i['code'] == 'narration_thin']
        self.assertEqual([(i['gate'], i['scene'], i['severity']) for i in thin], [('G3', 1, 'error'), ('G3', 2, 'error')])
        self.assertIn('5 lines and 400 characters', thin[0]['detail'])
        self.assertEqual([i for i in check_classroom(self.body) if i['code'] == 'narration_thin'], [])  # off unless asked for

    def test_traditional_characters_in_the_notes_are_refused(self):
        self.assertNotIn('traditional_chinese', codes(check_classroom(self.body, notes=self.notes)))
        self.notes['resources']['courseware']['findings'] = ['嘗一嘗']
        issues = [i for i in check_classroom(self.body, notes=self.notes) if i['code'] == 'traditional_chinese']
        self.assertEqual([(i['gate'], i['scene']) for i in issues], [('G0', None)])

    def test_media_and_hash(self):
        with tempfile.TemporaryDirectory() as directory:
            digest = hashlib.sha256(b'good').hexdigest()
            filename = 'asset-' + digest + '.png'
            self.body['scenes'][0]['content']['url'] = '/api/classroom-media/stage/media/' + filename
            Path(directory, filename).write_bytes(b'bad')
            Path(directory, 'unused').write_bytes(b'x')
            self.body['scenes'][1]['actions'][0]['audioUrl'] = ''
            issues = check_classroom(self.body, directory)
            self.assertTrue({'speech_audio_missing', 'media_missing', 'media_hash_mismatch', 'media_unreferenced'} <= codes(issues))
            Path(directory, filename).write_bytes(b'good')
            self.assertNotIn('media_hash_mismatch', codes(check_classroom(self.body, directory)))
        self.assertIn('media_directory_missing', codes(check_classroom(self.body, directory)))

    def test_slide_layout(self):
        elements = self.body['scenes'][0]['content']['canvas']['elements']
        elements.append(dict(elements[0], id='overlap'))
        elements.append(dict(elements[0], id='outside', top=550))
        self.assertTrue({'slide_text_overlap', 'slide_text_outside'} <= codes(check_classroom(self.body)))

    def test_interactive(self):
        scene = self.body['scenes'][1]
        scene['actions'] = [dict(type='speech', text='x' * 41, audioUrl='a'), dict(type='widget_annotation', target='#missing'), dict(type='widget_setState', state={'missingKey': 1})]
        scene['content']['html'] = ''
        self.assertTrue({'speech_too_long', 'interactive_operations_missing', 'interactive_speech_missing', 'interactive_stage_missing', 'interactive_target_missing', 'interactive_state_missing'} <= codes(check_classroom(self.body)))
        scene['actions'][0]['text'] = 'x' * 26
        self.assertEqual('warn', next(i['severity'] for i in check_classroom(self.body) if i['code'] == 'speech_too_long'))

    def test_wait_for_first_demo_needs_a_compatible_game_and_a_teacher_state(self):
        scene = self.body['scenes'][1]
        action = {'type': 'widget_setState', 'state': {'pause': False}, 'waitForDemoResult': True}
        scene['actions'].append(action)
        self.assertIn('widget_demo_result_invalid', codes(check_classroom(self.body)))
        scene['content']['html'] += "<script>const portMessage = 'mira:widget-demo-result';</script>"
        self.assertNotIn('widget_demo_result_invalid', codes(check_classroom(self.body)))
        action['state'] = {'demo': False, 'level': 1}
        self.assertIn('widget_demo_result_invalid', codes(check_classroom(self.body)))

    def test_held_demo_recording_cannot_reference_another_stage_or_hash(self):
        scene = self.body['scenes'][1]
        sha256 = 'a' * 64
        stage_id = self.body['stage']['id']
        url = f'/api/classroom-media/{stage_id}/media/recording-{sha256}.wav'
        hold = {'type': 'widget_setState', 'state': {'demo': True, 'pause': True}}
        action = {'type': 'widget_setState', 'state': {'pause': False}, 'waitForDemoResult': True,
                  'demoRecording': {'sha256': sha256, 'audioUrl': url}}
        scene['actions'] += [hold, action]
        scene['content']['html'] += "<script>const port = 'mira:widget-demo-result recording-ready';</script>"
        self.assertNotIn('widget_demo_recording_invalid', codes(check_classroom(self.body)))
        for wrong in (f'/api/classroom-media/some-other-stage/media/recording-{sha256}.wav',
                      url.replace(sha256, 'b' * 64)):
            action['demoRecording']['audioUrl'] = wrong
            self.assertIn('widget_demo_recording_invalid', codes(check_classroom(self.body)))
        action['demoRecording']['audioUrl'] = url
        hold['state']['pause'] = False
        self.assertIn('widget_demo_recording_invalid', codes(check_classroom(self.body)))

    def test_interactive_quoted_targets(self):
        scene = self.body['scenes'][1]
        scene['actions'].extend([
            {'type': 'widget_highlight', 'target': '#start-btn'},
            {'type': 'widget_reveal', 'target': '#card-zero'},
            {'type': 'widget_annotation', 'target': '#absent'},
        ])
        scene['content']['html'] += "<script>o.btn||'start-btn'; var cards=[\"card-zero\"];</script>"
        missing = [i['detail'] for i in check_classroom(self.body) if i['code'] == 'interactive_target_missing']
        self.assertEqual(['#absent'], missing)

    def test_interactive_state_severity_per_action(self):
        scene = self.body['scenes'][1]
        scene['actions'].extend([
            {'type': 'widget_setState', 'state': {'currentStep': 1, 'unused': 2}},
            {'type': 'widget_setState', 'state': {'missingOne': 1, 'missingTwo': 2}},
            {'type': 'widget_setState', 'state': {}},
        ])
        issues = [i for i in check_classroom(self.body) if i['code'] == 'interactive_state_missing']
        self.assertEqual([('unused', 'warn'), ('missingOne', 'error'), ('missingTwo', 'error'), ('No state keys', 'error')],
                         [(i['detail'], i['severity']) for i in issues])

    def test_quiz(self):
        q = self.body['scenes'][2]['content']['questions'][0]
        q.update(question='请你读 🐥', options=[{'value': 'A', 'label': '🐥'}, {'value': 'A', 'label': 'two'}], answer=['B'], analysis='', skill='', questionAudioUrl='', optionVisuals={})
        self.assertTrue({'quiz_options_invalid', 'quiz_answer_invalid', 'quiz_analysis_missing', 'quiz_skill_missing', 'quiz_questionAudioUrl_missing', 'quiz_visuals_invalid', 'quiz_emoji', 'self_read_instruction'} <= codes(check_classroom(self.body, grade=1)))
        self.assertNotIn('quiz_emoji', codes(check_classroom(self.body, grade=3)))

    def test_prevoice_warns_on_positional_quiz_label_disclosure(self):
        q = self.body['scenes'][2]['content']['questions'][0]
        q.update(id='full-name', question='左边中华人民共和国，中间北京，右边中国。选全名。',
                 options=[{'value': value, 'label': label}
                          for value, label in zip('ABC', ('中华人民共和国', '北京', '中国'))],
                 answer=['A'])
        code = 'quiz_positional_label_disclosure'

        def findings(**kwargs):
            return [issue for issue in check_classroom(self.body, grade=1, **kwargs) if issue['code'] == code]

        warnings = findings(pending_audio=(set(), set()))
        self.assertEqual([(i['gate'], i['severity'], i['scene']) for i in warnings], [('G4', 'warn', 3)])
        self.assertTrue(warnings[0]['detail'].startswith('full-name: '))
        self.assertEqual(findings(), [])

        for cue in ('中间北京，左边中华人民共和国。选全名。',
                    '左边中华人民共和国。选全名。', '中间北京，右边中国。选全名。'):
            with self.subTest(cue=cue):
                q['question'] = cue
                self.assertEqual(findings(pending_audio=(set(), set())), [])

        for cue, labels, answer in (
            ('听，七颗圆珠。哪张图对应七？', ('六个圆珠', '七个圆珠', '八个圆珠'), 'B'),
            ('先拿一张黄纸，再放到圆盘里。哪张图的两步和指令相同？',
             ('先拿黄纸再放圆盘', '先放圆盘再拿黄纸', '先拿直尺再放圆盘'), 'A'),
            ('左边口，中间日，右边目。哪张字卡对？', ('口', '日', '目'), 'C'),
        ):
            with self.subTest(cue=cue):
                q.update(question=cue, options=[{'value': value, 'label': label}
                                                for value, label in zip('ABC', labels)], answer=[answer])
                self.assertEqual(findings(pending_audio=(set(), set())), [])

    def test_answer_positions_must_be_spread(self):
        template = self.body['scenes'][2]['content']['questions'][0]

        def with_answers(letters):
            self.body['scenes'][2]['content']['questions'] = [dict(template, id='q%d' % i, answer=[letter]) for i, letter in enumerate(letters)]
            return codes(check_classroom(self.body))
        self.assertIn('answer_position_skewed', with_answers('AAAB'))
        self.assertNotIn('answer_position_skewed', with_answers('AABB'))
        self.assertIn('answer_position_skewed', with_answers('AAB'))
        self.assertIn('answer_position_skewed', with_answers('AA'))
        self.assertNotIn('answer_position_skewed', with_answers('AB'))
        self.assertNotIn('answer_position_skewed', with_answers('A'))

    def test_discussion_actions_are_refused(self):
        self.body['scenes'][0]['actions'].append({'id': 'talk', 'type': 'discussion', 'topic': 'x', 'prompt': 'y', 'agentId': 'a'})
        issues = [i for i in check_classroom(self.body) if i['code'] == 'discussion_not_allowed']
        self.assertEqual([(i['gate'], i['severity'], i['scene'], i['detail']) for i in issues], [('G3', 'error', 1, 'talk: write it as a teacher line such as 小满问：…')])

    def test_voices(self):
        agent = self.body['stage']['generatedAgentConfigs'][0]
        agent['voiceConfig'] = {}
        self.assertIn('voice_missing', codes(check_classroom(self.body)))
        agent['voiceConfig']['voiceId'] = 'Cherry'
        self.assertIn('voice_gender_mismatch', codes(check_classroom(self.body, roster={'Teacher': 'male'})))
        self.assertIn('roster_agent_missing', codes(check_classroom(self.body, roster={})))

    def test_receipts(self):
        self.receipt.update(bodySha256='wrong', ok=False, viewports=[])
        self.assertTrue({'audit_receipt_stale', 'audit_receipt_missing_viewport'} <= codes(check_classroom(self.body, receipt=self.receipt)))
        self.play_receipt.update(bodySha256='wrong', ok=False)
        self.assertIn('play_receipt_stale', codes(check_classroom(self.body, play_receipt=self.play_receipt, require_play=True)))
        self.verification.update(bodySha256='wrong', notesSha256='wrong', speechChecked=2, questionsChecked=0, disagreements=['wrong'])
        self.assertTrue({'verification_receipt_stale', 'verification_disagreements', 'verification_incomplete',
                         'verification_notes_stale'} <= codes(check_classroom(self.body, notes=self.notes, verification=self.verification)))

    def test_cli_require_all_and_json(self):
        result = subprocess.run([sys.executable, '-B', '-m', 'courseware.tools.check', '--body', str(SAMPLE), '--require-all', '--json'], capture_output=True, text=True, check=False)
        self.assertEqual(1, result.returncode)
        self.assertTrue({'notes_missing', 'receipt_missing', 'play_receipt_missing', 'verification_missing'} <= codes(json.loads(result.stdout)))


if __name__ == '__main__':
    unittest.main()
