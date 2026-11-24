"""Route cues stay in their game and agree with the real grid."""
import sys
import json
from pathlib import Path
import unittest

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'diagrams'))
from game_maps import layouts

class PracticeMaps(unittest.TestCase):
    def test_route_cues_are_only_delivered_in_the_maze(self):
        root=Path(__file__).resolve().parents[1]
        lesson=json.loads((root/'lesson.json').read_text())
        maze_index=next(i for i,scene in enumerate(lesson['scenes'])
                        if scene['key']=='draw-then-drive')
        maze=lesson['scenes'][maze_index]
        self.assertEqual(maze['gameAudioVersion'],2)
        spoken_before={beat['say'] for scene in lesson['scenes'][:maze_index]
                       for beat in scene['script'] if 'say' in beat}
        for cue,action_id in maze['gameAudio'].items():
            scene_key,ordinal=action_id.rsplit('-',1)
            self.assertEqual(scene_key,maze['key'],cue)
            self.assertNotIn(maze['script'][int(ordinal)-1]['say'],spoken_before,cue)
        self.assertFalse(any(key.startswith('game-map-') for key in lesson['images']))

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
