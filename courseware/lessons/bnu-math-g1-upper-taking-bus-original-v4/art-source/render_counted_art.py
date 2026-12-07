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


def show_token(image, symbol, x, y, size, *, moved=False):
    draw = ImageDraw.Draw(image)
    r = size / 2
    draw.ellipse((x-r,y-r,x+r,y+r),fill=CREAM,outline=PINE,width=4)
    place(image,symbol,x,y,round(size*.77))
    if moved:
        draw.line((x-r,y+r,x+r,y-r),fill=RUST,width=8)


def backdrop(name, size, box):
    image = Image.new('RGBA',size,CREAM)
    original = Image.open(ASSETS/f'{name}.png').convert('RGBA')
    from PIL import ImageOps
    picture = ImageOps.fit(original,(box[2]-box[0],box[3]-box[1]))
    image.alpha_composite(picture,(box[0],box[1]))
    return image


def scene_count(name, stage, count, previous=None, *, stem='street', actor='child-one'):
    if previous is None:
        image = backdrop(stem,(350,430),(0,0,350,119))
        draw = ImageDraw.Draw(image)
        draw.rounded_rectangle((7,105,343,423),20,fill=PALE,outline=PINE,width=6)
        if stem in ('street','building'):
            place(image,'shuttle',74,67,121)
        draw.text((257,59),str(count),font=font(76),fill=PINE,anchor='mm',
                  stroke_width=3,stroke_fill=CREAM)
        for i in range(count):
            show_token(image,actor,69+(i%3)*106,158+(i//3)*101,78)
    else:
        image = Image.new('RGBA',(840,270),CREAM)
        draw = ImageDraw.Draw(image)
        draw.rounded_rectangle((10,7,560,186),19,fill=PALE,outline=PINE,width=5)
        draw.rounded_rectangle((573,7,830,186),19,fill='#fde3be',outline=RUST,width=5)
        for i in range(count):
            show_token(image,actor,64+(i%5)*104,55+(i//5)*80,62)
        delta = count-previous
        for i in range(abs(delta)):
            x,y=624+(i%3)*72,51+(i//3)*70
            show_token(image,actor,x,y,50,moved=delta<0)
        caption = ('+' if delta>0 else '−') + str(abs(delta))
        draw.text((782,144),caption,anchor='mm',font=font(48),fill=RUST)
        draw.text((294,226),stage,anchor='mm',font=font(61),fill=PINE)
    image.save(ASSETS/f'{name}.png')


def choir(name, groups, difference=False):
    if not groups:
        image = backdrop('rehearsal',(350,430),(0,0,350,118))
        draw = ImageDraw.Draw(image)
        for y,dots in ((175,4),(290,5)):
            draw.rounded_rectangle((7,y-42,343,y+41),18,fill=PALE,outline=PINE,width=5)
            for i in range(dots):
                x=175+(i-(dots-1)/2)*63
                place(image,'child-one' if i%2==0 else 'child-two',x,y,58)
        draw.text((175,384),'4 + 5',font=font(62),fill=PINE,anchor='mm')
    else:
        image = Image.new('RGBA',(840,270),CREAM)
        draw = ImageDraw.Draw(image)
        groups_at=[((12,10,242,185),(54,129,201)),((257,10,423,185),(302,378)),((439,10,828,185),(505,594,682,767))]
        for index,(box,xs) in enumerate(groups_at):
            draw.rounded_rectangle(box,18,fill=PALE,outline=RUST if difference and index!=1 else PINE,width=5)
            for i,x in enumerate(xs):
                place(image,'child-one' if i%2==0 else 'child-two',x,96,71)
                if difference and index!=1:
                    draw.line((x-25,132,x+25,66),fill=RUST,width=8)
        expression='9 − 3 − 4 = 2' if difference else '3 + 2 + 4'
        draw.text((420,226),expression,font=font(62),fill=PINE,anchor='mm')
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
