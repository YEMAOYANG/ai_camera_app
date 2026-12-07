"""Draw the lesson's five-four writing row in textbook stroke order."""

from PIL import Image, ImageDraw

from render import ASSETS, INK, LINE, RUST, canvas, font


# People's Education Press, printed p.98, and courseware hour 2, slides 32 and 35.
BAN_STROKES = (
    ((27, 39), (74, 39), (72, 66), (66, 82), (60, 86), (52, 79)),
    ((55, 15), (52, 42), (46, 58), (34, 75), (17, 88)),
    ((24, 49), (20, 59), (14, 66)),
    ((79, 49), (85, 60), (91, 70)),
)
ROW_HEIGHT = 188


def ban_row():
    row = canvas((900, ROW_HEIGHT))
    pen = ImageDraw.Draw(row)
    pen.text((59, 85), '办', font=font(95, True), fill=INK, anchor='mm')
    side, top = 112, 15
    for step, _ in enumerate(BAN_STROKES, 1):
        left = 119 + 128 * (step - 1)
        pen.rounded_rectangle((left, top, left + side, top + side), radius=6,
                              fill='#fffdf0', outline=LINE, width=3)
        for offset in range(5, side, 14):
            center = side // 2
            pen.line((left + center, top + offset, left + center, top + offset + 6),
                     fill='#9db9ac', width=2)
            pen.line((left + offset, top + center, left + offset + 6, top + center),
                     fill='#9db9ac', width=2)
        for number, stroke in enumerate(BAN_STROKES[:step], 1):
            path = [(left + round(x * side / 100), top + round(y * side / 100))
                    for x, y in stroke]
            pen.line(path, fill=RUST if number == step else INK, width=5, joint='curve')
        pen.text((left + side // 2, top + 137), str(step),
                 font=font(24), fill=RUST, anchor='mm')
    return row


def compose(prior_sheet):
    """Preserve the proven 多 and 出 rows and replace the historical third glyph."""
    if prior_sheet.size != (900, 3 * ROW_HEIGHT):
        raise ValueError('Unexpected dimensions for the frozen writing sheet')
    image = canvas(prior_sheet.size)
    image.paste(prior_sheet.crop((0, 0, 900, ROW_HEIGHT)), (0, 0))
    image.paste(ban_row(), (0, ROW_HEIGHT))
    image.paste(prior_sheet.crop((0, ROW_HEIGHT, 900, 2 * ROW_HEIGHT)), (0, 2 * ROW_HEIGHT))
    return image


if __name__ == '__main__':
    with Image.open(ASSETS / 'stroke-last.png') as original:
        compose(original).save(ASSETS / 'stroke-last-five-four.png', optimize=True)
