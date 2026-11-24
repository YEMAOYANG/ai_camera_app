"""Reproducible target-word and stroke boards from this lesson's formal art.

Only plain-color margins are removed from the stroke diagrams. The original
colored strokes, frame borders and fine grid pixels remain inside every crop.
"""
import json
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFont


SOURCE = Path(__file__).resolve().parents[1]
BACKGROUND = '#fff6e5'
INK = '#183e33'
FONT = '/System/Library/Fonts/Supplemental/Arial Unicode.ttf'


def active_crop(image):
    image = image.convert('RGB')
    background = Image.new('RGB', image.size, image.getpixel((0, 0)))
    active = ImageChops.difference(image, background).getbbox()
    if active is None:
        raise ValueError('Empty knowledge diagram')
    x0, y0, x1, y1 = active
    box = (max(0, x0 - 12), max(0, y0 - 12),
           min(image.width, x1 + 12), min(image.height, y1 + 12))
    return image.crop(box), box, active


def fit(image, box, canvas):
    image = image.convert('RGBA')
    image.thumbnail((box[2], box[3]), Image.Resampling.LANCZOS)
    x = round(box[0] + (box[2] - image.width) / 2)
    y = round(box[1] + (box[3] - image.height) / 2)
    canvas.paste(image, (x, y), image)


def centered(draw, text, center, size):
    font = ImageFont.truetype(FONT, size)
    box = draw.textbbox((0, 0), text, font=font)
    draw.text((center[0] - (box[0] + box[2]) / 2,
               center[1] - (box[1] + box[3]) / 2), text, font=font, fill=INK)


def make_boards(source=SOURCE):
    source = Path(source)
    output = source / 'assets/code'
    output.mkdir(exist_ok=True)
    records = []

    # A large 头 remains beside the familiar whole boat: no new scene is invented.
    board = Image.new('RGB', (1000, 640), BACKGROUND)
    fit(Image.open(source / 'assets/illustrations/curved-boat.png'), (0, 170, 600, 420), board)
    draw = ImageDraw.Draw(board)
    centered(draw, 'tóu', (800, 95), 86)
    centered(draw, '头', (800, 330), 330)
    board.save(output / 'head-and-boat.png')
    records.append({'key': 'head-and-boat', 'kind': 'registered-whole-art-and-target-glyph',
                    'source': 'assets/illustrations/curved-boat.png', 'glyph': '头', 'pinyin': 'tóu'})

    board = Image.new('RGB', (1000, 640), BACKGROUND)
    fit(Image.open(source / 'assets/room-pinwheel.png'), (0, 0, 640, 640), board)
    draw = ImageDraw.Draw(board)
    centered(draw, 'jiàn', (820, 95), 86)
    centered(draw, '见', (820, 330), 300)
    board.save(output / 'see-and-room.png')
    records.append({'key': 'see-and-room', 'kind': 'registered-whole-art-and-target-glyph',
                    'source': 'assets/room-pinwheel.png', 'glyph': '见', 'pinyin': 'jiàn'})

    cropped = {}
    for name in ['moon', 'child', 'head', 'inside', 'see']:
        original = Image.open(source / f'assets/code/strokes-{name}.png')
        image, box, active = active_crop(original)
        cropped[name] = image
        records.append({'key': f'strokes-{name}-content', 'kind': 'complete-nonbackground-crop',
                        'source': f'assets/code/strokes-{name}.png', 'cropBox': list(box),
                        'completeActiveBox': list(active)})

    board = Image.new('RGB', (1000, 510), BACKGROUND)
    fit(cropped['moon'], (10, 10, 980, 230), board)
    fit(cropped['child'], (255, 265, 490, 230), board)
    board.save(output / 'moon-child-sequences.png')
    cropped['head'].save(output / 'head-sequence-content.png')

    # Reflow the four complete 见 frames into two rows beside the seven 里 frames.
    see = cropped['see']
    original_see = Image.open(source / 'assets/code/strokes-see.png').convert('RGB')
    background = Image.new('RGB', original_see.size, original_see.getpixel((0, 0)))
    diff = ImageChops.difference(original_see, background)
    occupied = [x for x in range(diff.width) if diff.crop((x, 0, x + 1, diff.height)).getbbox()]
    runs = []
    for x in occupied:
        if not runs or x > runs[-1][-1] + 1:
            runs.append([x])
        else:
            runs[-1].append(x)
    if len(runs) != 4:
        raise ValueError('The formal 见 source must retain exactly four complete frames')
    active = diff.getbbox()
    frames = [original_see.crop((r[0], active[1], r[-1] + 1, active[3])) for r in runs]
    reflow = Image.new('RGB', (450, 450), BACKGROUND)
    for i, frame in enumerate(frames):
        fit(frame, ((i % 2) * 225 + 4, (i // 2) * 225 + 4, 217, 217), reflow)
    board = Image.new('RGB', (1340, 460), BACKGROUND)
    fit(cropped['inside'], (8, 8, 860, 444), board)
    fit(reflow, (880, 8, 450, 444), board)
    board.save(output / 'inside-see-sequences.png')
    records.append({'key': 'inside-see-sequences', 'kind': 'complete-frames-reflow',
                    'seeFrameRuns': [[r[0], r[-1] + 1] for r in runs],
                    'seeFrameY': [active[1], active[3]], 'frameOrder': [1, 2, 3, 4]})

    # Keep all four lesson objects and omit the recipient row no longer narrated here.
    original = Image.open(source / 'assets/illustrations/parcel-phrases.png').convert('RGB')
    ratio = original.width / 1000
    box = (0, 0, original.width, round(500 * ratio))
    original.crop(box).save(output / 'phrases-four-objects.png')
    records.append({'key': 'phrases-four-objects', 'kind': 'registered-object-panel-crop',
                    'source': 'assets/illustrations/parcel-phrases.png', 'cropBox': list(box),
                    'retainedObjects': ['yellow-leaf', 'red-scarf', 'blue-scarf', 'blue-cap']})
    (source / 'art-source/adaptation-layouts.json').write_text(
        json.dumps(records, ensure_ascii=False, indent=2) + '\n')
    return records


if __name__ == '__main__':
    make_boards()
