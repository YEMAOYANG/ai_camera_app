from copy import deepcopy
import unittest
from unittest.mock import patch

from courseware.tools import check, game_audio
from courseware.tools.tests.test_check_prevoice import draft, notes


class CompletionWarningTests(unittest.TestCase):
    def body(self, text, *, scene_type='slide', before=(), after=()):
        return {'stage': {'id': 'synthetic'}, 'scenes': [
            {'id': 'teaching', 'type': scene_type, 'actions': [*before,
                {'id': 'spoken', 'type': 'speech', 'text': text}, *after]}]}

    def warnings(self, text, **kwargs):
        return check.prevoice_completion_warnings(self.body(text, **kwargs))

    def cue_body(self, text, *, scene_type='slide'):
        body = self.body(text, scene_type=scene_type)
        body['scenes'][0]['content'] = {'type': scene_type, 'canvas': {'elements': []}}
        body['scenes'].append({'id': 'later-game', 'type': 'interactive', 'actions': [],
            'content': {'type': 'interactive', 'html': '<!doctype html><html><head></head><body></body></html>'}})
        game_audio.compile_cues(body, {'later-game': {'praise': 'spoken'}}, {'spoken'})
        return body

    def test_concrete_unconditional_result_forms_are_only_warnings_with_provenance(self):
        texts = ['两位都写齐了，沿小路走到拱门。',
                 '数卡按位置写齐了，这一站通过。',
                 '这关的片段已经收齐。把泡泡车开到小旗那格。',
                 '你把听到的词和画面配对了。',
                 '顺序和地标都核对过了。你走完了这条寻宝路。',
                 '我们已经走到了门口。来拍两张。',
                 '两种看法都拍到了。找出两张照片里一样的地标。']
        for text in texts:
            with self.subTest(text=text):
                result = self.warnings(text)
                self.assertEqual(len(result), 1)
                self.assertEqual(result[0]['severity'], 'warn')
                self.assertEqual(result[0]['code'], 'unconditional_learner_completion')
                self.assertIn('actionId=spoken actionOrdinal=1', result[0]['detail'])
                self.assertIn('bodySha256=' + check.body_hash(self.body(text)), result[0]['detail'])
                self.assertIn('textSha256=', result[0]['detail'])
                self.assertIn('not G7', result[0]['detail'])

    def test_conditions_questions_negation_teacher_story_and_counts_are_preserved(self):
        texts = ['如果你已经完成这关，就试下一关。',
                 '做完后，再说你找到了什么。',
                 '你完成任务后再走。',
                 '当这一关的片段收齐后，把车开到小旗。',
                 '假设我们已经走到了门口，再看这张图。',
                 '你已经拍到了两种角度吗？',
                 '你还没有完成这关，可以再试。',
                 '我已经完成了这个示范。请看我是怎样做的。',
                 '我们已经完成了这个示范。现在轮到你来试。',
                 '老师先把两位都写齐了，沿小路演示走到拱门。',
                 '小兔已经走到了门口。来看看它说什么。',
                 '两位同学都写齐了，沿小路去图书角。',
                 '故事中，你已经来到了城堡门口。',
                 '小明说：“你把听到的词和画面配对了。”',
                 '请不要说“你已经完成了任务”。',
                 '你有两张图卡，还有三个数字。',
                 '两位数要把十位和个位写齐。',
                 '两张照片都在桌上。请找出相同的地标。',
                 '你可以把词和画面配对。']
        for text in texts:
            with self.subTest(text=text):
                self.assertEqual(self.warnings(text), [])

    def test_resultative_verb_is_not_itself_a_past_marker_and_questions_stay_questions(self):
        for text in ['你做完这组图。', '你走完这条小路。', '你通过门口。',
                     '你完成这组图，再沿小路走。', '你选对了就能过关。',
                     '你把已经完成的图放在桌上。', '你找到了呢，这两个句末字就分开了。',
                     '两位都写齐了？沿小路走到拱门。']:
            with self.subTest(text=text):
                self.assertEqual(self.warnings(text), [])
        for text in ['你已完成这组图。', '你做完了这组图。', '你刚走完这条小路。',
                     '你已经找到了宝物。', '你已经把重要线索都选对了。',
                     '两位都写齐了。沿小路走到拱门。']:
            with self.subTest(text=text):
                self.assertEqual(len(self.warnings(text)), 1)

    def test_later_scene_or_widget_command_does_not_attest_to_completion(self):
        text = '你已经完成了这关。'
        body = self.body(text, after=[{'id': 'later', 'type': 'widget_setState', 'state': {'done': True}}])
        body['scenes'].append({'id': 'next', 'type': 'interactive', 'actions': [
            {'type': 'widget_setState', 'state': {'demo': True, 'pause': True}}]})
        result = check.prevoice_completion_warnings(body)
        self.assertEqual([item['scene'] for item in result], [1])
        self.assertEqual(len(self.warnings(text, scene_type='interactive', before=[
            {'type': 'widget_setState', 'state': {'demo': True, 'pause': True}}])), 1)

    def test_later_unconditional_sentence_is_not_hidden_by_an_earlier_condition(self):
        self.assertEqual(len(self.warnings('如果还没有完成，就再试。你已经通关了。')), 1)

    def test_runtime_feedback_and_question_answers_are_outside_this_prevoice_heuristic(self):
        body = self.body('看这里。')
        body['scenes'][0]['content'] = {'feedback': {'success': '你已经完成了这关。'}}
        body['scenes'].append({'type': 'quiz', 'actions': [], 'content': {'questions': [
            {'analysis': '你已经完成了这关。'}]}})
        self.assertEqual(check.prevoice_completion_warnings(body), [])

    def test_only_prevoice_entry_is_changed_and_inputs_remain_immutable(self):
        candidate = draft()
        line = {'id': 'teaching-1', 'type': 'speech', 'text': '你把词和图配对了。'}
        candidate['body']['scenes'].append({'type': 'slide', 'actions': [line], 'content': {'canvas': {'elements': []}}})
        candidate['lines'].append({'id': line['id'], 'text': line['text'], 'voice': 'Ethan'})
        original = deepcopy(candidate)
        result = check.check_prevoice(candidate, notes(), None)
        self.assertEqual(sum(item['code'] == 'unconditional_learner_completion' for item in result), 1)
        self.assertEqual(candidate, original)
        # Published/default classroom checks never enter the new heuristic.
        with patch.object(check, 'prevoice_completion_warnings', side_effect=AssertionError('prevoice only')):
            check.check_classroom(candidate['body'])

    def test_reused_object_result_cues_remain_real_slide_speech_with_provenance(self):
        for text in ['边都贴齐了，纸片补进了桥面。', '纸片把空位正好补满了！',
                     '两条边已经贴齐了。', '这块拼片把缺口填满了。']:
            with self.subTest(text=text):
                body = self.cue_body(text)
                original = deepcopy(body)
                result = check.prevoice_completion_warnings(body)
                self.assertEqual(len(result), 1)
                self.assertEqual(result[0]['severity'], 'warn')
                self.assertEqual(result[0]['scene'], 1)
                self.assertIn('actionId=spoken actionOrdinal=1 sceneType=slide', result[0]['detail'])
                self.assertIn('bodySha256=' + check.body_hash(body), result[0]['detail'])
                self.assertIn('"sceneId":"later-game","cueId":"praise"', result[0]['detail'])
                self.assertIn('not G7', result[0]['detail'])
                self.assertEqual(body, original)

    def test_reused_cue_conditions_teacher_story_questions_and_instructions_are_preserved(self):
        for text in ['如果边都贴齐了，就往下试。', '边都贴齐了吗？',
                     '纸片把空位补满了就能通过。', '一旦边都贴齐了，就放下。',
                     '纸片还没有把空位补满了。', '边都贴齐了后，再放下。',
                     '我来示范。边都贴齐了。', '老师演示时，纸片把空位补满了。',
                     '小兔把空位补满了。', '故事里，边都贴齐了。',
                     '请看图中，纸片把空位正好补满了。', '老师说：“边都贴齐了。”',
                     '这个三角片大一些。找斜边和角都贴合的空位。',
                     '换小一些的三角片。找和它同样大的空位。',
                     '看斜边朝哪边。找能补成大三角形的空位。',
                     '看这张斜纸片。沿着同样长的斜边对一对。',
                     '这一张尖尖朝下。找能填满中间的空位。']:
            with self.subTest(text=text):
                self.assertEqual(check.prevoice_completion_warnings(self.cue_body(text)), [])

    def test_object_result_extension_requires_a_validated_cross_scene_cue_and_plain_slide(self):
        text = '纸片把空位正好补满了！'
        self.assertEqual(self.warnings(text), [])
        self.assertEqual(check.prevoice_completion_warnings(self.cue_body(text, scene_type='interactive')), [])
        for mutation in ('unparsed-field', 'wrong-text', 'wrong-id', 'malformed-json'):
            with self.subTest(mutation=mutation):
                body = self.cue_body(text)
                content = body['scenes'][1]['content']
                if mutation == 'unparsed-field':
                    content['html'] = '<!doctype html><html><head></head><body></body></html>'
                    body['scenes'][1]['gameAudio'] = {'praise': 'spoken'}
                elif mutation == 'wrong-text':
                    content['html'] = content['html'].replace(text, '另一句。')
                elif mutation == 'wrong-id':
                    content['html'] = content['html'].replace('"speechId":"spoken"', '"speechId":"unknown"')
                else:
                    content['html'] = content['html'].replace('"cues":[', '"cues":[' + 'invalid,')
                self.assertEqual(check.prevoice_completion_warnings(body), [])


if __name__ == '__main__':
    unittest.main()
