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
    for x in (320,530):
        d.line((x-57,249,x+58,249),fill='#7c7444',width=9)
        d.polygon(((x+65,249),(x+48,237),(x+48,261)),fill='#7c7444')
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
    }
    image.update(ITEMS)
    for n in (1,2,3):
        im,d=panel(180,120)
        for i in range(n):d.ellipse((40+i*42,46,63+i*42,69),fill=INK)
        image[f'dots-{n}']=im
    for name,picture in image.items():picture.save(ASSETS/f'{name}.png')


if __name__=='__main__':
    main()
