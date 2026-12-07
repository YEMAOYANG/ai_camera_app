"""Draw exact fixed quantities and numerals for the 8/9 lesson."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).parent
OUT = ROOT / 'assets'
OUT.mkdir(exist_ok=True)
PAPER, INK, GREEN, CLAY = '#f8edd5', '#203d32', '#477e68', '#ad6548'

def font(size):
    return ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial Bold.ttf', size)

def canvas(size=(940, 440)):
    im = Image.new('RGB', size, PAPER)
    return im, ImageDraw.Draw(im)

def write(draw, pos, content, size=38):
    draw.text(pos, content, fill=INK, font=font(size), anchor='mm')

def block(draw, x, y, color, size=26):
    draw.rounded_rectangle((x, y, x+size, y+size), radius=4, fill=color, outline=INK,width=2)

def blocks(draw, x, y, count, color, size=26):
    for j in range(count):
        block(draw,x+(size+5)*j,y,color,size)

def save(im, key):
    im.save(OUT / f'{key}.png')

def split(total):
    im, draw = canvas()
    for j in range(1,5):
        y=22+(j-1)*108
        draw.rounded_rectangle((30,y,910,y+83),radius=14,fill='#fff9ec',outline='#d6bc92',width=2)
        write(draw,(105,y+42),str(j))
        blocks(draw,160,y+23,j,GREEN,36)
        blocks(draw,466,y+23,total-j,CLAY,36)
        write(draw,(870,y+42),str(total-j))
    save(im,f'split-{total}')

def family(draw, left, top, first, total, compact=True):
    second=total-first
    sx=25 if compact else 49
    y=top+19
    blocks(draw,left+20,y,first,GREEN,sx)
    blocks(draw,left+(170 if compact else 337),y,second,CLAY,sx)
    dx=142 if compact else 238
    dy=66 if compact else 169
    write(draw,(left+125,top+dy),f'{first}+{second}={total}',44 if compact else 53)
    if compact and first == second:
        # Reinforce the printed equality at the smallest student viewport.
        for offset in (56, 68):
            draw.rectangle((left + 137, top + offset, left + 162, top + offset + 7), fill='#3a4f44')
    write(draw,(left+125+dx,top+dy),f'{total}−{first}={second}',44 if compact else 53)
    if first!=second:
        write(draw,(left+125,top+dy+53),f'{second}+{first}={total}',44 if compact else 53)
        write(draw,(left+125+dx,top+dy+53),f'{total}−{second}={first}',44 if compact else 53)

for number in (8,9):
    split(number)
    im, draw=canvas()
    for i in range(4):
        x,y=12+i%2*465,9+i//2*212
        draw.rounded_rectangle((x,y,x+450,y+201),radius=22,fill='#fff9ec',outline='#bda47b',width=3)
        family(draw,x+23,y+21,i+1,number)
    save(im,f'all-{number}')
im, draw=canvas()
draw.rounded_rectangle((69,33,871,147),radius=18,outline='#b24f45',width=5)
family(draw,89,53,1,8,False)
save(im,'family-8')

im, draw=canvas()
draw.rounded_rectangle((84,24,855,195),radius=18,outline='#b24f45',width=4)
blocks(draw,145,83,5,GREEN,44)
write(draw,(610,109),'?',61)
write(draw,(807,109),'9',43)
blocks(draw,71,251,6,GREEN,31)
blocks(draw,301,251,2,CLAY,31)
blocks(draw,548,251,9,GREEN,30)
write(draw,(468,347),'6+2 < 9',62)
save(im,'compare-89')

for n in range(1,10):
    im, draw=canvas((320,240))
    write(draw,(160,119),str(n),154)
    save(im,f'number-{n}')

def token(draw,x,y,shape,color=GREEN):
    if shape=='dot':
        draw.ellipse((x-23,y-23,x+23,y+23),fill=color,outline=INK,width=3)
    elif shape=='ticket':
        draw.rounded_rectangle((x-35,y-18,x+35,y+18),radius=7,fill=color,outline=INK,width=3)
        draw.line((x-13,y-12,x-13,y+12),fill=PAPER,width=3)
    else:
        draw.regular_polygon((x,y,31),n_sides=6,rotation=30,fill=color,outline=INK,width=3)

im,draw=canvas()
for y,count in [(125,2),(299,6)]:
    draw.line((150,y+54,791,y+54),fill=CLAY,width=5)
    for x in range(count):
        token(draw,214+98*x,y,'dot')
save(im,'quiz-stamps')

im,draw=canvas()
for x in (168,281):
    token(draw,x,237,'ticket')
draw.rounded_rectangle((400,112,832,347),radius=25,outline=INK,width=5)
write(draw,(616,230),'?',95)
save(im,'quiz-tickets')

im,draw=canvas()
for i in range(8):
    x,y=201+i%4*183,135+i//4*170
    token(draw,x,y,'hex')
    if i in (1,6):
        draw.line((x-38,y+38,x+38,y-38),fill='#ad3a37',width=8)
save(im,'quiz-parcel')

im,draw=canvas()
draw.arc((78,305,755,610),180,360,fill=CLAY,width=18)
draw.line((91,305,752,305),fill=CLAY,width=12)
write(draw,(825,349),'?  8',58)
for i in range(3):
    token(draw,148+i*90,192,'hex',CLAY)
for i in range(6):
    token(draw,510+i%3*100,160+i//3*120,'dot')
save(im,'quiz-bridge')

for symbol, key in (('<', 'less'), ('>', 'greater'), ('=', 'equal')):
    im, draw = canvas((320, 240))
    write(draw, (160, 119), symbol, 154)
    save(im, key)

def crop_props(master):
    sheet = Image.open(master).convert('RGBA')
    width, height = sheet.size
    cells = []
    for row in range(2):
        for col in range(2):
            cell = sheet.crop((col*width//2, row*height//2,
                               (col+1)*width//2, (row+1)*height//2))
            alpha = cell.getchannel('A')
            bounds = alpha.point(lambda value: 255 if value > 96 else 0).getbbox()
            if not bounds:
                raise ValueError(f'Missing cutout in row {row + 1}, column {col + 1}')
            cells.append(cell.crop(bounds))
    return cells

def paint(im, prop, xy, dimension):
    tile = prop.copy()
    tile.thumbnail(dimension, Image.Resampling.LANCZOS)
    x,y = xy
    im.paste(tile,(x-tile.width//2,y-tile.height//2),tile)

def story_pictures(master):
    chime, perched, flying, branch = crop_props(master)
    im,draw=canvas()
    for left in (20,490):
        draw.rounded_rectangle((left,25,left+430,408),radius=24,fill='#fff9ec',outline=INK,width=3)
        for rail in ((45,121,197,274) if left==20 else (45,136,274)):
            draw.line((left+36,rail,left+391,rail),fill=INK,width=5)
    for i in range(9):
        paint(im,chime,(85+i%3*111,80+i//3*76),(60,67))
    for i in range(6):
        paint(im,chime,(555+i%3*111,82+i//3*91),(60,68))
    draw.rounded_rectangle((543,290,870,381),radius=12,fill='#f0cf9e',outline=INK,width=4)
    for i in range(3):
        paint(im,chime,(597+i*111,332),(60,64))
    save(im,'move-away')

    im,draw=canvas()
    draw.rounded_rectangle((433,90,911,386),radius=17,fill='#f3e6c9',outline='#ac946f',width=3)
    paint(im,branch,(665,291),(461,121))
    draw.line((444,253,884,253),fill='#815639',width=12)
    for i in range(5):
        paint(im,perched,(484+i*86,223),(75,89))
    for i in range(4):
        paint(im,flying,(97+(i%2)*138,122+i//2*165),(94,91))
    save(im,'home-story')

props = ROOT / 'art-source/chime-bird-cutouts.original.png'
if props.is_file():
    story_pictures(props)
