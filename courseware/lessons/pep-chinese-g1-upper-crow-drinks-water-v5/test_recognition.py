import json
from pathlib import Path
import unittest
import recognition_cards

ROOT = Path(__file__).parent

class RecognitionTest(unittest.TestCase):
    def test_exact_official_twelve_distinct_targets(self):
        self.assertEqual(set(''.join(recognition_cards.GROUPS)), set('喝只处找着许石出法放进高'))
        self.assertEqual(sum(map(len, recognition_cards.GROUPS)), 12)

    def test_original_questions_and_games_are_unchanged(self):
        original = ROOT.with_name('pep-chinese-g1-upper-crow-drinks-water')
        old = json.loads((original/'lesson.json').read_text())
        new = json.loads((ROOT/'lesson.json').read_text())
        self.assertEqual([s for s in old['scenes'] if s['type'] in ('interactive','quiz')],
                         [s for s in new['scenes'] if s['type'] in ('interactive','quiz')])
        for path in (original/'pages').iterdir():
            if path.is_file():
                self.assertEqual(path.read_bytes(), (ROOT/'pages'/path.name).read_bytes())

    def test_each_large_glyph_has_ink_clear_of_card_edges(self):
        for group in recognition_cards.GROUPS:
            image = recognition_cards.render(group)
            for index in range(3):
                box = image.crop((index*320, 0, (index+1)*320, 360))
                ink = box.point(lambda value: value).convert('RGB')
                points = [(x,y) for y in range(360) for x in range(320)
                          if all(c < 62 for c in ink.getpixel((x,y)))]
                self.assertTrue(points)
                self.assertGreater(min(x for x,y in points), 20)
                self.assertLess(max(x for x,y in points), 300)
                self.assertGreater(min(y for x,y in points), 20)
                self.assertLess(max(y for x,y in points), 340)

if __name__ == '__main__':
    unittest.main()
