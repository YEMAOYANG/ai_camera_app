"""Readable exact-count diagrams and day-grid writing paths for 1–5."""
from pathlib import Path
from math import atan2, cos, sin
from PIL import Image, ImageDraw, ImageFont, ImageOps

OUT = Path(__file__).parent / "assets"
PAPER = "#fff4d9"
INK = "#265b57"
ADDED = "#a94331"
GRID = "#ceac93"
PATHS = {
    1: [[(.68,.18),(.31,.83)]],
    2: [[(.24,.34),(.29,.24),(.38,.19),(.49,.18),(.61,.22),(.67,.32),(.64,.41),(.51,.56),(.25,.80),(.68,.80)]],
    3: [[(.24,.31),(.33,.21),(.49,.18),(.62,.23),(.66,.32),(.62,.42),(.48,.50),(.61,.56),(.67,.65),(.64,.76),(.53,.82),(.37,.82),(.25,.74)]],
    4: [[(.48,.18),(.24,.59),(.72,.59)],[(.67,.30),(.45,.82)]],
    5: [[(.42,.21),(.28,.49),(.43,.47),(.58,.52),(.66,.63),(.63,.75),(.54,.81),(.38,.83),(.26,.77)],[(.42,.21),(.73,.21)]],
}


def make(key, size, draw):
    im=Image.new("RGB",size,PAPER)
    draw(ImageDraw.Draw(im))
    im.save(OUT/f"{key}.png")


def beads(draw, count, previous=None):
    draw.line((22,85,458,85),fill="#98734d",width=5)
    for i in range(5):
        x=82+i*82
        draw.ellipse((x-27,58,x+27,112),fill=INK if i<count else PAPER,outline=INK,width=4)
        if i==previous:
            draw.ellipse((x-23,62,x+23,108),fill=ADDED)


def same_kind_discs(draw, count):
    # Both cards share the exact same positions. Only the second circle changes.
    draw.ellipse((75, 110, 195, 230), fill=INK)
    if count == 2:
        draw.ellipse((266, 132, 342, 208), fill=ADDED)
    draw.rounded_rectangle((404, 125, 493, 214), 8, fill="#805335")
    draw.polygon(((584, 106), (520, 219), (648, 219)), fill="#af7b41")


def review_beads(draw, count):
    centers = [125, 277, 429, 581, 733]
    draw.line((42, 205, 824, 205), fill="#98734d", width=9)
    for i, x in enumerate(centers):
        fill = (ADDED if i >= 3 else INK) if i < count else PAPER
        draw.ellipse((x-50, 155, x+50, 255), fill=fill, outline=INK, width=6)

def quantity(draw,count,kind):
    for i in range(count):
        x,y=49+(i%3)*79,51+(i//3)*77
        if kind=="square":
            draw.rounded_rectangle((x-23,y-22,x+23,y+22),7,fill=INK)
        elif kind=="triangle":
            draw.polygon(((x,y-24),(x+24,y+21),(x-24,y+21)),fill=INK)
        else:
            draw.ellipse((x-23,y-23,x+23,y+23),fill=INK)


def path_card(draw,n,first=False):
    ox,oy,width,height=45,20,190,252
    draw.rectangle((ox,oy,ox+width,oy+height),outline=GRID,width=4)
    draw.line((ox,oy+height//2,ox+width,oy+height//2),fill=GRID,width=3)
    segments=PATHS[n][:1] if first else PATHS[n]
    for j,stroke in enumerate(segments):
        xy=[(ox+round(x*width),oy+round(y*height)) for x,y in stroke]
        color=INK if j==0 else ADDED
        if n == 5 and j == 1:
            (start_x, y), (tip_x, _) = xy
            # Taper the enlarged line into the arrow so it leaves the tip visible.
            half_width = 12
            taper_x = tip_x - 25
            arrow_base_x = tip_x - 16
            draw.polygon((
                (start_x, y - half_width), (taper_x, y - half_width),
                (arrow_base_x, y - 5), (arrow_base_x, y + 6),
                (taper_x, y + half_width - 1), (start_x, y + half_width - 1),
            ), fill=color)
        else:
            draw.line(xy, fill=color, width=12, joint="curve")
        x,y=xy[0]
        draw.ellipse((x-9,y-9,x+9,y+9),fill="#e99b50",outline=color,width=3)
        x,y=xy[-1];prev=xy[-2];angle=atan2(y-prev[1],x-prev[0])
        draw.polygon([(x,y),*( (x-18*cos(angle+a),y-18*sin(angle+a)) for a in (-.47,.47))],fill=color)


def compose_illustrations():
    """Compose verified discrete crops without inferring quantities from generated boards."""
    keys = ("nature-story-backdrop", "one-disc-cut", "one-board-cut", "one-grass-cut",
            "marble-background", "marble-sprite")
    if not all((OUT / f"{key}.png").exists() for key in keys):
        return

    def opened(key):
        with Image.open(OUT / f"{key}.png") as img:
            return img.convert("RGBA")

    def place(canvas, asset, box, center):
        item = ImageOps.contain(asset, box)
        x, y = center
        canvas.alpha_composite(item, (x-item.width//2, y-item.height//2))

    story = ImageOps.fit(opened("nature-story-backdrop"), (760,420))
    paint = ImageDraw.Draw(story)
    for col, key in enumerate(keys[1:4], 1):
        left = 24+(col-1)*246
        paint.rounded_rectangle((left,223,left+225,397), 18, fill=PAPER, outline=GRID, width=4)
        item = opened(key)
        for n in range(col):
            place(story,item,(62,114),(left+(n+1)*225//(col+1),310))
    story.save(OUT / "nature-story.png", optimize=True)

    marble = ImageOps.fit(opened("marble-background"), (720,445))
    place(marble, opened("marble-sprite"), (116,116), (360,307))
    marble.save(OUT / "marble-cover.png", optimize=True)


def main():
    for count in (1, 2):
        make(f"same-kind-discs-{count}", (720, 345), lambda draw: same_kind_discs(draw, count))
    for count in (3, 4, 5):
        make(f"review-beads-{count}", (866, 410), lambda draw: review_beads(draw, count))
    for i in range(1,6):
        make(f"beads-{i}",(480,167),lambda d:beads(d,i,i-1 if i>1 else None))
        make(f"dots-{i}",(255,175),lambda d:quantity(d,i,"dot"))
        make(f"squares-{i}",(255,175),lambda d:quantity(d,i,"square"))
        make(f"triangles-{i}",(255,175),lambda d:quantity(d,i,"triangle"))
        make(f"write-{i}-full",(280,292),lambda d:path_card(d,i))
        if i in (4,5):
            make(f"write-{i}-first",(280,292),lambda d:path_card(d,i,True))
        make(f"digit-{i}",(192,192),lambda d:d.text((96,96),str(i),fill=INK,anchor="mm",font=ImageFont.load_default(size=126)))
    make("plain-grid",(280,292),lambda d:d.rectangle((45,20,235,272),outline=GRID,width=4))
    compose_illustrations()


if __name__=="__main__":
    main()
