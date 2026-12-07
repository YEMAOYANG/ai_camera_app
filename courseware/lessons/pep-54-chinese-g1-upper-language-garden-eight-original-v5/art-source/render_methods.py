"""Compose the accepted pushcart illustration with a lift-sling geometry diagram."""
from pathlib import Path

from PIL import Image, ImageDraw, ImageOps

ASSETS = Path(__file__).resolve().parent.parent / "assets"
CREAM = "#fff8e8"
PINE = "#234f41"
ORANGE = "#bd5936"


def build():
    canvas = Image.new("RGB", (1000, 405), CREAM)
    draw = ImageDraw.Draw(canvas)
    cart = Image.open(ASSETS / "pumpkin-cart.png").convert("RGBA")
    cart = ImageOps.contain(cart, (480, 210))
    canvas.paste(cart, (12, 110), cart)
    draw.line((499, 30, 499, 374), "#d9c5a8", 4)
    draw.line((523, 320, 646, 320, 646, 284, 958, 284), PINE, 7)

    # The right pane is a schematic, not a depiction of another story event.
    # Broad straps support the object underneath; raised endpoints are the grips.
    sling = [(551, 130), (649, 191), (701, 218), (798, 218), (850, 191), (948, 130)]
    draw.line(sling, ORANGE, 16, joint="curve")
    draw.rounded_rectangle((534, 110, 572, 145), 12, fill=PINE)
    draw.rounded_rectangle((929, 110, 967, 145), 12, fill=PINE)
    draw.ellipse((676, 83, 823, 219), fill="#e59348", outline=PINE, width=5)
    draw.arc((700, 83, 799, 219), 70, 290, fill=ORANGE, width=4)
    draw.line((752, 85, 758, 60, 772, 56), PINE, 10, joint="curve")
    draw.line(sling, ORANGE, 14, joint="curve")
    for x in (551, 949):
        draw.line((x, 110, x, 60), PINE, 5)
        draw.polygon([(x, 47), (x - 11, 64), (x + 11, 64)], fill=PINE)
    canvas.save(ASSETS / "pumpkin-methods.png", optimize=True)


def recap():
    canvas = Image.new("RGB", (1000, 390), CREAM)
    layout = (
        ("word-yuan", (18, 9, 360, 185)),
        ("wish-walk", (505, 9, 460, 185)),
        ("bamboo-lean", (18, 196, 460, 185)),
        ("pumpkin-cart", (505, 196, 460, 185)),
    )
    for key, (x, y, width, height) in layout:
        image = Image.open(ASSETS / f"{key}.png").convert("RGBA")
        image = ImageOps.contain(image, (width, height))
        canvas.paste(image, (x + (width - image.width) // 2, y), image)
    canvas.save(ASSETS / "garden-eight-recap-close.png", optimize=True)


if __name__ == "__main__":
    build()
    recap()
