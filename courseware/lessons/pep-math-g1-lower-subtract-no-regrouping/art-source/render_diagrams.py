"""Render the lesson's exact ten-tray and single-pot models from its frozen plan."""
import json
from pathlib import Path

from PIL import Image, ImageDraw

SOURCE = Path(__file__).parent
ASSETS = SOURCE.parent / "assets"
PINE = "#264c3c"
CREAM = "#fff5dc"
FOAM = "#e4edd0"
APRICOT = "#f8d8a5"
MOSS = "#61804c"
POT = "#a76c45"
BOX = (384, 208)


def pot(draw, x, y, scale):
    draw.ellipse((x - scale, y - scale, x + scale, y + scale), fill=MOSS)
    draw.ellipse((x - scale * .44, y - scale * .44, x + scale * .44, y + scale * .44), fill=POT)


def model(group, moving=False):
    tens, ones = divmod(group["value"], 10)
    if (tens, ones) != (group["tens"], group["ones"]):
        raise ValueError(f"Inconsistent place value: {group}")
    tile = Image.new("RGB", BOX, APRICOT if moving else CREAM)
    draw = ImageDraw.Draw(tile)
    draw.rounded_rectangle((4, 4, 379, 203), radius=15, outline=PINE, width=4)
    for index in range(tens):
        row, col = divmod(index, 3)
        x, y = 14 + col * 84, 16 + row * 62
        draw.rounded_rectangle((x, y, x + 79, y + 52), radius=7, fill=FOAM, outline=PINE, width=2)
        for slot in range(10):
            slot_row, slot_col = divmod(slot, 5)
            pot(draw, x + 10 + slot_col * 14.6, y + 15 + slot_row * 22, 5.9)
    draw.line((270, 22, 270, 186), fill=PINE, width=3)
    for index in range(ones):
        row, col = divmod(index, 3)
        pot(draw, 291 + col * 33, 47 + row * 57, 11)
    return tile


def split_model(spec):
    width, height = BOX
    canvas = Image.new("RGB", (2 * width + 40, 2 * height + 72), CREAM)
    center = canvas.width // 2
    canvas.paste(model(spec["before"]), (center - width // 2, 0))
    draw = ImageDraw.Draw(canvas)
    for target in [width // 2, canvas.width - width // 2]:
        draw.line([(center, height + 5), (center, height + 24), (target, height + 24),
                   (target, height + 56)], fill=PINE, width=6)
        draw.polygon([(target, height + 66), (target - 9, height + 52),
                      (target + 9, height + 52)], fill=PINE)
    canvas.paste(model(spec["removed"], moving=True), (0, height + 72))
    canvas.paste(model(spec["left"]), (canvas.width - width, height + 72))
    return canvas


def composed(groups, moving=(), vertical=False, operands=True):
    count = len(groups)
    gap = 44
    width, height = BOX
    canvas = Image.new("RGB", (width, count * height + (count - 1) * gap) if vertical else
                       (count * width + (count - 1) * gap, height), CREAM)
    draw = ImageDraw.Draw(canvas)
    for index, group in enumerate(groups):
        x, y = (0, index * (height + gap)) if vertical else (index * (width + gap), 0)
        canvas.paste(model(group, index in moving), (x, y))
        if index == count - 1:
            continue
        if vertical and operands:
            center_y = y + height + gap // 2
            draw.line((width // 2 - 16, center_y, width // 2 + 16, center_y), fill=PINE, width=6)
        elif operands:
            draw.line((x + width + 8, height // 2, x + width + 36, height // 2), fill=PINE, width=6)
    return canvas


def diagram(key, spec):
    if "value" in spec:
        return model(spec, key.startswith("quantity-"))
    if spec.get("kind") == "subtraction-sequence":
        return split_model(spec)
    if "format" in spec:
        return composed([spec["before"], spec["removed"]], (1,), vertical=key.startswith("problem-"))
    if "groups" in spec:
        groups = spec["groups"]
        if isinstance(groups[0], list):
            rows = [composed(pair, (1,)) for pair in groups]
            image = Image.new("RGB", (rows[0].width, sum(row.height for row in rows) + 24), CREAM)
            for index, row in enumerate(rows):
                image.paste(row, (0, index * (row.height + 24)))
            return image
        return composed(groups, (1,))
    return composed(spec["values"], vertical=key.startswith("check-5-card-"), operands=False)


def main():
    plan = json.loads((SOURCE / "diagram-plan.json").read_text())
    ASSETS.mkdir(exist_ok=True)
    for entry in plan["plannedImages"]:
        key, spec = entry["key"], entry["semantics"]
        if "originalImagegen" not in spec:
            diagram(key, spec).save(ASSETS / f"{key}.png", optimize=True)
        elif key == "seedling-station-welcome":
            composed([spec["before"], spec["removed"]], (1,)).save(ASSETS / "welcome-diagram.png")
        elif key == "seedling-review-map":
            composed(spec["examples"], operands=False).save(ASSETS / "review-diagram.png")


if __name__ == "__main__":
    main()
