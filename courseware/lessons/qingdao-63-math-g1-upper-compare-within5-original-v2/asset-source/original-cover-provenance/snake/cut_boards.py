"""Slice preserved ImageGen boards and remove cream backing around their subjects."""
from pathlib import Path

from PIL import Image, ImageChops, ImageFilter

ART = Path(__file__).resolve().parent


def crop(im, rect):
    factor = im.width / 800
    return im.crop(tuple(round(value * factor) for value in rect))


def role_cut(board, rect, threshold):
    image = crop(board, rect).convert("RGBA")
    # Use the palette separation of this specific board's quiet cream backing.
    # The strongest shape mask is expanded slightly to retain cream highlights.
    rgb = image.convert("RGB")
    chroma = ImageChops.subtract(rgb.getchannel("R"), rgb.getchannel("B"))
    dark = rgb.getchannel("R").point(lambda v: 255 if v < 225 else 0)
    color = chroma.point(lambda v: 255 if v > threshold else 0)
    alpha = ImageChops.lighter(dark, color).filter(ImageFilter.MedianFilter(5))
    alpha = alpha.filter(ImageFilter.MaxFilter(7)).filter(ImageFilter.GaussianBlur(1))
    image.putalpha(alpha)
    return image.crop(alpha.getbbox())


def main():
    out = ART.parent / "assets"
    cuts = ART / "cutouts"
    scenes = Image.open(ART / "originals/harvest-scenes-and-stages.png")
    positions = {
        "compare-methods": (6, 6, 396, 220),
        "harvest-home": (405, 6, 795, 220),
        "harvest-hop-stage": (105, 229, 395, 444),
        "harvest-samples-stage": (405, 229, 794, 444),
    }
    for name, bounds in positions.items():
        crop(scenes, bounds).save(out / f"{name}.png", optimize=True)

    food = Image.open(ART / "originals/harvest-food-and-household-cutouts.png")
    names = [
        "pumpkin", "red-apple", "bell-pepper", "potato", "tomato", "small-pepper",
        "wood-block", "cloth-ball", "small-cup", "foam-ball", "stone", "pear",
    ]
    for index, name in enumerate(names):
        col, row = index % 4, index // 4
        image = crop(food, (col * 200, row * 200, (col + 1) * 200, (row + 1) * 200))
        image.putalpha(image.getchannel("A").point(lambda v: 0 if v < 52 else v))
        image = image.crop(image.getchannel("A").getbbox())
        image.save(cuts / f"{name}.png", optimize=True)

    roles = Image.open(ART / "originals/harvest-role-and-extra-sprites.png")
    names = ["hop-ready", "hop-run", "hop-air", "garden-snake", "harvest-sticker", "plum", "turnip"]
    for index, (name, threshold) in enumerate(zip(names, (41, 42, 42, 43, 45, 44, 44))):
        col, row = index % 4, index // 4
        path = cuts if name in ("plum", "turnip") else out
        image = role_cut(roles, (col * 200 + 6, row * 200 + 6, (col + 1) * 200 - 6, (row + 1) * 200 - 6), threshold)
        image.thumbnail((360, 360), Image.Resampling.LANCZOS)
        image.save(path / f"{name}.png", optimize=True)


if __name__ == "__main__":
    main()
