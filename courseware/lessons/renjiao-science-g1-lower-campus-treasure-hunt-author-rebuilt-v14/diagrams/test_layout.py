import hashlib
import importlib.util
import os
from pathlib import Path
import shutil
import tempfile
import unittest

from PIL import Image

SOURCE=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('campus_diagram_layout',Path(__file__).with_name('layout.py'))
layout=importlib.util.module_from_spec(spec)
spec.loader.exec_module(layout)


class DiagramGeometryTests(unittest.TestCase):
    def test_given_route_turns_and_family_route_have_the_stated_cardinal_directions(self):
        good=layout.route_geometry('correct')['segments']
        wrong=layout.route_geometry('wrong')['segments']
        self.assertEqual(good[0],wrong[0])
        self.assertEqual(good[0][0][1],good[0][1][1])
        self.assertGreater(good[0][1][0],good[0][0][0])
        self.assertEqual(good[1][0][0],good[1][1][0])
        self.assertLess(good[1][1][1],good[1][0][1])
        self.assertGreater(wrong[1][1][1],wrong[1][0][1])
        family=layout.route_geometry('family')['segments']
        self.assertLess(family[0][1][1],family[0][0][1])
        self.assertGreater(family[1][1][0],family[1][0][0])

    def test_fit_keeps_original_aspect_ratio_and_stays_in_the_declared_box(self):
        canvas=Image.new('RGBA',(300,200),'white')
        original=Image.new('RGBA',(400,100),'blue')
        x,y,w,h=layout.fit(canvas,original,(20,30,200,120))
        self.assertEqual((w,h),(200,50))
        self.assertGreaterEqual(x,20);self.assertGreaterEqual(y,30)
        self.assertLessEqual(x+w,220);self.assertLessEqual(y+h,150)

    def test_heading_and_right_arrows_retain_a_visible_core_in_the_minimum_pair(self):
        # A full paired diagram is about 190 physical px in the current minimum
        # slide. Sample each half at 95px, using real resampling rather than font size.
        regions=[(False,layout.RED,(198,50,230,116),False),
                 (False,layout.BLUE,(255,163,323,191),True),
                 (True,layout.RED,(255,131,323,160),True),
                 (True,layout.BLUE,(200,197,229,265),False)]
        for east,color,box,horizontal in regions:
            picture=layout.facing(SOURCE/'assets',east).resize((95,71),Image.Resampling.LANCZOS).convert('RGB')
            rgb=tuple(bytes.fromhex(color[1:]));points=[]
            left,top,right,bottom=box
            for y in range(int(top*71/300),min(71,int(bottom*71/300)+1)):
                for x in range(int(left*95/400),min(95,int(right*95/400)+1)):
                    if max(abs(a-b) for a,b in zip(picture.getpixel((x,y)),rgb))<=24:points.append((x,y))
            self.assertTrue(points)
            width=max(x for x,y in points)-min(x for x,y in points)+1
            height=max(y for x,y in points)-min(y for x,y in points)+1
            self.assertGreaterEqual(width if horizontal else height,11)
            self.assertGreaterEqual(height if horizontal else width,3)
            self.assertGreaterEqual(len(points),24)

    def test_all_derived_diagrams_are_reproducible_and_never_overwrite_source_images(self):
        parent=Path(os.environ['MIRA_TASK_TMPDIR'])
        with tempfile.TemporaryDirectory(dir=parent) as temporary:
            destination=Path(temporary);(destination/'assets').mkdir()
            for image in (SOURCE/'assets').glob('*.png'):
                shutil.copy2(image,destination/'assets'/image.name)
            before={p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in (destination/'assets').glob('*.png')}
            first=layout.render_all(destination);second=layout.render_all(destination)
            self.assertEqual(first,second)
            self.assertEqual(len(first),13)
            self.assertEqual(before,{p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in (destination/'assets').glob('*.png')})
            for row in first.values():
                self.assertTrue(row['sourceInputs'])
                self.assertTrue((destination/row['file']).is_file())
            for place in ['reading','music','studio']:
                a=first[f'checkpoint-top-{place}'];b=first[f'checkpoint-front-{place}']
                self.assertNotEqual(a['sha256'],b['sha256'])
                self.assertIn(f'checkpoint-top-{place}',a['sourceInputs'])
                self.assertNotIn(f'checkpoint-front-{place}',a['sourceInputs'])


if __name__=='__main__':
    unittest.main()
