"""Programmatic number, ruler, handwriting and grouping illustrations."""
import argparse
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


PAPER = '#f9efdb'
INK = '#22524a'
GREEN = '#4f8974'
GOLD = '#e5ad54'
RED = '#ad484b'
BLUE = '#567fa3'
SKIN = '#efbd88'
FONT = '/System/Library/Fonts/Supplemental/Arial Bold.ttf'


def num(draw, value, xy, size=55, shade=INK):
    draw.text(xy, str(value), fill=shade, font=ImageFont.truetype(FONT,size),anchor='mm')


def box(draw, xy, shade=None, stroke=INK, width=4, radius=16):
    draw.rounded_rectangle(xy,radius,fill=shade,outline=stroke,width=width)


def dot(draw,x,y,r=14,shade=GREEN):
    draw.ellipse((x-r,y-r,x+r,y+r),fill=shade)


def arrow(draw, points, shade=INK, size=10):
    draw.line(points,fill=shade,width=size,joint='curve')
    a,b=points[-2:]; x,y=b
    span=((x-a[0])**2+(y-a[1])**2)**.5
    dx,dy=(x-a[0])/span,(y-a[1])/span
    draw.polygon([(x,y),(x-dx*size*2-dy*size,y-dy*size*2+dx*size),
                  (x-dx*size*2+dy*size,y-dy*size*2-dx*size)],fill=shade)


def icon(draw,kind,x,y,r=21):
    if kind=='kite':
        draw.polygon([(x,y-r),(x+r,y-r*.2),(x,y+r),(x-r,y-r*.2)],fill=RED)
        draw.line((x,y+r,x+r*.35,y+r*1.30,x-r*.15,y+r*1.59),fill=INK,width=max(3,int(r*.16)))
    elif kind=='leaf':
        draw.ellipse((x-r,y-r*.65,x+r,y+r*.65),fill=GREEN)
        draw.line((x-r*.76,y+r*.36,x+r*.76,y-r*.36),fill=PAPER,width=max(3,int(r*.11)))
    elif kind=='bell':
        box(draw,(x-r*.76,y-r*.82,x+r*.76,y+r*.40),GOLD,INK,max(2,int(r*.12)),int(r*.24))
        dot(draw,x,y+r*.64,r*.23,INK)
        draw.line((x-r,y+r*.37,x+r,y+r*.37),fill=INK,width=max(2,int(r*.14)))
    elif kind=='boat':
        draw.polygon([(x-r,y+r*.05),(x+r,y+r*.05),(x+r*.54,y+r*.67),(x-r*.58,y+r*.67)],fill=BLUE)
        draw.polygon([(x-r*.12,y-r*.94),(x+r*.62,y-r*.08),(x-r*.12,y-r*.08)],fill=RED)
    elif kind=='plane':
        draw.polygon([(x-r,y+r*.51),(x+r,y-r*.81),(x+r*.54,y+r*.62),(x+r*.10,y+r*.19),(x-r*.16,y+r*.77)],fill=BLUE)
    elif kind=='flag':
        draw.line((x-r*.46,y-r,x-r*.46,y+r),fill=INK,width=max(3,int(r*.17)))
        draw.polygon([(x-r*.43,y-r),(x+r*.83,y-r*.45),(x-r*.43,y+r*.06)],fill=RED)
    elif kind=='bus':
        box(draw,(x-r,y-r*.55,x+r,y+r*.42),GOLD,INK,max(2,int(r*.1)),int(r*.22))
        for t in (-.48,.26):
            box(draw,(x+r*t,y-r*.38,x+r*(t+.45),y),PAPER,INK,2,3)
        for t in (-.56,.56):dot(draw,x+r*t,y+r*.48,r*.24,INK)
    elif kind=='bike':
        for t in (-.66,.66): draw.ellipse((x+r*t-r*.34,y-r*.1,x+r*t+r*.34,y+r*.58),outline=BLUE,width=max(3,int(r*.14)))
        draw.line((x-r*.66,y+r*.2,x-r*.15,y-r*.50,x+r*.19,y+r*.22,x+r*.66,y+r*.2,x+r*.38,y-r*.63),fill=BLUE,width=max(3,int(r*.16)))
    elif kind=='rock':
        draw.polygon([(x-r*.92,y+r*.57),(x-r*.71,y-r*.31),(x,y-r*.65),(x+r*.66,y-r*.16),(x+r,y+r*.57)],fill=GREEN)
    else:dot(draw,x,y,r,RED)


def group(draw,n,x,y,kind='dot',space=57,r=18,shade=GREEN):
    for i in range(n):
        xx=x+(i%5)*space;yy=y+(i//5)*53
        if kind=='dot':dot(draw,xx,yy,r,shade)
        else:icon(draw,kind,xx,yy,r)


def hand(draw,x,y,count):
    # Straight fingers are visually separated from the folded loops on the palm.
    box(draw,(x-27,y-19,x+37,y+40),SKIN,INK,3,12)
    positions=(-22,-9,5,19,33)
    elevations=(11,29,36,30,20)
    for i,(dx,height) in enumerate(zip(positions,elevations,strict=True)):
        if i<count:box(draw,(x+dx-6,y-16-height,x+dx+6,y-8),SKIN,INK,2,6)
        else:draw.arc((x+dx-6,y-8,x+dx+6,y+9),0,183,fill=INK,width=2)
    box(draw,(x-11,y+38,x+23,y+57),SKIN,INK,3,4)


def ruler(draw,y,*,missing=None,x0=113,step=86,start=0,end=9):
    x1=x0+(end-start)*step
    draw.line((x0,y,x1,y),fill=INK,width=7)
    for n in range(start,end+1):
        x=x0+(n-start)*step
        draw.line((x,y-14,x,y+15),fill=INK,width=6)
        if n==missing:box(draw,(x-21,y+24,x+21,y+69),None,RED,5,6)
        else:num(draw,n,(x,y+47),36)


STROKES = {
  6: [(176,37),(157,67),(132,104),(109,140),(91,184),(80,218),(78,250),(91,272),(112,284),
      (137,281),(152,264),(158,241),(153,219),(140,205),(122,200),(103,203),(82,219)],
  7: [(81,45),(175,45),(151,99),(126,159),(107,219),(91,283)],
  8: [(169,64),(151,45),(130,40),(110,48),(98,64),(97,88),(113,111),(136,134),(157,159),
      (173,186),(177,217),(166,251),(145,270),(120,274),(98,262),(85,239),(86,213),
      (100,183),(124,155),(149,129),(167,103),(175,81),(169,64)],
  9: [(179,68),(164,45),(142,38),(119,48),(99,70),(90,98),(92,122),(108,139),
      (131,143),(153,130),(170,107),(179,68),(180,112),(169,155),(150,202),(124,276)]
}


def handwriting(draw,digit):
    for copy in (0,1):
        x=179+copy*400;y=68
        box(draw,(x,y,x+300,y+318),None,RED,5,5)
        draw.line((x+150,y+4,x+150,y+314),fill='#d69895',width=3)
        draw.line((x+4,y+159,x+296,y+159),fill='#d69895',width=3)
        points=[(x+u,y+v) for u,v in STROKES[digit]]
        if copy:
            for a,b in zip(points,points[1:]):
                for step in range(3):
                    s=step/3;t=s+.17
                    draw.line((a[0]+s*(b[0]-a[0]),a[1]+s*(b[1]-a[1]),
                               a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])),fill=BLUE,width=7)
        else:
            draw.line(points,fill=INK,width=13,joint='curve')
            if digit in (6,7):
                p,q=points[:2]
            else:
                p,q=(x+152,y+65),(x+111,y+94)
            arrow(draw,[p,q],RED,12)


def split_rows(draw,n,origin,width):
    left,y0=origin
    for i in range(1,n//2+1):
        row=y0+(i-1)*82
        box(draw,(left,row-28,left+width,row+29),None,'#b5a17d',3,9)
        group(draw,i,left+28,row,'dot',26,9)
        for j in range(n-i):
            dot(draw,left+width-24-j*24,row,9,GOLD)
        draw.line((left+width*.46,row-20,left+width*.46,row+21),fill=INK,width=3)
    num(draw,n,(left+width/2,y0-65),48)


def render(directory):
    def canvas(size=(1000,460)):
        im=Image.new('RGB',size,PAPER)
        return im,ImageDraw.Draw(im)
    def save(name,im):im.save(directory/(name+'.png'))

    im,d=canvas()
    for x,kind in ((80,'kite'),(560,'leaf')):
        box(d,(x-28,100,x+350,390),None)
        group(d,6,x+37,184,kind,59,21)
    save('count-six',im)

    for a,b in ((6,7),(8,9)):
        im,d=canvas()
        for i,n in enumerate((a,b)):
            x=44+i*482;k=('bell' if a==6 else 'boat' if n==8 else 'plane')
            box(d,(x,20,x+425,443),None)
            box(d,(x+37,47,x+346,109),None,BLUE,5,11)
            group(d,5,x+62,77,k,62,18)
            group(d,n-5,x+62,145,k,62,18)
            hand(d,x+110,257,5);hand(d,x+248,257,n-5)
            for j in range(n):
                q=x+40+(j%5)*44
                yy=340+(j//5)*40
                box(d,(q,yy,q+35,yy+35),GREEN if j<5 else GOLD,INK,3,3)
            num(d,n,(x+356,327),83)
        save(f'represent-{a}-{b}',im)

    im,d=canvas()
    for n in range(5,10):
        row=63+(n-5)*78
        d.line((94,row,780,row),fill='#c2aa83',width=6)
        for i in range(n):dot(d,130+i*67,row,20,RED if i==n-1 and n>5 else GREEN)
        num(d,n,(868,row),48)
    save('bead-step',im)

    for n,name in enumerate(('six','seven','eight','nine'),6):
        im,d=canvas();handwriting(d,n);save('trace-'+name,im)
    im,d=canvas();ruler(d,111);ruler(d,290,missing=5)
    arrow(d,[(113,64),(887,64)],GREEN,9)
    arrow(d,[(887,235),(113,235)],BLUE,9)
    save('number-line',im)

    im,d=canvas()
    for y,end in [(112,3),(292,9)]:
        ruler(d,y)
        x=113+7*86; t=113+end*86
        color=RED if end==3 else BLUE
        for idx in range(min(7,end),max(7,end)):
            xx=113+idx*86
            box(d,(xx+2,y-50,xx+84,y-26),color,color,1,4)
        arrow(d,[(x,y-71),(t,y-71)],color,8)
    save('distance',im)

    im,d=canvas()
    for i in range(6):
        x=149+i*74
        d.line((x,47,x,294),fill='#decaa9',width=4)
    line_shades=(RED,BLUE,GREEN)
    for idx,n in enumerate((8,6,8)):
        y=76+idx*99
        for i in range(n):dot(d,149+i*74,y,19,line_shades[idx])
        num(d,n,(830,y),54,line_shades[idx])
    for x,(p,q,sign) in zip((42,357,672),((0,1,'>'),(0,2,'='),(1,2,'<')),strict=True):
        box(d,(x,334,x+281,424),None,'#b5a17d',4,12)
        values=(8,6,8)
        num(d,values[p],(x+66,378),57,line_shades[p])
        num(d,sign,(x+140,378),58)
        num(d,values[q],(x+215,378),57,line_shades[q])
    save('compare-rows',im)

    im,d=canvas()
    icon(d,'flag',84,203,27);arrow(d,[(95,128),(899,128)],INK,11)
    for i in range(8):
        x=137+i*105
        icon(d,'bus',x,237,35)
        if i==3:dot(d,x,242,10,RED)
    save('ordinal',im)

    im,d=canvas()
    for i in range(4):
        x=72+i*231
        box(d,(x,99,x+170,345),None)
        for yy in (162,263):box(d,(x+53,yy-34,x+117,yy+35),GREEN,INK,6,8)
    save('units',im)

    for name,cases in [('fill-target',((8,5,False),(8,5,True))),('fill-seven-nine',((7,4,True),(9,7,True)))]:
        im,d=canvas()
        for i,(total,start,show) in enumerate(cases):
            x=42+i*495
            num(d,total,(x+206,75),59)
            box(d,(x,120,x+414,395),None)
            for j in range(total if show else start):
                dot(d,x+54+j%5*75,206+j//5*88,24,GREEN if j<start else GOLD)
        save(name,im)

    for name,numbers in [('split-six',(6,)),('split-seven',(7,)),('split-eight-nine',(8,9))]:
        im,d=canvas()
        for i,n in enumerate(numbers):split_rows(d,n,(75+i*475 if len(numbers)>1 else 211,133),414 if len(numbers)>1 else 580)
        save(name,im)

    im,d=canvas()
    for i in range(7):icon(d,'flag',145+i%5*170,142+i//5*143,38)
    save('quiz-quantity',im)
    im,d=canvas();d.polygon((68,117,103,141,68,168),fill=RED)
    for i,kind in enumerate(('rock','bike','rock','bus','bike','rock')):icon(d,kind,130+i*145,225,43)
    save('quiz-ordinal',im)
    im,d=canvas()
    for y,n in ((150,9),(296,6)):
        for i in range(n):dot(d,131+i*91,y,24,BLUE)
    save('quiz-compare',im)
    im,d=canvas();ruler(d,228);dot(d,113+6*86,180,18,RED);save('quiz-distance',im)
    im,d=canvas();num(d,9,(500,63),69)
    for x in (55,545):box(d,(x,121,x+400,395),None)
    group(d,6,104,215,'leaf',71,20)
    save('quiz-split',im)
    for n in range(1,10):
        im,d=canvas((240,174));num(d,n,(120,86),110);save('digit-'+str(n),im)
    for name in ('bus','bike','rock'):
        im,d=canvas((240,174));icon(d,name,120,86,64);save('opt-'+name,im)
    for name,levels in [('upper',(47,)),('lower',(123,)),('both',(47,123))]:
        im,d=canvas((240,174))
        for y in levels:arrow(d,[(58,y),(182,y)],GREEN,18)
        save('opt-'+name,im)
    for n in range(5,10):
        im,d=canvas((198,124))
        for i in range(n):dot(d,25+i%5*36,38+i//5*42,12,INK)
        save('target-'+str(n),im)
    im=Image.new('RGBA',(128,128));d=ImageDraw.Draw(im);dot(d,64,64,56,RED);dot(d,46,45,15,GOLD);save('orchard-fruit',im)
    im,d=canvas((1280,720))
    for y in range(126,720,134):d.line((0,y,1280,y),fill='#d8dfc5',width=7)
    save('game-background',im)


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory',type=Path)
    args=parser.parse_args()
    args.directory.mkdir(parents=True,exist_ok=True)
    render(args.directory)
