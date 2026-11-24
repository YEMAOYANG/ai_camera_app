"""Compose the lesson's dictionary cards and the two pictures of running again."""

from pathlib import Path

from PIL import Image, ImageDraw, ImageOps

from modern_diagrams import INK, PAPER, RED, text


ASSETS = Path(__file__).with_name('assets')
SPRITE_PAPER = {
    'boat': (253, 239, 217),
    'boat-move': (254, 240, 216),
    'cart': (253, 249, 244),
    'cart-move': (253, 250, 243),
}


def card(width, height):
    image = Image.new('RGB', (width, height), PAPER)
    return image, ImageDraw.Draw(image)


def arrow(draw, x, y):
    draw.line((x, y, x + 48, y), fill=RED, width=6)
    draw.polygon(((x + 61, y), (x + 42, y - 12), (x + 42, y + 12)), fill=RED)


def whole_reading():
    image, draw = card(414, 300)
    text(draw, (207, 85), '准', 116)
    text(draw, (207, 225), 'zhǔn', 94, latin=True)
    return image


def first_letter():
    image, draw = card(560, 140)
    draw.rounded_rectangle((107, 10, 188, 120), radius=12, outline=RED, width=5)
    for x, letter in zip((148, 235, 322, 409), 'zhǔn'):
        text(draw, (x, 66), letter, 92, latin=True)
    draw.line((109, 131, 265, 131), fill=RED, width=5)
    draw.line((294, 131, 439, 131), fill=INK, width=5)
    return image


def case_pair():
    image, draw = card(560, 140)
    text(draw, (155, 71), 'z', 105, latin=True)
    arrow(draw, 249, 74)
    text(draw, (400, 71), 'Z', 105, latin=True)
    return image


def index_rows():
    image, draw = card(560, 140)
    draw.rounded_rectangle((84, 93, 478, 136), radius=6, outline=RED, width=3)
    for y, syllable, page in ((24, 'zhu', '25'), (69, 'zhuan', '26'), (113, 'zhun', '26')):
        text(draw, (211, y), syllable, 44, latin=True)
        text(draw, (414, y), page, 42, latin=True)
    return image


def enlarged_row():
    image, draw = card(560, 140)
    text(draw, (174, 70), 'zhun', 90, latin=True)
    arrow(draw, 284, 74)
    text(draw, (426, 70), '26', 90, latin=True)
    return image


def tone_candidates():
    image, draw = card(414, 300)
    text(draw, (207, 64), 'zhūn', 84, latin=True)
    draw.rounded_rectangle((48, 150, 365, 288), radius=13, outline=RED, width=6)
    text(draw, (207, 223), 'zhǔn', 106, latin=True)
    return image


def dictionary_entry():
    image, draw = card(560, 140)
    text(draw, (125, 71), 'zhǔn', 64, latin=True)
    text(draw, (322, 71), '准', 107)
    text(draw, (494, 101), '26', 44, latin=True)
    return image


def practice_pair(character, syllable, upper, *, compact):
    if not compact:
        image, draw = card(414, 300)
        text(draw, (105, 85), character, 99)
        text(draw, (279, 87), syllable, 84, latin=True)
        text(draw, (93, 225), syllable[0], 99, latin=True)
        arrow(draw, 178, 228)
        text(draw, (319, 225), upper, 99, latin=True)
        return image
    image, draw = card(560, 140)
    text(draw, (59, 71), character, 81)
    text(draw, (195, 71), syllable, 70, latin=True)
    text(draw, (310, 71), syllable[0], 79, latin=True)
    arrow(draw, 358, 74)
    text(draw, (487, 71), upper, 98, latin=True)
    return image


def runs_twice():
    image, draw = card(760, 352)
    with Image.open(ASSETS / 'modern-v4-child-run.png') as running:
        frame = ImageOps.contain(running.convert('RGB'), (306, 238), Image.Resampling.LANCZOS)
        for x, number in ((182, '1'), (578, '2')):
            draw.rounded_rectangle((x - 161, 22, x + 161, 329), radius=17, outline=INK, width=4)
            image.paste(frame, (x - frame.width // 2, 154 - frame.height // 2))
            draw.ellipse((x - 35, 247, x + 35, 317), fill=INK)
            text(draw, (x, 282), number, 51, color=PAPER, latin=True)
    arrow(draw, 350, 155)
    return image


def sprite_without_paper(name, paper):
    """Keep the original frame size and origin, removing its warm paper matte."""
    pr, pg, pb = paper
    threshold = 56 if name.startswith('cart') else 29
    with Image.open(ASSETS / f'modern-{name}.png') as source:
        sprite = source.convert('RGBA')
    pixels = sprite.tobytes()
    alpha = Image.new('L', sprite.size)
    alpha.putdata([
        min(255, max(0, (max(pr - r, pg - g, pb - b) - threshold) * 13))
        for r, g, b in zip(pixels[0::4], pixels[1::4], pixels[2::4])
    ])
    sprite.putalpha(alpha)
    return sprite


def images():
    return {
        'read-quan': whole_reading(),
        'initial-letter': first_letter(),
        'case-pair': case_pair(),
        'index-rows': index_rows(),
        'index-enlarged-row': enlarged_row(),
        'tone-candidates': tone_candidates(),
        'dictionary-entry': dictionary_entry(),
        'practice-xi': practice_pair('溪', 'xī', 'X', compact=False),
        'practice-jie': practice_pair('解', 'jiě', 'J', compact=True),
        'practice-lou': practice_pair('楼', 'lóu', 'L', compact=True),
        'runs-twice': runs_twice(),
    }


if __name__ == '__main__':
    for key, image in images().items():
        image.save(ASSETS / f'v6-{key}.png', optimize=True)
    for key, paper in SPRITE_PAPER.items():
        sprite_without_paper(key, paper).save(ASSETS / f'v8-{key}.png', optimize=True)
