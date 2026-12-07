"""Render exact quantities, position, and numeral paths around the approved original art."""
from pathlib import Path
import math
from PIL import Image, ImageDraw, ImageFont, ImageOps

ROOT = Path(__file__).resolve().parent
ASSETS = ROOT / 'assets'
ART = ROOT / 'art-source'
SIZE = (720, 470)
PAPER, DARK = '#fff1d4', '#264237'
RUST, BLUE, GREEN = '#b55231', '#326281', '#3f754c'
EDGE, PALE, GOLD = '#d9bb87', '#ebd7ac', '#edb34e'
FONT = '/System/Library/Fonts/Supplemental/Arial Bold.ttf'


def frame():
    img = Image.new('RGB', SIZE, PAPER)
    return img, ImageDraw.Draw(img)


def save(name, img):
    img.save(ASSETS / (name+'.png'), optimize=True)


def text(draw, x, y, value, size=81, paint=DARK):
    draw.text((x, y), str(value), font=ImageFont.truetype(FONT,size), fill=paint, anchor='mm')


def disk(draw, x, y, r, fill):
    draw.ellipse((x-r,y-r,x+r,y+r), fill=fill)


def card(draw, bounds, fill=PALE, outline=None, radius=16):
    draw.rounded_rectangle(bounds,radius=radius,fill=fill,outline=outline,width=6)


def arrow(draw, start, end, fill=RUST, width=12, head=20):
    x,y=end
    angle=math.atan2(y-start[1], x-start[0])
    ux,uy=math.cos(angle),math.sin(angle)
    draw.line((*start,*end),fill=fill,width=width)
    draw.polygon([(x,y),(x-head*ux-head*.58*uy,y-head*uy+head*.58*ux),
                  (x-head*ux+head*.58*uy,y-head*uy-head*.58*ux)],fill=fill)


def paste(img, prop, x, y, width, height=None):
    rendered=ImageOps.contain(prop,(width,height or width),Image.Resampling.LANCZOS)
    img.paste(rendered,(round(x-rendered.width/2),round(y-rendered.height/2)),rendered)


def object_count(key, prop, quantity):
    img,d=frame()
    for row,count in enumerate((5,quantity-5)):
        y=(86,265)[row]
        for i in range(count):
            x=115+112*i
            paste(img,prop,x,y,83,78)
            d.line((x,y+43,x,y+58),fill=EDGE,width=5)
            disk(d,x,y+73,13,RUST)
            text(d,x,y+113,5*row+i+1,54,BLUE)
    text(d,360,434,quantity,78)
    save(key,img)


def piece(a,b,c,d,k):
    inv=1-k
    return tuple(round(inv**3*u+3*inv**2*k*v+3*inv*k*k*w+k**3*z) for u,v,w,z in zip(a,b,c,d))


def path_points(start, curves):
    p=start
    results=[p]
    for c1,c2,end in curves:
        results.extend(piece(p,c1,c2,end,i/28) for i in range(1,29))
        p=end
    return results


def digit(key, numeral, final):
    img,d=frame()
    card(d,(179,25,542,440),'#ffe9c3',EDGE)
    for y in (231,):
        for x in range(192,531,18):
            d.line((x,y,x+9,y),fill=EDGE,width=3)
    for y in range(42,427,18):
        d.line((360,y,360,y+9),fill=EDGE,width=3)
    if numeral==8:
        start=(426,115)
        curves=[((397,62),(350,50),(307,73)),((234,109),(284,178),(354,230)),
                ((435,286),(461,344),(403,389)),((347,426),(272,391),(279,334)),
                ((284,289),(323,255),(354,230)),((382,204),(420,164),start)]
        half=2
    else:
        start=(430,123)
        curves=[((395,69),(341,49),(300,85)),((251,130),(262,211),(324,231)),
                ((369,244),(407,209),start),((407,218),(363,320),(327,398))]
        half=3
    pts=path_points(start,curves[:len(curves) if final else half])
    d.line(pts,fill=BLUE,width=23,joint='curve')
    for offset in ([18,43,70,102,143] if numeral==8 and final else [19,53,97] if final else [19,44]):
        if offset+4<len(pts):
            arrow(d,pts[offset-4],pts[offset+4],PAPER,5,13)
    disk(d,*start,12,RUST)
    if final and numeral==9:
        disk(d,*pts[-1],10,GREEN)
    save(key,img)


def beads(key,before):
    img,d=frame()
    for y,initial,changed in ((110,before,False),(274,before+1,True)):
        d.line((73,y,652,y), fill=EDGE,width=13)
        d.line((74,y-39,74,y+39),fill=BLUE,width=15)
        for i in range(initial):
            disk(d,113+46*i,y,19,GOLD if changed and i==before else RUST)
        if not changed:
            disk(d,612,y,20,GOLD)
            arrow(d,(572,y+38),(117+46*before,y+38),BLUE,8,17)
        text(d,674,y,initial,51)
    for i,value in enumerate((7,8,9) if before==8 else (7,8)):
        x=239+119*i
        card(d,(x-39,373,x+39,451),'#ffdfaa',EDGE)
        text(d,x,412,value,58)
    if before == 7:
        text(d,299,412,'<',64)
    save(key,img)


def pair_rows(key,top,bottom,*,symbol=None):
    img,d=frame()
    for i in range(max(top,bottom)):
        x=78+i*68
        if i<min(top,bottom):
            d.line((x,119,x,280),fill=EDGE,width=6)
        if i<top:disk(d,x,119,24,RUST)
        if i<bottom:disk(d,x,280,24,BLUE)
    if symbol is not None:text(d,360,412,f'{top} {symbol} {bottom}',91)
    save(key,img)


def equal_real_objects(pinecone, leaf):
    img,d=frame()
    for i in range(8):
        x=77+i*80
        d.line((x,138,x,234),fill=EDGE,width=6)
        paste(img,pinecone,x,104,63)
        paste(img,leaf,x,268,63)
    text(d,360,397,'8 = 8',105)
    save('compare-eight-eight',img)


def trail(key,prop,backward):
    img,d=frame()
    coords=[60+75*i for i in range(9)]
    for x in coords:paste(img,prop,x,226,69)
    if backward:
        arrow(d,(coords[-1],116),(coords[0],116),BLUE)
        d.ellipse((22,185,98,269),outline=RUST,width=8)
    else:arrow(d,(coords[0],116),(coords[-1],116),BLUE)
    save(key,img)


def shape(d,x,y,kind,fill=DARK,r=25):
    if kind=='square':d.rectangle((x-r,y-r,x+r,y+r),fill=fill)
    elif kind=='triangle':d.polygon([(x,y-r),(x+r,y+r),(x-r,y+r)],fill=fill)
    else:disk(d,x,y,r,fill)


def marks(key,target):
    img,d=frame()
    for row,seq in enumerate(('sscssccc','scscscsc')):
        y=159+147*row
        for i,keycode in enumerate(seq):
            x=80+80*i
            shape(d,x,y,'square' if keycode=='s' else 'circle',RUST if keycode=='s' else GREEN,24)
    if target:
        arrow(d,(71,368),(641,368),BLUE)
        d.ellipse((607,267,672,335),outline=BLUE,width=6)
    else:
        arrow(d,(71,82),(641,82),BLUE)
        arrow(d,(71,386),(641,386),BLUE)
    save(key,img)


def fill_marks(key,final):
    img,d=frame()
    for row,(goal,have) in enumerate(((8,6),(9,7))):
        y=142+161*row
        text(d,47,y,goal,51)
        for i in range(goal):
            x=106+66*i
            if i<have or final:disk(d,x,y,22,BLUE if i>=have else RUST)
            else:d.ellipse((x-22,y-22,x+22,y+22),outline=EDGE,width=6)
    if final:
        text(d,360,410,'8 < 9',96)
    save(key,img)


def math_quiz(rover):
    img,d=frame()
    for i in range(9):
        x=59+75*i
        d.line((x,144,x,225),fill=EDGE,width=10)
        card(d,(x-20,115,x+20,151),RUST,radius=3)
    for i in range(7):
        x=59+75*i
        d.line((x,273,x,354),fill=EDGE,width=10)
        disk(d,x,276,20,BLUE)
    save('shape-cards-stem',img)
    img,d=frame()
    for i,kind in enumerate(('circle','square','circle','triangle','square','circle','square','triangle','square')):
        x=64+i*74
        card(d,(x-33,190,x+33,271),'#f1d9ab',EDGE,radius=9)
        shape(d,x,229,kind,GREEN,24)
        shape(d,x,229,kind,PAPER,15)
    arrow(d,(62,135),(655,135),BLUE)
    save('seat-arrow-stem',img)
    img,d=frame()
    for x in (43,677):
        d.line((x,96,x,380),fill=EDGE,width=14)
    for y,total in ((159,9),(302,7)):
        card(d,(43,y+19,677,y+43),EDGE,radius=8)
        for i in range(total):
            x=86+i*68
            d.rounded_rectangle((x-19,y-43,x+19,y+18),radius=7,fill=GREEN)
    save('parcel-compare-stem',img)
    img,d=frame()
    for j,v in enumerate(('6','','','9')):
        x=120+j*157
        card(d,(x-55,116,x+55,236),'#e9d4a9',EDGE)
        if v:text(d,x,176,v,82)
    arrow(d,(589,302),(282,302),BLUE)
    paste(img,rover,589,370,115,94)
    save('neighbor-tickets-stem',img)
    options=[
        ('shape-cards',('7','8','9')),
        ('seat-arrow',('triangle','circle','square')),
        ('parcel-compare',('9 < 7','9 > 7','9 = 7')),
        ('neighbor-tickets',('8 → 7','7 → 8','9 → 8')),
    ]
    for key,values in options:
        for tag,value in zip('abc',values,strict=True):
            img,d=frame()
            if key=='seat-arrow':shape(d,360,234,value,GREEN,118)
            else:text(d,360,234,value,142 if key=='shape-cards' else 112)
            save(f'{key}-{tag}',img)


def game_cards():
    for n,tag,tone in ((8,'eight',RUST),(9,'nine',BLUE)):
        for dots in (False,True):
            img=Image.new('RGBA',(280,260));d=ImageDraw.Draw(img)
            card(d,(8,8,272,252),'#fff3d6',tone)
            if dots:
                for i in range(n):
                    disk(d,59+80*(i%3),52+75*(i//3),23,tone)
            else:text(d,140,130,n,182)
            save(('quantity-' if dots else 'number-')+tag,img)
    img,d=frame()
    for i in range(8):disk(d,81+69*i,148,23,RUST)
    arrow(d,(253,296),(386,296),BLUE)
    text(d,480,307,8,131)
    save('number-depot-cover',img)
    pair_rows('compare-trail-cover',9,8,symbol='>')


def props():
    with Image.open(ART/'eight-nine-props.original.png') as sheet:
        rgba=sheet.convert('RGBA')
        width,height=rgba.size
        specs={'pinecone':(0,0), 'leaf':(1,0), 'rover':(0,1), 'snake':(1,1)}
        result={}
        for key,(column,row) in specs.items():
            q=rgba.crop((column*width//2,row*height//2,(column+1)*width//2,(row+1)*height//2))
            trim=q.getchannel('A').point(lambda x:255 if x>=36 else 0).getbbox()
            if trim is None:raise ValueError(f'Missing original board component {key}')
            result[key]=q.crop(trim)
            save(('museum-' if key in ('rover','snake') else 'prop-')+key,result[key])
    with Image.open(ART/'eight-nine-backdrop.original.png') as f:
        save('museum-backdrop',ImageOps.fit(f.convert('RGB'),(1280,720)))
    return result


if __name__=='__main__':
    art=props()
    object_count('object-eight',art['pinecone'],8)
    object_count('object-nine',art['leaf'],9)
    for num,name in ((8,'eight'),(9,'nine')):
        digit('trace-'+name+'-top',num,False)
        digit('trace-'+name+'-full',num,True)
    beads('beads-seven-eight',7)
    beads('beads-eight-nine',8)
    pair_rows('compare-nine-eight',9,8,symbol='>')
    equal_real_objects(art['pinecone'],art['leaf'])
    trail('trail-nine-total',art['leaf'],False)
    trail('trail-nine-ninth',art['leaf'],True)
    marks('grid-count-mark',False)
    marks('grid-find-position',True)
    fill_marks('finish-mark-start',False)
    fill_marks('finish-mark-end',True)
    math_quiz(art['rover'])
    game_cards()
