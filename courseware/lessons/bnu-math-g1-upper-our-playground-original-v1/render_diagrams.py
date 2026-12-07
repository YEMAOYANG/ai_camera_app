"""Exact comparison, measurement, and count diagrams for the playground lesson."""

from pathlib import Path

from PIL import Image, ImageDraw, ImageOps


ROOT = Path(__file__).resolve().parent
CREAM, PAPER, INK = "#fff4de", "#fffaf0", "#263c35"
GREEN, ORANGE, BLUE = "#2c7855", "#b95e2d", "#397c9b"
LINE, SHADE = "#6b6150", "#c1b7a6"
SIZE = (420, 280)


def card():
    image = Image.new("RGB", SIZE, CREAM)
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle((9, 9, 411, 271), radius=19, fill=PAPER, outline="#d6c9a9", width=3)
    return image, draw


def person(draw, x, floor, height, clothing, lifted=False):
    """Measured head and foot locations stay exact regardless of figure color."""
    head = floor - height - (12 if lifted else 0)
    radius = 11
    draw.ellipse((x - radius, head, x + radius, head + radius * 2), fill="#e8a970", outline=INK, width=2)
    shoulders, hips = head + 24, floor - 29
    draw.rounded_rectangle((x - 15, shoulders, x + 15, hips), radius=8, fill=clothing, outline=INK, width=2)
    ankle = floor - (15 if lifted else 3)
    draw.line((x - 6, hips - 1, x - 8, ankle), fill=INK, width=5)
    draw.line((x + 6, hips - 1, x + 8, ankle), fill=INK, width=5)
    for delta in (-8, 8):
        heel = floor - (17 if lifted else 2)
        draw.line((x + delta - 3, heel, x + delta + (12 if lifted else 7), floor), fill=INK, width=4)


def height_diagram(kind):
    image, draw = card()
    draw.line((52, 230, 368, 230), fill=LINE, width=4)
    if kind == "step":
        draw.rectangle((237, 194, 314, 229), fill="#dbc399", outline=LINE, width=3)
    floor = 194 if kind == "step" else 230
    person(draw, 141, 230, 132 if kind == "blue-short" else 157, BLUE)
    person(draw, 272, floor, 166 if kind == "blue-short" else 133, ORANGE, lifted=kind == "tip")
    return image


def rope_diagram(kind):
    image, draw = card()
    start_a, start_b = (104, 65) if kind == "offset" else (72, 72)
    end_b = {"same": 330, "green-short": 330}.get(kind, 262)
    end_a = 251 if kind == "green-short" else 330
    ropes = [(start_a, end_a, 102, GREEN), (start_b, end_b, 174, ORANGE)]
    if kind not in {"bend", "offset"}:
        draw.line((72, 61, 72, 218), fill=LINE, width=4)
    for x1, x2, y, color in ropes:
        points = [(x1, y), (x1 + 64, y + 20), (x1 + 121, y - 18), (x2, y)] if kind == "bend" else [(x1, y), (x2, y)]
        draw.line(points, fill=color, width=13, joint="curve")
        for x in (x1, x2):
            draw.ellipse((x - 8, y - 8, x + 8, y + 8), fill=color, outline=INK, width=2)
    return image


def single_rope(color, length):
    image, draw = card()
    draw.line((62, 140, 62 + length, 140), fill=color, width=18)
    for x in (62, 62 + length):
        draw.ellipse((x - 9, 131, x + 9, 149), fill=color, outline=INK, width=2)
    return image


def jump_diagram(kind):
    image, draw = card()
    first = 119 if kind == "offset" else 72
    second = 44 if kind == "offset" else 72
    landing = (277, 231) if kind == "near" else (232, 330)
    if kind not in {"offset", "no-line"}:
        draw.line((72, 48, 72, 228), fill=LINE, width=5)
    for start, end, y, color in zip((first, second), landing, (95, 179), (ORANGE, GREEN)):
        if kind == "offset":
            draw.line((start, y - 23, start, y + 23), fill=LINE, width=5)
        mark(draw, end, y, color)
        if kind != "no-line":
            for x in range(start + 12, end - 13, 17):
                draw.line((x, y, x + 8, y), fill=color, width=3)
    return image


def mark(draw, x, y, color):
    draw.ellipse((x - 9, y - 15, x + 2, y + 8), fill=color)
    draw.ellipse((x + 4, y - 10, x + 15, y + 13), fill=color)


def shadow_diagram(kind, count=5):
    image, draw = card()
    start, end, length, y = 355, 55, 60, 201
    draw.ellipse((end, 178, start, 216), fill=SHADE)
    draw.rectangle((347, 89, 362, 204), fill="#805b35")
    draw.ellipse((299, 31, 402, 125), fill="#5b925a", outline=GREEN, width=4)
    draw.line((start, 186, start, 221), fill=LINE, width=3)
    step = {"gap": 67, "overlap": 48}.get(kind, length)
    for index in range(count):
        right = start - index * step
        draw.rounded_rectangle((right - length, y - 13, right, y + 13), radius=6,
                               fill="#f3c274", outline=ORANGE, width=3)
        mark(draw, right - (length + 4) / 2, y, ORANGE)
    return image


def tug_diagram(left, right):
    image, draw = card()
    draw.line((210, 142, 210, 220), fill="#d7c7a0", width=3)
    for count, side, palette in ((left, -1, BLUE), (right, 1, ORANGE)):
        for index in range(count):
            person(draw, 210 + side * (42 + index * 44), 201, 92, palette)
    draw.line((43, 158, 377, 158), fill="#a77b46", width=8)
    for count, side in ((left, -1), (right, 1)):
        for index in range(count):
            x = 210 + side * (42 + index * 44)
            end_x = x - side * 18
            draw.line((x + side * 9, 151, end_x, 158), fill="#9b602f", width=5)
            draw.ellipse((end_x - 4, 154, end_x + 4, 162), fill="#e8a970", outline=INK, width=1)
    draw.polygon(((204, 150), (218, 153), (215, 166), (203, 168)), fill="#a53d36")
    return image


def collage(images, columns):
    width, height = SIZE
    rows = (len(images) + columns - 1) // columns
    result = Image.new("RGB", (columns * width, rows * height), CREAM)
    for index, image in enumerate(images):
        result.paste(ImageOps.fit(image, SIZE), (index % columns * width, index // columns * height))
    return result


def all_diagrams():
    height = {key: height_diagram(kind) for key, kind in {
        "height-fair": "fair", "height-step": "step", "height-tip": "tip",
        "height-pair-tall": "fair", "height-pair-short": "blue-short",
        "feet-aligned": "fair", "feet-shifted": "step",
    }.items()}
    rope = {key: rope_diagram(kind) for key, kind in {
        "rope-bend": "bend", "rope-offset": "offset", "rope-fair": "fair",
        "rope-pair-long": "fair", "rope-pair-short": "green-short",
        "rope-pair-same": "same", "rope-same-result": "same",
        "ropes-aligned": "fair", "ropes-shifted": "offset",
    }.items()}
    jump = {key: jump_diagram(kind) for key, kind in {
        "jump-fair": "fair", "jump-no-line": "no-line", "jump-offset": "offset",
        "jump-pair-far": "fair", "jump-pair-near": "near",
        "jump-aligned": "fair", "jump-shifted": "offset",
    }.items()}
    shadow = {key: shadow_diagram(kind) for key, kind in {
        "shadow-gaps": "gap", "shadow-overlap": "overlap", "shadow-touch": "touch",
        "trail-gap": "gap", "trail-good": "touch", "dots-shifted": "overlap",
    }.items()}
    return {
        **height, **rope, **jump, **shadow,
        "green-long": single_rope(GREEN, 260), "orange-short": single_rope(ORANGE, 191),
        "tug-equal": tug_diagram(3, 3), "tug-less": tug_diagram(2, 3), "tug-more": tug_diagram(3, 2),
        "height-demo": collage([height["height-step"], height["height-fair"]], 2),
        "rope-demo": collage([rope["rope-bend"], rope["rope-fair"]], 1),
        "jump-demo": collage([jump["jump-offset"], jump["jump-fair"]], 1),
        "shadow-demo": collage([shadow_diagram("touch", 1), shadow_diagram("touch", 2),
                                shadow["shadow-touch"]], 3),
        "fair-demo": collage([height["height-fair"], height["height-step"]], 2),
    }


if __name__ == "__main__":
    target = ROOT / "assets"
    target.mkdir(exist_ok=True)
    for name, diagram in all_diagrams().items():
        diagram.save(target / f"{name}.png", optimize=True)
