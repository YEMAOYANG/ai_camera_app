"""Render the lesson's exact body-part quantities from registered PNG cutouts."""
from pathlib import Path
from PIL import Image

ASSETS = Path(__file__).resolve().parents[1] / "assets"

def paste(canvas, name, box):
    image = Image.open(ASSETS / ("unit-" + name + ".png")).convert("RGBA")
    image.thumbnail((box[2], box[3]), Image.Resampling.LANCZOS)
    canvas.alpha_composite(image, (
        box[0] + (box[2] - image.width) // 2,
        box[1] + (box[3] - image.height) // 2,
    ))

def quantity(part, number):
    image = Image.new("RGBA", (600, 300), "#fff3dc")
    columns = min(number, 3)
    rows = (number + columns - 1) // columns
    for index in range(number):
        paste(image, part, (
            20 + index % columns * (560 // columns),
            16 + index // columns * (268 // rows),
            560 // columns - 14, 268 // rows - 10,
        ))
    return image

def robot(eyes):
    image = Image.new("RGBA", (620, 480), "#fff3dc")
    paste(image, "torso", (185, 210, 250, 180))
    paste(image, "head", (170, 15, 280, 220))
    for index in range(eyes):
        paste(image, "eye", (200 + index * (220 // eyes), 85, 220 // eyes - 8, 80))
    for index in range(2):
        paste(image, "hand", (30 if index % 2 == 0 else 465, 225, 125, 90))
    for left in (200, 325):
        paste(image, "foot", (left, 385, 100, 85))
    return image
