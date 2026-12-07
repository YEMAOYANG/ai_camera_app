"""Draw the one-stroke middle-band examples and comparable airflow marks."""

from pathlib import Path

from PIL import Image, ImageDraw


INK = '#21444c'
GUIDE = '#6b9aa0'
GRID = '#b4c9ca'
PAPER = '#fbf9ee'
START = '#bd5231'

STROKES = (
    ((16, 6), (58, 6), (17, 56), (61, 56)),
    ((59, 12), (47, 6), (34, 6), (22, 13), (16, 25), (16, 37),
     (22, 49), (34, 56), (47, 56), (59, 50)),
    ((58, 13), (49, 6), (36, 6), (25, 11), (21, 19), (26, 26),
     (46, 33), (54, 40), (53, 48), (44, 55), (32, 56), (20, 51)),
)


def handwriting(band=1):
    image = Image.new('RGB', (620, 230), PAPER)
    draw = ImageDraw.Draw(image)
    for y in (25, 85, 145, 205):
        draw.line((20, y, 600, y), fill=GRID, width=3)
    if band is None:
        return image
    for left, stroke in zip((85, 266, 447), STROKES):
        points = [(left + x, 25 + 60 * band + y) for x, y in stroke]
        draw.line(points, width=7, fill=INK, joint='curve')
        x, y = points[0]
        draw.ellipse((x - 5, y - 5, x + 5, y + 5), fill=START)
    return image


def airflow(kind):
    image = Image.new('RGB', (360, 210), PAPER)
    draw = ImageDraw.Draw(image)
    draw.arc((20, 67, 105, 143), 265, 95, fill=INK, width=8)
    draw.line((97, 80, 97, 129), fill=INK, width=5)
    if kind == 'frication':
        for y in (91, 107, 123):
            draw.line((124, y, 313, y), fill=GUIDE, width=4)
    else:
        endpoint = 245 if kind == 'aspirated' else 166
        draw.line((124, 106, endpoint, 106), fill=GUIDE, width=6)
        draw.polygon(((endpoint + 12, 106), (endpoint - 4, 97), (endpoint - 4, 115)), fill=GUIDE)
    return image


if __name__ == '__main__':
    target = Path(__file__).with_name('assets')
    target.mkdir(exist_ok=True)
    handwriting(None).save(target / 'blank-grid.png', optimize=True)
    for band, name in enumerate(('upper-grid', 'middle-grid', 'lower-grid')):
        handwriting(band).save(target / f'{name}.png', optimize=True)
    for kind in ('unaspirated', 'aspirated', 'frication'):
        airflow(kind).save(target / f'{kind}.png', optimize=True)
