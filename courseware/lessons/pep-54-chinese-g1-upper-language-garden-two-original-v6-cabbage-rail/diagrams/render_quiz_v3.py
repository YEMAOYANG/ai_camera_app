"""Render unambiguous paper-painting and round seed visuals for the picture quiz."""

from PIL import Image, ImageDraw, ImageOps

from render_literacy import ASSETS, CREAM, PAPER, PINE

SEED = "#4b312a"
SEED_LIGHT = "#714c3c"


def paint_card():
    image = Image.new("RGB", (480, 370), CREAM)
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle((33, 29, 396, 341), 10, fill="#875c43")
    draw.polygon([(41, 37), (378, 37), (394, 327), (52, 341)], fill=PAPER)
    with Image.open(ASSETS / "flower-on-paper.png") as original:
        crop = ImageOps.contain(original.convert("RGBA"), (296, 272))
    image.paste(crop, (58, 54), crop)
    # The visible page, bound board, brush and paint pans clarify it is an illustration.
    draw.ellipse((347, 230, 466, 347), fill="#dbaf77", outline="#875c43", width=5)
    for index, fill in enumerate(("#ad6376", "#db9266", PINE)):
        x = 370 + index * 26
        draw.ellipse((x, 301, x + 16, 317), fill=fill)
    draw.line((309, 140, 448, 237), fill=PINE, width=16)
    draw.polygon([(300, 133), (321, 139), (312, 153), (288, 146), (264, 125)], fill="#a75e71")
    return image


def round_seed(draw, x, y, diameter):
    radius = diameter / 2
    draw.ellipse((x - radius, y - radius, x + radius, y + radius),
                 fill=SEED, outline=SEED_LIGHT, width=1)


def seed_box():
    image = Image.new("RGB", (465, 370), CREAM)
    draw = ImageDraw.Draw(image)
    draw.polygon([(75, 147), (151, 55), (389, 55), (368, 149)], fill="#9b613b")
    draw.polygon([(98, 139), (166, 73), (367, 73), (350, 137)], fill="#c38a55")
    draw.polygon([(58, 158), (368, 149), (412, 235), (89, 252)], fill="#aa754c", outline="#754a36")
    draw.polygon([(70, 168), (350, 162), (376, 219), (88, 232)], fill="#e9c08c")
    draw.polygon([(89, 248), (409, 228), (386, 307), (117, 329)], fill="#ac754f")
    draw.line((89, 249, 409, 232), fill="#7f513b", width=6)
    for x, y, diameter in ((116, 193, 12), (153, 192, 10), (181, 184, 10),
                           (215, 207, 13), (242, 183, 12), (275, 201, 11),
                           (312, 184, 11), (333, 211, 10), (156, 213, 12)):
        round_seed(draw, x, y, diameter)
    return image


def plant_seed():
    image = Image.new("RGB", (465, 370), CREAM)
    draw = ImageDraw.Draw(image)
    draw.polygon([(0, 261), (60, 231), (117, 224), (160, 232), (195, 227), (268, 230),
                  (358, 232), (465, 255), (465, 370), (0, 370)], fill="#805336")
    for x, y, r in [(28, 308, 13), (92, 271, 11), (128, 321, 17), (218, 294, 14),
                    (308, 276, 17), (371, 299, 16), (432, 328, 13)]:
        draw.ellipse((x-r, y-r*.5, x+r, y+r*.5), fill="#a6764d")
    draw.ellipse((143, 252, 185, 275), fill="#593d2d")
    round_seed(draw, 165, 261, 13)
    with Image.open(ASSETS / "seed-in-soil.png") as old:
        # Crop out the elongated seed from the generated original.
        original = old.convert("RGBA").crop((75, 0, 389, 237))
    image.paste(original, (91, 4), original)
    return image


def main():
    for name, image in (("painted-flower-with-brush", paint_card()),
                        ("round-seeds-in-box", seed_box()),
                        ("round-seed-in-soil", plant_seed())):
        image.save(ASSETS / (name + ".png"), optimize=True)


if __name__ == "__main__":
    main()
