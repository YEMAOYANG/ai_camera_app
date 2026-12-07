"""Draw only mathematical objects: cardinal dots, position rows and flags."""
from pathlib import Path

from PIL import Image, ImageDraw

CREAM = '#fff3d8'
PINE = '#27493c'
ORANGE = '#bd521f'
GOLD = '#f6bf70'
SLATE = '#3c646e'
OUT = Path(__file__).resolve().parents[1] / 'assets'


def dot_card(name, count, alternate):
    image = Image.new('RGBA', (144, 108))
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle((2, 2, 141, 105), radius=16, fill=CREAM, outline=PINE, width=4)
    coordinates = (
        [(25 + i * 23, 54) for i in range(count)]
        if not alternate else [(35 + (i % 3) * 36, 35 + (i // 3) * 38) for i in range(count)]
    )
    for x, y in coordinates:
        draw.ellipse((x - 8, y - 8, x + 8, y + 8), fill=PINE)
    image.save(OUT / f'{name}.png')


def queue(name, count, *, start=None, selected=(), target=None, bracket=False, strong_markers=False, vertical=False, departing=False, departed=False, stars=()):
    image = Image.new('RGB', (560, 255), CREAM)
    draw = ImageDraw.Draw(image)
    sites = [(102 + i * 89, 112) for i in range(count)]
    if vertical:
        sites = [(280, 39 + i * 39) for i in range(count)]
    if departed:
        sites = [(x - 15, y) for x, y in sites]
    for i, (x, y) in enumerate(sites):
        extent = 15 if vertical else 28
        fill = GOLD if i in selected else '#fffaf0'
        draw.rounded_rectangle((x - extent, y - extent, x + extent, y + extent), radius=7,
                               fill=fill, outline=PINE, width=4)
        if i in stars:
            draw.polygon([(x, y - 18), (x + 5, y - 5), (x + 18, y - 5), (x + 8, y + 4),
                          (x + 12, y + 17), (x, y + 9), (x - 12, y + 17), (x - 8, y + 4),
                          (x - 18, y - 5), (x - 5, y - 5)], fill=SLATE)
        elif i == target:
            inset = 8 if vertical else (21 if strong_markers else 15)
            draw.ellipse((x - inset, y - inset, x + inset, y + inset), fill=ORANGE)
        else:
            inset = 3 if vertical else 6
            draw.ellipse((x - inset, y - inset, x + inset, y + inset), fill=PINE)
    if start in ('left', 'right'):
        first, last = (56, 510) if start == 'left' else (510, 56)
        direction = 1 if start == 'left' else -1
        draw.line((first, 66, first, 35), fill=ORANGE, width=6)
        draw.polygon([(first, 35), (first + 24 * direction, 44), (first, 52)], fill=ORANGE)
        draw.line((first + direction * 30, 65, last, 65), fill=PINE, width=4)
        draw.polygon([(last, 65), (last - direction * 13, 57), (last - direction * 13, 73)], fill=PINE)
    elif start == 'bottom':
        draw.line((218, 221, 218, 26), fill=PINE, width=5)
        draw.polygon([(218, 23), (210, 38), (226, 38)], fill=PINE)
        draw.polygon([(216, 220), (188, 210), (216, 199)], fill=ORANGE)
    if bracket:
        x0 = sites[0][0] - 29
        x1 = sites[-1][0] + 29
        if strong_markers:
            draw.line(((x0, 158), (x0, 177), (x1, 177), (x1, 158)), fill=PINE, width=19, joint='curve')
            draw.line(((x0 + 8, 177), (x1 - 8, 177)), fill='#a7ad98', width=11)
        else:
            draw.line(((x0, 159), (x0, 177), (x1, 177), (x1, 159)), fill=PINE, width=5)
    if departed:
        draw.rounded_rectangle((47, 179, 93, 225), radius=6, fill='#efe5c9', outline=SLATE, width=3)
        draw.ellipse((61, 194, 79, 212), fill=PINE)
    if departing:
        x, y = sites[0]
        draw.line(((x, y + 33), (x, y + 76)), fill=ORANGE, width=6)
        draw.polygon([(x, y + 84), (x - 9, y + 69), (x + 9, y + 69)], fill=ORANGE)
    if name is not None:
        image.save(OUT / f'{name}.png')
    return image


if __name__ == '__main__':
    for count in range(1, 6):
        dot_card(f'dots-{count}', count, False)
        dot_card(f'dock-{count}', count, True)
    queue('queue-start', 5, start='left')
    queue('front-behind', 5, start='left', target=3, selected=(0, 1, 2, 4))
    queue('total-five', 5, selected=range(5), bracket=True)
    queue('total-five-strong', 5, selected=range(5), bracket=True, strong_markers=True)
    queue('fifth-left', 5, start='left', selected=(4,), target=4, strong_markers=True)
    queue('same-from-left', 5, start='left', selected=(0, 1, 2, 3), target=3, bracket=True)
    queue('same-from-right', 5, start='right', selected=(3, 4), target=3, bracket=True)
    queue('before-fifth', 5, start='left', selected=(0, 1, 2, 3), target=4, departing=True)
    queue('after-fourth', 4, start='left', selected=(0, 1, 2), target=3, departed=True)
    queue('family-before', 4, start='right')
    queue('family-after', 4, start='right', selected=(2,), stars=(2,))
    queue('q-count', 4, bracket=True)
    queue('q-third', 5, start='left', target=2)
    queue('q-right', 5, start='right', target=3)
    queue('q-bottom', 5, start='bottom', target=2, vertical=True)
    queue('q-before', 5, start='left', target=4)
    before = queue(None, 4, start='left', target=3, departing=True).crop((0, 21, 560, 205))
    after = queue(None, 3, start='left', target=2).crop((0, 21, 560, 151))
    comparison = Image.new('RGB', (560, 340), '#e4d6b7')
    comparison.paste(before, (0, 0))
    comparison.paste(after, (0, 199))
    comparison.save(OUT / 'q-changed.png')
    queue('q-choose-1', 5, start='left', selected=(2,))
    queue('q-choose-2', 5, start='left', selected=(0, 1, 2))
    queue('q-choose-3', 5, start='left', selected=(3,))
