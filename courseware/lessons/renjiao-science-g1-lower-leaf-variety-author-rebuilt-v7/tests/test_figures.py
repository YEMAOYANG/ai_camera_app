import importlib.util
import json
from pathlib import Path
import unittest
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('leaf_v5_figures', ROOT / 'figures.py')
figures = importlib.util.module_from_spec(spec)
spec.loader.exec_module(figures)


class LeafFiguresTests(unittest.TestCase):
    def test_contain_preserves_ratio_and_stays_in_the_authored_box(self):
        for size in [(2172, 724), (1254, 1254), (143, 355), (366, 77)]:
            x, y, width, height = figures.contain(size, (12, 18, 260, 204))
            self.assertGreaterEqual(x, 12); self.assertGreaterEqual(y, 18)
            self.assertLessEqual(x + width, 273); self.assertLessEqual(y + height, 223)
            self.assertLess(abs(width / height - size[0] / size[1]), .06)

    def test_observation_record_contour_comes_from_this_leaf_original(self):
        for key in ['pale-camphor', 'maple-blade']:
            dimensions, points = figures.green_contour(key)
            self.assertGreater(len(points), 80)
            with Image.open(ROOT / 'assets' / f'{key}.png') as image:
                self.assertEqual(dimensions, image.size)
                for x, y in points:
                    self.assertGreaterEqual(image.getpixel((x, y))[3], 140)

    def test_all_materialized_figure_crops_stay_inside_their_actual_sources(self):
        entries = json.loads((ROOT / 'asset-sources.json').read_text())['assets']
        for entry in entries:
            if entry.get('kind') != 'deterministic-layout': continue
            geometry = entry.get('geometry', {})
            if not isinstance(geometry, dict): continue
            crops = geometry.get('sourceCrops', [geometry.get('sourceCrop', geometry.get('crop'))])
            if crops == [None]: continue
            for crop, source in zip(crops, entry['inputs']):
                with Image.open(ROOT / 'assets' / f"{source['image']}.png") as image:
                    self.assertGreaterEqual(crop[0], 0); self.assertGreaterEqual(crop[1], 0)
                    self.assertLessEqual(crop[2], image.width); self.assertLessEqual(crop[3], image.height)
                    self.assertLess(crop[0], crop[2]); self.assertLess(crop[1], crop[3])

    def test_lobed_record_keeps_real_concavities_instead_of_a_column_envelope(self):
        _, points = figures.green_contour('maple-blade')
        with Image.open(ROOT / 'assets/maple-blade.png') as image:
            alpha = image.getchannel('A')
            interior_boundary = []
            for x, y in points:
                ys = [row for row in range(image.height) if alpha.getpixel((x, row)) >= 140]
                if min(ys) + 5 < y < max(ys) - 5: interior_boundary.append((x, y))
            self.assertGreater(len(interior_boundary), 20)

    def test_new_lesson_does_not_reference_the_rejected_netted_ginkgo(self):
        lesson = json.loads((ROOT / 'lesson.json').read_text())
        self.assertNotIn('ginkgo-top', lesson['images']); self.assertNotIn('ginkgo-side', lesson['images'])
        self.assertTrue(all((ROOT / value['file']).is_file() for value in lesson['images'].values()))

    def test_new_detail_pictures_are_exact_original_pixel_crops(self):
        entries = {row['assetKey']: row for row in json.loads((ROOT / 'asset-sources.json').read_text())['assets']}
        for key in ['petiole-broad-focus', 'petiole-maple-focus', 'vein-broad-focus', 'vein-maple-focus']:
            entry = entries[key]
            with Image.open(ROOT / entry['path']) as actual, Image.open(ROOT / 'assets' / (entry['inputs'][0]['image'] + '.png')) as original:
                expected = original.convert('RGBA').crop(entry['geometry']['sourceCrop'])
                self.assertEqual(actual.size, expected.size)
                self.assertEqual(actual.convert('RGBA').tobytes(), expected.tobytes())

    def test_record_and_parts_use_two_individual_picture_slots_without_the_old_nested_comparisons(self):
        slide_path = ROOT.parents[1] / 'kit/slides.py'
        module_spec = importlib.util.spec_from_file_location('leaf_test_slides', slide_path)
        slides = importlib.util.module_from_spec(module_spec); module_spec.loader.exec_module(slides)
        lesson = json.loads((ROOT / 'lesson.json').read_text())
        aspects = {}
        for key, value in lesson['images'].items():
            with Image.open(ROOT / value['file']) as image: aspects[key] = image.width / image.height
        keys = ['start-with-the-real-outline', 'compare-before-we-say-they-share-parts',
                'follow-the-petiole-to-its-ends', 'veins-stay-inside-the-blade']
        for key in keys:
            scene = next(scene for scene in lesson['scenes'] if scene['key'] == key)
            self.assertNotIn('right_picture_detail', scene['data'])
            rendered = slides.render(scene['template'], scene['data'],
                image_urls={key: key for key in lesson['images']}, aspects=aspects)
            pictures = [element for element in rendered['elements'] if element['type'] == 'image']
            self.assertEqual(len(pictures), 2)
            self.assertTrue(all(element['height'] >= 150 for element in pictures))
            if key == 'start-with-the-real-outline':
                self.assertTrue(all(element['width'] >= 360 for element in pictures))


if __name__ == '__main__': unittest.main()
