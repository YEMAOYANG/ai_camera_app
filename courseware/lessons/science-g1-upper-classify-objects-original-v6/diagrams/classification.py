from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "assets"
INK = "#233d40"
PAPER = "#fff8ec"


def board():
    image = Image.new("RGB", (1200, 640), PAPER)
    return image, ImageDraw.Draw(image)


def frame(draw, box):
    draw.rounded_rectangle(box, radius=22, fill="#ffffff", outline="#617e79", width=5)


def symbol(draw, number, x, y):
    if number == 0:
        draw.polygon([(x - 25, y + 18), (x + 12, y - 20), (x + 25, y - 8), (x - 13, y + 30)], fill=INK)
    if number == 1:
        draw.ellipse((x - 18, y - 19, x + 19, y + 18), fill=INK)
    if number == 2:
        for offset in (-10, 10):
            draw.line((x + offset, y - 21, x + offset, y + 21), fill=INK, width=5)
            draw.line((x - 21, y + offset, x + 21, y + offset), fill=INK, width=5)
    if number == 3:
        draw.line([(x - 29, y + 8), (x - 14, y - 12), (x, y + 8),
                   (x + 14, y - 12), (x + 29, y + 8)], fill=INK, width=7)


def transfer_symbol(draw, number, x, y):
    if number == 0:
        draw.polygon([(x, y - 25), (x + 20, y), (x, y + 25), (x - 20, y)], fill=INK)
    if number == 1:
        draw.line([(x - 20, y - 15), (x, y + 12), (x + 20, y - 15)], fill=INK, width=7)
    if number == 2:
        draw.line((x - 22, y, x + 22, y), fill=INK, width=7)
        draw.line((x, y - 22, x, y + 22), fill=INK, width=7)
    if number == 3:
        draw.ellipse((x - 19, y - 19, x + 19, y + 19), outline=INK, width=7)


def inventory(draw, check_rows, draw_symbol=symbol):
    for row, cards in enumerate(check_rows):
        y = 120 + 190 * row
        for column, number in enumerate(cards):
            x = 110 + 285 * column
            frame(draw, (x, y - 65, x + 185, y + 65))
            draw_symbol(draw, number, x + 92, y)


def audit_board():
    image, draw = board()
    inventory(draw, [(0, 1, 2, 3), (0, 1, 1, 2), (0, 1, 2, 3)])
    return image


def length_board():
    image, draw = board()
    origin = 185
    reference = 580
    draw.line((origin, 87, origin, 548), fill=INK, width=8)
    draw.line((reference, 151, reference, 548), fill="#a15e29", width=6)
    for i, (right, color) in enumerate(((reference, INK), (460, "#267a93"), (reference, "#bd602b"), (780, "#6a638e"))):
        y = 120 + i * 124
        draw.rounded_rectangle((origin, y, right, y + 34), radius=7, fill=color)
        if i:
            frame(draw, (890, y - 23, 1120, y + 56))
            draw.rounded_rectangle((920, y + 2, 920 + (right-origin) * 0.22, y + 24), radius=5, fill=color)
    return image


def length_option(right):
    image, draw = board()
    start, reference = 210, 775
    draw.line((start, 135, start, 540), fill=INK, width=10)
    draw.rounded_rectangle((start, 190, reference, 246), radius=11, fill="#765482")
    draw.rounded_rectangle((start, 380, right, 436), radius=11, fill="#b88137")
    return image


if __name__ == "__main__":
    audit_board().save(ASSETS / "audit-board.png")
    length_board().save(ASSETS / "length-board.png")
    for key, ending in zip("abc", (630, 775, 940)):
        length_option(ending).save(ASSETS / f"quiz-length-{key}.png")
