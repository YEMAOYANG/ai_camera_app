"""Render original mathematical models for the Qingdao lesson on ten."""
from math import cos, pi, sin
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ASSETS = Path(__file__).with_name("assets")
CREAM, WHITE, INK, GREEN, RED = "#fff7e4", "#fffdf6", "#173c37", "#267967", "#ae402b"
FONT = "/System/Library/Fonts/Supplemental/Arial Bold.ttf"
HAN = "/System/Library/Fonts/STHeiti Medium.ttc"


def label(pen, x, y, content, size=75, color=INK):
    value = str(content)
    path = HAN if any(ord(c) > 127 for c in value) else FONT
    pen.text((x, y), value, fill=color, font=ImageFont.truetype(path, size), anchor="mm")


def panel(width=960, height=424):
    im = Image.new("RGB", (width, height), CREAM)
    return im, ImageDraw.Draw(im)


def rounded(pen, region, color=GREEN):
    pen.rounded_rectangle(region, radius=22, fill=WHITE, outline=color, width=8)


def marks(pen, count, x, y, *, stride=52, radius=17, special=False, shape="circle"):
    for i in range(count):
        xx, yy = x+(i%5)*stride, y+(i//5)*stride
        color = RED if special and i==9 else GREEN
        b = (xx-radius, yy-radius, xx+radius, yy+radius)
        if shape=="square":
            pen.rounded_rectangle(b, radius=4, fill=color)
        elif shape=="triangle":
            pen.polygon([(xx,yy-radius),(xx-radius,yy+radius),(xx+radius,yy+radius)], fill=color)
        else:
            pen.ellipse(b, fill=color)


def arrow(pen, x, y):
    pen.line((x-30,y,x+22,y), fill=INK, width=12)
    pen.polygon([(x+35,y),(x+10,y-21),(x+10,y+21)],fill=INK)


def group(name, after):
    im, p = panel()
    fruit = Image.open(ASSETS/"orchard-fruit.png").convert("RGBA")
    fruit.thumbnail((57,68),Image.Resampling.LANCZOS)
    rounded(p,(60,30,727,195))
    rounded(p,(60,219,727,391))
    for i in range(10 if after else 9):
        x=161+117*(i%5)
        y=77+77*(i//5)
        im.paste(fruit,(x-fruit.width//2,y-fruit.height//2),fruit)
        cy=y+189
        p.ellipse((x-24,cy-24,x+24,cy+24),fill=RED if i==9 else GREEN)
    if after:
        label(p,836,216,10,120)
    else:
        rounded(p,(769,63,916,161),RED)
        im.paste(fruit,(843-fruit.width//2,112-fruit.height//2),fruit)
        p.ellipse((819,290,867,338),fill=RED)
    im.save(ASSETS/f"{name}.png")


def group_for_market():
    im, p = panel()
    fruit=Image.open(ASSETS/"orchard-fruit.png").convert("RGBA")
    fruit.thumbnail((54,64), Image.Resampling.LANCZOS)
    rounded(p,(26,99,442,337))
    rounded(p,(520,99,931,337))
    arrow(p,479,217)
    for i in range(10):
        col,row=i%5,i//5
        x,y=87+73*col,165+103*row
        im.paste(fruit,(x-fruit.width//2,y-fruit.height//2),fruit)
        x=580+73*col
        p.ellipse((x-18,y-18,x+18,y+18),fill=GREEN)
    label(p,232,56,"苹果一盘",49)
    label(p,723,56,"点数记录",49)
    label(p,728,376,10,59)
    im.save(ASSETS/"market-ten.png")


def compare():
    im,p=panel()
    for y,value in [(105,9),(317,10)]:
        rounded(p,(36,y-83,400,y+80))
        marks(p,value,95,y-26,stride=61,radius=20,special=True)
        label(p,473,y,value,91,RED if value==10 else INK)
    label(p,749,111,"9 < 10",95)
    label(p,749,303,"10 > 9",95)
    im.save(ASSETS/"compare-ten.png")


def writing():
    im,p=panel()
    for idx,xx in enumerate((55,513)):
        rounded(p,(xx,39,xx+392,394))
        p.line((xx+196,46,xx+196,387), fill="#a5b8ad",width=5)
        p.line((xx+5,216,xx+386,216),fill="#a5b8ad",width=5)
        p.line((xx+145,89,xx+64,344),fill=RED if idx==0 else INK,width=17)
        p.ellipse((xx+135,79,xx+155,99),fill=RED)
        p.polygon([(xx+63,349),(xx+58,307),(xx+93,320)], fill=RED if idx==0 else INK)
        if idx:
            pts=[(xx+296+64*cos(t)-28*sin(t),216+123*sin(t))
                 for t in [-pi/2-i*pi/110 for i in range(221)]]
            p.line(pts,fill=RED,width=17,joint="curve")
            x,y=pts[30]
            p.polygon([(x-9,y+23),(x-25,y-16),(x+12,y+2)],fill=RED)
            x,y=pts[0]
            p.ellipse((x-12,y-12,x+12,y+12),fill=INK)
    im.save(ASSETS/"write-ten.png")


def rods():
    im,p=panel()
    rounded(p,(35,40,397,313)); rounded(p,(565,40,922,313))
    for i in range(10):
        x=66+i*33
        p.line((x,92,x+12,261),fill=GREEN,width=13)
        x=683+i*12
        p.line((x,92,x+26,261),fill=GREEN,width=10)
    p.line((674,165,829,165),fill=RED,width=19)
    p.line((681,174,826,174),fill=RED,width=8)
    arrow(p,480,182)
    label(p,216,361,"10 个一",59)
    label(p,743,361,"1 个十",59)
    im.save(ASSETS/"bundle-ten.png")


def counter(p, x, y, tens, ones, *, cell=110):
    rounded(p,(x,y,x+2*cell,y+292))
    for j,n in enumerate((tens,ones)):
        cx=x+(j+0.5)*cell
        p.line((cx,y+28,cx,y+239),fill=INK,width=9)
        for i in range(n):
            yy=y+224-19*i
            hue=RED if n==10 and i==9 else GREEN
            p.ellipse((cx-32,yy-9,cx+32,yy+9),fill=hue)
        label(p,cx,y+262,"十" if j==0 else "个",39)
    p.line((x+cell,y+238,x+cell,y+285),fill=GREEN,width=5)


def counters(name, values):
    im,p=panel()
    for i,(tens,ones) in enumerate(values):
        x=47+i*326 if len(values)==3 else 151+i*425
        counter(p,x,25,tens,ones)
        if name=="exchange-ten":
            if i<2: arrow(p,x+270,156)
            else:
                label(p,x+55,369,1,66); label(p,x+165,369,0,66)
        if name=="read-position":
            label(p,x+110,369,1 if i==0 else 10,75)
    im.save(ASSETS/f"{name}.png")


def line(name, lo, hi, missing=None):
    im,p=panel()
    pts=[107+i*(744//(hi-lo)) for i in range(hi-lo+1)]
    p.line((56,199,888,199),fill=INK,width=12); arrow(p,886,199)
    for n,x in zip(range(lo,hi+1),pts):
        p.line((x,156,x,237),fill=RED if n==10 else INK,width=9)
        if n==missing:
            rounded(p,(x-47,264,x+47,361),RED)
        else:
            label(p,x,310,n,60 if hi-lo>7 else 93,RED if n==10 else INK)
    im.save(ASSETS/f"{name}.png")


def marker_row(name, target, shape="square"):
    im,p=panel()
    arrow(p,87,92)
    for i in range(10):
        x=85+i*87
        color=RED if i+1==target else GREEN
        if shape=="square":
            p.rounded_rectangle((x-30,190,x+30,250),radius=8,fill=color)
        else:
            p.polygon([(x,180),(x-32,251),(x+32,251)],fill=color)
    im.save(ASSETS/f"{name}.png")


def practice():
    im,p=panel()
    for i,k in enumerate((8,10,9)):
        x=30+i*309
        rounded(p,(x,79,x+277,335))
        marks(p,k,x+46,174,stride=46,radius=15,shape="triangle")
    im.save(ASSETS/"quiz-three-trays.png")
    im,p=panel()
    for x,n in [(270,7),(650,10)]:
        rounded(p,(x-158,52,x+158,304))
        marks(p,n,x-104,143,stride=52,radius=18,shape="square")
        label(p,x,355,n,68)
    im.save(ASSETS/"quiz-compare-ten.png")
    im,p=panel()
    rounded(p,(235,31,725,387))
    marks(p,10,312,162,stride=84,radius=24,shape="square")
    im.save(ASSETS/"quiz-packed-ten.png")
    for num,(tens,ones) in enumerate(((0,2),(0,1),(1,0)),1):
        im,p=panel(358,350)
        counter(p,25,24,tens,ones,cell=154)
        im.save(ASSETS/f"quiz-place-choice-{num}.png")
    for x in (1,2,3,7,8,9,10,"<",">","="):
        names={"<":"less",">":"greater","=":"equal"}
        im,p=panel(400,220)
        label(p,200,110,x,130)
        im.save(ASSETS/f"answer-{names.get(x,x)}.png")


if __name__=="__main__":
    group("nine-and-one",False)
    group("ten-together",True)
    group_for_market()
    compare()
    writing()
    rods()
    counters("exchange-ten",[(0,9),(0,10),(1,0)])
    counters("read-position",[(0,1),(1,0)])
    line("number-line-ten",0,10)
    line("quiz-missing-number",5,10,9)
    marker_row("tenth-in-row",10)
    marker_row("quiz-ordinal",8,"triangle")
    practice()
