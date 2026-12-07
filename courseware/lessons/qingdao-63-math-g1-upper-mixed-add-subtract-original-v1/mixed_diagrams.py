"""Render the lesson's precise quantity diagrams and numeric answer cards."""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ASSETS = Path(__file__).with_name("assets")
INK = "#173c37"
PAPER = "#fffdf7"
CREAM = "#fff5df"
BLUE = "#28678c"
ORANGE = "#ac4d26"
GREEN = "#236f5b"
FONT = "/System/Library/Fonts/Supplemental/Arial Bold.ttf"


def card(name, paint, size=(960, 424)):
    image = Image.new("RGB", size, CREAM)
    paint(ImageDraw.Draw(image))
    image.save(ASSETS / f"{name}.png")


def frame(draw, bounds):
    draw.rounded_rectangle(bounds, radius=23, fill=PAPER, outline=INK, width=6)


def text(draw, point, label, size=65, color=INK):
    draw.text(point, str(label), fill=color, anchor="mm",
              font=ImageFont.truetype(FONT, size))


def arrow(draw, x, y):
    draw.line((x - 13, y, x + 11, y), fill=INK, width=8)
    draw.polygon(((x + 14, y), (x + 2, y - 12), (x + 2, y + 12)), fill=INK)


def token(draw, x, y, color, shape, size=23):
    box = (x - size, y - size, x + size, y + size)
    if shape == "circle":
        draw.ellipse(box, fill=color)
    elif shape == "triangle":
        draw.polygon(((x, y - size), (x - size, y + size), (x + size, y + size)),
                     fill=color)
    else:
        draw.rounded_rectangle(box, radius=5, fill=color)


def quantity(draw, left, top, tokens, shape, spacing=75):
    for i, color in enumerate(tokens):
        token(draw, left + i % 3 * spacing, top + i // 3 * 57, color, shape)


def timeline(draw, quantities, shape):
    for i, tokens in enumerate(quantities):
        x = 19 + 313 * i
        frame(draw, (x, 38, x + 296, 382))
        quantity(draw, x + 73, 89, tokens, shape)
        text(draw, (x + 148, 340), len(tokens), 60)
        if i < 2:
            arrow(draw, x + 305, 210)


def procedure(draw, source, shape):
    for i, (before, after, expression) in enumerate(source):
        x = 20 + 478 * i
        frame(draw, (x, 30, x + 442, 392))
        boxes = [(x + 38, 115), (x + 269, 115)]
        for (left, top), group in zip(boxes, (before, after)):
            quantity(draw, left, top, group, shape, spacing=58)
        arrow(draw, x + 221, 174)
        text(draw, (x + 221, 344), expression, 63)


def compare_orders(draw):
    for i, (expression, first, last) in enumerate((
        ("7 − 3 + 2", "7 − 3 = 4", "4 + 2 = 6"),
        ("2 + 6 − 3", "2 + 6 = 8", "8 − 3 = 5"),
    )):
        x = 20 + i * 478
        frame(draw, (x, 30, x + 442, 395))
        text(draw, (x + 221, 104), expression, 62)
        text(draw, (x + 221, 225), first, 53, BLUE)
        text(draw, (x + 221, 315), last, 53, GREEN)


def prompt(draw, initial, change1, change2, *, shape="circle", mask=False):
    frame(draw, (27, 27, 933, 397))
    quantity(draw, 101, 79, [BLUE] * initial, shape)
    text(draw, (176, 354), initial, 50)
    arrow(draw, 329, 190)
    arrow(draw, 631, 190)
    text(draw, (480, 198), change1, 90, BLUE)
    text(draw, (780, 198), "?" if mask else change2, 90, GREEN)


def choice(name, value):
    def paint(draw):
        frame(draw, (14, 14, 306, 160))
        text(draw, (160, 85), value, 80 if len(value) <= 2 else 47)
    card(name, paint, (320, 174))


def main():
    base7 = [BLUE] * 7
    left4 = base7[:4]
    final6 = left4 + [ORANGE] * 2
    base2 = [BLUE] * 2
    full8 = base2 + [ORANGE] * 6
    final5 = base2 + [ORANGE] * 3
    card("remove-arrive", lambda d: timeline(d, [base7, left4, final6], "square"))
    card("remove-arrive-steps", lambda d: procedure(
        d, [(base7, left4, "7 − 3 = 4"), (left4, final6, "4 + 2 = 6")], "square"))
    card("arrive-remove", lambda d: timeline(d, [base2, full8, final5], "triangle"))
    card("arrive-remove-steps", lambda d: procedure(
        d, [(base2, full8, "2 + 6 = 8"), (full8, final5, "8 − 3 = 5")], "triangle"))
    card("compare-orders", compare_orders)
    card("zero-empty", lambda d: procedure(
        d, [([BLUE], [BLUE] + [ORANGE] * 3, "1 + 3 = 4"),
            ([BLUE] + [ORANGE] * 3, [], "4 − 4 = 0")], "circle"))
    card("family-example", lambda d: timeline(d, [[BLUE] * 4, [BLUE] * 4 + [ORANGE] * 2,
         [BLUE] * 4 + [ORANGE]], "circle"))
    card("quiz-final", lambda d: prompt(d, 6, "+2", "−5", shape="triangle"))
    card("quiz-middle", lambda d: prompt(d, 9, "−2", "+1", shape="square"))
    card("quiz-expression", lambda d: timeline(
        d, [[BLUE] * 3, [BLUE] * 2, [BLUE] * 2 + [ORANGE] * 5], "circle"))
    card("quiz-zero", lambda d: prompt(d, 4, "+1", "−5", shape="square"))
    card("quiz-missing", lambda d: prompt(d, 8, "−5", "+2", shape="triangle"))
    options = {
        **{f"num-{n}": str(n) for n in (0, 1, 3, 4, 6, 7, 8, 10)},
        "exp-3m1p5": "3 − 1 + 5",
        "exp-3p1p5": "3 + 1 + 5",
        "exp-3p5m1": "3 + 5 − 1",
        "exp-3p2": "3 + 2",
        "exp-8p2": "8 + 2",
        "exp-3m2": "3 − 2",
    }
    for name, value in options.items():
        choice(name, value)


if __name__ == "__main__":
    main()
