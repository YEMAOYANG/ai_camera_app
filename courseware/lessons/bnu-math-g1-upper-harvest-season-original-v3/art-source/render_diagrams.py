"""Render exact geometry and ordered rows using the accepted lesson cutouts."""
import argparse
from pathlib import Path

from PIL import Image, ImageDraw, ImageOps

CREAM = "#fff8e8"
PINE = "#234d3d"
WOOD = "#a47747"
GUIDE = "#c8b18c"
WIDTH = 960
HEIGHT = 410

SAMPLE_ART = {
    1: "small-pepper", 2: "bell-pepper", 3: "plum", 4: "potato", 5: "pear",
    6: "tomato", 7: "red-apple", 8: "turnip", 9: "pumpkin",
}
SIZE_ART = {"tiny": 38, "small": 59, "medium": 83, "large": 107, "biggest": 132}


def background(width=WIDTH, height=HEIGHT):
    return Image.new("RGB", (width, height), CREAM)


def place_sprite(image, raw, key, center, height, box_width=None, *, angle=0):
    src = Image.open(raw / f"{key}.png").convert("RGBA")
    if angle:
        src = src.rotate(angle, resample=Image.Resampling.BICUBIC, expand=True)
        # The fixed rotated chili occupies the central stripe. Discard the stray
        # adjacent atlas edge, so the visibly lowest part rests on the pan.
        if key == "small-pepper":
            src = src.crop((0, round(src.height * .38), src.width, round(src.height * .65)))
    box = src.getbbox()
    if box:
        src = src.crop(box)
    target_width = box_width or round(src.width * height / src.height)
    factor = min(target_width / src.width, height / src.height)
    src = src.resize((round(src.width * factor), round(src.height * factor)), Image.Resampling.LANCZOS)
    x, bottom = center
    image.paste(src, (round(x - src.width / 2), round(bottom - src.height)), src)


def pan_geometry(center, hub_y, left_is_heavier, span=310):
    """Return equally spaced beam ends and vertical hanger endpoints."""
    if left_is_heavier not in (-1, 0, 1):
        raise ValueError("scale orientation must be -1, 0 or 1")
    offset = round(span * .16) * left_is_heavier
    left, right = center - span // 2, center + span // 2
    return ((left, hub_y + offset), (right, hub_y - offset))


def draw_scale(image, raw, center, hub_y, samples, relation, span=310):
    draw = ImageDraw.Draw(image)
    left, right = pan_geometry(center, hub_y, relation, span)
    height = span // 6
    draw.polygon([(center, hub_y + 8), (center - 24, hub_y + 119), (center + 24, hub_y + 119)], fill=WOOD)
    draw.line((center - 62, hub_y + 120, center + 62, hub_y + 120), fill=PINE, width=8)
    draw.line((*left, *right), fill=WOOD, width=9)
    draw.ellipse((center - 9, hub_y - 9, center + 9, hub_y + 9), fill=PINE)
    for (x, pivot), sample in zip((left, right), samples):
        pan = pivot + height
        rim = max(40, span // 5)
        draw.line((x, pivot, x - rim // 2, pan, x + rim // 2, pan, x, pivot), fill=PINE, width=3)
        draw.arc((x - rim // 2, pan - 12, x + rim // 2, pan + 21), 0, 180, fill=PINE, width=6)
        if sample:
            name, size, *rotation = sample
            place_sprite(image, raw, name, (x, pan + 3), size, round(span * .43),
                         angle=rotation[0] if rotation else 0)
        draw.line((x - rim // 2, pan + 3, x + rim // 2, pan + 3), fill=PINE, width=5)


def line_up(image, raw, key, heights, *, floor=335):
    draw = ImageDraw.Draw(image)
    draw.line((42, floor, WIDTH - 42, floor), fill=GUIDE, width=6)
    for x, h in zip((185, 480, 775), heights):
        place_sprite(image, raw, key, (x, floor), h, 276)


def save(image, out, name):
    image.save(out / f"{name}.png", optimize=True)


def render(raw, out):
    out.mkdir(parents=True, exist_ok=True)
    for name, heights in {
        "harvest-sizes": (214, 155, 95),
        "apple-order-abc": (226, 154, 87),
        "apple-order-acb": (226, 87, 154),
        "apple-order-cab": (87, 226, 154),
    }.items():
        image = background()
        line_up(image, raw, "pumpkin" if name == "harvest-sizes" else "red-apple", heights)
        save(image, out, name)

    image = background()
    for center, samples, relation in (
        (170, (None, None), 0),
        (480, (("potato", 48), ("bell-pepper", 65)), 1),
        (785, (("bell-pepper", 65), ("potato", 48)), -1),
    ):
        draw_scale(image, raw, center, 154, samples, relation, 170)
    save(image, out, "balanced-pans")

    image = background()
    draw_scale(image, raw, 240, 160, (("pumpkin", 116), ("tomato", 53)), 1)
    draw_scale(image, raw, 710, 160, (("tomato", 53), ("small-pepper", 51, -48)), 1)
    save(image, out, "shared-reference")

    image = background()
    line = 340
    ImageDraw.Draw(image).line((25, line, 440, line), fill=GUIDE, width=6)
    place_sprite(image, raw, "bell-pepper", (135, line), 174, 195)
    place_sprite(image, raw, "potato", (357, line), 95, 140)
    draw_scale(image, raw, 700, 159, (("bell-pepper", 127), ("potato", 75)), -1)
    save(image, out, "size-weight-different")

    for suffix, relation in (("low", 1), ("high", -1), ("even", 0)):
        image = background()
        draw_scale(image, raw, 480, 149, (("wood-block", 84), ("cloth-ball", 83)), relation, 420)
        save(image, out, f"scale-wood-{suffix}")
        image = background()
        draw_scale(image, raw, 480, 155, (("foam-ball", 151), ("stone", 70)), relation, 420)
        save(image, out, f"foam-{suffix}")

    for suffix, links in {"heavier": (1, 1), "lighter": (-1, -1), "even": (0, 0)}.items():
        image = background()
        draw_scale(image, raw, 240, 160, (("stone", 70), ("small-cup", 84)), links[0])
        draw_scale(image, raw, 710, 160, (("small-cup", 84), ("cloth-ball", 64)), links[1])
        save(image, out, f"bridge-{suffix if suffix == 'even' else 'stone-' + suffix}")

    for key, height in SIZE_ART.items():
        card = Image.new("RGBA", (158, 151))
        place_sprite(card, raw, "pumpkin", (79, 147), height, 150)
        save(card, out, f"fruit-{key}")
    for rank, key in SAMPLE_ART.items():
        card = Image.new("RGBA", (185, 185))
        place_sprite(card, raw, key, (92, 174), 160, 164)
        save(card, out, f"weigh-sample-{rank}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cuts", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    render(args.cuts, args.out)


if __name__ == "__main__":
    main()
