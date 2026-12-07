from hashlib import sha256
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from courseware.tools.check import check_classroom, check_prevoice, prevoice_reused_stem_image_warnings


def notes():
    return {
        'objectives': ['按图比较两个数量'],
        'resources': {
            'teachingDesign': {
                'pageRefs': ['lesson_1/teachingDesign:2'],
                'findings': [{'classHour': 'lesson_1', 'finding': '先比较方向。'}],
            },
            'courseware': {
                'pageRefs': [{'package': '配套课件', 'resourceId': 'slides', 'pages': [1, 3]}],
                'findings': [{'classHour': 'lesson_1', 'finding': '同图比较。', 'pageRefs': [3]}],
            },
            'learningTaskSheet': {'pageRefs': [1], 'findings': ['用图片核对结果。']},
            'afterClassExercise': {'status': 'not_provided', 'evidence': '已核对正式资源清单。'},
        },
    }


def draft():
    spoken = {'id': 'quiz_speech_1', 'type': 'speech', 'text': '哪组更多？'}
    question = {
        'id': 'compare', 'question': spoken['text'], 'skill': 'compare', 'analysis': '左边更多。',
        'options': [{'label': '左', 'value': 'A'}, {'label': '右', 'value': 'B'}],
        'answer': ['A'], 'optionVisuals': {'A': {'kind': 'quantity'}, 'B': {'kind': 'quantity'}},
    }
    return {
        'body': {'stage': {'id': 'candidate'}, 'scenes': [{
            'id': 'quiz', 'type': 'quiz', 'actions': [spoken], 'content': {'questions': [question]},
        }]}, 'lines': [{'id': spoken['id'], 'text': spoken['text'], 'voice': 'Ethan'}],
        'questionAudio': {'compare': spoken['id']}, 'grade': 1, 'roster': {},
    }


def classic_draft(states, *, html=None):
    lesson = draft()
    actions = [{'id': 'state-%d' % index, 'type': 'widget_setState', **state}
               for index, state in enumerate(states)]
    lesson['body']['scenes'].append({
        'id': 'teacher-game', 'type': 'interactive', 'actions': actions,
        'content': {'html': html if html is not None else (
            '<div id="cv"></div><script>var demo,pause,level;'
            "const result = 'mira:widget-demo-result';"
            'K.gameTemplates.wordBubbles({});</script>')},
    })
    return lesson


class PrevoiceCheckTest(unittest.TestCase):
    def test_anchored_whole_image_overlap_reports_exact_scope_without_judging_components(self):
        with TemporaryDirectory(dir=os.environ['MIRA_TASK_TMPDIR']) as temporary:
            media = Path(temporary)
            candidate = draft()
            body = candidate['body']
            question = body['scenes'][0]['content']['questions'][0]
            question['id'] = 'count-q5'
            lesson_id = 'scene-write-four'
            element_id = 'image_left-picture'

            def store(label, raw):
                name = f'{label}-{sha256(raw).hexdigest()}.png'
                (media / name).write_bytes(raw)
                return '/api/classroom-media/candidate/media/' + name

            raw = b'In the original Q5 the full first stroke and the teaching figure use identical bytes.'
            example = store('first-stroke', raw)
            same_bytes_new_name = store('renamed-stem', raw)
            new_context = store('different-composition', b'New independent composite')
            teacher = {'id': lesson_id, 'type': 'slide',
                       'content': {'canvas': {'elements': [{'id': element_id, 'type': 'image', 'src': example}]}},
                       'actions': [{'id': 'first-stroke', 'type': 'spotlight', 'elementId': element_id}]}
            body['scenes'].insert(0, teacher)
            question['visual'] = {'kind': 'image', 'src': same_bytes_new_name}
            warnings = prevoice_reused_stem_image_warnings(body, media)
            self.assertEqual(len(warnings), 1)
            self.assertEqual(warnings[0]['severity'], 'warn')
            for detail in (lesson_id, element_id, 'count-q5', example, same_bytes_new_name, sha256(raw).hexdigest()):
                self.assertIn(detail, warnings[0]['detail'])
            self.assertIn(warnings[0], check_prevoice(candidate, notes(), media))
            self.assertNotIn('quiz_stem_matches_teaching_image',
                             {row['code'] for row in check_classroom(body, media, teaching=True)})

            question['optionVisuals']['A'] = {'kind': 'image', 'src': example}
            question['visual']['src'] = new_context
            self.assertEqual(prevoice_reused_stem_image_warnings(body, media), [])
            question['visual']['src'] = same_bytes_new_name
            teacher['actions'][0]['elementId'] = 'some-other-element'
            self.assertEqual(prevoice_reused_stem_image_warnings(body, media), [])
            teacher.update(type='interactive', content={'html': f'<img id="example" src="{example}">'},
                           actions=[{'type': 'widget_highlight', 'target': '#example'}])
            self.assertEqual(len(prevoice_reused_stem_image_warnings(body, media)), 1)

            stem_file = media / same_bytes_new_name.rsplit('/', 1)[1]
            stem_file.write_bytes(b'Not the pinned image')
            self.assertEqual(prevoice_reused_stem_image_warnings(body, media), [])
            self.assertIn('media_hash_mismatch', {row['code'] for row in check_prevoice(candidate, notes(), media)})
            stem_file.unlink()
            self.assertEqual(prevoice_reused_stem_image_warnings(body, media), [])
            self.assertIn('media_missing', {row['code'] for row in check_prevoice(candidate, notes(), media)})

    def demo_issues(self, lesson):
        return [issue for issue in check_prevoice(lesson, notes(), None)
                if issue['code'] == 'prevoice_demo_contract_missing']

    def test_held_classic_demo_needs_a_waiting_release_before_the_player_handoff(self):
        hold = {'state': {'demo': True, 'level': 1, 'pause': True}}
        release = {'state': {'pause': False}}
        handoff = {'state': {'demo': False, 'level': 1, 'pause': False}}
        lesson = classic_draft([hold, release, handoff])
        self.assertEqual([(i['gate'], i['scene'], i['severity']) for i in self.demo_issues(lesson)],
                         [('G3', 2, 'error')])
        lesson['body']['scenes'][1]['actions'][1]['waitForDemoResult'] = True
        self.assertEqual(self.demo_issues(lesson), [])
        for states in ([hold, handoff], [hold, handoff, dict(release, waitForDemoResult=True)]):
            with self.subTest(states=states):
                self.assertEqual(len(self.demo_issues(classic_draft(states))), 1)

    def test_direct_classic_demo_can_wait_on_its_start(self):
        start = {'state': {'demo': True, 'level': 1}}
        self.assertEqual(len(self.demo_issues(classic_draft([start]))), 1)
        self.assertEqual(self.demo_issues(classic_draft([dict(start, waitForDemoResult=True)])), [])

    def test_classic_demo_wait_does_not_cross_an_intervening_round_mutation(self):
        hold = {'state': {'demo': True, 'level': 1, 'pause': True}}
        release = {'state': {'pause': False}, 'waitForDemoResult': True}
        for mutation in ({'demo': False}, {'restart': True}, {'level': 2}, {'pause': True}):
            with self.subTest(mutation=mutation):
                self.assertEqual(len(self.demo_issues(classic_draft([
                    hold, {'state': mutation}, release]))), 1)

    def test_new_classic_teacher_page_needs_its_protocol_and_teacher_start(self):
        self.assertEqual(len(self.demo_issues(classic_draft([]))), 1)
        lesson = classic_draft([{'state': {'demo': True}, 'waitForDemoResult': True}],
                               html='<script>K.gameTemplates.wordBubbles({});</script>')
        self.assertEqual(len(self.demo_issues(lesson)), 1)

    def test_demo_preflight_does_not_change_other_widgets_or_published_legacy_checks(self):
        hold = {'state': {'demo': True, 'pause': True}}
        release = {'state': {'pause': False}}
        lesson = classic_draft([hold, release], html='<script>customWidget();</script>')
        self.assertEqual(self.demo_issues(lesson), [])
        legacy_entry = classic_draft([hold, release], html=(
            "<script>const result='mira:widget-demo-result';K.gameTemplates.runner({});</script>"))
        self.assertEqual(self.demo_issues(legacy_entry), [])
        legacy = classic_draft([hold, release])
        self.assertNotIn('prevoice_demo_contract_missing',
                         {issue['code'] for issue in check_classroom(legacy['body'], teaching=True)})

    def test_exact_legacy_and_explicit_refs_and_declared_pending_audio(self):
        self.assertEqual(check_prevoice(draft(), notes(), None), [])

    def test_legacy_ref_must_match_class_hour_and_resource(self):
        for ref in ('lesson_2/teachingDesign:2', 'lesson_1/courseware:2', '教案第2页'):
            with self.subTest(ref=ref):
                source = notes()
                source['resources']['teachingDesign']['pageRefs'] = [ref]
                issues = check_prevoice(draft(), source, None)
                self.assertEqual([i['code'] for i in issues], ['finding_reference_invalid'])

    def test_malformed_page_references_and_missing_evidence_are_errors(self):
        source = notes()
        resources = source['resources']
        resources['courseware']['pageRefs'] = ['', {'package': '课件', 'resourceId': 'slides', 'pages': [True]}]
        resources['courseware']['findings'][0]['pageRefs'] = [0]
        resources['afterClassExercise']['evidence'] = ' '
        issues = check_prevoice(draft(), source, None)
        self.assertCountEqual([i['code'] for i in issues], [
            'page_reference_invalid', 'page_reference_invalid', 'finding_reference_invalid', 'notes_incomplete',
        ])

    def test_undeclared_and_wrong_question_audio_are_not_skipped(self):
        lesson = draft()
        lesson['body']['scenes'][0]['actions'][0]['text'] = '哪组更少？'
        lesson['lines'][0]['text'] = '哪组更少？'
        self.assertEqual([i['code'] for i in check_prevoice(lesson, notes(), None)],
                         ['quiz_questionAudioUrl_missing'])
        lesson['lines'].clear()
        self.assertCountEqual([i['code'] for i in check_prevoice(lesson, notes(), None)],
                              ['speech_audio_missing', 'quiz_questionAudioUrl_missing'])

    def test_real_audio_binding_and_layout_error_are_not_hidden(self):
        lesson = draft()
        lesson['body']['scenes'][0]['actions'][0]['audioUrl'] = '/wrong.wav'
        lesson['body']['scenes'][0]['content']['questions'][0]['questionAudioUrl'] = ''
        lesson['body']['scenes'].append({'type': 'slide', 'actions': [], 'content': {'canvas': {'elements': [
            {'id': 'text', 'type': 'text', 'left': 1005, 'top': 10, 'width': 100, 'content': '<p>比较</p>'},
        ]}}})
        codes = [i['code'] for i in check_prevoice(lesson, notes(), None)]
        self.assertEqual(codes.count('prevoice_audio_already_bound'), 2)
        self.assertIn('slide_text_outside', codes)
        self.assertIn('narration_thin', codes)
