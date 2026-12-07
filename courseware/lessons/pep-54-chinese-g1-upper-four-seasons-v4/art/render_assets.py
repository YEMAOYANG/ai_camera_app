"""Build lesson crops and typography diagrams from the three immutable art sheets."""
from argparse import ArgumentParser
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "assets"
ORIGINALS = ROOT / "art" / "originals"
CREAM = "#fff5df"
INK = "#24392b"
RUST = "#a54b38"

SHEETS = {
    "landscapes": (2, 2, ("spring", "summer", "autumn", "winter")),
    "tokens": (4, 3, ("shoot", "lotus", "grain", "snowman", "bird", "frog",
                      "moon", "cart", "shrimp", "rabbit", "cat", "peach")),
    "transfer": (3, 2, ("watermelon", "persimmon", "scarf", "girl-bow", "girl-hop", "girl-wave")),
}


def split_tiles():
    for sheet_name, (cols, rows, names) in SHEETS.items():
        with Image.open(ORIGINALS / (sheet_name + ".png")) as source:
            image = source.convert("RGB")
        width, height = image.size
        gap = 5 if sheet_name != "tokens" else 0
        for i, name in enumerate(names):
            x, y = i % cols, i // cols
            left, top = round(x * width / cols), round(y * height / rows)
            right, bottom = round((x + 1) * width / cols), round((y + 1) * height / rows)
            tile = image.crop((left + gap, top + gap, right - gap, bottom - gap))
            tile.thumbnail((780, 560), Image.Resampling.LANCZOS)
            save(name, tile)


def save(name, image):
    image.save(ASSETS / (name + ".png"), optimize=True)


def four_panels():
    image = Image.new("RGB", (1176, 784), CREAM)
    for i, name in enumerate(("spring", "summer", "autumn", "winter")):
        with Image.open(ASSETS / (name + ".png")) as original:
            scene = ImageOps.fit(original, (570, 374), Image.Resampling.LANCZOS)
        image.paste(scene, (12 + (i % 2) * 582, 12 + i // 2 * 386))
    save("park", image)


def reading_card(name, cells, font_path):
    image = Image.new("RGB", (1060, 460), CREAM)
    draw = ImageDraw.Draw(image)
    large = ImageFont.truetype(font_path, 79)
    small = ImageFont.truetype(font_path, 30)
    columns = len(cells) // 2
    cell_w = 1010 // columns
    for i, (label, clue, icon) in enumerate(cells):
        x, y = 25 + (i % columns) * cell_w, 22 + (i // columns) * 210
        draw.rounded_rectangle((x, y, x + cell_w - 12, y + 196), 20, fill="#fffcf3", outline="#e3c88e", width=3)
        center = x + (cell_w - 12) // 2
        if icon:
            with Image.open(ASSETS / (icon + ".png")) as original:
                picture = ImageOps.contain(original, (70, 70), Image.Resampling.LANCZOS)
            image.paste(picture, (center - picture.width // 2, y + 13))
        if label == "地左":
            boxed = Image.new("RGB", (104, 104), "#fffcf3")
            ImageDraw.Draw(boxed).text((52, 52), "地", fill=INK, font=large, anchor="mm")
            component = boxed.crop((12, 10, 52, 94))
            image.paste(component, (center - component.width // 2, y + 41))
        else:
            draw.text((center, y + 111 if icon else y + 83), label, fill=INK, font=large, anchor="mm")
        draw.text((center, y + 162), clue, fill=RUST, font=small, anchor="mm")
    save(name, image)


def writing_grid(font_path):
    image = Image.new("RGB", (1060, 302), CREAM)
    draw = ImageDraw.Draw(image)
    font = ImageFont.truetype(font_path, 136)
    for i, character in enumerate("四小鸟是天"):
        x, y, size = 35 + i * 202, 56, 180
        draw.rectangle((x, y, x + size, y + size), fill="#fffdf3", outline="#b96b55", width=4)
        for step in range(6, size - 3, 12):
            draw.line((x + step, y + size // 2, x + step + 6, y + size // 2), fill="#caaa83", width=2)
            draw.line((x + size // 2, y + step, x + size // 2, y + step + 6), fill="#caaa83", width=2)
        draw.text((x + size // 2, y + size // 2), character, font=font, fill=INK, anchor="mm")
    save("writing-all", image)

def listeners_at_one_window():
    with Image.open(ASSETS / "rabbit.png") as source:
        rabbit = source.convert("RGBA")
    # Crop the recognized character silhouette from the approved contact sheet.
    # The original window is left out, so there is only one window in the task.
    mask = Image.new("L", rabbit.size)
    ImageDraw.Draw(mask).polygon([
        (93, 248), (94, 224), (105, 204), (128, 189), (148, 179),
        (145, 161), (129, 145), (120, 130), (124, 118), (136, 115),
        (149, 119), (161, 131), (166, 144), (167, 128), (164, 111),
        (168, 103), (177, 105), (185, 115), (191, 129), (197, 143),
        (207, 149), (223, 153), (230, 164), (237, 175), (238, 182),
        (235, 193), (226, 209), (221, 221), (220, 245), (213, 256),
        (190, 260), (171, 257), (150, 252), (123, 249),
    ], fill=255)
    rabbit.putalpha(mask.filter(ImageFilter.GaussianBlur(.6)))
    rabbit = rabbit.crop(mask.getbbox()).transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    rabbit.thumbnail((78, 90), Image.Resampling.LANCZOS)
    with Image.open(ASSETS / "cat.png") as source:
        room = source.convert("RGBA")
    room.alpha_composite(rabbit, (228, 148))
    save("window-listeners", room.convert("RGB"))


def main():
    parser = ArgumentParser()
    parser.add_argument("--font", type=Path, required=True, help="Simplified Chinese regular Kai font")
    options = parser.parse_args()
    ASSETS.mkdir(parents=True, exist_ok=True)
    split_tiles()
    four_panels()
    listeners_at_one_window()
    reading_card("characters-a", (
        ("鸟", "小鸟", "bird"), ("春", "春天", "shoot"), ("青蛙", "青与蛙", "frog"),
        ("夏", "夏天", "lotus"), ("说", "说话", "bird"), ("是", "我是", None),
        ("就", "就是", None), ("冬", "冬天", "snowman"),
    ), options.font)
    reading_card("characters-b", (
        ("顽皮地说", "轻声", None), ("土地", "第四声", None), ("鞠着躬", "着读轻声", None),
        ("讠", "说字的言字旁", None), ("地左", "地字的提土旁", None), ("夂", "冬字的折文", None),
    ), options.font)
    writing_grid(options.font)


if __name__ == "__main__":
    main()
