"""Render the exact quantities and paths for this lesson."""
from pathlib import Path
import math
from PIL import Image, ImageDraw, ImageFont

ASSETS = Path(__file__).parent / 'assets'
PAPER = '#fff8e5'
DARK = '#1a3c35'
TEAL = '#187763'
AMBER = '#b84520'
BLUE = '#245b82'
FROST = '#b4c8d4'
FONT = '/System/Library/Fonts/Supplemental/Arial Bold.ttf'
MARKS = [100 + k * 87 for k in range(10)]


def board(size=(1000, 450)):
    image = Image.new('RGB', size, PAPER)
    return image, ImageDraw.Draw(image)


def save(image, name):
    image.save(ASSETS / f'{name}.png', optimize=True)


def text(draw, x, y, value, size=60):
    draw.text((x, y), str(value), font=ImageFont.truetype(FONT, size), fill=DARK, anchor='mm')


def box(draw, bounds, fill=None, ink=DARK, width=6):
    draw.rounded_rectangle(bounds, 16, fill=fill, outline=ink, width=width)


def place(image, filename, x, y, size):
    sprite = Image.open(ASSETS / filename).convert('RGBA')
    sprite.thumbnail((size, size), Image.Resampling.LANCZOS)
    image.paste(sprite, (x - sprite.width//2, y - sprite.height//2), sprite)


def discs(draw, values, y, count=10, radius=25):
    for x, ring in zip(MARKS[:count], values):
        draw.ellipse((x-radius, y-radius, x+radius, y+radius), fill=PAPER if ring else TEAL,
                     outline=TEAL, width=8)


def craft_examples():
    for filename, removed in [('craft-pieces', None), ('same-stock-take-seven', 'left'),
                              ('same-stock-take-three', 'right')]:
        im, draw = board()
        for slots, fill in ((MARKS[:7], '#cee9df'), (MARKS[7:], '#f7d9b3')):
            box(draw, (slots[0]-38, 60, slots[-1]+38, 198), fill)
            for x in slots:
                place(im, 'button-one.png', x, 130, 68)
                draw.line((x, 206, x, 240), fill=BLUE, width=4)
        box(draw, (49, 255, 923, 400))
        for index, x in enumerate(MARKS):
            left = index < 7
            square = (x-28, 291, x+28, 356)
            fill = TEAL if left else AMBER
            if removed == ('left' if left else 'right'):
                fill = FROST
            box(draw, square, fill)
            if fill == FROST:
                draw.line((x-20, 349, x+20, 298), fill=BLUE, width=5)
        save(im, filename)


def arc(draw, x0, x1, y, ink):
    points = [(x0 + (x1-x0)*t/16, y-43*math.sin(math.pi*t/16)) for t in range(17)]
    draw.line(points, fill=ink, width=7)
    direction = 1 if x1 > x0 else -1
    draw.polygon([(x1,y), (x1-direction*21,y-5), (x1-direction*8,y-20)], fill=ink)


def numberline(draw, y, start, finish, blank=None):
    locations = [57 + 88 * n for n in range(11)]
    draw.line((locations[0]-10,y,locations[-1]+22,y), fill=DARK, width=6)
    for n,x in enumerate(locations):
        draw.line((x,y-10,x,y+13), fill=DARK, width=6)
        text(draw,x,y+43,'?' if blank == n else n,44)
    ticks = range(start,finish,1 if finish > start else -1)
    for n in ticks:
        arc(draw,locations[n],locations[n+ (1 if finish > start else -1)],y-25,BLUE)
    x = locations[start]
    draw.ellipse((x-15,y-15,x+15,y+15),fill=PAPER,outline=AMBER,width=7)


def story_and_review():
    im, draw = board()
    numberline(draw, 227, 7, 10)
    save(im, 'line-add')
    im, draw = board()
    numberline(draw, 132, 10, 7)
    numberline(draw, 354, 10, 3)
    save(im, 'line-subtract')
    im, draw = board()
    for y, rings in ((125, {1, 8}), (322, {0, 3, 5, 7, 8})):
        discs(draw, [j in rings for j in range(10)], y)
    save(im, 'two-face-options')
    im, draw = board((1000,510))
    for n in range(11):
        y = 25 + n * 46
        for k,x in enumerate(MARKS):
            box(draw, (x-35,y-19,x+35,y+19), TEAL if k<n else '#dda452', width=4)
    save(im, 'ordered-complements')
    for name, values in (('oral-mix',('4 + 6 = ?', '10 − 8 = ?', '5 + 5 = ?')),
                         ('oral-mix-check',('4 + 6 = 10', '10 − 8 = 2', '5 + 5 = 10'))):
        im, draw = board()
        for j,value in enumerate(values):
            y=76+j*143
            box(draw,(210,y-48,790,y+48), '#e8efdb')
            text(draw,500,y,value,84)
        save(im, name)
    for name, n in (('group-pairs', 1), ('group-pairs-check', 5)):
        im, draw = board()
        for pair in range(n):
            x0 = MARKS[2*pair] - 38
            box(draw, (x0,108,x0+164,342), '#e2ede1', BLUE,7)
        for x in MARKS:
            place(im,'button-one.png',x,224,63)
        save(im,name)
    im, draw = board()
    discs(draw, [k in {2,5,8,9} for k in range(10)], 220)
    save(im,'after-class')


def quiz():
    im, draw = board()
    for j,count in enumerate((8,2)):
        box(draw,(125+j*570,20,535+j*410,417),'#d9edde')
        for k in range(count):
            place(im,'wax-crayon.png',190+j*570+130*(k%3),100+118*(k//3),83)
    save(im,'quiz-whole')
    im, draw = board()
    for x in MARKS:
        box(draw,(x-31,178,x+31,264),'#d8ecdf' if x < MARKS[9] else FROST)
        if x >= MARKS[9]:
            draw.line((x-23,254,x+23,191),fill=BLUE,width=7)
    save(im,'quiz-minus')
    im, draw = board()
    numberline(draw,220,10,5)
    save(im,'quiz-line')
    im, draw = board()
    discs(draw,[j != 5 for j in range(10)],225)
    save(im,'quiz-discs')
    im, draw = board()
    for n in range(5):
        x=122 + 190*n
        if n < 2:
            box(draw,(x-73,98,x+73,340),'#d9edde')
        for y in (160,279):
            place(im,'orchard-fruit.png',x,y,83)
    save(im,'quiz-groups')
    for number in (1,2,3,4,5,6,7,8,9,10):
        im, draw = board((360,280))
        text(draw,180,140,number,176)
        save(im,f'num-{number}')


if __name__ == '__main__':
    craft_examples()
    story_and_review()
    quiz()
