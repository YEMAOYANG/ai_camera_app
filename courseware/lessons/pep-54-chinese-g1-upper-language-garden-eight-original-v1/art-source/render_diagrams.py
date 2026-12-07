"""Render the exact character targets and original diagrams for pages 101–102."""
import argparse
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

CREAM = "#fff8e8"
PINE = "#234f41"
FAINT = "#d9c5a8"
ORANGE = "#bc5a35"

CARDS = {
    "word-flower": "花", "word-leaf": "叶", "word-moon": "月",
    "word-mouth": "口", "word-niu": "牛", "word-pin": "拼",
    "word-small": "小", "word-wind": "风", "word-work": "作",
    "word-yang": "羊", "word-yin": "音", "word-yuan": "元",
}

# Original centre-line paths, read from the stroke progression in the five-four edition.
STROKES = {
    "牛": [[(36, 16), (31, 30), (19, 43)], [(29, 34), (76, 34)], [(16, 56), (87, 56)], [(51, 15), (51, 88)]],
    "羊": [[(30, 16), (38, 29)], [(70, 15), (60, 30)], [(21, 35), (79, 35)], [(28, 48), (72, 48)], [(16, 63), (86, 63)], [(50, 36), (50, 90)]],
    "爪": [[(77, 17), (55, 22), (32, 24)], [(35, 29), (32, 53), (25, 70), (16, 83)], [(52, 32), (52, 65), (52, 86)], [(68, 36), (71, 53), (79, 69), (91, 82)]],
    "白": [[(51, 15), (44, 25), (36, 34)], [(28, 32), (28, 84)], [(29, 34), (74, 34), (74, 83)], [(29, 56), (73, 56)], [(29, 78), (73, 78)]],
    "月": [[(30, 21), (30, 55), (26, 74), (17, 87)], [(31, 21), (75, 21), (75, 84), (67, 89), (60, 84)], [(31, 42), (74, 42)], [(30, 61), (74, 61)]],
    "风": [[(31, 21), (29, 65), (19, 84)], [(31, 21), (72, 21), (71, 56), (77, 78), (85, 86), (91, 79)], [(61, 34), (53, 57), (39, 72)], [(41, 41), (59, 57), (65, 65)]],
    "小": [[(51, 20), (51, 80), (46, 85), (41, 80)], [(34, 44), (28, 57), (19, 67)], [(66, 43), (79, 58)]],
    "水": [[(51, 18), (51, 82), (46, 88), (40, 82)], [(17, 43), (37, 43), (32, 60), (20, 75)], [(78, 29), (61, 48)], [(54, 42), (65, 60), (81, 79), (90, 83)]],
}


def box(draw, x, y, width, label, font, theme=(CREAM, PINE)):
    draw.rounded_rectangle((x, y, x + width, y + width), radius=width // 9,
                           fill=theme[0], outline=theme[1], width=max(2, width // 48))
    draw.text((x + width // 2, y + width // 2), label, theme[1], font=font, anchor="mm")


def write_cards(out, font_path):
    font = ImageFont.truetype(str(font_path), 163)
    for filename, char in CARDS.items():
        image = Image.new("RGBA", (228, 228))
        box(ImageDraw.Draw(image), 5, 5, 218, char, font)
        image.save(out / f"{filename}.png")


def write_structure(out, font_path):
    image = Image.new("RGB", (1180, 650), CREAM)
    draw = ImageDraw.Draw(image)
    font = ImageFont.truetype(str(font_path), 117)
    for column, group in enumerate((("花", "元", "音"), ("作", "叶", "拼"), ("口", "牛", "羊"))):
        x = 87 + column * 383
        for y, char in zip((28, 217, 406), group):
            box(draw, x, y, 168, char, font)
            if column == 0:
                draw.line((x + 191, y + 83, x + 265, y + 83), ORANGE, 4)
                draw.rounded_rectangle((x + 201, y + 39, x + 253, y + 76), 6, outline=PINE, width=4)
                draw.rounded_rectangle((x + 201, y + 91, x + 253, y + 127), 6, outline=PINE, width=4)
            elif column == 1:
                draw.rounded_rectangle((x + 183, y + 58, x + 219, y + 111), 6, outline=PINE, width=4)
                draw.rounded_rectangle((x + 231, y + 58, x + 268, y + 111), 6, outline=PINE, width=4)
            else:
                draw.rounded_rectangle((x + 189, y + 48, x + 260, y + 119), 6, outline=PINE, width=4)
    image.save(out / "structure.png")


def write_strokes(out, font_path):
    image = Image.new("RGB", (1200, 680), CREAM)
    draw = ImageDraw.Draw(image)
    font = ImageFont.truetype(str(font_path), 45)
    number = ImageFont.truetype(str(font_path), 22)
    for i, (char, paths) in enumerate(STROKES.items()):
        x = 19 + i % 4 * 298
        y = 13 + i // 4 * 330
        draw.text((x + 136, y + 25), char, PINE, font=font, anchor="mm")
        for j in range(len(paths)):
            left = x + j % 3 * 88
            top = y + 57 + j // 3 * 105
            draw.rectangle((left, top, left + 80, top + 80), outline=PINE, width=2)
            draw.line((left + 40, top, left + 40, top + 80), FAINT, 1)
            draw.line((left, top + 40, left + 80, top + 40), FAINT, 1)
            for k, path in enumerate(paths[:j + 1]):
                draw.line([(left + a * .8, top + b * .8) for a, b in path],
                          ORANGE if k == j else PINE, 4, joint="curve")
            draw.text((left + 40, top + 82), str(j + 1), PINE, font=number, anchor="mt")
    image.save(out / "strokes.png")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--font", type=Path, required=True, help="Chinese teaching typeface")
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    write_cards(args.out, args.font)
    write_structure(args.out, args.font)
    write_strokes(args.out, args.font)


if __name__ == "__main__":
    main()
