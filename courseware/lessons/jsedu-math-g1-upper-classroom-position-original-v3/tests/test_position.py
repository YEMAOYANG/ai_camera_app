"""Check that the spatial prompt routes and paired visual directions agree."""
from pathlib import Path
import json
import re
import unittest

HERE=Path(__file__).resolve().parents[1]

def config(page):
    source=(HERE/'pages'/f'{page}.js').read_text()
    return json.loads(re.search(r'const config = (\{.*?\});',source,re.S)[1])

class ClassroomPositionTests(unittest.TestCase):
    def test_delivery_targets_have_fixed_reference(self):
        for level,(take,put) in zip(config('desk-delivery')['levels'],[(-1,-1),(1,1),(-1,1)],strict=True):
            pickup,drop=dict(level['pickup']),dict(level['drop'])
            good,recipient=level['orders'][0]
            self.assertEqual(pickup[good]-pickup['tree'],take)
            self.assertEqual(drop[recipient]-drop['tree'],put)

    def test_every_maze_announcement_matches_first_edge_ordinal(self):
        settings=config('count-maze')
        expected=[[2,1,3,4],[2,1,3,4],[3,1,4,2]]
        for i,(level,positions) in enumerate(zip(settings['levels'],expected,strict=True)):
            row=[token for token in level['map'][2] if token in level['route']]
            if i==1:row.reverse()
            self.assertEqual([row.index(token)+1 for token in level['route']],positions)

    def test_quiz_and_source_visuals(self):
        lesson=json.loads((HERE/'lesson.json').read_text())
        questions=next(s['questions'] for s in lesson['scenes'] if s['type']=='quiz')
        self.assertEqual([q['answer'][0] for q in questions],list('BCAB'))
        for img in lesson['images'].values():self.assertTrue((HERE/img['file']).is_file())

if __name__=='__main__':
    unittest.main()
