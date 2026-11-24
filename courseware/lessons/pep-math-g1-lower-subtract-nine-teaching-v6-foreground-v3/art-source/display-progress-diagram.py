"""A twelve-slot display with nine inserted wood pieces and three real empty slots."""

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


SIZE = (760, 380)
PAPER = "#fff2d5"
PINE = "#284c3c"
BOARD = "#e6c396"
WOOD = "#bd7e43"
WOOD_GRAIN = "#8f582e"
EMPTY = "#fff9e9"
SLOT_BOUNDS = tuple(
    (40 + column * 114, 43 + row * 114, 140 + column * 114, 143 + row * 114)
    for row in range(2)
    for column in range(6)
)
FILLED_SLOTS = frozenset(range(9))


def slot_center(bounds):
    left, top, right, bottom = bounds
    return ((left + right) // 2, (top + bottom) // 2)


def display_progress():
    image = Image.new("RGB", SIZE, PAPER)
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle((16, 16, 744, 284), radius=25, fill=BOARD, outline=PINE, width=6)
    for index, (left, top, right, bottom) in enumerate(SLOT_BOUNDS):
        draw.rounded_rectangle((left, top, right, bottom), radius=10, fill=EMPTY,
                               outline=PINE, width=4)
        if index in FILLED_SLOTS:
            draw.rounded_rectangle((left + 7, top + 7, right - 7, bottom - 7), radius=7,
                                   fill=WOOD, outline=WOOD_GRAIN, width=3)
            # Short grain marks identify the inserted pieces without introducing extra objects.
            draw.line((left + 18, top + 27, right - 18, top + 27), fill=WOOD_GRAIN, width=2)
            draw.line((left + 24, bottom - 25, right - 24, bottom - 25), fill=WOOD_GRAIN, width=2)
        else:
            # A recessed white interior is visibly empty; it is not a differently colored piece.
            draw.line((left + 8, bottom - 10, left + 8, top + 8, right - 10, top + 8),
                      fill="#c5ad89", width=5)
    font = ImageFont.truetype("/System/Library/Fonts/STHeiti Medium.ttc", 50)
    draw.text((380, 331), "12 − 9 = 3", font=font, fill=PINE, anchor="mm")
    return image


if __name__ == "__main__":
    display_progress().save(Path(__file__).resolve().parents[1] / "assets/which-work-remains.png",
                            optimize=True)
