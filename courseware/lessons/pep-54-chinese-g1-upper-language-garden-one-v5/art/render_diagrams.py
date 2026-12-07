"""Draw exact quantity, glyph and order diagrams for the original lesson."""
from argparse import ArgumentParser
from math import cos, pi, sin
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, ImageOps

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "assets"
CREAM = "#fff6e5"
INK = "#273f46"
MINT = "#367f77"
RUST = "#a85238"


def output(name, image):
    image.save(ASSETS / (name + ".png"), optimize=True)


def flake(draw, x, y, size):
    for i in range(6):
        angle = i * pi / 3
        xend, yend = x + size * cos(angle), y + size * sin(angle)
        draw.line((x, y, xend, yend), fill="#327ca0", width=4)
        for turn in (-pi/4, pi/4):
            fork = angle + pi + turn
            draw.line((xend, yend, xend + size*.33*cos(fork), yend + size*.33*sin(fork)),
                      fill="#327ca0", width=3)


def count_card(count, snow):
    image = Image.new("RGB", (420, 280), "#f4fbff" if snow else "#fff3d9")
    draw = ImageDraw.Draw(image)
    step_x, step_y = 77, 87
    top = 62 if count > 5 else 126
    first_row = (count + 1) // 2
    for tick in range(count):
        row = int(tick >= first_row)
        col = tick - first_row if row else tick
        x, y = 58 + col * step_x, top + row * step_y
        if snow:
            flake(draw, x, y, 26)
        else:
            draw.ellipse((x-24, y-22, x+24, y+24), fill="#bb684a", outline="#813c2c", width=3)
            draw.ellipse((x-14, y-13, x-4, y-3), fill="#ecc1a2")
    return image


def board_snow_card(count):
    """Keep the moving card's snowflakes countable inside the stock token box."""
    image = Image.new("RGB", (300, 165), "#f4fbff")
    draw = ImageDraw.Draw(image)
    first_row = (count + 1) // 2
    for row_count, y in ((first_row, 45), (count - first_row, 120)):
        for i in range(row_count):
            x = 150 + (i - (row_count - 1) / 2) * 55
            for axis in range(3):
                angle = axis * pi / 3
                dx, dy = 22 * cos(angle), 22 * sin(angle)
                draw.line((x - dx, y - dy, x + dx, y + dy), fill="#327ca0", width=12)
    return image


def counting_positions(count):
    """Map each spoken number to the exact center of its snowflake."""
    first_row = 3 if count == 6 else 4
    return [
        (number + 1, 75 + 117 * column, 78 + 155 * row)
        for row, length in enumerate((first_row, 3))
        for column, number in enumerate(range(0 if row == 0 else first_row,
                                               length if row == 0 else count))
    ]


def counted_snowflakes(count):
    image = Image.new("RGB", (505, 325), "#f4fbff")
    draw = ImageDraw.Draw(image)
    font = ImageFont.load_default(size=64)
    for number, x, y in counting_positions(count):
        draw.rounded_rectangle((x-51,y-62,x+51,y+75), radius=18, fill="#fffef8", outline="#8ab9cc", width=4)
        for angle in (0, pi / 3, 2*pi / 3):
            dx, dy = 36*cos(angle), 36*sin(angle)
            draw.line((x-dx,y-15-dy,x+dx,y-15+dy),fill="#225972",width=14)
        draw.text((x,y+47), str(number), fill=INK, font=font, anchor="mm", stroke_width=1)
    return image


def later_number_words(font):
    image = Image.new("RGB", (1005, 360), CREAM)
    draw = ImageDraw.Draw(image)
    for group, count in enumerate((8, 9, 10)):
        left = 6 + 336 * group
        draw.rounded_rectangle((left, 8, left+321, 351), radius=22, fill="#fffef8", outline="#8ab9cc", width=6)
        first_row = (count + 1) // 2
        for row, length in enumerate((first_row, count - first_row)):
            for col in range(length):
                x = left + 160 + round((col - (length - 1) / 2) * 56)
                y = 73 + 100 * row
                for angle in (0, pi / 3, 2 * pi / 3):
                    dx, dy = 21 * cos(angle), 21 * sin(angle)
                    draw.line((x-dx,y-dy,x+dx,y+dy), fill="#225972", width=10)
        draw.text((left+160, 280), "八九十"[group], fill=INK, font=font, anchor="mm")
    return image


def number_strip(font):
    image = Image.new("RGB", (1140, 450), CREAM)
    draw = ImageDraw.Draw(image)
    for i, word in enumerate("六七八九十"):
        panel = count_card(i+6, True).resize((214, 144), Image.Resampling.LANCZOS)
        image.paste(panel, (12 + 226*i, 97))
        draw.text((119+226*i, 326), word, font=font, fill=INK, anchor="mm")
    return image


def glyph_card(text, font):
    image = Image.new("RGB", (360, 310), CREAM)
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle((24, 22, 336, 288), radius=32, fill="#fffcf2", outline="#dba478", width=5)
    draw.text((180, 155), text, font=font, fill=INK, anchor="mm")
    return image


def pairs(font):
    image = Image.new("RGB", (1080, 415), CREAM)
    draw = ImageDraw.Draw(image)
    for i, chars in enumerate(("人天","口田","日目")):
        x = 32+350*i
        draw.rounded_rectangle((x, 50, x+300, 300), 28, fill="#fffcf2", outline="#dba478", width=4)
        for j, char in enumerate(chars):
            draw.text((x+80+135*j, 170), char, font=font, fill=INK, anchor="mm")
    return image


def writing_models(font):
    image = Image.new("RGB", (1040, 390), CREAM)
    draw = ImageDraw.Draw(image)
    for i, char in enumerate("六七八十"):
        x, y, side = 33 + i*255, 70, 220
        draw.rectangle((x, y, x+side, y+side), fill="#fffdf5", outline="#b96b55", width=3)
        draw.line((x+side//2, y, x+side//2, y+side), fill="#d6bb9c", width=2)
        draw.line((x, y+side//2, x+side, y+side//2), fill="#d6bb9c", width=2)
        draw.text((x+side//2,y+side//2), char, fill=INK, font=font, anchor="mm")
    return image


def arrow(draw, points, color=MINT, thickness=10):
    (x0,y0),(x,y) = points[-2:]
    draw.line(points, fill=color, width=thickness, joint="curve")
    dx,dy=x-x0,y-y0
    distance=(dx*dx+dy*dy)**.5
    vx,vy=dx/distance,dy/distance
    draw.polygon([(x,y),(x-26*vx+12*vy,y-26*vy-12*vx),
                  (x-26*vx-12*vy,y-26*vy+12*vx)], fill=color)


def direction(points):
    image = Image.new("RGB", (320, 250), CREAM)
    arrow(ImageDraw.Draw(image), points)
    return image


def rules(font, small):
    image = Image.new("RGB", (940, 306), CREAM)
    draw = ImageDraw.Draw(image)
    draw.text((185,145),"十", fill=INK, font=font, anchor="mm")
    arrow(draw,[(300,100),(420,100)],MINT,9)
    arrow(draw,[(370,125),(370,245)],RUST,9)
    draw.text((690,145),"八",fill=INK,font=font,anchor="mm")
    arrow(draw,[(775,105),(745,185)],MINT,9)
    arrow(draw,[(795,105),(835,185)],RUST,9)
    draw.text((350,265),"先横后竖",font=small,fill=INK,anchor="mm")
    draw.text((750,265),"先撇后捺",font=small,fill=INK,anchor="mm")
    return image


def two_steps(left, right, background=CREAM):
    image = Image.new("RGB", (780, 408), background)
    for x, name in ((15, left), (411, right)):
        with Image.open(ASSETS / (name + ".png")) as source:
            uncut = ImageOps.contain(source.convert("RGB"), (350, 395), Image.Resampling.LANCZOS)
        image.paste(uncut, (x, (408-uncut.height)//2))
    arrow(ImageDraw.Draw(image), [(373,204),(403,204)],RUST,8)
    return image


def main():
    p = ArgumentParser()
    p.add_argument("--font", type=Path, required=True, help="Simplified Chinese regular Kai font")
    p.add_argument("--approved-actions", action="store_true",
                   help="Compose action pictures only once their original illustration tiles exist and are approved")
    args = p.parse_args()
    font = ImageFont.truetype(args.font, 130)
    glyph = ImageFont.truetype(args.font, 172)
    small = ImageFont.truetype(args.font, 38)
    ASSETS.mkdir(parents=True, exist_ok=True)
    for n in range(6,11):
        output("snow-"+str(n), board_snow_card(n))
    for n in range(6,9):
        output("beads-"+str(n), count_card(n,False))
    output("snow-number-strip",number_strip(font))
    output("snow-later-number-words", later_number_words(font))
    for count in (6,7):
        output(f"snow-count-walk-{count}", counted_snowflakes(count))
    output("shape-pairs",pairs(font))
    output("four-writing-models",writing_models(glyph))
    output("writing-rules",rules(font,small))
    for key,text in (("ri","日"),("mu","目"),("tian","田")):
        output("glyph-"+key,glyph_card(text,glyph))
    output("field-inside",glyph_card("田",glyph))
    output("stroke-across",direction([(62,125),(258,125)]))
    output("stroke-down",direction([(153,55),(153,207)]))
    output("stroke-slant",direction([(245,68),(88,202)]))
    if args.approved_actions:
        output("command-two-steps",two_steps("pencil-pick","pencil-drop"))
        output("order-correct",two_steps("yellow-pick","yellow-drop"))
        output("order-reverse",two_steps("yellow-drop","yellow-pick"))
        output("order-other",two_steps("ruler-pick","ruler-drop"))


if __name__ == "__main__":
    main()
