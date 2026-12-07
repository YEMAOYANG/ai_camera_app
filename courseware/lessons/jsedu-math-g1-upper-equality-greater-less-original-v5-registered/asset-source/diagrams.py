"""Draw the exact quantities, positions and strokes for this lesson."""
from pathlib import Path
from PIL import Image, ImageDraw

ASSETS = Path(__file__).resolve().parent.parent / "assets"
INK = "#183938"
BLUE = "#2b727c"
ORANGE = "#b64d30"
PAPER = "#fff4da"

def canvas():
    image = Image.new("RGB", (540, 294), PAPER)
    return image, ImageDraw.Draw(image)

def save(image, name):
    image.save(ASSETS / f"{name}.png", optimize=True)

def symbol(draw, mark, x, y, scale=1, color=INK, progress=2):
    x0, x1 = x - 30 * scale, x + 30 * scale
    if mark == "=":
        paths = [[(x0, y - 12 * scale), (x1, y - 12 * scale)],
                 [(x0, y + 12 * scale), (x1, y + 12 * scale)]]
    else:
        start, tip = (x0, x1) if mark == ">" else (x1, x0)
        paths = [[(start, y - 30 * scale), (tip, y)],
                 [(tip, y), (start, y + 30 * scale)]]
    for path in paths[:progress]:
        draw.line(path, fill=color, width=max(3, round(7 * scale)), joint="curve")

def number(draw, value, x, y, scale=1):
    # Seven-segment classroom numerals, restricted to this lesson's 0–5.
    segments = ((-1,-2,1,-2),(1,-2,1,0),(1,0,1,2),(-1,2,1,2),
                (-1,0,-1,2),(-1,-2,-1,0),(-1,0,1,0))
    unit = 11 * scale
    for i in ((0,1,2,3,4,5),(1,2),(0,1,6,4,3),(0,1,6,2,3),(5,6,1,2),(0,5,6,2,3))[value]:
        a,b,c,d = segments[i]
        draw.line((x+a*unit,y+b*unit,x+c*unit,y+d*unit), fill=INK, width=max(2,round(5*scale)))

def pair(name, left, right, mark=None, *, links=True, numbers=False):
    image, draw = canvas()
    for idx in range(min(left, right)):
        y = 37 + 47 * idx
        if links:
            draw.line((143,y,396,y), fill="#657c73", width=5)
    for x, count, color in ((122,left,BLUE),(418,right,ORANGE)):
        draw.rounded_rectangle((x-43,8,x+43,263), radius=15, outline=INK, width=4)
        for idx in range(count):
            y = 37 + 47 * idx
            draw.ellipse((x-16,y-16,x+16,y+16), fill=color)
    if numbers:
        number(draw, left, 224, 231)
        number(draw, right, 320, 231)
        symbol(draw, mark, 270, 231, .55)
    save(image, name)

def counter(draw, count, x, y, color):
    for i in range(count):
        xx = x + 31 * i
        draw.ellipse((xx-11,y-11,xx+11,y+11), fill=color)

for a,b in ((3,3),(5,2),(2,5),(4,4),(3,1),(1,3),(0,2),(2,2),(4,2)):
    pair(f"pair-{a}-{b}",a,b)
    mark = "=" if a==b else ">" if a>b else "<"
    pair(f"rel-{a}-{b}",a,b,mark,numbers=True)
for value in range(6):
    image, draw = canvas()
    draw.rounded_rectangle((80,68,460,218), radius=19, outline=INK, width=5)
    counter(draw,value, 145,143,BLUE)
    save(image, f"quantity-{value}")
    image, draw = canvas()
    number(draw, value, 270,147,3.2)
    save(image, f"digit-{value}")

for key,mark in (("eq","="),("gt",">"),("lt","<")):
    image, draw = canvas()
    symbol(draw,mark,270,147,2.6)
    save(image,key)
    for step in (1,2):
        image, draw = canvas()
        bounding = (140,31,400,263)
        draw.rectangle(bounding, outline=INK, width=4)
        draw.line((270,31,270,263), fill="#8a9d88", width=3)
        draw.line((140,147,400,147), fill="#8a9d88", width=3)
        symbol(draw,mark,207,147,1.55,progress=step)
        save(image,f"write-{key}-{step}")

for start,end in ((2,2),(2,5),(3,5),(3,3),(4,5)):
    image, draw = canvas()
    for i in range(5):
        x = 54+94*i
        draw.rounded_rectangle((x,112,x+66,182), radius=9, outline=INK, width=4)
        if i < end:
            color = BLUE if i < start else ORANGE
            draw.ellipse((x+17,129,x+49,161), fill=color)
    save(image,f"five-{start}-{end}")

for name, hidden in (("axis",None),("axis-gap",3)):
    image,draw=canvas()
    draw.line((58,122,481,122), fill=INK, width=5)
    draw.polygon(((495,122),(475,111),(475,133)),fill=INK)
    for i in range(6):
        x=64+78*i
        draw.line((x,107,x,137),fill=INK,width=5)
        if i==hidden:
            draw.rectangle((x-25,152,x+25,207),outline=ORANGE,width=4)
        else:
            number(draw,i,x,179,.76)
    save(image,name)

for name,refs in (("links-two",(3,3)),("links-three",(3,3,3))):
    image,draw=canvas()
    for i,n in enumerate(refs):
        y=56+89*i
        counter(draw,n,177,y,(ORANGE,BLUE,"#54825e")[i])
    for x in (177,208,239):
        draw.line((x,72,x,129),fill=INK,width=4)
        if len(refs)==3:
            draw.line((x,161,x,218),fill=INK,width=4)
    save(image,name)

for name,length in (("ribbon-long",5),("ribbon-short",4)):
    image,draw=canvas()
    for x in range(50,490,76):
        draw.line((x,62,x,214),fill="#8a9d88",width=3)
    for y in (62,138,214):
        draw.line((50,y,430,y),fill="#8a9d88",width=3)
    draw.line((50,138,50+76*length,138),fill=ORANGE if length==5 else BLUE,width=13)
    save(image,name)

for name,rank in (("race-1",1),("race-2",2),("race-3",3),("race-4",4)):
    image,draw=canvas()
    draw.line((50,147,492,147),fill=INK,width=5)
    draw.polygon(((500,147),(478,135),(478,159)),fill=INK)
    for position,car in enumerate((2,4,1,3),1):
        x=57+108*(position-1)
        draw.rounded_rectangle((x,77,x+68,134),radius=9,outline=INK,width=4,
                               fill="#f4b368" if rank==position else None)
        number(draw,car,x+34,105,.67)
    save(image,name)

for position in (2,3,4):
    image, draw = canvas()
    draw.line((476,175,66,175), fill=INK, width=5)
    draw.polygon(((48,175),(70,164),(70,186)),fill=INK)
    for slot, label in enumerate((3,1,4,2,5),1):
        x = 40+96*(slot-1)
        draw.rounded_rectangle((x,91,x+65,152), radius=10, outline=INK, width=4,
                               fill="#f4b368" if slot==position else None)
        number(draw,label,x+33,121,.72)
    save(image,f"quiz-race-{position}")

# The original five blue pieces and two orange pieces move together by group.
image, draw = canvas()
for idx in range(2):
    y = 37 + 47 * idx
    draw.line((143,y,396,y), fill="#657c73", width=5)
for x,count,paint in ((122,2,ORANGE),(418,5,BLUE)):
    draw.rounded_rectangle((x-43,8,x+43,263), radius=15, outline=INK, width=4)
    for idx in range(count):
        y = 37+47*idx
        draw.ellipse((x-16,y-16,x+16,y+16),fill=paint)
number(draw,2,224,231)
number(draw,5,320,231)
symbol(draw,"<",270,231,.55)
save(image,"reverse-colors")

image,draw=canvas()
for x in range(50,491,76):
    draw.line((x,49,x,201),fill="#8a9d88",width=3)
for y in (49,125,201):
    draw.line((50,y,430,y),fill="#8a9d88",width=3)
draw.line(((50,201),(202,201),(202,125),(354,125)),fill=ORANGE,width=13,joint="curve")
save(image,"ribbon-long")

image, draw = canvas()
draw.line((58,90,481,90),fill=INK,width=5)
draw.polygon(((495,90),(475,79),(475,101)),fill=INK)
for i in range(6):
    x=64+78*i
    draw.line((x,75,x,105),fill=INK,width=4)
    if i==3:
        draw.rounded_rectangle((x-26,113,x+26,167),radius=11,fill="#ffd7a0")
    number(draw,i,x,140,.76)
number(draw,3,177,228,1.0)
symbol(draw,"=",270,228,.64)
draw.rounded_rectangle((325,198,386,258),radius=9,outline=INK,width=3)
save(image,"axis-equal")

def quiz_dot_rows(name, left, right, style):
    image, draw = canvas()
    # A comparison board arranged in two rows. The first group is on the left
    # of each card in the lesson; here the counting groups have a new layout.
    for count, y, color in ((left,89,BLUE),(right,205,ORANGE)):
        draw.rounded_rectangle((49,y-36,491,y+36),radius=29,fill="#fff9eb",outline=INK,width=5)
        for i in range(count):
            x = 104 + 83*i
            if style == "parcel":
                draw.rounded_rectangle((x-20,y-17,x+20,y+17),radius=8,fill=color)
            else:
                draw.polygon(((x,y-22),(x+22,y),(x,y+22),(x-22,y)),fill=color)
    for i in range(min(left,right)):
        x=104+83*i
        draw.line((x,128,x,166),fill="#64776c",width=5)
    save(image,name)

quiz_dot_rows("quiz-parcels-2-2",2,2,"parcel")
quiz_dot_rows("quiz-diamonds-2-4",2,4,"diamond")
