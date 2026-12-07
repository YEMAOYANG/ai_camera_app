"""Render this lesson's pinned ImageGen crops and deterministic Chinese-character diagrams."""
from hashlib import sha256
import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, ImageOps

ROOT = Path(__file__).resolve().parent
OUT = ROOT / 'assets'
PLAN = ROOT / 'imagegen-plan-reference-matched.json'
FONT = '/System/Library/Fonts/Supplemental/Songti.ttc'
INK = '#263f32'
PAPER = '#fff5df'
PALE = '#e8eaD5'


def digest(path):
    return sha256(path.read_bytes()).hexdigest()


def write_json(path, content):
    path.write_text(json.dumps(content, ensure_ascii=False, indent=2, sort_keys=True) + '\n')


def token(draw, xy, text, size, colour=INK):
    draw.text(xy, text, anchor='mm', font=ImageFont.truetype(FONT, size), fill=colour)


class Assets:
    def __init__(self, boards=None):
        self.plan = json.loads(PLAN.read_text())
        self.pages = {}
        self.bindings = {}
        self.atlases = {}
        for board in self.plan['boards']:
            if boards is not None and board['id'] not in boards:
                continue
            source = ROOT / 'art-source' / (board['id'] + '.png')
            receipt_path = source.with_suffix('.receipt.json')
            receipt = json.loads(receipt_path.read_text())
            if (receipt['sha256'] != digest(source) or receipt['attempt'] != 1
                    or receipt['planSha256'] != digest(PLAN) or receipt['promptSha256'] != board['promptSha256']):
                raise ValueError(f'ImageGen first receipt does not bind {source}')
            im = Image.open(source).convert('RGBA')
            self.pages[board['id']] = (board, source, im)
            self.atlases[board['id']] = {'schemaVersion': 'mira.courseware.image-atlas-receipt.v1',
                                         'sheetPixels': list(im.size), 'assets': []}

    def crop(self, board_name, nth):
        board, source, im = self.pages[board_name]
        y, x = divmod(nth - 1, board['columns'])
        width, height = im.size
        # Leave the actual board's small light separator gutter outside each crop.
        x1, x2 = [round(width * col / board['columns']) for col in (x, x + 1)]
        y1, y2 = [round(height * row / board['rows']) for row in (y, y + 1)]
        margin = min(x2 - x1, y2 - y1) // 38
        rect = [x1 + margin, y1 + margin, x2 - margin, y2 - margin]
        return im.crop(rect), {'atlasId': board_name, 'sourceCrop': rect,
                               'generatedSource': str(source.relative_to(ROOT)),
                               'generatedSourceSha256': digest(source),
                               'promptSha256': board['promptSha256'], 'prompt': board['prompt']}

    def save(self, key, im, inputs=(), atlas=None):
        path = OUT / (key + '.png')
        im.convert('RGBA').save(path, optimize=True)
        binding = {'assetKey': key, 'path': str(path.relative_to(ROOT)), 'sha256': digest(path),
                   'width': im.width, 'height': im.height}
        if atlas:
            binding.update(atlas, source='Codex built-in image_gen')
            self.atlases[atlas['atlasId']]['assets'].append(binding)
        else:
            binding.update(source='render_art.py', sourceInputs=list(inputs))
        self.bindings[key] = binding

    def direct(self, key, board, nth):
        im, atlas = self.crop(board, nth)
        self.save(key, im, atlas=atlas)

    def tile(self, key, size, pictures=(), marks=(), glyphs=(), schematic=None):
        im = Image.new('RGB', size, PAPER)
        draw = ImageDraw.Draw(im)
        inputs = []
        for board, nth, box in pictures:
            crop, source = self.crop(board, nth)
            inputs.append(source)
            w, h = box[2:]
            crop = ImageOps.fit(crop, (w, h), Image.Resampling.LANCZOS)
            im.paste(crop, box[:2])
        if schematic:
            schematic(draw)
        for center, text, glyph_size in glyphs:
            token(draw, center, text, glyph_size)
        for x, y, w, h, text in marks:
            draw.rounded_rectangle((x, y, x + w, y + h), radius=13, fill=PALE, outline='#6e8a6f', width=4)
            token(draw, (x + w // 2, y + h // 2), text, min(145, h - 22))
        self.save(key, im, inputs)

    def finish(self):
        strict = {'schemaVersion': 'mira.courseware.strict-illustration-sources.v1', 'receipts': {}}
        for board, receipt in self.atlases.items():
            path = ROOT / 'art-source' / f'{board}.atlas-crops.json'
            write_json(path, receipt)
            for entry in receipt['assets']:
                strict['receipts'][entry['assetKey']] = {'path': str(path.relative_to(ROOT)), 'sha256': digest(path)}
        write_json(ROOT / 'strict-illustration-sources.json', strict)
        write_json(ROOT / 'asset-sources.json', {
            'schemaVersion': 'mira.courseware.lesson-art.v1',
            'generator': 'built-in ImageGen plus deterministic Chinese typography and crop renderer',
            'renderer': {'path': 'render_art.py', 'sha256': digest(Path(__file__))},
            'assets': list(self.bindings.values()),
        })


def crop_seedling(draw, x, y, w, h):
    """Coordinate-defined diagram of narrow cereal seedling blades over the rain-cue art."""
    draw.rounded_rectangle((x, y, x + w, y + h), radius=13, fill='#eef4d9', outline='#76906a', width=3)
    stem = (x + w // 2, y + h - 14)
    for dx, dy in ((-0.40, -0.30), (-0.32, -0.60), (-0.19, -0.75), (0.03, -0.82),
                   (0.22, -0.72), (0.34, -0.52), (0.41, -0.32)):
        tip = (stem[0] + round(dx * w), stem[1] + round(dy * h))
        bend = (stem[0] + round(dx * w * 0.38), stem[1] + round(dy * h * 0.62))
        draw.line((stem, bend, tip), fill='#426b35', width=max(3, w // 25), joint='curve')


def grid(assets, key, board, num, captions=()):
    boxes = [(10, 10, 342, 230), (368, 10, 342, 230), (10, 260, 342, 230), (368, 260, 342, 230)]
    pictures = [(board, i, box) for i, box in zip(num, boxes)]
    glyphs = [((x + w // 2, y + h - 30), t, 54) for t, (x, y, w, h) in zip(captions, boxes)]
    assets.tile(key, (720, 500), pictures, glyphs=glyphs)


def day_night_signs(draw):
    # Distinct visual clues for the modeled riddle; neither label prints the answer.
    draw.rounded_rectangle((368,151,532,420),radius=14,fill='#ffe1a1',outline='#977344',width=3)
    draw.rounded_rectangle((541,151,705,420),radius=14,fill='#3f5c70',outline='#344555',width=3)
    cx,cy,r=450,275,40
    draw.ellipse((cx-r,cy-r,cx+r,cy+r),fill='#d9862d')
    for a,b in ((1,0),(-1,0),(0,1),(0,-1),(.72,.72),(-.72,.72),(.72,-.72),(-.72,-.72)):
        draw.line((cx+48*a,cy+48*b,cx+69*a,cy+69*b),fill='#d9862d',width=7)
    draw.ellipse((564,216,680,332),fill='#fbe3a5')
    draw.ellipse((585,207,690,310),fill='#3f5c70')


def writing(assets, key, chars):
    im = Image.new('RGB', (720, 500), PAPER)
    draw = ImageDraw.Draw(im)
    for i, char in enumerate(chars):
        x, y, w = 27 + i * 231, 132, 201
        draw.rectangle((x, y, x + w, y + w), outline='#598773', width=4)
        draw.line((x + w // 2, y, x + w // 2, y + w), fill='#b6bea7', width=2)
        draw.line((x, y + w // 2, x + w, y + w // 2), fill='#b6bea7', width=2)
        token(draw, (x + w // 2, y + w // 2), char, 148, '#813427')
    assets.save(key, im)


A, B, C = 'riddle-pictures-a', 'riddle-pictures-b', 'riddle-workshop-c'


def render_textbook_and_clue_art(a):
    for key, index in [('quenched-fire', 2), ('rest-person', 11)]:
        a.direct(key, A, index)
    for key, index in [('context-request-photo',3),('context-feeling-photo',8),
                       ('context-sun-photo',5),('context-water-photo',6)]:
        a.direct(key, A, index)
    a.tile('rain-seedling', (260, 250), [(A, 1, (0, 0, 260, 250))],
           schematic=lambda draw: crop_seedling(draw, 115, 79, 134, 160))
    a.tile('autumn-clue-board', (720, 500),
           [(A, 1, (10, 12, 340, 335)), (A, 2, (370, 12, 340, 335))],
           [(70, 365, 225, 125, '禾'), (425, 365, 225, 125, '火')],
           schematic=lambda draw: crop_seedling(draw, 184, 126, 151, 200))
    a.tile('he-fire-autumn', (720, 500), marks=[(30, 136, 168, 202, '禾'), (242, 136, 167, 202, '火'),
                                                   (515, 136, 168, 202, '秋')],
           glyphs=[((220, 235), '＋', 43), ((462, 233), '→', 60)])
    grid(a, 'qing-family-board', A, [3, 4, 5, 6], ['请', '情', '晴', '清'])
    grid(a, 'four-new-uses', A, [7, 8, 9, 10])
    for key, start in [('recognize-four-a', 1), ('recognize-four-b', 5), ('recognize-four-c', 9)]:
        grid(a, key, B, list(range(start, start + 4)))
    writing(a, 'write-zi-hong-dong-board', '字红动')
    writing(a, 'write-wan-wu-ming-board', '万无明')
    for key, text in [('qing-diagram','青'), ('wood-diagram','木'), ('ke-diagram','可'),
                      ('sun-diagram','日'), ('moon-diagram','月')]:
        a.tile(key, (208, 208), marks=[(10, 10, 188, 188, text)])
    for key, panel in [('marble-request', 3), ('marble-feeling', 8), ('marble-sun', 5), ('marble-water', 6)]:
        a.tile(key, (255, 185), [(A, panel, (2, 2, 158, 181))], marks=[(167, 41, 78, 104, '青')])
    for index, choices in enumerate([['十口','口十','口口'], ['氵青','忄青','日青'], ['冫','氵','忄']], 1):
        for label, pair in zip('abc', choices):
            w = 301 if len(pair) == 1 else 140
            a.tile(f'q{index}-{label}', (360, 262),
                   marks=[(29 + i*164, 38, w, 182, char) for i, char in enumerate(pair)])


def generate():
    OUT.mkdir(exist_ok=True)
    a = Assets()
    render_textbook_and_clue_art(a)
    for key, board, index in [
        ('rest-tree', C, 7), ('depot-start', C, 1), ('marbles-start', C, 1),
        ('depot-backdrop', C, 2), ('marbles-backdrop', C, 3), ('riddle-cart', C, 6),
        ('stage-sticker', C, 4), ('make-riddle-board', C, 1),
    ]:
        a.direct(key, board, index)
    for label, clues in [('a', [(C, 7), (A, 6)]), ('b', [(C, 7), (C, 8)]), ('c', [(C, 9), (C, 7)])]:
        a.tile(f'q4-{label}', (360, 262),
               pictures=[(*clue, (10+i*177, 8, 163, 155)) for i, clue in enumerate(clues)],
               marks=[(45, 173, 98, 73, '木'), (217, 173, 98, 73, '木')])
    a.tile('he-fire-autumn-season', (720,500), [(B,3,(237,249,246,231))],
           marks=[(33,27,169,190,'禾'),(258,27,170,190,'火'),(520,27,169,190,'秋')],
           glyphs=[((229,122),'＋',43),((472,118),'→',62)])
    a.tile('make-riddle-demo', (720,500), [(C,1,(12,43,338,424))],
           marks=[(371,54,158,86,'左'),(543,54,158,86,'右')],
           schematic=day_night_signs)
    sports = Image.new('RGB', (420,290), PAPER)
    paint = ImageDraw.Draw(sports)
    for radius, colour in ((8,'#bc6b4b'),(17,'#fae0b8'),(26,'#bc6b4b')):
        paint.rounded_rectangle((34+radius,163+radius,386-radius,271-radius),radius=55,
                                outline=colour,width=5)
    paint.rounded_rectangle((110,14,310,155),radius=14,fill='#fcdfa8',outline='#7d826a',width=4)
    paint.rectangle((131,146,139,181),fill='#65755d')
    paint.rectangle((281,146,289,181),fill='#65755d')
    paint.ellipse((174,46,246,118),fill='#bd6429')
    for ux,uy in ((1,0),(-1,0),(0,1),(0,-1),(.70,.70),(-.70,.70),(-.70,-.70),(.70,-.70)):
        paint.line((210+41*ux,82+41*uy,210+54*ux,82+54*uy),fill='#bd6429',width=5)
    a.save('quiz-sports-weather',sports)
    ice = Image.new('RGBA', (420,290), PAPER)
    paint = ImageDraw.Draw(ice)
    paint.ellipse((238,170,394,259),fill='#d4e8e6',outline='#658692',width=4)
    for x,y in ((254,174),(294,153),(337,179)):
        paint.rounded_rectangle((x,y,x+45,y+39),radius=6,fill='#b9e0eb',outline='#608da4',width=4)
        paint.line((x+8,y+8,x+18,y+4,x+38,y+10),fill='#eef8fc',width=4)
    donor = ROOT/'art-source/approved-blue-cup.png'
    cup = ImageOps.contain(Image.open(donor).convert('RGBA'),(200,200),Image.Resampling.LANCZOS)
    ice.alpha_composite(cup,(38,46))
    a.save('quiz-cup-by-ice',ice,[{'path':str(donor.relative_to(ROOT)),'sha256':digest(donor),
                                   'source':'previously accepted built-in ImageGen derived cup, exact retained crop'}])
    a.finish()


if __name__ == '__main__':
    generate()
