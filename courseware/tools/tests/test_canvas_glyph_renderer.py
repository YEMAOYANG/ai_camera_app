from unittest import TestCase

from courseware.tools.compiled_game_config import _audit_glyph_renderer, _tokens


RENDERER = """
const paint = (value, x, y, size, maxWidth, strokeWidth = 0) => {
  surface.save();
  surface.font = '700 ' + size + 'px ' + K.FONT;
  surface.textAlign = 'center';
  surface.textBaseline = 'middle';
  surface.fillStyle = surface.strokeStyle = '#173c37';
  surface.lineJoin = 'round';
  surface.translate(x, y);
  const glyphs = [...String(value)];
  const advances = glyphs.map(glyph => surface.measureText(glyph).width);
  const total = advances.reduce((sum, advance) => sum + advance, 0);
  surface.scale(Math.min(1, maxWidth / total), 1);
  let start = -total / 2;
  glyphs.forEach((glyph, index) => {
    const advance = advances[index];
    const center = start + advance / 2;
    if (glyph === '7') {
      const cap = Math.min(advance * .41, size * .24);
      surface.beginPath();
      surface.moveTo(center - cap, -size * .20);
      surface.lineTo(center + size * .025, -size * .37);
      surface.lineTo(center + size * .025, size * .30);
      surface.moveTo(center - cap, size * .30);
      surface.lineTo(center + cap, size * .30);
      surface.lineCap = 'round';
      surface.lineWidth = size * .115;
      surface.stroke();
    } else {
      if (strokeWidth > 0) {
        surface.lineWidth = strokeWidth;
        surface.strokeText(glyph, center, 0);
      }
      surface.fillText(glyph, center, 0);
    }
    start += advance;
  });
  surface.restore();
};
paint(number, tile.x, 229, 104, 150, 3);
"""


class CanvasGlyphRendererTests(TestCase):
    def test_pure_renderer_exposes_only_literal_ink_and_preserves_caller(self):
        source = _tokens(RENDERER)
        outer, proof = _audit_glyph_renderer(source, 'surface', {'world'})
        self.assertEqual(proof, {'paint': '173c37'})
        self.assertIn('tile', outer)
        self.assertNotIn('measureText', outer)
        self.assertNotIn('save', outer)

    def test_cannot_admit_state_writes_or_noncanvas_calls(self):
        for before, after in [
            ('surface.save();', 'surface.save(); world.i=1;'),
            ('surface.restore();', 'world.restore();'),
            ('surface.restore();', ''),
            ('surface.measureText(glyph)', 'surface[method](glyph)'),
            ('surface.fillText(glyph, center, 0)', 'other.fillText(glyph, center, 0)'),
            ("'#173c37'", 'world.ink'),
            ('size * .115', 'size * 100'),
            ("glyph === '7'", 'glyph === world.token'),
            ('start += advance;', 'world.progress += advance;'),
        ]:
            with self.subTest(after=after):
                tokens = _tokens(RENDERER.replace(before, after, 1))
                self.assertEqual(_audit_glyph_renderer(tokens, 'surface', {'world'}), (tokens, {}))
