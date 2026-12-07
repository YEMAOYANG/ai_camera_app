"""Draw deterministic counting and number-line diagrams for the two-period lesson."""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ASSETS = Path(__file__).with_name("assets")
INK, PAPER, CREAM, GREEN, BLUE, GOLD, ORANGE = (
    "#173f3a", "#fffdfa", "#fff5df", "#28745a", "#24648a", "#b45b14", "#a13e28"
)
LATIN = "/System/Library/Fonts/Supplemental/Arial Bold.ttf"
HAN = "/System/Library/Fonts/STHeiti Medium.ttc"


def label(draw, where, value, size=60, color=INK):
    value = str(value)
    path = HAN if any("一" <= c <= "鿿" for c in value) else LATIN
    draw.text(where, value, font=ImageFont.truetype(path, size), anchor="mm", fill=color)


def panel(name, paint, wide=(960, 424)):
    image = Image.new("RGB", wide, CREAM)
    paint(ImageDraw.Draw(image))
    image.save(ASSETS / f"{name}.png")


def frame(draw, bounds):
    draw.rounded_rectangle(bounds, radius=24, fill=PAPER, outline=INK, width=6)


def flower(draw, x, y, color, radius):
    spread = radius * 5 // 9
    for dx, dy in [(0, -spread), (spread, 0), (0, spread), (-spread, 0)]:
        draw.ellipse((x+dx-spread, y+dy-spread, x+dx+spread, y+dy+spread), fill=color)
    draw.ellipse((x-spread//3, y-spread//3, x+spread//3, y+spread//3), fill=PAPER)


def ticket(draw, x, y, color, radius):
    draw.rounded_rectangle((x-radius,y-radius*2//3,x+radius,y+radius*2//3), radius=7, fill=color)
    draw.ellipse((x-4,y-4,x+4,y+4), fill=PAPER)


def ribbon(draw, x, y, color, radius):
    # A tied ribbon has two broad loops and two forked ends.
    draw.polygon([(x,y),(x-radius,y-radius//2),(x-radius,y+radius//2),
                  (x,y),(x+radius,y-radius//2),(x+radius,y+radius//2)],fill=color)
    draw.polygon([(x-5,y),(x-19,y+radius),(x-3,y+radius//2),(x+4,y+7)],fill=color)
    draw.polygon([(x+5,y),(x+19,y+radius),(x+3,y+radius//2),(x-4,y+7)],fill=color)
    draw.ellipse((x-6,y-6,x+6,y+6),fill=INK)


def stamp(draw, x, y, color, radius):
    draw.rounded_rectangle((x-radius,y+radius//3,x+radius,y+radius),radius=5,fill=color)
    draw.ellipse((x-radius//2,y-radius,x+radius//2,y+radius//2),fill=color)
    draw.line((x-radius+4,y+radius//2,x+radius-4,y+radius//2),fill=PAPER,width=3)


def circle(draw, x, y, color, radius):
    draw.ellipse((x-radius,y-radius,x+radius,y+radius), fill=color)


def cross(draw, x, y, radius, fill):
    for direction in (-1,1):
        ends=(x-radius,y-direction*radius,x+radius,y+direction*radius)
        draw.line(ends,fill=PAPER,width=16)
        draw.line(ends,fill=fill,width=9)


def group(draw, x, y, quantities, mark, columns=3, step=66, radius=21):
    count = 0
    for quantity,color in quantities:
        for _ in range(quantity):
            mark(draw,x+(count%columns)*step,y+(count//columns)*step,color,radius)
            count += 1


ADD_GROUPS = [(3,BLUE),(2,GOLD),(4,GREEN)]


def sequence(draw, history, mark=flower):
    for i, row in enumerate(history):
        left=20+316*i
        frame(draw,(left,44,left+288,372))
        label(draw,(left+144,94),("原来","先","再")[i],47)
        group(draw,left+65,163,row,mark,step=79,radius=23)


def arrival(draw):
    sequence(draw,[ADD_GROUPS[:i] for i in range(1,4)])


def demonstrate_add(draw):
    for x, batches, eq in [(30,ADD_GROUPS[:2],"3 + 2 = 5"),(512,ADD_GROUPS,"5 + 4 = 9")]:
        frame(draw,(x,38,x+415,380))
        group(draw,x+60,103,batches,flower,columns=5,step=69,radius=23)
        if len(batches)==3:
            draw.rounded_rectangle((x+24,67,x+369,139),radius=15,outline=INK,width=6)
        label(draw,(x+206,320),eq,60)
    label(draw,(481,204),"→",54)


def remove_scene(draw):
    for i, cut in enumerate((0,3,5)):
        left=20+316*i
        frame(draw,(left,43,left+285,374))
        label(draw,(left+142,96),("原来","先","再")[i],47)
        for j in range(8):
            x=left+60+j%3*81
            y=162+j//3*78
            circle(draw,x,y,BLUE,24)
            if j<cut:
                cross(draw,x,y,27,ORANGE if j<3 else GOLD)


def remaining(draw):
    for x, count, cut, eq in [(35,8,3,"8 − 3 = 5"),(514,5,2,"5 − 2 = 3")]:
        frame(draw,(x,39,x+411,384))
        for j in range(count):
            xx=x+68+j%4*91
            yy=117+j//4*91
            circle(draw,xx,yy,BLUE,26)
            if j<cut:
                cross(draw,xx,yy,31,ORANGE)
        label(draw,(x+202,325),eq,62)
    label(draw,(480,202),"→",56)


def path(draw, start, increments, *, show=True, formula=None, title=None):
    x0=75
    dx=81
    y=275
    draw.line((x0,y,x0+10*dx+19,y),fill=INK,width=8)
    draw.polygon([(x0+10*dx+35,y),(x0+10*dx+13,y-12),(x0+10*dx+13,y+12)],fill=INK)
    for i in range(11):
        x=x0+i*dx
        draw.line((x,y-13,x,y+16),fill=INK,width=7)
        label(draw,(x,327),i,40)
    if title:
        label(draw,(480,55),title,50)
    current=start
    for i,jump in enumerate(increments):
        following=current+jump
        x=x0+current*dx; end=x0+following*dx; sign=1 if jump>0 else -1
        motion_color=[BLUE,GREEN,ORANGE][i]
        draw.line((x,y-19,x,y-100,end,y-100,end,y-27),fill=motion_color,width=10,joint="curve")
        draw.polygon([(end,y-16),(end-17,y-40),(end+17,y-40)],fill=motion_color)
        mid=(x+end)//2
        label(draw,(mid,y-154),f"{'+' if jump>0 else '−'}{abs(jump)}" if show else abs(jump),48,motion_color)
        current=following
    if formula:
        label(draw,(480,66),formula,62)


def zero(draw):
    for y,batches,eq in [(33,[(4,BLUE),(3,GREEN),(0,GOLD)],"4 + 3 + 0 = 7"),(218,[(6,BLUE),(0,GOLD),(3,ORANGE)],"6 − 0 − 3 = 3")]:
        for i,(quantity,color) in enumerate(batches):
            x=25+i*187
            frame(draw,(x,y,x+161,y+155))
            group(draw,x+36,y+49,[(quantity,color)],circle,step=44,radius=16)
        label(draw,(755,y+77),eq,49)


def take_home(draw):
    sequence(draw,[[(2,BLUE)],[(2,BLUE),(3,GOLD)],[(2,BLUE),(3,GOLD),(2,GREEN)]],ticket)
    for x, equation in ((164, "2"), (480, "2 + 3 = 5"), (796, "5 + 2 = 7")):
        label(draw, (x, 397), equation, 40)


def quiz_groups(draw, data, mark=circle, shade_empty=False):
    for i,(amount,color) in enumerate(data):
        left=22+i*311
        frame(draw,(left,48,left+292,369))
        group(draw,left+58,141,[(amount,color)],mark,step=83,radius=25)
        if amount==0 and shade_empty:
            draw.rounded_rectangle((left+38,105,left+250,289),radius=18,outline=GOLD,width=6)


def crossed_tickets(draw, count, first, second, mark=ticket):
    for i, crossed in enumerate((0,first,first+second)):
        left=20+315*i
        frame(draw,(left,53,left+289,375))
        for j in range(count):
            x=left+65+j%3*77
            y=115+j//3*92
            mark(draw,x,y,BLUE,22)
            if j<crossed:
                cross(draw,x,y,24,ORANGE if j<first else GOLD)


def untraced_jumps(draw):
    path(draw, 8, [], show=False)
    x = 75 + 8 * 81
    draw.rounded_rectangle((x-29,286,x+29,362),radius=11,outline=BLUE,width=7)
    circle(draw,x,242,BLUE,15)
    for index,(left,step) in enumerate(((275,1),(570,2))):
        frame(draw,(left,55,left+167,154))
        draw.line((left+34,105,left+85,105),fill=(BLUE,GREEN)[index],width=11)
        draw.polygon([(left+24,105),(left+47,89),(left+47,121)],fill=(BLUE,GREEN)[index])
        label(draw,(left+127,105),step,52)


def choices(draw, v):
    frame(draw,(15,15,365,169))
    label(draw,(190,92),v,86 if len(v)<=2 else 49)


def main():
    ASSETS.mkdir(exist_ok=True)
    for k,fill in {
        "three-arrivals":arrival,
        "add-first":demonstrate_add,
        "two-departures":remove_scene,
        "subtract-first":remaining,
        "jump-right":lambda d:path(d,0,[2,4,1],formula="2 + 4 + 1 = 7"),
        "jump-left":lambda d:path(d,9,[-2,-4],formula="9 − 2 − 4 = 3"),
        "zero-change":zero,
        "at-home":take_home,
        "quiz-beads-total":lambda d:quiz_groups(d,[(2,GREEN),(4,BLUE),(3,GOLD)]),
        "quiz-tickets-first":lambda d:crossed_tickets(d,7,1,3),
        "quiz-steps-end":untraced_jumps,
        "quiz-ribbons-expression":lambda d:quiz_groups(d,[(5,BLUE),(1,ORANGE),(0,GREEN)],ribbon,True),
        "quiz-stamp-second":lambda d:crossed_tickets(d,9,2,1,stamp),
    }.items():
        panel(k,fill)
    for digit in (3,4,5,6,7,8,9):
        panel(f"answer-{digit}",lambda d,v=str(digit):choices(d,v),(380,184))
    for k,eq in {
        "formula-531":"5 + 3 + 1", "formula-510":"5 + 1 + 0",
        "formula-501-sub":"5 − 0 − 1", "formula-91":"9 − 1",
        "formula-81":"8 − 1", "formula-71":"7 − 1",
    }.items():
        panel(k,lambda d,v=eq:choices(d,v),(380,184))


if __name__ == "__main__":
    main()
