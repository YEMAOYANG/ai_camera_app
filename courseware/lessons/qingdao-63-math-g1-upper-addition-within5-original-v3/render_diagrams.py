"""Render exact counting and alignment from lesson quantities and original art sheets."""
from pathlib import Path
import argparse

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent
ASSETS = ROOT / 'assets'
ART = ROOT / 'art-source'
W, H = 640, 410
INK = '#274139'
BLUE = '#3e708d'
ORANGE = '#ba6641'
CREAM = '#fcf4df'
CARDS = '#e9e3d5'
MOSS = '#387f58'


def font(size):
    return ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial Bold.ttf', size)


def plate():
    return Image.new('RGB', (W, H), CREAM)


def save(name, img):
    img.save(ASSETS / (name + '.png'), optimize=True)


def circle(draw, center, radius, color):
    x, y = center
    draw.ellipse((x-radius, y-radius, x+radius, y+radius), fill=color)


def word(draw, xy, text, size=68, color=INK):
    draw.text(xy, text, font=font(size), fill=color, anchor='mm')


def counters(name, groups, mark=False):
    img = plate()
    pen = ImageDraw.Draw(img)
    sizes = [len(group) for group in groups]
    xs = [158, 239, 394, 475] if sizes == [2, 2] else [166 + i*76 for i in range(sum(sizes))]
    pos = 0
    for group in groups:
        for color in group:
            circle(pen, (xs[pos], 215), 29, color)
            if mark:
                word(pen, (xs[pos], 295), str(pos+1), 42)
            pos += 1
    save(name, img)


def formula(name, equation, sizes=None):
    img = plate()
    d = ImageDraw.Draw(img)
    if sizes:
        for i, (count, color) in enumerate(zip(sizes, (BLUE, ORANGE))):
            for j in range(count):
                circle(d, (150 + i*265 + j*58, 108), 21, color)
    word(d, (320, 263 if sizes else 205), equation, 96)
    save(name, img)


def parts():
    img = plate()
    d = ImageDraw.Draw(img)
    d.line((320,130,190,270), fill=MOSS, width=8)
    d.line((320,130,450,270), fill=MOSS, width=8)
    for (x, y), number, color in [((320,104),4,MOSS),((190,292),2,BLUE),((450,292),2,ORANGE)]:
        circle(d,(x,y),52,color)
        word(d,(x,y),str(number),62,CREAM)
    save('part-whole-two-two',img)


def slot_projection(name, before, add, fixed, lines=True, sprites=None, with_formula=False):
    img = plate()
    pen = ImageDraw.Draw(img)
    xs = [int((i-(fixed-1)/2)*102 + 320) for i in range(fixed)]
    for y in (110, 273):
        pen.rounded_rectangle((40,y-55,600,y+55), radius=28, fill=CARDS)
    for i, x in enumerate(xs):
        if lines and i < before+add:
            pen.line((x,136,x,247),fill='#9a8269',width=6)
        for row,y in enumerate((110,273)):
            if row==0 and i>=before+add:
                pen.rounded_rectangle((x-31,y-31,x+31,y+31),radius=13,outline='#9a8269',width=4)
            elif sprites:
                color=MOSS if row==0 and i>=before else BLUE if row==0 else ORANGE
                pen.rounded_rectangle((x-41,y-40,x+41,y+40),radius=16,fill='#a8846a',outline=color,width=7)
                put(img,sprites,(x,y),(72,73))
            else:
                circle(pen,(x,y),29,ORANGE if row else BLUE if i<before else MOSS)
    if with_formula:
        word(pen,(320,369),f'{before} + {add} = {fixed}',65)
    save(name,img)


def blocks(name, groups):
    img = plate()
    d = ImageDraw.Draw(img)
    for idx,(n,c) in enumerate(groups):
        center = (167,474)[idx]
        for j in range(n):
            x = round(center+(j-(n-1)/2)*67)
            d.rounded_rectangle((x-28,106,x+28,172),radius=9,fill=c)
    word(d,(320,279),f'{groups[0][0]} + {groups[1][0]} = 4',89)
    save(name,img)


def exhibit(name, rows, doors=False):
    img=plate()
    d=ImageDraw.Draw(img)
    for y, values in zip((108,277),rows):
        d.rounded_rectangle((80,y-63,560,y+63),radius=27,fill=CARDS)
        pos=147 if doors else 137
        for kind,n in values:
            for _ in range(n):
                if kind=='triangle':
                    d.polygon([(pos,y-28),(pos-27,y+25),(pos+27,y+25)], fill=BLUE)
                else:
                    circle(d,(pos,y),25,ORANGE)
                pos+=76
    if doors:
        d.polygon([(92,108),(53,91),(53,125)],fill=MOSS)
        d.polygon([(547,277),(586,260),(586,294)],fill=MOSS)
    save(name,img)


def render_math():
    img=plate()
    pen=ImageDraw.Draw(img)
    for y, color in [(125,BLUE),(283,ORANGE)]:
        for x in (271,369):
            circle(pen,(x,y),36,color)
    save('two-trays-dots',img)
    counters('count-counters',[[BLUE]*2,[ORANGE]*2],mark=True)
    parts()
    formula('equation-two-two','2 + 2 = 4',(2,2))
    blocks('order-one-three',[(1,BLUE),(3,ORANGE)])
    blocks('order-three-one',[(3,ORANGE),(1,BLUE)])
    for idx, color in enumerate((BLUE,BLUE,BLUE,BLUE)):
        im=Image.new('RGBA',(220,140))
        d=ImageDraw.Draw(im)
        points=[(79+(i%2)*59,40+(i//2)*59) for i in range(idx+1)]
        if idx==0:points=[(110,70)]
        for xy in points:circle(d,xy,24,color)
        save(f'count-token-{idx+1}',im)
    formula('quiz-1-a','4 + 1 = 4')
    formula('quiz-1-b','4 + 1 = 5')
    formula('quiz-1-c','3 + 2 = 5')
    exhibit('quiz-3-stem',[[('triangle',3),('circle',2)],[]],doors=True)
    exhibit('quiz-3-a',[[('triangle',3),('circle',2)],[('triangle',3),('circle',2)]],doors=True)
    exhibit('quiz-3-b',[[('triangle',3),('circle',2)],[('triangle',3),('circle',1)]],doors=True)
    exhibit('quiz-3-c',[[('triangle',3),('circle',2)],[('triangle',2),('circle',3)]],doors=True)
    img=plate()
    pen=ImageDraw.Draw(img)
    for i in range(4):circle(pen,(134+i*81,133),28,BLUE)
    circle(pen,(134,282),28,ORANGE)
    save('quiz-1-stem',img)
    formula('tiles-game-cover','1 + 4 = 5',(1,4))
    formula('marbles-game-cover','3 + 1 = 4',(3,1))


def cutouts():
    with Image.open(ART/'addition-component-sheet.original.png') as source:
        pic=source.convert('RGBA')
    out={}
    names=('lantern','tray','bun','stand','walk','car','stamp','ring','rosette')
    for i,name in enumerate(names):
        col,row=i%3,i//3
        cut=pic.crop((pic.width*col//3,pic.height*row//3,pic.width*(col+1)//3,pic.height*(row+1)//3))
        bounds=cut.getbbox()
        if not bounds:
            raise ValueError(f'Empty alpha cell for {name}')
        if bounds==(0,0,*cut.size):
            raise ValueError(f'Expected distinct alpha cutout for {name}')
        out[name]=cut.crop(bounds)
    return out


def put(img, prop, at, size):
    sprite=prop.copy()
    sprite.thumbnail(size, Image.Resampling.LANCZOS)
    img.paste(sprite,(round(at[0]-sprite.width/2),round(at[1]-sprite.height/2)),sprite)


def rows(name, sets, prop, outlines=False):
    img=plate()
    pen=ImageDraw.Draw(img)
    for y,(count,shift) in zip((116,288),sets):
        pen.rounded_rectangle((42,y-64,598,y+64),radius=28,fill=CARDS)
        for i in range(count):
            x=128 + (i+shift)*93
            if outlines:
                pen.rounded_rectangle((x-40,y-39,x+40,y+39),radius=10,outline=BLUE,width=4)
            put(img,prop,(x,y),(66,73))
    save(name,img)


def before_after(name, prop, before, incoming):
    img=plate()
    pen=ImageDraw.Draw(img)
    for x,count,extras in ((161,before,incoming),(482,before+incoming,0)):
        pen.rounded_rectangle((x-140,73,x+140,333),radius=25,fill=CARDS)
        for i in range(count):
            put(img,prop,(x-63+(i%2)*124,143+(i//2)*85),(84,70))
        for i in range(extras):
            put(img,prop,(x+int((i-(extras-1)/2)*82),371),(60,57))
    pen.polygon([(293,195),(325,195),(325,175),(351,209),(325,241),(325,221),(293,221)],fill=MOSS)
    save(name,img)


def render_art():
    art=cutouts()
    img=plate()
    for cx in (167,475):
        put(img,art['tray'],(cx,249),(240,139))
        for x in (cx-57,cx+57):
            put(img,art['lantern'],(x,229),(101,133))
    save('two-trays',img)
    for key,before,added,total,lines,equation in [
        ('before-bun-match',2,0,5,False,False),
        ('before-bun-slots',2,0,5,True,False),
        ('after-bun-match',2,3,5,True,True),
        ('match-one-three-four',1,3,4,True,True),
    ]:
        slot_projection(key,before,added,total,lines,art['bun'],equation)
    img=plate()
    for cx,n in ((156,1),(484,2)):
        put(img,art['tray'],(cx,265),(260,128))
        for i in range(n):
            put(img,art['ring'],(cx+(i-(n-1)/2)*85,252),(80,80))
    save('story-rings',img)
    img=plate()
    pen=ImageDraw.Draw(img)
    pen.rounded_rectangle((80,30,238,355),radius=22,fill='#e6d394')
    put(img,art['stand'],(159,212),(124,235))
    for x in (361,508):
        put(img,art['walk'],(x,212),(126,235))
    circle(pen,(361,329),13,BLUE)
    circle(pen,(508,329),13,ORANGE)
    pen.polygon([(269,301),(312,281),(312,293),(558,293),(558,310),(312,310),(312,321)],fill=MOSS)
    save('story-arrivals',img)
    rows('quiz-2-stem',[(2,0),(4,0)],art['car'],True)
    for key,count in [('a',1),('b',3),('c',2)]:
        rows(f'quiz-2-{key}',[(count,0)],art['car'])
    before_after('quiz-4-a',art['stamp'],2,2)
    before_after('quiz-4-b',art['stamp'],3,1)
    before_after('quiz-4-c',art['stamp'],3,2)
    img=plate()
    put(img,art['stamp'],(320,210),(232,211))
    save('quiz-4-stem',img)
    save('pair-game-sticker',art['rosette'])
    with Image.open(ART/'addition-workshop-backdrop.original.png') as source:
        backdrop=source.convert('RGB').resize((1280,720),Image.Resampling.LANCZOS)
    save('workshop-game-backdrop',backdrop)


if __name__ == '__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--math-only',action='store_true')
    args=parser.parse_args()
    ASSETS.mkdir(exist_ok=True)
    render_math()
    if not args.math_only:
        render_art()
