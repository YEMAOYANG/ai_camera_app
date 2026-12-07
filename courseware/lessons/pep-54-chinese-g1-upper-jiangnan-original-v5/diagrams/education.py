"""Source of the letter-position and pond-coordinate pictures for this lesson."""

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


INK = '#23483e'
PAPER = '#fff5e2'
LINE = '#93b7a6'
ORANGE = '#b64e32'
FONT = '/System/Library/Fonts/Supplemental/Arial Unicode.ttf'
CENTER = (240, 240)
DIRECTIONS = {'east': (372, 240), 'west': (108, 240), 'north': (240, 108), 'south': (240, 372)}

# Outlines are original schematic vector coordinates. Each tuple is one
# complete pen movement ordered against printed p63 and GF 0023–2020.
STROKES = {
    '可': (((25, 30), (127, 30)), ((42, 52), (42, 90)), ((42, 52), (81, 52), (81, 89)),
          ((42, 90), (81, 90)), ((108, 30), (108, 126), (102, 132), (90, 124))),
    '叶': (((26, 55), (26, 93)), ((26, 55), (55, 55), (55, 93)), ((26, 93), (55, 93)),
          ((63, 67), (128, 67)), ((94, 26), (94, 135))),
    '东': (((23, 38), (126, 38)), ((66, 29), (44, 78), (101, 78)),
          ((79, 57), (79, 130), (74, 136), (63, 129)), ((54, 92), (30, 120)), ((101, 94), (126, 117))),
    '西': (((24, 26), (127, 26)), ((33, 55), (33, 124)), ((33, 55), (118, 55), (118, 124)),
          ((64, 31), (64, 76), (54, 95)), ((89, 31), (89, 81), (92, 90), (101, 95), (113, 95)),
          ((33, 124), (118, 124))),
}
WRITING = {'ke-grid': '可', 'ye-grid': '叶', 'dong-grid': '东', 'xi-grid': '西'}
QUIZ_GLYPHS = {'ye': '叶', 'ke': '可', 'kou': '口', 'dong': '东', 'bei': '北', 'nan': '南'}


def text_center(draw, position, label, size, color=INK):
    font = ImageFont.truetype(FONT, size)
    draw.text(position, label, font=font, fill=color, anchor='mm')


def grid(draw, left, top, size):
    draw.rounded_rectangle((left, top, left + size, top + size), radius=8, outline=LINE, width=2)
    middle = size / 2
    for marker in range(10, size - 8, 14):
        draw.line((left + marker, top + middle, left + marker + 7, top + middle), fill=LINE, width=2)
        draw.line((left + middle, top + marker, left + middle, top + marker + 7), fill=LINE, width=2)


def trace(draw, strokes, left, top, scale, highlight=None):
    for i, stroke in enumerate(strokes):
        points = [(left + x * scale, top + y * scale) for x, y in stroke]
        draw.line(points, fill=ORANGE if i == highlight else INK, width=max(4, round(scale * 8)), joint='curve')


def writing_card(glyph):
    canvas = Image.new('RGB', (760, 420), PAPER)
    draw = ImageDraw.Draw(canvas)
    strokes = STROKES[glyph]
    grid(draw, 255, 22, 250)
    trace(draw, strokes, 255, 22, 1.61)
    width = 98
    left = (760 - len(strokes) * (width + 8)) // 2
    for n in range(len(strokes)):
        x = left + n * (width + 8)
        grid(draw, x, 296, width)
        trace(draw, strokes[:n + 1], x, 296, .63, n)
    return canvas


def recognition_card(glyph):
    canvas = Image.new('RGB', (420, 420), PAPER)
    draw = ImageDraw.Draw(canvas)
    grid(draw, 55, 55, 310)
    text_center(draw, (210, 210), glyph, 218)
    return canvas


def leaf(draw, point, size):
    x, y = point
    draw.ellipse((x - size, y - size, x + size, y + size), fill='#327159', outline=INK, width=3)
    draw.polygon(((x, y), (x + size + 1, y - size // 3), (x + size + 2, y + size // 4)), fill='#d9eddf')
    draw.line((x - size * .66, y, x + size * .5, y), fill='#add1b9', width=3)


def fish(draw, point, size):
    x, y = point
    draw.polygon(((x - size * .62, y), (x - size * 1.12, y - size * .46),
                  (x - size * 1.12, y + size * .46)), fill=ORANGE)
    draw.ellipse((x - size * .65, y - size * .40, x + size * .73, y + size * .40), fill=ORANGE)
    draw.ellipse((x + size * .30, y - size * .13, x + size * .42, y), fill=PAPER)


def pond(spot=None, compass=False):
    canvas = Image.new('RGB', (480, 480), '#d9eddf')
    draw = ImageDraw.Draw(canvas)
    for x, y in DIRECTIONS.values():
        draw.line((*CENTER, x, y), fill='#82a894', width=3)
    leaf(draw, CENTER, 62)
    if spot:
        fish(draw, DIRECTIONS[spot], 48)
    if compass:
        for direction, character in {'east': '东', 'west': '西', 'north': '北', 'south': '南'}.items():
            x, y = DIRECTIONS[direction]
            draw.ellipse((x - 32, y - 32, x + 32, y + 32), fill=PAPER, outline=INK, width=2)
            text_center(draw, (x, y), character, 44)
    return canvas


def quiz_pond(direction):
    canvas = Image.new('RGB', (480, 480), '#eee7d0')
    draw = ImageDraw.Draw(canvas)
    draw.rounded_rectangle((28, 28, 452, 452), radius=112, fill='#d1e8e6', outline='#82a894', width=4)
    leaf(draw, CENTER, 74)
    fish(draw, DIRECTIONS[direction], 50)
    return canvas


def direction_icon(direction):
    canvas = Image.new('RGB', (240, 240), '#d9eddf')
    draw = ImageDraw.Draw(canvas)
    x, y = DIRECTIONS[direction]
    dx, dy = (x - CENTER[0]) // 2, (y - CENTER[1]) // 2
    draw.line((120 - dx // 2, 120 - dy // 2, 120 + dx // 2, 120 + dy // 2), fill='#82a894', width=4)
    leaf(draw, (120 - dx // 2, 120 - dy // 2), 30)
    fish(draw, (120 + dx // 2, 120 + dy // 2), 47)
    return canvas


def render_assets(output):
    output.mkdir(exist_ok=True, parents=True)
    for name, character in WRITING.items():
        writing_card(character).save(output / f'{name}.png')
    for name, character in QUIZ_GLYPHS.items():
        recognition_card(character).save(output / f'quiz-character-{name}.png')
    pond(compass=True).save(output / 'pond-compass.png')
    for direction in DIRECTIONS:
        direction_icon(direction).save(output / f'direction-{direction}.png')
        if direction != 'south':
            quiz_pond(direction).save(output / f'quiz-fish-{direction}.png')
    center = Image.new('RGB', (240, 240), '#d9eddf')
    leaf(ImageDraw.Draw(center), (120, 120), 95)
    center.save(output / 'center-lotus.png')


if __name__ == '__main__':
    render_assets(Path(__file__).resolve().parents[1] / 'assets')


# Exact course orthography from the edition's printed pages 62–63.
PHONETIC_CARDS = {
    'jiangnan-words': ('jiangnan-cover', [('江', 'jiang', 2, 1), ('南', 'nan', 1, 2)], (550, 416), 188),
    'picking-words': ('pick-photo', [('可', 'ke', 1, 3), ('采', 'cai', 1, 3), ('莲', 'lian', 2, 2)], (416, 346), 154),
    'playing-word': ('fish-play-photo', [('戏', 'xi', 1, 4)], (404, 332), 175),
    'between-word': ('gap-photo', [('间', 'jian', 2, 1)], (404, 332), 175),
    'directions-words': ('pond-compass', [('东', 'dong', 1, 1), ('北', 'bei', 1, 3)], (550, 416), 199),
}


def draw_pronunciation_card(path, size, entries, illustration_height):
    """Make the photo/diagram and independently spaced character–sound pairs."""
    from PIL import ImageOps

    width, height = size
    image = Image.new('RGB', size, '#fff5e2')
    with Image.open(path) as illustration:
        visible = ImageOps.contain(illustration.convert('RGB'), (width, illustration_height), Image.Resampling.LANCZOS)
    image.paste(visible, ((width - visible.width) // 2, (illustration_height - visible.height) // 2))
    draw = ImageDraw.Draw(image)
    inset = 6
    cell = (width - 2 * inset) / len(entries)
    glyph_font = ImageFont.truetype(FONT, 73 if len(entries) == 3 else 80)
    pinyin_font = ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial Bold.ttf',
                                  46 if len(entries) == 3 else 55)
    ink = '#282115'
    for index, (character, pinyin, stressed, tone) in enumerate(entries):
        left = round(inset + index * cell)
        right = round(inset + (index + 1) * cell)
        center = (left + right) / 2
        draw.rounded_rectangle((left + 3, illustration_height + 5, right - 3, height - 6),
                               radius=10, fill='#fffaf0', outline='#d6b980', width=2)
        draw.text((center, illustration_height + 48), character, font=glyph_font, fill=ink, anchor='mm')
        # Put each mark directly above its vowel. The i in xì is dotless.
        written = pinyin[:stressed] + 'ı' + pinyin[stressed + 1:] if pinyin[stressed] == 'i' else pinyin
        start = center - draw.textlength(written, font=pinyin_font) / 2
        baseline = height - 26
        draw.text((start, baseline), written, font=pinyin_font, fill=ink, anchor='ls')
        prefix = draw.textlength(written[:stressed], font=pinyin_font)
        through = draw.textlength(written[:stressed + 1], font=pinyin_font)
        mark_x = round(start + (prefix + through) / 2)
        mark_y = baseline - round(pinyin_font.size * .77)
        half = 13 if len(entries) == 3 else 15
        path = {1: [(-half, 0), (half, 0)],
                2: [(-half, 5), (half, -5)],
                3: [(-half, -5), (0, 5), (half, -5)],
                4: [(-half, -5), (half, 5)]}[tone]
        draw.line([(mark_x + dx, mark_y + dy) for dx, dy in path], fill=ink, width=7, joint='curve')
    return image
