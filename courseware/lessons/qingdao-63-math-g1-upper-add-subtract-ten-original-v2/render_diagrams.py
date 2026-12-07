"""Render exact quantities and coordinates for the ten-arithmetic lesson."""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).parent
ASSETS = ROOT / "assets"
PAPER, PANEL, INK = "#faefd9", "#fff9e9", "#29483d"
SAGE, CLAY, LINE = "#599177", "#bc6b50", "#d5b98f"
WIDTH, HEIGHT = 940, 440
FONT = "/System/Library/Fonts/Supplemental/Arial Bold.ttf"


def paper(size=(WIDTH, HEIGHT)):
    image = Image.new("RGB", size, PAPER)
    return image, ImageDraw.Draw(image)


def write(draw, xy, value, size=52, ink=INK):
    draw.text(xy, str(value), font=ImageFont.truetype(FONT, size), fill=ink, anchor="mm")


def save(image, name):
    image.save(ASSETS / f"{name}.png")


def card(draw, xyxy, fill=PANEL):
    draw.rounded_rectangle(xyxy, radius=18, fill=fill, outline=LINE, width=4)


def pips(draw, count, center, columns=5, gap=38, radius=12, color=SAGE):
    x, y = center
    rows = (count + columns - 1) // columns
    for row in range(rows):
        length = min(columns, count - row * columns)
        py = y + (row - (rows - 1) / 2) * gap
        for col in range(length):
            px = x + (col - (length - 1) / 2) * gap
            draw.ellipse((px - radius, py - radius, px + radius, py + radius), fill=color, outline=INK, width=3)


def arrow(draw, x0, y, x1):
    draw.line((x0, y, x1 - 22, y), fill=CLAY, width=9)
    draw.polygon(((x1, y), (x1 - 26, y - 16), (x1 - 26, y + 16)), fill=CLAY)


def split_illustration():
    image, draw = paper()
    for panel_x, small in ((20, 1), (500, 2)):
        card(draw, (panel_x, 42, panel_x + 420, 388))
        for x, count, color in ((panel_x + 91, small, SAGE), (panel_x + 296, 10 - small, CLAY)):
            card(draw, (x - 79, 104, x + 79, 274), fill="#f6efce" if color == SAGE else "#f5dfca")
            pips(draw, count, (x, 190), columns=3, gap=48, radius=17, color=color)
            write(draw, (x, 310), count, 68)
    arrow(draw, 449, 190, 487)
    save(image, "split-ten")


def record_table():
    image, draw = paper()
    card(draw, (24, 66, 916, 372))
    draw.line((24, 218, 916, 218), fill=LINE, width=5)
    for n in range(1, 6):
        x = 112 + (n - 1) * 179
        if n > 1:
            divider = x - 89
            draw.line((divider, 68, divider, 369), fill=LINE, width=4)
        write(draw, (x, 143), n, 89)
        write(draw, (x, 290), 10 - n, 89)
    save(image, "record-ten")


def reciprocal_examples():
    image, draw = paper()
    for n, x, shade in ((3, 244, SAGE), (7, 684, CLAY)):
        card(draw, (x - 164, 17, x + 164, 170))
        for row in range((n + 3) // 4):
            length = min(4, n - row * 4)
            y = 94 if n < 5 else 67 + row * 54
            for column in range(length):
                cx = x + (column - (length - 1) / 2) * 55
                draw.rounded_rectangle((cx - 17, y - 20, cx + 17, y + 20), 5, fill=shade, outline=INK, width=3)
    equations = (("3+7=10", 225, 254), ("7+3=10", 225, 359), ("10−3=7", 710, 254), ("10−7=3", 710, 359))
    for formula, x, y in equations:
        write(draw, (x, y), formula, 70)
    save(image, "read-four")
    image, draw = paper()
    for y, shade in ((110, SAGE), (247, CLAY)):
        card(draw, (45, y - 53, 436, y + 53))
        pips(draw, 5, (241, y), gap=63, radius=20, color=shade)
    write(draw, (683, 116), "5+5=10", 76)
    write(draw, (683, 250), "10−5=5", 76)
    save(image, "equal-groups")


def mental_pairs():
    image, draw = paper()
    for y, values in ((98, (4, 6)), (243, (3, 6, 4))):
        for i, count in enumerate(values):
            x = 118 + 167 * i
            card(draw, (x - 61, y - 54, x + 61, y + 54))
            pips(draw, count, (x, y), columns=3, gap=31, radius=10)
    write(draw, (670, 99), "4+6=10", 66)
    write(draw, (670, 241), "3+6=9", 66)
    card(draw, (471, 335, 904, 423))
    write(draw, (581, 382), "10−2", 55)
    write(draw, (789, 382), "8 > 7", 62)
    save(image, "mental-pairs")


def digit_cards():
    for text, key in [*((str(n), f"n{n}") for n in range(1, 11)), ("<", "less"), ("=", "equal"), (">", "greater")]:
        image, draw = paper((320, 240))
        card(draw, (12, 12, 307, 227))
        write(draw, (160, 116), text, 154)
        save(image, key)
    image, draw = paper()
    for x, count in ((227, 5), (697, 4)):
        card(draw, (x - 191, 72, x + 191, 354))
        pips(draw, count, (x, 213), columns=3, gap=95, radius=28)
    save(image, "quiz-shells")


def sprite(image, prop, center, size):
    prop = prop.copy()
    prop.thumbnail(size, Image.Resampling.LANCZOS)
    x, y = center
    image.paste(prop, (round(x - prop.width / 2), round(y - prop.height / 2)), prop)


def grid(image, prop, count, center, step, size, columns=5):
    x, y = center
    rows = (count + columns - 1) // columns
    for row in range(rows):
        length = min(columns, count - row * columns)
        for col in range(length):
            sprite(image, prop, (x + (col - (length - 1) / 2) * step[0],
                                 y + (row - (rows - 1) / 2) * step[1]), size)


def story_images(props):
    stool, box, medal, spoon, lantern, spool = props
    image, draw = paper()
    for x, count in ((230, 8), (720, 2)):
        card(draw, (x - 210, 39, x + 210, 400))
        grid(image, stool, count, (x, 220), (91, 150), (80, 117), columns=4)
    save(image, "quiz-seats")

    image, draw = paper()
    sprite(image, box, (640, 241), (420, 250))
    grid(image, spool, 3, (227, 241), (119, 113), (96, 130), columns=3)
    write(draw, (639, 58), "?", 88)
    save(image, "quiz-cubby")

    image, draw = paper()
    card(draw, (25, 22, 805, 418))
    for i in range(10):
        center = 107 + (i % 5) * 142, 117 + (i // 5) * 202
        sprite(image, lantern, center, (82, 135))
        if i in (4, 9):
            x, y = center
            draw.ellipse((x - 57, y - 76, x + 57, y + 76), outline=CLAY, width=8)
            arrow(draw, x + 53, y, 924)
    save(image, "quiz-lantern")

    image, draw = paper()
    card(draw, (18, 44, 426, 391))
    grid(image, medal, 10, (216, 218), (73, 133), (64, 106))
    arrow(draw, 434, 229, 491)
    card(draw, (505, 23, 915, 231))
    grid(image, medal, 7, (708, 129), (165 / 2, 91), (56, 71), columns=4)
    sprite(image, box, (709, 329), (365, 198))
    grid(image, medal, 3, (710, 264), (63, 63), (50, 50), columns=3)
    save(image, "take-away")

    image, draw = paper()
    card(draw, (57, 42, 882, 400))
    grid(image, spoon, 10, (470, 217), (141, 154), (110, 126))
    save(image, "say-story")


def load_props():
    path = ROOT / "art-source" / "ten-arithmetic-props.original.png"
    if not path.is_file():
        return None
    with Image.open(path) as master:
        if master.size != (1536, 1024) or master.mode != "RGBA":
            raise ValueError("Unrecognized transparent art master.")
        props = []
        for top, bottom in ((0, 532), (532, 1024)):
            for left, right in ((0, 512), (512, 1024), (1024, 1536)):
                cell = master.crop((left, top, right, bottom))
                alpha = cell.getchannel("A").point(lambda level: 0 if level < 17 else level)
                bounds = alpha.getbbox()
                if bounds is None:
                    raise ValueError("Empty prop slot in the approved artwork.")
                cell.putalpha(alpha)
                props.append(cell.crop(bounds))
    return props


if __name__ == "__main__":
    split_illustration()
    record_table()
    reciprocal_examples()
    mental_pairs()
    digit_cards()
    approved_props = load_props()
    if approved_props is not None:
        story_images(approved_props)
