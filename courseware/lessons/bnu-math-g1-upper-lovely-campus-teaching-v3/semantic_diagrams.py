"""Editable, exact layouts for this lesson's quantities and object boundaries.

The bird, butterfly, ball, book and desk are separately generated registered art.
This module determines quantities, counting order, marks and the single book's
placement. It does not synthesize or replace the illustrations.
"""
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont


CREAM = "#fff6e5"
GREEN = "#244f42"
ORANGE = "#b85337"
FONT = "/System/Library/Fonts/Supplemental/Arial Unicode.ttf"


def extract_board(board, boxes, *, transparent):
    """Cut inspected pixel boxes; planned/normalized regions are not evidence.

    The original board is retained separately. A transparent sprite is trimmed
    with an eight-pixel clear margin so its useful ink does not become tiny in
    a gameplay box. A cut touching ink is refused rather than silently cropped.
    """
    if not isinstance(boxes, dict) or not boxes:
        raise ValueError("actual pixel boxes required")
    board = board.convert("RGBA")
    checked = []
    for name, box in boxes.items():
        if (not isinstance(name, str) or not name
                or not isinstance(box, (tuple, list)) or len(box) != 4
                or any(type(n) is not int for n in box)):
            raise ValueError("invalid actual pixel box")
        left, top, right, bottom = box
        if not (0 <= left < right <= board.width and 0 <= top < bottom <= board.height):
            raise ValueError("cut outside source board")
        for _other, (x1, y1, x2, y2) in checked:
            if min(right, x2) > max(left, x1) and min(bottom, y2) > max(top, y1):
                raise ValueError("overlapping asset cuts")
        checked.append((name, tuple(box)))
    result = {}
    for name, box in checked:
        cut = board.crop(box)
        if transparent:
            alpha = cut.getchannel("A").point(lambda x: 255 if x >= 24 else 0)
            bounds = alpha.getbbox()
            if bounds is None:
                raise ValueError("empty sprite cut")
            left, top, right, bottom = bounds
            if left == 0 or top == 0 or right == cut.width or bottom == cut.height:
                raise ValueError("sprite ink touches cut boundary")
            tight = cut.crop(bounds)
            cut = Image.new("RGBA", (tight.width + 16, tight.height + 16))
            cut.alpha_composite(tight, (8, 8))
        result[name] = cut
    return result


def count_layout(count, marked, *, columns=None, first_number=1):
    if (type(count) is not int or not 1 <= count <= 10
            or type(marked) is not int or not 0 <= marked <= count
            or type(first_number) is not int or first_number < 1):
        raise ValueError("invalid count/mark range")
    columns = count if columns is None else columns
    if type(columns) is not int or not 1 <= columns <= count:
        raise ValueError("invalid columns")
    return [dict(index=i, column=i % columns, row=i // columns,
                 number=first_number + i, marked=i < marked)
            for i in range(count)]


def butterfly_group():
    # Both rows belong to ONE group. The lower row continues at six.
    return [count_layout(5, 5), count_layout(5, 5, first_number=6)]


def _tight(image):
    image = image.convert("RGBA")
    box = image.getchannel("A").point(lambda x: 255 if x >= 24 else 0).getbbox()
    if box is None:
        raise ValueError("empty registered illustration")
    return image.crop(box)


def _place(canvas, image, box):
    left, top, width, height = box
    image = _tight(image)
    scale = min(width / image.width, height / image.height)
    size = (max(1, round(image.width * scale)), max(1, round(image.height * scale)))
    image = image.resize(size, Image.Resampling.LANCZOS)
    canvas.alpha_composite(image, (round(left + (width - size[0]) / 2),
                                   round(top + (height - size[1]) / 2)))


def count_picture(sprite, cells, *, size):
    if not cells or len({c["index"] for c in cells}) != len(cells):
        raise ValueError("empty or duplicated counting objects")
    columns = max(c["column"] for c in cells) + 1
    rows = max(c["row"] for c in cells) + 1
    picture = Image.new("RGBA", size, CREAM)
    draw = ImageDraw.Draw(picture)
    cw, ch = size[0] / columns, size[1] / rows
    font = ImageFont.truetype(FONT, round(min(cw, ch) * .22))
    for cell in cells:
        x, y = cell["column"] * cw, cell["row"] * ch
        _place(picture, sprite, (x + cw * .15, y + ch * .07, cw * .70, ch * .65))
        if cell["marked"]:
            draw.ellipse((x + cw * .10, y + ch * .025, x + cw * .90, y + ch * .77),
                         outline=ORANGE, width=max(4, round(cw * .022)))
            draw.text((x + cw / 2, y + ch * .88), str(cell["number"]),
                      font=font, anchor="mm", fill=GREEN)
    return picture


def traced_object(sprite, *, size=(600, 500)):
    """Trace the actual alpha edge, not an ideal shape around unrelated pixels."""
    object_layer = Image.new("RGBA", size)
    _place(object_layer, sprite, (size[0] * .14, size[1] * .09,
                                 size[0] * .72, size[1] * .80))
    alpha = object_layer.getchannel("A").point(lambda x: 255 if x >= 24 else 0)
    expanded = alpha.filter(ImageFilter.MaxFilter(15))
    edge = ImageChops.subtract(expanded, alpha)
    result = Image.new("RGBA", size, CREAM)
    ring = Image.new("RGBA", size, ORANGE)
    ring.putalpha(edge)
    result.alpha_composite(ring)
    result.alpha_composite(object_layer)
    return result


def outline_picture(kind):
    picture = Image.new("RGBA", (480, 480))
    draw = ImageDraw.Draw(picture)
    if kind == "round":
        draw.ellipse((68, 68, 412, 412), outline=GREEN, width=18)
    elif kind == "long":
        draw.rectangle((102, 42, 378, 438), outline=GREEN, width=18)
    else:
        raise ValueError("unknown appearance")
    return picture


def nearby_picture(desk, book):
    result = desk.convert("RGBA").resize((1200, 900), Image.Resampling.LANCZOS)
    # Exactly one call places exactly one exercise book on the empty desk.
    # The accepted background's tabletop starts below the rear classroom wall.
    _place(result, book, (450, 340, 320, 380))
    return result


def school_region_examples(campus, ball, butterfly):
    """Two original exact-count examples, using the accepted empty backdrop."""
    playground = campus.convert("RGBA").crop((300, 180, 900, 540))
    for left in (110, 350):
        _place(playground, ball, (left, 190, 140, 140))
    garden = campus.convert("RGBA").crop((450, 220, 960, 526)).resize(
        (600, 360), Image.Resampling.LANCZOS)
    for left in (35, 230, 425):
        _place(garden, butterfly, (left, 70, 140, 140))
    return playground, garden


def render_assets(source):
    assets = Path(source) / "assets"
    bird = Image.open(assets / "bird.png")
    butterfly = Image.open(assets / "butterfly.png")
    for n, word in enumerate(("one", "two", "three"), 1):
        count_picture(bird, count_layout(3, n), size=(660, 280)).save(
            assets / f"count-bird-{word}.png")
    for name, cells in zip(("top", "bottom"), butterfly_group()):
        count_picture(butterfly, cells, size=(1120, 240)).save(
            assets / f"butterfly-{name}-five.png")
    for key in ("ball", "book"):
        traced_object(Image.open(assets / f"{key}.png")).save(
            assets / f"shape-{key}-outline.png")
    for kind in ("round", "long"):
        outline_picture(kind).save(assets / f"{kind}-outline.png")
    nearby_picture(Image.open(assets / "desk.png"), Image.open(assets / "book.png")).save(
        assets / "nearby-book.png")
    playground, garden = school_region_examples(Image.open(assets / "campus.png"),
                                                Image.open(assets / "ball.png"), butterfly)
    playground.save(assets / "campus-two-balls.png")
    garden.save(assets / "campus-three-butterflies.png")

