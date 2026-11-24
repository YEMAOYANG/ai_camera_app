"""Cut the three Waves illustration sheets and compose the exact pictured examples."""

import argparse
from hashlib import sha256
from io import BytesIO
import json
from math import cos, pi, sin
from pathlib import Path
from statistics import median
from struct import iter_unpack

from PIL import Image, ImageDraw, ImageFilter, ImageOps

from courseware.tools.image_atlas import png_bytes, write_new


LESSON = Path(__file__).resolve().parent.parent
SHEET_SIZE = (1448, 1086)
CELL_SIZE = 362
PAPER = '#fff1d7'
PINE = '#315749'
COMPONENTS = {
    'truck-box-fit': 'truck',
    'truck-box-full': 'brick',
    'truck-box-roomy': 'blue-ball',
    'basket-room': 'basket',
    'basket-full': 'scallop',
    'box-room': 'red-ball',
    'box-full': 'box',
}
TOY_POSITIONS = {
    'toy-first-sequence': (204, 153, 99),
    'toy-return-sequence': (99, 204, 99),
    'toy-still-sequence': (204, 204, 204),
}
BOX_CENTERS = [(x, y) for y in (117, 168, 219) for x in (77, 128, 179, 230)]
BASKET_CENTERS = [(154, 174)] + [
    (round(154 + 80 * cos(index * pi / 3)), round(174 + 80 * sin(index * pi / 3)))
    for index in range(6)
]


def crop_box(row, column):
    if not (0 <= row < 3 and 0 <= column < 4):
        raise ValueError(f'Cell is outside the illustration sheet: {row}, {column}')
    x, y = column * CELL_SIZE, row * CELL_SIZE
    return x + 11, y + 11, x + CELL_SIZE - 11, y + CELL_SIZE - 11


def read_tiles(root):
    plan = json.loads((root / 'imagegen-plan.json').read_text(encoding='utf-8'))
    pictures, lineage = {}, {}
    for sheet in plan['sheets']:
        stem = sheet['sheetId']
        source = root / 'art-source' / f'{stem}.png'
        prompt = source.with_suffix('.prompt.txt')
        raw = source.read_bytes()
        with Image.open(BytesIO(raw)) as original:
            if original.size != SHEET_SIZE:
                raise ValueError(f'{stem} has unexpected dimensions: {original.size}')
            image = original.convert('RGB')
        source_record = {
            'generatedSource': source.relative_to(root).as_posix(),
            'generatedSourceSha256': sha256(raw).hexdigest(),
            'prompt': prompt.relative_to(root).as_posix(),
            'promptSha256': sha256(prompt.read_bytes()).hexdigest(),
        }
        for cell in sheet['cells']:
            key = COMPONENTS.get(cell['assetKey'], cell['assetKey'])
            bounds = crop_box(cell['row'], cell['column'])
            if key in pictures:
                raise ValueError(f'Duplicate cell key: {key}')
            pictures[key] = image.crop(bounds)
            lineage[key] = {**source_record, 'sourceCrop': list(bounds)}
    return pictures, lineage


def cutout(image, difference=39):
    """Remove the open warm paper matte while retaining enclosed details."""
    image = image.convert('RGBA')
    width, height = image.size
    sample = [image.getpixel((x, y)) for x in (3, width - 4) for y in (3, height - 4)]
    paper = [median(pixel[channel] for pixel in sample) for channel in range(3)]
    mask = Image.new('L', image.size)
    mask.putdata([
        255 if max(abs(value - reference) for value, reference in zip(pixel, paper)) >= difference else 0
        for pixel in iter_unpack('4B', image.tobytes())
    ])
    mask = mask.filter(ImageFilter.MedianFilter(3))
    ImageDraw.Draw(mask).rectangle((0, 0, width - 1, height - 1), outline=0, width=2)
    ImageDraw.floodfill(mask, (0, 0), 125)
    mask = mask.point(lambda value: 0 if value == 125 else 255)
    if mask.getbbox() in (None, (0, 0, width, height)):
        raise ValueError('Illustration component has no clear paper boundary')
    image.putalpha(mask.filter(ImageFilter.GaussianBlur(0.8)))
    return image.crop(mask.getbbox())


def stamp(canvas, fragment, center, size):
    piece = ImageOps.contain(fragment, size, method=Image.Resampling.LANCZOS)
    canvas.alpha_composite(piece, (center[0] - piece.width // 2, center[1] - piece.height // 2))


def arrow(draw, start_x, end_x, y, size=13, color=PINE):
    direction = 1 if end_x > start_x else -1
    elbow = end_x - direction * size
    draw.line((start_x, y, elbow, y), fill=color, width=max(3, size // 3))
    draw.polygon(((elbow, y - size // 2), (end_x, y), (elbow, y + size // 2)), fill=color)


def capacity_cards(art):
    cards = {}
    for key in ('basket-room', 'basket-full'):
        canvas = Image.new('RGBA', (400, 350), PAPER)
        stamp(canvas, art['basket'], (154, 174), (286, 286))
        locations = BASKET_CENTERS if key == 'basket-full' else [(107, 199)]
        for point in [*locations, (347, 177)]:
            stamp(canvas, art['scallop'], point, (72, 72))
        cards[key] = canvas.convert('RGB')

    for key in ('box-room', 'box-full', 'truck-box-fit', 'truck-box-roomy', 'truck-box-full'):
        canvas = Image.new('RGBA', (470, 350), PAPER)
        stamp(canvas, art['box'], (158, 173), (283, 236))
        if key == 'truck-box-fit':
            stamp(canvas, art['truck'], (158, 167), (134, 104))
        elif key == 'truck-box-roomy':
            stamp(canvas, art['blue-ball'], (76, 119), (48, 48))
        elif key == 'truck-box-full':
            toys = ('blue-ball', 'brick', 'red-ball', 'red-ball', 'brick', 'blue-ball',
                    'blue-ball', 'brick', 'red-ball', 'red-ball', 'brick', 'blue-ball')
            for point, toy in zip(BOX_CENTERS, toys, strict=True):
                stamp(canvas, art[toy], point, (49, 49))
        else:
            locations = BOX_CENTERS if key == 'box-full' else [(96, 183)]
            for point in [*locations, (363, 173)]:
                stamp(canvas, art['red-ball'], point, (48, 48))
        if key in ('truck-box-roomy', 'truck-box-full'):
            stamp(canvas, art['truck'], (375, 167), (134, 104))
        cards[key] = canvas.convert('RGB')
    return cards


def circular_portrait(hallway):
    # Crop the same illustrated child's face for the fixed near endpoint.
    face = hallway.crop((105, 0, 225, 120)).resize((72, 72)).convert('RGBA')
    mask = Image.new('L', face.size)
    ImageDraw.Draw(mask).ellipse((0, 0, 71, 71), fill=255)
    face.putalpha(mask)
    return face


def toy_sequence(art, hallway, positions):
    width, height, gutter = 252, 170, 15
    repeat = len(positions)
    canvas = Image.new('RGBA', (width * repeat + gutter * (repeat - 1), height), PAPER)
    face = circular_portrait(hallway)
    car = art['toy-return-car']
    for index, x in enumerate(positions):
        left = index * (width + gutter)
        panel = Image.new('RGBA', (width, height), '#fff6e4')
        stamp(panel, art['toy-return-track'], (151, 121), (159, 55))
        stamp(panel, face, (40, 77), (72, 72))
        towards_child = index == 0 or x <= positions[index - 1]
        stamp(panel, ImageOps.mirror(car) if towards_child else car, (x, 89), (62, 52))
        canvas.alpha_composite(panel, (left, 0))
        if index < repeat - 1:
            arrow(ImageDraw.Draw(canvas), left + width + 2, left + width + gutter - 2, height // 2, 7)
    return canvas.convert('RGB')


def wave_motion(image, start, end, y=298):
    picture = image.copy()
    draw = ImageDraw.Draw(picture)
    left, right = sorted((start, end))
    draw.rounded_rectangle((left - 11, y - 15, right + 11, y + 15), radius=12, fill=PAPER)
    arrow(draw, start, end, y)
    return picture


def story_strip(root, pictures):
    # Retelling spans all three paragraphs. The game's three wave positions
    # describe only the first paragraph and remain individual assets.
    first = pictures['happy-splash']
    second = pictures['wave-touching'].convert('RGBA')
    scrapbook = Image.new('RGBA', (168, 95), PAPER)
    for index, key in enumerate(('story-shell', 'story-shrimp')):
        with Image.open(root / 'art-source' / 'retained' / f'{key}.png') as object_art:
            stamp(scrapbook, object_art.convert('RGBA'), (43 + index * 82, 47), (79, 87))
    second.alpha_composite(scrapbook, (8, 228))
    third = wave_motion(wave_motion(pictures['wave-returning'], 82, 168, 276), 168, 82, 312)
    panels = (first, second, third)
    step = first.width + 12
    strip = Image.new('RGB', (3 * step - 12, first.height), PAPER)
    for index, panel in enumerate(panels):
        strip.paste(panel, (index * step, 0))
    return strip


def stone_on_table(cupped_hands):
    """Put the same pebble on the table while an illustrated finger points to it."""
    picture = Image.new('RGBA', (340, 340), PAPER)
    draw = ImageDraw.Draw(picture)
    draw.rectangle((0, 213, 339, 339), fill='#e8bb84')
    draw.line((0, 213, 339, 213), fill='#bb824f', width=4)
    draw.ellipse((204, 249, 304, 272), fill='#c28d60')

    pebble = cupped_hands.crop((117, 130, 223, 203)).convert('RGBA')
    mask = Image.new('L', pebble.size)
    ImageDraw.Draw(mask).ellipse((4, 2, 102, 69), fill=255)
    pebble.putalpha(mask.filter(ImageFilter.GaussianBlur(1)))
    stamp(picture, pebble, (253, 234), (106, 73))

    # Leave a visible gap from the fingertip to the pebble; the pebble rests on the table.
    hand = [(0, 119), (53, 133), (81, 130), (115, 135), (143, 148), (198, 183),
            (202, 191), (196, 198), (185, 196), (126, 168), (132, 183), (124, 195),
            (110, 198), (109, 205), (91, 208), (67, 195), (44, 173), (0, 162)]
    draw.polygon(hand, fill='#eec09a', outline='#a46444', width=3)
    draw.line(((67, 161), (87, 169), (106, 188)), fill='#be815f', width=3)
    draw.line(((87, 178), (98, 196), (108, 201)), fill='#be815f', width=3)
    draw.rounded_rectangle((0, 115, 30, 167), radius=5, fill='#df7652')
    return picture.convert('RGB')


def story_gifts(root, basket):
    retained = root / 'art-source' / 'retained'
    pair = Image.new('RGBA', (704, 388), PAPER)
    objects = {}
    for index, key in enumerate(('story-shell', 'story-shrimp')):
        with Image.open(retained / f'{key}.png') as image:
            source = image.convert('RGBA')
        stamp(pair, source, (177 + index * 350, 194), (333, 350))
        # Extract a small sprite from the verified, same-lesson artwork.
        reduced = ImageOps.contain(source, (340, 340), method=Image.Resampling.LANCZOS)
        objects[key] = cutout(reduced, difference=29)

    full = Image.new('RGBA', (460, 360), PAPER)
    stamp(full, basket, (190, 182), (330, 330))
    shell, shrimp = objects['story-shell'], objects['story-shrimp']
    for center in ((132, 117), (221, 106), (256, 169), (170, 185), (125, 250), (221, 248)):
        stamp(full, shell, center, (84, 75))
    stamp(full, shrimp, (224, 267), (116, 88))
    stamp(full, ImageOps.mirror(shrimp), (155, 149), (112, 88))
    stamp(full, shell, (402, 199), (84, 75))
    return pair.convert('RGB'), full.convert('RGB')


def build(root, destination):
    tiles, lineage = read_tiles(root)
    lesson = json.loads((root / 'lesson.json').read_text(encoding='utf-8'))
    retained = json.loads((root / 'asset-sources.json').read_text(encoding='utf-8'))['assets']
    sprites = {
        key: cutout(tiles[key], difference=30 if key in ('scallop', 'shore-sticker') else 39)
        for key in (*COMPONENTS.values(), 'toy-return-car', 'toy-return-track',
                    'shore-rover', 'shore-rover-pop', 'shore-sticker')
    }
    images = {key: tiles[key] for key in lesson['images'] if key in tiles}
    sources = {key: (key,) for key in images}
    for key in ('shore-rover', 'shore-rover-pop', 'shore-sticker'):
        images[key] = sprites[key]
    images['wave-coming'] = wave_motion(tiles['wave-coming'], 82, 174)
    images['wave-returning'] = wave_motion(tiles['wave-returning'], 174, 82)
    for key, image in capacity_cards(sprites).items():
        images[key] = image
        if key.startswith('basket-'):
            sources[key] = ('basket', 'scallop')
        elif key.startswith('box-'):
            sources[key] = ('box', 'red-ball')
        else:
            sources[key] = {
                'truck-box-fit': ('box', 'truck'),
                'truck-box-roomy': ('box', 'truck', 'blue-ball'),
                'truck-box-full': ('box', 'truck', 'blue-ball', 'red-ball', 'brick'),
            }[key]
    for key, positions in TOY_POSITIONS.items():
        images[key] = toy_sequence(sprites, tiles['tippy-child'], positions)
        sources[key] = ('toy-return-track', 'toy-return-car', 'tippy-child')
    images['story-order-strip'] = story_strip(root, tiles)
    sources['story-order-strip'] = ('happy-splash', 'wave-touching', 'wave-returning',
                                    'story-shell', 'story-shrimp')
    images['stone-pointing'] = stone_on_table(tiles['hands-cupped'])
    sources['stone-pointing'] = ('hands-cupped',)
    images['gift-pair'], images['gift-basket-full'] = story_gifts(root, sprites['basket'])
    sources['gift-pair'] = ('story-shell', 'story-shrimp')
    sources['gift-basket-full'] = ('basket', 'story-shell', 'story-shrimp')
    if set(images) | set(retained) != set(lesson['images']):
        raise ValueError('Illustration output does not exactly cover the lesson registry')

    destination.mkdir(parents=True, exist_ok=True)
    bindings = {}

    def input_source(key):
        if key in lineage:
            return lineage[key]
        return retained[key].get('original', retained[key])

    for key, image in images.items():
        payload = png_bytes(image, 792)
        file = lesson['images'][key]['file']
        write_new(destination / Path(file).name, payload)
        bindings[key] = {
            'file': file,
            'sha256': sha256(payload).hexdigest(),
            'source': 'Codex built-in image_gen and deterministic lesson composition',
            'provenance': 'art-source/compose.py',
            'inputs': {item: input_source(item) for item in sources[key]},
        }
    return bindings


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('destination', type=Path, help='private output folder for visual review')
    arguments = cli.parse_args()
    print(json.dumps(build(LESSON, arguments.destination), ensure_ascii=False, indent=2))
