"""Original, exact mathematical drawings for the library relationship lesson.

These are code-native relationship models and icons, not edits of historical
course images. Numeric labels are target mathematics; no Chinese reading is
needed to identify a whole, a missing part, or an unmatched segment.
"""
from __future__ import annotations

import hashlib
import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent
PAPER = '#fff6df'
INK = '#244b43'
BLUE = '#4a8dba'
ORANGE = '#df8b4f'
GREEN = '#6c9e78'
GOLD = '#efc86c'
PALE = '#dce7d9'
SCALE = 3


def font(size: int):
    candidates = [
        '/System/Library/Fonts/Supplemental/Arial Bold.ttf',
        '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
    ]
    for candidate in candidates:
        if Path(candidate).is_file():
            return ImageFont.truetype(candidate, round(size * SCALE))
    raise RuntimeError('A local mathematical-label font is required')


def canvas(width=760, height=332, transparent=False):
    image = Image.new('RGBA', (width * SCALE, height * SCALE), (0, 0, 0, 0) if transparent else PAPER)
    return image, ImageDraw.Draw(image)


def rect(draw, box, fill, outline=INK, radius=12, width=3):
    draw.rounded_rectangle(tuple(round(n * SCALE) for n in box), radius=radius * SCALE,
                           fill=fill, outline=outline, width=width * SCALE)


def line(draw, points, fill=INK, width=3):
    draw.line([(round(x * SCALE), round(y * SCALE)) for x, y in points], fill=fill, width=width * SCALE)


def text(draw, value, x, y, size=64, color=INK):
    draw.text((round(x * SCALE), round(y * SCALE)), str(value), font=font(size),
              fill=color, anchor='mm', stroke_width=0)


def book(draw, x, y, width=50, height=65, color=BLUE):
    rect(draw, (x, y, x + width, y + height), color, radius=5, width=2)
    rect(draw, (x + width * .2, y + 5, x + width - 5, y + height - 7), '#fffdf3', radius=2, width=1)
    line(draw, [(x + 8, y + 2), (x + 8, y + height - 2)], '#244b43', 2)
    line(draw, [(x + width * .36, y + height * .33), (x + width * .8, y + height * .33)], PALE, 2)


def bracket(draw, start, end, y, label='?', size=58):
    line(draw, [(start, y + 10), (start, y), (end, y), (end, y + 10)], width=4)
    text(draw, label, (start + end) / 2, y - size * .53, size)


def arrow(draw, start, end, color=INK, width=4):
    line(draw, [start, end], color, width)
    dx, dy = end[0] - start[0], end[1] - start[1]
    length = max(1, (dx * dx + dy * dy) ** .5)
    ux, uy = dx / length, dy / length
    tip = [(end[0], end[1]), (end[0] - 13 * ux + 7 * uy, end[1] - 13 * uy - 7 * ux),
           (end[0] - 13 * ux - 7 * uy, end[1] - 13 * uy + 7 * ux)]
    draw.polygon([(round(x * SCALE), round(y * SCALE)) for x, y in tip], fill=color)


def whole_parts(a, b, unknown='whole', show_equation=False):
    if a <= 0 or b <= 0 or unknown not in {'whole', 'part'}:
        raise ValueError('Two positive parts and an explicit unknown are required')
    image, draw = canvas()
    x, total_width = 115, 600
    y, height = (118, 100) if show_equation else (135, 110)
    split = x + total_width * a / (a + b)
    rect(draw, (x, y, split, y + height), BLUE)
    rect(draw, (split, y, x + total_width, y + height), ORANGE)
    text(draw, a, (x + split) / 2, y + height / 2, 72)
    text(draw, b if unknown == 'whole' else '?', (split + x + total_width) / 2, y + height / 2, 80)
    bracket(draw, x, x + total_width, 86 if show_equation else 102,
            '?' if unknown == 'whole' else a + b, 68)
    book(draw, 28, y + 20 if show_equation else 157, 52, 65, GREEN)
    if show_equation:
        expression = f'{a}+{b}={a+b}' if unknown == 'whole' else f'{a+b}−{a}={b}'
        text(draw, expression, 400, 284, 80)
    return image, {'relationship': 'part_whole', 'parts': [a, b], 'whole': a + b,
                   'unknown': unknown, 'equationVisible': show_equation}


def comparison(longer, shorter, unknown='gap', show_equalizing=False, show_equation=False):
    if longer <= shorter or shorter <= 0 or unknown not in {'gap', 'longer', 'shorter', 'none'}:
        raise ValueError('Comparison requires a strictly longer positive group')
    image, draw = canvas()
    x, width = 115, 595
    h, top, bottom = (62, 88, 179) if show_equation else (80, 102, 222)
    short_width = width * shorter / longer
    rect(draw, (x, top, x + width, top + h), ORANGE)
    rect(draw, (x, bottom, x + short_width, bottom + h), BLUE)
    line(draw, [(x + short_width, 65 if show_equation else 82),
                (x + short_width, 245 if show_equation else 310)], '#b8a984', 2)
    rect(draw, (x + short_width, top, x + width, top + h), GOLD)
    # A row's quantity belongs outside the complete row, never inside its
    # common segment where it could be mistaken for that segment's count.
    text(draw, '?' if unknown == 'longer' else longer, 58, top + h / 2, 76)
    text(draw, '?' if unknown == 'shorter' else shorter, 58, bottom + h / 2, 76)
    gap = longer - shorter
    bracket(draw, x + short_width, x + width, 65 if show_equation else 80,
            '?' if unknown == 'gap' else gap, 62 if show_equation else 75)
    book(draw, x + 20, top + 9 if show_equation else top + 14, 35, 44 if show_equation else 50, ORANGE)
    book(draw, x + 20, bottom + 9 if show_equation else bottom + 14, 35, 44 if show_equation else 50, BLUE)
    if show_equalizing:
        arrow(draw, (x + short_width + 15, bottom + h / 2), (x + width - 5, bottom + h / 2), GREEN, 5)
    if show_equation:
        if show_equalizing:
            expression, size = f'{shorter}+{gap}={longer}   {longer}−{gap}={shorter}', 68
        elif unknown == 'longer':
            expression, size = f'{shorter}+{gap}={longer}', 80
        elif unknown == 'shorter':
            expression, size = f'{longer}−{gap}={shorter}', 80
        else:
            expression, size = f'{longer}−{shorter}={gap}', 80
        text(draw, expression, 410, 285, size)
    return image, {'relationship': 'comparison', 'longer': longer, 'shorter': shorter,
                   'difference': gap, 'unknown': unknown, 'equationVisible': show_equation}


def independent_questions():
    image, draw = canvas()
    x, width, top, bottom, height = 82, 324, 100, 228, 70
    common_end = x + width * 6 / 9
    rect(draw, (x, top, x + width, top + height), ORANGE)
    rect(draw, (common_end, top, x + width, top + height), GOLD)
    rect(draw, (x, bottom, common_end, bottom + height), BLUE)
    text(draw, 9, 40, top + height / 2, 62)
    text(draw, 6, 40, bottom + height / 2, 62)
    line(draw, [(common_end, 80), (common_end, 310)], '#b8a984', 2)
    bracket(draw, common_end, x + width, 76, '?', 60)
    # Both questions read the same two original groups. A single fork comes
    # from the enclosing pair, rather than attributing one question to one row.
    line(draw, [(416, 104), (432, 104), (432, 294), (416, 294)], GREEN, 3)
    line(draw, [(432, 199), (450, 199), (450, 96), (450, 243)], GREEN, 3)
    arrow(draw, (450, 96), (474, 96), GREEN)
    arrow(draw, (450, 243), (474, 243), GREEN)
    for value, y in [('9+6=15', 96), ('9−6=3', 243)]:
        rect(draw, (480, y - 50, 742, y + 50), '#fffcf0')
        text(draw, value, 611, y, 64)
    return image, {'relationship': 'independent_questions', 'originalConditions': [9, 6],
                   'operations': ['sum', 'difference'], 'answers': [15, 3]}


def chain(first=9, subtract=3, add=5, reveal_middle=True, show_equations=False, show_total_branch=False):
    middle, last = first - subtract, first - subtract + add
    if min(first, subtract, add, middle) <= 0:
        raise ValueError('Chain quantities must remain positive')
    image, draw = canvas()
    x, scale = 110, 37
    height = 54 if show_equations else 65
    ys = (23, 106, 189) if show_equations else (45, 144, 243)
    for n, y, color, shown in [(first, ys[0], ORANGE, first), (middle, ys[1], BLUE, middle if reveal_middle else '?'),
                                (last, ys[2], GREEN, '?')]:
        if not show_total_branch:
            book(draw, 27, y + 3, 45, 48 if show_equations else 58, color)
        rect(draw, (x, y, x + n * scale, y + height), color)
        text(draw, shown, x + n * scale / 2, y + height / 2, 64 if show_equations else 58)
    arrow(draw, (x + first * scale + 18, ys[0] + height / 2 if show_equations else 78),
          (x + middle * scale + 18, ys[1] + height / 2 if show_equations else 174), ORANGE)
    text(draw, '−' + str(subtract), 640, 93 if show_equations else 127, 64 if show_equations else 55)
    arrow(draw, (x + middle * scale + 18, ys[1] + height / 2 + 6 if show_equations else 181),
          (x + last * scale + 18, ys[2] + height / 2 if show_equations else 272), GREEN)
    text(draw, '+' + str(add), 640, 180 if show_equations else 245, 64 if show_equations else 55)
    if show_equations:
        text(draw, f'{first}−{subtract}={middle}   {middle}+{add}={last}', 396, 288, 68)
    if show_total_branch:
        # These are two different shelves, not a part added back into its own
        # whole. The alternative second question totals the first two rows.
        line(draw, [(108, ys[0]), (98, ys[0]), (98, ys[1] + height), (108, ys[1] + height)], width=6)
        text(draw, first + middle, 45, (ys[0] + ys[1] + height) / 2, 72)
    return image, {'relationship': 'dependent_questions', 'first': first, 'subtract': subtract,
                   'middle': middle, 'add': add, 'last': last, 'middleRevealed': reveal_middle,
                   'equationsVisible': show_equations,
                   **({'alternativeSecondQuestionTotal': first + middle, 'sumParts': [first, middle]}
                      if show_total_branch else {})}


def compact_comparison(longer, shorter, unknown):
    if longer <= shorter or shorter <= 0 or unknown not in {'gap', 'longer', 'shorter'}:
        raise ValueError('A compact comparison needs ordered groups and an explicit unknown')
    image, draw = canvas(256, 160)
    x, end, top, bottom, height = 64, 239, 51, 111, 43
    common_end = x + (end - x) * shorter / longer
    rect(draw, (x, top, end, top + height), ORANGE, radius=6, width=2)
    # The common segment and the difference form one continuous whole row.
    # Avoid a second inner border consuming the narrow difference's color area.
    rect(draw, (common_end, top, end, top + height), GOLD, outline=None, radius=6, width=0)
    rect(draw, (x, top, end, top + height), None, radius=6, width=2)
    rect(draw, (x, bottom, common_end, bottom + height), BLUE, radius=6, width=2)
    line(draw, [(common_end, 39), (common_end, 157)], '#b8a984', 1)
    text(draw, '?' if unknown == 'longer' else longer, 29, top + height / 2, 40)
    text(draw, '?' if unknown == 'shorter' else shorter, 29, bottom + height / 2, 40)
    bracket(draw, common_end, end, 37, '?' if unknown == 'gap' else longer - shorter, 38)
    return image


def compact_card(kind, a=0, b=0):
    if kind in {'gap', 'longer', 'shorter'}:
        return compact_comparison(a, b, kind)
    image, draw = canvas(256, 160)
    if kind == 'count':
        text(draw, a, 128, 72, 95)
        book(draw, 106, 117, 38, 34, GREEN)
    elif kind in {'whole', 'part'}:
        if min(a, b) <= 0:
            raise ValueError('A compact relationship needs two positive parts')
        split = 17 + 222 * a / (a + b)
        rect(draw, (17, 83, split, 145), BLUE, radius=7)
        rect(draw, (split, 83, 239, 145), ORANGE, radius=7)
        text(draw, a, (17 + split) / 2, 114, 42)
        text(draw, '?' if kind == 'part' else b, (split + 239) / 2, 114, 47)
        bracket(draw, 17, 239, 66, '?' if kind == 'whole' else a + b, 54)
    elif kind == 'equations':
        text(draw, a, 128, 49, 44)
        text(draw, b, 128, 115, 44)
    else:
        raise ValueError(kind)
    return image


def icon(kind):
    image, draw = canvas(256, 160, transparent=True)
    if kind == 'cart':
        rect(draw, (34, 53, 216, 120), '#e0a46e', radius=12, width=5)
        line(draw, [(28, 20), (28, 122), (220, 122)], INK, 10)
        for x in [67, 189]:
            draw.ellipse((int((x - 18) * SCALE), 124 * SCALE, int((x + 18) * SCALE), 158 * SCALE), fill=INK)
        for i, color in enumerate([ORANGE, GREEN, BLUE]):
            book(draw, 62 + i * 43, 24 + (i % 2) * 7, 36, 65, color)
    elif kind == 'marble':
        draw.ellipse((54 * SCALE, 7 * SCALE, 202 * SCALE, 155 * SCALE), fill=GOLD, outline=INK, width=5 * SCALE)
        book(draw, 104, 48, 49, 65, GREEN)
    elif kind == 'reward':
        book(draw, 76, 24, 104, 124, GREEN)
        text(draw, '✓', 131, 81, 87, '#bb7a25')
    else:
        raise ValueError(kind)
    return image


def render_all(destination=ROOT):
    destination = Path(destination)
    assets = destination / 'assets'; assets.mkdir(parents=True, exist_ok=True)
    records = {}

    def save(key, image, meaning):
        image = image.resize((image.width // SCALE, image.height // SCALE), Image.Resampling.LANCZOS)
        file = assets / (key + '.png'); image.save(file)
        records[key] = {'path': str(file.relative_to(destination)), 'sha256': hashlib.sha256(file.read_bytes()).hexdigest(),
                        'width': image.width, 'height': image.height, 'source': 'independent_exact_quantity_diagram',
                        'generator': 'diagrams.py', 'meaning': meaning}

    for key, rendered in {
        'two-baskets': whole_parts(4, 6, show_equation=True), 'covered-part': whole_parts(4, 6, 'part', True),
        'aligned-gap': comparison(9, 6, show_equation=True), 'same-gap': comparison(9, 6, 'none', True, True),
        'longer-shelf': comparison(31, 24, 'longer', show_equation=True),
        'shorter-shelf': comparison(31, 24, 'shorter', show_equation=True),
        'independent-questions': independent_questions(),
        'middle-answer': chain(show_equations=True, show_total_branch=True),
        'life-comparison': comparison(11, 8, show_equation=True),
        'quiz-whole': whole_parts(5, 3), 'quiz-part': whole_parts(5, 7, 'part'),
        'quiz-gap': comparison(9, 6), 'quiz-larger': comparison(12, 8, 'longer'),
        'quiz-middle': chain(10, 3, 4, reveal_middle=False), 'quiz-two-questions': comparison(9, 6),
    }.items():
        save(key, *rendered)

    classification = {'sort-whole-1': ('whole', 4, 6), 'sort-gap-1': ('gap', 9, 6),
                      'sort-part-2': ('part', 5, 7), 'sort-whole-2': ('whole', 7, 8), 'sort-gap-2': ('gap', 13, 9),
                      'sort-part-3a': ('part', 8, 6), 'sort-part-3b': ('part', 9, 7),
                      'sort-whole-3': ('whole', 8, 7), 'sort-gap-3': ('gap', 14, 8),
                      'dock-whole': ('whole', 2, 3), 'dock-part': ('part', 2, 4), 'dock-gap': ('gap', 7, 5)}
    for key, (kind, a, b) in classification.items():
        save(key, compact_card(kind, a, b), {'kind': kind, 'known': [a, b], 'group': kind})
    # Each problem is a new, explicit relationship. No opaque historical question ID is reused.
    problems = {'teacher-14-minus-6': ('part', 6, 8, 8), 'child-11-plus-4': ('whole', 11, 4, 15),
                'smaller-24-minus-7': ('shorter', 24, 17, 17), 'total-24-plus-17': ('whole', 24, 17, 41),
                'west-35-minus-9': ('shorter', 35, 26, 26), 'north-26-plus-7': ('longer', 33, 26, 33)}
    for key, (kind, a, b, answer) in problems.items():
        meaning = {'kind': kind, 'answer': answer}
        if kind in {'longer', 'shorter'}:
            meaning.update({'longer': a, 'shorter': b, 'difference': a - b, 'unknown': kind})
        else:
            meaning.update({'parts': [a, b], 'whole': a + b, 'unknown': kind})
        save(key, compact_card(kind, a, b), meaning)
    for n in sorted({2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 15, 17, 19, 26, 31, 33, 41, 42}):
        save('count-' + str(n), compact_card('count', n), {'count': n})
    for key, expressions in {
        'quiz-pair-a': ('9 + 6 = 15', '9 − 6 = 3'),
        'quiz-pair-b': ('9 + 6 = 15', '15 − 6 = 9'),
        'quiz-pair-c': ('9 − 6 = 3', '3 + 6 = 9'),
    }.items():
        save(key, compact_card('equations', *expressions), {'expressions': list(expressions)})
    for kind in ['cart', 'marble', 'reward']:
        save('library-' + kind, icon(kind), {'role': kind})
    for key, model in [('sort-start', whole_parts(4, 6)), ('marble-start', whole_parts(6, 8, 'part'))]:
        save(key, *model)
    manifest = {'schemaVersion': 'mira.courseware.original-assets.v1', 'originals': {}, 'assets': records,
                'generatorSha256': hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
                'authorship': 'This branch independently draws every mathematical diagram and icon; see brief.authorship.'}
    (destination / 'asset-sources.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n')
    return records


if __name__ == '__main__':
    print(json.dumps({'assets': len(render_all()), 'providerCalls': 0}))
