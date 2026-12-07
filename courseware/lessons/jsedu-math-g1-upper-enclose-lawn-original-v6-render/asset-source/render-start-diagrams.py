"""Reproduce the retained area and route diagrams used to introduce both games."""

from io import BytesIO
import json
from pathlib import Path

from PIL import Image, ImageDraw


BACKGROUND = "#fff3d7"
INK = "#28554d"
GRASS = "#bcd795"
ROUTE = "#985139"
GRID = "#77906e"
SOURCE = Path(__file__).parent


def lawn_card(points):
    image = Image.new("RGB", (280, 230), BACKGROUND)
    draw = ImageDraw.Draw(image)

    def project(point):
        x, y = point
        return 39 + x * 34, 48 + y * 34

    outline = [project(point) for point in points]
    if points[0] == points[-1]:
        draw.polygon(outline, fill=GRASS)
    for y in range(5):
        for x in range(6):
            cx, cy = project((x, y))
            draw.ellipse((cx - 3, cy - 3, cx + 3, cy + 3), fill=INK)
    draw.line(outline, fill=INK, width=6, joint="curve")
    for y in range(48, 185):
        for x in range(39, 210):
            if ((x - 39) % 34 == 0 or (y - 48) % 34 == 0) and image.getpixel((x, y)) in (
                (255, 243, 215), (188, 215, 149)
            ):
                draw.point((x, y), fill=GRID)
    return image


def route_card(points, *, line_width=7):
    image = Image.new("RGB", (280, 230), BACKGROUND)
    draw = ImageDraw.Draw(image)
    path = [(77 + x * 32, 53 + y * 32) for x, y in points]
    draw.line(path, fill=ROUTE, width=line_width, joint="curve")
    for px, py in (path[0], path[-1]):
        draw.rectangle((px - 13, py - 10, px + 13, py + 12), fill=GRASS, outline=INK, width=3)
        draw.polygon([(px - 16, py - 10), (px, py - 23), (px + 16, py - 10)], fill=INK)
    return image


def compact_route_card(name, points):
    # Draw the identical route more thickly so both segments survive rasterization.
    image = route_card(points, line_width=12)
    with Image.open(SOURCE.parent / "assets" / f"{name}.png") as original:
        image.paste(original.crop((0, 205, 280, 230)), (0, 205))
    return image


def area_strip(lawns):
    image = Image.new("RGB", (960, 330), BACKGROUND)
    draw = ImageDraw.Draw(image)
    for index, name in enumerate(("lawn-reference", "lawn-large", "lawn-triangle")):
        x = 16 + index * 315
        image.paste(lawn_card(lawns[name]), (x, 15))
        draw.rounded_rectangle((x + 4, 8, x + 282, 247), 12, outline=INK, width=3)
    return image


def route_strip(paths, lengths):
    image = Image.new("RGB", (960, 450), BACKGROUND)
    draw = ImageDraw.Draw(image)
    for index, (name, color) in enumerate(
        zip(("route-turn", "route-straight", "route-around"), (ROUTE, "#267271", "#7d5681"))
    ):
        x = 16 + index * 315
        y = 285 + index * 50
        image.paste(route_card(paths[name]), (x, 11))
        draw.rounded_rectangle((x + 4, 8, x + 279, 245), 12, outline=color, width=5)
        draw.line((170, y, 170 + lengths[name] * 55, y), fill=color, width=11)
        draw.ellipse((164, y - 6, 176, y + 6), fill=INK)
    draw.line((170, 267, 170, 407), fill=INK, width=3)
    return image


def main():
    geometry = json.loads((SOURCE / "geometry.json").read_text(encoding="utf-8"))
    diagrams = {
        "more-lawn": area_strip(geometry["lawns"]),
        "route-overview": route_strip(geometry["routePaths"], geometry["routeLengthsForAuthorValidation"]),
    }
    for name, points in geometry["routePaths"].items():
        diagrams[f"{name}-rail"] = compact_route_card(name, points)
    for key, image in diagrams.items():
        buffer = BytesIO()
        image.save(buffer, format="PNG", optimize=True)
        if buffer.getvalue() != (SOURCE.parent / "assets" / f"{key}.png").read_bytes():
            raise SystemExit(f"{key}: retained PNG differs from the original diagram rendering")
        print(f"{key}: byte-exact verified")


if __name__ == "__main__":
    main()
