"""Render the exact counts, positions and writing diagrams of this lesson."""

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "assets"
CREAM = "#fff8e8"
PINE = "#234f41"
CORAL = "#c96e4e"
GRID = "#b69177"
FONT = "/System/Library/Fonts/Supplemental/Arial Unicode.ttf"
NUMBER_NAMES = ["one", "two", "three", "four", "five"]
GLYPHS = "一二三四五"
CARD_SIZE = (480, 250)
GRID_STROKES = {
    "一": [(54, 122, 182, 122)],
    "二": [(82, 75, 156, 75), (52, 165, 190, 165)],
    "三": [(74, 69, 163, 69), (86, 122, 153, 122), (47, 177, 194, 177)],
    "上": [(112, 49, 112, 166), (115, 100, 166, 100), (53, 167, 187, 167)],
}


def save(image, name):
    image.save(ASSETS / f"{name}.png", format="PNG", optimize=True)


def fresh(size):
    return Image.new("RGBA", size, CREAM)


def paste_fit(image, piece, center, size):
    piece = piece.copy()
    piece.thumbnail(size, Image.Resampling.LANCZOS)
    image.alpha_composite(piece, (center[0] - piece.width // 2, center[1] - piece.height // 2))


def mark_grid(image, glyph, x, y, highlight=None):
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle((x, y, x + 240, y + 240), radius=10, outline=PINE, width=4, fill=CREAM)
    for offset in range(10, 231, 21):
        draw.line((x + offset, y + 120, x + offset + 10, y + 120), fill=GRID, width=3)
        draw.line((x + 120, y + offset, x + 120, y + offset + 10), fill=GRID, width=3)
    for index, (x1, y1, x2, y2) in enumerate(GRID_STROKES[glyph]):
        color = CORAL if highlight == index else PINE
        draw.line((x + x1, y + y1, x + x2, y + y2), fill=color, width=13)
        for px, py in [(x1, y1), (x2, y2)]:
            draw.ellipse((x + px - 6, y + py - 6, x + px + 6, y + py + 6), fill=color)


def write_cards():
    for one, two, filename in [("一", "二", "write-first"), ("三", "上", "write-second")]:
        image = fresh((560, 296))
        mark_grid(image, one, 24, 28)
        mark_grid(image, two, 296, 28)
        save(image, filename)
    for index, position in enumerate(("top", "middle", "bottom")):
        image = fresh((288, 288))
        mark_grid(image, "三", 24, 24, highlight=index)
        save(image, f"quiz-three-{position}")


def number_cards():
    font = ImageFont.truetype(FONT, 136)
    for name, glyph in zip(NUMBER_NAMES, GLYPHS, strict=True):
        image = fresh(CARD_SIZE)
        draw = ImageDraw.Draw(image)
        draw.rounded_rectangle((120, 16, 360, 234), 26, fill="#e1ead1", outline=PINE, width=5)
        left, top, right, bottom = draw.textbbox((0, 0), glyph, font=font)
        draw.text(((480 - right - left) // 2, (250 - bottom - top) // 2), glyph, font=font, fill=PINE)
        save(image, f"number-{name}")


def count_card(item, count):
    assert 1 <= count <= 5
    board = fresh(CARD_SIZE)
    draw = ImageDraw.Draw(board)
    draw.rounded_rectangle((15, 38, 465, 212), 22, fill="#e8ebd8", outline=PINE, width=4)
    spacing = 80
    for i in range(count):
        center = (240 + (2 * i - count + 1) * spacing // 2, 125)
        paste_fit(board, item, center, (72, 88))
    return board


def count_figures(root):
    fruit = Image.open(root / "fruit.png").convert("RGBA")
    button = Image.open(root / "button.png").convert("RGBA")
    board = fresh((520, 530))
    for i, name in enumerate(NUMBER_NAMES, 1):
        card = count_card(fruit, i)
        save(card, f"count-{name}")
        if i <= 3:
            paste_fit(board, card, (260, 88 + 177 * (i - 1)), (460, 165))
    save(board, "count-cards")
    save(count_card(button, 4), "quiz-buttons-four")


def position_figures(root):
    bird = Image.open(root / "bird.png").convert("RGBA")
    fence = Image.open(root / "fence.png").convert("RGBA")
    branch = Image.open(root / "branch.png").convert("RGBA")
    bridge = Image.open(root / "bridge.png").convert("RGBA")
    boat = Image.open(root / "boat.png").convert("RGBA")
    for base, base_y, name in [(fence, 206, "above-fence"), (branch, 88, "below-branch")]:
        board = fresh((510, 310))
        paste_fit(board, base, (253, base_y), (350, 94))
        paste_fit(board, bird, (256, 145), (90, 65))
        save(board, name)
    for y, name in [(74, "above"), (153, "aligned"), (241, "below")]:
        board = fresh((510, 310))
        paste_fit(board, bridge, (272, 153), (300, 57))
        paste_fit(board, boat, (76, y), (120, 48))
        save(board, f"quiz-boat-{name}")


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cutouts", type=Path)
    args = parser.parse_args()
    number_cards()
    write_cards()
    if args.cutouts is not None:
        count_figures(args.cutouts)
        position_figures(args.cutouts)
