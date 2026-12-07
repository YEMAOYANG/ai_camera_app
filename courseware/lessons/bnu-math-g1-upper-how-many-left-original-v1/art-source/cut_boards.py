"""Retain original image boards and reproducibly crop course illustration inputs."""
from pathlib import Path

from PIL import Image, ImageChops, ImageFilter

ART = Path(__file__).resolve().parent
ASSETS = ART.parent / 'assets'


def crop(image, box):
    ratio = image.width / 800
    return image.crop(tuple(round(value * ratio) for value in box))


def extract(image, box, chroma):
    image = crop(image, box).convert('RGBA')
    rgb = image.convert('RGB')
    difference = ImageChops.subtract(rgb.getchannel('R'), rgb.getchannel('B'))
    dark = rgb.getchannel('R').point(lambda value: 255 if value < 215 else 0)
    color = difference.point(lambda value: 255 if value > chroma else 0)
    alpha = ImageChops.lighter(dark, color).filter(ImageFilter.MedianFilter(5))
    alpha = alpha.filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.GaussianBlur(.9))
    image.putalpha(alpha)
    return image.crop(alpha.getbbox())


def save(image, name, edge=630):
    image.thumbnail((edge, edge), Image.Resampling.LANCZOS)
    image.save(ASSETS / f'{name}.png', optimize=True)


def main():
    ASSETS.mkdir(exist_ok=True)
    stories = Image.open(ART / 'originals/leftover-story-scenes.png')
    for name, box in {
        'fair-table': (6, 88, 390, 257),
        'leaf-table': (407, 89, 795, 258),
        'flag-rack': (7, 329, 391, 523),
        'craft-table': (409, 403, 794, 525),
    }.items():
        save(crop(stories, box), name)
    games = Image.open(ART / 'originals/leftover-game-art.png')
    save(crop(games, (5, 5, 394, 262)), 'pack-stage')
    save(crop(games, (403, 5, 794, 262)), 'marble-stage')
    save(extract(games, (65, 276, 360, 524), 84), 'pack-cart', 360)
    save(extract(games, (464, 282, 735, 522), 85), 'toy-marble', 280)
    objects = Image.open(ART / 'originals/leftover-countable-objects.png')
    names = ('biscuit', 'leaf', 'flag', 'fruit', 'button', 'wood', 'car', 'lamp', 'flower', 'boat', 'bag', 'box')
    for index, name in enumerate(names):
        col, row = index % 4, index // 4
        box = (col * 200 + 3, row * 200 + 3, (col + 1) * 200 - 3, (row + 1) * 200 - 3)
        sprite = crop(objects, box) if name in ('leaf', 'boat', 'bag', 'box') else extract(objects, box, 72)
        save(sprite, 'prop-' + name, 265)


if __name__ == '__main__':
    main()
