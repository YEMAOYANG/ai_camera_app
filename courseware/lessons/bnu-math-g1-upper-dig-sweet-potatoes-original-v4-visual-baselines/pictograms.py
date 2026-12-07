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
    picture, draw = surface(640, 305)
    for top, lower, y in ((6, 6, 14), (4, 4, 163)):
        draw.rounded_rectangle((12, y, 628, y+127), radius=18, fill='#fffaf0', outline=EDGE, width=3)
        row(draw, 6, 40, y+39, 36, radius=13)
        row(draw, 4, 40, y+86, 36, JADE, radius=13)
        draw.line((253, y+62, 313, y+62), fill=GOLD, width=6)
        draw.polygon(((325,y+62),(310,y+54),(310,y+70)),fill=GOLD)
        row(draw, top, 354, y+39, 36, radius=13)
        row(draw, lower, 354, y+86, 36, JADE, radius=13)
    for index in (4, 5):
        chip(draw, 354+36*index, 100, GOLD, 13, 'dot')
    paste_art(picture, 'bowl-prop', (573,217), (92,62))
    row(draw, 2, 555, 202, 36, GOLD, radius=13)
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
    picture, draw = surface(640, 305)
    for x, top, lower in ((11,6,4),(339,5,5)):
        draw.rounded_rectangle((x,15,x+288,234),radius=18,fill='#fffaf0',outline=EDGE,width=4)
        row(draw, top, x+30, 61, 43, radius=15)
        row(draw, lower, x+30, 186, 43, JADE, radius=15)
    arrow(draw, (256,80), (213,159))
    draw.line((289,125,331,125),fill=GOLD,width=7)
    draw.polygon(((341,125),(328,116),(328,134)),fill=GOLD)
    draw.text((364, 249), '6 - 1 = 4 + 1', fill=INK, font=ImageFont.load_default(size=43))
    return picture


def settling_balance():
    picture, draw = surface(640, 305)
    for x, left, right in ((17,7,5),(335,6,6)):
        tilt = 17 if left > right else 0
        draw.rounded_rectangle((x,20,x+283,277),radius=15,fill='#fffaf0',outline=EDGE,width=3)
        draw.line((x+10,190+tilt,x+270,190-tilt),fill=INK,width=8)
        draw.polygon(((x+141,181),(x+113,245),(x+168,245)),fill=GOLD,outline=INK)
        for count, start, y, color in ((left,x+25,172+tilt,YAM),(right,x+166,172-tilt,JADE)):
            for i in range(count):
                chip(draw,start+26*(i%4),y-29*(i//4),color,11,'block')
        if tilt:
            draw.line((x+62,75,x+205,75),fill=GOLD,width=6)
            draw.polygon(((x+217,75),(x+199,66),(x+199,84)),fill=GOLD)
    draw.line((298,140,333,140),fill=GOLD,width=6)
    draw.polygon(((343,140),(329,131),(329,149)),fill=GOLD)
    return picture


def plane(draw, x, y, color):
    wing = ((x-18, y-10), (x+18, y-17), (x+9, y+16), (x-1, y+4))
    draw.polygon(wing, fill=color, outline=INK, width=2)
    draw.line((x+17, y-16, x-1, y+4), fill='#fff6df', width=2)


def paper_flight():
    picture, draw = surface(640, 330)
    draw.rounded_rectangle((11, 12, 629, 217), radius=16, fill='#fffaf0', outline=EDGE, width=3)
    x, spacing = 75, 94
    for index in range(3):
        slot = x+spacing*index
        draw.line((slot, 93, slot, 137), fill=EDGE, width=4)
        plane(draw, slot, 70, JADE)
    for index in range(6):
        plane(draw, x+spacing*index, 158, YAM)
    for index in range(3, 6):
        slot = x+spacing*index
        draw.rounded_rectangle((slot-27, 44, slot+27, 93), radius=9, outline=GOLD, width=4)
    draw.rounded_rectangle((11, 233, 629, 319), radius=16, fill='#fffaf0', outline=EDGE, width=3)
    font = ImageFont.load_default(size=43)
    draw.rounded_rectangle((117, 255, 153, 294), radius=4, outline=GOLD, width=4)
    draw.text((43, 251), '3 +', fill=INK, font=font)
    draw.text((162, 251), '= 6', fill=INK, font=font)
    draw.line((254, 275, 306, 275), fill=GOLD, width=5)
    draw.polygon(((317,275),(300,267),(300,283)), fill=GOLD)
    draw.text((345, 251), '3 + 3 = 6', fill=INK, font=font)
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
        'paper-flight':paper_flight(),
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
