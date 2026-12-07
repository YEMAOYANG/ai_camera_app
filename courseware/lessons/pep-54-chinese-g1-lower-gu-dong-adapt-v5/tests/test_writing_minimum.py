"""Course regression from the real V4 ordinary-slide minimum, without Chrome."""
import importlib.util
from copy import deepcopy
import json
import math
from pathlib import Path
import unittest

from PIL import Image
from courseware.kit import slides

SOURCE = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location('gudong_large_numbered_writing', SOURCE/'diagrams.py')
ART = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(ART)
LESSON = json.loads((SOURCE/'lesson.json').read_bytes())


def actual_layout(key, pictures=None):
    scene = next(s for s in LESSON['scenes'] if s['key'] == 'write-'+key)
    names = ('left-picture', 'right-picture')
    keys = [scene['data'][n.replace('-', '_')] for n in names]
    images = pictures or [Image.open(SOURCE/LESSON['images'][k]['file']).convert('RGB') for k in keys]
    rendered = slides.render(scene['template'], scene['data'],
        image_urls={k:k for k in keys},
        aspects={k:im.width/im.height for k,im in zip(keys,images)})
    elements = {e['id']:e for e in rendered['elements']}
    boxes = {n:[elements['image_'+n][p] for p in ('left','top','width','height')] for n in names}
    return scene, images, boxes, ART.project_numbered_parts(*images, boxes)


def require_real_ink_detail(key, images=None):
    _, _, boxes, projection = actual_layout(key, images)
    char, focus = ART.NUMBERED_FOCUS[key]
    left, top = boxes['left-picture'][:2]
    width = boxes['left-picture'][2]+boxes['right-picture'][2]
    height = boxes['left-picture'][3]
    points = [p for _,path in ART.STROKES[char] for p in path]
    sx, sy = 222/1000, 125/563
    roi = (math.floor((left+(min(p[0] for p in points)-.035)*width)*sx),
           math.floor((top+(min(p[1] for p in points)-.035)*height)*sy),
           math.ceil((left+(max(p[0] for p in points)+.035)*width)*sx),
           math.ceil((top+(max(p[1] for p in points)+.035)*height)*sy))
    ink = ART.projection_ink_bounds(projection, roi)
    assert ink, 'No actual colored character ink in its declared region'
    minimum_width, minimum_height = (70,75) if char in ('家','象') else (60,60)
    assert ink[2]-ink[0] >= minimum_width and ink[3]-ink[1] >= minimum_height, (key, ink)
    for ordinal in focus:
        px,py = ART.STROKES[char][ordinal-1][1][0]
        cx,cy = (left+px*width)*sx, (top+py*height)*sy
        red_count = gold_count = longest_red = 0
        for y in range(max(0,int(cy)-5), min(projection.height,int(cy)+6)):
            run = 0
            for x in range(max(0,int(cx)-5), min(projection.width,int(cx)+6)):
                rgb = projection.getpixel((x,y))
                red = max(abs(rgb[i]-(183,79,46)[i]) for i in range(3)) <= 28
                gold = max(abs(rgb[i]-(212,156,40)[i]) for i in range(3)) <= 35
                red_count += red; gold_count += gold
                run = run+1 if red else 0
                longest_red = max(longest_red,run)
        assert gold_count >= 12 and red_count >= 6 and longest_red >= 3, (
            key,ordinal,'actual starting ring / adjoining red ink too small',gold_count,red_count,longest_red)
    return ink


class WritingMinimumTests(unittest.TestCase):
    def test_actual_lesson_boxes_preserve_large_character_ink_and_each_focus_start(self):
        for key in ART.NUMBERED_FOCUS:
            with self.subTest(key=key):
                require_real_ink_detail(key)

    def test_the_old_real_paired_glyph_is_insufficient_in_physical_units(self):
        # V4 raw 8a0e891e... image_right-picture-detail was 39.9758x81.1395;
        # each actual 242px glyph sat in a 270px-wide row of the 270x548 PNG.
        original_picture_width = 39.975799560546875
        actual_glyph_width = original_picture_width*242/270
        actual_stroke_width = original_picture_width*round(242*.043)/270
        self.assertLess(actual_glyph_width, 36)
        self.assertLess(actual_stroke_width, 2)
        self.assertLess(actual_glyph_width, 70)
        self.assertLess(actual_stroke_width, 3)

    def test_large_containers_cannot_hide_small_ink_or_missing_start_markers(self):
        for key in ('jia-finish','xiang-finish'):
            _, images, _, _ = actual_layout(key)
            padded = []
            for original in images:
                image = Image.new('RGB',(original.width*2,original.height*2),ART.PAPER)
                image.paste(original,(original.width//2,original.height//2))
                padded.append(image)
            with self.assertRaises(AssertionError):
                require_real_ink_detail(key,padded)
            blank = [Image.new('RGB',image.size,ART.PAPER) for image in images]
            with self.assertRaises(AssertionError):
                require_real_ink_detail(key,blank)

    def test_static_diagram_halves_reassemble_one_true_glyph_and_never_claim_motion(self):
        for key,(char,focus) in ART.NUMBERED_FOCUS.items():
            scene, images, boxes, _ = actual_layout(key)
            full = Image.new('RGB',(1000,1000))
            full.paste(images[0],(0,0));full.paste(images[1],(600,0))
            self.assertEqual(full.tobytes(),ART.numbered_glyph(char,focus).tobytes())
            self.assertEqual(boxes['left-picture'][0]+boxes['left-picture'][2],boxes['right-picture'][0])
            self.assertEqual(scene['type'],'slide')
            text=''.join(a.get('say','') for a in scene['script'])
            for false_motion in ('刚添','刚写','这一步新加','深色已写过','新添的笔'):
                self.assertNotIn(false_motion,text)
            self.assertTrue(all(set(a) <= {'say','spotlight','laser'} for a in scene['script']))

    def test_spoken_family_and_elephant_start_points_belong_to_the_actual_spotlight(self):
        cases = {
            'jia-finish': [('第七笔',7),('第八笔',8),('第九笔',9),('第十笔',10)],
            'xiang-finish': [('第六笔',6),('第七笔',7),('第八、第九笔',8),
                             ('第八、第九笔',9),('第十笔',10),('第十一笔',11)],
        }
        def check(scene,key):
            char,_=ART.NUMBERED_FOCUS[key]
            target=None;seen=[]
            for action in scene['script']:
                if 'spotlight' in action:target=action['spotlight']
                for phrase,number in cases[key]:
                    if phrase in action.get('say',''):
                        x=ART.STROKES[char][number-1][1][0][0]
                        assert target==('left-picture' if x<.6 else 'right-picture'),(phrase,target,x)
                        seen.append(number)
            assert sorted(seen)==sorted(number for _,number in cases[key])
        for key in cases:
            scene,_,_,_=actual_layout(key);check(scene,key)
            wrong=deepcopy(scene)
            for action in wrong['script']:
                if action.get('spotlight')=='right-picture':action['spotlight']='left-picture'
            with self.assertRaises(AssertionError):check(wrong,key)


if __name__ == '__main__':
    unittest.main()
