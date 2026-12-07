"""Draw original exact quantity illustrations for 数数比比."""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

OUT = Path(__file__).parent / "assets"
INK = "#1d5c59"
PAPER = "#fff3d4"
TEAL = "#276d68"
WARM = "#c3513f"
SLOT = "#a18c66"
FONT = "/System/Library/Fonts/Supplemental/Arial Bold.ttf"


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


def numeral(di, value, x, y, size=32, color=INK):
    di.text((x, y), str(value), font=ImageFont.truetype(FONT, size), fill=color, anchor="mm")


def count_frame(di, left, top, placed):
    di.rounded_rectangle((left, top, left + 459, top + 111), 12, outline=SLOT, width=4)
    if placed:
        numeral(di, placed, left + 23, top + 56, 30)
    for item in range(5):
        x = left + 73 + item * 75
        incoming = item >= placed
        if incoming:
            dot(di, x, top + 29, 20)
        else:
            di.ellipse((x - 10, top + 19, x + 10, top + 39), outline=SLOT, width=3)
        di.rounded_rectangle((x - 26, top + 57, x + 26, top + 102), 8, outline=INK, width=4)
        if not incoming:
            dot(di, x, top + 79, 19)


def draw_count(di):
    # Each panel is a discrete before/after state. Its dots total five.
    for placed in range(6):
        row, col = divmod(placed, 2)
        count_frame(di, 12 + 478 * col, 9 + 123 * row, placed)
    di.line((41, 377, 919, 377), fill=SLOT, width=4)
    for x in (225, 395, 565, 735):
        dot(di, x, 417, 22)
        di.line((x, 444, x, 465), fill=INK, width=4)
        di.ellipse((x - 23, 471, x + 23, 517), outline=WARM, width=7)


def shell(di, identity, point):
    x, y = point
    dot(di, x, y, 28)
    numeral(di, identity, x, y - 1, 30, PAPER)


def draw_ten(di):
    before = [(65 + 79 * (v % 5), 171 + 101 * (v // 5)) for v in range(10)]
    after = [(552, 87), (552, 154), (552, 221), (552, 288), (627, 359),
             (703, 359), (779, 359), (854, 288), (854, 221), (854, 154)]
    di.rounded_rectangle((15, 18, 454, 401), 16, outline=SLOT, width=4)
    di.rounded_rectangle((504, 18, 945, 401), 16, outline=SLOT, width=4)
    di.line(after, fill=SLOT, width=6, joint="curve")
    for identity, (source, destination) in enumerate(zip(before, after, strict=True), 1):
        shell(di, identity, source)
        shell(di, identity, destination)
    # The separate first-move strip shows the originally occupied slot emptied.
    di.rounded_rectangle((232, 423, 728, 526), 15, outline=SLOT, width=4)
    di.rounded_rectangle((273, 439, 348, 511), 9, outline=INK, width=4)
    di.line((389, 477, 530, 477), fill=INK, width=7)
    di.polygon(((545, 477), (518, 462), (518, 492)), fill=INK)
    shell(di, 1, (618, 475))


def compare_pair_rows(di, candidate, reference, left, top, gap, radius, separation):
    for i in range(max(candidate, reference)):
        x = left + i * gap
        if i < min(candidate, reference):
            di.line((x, top + radius, x, top + separation - radius), fill=INK, width=6)
        if i < candidate:
            dot(di, x, top, radius, TEAL)
        if i < reference:
            dot(di, x, top + separation, radius, WARM)


def draw_compare(di):
    compare_pair_rows(di, 6, 4, 96, 70, 153, 32, 115)
    di.line((26, 246, 934, 246), fill=SLOT, width=4)
    for column, count in enumerate((2, 3, 4)):
        left = 16 + 314 * column
        di.rounded_rectangle((left, 266, left + 300, 508), 13, outline=SLOT, width=4)
        compare_pair_rows(di, count, 3, left + 47, 332, 67, 24, 108)


def draw_home_comparison(di):
    for i in range(6):
        dot(di, 83 + 105 * i, 130, 28, TEAL)
    for i in range(4):
        x = 83 + 105 * i
        dot(di, x, 280, 28, WARM)
        di.line((x, 163, x, 248), fill=INK, width=5)


def render_revised_teaching_figures():
    card("count-example", (960, 540), draw_count)
    card("ten-example", (960, 540), draw_ten)
    card("compare-teaching-v5", (960, 540), draw_compare)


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
    card("compare-example", (780, 394), draw_home_comparison)
    render_revised_teaching_figures()
    for key, counts in {"trays-example":[2,1,0],"trays-ready":[2,2,2],
                        "trays-odd":[2,1,2],"trays-extra":[2,2,3],
                        "quiz-trays-ok":[2,2],"quiz-trays-gap":[2,1],"quiz-trays-surplus":[2,3]}.items():
        trays(key,counts)


if __name__ == "__main__":
    main()
