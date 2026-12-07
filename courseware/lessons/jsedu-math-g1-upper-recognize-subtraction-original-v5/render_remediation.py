"""Compose the single example and approved ImageGen props for this lesson."""

import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

from diagrams import FONT, INK, ORANGE, PAPER, TEAL, canvas

ROOT = Path(__file__).parent
SOURCE = ROOT / "art-source"
ASSETS = ROOT / "assets"


def keyed_crop(board, box):
    crop = board.crop(box)
    return crop.crop(crop.getchannel("A").getbbox())


def stamp(image, prop, x, y, width, height):
    tile = prop.copy()
    tile.thumbnail((width, height), Image.Resampling.LANCZOS)
    image.paste(tile, (x + (width - tile.width) // 2, y + (height - tile.height) // 2), tile)


def slash(draw, x, y, width, height, stroke=11):
    draw.line((x, y + height, x + width, y), fill=ORANGE, width=stroke)


def tray_picture(name, prop, removed):
    image, draw = canvas()
    draw.rounded_rectangle((32, 74, 803, 314), radius=25, outline=INK, width=12)
    for index in range(5):
        x = 72 + 142 * index
        stamp(image, prop, x, 104, 128, 182)
        if index >= 5 - removed:
            slash(draw, x + 8, 127, 112, 136)
    image.save(ASSETS / f"{name}.png")


def pencil_story(marker):
    image, draw = canvas()
    for index in range(5):
        x = 44 + 150 * index
        stamp(image, marker, x, 69, 118, 242)
    # The two rightmost objects are the ones borrowed by the other child.
    draw.rounded_rectangle((484, 61, 768, 329), radius=15, outline=INK, width=9)
    image.save(ASSETS / "quiz-five-pencil-story.png")


def blocks(draw, x, y, count=5, removed=0, size=42, gap=13):
    for index in range(count):
        left = x + index * (size + gap)
        draw.rounded_rectangle((left, y, left + size, y + size), radius=7, fill=TEAL)
        if index >= count - removed:
            slash(draw, left - 4, y - 3, size + 8, size + 6, max(5, size // 7))


def story_and_blocks(pinwheel):
    image = Image.new("RGB", (620, 455), PAPER)
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle((15, 20, 605, 236), radius=22, outline=INK, width=9)
    for index in range(5):
        x = 32 + index * 115
        stamp(image, pinwheel, x, 46, 103, 165)
        if index >= 2:
            slash(draw, x + 5, 57, 97, 147)
        x_center = x + 51
        draw.line((x_center, 251, x_center, 329), fill="#6c8b80", width=6)
        draw.polygon([(x_center - 9, 319), (x_center + 9, 319), (x_center, 333)], fill="#6c8b80")
    blocks(draw, 53, 351, removed=3, size=61, gap=54)
    image.save(ASSETS / "five-three-story-and-blocks.png")


def number_line():
    image = Image.new("RGB", (960, 240), PAPER)
    draw = ImageDraw.Draw(image)
    font = ImageFont.truetype(FONT, 89)
    marks = [85 + 155 * value for value in range(6)]
    y = 146
    draw.line((42, y, 925, y), fill=INK, width=9)
    for value, x in enumerate(marks):
        draw.line((x, y - 13, x, y + 15), fill=INK, width=8)
        draw.text((x, 170), str(value), font=font, anchor="mt", fill=INK, stroke_width=5)
    draw.ellipse((marks[5] - 17, y - 17, marks[5] + 17, y + 17), fill=TEAL)
    draw.ellipse((marks[2] - 14, y - 14, marks[2] + 14, y + 14), fill=ORANGE)
    for value in (5, 4, 3):
        start, end = marks[value], marks[value - 1]
        points = [(start + (end - start) * t / 24, 122 - 73 * (1 - (2 * t / 24 - 1) ** 2)) for t in range(25)]
        draw.line(points, fill=ORANGE, width=20)
        draw.polygon([(end, 122), (end + 10, 86), (end + 37, 110)], fill=ORANGE)
    image.save(ASSETS / "five-three-number-line.png")


def from_equation():
    image = Image.new("RGB", (960, 240), PAPER)
    draw = ImageDraw.Draw(image)
    font = ImageFont.truetype(FONT, 77)
    draw.text((480, 55), "5 − 3 = 2", font=font, anchor="mm", fill=INK)
    blocks(draw, 89, 135, size=50, gap=15)
    blocks(draw, 566, 135, removed=3, size=50, gap=15)
    draw.line((424, 160, 533, 160), fill=INK, width=9)
    draw.polygon([(533, 160), (506, 146), (506, 174)], fill=INK)
    image.save(ASSETS / "five-three-from-equation.png")


def main():
    board_path = SOURCE / "windmill-paper-original.png"
    board = Image.open(board_path).convert("RGBA")
    width, height = board.size
    props = {
        "pinwheel": keyed_crop(board, (0, 0, width // 2, height)),
        "paper": keyed_crop(board, (width // 2, 0, width, height)),
    }
    for key, prop in props.items():
        prop.save(SOURCE / f"generated-{key}.png")
    tray_picture("story-pinwheel-original", props["pinwheel"], 0)
    tray_picture("story-pinwheel-remaining", props["pinwheel"], 3)
    tray_picture("story-craft-paper", props["paper"], 3)
    pencil_story(Image.open(SOURCE / "prop-marker.png").convert("RGBA"))
    story_and_blocks(props["pinwheel"])
    number_line()
    from_equation()


if __name__ == "__main__":
    main()
