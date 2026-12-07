"""Compose exact-count teaching and quiz artwork from this lesson's cutouts."""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / 'assets'
PINE, PALE, CREAM, RUST = '#254b3d', '#e5edd1', '#fff3d2', '#a45738'


def item(name):
    return Image.open(ASSETS / f'prop-{name}.png').convert('RGBA')


def place(image, name, x, y, size):
    artwork = item(name)
    artwork.thumbnail((size, size), Image.Resampling.LANCZOS)
    image.alpha_composite(artwork, (int(x - artwork.width / 2), int(y - artwork.height / 2)))


def font(size):
    for name in ('/System/Library/Fonts/Supplemental/Arial Bold.ttf', 'DejaVuSans-Bold.ttf'):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    return ImageFont.load_default(size=size)


def scene_count(name, stage, count, previous=None, *, stem='street', actor='child-one'):
    image = Image.new('RGBA', (650, 268), CREAM)
    back = Image.open(ASSETS / f'{stem}.png').convert('RGBA')
    back.thumbnail(image.size)
    image.alpha_composite(back, ((image.width - back.width) // 2, 0))
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle((20, 32, 464, 213), 12, fill=PALE, outline=PINE, width=4)
    if stem in ('street','building'):
        place(image, 'shuttle', 98, 120, 133)
    for i in range(count):
        x,y=205+(i%5)*48,78+(i//5)*64
        draw.ellipse((x-20,y-20,x+20,y+20),fill=CREAM,outline=PINE,width=2)
        place(image, actor, x, y, 29)
    if previous is not None and previous != count:
        draw.rounded_rectangle((481, 32, 629, 213), 12, fill=CREAM, outline=RUST, width=3)
        moved = abs(previous-count)
        for i in range(moved):
            x,y=508+(i%3)*45,74+(i//3)*50
            draw.ellipse((x-17,y-17,x+17,y+17),fill=PALE,outline=PINE,width=2)
            place(image, actor, x, y, 25)
            if count<previous:
                draw.line((x-17,y+17,x+17,y-17),fill=RUST,width=4)
        arrow = '↑' if count > previous else '↓'
        draw.text((551,186),arrow,anchor='mm',font=font(31),fill=RUST)
    if stage:
        draw.text((240,243),stage,anchor='mm',font=font(32),fill=PINE)
    image.save(ASSETS / f'{name}.png')


def choir(name, groups, difference=False):
    image=Image.new('RGBA',(650,268),CREAM)
    back=Image.open(ASSETS/'rehearsal.png').convert('RGBA')
    back.thumbnail(image.size)
    image.alpha_composite(back,((image.width-back.width)//2,0))
    draw=ImageDraw.Draw(image)
    draw.rounded_rectangle((25,31,625,217),15,fill=PALE,outline=PINE,width=3)
    rows=[(105,246,330,403),(94,169,250,339,408)]
    if groups:
        for left,right in ((50,207),(215,287),(295,458)):
            draw.rounded_rectangle((left,46,right,199),10,outline=RUST,width=3)
        expression='9 − 3 − 4 = 2' if difference else '3 + 2 + 4'
        draw.text((524,126),expression,font=font(24 if difference else 30),fill=PINE,anchor='mm')
    else:
        draw.text((520,126),'4 + 5',font=font(31),fill=PINE,anchor='mm')
    for y,xs in zip((89,156),rows,strict=True):
        for x in xs:
            place(image,'child-one' if (x+y)%3 else 'child-two',x,y,42)
            if difference and not 215<=x<=287:
                draw.line((x-17,y+17,x+17,y-17),fill=RUST,width=4)
    image.save(ASSETS/f'{name}.png')


def dot_card(n):
    image=Image.new('RGBA',(260,124),CREAM)
    draw=ImageDraw.Draw(image)
    for i in range(n):
        x,y=60+i%5*35,39+i//5*43
        draw.ellipse((x-10,y-10,x+10,y+10),fill=PINE)
    image.save(ASSETS/f'dots-{n}.png')


def separate_objects(name, n, prop):
    image=Image.new('RGBA',(650,244),CREAM)
    draw=ImageDraw.Draw(image)
    draw.rounded_rectangle((36,31,614,213),20,fill=PALE,outline=PINE,width=4)
    for i in range(n):
        place(image,prop,83 + (i%7)*78,79 + (i//7)*77,66)
    image.save(ASSETS/f'{name}.png')


def timeline_choice(name, before, first, second):
    image=Image.new('RGBA',(650,244),CREAM)
    draw=ImageDraw.Draw(image)
    current=before
    for i, change in enumerate((0,first,second)):
        current+=change
        left=11 + i*216
        draw.rounded_rectangle((left,39,left+202,211),13,fill=PALE,outline=PINE,width=3)
        if i:
            draw.text((left+101,64),'↑' if change>0 else '↓',font=font(26),fill=RUST,anchor='mm')
        for j in range(current):
            place(image,'flower',left+50+(j%3)*50,112+(j//3)*54,45)
    image.save(ASSETS/f'{name}.png')


def main():
    for page, props in {
        'p01':((1,2,4),'street','child-one'), 'p02':((6,-2,3),'street','child-one'),
        'p03':((9,-3,-2),'building','child-one'), 'p07':((4,-2,1),'craft','checker'),
    }.items():
        (initial,a,b),back,actor=props
        mid,final=initial+a,initial+a+b
        signs=[('+' if value>=0 else '−')+str(abs(value)) for value in (a,b)]
        scene_count(f'{page}-start',None,initial,stem=back,actor=actor)
        scene_count(f'{page}-middle',f'{initial} {signs[0]} = {mid}',mid,initial,stem=back,actor=actor)
        scene_count(f'{page}-end',f'{initial} {signs[0]} {signs[1]} = {final}',final,mid,stem=back,actor=actor)
    choir('choir-rows',False)
    choir('choir-groups',True)
    choir('choir-difference',True,True)
    for n in range(1,11):dot_card(n)
    for q, numbers, symbol in [('q01',(5,6,7),'book'),('q02',(7,3,5),'fruit'),('q03',(2,4,5),'shell')]:
        for i,n in enumerate(numbers):separate_objects(f'{q}-{i}',n,symbol)
    for i,case in enumerate(((3,-2,3),(3,3,-1),(3,3,-2))):timeline_choice(f'q04-{i}',*case)


if __name__ == '__main__':
    main()
