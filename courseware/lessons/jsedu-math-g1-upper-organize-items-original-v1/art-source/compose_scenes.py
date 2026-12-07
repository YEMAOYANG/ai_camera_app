from pathlib import Path

from PIL import Image, ImageDraw, ImageOps


ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "assets"
SPRITES = ROOT / "art-source" / "approved-slices"
PAPER = "#fff4dc"
INK = "#263f35"
TOOLS = ("paint-brush", "thread-roll", "paint-sponge", "needle-case")


def paste(canvas, key, x, y, span):
    candidate = ASSETS / f"{key}.png"
    if not candidate.is_file():
        candidate = SPRITES / f"{key}.png"
    with Image.open(candidate) as source:
        art = source.convert("RGBA")
    art.thumbnail((span, span), Image.Resampling.LANCZOS)
    canvas.paste(art, (round(x - art.width / 2), round(y - art.height / 2)), art)


def panel(size=(840, 270)):
    return Image.new("RGB", size, PAPER)


def cabinet(canvas, box, *, fill="#e3ecd7"):
    ImageDraw.Draw(canvas).rounded_rectangle(box, radius=18, fill=fill, outline=INK, width=6)


def split_trays(left, right, *, tall=False, show_samples=True):
    frame = panel((350, 430) if tall else (840, 270))
    boxes = ((20, 20, 330, 208), (20, 221, 330, 410)) if tall else (
        (25, 27, 412, 244), (429, 27, 815, 244))
    for sample, tokens, (x1, y1, x2, y2) in zip(
            ("paint-tray", "sew-tray"), (left, right), boxes, strict=True):
        cabinet(frame, (x1, y1, x2, y2))
        if show_samples:
            paste(frame, sample, x1 + 51, y1 + 52, 80)
        wide = x2 - x1
        for i, token in enumerate(tokens):
            paste(frame, token, x1 + wide * (.27 + i * .23), y1 + (y2 - y1) * .64,
                  min(110, round(wide * .31)))
    return frame


def bag_yard(choice):
    frame = panel()
    cabinet(frame, (28, 20, 810, 251), fill="#f2e4c8")
    paste(frame, "school-bag", 430, 134, 218)
    paste(frame, "pencil-case", 205, 191, 125)
    draw = ImageDraw.Draw(frame)
    draw.rounded_rectangle((625, 176, 735, 220), radius=6, fill="#acd0b0", outline=INK, width=4)
    if choice == "side":
        # The code-drawn pocket lip visibly supports the lower half of the bottle.
        paste(frame, "bottle", 512, 140, 78)
        draw.rounded_rectangle((480, 149, 544, 194), radius=11, fill="#b4cf9b",
                               outline=INK, width=4)
        draw.line((486, 158, 537, 158), fill="#527851", width=3)
    elif choice == "case":
        paste(frame, "bottle", 205, 146, 100)
        draw.line((168, 192, 242, 192), fill="#8c4a32", width=5)
    else:
        paste(frame, "bottle", 773, 130, 91)
        draw.line((742, 164, 792, 164), fill="#8c4a32", width=5)
    return frame


def main():
    left = panel((350, 430))
    cabinet(left, (26, 43, 323, 392))
    for token, (x, y) in zip(TOOLS, ((90, 130), (244, 290), (237, 132), (110, 292)), strict=True):
        paste(left, token, x, y, 117)
    left.save(ASSETS / "supplies-mixed.png")
    split_trays(("paint-brush", "paint-sponge"), ("thread-roll", "needle-case")).save(
        ASSETS / "supplies-sorted.png")
    before_after = panel()
    layout = [
        split_trays(("paint-brush",), ("thread-roll", "paint-sponge"), tall=True, show_samples=False),
        split_trays(("paint-brush", "paint-sponge"), ("thread-roll",), tall=True, show_samples=False),
    ]
    for index, image in enumerate(layout):
        image.thumbnail((350, 235), Image.Resampling.LANCZOS)
        before_after.paste(image, (85 + 420 * index, 17))
    draw = ImageDraw.Draw(before_after)
    draw.line((340, 135, 466, 135), fill=INK, width=12)
    draw.polygon(((466, 114), (492, 135), (466, 156)), fill=INK)
    before_after.save(ASSETS / "supplies-corrected.png")

    for name, positions in [
        ("home-mixed", (95, 240)),
        ("home-sorted", (95, 620)),
    ]:
        tall = name == "home-mixed"
        frame = panel((350, 430) if tall else (840, 270))
        if tall:
            paste(frame, "home-backdrop", 175, 185, 340)
        else:
            cabinet(frame, (28, 28, 395, 245))
            cabinet(frame, (421, 28, 810, 245))
        for token, x in zip(("toy", "sweater"), positions, strict=True):
            paste(frame, token, x, 295 if tall else 145, 140)
        frame.save(ASSETS / (name + ".png"))
    bag_yard("side").save(ASSETS / "organize-bag.png")

    for label, groups in {
        "a": (("paint-brush", "thread-roll"), ("paint-sponge",)),
        "b": (("paint-brush", "paint-sponge"), ("thread-roll",)),
        "c": (("paint-sponge", "thread-roll"), ("paint-brush",)),
    }.items():
        split_trays(*groups).save(ASSETS / f"quiz-1-{label}.png")
    for label, layout in zip("abc", ("case", "clip", "side"), strict=True):
        bag_yard(layout).save(ASSETS / f"quiz-4-{label}.png")

    with Image.open(ASSETS / "game-backdrop.png") as backdrop:
        for scene, objects in [
            ("sort-supplies", ("paint-brush", "thread-roll")),
            ("sort-books", ("book-a", "book-c")),
        ]:
            canvas = ImageOps.fit(backdrop.convert("RGB"), (640, 640))
            cabinet(canvas, (103, 175, 537, 465))
            for token, x in zip(objects, (226, 414), strict=True):
                paste(canvas, token, x, 285, 155)
            paste(canvas, "game-cart", 320, 477, 160)
            canvas.save(ASSETS / f"cover-{scene}.png")


if __name__ == "__main__":
    main()
