"""Original visual models. Every quantity and number position is deterministic."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

INK = '#304942'
PAPER = '#ffefd2'
RUST = '#ab542e'
GREEN = '#398269'
ROOT = Path(__file__).resolve().parents[1]
FONT = '/System/Library/Fonts/Supplemental/Arial Unicode.ttf'


def card(size=(640, 320), background=PAPER):
    image = Image.new('RGBA', size, background)
    return image, ImageDraw.Draw(image)


def digit(draw, x, y, n, size=62, fill=INK):
    draw.text((x, y), str(n), font=ImageFont.truetype(FONT, size), anchor='mm', fill=fill)


def dots(draw, n, x=123, y=111, dx=86, dy=92, columns=5, radius=27, color=RUST):
    for i in range(n):
        px, py = x+i%columns*dx, y+i//columns*dy
        draw.ellipse((px-radius, py-radius, px+radius, py+radius), fill=color, outline=INK, width=3)


def objects(n, kind='pencil'):
    image, draw = card()
    for i in range(n):
        x, y = 130 + i % 5 * 84, 65 + i // 5 * 130
        if kind=='pencil':
            draw.rounded_rectangle((x-11,y,x+11,y+72),radius=5,fill=GREEN,outline=INK,width=3)
            draw.polygon(((x-11,y+70),(x+11,y+70),(x,y+92)),fill=RUST)
        else:
            draw.rounded_rectangle((x-29,y+14,x+29,y+70),radius=8,fill='#6e96a0',outline=INK,width=3)
            draw.line((x-25,y+33,x+25,y+33),fill=PAPER,width=5)
    return image


def same_quantity():
    image,draw=card()
    dots(draw,8,x=87,y=70,dx=57,dy=61,columns=4,radius=20)
    for i in range(8):
        x,y=87+i%4*57,190+i//4*56
        draw.rounded_rectangle((x-5,y-20,x+5,y+20),radius=3,fill=GREEN)
    draw.line((304,39,304,275),fill='#cab28e',width=4)
    digit(draw,469,152,8,151)
    return image


def supplement(n):
    image,draw=card()
    dots(draw,6,x=122,y=68,dx=96,dy=94,columns=4,radius=22)
    for i in range(n):
        j=i+6
        x,y=122+j%4*96,68+j//4*94
        draw.ellipse((x-22,y-22,x+22,y+22),fill=GREEN,outline=INK,width=3)
    return image


def ordered(values):
    image,draw=card()
    for i,n in enumerate(values):
        x=98+i*145
        draw.rounded_rectangle((x-49,105,x+49,201),radius=13,fill='#d4e8b7',outline=INK,width=4)
        digit(draw,x,149,n,65)
    return image


def ruler(target,left,right):
    image,draw=card()
    for i in range(1,10):
        x=58+(i-1)*65
        draw.rectangle((x-32,138,x+32,188),outline=INK,width=3)
        digit(draw,x,159,i,39)
    for n,color,y in [(target,RUST,84),(left,GREEN,219),(right,'#396685',219)]:
        x=58+(n-1)*65
        draw.rounded_rectangle((x-19,y-15,x+19,y+15),radius=7,fill=color,outline=INK,width=3)
    return image


def writing(n):
    image,draw=card()
    for x in (134,393):
        draw.rectangle((x-94,60,x+94,248),outline=INK,width=3)
        draw.line((x,60,x,248),fill='#c9b891',width=2)
    digit(draw,134,148,n,158)
    digit(draw,393,148,n,158,fill='#ae9976')
    return image


def render():
    out=ROOT/'assets';out.mkdir(exist_ok=True)
    assets={'count-seven':objects(7), 'same-eight':same_quantity(),
            'add-two':supplement(2),'order-learn':ordered([6,7,8,9]),
            'near-learn':ruler(7,3,9)}
    for n in (6,7,8,9):
        a,d=card((180,160),'#00000000')
        dots(d,n,x=28,y=42,dx=30,dy=55,radius=11)
        assets[f'token-dots-{n}']=a
        assets[f'write-{n}']=writing(n)
    for n in (6,8,9):
        assets[f'quiz-erasers-{n}']=objects(n,'eraser')
    for n in (1,2,3):
        assets[f'quiz-add-{n}']=supplement(n)
    for i,values in enumerate(([7,6,8,9],[6,7,8,9],[6,8,7,9])):
        assets[f'quiz-order-{i}']=ordered(values)
    for i,ends in enumerate(((1,9),(4,8),(3,7))):
        assets[f'quiz-near-{i}']=ruler(5,*ends)
    for n in (6,7,9):
        image,draw=card()
        draw.rounded_rectangle((230,72,410,248),radius=19,fill='#d4e8b7',outline=INK,width=5)
        digit(draw,320,160,n,128)
        assets[f'quiz-number-{n}']=image
    for name,image in assets.items():
        image.save(out/f'{name}.png')


if __name__=='__main__':
    render()
