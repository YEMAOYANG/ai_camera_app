"""Keep the curriculum's steps, picture answers, and camera anchors consistent."""
from pathlib import Path
import sys
import unittest
from PIL import ImageChops

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'diagrams'))
from render import (QUIZ_ROUTE, QUIZ_SPOTS, ROOMS, TEACH_ROUTE, TEACH_SPOTS,
                    campus_map, difference, turn_in_place, complete_clue)


class CampusModel(unittest.TestCase):
    def test_demonstration_route_counts_steps_from_each_new_start(self):
        self.assertEqual(TEACH_ROUTE,[(TEACH_SPOTS['pot-plant'],TEACH_SPOTS['ochre-bench']),
                                     (TEACH_SPOTS['ochre-bench'],TEACH_SPOTS['blue-book'])])
        self.assertEqual([(b[0]-a[0],b[1]-a[1]) for a,b in TEACH_ROUTE],[(3,0),(0,-2)])

    def test_grid_does_not_cover_the_east_label(self):
        image=campus_map(TEACH_SPOTS,TEACH_ROUTE).convert('RGB')
        # This part of the east glyph is clear of both the arrow and the grid.
        ink_pixels=image.crop((89,77,108,87)).getcolors()
        self.assertGreater(dict((color,count) for count,color in ink_pixels).get((36,71,59),0),10)

    def test_quiz_route_starts_at_a_different_landmark_and_turns_north_then_east(self):
        self.assertEqual(QUIZ_ROUTE,[(QUIZ_SPOTS['campus-flag'],QUIZ_SPOTS['wind-chime']),
                                    (QUIZ_SPOTS['wind-chime'],QUIZ_SPOTS['notice-board'])])
        self.assertEqual([(b[0]-a[0],b[1]-a[1]) for a,b in QUIZ_ROUTE],[(0,-2),(2,0)])

    def test_west_facing_right_points_north(self):
        self.assertEqual(difference('西',(0,-1)),(0,1))

    def test_both_cameras_share_order_and_distinct_matching_landmarks(self):
        rooms=list(ROOMS.values())
        self.assertEqual([r['symbol'] for r in rooms],['blue-book','plum-drum','wood-palette'])
        self.assertEqual([r['neighbor'] for r in rooms],['ochre-bench','pot-plant','notice-board'])
        self.assertEqual([r['x'] for r in rooms],sorted(r['x'] for r in rooms))
        self.assertTrue(all(abs(r['offset'])<75 for r in rooms))

    def test_turning_in_place_keeps_the_map_and_landmarks_in_place(self):
        north,east=turn_in_place('北').convert('RGB'),turn_in_place('东').convert('RGB')
        for box in [(15,15,145,140),(275,25,405,130),(490,160,620,280),(275,310,405,400)]:
            self.assertIsNone(ImageChops.difference(north.crop(box),east.crop(box)).getbbox())
        self.assertIsNotNone(ImageChops.difference(north.crop((285,145,475,307)),east.crop((285,145,475,307))).getbbox())
        # Same fixed east landmark lies to the right facing north, forward facing east.
        self.assertEqual(difference('北',(1,0)),(0,1))
        self.assertEqual(difference('东',(1,0)),(1,0))
        self.assertEqual(difference('东',(0,1)),(0,1))

    def test_complete_clue_has_a_visible_centered_origin_ring_and_north_marker(self):
        image=complete_clue('b').convert('RGB')
        # The red circle is centered on the child, unlike the old off-center dot.
        rust=(173,73,53)
        self.assertEqual(image.getpixel((138,150)),rust)
        self.assertEqual(image.getpixel((248,150)),rust)
        self.assertNotEqual(image.getpixel((325,49)),image.getpixel((300,49)))


if __name__=='__main__':
    unittest.main()
