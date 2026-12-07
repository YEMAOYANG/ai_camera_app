"""Render the writing models and assemble approved source pictures for Garden Five."""

from argparse import ArgumentParser
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, ImageOps


SOURCE = Path(__file__).resolve().parents[1]
CREAM = "#fff6e5"
INK = "#293d38"
RUST = "#b84d34"
GRID = "#88a9a5"
GUIDE = "#c8d8d0"

# Textbook p68. A bent or hooked stroke stays a single path.
STROKES = {
    "女": (
        ((45, 12), (34, 38), (23, 59), (50, 70), (76, 87)),
        ((67, 33), (62, 55), (53, 69), (36, 82), (15, 91)),
        ((13, 44), (84, 41)),
    ),
    "开": (
        ((24, 23), (75, 23)),
        ((13, 48), (88, 48)),
        ((40, 25), (39, 54), (34, 74), (23, 91)),
        ((66, 25), (66, 93)),
    ),
    "关": (
        ((31, 13), (39, 26)),
        ((67, 12), (58, 29)),
        ((24, 36), (76, 36)),
        ((14, 55), (86, 54)),
        ((51, 37), (50, 54), (44, 69), (29, 83), (13, 91)),
        ((53, 56), (63, 72), (75, 84), (88, 92)),
    ),
    "先": (
        ((36, 11), (29, 22), (22, 31)),
        ((30, 29), (72, 29)),
        ((53, 13), (53, 47)),
        ((14, 48), (85, 48)),
        ((43, 52), (40, 67), (32, 81), (16, 91)),
        ((62, 52), (61, 82), (64, 88), (75, 89), (84, 87), (87, 78)),
    ),
}

PICTURE_GROUPS = {
    "opposites": (3, ("bird-in", "door-open", "boat-before", "bird-out", "door-shut", "boat-after")),
    "season-scenes": (2, ("spring-plot", "summer-pond", "autumn-path", "winter-snow")),
    "time-plan": (2, ("time-morning", "time-afternoon")),
    "turnip-sequence": (2, ("turnip-buried", "turnip-call", "turnip-tilting", "turnip-free")),
    "garden-five-recap": (3, ("spring-plot", "hello-peer", "turnip-free")),
}
OPPOSITE_WORDS = ("南  北", "男  女", "开  关", "正  反", "先  后", "内  外")


def writing_grid():
    image = Image.new("RGB", (900, 528), CREAM)
    draw = ImageDraw.Draw(image)
    for row, strokes in enumerate(STROKES.values()):
        top = 12 + row * 128
        for column in range(len(strokes) + 1):
            side = 106
            left = 18 + column * 124
            draw.rounded_rectangle((left, top, left + side, top + side), radius=8, outline=GRID, width=2)
            draw.line((left + side / 2, top + 4, left + side / 2, top + side - 4), fill=GUIDE, width=1)
            draw.line((left + 4, top + side / 2, left + side - 4, top + side / 2), fill=GUIDE, width=1)
            count = len(strokes) if column == 0 else column
            for index, stroke in enumerate(strokes[:count], 1):
                color = RUST if column == index else INK
                points = [(left + x * side / 100, top + y * side / 100) for x, y in stroke]
                draw.line(points, fill=color, width=6, joint="curve")
    return image


# The first and last rows match the original spoken references. Each cell
# repeats the same complete glyph coordinates with only the newest path red.
WRITING_FOCUS_ROWS = (
    ("女", 10, 2, 151, 153),
    ("开", 22, 159, 80, 85),
    ("关", 390, 159, 80, 85),
    ("先", 10, 245, 151, 153),
)


def writing_focus_grid():
    image = Image.new("RGB", (940, 398), CREAM)
    draw = ImageDraw.Draw(image)
    for glyph, left, top, size, stride in WRITING_FOCUS_ROWS:
        strokes = STROKES[glyph]
        xs, ys = zip(*(point for stroke in strokes for point in stroke))
        width, height = max(xs) - min(xs), max(ys) - min(ys)
        margin = 12 if size > 100 else 9
        scale = (size - 2 * margin) / max(width, height)
        stroke_width = 14 if size > 100 else 8
        for step in range(1, len(strokes) + 1):
            x = left + (step - 1) * stride
            draw.rounded_rectangle((x, top, x + size - 1, top + size - 1), radius=8, outline=GRID, width=2)
            draw.line((x + size / 2, top + 4, x + size / 2, top + size - 5), fill=GUIDE, width=2)
            draw.line((x + 4, top + size / 2, x + size - 5, top + size / 2), fill=GUIDE, width=2)
            center_x = x + (size - width * scale) / 2
            center_y = top + (size - height * scale) / 2
            for index, stroke in enumerate(strokes[:step], 1):
                points = [(center_x + (sx - min(xs)) * scale, center_y + (sy - min(ys)) * scale)
                          for sx, sy in stroke]
                draw.line(points, fill=RUST if index == step else INK, width=stroke_width, joint="curve")
    return image


def assemble_pictures(tile_dir, columns, names):
    cell_width, cell_height, gutter = 340, 238, 16
    rows = (len(names) + columns - 1) // columns
    image = Image.new("RGB", (columns * cell_width, rows * cell_height), CREAM)
    for index, name in enumerate(names):
        with Image.open(tile_dir / f"{name}.png") as raw:
            tile = ImageOps.contain(raw.convert("RGB"), (cell_width - gutter, cell_height - gutter))
        left = index % columns * cell_width + (cell_width - tile.width) // 2
        top = index // columns * cell_height + (cell_height - tile.height) // 2
        image.paste(tile, (left, top))
    return image


def name_and_talk(tile_dir, font):
    with Image.open(tile_dir / "name-and-talk-base.png") as raw:
        original = raw.convert("RGB")
    width, height = original.size
    label = ImageDraw.Draw(original)
    label.text((width * .684, height * .778), "小乐", font=ImageFont.truetype(font, round(width * .048)),
               fill=INK, anchor="mm")
    canvas = Image.new("RGB", (width + 228, height), CREAM)
    canvas.paste(original, (0, 0))
    draw = ImageDraw.Draw(canvas)
    draw.rounded_rectangle((width + 26, 103, width + 202, 231), radius=12,
                           fill="#fefbf1", outline=GRID, width=3)
    draw.text((width + 114, 166), "小禾", font=ImageFont.truetype(font, 49), fill=INK, anchor="mm")
    return canvas


def add_opposite_words(pictures, font):
    width, height = pictures.size
    result = Image.new("RGB", (width, height + 136), CREAM)
    result.paste(pictures, (0, 0))
    draw = ImageDraw.Draw(result)
    typeface = ImageFont.truetype(font, 40)
    for index, pair in enumerate(OPPOSITE_WORDS):
        x = (index % 3 * 2 + 1) * width / 6
        y = height + 36 + (index // 3) * 61
        draw.rounded_rectangle((x - 100, y - 25, x + 100, y + 25), radius=11, fill="#e6efe2")
        draw.text((x, y), pair, font=typeface, fill=INK, anchor="mm")
    return result


def opposite_examples(font):
    image = Image.new("RGB", (680, 476), CREAM)
    draw = ImageDraw.Draw(image)
    typeface = ImageFont.truetype(font, 46)
    draw.line((340, 55, 340, 215), fill=INK, width=10)
    for direction, label in ((-1, "北"), (1, "南")):
        tip = 340 + direction * 185
        draw.polygon(
            [(340, 66), (tip - direction * 43, 66), (tip - direction * 43, 47),
             (tip, 94), (tip - direction * 43, 141), (tip - direction * 43, 122), (340, 122)],
            fill=INK,
        )
        draw.text((340 + direction * 85, 94), label, font=typeface, fill=CREAM, anchor="mm")

    for left, token_x in ((72, 177), (396, 633)):
        draw.rounded_rectangle((left, 271, left + 210, 430), radius=10,
                               fill="#e6efe2", outline=INK, width=8)
        draw.ellipse((token_x - 20, 330, token_x + 20, 370), fill=RUST)
    return image


def two_time_plans(tile_dir):
    with Image.open(tile_dir / "time-plan.png") as morning:
        top = morning.convert("RGB")
    spring = assemble_pictures(tile_dir, 2, ("spring-seeds", "spring-plot"))
    canvas = Image.new("RGB", (top.width, top.height + spring.height), CREAM)
    canvas.paste(top, (0, 0))
    canvas.paste(spring, (0, top.height))
    return canvas


BRIDGE_LINE_X = 108
BOAT_STAGES = ((56, 153), (145, 194))


def opposites_with_boat_order(tile_dir):
    with Image.open(tile_dir / "opposites.png") as original:
        canvas = original.convert("RGB")
    for index, (green_x, orange_x) in enumerate(BOAT_STAGES):
        panel = Image.new("RGB", (226, 222), "#c4e2dd")
        draw = ImageDraw.Draw(panel)
        draw.line((BRIDGE_LINE_X, 29, BRIDGE_LINE_X, 192), fill="#506c63", width=12)
        draw.line((BRIDGE_LINE_X - 17, 36, BRIDGE_LINE_X + 17, 36), fill="#506c63", width=5)
        draw.line((BRIDGE_LINE_X - 17, 185, BRIDGE_LINE_X + 17, 185), fill="#506c63", width=5)
        draw.line((18, 113, 210, 113), fill="#366d71", width=6)
        draw.polygon([(212, 113), (190, 100), (190, 126)], fill="#366d71")
        for x, color in ((green_x, "#567234"), (orange_x, "#bd541f")):
            draw.polygon([(x - 19, 103), (x + 20, 103), (x + 12, 128), (x - 14, 128)],
                         fill=color)
            draw.polygon([(x - 5, 103), (x - 5, 82), (x + 16, 103)], fill=color)
        canvas.paste(panel, (736, index * 238 + 8))
    return canvas


def opposite_presentation_tiles(tile_dir):
    comparison = opposites_with_boat_order(tile_dir)
    familiar = comparison.crop((40, 0, 640, 476))
    crossing = Image.new("RGB", (226, 250), CREAM)
    for stage in range(len(BOAT_STAGES)):
        offset = stage * 238
        # Both rectangles retain the complete boats and the same crossing line.
        frame = comparison.crop((736, offset + 58, 962, offset + 179))
        crossing.paste(frame, (0, stage * 129))
    return familiar, crossing


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=SOURCE / "assets")
    parser.add_argument("--approved-tiles", type=Path)
    parser.add_argument("--font", type=Path)
    args = parser.parse_args()
    if args.approved_tiles is not None and args.font is None:
        parser.error("--approved-tiles requires a font for the modeled workbook and name card")
    args.out.mkdir(parents=True, exist_ok=True)
    writing_focus_grid().save(args.out / "writing-grid.png", optimize=True)
    if args.approved_tiles is not None:
        for name, (columns, tiles) in PICTURE_GROUPS.items():
            image = assemble_pictures(args.approved_tiles, columns, tiles)
            if name == "opposites":
                image = add_opposite_words(image, str(args.font))
            image.save(args.out / f"{name}.png", optimize=True)
        name_and_talk(args.approved_tiles, str(args.font)).save(args.out / "name-and-talk.png", optimize=True)


if __name__ == "__main__":
    main()
