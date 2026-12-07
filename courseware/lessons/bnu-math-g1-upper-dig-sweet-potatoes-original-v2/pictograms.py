"""Render the lesson's quantity diagrams deterministically from integer data."""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


PAPER = '#fff5d9'
INK = '#243833'
YAM = '#974258'
JADE = '#39705e'
GOLD = '#c16724'
EDGE = '#d4b784'
ASSETS = Path(__file__).parent / 'assets'


def surface(width, height):
    picture = Image.new('RGB', (width, height), PAPER)
    return picture, ImageDraw.Draw(picture)


def chip(draw, x, y, color, radius, shape):
    box = (x-radius, y-radius, x+radius, y+radius)
    if shape == 'block':
        draw.rounded_rectangle(box, radius=4, fill=color)
    elif shape == 'yam':
        draw.ellipse(box, fill=color)
        draw.line((x-radius//2, y+3, x+radius//3, y-5), fill='#e9a4ac', width=3)
    else:
        draw.ellipse(box, fill=color)


def row(draw, count, x, y, gap, color=YAM, radius=13, shape='dot'):
    for index in range(count):
        chip(draw, x+gap*index, y, color, radius, shape)


def arrow(draw, start, end):
    x1, y1 = start
    x2, y2 = end
    draw.line((*start, *end), fill=GOLD, width=7)
    draw.polygon(((x2, y2), (x2-10, y2-12), (x2+10, y2-12)), fill=GOLD)


def pair(top, lower, *, move=False, focus=None, shape='dot', paired=False):
    picture, draw = surface(640, 370)
    draw.rounded_rectangle((55, 50, 597, 306), radius=25, fill='#fffaf0', outline=EDGE, width=4)
    x, gap = 100, 61
    if paired:
        for index in range(min(top, lower)):
            anchor = x+gap*index
            draw.line((anchor, 149, anchor, 209), fill=EDGE, width=4)
    row(draw, top, x, 126, gap, shape=shape)
    row(draw, lower, x, 232, gap, color=JADE, shape=shape)
    if move:
        column = x+(top-1)*gap
        landing = x+lower*gap
        draw.line((column, 154, landing, 192), fill=GOLD, width=7)
        arrow(draw, (landing, 191), (landing, 210))
    if focus is not None:
        i, y = focus
        anchor = x+gap*i
        draw.rounded_rectangle((anchor-25, y-27, anchor+25, y+27), radius=11, outline=GOLD, width=6)
    return picture


def dots(count):
    picture, draw = surface(250, 170)
    for index in range(count):
        chip(draw, 46+39*(index%5), 58+52*(index//5), JADE, 13, 'dot')
    return picture


def paste_art(canvas, role, center, maximum):
    with Image.open(ASSETS/f'{role}.png') as source:
        art = source.convert('RGBA')
    art.thumbnail(maximum, Image.Resampling.LANCZOS)
    x, y = center
    canvas.paste(art, (x-art.width//2, y-art.height//2), art)


def harvest_rows():
    with Image.open(ASSETS/'field-context.png') as source:
        picture = source.copy()
    draw = ImageDraw.Draw(picture)
    draw.rounded_rectangle((118, 113, 505, 265), radius=20, fill='#fff5dc', outline=EDGE, width=4)
    for index in range(4):
        x = 206+49*index
        draw.line((x, 168, x, 216), fill=EDGE, width=4)
    for count,y in ((6,153),(4,231)):
        paste_art(picture, 'basket-prop', (156,y), (50,47))
        for index in range(count):
            paste_art(picture, 'potato-prop', (206+49*index,y), (41,26))
    return picture


def groups(a, b):
    picture, draw = surface(280, 175)
    draw.line((140, 32, 140, 142), fill=EDGE, width=4)
    for count, start in ((a, 36), (b, 166)):
        for i in range(count):
            chip(draw, start+49*(i%2), 55+59*(i//2), JADE, 15, 'dot')
    return picture


def add_remove():
    picture, draw = surface(640, 370)
    for top, lower, y in ((6, 6, 43), (4, 4, 207)):
        draw.rounded_rectangle((25, y, 615, y+112), radius=18, fill='#fffaf0', outline=EDGE, width=3)
        row(draw, 6, 56, y+35, 30, radius=9)
        row(draw, 4, 56, y+76, 30, JADE, radius=9)
        draw.line((258, y+55, 315, y+55), fill=GOLD, width=5)
        draw.polygon(((325,y+55),(310,y+48),(310,y+62)),fill=GOLD)
        row(draw, top, 355, y+35, 29, radius=9)
        row(draw, lower, 355, y+76, 29, JADE, radius=9)
    for index in (4, 5):
        chip(draw, 355+29*index, 119, GOLD, 9, 'dot')
    paste_art(picture, 'bowl-prop', (564,251), (74,46))
    row(draw, 2, 549, 242, 30, GOLD, radius=9)
    return picture


def balance(left, right, *, moved=False):
    picture, draw = surface(640, 370)
    dy = 0 if left == right else (15 if left > right else -15)
    draw.line((110, 230+dy, 530, 230-dy), fill=INK, width=10)
    draw.polygon(((320, 224), (281, 313), (359, 313)), fill=GOLD, outline=INK)
    for count, x, y, color in ((left,108,212+dy,YAM), (right,388,212-dy,JADE)):
        for i in range(count):
            chip(draw, x+39*(i%4), y-39*(i//4), color, 14, 'block')
    if moved:
        draw.line((220, 104, 417, 104), fill=GOLD, width=7)
        draw.polygon(((430,104),(409,93),(409,115)),fill=GOLD)
    return picture


def transfer():
    picture, draw = surface(640, 370)
    for x, top, lower in ((27,6,4),(344,5,5)):
        draw.rounded_rectangle((x,55,x+269,285),radius=18,fill='#fffaf0',outline=EDGE,width=4)
        row(draw, top, x+37, 112, 36, radius=12)
        row(draw, lower, x+37, 233, 36, JADE, radius=12)
    arrow(draw, (245,123), (208,208))
    draw.line((289,170,336,170),fill=GOLD,width=6)
    draw.polygon(((344,170),(332,162),(332,178)),fill=GOLD)
    draw.text((389, 315), '6 - 1 = 4 + 1', fill=INK, font=ImageFont.load_default(size=29))
    return picture


def settling_balance():
    picture, draw = surface(640, 370)
    for x, left, right in ((13,7,5),(324,6,6)):
        model = balance(left, right, moved=left != right)
        model.thumbnail((301, 230), Image.Resampling.LANCZOS)
        picture.paste(model, (x, 81))
    draw.line((284, 178, 332, 178), fill=GOLD, width=5)
    draw.polygon(((339,178),(328,169),(328,187)),fill=GOLD)
    return picture


def main():
    images = {
        'source-rows':harvest_rows(),
        'add-remove':add_remove(),
        'transfer':transfer(),
        'balance':settling_balance(),
        'compare-cover':pair(3, 3, paired=True),
        'marbles-cover':groups(2, 2),
        'recap-pairs':pair(6, 8, paired=False),
        'q-one':pair(5, 4, shape='yam'),
        'q1-left':pair(5, 4, focus=(0, 126), shape='yam'),
        'q1-right':pair(5, 4, focus=(4, 126), shape='yam'),
        'q1-bottom':pair(5, 4, focus=(3, 232), shape='yam'),
        'q-add':pair(7, 4),
        'q-remove':pair(8, 6),
        'q-transfer':pair(7, 5, move=True),
        'q-expression':groups(2, 4),
        'q-balance':balance(6, 4),
        'split-2-2':groups(2, 2),
        'split-3-3':groups(3, 3),
        'split-4-3':groups(4, 3),
    }
    images.update({f'dots-{n}': dots(n) for n in range(1, 9)})
    images.update({f'pair-{a}-{b}':pair(a, b) for a,b in ((7,6),(6,6),(6,5),(4,6),(5,4),(5,5))})
    for name, picture in images.items():
        picture.save(ASSETS/f'{name}.png')


if __name__ == '__main__':
    main()
