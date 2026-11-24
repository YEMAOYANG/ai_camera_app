"""Check the view pairs and the distinguishing marks in the flower exercises."""
from pathlib import Path
import sys
import unittest

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'diagrams'))
from render import PHOTOS, SHAPES, art, flower_mark, neutral, sample_comparison, sketch, smell_pose


class FlowerModels(unittest.TestCase):
    def test_pairs_show_one_specimen_from_above_and_side(self):
        for kind,(above,side) in PHOTOS.items():
            a,b=art(above),art(side)
            self.assertNotEqual(a.tobytes(),b.tobytes())
            self.assertLess(abs(a.width/b.width-1),.18,kind)
            self.assertLessEqual(b.height,a.height,kind)

    def test_the_funnel_and_cross_use_the_view_showing_that_shape(self):
        self.assertEqual(SHAPES['trumpet'],PHOTOS['trumpet'][1])
        self.assertEqual(SHAPES['cross'],PHOTOS['cross'][0])

    def test_sort_samples_use_the_same_colors(self):
        colors=lambda im:set(pixel for _,pixel in im.getcolors(32))
        self.assertEqual(len({frozenset(colors(neutral(k,v))) for k,v in SHAPES.items()}),1)

    def test_record_options_do_not_collapse(self):
        self.assertEqual(len({sketch(mode).tobytes() for mode in ('all','center','wrong-shape')}),3)

    def test_waft_arrow_spans_the_air_between_flower_and_nose(self):
        for point in ((313,142),(257,147),(176,96)):
            self.assertEqual(smell_pose('flower-waft').getpixel(point),(35,110,101,255))
            for distractor in ('flower-look','flower-lean'):
                self.assertNotEqual(smell_pose(distractor).getpixel(point),(35,110,101,255))

    def test_comparison_uses_equal_reference_lines_and_unequal_sample_widths(self):
        im=sample_comparison()
        sizes=[]
        for start in (29,272,515):
            guide=[im.getpixel((x,320)) for x in range(start,start+209)]
            sizes.append(guide.count((166,69,55,255)))
            self.assertTrue(all(pixel in ((86,120,84,255),(166,69,55,255)) for pixel in guide))
        self.assertLess(sizes[0],sizes[2])
        self.assertLess(sizes[2],sizes[1])

    def test_quiz_marks_are_wholly_inside_one_petal_or_outside_the_flower(self):
        flower=flower_mark('wild-rose','center')
        blank=(221,235,207,255)
        for label,center,on_flower in (('petal',(442,146),True),('gap',(546,142),False)):
            annotated=flower_mark('wild-rose',label)
            self.assertEqual(annotated.getpixel((center[0]+38,center[1])),(166,69,55,255))
            for dx in range(-38,39):
                for dy in range(-38,39):
                    if dx*dx+dy*dy<=38*38:
                        self.assertEqual(flower.getpixel((center[0]+dx,center[1]+dy))!=blank,on_flower)


if __name__=='__main__':
    unittest.main()
