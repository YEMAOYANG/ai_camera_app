"""The narrated practice map must match the actual game, not the teaching map."""
import sys
import json
from pathlib import Path
import unittest

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'diagrams'))
from game_maps import layouts

class PracticeMaps(unittest.TestCase):
    def test_playback_cues_resolve_on_their_own_visible_practice_map(self):
        root=Path(__file__).resolve().parents[1]
        lesson=json.loads((root/'lesson.json').read_text())
        scenes={s['key']:s for s in lesson['scenes']}
        actions={f"{s['key']}-{i}":(s,beat['say'])
                 for s in lesson['scenes'] for i,beat in enumerate(s.get('script',[]),1)
                 if 'say' in beat}
        cues=scenes['draw-then-drive']['gameAudio']
        route_cues=[('hunt-plant-to-bucket','game-map-one'),
                    ('hunt-bucket-to-drum','game-map-one'),('hunt-drum-exit','game-map-one'),
                    ('hunt-book-to-bench','game-map-two'),('hunt-turn-right-chime','game-map-two'),
                    ('hunt-chime-exit','game-map-two'),('hunt-bench-to-palette','game-map-three'),
                    ('hunt-palette-to-tin','game-map-three'),('hunt-tin-to-board','game-map-three'),
                    ('hunt-board-exit','game-map-three')]
        for cue,key in route_cues:
            scene,text=actions[cues[cue]]
            self.assertEqual(scene['key'],key)
            self.assertEqual(scene['data']['picture'],key)
            self.assertTrue(text)

    def test_exact_cardinal_distances_and_walkable_segments(self):
        expected=[[(4,0),(0,-2),(2,0)],[(-4,0),(0,-4),(4,0)],
                  [(5,0),(0,-3),(-4,0),(0,2)]]
        for (grid,positions,route),vectors in zip(layouts(),expected):
            actual=[]
            for a,b in zip(route,route[1:]):
                x,y=positions[a];xx,yy=positions[b];dx,dy=xx-x,yy-y
                actual.append((dx,dy))
                self.assertTrue((dx==0) != (dy==0))
                step=(0 if dx==0 else dx//abs(dx),0 if dy==0 else dy//abs(dy))
                for n in range(max(abs(dx),abs(dy))+1):
                    self.assertNotEqual(grid[y+n*step[1]][x+n*step[0]],'#')
            self.assertEqual(actual,vectors)

if __name__=='__main__':unittest.main()
