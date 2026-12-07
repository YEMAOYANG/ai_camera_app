"""Original grouped quantities, place-value exchanges and handwriting diagrams."""
from pathlib import Path
import math
from PIL import Image, ImageDraw, ImageFont

ASSETS = Path(__file__).resolve().parent / 'assets'
CREAM, DARK, GREEN, BLUE, ORANGE, PALE = '#fff7e3', '#1a493c', '#187763', '#245d86', '#b84423', '#d6c5a5'
FONT = '/System/Library/Fonts/Supplemental/Arial Bold.ttf'


def panel(size=(1000, 470)):
    image = Image.new('RGB', size, CREAM)
    return image, ImageDraw.Draw(image)


def out(image, name):
    image.save(ASSETS / f'{name}.png', optimize=True)


def label(d, x, y, value, size=56, ink=DARK):
    d.text((x,y),str(value),font=ImageFont.truetype(FONT,size),anchor='mm',fill=ink)


def arrow(d, a, b, ink=ORANGE, width=9, head=22):
    d.line((*a,*b),fill=ink,width=width)
    theta=math.atan2(b[1]-a[1],b[0]-a[0])
    sides=[(b[0]-head*math.cos(theta+t),b[1]-head*math.sin(theta+t)) for t in (-.55,.55)]
    d.polygon([b,*sides],fill=ink)


def bead(d,x,y,r=19,ink=GREEN):
    d.ellipse((x-r,y-r,x+r,y+r),fill=ink,outline=DARK,width=3)


def rect(d,x,y,r=17,ink=GREEN):
    d.rounded_rectangle((x-r,y-r,x+r,y+r),radius=5,fill=ink,outline=DARK,width=3)


def frame(d,x0,y0,x1,y1,ink=DARK):
    d.rounded_rectangle((x0,y0,x1,y1),radius=13,outline=ink,width=5)


def sprite(size,name='orchard-fruit'):
    image=Image.open(ASSETS/f'{name}.png').convert('RGBA')
    image.thumbnail((size,size),Image.Resampling.LANCZOS)
    return image


def apples(i, xs, y, size=62):
    fruit=sprite(size)
    for x in xs:
        i.paste(fruit,(x-fruit.width//2,y-fruit.height//2),fruit)


def quantities():
    i,d=panel()
    xs=[100+j*84 for j in range(10)]
    frame(d,62,39,818,123)
    apples(i,xs,81,61)
    arrow(d,(856,141),(856,212),ORANGE)
    for j,x in enumerate(xs):
        rect(d,x,251,25,ORANGE if j==9 else GREEN)
    frame(d,62,343,894,422)
    for x in xs:
        rect(d,x,382,23,GREEN)
    out(i,'nine-to-ten')

    i,d=panel()
    crayon=sprite(149,'wax-crayon')
    frame(d,62,56,931,328,ORANGE)
    for y in (125,255):
        for x in (154,325,496,667,838):
            i.paste(crayon,(x-crayon.width//2,y-crayon.height//2),crayon)
    label(d,504,394,10,65)
    out(i,'ten-pack')


def abacus(d, x, y, left, right, code=None, height=215, pitch=18, radius=10, fresh=False):
    bottom=y+height
    d.rounded_rectangle((x-20,bottom,x+215,bottom+33),radius=9,fill='#e8cd96',outline=DARK,width=5)
    for col,n in enumerate((left,right)):
        px=x+26+141*col
        d.line((px,y,px,bottom),fill=DARK,width=6)
        for j in range(n):
            py=bottom-12-j*pitch
            d.ellipse((px-radius*2,py-radius,px+radius*2,py+radius),fill=ORANGE if fresh and col==1 and j==n-1 else BLUE if col else GREEN,outline=DARK,width=2)
    if code is not None:
        for j,c in enumerate(code):
            label(d,x+26+141*j,bottom+64,c,53)


def place_value():
    i,d=panel()
    apples(i,[161+j*82 for j in range(9)],42,58)
    abacus(d,183,91,0,4,code=('','4'))
    abacus(d,615,91,0,9,code=('','9'))
    out(i,'abacus-nine')
    i,d=panel()
    abacus(d,160,58,0,10,height=258,pitch=22,radius=10,fresh=True)
    abacus(d,625,58,1,0,code='10',height=258,pitch=22,radius=10)
    arrow(d,(404,201),(585,201),ORANGE,11,32)
    out(i,'abacus-exchange')


def ellipse_dot(d,p,r=8,ink=ORANGE):
    x,y=p
    d.ellipse((x-r,y-r,x+r,y+r),fill=ink)


def write_ten(d,left=410,top=64,side=322):
    right=left+side;bottom=top+side;middle=left+side//2
    d.rectangle((left,top,right,bottom),outline=DARK,width=5)
    d.line((middle,top,middle,bottom),fill=PALE,width=5)
    d.line((left,top+side//2,right,top+side//2),fill=PALE,width=4)
    start=(left+126,top+10);stop=(left+56,bottom-6)
    d.line((*start,*stop),fill=DARK,width=19)
    ellipse_dot(d,start,10)
    arrow(d,(left+109,top+105),(left+91,top+170),ORANGE,10,23)
    coords=[(middle+110,top+10),(middle+79,top+12),(middle+46,top+48),
            (middle+22,top+106),(middle+3,top+173),(middle+14,top+238),
            (middle+33,top+285),(middle+64,bottom-8),(middle+95,bottom-8),
            (middle+118,top+284),(middle+139,top+232),(middle+147,top+161),
            (middle+145,top+99),(middle+132,top+44),(middle+110,top+10)]
    d.line(coords,fill=DARK,width=16,joint='curve')
    ellipse_dot(d,coords[0],10)
    arrow(d,coords[2],coords[3],ORANGE,11,23)
    arrow(d,coords[10],coords[11],ORANGE,11,23)


def handwriting():
    i,d=panel()
    abacus(d,47,112,1,0,code='10',height=185)
    arrow(d,(259,225),(363,225),ORANGE,9,24)
    write_ten(d)
    out(i,'write-ten')


def numberline(d,y,blank=(),show_step=False):
    xs=[87+j*82 for j in range(11)]
    d.line((69,y,938,y),fill=DARK,width=6)
    for j,x in enumerate(xs):
        d.line((x,y-10,x,y+10),fill=DARK,width=5)
        if j in blank:d.rectangle((x-19,y+16,x+19,y+52),outline=ORANGE,width=5)
        else:label(d,x,y+36,j,36,ORANGE if j in (9,10) else DARK)
    if show_step:
        ellipse_dot(d,(xs[9],y),9)
        arrow(d,(xs[9],y-16),(xs[10],y-16),ORANGE,11,25)


def numberlines():
    i,d=panel();numberline(d,132,show_step=True);numberline(d,310,blank=(5,9))
    out(i,'line-ten')
    i,d=panel();numberline(d,94);label(d,507,186,'6 < 10',62)
    for y in (278,367):
        for j in range(7):bead(d,167+j*78,y,22)
    label(d,798,319,'7 = 7',59)
    out(i,'complete-line')


def grouped():
    i,d=panel()
    for y,per in ((97,1),(234,2),(367,5)):
        xs=[100+j*86 for j in range(10)]
        for j in range(0,10,per):
            frame(d,xs[j]-35,y-42,xs[j+per-1]+35,y+41,BLUE if per==2 else ORANGE if per==5 else PALE)
        button=sprite(59,'button-one')
        for x in xs:
            i.paste(button,(x-button.width//2,y-button.height//2),button)
        if per>1:
            for j in range(per-1,10,per):
                label(d,xs[j],y+68,j+1,37)
    out(i,'count-in-groups')


def cardrow(d,y,count,marked,starter=True):
    pitch=79
    for j in range(count):
        x=105+j*pitch
        frame(d,x-28,y-52,x+28,y+55,BLUE)
        if j==marked:bead(d,x,y,20,ORANGE)
        else:rect(d,x,y,12,PALE)
    if starter:
        arrow(d,(67,y-82),(157,y-82),GREEN)
        arrow(d,(893,y+86),(804,y+86),BLUE)


def other():
    i,d=panel();cardrow(d,238,10,3);out(i,'ordinal-ten')
    i,d=panel()
    for j in range(1,6):
        y=47+(j-1)*90
        for k in range(10):
            bead(d,106+k*66,y,24,BLUE if k<j else PALE)
        label(d,805,y,f'{j} | {10-j}',43)
    out(i,'ten-pairs')
    i,d=panel()
    for y in (130,196):apples(i,[52+j*48 for j in range(5)],y,41)
    arrow(d,(281,164),(344,164),ORANGE,8,20)
    frame(d,359,87,621,239)
    for y in (129,195):apples(i,[390+j*49 for j in range(5)],y,43)
    label(d,490,271,10,48)
    abacus(d,669,43,1,0,code='10',height=190)
    numberline(d,370,show_step=True)
    out(i,'ten-recap')


def quizzes():
    def diagram(name,draw):
        i,d=panel();draw(i,d);out(i,name)
    diagram('q-exchange',lambda i,d:abacus(d,403,67,1,0,height=260))
    def backward_steps(i,d):
        numberline(d,236,blank=(8,))
        for start,end in ((10,9),(9,8)):
            x1,x2=87+start*82,87+end*82
            y=222
            top=((x1+x2)//2,182)
            d.line((x1,y,*top),fill=ORANGE,width=11)
            arrow(d,top,(x2,y),ORANGE,11,25)
        ellipse_dot(d,(87+10*82,236),11)
    diagram('q-line',backward_steps)
    diagram('q-position',lambda i,d:cardrow(d,242,10,1,starter=False))
    def bundles(i,d):
        for j in range(5):
            x=105+j*182
            frame(d,x-70,163,x+70,299)
            rect(d,x-35,229,22,BLUE)
            rect(d,x+35,229,22,BLUE)
    diagram('q-bundles',bundles)
    def pairs(i,d):
        for j in range(10):bead(d,93+j*89,221,25,BLUE if j<4 else PALE)
        frame(d,53,160,929,285)
    diagram('q-pairs',pairs)
    for n in (1,4,5,6,7,8,9,10):
        diagram(f'num-{n}',lambda i,d,n=n:label(d,500,231,n,226))
    for n in (7,8,9,10):
        i,d=panel((197,124))
        frame(d,6,15,191,109,GREEN)
        for j in range(10):
            x=26+j%5*36;y=42+j//5*43
            if j<n:bead(d,x,y,13,GREEN)
            else:d.ellipse((x-13,y-13,x+13,y+13),fill=PALE,outline=DARK,width=3)
        out(i,f'ten-grid-{n}')


def main():
    ASSETS.mkdir(exist_ok=True)
    for method in (quantities,place_value,handwriting,numberlines,grouped,other,quizzes):
        method()


if __name__=='__main__':
    main()
