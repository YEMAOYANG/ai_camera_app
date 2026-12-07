"""Draw the exact alignment diagrams from measured pixel coordinates."""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


ASSETS = Path(__file__).resolve().parent.parent / "assets"
PAPER = "#fff8e8"
INK = "#234743"
BLUE = "#3885a4"
ORANGE = "#d36a36"


def panel(size):
    image = Image.new("RGB", size, PAPER)
    return image, ImageDraw.Draw(image)


def common_start(draw, x, y, height):
    draw.line((x, y, x, y + height), fill=INK, width=8)


def paper_strip(draw, x, y, length, fill):
    draw.rectangle((x, y, x + length, y + 28), fill=fill, outline=INK, width=3)


def long_and_thick():
    image, draw = panel((850, 432))
    for left in (16, 437):
        draw.rounded_rectangle((left, 40, left + 396, 368), radius=20, outline=INK, width=4)
    paper_strip(draw, 80, 134, 274, BLUE)
    paper_strip(draw, 80, 238, 170, ORANGE)
    common_start(draw, 80, 81, 239)
    bottom, tick = 307, 36
    blue_top, orange_top = bottom - 2 * tick, bottom - 4 * tick
    draw.rectangle((530, blue_top, 635, bottom), fill=BLUE, outline=INK, width=4)
    draw.rectangle((680, orange_top, 793, bottom), fill=ORANGE, outline=INK, width=4)
    for top in (blue_top, orange_top):
        for x in range(508, 804, 15):
            draw.line((x, top, x + 8, top), fill=INK, width=3)
    draw.rounded_rectangle((455, orange_top - 13, 512, bottom + 19), radius=6,
                           fill='#f4d383', outline=INK, width=4)
    font = ImageFont.load_default(size=24)
    for division in range(5):
        line_y = bottom - division * tick
        draw.line((485, line_y, 511, line_y), fill=INK, width=4)
        draw.text((463, line_y), str(division), anchor='lm', font=font, fill=INK)
    draw.line((510, bottom, 806, bottom), fill=INK, width=8)
    image.crop((13, 36, 416, 371)).save(ASSETS / "length-aligned-v2.png")
    image.crop((431, 90, 835, 335)).save(ASSETS / "thickness-ruler-v2.png")


def alignment_quiz():
    for key, (first_left, second_left) in {"a": (65, 65), "b": (129, 39)}.items():
        image, draw = panel((380, 240))
        paper_strip(draw, first_left, 66, 225, BLUE)
        paper_strip(draw, second_left, 146, 164, ORANGE)
        common_start(draw, 65, 35, 172)
        image.save(ASSETS / f"quiz-align-{key}.png")
    image, draw = panel((380, 240))
    paper_strip(draw, 65, 66, 225, BLUE)
    draw.polygon([(55, 192), (207, 122), (219, 145), (66, 216)], fill=ORANGE, outline=INK, width=3)
    common_start(draw, 65, 35, 172)
    image.save(ASSETS / "quiz-align-c.png")


if __name__ == "__main__":
    long_and_thick()
    alignment_quiz()
