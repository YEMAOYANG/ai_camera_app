"""Draw exact lesson shapes, edge joins and counting arrangements."""
from pathlib import Path
from PIL import Image, ImageDraw
import math

ROOT = Path(__file__).resolve().parent
PAPER = '#fff5de'
INK = '#28564b'
COLORS = ['#d79b43', '#4b8c7c', '#d7734b', '#8ca45b', '#609db0']


def canvas():
    image = Image.new('RGB', (760, 420), PAPER)
    return image, ImageDraw.Draw(image)


def shape(draw, kind, x, y, size=100, fill=COLORS[0], rotate=False):
    if kind == 'circle':
        draw.ellipse((x-size/2, y-size/2, x+size/2, y+size/2), fill=fill, outline=INK, width=4)
        return
    points = {
        'square': [(-.5,-.5),(.5,-.5),(.5,.5),(-.5,.5)],
        'rectangle': [(-.65,-.35),(.65,-.35),(.65,.35),(-.65,.35)],
        'triangle': [(-.55,.45),(0,-.55),(.55,.45)],
        'parallelogram': [(-.65,.35),(-.35,-.35),(.65,-.35),(.35,.35)]
    }[kind]
    if rotate:
        angle=math.pi/5
        points=[(a*math.cos(angle)-b*math.sin(angle), a*math.sin(angle)+b*math.cos(angle)) for a,b in points]
    points=[(round(x+a*size),round(y+b*size)) for a,b in points]
    draw.polygon(points, fill=fill)
    draw.line(points+[points[0]],fill=INK,width=4,joint='curve')


def shape_row():
    im,d=canvas()
    for index,kind in enumerate(('rectangle','square','triangle','circle','parallelogram')):
        shape(d,kind,80+index*150,210,95,COLORS[index])
    return im


def squares():
    im,d=canvas()
    for i in range(4):
        d.rectangle((40+i*70,96,110+i*70,166),fill=COLORS[i],outline=INK,width=3)
        x=480+(i%2)*70; y=105+(i//2)*70
        d.rectangle((x,y,x+70,y+70),fill=COLORS[i],outline=INK,width=3)
    d.rectangle((40,96,320,166),outline='#a44530',width=7)
    d.rectangle((480,105,620,245),outline='#a44530',width=7)
    return im


def triangle_joins():
    im,d=canvas()
    # Congruent right triangles, legs 120 and 80, joined at equal edges.
    left=[(70,100),(190,180),(70,180)]
    other=[(70,100),(190,100),(190,180)]
    d.polygon(left,fill=COLORS[1],outline=INK,width=3)
    d.polygon(other,fill=COLORS[0],outline=INK,width=3)
    d.line((70,100,190,180),fill='#a44530',width=6)
    d.polygon([(420,180),(540,180),(420,100)],fill=COLORS[1],outline=INK,width=3)
    d.polygon([(540,180),(540,260),(420,180)],fill=COLORS[0],outline=INK,width=3)
    d.line((420,180,540,180),fill='#a44530',width=6)
    # Equal short legs together make another parallelogram.
    d.polygon([(190,310),(310,390),(190,390)],fill=COLORS[1],outline=INK,width=3)
    d.polygon([(190,310),(190,390),(70,310)],fill=COLORS[0],outline=INK,width=3)
    d.line((190,310,190,390),fill='#a44530',width=6)
    return im


def count_picture():
    im,d=canvas()
    # Sailboat: three triangles and one parallelogram, with no overlapping pieces.
    for points in [[(120,80),(120,170),(50,170)],[(135,90),(210,170),(135,170)],[(245,95),(295,155),(245,155)]]:
        d.polygon(points,fill=COLORS[0],outline=INK,width=3)
    shape(d,'parallelogram',150,230,130,COLORS[1])
    # Tower: one rectangle, one square, one triangle, one circle.
    shape(d,'rectangle',550,290,100,COLORS[2])
    shape(d,'square',550,210,65,COLORS[1])
    shape(d,'triangle',550,125,85,COLORS[0])
    shape(d,'circle',550,45,38,COLORS[3])
    return im


def missing_circles():
    im,d=canvas()
    for i in range(5):
        x=80+i*145
        d.rounded_rectangle((x-50,55,x+50,210),12,outline=INK,width=3)
        for y in (103,163):
            d.ellipse((x-18,y-18,x+18,y+18),outline=INK,width=3)
    for i in range(6):
        shape(d,'circle',95+i*108,315,44,COLORS[0])
    return im


def single(kind, rotate=False):
    im,d=canvas()
    shape(d,kind,380,210,220,COLORS[1],rotate)
    return im



def parallelogram_joins():
    image, draw = canvas()
    # Each piece has horizontal edge 120 and sloping vector (40, -80).
    for points, color in [
        ([(70,250),(110,170),(230,170),(190,250)], COLORS[1]),
        ([(190,250),(230,170),(350,170),(310,250)], COLORS[0]),
        ([(470,290),(510,210),(630,210),(590,290)], COLORS[1]),
        ([(510,210),(550,130),(670,130),(630,210)], COLORS[0]),
    ]:
        draw.polygon(points, fill=color, outline=INK, width=3)
    draw.line((190,250,230,170), fill='#a44530', width=6)
    draw.line((510,210,630,210), fill='#a44530', width=6)
    return image


def isosceles_joins():
    image, draw = canvas()
    # Two equal right triangles share a leg of length 140.
    draw.polygon([(380,90),(240,230),(380,230)], fill=COLORS[1], outline=INK, width=4)
    draw.polygon([(380,90),(380,230),(520,230)], fill=COLORS[0], outline=INK, width=4)
    draw.line((380,90,380,230), fill='#a44530', width=6)
    return image


def group(kinds):
    image, draw = canvas()
    spacing = min(180, 620 / max(1, len(kinds)))
    for index, kind in enumerate(kinds):
        shape(draw, kind, 380+(index-(len(kinds)-1)/2)*spacing, 210, 110, COLORS[index%5], index==1)
    return image


def grid(rows, columns, offset=False):
    image, draw = canvas()
    size=90
    for row in range(rows):
        for column in range(columns):
            x=380-columns*size/2+column*size
            if offset and row==0 and column==columns-1:
                x+=size
            y=210-rows*size/2+row*size
            draw.rectangle((x,y,x+size,y+size), fill=COLORS[(row+column)%5], outline=INK, width=4)
    return image


def quiz_join_triangles(valid=True, touching=False):
    """Return congruent 220-by-160 right triangles for every quiz option."""
    if touching:
        return ([(160,80),(380,240),(160,240)],
                [(380,240),(600,240),(600,400)])
    first=[(270,130),(490,290),(270,290)]
    if valid:
        second=[(270,130),(490,130),(490,290)]
    else:
        second=[(270,130),(270,290),(50,130)]
    return first, second


def quiz_join(valid=True, touching=False):
    image, draw = canvas()
    first, second=quiz_join_triangles(valid, touching)
    draw.polygon(first, fill=COLORS[1], outline=INK, width=4)
    draw.polygon(second, fill=COLORS[0], outline=INK, width=4)
    return image


def edges_and_corners():
    image=shape_row()
    draw=ImageDraw.Draw(image)
    # Two adjacent boundary edges meet exactly at each marked vertex.
    draw.line([(328,253),(380,158),(432,253)], fill='#a44530', width=5)
    draw.line([(182,162),(278,162),(278,258)], fill='#a44530', width=5)
    for x,y in ((380,158),(278,162)):
        draw.ellipse((x-6,y-6,x+6,y+6), fill='#a44530')
    return image


def many_shapes(kinds):
    image, draw = canvas()
    for index, kind in enumerate(kinds):
        shape(draw, kind, 105+(index%5)*135, 110+(index//5)*150, 80, COLORS[index%5])
    return image


def quiz_need():
    image, draw=canvas()
    for x in (130,380,630):
        for dx,dy in ((-40,0),(40,0),(0,65)):
            shape(draw,'triangle',x+dx,95+dy,55,COLORS[1])
    for i in range(4):
        shape(draw,'triangle',175+i*135,320,65,COLORS[0])
    return image


def tokens_and_faces(assets):
    for kind in ('rectangle','square','triangle','circle','parallelogram'):
        for turned in (False,True):
            image=Image.new('RGB',(260,260),PAPER)
            shape(ImageDraw.Draw(image),kind,130,130,160,COLORS[2 if turned else 1],turned)
            name='token-'+kind+('-turned' if turned else '')+'.png'
            image.save(assets/name)
    image,draw=canvas()
    pairs=[('square-block','square'),('rectangle-box','rectangle'),
           ('triangle-prism','triangle'),('round-tin','circle'),
           ('parallelogram-card','parallelogram')]
    for index,(key,kind) in enumerate(pairs):
        asset=Image.open(assets/(key+'.png')).convert('RGBA')
        asset.thumbnail((148,150))
        image.paste(asset,(index*152+(152-asset.width)//2,30),asset)
        shape(draw,kind,index*152+76,285,90,COLORS[index])
    image.save(assets/'faces-to-shapes.png')


def quiz_materials():
    image, draw=canvas()
    for i in range(6):
        shape(draw,'square',110+(i%3)*250,110+(i//3)*200,80,COLORS[i%5])
    return image


def quiz_triangle_materials():
    image,draw=canvas()
    draw.polygon([(100,110),(320,270),(100,270)],fill=COLORS[1],outline=INK,width=4)
    draw.polygon([(430,110),(650,270),(430,270)],fill=COLORS[0],outline=INK,width=4)
    return image


def generate():
    assets=ROOT/'assets'
    assets.mkdir(exist_ok=True)
    pictures={'edges-and-corners':edges_and_corners(),'shape-row':shape_row(),'square-rearrange':squares(),'triangle-joins':triangle_joins(),
              'count-picture':count_picture(),'missing-circles':missing_circles(),
              'parallelogram-joins':parallelogram_joins(),'isosceles-joins':isosceles_joins(),
              'quiz-group-a':group(['triangle','rectangle']),
              'quiz-group-b':group(['circle','square']),
              'quiz-group-c':group(['rectangle','square','parallelogram']),
              'quiz-grid-a':grid(2,3),'quiz-grid-b':grid(2,3,True),'quiz-grid-c':grid(3,2),
              'quiz-join-a':quiz_join(False,True),'quiz-join-b':quiz_join(),'quiz-join-c':quiz_join(False),
              'quiz-count':many_shapes(['circle']*4+['triangle']*2+['square']*3),
              'quiz-count-a':many_shapes(['circle']*4+['square']*3),
              'quiz-count-b':many_shapes(['triangle']*2+['square']*3),
              'quiz-count-c':many_shapes(['circle']*4+['triangle']*2),
              'quiz-need':quiz_need(),'quiz-six-squares':quiz_materials(),'quiz-two-triangles':quiz_triangle_materials(),
              'quiz-five':many_shapes(['triangle']*5),'quiz-four':many_shapes(['triangle']*4),'quiz-nine':many_shapes(['triangle']*9)}
    for kind in ('rectangle','square','triangle','circle','parallelogram'):
        pictures[kind]=single(kind)
        pictures[kind+'-turned']=single(kind,True)
    for key,picture in pictures.items():
        picture.save(assets/(key+'.png'),optimize=True)
    tokens_and_faces(assets)
    return pictures


if __name__ == '__main__':
    generate()
