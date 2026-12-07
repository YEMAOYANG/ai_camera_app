"""Render exact mathematical marks and arrange the sourced apple by count."""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ASSETS = Path(__file__).parent / "assets"
INK = "#173c37"
BLUE = "#21817a"
RUST = "#a84d32"
CREAM = "#fff7e4"


def font(size):
    return ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial Bold.ttf", size)


def panel(height=432, width=960):
    canvas = Image.new("RGB", (width, height), CREAM)
    return canvas, ImageDraw.Draw(canvas)


def label(pen, position, value, size=61, fill=INK):
    pen.text(position, str(value), font=font(size), fill=fill, anchor="mm")


def row(pen, x, y, count, color, shape="square", step=77):
    for i in range(count):
        left = x + i * step
        box = (left, y, left + 52, y + 52)
        if shape == "circle":
            pen.ellipse(box, fill=color)
        else:
            pen.rounded_rectangle(box, 7, fill=color)


def export(canvas, name):
    canvas.save(ASSETS / f"{name}.png")


def split(total):
    canvas, pen = panel()
    for left in range(1, 4):
        y = 26 + (left - 1) * 132
        right = total - left
        row(pen, 150, y, left, BLUE)
        row(pen, 439, y, right, RUST)
        pen.line((411, y - 2, 411, y + 55), fill=INK, width=6)
        label(pen, (304, y + 83), left, 39)
        label(pen, (595, y + 83), right, 39)
    export(canvas, f"split-{total}")


def apple_story():
    canvas, pen = panel()
    apple = Image.open(ASSETS / "orchard-fruit.png").convert("RGBA")
    apple.thumbnail((87, 87), Image.Resampling.LANCZOS)
    for x, count, color in ((71, 2, BLUE), (364, 5, RUST)):
        pen.rounded_rectangle((x - 19, 23, x + count * 100 + 13, 142), 25, outline=color, width=8)
        for i in range(count):
            canvas.paste(apple, (x + 100 * i, 37), apple)
        row(pen, x + 2, 149, count, color, step=100)
    pen.line((50, 218, 50, 240, 881, 240, 881, 218), fill=INK, width=9)
    label(pen, (480, 296), "2 + 5 = 7")
    label(pen, (480, 373), "5 + 2 = 7")
    export(canvas, "apple-story")


def removal():
    canvas, pen = panel()
    for y, removed, equation in ((44, range(0, 2), "7 − 2 = 5"), (235, range(2, 7), "7 − 5 = 2")):
        row(pen, 42, y, 2, BLUE)
        row(pen, 238, y, 5, RUST)
        for index in removed:
            x = 42 + 77 * index if index < 2 else 238 + 77 * (index - 2)
            pen.line((x - 5, y + 60, x + 58, y - 8), fill="white", width=13)
            pen.line((x - 5, y + 60, x + 58, y - 8), fill=INK, width=6)
        label(pen, (480, y + 114), equation, 55)
    export(canvas, "same-seven-remove")


def equal_and_unknown():
    canvas, pen = panel()
    row(pen, 169, 41, 3, BLUE)
    row(pen, 556, 41, 3, RUST)
    label(pen, (480, 187), "3 + 3 = 6")
    label(pen, (480, 315), "6 − 3 = 3")
    export(canvas, "equal-six")
    canvas, pen = panel()
    row(pen, 143, 94, 2, BLUE)
    pen.rounded_rectangle((340, 74, 768, 168), 15, outline=RUST, width=8)
    label(pen, (554, 120), "?", 60)
    pen.line((135, 201, 135, 235, 779, 235, 779, 201), fill=INK, width=9)
    label(pen, (457, 305), "7")
    export(canvas, "hidden-part")


def number_line(name, start, stop, equation):
    canvas, pen = panel()
    positions = [64 + 82 * index for index in range(11)]
    y = 258
    pen.line((positions[0], y, positions[-1], y), fill=INK, width=8)
    for index, x in enumerate(positions):
        pen.line((x, y - 22, x, y + 21), fill=INK, width=7)
        label(pen, (x, 307), index, 39)
    stride = 1 if stop > start else -1
    for number in range(start, stop, stride):
        a, b = positions[number], positions[number + stride]
        pen.arc((min(a, b), y - 95, max(a, b), y), 180, 360, fill=RUST, width=10)
        pen.polygon(((b, y - 43), (b - 22 * stride, y - 74), (b - 27 * stride, y - 43)), fill=RUST)
    if stop > start:
        for number in range(start):
            a, b = positions[number : number + 2]
            pen.arc((a, y - 95, b, y), 180, 360, fill=BLUE, width=10)
            pen.polygon(((b, y - 43), (b - 22, y - 74), (b - 27, y - 43)), fill=BLUE)
    x = positions[0 if stop > start else start]
    pen.ellipse((x - 11, y - 11, x + 11, y + 11), fill=BLUE)
    if stop > start:
        x = positions[start]
        pen.ellipse((x - 9, y - 9, x + 9, y + 9), fill=RUST)
    label(pen, (480, 83), equation)
    export(canvas, name)


def partitions_and_transfer():
    canvas, pen = panel()
    for i, color in enumerate((BLUE, BLUE, RUST, RUST, RUST, RUST)):
        row(pen, 184 + (i % 3) * 165, 52 + (i // 3) * 99, 1, color, "circle")
    label(pen, (300, 336), "2 + 4 = 6", 54)
    label(pen, (683, 336), "3 + 3 = 6", 54)
    export(canvas, "two-partitions")
    canvas, pen = panel()
    row(pen, 117, 56, 6, BLUE, "circle")
    row(pen, 117, 236, 6, RUST)
    for y in (56, 236):
        pen.line((105, y + 58, 174, y - 9), fill=INK, width=9)
    label(pen, (682, 176), "6 − 1 = 5", 60)
    export(canvas, "two-stories")


def family_grouping():
    canvas, pen = panel()
    row(pen, 145, 47, 7, BLUE, "circle", 92)
    for x in (89, 511):
        pen.rounded_rectangle((x, 165, x + 360, 350), 27, outline=INK, width=10)
    export(canvas, "home-seven")


def six_fact_family():
    canvas, pen = panel()
    row(pen, 148, 55, 1, BLUE)
    row(pen, 310, 55, 5, RUST)
    pen.line((108, 123, 108, 146, 718, 146, 718, 123), fill=INK, width=8)
    for x, y, equation in ((256, 224, "1 + 5 = 6"), (691, 224, "5 + 1 = 6"),
                           (256, 327, "6 − 1 = 5"), (691, 327, "6 − 5 = 1")):
        label(pen, (x, y), equation, 58)
    export(canvas, "six-fact-family")


def compare_new_remainders():
    canvas, pen = panel()
    label(pen, (278, 50), "7 − 3", 56)
    label(pen, (698, 50), "2 + 3", 56)
    label(pen, (278, 113), "4", 49)
    label(pen, (698, 113), "5", 49)
    label(pen, (489, 113), "<", 57)
    pen.line((62, 155, 902, 155), fill="#b9ab8a", width=5)
    for x, y, count, crossed, color, shape in ((82, 191, 6, (1, 4), BLUE, "square"),
                                               (154, 315, 7, (0, 3, 5), RUST, "circle")):
        step = 108
        row(pen, x, y, count, color, shape, step)
        for i in crossed:
            left = x + i * step
            emphasis = (shape == "square" and i == 1) or (shape == "circle" and i == 0)
            pen.line((left - 5, y + 58, left + 56, y - 5), fill="white", width=23 if emphasis else 14)
            pen.line((left - 5, y + 58, left + 56, y - 5), fill=INK, width=15 if emphasis else 7)
    export(canvas, "compare-results")


def quiz():
    for name, top, bottom, crossed in (("quiz-stagger", 4, 2, ()), ("quiz-cross", 4, 3, (0, 1, 2)),
                                        ("quiz-one-hidden", 1, 0, ()), ("quiz-matching", 3, 4, ())):
        canvas, pen = panel(300, 750)
        row(pen, 94, 45, top, BLUE, "circle" if bottom else "square", 95)
        row(pen, 142, 148, bottom, RUST, "square", 95)
        for i in crossed:
            x = 94 + 95 * i
            pen.line((x - 4, 105, x + 58, 41), fill=INK, width=10)
        if not bottom:
            pen.rounded_rectangle((281, 137, 644, 220), 14, outline=RUST, width=7)
            label(pen, (462, 178), "?", 50)
            pen.line((70, 228, 70, 250, 645, 250, 645, 228), fill=INK, width=8)
            label(pen, (360, 275), "7", 36)
        export(canvas, name)
    canvas, pen = panel(300, 750)
    label(pen, (181, 150), "6 − 4", 70)
    label(pen, (567, 150), "7 − 4", 70)
    pen.rounded_rectangle((332, 109, 418, 191), 14, outline=RUST, width=6)
    export(canvas, "quiz-compare")
    for value in (*range(0, 8), "<", "=", ">"):
        canvas, pen = panel(165, 240)
        pen.rounded_rectangle((8, 8, 232, 157), 21, fill="#f6e3ae", outline=INK, width=9)
        label(pen, (120, 84), value, 115)
        export(canvas, {"<": "less", "=": "equal", ">": "greater"}.get(value, f"number-{value}"))


if __name__ == "__main__":
    for number in (6, 7):
        split(number)
    apple_story()
    removal()
    equal_and_unknown()
    number_line("line-add", 2, 7, "2 + 5 = 7")
    number_line("line-subtract", 7, 5, "7 − 2 = 5")
    partitions_and_transfer()
    family_grouping()
    six_fact_family()
    compare_new_remainders()
    quiz()
