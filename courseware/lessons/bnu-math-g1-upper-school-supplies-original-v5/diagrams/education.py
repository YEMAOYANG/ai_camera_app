"""Original visual models. Every quantity and number position is deterministic."""
from math import hypot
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


def ruler(target,left,right, *, teaching=False):
    image,draw=card()
    for i in range(1,10):
        x=58+(i-1)*65
        draw.rectangle((x-32,138,x+32,188),outline=INK,width=3)
        digit(draw,x,159,i,47 if teaching else 39)
    for n,color,y in [(target,RUST,84),(left,GREEN,219),(right,'#396685',219)]:
        x=58+(n-1)*65
        draw.rounded_rectangle((x-19,y-15,x+19,y+15),radius=7,fill=color,outline=INK,width=3)
    return image.crop((10,47,620,255)) if teaching else image


STROKES = {
    6: ([(78,18),(57,38),(40,62),(26,90),(19,116),(18,139),(25,154),(42,165),
         (63,166),(81,156),(93,140),(93,123),(83,108),(65,101),(46,104),(32,109),(19,116)],
        (4,8,12)),
    7: ([(22,23),(56,23),(94,23),(81,52),(70,78),(57,108),(48,138),(42,170)],
        (1,4)),
    8: ([(92,44),(83,25),(66,16),(47,17),(30,28),(23,43),(27,59),(45,77),
         (69,96),(88,118),(93,140),(86,157),(68,168),(47,169),(29,160),(19,144),
         (22,123),(35,106),(56,88),(79,71),(94,58)],
        (3,8,13,18)),
    9: ([(92,44),(80,26),(62,18),(43,23),(28,37),(20,56),(20,76),(29,90),
         (45,96),(64,92),(80,80),(92,62),(92,44),(86,72),(72,108),(58,139),(46,170)],
        (3,9,14)),
}


def arrow(draw, a, b):
    length = hypot(b[0]-a[0], b[1]-a[1])
    dx, dy = (b[0]-a[0])/length, (b[1]-a[1])/length
    tip = (b[0],b[1])
    center = (b[0]-13*dx,b[1]-13*dy)
    draw.polygon((tip, (center[0]-6*dy,center[1]+6*dx),
                  (center[0]+6*dy,center[1]-6*dx)),fill='#bb4226')


def writing(n):
    image,draw=card((410,245))
    draw.rectangle((18,14,239,229),outline=INK,width=4)
    draw.line((128,14,128,229),fill='#c9b891',width=2)
    draw.line((18,121,239,121),fill='#c9b891',width=2)
    route,marks=STROKES[n]
    points=[(48+x*1.64,22+y*1.12) for x,y in route]
    # Keep the six's traced curve continuous at the formal small-screen projection.
    stroke_width = 20 if n == 6 else 9
    draw.line(points,fill=INK,width=stroke_width,joint='curve')
    start_x,start_y=points[0]
    draw.ellipse((start_x-8,start_y-8,start_x+8,start_y+8),fill='#bb4226',outline=PAPER,width=2)
    for i in marks:arrow(draw,points[i],points[i+1])
    digit(draw,319,124,n,137)
    return image


def render():
    out=ROOT/'assets';out.mkdir(exist_ok=True)
    assets={'count-seven':objects(7), 'same-eight':same_quantity(),
            'add-two':supplement(2),'order-learn':ordered([6,7,8,9]),
            'near-learn':ruler(7,3,9,teaching=True)}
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
