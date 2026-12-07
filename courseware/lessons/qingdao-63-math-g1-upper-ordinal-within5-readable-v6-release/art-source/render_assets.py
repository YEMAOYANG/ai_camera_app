"""Render this lesson's exact positions from its imagegen sprite atlas.

The raster subjects are generated; this source only crops their cells and draws
the mathematical quantities, arrows, frames and relative positions.
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
import hashlib
import json

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'assets'
OUT.mkdir(exist_ok=True)
INK = '#244c40'
TEAL = '#198d8b'
GOLD = '#dc8e24'
CREAM = '#fff7e7'
NAMES = ['drum', 'trumpet', 'piano', 'harp', 'tambourine', 'rabbit', 'fox', 'panda', 'frog', 'cart-idle', 'cart-parcel', 'traffic-van']


def font(size):
    return ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial.ttf', size)


def arrow(d, x1, y1, x2, y2, color=TEAL, width=10):
    import math
    d.line((x1, y1, x2, y2), fill=color, width=width)
    a = math.atan2(y2-y1, x2-x1)
    d.polygon([(x2, y2), (x2-28*math.cos(a-.55), y2-28*math.sin(a-.55)), (x2-28*math.cos(a+.55), y2-28*math.sin(a+.55))], fill=color)


def sprite(im, name, box, *, trim=False):
    art = Image.open(OUT / (name+'.png')).convert('RGBA')
    if trim:
        art = art.crop(art.getchannel('A').getbbox())
    art.thumbnail((box[2], box[3]), Image.Resampling.LANCZOS)
    im.alpha_composite(art, (round(box[0]+(box[2]-art.width)/2), round(box[1]+(box[3]-art.height)/2)))


def row(name, values, *, selected=(), bounds=(), group=False, direction='right', reverse=False, large=False):
    im = Image.new('RGBA', (1000, 400 if large else 440), CREAM)
    d = ImageDraw.Draw(im)
    cell = (184 if large else 168) if len(values) == 5 else 190
    start = (1000-len(values)*cell)//2
    for i, value in enumerate(values):
        x = start+i*cell
        top=70 if large else 100
        d.rounded_rectangle((x+6, top, x+cell-6, 350 if large else 340), 20, fill='#fffdf7', outline='#e2d5b8', width=3)
        sprite(im, value, (x+10 if large else x+18, 88 if large else 126, cell-20 if large else cell-36, 240 if large else 180),trim=large)
        if i in selected: d.rounded_rectangle((x+6, top, x+cell-6, 350 if large else 340), 20, outline=GOLD, width=11)
        if i in bounds: d.rounded_rectangle((x+6, top, x+cell-6, 350 if large else 340), 20, outline=TEAL, width=11)
    if group: d.rounded_rectangle((start-8, 62 if large else 88, start+len(values)*cell+8, 358 if large else 352), 27, outline=TEAL, width=9)
    y=32 if large else 55
    if direction == 'right': arrow(d, start+5, y, start+len(values)*cell-5, y)
    elif direction == 'left': arrow(d, start+len(values)*cell-5, y, start+5, y)
    if reverse: arrow(d, start+len(values)*cell-5, 380 if large else 390, start+5, 380 if large else 390, GOLD)
    if large: im=im.crop((24,8,976,398))
    im.convert('RGB').save(OUT / (name+'.png'), optimize=True)


def ribbons(name, colors, direction='down', *, detail=False):
    im = Image.new('RGB', (1000, 500), CREAM)
    d = ImageDraw.Draw(im)
    height = 66
    for i, color in enumerate(colors):
        y = 48+i*82
        d.rounded_rectangle((260, y, 815, y+height), 13, fill=color, outline=INK, width=3)
    arrow(d, 170, 48 if direction=='down' else 48+(len(colors)-1)*82+height, 170, 48+(len(colors)-1)*82+height if direction=='down' else 48, width=12)
    if detail: im=im.crop((140,28,840,48+(len(colors)-1)*82+height+20))
    im.save(OUT/(name+'.png'), optimize=True)


def dots(name, count):
    im = Image.new('RGB', (360, 300), CREAM)
    d = ImageDraw.Draw(im)
    spacing = 54
    start = 180-(count-1)*spacing/2
    for i in range(count): d.ellipse((start+i*spacing-21, 128, start+i*spacing+21, 170), fill=INK)
    im.save(OUT/(name+'.png'), optimize=True)


def main():
    atlas = Image.open(ROOT/'art-source/museum-ordinal-sprite-atlas-v1.png').convert('RGBA')
    records=[]
    for i,name in enumerate(NAMES):
        x0=round((i%4)*atlas.width/4); x1=round((i%4+1)*atlas.width/4)
        y0=round((i//4)*atlas.height/3); y1=round((i//4+1)*atlas.height/3)
        cell=atlas.crop((x0,y0,x1,y1)); box=cell.getchannel('A').point(lambda a:255 if a>12 else 0).getbbox()
        if box is None: raise ValueError('Empty atlas subject: '+name)
        cell=cell.crop(box); cell.thumbnail((300,300),Image.Resampling.LANCZOS)
        pad=Image.new('RGBA',(320,320));pad.alpha_composite(cell,((320-cell.width)//2,(320-cell.height)//2));pad.save(OUT/(name+'.png'),optimize=True)
        records.append({'id':name,'atlasCell':[x0,y0,x1,y1],'contentCrop':box})
    five=['drum','trumpet','piano','harp','tambourine']
    row('teach-quantity-ordinal',five,selected=[4],group=True,large=True)
    row('teach-origin',five,selected=[1],large=True)
    row('teach-reverse',five,selected=[1],bounds=[2],reverse=True,large=True)
    ribbons('teach-up-down',['#3c9684','#e1a7bc','#559fc2','#f0bd79','#466c51'],detail=True)
    row('teach-front-back',five,bounds=[1],direction='left',large=True)
    row('teach-between',five,bounds=[0,4],large=True)
    row('teach-summary',five,selected=[3],large=True)
    row('quiz-1-reference',['harp','drum','tambourine','piano'],group=True,direction=None)
    row('quiz-2-reference',['drum','piano','tambourine','trumpet','harp'])
    row('quiz-3-reference',['tambourine','drum','piano','harp'],direction='left')
    row('quiz-4-reference',['trumpet','harp','drum','tambourine','piano'],selected=[2],reverse=True)
    ribbons('quiz-5-reference',['#3c9684','#e1a7bc','#559fc2','#f0bd79'],direction='up')
    row('quiz-6-reference',['drum','piano','trumpet','harp','tambourine'],bounds=[1,4])
    for n in range(1,6):
        dots('dots-'+str(n),n)
        im=Image.new('RGB',(360,300),CREAM);d=ImageDraw.Draw(im);t=str(n);d.text((180,150),t,fill=INK,font=font(150),anchor='mm');im.save(OUT/('number-'+str(n)+'.png'),optimize=True)
    for key,color in [('blue','#559fc2'),('pink','#e1a7bc'),('teal','#3c9684')]:
        im=Image.new('RGB',(360,300),CREAM);d=ImageDraw.Draw(im);d.rounded_rectangle((45,100,315,200),20,fill=color,outline=INK,width=4);im.save(OUT/('color-'+key+'.png'),optimize=True)
    for r in records:
        p=OUT/(r['id']+'.png');r['sha256']=hashlib.sha256(p.read_bytes()).hexdigest()
    (ROOT/'art-source/atlas-slices.json').write_text(json.dumps({'atlasSha256':hashlib.sha256((ROOT/'art-source/museum-ordinal-sprite-atlas-v1.png').read_bytes()).hexdigest(),'slices':records},indent=2)+'\n')
    details=[]
    for name in NAMES[:9]:
        original=OUT/(name+'.png');art=Image.open(original).convert('RGBA');box=art.getchannel('A').getbbox()
        detail=art.crop(box);target=OUT/(name+'-detail.png');detail.save(target,optimize=True)
        details.append({'image':name+'-detail','source':name,'sourceSha256':hashlib.sha256(original.read_bytes()).hexdigest(),'alphaCrop':list(box),'sha256':hashlib.sha256(target.read_bytes()).hexdigest()})
    (ROOT/'art-source/game-detail-crops.json').write_text(json.dumps({'method':'Exact alpha crop of the already generated registered sprite; no subject redraw','crops':details},indent=2)+'\n')


if __name__=='__main__':main()
