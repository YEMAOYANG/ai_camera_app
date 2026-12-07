"""Original geometry for the four solids, shared by this lesson's diagrams."""
from pathlib import Path
import math

from PIL import Image, ImageDraw, ImageOps


ROOT = Path(__file__).parent
ASSETS = ROOT / 'assets'
PAPER = '#fff5db'
INK = '#22352e'
EDGE = '#d2b885'


def palette(rgb):
    return [tuple(round(c*scale + 255*(1-scale)) if scale <= 1 else round(c/scale) for c in rgb)
            for scale in (1.1, .78, 1.8)]


def prism(draw, x, y, width, depth, height, color, *, reverse=False):
    a = -1 if reverse else 1
    points = [(x-width//2,y),(x+width//2,y),(x+width//2,y+height),(x-width//2,y+height)]
    offset = (a*depth, -round(depth*.67))
    q = [(px+offset[0],py+offset[1]) for px,py in points]
    base, light, dark = palette(color)
    edge = [1,2] if a>0 else [0,3]
    face = [points[edge[0]],q[edge[0]],q[edge[1]],points[edge[1]]]
    draw.polygon((*points[:2],q[1],q[0]),fill=light,outline=INK,width=4)
    draw.polygon(face,fill=dark,outline=INK,width=4)
    draw.polygon(points,fill=base,outline=INK,width=4)


def cylinder(draw, x, y, radius, height, color, *, sideways=False):
    base, light, dark = palette(color)
    if not sideways:
        arc=max(11,radius//2)
        draw.rectangle((x-radius,y,x+radius,y+height),fill=base)
        draw.ellipse((x-radius,y+height-arc//2,x+radius,y+height+arc//2),fill=base,outline=INK,width=4)
        draw.rectangle((x-radius+3,y+height-arc//2-3,x+radius-3,y+height),fill=base)
        draw.line((x-radius,y,x-radius,y+height),fill=INK,width=4)
        draw.line((x+radius,y,x+radius,y+height),fill=INK,width=4)
        draw.ellipse((x-radius,y-arc//2,x+radius,y+arc//2),fill=light,outline=INK,width=4)
    else:
        a=x-height//2
        b=x+height//2
        arc=max(15,radius//2)
        draw.ellipse((a-arc,y-radius,a+arc,y+radius),fill=dark,outline=INK,width=4)
        draw.rectangle((a,y-radius,b,y+radius),fill=base)
        draw.line((a,y-radius,b,y-radius),fill=INK,width=4)
        draw.line((a,y+radius,b,y+radius),fill=INK,width=4)
        draw.ellipse((b-arc,y-radius,b+arc,y+radius),fill=light,outline=INK,width=4)


def sphere(draw, x, y, radius, color):
    draw.ellipse((x-radius,y-radius,x+radius,y+radius),fill=palette(color)[2],outline=INK,width=4)
    for i in range(radius-4, 1, -2):
        t=(radius-i)/radius
        shade=tuple(round(c+(255-c)*(.18+.64*t)) for c in color)
        px=x-round(radius*.29*t);py=y-round(radius*.34*t)
        draw.ellipse((px-i,py-i,px+i,py+i),fill=shade)


def asset(token):
    image=Image.new('RGBA',(220,180))
    d=ImageDraw.Draw(image)
    specs={
        'long-box':lambda:prism(d,102,78,131,34,55,(219,119,69)),
        'flat-box':lambda:prism(d,117,83,112,43,40,(88,166,175),reverse=True),
        'cube-olive':lambda:prism(d,92,64,72,33,72,(155,174,83)),
        'cube-red':lambda:prism(d,119,64,76,36,76,(192,85,112),reverse=True),
        'cylinder-up':lambda:cylinder(d,110,46,43,90,(120,171,184)),
        'cylinder-side':lambda:cylinder(d,107,92,38,113,(216,144,67),sideways=True),
        'sphere-peach':lambda:sphere(d,108,90,55,(216,109,63)),
        'sphere-jade':lambda:sphere(d,108,90,55,(66,151,125)),
    }
    specs[token]()
    return image.crop(image.getbbox())


ITEMS={key:asset(key) for key in ('long-box','flat-box','cube-olive','cube-red','cylinder-up','cylinder-side','sphere-peach','sphere-jade')}


def panel(width=640,height=350):
    im=Image.new('RGB',(width,height),PAPER)
    return im,ImageDraw.Draw(im)


def paste(image, token, x, y, limit):
    picture=ImageOps.contain(ITEMS[token],limit,Image.Resampling.LANCZOS)
    image.paste(picture,(x-picture.width//2,y-picture.height//2),picture)


def grid(tokens, columns, *, width=640, height=350):
    im,d=panel(width,height)
    row_count=math.ceil(len(tokens)/columns)
    cell_w,cell_h=width//columns,height//row_count
    for index,token in enumerate(tokens):
        a,b=(index%columns)*cell_w,(index//columns)*cell_h
        d.rounded_rectangle((a+8,b+8,a+cell_w-8,b+cell_h-8),radius=16,fill='#fffaf0',outline=EDGE,width=3)
        paste(im,token,a+cell_w//2,b+cell_h//2,(round(cell_w*.69),round(cell_h*.68)))
    return im


def outline_arrows():
    im,d=panel()
    for token,x in (('cylinder-up',110),('cylinder-side',320),('sphere-jade',530)):
        d.line((x-79,206,x+79,206),fill=INK,width=6)
        figure=ImageOps.contain(ITEMS[token],(146,146),Image.Resampling.LANCZOS)
        im.paste(figure,(x-figure.width//2,205-figure.height),figure)
    # For the horizontal cylinder, the axle is left-to-right. A roll is
    # across that axle, toward the viewer in this view.
    d.line((320,228,320,287),fill='#7c7444',width=9)
    d.polygon(((320,302),(307,280),(333,280)),fill='#7c7444')
    d.line((473,249,588,249),fill='#7c7444',width=9)
    d.polygon(((595,249),(578,237),(578,261)),fill='#7c7444')
    d.line((530,236,567,288),fill='#7c7444',width=8)
    d.polygon(((575,300),(555,289),(577,281)),fill='#7c7444')
    return im


def build_track():
    im,d=panel()
    d.line((69,266,568,266),fill=EDGE,width=7)
    paste(im,'long-box',220,220,(190,91))
    paste(im,'cube-red',206,154,(78,79))
    paste(im,'sphere-jade',434,219,(90,91))
    return im


def with_workshop(diagram):
    with Image.open(ASSETS/'workshop-context.png') as source:
        context=source.crop((0,66,640,284)).resize((640,164),Image.Resampling.LANCZOS)
    picture=Image.new('RGB',(640,164+diagram.height),PAPER)
    picture.paste(context,(0,0))
    picture.paste(diagram,((640-diagram.width)//2,164))
    return picture


def real_object(key):
    image=Image.new('RGBA',(240,180))
    d=ImageDraw.Draw(image)
    if key == 'shipping-box':
        prism(d,104,72,147,33,64,(196,142,79))
        d.polygon(((89,72),(113,72),(146,50),(122,50)),fill='#e9c58e')
        d.rectangle((89,73,113,126),fill='#e9c58e')
        d.line((42,105,89,105),fill='#aa7950',width=3)
        d.line((114,105,166,105),fill='#aa7950',width=3)
        d.rounded_rectangle((133,111,163,127),radius=3,fill='#f5e7bd',outline='#b78b60',width=2)
    elif key == 'gift-box':
        prism(d,110,55,83,38,83,(177,86,133))
        d.rectangle((99,56,120,135),fill='#f2c65e')
        d.rectangle((69,87,150,103),fill='#f2c65e')
        d.polygon(((98,55),(120,55),(158,30),(136,30)),fill='#f8d987')
        d.ellipse((101,24,134,45),outline='#f6ce68',width=6)
        d.ellipse((129,22,166,40),outline='#f6ce68',width=6)
    elif key == 'food-can':
        cylinder(d,118,47,49,92,(167,182,187))
        d.rounded_rectangle((72,73,164,123),radius=5,fill='#b64d49')
        d.line((74,126,162,126),fill='#f5d28d',width=5)
        d.ellipse((80,40,155,56),outline='#6d807f',width=4)
        d.ellipse((109,45,130,55),outline='#6d807f',width=3)
        d.ellipse((105,84,129,111),fill='#ffebbc')
    elif key == 'basketball':
        sphere(d,118,94,60,(219,130,58))
        d.arc((58,35,178,153),15,165,fill='#6c3e23',width=5)
        d.arc((69,35,169,153),196,342,fill='#6c3e23',width=5)
        d.arc((70,35,155,153),275,82,fill='#6c3e23',width=5)
        d.line((59,94,177,94),fill='#6c3e23',width=4)
    elif key == 'pingpong':
        sphere(d,118,94,40,(243,233,208))
        d.arc((80,55,156,131),193,339,fill='#b7ada3',width=2)
    else:
        raise ValueError(key)
    return image.crop(image.getbbox())


def paste_picture(canvas, art, x, y, limit):
    picture=ImageOps.contain(art,limit,Image.Resampling.LANCZOS)
    canvas.paste(picture,(x-picture.width//2,y-picture.height//2),picture)


def life_model_pairs():
    im,d=panel(640,332)
    rows=[('shipping-box','long-box'),('gift-box','cube-red'),
          ('food-can','cylinder-up'),('basketball','sphere-peach')]
    for i,(real,model) in enumerate(rows):
        x=80+i*160
        d.rounded_rectangle((x-74,9,x+74,319),radius=16,fill='#fffaf0',outline=EDGE,width=3)
        paste_picture(im,real_object(real),x,85,(134,127))
        d.line((x,155,x,181),fill='#766848',width=6)
        d.polygon(((x,192),(x-11,174),(x+11,174)),fill='#766848')
        paste(im,model,x,258,(117,96))
    return im


def size_transfer():
    im,d=panel(640,312)
    for i,key,limit in [(0,'basketball',(174,174)),(1,'pingpong',(74,74))]:
        x=163+314*i
        d.rounded_rectangle((28+i*314,15,300+i*314,245),radius=16,fill='#fffaf0',outline=EDGE,width=3)
        d.line((x-96,214,x+96,214),fill=EDGE,width=4)
        item=ImageOps.contain(real_object(key),limit,Image.Resampling.LANCZOS)
        im.paste(item,(x-item.width//2,212-item.height),item)
    paste(im,'sphere-jade',320,268,(75,75))
    d.line((164,255,264,267),fill='#766848',width=5)
    d.line((477,255,376,267),fill='#766848',width=5)
    d.polygon(((273,268),(258,259),(258,273)),fill='#766848')
    d.polygon(((367,268),(383,258),(383,273)),fill='#766848')
    return im


def main():
    image={
        'collection':with_workshop(grid(['long-box','cube-olive','cylinder-up','sphere-peach','cylinder-side','flat-box','sphere-jade','cube-red'],4,height=224)),
        'flat-models':grid(['long-box','cube-olive','flat-box','cube-red'],2),
        'rolling-models':outline_arrows(),
        'count-models':grid(['long-box','sphere-peach','cylinder-up','cube-red','cylinder-side','flat-box'],3),
        'build-models':with_workshop(build_track().crop((33,87,603,286))),
        'match-cover':grid(['cylinder-up','cylinder-side','sphere-jade'],3),
        'sort-cover':grid(['long-box','cube-olive','cylinder-up','sphere-peach'],4),
        'quiz-count':grid(['cube-red','sphere-peach','cylinder-up','flat-box','cylinder-side','sphere-jade','cube-olive'],4),
        'quiz-roll':grid(['cylinder-side','sphere-peach','cube-red'],3),
        'quiz-stack':build_track(),
        'life-model-pairs':life_model_pairs(),
        'size-transfer':size_transfer(),
    }
    image.update(ITEMS)
    for n in (1,2,3):
        im,d=panel(180,120)
        for i in range(n):d.ellipse((40+i*42,46,63+i*42,69),fill=INK)
        image[f'dots-{n}']=im
    for name,picture in image.items():picture.save(ASSETS/f'{name}.png')


if __name__=='__main__':
    main()
