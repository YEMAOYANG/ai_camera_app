import copy
import hashlib
import json
from pathlib import Path
import shutil
import tempfile
import unittest

from PIL import Image

from courseware.kit import slides
from courseware.kit.tests.test_slides import CASES, IMAGES
from courseware.tools import build


class SlidePresentationTests(unittest.TestCase):
    def render(self, presentation):
        data = copy.deepcopy(CASES['picture-points'])
        data['presentation'] = presentation
        return slides.render('picture-points', data, image_urls=IMAGES, aspects={'pic': 2})

    def test_all_unconfigured_templates_keep_original_bytes_names_and_ids(self):
        golden = {
            'title-picture': '8072b0e38debc141b1dc8c9e549946f37691765c6532c460808adfbc1df1441e',
            'picture-points': '245876d1d83667644df58eefac39b7bc00d6526fa2d8cb8c4083a9dc851139cd',
            'two-columns': 'f6fee68112a45a53b94c864eff642220bdb489e958326eaef0838faf1af139f6',
            'big-word': '3afcc8207df054c6b14344c87d296087334aa5044c846bc4ff078c79e7adf5a1',
            'steps': '0aa93e960d61678d1b5af8b0050d1fe5c33f677615cfb5f8017856c354e329b3',
            'summary': 'a33b9f72ff19b71b14bd1f494546230ba51fd6853f7e3dedd75230ca9571c145',
        }
        for name, data in CASES.items():
            result = slides.render(name, data, image_urls=IMAGES)
            encoded = json.dumps(result, ensure_ascii=False, sort_keys=True, separators=(',', ':')).encode()
            self.assertEqual(hashlib.sha256(encoded).hexdigest(), golden[name], name)

    def test_named_text_grows_without_losing_target_or_changing_source(self):
        presentation = {'text': {'point-1': {'box': [500, 112, 450, 180], 'fontSize': 80},
                                 'point-2': {'box': [500, 320, 450, 180], 'fontSize': 80}}}
        original = copy.deepcopy(presentation)
        result = self.render(presentation)
        elements = {e['id']: e for e in result['elements']}
        target = elements[result['names']['point-1']]
        self.assertEqual(target['id'], 'text_point-1')
        self.assertIn('font-size:80px', target['content'])
        self.assertEqual([target[k] for k in ('left', 'top', 'width', 'height')], [500, 112, 450, 180])
        self.assertEqual([elements['shape_card-1'][k] for k in ('left', 'top', 'width', 'height')],
                         [500, 112, 450, 180])
        self.assertEqual(presentation, original)

    def test_image_contains_original_aspect_and_keeps_its_source(self):
        result = self.render({'pictures': {'picture': {'box': [30, 100, 420, 420]}}})
        picture = next(e for e in result['elements'] if e['id'] == 'image_picture')
        self.assertEqual((picture['left'], picture['top'], picture['width'], picture['height']),
                         (30, 205, 420, 210))
        self.assertEqual(picture['src'], IMAGES['pic'])
        self.assertTrue(picture['fixedRatio'])

    def test_rejects_unknown_objects_and_arbitrary_markup_or_styles(self):
        cases = [None, {}, {'html': '<script>x</script>'}, {'pictures': {}},
                 {'pictures': {'absent': {'box': [0, 0, 100, 100]}}},
                 {'pictures': {'point-1': {'box': [0, 0, 100, 100]}}},
                 {'text': {'picture': {'box': [0, 0, 100, 100], 'fontSize': 20}}},
                 {'text': {'point-1': {'box': [500, 112, 450, 180], 'fontSize': 80, 'content': '<b>x</b>'}}},
                 {'pictures': {'picture': {'box': [30, 100, 420, 420], 'objectFit': 'cover'}}}]
        for value in cases:
            with self.subTest(value=value), self.assertRaises(slides.LayoutError):
                self.render(value)

    def test_rejects_nonfinite_boolean_negative_and_outside_boxes(self):
        for box in ([float('nan'), 100, 420, 420], [30, float('inf'), 420, 420],
                    [True, 100, 420, 420], [-1, 100, 420, 420], [30, 100, 0, 420],
                    [30, 100, 1000, 420], [30, 100, 420, 563], '30,100,420,420'):
            with self.subTest(box=box), self.assertRaises(slides.LayoutError):
                self.render({'pictures': {'picture': {'box': box}}})

    def test_fixed_font_never_silently_shrinks_to_fit(self):
        for size in (True, 17, 141, 80.5, '80'):
            with self.subTest(size=size), self.assertRaises(slides.LayoutError):
                self.render({'text': {'point-1': {'box': [500, 112, 450, 180], 'fontSize': size}}})
        with self.assertRaises(slides.LayoutError) as caught:
            self.render({'text': {'point-1': {'box': [500, 112, 80, 80], 'fontSize': 100}}})
        self.assertEqual(caught.exception.args[0], 'text_too_long')

    def test_semantic_foregrounds_cannot_cover_each_other(self):
        cases = [
            {'text': {'point-1': {'box': [100, 180, 420, 180], 'fontSize': 40}}},
            {'pictures': {'picture': {'box': [500, 150, 450, 300]}}},
            {'text': {'point-1': {'box': [500, 112, 450, 450], 'fontSize': 40}}},
        ]
        for value in cases:
            with self.subTest(value=value), self.assertRaises(slides.LayoutError) as caught:
                self.render(value)
            self.assertEqual(caught.exception.args[0], 'presentation_overlap')

    def test_source_compiler_keeps_names_and_rejects_invalid_presentation(self):
        fixture = Path(__file__).resolve().parents[2] / 'tools/tests/fixtures/build_lesson'
        with tempfile.TemporaryDirectory() as workspace:
            source, out = Path(workspace) / 'source', Path(workspace) / 'out'
            shutil.copytree(fixture, source)
            path = source / 'lesson.json'
            lesson = json.loads(path.read_text())
            first = lesson['scenes'][0]
            first['template'] = 'picture-points'
            first['data'] = dict(CASES['picture-points'], picture='picture', presentation={
                'text': {'point-1': {'box': [500, 112, 450, 180], 'fontSize': 80},
                         'point-2': {'box': [500, 320, 450, 180], 'fontSize': 80}}})
            first['script'] = [{'spotlight': 'point-1'}, {'say': '看清第一处，再想想它为什么不同。'}]
            path.write_text(json.dumps(lesson, ensure_ascii=False))
            result = build.prepare(source, out, stage_id='presentation-test', now_ms=123)
            self.assertEqual(result['body']['scenes'][0]['actions'][0]['elementId'], 'text_point-1')
            first['data']['presentation']['text']['point-1']['fontSize'] = 200
            path.write_text(json.dumps(lesson, ensure_ascii=False))
            with self.assertRaises(build.BuildError) as caught:
                build.prepare(source, out, stage_id='presentation-test', now_ms=123)
            self.assertEqual(caught.exception.args[0], 'template_failed')

    def test_later_card_cannot_cover_a_moved_picture_in_its_padding(self):
        data = {'title': '看图片', 'picture': 'a', 'points': ['先看形状'],
                'presentation': {'pictures': {'picture': {'box': [500, 130, 10, 80]}}}}
        with self.assertRaises(slides.LayoutError) as caught:
            slides.render('picture-points', data, image_urls={'a': '/a.png'}, aspects={'a': 1})
        self.assertEqual(caught.exception.args, ('presentation_overlap', 'image_picture, shape_card-1'))
        # Unmoved cards intentionally precede and contain their own text.
        del data['presentation']
        original = slides.render('picture-points', data, image_urls={'a': '/a.png'}, aspects={'a': 1})
        self.assertIn('point-1', original['names'])

    @staticmethod
    def extra_text_presentation():
        words = ('花', '鸟', '鱼')
        pinyin = ('yě', 'mò', 'niǎo')
        places = ((22, 160), (184, 180), (370, 224))
        return {
            'pictures': {'right-picture': {'box': [613, 97, 354, 211]},
                         'right-picture-detail': {'box': [613, 329, 354, 218]}},
            'text': {name: {'box': [left, 495, 140, 52], 'fontSize': 20}
                     for name, left in zip(('left-heading', 'left-body', 'right-heading', 'right-body'),
                                           (20, 165, 310, 455))},
            'extraText': [
                {'name': f'{kind}-{index}', 'text': text, 'box': [left, top, width, height], 'fontSize': size}
                for kind, texts, top, height, size in (('word', words, 105, 232, 140),
                                                       ('sound', pinyin, 342, 136, 74))
                for index, (text, (left, width)) in enumerate(zip(texts, places))],
        }

    def test_extra_text_compiles_six_independent_targets_and_preserves_two_images(self):
        fixture = Path(build.__file__).parent / 'tests/fixtures/build_lesson'
        with tempfile.TemporaryDirectory() as workspace:
            source, out = Path(workspace) / 'source', Path(workspace) / 'out'
            shutil.copytree(fixture, source)
            lesson_path = source / 'lesson.json'
            lesson = json.loads(lesson_path.read_text())
            first = lesson['scenes'][0]
            first['template'] = 'two-columns'
            Image.new('RGB', (48, 48), (21, 85, 80)).save(source / 'assets/detail.png')
            lesson['images']['detail'] = {'file': 'assets/detail.png'}
            # Both image objects must survive independently, including their
            # existing semantic names and media references.
            first['data'] = {k: v for k, v in CASES['two-columns'].items() if k != 'left_picture'}
            first['data'].update(right_picture='picture', right_picture_detail='detail',
                                 left={'heading': '看图', 'body': '听读'}, right={'heading': '观察', 'body': '找字'},
                                 presentation=self.extra_text_presentation())
            entries = first['data']['presentation']['extraText']
            first['script'] = [
                {'spotlight' if index % 2 == 0 else 'laser': row['name']} for index, row in enumerate(entries)
            ] + [{'say': '听老师读，再指给老师看。'}]
            lesson_path.write_text(json.dumps(lesson, ensure_ascii=False))
            result = build.prepare(source, out, stage_id='extra-text-test', now_ms=123)
            scene = result['body']['scenes'][0]
            ids = [action['elementId'] for action in scene['actions'][:6]]
            self.assertEqual(ids, ['text_' + row['name'] for row in entries])
            self.assertEqual(len(set(ids)), 6)
            elements = {element['id']: element for element in scene['content']['canvas']['elements']}
            for eid, row in zip(ids, entries):
                element = elements[eid]
                self.assertEqual(element['type'], 'text')
                self.assertIn(f'font-size:{row["fontSize"]}px', element['content'])
                self.assertIn(row['text'], element['content'])
            self.assertEqual({eid for eid, element in elements.items() if element['type'] == 'image'},
                             {'image_right-picture', 'image_right-picture-detail'})
            self.assertNotEqual(elements['image_right-picture']['src'], elements['image_right-picture-detail']['src'])

    def test_extra_text_uses_safe_plain_text_and_checks_the_exact_font_size(self):
        row = {'name': 'glyph', 'text': 'á <x> & y', 'box': [25, 445, 310, 90], 'fontSize': 39}
        result = self.render({'extraText': [row]})
        added = next(element for element in result['elements'] if element['id'] == 'text_glyph')
        self.assertIn('font-size:39px', added['content'])
        self.assertIn('á &lt;x&gt; &amp; y', added['content'])
        with self.assertRaisesRegex(slides.LayoutError, 'text_too_long'):
            self.render({'extraText': [{**row, 'box': [25, 445, 30, 50]}]})

    def test_extra_text_rejects_malformed_names_text_boxes_fonts_and_overlap(self):
        valid = {'name': 'glyph', 'text': 'á', 'box': [25, 445, 310, 90], 'fontSize': 39}
        invalid = [
            [], [valid]*13, [valid, valid], [{**valid, 'name': 'point-1'}],
            [{**valid, 'name': 'picture'}], [{**valid, 'name': 'x\"]'}],
            [{**valid, 'text': 'a\u0301'}], [{**valid, 'text': 'a\u200d'}],
            [{**valid, 'text': 'a\nb'}], [{**valid, 'style': 'font-size:99px'}],
            [{**valid, 'fontSize': 17}], [{**valid, 'fontSize': 141}], [{**valid, 'fontSize': False}],
            [{**valid, 'box': [True, 445, 300, 80]}], [{**valid, 'box': [0, 500, 90, 90]}],
            [{**valid, 'box': [float('nan'), 445, 100, 80]}],
        ]
        for rows in invalid:
            with self.subTest(rows=rows), self.assertRaises(slides.LayoutError):
                self.render({'extraText': rows})
        for rows in ([valid, {**valid, 'name': 'other'}],
                     [{**valid, 'box': [50, 200, 200, 90]}],
                     [{**valid, 'box': [510, 130, 200, 90]}]):
            with self.subTest(rows=rows), self.assertRaisesRegex(slides.LayoutError, 'presentation_overlap'):
                self.render({'extraText': rows})


if __name__ == '__main__':
    unittest.main()
