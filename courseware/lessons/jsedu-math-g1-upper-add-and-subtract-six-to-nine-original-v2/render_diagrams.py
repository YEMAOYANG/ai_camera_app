"""Render exact arithmetic, shape, and join diagrams for the original lesson."""
from pathlib import Path
import math
from PIL import Image, ImageDraw, ImageFont

SIZE = 1000, 470
ASSETS = Path(__file__).resolve().parent / 'assets'
CREAM, DARK, GREEN, ORANGE, BLUE, LIGHT = '#fff7e3', '#18483c', '#167360', '#bd4d25', '#255f85', '#d4c8ab'
FONT = '/System/Library/Fonts/Supplemental/Arial Bold.ttf'


def panel():
    image = Image.new('RGB', SIZE, CREAM)
    return image, ImageDraw.Draw(image)


def out(image, name):
    image.save(ASSETS / f'{name}.png', optimize=True)


def label(draw, xy, text, size=49, color=DARK):
    draw.text(xy, str(text), fill=color, font=ImageFont.truetype(FONT, size), anchor='mm')


def mark(draw, xy, shape, color, radius=22, faded=False):
    x, y = xy
    bounds = [x-radius, y-radius, x+radius, y+radius]
    ink = '#d3bea2' if faded else color
    if shape == 'round':
        draw.ellipse(bounds, fill=ink, outline=DARK if not faded else '#8b7861', width=3)
    else:
        draw.rounded_rectangle(bounds, radius=5, fill=ink, outline=DARK if not faded else '#8b7861', width=3)
    if faded:
        draw.line((x-radius, y+radius, x+radius, y-radius), fill=ORANGE, width=10)


def group(draw, x, y, count, shape, color, radius=22, faded=False, pitch=57):
    for i in range(count):
        mark(draw, (x+i*pitch,y), shape, color, radius, faded)


def arrow(draw, start, end, color=DARK, width=5, head=15):
    draw.line((*start,*end), fill=color, width=width)
    angle=math.atan2(end[1]-start[1],end[0]-start[0])
    p=lambda a:(end[0]-head*math.cos(a),end[1]-head*math.sin(a))
    draw.polygon([end,p(angle-.52),p(angle+.52)],fill=color)


def line(draw, y, start, steps, x=91, pitch=91, digits=True, arc=35):
    coords=[x+i*pitch for i in range(10)]
    if len(steps) and not all(abs(b-a)==1 for a,b in zip([start,*steps],steps)):
        raise ValueError('steps must move exactly one equally spaced tick')
    draw.line((coords[0]-18,y,coords[-1]+18,y),fill=DARK,width=4)
    for i,v in enumerate(coords):
        draw.line((v,y-8,v,y+9),fill=DARK,width=4)
        if digits:label(draw,(v,y+32),i,41)
    draw.ellipse((coords[start]-12,y-12,coords[start]+12,y+12),fill=ORANGE)
    for a,b in zip([start,*steps],steps):
        xa,xb=coords[a],coords[b]
        mid=(xa+xb)//2
        color=GREEN if b>a else BLUE
        draw.line((xa,y-6,mid,y-arc),fill=color,width=11)
        arrow(draw,(mid,y-arc),(xb,y-6),color,11,24)


def compartments(draw, y, a=5, b=1, remove=None, x=90, pitch=58, scale=23):
    group(draw,x,y,a,'round',GREEN,scale,remove=='a',pitch)
    group(draw,x+a*pitch+48,y,b,'square',ORANGE,scale,remove=='b',pitch)


def facts():
    image,draw=panel()
    for x0,x1 in [(52,440),(490,655)]:
        draw.rounded_rectangle((x0,52,x1,163),radius=14,outline=DARK,width=4)
    group(draw,109,108,5,'round',GREEN,24,pitch=63)
    group(draw,575,108,1,'square',ORANGE,24)
    for i in range(5):
        arrow(draw,(109+i*63,166),(109+i*63,214),GREEN)
    arrow(draw,(575,166),(575,214),ORANGE)
    group(draw,109,245,5,'square',GREEN,22,pitch=63)
    group(draw,575,245,1,'square',ORANGE,22)
    draw.rounded_rectangle((56,202,640,279),radius=20,outline=DARK,width=5)
    label(draw,(260,370),'5 + 1 = 6',64)
    label(draw,(728,370),'1 + 5 = 6',64)
    out(image,'stamps-add')
    image,draw=panel()
    for y,start,end in [(163,5,6),(361,1,6)]:
        compartments(draw,y-108,scale=16)
        line(draw,y,start,list(range(start+1,end+1)))
    out(image,'stamps-add-line')
    image,draw=panel()
    for y,r in [(100,'a'),(305,'b')]:
        compartments(draw,y,remove=r)
        group(draw,90,y+55,5,'square',GREEN,15,r=='a',48)
        group(draw,378,y+55,1,'square',ORANGE,15,r=='b')
        label(draw,(755,y+27),'6 - 5 = 1' if r=='a' else '6 - 1 = 5',65)
    out(image,'stamps-sub')
    image,draw=panel()
    for y,n in [(156,5),(357,1)]:
        compartments(draw,y-100,remove='a' if n==5 else 'b',scale=17)
        line(draw,y,6,list(range(5,5-n,-1)))
    out(image,'stamps-sub-line')
    image,draw=panel()
    compartments(draw,118,x=294,pitch=65,scale=25)
    for (x,y),e in zip([(265,270),(735,270),(265,393),(735,393)],['5 + 1 = 6','1 + 5 = 6','6 - 5 = 1','6 - 1 = 5']):
        label(draw,(x,y),e,65)
    out(image,'stamp-fact-family')


def examples(add):
    image,draw=panel()
    for y,(a,b) in zip([75,227,379],[(3,4),(2,6),(3,6)]):
        start=(a if a==3 and b==4 else b) if add else a+b
        count=a if start==b or not add else b
        direction=1 if add else -1
        compartments(draw,y-21,a,b,remove=None if add else 'a',x=47,pitch=42,scale=15)
        line(draw,y+45,start,[start+direction*i for i in range(1,count+1)],x=445,pitch=56,arc=26)
        label(draw,(238,y+53),f'{start} {"+" if add else "-"} {count} = {a+b if add else b}',49)
    out(image,'new-sums' if add else 'new-differences')


def cases():
    image,draw=panel()
    compartments(draw,95,3,3,x=75,pitch=48,scale=19)
    label(draw,(730,88),'3 + 3 = 6',57)
    label(draw,(730,155),'6 - 3 = 3',57)
    draw.line((35,216,965,216),fill=LIGHT,width=4)
    draw.rounded_rectangle((56,258,560,427),radius=12,outline=DARK,width=4)
    for y in (310,378):group(draw,119,y,4,'round',GREEN,18,pitch=96)
    draw.rounded_rectangle((582,258,675,427),radius=12,outline=DARK,width=4)
    label(draw,(831,305),'8 + 0 = 8',42)
    label(draw,(831,377),'8 - 0 = 8',42)
    out(image,'equal-zero')
    image,draw=panel()
    for y,left,right in [(102,(58,330),(355,790)),(335,(58,377),(404,794))]:
        for x0,x1 in (left,right):
            draw.rounded_rectangle((x0,y-55,x1,y+55),radius=9 if y<200 else 37,outline=DARK,width=5)
            if y<200:draw.line((x0-8,y+59,x1+8,y+59),fill=DARK,width=6)
        if y < 200:
            group(draw,110,y,3,'round',GREEN,24,pitch=64)
            group(draw,460,y,4,'square',ORANGE,24,pitch=65)
        else:
            for x,shape in [*((110+i*64,'round') for i in range(3)),
                            *((460+i*65,'square') for i in range(4))]:
                mark(draw,(x,y),shape,'#d9a468',25)
                for dx,dy in ((-10,-8),(9,-11),(0,8),(-12,11),(14,7)):
                    draw.ellipse((x+dx-3,y+dy-3,x+dx+3,y+dy+3),fill='#694327')
    out(image,'two-stories')
    image,draw=panel()
    for y,add in [(108,True),(329,False)]:
        compartments(draw,y,6,2,remove=None if add else 'b',x=42,pitch=44,scale=15)
        label(draw,(218,y+55),'6 + 2 = 8' if add else '8 - 2 = 6',46)
        line(draw,y+43,6 if add else 8,[7,8] if add else [7,6],x=460,pitch=54)
    out(image,'from-equation')


def block(draw,x,y,kind,fill):
    half=28 if kind=='cube' else 35
    h=49 if kind=='cube' else 31
    draw.rectangle((x-half,y-h,x+half,y),fill=fill,outline=DARK,width=4)
    draw.polygon([(x-half,y-h),(x-half+13,y-h-17),(x+half+13,y-h-17),(x+half,y-h)],fill='#f2dec5',outline=DARK,width=3)
    draw.polygon([(x+half,y-h),(x+half+13,y-h-17),(x+half+13,y-17),(x+half,y)],fill='#a77852',outline=DARK,width=3)


def patterns():
    image,draw=panel()
    for slot in range(4):
        xx=40+(slot%2)*480
        yy=174+(slot//2)*207
        draw.rounded_rectangle((xx-7,yy-100,xx+441,yy+36),radius=20,outline=LIGHT,width=5)
        for i in range(3):
            x=xx+70+i*140
            covered=(slot,i) in {(2,0),(3,2)}
            if covered:
                draw.rounded_rectangle((x-50,yy-68,x+59,yy+9),radius=13,fill=BLUE,outline=DARK,width=4)
            else:block(draw,x,yy,'cube' if i==2 else 'bar',GREEN if (slot+i)%2 else ORANGE)
    out(image,'repeating-shapes')


def rope(draw,y,n,start=96,pitch=94):
    for i in range(n):
        x=start+i*pitch
        draw.line((x,y,x+pitch,y),fill=GREEN if i%2==0 else BLUE,width=18)
    for i in range(1,n):
        x=start+i*pitch
        draw.ellipse((x-22,y-19,x+22,y+19),outline=DARK,fill=ORANGE,width=4)
        draw.line((x-12,y+8,x+12,y-8),fill=CREAM,width=5)
        draw.line((x-18,y-12,x-8,y-3),fill=DARK,width=4)


def ropes():
    image,draw=panel()
    for y,n in [(97,2),(220,3),(373,9)]:rope(draw,y,n)
    out(image,'rope-chain')
    image,draw=panel()
    compartments(draw,90,a=4,b=3,x=95,pitch=64)
    label(draw,(751,62),"4 + 3 = 7",57)
    label(draw,(751,127),"7 - 3 = 4",57)
    line(draw,230,4,[5,6,7])
    line(draw,385,7,[6,5,4])
    out(image,'review-cues')


def quiz():
    def fresh(name, render):
        i,d=panel()
        render(d)
        out(i,name)
    fresh('q-add',lambda d:compartments(d,222,4,5,x=132,pitch=72,scale=29))
    fresh('q-sub',lambda d:compartments(d,222,2,5,remove='a',x=151,pitch=89,scale=33))
    fresh('q-return',lambda d:line(d,235,8,[7,6,5,4],x=83,pitch=92,arc=50))
    def alternating(d):
        for i,k in enumerate(['bar','bar','cube','bar','bar','cube','bar','bar']):
            block(d,85+i*109,247,k,ORANGE if i%2 else GREEN)
        d.rounded_rectangle((906,172,989,258),radius=11,fill=BLUE,outline=DARK,width=4)
    fresh('q-pattern',alternating)
    fresh('q-rope',lambda d:rope(d,221,5,start=110,pitch=151))
    fresh('q-inverse',lambda d:compartments(d,215,1,6,remove='a',x=180,pitch=85,scale=31))
    for i,value in enumerate(('7 + 1 = 8','6 + 1 = 7','7 - 1 = 6'),1):
        fresh(f'option-fact-{i}',lambda d,value=value:label(d,(500,235),value,159))
    for n in (2,3,4,5,7,8,9):
        fresh(f'number-{n}',lambda d,n=n:label(d,(500,228),n,267))
    for kind in ('cube','bar','flat'):
        image,draw=panel()
        if kind=='flat':
            draw.ellipse((388,119,612,343),fill=GREEN,outline=DARK,width=12)
        else:
            stamp=Image.new('RGB',(130,110),CREAM)
            block(ImageDraw.Draw(stamp),60,88,kind,GREEN)
            image.paste(stamp.resize((390,330),Image.Resampling.LANCZOS),(306,55))
        out(image,f'option-{kind}')
    for n in range(3,8):
        image=Image.new('RGB',(198,124),CREAM)
        draw=ImageDraw.Draw(image)
        for i in range(n):
            mark(draw,(31+(i%5)*34,37+(i//5)*49),'round',GREEN,14)
        out(image,f'target-{n}')


def main():
    ASSETS.mkdir(exist_ok=True)
    facts()
    examples(True)
    examples(False)
    cases()
    patterns()
    ropes()
    quiz()


if __name__=='__main__':
    main()
