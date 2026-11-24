"""Render exact quantity, comparison and two-step diagrams for this lesson."""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


PAPER = '#fff6e4'
INK = '#284c43'
BLUE = '#548b9b'
ORANGE = '#da8c45'
RED = '#b64b38'
FONT = '/System/Library/Fonts/Supplemental/Arial.ttf'


def font(size):
    return ImageFont.truetype(FONT, size)


def base():
    image = Image.new('RGB', (800, 420), PAPER)
    return image, ImageDraw.Draw(image)


def number(draw, position, text, size=44, fill=INK):
    draw.text(position, str(text), font=font(size), fill=fill, anchor='mm')


def comparison(large, small, target='gap'):
    image, draw = base()
    scale = 560 / max(large, 1)
    x, y = 100, 95
    for count, yy, color in ((large, y, BLUE), (small, y+112, ORANGE)):
        draw.rounded_rectangle((x, yy, x+count*scale, yy+56), 8, fill=color, outline=INK, width=3)
        for k in range(10, count, 10):
            xx=x+k*scale
            draw.line((xx, yy, xx, yy+56), fill=PAPER, width=3)
    draw.line((x+small*scale, 69, x+small*scale, 292), fill=INK, width=3)
    if target == 'large':
        box=(x-12,y-12,x+large*scale+12,y+68)
    elif target == 'small':
        box=(x-12,y+100,x+small*scale+12,y+180)
    else:
        box=(x+small*scale-5,y-12,x+large*scale+12,y+68)
    draw.rounded_rectangle(box, 10, outline=RED, width=7)
    number(draw, (x+large*scale/2, y+28), '?' if target=='large' else large, 40, '#ffffff')
    number(draw, (x+small*scale/2, y+140), '?' if target=='small' else small, 40, '#ffffff')
    gap=large-small
    number(draw, (x+(small+gap/2)*scale, 310), '?' if target=='gap' else gap, 48, RED)
    draw.line((x+small*scale,270,x+large*scale,270),fill=RED,width=4)
    for xx in (x+small*scale,x+large*scale):draw.line((xx,259,xx,280),fill=RED,width=4)
    return image


def merged(a,b,mode='whole'):
    image,draw=base()
    for x,count,color in ((75,a,BLUE),(435,b,ORANGE)):
        draw.rounded_rectangle((x,65,x+290,245),16,fill=color,outline=INK,width=4)
        number(draw,(x+145,154),count,66,'white')
    if mode=='whole':
        draw.rounded_rectangle((45,40,755,270),20,outline=RED,width=7)
        number(draw,(400,330),'?',68,RED)
    elif mode=='only-second':
        draw.rounded_rectangle((420,50,740,260),20,outline=RED,width=7)
    else:
        number(draw,(400,330),a-b,68,RED)
        draw.line((385,128,415,128),fill=RED,width=8)
    return image


def amount(value):
    image,draw=base()
    tens,ones=divmod(value,10)
    for i in range(tens):
        x=55+i*90
        draw.rounded_rectangle((x,58,x+52,258),6,fill=BLUE,outline=INK,width=3)
        for j in range(1,10):draw.line((x,58+j*20,x+52,58+j*20),fill=PAPER,width=2)
    for i in range(ones):
        x=70+(i%5)*75;y=300+(i//5)*48
        draw.rounded_rectangle((x-17,y-17,x+17,y+17),5,fill=ORANGE,outline=INK,width=2)
    number(draw,(680,200),value,86)
    return image


def number_token(value):
    image=Image.new('RGB',(224,224),PAPER)
    draw=ImageDraw.Draw(image)
    draw.rounded_rectangle((8,8,216,216),20,fill=PAPER,outline=INK,width=8)
    number(draw,(112,112),value,134)
    return image


def comparison_token(target):
    image=Image.new('RGB',(224,224),PAPER)
    draw=ImageDraw.Draw(image)
    draw.rounded_rectangle((12,35,211,92),8,fill=BLUE)
    draw.rounded_rectangle((12,133,125,190),8,fill=ORANGE)
    box={'large':(8,29,216,98),'small':(8,127,132,197),'gap':(126,29,216,98)}[target]
    draw.rounded_rectangle(box,8,outline=RED,width=10)
    number(draw,((box[0]+box[2])/2,(box[1]+box[3])/2),'?',46,'white')
    return image


def step(a,delta):
    image,draw=base()
    values=[a,delta,a+delta]
    for x,v,color in zip((115,390,675),values,(BLUE,ORANGE,BLUE)):
        draw.rounded_rectangle((x-92,75,x+92,260),12,fill=color,outline=INK,width=4)
        number(draw,(x,170),v,64,'white')
    for x in (235,510):
        draw.line((x,170,x+42,170),fill=INK,width=6)
        draw.polygon(((x+57,170),(x+36,155),(x+36,185)),fill=INK)
    number(draw,(400,340),f'{a} + {delta} = {a+delta}',48)
    return image


def shop(a,b,threshold,discount):
    image,draw=base()
    total=a+b;paid=total-discount if total>=threshold else total
    for x,v in ((140,a),(370,b)):
        draw.rounded_rectangle((x-85,55,x+85,205),12,fill=ORANGE,outline=INK,width=3)
        number(draw,(x,130),v,60)
    draw.rounded_rectangle((540,40,765,208),12,outline=INK,width=4)
    number(draw,(650,93),f'≥ {threshold}',44)
    number(draw,(650,158),f'− {discount}',44)
    number(draw,(250,290),f'{a} + {b} = {total}',44)
    number(draw,(590,310),f'{paid}',70,RED)
    return image


def delivery_job(first,change,kind='less'):
    image,draw=base()
    for x,text in ((150,first),(440,('−' if kind=='less' else '+')+str(change)),(675,'?')):
        draw.rounded_rectangle((x-92,80,x+92,270),12,fill=BLUE,outline=INK,width=3)
        number(draw,(x,170),text,62,'white')
    if kind=='shop':
        number(draw,(400,345),'≥ 30    − 4',48,RED)
    return image


def images():
    out={'merge-11-8':merged(11,8),'remaining-31-7':step(24,7),
         'compare-gap':comparison(32,14,'gap'),'compare-large':comparison(32,14,'large'),
         'compare-small':comparison(32,14,'small'),'badge-step':step(19,7),
         'badge-total':merged(19,26),'shop-equal':shop(18,22,40,6),
         'shop-above':shop(23,24,40,6),'shop-below':shop(17,21,40,6),
         'dock-large':comparison(12,7,'large'),'dock-small':comparison(12,7,'small'),
         'dock-gap':comparison(12,7,'gap'),
         'merged-job-1':delivery_job(12,4),
         'merged-job-2':delivery_job(21,5,'more'),
         'merged-job-3':delivery_job(16,14,'shop')}
    for large,small in ((16,9),(30,18),(25,17),(28,13)):
        for target in ('large','small','gap'):out[f'cmp-{large}-{small}-{target}']=comparison_token(target)
    for target in ('large','small','gap'):out[f'dock-{target}']=comparison_token(target)
    for n in (8,12,20,24,26,30,23,47,42):out[f'num-{n}']=number_token(n)
    out.update({'quiz-1-a':merged(13,9,'gap'),'quiz-1-b':merged(13,9),'quiz-1-c':merged(13,9,'only-second'),
                'quiz-2-a':comparison(24,15,'small'),'quiz-2-b':merged(24,15),'quiz-2-c':comparison(24,15,'gap'),
                'quiz-3-a':amount(28),'quiz-3-b':amount(46),'quiz-3-c':amount(9),
                'quiz-4-a':amount(35),'quiz-4-b':amount(62),'quiz-4-c':amount(36),
                'quiz-5-a':amount(37),'quiz-5-b':amount(35),'quiz-5-c':amount(32),
                'quiz-6-a':merged(12,19),'quiz-6-b':merged(31,12),'quiz-6-c':merged(31,19)})
    return out


if __name__=='__main__':
    destination=Path(__file__).with_name('assets');destination.mkdir(exist_ok=True)
    for key,image in images().items():image.save(destination/(key+'.png'),optimize=True)
