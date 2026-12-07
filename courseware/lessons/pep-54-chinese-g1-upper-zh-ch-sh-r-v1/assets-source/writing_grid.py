"""Render only the four-line writing concepts from the approved source."""
from pathlib import Path

from PIL import Image, ImageDraw


SCALE = 2
LINES = (32, 78, 124, 170)
INK = "#1f4c42"
LINE_INK = "#72958a"
BACKGROUND = "#fff8e7"

# Coordinates place the letter body between guides 2 and 3. The h ascender
# reaches guide 1. Separate paths retain the textbook's sequential pen lifts.
STROKES = {
    "z": [[(4, 78), (32, 78), (4, 124), (32, 124)]],
    "c": [[(33, 85), (25, 79), (14, 80), (7, 87), (4, 98),
           (5, 111), (13, 120), (25, 123), (33, 117)]],
    "s": [[(33, 85), (24, 79), (14, 80), (7, 86), (7, 94),
           (12, 98), (27, 103), (32, 111), (29, 118), (22, 123),
           (12, 123), (4, 117)]],
    "h": [[(6, 32), (6, 124)], [(6, 92), (11, 85), (19, 80),
                                (27, 80), (33, 86), (34, 96), (34, 124)]],
    "r": [[(6, 78), (6, 124)], [(6, 94), (11, 87), (18, 81),
                                (24, 79), (31, 81)]],
}


def render(tokens, *, offset=0):
    width = 500 if len(tokens) > 1 else 205
    result = Image.new("RGB", (width * SCALE, 202 * SCALE), BACKGROUND)
    pencil = ImageDraw.Draw(result)
    for y in LINES:
        pencil.line([(12 * SCALE, y * SCALE), ((width - 12) * SCALE, y * SCALE)],
                    fill=LINE_INK, width=SCALE)
    for number, token in enumerate(tokens):
        left = (number + .5) * width / len(tokens) - len(token) * 44 / 2
        for index, letter in enumerate(token):
            for stroke in STROKES[letter]:
                scaled = [(round((left + index * 44 + x) * SCALE), (y + offset) * SCALE)
                          for x, y in stroke]
                pencil.line(scaled, fill=INK, width=4 * SCALE, joint="curve")
    return result


def main():
    out = Path(__file__).resolve().parent.parent / "assets"
    out.mkdir(exist_ok=True)
    render(("zh", "ch", "sh", "r")).save(out / "writing-grid-all.png")
    for name, offset in (("upper", -46), ("middle", 0), ("lower", 46)):
        render(("r",), offset=offset).save(out / f"writing-grid-r-{name}.png")


if __name__ == "__main__":
    main()
