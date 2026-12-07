from pathlib import Path

from PIL import Image, ImageDraw


ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "assets"
BOOKS = {
    "book-a": ("read", "math", "big", "#d4825e"),
    "book-b": ("read", "nature", "small", "#508e86"),
    "book-c": ("write", "math", "small", "#ebbc60"),
    "book-d": ("write", "nature", "big", "#8498b8"),
}
PARTITIONS = {
    "use": (("book-a", "book-b"), ("book-c", "book-d")),
    "subject": (("book-a", "book-c"), ("book-b", "book-d")),
    "size": (("book-a", "book-d"), ("book-b", "book-c")),
}
MARKERS = {
    "use": ("read-icon", "write-icon"),
    "subject": ("math-icon", "nature-icon"),
    "size": ("big-icon", "small-icon"),
}
INK = "#263f35"


def mark(draw, name, x, y, unit):
    def at(a, b):
        return x + a * unit, y + b * unit

    def line(points, paint=INK):
        draw.line([at(a, b) for a, b in points], fill=paint, width=max(2, int(unit / 7)),
                  joint="curve")

    if name == "math":
        draw.rounded_rectangle((*at(-1.75, -1.5), *at(1.75, 1.5)), radius=unit / 5,
                               outline=INK, width=max(2, int(unit / 7)))
        for row in (-0.7, 0.7):
            line([(-1.5, row), (1.5, row)])
            for col in (-0.85, -0.18, 0.49):
                draw.ellipse((*at(col - .23, row - .23), *at(col + .23, row + .23)),
                             fill="#b05d3c")
    elif name == "nature":
        draw.ellipse((*at(-1.25, -1.3), *at(1.25, 1.1)), fill="#5d9b56", outline=INK)
        line([(-.9, 1.45), (-.15, .05), (.75, -.75)])
    elif name == "read":
        line([(-1.6, -1), (-.8, -1.3), (0, -.8), (.8, -1.3), (1.6, -1),
              (1.6, 1), (.8, .8), (0, 1.25), (-.8, .8), (-1.6, 1), (-1.6, -1)])
        line([(0, -.8), (0, 1.25)])
    elif name == "write":
        line([(-1.3, 1.2), (-1, .35), (.75, -1.35), (1.4, -.7),
              (-.35, 1.03), (-1.3, 1.2)])
    else:
        left, right = (-1.55, 1.55) if name == "big" else (-.8, .8)
        draw.rounded_rectangle((*at(left, left * .75), *at(right, right * .75)),
                               radius=unit / 4, outline=INK, width=max(2, int(unit / 6)))


def image_for_book(book):
    usage, subject, size, color = BOOKS[book]
    width, height = (132, 154) if size == "big" else (96, 112)
    image = Image.new("RGBA", (160, 176))
    draw = ImageDraw.Draw(image)
    x, y = (160 - width) // 2, (176 - height) // 2
    draw.rounded_rectangle((x, y, x + width, y + height), radius=10,
                           fill=color, outline=INK, width=5)
    draw.line((x + 12, y + 6, x + 12, y + height - 6), fill=INK, width=4)
    if usage == "write":
        for spine_y in range(y + 12, y + height - 6, 19):
            draw.line((x + 2, spine_y, x + 18, spine_y), fill="#fff2d0", width=5)
    draw.ellipse((62, 55, 116, 109), fill="#fff2d0", outline=INK, width=3)
    mark(draw, subject, 89, 82, 12)
    mark(draw, usage, 89, 126 if size == "big" else 119, 8)
    return image


def tray_composition(partition, marker_pair, *, tall=False):
    image = Image.new("RGB", (350, 430) if tall else (840, 270), "#fff4dc")
    draw = ImageDraw.Draw(image)
    boxes = ((18, 19, 332, 208), (18, 222, 332, 411)) if tall else (
        (16, 20, 410, 250), (430, 20, 824, 250))
    for books, icon, (x1, y1, x2, y2) in zip(partition, marker_pair, boxes, strict=True):
        draw.rounded_rectangle((x1, y1, x2, y2), radius=15, fill="#dfe9d8",
                               outline=INK, width=5)
        mark(draw, icon.removesuffix("-icon"), x1 + 35, y1 + 29, 13)
        side = 130 if tall else 174
        for i, key in enumerate(books):
            book = image_for_book(key)
            book.thumbnail((side, side), Image.Resampling.LANCZOS)
            cx = (x2 - x1) * (0.31 + i * 0.39) + x1
            cy = (y1 + y2) / 2 + (18 if tall else 14)
            image.paste(book, (round(cx - book.width / 2), round(cy - book.height / 2)), book)
    return image


def main():
    ASSETS.mkdir(exist_ok=True)
    for book in BOOKS:
        image_for_book(book).save(ASSETS / f"{book}.png")
    for pairs in MARKERS.values():
        for icon in pairs:
            image = Image.new("RGBA", (128, 128))
            mark(ImageDraw.Draw(image), icon.removesuffix("-icon"), 64, 64, 31)
            image.save(ASSETS / f"{icon}.png")
    for standard, pair in MARKERS.items():
        image = Image.new("RGBA", (128, 128))
        draw = ImageDraw.Draw(image)
        draw.rounded_rectangle((2, 21, 126, 107), radius=18, fill="#fff4dc", outline=INK, width=4)
        for x, icon in zip((34, 94), pair, strict=True):
            mark(draw, icon.removesuffix("-icon"), x, 64, 16)
        image.save(ASSETS / f"{standard}-icon.png")
    for standard, partition in PARTITIONS.items():
        tray_composition(partition, MARKERS[standard], tall=standard == "use").save(
            ASSETS / f"books-{standard}.png")
    options = [
        (2, "subject", ("use", "size", "subject")),
        (3, "size", ("size", "subject", "use")),
    ]
    for number, standard, ordered in options:
        for label, arrangement in zip("abc", ordered, strict=True):
            tray_composition(PARTITIONS[arrangement], MARKERS[standard]).save(
                ASSETS / f"quiz-{number}-{label}.png")


if __name__ == "__main__":
    main()
