"""Build Tall geometry. Run from any directory with Pillow."""
from pathlib import Path

from PIL import Image, ImageDraw

ASSETS = Path(__file__).resolve().parents[1] / 'assets'
PALETTE = ['#377968', '#dc9860', '#587fb0', '#b7594b', '#a6a148', '#5660a3', '#449098', '#cc7938']
# Three cuboids, two cubes, two cylinders and a ball.
PARTS = [('box', 120, 39), ('box', 84, 33), ('box', 72, 28),
         ('box', 43, 43), ('box', 34, 34), ('cyl', 52, 35),
         ('cyl', 33, 28), ('ball', 23, 23)]


def part(draw, item, x, floor, scale=1, upright=False):
    kind, w, h = PARTS[item]
    if upright:
        w, h = h, w
    w, h = w * scale, h * scale
    left, top, right = x - w / 2, floor - h, x + w / 2
    ink, color = '#283b34', PALETTE[item]
    if kind == 'ball':
        draw.ellipse((left, top, right, floor), color, ink, 3)
        draw.ellipse((left + w * .25, top + h * .18, left + w * .46, top + h * .39), '#fff3ce')
    elif kind == 'cyl':
        lip = min(w * .22, h * .33)
        draw.rounded_rectangle((left, top, right, floor), lip, color, ink, 3)
        draw.ellipse((left, top, right, top + lip * 1.6), '#efddae', ink, 3)
    else:
        depth = min(15 * scale, h * .25)
        draw.rectangle((left, top, right, floor), color, ink, 3)
        draw.polygon([(left, top), (left + depth, top + depth),
                      (right - depth, top + depth), (right, top)], fill='#eedbb2', outline=ink)
        draw.line((right - depth, top + depth, right - depth, floor), fill=ink, width=2)
    return top


def round_open_cup(draw, x, floor, scale):
    _, width, height = PARTS[6]
    left, right = x - width * scale / 2, x + width * scale / 2
    top = floor - height * scale
    edge = 6 * scale
    ink = '#283b34'
    draw.rounded_rectangle((left, top + edge, right, floor), edge,
                           fill=PALETTE[6], outline=ink, width=3)
    draw.ellipse((left, top, right, top + 2 * edge), fill='#7fb7b1',
                 outline=ink, width=3)
    draw.ellipse((left + 4 * scale, top + 3 * scale, right - 4 * scale,
                  top + 2 * edge - 2 * scale), fill='#345852',
                 outline=ink, width=2)


def shallow_cup(draw, x, floor, scale, with_ball=False):
    # This is the narrow cylindrical piece viewed from the side, as if the
    # front wall were cut away. Both walls and the recessed seat stay visible.
    _, width, height = PARTS[6]
    left, right = x - width * scale / 2, x + width * scale / 2
    rim = floor - height * scale
    seat = rim + 11 * scale
    wall = 4 * scale
    ink = '#283b34'
    draw.rectangle((left + wall, rim + 2 * scale, right - wall, seat), '#345852')
    if with_ball:
        part(draw, 7, x, seat + scale, scale)
    foot = 4 * scale
    draw.polygon([(left, rim), (left + wall, rim), (left + wall, seat),
                  (right - wall, seat), (right - wall, rim), (right, rim),
                  (right, floor - foot), (right - foot, floor), (left + foot, floor),
                  (left, floor - foot)], fill=PALETTE[6], outline=ink)
    draw.line((left + wall, seat, right - wall, seat), fill='#203e34', width=max(2, round(scale)))
    return rim


def base_with_cup(draw, w, h):
    y = h * .78
    floor(draw, y, w)
    part(draw, 0, w * .18, y, 1.75)
    part(draw, 7, w * .50, y, 2.25)
    shallow_cup(draw, w * .82, y, 3.4, with_ball=True)


def board(name, painter, size=(800, 430)):
    image = Image.new('RGB', size, '#fff1d5')
    painter(ImageDraw.Draw(image), *size)
    image.save(ASSETS / f'{name}.png', optimize=True)


def floor(draw, y, width):
    draw.line((32, y, width - 32, y), '#456256', 4)


def row(draw, items, width, y, scale):
    for i, item in enumerate(items):
        part(draw, item, (i + .5) * width / len(items), y, scale)


def inventory(draw, w, h):
    row(draw, [0, 1, 2, 3], w, 165, 1.3)
    for i, item in enumerate([4, 5, 6, 7]):
        x = (i + .5) * w / 4
        if item == 6:
            round_open_cup(draw, x, 360, 2.15)
        else:
            part(draw, item, x, 360, 2.15)


def setup(draw, w, h, kind, value):
    y = h * .8
    floor(draw, y, w)
    x = w * .5
    if kind == 'base':
        part(draw, value, x, y, 1.5)
    elif kind == 'align':
        y = part(draw, 0, x, y, 1.5)
        y = part(draw, 1, x + value * 25, y, 1.5)
        part(draw, 4, x + value * 52, y, 1.5)
    elif kind == 'orient':
        part(draw, 1, x, y, 1.5, value)
    elif kind == 'count':
        row(draw, value[:4], w, h * .36, .84)
        row(draw, value[4:], w, h * .76, .84)


def paired(draw, w, h, kind, left, right):
    y = h * .8
    if kind == 'height':
        floor(draw, y, w)
        height(draw, w * .32, y, left, 31, 76)
        height(draw, w * .68, y, right, 31, 76)
    else:
        floor(draw, y, w)
        for x, value in [(w * .28, left), (w * .72, right)]:
            if kind == 'orient':
                part(draw, 0, x, y, 1.4 if w <= 480 else 1.8, value)
            elif kind == 'align':
                upper = part(draw, 0, x, y, 1.4)
                upper = part(draw, 1, x + value * 35, upper, 1.4)
                part(draw, 4, x + value * 61, upper, 1.4)
            else:
                part(draw, value, x, y, 1.55)


def height(draw, x, y, n, unit, width):
    # Each tower silhouette is a single object. Height, not count, encodes n.
    draw.rectangle((x - width / 2, y - n * unit, x + width / 2, y),
                   fill='#3b8173', outline='#203e34', width=3)


def icon(draw, w, h, n):
    floor(draw, h * .85, w)
    height(draw, w / 2, h * .85, n, h * .095, w * .32)


def family(draw, w, h):
    floor(draw, 410, w)
    for x, turn in [(245, False), (500, True)]:
        y = 410
        for i in range(6):
            y = part(draw, i, x, y, 1.24, turn and i == 2)
        rim = shallow_cup(draw, x, y, 1.24, with_ball=True)
        if turn:
            # A pointer and the matching color identify this as a magnified
            # view of the same top, not a ninth object.
            draw.line((x + 25, rim + 6, 624, 104), '#526354', 4)
            draw.rounded_rectangle((625, 23, 776, 193), 15, '#f8deb1', '#526354', 3)
            shallow_cup(draw, 700, 165, 3.5, with_ball=True)


def comparisons(draw, w, h, first, second, pick):
    floor(draw, h * .83, w)
    height(draw, w * .30, h * .83, first, h * .095, w * .14)
    height(draw, w * .70, h * .83, second, h * .095, w * .14)
    x = w * (.30 if pick == 0 else .70)
    draw.line((x - 30, h * .93, x + 30, h * .93), '#ac4e2d', 6)


ASSETS.mkdir(exist_ok=True)
board('eight', inventory)
board('compare-base', base_with_cup)
board('compare-align', lambda d, w, h: paired(d, w, h, 'align', 0, 1))
board('compare-orient', lambda d, w, h: paired(d, w, h, 'orient', False, True))
board('compare-high', lambda d, w, h: paired(d, w, h, 'height', 4, 6))
board('two-tries', family)
for n in range(2, 8):
    board(f'tower-{n}', lambda d, w, h, n=n: icon(d, w, h, n), (180, 180))
for kind, values in {
    'base': [0, 7, 6], 'align': [0, 1, -1], 'orient': [False, True],
    'count': [list(range(7)), list(range(8)), [0, 1, 2, 3, 4, 5]],
}.items():
    for i, value in enumerate(values):
        board(f'{kind}-{i}', lambda d, w, h, v=value, k=kind: setup(d, w, h, k, v), (480, 320))
for i, v in enumerate([(4, 6, 1), (5, 7, 0), (7, 4, 1)]):
    board(f'quiz-height-{i}', lambda d, w, h, v=v: comparisons(d, w, h, *v), (480, 320))
for i, v in enumerate([(False, False), (True, False), (False, True)]):
    board(f'quiz-turn-{i}', lambda d, w, h, v=v: paired(d, w, h, 'orient', *v), (480, 320))

# The quiz uses fresh objects and arrangements. All options within a
# question share the same pedestal line, scale, framing, and background.
for i, item in enumerate([7, 5, 1]):
    board(f'quiz-base-{i}', lambda d, w, h, v=item: setup(d, w, h, 'base', v), (480, 320))
for i, (middle, top) in enumerate([(0, 0), (0, -36), (54, 64)]):
    def quiz_contact(draw, w, h, middle=middle, top=top):
        y = h * .80
        x = w / 2
        floor(draw, y, w)
        y = part(draw, 1, x, y, 1.5)
        y = part(draw, 3, x + middle, y, 1.5)
        part(draw, 6, x + top, y, 1.5)
    board(f'quiz-contact-{i}', quiz_contact, (480, 320))
