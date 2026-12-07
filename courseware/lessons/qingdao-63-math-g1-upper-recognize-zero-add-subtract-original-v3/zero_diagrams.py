"""Draw exact-value mathematical models and arrange an original fruit cutout."""
from pathlib import Path
from math import atan2, cos, hypot, pi, sin

from PIL import Image, ImageDraw, ImageFont

ASSETS = Path(__file__).with_name("assets")
CREAM, INK, GREEN, RUST, WHITE = "#fff7e4", "#173c37", "#267967", "#ae402b", "#fffdf6"
FONT_PATH = "/System/Library/Fonts/Supplemental/Arial Bold.ttf"


def panel(width=960, height=432):
    image = Image.new("RGB", (width, height), CREAM)
    return image, ImageDraw.Draw(image)


def word(pen, x, y, text, size=68, color=INK):
    pen.text((x, y), str(text), font=ImageFont.truetype(FONT_PATH, size),
             anchor="mm", fill=color)


def arrow(pen, tail, end, color=INK, width=9):
    x, y = end
    angle = atan2(y - tail[1], x - tail[0])
    wings = [(x + 28 * cos(angle + a), y + 28 * sin(angle + a))
             for a in (2.55, -2.55)]
    pen.line((tail, end), fill=color, width=width)
    pen.polygon([end, *wings], fill=color)


def box(pen, left, top, right, bottom, color=GREEN):
    pen.rounded_rectangle((left, top, right, bottom), radius=15,
                          outline=color, fill=WHITE, width=8)


def marks(pen, xs, y, color=GREEN, *, square=False, radius=24, cross=False):
    for x in xs:
        bounds = (x-radius, y-radius, x+radius, y+radius)
        if square:
            pen.rounded_rectangle(bounds, radius=7, fill=color)
        else:
            pen.ellipse(bounds, fill=color)
        if cross:
            pen.line((x-radius-6, y+radius+8, x+radius+6, y-radius-8), fill=WHITE, width=17)
            pen.line((x-radius-6, y+radius+8, x+radius+6, y-radius-8), fill=RUST, width=8)


def save(image, key):
    image.save(ASSETS / f"{key}.png")


def emptying():
    image, pen = panel()
    fruit = Image.open(ASSETS / "orchard-fruit.png").convert("RGBA")
    fruit.thumbnail((53, 71), Image.Resampling.LANCZOS)
    for stage, count in enumerate((3, 2, 1, 0)):
        left = 22 + stage*237
        box(pen, left, 55, left+191, 204)
        positions = [left+45+i*51 for i in range(count)]
        for x in positions:
            image.paste(fruit, (x-fruit.width//2, 128-fruit.height//2), fruit)
        marks(pen, positions, 253, radius=13)
        word(pen, left+95, 342, count, size=78, color=RUST if count==0 else INK)
        if stage < 3:
            arrow(pen, (left+200, 131), (left+230, 131), width=6)
    save(image, "emptying")


def ruler():
    image, pen = panel()
    box(pen, 78, 156, 884, 327)
    for n in range(10):
        x = 121 + n*79
        color = RUST if n==0 else INK
        pen.line((x, 156, x, 211), fill=color, width=9)
        word(pen, x, 265, n, size=62, color=color)
    pen.line((121, 109, 437, 109), fill=GREEN, width=22)
    for x in (121, 437):
        pen.line((x, 95, x, 156), fill=RUST if x==121 else GREEN, width=8)
    save(image, "ruler")


def curve(pen, points, color, width):
    left, right = [], []
    for i, (x, y) in enumerate(points):
        start = points[max(0, i-1)]
        end = points[min(len(points)-1, i+1)]
        dx, dy = end[0]-start[0], end[1]-start[1]
        scale = width / (2*hypot(dx,dy))
        left.append((x-dy*scale, y+dx*scale))
        right.append((x+dy*scale, y-dx*scale))
    pen.polygon(left+right[::-1], fill=color)


def writing():
    image, pen = panel()
    # A slanted ellipse, starting above the centre, skewed right at its top.
    def path(cx):
        return [(cx + 43*cos(t) - 25*sin(t), 210 + 116*sin(t))
                for t in [-pi/2-i*pi/120 for i in range(241)]]
    for cx in (148, 448, 748):
        left = cx-66
        box(pen, left, 71, left+263, 354)
        for x,y in ((left+132, 71),(left, 212)):
            if x == left:
                for dash in range(0,263,20):
                    pen.line((left+dash,y,left+min(dash+10,263),y),fill="#a9b2a3",width=3)
            else:
                for dash in range(0,283,20):
                    pen.line((x,71+dash,x,71+min(dash+10,283)),fill="#a9b2a3",width=3)
        points=path(cx)
        curve(pen,points,"#b9c7bd",8)
        if cx==148:
            marks(pen,[int(points[0][0])],int(points[0][1]),RUST,radius=15)
        elif cx==448:
            curve(pen,points[:124],RUST,16)
            arrow(pen, points[51], points[61], RUST, 10)
        else:
            curve(pen,points,RUST,16)
            arrow(pen, points[166], points[177], RUST, 10)
    save(image,"zero-stroke")


def states(key, first, removed, left, *, square=False):
    image, pen = panel()
    for x in (35, 346, 657):
        box(pen, x, 72, x+268, 239)
    for start, count in ((52,first),(363,removed),(674,left)):
        marks(pen, [start+29+42*i for i in range(count)], 152, square=square,
              color=GREEN, radius=16, cross=start==363)
    for x in (310,621):
        arrow(pen,(x,151),(x+29,151),width=5)
    word(pen,480,328,f"{first} − {removed} = {left}",82)
    save(image,key)


def zero_moves():
    image, pen = panel()
    for y,count,mode in ((83,6,"add-end"), (215,2,"add-start"), (347,4,"subtract")):
        box(pen,44,y-39,360,y+39)
        box(pen,420,y-39,506,y+39,RUST)
        main=[76+47*i for i in range(count)]
        marks(pen,main,y,radius=16,square=True)
        word(pen,390,y,"−" if mode=="subtract" else "+",48)
        word(pen,462,y,0,44,RUST)
        text={"add-end":"6 + 0 = 6","add-start":"0 + 2 = 2","subtract":"4 − 0 = 4"}[mode]
        if mode=="add-start":
            # Left stencil is empty, and the same two counters are in the right stencil.
            box(pen,44,y-39,360,y+39)
            word(pen,208,y,0,44,RUST)
            box(pen,420,y-39,506,y+39,GREEN)
            marks(pen,[444,482],y,radius=13,square=True)
        word(pen,733,y,text,56)
    save(image,"zero-moves")


def both_zero():
    image, pen = panel()
    for y, sign, color in ((111, "+", GREEN), (302, "−", RUST)):
        box(pen, 53, y-53, 196, y+53, color)
        box(pen, 284, y-53, 427, y+53, color)
        box(pen, 515, y-53, 658, y+53, color)
        word(pen, 240, y, sign, 62)
        word(pen, 470, y, "=", 62)
        word(pen, 800, y, f"0 {sign} 0 = 0", 59)
    save(image,"both-zero")


def pair_of_removals():
    image,pen=panel()
    for y,total,gone,left,color in ((100,6,2,4,GREEN),(286,4,4,0,RUST)):
        box(pen,35,y-53,413,y+61,color)
        xs=[70+55*i for i in range(total)]
        marks(pen,xs[:gone],y,color,radius=16,cross=True)
        marks(pen,xs[gone:],y,color,radius=16)
        word(pen,696,y if total==6 else 264,f"{total} − {gone} = {left}",65)
    box(pen,536,326,858,406)
    word(pen,697,365,"4 > 0",56)
    arrow(pen,(209,170),(209,218),width=9)
    save(image,"two-removals")


def life():
    image,pen=panel()
    for x in (28,337,646):
        box(pen,x,42,x+286,388)
    # Numerical display, scaled instrument, and offset used as an identifier.
    box(pen,58,97,282,287)
    word(pen,169,187,0,136,RUST)
    pen.line((401,216,503,216),fill=INK,width=7)
    pen.line((454,97,454,303),fill=GREEN,width=11)
    pen.line((454,216,454,303),fill=RUST,width=12)
    marks(pen,[454],309,RUST,radius=19)
    for y in (119,164,268):
        pen.line((454,y,488,y),fill=INK,width=6)
    word(pen,552,110,"°C",40)
    word(pen,542,218,0,57,RUST)
    box(pen,672,134,906,249)
    for x in (695,884):
        marks(pen,[x],151,GREEN,radius=6)
        marks(pen,[x],230,GREEN,radius=6)
    word(pen,789,184,"204",69)
    save(image,"life-zero")


def quiz():
    image,pen=panel()
    for x,n in ((31,2),(343,1),(655,0)):
        box(pen,x,88,x+274,332)
        marks(pen,[x+96+i*74 for i in range(n)],200,RUST,square=True)
    save(image,"quiz-third-frame")
    image,pen=panel()
    pen.line((80,212,884,212),fill=INK,width=11)
    for i in range(6):
        x=113+i*145
        pen.line((x,165,x,235),fill=INK,width=8)
        if i:
            word(pen,x,300,i,55)
        else:
            box(pen,x-40,255,x+40,344,RUST)
    pen.line((113,108,548,108),fill=GREEN,width=20)
    pen.line((113,100,113,162),fill=RUST,width=10)
    save(image,"quiz-ruler-start")
    image,pen=panel()
    for x in (35,355,675):
        box(pen,x,70,x+249,332)
    marks(pen,[91,157,223],195,radius=22,square=True)
    marks(pen,[411,477,543],195,radius=22,square=True,cross=True)
    word(pen,799,195,"?",110)
    save(image,"quiz-remove-three")
    image,pen=panel()
    box(pen,60,97,350,329)
    box(pen,467,97,904,329)
    word(pen,409,207,"+",93)
    marks(pen,[549,647,745,843],216,RUST,radius=34)
    save(image,"quiz-empty-plus-four")
    image,pen=panel()
    word(pen,235,191,"3 − 3",80)
    word(pen,735,191,"2 + 0",80)
    box(pen,432,133,533,242)
    save(image,"quiz-compare")
    for n in range(10):
        image,pen=panel(150,260)
        word(pen,130,73,n,96)
        save(image,f"number-{n}")
    for key,symbol in (("less","<"),("more",">"),("equal","=")):
        image,pen=panel(150,260)
        word(pen,130,73,symbol,96)
        save(image,key)


if __name__ == "__main__":
    emptying()
    ruler()
    writing()
    states("remove-all",5,5,0)
    zero_moves()
    both_zero()
    pair_of_removals()
    life()
    quiz()
