"""Render diagrams for the five-four Crow Drinks Water lesson."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageOps

ASSETS = Path(__file__).resolve().parents[1] / "assets"
PAPER = "#fff3dd"
INK = "#316862"
WATER = "#5db3c3"
STONE = "#866c51"


def bird_search():
    image = Image.new("RGBA", (560, 300), PAPER)
    draw = ImageDraw.Draw(image)
    crow = Image.open(ASSETS / "crow-stand.png").convert("RGBA")
    crow = crow.crop(crow.getbbox())
    crow.thumbnail((181, 171))
    for centre, bird, flip in [(144, ImageOps.mirror(crow), False), (416, crow, True)]:
        draw.rounded_rectangle((centre - 128, 21, centre + 128, 277), radius=20,
                               fill="#fff9eb", outline=INK, width=5)
        draw.ellipse((centre - 99, 218, centre + 99, 247), fill="#e5d0a2")
        image.alpha_composite(bird, (centre - bird.width // 2, 224 - bird.height))
        direction = 1 if flip else -1
        for step in range(3):
            x = centre + direction * (80 + 13 * step)
            y = 105 - 13 * step
            draw.ellipse((x - 4, y - 4, x + 4, y + 4), fill=INK)
    image.save(ASSETS / "crow-search-two-directions-five-four.png")


def compare_stone_and_mouth():
    image = Image.new("RGB", (540, 360), PAPER)
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle((12, 12, 527, 347), radius=20, fill="#fff9eb", outline=INK, width=5)
    draw.polygon([(204, 151), (336, 151), (336, 198), (391, 251), (391, 315),
                  (149, 315), (149, 251), (204, 198)], fill="#d9f1ed", outline=INK, width=8)
    draw.rectangle((153, 278, 387, 311), fill=WATER)
    draw.line((153, 277, 387, 277), fill=INK, width=5)
    draw.ellipse((203, 130, 337, 167), fill="#f8ffff", outline=INK, width=7)
    draw.ellipse((243, 45, 297, 84), fill=STONE, outline="#4f3625", width=4)
    draw.line((270, 93, 270, 121), fill="#a14830", width=8)
    draw.polygon([(257, 112), (283, 112), (270, 124)], fill="#a14830")
    image.save(ASSETS / "stone-fits-bottle-five-four.png")


def many_stones():
    image = Image.new("RGBA", (560, 300), PAPER)
    draw = ImageDraw.Draw(image)
    for left in (16, 290):
        draw.rounded_rectangle((left, 21, left + 254, 277), radius=20,
                               fill="#fff9eb", outline=INK, width=5)
    crow = Image.open(ASSETS / "story-dry.png").convert("RGBA")
    crow = crow.crop(crow.getbbox())
    crow.thumbnail((224, 232))
    image.alpha_composite(crow, (143 - crow.width // 2, 149 - crow.height // 2))
    for x, y, size in [(329, 199, 22), (365, 229, 28), (408, 204, 25), (448, 229, 28),
                       (491, 196, 34), (514, 232, 20), (396, 252, 19), (469, 258, 24)]:
        draw.ellipse((x - size // 2, y - size // 3, x + size // 2, y + size // 3),
                     fill=STONE, outline="#4f3625", width=3)
    image.save(ASSETS / "dry-and-many-stones-five-four.png")


if __name__ == "__main__":
    bird_search()
    compare_stone_and_mouth()
    many_stones()
