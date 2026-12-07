"""Draw the four-line guide for the course's two-syllable writing example."""

from pathlib import Path

from PIL import Image, ImageDraw


PAPER = '#fffbef'
GRID = '#6e8485'
INK = '#233941'
MARK = '#a24335'
LINES = (30, 83, 136, 189)
LETTER_STARTS = ((71, 135, 171, 222), (340, 372, 404, 459, 511))

GLYPHS = {
    'm': (
        ((0, 91), (0, 130)),
        ((0, 103), (7, 94), (16, 91), (23, 96), (25, 104), (25, 130)),
        ((25, 104), (32, 95), (41, 91), (50, 95), (53, 104), (53, 130)),
    ),
    'i': (((0, 94), (0, 130)),),
    'n': (
        ((0, 91), (0, 130)),
        ((0, 104), (7, 95), (17, 91), (29, 95), (34, 104), (34, 130)),
    ),
    'g': (
        ((36, 99), (28, 93), (17, 91), (8, 95), (3, 104), (3, 115),
         (7, 122), (15, 128), (25, 129), (36, 120)),
        ((36, 91), (36, 150), (32, 161), (24, 167), (14, 166), (5, 159)),
    ),
    'l': (((0, 42), (0, 130)),),
    'a': (
        ((34, 100), (27, 93), (16, 91), (8, 95), (3, 105), (3, 115),
         (8, 123), (16, 129), (25, 128), (34, 120)),
        ((34, 92), (34, 122), (37, 130)),
    ),
}


def render():
    image = Image.new('RGB', (652, 219), PAPER)
    draw = ImageDraw.Draw(image)
    for y in LINES:
        draw.line((22, y, 630, y), fill=GRID, width=2)
    for syllable, positions in zip(('ming', 'liang'), LETTER_STARTS):
        for letter, x in zip(syllable, positions):
            for path in GLYPHS[letter]:
                draw.line([(x + dx, y) for dx, y in path], fill=INK, width=7, joint='curve')
    marked_i = LETTER_STARTS[0][1]
    dotted_i = LETTER_STARTS[1][1]
    marked_a = LETTER_STARTS[1][2]
    draw.line((marked_i - 6, 73, marked_i + 10, 54), fill=MARK, width=5)
    draw.ellipse((dotted_i - 3, 66, dotted_i + 3, 72), fill=INK)
    draw.line((marked_a + 9, 54, marked_a + 26, 73), fill=MARK, width=5)
    return image


if __name__ == '__main__':
    render().save(Path(__file__).with_name('assets') / 'writing-grid.png', optimize=True)
