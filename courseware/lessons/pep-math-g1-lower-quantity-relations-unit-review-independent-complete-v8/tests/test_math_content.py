import hashlib
import importlib.util
import json
import re
import unittest
from pathlib import Path

from PIL import Image

SOURCE = Path(__file__).resolve().parents[1]
LESSON = json.loads((SOURCE / 'lesson.json').read_text())
MANIFEST = json.loads((SOURCE / 'asset-sources.json').read_text())


class OriginalMathContentTests(unittest.TestCase):
    def test_actual_author_context_is_bound_to_this_new_branch(self):
        brief = json.loads((SOURCE / 'brief.json').read_text())
        identity = json.loads((SOURCE / 'identity.json').read_text())
        evidence = brief['authorship']['actualModelEvidence']
        raw = (SOURCE / evidence['path']).read_bytes()
        self.assertEqual(hashlib.sha256(raw).hexdigest(), evidence['sha256'])
        self.assertEqual(json.loads(raw)['payload']['model'], 'gpt-6.1-sol')
        self.assertEqual(identity['authorModels'], ['gpt-6.1-sol'])
        self.assertEqual(brief['legacyPreservation']['historicalAuthorModels'], ['Codex'])

    def test_all_pictures_are_original_local_math_assets_and_have_exact_bytes(self):
        self.assertEqual(hashlib.sha256((SOURCE / 'diagrams.py').read_bytes()).hexdigest(), MANIFEST['generatorSha256'])
        for key, asset in LESSON['images'].items():
            file = (SOURCE / asset['file']).resolve()
            self.assertTrue(file.is_relative_to(SOURCE / 'assets'))
            item = MANIFEST['assets'][key]
            self.assertEqual(item['source'], 'independent_exact_quantity_diagram')
            self.assertEqual(hashlib.sha256(file.read_bytes()).hexdigest(), item['sha256'])
            with Image.open(file) as image:
                self.assertEqual(list(image.size), [item['width'], item['height']])

    def test_teaching_stays_teacher_led_and_has_no_paid_discussion_actions(self):
        ordinary = [s for s in LESSON['scenes'] if s['type'] == 'slide']
        self.assertEqual(len(ordinary), 9)
        for scene in ordinary:
            spoken = [a['say'] for a in scene['script'] if 'say' in a]
            self.assertGreaterEqual(len(spoken), 6)
            self.assertGreaterEqual(len(''.join(spoken)), 100)
            self.assertEqual(scene['template'], 'title-picture')
        self.assertFalse(any('discuss' in action for scene in LESSON['scenes'] for action in scene.get('script', [])))

    def test_positive_parts_and_comparison_geometry_match_the_claimed_quantities(self):
        def colored_run(image, y, allowed):
            return sum(tuple(image.getpixel((x, y))[:3]) in allowed for x in range(image.width))
        blue = (74, 141, 186)
        orange = (223, 139, 79)
        gold = (239, 200, 108)
        with Image.open(SOURCE / 'assets/two-baskets.png') as image:
            # The new readable layout reserves the bottom band for its equation.
            a = colored_run(image, 201, {blue})
            b = colored_run(image, 201, {orange})
            self.assertAlmostEqual(a / (a + b), 4 / 10, delta=.035)
        for key in ['aligned-gap', 'longer-shelf', 'shorter-shelf', 'life-comparison']:
            meaning = MANIFEST['assets'][key]['meaning']
            self.assertEqual(meaning['difference'], meaning['longer'] - meaning['shorter'])
            with Image.open(SOURCE / ('assets/' + key + '.png')) as image:
                long = colored_run(image, 142, {orange, gold})
                short = colored_run(image, 233, {blue})
                self.assertAlmostEqual(short / long, meaning['shorter'] / meaning['longer'], delta=.025)

    def test_each_picture_quiz_has_one_mathematically_correct_option(self):
        quiz = next(s for s in LESSON['scenes'] if s['type'] == 'quiz')
        expectations = [5 + 3, 12 - 5, 9 - 6, 8 + 4, 10 - 3]
        for question, expected in zip(quiz['questions'][:5], expectations):
            matching = [letter for letter, option in question['options'].items()
                        if MANIFEST['assets'][option['visual']['image']]['meaning']['count'] == expected]
            self.assertEqual(question['answer'], matching)
            self.assertEqual(len(matching), 1)
        last = quiz['questions'][5]
        matching = []
        for letter, option in last['options'].items():
            expressions = MANIFEST['assets'][option['visual']['image']]['meaning']['expressions']
            numbers = [list(map(int, re.findall(r'\d+', expression))) for expression in expressions]
            if numbers == [[9, 6, 15], [9, 6, 3]] and '+' in expressions[0] and '−' in expressions[1]:
                matching.append(letter)
        self.assertEqual(matching, ['A'])
        self.assertEqual(last['answer'], matching)

    def test_chain_uses_the_middle_amount_as_its_second_reference(self):
        for key in ['middle-answer', 'quiz-middle']:
            item = MANIFEST['assets'][key]['meaning']
            self.assertEqual(item['middle'], item['first'] - item['subtract'])
            self.assertEqual(item['last'], item['middle'] + item['add'])
        self.assertEqual(MANIFEST['assets']['quiz-middle']['meaning']['middle'], 7)

    def test_other_group_questions_show_comparison_rows_and_the_actual_difference(self):
        expected = {'smaller-24-minus-7': (24, 17, 'shorter'),
                    'west-35-minus-9': (35, 26, 'shorter'),
                    'north-26-plus-7': (33, 26, 'longer')}
        row_colors = {(223, 139, 79), (239, 200, 108)}
        for key, (longer, shorter, unknown) in expected.items():
            item = MANIFEST['assets'][key]['meaning']
            self.assertEqual((item['longer'], item['shorter'], item['unknown']),
                             (longer, shorter, unknown))
            self.assertEqual(item['difference'], longer - shorter)
            self.assertEqual(item['answer'], shorter if unknown == 'shorter' else longer)
            with Image.open(SOURCE / ('assets/' + key + '.png')) as image:
                upper = sum(tuple(image.getpixel((x, 72))[:3]) in row_colors for x in range(64, 240))
                lower = sum(tuple(image.getpixel((x, 132))[:3]) == (74, 141, 186) for x in range(64, 240))
                self.assertAlmostEqual(lower / upper, shorter / longer, delta=.025)

    def test_both_independent_questions_share_aligned_original_groups(self):
        for key in ['independent-questions']:
            item = MANIFEST['assets'][key]['meaning']
            self.assertEqual(item['originalConditions'], [9, 6])
            with Image.open(SOURCE / ('assets/' + key + '.png')) as image:
                upper = sum(tuple(image.getpixel((x, 134))[:3]) in {(223, 139, 79), (239, 200, 108)}
                            for x in range(82, 407))
                lower = sum(tuple(image.getpixel((x, 262))[:3]) == (74, 141, 186)
                            for x in range(82, 407))
                self.assertAlmostEqual(lower / upper, 6 / 9, delta=.025)
        quiz = MANIFEST['assets']['quiz-two-questions']['meaning']
        self.assertEqual((quiz['longer'], quiz['shorter'], quiz['unknown']), (9, 6, 'gap'))
        self.assertNotIn('operations', quiz)

    def test_quiz_reference_images_do_not_display_the_result_equations(self):
        for key in ['quiz-whole', 'quiz-part', 'quiz-gap', 'quiz-larger', 'quiz-middle', 'quiz-two-questions']:
            item = MANIFEST['assets'][key]['meaning']
            self.assertFalse(item.get('equationVisible', item.get('equationsVisible', False)), key)

    def test_the_g7_revision_changes_only_the_two_examples_and_one_question(self):
        brief = json.loads((SOURCE / 'brief.json').read_text())
        parent = Path(brief['presentationParent']['source'])
        original = json.loads((parent / 'lesson.json').read_text())
        for old, new in zip(original['scenes'], LESSON['scenes']):
            old_lines = [a['say'] for a in old.get('script', []) if 'say' in a]
            new_lines = [a['say'] for a in new.get('script', []) if 'say' in a]
            if new['key'] == 'build-the-longer-shelf':
                self.assertEqual(new_lines[2:], old_lines[1:])
                self.assertIn('比橙架少七本', new_lines[0])
                self.assertIn('所求在长的一边', new_lines[1])
            elif new['key'] == 'carry-the-middle-answer':
                self.assertEqual(new_lines[:7], old_lines[:7])
                self.assertEqual(new_lines[-1], old_lines[-1])
                self.assertIn('九本加上刚求出的六本', ''.join(new_lines[7:-1]))
            else:
                self.assertEqual(old_lines, new_lines)
            if new['type'] == 'quiz':
                for index, (prior, current) in enumerate(zip(old['questions'], new['questions'])):
                    if index != 4:
                        self.assertEqual(prior, current)
                    else:
                        for key in ['id', 'skill', 'answer', 'analysis', 'options']:
                            self.assertEqual(prior[key], current[key])
            else:
                self.assertEqual(old.get('questions'), new.get('questions'))
            if new['type'] == 'slide':
                self.assertNotIn('caption', new['data'])
                self.assertFalse(any(a.get('spotlight') == 'caption' for a in new['script']))
        for file in (SOURCE / 'pages').glob('*'):
            self.assertEqual(file.read_bytes(), (parent / 'pages' / file.name).read_bytes())
        game_images = {scene['startImage'] for scene in LESSON['scenes'] if scene['type'] == 'interactive'}
        for file in (SOURCE / 'pages').glob('*.js'):
            game_images.update(re.findall(r'__IMG:([^_]+)__', file.read_text()))
        for key in game_images:
            relative = LESSON['images'][key]['file']
            self.assertEqual((SOURCE / relative).read_bytes(), (parent / relative).read_bytes(), key)
        quiz = next(s for s in LESSON['scenes'] if s['type'] == 'quiz')
        unchanged_references = {q['visual']['image'] for i, q in enumerate(quiz['questions']) if i != 4}
        option_images = {o['visual']['image'] for q in quiz['questions'] for o in q['options'].values()}
        for key in unchanged_references | option_images:
            relative = LESSON['images'][key]['file']
            self.assertEqual((SOURCE / relative).read_bytes(), (parent / relative).read_bytes(), key)

    def test_middle_count_can_be_a_reference_or_one_part_of_the_alternative_total(self):
        model = MANIFEST['assets']['middle-answer']['meaning']
        self.assertEqual(model['sumParts'], [9, 6])
        self.assertEqual(model['alternativeSecondQuestionTotal'], sum(model['sumParts']))
        self.assertEqual(model['last'], model['middle'] + 5)
        with Image.open(SOURCE / 'assets/middle-answer.png') as image:
            self.assertEqual(tuple(image.getpixel((98, 50))[:3]), (36, 75, 67))
            self.assertEqual(tuple(image.getpixel((98, 210))[:3]), (255, 246, 223))

    def test_middle_question_requires_finding_the_count_instead_of_saying_it(self):
        question = next(s for s in LESSON['scenes'] if s['type'] == 'quiz')['questions'][4]
        self.assertNotIn('七', question['question'] + question['visual']['alt'])
        self.assertFalse(MANIFEST['assets']['quiz-middle']['meaning']['middleRevealed'])
        self.assertEqual(MANIFEST['assets']['quiz-middle']['meaning']['middle'], 10 - 3)

    def test_spoken_chunks_remain_short_without_losing_page_explanations(self):
        for scene in LESSON['scenes']:
            for action in scene.get('script', []):
                if 'say' in action:
                    self.assertLessEqual(len(action['say']), 25, (scene['key'], action['say']))
            for question in scene.get('questions', []):
                self.assertLessEqual(len(question['question']), 25, question['id'])

    def test_the_marble_cover_keeps_the_same_known_and_unknown_as_its_first_demo(self):
        cover = MANIFEST['assets']['marble-start']['meaning']
        problem = MANIFEST['assets']['teacher-14-minus-6']['meaning']
        self.assertEqual(cover['whole'], 14)
        self.assertEqual(cover['parts'], [6, 8])
        self.assertEqual(cover['unknown'], 'part')
        self.assertEqual(problem['whole'], cover['whole'])
        self.assertEqual(problem['parts'], cover['parts'])
        self.assertEqual(problem['answer'], 14 - 6)

    def test_a_real_result_is_required_before_each_demonstration_confirmation(self):
        for scene in (s for s in LESSON['scenes'] if s['type'] == 'interactive'):
            waits = [i for i, action in enumerate(scene['script']) if action.get('waitForDemoResult') is True]
            self.assertEqual(len(waits), 1)
            wait = waits[0]
            self.assertEqual(scene['script'][wait]['setState'], {'pause': False})
            self.assertIn('say', scene['script'][wait + 1])
            self.assertEqual(scene['script'][wait + 2]['setState'], {'demo': False, 'level': 1, 'pause': False})
            for cue_id in scene['gameAudio'].values():
                number = int(cue_id.rsplit('-', 1)[1])
                self.assertIn('say', scene['script'][number - 1])


if __name__ == '__main__':
    unittest.main()
