import json
from pathlib import Path
import unittest


class AuthorizedStateCuesTest(unittest.TestCase):
    def test_each_game_cue_points_to_its_actual_instruction(self):
        lesson = json.loads((Path(__file__).resolve().parents[1] / 'lesson.json').read_text())
        scenes = {s['key']: s for s in lesson['scenes']}
        speeches = {f"{s['key']}-{i}": a['say'] for s in lesson['scenes']
                    for i, a in enumerate(s.get('script', []), 1) if 'say' in a}
        maze = scenes['take-the-number-cards']['gameAudio']
        delivery = scenes['deliver-by-number']['gameAudio']
        self.assertIn('几个十', speeches[maze['maze-34-tens']])
        self.assertIn('几个一', speeches[maze['maze-34-ones']])
        self.assertIn('没有珠', speeches[maze['maze-70-ones']])
        self.assertIn('以后', speeches[maze['maze-exit']])
        for amount, name in [(31, '三十一'), (80, '八十'), (83, '八十三'),
                             (47, '四十七'), (74, '七十四'), (61, '六十一')]:
            self.assertIn(name, speeches[delivery[f'delivery-{amount}-pick']])
            self.assertIn(name, speeches[delivery[f'delivery-{amount}-box']])
        self.assertIn('两位整十数', speeches['hear-and-write-15'])
        self.assertNotIn('已经进', speeches['take-the-number-cards-10'])
        self.assertNotIn('会清掉', speeches['take-the-number-cards-11'])

