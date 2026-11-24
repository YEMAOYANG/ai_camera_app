"""Render the lesson's non-currency teaching cards from their declared tokens."""

import argparse
from functools import lru_cache
from hashlib import sha256
import json
from pathlib import Path
import re

from PIL import Image, ImageDraw, ImageFont


ROOT = Path(__file__).resolve().parent
FONT_PATH = '/System/Library/Fonts/Hiragino Sans GB.ttc'
UNIT_LABEL = {'y': '元', 'j': '角', 'f': '分'}
KNOWN = {
    ('n', 'y'): {1, 5, 10, 20, 50, 100}, ('n', 'j'): {1, 5},
    ('c', 'y'): {1}, ('c', 'j'): {1, 5}, ('c', 'f'): {1, 2, 5},
}
SIZE = {'panel': (720, 350), 'icon': (240, 200), 'target': (456, 280),
        'quiz': (540, 330), 'amount': (470, 275)}
CREAM, INK = '#fff8eb', '#173a33'


def denomination(token):
    match = re.fullmatch(r'([nc])(\d+)([yjf])', token)
    if match is None:
        raise ValueError(f'Invalid denomination: {token}')
    kind, digits, unit = match.groups()
    value = int(digits)
    if value not in KNOWN.get((kind, unit), ()):
        raise ValueError(f'Denomination outside the lesson scope: {token}')
    return kind, value, unit


@lru_cache(maxsize=64)
def font(path, size):
    return ImageFont.truetype(path, size)


def write_label(draw, center, label, size, path, available_width):
    text_font = font(path, max(12, int(size)))
    width = text_font.getlength(label)
    if width > available_width:
        text_font = font(path, max(12, int(size * available_width / width)))
    draw.text(center, label, fill=INK, font=text_font, anchor='mm', stroke_width=1)


def money(draw, bounds, token, path):
    kind, value, unit = denomination(token)
    x, y, w, h = bounds
    cx, cy = x + w / 2, y + h / 2
    label = f'{value}{UNIT_LABEL[unit]}'
    if kind == 'c':
        radius = min(w, h) * .46
        draw.ellipse((cx - radius, cy - radius + 3, cx + radius, cy + radius + 3), fill='#c5ad77')
        draw.ellipse((cx - radius, cy - radius, cx + radius, cy + radius),
                     fill='#ffe5a7', outline='#897447', width=max(2, int(radius * .06)))
        rim = radius * .83
        draw.ellipse((cx - rim, cy - rim, cx + rim, cy + rim), outline='#b99e62', width=2)
        write_label(draw, (cx, cy), label, radius * .86, path, radius * 1.54)
    else:
        half_w = min(w * .47, h * .92)
        half_h = min(h * .44, half_w * .63)
        draw.rounded_rectangle((cx - half_w, cy - half_h + 4, cx + half_w, cy + half_h + 4),
                               radius=9, fill='#9bb899')
        draw.rounded_rectangle((cx - half_w, cy - half_h, cx + half_w, cy + half_h),
                               radius=9, fill='#d9eed3', outline='#4b775f', width=3)
        inset = min(8, half_h * .28)
        draw.rounded_rectangle((cx - half_w + inset, cy - half_h + inset,
                                cx + half_w - inset, cy + half_h - inset),
                               radius=5, outline='#82a48b', width=2)
        write_label(draw, (cx, cy - 1), label, half_h * 1.18, path, half_w * 1.68)


def tokens_on(draw, size, tokens, columns, path, kind):
    w, h = size
    rows = (len(tokens) + columns - 1) // columns
    margin = 6 if kind in ('icon', 'target') else 13
    row_h = (h - 2 * margin) / rows
    cell_w = min((w - 2 * margin) / columns, row_h * 1.85)
    for index, token in enumerate(tokens):
        row, column = divmod(index, columns)
        row_count = min(columns, len(tokens) - row * columns)
        left = (w - row_count * cell_w) / 2 + column * cell_w
        money(draw, (left + 4, margin + row * row_h + 3, cell_w - 8, row_h - 6), token, path)


def render(spec, path):
    kind = spec.get('kind', 'panel')
    w, h = SIZE[kind]
    transparent = kind in ('icon', 'target')
    picture = Image.new('RGBA' if transparent else 'RGB', (w, h), (0, 0, 0, 0) if transparent else CREAM)
    draw = ImageDraw.Draw(picture)
    if not transparent:
        draw.rounded_rectangle((3, 3, w - 4, h - 4), radius=22, outline='#d8bd8a', width=4)
    if kind == 'amount':
        amounts = spec['amounts']
        width = (w - 24) / len(amounts)
        for index, amount in enumerate(amounts):
            value, unit = int(amount[:-1]), amount[-1]
            if not 0 < value <= 100:
                raise ValueError(f'Amount outside the lesson scope: {amount}')
            left = 12 + index * width
            draw.rounded_rectangle((left + 3, 46, left + width - 3, h - 46), radius=14,
                                   fill='#edeee0', outline='#9da887', width=2)
            write_label(draw, (left + width / 2, h / 2), f'{value}{UNIT_LABEL[unit]}', 94, path, width - 20)
    else:
        tokens = spec['tokens']
        tokens_on(draw, (w, h), tokens, spec.get('columns', min(len(tokens), 5)), path, kind)
    return picture


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--font', default=FONT_PATH, help='CJK font for numeral and unit labels')
    args = parser.parse_args()
    layouts_file = ROOT / 'money-layouts.json'
    layouts = json.loads(layouts_file.read_text(encoding='utf-8'))
    source_hash = sha256(Path(__file__).read_bytes()).hexdigest()
    layout_hash = sha256(layouts_file.read_bytes()).hexdigest()
    manifest = ROOT.parent / 'asset-sources.json'
    provenance = json.loads(manifest.read_text(encoding='utf-8')) if manifest.exists() else {
        'schemaVersion': 'mira.courseware.asset-sources.v1', 'assets': {}}
    for key, spec in layouts.items():
        relative = Path('assets') / (key + '.png')
        file = ROOT.parent / relative
        image = render(spec, args.font)
        image.save(file, optimize=True)
        provenance['assets'][key] = {
            'file': relative.as_posix(), 'sha256': sha256(file.read_bytes()).hexdigest(),
            'bytes': file.stat().st_size, 'pixels': list(image.size), 'type': 'program_drawn',
            'source': 'art-source/draw_money.py', 'sourceSha256': source_hash,
            'layoutSource': 'art-source/money-layouts.json', 'layoutSha256': layout_hash,
            'semantics': spec,
        }
    manifest.write_text(json.dumps(provenance, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


if __name__ == '__main__':
    main()
