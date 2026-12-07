import itertools
import json
from pathlib import Path
import re
import unittest


SOURCE=Path(__file__).resolve().parents[1]
NUM={x:i for i,x in enumerate('零一二三四五六七八九十')}
NUM['两']=2


def config(name):
    code=(SOURCE/'pages'/f'{name}.js').read_text()
    return json.loads(code.split('const config = ',1)[1].split(';\nconst board',1)[0])


class TenMathBindingTest(unittest.TestCase):
    def setUp(self):
        self.less=json.loads((SOURCE/'lesson.json').read_bytes())
        self.scenes={v['key']:v for v in self.less['scenes']}

    def cue(self, scene, key):
        row=self.scenes[scene]
        idx=int(row['gameAudio'][key].rsplit('-',1)[1])-1
        return row['script'][idx]['say']

    def test_ten_frame_spoken_gaps_match_unique_actual_targets(self):
        cfg=config('ten-frame-targets')
        for level,cues in zip(cfg['levels'],cfg['cues'],strict=True):
            self.assertEqual(level['queue'],cues['steps'])
            for cue,filled in level['pairs']:
                spoken=self.cue('p12',cue)
                match=re.search(r'空(.)格',spoken)
                expected=10-NUM[match[1]] if match else 10
                self.assertTrue(match or '全填满' in spoken)
                self.assertEqual(filled,expected)
                self.assertEqual(1,sum(t['value']==filled for t in level['targets']))

    def test_orchard_baskets_can_fit_every_whole_ten_group(self):
        c=config('ten-orchard')
        for level,cues in zip(c['levels'],c['cues'],strict=True):
            left,right=level['capacity']
            matches=re.match(r'左篮装(.)颗，右篮装(.)颗。',self.cue('p13',cues['goal']))
            self.assertEqual((left,right),tuple(NUM[x] for x in matches.groups()))
            self.assertEqual(10,left+right)
            values=[amount for amount,_ in level['batches']]
            self.assertEqual(10,sum(values))
            self.assertTrue(any(sum(n for n,x in zip(values,v) if x)==left
                                for v in itertools.product((False,True),repeat=len(values))))

    def test_quiz_uses_unique_declared_choices(self):
        for q in self.scenes['quiz']['questions']:
            used=[o['visual']['image'] for o in q['options'].values()]
            self.assertEqual(3,len(set(used)))
            for name in [q['visual']['image'],*used]:
                self.assertTrue((SOURCE/self.less['images'][name]['file']).is_file())
