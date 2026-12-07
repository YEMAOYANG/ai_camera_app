"""Draw the exact alignment diagrams from measured pixel coordinates."""
from pathlib import Path

from PIL import Image, ImageDraw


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
    draw.rectangle((494, 218, 615, 307), fill=BLUE, outline=INK, width=4)
    draw.rectangle((659, 152, 780, 307), fill=ORANGE, outline=INK, width=4)
    draw.line((464, 307, 806, 307), fill=INK, width=8)
    image.save(ASSETS / "compare-diagram.png")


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
