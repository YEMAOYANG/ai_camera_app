"""Draw the exact textbook glyph and stroke diagrams for Garden Two."""

from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ASSETS = Path(__file__).resolve().parents[1] / "assets"
CHINESE = "/System/Library/Fonts/Hiragino Sans GB.ttc"
LATIN = "/System/Library/Fonts/Supplemental/Arial Unicode.ttf"
CREAM = "#fff8e8"
PAPER = "#fffcf4"
PINE = "#234f41"
RUST = "#ad402f"
GUIDE = "#b1c7b8"
TONE_PAIRS = (("dɑ̌", "dɑ̀"), ("mō", "mǒ"), ("bí", "bǐ"), ("pǔ", "pù"))
VOWEL_ROWS = (("他 八 马", "ɑ"), ("七 地 你", "i"), ("目 土 足", "u"))
STROKES = {
    "九": (((59, 15), (54, 41), (43, 68), (23, 86)),
          ((24, 36), (69, 36), (65, 54), (62, 72), (67, 83), (85, 83), (92, 75), (92, 64))),
    "王": (((24, 22), (76, 22)), ((31, 48), (68, 48)), ((50, 22), (50, 79)),
          ((15, 80), (84, 80))),
}


def font(size, family=CHINESE):
    return ImageFont.truetype(family, size)


def sheet(size):
    art = Image.new("RGB", size, CREAM)
    return art, ImageDraw.Draw(art)


def card(draw, box):
    draw.rounded_rectangle(box, radius=20, fill=PAPER, outline=PINE, width=3)


def tone_pairs():
    art, draw = sheet((720, 400))
    for index, (left, right) in enumerate(TONE_PAIRS):
        x, y = 17 + index % 2 * 350, 18 + index // 2 * 187
        card(draw, (x, y, x + 336, y + 171))
        draw.text((x + 74, y + 88), left, fill=PINE, font=font(84, LATIN), anchor="mm")
        draw.text((x + 260, y + 88), right, fill=PINE, font=font(84, LATIN), anchor="mm")
        draw.line((x + 142, y + 88, x + 191, y + 88), fill=GUIDE, width=5)
    return art


def vowel_words():
    art, draw = sheet((650, 480))
    for index, (group, vowel) in enumerate(VOWEL_ROWS):
        y = 18 + index * 154
        card(draw, (18, y, 631, y + 137))
        draw.text((235, y + 66), group, fill=PINE, font=font(76), anchor="mm")
        draw.text((552, y + 67), vowel, fill=RUST, font=font(95, LATIN), anchor="mm")
    return art


def writing_grid():
    art, draw = sheet((765, 370))
    for row, (glyph, strokes) in enumerate(STROKES.items()):
        top = 18 + row * 178
        draw.text((72, top + 67), glyph, fill=PINE, font=font(91), anchor="mm")
        for step in range(len(strokes)):
            left = 149 + step * 149
            draw.rectangle((left, top, left + 124, top + 124), fill=PAPER, outline=PINE, width=3)
            for offset in range(6, 124, 14):
                draw.line((left + 62, top + offset, left + 62, top + offset + 5), fill=GUIDE, width=2)
                draw.line((left + offset, top + 62, left + offset + 5, top + 62), fill=GUIDE, width=2)
            for number, path in enumerate(strokes[:step + 1]):
                draw.line([(left + x * 1.24, top + y * 1.24) for x, y in path],
                          fill=RUST if number == step else PINE, width=7, joint="curve")
            draw.text((left + 62, top + 148), str(step + 1), fill=RUST, font=font(26, LATIN), anchor="mm")
    return art


def field_tile(label):
    art, draw = sheet((390, 265))
    card(draw, (26, 29, 362, 235))
    draw.text((195, 114), label, fill=PINE, font=font(87), anchor="mm")
    draw.line((96, 179, 294, 179), fill=GUIDE, width=4)
    return art


def glyph_tile(letter):
    art, draw = sheet((300, 300))
    card(draw, (25, 25, 274, 274))
    for y in (72, 115, 226):
        draw.line((51, y, 248, y), fill=GUIDE, width=3)
    if letter in ("b", "d"):
        mirror = -1 if letter == "d" else 1
        spine = 150 - mirror * 26
        draw.line((spine, 73, spine, 226), fill=PINE, width=13)
        ends = sorted((spine, spine + mirror * 99))
        draw.ellipse((ends[0], 117, ends[1], 226), outline=PINE, width=13)
    else:
        draw.arc((111, 69, 194, 159), 180, 307, fill=PINE, width=13)
        draw.line((116, 113, 116, 226), fill=PINE, width=13)
        draw.line((79, 141, 169, 141), fill=PINE, width=13)
    return art


def main():
    for name, image in {
        "writing-grid": writing_grid(),
        "vowel-words": vowel_words(),
        "tone-pairs": tone_pairs(),
        **{f"field-{key}": field_tile(label) for key, label in
           (("school", "学校"), ("class", "班级"), ("name", "姓名"))},
        **{f"glyph-{letter}": glyph_tile(letter) for letter in "bdf"},
    }.items():
        image.save(ASSETS / f"{name}.png", optimize=True)


if __name__ == "__main__":
    main()
