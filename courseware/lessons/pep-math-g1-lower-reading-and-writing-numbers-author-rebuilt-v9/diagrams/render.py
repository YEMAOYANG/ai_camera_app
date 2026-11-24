"""Exact quantity pictures for this lesson; no model-generated quantities.

The retained envelope and mailbox are registered imagegen cutouts. This new
source owns their exact repetitions, counters, digit cards and numeric layout.
"""
from __future__ import annotations

import argparse
from functools import lru_cache
import hashlib
import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

SOURCE = Path(__file__).resolve().parents[1]
FONT = Path('/System/Library/Fonts/Supplemental/Arial Unicode.ttf')
CREAM = '#fff7e7'
GREEN = '#245641'
TEAL = '#3e8060'
APRICOT = '#f5d4a1'
ORANGE = '#d57442'
MAILBOX_VALUES = {31, 32, 41, 8, 80, 88, 47, 74, 44}


@lru_cache(maxsize=30)
def font(size: int):
    return ImageFont.truetype(str(FONT), size)


def label(draw, xy, text, size=44, fill=GREEN, anchor='mm'):
    draw.text(xy, str(text), font=font(size), fill=fill, anchor=anchor,
              stroke_width=0)


def canvas(size=(800, 350)):
    return Image.new('RGBA', size, CREAM)


def rounded(draw, bounds, radius=14, fill='#fffcf2', outline=GREEN, width=3):
    draw.rounded_rectangle(bounds, radius, fill=fill, outline=outline, width=width)


def paste_fit(target, source, box):
    image = source.copy().convert('RGBA')
    image.thumbnail((int(box[2]), int(box[3])), Image.Resampling.LANCZOS)
    target.alpha_composite(image, (int(box[0] + (box[2] - image.width) / 2),
                                  int(box[1] + (box[3] - image.height) / 2)))


@lru_cache(maxsize=8)
def registered(key):
    with Image.open(SOURCE / 'assets' / (key + '.png')) as im:
        return im.convert('RGBA')


def parts(number):
    if type(number) is not int or not 0 <= number <= 99:
        raise ValueError('two-place quantity required')
    return divmod(number, 10)


def bead_centres(number):
    tens, ones = parts(number)
    return {place: [(x, 350 - i * 34) for i in range(count)]
            for place, x, count in [('tens', 100, tens), ('ones', 240, ones)]}


def counter(number):
    im = canvas((340, 500)); draw = ImageDraw.Draw(im)
    rounded(draw, (15, 15, 325, 485), fill='#fffaf0', width=4)
    for x in (100, 240):
        draw.line((x, 54, x, 380), fill=GREEN, width=7)
    for beads in bead_centres(number).values():
        for x, y in beads:
            draw.ellipse((x - 39, y - 13, x + 39, y + 13), fill=TEAL,
                         outline=GREEN, width=3)
            draw.arc((x - 33, y - 9, x + 33, y + 10), 190, 340,
                     fill='#dce8b6', width=3)
    rounded(draw, (35, 385, 305, 466), radius=7, fill=APRICOT)
    draw.line((170, 385, 170, 466), fill=GREEN, width=3)
    label(draw, (101, 425), '十位', 46)
    label(draw, (239, 425), '个位', 46)
    return im


def ten_frame(im, box):
    x, y, w, h = box; draw = ImageDraw.Draw(im)
    rounded(draw, (x, y, x + w, y + h), radius=max(5, int(w / 20)),
            fill='#f0d7ad', width=max(2, int(w / 100)))
    border = max(5, w * .035)
    # Exactly five cards in each of two rows, with non-overlapping bounds.
    for row in range(2):
        for col in range(5):
            cw, ch = (w - 2 * border) / 5, (h - 2 * border) / 2
            paste_fit(im, registered('single-envelope'),
                      (x + border + col * cw, y + border + row * ch,
                       cw * .91, ch * .88))


def group_layout(number, box):
    tens, ones = parts(number); x, y, w, h = box
    columns = min(3, max(1, tens)); rows = max(1, (tens + 2) // 3)
    ten_height = h * (.58 if ones else .86)
    boxes = []
    for i in range(tens):
        cw, ch = w / columns, ten_height / rows
        boxes.append((x + (i % columns) * cw + 4,
                      y + (i // columns) * ch + 3, cw - 8, ch - 8))
    cards = []
    for i in range(ones):
        columns_one = min(5, ones)
        rows_one = max(1, (ones + 4) // 5)
        cw, ch = w / columns_one, h * .37 / rows_one
        cards.append((x + (i % columns_one) * cw + 3,
                      y + h * .63 + (i // columns_one) * ch, cw - 6, ch - 5))
    return {'number': number, 'tens': boxes, 'ones': cards,
            'cardsPerTenFrame': 10}


def groups(im, number, box):
    spec = group_layout(number, box)
    for bounds in spec['tens']:
        ten_frame(im, bounds)
    for bounds in spec['ones']:
        paste_fit(im, registered('single-envelope'), bounds)


def number_card(number, size=(460, 310), mailbox=False):
    parts(number)
    im = canvas(size); draw = ImageDraw.Draw(im); w, h = size
    rounded(draw, (8, 8, w - 8, h - 8), fill='#fff8e8', width=5)
    if mailbox:
        paste_fit(im, registered('postbox'), (w * .28, h * .4, w * .44, h * .54))
        label(draw, (w / 2, h * .25), number, int(h * .39))
    else:
        label(draw, (w / 2, h / 2), number, int(h * .73))
    return im


def place_board(number=None, marked=()):
    im = canvas((600, 350)); draw = ImageDraw.Draw(im)
    for index, name in enumerate(('十位', '个位')):
        x = 35 + index * 280
        rounded(draw, (x, 20, x + 250, 330), fill='#fffdf4')
        draw.rectangle((x + 3, 23, x + 247, 97), fill=APRICOT)
        label(draw, (x + 125, 58), name, 48)
        if number is not None:
            label(draw, (x + 125, 218), str(number)[index], 170)
        if index in marked:
            draw.ellipse((x + 40, 120, x + 210, 308), outline=ORANGE, width=15)
    return im


def model_quantity(number):
    im = canvas(); draw = ImageDraw.Draw(im)
    groups(im, number, (20, 12, 460, 232))
    paste_fit(im, counter(number), (546, 8, 220, 322))
    draw.line((493, 134, 529, 134), fill=ORANGE, width=7)
    draw.polygon([(529, 134), (512, 122), (512, 146)], fill=ORANGE)
    rounded(draw, (25, 254, 475, 338), fill='#f5dfb4')
    draw.line((250, 254, 250, 338), fill=GREEN, width=3)
    for cell in written_place_cells(number, (25, 254, 450, 84)):
        label(draw, cell['centre'], cell['digit'], 88)
    return im


def written_place_cells(number, box):
    tens, ones = parts(number)
    if number < 10:
        raise ValueError('two written place cells require a two-digit number')
    x, y, width, height = box
    return [{'place': place, 'digit': digit,
             'bounds': (x + index * width / 2, y, width / 2, height),
             'centre': (x + (index + .5) * width / 2, y + height / 2)}
            for index, (place, digit) in enumerate((('tens', tens), ('ones', ones)))]


def unit_ten():
    im = canvas(); ten_frame(im, (25, 24, 550, 282))
    paste_fit(im, registered('single-envelope'), (630, 90, 140, 130))
    label(ImageDraw.Draw(im), (700, 284), '1', 62)
    return im


def unit_counter():
    im = canvas(); draw = ImageDraw.Draw(im)
    ten_frame(im, (12, 93, 178, 140))
    paste_fit(im, counter(10), (220, 6, 178, 330))
    paste_fit(im, registered('single-envelope'), (423, 108, 128, 94))
    paste_fit(im, counter(1), (589, 6, 178, 330))
    for x in (198, 562):
        draw.line((x, 172, x + 13, 172), fill=ORANGE, width=6)
        draw.polygon([(x + 16, 172), (x + 6, 162), (x + 6, 182)], fill=ORANGE)
    return im


def forty_and_four():
    im = canvas(); draw = ImageDraw.Draw(im)
    rounded(draw, (7, 6, 393, 344), fill='#fffdf4')
    rounded(draw, (407, 6, 793, 344), fill='#fffdf4')
    groups(im, 40, (18, 28, 205, 205))
    paste_fit(im, counter(40), (235, 15, 146, 220))
    groups(im, 4, (420, 28, 205, 205))
    paste_fit(im, counter(4), (637, 15, 146, 220))
    rounded(draw, (50, 243, 350, 336), fill='#f5dfb4')
    draw.line((200, 243, 200, 336), fill=GREEN, width=3)
    for cell in written_place_cells(40, (50, 243, 300, 93)):
        label(draw, cell['centre'], cell['digit'], 88)
    label(draw, (600, 285), '4', 100)
    return im


def forty_two_comparison():
    im = canvas(); draw = ImageDraw.Draw(im)
    # The retained narration says the TWO loose cards are on the right.
    # Keep that spatial relationship literal, rather than putting singles
    # below the boxes or showing four loose cards on the overall right.
    for row in range(2):
        for col in range(2):
            ten_frame(im, (14 + col * 203, 22 + row * 157, 191, 136))
    for row in range(2):
        paste_fit(im, registered('single-envelope'), (438, 30 + row * 158, 137, 116))
    for top, number in [(17, 42), (186, 24)]:
        rounded(draw, (605, top, 784, top + 148), fill='#fffdf4')
        label(draw, (694, top + 74), number, 110)
    return im


def hear_sixty_five():
    im = canvas(); draw = ImageDraw.Draw(im)
    rounded(draw, (12, 80, 360, 260), fill='#f5dfb4')
    label(draw, (186, 168), '六十五', 91)
    paste_fit(im, place_board(65), (396, 0, 390, 333))
    draw.line((369, 170, 390, 170), fill=ORANGE, width=8)
    draw.polygon([(395, 170), (380, 158), (380, 182)], fill=ORANGE)
    return im


def recap():
    im = canvas(); draw = ImageDraw.Draw(im)
    groups(im, 42, (6, 12, 250, 318))
    paste_fit(im, counter(42), (290, 10, 190, 322))
    paste_fit(im, place_board(42), (520, 25, 270, 300))
    for x in (263, 491):
        draw.line((x, 171, x + 20, 171), fill=ORANGE, width=6)
        draw.polygon([(x + 23, 171), (x + 9, 160), (x + 9, 182)], fill=ORANGE)
    return im


def render_key(key):
    fixed = {'unit-ten': unit_ten, 'unit-to-counter': unit_counter,
             'model-27': lambda: model_quantity(27), 'model-33': lambda: model_quantity(33),
             'model-40-and-4': forty_and_four,
             'model-42-versus-24': forty_two_comparison,
             'model-hear-65': hear_sixty_five, 'recap-method': recap,
             'quiz-77': lambda: place_board(77),
             'quiz-77-ones': lambda: place_board(77, (1,)),
             'quiz-77-tens': lambda: place_board(77, (0,)),
             'quiz-77-both': lambda: place_board(77, (0, 1)),
             'quiz-empty-places': place_board,
             'quiz-counter-64': lambda: counter(64),
             'quiz-seventy-context': lambda: counter(70)}
    if key in fixed:
        return fixed[key]()
    if key == 'quiz-groups-61':
        im = canvas((700, 430)); groups(im, 61, (12, 12, 676, 406)); return im
    if key.startswith('counter-'):
        return counter(int(key.split('-')[-1]))
    if key.startswith('digit-'):
        return number_card(int(key[-1]), (180, 200))
    if key.startswith('number-'):
        number = int(key.split('-')[-1])
        return number_card(number, mailbox=number in MAILBOX_VALUES)
    raise ValueError('undeclared numerical picture: ' + key)


def main():
    global FONT
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--font', type=Path, default=FONT)
    args = parser.parse_args()
    FONT = args.font
    if not FONT.is_file():
        raise SystemExit('Chinese font file missing')
    lesson = json.loads((SOURCE / 'lesson.json').read_text())
    plan = json.loads((SOURCE / 'art-source/picture-plan.json').read_text())
    records = dict(plan['registeredRetainedIllustrations'])
    source_sha = hashlib.sha256(Path(__file__).read_bytes()).hexdigest()
    for key, spec in lesson['images'].items():
        if key in records:
            continue
        image = render_key(key)
        path = SOURCE / spec['file']; path.parent.mkdir(parents=True, exist_ok=True)
        image.convert('RGB').save(path, optimize=True)
        records[key] = {'path': spec['file'], 'sha256': hashlib.sha256(path.read_bytes()).hexdigest(),
                        'width': image.width, 'height': image.height,
                        'source': 'exact_quantity_code', 'renderSource': 'diagrams/render.py',
                        'renderSourceSha256': source_sha,
                        'semanticReview': 'rendered; source-size and true Native minimum author review pending'}
    manifest = {'schemaVersion': 'mira.courseware.asset-sources.v1',
                'author': '/root/math_review_resume', 'authorModel': 'gpt-6.1-sol',
                'rendererSha256': source_sha, 'assets': records,
                'retainedAtlasReceipts': plan['atlasReceipts']}
    (SOURCE / 'asset-sources.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n')
    print('Rendered', sum(r.get('source') == 'exact_quantity_code' for r in records.values()),
          'new exact numerical pictures; retained illustration sources preserved.')


if __name__ == '__main__':
    main()
