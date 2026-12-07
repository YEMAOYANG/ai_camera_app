"""Draw pinyin stroke and pitch diagrams used by the editable lesson."""

from pathlib import Path

from PIL import Image, ImageDraw

PAPER = '#fff9ec'
INK = '#253d46'
GRID = '#91a8ad'
FOCUS = '#a64438'
TONE = '#26686d'

A = (
    ((70, 11), (59, 7), (46, 7), (34, 14), (28, 25), (28, 37),
     (35, 49), (49, 54), (61, 53), (71, 45)),
    ((72, 8), (72, 36), (72, 49), (77, 54), (82, 54)),
)
O = (((70, 12), (57, 7), (44, 9), (34, 16), (29, 28), (30, 41),
      (39, 50), (52, 54), (64, 51), (73, 42), (77, 31), (75, 20), (70, 12)),)
E = (((36, 31), (53, 31), (74, 31), (73, 19), (65, 11), (53, 8),
      (42, 12), (34, 20), (29, 33), (32, 43), (40, 51), (52, 54), (67, 51)),)

PITCH = {
    'flat': ((24, 58), (202, 58)),
    'rise': ((24, 130), (202, 48)),
    'dip': ((24, 72), (78, 128), (108, 146), (136, 141), (164, 106), (202, 62)),
    'fall': ((24, 44), (202, 139)),
}


def canvas(width, height):
    image = Image.new('RGB', (width, height), PAPER)
    return image, ImageDraw.Draw(image)


def stroke(draw, path, offset, color, width=8, dot=True):
    ox, oy = offset
    points = [(x + ox, y + oy) for x, y in path]
    draw.line(points, fill=color, width=width, joint='curve')
    if dot:
        x, y = points[0]
        draw.ellipse((x - 5, y - 5, x + 5, y + 5), fill=FOCUS)


def guide(draw, x, y, width):
    for row in range(4):
        line_y = y + row * 60
        draw.line((x, line_y, x + width, line_y), width=2, fill=GRID)


def writing_board(cases, band=1):
    image, draw = canvas(620, 214)
    guide(draw, 20, 16, 580)
    y = 16 + band * 60
    for index, glyph in enumerate(cases):
        for path in glyph:
            stroke(draw, path, (50 + index * 171, y), INK)
    return image


def route(kind):
    image, draw = canvas(230, 174)
    stroke(draw, PITCH[kind], (0, 0), TONE, width=9)
    return image


def tone_board():
    image, draw = canvas(640, 374)
    for index, kind in enumerate(PITCH):
        offset = (42 + 310 * (index % 2), 8 + 185 * (index // 2))
        stroke(draw, PITCH[kind], offset, TONE, width=10)
    return image


def e_route(alternative):
    image, draw = canvas(205, 145)
    start = E[0][:3]
    stroke(draw, start, (50, 36), INK)
    branch = {
        'closed': ((74, 31), (70, 15), (53, 8), (38, 15), (29, 35), (35, 48), (56, 55), (74, 31)),
        'continue': E[0][2:],
        'restart': ((58, 36), (58, 75)),
    }
    if alternative:
        stroke(draw, branch[alternative], (50, 36), TONE)
    return image


def generate(destination):
    destination.mkdir(exist_ok=True)
    signs = {
        'ao-strokes': writing_board((A[:1], A, O)),
        'e-strokes': writing_board(((E[0][:3],), E)),
        'quiz-grid': writing_board(()),
        'quiz-e': e_route(None),
        'four-contours': tone_board(),
    }
    for band, name in enumerate(('grid-top', 'grid-middle', 'grid-bottom')):
        signs[name] = writing_board((A, O, E), band)
    for name in PITCH:
        signs[f'tone-{name}'] = route(name)
    for name in ('closed', 'continue', 'restart'):
        signs[f'e-{name}'] = e_route(name)
    # The quiz assets retain the pitch shape but add a start and end marker as context.
    for name, kind in (('quiz-rise', 'rise'), ('quiz-turn', 'dip')):
        im = route(kind)
        draw = ImageDraw.Draw(im)
        x, y = PITCH[kind][-1]
        draw.ellipse((x - 8, y - 8, x + 8, y + 8), outline=INK, width=3)
        signs[name] = im
    for name, image in signs.items():
        image.save(destination / f'{name}.png', optimize=True)


if __name__ == '__main__':
    generate(Path(__file__).with_name('assets'))
