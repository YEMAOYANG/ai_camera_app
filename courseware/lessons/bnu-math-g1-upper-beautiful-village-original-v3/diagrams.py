"""Draw exact count and position diagrams for the village lesson."""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ASSETS = Path(__file__).parent / 'assets'


def picture(name, amount, *, numeral=False, ordinal=None, ordered=False, from_right=False, round_marks=False):
    image = Image.new('RGB', (400, 256), '#fff4da')
    draw = ImageDraw.Draw(image)
    if numeral:
        font = ImageFont.truetype('Helvetica.ttc', 144)
        draw.text((200, 131), str(amount), font=font, anchor='mm', fill='#204e3f')
    else:
        columns = amount if ordered else min(amount, 5)
        spacing = min(72, 340 // columns)
        for i in range(amount):
            row, col = divmod(i, columns)
            row_count = min(columns, amount - row * columns)
            x = 200 + (col - (row_count - 1) / 2) * spacing
            y = 122 if amount <= columns else 82 + row * 87
            fill = '#dd7844' if i == ordinal else '#448569'
            bounds = (x-18, y-18, x+18, y+18)
            if round_marks:
                draw.ellipse(bounds, fill='#316791')
            else:
                draw.rounded_rectangle(bounds, radius=8, fill=fill)
        if ordered:
            marker = 372 if from_right else 28
            direction = -1 if from_right else 1
            draw.line((marker, 188, marker + direction * 78, 188), fill='#2868a0', width=7)
            point = marker + direction * 78
            draw.polygon([(point, 188), (point - direction * 17, 177),
                          (point - direction * 17, 199)], fill='#2868a0')
    image.save(ASSETS / (name + '.png'))


if __name__ == '__main__':
    for n in range(1, 11):
        picture(f'count-{n}', n)
        picture(f'digit-{n}', n, numeral=True)
    picture('position-left', 6, ordinal=2, ordered=True)
    picture('position-right', 7, ordinal=4, ordered=True, from_right=True)
    for n in (2, 4, 5, 6, 7, 8, 10):
        picture(f'round-{n}', n, round_marks=True)
