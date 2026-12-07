"""Deterministic source figures for cardinality, start positions and writing."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ASSETS = Path(__file__).with_name('assets')
BKG = '#fff2d9'
INK = '#25564d'
ACCENT = '#b74639'


def font(size):
    return ImageFont.truetype('Helvetica.ttc', size)


def draw_asset(name, fn):
    image = Image.new('RGB', (440, 280), BKG)
    fn(ImageDraw.Draw(image))
    image.save(ASSETS / f'{name}.png')


def bowl(draw, n, palette, *, x=0, y=0, scale=1):
    def box(a, b, c, d):
        return (x+a*scale, y+b*scale, x+c*scale, y+d*scale)
    draw.rounded_rectangle(box(46,64,394,227), radius=18, fill='#e3f2eb', outline=palette,width=5)
    for i in range(n):
        center=220+(i-(n-1)/2)*57
        draw.ellipse(box(center-18,126,center+18,157),fill='#d88a44')
        draw.polygon([(x+(center-31)*scale,y+128*scale),(x+(center-31)*scale,y+156*scale),
                      (x+(center-13)*scale,y+142*scale)],fill='#d88a44')
        draw.ellipse(box(center+7,135,center+12,140),fill=INK)


def ruler(draw, hidden=None):
    draw.rounded_rectangle((38,103,408,207),radius=9,fill='#f3d485',outline=INK,width=3)
    for i in range(6):
        x=66+65*i
        draw.line((x,105,x,146),fill=INK,width=4)
        if i != hidden:
            draw.text((x,172),str(i),anchor='mm',font=font(31), fill=INK)
    x = 67 + 65 * (hidden or 0)
    draw.line((x,62,x,93),fill=ACCENT,width=6)
    draw.polygon([(x,103),(x-12,86),(x+12,86)],fill=ACCENT)


def trace(draw):
    draw.rectangle((122,39,322,239),outline=INK,width=3)
    draw.line((222,39,222,239),fill='#987c57',width=2)
    draw.line((122,139,322,139),fill='#987c57',width=2)
    draw.ellipse((146,57,207,220),outline=INK,width=8)
    draw.ellipse((170,49,184,63),fill=ACCENT)
    for points in [((143,124),(133,105),(153,105)), ((184,219),(164,209),(164,230)), ((205,137),(195,156),(215,156))]:
        draw.polygon(points,fill=ACCENT)


def life(draw):
    draw.rounded_rectangle((48,30,184,250),radius=5,outline=INK,fill='#cde3d7',width=5)
    draw.rounded_rectangle((62,75,170,132),radius=6,outline=INK,fill='#f6dea0',width=3)
    draw.text((116,106),'104',anchor='mm',font=font(40),fill=INK)
    draw.ellipse((154,153,166,165),fill=INK)
    draw.ellipse((313,19,350,51),outline=INK,width=3)
    draw.line((325,47,325,59,338,59,338,47),fill=INK,width=3)
    draw.line((332,59,332,78),fill=INK,width=3)
    draw.rounded_rectangle((248,78,413,218),radius=16,outline=INK,fill='#f6dea0',width=3)
    draw.text((295,150),'0',anchor='mm',font=font(56),fill=INK)
    draw.text((369,150),'1',anchor='mm',font=font(56),fill=INK)
    draw.rounded_rectangle((272,183,393,212),radius=14,fill=INK)
    draw.ellipse((275,186,301,209),fill=ACCENT)


def corridor(draw):
    for i, n in enumerate((3,2,1,0)):
        row,col=divmod(i,2)
        bowl(draw,n,INK,x=6+218*col,y=10+132*row,scale=.44)
        draw.text((192+218*col,65+132*row),str(n),anchor='mm',font=font(35),fill=INK)


if __name__ == '__main__':
    for n in range(4):
        draw_asset(f'bowl-{n}',lambda d,n=n:bowl(d,n,INK))
        draw_asset(f'tray-{n}',lambda d,n=n:bowl(d,n,'#895848'))
        draw_asset(f'digit-{n}',lambda d,n=n:d.text((220,141),str(n),anchor='mm',font=font(130),fill=INK))
    draw_asset('ruler',ruler)
    draw_asset('ruler-empty-first',lambda d:ruler(d,0))
    draw_asset('ruler-empty-second',lambda d:ruler(d,1))
    draw_asset('write-zero',trace)
    with Image.open(ASSETS / 'write-zero.png') as full_grid:
        full_grid.crop((108, 24, 336, 253)).save(ASSETS / 'write-zero-focus.png')
    draw_asset('life-zero',life)
    draw_asset('four-bowls',corridor)
