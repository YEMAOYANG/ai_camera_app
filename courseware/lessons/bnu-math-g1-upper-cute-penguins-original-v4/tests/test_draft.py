"""Check exact option keys, mathematical inventory and approved stock mapping."""
import json
from pathlib import Path
import re
import unittest

LESSON = Path(__file__).resolve().parents[1]
ROOT = LESSON.parents[2]


def config(page, entry):
    source = (LESSON / 'pages' / f'{page}.js').read_text()
    if 'const config =' in source:
        return json.loads(re.search(r'const config = (\{.*?\});', source, re.S)[1])
    return json.loads(re.search(rf'K.game\(K.gameTemplates\.{entry}\((\{{.*\}})\)\);', source, re.S)[1])


class PenguinDraftTest(unittest.TestCase):
    def test_every_fish_level_can_place_each_batch_into_one_basket(self):
        levels = config('fish-baskets', 'orchardCatch')['levels']
        self.assertEqual(len(levels), 4)
        for level in levels:
            quantities = [quantity for quantity, _ in level['batches']]
            left, right = level['capacity']
            self.assertEqual(left+right,sum(quantities))
            totals = {0}
            for quantity in quantities:
                totals |= {n+quantity for n in totals}
            self.assertIn(left,totals)

    def test_every_bubble_target_matches_the_spoken_total_and_visible(self):
        lesson = json.loads((LESSON / 'lesson.json').read_text())
        scene = next(s for s in lesson['scenes'] if s['key'] == 'p06')
        config_data = config('hidden-penguins','wordBubbles')
        numbers = '零一二三四五六七八九十'
        self.assertEqual(len(config_data['levels']),4)
        for level,cue in zip(config_data['levels'],config_data['cues'],strict=True):
            for round_data,step in zip(level['rounds'],cue['steps'],strict=True):
                ordinal = int(scene['gameAudio'][step].split('-')[-1])
                text = scene['script'][ordinal-1]['say']
                total, visible = (numbers.index(v) for v in re.findall('([一二三四五六七八九十])只',text))
                self.assertEqual(round_data['target'],f'group-{total-visible}')
                self.assertEqual(round_data['cards'].count(round_data['target']),1)
                self.assertEqual(len(set(round_data['cards'])),len(round_data['cards']))

    def test_question_visuals_are_tied_to_actual_assets(self):
        lesson = json.loads((LESSON / 'lesson.json').read_text())
        scene = next(s for s in lesson['scenes'] if s['type'] == 'quiz')
        self.assertEqual([q['answer'][0] for q in scene['questions']],['B','C','A','B'])
        for question in scene['questions']:
            for visual in [question['visual'],*(value['visual'] for value in question['options'].values())]:
                self.assertTrue((LESSON / lesson['images'][visual['image']]['file']).is_file())
