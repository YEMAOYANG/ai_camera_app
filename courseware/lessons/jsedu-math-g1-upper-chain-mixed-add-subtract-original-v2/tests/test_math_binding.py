import itertools
import json
from pathlib import Path
import re
import unittest


SOURCE = Path(__file__).resolve().parents[1]
NUMERAL = {value: index for index, value in enumerate('零一二三四五六七八九')}
NUMERAL['两'] = 2


def game_config(name):
    src = (SOURCE / 'pages' / f'{name}.js').read_text()
    return json.loads(src.split('const config = ', 1)[1].split(';\nconst board', 1)[0])


class MathBindingTest(unittest.TestCase):
    def setUp(self):
        self.lesson = json.loads((SOURCE / 'lesson.json').read_bytes())
        self.pages = {page['key']: page for page in self.lesson['scenes']}

    def cue(self, page, name):
        scene = self.pages[page]
        index = int(scene['gameAudio'][name].rsplit('-', 1)[1])
        return scene['script'][index-1]['say']

    def test_two_step_goal_matches_target_and_legal_intermediate(self):
        cfg = game_config('two-step-targets')
        for level, audio in zip(cfg['levels'], cfg['cues'], strict=True):
            self.assertEqual(level['queue'], audio['steps'])
            for key, result in level['pairs']:
                voice = self.cue('p18', key)
                match = re.fullmatch(r'原有(.)枚。先([添取])(.)枚，再([添取])(.)枚。最后有几枚？', voice)
                self.assertIsNotNone(match, voice)
                initial, first, a, second, b = match.groups()
                intermediate = NUMERAL[initial] + NUMERAL[a] * (1 if first=='添' else -1)
                final = intermediate + NUMERAL[b] * (1 if second=='添' else -1)
                self.assertIn(intermediate, range(10))
                self.assertEqual(final, result)
                self.assertEqual(1, sum(slot['value']==final for slot in level['targets']))

    def test_three_actual_bunches_can_fill_both_baskets(self):
        cfg = game_config('three-group-orchard')
        for level, audio in zip(cfg['levels'],cfg['cues'],strict=True):
            left,right=level['capacity']
            voice=self.cue('p19',audio['goal'])
            match=re.match(r'左篮装(.)颗，右篮装(.)颗。',voice)
            self.assertIsNotNone(match,voice)
            self.assertEqual((left,right),tuple(NUMERAL[n] for n in match.groups()))
            bunches=[count for count,_ in level['batches']]
            self.assertEqual(3,len(bunches))
            self.assertEqual(left+right,sum(bunches))
            self.assertTrue(any(sum(count for count,in_left in zip(bunches,bits) if in_left)==left
                                for bits in itertools.product((0,1),repeat=3)))

    def test_quiz_distinct_choices_are_declared_assets(self):
        for item in self.pages['quiz']['questions']:
            pictures=[o['visual']['image'] for o in item['options'].values()]
            self.assertEqual(3,len(set(pictures)))
            for name in [item['visual']['image'],*pictures]:
                path=self.lesson['images'][name]['file']
                self.assertTrue((SOURCE/path).is_file())
