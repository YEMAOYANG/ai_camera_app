"""Deterministic diagrams for the lesson's arithmetic, units and patterns."""
from pathlib import Path
import math
from PIL import Image, ImageDraw, ImageFont

SIZE=(1000,470)
ASSETS=Path(__file__).resolve().parent/'assets'
CREAM,DARK,GREEN,ORANGE,BLUE,PALE='#fff7e3','#1a493c','#187763','#ba451f','#245d86','#d9c9a8'
FONT='/System/Library/Fonts/Supplemental/Arial Bold.ttf'


def panel(size=SIZE):
    image=Image.new('RGB',size,CREAM)
    return image,ImageDraw.Draw(image)


def out(image,name):
    image.save(ASSETS/f'{name}.png',optimize=True)


def txt(d,x,y,s,sz=52,color=DARK):
    d.text((x,y),str(s),font=ImageFont.truetype(FONT,sz),anchor='mm',fill=color)


def arrow(d,a,b,ink=DARK,width=10,head=20):
    d.line((*a,*b),fill=ink,width=width)
    theta=math.atan2(b[1]-a[1],b[0]-a[0])
    def point(angle):
        return b[0]-head*math.cos(angle),b[1]-head*math.sin(angle)
    d.polygon([b,point(theta-.58),point(theta+.58)],fill=ink)


def mark(d,x,y,r=20,ink=GREEN,shape='round',removed=False):
    box=(x-r,y-r,x+r,y+r)
    fill='#d8bea3' if removed else ink
    if shape=='round':d.ellipse(box,fill=fill,outline=DARK,width=3)
    elif shape=='diamond':d.polygon([(x,y-r),(x+r,y),(x,y+r),(x-r,y)],fill=fill,outline=DARK,width=3)
    else:d.rounded_rectangle(box,radius=5,fill=fill,outline=DARK,width=3)
    if removed:d.line((x-r,y+r,x+r,y-r),fill=ORANGE,width=11)


def rows(d,y,groups,shape='round',x=86,pitch=73,r=22,boxed=False):
    for number,color,removed in groups:
        if boxed:
            d.rounded_rectangle((x-r-13,y-r-13,x+(number-1)*pitch+r+13,y+r+13),radius=14,outline=PALE,width=5)
        for j in range(number):
            mark(d,x+j*pitch,y,r,color,shape,removed)
        x+=number*pitch+35


def steps(d,y,start,delta,first_color=GREEN,second_color=BLUE,pitch=88,x=104,blank=(),split=True,show_middle=True):
    points=[x+i*pitch for i in range(10)]
    d.line((points[0]-14,y,points[-1]+22,y),fill=DARK,width=5)
    for i,px in enumerate(points):
        d.line((px,y-7,px,y+7),fill=DARK,width=5)
        if i in blank:
            d.rectangle((px-18,y+16,px+18,y+52),outline=ORANGE,width=4)
        else:txt(d,px,y+(67 if len(delta)>1 and split else 30),i,41)
    if not delta:return
    d.ellipse((points[start]-12,y-12,points[start]+12,y+12),fill=ORANGE)
    cursor=start
    for phase,difference in enumerate(delta):
        sign=1 if difference>0 else -1
        ink=first_color if phase==0 else second_color
        height=42 if phase==0 or not split else -43
        for _ in range(abs(difference)):
            next_=cursor+sign
            assert 0<=next_<=9
            u,v=points[cursor],points[next_]
            baseline=y-8 if height>0 else y+8
            bend=((u+v)//2,y-height)
            d.line((u,baseline,*bend),fill=ink,width=10)
            arrow(d,bend,(v,baseline),ink,10,21)
            cursor=next_
        if phase==0 and len(delta)>1 and show_middle:
            d.ellipse((points[cursor]-13,y-13,points[cursor]+13,y+13),outline=ORANGE,width=5)


def apples(image,d,y,groups,x=86,pitch=73,r=22,boxed=False):
    sprite=Image.open(ASSETS/'orchard-fruit.png').convert('RGBA')
    size=(2*r+8,2*r+8)
    sprite.thumbnail(size,Image.Resampling.LANCZOS)
    for number,ink,removed in groups:
        if boxed:
            d.rounded_rectangle((x-r-13,y-r-13,x+(number-1)*pitch+r+13,y+r+13),radius=14,outline=ink,width=5)
        for i in range(number):
            xx=x+i*pitch
            image.paste(sprite,(xx-sprite.width//2,y-sprite.height//2),sprite)
            if removed:d.line((xx-r,y+r,xx+r,y-r),fill=DARK,width=9)
        x+=number*pitch+35


def stage_card(image,d,y,x,number,color,caption=None,remove=0):
    d.rounded_rectangle((x-16,y-42,x+250,y+41),radius=15,outline=color,width=4)
    for i in range(number):
        apples(image,d,y-15+i//5*31,[(1,color,i<remove)],x=x+22+i%5*44,r=12)
    if caption is not None:txt(d,x+122,y+57,caption,34)


def chain_art():
    im,d=panel()
    groups=[(2,GREEN,False),(3,ORANGE,False),(4,BLUE,False)]
    apples(im,d,89,groups,boxed=True)
    rows(d,230,groups,'brick',r=19)
    x=86
    for number,color,_ in groups:
        for j in range(number):
            px=x+j*73
            arrow(d,(px,123),(px,198),color,8,18)
        x+=number*73+35
    txt(d,260,359,'2 + 3 = 5',60)
    txt(d,719,359,'5 + 4 = 9',60)
    out(im,'chain-add')
    im,d=panel()
    apples(im,d,72,groups,r=16,boxed=True)
    steps(d,260,2,[3,4],split=False)
    txt(d,500,412,'2 + 3 + 4 = 9',76)
    out(im,'chain-add-line')
    im,d=panel()
    apples(im,d,67,[(4,ORANGE,True),(5,GREEN,False)],r=17)
    rows(d,147,[(2,ORANGE,True),(3,GREEN,False)],'brick',r=21)
    txt(d,725,143,'9 - 4 = 5',46)
    txt(d,725,191,'5 - 2 = 3',46)
    steps(d,315,9,[-4,-2],split=False)
    txt(d,500,423,'9 - 4 - 2 = 3',59)
    out(im,'chain-sub')
    for name,start,deltas in [('plus-minus',5,(3,-2)),('minus-plus',7,(-3,2)),('line-to-expression',3,(5,-4))]:
        mid=start+deltas[0]
        end=mid+deltas[1]
        im,d=panel()
        if name!='line-to-expression':
            if deltas[0]>0:
                apples(im,d,53,[(start,GREEN,False),(deltas[0],ORANGE,False)],r=16)
            else:
                apples(im,d,53,[(-deltas[0],ORANGE,True),(mid,GREEN,False)],r=16)
            if deltas[1]<0:
                rows(d,127,[(-deltas[1],ORANGE,True),(end,GREEN,False)],'brick',r=16)
            else:
                rows(d,127,[(mid,GREEN,False),(deltas[1],ORANGE,False)],'brick',r=16)
            steps(d,290,start,deltas)
            txt(d,503,410,f'{start} {"+" if deltas[0]>0 else "−"} {abs(deltas[0])} {"+" if deltas[1]>0 else "−"} {abs(deltas[1])} = {end}',64)
        else:
            steps(d,122,start,deltas)
            stage_card(im,d,315,62,start,GREEN,caption=start)
            stage_card(im,d,315,375,mid,BLUE,caption=mid)
            stage_card(im,d,315,688,mid,ORANGE,caption=end,remove=4)
            arrow(d,(334,315),(364,315))
            arrow(d,(651,315),(678,315))
        out(im,name)


def grid_and_units():
    table=((1,2,4),(3,2,1),(2,3,1))
    im,d=panel()
    for x,along in [(90,'row'),(610,'column')]:
        y=44
        for r,row in enumerate(table):
            for c,n in enumerate(row):
                x1=x+77*c;y1=y+79*r
                use=(r==1 if along=='row' else c==1)
                d.rectangle((x1,y1,x1+77,y1+79),fill='#f8dcac' if use else CREAM,outline=GREEN,width=4)
                txt(d,x1+38,y1+38,n,57)
        if along=='row':
            arrow(d,(320,162),(383,162),ORANGE,width=6,head=18)
            txt(d,420,162,6,53,ORANGE)
        else:
            arrow(d,(728,284),(728,310),ORANGE,width=6,head=18)
            txt(d,728,334,7,47,ORANGE)
    txt(d,227,383,'3 + 2 + 1 = 6',48)
    txt(d,737,383,'2 + 2 + 3 = 7',48)
    out(im,'grid-sums')
    im,d=panel()
    x=141
    for i,(n,c) in enumerate(zip((2,3,3),(GREEN,ORANGE,BLUE))):
        y=88+83*i
        d.rounded_rectangle((x,y,x+88*n,y+24),radius=11,fill=c)
        for c0 in range(n):
            start=x+88*c0
            d.rectangle((start,y+35,start+88,y+67),outline=DARK,width=4)
        x+=88*n
    for i,c in enumerate((GREEN,GREEN,ORANGE,ORANGE,ORANGE,BLUE,BLUE,BLUE)):
        xx=141+88*i
        d.rectangle((xx,348,xx+88,389),fill=c,outline=DARK,width=4)
    txt(d,510,432,'2 + 3 + 3 = 8',59)
    out(im,'strip-units')


def review_quantities():
    im,d=panel()
    steps(d,137,0,[],blank=(4,8))
    for y,n in [(246,6),(311,7),(377,8)]:
        rows(d,y,[(n,GREEN,False)],x=142,pitch=82,r=23)
        txt(d,847,y,n,51)
    txt(d,504,432,'6 < 7 < 8',48)
    out(im,'line-and-size')
    im,d=panel()
    for line,(y,n) in enumerate(((130,7),(338,6))):
        arrow(d,(69,y-24),(130,y-24),BLUE,9,19)
        for i in range(n):
            x=193+107*i
            d.line((x,y-38,x,y+36),fill=DARK,width=7)
            special=i==(5 if line==0 else 4)
            color=ORANGE if special else BLUE if i==n-1 else GREEN
            d.polygon([(x,y-40),(x+57,y-26),(x,y-8)],fill=color,outline=DARK,width=3)
    d.line((193,190,193,252),fill=DARK,width=6)
    d.polygon([(193,190),(250,204),(193,221)],fill=PALE,outline=DARK,width=3)
    d.line((184,238,260,179),fill=ORANGE,width=10)
    out(im,'ordinal-change')
    for name in ('addition-table','subtraction-table'):
        im,d=panel()
        plus=name.startswith('add')
        for r in range(3):
            for c in range(3):
                x=101+270*c;y=40+120*r
                core=c==1 or r==(0 if plus else 1)
                d.rounded_rectangle((x,y,x+244,y+101),radius=13,fill='#ffdfae' if core else '#fff1d5',outline=PALE,width=4)
                if plus:
                    u,v=c+1,r+2
                else:
                    u,v=r+5,c+1
                txt(d,x+122,y+48,f'{u} {"+" if plus else "−"} {v} = {u+v if plus else u-v}',49)
        out(im,name)
    im,d=panel()
    for y,(left,right,calc,leftn,rightn) in zip((78,304),(('4 + 2','8','6 < 8',6,8),('8 - 3','2 + 3','5 = 5',5,5))):
        txt(d,223,y,left,68)
        txt(d,776,y,right,68)
        txt(d,500,y+58,calc,52)
        rows(d,y+104,[(leftn,GREEN,False)],x=69,pitch=44,r=15)
        rows(d,y+104,[(rightn,BLUE,False)],x=556,pitch=44,r=15)
    out(im,'compare-expressions')


def pattern(d,numbers,y=209):
    spacing=190
    for i,n in enumerate(numbers):
        x=30+spacing*i
        for q in range(10):
            xx=x+31*(q%5);yy=y+36*(q//5)
            newest=i>0 and n is not None and q>=max(0,n-2)
            fill=('#edad6f' if newest else GREEN) if n is not None and q<n else CREAM
            d.rectangle((xx,yy,xx+31,yy+36),fill=fill,outline=DARK,width=3)
        if n is None:txt(d,x+77,y+110,'?',53,ORANGE)


def symbolic_and_story():
    im,d=panel();pattern(d,[0,2,4,6,8]);out(im,'paint-pattern')
    im,d=panel()
    for y,(shape,last) in zip((101,320),(('round','6'),('diamond','2'))):
        mark(d,188,y,37,GREEN,shape)
        txt(d,299,y,'+' if y==101 else '−',62)
        mark(d,409,y,37,GREEN,'round')
        txt(d,536,y,'=',62)
        txt(d,665,y,last,78)
        if y==101:
            rows(d,183,[(3,BLUE,False),(3,BLUE,False)],x=150,pitch=40,r=13)
        else:
            rows(d,403,[(3,BLUE,False),(2,ORANGE,False)],x=150,pitch=40,r=13)
    out(im,'same-shape')
    im,d=panel()
    rows(d,124,[(3,GREEN,False),(4,ORANGE,False)],x=78,pitch=62,r=24,boxed=True)
    txt(d,812,97,'3 + 4 = 7',53)
    txt(d,812,166,'7 - 3 = 4',53)
    d.rounded_rectangle((45,267,663,400),radius=18,outline=PALE,width=5)
    for i in range(9):
        x=103+111*(i%5);y=309+52*(i//5)
        if i<5:mark(d,x,y,19,GREEN,'square')
        else:d.rounded_rectangle((x-20,y-20,x+20,y+20),radius=7,outline=DARK,width=4)
    txt(d,811,333,'9 - 5 = 4',53)
    out(im,'story-review')
    for show in (False,True):
        im,d=panel()
        formulas=('6 + 2','8 - 4 + 3','2 + 5 - 3')
        for i,formula in enumerate(formulas):
            y=94+i*137
            d.rounded_rectangle((64,y-48,937,y+55),radius=14,outline=PALE,width=5)
            txt(d,295,y,formula,66)
            if show:
                txt(d,690,y,('= 8','4 + 3 = 7','7 - 3 = 4')[i],60,ORANGE)
        out(im,'oral-check' if show else 'oral-try')
    im,d=panel();steps(d,265,7,[-2,3],split=True)
    txt(d,500,415,'7 - 2 + 3 = 8',67)
    out(im,'recap')


def quizzes():
    def draw(name,fun):
        im,d=panel()
        fun(d)
        out(im,name)
    draw('q-chain',lambda d:steps(d,230,4,[3,-2]))
    def strip(d):
        for y,n,c in [(99,2,GREEN),(222,4,ORANGE),(345,3,BLUE)]:
            d.rounded_rectangle((170,y,170+143*n,y+29),radius=9,fill=c)
            for j in range(n):
                x=170+143*j
                d.rectangle((x,y+34,x+143,y+78),outline=DARK,width=6)
    draw('q-strip',strip)
    draw('q-pattern',lambda d:pattern(d,[1,3,5,None]))
    draw('q-compare',lambda d:(txt(d,247,221,'9 - 5',86),txt(d,742,221,'3 + 2',86)))
    def shape_quiz(d):
        for y,form,sign,n in ((138,'brick','+',8),(325,'round','−',1)):
            mark(d,218,y,43,BLUE if form=='round' else GREEN,form)
            mark(d,478,y,43,GREEN,'brick')
            txt(d,346,y,sign,71)
            txt(d,612,y,'=',71)
            txt(d,771,y,n,83)
    draw('q-symbol',shape_quiz)
    draw('q-order',lambda d:rows(d,217,[(1,ORANGE,True),(5,GREEN,False),(1,BLUE,False)],x=137,pitch=98,r=27))
    for i,v in enumerate(['4 + 3 - 2','4 - 3 + 2','4 + 2 - 3'],1):
        draw(f'q-op-{i}',lambda d,v=v:txt(d,500,230,v,135))
    for i,v in enumerate(['<','>','='],1):
        draw(f'q-cmp-{i}',lambda d,v=v:txt(d,500,230,v,242))
    for n in sorted({5,6,7,8,9}):
        draw(f'number-{n}',lambda d,n=n:txt(d,500,230,n,259))
    for n in range(3,8):
        im,d=panel((159,80));txt(d,79,39,n,75);out(im,f'game-number-{n}')


def main():
    ASSETS.mkdir(exist_ok=True)
    for task in (chain_art,grid_and_units,review_quantities,symbolic_and_story,quizzes):
        task()


if __name__=='__main__':
    main()
