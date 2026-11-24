"""Draw the two states of the six-plus-seven counters in one worked example."""

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


SIZE = (760, 240)
PAPER = "#fff2d5"
BOARD = "#f5e9c6"
PINE = "#284c3c"
ORANGE = "#dc8c50"
GREEN = "#8caf82"
VACATED = "#b1aa8f"

LEFT_BOX = tuple((x, y, ORANGE) for y in (71, 144) for x in (74, 138, 202))
RIGHT_BOX = tuple((x, 71, GREEN) for x in (286, 351, 416, 481)) + tuple(
    (x, 144, GREEN) for x in (286, 351, 416)
)
REMAINING = RIGHT_BOX[:4]
TAKEN = LEFT_BOX + RIGHT_BOX[4:]
TAKEN_POSITIONS = tuple((x, y) for y in (61, 115, 169) for x in (618, 668, 718))


def counter_bounds(x, y, radius):
    return (x - radius, y - radius, x + radius, y + radius)


def draw_counters(draw, counters, radius):
    for x, y, color in counters:
        draw.ellipse(counter_bounds(x, y, radius), fill=color, outline=PINE, width=4)


def draw_number(draw, number, x, y, size):
    draw.text((x, y), str(number), font=ImageFont.load_default(size=size), fill=PINE, anchor="mm",
              stroke_width=1)


def new_board():
    image = Image.new("RGB", SIZE, PAPER)
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle((13, 12, 536, 222), radius=25, fill=BOARD, outline=PINE, width=6)
    return image, draw


def two_boxes():
    image, draw = new_board()
    draw.rounded_rectangle((38, 34, 235, 173), radius=16, outline="#a66c42", width=3)
    draw.rounded_rectangle((250, 34, 512, 173), radius=16, outline="#6a8464", width=3)
    draw_counters(draw, LEFT_BOX, 22)
    draw_counters(draw, RIGHT_BOX, 22)
    draw_number(draw, len(LEFT_BOX), 137, 196, 34)
    draw_number(draw, len(RIGHT_BOX), 381, 196, 34)
    draw.line((551, 117, 594, 117), fill=PINE, width=6)
    draw.polygon(((589, 102), (610, 117), (589, 132)), fill=PINE)
    draw_number(draw, len(LEFT_BOX) + len(RIGHT_BOX), 678, 117, 60)
    return image


def take_once():
    image, draw = new_board()
    for x, y, _ in TAKEN:
        slot = counter_bounds(x, y, 22)
        for start in range(0, 360, 60):
            draw.arc(slot, start, start + 34, fill=VACATED, width=3)
    draw.rounded_rectangle((252, 37, 514, 105), radius=21, outline=PINE, width=3)
    draw_counters(draw, REMAINING, 22)
    draw_number(draw, len(REMAINING), 383, 193, 45)

    draw.line((541, 117, 580, 117), fill=PINE, width=6)
    draw.polygon(((574, 102), (595, 117), (574, 132)), fill=PINE)
    draw.rounded_rectangle((593, 23, 744, 221), radius=20, fill="#f5debd", outline="#9b6642", width=4)
    draw_counters(draw, ((x, y, token[2]) for (x, y), token in zip(TAKEN_POSITIONS, TAKEN)), 16)
    draw_number(draw, len(TAKEN), 668, 197, 27)
    return image


if __name__ == "__main__":
    assets = Path(__file__).resolve().parents[1] / "assets"
    two_boxes().save(assets / "apply-combine-boxes.png", optimize=True)
    take_once().save(assets / "apply-take-nine-once.png", optimize=True)
