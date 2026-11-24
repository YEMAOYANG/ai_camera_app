"""Reproducible, precise lesson diagrams from registered original picture bytes.

This is authoring source for this lesson's editable geometry, not an operator
recovery script. It makes no provider calls and never overwrites an input.
"""
from pathlib import Path
import hashlib
import json
import math

from PIL import Image, ImageDraw, ImageFont

PAPER = '#fff4dc'
GREEN = '#345a45'
RED = '#ad4930'
BLUE = '#2e6e96'
FONT = '/System/Library/Fonts/Supplemental/Arial Unicode.ttf'


def image(root, name):
    return Image.open(Path(root) / (name + '.png')).convert('RGBA')


def fit(canvas, picture, box):
    """Preserve aspect ratio; return the exact painted rectangle."""
    x, y, width, height = box
    scale = min(width / picture.width, height / picture.height)
    size = (max(1, round(picture.width * scale)), max(1, round(picture.height * scale)))
    target = (round(x + (width - size[0]) / 2), round(y + (height - size[1]) / 2))
    canvas.alpha_composite(picture.resize(size, Image.Resampling.LANCZOS), target)
    return [*target, *size]


def arrow(draw, start, end, *, color=RED, width=12):
    dx, dy = end[0] - start[0], end[1] - start[1]
    length = math.hypot(dx, dy)
    if not length:
        raise ValueError('An arrow needs distinct endpoints')
    ux, uy = dx / length, dy / length
    head = min(25, length * .26)
    base = (end[0] - ux * head, end[1] - uy * head)
    draw.line([start, base], fill=color, width=width)
    draw.polygon([end, (base[0] - uy * head * .6, base[1] + ux * head * .6),
                  (base[0] + uy * head * .6, base[1] - ux * head * .6)], fill=color)


def text(draw, word, center, size=32, fill=GREEN):
    draw.text(center, word, anchor='mm', font=ImageFont.truetype(FONT, size), fill=fill)


def compass(draw):
    for word, point in [('北',(160,181)),('东',(209,228)),('南',(160,273)),('西',(111,228))]:
        text(draw,word,point,40)
    draw.line((160,203,160,251),fill=GREEN,width=5)
    draw.line((137,228,184,228),fill=GREEN,width=5)
    draw.polygon([(160,197),(153,209),(167,209)],fill=GREEN)


def route_geometry(kind):
    # Ground markers, not illustration centres, define the exact path.
    if kind == 'family':
        return {'start': (70, 228), 'plant': (70, 65), 'finish': (302, 65),
                'segments': [((70, 228), (70, 65)), ((70, 65), (302, 65))]}
    return {'start': (65, 146), 'bench': (294, 146), 'book': (294, 35), 'bucket': (294, 255),
            'segments': [((65, 146), (294, 146)),
                         ((294, 146), (294, 35) if kind != 'wrong' else (294, 255))]}


def route(root, kind='correct'):
    canvas = Image.new('RGBA', (400, 294), PAPER)
    draw = ImageDraw.Draw(canvas)
    draw.rounded_rectangle((3, 3, 397, 291), radius=18, outline=GREEN, width=4)
    compass(draw)
    geometry = route_geometry(kind)
    if kind == 'family':
        # The original flag is a registered component of the unchanged q2 scene.
        flag = image(root, 'q2-stimulus').crop((236, 308, 312, 396))
        fit(canvas, flag, (15, 172, 110, 111))
        fit(canvas, image(root, 'pot-plant'), (15, 10, 110, 106))
        fit(canvas, image(root, 'treasure-tin'), (240, 13, 131, 103))
        arrow(draw, (70, 174), (70, 120))
        arrow(draw, (131, 65), (235, 65))
    else:
        fit(canvas, image(root, 'pot-plant'), (12, 36, 108, 103))
        fit(canvas, image(root, 'ochre-bench'), (240, 118, 132, 62))
        fit(canvas, image(root, 'blue-book'), (237, 5, 132, 75))
        fit(canvas, image(root, 'blue-bucket'), (248, 206, 104, 78))
        # Start point and the horizontal route have exactly the same ordinate.
        draw.ellipse((54, 135, 76, 157), fill=RED, outline=PAPER, width=3)
        arrow(draw, (123, 146), (230, 146))
        arrow(draw, (294, 111), (294, 83)) if kind != 'wrong' else arrow(draw, (294, 183), (294, 206))
    return canvas, geometry


def paired(left, right, left_label, right_label):
    canvas = Image.new('RGBA', (left.width + right.width + 20, max(left.height, right.height) + 44), PAPER)
    draw = ImageDraw.Draw(canvas)
    text(draw, left_label, (left.width / 2, 21), 26)
    text(draw, right_label, (left.width + 20 + right.width / 2, 21), 26)
    canvas.alpha_composite(left, (0, 44)); canvas.alpha_composite(right, (left.width + 20, 44))
    return canvas


def facing(root, east=False):
    canvas = Image.new('RGBA', (400, 300), PAPER)
    draw = ImageDraw.Draw(canvas)
    fit(canvas, image(root, 'maze-compass'), (6, 6, 95, 95))
    fit(canvas, image(root, 'blue-book'), (155, 0, 120, 52))
    fit(canvas, image(root, 'plum-drum'), (155, 266, 120, 34))
    fit(canvas, image(root, 'wind-chime'), (318, 92, 80, 121))
    source = image(root, 'face-east-same-map' if east else 'face-north-same-map')
    observer = source.crop((304, 184, 376, 256))
    fit(canvas, observer, (174, 116, 80, 80))
    draw.ellipse((174, 116, 254, 196), outline=GREEN, width=4)
    # Heading and right-hand arrows remain visible in the paired 190px view.
    # Their starts stay beside the same observer; landmark coordinates do not change.
    arrow(draw, (260, 145), (317, 145), color=RED, width=18) if east else arrow(draw, (214, 112), (214, 55), color=RED, width=18)
    arrow(draw, (214, 201), (214, 261), color=BLUE, width=18) if east else arrow(draw, (260, 177), (317, 177), color=BLUE, width=18)
    return canvas


def place(root, name, view):
    original = image(root, f'checkpoint-{view}-{name}')
    canvas = Image.new('RGBA', (600, 360), PAPER)
    draw = ImageDraw.Draw(canvas)
    # This is an explicit context plus magnified landmarks diagram. Both views
    # keep their own original context, never substitute another place's view.
    context_box = fit(canvas, original, (120, 0, 360, 166))
    left, right = {'reading': ('blue-book', 'ochre-bench'),
                   'music': ('plum-drum', 'pot-plant'),
                   'studio': ('wood-palette', None)}[name]
    fit(canvas, image(root, left), (8, 180, 280, 166))
    if right:
        fit(canvas, image(root, right), (312, 180, 280, 166))
    else:
        # The studio's adjacent board comes from its actual registered view.
        board = original.crop((546, 309, 640, 395) if view == 'front' else (548, 273, 640, 341))
        fit(canvas, board, (330, 180, 244, 166))
    draw.line((13, 174, 587, 174), fill=GREEN, width=3)
    # Magnification stems distinguish details from extra physical objects.
    cx,cy,cw,ch=context_box
    plate_x={'reading':165,'music':350,'studio':535}[name]
    for x,target in [(plate_x,148),(110 if name=='reading' else 395 if name=='music' else 590,452)]:
        px=cx+x/680*cw
        draw.line([(px,cy+ch),(target,174)],fill=GREEN,width=3)
    return canvas


def render_all(source):
    source = Path(source).resolve()
    assets = source / 'assets'
    output = assets / 'minimum'
    output.mkdir(exist_ok=True)
    results = {}
    def save(key, picture, inputs, semantics):
        destination = output / (key + '.png')
        picture.convert('RGB').save(destination, optimize=True)
        results[key] = {'file':str(destination.relative_to(source)),
            'sha256':hashlib.sha256(destination.read_bytes()).hexdigest(),
            'sourceInputs':{name:hashlib.sha256((assets/(name+'.png')).read_bytes()).hexdigest() for name in inputs},
            'semantics':semantics}
    good, _ = route(assets)
    bad, _ = route(assets, 'wrong')
    save('teaching-map', good, ['maze-compass','pot-plant','ochre-bench','blue-book','blue-bucket'], 'Same east-then-north route; exact code geometry, larger original landmarks.')
    save('wrong-map', bad, ['maze-compass','pot-plant','ochre-bench','blue-book','blue-bucket'], 'The second leg goes south instead of north; other landmark positions are identical.')
    save('route-comparison', paired(good,bad,'向北','向南'), ['maze-compass','pot-plant','ochre-bench','blue-book','blue-bucket'], 'Both complete examples are simultaneously present.')
    family, _ = route(assets,'family')
    save('family-map', family, ['q2-stimulus','pot-plant','treasure-tin','maze-compass'], 'Flag to plant north; plant to treasure east; no distances asserted.')
    save('facing-comparison', paired(facing(assets),facing(assets,True),'面朝北','面朝东'), ['face-north-same-map','face-east-same-map','blue-book','plum-drum','wind-chime','maze-compass'], 'Same landmark positions, heading changes, red heading and blue right-hand direction.')
    views = {}
    for name in ('reading','music','studio'):
        for view in ('top','front'):
            key=f'checkpoint-{view}-{name}'
            views[key]=place(assets,name,view)
            inputs=[key,{'reading':'blue-book','music':'plum-drum','studio':'wood-palette'}[name]]
            inputs += ['ochre-bench'] if name=='reading' else ['pot-plant'] if name=='music' else []
            save(key,views[key],inputs,'Original view context above; its two public landmarks enlarged below. Not a real-campus photograph.')
    save('two-frontages',paired(views['checkpoint-front-reading'],views['checkpoint-front-music'],'书牌与长椅','鼓牌与花盆'),['checkpoint-front-reading','checkpoint-front-music','blue-book','ochre-bench','plum-drum','pot-plant'],'Two different frontages, both actually present.')
    save('same-place-pair',paired(views['checkpoint-top-reading'],views['checkpoint-front-reading'],'从上看','到门前看'),['checkpoint-top-reading','checkpoint-front-reading','blue-book','ochre-bench'],'Two actual views of the same reading place, including the same book and bench details.')
    return results
