"""Six revised knowledge diagrams, with a read-only geometry planning stage.

Calling ``plans`` produces drawing data only. Raster output is a separate,
explicit command; importing this module never imports Pillow or draws a file.
The two base comparisons describe designs, not measured release outcomes.
"""

import argparse
from dataclasses import dataclass
from pathlib import Path


SIZE = (720, 460)
PAPER = '#fffdf3'
INK = '#294c48'
BLUE = '#637da4'
ORANGE = '#c77545'
GREEN = '#639276'
WOOD = '#e5bf89'
RED = '#de664f'
OCHRE = '#d99a37'


@dataclass(frozen=True)
class Tool:
    kind: str
    compartment: str
    offset: int
    height: int
    color: str


# These are the same three loads as the retained V2 orthographic records.
LOADS = (
    (Tool('ruler', 'tall', 0, 154, '#17988d'),
     Tool('pencil-red', 'low', 0, 67, RED),
     Tool('eraser', 'tray', 0, 9, '#d88ba5')),
    (Tool('ruler', 'tall', -12, 154, '#17988d'),
     Tool('pencil-red', 'tall', 14, 67, RED),
     Tool('eraser', 'tray', 0, 9, '#d88ba5')),
    (Tool('ruler', 'tall', -13, 154, '#17988d'),
     Tool('marker-blue', 'tall', 14, 113, '#417db7'),
     Tool('pencil-red', 'low', -11, 67, RED),
     Tool('pencil-ochre', 'low', 12, 73, OCHRE),
     Tool('eraser', 'tray', 0, 9, '#d88ba5')),
)
LOW_RIM_HEIGHT = 50
CAPACITY_CENTERS = ((282, 230), (438, 230))
CAPACITY_RADIUS = 47
REVISED_IDS = frozenset({
    'design-plan', 'materials-kit', 'low-bin-plan-detail',
    'low-bin-trial-detail', 'same-load-narrow-base', 'same-load-wide-base',
})


def shape(op, box, fill=None, *, width=5, outline=INK, radius=12, tag=None):
    return {'op': op, 'box': tuple(box), 'fill': fill, 'outline': outline,
            'width': width, 'radius': radius, 'tag': tag}


def line(points, *, fill=INK, width=6, tag=None):
    return {'op': 'line', 'points': tuple(points), 'fill': fill,
            'width': width, 'tag': tag}


def polygon(points, fill, *, tag=None):
    return {'op': 'polygon', 'points': tuple(points), 'fill': fill,
            'outline': INK, 'width': 4, 'tag': tag}


def _cylinder(x, bottom, height, color, *, width=112, tag=None):
    top = bottom - height
    return [shape('round', (x-width/2, top, x+width/2, bottom), color, tag=tag),
            shape('ellipse', (x-width/2, top-14, x+width/2, top+14), PAPER)]


def _sheet(box, tag=None):
    x0, y0, x1, y1 = box
    return [shape('round', box, WOOD, tag=tag),
            line(((x0+12, y1-12), (x1-12, y1-12)), fill='#ac8154', width=4,
                 tag=tag+'-grain' if tag else None)]


def _pencil(x0, y, x1):
    return [shape('round', (x0, y-12, x1-21, y+12), RED, radius=4, tag='marking-pencil'),
            polygon(((x1-21, y-12), (x1, y), (x1-21, y+12)), WOOD)]


def _tape(x, y):
    return [shape('ellipse', (x-43, y-43, x+43, y+43), '#e6ba68', tag='paper-tape'),
            shape('ellipse', (x-20, y-20, x+20, y+20), PAPER, width=4)]


def _capacity(planned):
    primitives = [
        shape('ellipse', (130, 36, 590, 424), ORANGE, width=7, tag='low-rim'),
        shape('ellipse', (151, 57, 569, 403), '#f4c495', width=6),
    ]
    tools = tuple(tool for tool in LOADS[2] if tool.compartment == 'low')
    footprints = []
    for (x, y), tool in zip(CAPACITY_CENTERS, tools):
        box = (x-CAPACITY_RADIUS, y-CAPACITY_RADIUS, x+CAPACITY_RADIUS, y+CAPACITY_RADIUS)
        if planned:
            primitives.append({'op': 'dashed-ellipse', 'box': box, 'fill': INK,
                               'width': 8, 'tag': 'reserved-position'})
        else:
            primitives.extend([
                shape('ellipse', box, tool.color, width=7, tag=tool.kind),
                shape('ellipse', (x-9, y-9, x+9, y+9), PAPER, width=0, outline=None),
            ])
        footprints.append({'kind': tool.kind, 'center': (x, y),
                           'radius': CAPACITY_RADIUS, 'planned': planned})
    return {'size': SIZE, 'primitives': primitives, 'projection': 'top',
            'compartment': 'low', 'footprints': footprints,
            'load': LOADS[2], 'pairedRetainedSide': 'trial-3-side',
            'claim': 'reserved positions' if planned else 'two visible pencil tops',
            'observedPhysicalOutcome': None}


def _design():
    primitives = _sheet((45, 78, 675, 328), 'planned-base')
    for x, color, inside, width in ((174, BLUE, '#b2c5dd', 140),
                                    (371, ORANGE, '#f4c495', 172),
                                    (568, GREEN, '#c0dfc4', 126)):
        if color == GREEN:
            primitives.extend([
                shape('round', (505,145,631,245), color, width=6, tag='planned-tray'),
                shape('round', (517,157,619,233), inside, radius=8),
            ])
            continue
        primitives.extend([
            shape('ellipse', (x-width/2, 113, x+width/2, 277), color, width=6,
                  tag='low-cylinder-wall' if color == ORANGE else None),
            shape('ellipse', (x-width/2+12, 125, x+width/2-12, 265), inside),
        ])
    primitives.extend([
        shape('round', (162, 172, 186, 218), '#17988d', radius=4, tag='ruler-footprint'),
        {'op': 'dashed-ellipse', 'box': (312, 169, 362, 219), 'fill': INK,
         'width': 5, 'tag': 'reserved-short-pencil'},
        {'op': 'dashed-ellipse', 'box': (382, 169, 432, 219), 'fill': INK,
         'width': 5, 'tag': 'reserved-short-pencil'},
        shape('round', (541, 181, 595, 211), '#d88ba5', radius=5, tag='eraser-footprint'),
    ])
    primitives += _sheet((113, 383, 233, 426), 'cardboard-material')
    primitives += _cylinder(421, 426, 39, '#b2c5dd', width=102, tag='rolled-paper-material')
    primitives.extend([
        shape('round', (531,395,655,426), '#c0dfc4', radius=4, tag='tray-paper-material'),
        line(((542,397),(542,416),(644,416),(644,397)),fill=GREEN,width=5),
    ])
    # This material arrow points upward to the paper cylinders, not to a tool.
    primitives += [line(((174, 380), (174, 337)), width=5),
                   polygon(((164, 339), (184, 339), (174, 322)), INK,
                           tag='cardboard-to-base')]
    primitives.extend([line(((421, 382), (421, 270)), width=5),
                       polygon(((411, 273), (431, 273), (421, 255)), INK,
                               tag='paper-to-cylinder')])
    primitives.extend([
        line(((405,361),(217,279)),width=5),
        polygon(((220,291),(226,273),(200,270)),INK,tag='paper-to-tall-cylinder'),
        line(((588,390),(588,254)),width=5),
        polygon(((578,257),(598,257),(588,239)),INK,tag='tray-paper-to-tray'),
    ])
    return {'size': SIZE, 'primitives': primitives, 'projection': 'planned top',
            'reservedShortPencils': 2, 'observedPhysicalOutcome': None}


def _materials():
    primitives = []
    primitives += _cylinder(150, 205, 120, '#b2c5dd', tag='precut-tall')
    primitives += _cylinder(360, 205, 64, '#f4c495', tag='precut-low')
    primitives += [shape('round', (520, 156, 659, 207), '#c0dfc4', tag='shallow-tray'),
                   shape('round', (533, 169, 646, 190), PAPER)]
    primitives += _sheet((68, 312, 240, 364), 'cardboard-base')
    primitives += _pencil(287, 338, 431)
    primitives += _tape(587, 337)
    return {'size': SIZE, 'primitives': primitives, 'projection': 'materials',
            'toolKinds': ('marking-pencil', 'paper-tape'),
            'adultPrecutPaper': True, 'observedPhysicalOutcome': None}


def _base_design(wide):
    left, right = (35, 685) if wide else (108, 612)
    bottom = 338
    primitives = [line(((24, 356), (696, 356)), width=6, tag='level-table')]
    primitives += _sheet((left, bottom, right, 353), 'base-contact')
    footprint=((left,bottom),(right,bottom),(right-22,294),(left+22,294))
    primitives.append(polygon(footprint,WOOD,tag='base-contact-plane'))
    # Both designs hold the same three pieces in the same upright position.
    primitives += _cylinder(186, bottom, 167, BLUE, width=132, tag='tall')
    primitives += _cylinder(384, bottom, 88, ORANGE, width=128, tag='low')
    primitives += [shape('round', (518, 312, 600, bottom), GREEN, tag='tray')]
    primitives.extend([
        shape('round', (162, 67, 210, 167), '#17988d', radius=4, tag='ruler'),
        shape('round', (372, 217, 396, 246), RED, radius=4, tag='pencil-red'),
        shape('round', (536, 300, 580, 312), '#d88ba5', radius=4, tag='eraser'),
    ])
    for y in (81,103,125,147):
        primitives.append(line(((165,y),(190,y)),fill=PAPER,width=7,tag='ruler-tick'))
    return {'size': SIZE, 'primitives': primitives, 'projection': 'side design',
            'load': LOADS[0], 'baseBounds': (left, bottom, right, 353),
            'baseFootprint':footprint, 'baseDepthProjection':44,
            'holderBounds': (120, 67, 600, bottom),
            'releasePerformed': False, 'observedPhysicalOutcome': None}


def plans():
    """Return fresh primitive data without making a raster or file."""
    return {'design-plan': _design(), 'materials-kit': _materials(),
            'low-bin-plan-detail': _capacity(True),
            'low-bin-trial-detail': _capacity(False),
            'same-load-narrow-base': _base_design(False),
            'same-load-wide-base': _base_design(True)}


def render(plan):
    """Rasterize a previously reviewed plan; not invoked by planning tests."""
    from PIL import Image, ImageDraw
    image = Image.new('RGB', plan['size'], PAPER)
    draw = ImageDraw.Draw(image)
    for item in plan['primitives']:
        op = item['op']
        if op == 'line':
            draw.line(item['points'], fill=item['fill'], width=item['width'])
        elif op == 'polygon':
            draw.polygon(item['points'], fill=item['fill'], outline=item['outline'], width=item['width'])
        elif op == 'dashed-ellipse':
            for start in range(0, 360, 45):
                draw.arc(item['box'], start, start+26, fill=item['fill'], width=item['width'])
        else:
            method = draw.rounded_rectangle if op == 'round' else draw.ellipse
            options = {'radius': item['radius']} if op == 'round' else {}
            method(item['box'], fill=item['fill'], outline=item['outline'], width=item['width'], **options)
    return image


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', type=Path, required=True)
    args = parser.parse_args()
    drawings = plans()
    if args.out.exists() and any((args.out / (name+'.png')).exists() for name in drawings):
        parser.error('refusing to replace an existing diagram')
    args.out.mkdir(parents=True, exist_ok=True)
    for name, plan in drawings.items():
        with (args.out / (name+'.png')).open('xb') as stream:
            render(plan).save(stream, format='PNG', optimize=True)
    print(f'Drew {len(drawings)} revised knowledge diagrams.')


if __name__ == '__main__':
    main()
