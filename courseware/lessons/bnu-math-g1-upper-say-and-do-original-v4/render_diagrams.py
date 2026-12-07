"""Draw exact solid geometry, counts, contacts, and diagram placements."""
import argparse
from pathlib import Path

from PIL import Image, ImageDraw, ImageOps

BG = '#fbf4e3'
INK = '#315e59'
COLORS = {
    'cube': ('#f0ac65', '#ffc983', '#bd7444'),
    'cuboid': ('#886dad', '#bba7d4', '#6d508e'),
    'cylinder': ('#488872', '#8cb897', '#32665b'),
    'sphere': ('#e1764e', '#ffc382', '#b75036'),
}


def shape(draw, kind, x, base, w, h):
    front, light, dark = COLORS[kind.removesuffix('-side')]
    left, right, top = x - w // 2, x + w // 2, base - h
    if kind == 'sphere':
        draw.ellipse((left, top, right, base), fill=front, outline=dark, width=3)
        draw.ellipse((left+w*.19,top+h*.15,left+w*.45,top+h*.39),fill=light)
    elif kind == 'cylinder':
        cap = max(8, w // 4)
        draw.rectangle((left, top+cap//2, right, base-cap//2), fill=front)
        draw.ellipse((left,base-cap,right,base),fill=front)
        draw.arc((left,base-cap,right,base),0,180,fill=dark,width=3)
        draw.line((left,top+cap//2,left,base-cap//2),fill=dark,width=3)
        draw.line((right,top+cap//2,right,base-cap//2),fill=dark,width=3)
        draw.ellipse((left,top,right,top+cap),fill=light,outline=dark,width=3)
    elif kind == 'cylinder-side':
        cap = max(9,h//3)
        draw.rectangle((left+cap//2,top,right-cap//2,base),fill=front)
        draw.ellipse((left,top,left+cap,base),fill=front,outline=dark,width=3)
        draw.ellipse((right-cap,top,right,base),fill=light,outline=dark,width=3)
        draw.line((left+cap//2,top,right-cap//2,top),fill=dark,width=3)
        draw.line((left+cap//2,base,right-cap//2,base),fill=dark,width=3)
    else:
        dx,dy=min(w//5,34),min(h//4,24)
        if kind == 'cube':
            left = x - (h + dx) // 2
            right = left + h + dx
        draw.rectangle((left,top,right-dx,base),fill=front,outline=dark,width=3)
        draw.polygon(((left,top),(left+dx,top-dy),(right,top-dy),(right-dx,top)),fill=light,outline=dark)
        draw.polygon(((right-dx,top),(right,top-dy),(right,base-dy),(right-dx,base)),fill=dark)


def tableau(items, size=(1000,460), floor=386):
    im=Image.new('RGB',size,BG)
    draw=ImageDraw.Draw(im)
    draw.rounded_rectangle((24,floor,size[0]-24,floor+40),12,fill='#efd3a3',outline='#a76b3c',width=3)
    for name,x,y,w,h in items:
        shape(draw,name,x,y,w,h)
    return im


def arrow(draw,start,end,color=INK):
    x,y = end
    direction = 1 if x>start[0] else -1
    draw.line((*start,*end),fill=color,width=9)
    draw.polygon(((x,y),(x-20*direction,y-13),(x-20*direction,y+13)),fill=color)


def diagrams(dest):
    solids=[('cuboid',160,386,202,83),('cube',376,386,131,116),('cylinder',599,386,107,158),('sphere',820,386,117,117)]
    columns=[('cylinder',355,386,106,137),('cylinder',645,386,106,137)]
    roof=columns+[('cuboid',500,249,439,77)]
    gate=roof+[('cube',500,172,125,108),('sphere',500,386,89,89)]
    variants={
        'solids':solids,'columns':columns,'roof':roof,'gate':gate,
        'touch':[('cylinder',305,386,134,201),('cube',636,386,188,155),('sphere',829,386,106,106)],
        'touch-result':[('cylinder',500,386,133,167),('cube',500,219,116,106)],
        'roll':[('cylinder',245,386,103,153),('cylinder-side',550,386,152,102),('sphere',800,386,105,105)],
        'two-bases':[('cube',310,386,113,105),('cube',690,386,113,105)],
        'family-gate':[('cube',310,386,113,105),('cube',690,386,113,105),('cylinder',310,281,82,105),('cylinder',690,281,82,105),('cuboid',500,176,506,59),('sphere',354,117,70,70),('sphere',650,117,70,70)],
    }
    for key,parts in variants.items():
        im=tableau(parts)
        if key=='roll':
            d=ImageDraw.Draw(im)
            arrow(d,(498,245),(617,245))
            arrow(d,(788,233),(738,233))
            arrow(d,(812,233),(861,233))
        if key=='gate':
            d=ImageDraw.Draw(im)
            # Straight approach and exit through the same gap, seen from table height.
            d.line((500,267,500,302), fill=INK, width=7)
            d.line((500,393,500,412), fill=INK, width=8)
            d.polygon(((500,420),(485,405),(515,405)), fill=INK)
            # Width and height guides indicate the limits checked in narration.
            d.line((408,293,592,293), fill='#735536', width=4)
            for x in (408,592):
                d.line((x,285,x,302), fill='#735536', width=4)
            d.line((576,251,576,386), fill='#735536', width=4)
            for y in (251,386):
                d.line((569,y,583,y), fill='#735536', width=4)
        im.save(dest/f'{key}.png')
    for kind in COLORS:
        for name in ([kind,'cylinder-side'] if kind=='cylinder' else [kind]):
            w,h={'cube':(118,104),'cuboid':(152,77),'cylinder':(96,145),'sphere':(113,113),'cylinder-side':(146,97)}[name]
            im=tableau([(name,120,168,w,h)],(240,218),168)
            im.save(dest/f'object-{name}.png')
            im=Image.new('RGBA',(212,199))
            shape(ImageDraw.Draw(im),name,106,170,w,h)
            mask = im.getchannel('A')
            if mask.getbbox() is None:
                raise ValueError(f'Empty solid: {name}')
            im.crop(mask.getbbox()).save(dest/f'goods-{name}.png')
    Image.new('RGBA',(4,4)).save(dest/'hidden-stock-thumbnail.png')
    cube=('cube',515,386,190,140)
    for key, parts in {
        'q1-stem':[cube],
        'q1-a':[cube,('cylinder',280,386,92,133),('sphere',515,246,104,104)],
        'q1-b':[cube,('cylinder',515,246,88,128),('sphere',748,386,102,102)],
        'q1-c':[cube,('cylinder',471,246,59,101),('sphere',561,246,63,63)],
        'q2-stem':[],
        'q2-a':[('cylinder',500,386,151,231)],
        'q2-b':[('cuboid',500,386,319,105)],
        'q2-c':[('cube',500,386,252,222)],
        'q3-stem':[('sphere',500,386,175,175)],
        'q3-a':[('sphere',500,386,175,175)],
        'q3-b':[('cylinder-side',500,386,192,123),('sphere',768,386,101,101)],
        'q3-c':[('cube',500,386,155,141)],
        'q4-stem':[('sphere',500,386,128,128)],
        'q4-a':[('cylinder',300,386,110,85),('cylinder',700,386,110,85),('cuboid',500,301,535,68),('sphere',839,386,128,128)],
        'q4-b':[('cylinder',300,386,110,188),('cylinder',700,386,110,188),('cuboid',500,198,535,68),('sphere',839,386,128,128)],
        'q4-c':[('cylinder',435,386,110,188),('cylinder',545,386,110,188),('cuboid',490,198,327,68),('sphere',839,386,128,128)],
    }.items():
        im=tableau(parts)
        d=ImageDraw.Draw(im)
        if key=='q3-a':
            arrow(d,(414,244),(259,244));arrow(d,(586,244),(741,244))
        elif key in ('q3-b','q3-c'):
            arrow(d,(406,241),(250,241))
        im.save(dest/f'{key}.png')


def crops(boards, dest):
    room=Image.open(boards/'imagegen-workroom-first.png').convert('RGB')
    w,h=room.size
    for i,key in enumerate(('work-together','workshop','river')):
        bounds=(int(w*(i/3+.017)),int(h*.065),int(w*((i+1)/3-.017)),int(h*.94))
        artwork=ImageOps.fit(room.crop(bounds),(720,420),centering=(.5,.52))
        artwork.save(dest/f'{key}.png')
    source=Image.open(boards/'imagegen-sprites-first.png').convert('RGBA')
    w,h=source.size
    for i,key in enumerate(('robot','robot-roll','bench','boat','boat-fire','badge')):
        x,y=i%3,i//3
        tile=source.crop((round(w*x/3),round(h*y/2),round(w*(x+1)/3),round(h*(y+1)/2)))
        alpha=tile.getchannel('A').point(lambda c:max(0,min(255,round((c-42)*255/180))))
        tile.putalpha(alpha)
        tile=tile.crop(alpha.getbbox())
        tile.thumbnail((238,238))
        im=Image.new('RGBA',(256,256))
        im.alpha_composite(tile,((256-tile.width)//2,(256-tile.height)//2))
        im.save(dest/f'{key}.png')


def real_object_diagram(dest):
    """Draw household objects while preserving the geometry of their solids."""
    parts=[('cuboid',140,386,209,111),('cube',386,386,149,139),
           ('cylinder',618,386,127,188),('sphere',844,386,157,157)]
    image=tableau(parts)
    draw=ImageDraw.Draw(image)
    draw.line((55,294,206,294),fill='#6d508e',width=4)
    draw.line((129,250,157,272),fill='#6d508e',width=4)
    tones=['#588e73','#f3cb63','#d76543','#467aab','#f6cb65','#6c9a71','#b97c9b','#4379a9','#eb764e']
    for column in range(3):
        for row in range(3):
            left=305+column*46
            top=249+row*45
            draw.rounded_rectangle((left+2,top+2,left+40,top+39),5,
                                   fill=tones[row*3+column],outline='#604e45',width=2)
    draw.ellipse((562,205,674,226),outline='#32665b',width=4)
    draw.rounded_rectangle((606,208,630,218),3,fill='#598774',outline='#32665b',width=2)
    draw.rectangle((561,270,675,319),fill='#ead39a')
    draw.arc((561,304,675,326),0,180,fill='#b79b6e',width=4)
    draw.arc((769,230,920,384),15,165,fill='#99462f',width=4)
    draw.arc((806,232,884,383),86,267,fill='#99462f',width=4)
    image.save(dest/'everyday-solids.png')


def empty_bench_question(dest):
    """Reuse the approved workbench crop for the empty setup."""
    image=Image.new('RGB',(1000,460),BG)
    bench=Image.open(dest/'bench.png').convert('RGBA')
    bench=bench.crop(bench.getchannel('A').getbbox())
    bench = bench.resize((500, round(500 * bench.height / bench.width)), Image.Resampling.LANCZOS)
    image.paste(bench,((1000-bench.width)//2,389-bench.height),bench)
    image.save(dest/'q2-stem.png')


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('boards',type=Path)
    parser.add_argument('dest',type=Path)
    args=parser.parse_args()
    diagrams(args.dest)
    crops(args.boards,args.dest)
    real_object_diagram(args.dest)
    empty_bench_question(args.dest)


if __name__=='__main__':
    main()
