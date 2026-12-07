"""Render the existing force diagram with readable markers at its original stroke starts."""

from pathlib import Path

from PIL import Image, ImageDraw


CENTERS = ((78, 131), (353, 92))
RADIUS = 26
RING_COLOR = "#6b1740"
CENTER_COLOR = "#f9d083"
RING_WIDTH = 13


def draw_start_markers(base):
    image = base.convert("RGB")
    draw = ImageDraw.Draw(image)
    for x, y in CENTERS:
        bounds = (x - RADIUS, y - RADIUS, x + RADIUS, y + RADIUS)
        draw.ellipse(bounds, fill=CENTER_COLOR, outline=RING_COLOR, width=RING_WIDTH)
    return image


if __name__ == "__main__":
    diagrams = Path(__file__).resolve().parent
    with Image.open(diagrams / "progressive-force-original.png") as original:
        draw_start_markers(original).save(diagrams.parent / "assets" / "progressive-force.png")
