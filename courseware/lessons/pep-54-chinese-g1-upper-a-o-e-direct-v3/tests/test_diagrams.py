"""Source-level checks for handwriting geometry and pitch contours."""

from pathlib import Path
import sys
import tempfile
import unittest

from PIL import Image, ImageColor

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import diagrams


class DiagramTests(unittest.TestCase):
    def test_written_shapes_use_only_the_selected_band(self):
        ink = ImageColor.getrgb(diagrams.INK)
        for band in range(3):
            image = diagrams.writing_board((diagrams.A, diagrams.O, diagrams.E), band)
            rows = {y for y in range(image.height) for x in range(image.width)
                    if image.getpixel((x, y)) == ink}
            self.assertTrue(rows)
            self.assertTrue(all(16 + band * 60 < y < 16 + (band + 1) * 60 for y in rows))

    def test_pitch_starts_ends_and_turning_point(self):
        patterns = diagrams.PITCH
        self.assertEqual(patterns['flat'][0][1], patterns['flat'][-1][1])
        self.assertLess(patterns['rise'][-1][1], patterns['rise'][0][1])
        self.assertGreater(patterns['fall'][-1][1], patterns['fall'][0][1])
        self.assertGreater(max(y for _, y in patterns['dip']), max(patterns['dip'][0][1], patterns['dip'][-1][1]))
        self.assertEqual(diagrams.E[0][0][1], diagrams.E[0][2][1])
        self.assertLess(diagrams.E[0][-1][0], diagrams.E[0][2][0])

    def test_saved_geometry_matches_the_source_deterministically(self):
        saved = Path(__file__).resolve().parents[1] / 'assets'
        with tempfile.TemporaryDirectory() as temp:
            regenerated = Path(temp)
            diagrams.generate(regenerated)
            for path in regenerated.glob('*.png'):
                with Image.open(path) as actual, Image.open(saved / path.name) as expected:
                    self.assertEqual(actual.tobytes(), expected.tobytes(), path.name)


if __name__ == '__main__':
    unittest.main()
