"""Draw the four-line writing example on printed page 52 without copying its art."""

from pathlib import Path

from PIL import Image, ImageDraw


GUIDES = (30, 72, 115, 158)
INK = "#173e37"
TONE_INK = "#aa482a"
GUIDE_INK = "#829e92"
BACKGROUND = "#fff8e8"

# Coordinates describe centerlines at the final CSS-scale drawing size.
# Tall strokes reach the upper space. Letter bodies sit in the middle space.
STROKES = {
    "l": (((8, 42), (8, 115)),),
    "u": (((7, 72), (7, 100), (9, 108), (15, 114), (24, 115),
           (31, 111), (36, 104)), ((36, 72), (36, 115))),
    "n": (((7, 72), (7, 115)), ((7, 91), (13, 80), (21, 74),
           (29, 74), (36, 80), (38, 87), (38, 115))),
    "c": (((36, 80), (29, 74), (19, 73), (11, 78), (6, 88),
           (6, 101), (11, 109), (19, 114), (29, 113), (36, 107)),),
    "h": (((7, 42), (7, 115)), ((7, 90), (13, 80), (21, 74),
           (29, 74), (35, 80), (37, 87), (37, 115))),
    "a": (((36, 87), (31, 78), (22, 73), (14, 75), (8, 82),
           (6, 92), (8, 104), (15, 112), (26, 114), (34, 107)),
          ((36, 73), (36, 115))),
}
ADVANCE = {"l": 20, "u": 50, "n": 50, "c": 48, "h": 49, "a": 48}
WRITING_EXAMPLE = (("lun", 1), ("chuan", 3))


def writing_positions():
    positions = []
    left = 30
    for group_index, (letters, accent) in enumerate(WRITING_EXAMPLE):
        for index, letter in enumerate(letters):
            positions.append((group_index, letter, left, index == accent))
            left += ADVANCE[letter]
        left += 26
    return positions


def render():
    scale = 2
    width = writing_positions()[-1][2] + 56
    image = Image.new("RGB", (width * scale, 184 * scale), BACKGROUND)
    draw = ImageDraw.Draw(image)
    for line in GUIDES:
        draw.line(((13 * scale, line * scale), ((width - 13) * scale, line * scale)),
                  fill=GUIDE_INK, width=scale)
    for _, letter, left, accented in writing_positions():
        for stroke in STROKES[letter]:
            draw.line([((left + x) * scale, y * scale) for x, y in stroke],
                      fill=INK, width=4 * scale, joint="curve")
        if accented:
            draw.line((((left + 15) * scale, 61 * scale), ((left + 28) * scale, 50 * scale)),
                      fill=TONE_INK, width=4 * scale)
    return image


if __name__ == "__main__":
    root = Path(__file__).resolve().parents[1]
    render().save(root / "assets/writing-lun-chuan.png")
