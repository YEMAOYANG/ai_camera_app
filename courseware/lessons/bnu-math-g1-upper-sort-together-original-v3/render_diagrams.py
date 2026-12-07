"""Generate exact visual classification examples and assessment alternatives."""
from pathlib import Path
from PIL import Image, ImageDraw

PAPER = "#fff5dc"
INK = "#273e36"
PALETTE = {"red": "#d65842", "green": "#388354", "blue": "#3381ad", "yellow": "#e4af35"}
BOOKS = ("red-book", "green-book", "red-pad", "green-pad")
PENS = ("red-eraser", "blue-eraser", "red-plain", "blue-plain")
SHAPES = ("red-circle", "green-circle", "blue-circle", "red-square", "green-square",
          "blue-square", "red-triangle", "green-triangle", "blue-triangle")
UTILITY = ("apple", "pear", "cup", "bowl")
MARKET = ("apple", "pear", "carrot", "greens", "bottle", "carton")


def glyph(draw, x, y, r, name):
    parts = name.split("-")
    color = PALETTE.get(parts[0], "#8c4f39")
    kind = parts[-1]
    def rect(a, b, c, d, fill, radius=0):
        box = (x+a*r, y+b*r, x+c*r, y+d*r)
        draw.rounded_rectangle(box, radius=r*radius, fill=fill) if radius else draw.rectangle(box, fill=fill)
    def line(points, color, width=.09):
        draw.line([(x+a*r, y+b*r) for a,b in points], fill=color, width=max(2,round(r*width)))
    def ellipse(a,b,c,d,fill):
        draw.ellipse((x+a*r,y+b*r,x+c*r,y+d*r),fill=fill)
    if kind in ("circle", "square", "triangle"):
        if kind=="circle": ellipse(-.87,-.87,.87,.87,color)
        if kind=="square": rect(-.79,-.79,.79,.79,color,.04)
        if kind=="triangle":
            draw.polygon(((x,y-.91*r),(x-.90*r,y+.77*r),(x+.9*r,y+.77*r)),fill=color)
    elif kind in ("book", "pad"):
        rect(-.72,-.91,.74,.88,color,.12)
        rect(-.63,.65,.69,.84,"#e7cd9d")
        rect(-.61,-.78,-.48,.63,INK)
        if kind=="book":
            rect(-.31,-.56,.53,.16,"#f6dfb3",.07)
            ellipse(-.14,-.42,.36,.04,INK)
        else:
            for offset in (-.47,-.17,.13,.43):
                line([(-.27,offset),(.53,offset)],"#fff8e5",.07)
    elif kind in ("eraser","plain"):
        rect(-.27,-.65,.27,.60,color,.08)
        draw.polygon(((x-.27*r,y+.56*r),(x+.27*r,y+.56*r),(x,y+.94*r)),fill="#d7a162")
        draw.polygon(((x-.08*r,y+.83*r),(x+.08*r,y+.83*r),(x,y+.94*r)),fill=INK)
        rect(-.27,-.78,.27,-.60,"#acb7b7" if kind=="eraser" else color)
        if kind=="eraser":rect(-.27,-.96,.27,-.74,"#ff99ae",.05)
    elif kind in ("apple","pear"):
        ellipse(-.68,-.36,.71,.73,PALETTE["red"] if kind=="apple" else PALETTE["green"])
        if kind=="pear":ellipse(-.36,-.68,.46,.38,PALETTE["green"])
        line([(0,-.62),(.12,-.88)],INK,.14)
        ellipse(.1,-.84,.52,-.65,PALETTE["green"])
    elif kind=="cup":
        ellipse(.29,-.45,.91,.35,PALETTE["blue"])
        ellipse(.42,-.29,.72,.19,PAPER)
        rect(-.62,-.62,.48,.70,PALETTE["blue"],.13)
        ellipse(-.62,-.64,.48,-.37,"#c8e1e3")
    elif kind=="bowl":
        draw.pieslice((x-.86*r,y-.77*r,x+.86*r,y+.70*r),0,180,fill=PALETTE["blue"])
        ellipse(-.8,-.23,.8,.08,"#c8e1e3")
    elif kind=="carrot":
        draw.polygon(((x-.62*r,y-.4*r),(x+.24*r,y-.48*r),(x+.48*r,y+.88*r)),fill="#dc7b38")
        line([(-.35,-.39),(-.55,-.85)],PALETTE["green"],.24)
    elif kind=="greens":
        ellipse(-.79,-.60,.45,.53,PALETTE["green"])
        ellipse(-.29,-.84,.67,.61,"#63a553")
    elif kind=="bottle":
        rect(-.49,-.45,.49,.81,PALETTE["blue"],.12)
        rect(-.24,-.84,.24,-.40,PALETTE["green"],.08)
    elif kind=="carton":
        rect(-.56,-.44,.55,.79,PALETTE["yellow"],.04)
        draw.polygon(((x-.56*r,y-.44*r),(x-.33*r,y-.78*r),(x+.36*r,y-.78*r),(x+.56*r,y-.44*r)),fill=INK)
    else:
        raise ValueError(name)


def grouped(piles, labels=None):
    image=Image.new("RGB",(900,510),PAPER)
    draw=ImageDraw.Draw(image)
    width=884/len(piles)
    for index,pile in enumerate(piles):
        left=8+width*index
        draw.rounded_rectangle((left+8,40,left+width-8,470),radius=28,fill="#fffafa",outline="#ceb888",width=8)
        cols=min(len(pile),3 if len(pile)==9 else 2)
        for i,name in enumerate(pile):
            x=left+width*((.25,.5,.75)[i%cols] if cols==3 else .5 if cols==1 else .28 if i%cols==0 else .72)
            rows=(len(pile)+cols-1)//cols
            y=255 if rows==1 else 135+(i//cols)*240/(rows-1)
            glyph(draw,x,y,min(width*.16,54 if rows>=3 else 78),name)
        if labels:
            glyph(draw,left+width*.5,44,27,labels[index])
    return image


def single(name):
    image=Image.new("RGB",(220,220),PAPER)
    glyph(ImageDraw.Draw(image),110,111,89,name)
    return image


SHELVES={
 "books-subject":[BOOKS[::2],BOOKS[1::2]], "books-use":[BOOKS[:2],BOOKS[2:]],
 "books-mixed":[(BOOKS[0],BOOKS[3]),(BOOKS[1],BOOKS[2])],
 "pens-tips":[PENS[:2],PENS[2:]], "pens-color":[PENS[::2],PENS[1::2]],
 "pens-wrong":[(PENS[0],PENS[3]),(PENS[1],PENS[2])],
 "shapes-colors":[SHAPES[::3],SHAPES[1::3],SHAPES[2::3]],
 "shapes-shapes":[SHAPES[:3],SHAPES[3:6],SHAPES[6:]],
 "shapes-twogroups":[SHAPES[:3],SHAPES[3:]],
 "utility-right":[UTILITY[:2],UTILITY[2:]],
 "utility-mixed":[UTILITY[::2],UTILITY[1::2]],
 "utility-missed":[UTILITY[:2],UTILITY[2:3]],
 "market-right":[MARKET[:2],MARKET[2:4],MARKET[4:]],
 "market-wrong":[(MARKET[0],MARKET[3]),(MARKET[1],MARKET[2]),MARKET[4:]],
 "market-missed":[MARKET[:2],MARKET[2:4],MARKET[4:5]],
 "two-colors":[(SHAPES[0],SHAPES[3]),(SHAPES[1],SHAPES[4])],
 "two-shapes":[SHAPES[:2],SHAPES[3:5]],
 "two-mixed":[(SHAPES[0],SHAPES[4]),(SHAPES[1],SHAPES[3])],
 "check-two":[(SHAPES[0],SHAPES[4]),(SHAPES[1],SHAPES[3])],
 "check-three":[(SHAPES[0],SHAPES[1]),(SHAPES[3],SHAPES[4]),(SHAPES[6],SHAPES[7])],
 "check-missing":[(SHAPES[0],),(SHAPES[3],SHAPES[4]),(SHAPES[6],SHAPES[7])],
}
SOURCE_ORDER = (8, 1, 3, 2, 6, 4, 7, 0, 5)
COLOR_PASS_A = ((0,3,6), (1,4,7), (2,5,8))
COLOR_PASS_B = ((5,8,2), (6,0,3), (7,1,4))


def same_standard_diagram():
    """Two placements of the exact same cards grouped by the same property."""
    image=Image.new("RGB",(900,510),PAPER)
    draw=ImageDraw.Draw(image)
    for row, partition in enumerate((COLOR_PASS_A,COLOR_PASS_B)):
        y=130+245*row
        for column,indices in enumerate(partition):
            left=column*300+18
            draw.rounded_rectangle((left,y-83,left+263,y+82),radius=17,
                                   fill="#fffafa",outline="#ceb888",width=7)
            for offset,index in enumerate(indices):
                glyph(draw,left+51+80*offset,y,33,SHAPES[index])
    return image


def draw_assets():
    return {"shapes-original":grouped([tuple(SHAPES[i] for i in SOURCE_ORDER)]),
            "same-standard":same_standard_diagram(),
            **{key:grouped(p) for key,p in SHELVES.items()},
            **{key:single(key) for key in (*BOOKS,*PENS,*SHAPES,*UTILITY,*MARKET)}}


if __name__=="__main__":
    target=Path(__file__).with_name("assets")
    for name, image in draw_assets().items():
        image.save(target / (name+".png"), optimize=True)


def render_generated_art(source, destination):
    """Crop the two source boards; preserve authored teaching-diagram bytes."""
    def crop(sheet, column, row):
        with Image.open(source/f"{sheet}.png") as image:
            width, height = image.size
            left, top = column * width / 2, row * height / 2
            return image.crop((round(left+width*.018),round(top+height*.018),
                               round(left+width*.482),round(top+height*.482))).convert("RGB")

    def cutout(image):
        alpha = Image.new("L", image.size, 255)
        alpha.putdata([1 if r>222 and g>202 and b>160 and 9 < r-b < 83 else 255
                       for r,g,b in image.get_flattened_data()])
        ImageDraw.floodfill(alpha,(0,0),0)
        alpha=alpha.point(lambda pixel: 0 if pixel==0 else 255)
        image.putalpha(alpha)
        return image.crop(alpha.getbbox())

    for name,col,row in (("sorting-opening",0,0),("sorting-room",1,0),("shape-water",0,1)):
        image=crop("sorting-scenes",col,row)
        image.thumbnail((720,540))
        image.save(destination/f"{name}.png",optimize=True)
    for name,col,row in (("sorting-cart",0,0),("sorting-boat",1,0),("sort-badge",0,1)):
        image=cutout(crop("sorting-props",col,row))
        if name=="sorting-boat":
            image=image.transpose(Image.Transpose.ROTATE_270)
        image.thumbnail((520,520))
        image.save(destination/f"{name}.png",optimize=True)
