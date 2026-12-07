"""Render original counted parts, shown arithmetic and number-line steps."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ASSETS = Path(__file__).resolve().parent.parent / "assets"
PAPER = "#fff4da"
INK = "#183938"
BLUE = "#2b727c"
ORANGE = "#b64d30"
FAINT = "#92aba0"
FONT_PATH = "/System/Library/Fonts/Supplemental/Arial Bold.ttf"

def image():
    panel = Image.new("RGB", (540, 294), PAPER)
    return panel, ImageDraw.Draw(panel)

def label(draw, text, x, y, size=50, fill=INK):
    draw.text((x,y), str(text), anchor="mm", fill=fill,
              font=ImageFont.truetype(FONT_PATH,size))

def save(panel,name):
    panel.save(ASSETS/f"{name}.png",optimize=True)

def square(draw,x,y,ink):
    draw.rounded_rectangle((x-17,y-17,x+17,y+17),radius=7,fill=ink)

def dotcard(n):
    panel,draw=image()
    draw.rounded_rectangle((103,77,437,217),radius=23,fill="#fff8e6",outline=INK,width=6)
    for i in range(n):
        x=143+56*i
        draw.ellipse((x-15,132,x+15,162), fill=BLUE)
    save(panel,f"dots-{n}")

for count in range(1,6):
    dotcard(count)

FRUIT=Image.open(ASSETS/"single-fruit.png").convert("RGBA")
FRUIT.thumbnail((64,57))

def fruit_board(name, here, added, complete=False):
    panel,draw=image()
    slots=[(88+92*i,114) for i in range(5)]
    draw.rounded_rectangle((39,63,501,166),radius=16,fill="#eddbab",outline=INK,width=5)
    for i,(x,y) in enumerate(slots):
        draw.ellipse((x-35,y-34,x+35,y+34), fill="#fff8e6",outline=FAINT,width=3)
        if i<here or complete and i<here+added:
            panel.paste(FRUIT,(x-FRUIT.width//2,y-FRUIT.height//2),FRUIT)
            if complete:
                label(draw,i+1,x,197,25,BLUE if i<here else ORANGE)
    if not complete and added:
        for i in range(added):
            x=175+85*i
            panel.paste(FRUIT,(x,219),FRUIT)
    save(panel,name)
fruit_board("fruit-start",2,1)
fruit_board("fruit-total",2,1,True)

def sums(name,a,b,highlight=None,show_total=True):
    panel,draw=image()
    for start,count,paint in ((102,a,BLUE),(302,b,ORANGE)):
        for i in range(count):
            square(draw,start+43*i,69,paint)
    if highlight:
        x0,x1=highlight
        draw.rounded_rectangle((x0,147,x1,247),radius=17,fill="#ffdc9b",outline="#a56530",width=5)
    for x,v in zip((69,149,229,309,389),(a,"+",b,"=",a+b if show_total else "?")):
        label(draw,v,x,194,51,BLUE if x==69 else ORANGE if x==229 else INK)
    save(panel,name)

for name,x in (("sum-start",(34,103)),("sum-plus",(113,183)),("sum-add",(194,264)),("sum-equals",(275,343)),("sum-total",(352,427))):
    sums(name,2,1,x)
sums("sum-complete",2,1)
sums("sum-with-four",4,1)
sums("sum-with-two",3,2)
sums("sum-with-one-from-four",4,1)
sums("sum-example-2-and-2",2,2,show_total=False)

def line(name,start,steps):
    panel,draw=image()
    origin=48
    y=168
    gap=86
    draw.line((origin,y,491,y),fill=INK,width=6)
    draw.polygon(((512,y),(486,y-14),(486,y+14)),fill=INK)
    for n in range(6):
        x=origin+gap*n
        draw.line((x,y-18,x,y+14),fill=INK,width=5)
        if name == "line-two-one" and n == start:
            font = ImageFont.truetype(FONT_PATH, 85)
            draw.text((x, 223), str(n), anchor="mm", fill=BLUE, font=font,
                      stroke_width=3, stroke_fill=BLUE)
        else:
            label(draw,n,x,224,56,BLUE if n==start else INK)
    draw.ellipse((origin+gap*start-10,y-10,origin+gap*start+10,y+10),fill=BLUE)
    for i in range(steps):
        left=origin+gap*(start+i)
        right=left+gap
        curve=[]
        for segment in range(25):
            t=segment/24
            curve.append((round(left+gap*t),round(y-62*4*t*(1-t))))
        draw.line(curve,fill=ORANGE,width=7,joint="curve")
        draw.polygon(((right,y),(right-19,y-9),(right-7,y-22)),fill=ORANGE)
        if not name.startswith("quiz-"):
            label(draw,i+1,(left+right)//2,y-87,27,ORANGE)
    save(panel,name)

for key,a,b in (("line-two-one",2,1),("line-two-three",2,3),("line-one-three",1,3),("line-four-one",4,1),
                ("quiz-hop-one-four",1,4),("quiz-hop-two-three-false",1,3),("quiz-hop-one-two-false",1,2)):
    line(key,a,b)

def grouping(name, split):
    panel,draw=image()
    points=[(77+95*i,134) for i in range(5)]
    for i,(x,y) in enumerate(points):
        draw.ellipse((x-23,y-23,x+23,y+23),fill=(BLUE,ORANGE,ORANGE,BLUE,ORANGE)[i])
    for row,(indexes,outline) in enumerate(split):
        bounds=[points[k][0] for k in indexes]
        line_y=72 if row==0 and name=="group-by-color" else 196
        dot_y=106 if line_y==72 else 162
        draw.line((min(bounds)-26,line_y,max(bounds)+26,line_y),fill=outline,width=6)
        for index in indexes:
            x=points[index][0]
            draw.line((x,dot_y,x,line_y),fill=outline,width=4)
    save(panel,name)
grouping("group-mat", [([0,1,2,3],BLUE),([4],ORANGE)])
grouping("group-by-color", [([0,3],BLUE),([1,2,4],ORANGE)])

def number_card(value):
    panel,draw=image();label(draw,value,270,145,122);save(panel,f"number-{value}")
for n in range(1,6):number_card(n)

def quiz_transfer(name, a, b):
    panel,draw=image()
    for row,count,paint in ((80,a,BLUE),(216,b,ORANGE)):
        draw.rounded_rectangle((46,row-38,494,row+38),radius=19,fill="#fff9e7",outline=INK,width=5)
        for i in range(count):
            x=109+90*i
            draw.polygon(((x,row-22),(x+22,row),(x,row+22),(x-22,row)),fill=paint)
    save(panel,name)
quiz_transfer("quiz-first-second",3,1)
quiz_transfer("quiz-two-single",1,1)
for mark,key in (("+","plus"),("=","equal"),(">","higher")):
    panel,draw=image();label(draw,mark,270,145,142);save(panel,f"symbol-{key}")

def formula(name, first, second, total=True):
    panel, draw = image()
    text = f"{first} + {second}" + (f" = {first + second}" if total else "")
    label(draw, text, 270, 145, 76)
    save(panel,name)
for a,b in ((3,1),(1,1),(2,2),(1,4)):
    formula(f"quiz-formula-{a}-{b}",a,b)

panel,draw=image()
for x in (117,269):
    square(draw,x-29,76,BLUE if x<200 else ORANGE)
    square(draw,x+29,76,BLUE if x<200 else ORANGE)
for x,v in ((117,2),(269,2),(345,"="),(417,4)):
    label(draw,v,x,193,63)
draw.rounded_rectangle((158,152,227,222),radius=13,outline=INK,width=5)
save(panel,"quiz-add-symbol")


def pictured_story(name, token, first, second):
    panel, draw = image()
    obj=Image.open(ASSETS/token).convert("RGBA")
    obj = obj.crop(obj.getbbox())
    obj.thumbnail((51,54))
    for count, x0, x1, color in ((first,29,269,BLUE),(second,290,511,ORANGE)):
        draw.rounded_rectangle((x0,36,x1,169),radius=21,outline=color,width=5)
        dx=(x1-x0)/(count+1)
        for i in range(count):
            x=round(x0+dx*(i+1))
            panel.paste(obj,(x-obj.width//2,99-obj.height//2),obj)
    label(draw,f"{first} + {second} = {first+second}",270,224,61)
    save(panel,name)

pictured_story("story-fruit", "single-fruit.png",3,2)
pictured_story("story-building", "story-cube.png",4,1)

def part_marks(name, left, right):
    panel,draw=image()
    positions=(81,173,265,357,449)
    values=(3,"+",1,"=",4)
    for position,value in zip(positions,values):
        label(draw,value,position,140,57)
    for i in (left,right):
        x=positions[i]
        draw.rounded_rectangle((x-37,87,x+37,192), radius=12,outline=ORANGE,width=7)
    save(panel,name)
part_marks("quiz-parts-0",0,2)
part_marks("quiz-parts-1",0,4)
part_marks("quiz-parts-2",2,4)
