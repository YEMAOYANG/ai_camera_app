"""Rebuild exact-count teaching and quiz geometry from the approved raster cuts."""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

SOURCE = Path(__file__).resolve().parents[1]
ASSETS = SOURCE / 'assets'
CREAM = '#fff4d6'
GREEN = '#254b3d'
RUST = '#a74b35'


def canvas(size=(600, 240)):
    return Image.new('RGBA', size, CREAM)


def prop(name):
    return Image.open(ASSETS / f'prop-{name}.png').convert('RGBA')


def place(image, artwork, center, size):
    artwork = artwork.copy()
    artwork.thumbnail((size, size), Image.Resampling.LANCZOS)
    x, y = center
    image.alpha_composite(artwork, (x - artwork.width // 2, y - artwork.height // 2))


def row(image, artwork, count, y, spacing=83, size=78):
    for i in range(count):
        place(image, artwork, (int(image.width / 2 + (i - (count - 1) / 2) * spacing), y), size)


def count_panel(name, background, symbol, count, *, position='center'):
    image = canvas()
    back = Image.open(ASSETS / f'{background}.png').convert('RGBA')
    back.thumbnail(image.size, Image.Resampling.LANCZOS)
    image.alpha_composite(back, ((image.width - back.width)//2, (image.height - back.height)//2))
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle((55, 52, 545, 188), 19, fill=CREAM,
                           outline=RUST if position == 'removed' else GREEN, width=4)
    if position == 'removed':
        place(image, prop('bag' if symbol == 'biscuit' else 'box'), (103, 120), 74)
        row(image, prop(symbol), count, 120, spacing=68, size=64)
    else:
        row(image, prop(symbol), count, 120)
    image.save(ASSETS / f'{name}.png')


def dots(item, total, removed=0, size=(500, 205)):
    image = canvas(size)
    draw = ImageDraw.Draw(image)
    stride = min(83, (size[0] - 70) / max(total, 1))
    r = min(26, stride * .32)
    for i in range(total):
        x = size[0] / 2 + (i - (total - 1) / 2) * stride
        y = size[1] * (.72 if item == 'circles-four' else .5)
        if item == 'circles-four':
            place(image, prop('leaf'), (int(x), 55), 61)
        draw.ellipse((x-r, y-r, x+r, y+r), fill=GREEN if item.startswith('dot-card-') else None,
                     outline=GREEN, width=5)
        if i < removed:
            draw.line((x-r-5, y+r+5, x+r+5, y-r-5), fill=RUST, width=6)
    image.save(ASSETS / f'{item}.png')


def equation(name, total, removed):
    image = canvas()
    draw = ImageDraw.Draw(image)
    font = ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial Bold.ttf', 99)
    if name == 'flag-equation':
        place(image, prop('flag'), (300, 58), 86)
    draw.text((300, 146 if name == 'flag-equation' else 120),
              f'{total} − {removed} = {total - removed}', fill=GREEN, font=font, anchor='mm')
    image.save(ASSETS / f'{name}.png')


def context_choice(name, symbol, first, second):
    image = canvas()
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle((26, 11, 421, 106), 16, fill='#e1edcb', outline=GREEN, width=3)
    draw.rounded_rectangle((26, 132, 421, 227), 16, fill='#e1edcb', outline=GREEN, width=3)
    draw.rounded_rectangle((452, 125, 579, 227), 16, fill='#ffe3bb', outline=RUST, width=3)
    obj = prop(symbol)
    retained = first - second
    for index in range(first):
        x = 82 + 69 * index
        draw.rounded_rectangle((x - 27, 30, x + 27, 86), 10, outline=GREEN, width=2)
        draw.rounded_rectangle((x - 27, 150, x + 27, 206), 10, outline=GREEN, width=2)
        place(image, obj, (x, 57), 47)
        if index < retained:
            draw.line((x, 106, x, 132), fill=GREEN, width=3)
            place(image, obj, (x, 177), 47)
        else:
            draw.line((x - 22, 81, x + 22, 35), fill=RUST, width=5)
            route_y = 109 + 8 * (index - retained)
            moved_x = 488 + 53 * (index - retained)
            draw.line([(x, 86), (x, route_y), (moved_x, route_y), (moved_x, 147)],
                      fill=RUST, width=3)
            draw.polygon(((moved_x - 5, 142), (moved_x + 5, 142), (moved_x, 151)), fill=RUST)
            place(image, obj, (moved_x, 177), 47)
    image.save(ASSETS / f'{name}.png')


def wood_result():
    image = canvas()
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle((60, 46, 370, 190), 18, fill='#e1edcb', outline=GREEN, width=4)
    draw.rounded_rectangle((406, 46, 540, 190), 18, fill='#ffe3bb', outline=RUST, width=4)
    obj = prop('wood')
    for x in (156, 260, 473):
        place(image, obj, (x, 116), 87)
    draw.line((435, 160, 510, 72), fill=RUST, width=7)
    image.save(ASSETS / 'wood-remain.png')


def main():
    for stem, back, item, original, removed in (
        ('biscuit', 'fair-table', 'biscuit', 4, 1),
        ('flag', 'flag-rack', 'flag', 5, 4),
        ('wood', 'craft-table', 'wood', 3, 1),
    ):
        for stage, quantity in [('before', original), ('removed', removed), ('remain', original-removed)]:
            count_panel(f'{stem}-{stage}', back, item, quantity, position=stage)
    dots('circles-four', 4)
    dots('circles-one-crossed', 4, 1)
    dots('circles-two-crossed', 4, 2)
    wood_result()
    equation('flag-equation', 5, 4)
    equation('wood-equation', 3, 1)
    for n in range(1, 5):
        dots(f'dot-card-{n}', n)
    for k, quantity in enumerate((1, 4, 3)):
        count_panel(f'q01-{k}', 'fair-table', 'car', quantity)
    for k, (total, removed) in enumerate(((4, 1), (3, 2), (4, 3))):
        dots(f'q02-{k}', total, removed)
    for k, (quantity, location) in enumerate(((3, 'removed'), (2, 'remain'), (5, 'before'))):
        count_panel(f'q03-{k}', 'craft-table', 'flower', quantity, position=location)
    for k, (total, removed) in enumerate(((5, 2), (4, 2), (2, 1))):
        context_choice(f'q04-{k}', 'boat', total, removed)


if __name__ == '__main__':
    main()
