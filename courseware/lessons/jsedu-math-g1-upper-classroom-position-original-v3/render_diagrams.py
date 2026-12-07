"""Render original desk grids, sight directions and answer diagrams."""
import argparse
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

INK, PAPER, PLANK, BOARD = '#245e56', '#fcf2dd', '#edc690', '#39756b'
TINTS = {'tree':'#3d795b', 'boat':'#567ca4', 'moon':'#ad7947',
         'cup':'#976a91', 'bag':'#b06057', 'grass':'#45815d',
         'rabbit':'#64819a', 'flag':'#d26444', 'small-drum':'#cd8551',
         'large-drum':'#6c7aab', 'bird':'#d9a547'}


def arrow(d, start, stop, width=9, color=INK):
    dx,dy=stop[0]-start[0],stop[1]-start[1]
    n=(dx**2+dy**2)**.5
    ux,uy=dx/n,dy/n
    wing=width*1.14
    d.line((*start,*stop),fill=color,width=width)
    x,y=stop
    d.polygon(((x,y),(x-ux*width*2-uy*wing,y-uy*width*2+ux*wing),
               (x-ux*width*2+uy*wing,y-uy*width*2-ux*wing)),fill=color)


def icon(d, key, x, y, size):
    r=size/2; c=TINTS[key]
    if key in ('tree','grass'):
        d.line((x,y-1,x,y+r),fill='#6e5140',width=max(3,round(r*.25)))
        for i,j in [(-.4,-.10),(.02,-.55),(.42,-.05)]:
            d.ellipse((x+(i-.38)*r,y+(j-.39)*r,x+(i+.38)*r,y+(j+.39)*r),fill=c)
    elif key=='boat':
        d.polygon(((x-r,y),(x+r,y),(x+r*.61,y+r*.58),(x-r*.62,y+r*.58)),fill=c)
        d.polygon(((x,y-r),(x+r*.7,y-r*.14),(x,y-r*.14)),fill='#b88057')
    elif key=='moon':
        d.ellipse((x-r,y-r,x+r,y+r),fill=c)
        d.ellipse((x-r*.1,y-r*1.05,x+r*1.07,y+r*.28),fill=PLANK)
    elif key=='cup':
        d.rounded_rectangle((x-r*.64,y-r*.7,x+r*.47,y+r*.65),r*.22,fill=c)
        d.arc((x+r*.25,y-r*.45,x+r*.95,y+r*.37),-90,90,fill=c,width=max(4,round(r*.3)))
    elif key=='bag':
        d.rounded_rectangle((x-r*.8,y-r*.55,x+r*.8,y+r*.7),r*.22,fill=c)
        d.arc((x-r*.38,y-r*.92,x+r*.38,y-r*.24),180,360,fill=c,width=max(4,int(r*.22)))
        d.line((x-r*.56,y+r*.13,x+r*.56,y+r*.13),width=max(3,int(r*.12)),fill=PAPER)
    elif key=='flag':
        d.line((x-r*.57,y-r*.85,x-r*.57,y+r),fill=INK,width=max(4,int(r*.21)))
        d.polygon(((x-r*.48,y-r*.78),(x+r*.88,y-r*.43),(x-r*.48,y-r*.06)),fill=c)
    elif key.endswith('drum'):
        ratio=.65 if key.startswith('small') else 1
        d.rounded_rectangle((x-r*ratio,y-r*.58,x+r*ratio,y+r*.65),r*.23,fill=c)
        d.ellipse((x-r*ratio,y-r*.75,x+r*ratio,y-r*.27),fill=PAPER,outline=c,width=max(3,int(r*.13)))
    else:
        d.ellipse((x-r*.66,y-r*.49,x+r*.64,y+r*.82),fill=c)
        if key=='rabbit':
            d.ellipse((x-r*.47,y-r,x-r*.14,y-r*.24),fill=c)
            d.ellipse((x+r*.13,y-r,x+r*.46,y-r*.24),fill=c)
        else:
            d.polygon(((x+r*.4,y-r*.37),(x+r,y-r*.20),(x+r*.42,y+.9*r)),fill=c)


def draw_desks(dest, name, cols, rows, badges, *, anchor=None, direction=None,
               route=(), mystery=(), size=(1000,460)):
    im=Image.new('RGB',size,PAPER); d=ImageDraw.Draw(im)
    w,h=size
    if name=='picnic':
        icon(d,'tree',w*.5,37,64)
    else:
        d.rounded_rectangle((w*.32,9,w*.68,49),8,fill=BOARD)
        d.line((w*.35,44,w*.65,44),fill='#b7d0a9',width=3)
    left,right=(w*.5,w*.5) if cols==1 else (w*.11,w*.89)
    top,bottom=(h*.47,h*.47) if rows==1 else (h*.235,h*.84)
    sx=(right-left)/max(cols-1,1);sy=(bottom-top)/max(rows-1,1)
    wd=min(w*.14,sx*.73,145) if cols>1 else w*.14; ht=min(h*.15,sy*.78,68) if rows>1 else h*.15
    def center(c,r):return left+c*sx,top+r*sy
    active=set(p for p,_ in route)
    if direction is not None and not route:
        pa,pb=direction
        arrow(d,pa,pb,width=10)
    for y in range(rows):
        for x in range(cols):
            c,r=center(x,y)
            if (x,y)==anchor:
                d.rounded_rectangle((c-wd*.61,r-ht*.73,c+wd*.61,r+ht*.76),12,outline=INK,width=6)
            muted=bool(route and (x,y) not in active)
            d.rounded_rectangle((c-wd/2,r-ht/2,c+wd/2,r+ht/2),8,fill='#efdfc1' if muted else PLANK,outline='#bdb197' if muted else '#956941',width=3)
            key=badges.get((x,y))
            if key:icon(d,key,c+wd*.23 if route else c,r,ht*.74)
            if (x,y) in mystery:
                d.ellipse((c-ht*.15,r-ht*.15,c+ht*.15,r+ht*.15),outline=INK,width=3)
    if direction is not None and route:
        pa,pb=direction
        arrow(d,pa,pb,width=16)
    font=ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial Bold.ttf',max(24,round(ht*.94)))
    for i,((x,y),_) in enumerate(route,1):
        c,r=center(x,y)
        d.text((c-wd*.22 if (x,y) in badges else c,r),str(i),anchor='mm',font=font,fill=INK)
    im.save(dest/f'{name}.png')


def render(dest):
    ref={(1,1):'tree',(0,1):'boat',(2,1):'moon',(1,0):'cup',(1,2):'bag'}
    draw_desks(dest,'orientation',3,3,ref,anchor=(1,1), direction=((61,393),(61,69)))
    draw_desks(dest,'reference',3,3,ref,anchor=(1,1))
    draw_desks(dest,'reciprocal-tree',3,2,ref,anchor=(1,1),direction=((440,422),(240,422)))
    draw_desks(dest,'reciprocal-boat',3,2,ref,anchor=(0,1),direction=((240,422),(440,422)))
    draw_desks(dest,'search',3,3,{k:v for k,v in ref.items() if k not in ((0,1),(2,1))},anchor=(1,1),mystery=((0,1),(2,1)))
    focus={(1,3):'tree'}
    for key,start,end,path,offset in [
        ('forward',(342,65),(342,283),[(1,0),(1,1),(1,2),(1,3)],(.8,0)),
        ('rearward',(342,419),(342,279),[(1,5),(1,4),(1,3)],(.8,0)),
        ('left-to-right',(68,247),(296,247),[(0,3),(1,3)],(0,1.0)),
        ('right-to-left',(931,247),(282,247),[(x,3) for x in range(5,0,-1)],(0,1.0))]:
        draw_desks(dest,key,6,6,focus,anchor=(1,3),direction=(start,end),route=[(p,offset) for p in path])
    draw_desks(dest,'queue-after',1,4,{(0,0):'tree',(0,1):'bird',(0,2):'moon'},direction=((437,364),(437,80)))
    draw_desks(dest,'queue',1,4,{(0,0):'bird',(0,1):'tree',(0,2):'moon'},direction=((437,364),(437,80)))
    draw_desks(dest,'picnic',2,3,{(0,0):'rabbit',(0,1):'bird',(1,1):'boat',(1,2):'bag'})
    draw_desks(dest,'drums',3,1,{(0,0):'small-drum',(1,0):'large-drum'},anchor=(0,0))
    draw_desks(dest,'stop',3,2,{(1,1):'cup'},anchor=(1,1))
    draw_desks(dest,'ordinal-quiz',7,1,{},direction=((925,365),(72,365)))
    for n,(x,y) in enumerate([(0,1),(2,1),(0,0)],1):
        draw_desks(dest,f'flag-variant-{n}',3,2,{(1,1):'cup',(x,y):'flag'},anchor=(1,1))
    for n,(x,y) in enumerate([(5,0),(4,0),(2,0)],1):
        draw_desks(dest,f'ordinal-{n}',7,1,{},anchor=(x,y),direction=((925,365),(72,365)))
    for name,vector in [('left',(-1,0)),('middle',(0,-1)),('right',(1,0))]:
        im=Image.new('RGB',(280,220),PAPER); d=ImageDraw.Draw(im)
        x,y=vector;arrow(d,(140,110),(140+77*x,110+77*y),width=19)
        im.save(dest/f'direction-{name}.png')
    for key in TINTS:
        im=Image.new('RGBA',(134,134));d=ImageDraw.Draw(im)
        d.rounded_rectangle((4,4,130,130),19,fill=PLANK)
        icon(d,key,67,67,106)
        im.save(dest/f'icon-{key}.png')


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('assets',type=Path)
    args=parser.parse_args()
    args.assets.mkdir(parents=True,exist_ok=True)
    render(args.assets)
