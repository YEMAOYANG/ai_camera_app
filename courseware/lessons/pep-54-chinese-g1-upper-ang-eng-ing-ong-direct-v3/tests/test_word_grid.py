"""Pin the occupied bands, tone marks, gap and narration of the course example."""

from hashlib import sha256
import json
from pathlib import Path
import sys
import unittest

from PIL import Image, ImageColor

SOURCE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SOURCE))
import word_grid


class WordGridTests(unittest.TestCase):
    def test_geometry_and_canonical_output(self):
        image = word_grid.render()
        with Image.open(SOURCE / 'assets/writing-grid.png') as attached:
            self.assertEqual(image.tobytes(), attached.tobytes())
        ink = ImageColor.getrgb(word_grid.INK)
        mark = ImageColor.getrgb(word_grid.MARK)
        top, mid, base, bottom = word_grid.LINES
        glyphs = {(x, y) for y in range(image.height) for x in range(image.width)
                  if image.getpixel((x, y)) == ink}
        occupied = {x for x, _ in glyphs}
        self.assertTrue(all(not (267 < x < 335) for x in occupied))
        self.assertTrue(any(mid < y < base for _, y in glyphs))
        self.assertTrue(all(top < y < bottom for _, y in glyphs))
        self.assertTrue(any(337 <= x <= 343 and top < y < mid for x, y in glyphs))
        for low, high in ((218, 261), (506, 553)):
            self.assertTrue(any(low < x < high and base < y < bottom for x, y in glyphs))
        self.assertEqual(image.getpixel((135, 66)), mark)
        self.assertEqual(image.getpixel((422, 64)), mark)
        self.assertEqual(image.getpixel((372, 69)), ink)

    def test_diagram_is_shown_before_explanation_and_voice_boundary_is_unchanged(self):
        raw = (SOURCE / 'lesson.json').read_bytes()
        lesson = json.loads(raw)
        mapping = json.loads((SOURCE / 'phonics-cue-bindings.json').read_bytes())
        scene = next(s for s in lesson['scenes'] if s['key'] == 'writing-word')
        self.assertEqual(scene['data']['picture'], 'writing-grid')
        self.assertEqual(scene['script'][0], {'spotlight': 'picture'})
        self.assertEqual(scene['script'][2], {'say': '明亮'})
        self.assertEqual(mapping['lessonSha256'], sha256(raw).hexdigest())
        self.assertEqual(mapping['mustExcludeFromGenericTeacherTts']['writing-word-3']['status'],
                         'recording_unbound')
        self.assertEqual([i for i, step in enumerate(scene['script']) if 'spotlight' in step],
                         [0, 3, 6, 9])
        self.assertTrue(all(len(step.get('say', '')) <= 40 for step in scene['script']))


if __name__ == '__main__':
    unittest.main()
