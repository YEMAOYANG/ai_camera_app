"""Deterministic count, shape, order, clock, and schedule illustrations."""
from math import cos, sin, tau
from pathlib import Path

from PIL import Image, ImageDraw

PAPER = '#fff2d6'
INK = '#274834'
BLUE = '#327395'
GOLD = '#d98d31'
CORAL = '#b04448'


def card(size=(660, 440)):
    image = Image.new('RGB', size, PAPER)
    return image, ImageDraw.Draw(image)


def pencil(draw, x, y, color, length=95):
    draw.rounded_rectangle((x, y, x + 22, y + length), radius=6, fill=color, outline=INK, width=3)
    draw.polygon([(x, y + length - 6), (x + 22, y + length - 6), (x + 11, y + length + 17)], fill='#a06544')
    draw.line((x + 4, y + 17, x + 18, y + 17), fill=PAPER, width=3)


def pencils(groups):
    image, draw = card()
    for y, (count, color) in zip((45, 235), groups):
        draw.rounded_rectangle((49, y, 611, y + 151), radius=22, outline=color, width=8)
        for i in range(count):
            pencil(draw, 132 + 83 * i, y + 20, color)
    return image


def shapes(kind=None):
    image, draw = card()
    if kind == 'round':
        draw.ellipse((215, 105, 445, 335), fill=GOLD, outline=INK, width=10)
    elif kind == 'long':
        draw.rectangle((145, 125, 515, 315), fill=GOLD, outline=INK, width=10)
    elif kind == 'triangle':
        draw.polygon(((150, 325), (330, 95), (510, 325)), fill=GOLD, outline=INK, width=10)
    else:
        clock(draw, 143, 230, 100, 10)
        draw.rectangle((290, 172, 495, 272), fill=BLUE, outline=INK, width=9)
        draw.rectangle((530, 119, 630, 324), fill=BLUE, outline=INK, width=9)
    return image


def pattern(sequence, missing=False):
    image, draw = card()
    for i, color in enumerate(sequence):
        x = 119 + i * 84
        draw.ellipse((x - 34, 185, x + 34, 253), fill=color, outline=INK, width=4)
    if missing:
        x = 119 + len(sequence) * 84
        draw.rounded_rectangle((x - 33, 186, x + 33, 252), radius=11, outline=INK, width=3)
    return image


def clock(draw, x, y, r, hour, *, full_labels=False):
    draw.ellipse((x-r, y-r, x+r, y+r), fill='white', outline=INK, width=max(4, r//13))
    for h in range(12):
        a = tau * h / 12
        draw.line((x + r*.77*sin(a), y - r*.77*cos(a), x + r*.89*sin(a), y - r*.89*cos(a)),
                  fill=INK, width=max(2, r//21))
        if full_labels or h in (0, 3, 6, 9):
            draw.text((x + r*.65*sin(a), y - r*.65*cos(a)), str(h or 12),
                      fill=INK, anchor='mm', font_size=max(13, r//6))
    a = tau * hour / 12
    draw.line((x, y, x + r*.57*sin(a), y - r*.57*cos(a)), fill=CORAL, width=max(6, r//11))
    draw.line((x, y, x, y - r*.74), fill=INK, width=max(4, r//17))
    draw.ellipse((x-4,y-4,x+4,y+4), fill=INK)


def line(draw, left, top, step, colors):
    for i, color in enumerate(colors):
        x = left + i * step
        draw.ellipse((x-15, top-38, x+13, top-10), fill=color, outline=INK, width=2)
        draw.rounded_rectangle((x-14, top-8, x+13, top+29), radius=8, fill=color, outline=INK, width=2)
        draw.polygon(((x+6,top-38),(x+21,top-23),(x+7,top-17)), fill=color)
    end = left + len(colors) * step
    draw.rectangle((end-13, top-53, end+26, top+31), outline=INK, width=5, fill='#dfc992')
    draw.ellipse((end+16,top-17,end+21,top-12), fill=INK)


def classroom_time():
    image, draw = card()
    line(draw, 24, 220, 40, [GOLD, BLUE, CORAL, '#5d8b54'])
    clock(draw, 307, 216, 73, 8, full_labels=True)
    x0, y0, w, h = 398, 116, 43, 66
    for x in range(6):
        for y in range(4):
            box = (x0+x*w,y0+y*h,x0+(x+1)*w,y0+(y+1)*h)
            if box[2] > 658:
                continue
            draw.rectangle(box, fill='#e5bd7c' if x == 0 or y == 0 else 'white', outline=INK, width=2)
            if y == 0 or x == 0:
                if x+y:
                    draw.text((box[0]+w//2-4,box[1]+23), str(x+y), fill=INK, font_size=21)
    draw.rectangle((x0+2*w+5,y0+2*h+15,x0+3*w-6,y0+3*h-16), fill=BLUE)
    draw.line((x0+2*w+9,y0+3*h-20,x0+3*w-12,y0+2*h+20), fill=GOLD, width=5)
    return image


def render(output):
    output.mkdir(parents=True, exist_ok=True)
    assets = {'pencil-groups':pencils([(4,GOLD),(2,BLUE)]),
              'shape-model':shapes(), 'bead-pattern':pattern([GOLD,BLUE,GOLD,BLUE,GOLD], True),
              'line-clock-table':classroom_time()}
    token = Image.new('RGBA', (72, 72))
    pencil(ImageDraw.Draw(token), 23, 9, GOLD, 42)
    assets['pencil-token'] = token
    for count in (2, 3, 5):
        image, draw = card()
        for i in range(count):
            pencil(draw, 145+i*82, 145, BLUE, 130)
        assets[f'quiz-pencils-{count}'] = image
    for hour in (7, 9, 11):
        image, draw = card()
        clock(draw,330,220,175,hour)
        assets[f'quiz-clock-{hour}'] = image
    for name, c in [('coral',CORAL),('blue',BLUE),('gold',GOLD)]:
        assets[f'quiz-pattern-{name}'] = pattern([CORAL,GOLD,CORAL,GOLD,CORAL,c])
    for kind in ('round','long','triangle'):
        assets[f'quiz-shape-{kind}'] = shapes(kind)
    for i in range(3):
        image, draw = card()
        colors = ['#a6c2bc'] * 3
        colors[i] = CORAL
        line(draw, 166, 224, 93, colors)
        card_image, _ = card()
        pictogram = image.crop((127, 147, 492, 282)).resize((584, 216), Image.Resampling.LANCZOS)
        card_image.paste(pictogram, (38, 112))
        assets[f'quiz-line-{i}'] = card_image
    for key, image in assets.items():
        image.save(output/f'{key}.png')


if __name__ == '__main__':
    render(Path(__file__).resolve().parents[1] / 'assets')
