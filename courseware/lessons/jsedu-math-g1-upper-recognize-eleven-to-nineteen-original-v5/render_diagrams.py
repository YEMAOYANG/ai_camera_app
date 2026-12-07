"""Draw exact counters, regrouping, quantities, and number-line positions."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageOps

ASSETS = Path(__file__).with_name("assets")
PAPER, INK, TEAL, GOLD, RED = "#fff3d9", "#183b39", "#26746b", "#efb867", "#a93928"
FONT = "/System/Library/Fonts/Supplemental/Arial Bold.ttf"

def sheet(size=(960, 415)):
    image = Image.new("RGB", size, PAPER)
    return image, ImageDraw.Draw(image)

def save(image, key):
    image.save(ASSETS / f"{key}.png", optimize=True)

def label(draw, text, x, y, size=45):
    draw.text((x, y), str(text), font=ImageFont.truetype(FONT, size), anchor="mm", fill=INK)

def spot(draw, x, y, radius, color):
    draw.ellipse((x-radius,y-radius,x+radius,y+radius),fill=color,outline=INK,width=max(1,radius//8))

def group(draw, x, y, n, cell=36, linked=False, color=None):
    if linked:
        draw.rounded_rectangle((x-8,y-8,x+5*cell+6,y+2*cell+6), radius=10, outline=INK, width=5)
    for i in range(n):
        cx, cy = x+i%5*cell+cell//2, y+i//5*cell+cell//2
        spot(draw,cx,cy,int(cell*.32),color or (TEAL if linked else GOLD))

def pair(draw, n, x, y, cell=32):
    group(draw,x,y,10,cell,True)
    group(draw,x+6*cell,y,n-10,cell)

def abacus(draw,n,x,y,scale=1.0,digits=True):
    gap, step, radius = round(112*scale), round(24*scale), round(9*scale)
    for j,num in enumerate((1,n-10)):
        cx=x+j*gap
        draw.line((cx,y,cx,y+step*9),fill=INK,width=max(2,round(4*scale)))
        for i in range(num):
            spot(draw,cx,y+step*(8-i),radius,TEAL if j==0 else GOLD)
        if digits:
            label(draw,num,cx,y+step*10,round(48*scale))
    draw.line((x-gap//2,y+step*9,x+gap+gap//2,y+step*9),fill=INK,width=5)

def line(draw,start,end,y,missing=(),highlights=()):
    gap = 850/(end-start)
    x=lambda n: round(55+(n-start)*gap)
    draw.line((x(start),y,x(end),y),fill=INK,width=5)
    for n in range(start,end+1):
        draw.line((x(n),y-10,x(n),y+10),fill=INK,width=4)
        if n in missing:
            draw.rounded_rectangle((x(n)-18,y+23,x(n)+18,y+54),radius=5,outline=RED,width=4)
        else: label(draw,n,x(n),y+40,46 if end-start<13 else 34)
    for a,b,color in highlights:
        for n in range(min(a,b),max(a,b)):
            draw.rounded_rectangle((x(n)+4,y-50,x(n+1)-4,y-27),radius=3,fill=color)

def fitted_opening_cover(master):
    rgb = master.convert("RGB")
    return ImageOps.fit(rgb, (1280, 720), method=Image.Resampling.LANCZOS)

def render():
    for name in ("market", "trail"):
        with Image.open(ASSETS.parent / "art-source" / f"{name}-imagegen-master.png") as master:
            save(fitted_opening_cover(master), name)
    im,d=sheet()
    group(d,76,155,10,62)
    group(d,575,155,10,62,True,GOLD)
    save(im,"one-ten")
    im,d=sheet()
    group(d,55,136,11,55)
    pair(d,11,500,136,39)
    label(d,11,189,351,60)
    label(d,"10 + 1 = 11",686,327,56)
    save(im,"count-eleven")
    im,d=sheet()
    group(d,28,159,10,56,True,GOLD)
    spot(d,348,187,18,GOLD)
    for i in range(10):
        start=420+i*36
        d.rectangle((start,159,start+36,195),fill=TEAL,outline=INK,width=3)
    d.rectangle((830,159,866,195),fill=GOLD,outline=INK,width=3)
    d.line((365,181,390,181),fill=INK,width=8)
    d.polygon(((390,168),(412,181),(390,194)),fill=INK)
    label(d,"10 + 1",620,270,65)
    save(im,"ten-rod-and-unit")
    im,d=sheet((442,310))
    pair(d,11,35,70,38)
    label(d,"11 = 10 + 1",220,236,62)
    save(im,"eleven-pieces")
    im,d=sheet((442,310))
    abacus(d,11,142,28,1.02)
    save(im,"eleven-rods")
    for values in ((11,12,13),(14,15,16),(17,18,19)):
        im,d=sheet()
        for i,n in enumerate(values):
            x=42+306*i
            pair(d,n,x,63,23)
            abacus(d,n,x+70,155,.67)
            label(d,n,x+119,365,52)
        save(im,f"series-{values[0]}")
    im,d=sheet((442,330))
    label(d,"16",220,62,82)
    pair(d,16,38,151,32)
    save(im,"sixteen-pieces")
    im,d=sheet((442,330))
    abacus(d,16,141,35,1.06)
    save(im,"sixteen-rods")
    im,d=sheet()
    label(d,16,480,50,70)
    for i, counts in enumerate(((0,0),(1,0),(1,6))):
        x=85+300*i
        for j,count in enumerate(counts):
            cx=x+112*j
            d.line((cx,112,cx,346),fill=INK,width=5)
            for bead in range(count):
                spot(d,cx,327-bead*32,14,TEAL if j==0 else GOLD)
            label(d,(1,6)[j],cx,374,46)
        d.line((x-35,346,x+153,346),fill=INK,width=5)
    for x in (295,595):
        d.line((x-15,229,x+22,229),fill=INK,width=6)
        d.polygon(((x+13,217),(x+32,229),(x+13,241)),fill=INK)
    save(im,"draw-sixteen-stages")
    im,d=sheet()
    line(d,0,19,130)
    line(d,10,19,301,(13,17))
    save(im,"number-order")
    im,d=sheet()
    line(d,10,19,127,highlights=((12,10,TEAL),(12,19,GOLD)))
    line(d,10,19,310,highlights=((17,10,GOLD),(17,19,TEAL)))
    save(im,"number-distance")
    im,d=sheet()
    pair(d,14,50,75,31)
    pair(d,18,510,75,31)
    abacus(d,14,136,174,.73)
    abacus(d,18,598,174,.73)
    label(d,"14 < 18",490,386,48)
    save(im,"compare-four-eight")
    im,d=sheet()
    label(d,"13 = 10 + 3",251,363,49)
    label(d,"7 + 10 = 17",715,363,49)
    pair(d,13,80,137,34)
    group(d,522,137,7,34)
    group(d,750,137,10,34,True)
    save(im,"form-two-sums")
    im,d=sheet()
    for i,n in enumerate((10,14,18)):
        x=85+300*i
        for j in range(n):
            yy=286-j*9
            d.rounded_rectangle((x,yy,x+177,yy+13),radius=3,fill="#f8dfab",outline=INK,width=2)
        label(d,"?" if n==14 else n,x+88,351,48)
    save(im,"paper-estimate")
    im,d=sheet()
    for y, n in ((90,15),(218,18)):
        label(d,n,94,y+24,54)
        for i in range(n):
            x=155+i*43
            fill=GOLD if i<14 else TEAL
            d.rounded_rectangle((x,y,x+36,y+54),radius=4,fill=fill,outline=INK,width=3)
        d.line((155,y+70,750,y+70),fill=INK,width=5)
        label(d,14,453,y+103,40)
    save(im,"paper-estimate-check")
    im,d=sheet()
    d.rounded_rectangle((75,71,585,331),radius=32,fill="#fff7e8",outline=INK,width=7)
    positions = [(135+94*(i%5),149+105*(i//5)) for i in range(10)]
    positions.extend([(679,135),(794,217),(711,301)])
    train = Image.open(ASSETS / "life-toy-train.png").convert("RGBA")
    train = train.crop(train.getbbox())
    train.thumbnail((81,81), Image.Resampling.LANCZOS)
    for x,y in positions:
        im.paste(train,(x-train.width//2,y-train.height//2),train)
    label(d,10,330,364,44)
    label(d,3,738,364,44)
    save(im,"count-toy-trains")
    im,d=sheet()
    group(d,138,102,10,75,True)
    for x,y in ((677,111),(774,111),(724,196),(677,274),(774,274)):
        spot(d,x,y,27,GOLD)
    save(im,"quiz-count")
    im,d=sheet()
    abacus(d,17,368,62,1.32,False)
    save(im,"quiz-abacus")
    im,d=sheet()
    line(d,10,19,195,(16,))
    save(im,"quiz-neighbor")
    im,d=sheet()
    pair(d,12,77,123,34)
    pair(d,15,504,123,34)
    save(im,"quiz-compare")
    im,d=sheet()
    line(d,10,19,195)
    spot(d,433,124,14,RED)
    save(im,"quiz-near")
    for n in range(11,20):
        im,d=sheet((252,154))
        label(d,n,126,75,97)
        save(im,f"digit-{n}")
        if n>10:
            im,d=sheet((260,146))
            pair(d,n,15,47,21)
            save(im,f"quantity-{n}")
    for key,xdir in (("left",-1),("right",1),("same",0)):
        im,d=sheet((250,155))
        if xdir:
            x=125+xdir*73
            d.line((125-xdir*73,77,x,77),fill=INK,width=12)
            d.polygon(((x,77),(x-xdir*34,50),(x-xdir*34,104)),fill=INK)
        else:
            for y in (62,91):d.line((87,y,163,y),fill=INK,width=12)
        save(im,key)

if __name__=="__main__":
    render()
