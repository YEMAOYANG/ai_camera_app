from io import BytesIO
from unittest import TestCase

from PIL import Image, ImageDraw

from courseware.tools.authored_action_excerpt import compiled_level_cue_roles
from courseware.tools.tests.test_literal_marble_symbolic import symbolic_script
from courseware.tools.verify_runtime_excerpt import _marble_paint


def card_source():
    return symbolic_script().replace('  canvas.fillText(String(value), world.x, world.y);', """
  const raw=engine.data;
  const current=raw?.w;
  const drawPanel=(x,y,w,h)=>{
    K.draw.rr(canvas,x,y,w,h,19);
    canvas.fillStyle='#fff7e4'; canvas.fill();
    canvas.strokeStyle='#173c37'; canvas.lineWidth=7; canvas.stroke();
  };
  for(const target of current.targets){
    if(target.used)continue;
    drawPanel(target.x-50,179,100,100);
    K.draw.text(canvas,String(target.value),target.x,229,90,'#173c37');
  }
""")


def paint_spec(html):
    _, (_, levels) = compiled_level_cue_roles(html, include_queue=True)
    return levels[0].get('symbolicCardPaint')


class SymbolicCardPaintTests(TestCase):
    def test_only_frozen_current_target_shape_supplies_paint(self):
        source = card_source()
        self.assertEqual(paint_spec(source), {'width': 100, 'height': 100,
            'fill': [255, 247, 228], 'ink': [23, 60, 55]})
        for before, after in [('target.x-50', 'target.x-48'), ('String(target.value)', 'String(value)'),
                              ('String(target.value)', 'String(target.x)'), ("'#fff7e4'", 'value'),
                              ('target.x,229', 'target.x,230')]:
            with self.subTest(after=after):
                self.assertIsNone(paint_spec(source.replace(before, after, 1)))

    def test_portable_color_and_central_glyph_require_same_real_crop(self):
        card = paint_spec(card_source())
        fill, ink = map(tuple, (card['fill'], card['ink']))
        for mode in ('visible', 'blank', 'border', 'wrong-position', 'occluded'):
            with self.subTest(mode=mode):
                tile = Image.new('RGB', (28, 20), fill if mode != 'occluded' else (0, 0, 0))
                draw = ImageDraw.Draw(tile)
                if mode == 'visible':
                    draw.rectangle((10, 3, 17, 15), fill=ink)
                elif mode == 'border':
                    draw.rectangle((0, 0, 27, 19), outline=ink, width=2)
                elif mode == 'wrong-position':
                    draw.rectangle((1, 3, 4, 15), fill=ink)
                out = BytesIO()
                tile.save(out, format='PNG')
                if mode == 'visible':
                    self.assertEqual(_marble_paint(out.getvalue(), 28, 20, True, card), 456)
                    with self.assertRaises(ValueError):
                        _marble_paint(out.getvalue(), 28, 20, True)
                else:
                    with self.assertRaises(ValueError):
                        _marble_paint(out.getvalue(), 28, 20, True, card)
