"""Draw the shelf-space examples and compose the two story picture sequences."""

import json
from hashlib import sha256
from pathlib import Path

from PIL import Image, ImageDraw, ImageOps


ROOT = Path(__file__).resolve().parent
CREAM = '#fff3d7'
SLOTS = ((66, 106, 242, 282), (253, 106, 429, 282))
EXTRA = (459, 106, 635, 282)
CARD_INSET = 7


def place_image(canvas, item, rectangle, fill=CREAM):
    left, top, right, bottom = rectangle
    draw = ImageDraw.Draw(canvas)
    draw.rounded_rectangle(rectangle, radius=13, fill=fill, outline='#c29359', width=3)
    width = right - left + 1 - 2 * CARD_INSET
    height = bottom - top + 1 - 2 * CARD_INSET
    fitted = ImageOps.contain(item, (width, height), Image.Resampling.LANCZOS)
    canvas.paste(fitted, (left + (right - left - fitted.width + 1) // 2,
                          top + (bottom - top - fitted.height + 1) // 2))


def tray(inside, outside, *, basket):
    """A single layer with two same-size compartments and one outside gift."""
    if len(inside) != len(SLOTS):
        raise ValueError('A tray must declare both compartments')
    canvas = Image.new('RGB', (650, 386), CREAM)
    draw = ImageDraw.Draw(canvas)
    edge, rim = ('#825023', '#dc9c49') if basket else ('#4d5c56', '#a58b69')
    draw.rounded_rectangle((31, 71, 448, 313), radius=47 if basket else 15, fill=rim,
                           outline=edge, width=8)
    draw.rounded_rectangle((55, 94, 441, 294), radius=21, fill='#ecd096', outline=edge, width=4)
    if basket:
        draw.arc((129, 30, 348, 141), 186, 354, fill=edge, width=13)
        draw.arc((132, 29, 345, 139), 186, 354, fill='#e7ac5a', width=6)
    for box, tile in zip(SLOTS, inside):
        if tile is None:
            draw.rounded_rectangle(box, radius=13, fill='#e4bc78', outline=edge, width=4)
        else:
            place_image(canvas, tile, box)
    place_image(canvas, outside, EXTRA)
    return canvas


def shots(root):
    assets = root / 'assets'
    gifts = Image.open(assets / 'gift-pair.png').convert('RGB')
    shell = gifts.crop((16, 71, 343, 318))
    shrimp = gifts.crop((359, 71, 686, 318))

    box_art = Image.open(assets / 'box-room.png').convert('RGB')
    red_ball = box_art.crop((334, 143, 394, 203))

    full_gifts = tray((shell, shrimp), shell, basket=True)
    return {
        'gift-capacity-v5': (full_gifts, ['gift-pair']),
        'basket-room-v5': (tray((shell, None), shell, basket=True), ['gift-pair']),
        'basket-full-v5': (tray((shell, shell), shell, basket=True), ['gift-pair']),
        'box-room-v5': (tray((red_ball, None), red_ball, basket=False), ['box-room']),
        'box-full-v5': (tray((red_ball, red_ball), red_ball, basket=False), ['box-room']),
        'retell-capacity-v5': (retell(assets, full_gifts), ['story-order-strip', 'gift-pair']),
        'wave-again-v5': (wave_again(assets), ['wave-coming', 'wave-returning']),
    }


def retell(assets, gift_picture):
    original = Image.open(assets / 'story-order-strip.png').convert('RGB')
    canvas = Image.new('RGB', (940, 268), CREAM)
    canvas.paste(original.crop((0, 0, 258, 258)), (4, 5))
    middle = ImageOps.contain(gift_picture, (401, 252), Image.Resampling.LANCZOS)
    canvas.paste(middle, (270, (268 - middle.height) // 2))
    canvas.paste(original.crop((534, 0, 792, 258)), (678, 5))
    return canvas


def wave_again(assets):
    canvas = Image.new('RGB', (792, 258), CREAM)
    for index, key in enumerate(('wave-coming', 'wave-returning', 'wave-coming')):
        image = Image.open(assets / (key + '.png')).convert('RGB')
        canvas.paste(image.resize((250, 250), Image.Resampling.LANCZOS), (8 + 263 * index, 4))
    return canvas


def render(root=ROOT):
    index_path = root / 'asset-sources.json'
    index = json.loads(index_path.read_bytes())
    generator = sha256(Path(__file__).read_bytes()).hexdigest()
    for name, (image, inputs) in shots(root).items():
        path = root / 'assets' / (name + '.png')
        image.save(path, optimize=True)
        index['assets'][name] = {
            'file': path.relative_to(root).as_posix(),
            'sha256': sha256(path.read_bytes()).hexdigest(),
            'source': 'visuals.py',
            'provenance': 'Code-defined occupancy or ordered collage using retained registered picture tiles',
            'generatorSha256': generator,
            'inputs': inputs,
            'visualReview': 'Equal-size compartments and outside tile or ordered character scenes',
        }
    index_path.write_text(json.dumps(index, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


if __name__ == '__main__':
    render()
