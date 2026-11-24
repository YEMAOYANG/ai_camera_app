"""Compose approved original handcraft art with exact teaching money and records."""
import hashlib
import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / 'assets'
CREAM = '#fff4d8'
GREEN = '#294e40'
ORANGE = '#bd6034'
FONT = '/System/Library/Fonts/STHeiti Medium.ttc'


def font(size):
    return ImageFont.truetype(FONT, size)


def text(draw, point, value, size=30, fill=GREEN):
    draw.text(point, str(value), font=font(size), fill=fill, anchor='mm')


def canvas(width=640, height=360):
    return Image.new('RGB', (width, height), CREAM)


def paste_fit(target, source, box):
    image = source.copy()
    image.thumbnail((box[2], box[3]))
    target.paste(image, (int(box[0]+(box[2]-image.width)/2), int(box[1]+(box[3]-image.height)/2)), image if image.mode == 'RGBA' else None)


def amount(cents):
    yuan, jiao = divmod(cents, 10)
    return f'{yuan}元{jiao}角' if jiao else f'{yuan}元'


def tag(value, width=210, height=95):
    image=canvas(width,height)
    d=ImageDraw.Draw(image)
    d.rounded_rectangle((3,3,width-4,height-4),radius=13,fill='#e1ecd5',outline=GREEN,width=3)
    text(d,(width/2,height/2),amount(value),min(43,height//2))
    return image


def money(value, denominations=None):
    """Every teaching token records its exact denomination in jiao."""
    image=canvas(420,210)
    d=ImageDraw.Draw(image)
    if denominations is None:
        yuan,jiao=divmod(value,10)
        denominations=([10]*yuan)+([1]*jiao)
    assert sum(denominations)==value
    if not denominations:
        d.ellipse((120,48,300,166),outline=GREEN,width=5)
        text(d,(210,106),'0元',35)
        return image
    for i,n in enumerate(denominations):
        row,col=divmod(i,5)
        x,y=8+col*82,7+row*65
        if n>=10:
            d.rounded_rectangle((x,y,x+75,y+53),radius=5,fill='#dbe8cb',outline=GREEN,width=2)
        else:
            d.ellipse((x+10,y,x+63,y+53),fill='#f5d3a1',outline=ORANGE,width=2)
        text(d,(x+37,y+27),amount(n),19)
    return image


def product(sprite, price):
    out=canvas(280,290)
    paste_fit(out,sprite,(25,10,230,175))
    paste_fit(out,tag(price),(25,195,230,80))
    return out


def row(items):
    out=canvas(300*len(items),300)
    for i,item in enumerate(items):paste_fit(out,item,(i*300,0,300,300))
    return out


def record(sprite,price,paid,change):
    out=canvas(800,300)
    paste_fit(out,sprite,(0,45,190,210))
    d=ImageDraw.Draw(out)
    for i,(label,value) in enumerate([('价格',price),('付款',paid),('找零',change)]):
        x=200+i*200
        text(d,(x+95,45),label,27)
        if value is None:
            text(d,(x+95,136),'?',48)
        else:
            paste_fit(out,tag(value),(x,92,190,92))
    return out


def render():
    ASSETS.mkdir(exist_ok=True)
    source=ROOT/'art-source/imagegen'
    atlas=Image.open(source/'market-props.png').convert('RGBA')
    names=['pinwheel','boat','badge','box','fan','patch','lantern','card','seller','buyer','bag','cart']
    sprites={}
    for i,name in enumerate(names):
        row_,col=divmod(i,4)
        sprite=atlas.crop((col*atlas.width//4,row_*atlas.height//3,(col+1)*atlas.width//4,(row_+1)*atlas.height//3))
        # White backing is transparent only on the outer flood-connected boundary.
        pixels=sprite.load()
        pending=[(0,y) for y in range(sprite.height)]+[(sprite.width-1,y) for y in range(sprite.height)]+[(x,0) for x in range(sprite.width)]+[(x,sprite.height-1) for x in range(sprite.width)]
        seen=set()
        while pending:
            x,y=pending.pop()
            if (x,y) in seen or not(0<=x<sprite.width and 0<=y<sprite.height):continue
            seen.add((x,y))
            r,g,b,a=pixels[x,y]
            if min(r,g,b)<225:continue
            pixels[x,y]=(r,g,b,0)
            pending.extend([(x-1,y),(x+1,y),(x,y-1),(x,y+1)])
        sprite.thumbnail((260,210))
        sprites[name]=sprite
    def save(key,image):image.save(ASSETS/f'{key}.png',optimize=True)
    for name in ['market-welcome','market-game-yard']:
        image=Image.open(source/f'{name}.png');image.thumbnail((1100,800));save(name,image)
    for key,name in [('seller','seller'),('buyer-orange','buyer'),('buyer-green','seller'),('market-cart','cart'),('market-bag','bag'),('market-sticker','badge')]:save(key,sprites[name])
    for value in [0,3,4,5,6,7,9,13,17]:
        out=canvas(170,170)
        paste_fit(out,sprites['bag'],(3,3,45,45))
        draw=ImageDraw.Draw(out)
        text(draw,(90,103),value,96)
        text(draw,(145,146),'元',25)
        save(f'change-{value}',out)
    for i,value in enumerate([4,5,6,7,8,9,10,11,12,13,15]):
        out=canvas(170,170)
        paste_fit(out,sprites[names[i%8]],(3,3,45,45))
        draw=ImageDraw.Draw(out)
        text(draw,(90,103),value,96)
        text(draw,(145,146),'元',25)
        save(f'price-{value}',out)
    save('exact-pay',row([product(sprites['card'],46),money(46,[10,10,10,10,5,1]),money(0)]))
    save('change-proof',record(sprites['badge'],70,100,30))
    save('add-price-proof',row([product(sprites['pinwheel'],63),product(sprites['box'],52),tag(115)]))
    save('budget-proof',row([product(sprites['pinwheel'],40),product(sprites['fan'],60),product(sprites['boat'],80),product(sprites['lantern'],100)]))
    tasks=[product(sprites['fan'],43),record(sprites['boat'],140,200,None),record(sprites['card'],75,100,25),row([product(sprites['patch'],44),product(sprites['card'],32)]),row([product(sprites['pinwheel'],50),product(sprites['boat'],60),product(sprites['box'],100),product(sprites['fan'],110)]),product(sprites['lantern'],90)]
    answers=[
      [money(42,[10,10,10,10,1,1]),money(43,[10,10,10,10,1,1,1]),money(45,[10,10,10,10,5])],
      [tag(40),tag(140),tag(60)],
      [row([sprites['card'],tag(75)]),row([sprites['buyer'],tag(100)]),row([sprites['seller'],tag(25)])],
      [tag(67),tag(76),tag(72)],
      [row([row([tag(50),tag(100)]),row([tag(60),tag(110)])]),row([row([tag(50),tag(110)]),row([tag(50),tag(100)])]),row([row([tag(50),tag(110)]),row([tag(60),tag(100)])])],
      [record(sprites['lantern'],90,90,0),record(sprites['lantern'],90,90,10),record(sprites['lantern'],90,100,0)]
    ]
    for n,(task,options) in enumerate(zip(tasks,answers),1):
        save(f'quiz-{n}-task',task)
        for letter,image in zip('abc',options):save(f'quiz-{n}-{letter}',image)
    lesson=json.loads((ROOT/'lesson.json').read_text())
    assets={key:{'path':entry['file'],'sha256':hashlib.sha256((ROOT/entry['file']).read_bytes()).hexdigest(),'source':'exact_money_composition_with_official_imagegen_originals','renderSource':'art-source/render_assets.py'} for key,entry in lesson['images'].items()}
    (ROOT/'asset-sources.json').write_text(json.dumps({'schemaVersion':'mira.courseware.asset-sources.v1','generationProof':'art-source/imagegen/generation-provenance.json','assets':assets},ensure_ascii=False,indent=2)+'\n')


if __name__=='__main__':
    render()
