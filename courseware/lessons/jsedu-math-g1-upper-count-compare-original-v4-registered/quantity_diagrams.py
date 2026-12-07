"""Draw original exact quantity illustrations for 数数比比."""
from pathlib import Path

from PIL import Image, ImageDraw

OUT = Path(__file__).parent / "assets"
INK = "#1d5c59"
PAPER = "#fff3d4"
TEAL = "#276d68"
WARM = "#c3513f"


def dot(draw, x, y, radius=15, shade=TEAL):
    draw.ellipse((x-radius, y-radius, x+radius, y+radius), fill=shade, outline=INK, width=2)


def card(name, size, render):
    im = Image.new("RGB", size, PAPER)
    render(ImageDraw.Draw(im))
    im.save(OUT / f"{name}.png")


def dots(count, draw):
    for i in range(count):
        row, col = divmod(i, 5)
        dot(draw, 31+col*42, 34+row*55, 12)


def place(draw, origin, coords, color):
    for x,y in coords:
        dot(draw, origin+x, y, 20, color)


def draw_count(di):
    for i in range(5):
        x=75+142*i
        dot(di,x,120,23)
        di.rounded_rectangle((x-29,188,x+29,249),12,outline=INK,width=4)
        dot(di,x,218,18)
    for i in range(4):
        x=167+135*i
        di.ellipse((x-24,310,x+24,358),outline=WARM,width=6)


def draw_ten(di):
    first = [(38+64*(v%5), 140+91*(v//5)) for v in range(10)]
    second = [(40,90),(40,145),(40,200),(40,255),(100,299),(160,299),(220,299),(280,255),(280,200),(280,145)]
    di.line((389,45,389,355),fill=INK,width=4)
    place(di,24,first,TEAL)
    place(di,425,second,TEAL)


def draw_compare(di):
    for i in range(6):
        dot(di,83+105*i,130,28,TEAL)
    for i in range(4):
        x=83+105*i
        dot(di,x,280,28,WARM)
        di.line((x,163,x,248),fill=INK,width=5)


def trays(name, counts):
    width=258*len(counts)+6
    def draw(di):
        for n,count in enumerate(counts):
            x=22+n*258
            di.rounded_rectangle((x,108,x+230,275),25,outline=INK,width=6)
            for i in range(2):
                cx=x+70+90*i
                di.ellipse((cx-35,157,cx+35,227),outline=INK,width=4)
                if i<count:
                    dot(di,cx,192,26,WARM)
            if count>2:
                dot(di,x+116,68,26,WARM)
    card(name,(width,394),draw)


def main():
    for n in range(1,11):
        card(f"dots-{n}",(230,124),lambda d: dots(n,d))
    for key,n in {"marks-3":3,"marks-5":5,"marks-6":6}.items():
        def marks(di):
            for i in range(n):
                x=38+(i%3)*65
                y=34+(i//3)*54
                di.ellipse((x-16,y-16,x+16,y+16),outline=WARM,width=4)
        card(key,(230,124),marks)
    for key,n in {"move-six":6,"move-seven":7,"move-five":5}.items():
        def bent(di):
            coords=[(45,22),(45,63),(45,103),(87,103),(129,103),(171,103),(171,63)]
            for x,y in coords[:n]:
                dot(di,x,y,11)
        card(key,(230,124),bent)
    # Give the three changed arrangements their own isolated figure assets.
    variants = {
        "q3-seven": [(39,34),(93,34),(147,34),(201,34),(39,98),(93,98),(147,98)],
        "q3-five": [(39,98),(90,76),(141,54),(192,32),(191,98)],
        "q3-six": [(39,33),(39,66),(39,99),(191,33),(191,66),(191,99)],
        "q4-reference": [(32,34),(90,34),(148,34),(206,34),(32,94),(90,94),(148,94)],
        "q4-eight": [(31,28),(31,69),(31,110),(87,110),(142,110),(198,110),(198,69),(198,28)],
        "q4-seven": [(49,28),(181,28),(49,67),(115,67),(181,67),(49,106),(181,106)],
        "q4-six": [(37,42),(114,42),(191,42),(57,94),(134,94),(211,94)],

    }
    for key, points in variants.items():
        def draw_variant(di):
            for x, y in points:
                dot(di, x, y, 12)
        card(key, (240,132), draw_variant)
    card("neutral-dots-card",(230,124),lambda d: d.rounded_rectangle((20,15,210,110),18,outline=INK,width=4))
    card("count-example",(780,394),draw_count)
    card("ten-example",(780,394),draw_ten)
    card("compare-example",(780,394),draw_compare)
    for key, counts in {"trays-example":[2,1,0],"trays-ready":[2,2,2],
                        "trays-odd":[2,1,2],"trays-extra":[2,2,3],
                        "quiz-trays-ok":[2,2],"quiz-trays-gap":[2,1],"quiz-trays-surplus":[2,3]}.items():
        trays(key,counts)


if __name__ == "__main__":
    main()
