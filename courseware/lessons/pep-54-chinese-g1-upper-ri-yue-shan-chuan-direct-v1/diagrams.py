"""Render the four course-specific, cumulative handwriting examples."""

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


STROKES = {
    "日": (
        ((0.29, 0.23), (0.29, 0.79)),
        ((0.29, 0.23), (0.71, 0.23), (0.71, 0.79)),
        ((0.29, 0.50), (0.71, 0.50)),
        ((0.29, 0.78), (0.71, 0.78)),
    ),
    "田": (
        ((0.21, 0.24), (0.24, 0.78)),
        ((0.21, 0.24), (0.79, 0.24), (0.76, 0.78)),
        ((0.22, 0.50), (0.78, 0.50)),
        ((0.50, 0.24), (0.50, 0.77)),
        ((0.24, 0.77), (0.76, 0.77)),
    ),
    "火": (
        ((0.27, 0.37), (0.34, 0.50)),
        ((0.76, 0.34), (0.65, 0.47)),
        ((0.53, 0.18), (0.51, 0.42), (0.43, 0.61), (0.21, 0.79)),
        ((0.50, 0.49), (0.62, 0.66), (0.80, 0.80)),
    ),
    "禾": (
        ((0.65, 0.20), (0.46, 0.25), (0.32, 0.27)),
        ((0.23, 0.40), (0.77, 0.40)),
        ((0.50, 0.25), (0.50, 0.83)),
        ((0.49, 0.43), (0.36, 0.63), (0.19, 0.75)),
        ((0.51, 0.47), (0.62, 0.62), (0.81, 0.76)),
    ),
}

PAPER = "#fff9eb"
GRID = "#b8c9b2"
INK = "#223f36"
LATEST = "#ae3829"
FONT = "/System/Library/Fonts/Supplemental/Arial Unicode.ttf"


def draw_progression(characters):
    """Draw completed examples and each incremental step in reading order."""
    image = Image.new("RGB", (836, 320), PAPER)
    draw = ImageDraw.Draw(image)
    font = ImageFont.truetype(FONT, 22)
    for row, character in enumerate(characters):
        strokes = STROKES[character]
        draw.text((17, 64 + row * 149), character, font=font, fill=INK)
        for index in range(len(strokes)):
            left = 65 + index * 148
            top = 19 + row * 149
            size = 117
            draw.rounded_rectangle(
                (left, top, left + size, top + size), radius=9, width=2, outline=GRID
            )
            mid = size // 2
            draw.line((left + mid, top + 3, left + mid, top + size - 3), fill=GRID, width=1)
            draw.line((left + 3, top + mid, left + size - 3, top + mid), fill=GRID, width=1)
            for stroke_index, stroke in enumerate(strokes[:index + 1]):
                coordinates = [(left + round(x * size), top + round(y * size)) for x, y in stroke]
                color = LATEST if stroke_index == index else INK
                draw.line(coordinates, fill=color, width=9, joint="curve")
                for x, y in (coordinates[0], coordinates[-1]):
                    draw.ellipse((x - 4, y - 4, x + 4, y + 4), fill=color)
    return image


def write_assets(destination):
    destination.mkdir(parents=True, exist_ok=True)
    draw_progression("日田").save(destination / "boxes-strokes.png", optimize=True)
    draw_progression("火禾").save(destination / "stems-strokes.png", optimize=True)


if __name__ == "__main__":
    write_assets(Path(__file__).with_name("assets"))
