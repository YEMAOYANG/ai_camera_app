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


if __name__ == '__main__': unittest.main()
