"""Draw exact lesson pieces and question alternatives with Pillow."""
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1] / 'assets'
PAPER = '#fff1d5'
INK = '#304540'
GREEN = '#418778'
BLUE = '#5983af'
ORANGE = '#d77c45'
YELLOW = '#ddb25a'
PURPLE = '#8e71a2'
RED = '#b45156'


def board(name, draw_image, size=(800, 430)):
    im = Image.new('RGB', size, PAPER)
    draw_image(ImageDraw.Draw(im), *size)
    im.save(ROOT / f'{name}.png', optimize=True)


def block(d, x, y, width, height, color):
    depth = min(24, height * .3)
    d.rectangle((x, y + depth, x + width, y + height), color, INK, 3)
    d.polygon([(x, y + depth), (x + depth, y), (x + width + depth, y),
               (x + width, y + depth)], '#e8cda7', INK)
    d.polygon([(x + width, y + depth), (x + width + depth, y),
               (x + width + depth, y + height - depth),
               (x + width, y + height)], '#477066', INK)


def roller(d, x, y, length, diameter, color):
    end = diameter * .48
    d.rounded_rectangle((x, y, x + length, y + diameter), end, color, INK, 3)
    d.ellipse((x, y, x + 2 * end, y + diameter), '#f1c48b', INK, 3)


def flat(d, name, x, y, size, color):
    if name == 'round':
        d.ellipse((x, y, x + size, y + size), color, INK, 3)
    elif name == 'tri':
        d.polygon([(x + size / 2, y), (x + size, y + size), (x, y + size)], color, INK)
    else:
        w, h = (size, size) if name == 'square' else (size, size * .5)
        if name == 'upright':
            w, h = h, w
        d.rectangle((x, y, x + w, y + h), color, INK, 3)


def car(d, x, y):
    # The rollers are deliberately in front, so there are no implied hidden parts.
    roller(d, x + 8, y + 84, 88, 42, ORANGE)
    roller(d, x + 116, y + 84, 88, 42, BLUE)
    block(d, x, y + 49, 220, 60, GREEN)
    block(d, x + 84, y, 61, 65, YELLOW)


def car_parts(d, x, y):
    block(d, x, y, 220, 60, GREEN)
    block(d, x + 77, y + 82, 61, 65, YELLOW)
    roller(d, x + 11, y + 167, 88, 42, ORANGE)
    roller(d, x + 119, y + 167, 88, 42, BLUE)


def paper_kite(d, x, y):
    flat(d, 'tri', x + 32, y, 86, GREEN)
    flat(d, 'square', x + 39, y + 85, 72, BLUE)
    flat(d, 'tri', x - 12, y + 119, 51, ORANGE)
    flat(d, 'tri', x + 112, y + 119, 51, RED)
    flat(d, 'round', x + 48, y + 180, 56, YELLOW)


def paper_parts(d, x, y):
    for symbol, ax, ay, size, color in [
        ('tri', 0, 0, 86, GREEN), ('tri', 115, 11, 51, ORANGE), ('tri', 194, 11, 51, RED),
        ('square', 17, 128, 72, BLUE), ('round', 130, 136, 56, YELLOW),
    ]:
        flat(d, symbol, x + ax, y + ay, size, color)


def two_ways(d, w, h):
    block(d, 135, 141, 140, 100, GREEN)
    flat(d, 'rect', 497, 142, 157, BLUE)
    d.line((399, 52, 399, 369), '#a99575', 3)


def sort_parts(d, w, h):
    block(d, 80, 125, 165, 67, GREEN)
    block(d, 350, 117, 73, 77, YELLOW)
    roller(d, 565, 132, 95, 55, ORANGE)
    roller(d, 580, 251, 103, 55, BLUE)
    d.line((295, 77, 295, 365), '#b2a48a', 3)
    d.line((507, 77, 507, 365), '#b2a48a', 3)


def place_example(d, w, h):
    flat(d, 'rect', 197, 224, 284, BLUE)
    flat(d, 'tri', 269, 73, 139, GREEN)
    flat(d, 'round', 530, 214, 128, ORANGE)


def edge_practice(d, w, h):
    flat(d, 'rect', 65, 200, 220, BLUE)
    d.arc((309, 119, 469, 284), 200, 350, INK, 5)
    d.polygon([(465, 161), (468, 133), (444, 152)], INK)
    flat(d, 'upright', 548, 102, 210, BLUE)


def alternatives(d, w, h, kind, n):
    if kind == 'rollers':
        block(d, 155, 68, 120, 67, GREEN)
        for index in range(n):
            roller(d, 77 + index * 125, 188, 82, 44, [ORANGE, BLUE, PURPLE][index])
    elif kind == 'paper':
        flat(d, 'square', 194, 115, 74, BLUE)
        for index in range(n):
            flat(d, 'tri', 62 + index * 109, 208, 52, [GREEN, ORANGE, RED][index])
        flat(d, 'round', 198, 42, 53, YELLOW)
    elif kind == 'turned':
        flat(d, ['upright', 'tri', 'round'][n], 167, 73, 151, BLUE)
    elif kind == 'edge':
        flat(d, 'upright', 82, 70, 130, GREEN)
        x = 247
        flat(d, ['rect', 'upright', 'square'][n], x, 70, 130, RED)
        d.line((225, 56, 225, 227), '#a99575', 3)
    elif kind == 'all':
        block(d, 101, 64, 248, 56, GREEN)
        row = [(130, 142), (271, 142), (203, 225)]
        for index, (x, y) in enumerate(row[:n]):
            block(d, x, y, 54, 55, [RED, YELLOW, BLUE][index])


ROOT.mkdir(exist_ok=True)
board('ways', two_ways)
board('car-exploded', lambda d, w, h: (car(d, 94, 136), car_parts(d, 469, 96)))
board('sort-parts', sort_parts)
board('paper-kite', lambda d, w, h: (paper_kite(d, 157, 87), paper_parts(d, 448, 104)))
board('describe', place_example)
board('rotate-paper', edge_practice)
for key, painter in {
    'block-rect-green': lambda d: block(d, 24, 69, 113, 50, GREEN),
    'block-rect-red': lambda d: block(d, 16, 64, 123, 49, RED),
    'block-cube-blue': lambda d: block(d, 41, 38, 70, 73, BLUE),
    'block-cube-gold': lambda d: block(d, 37, 38, 76, 76, YELLOW),
    'roller-gold': lambda d: roller(d, 28, 55, 116, 59, ORANGE),
    'roller-blue': lambda d: roller(d, 24, 55, 121, 59, BLUE),
}.items():
    board(key, lambda d, w, h, painter=painter: painter(d), (180, 160))
for kind, values in [('rollers', [1, 2, 3]), ('paper', [2, 3, 1]), ('turned', [0, 1, 2]),
                     ('edge', [0, 2, 1]), ('all', [2, 3, 1])]:
    for index, n in enumerate(values):
        board(f'quiz-{kind}-{index}', lambda d, w, h, kind=kind, n=n: alternatives(d, w, h, kind, n), (480, 320))
