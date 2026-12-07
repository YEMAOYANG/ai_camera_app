"""Build exact quantities and real prop compositions for the two-period lesson."""
import argparse
import math
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, ImageOps

ROOT = Path(__file__).resolve().parent
ART = ROOT / 'art-source'
ASSETS = ROOT / 'assets'
PALE, DARK, BLUE, RED, GREEN = '#fbf0d7', '#233f34', '#3d6885', '#b35430', '#3d7955'
CANVAS = (640, 410)


def paper():
    return Image.new('RGB', CANVAS, PALE)


def save(key, image):
    image.save(ASSETS / (key+'.png'), optimize=True)


def text(draw, point, label, size=76, color=DARK):
    font = ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial Bold.ttf',size)
    draw.text(point,label,fill=color,font=font,anchor='mm')


def positions(amount, center=320, distance=96):
    return [round(center+(i-(amount-1)/2)*distance) for i in range(amount)]


def disk(draw, x, y, color, size=31):
    draw.ellipse((x-size,y-size,x+size,y+size),fill=color)


def slash(draw, x, y):
    draw.line((x-29,y-37,x+29,y+37),fill=RED,width=12)


def card(draw, box, fill='#e7d8ba'):
    draw.rounded_rectangle(box,radius=25,fill=fill)


def equation(key, value, total=None, removed=0):
    im=paper()
    dr=ImageDraw.Draw(im)
    if total is not None:
        for i,x in enumerate(positions(total)):
            disk(dr,x,118,BLUE)
            if i>=total-removed:
                slash(dr,x,118)
    text(dr,(320,260 if total is not None else 204),value,103)
    save(key,im)


def counter_row(key, total, removed):
    im=paper()
    dr=ImageDraw.Draw(im)
    for i,x in enumerate(positions(total)):
        disk(dr,x,205,BLUE,42)
        if i>=total-removed:
            slash(dr,x,205)
    save(key,im)


def arrow(draw, x1, y, x2, fill=DARK):
    sign=1 if x2>x1 else -1
    draw.line((x1,y,x2,y),fill=fill,width=7)
    draw.polygon([(x2,y),(x2-sign*18,y-13),(x2-sign*18,y+13)],fill=fill)


def branch_arrow(draw, start, end):
    x, y = end
    angle = math.atan2(y-start[1], x-start[0])
    back = (x-19*math.cos(angle), y-19*math.sin(angle))
    spread = (-12*math.sin(angle), 12*math.cos(angle))
    draw.line((*start,*end),fill=DARK,width=7)
    draw.polygon([end,(back[0]+spread[0],back[1]+spread[1]),
                  (back[0]-spread[0],back[1]-spread[1])],fill=DARK)


def assets_math():
    counter_row('model-five-before',5,0)
    counter_row('model-five-cross-two',5,2)
    equation('equation-five-two','5 − 2 = 3',5,2)
    im=paper();dr=ImageDraw.Draw(im)
    for i,x in enumerate(positions(5),start=1):
        disk(dr,x,235,BLUE,37)
        if i in (4,5):
            slash(dr,x,235)
        text(dr,(x,328),str(i),53)
    arrow(dr,520,139,423,RED)
    save('back-from-five-two',im)
    im=paper();dr=ImageDraw.Draw(im)
    dr.line((320,122,180,266),fill=DARK,width=8)
    dr.line((320,122,460,266),fill=DARK,width=8)
    for x,y,v,ink in [(320,102,'5',BLUE),(180,283,'2',RED),(460,283,'3',GREEN)]:
        disk(dr,x,y,ink,52);text(dr,(x,y),v,63,PALE)
    save('split-five-two-three',im)
    counter_row('quiz-1-stem',4,3)
    for n,v in zip('abc',('4−1=3','4−3=1','3−1=2')):
        equation('quiz-1-'+n,v)
    im=paper();dr=ImageDraw.Draw(im)
    for x in positions(4):disk(dr,x,110,BLUE,34)
    card(dr,(215,212,573,345),'#9f8eae')
    disk(dr,162,280,BLUE,37)
    text(dr,(320,373),'4 − 1 = 3',63)
    save('visible-hidden-four-one',im)
    im=paper();dr=ImageDraw.Draw(im)
    text(dr,(320,105),'4 − 1 = 3',90)
    for i,x in enumerate(positions(4)):
        disk(dr,x,265,BLUE,38)
        if i == 3:
            slash(dr,x,265)
    save('reverse-draw-four-one',im)
    im=paper();dr=ImageDraw.Draw(im)
    for x in (138,329,413,497):
        disk(dr,x,110,BLUE,34)
    dr.line((242,74,242,147),fill=DARK,width=8)
    text(dr,(320,220),'1 + 3 = 4',64)
    text(dr,(320,296),'4 − 1 = 3',64)
    text(dr,(320,372),'4 − 3 = 1',64)
    save('related-equation-four-one-three',im)

    im=paper();dr=ImageDraw.Draw(im)
    for x in positions(5):disk(dr,x,112,BLUE,33)
    for x in positions(3,178,65):disk(dr,x,282,BLUE,25)
    card(dr,(330,223,573,346),'#9f8eae')
    save('quiz-4-stem',im)
    for k,num in zip('abc',[1,2,3]):
        im=paper();dr=ImageDraw.Draw(im)
        for x in positions(num):disk(dr,x,200,BLUE,38)
        save('quiz-4-'+k,im)
    def paired(key, top, bottom, strike=0):
        im=paper();dr=ImageDraw.Draw(im)
        for y in (123,283):card(dr,(45,y-49,593,y+49))
        columns=[105+i*108 for i in range(5)]
        for j,n in enumerate((top,bottom)):
            for i in range(n):
                x=columns[i];y=(123,283)[j]
                card(dr,(x-38,y-38,x+38,y+38),BLUE if j==0 else GREEN)
                if not j and i>=top-strike:slash(dr,x,y)
        save(key,im)
    paired('quiz-2-stem',5,2,4)
    for k,(top,bottom) in {'a':(1,1),'b':(2,2),'c':(1,2)}.items():paired('quiz-2-'+k,top,bottom)
    def run(key, amounts, strikes):
        im=paper();dr=ImageDraw.Draw(im)
        for y,total,remove in zip((112,292),amounts,strikes):
            for i,x in enumerate(positions(total)):
                card(dr,(x-31,y-31,x+31,y+31),BLUE)
                if i>=total-remove:slash(dr,x,y)
        save(key,im)
    run('quiz-3-stem',(5,4),(1,3))
    for k,amounts,strikes in [('a',(5,4),(1,3)),('b',(5,5),(1,3)),('c',(5,4),(2,2))]:
        # Options use a pair of equations rather than presenting the same diagram as the stem.
        im=paper();dr=ImageDraw.Draw(im)
        for y,n,t in zip((106,287),amounts,strikes):text(dr,(320,y),f'{n} − {t} = {n-t}',82)
        save('quiz-3-'+k,im)
    equation('pack-workshop-cover','5 − 2 = 3',5,2)
    equation('match-tool-count-cover','4 − 1 = 3',4,1)


def isolated_props():
    with Image.open(ART/'subtraction-props.original.png') as f:
        master=f.convert('RGBA')
    names=['car','kite','bin','wheel','board','bun','trolley','pouch','tag']
    out={}
    for i,key in enumerate(names):
        col,row=i%3,i//3
        sprite=master.crop((master.width*col//3,master.height*row//3,master.width*(col+1)//3,master.height*(row+1)//3))
        alpha=sprite.getchannel('A')
        bbox=alpha.point(lambda n:255 if n>=125 else 0).getbbox()
        if not bbox or bbox==(0,0,*sprite.size):
            raise ValueError('Missing isolated cutout '+key)
        out[key]=sprite.crop(bbox)
    return out


def place(img, sprite, at, size):
    icon=ImageOps.contain(sprite,size,Image.Resampling.LANCZOS)
    img.paste(icon,(round(at[0]-icon.width/2),round(at[1]-icon.height/2)),icon)


def shelf(key, sprite, current, removed, total=5):
    im=paper();dr=ImageDraw.Draw(im)
    card(dr,(40,72,600,232))
    for i,x in enumerate(positions(total,320,105)):
        card(dr,(x-42,110,x+42,204),fill='#9c835e')
        if i<current:place(im,sprite,(x,153),(73,68))
    if removed:
        for x in positions(removed,436,93):place(im,sprite,(x,317),(79,78))
        arrow(dr,152,319,265)
    save(key,im)


def kite_stage(key,kite,bin,start,taken):
    im=paper();dr=ImageDraw.Draw(im)
    card(dr,(47,42,590,192))
    for x in positions(start,320,86):place(im,kite,(x,118),(85,109))
    branch_arrow(dr,(320,193),(162,223))
    branch_arrow(dr,(320,193),(454,250))
    for x in positions(start-taken,150,80):place(im,kite,(x,268),(70,103))
    place(im,bin,(463,333),(248,126))
    for x in positions(taken,463,65):place(im,kite,(x,303),(67,96))
    save(key,im)


def align_wheels(key, wheel, removed=False):
    im=paper();dr=ImageDraw.Draw(im)
    anchors=[116+i*107 for i in range(4)]
    for y in (111,276):card(dr,(49,y-43,586,y+42))
    for i,x in enumerate(anchors):
        if i<3:
            dr.line((x,141,x,247),fill=GREEN,width=7)
            place(im,wheel,(x,276),(80,74))
        if i<3 or not removed:
            place(im,wheel,(x,111),(80,74))
        else:
            arrow(dr,x+12,109,587,RED)
            place(im,wheel,(590,183),(70,70))
    save(key,im)


def equivalence(key,tag,base=False):
    im=paper();dr=ImageDraw.Draw(im)
    rows=[(2,4)] if base else [(4,4),(2,2),(3,3)]
    for r,(left,right) in enumerate(rows):
        y=200 if base else 75+130*r
        for side,(center,n,color) in enumerate([(162,left,BLUE),(478,right,RED)]):
            card(dr,(center-132,y-48,center+132,y+48))
            slots=4 if not base else n
            for i,x in enumerate(positions(slots,center,61)):
                if i>=n and side==0:
                    continue
                place(im,tag,(x,y),(51,51))
                outline=GREEN if not base and side==0 and i>=2 else color
                dr.ellipse((x-25,y-25,x+25,y+25),outline=outline,width=7)
                if not base and side==1 and i>=n:
                    slash(dr,x,y)
        if not base:text(dr,(320,y),'=',47)
    if not base:
        arrow(dr,568,395,208,GREEN)
    save(key,im)


def assets_art():
    p=isolated_props()
    shelf('shelf-start-five',p['car'],5,0)
    shelf('shelf-five-take-two',p['car'],3,2)
    align_wheels('pairs-four-three-before',p['wheel'])
    align_wheels('pairs-four-three-after',p['wheel'],True)
    kite_stage('kite-stories-step-one',p['kite'],p['bin'],5,3)
    kite_stage('kite-stories-step-two',p['kite'],p['bin'],2,1)
    equivalence('equivalence-base',p['tag'],True)
    equivalence('equivalence-three-outcomes',p['tag'])
    shelf('finish-crayon',p['board'],3,1,4)
    save('pack-cart',p['trolley'])
    save('prop-bun',p['bun'])
    prior=ROOT.parent/'qingdao-63-math-g1-upper-addition-within5-original-v4'/'art-source'/'addition-workshop-backdrop.original.png'
    backdrop=ART/'retained-workshop-original.png'
    with Image.open(backdrop if backdrop.exists() else prior) as im:
        save('pack-wood-stage',ImageOps.fit(im.convert('RGB'),(1280,720),Image.Resampling.LANCZOS))


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--math-only',action='store_true')
    args=parser.parse_args()
    ASSETS.mkdir(exist_ok=True)
    assets_math()
    if not args.math_only:
        assets_art()
