"""Editable Leaf V5 figure layout: registered paintings plus exact observation geometry.

No plant illustration is synthesized here. Crops keep original painted pixels;
the new lines are the explicit outline/part marks that this lesson teaches.
"""
from hashlib import sha256
import json
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageChops

ROOT = Path(__file__).resolve().parent
ASSETS = ROOT / 'assets'
PAPER = '#fff8e9'
INK = '#315442'
MARK = '#d56536'
FIGURES = {}


def contain(size, box):
    x, y, width, height = box
    ratio = min(width / size[0], height / size[1])
    w, h = max(1, round(size[0] * ratio)), max(1, round(size[1] * ratio))
    return round(x + (width - w) / 2), round(y + (height - h) / 2), w, h


def canvas(width=600, height=330):
    return Image.new('RGBA', (width, height), PAPER)


def paste(target, key, box, crop=None):
    source = Image.open(ASSETS / f'{key}.png').convert('RGBA')
    if crop:
        source = source.crop(crop)
    x, y, width, height = contain(source.size, box)
    target.alpha_composite(source.resize((width, height), Image.Resampling.LANCZOS), (x, y))
    return x, y, width, height


def check_complete_source_pixels(original, composed, rectangle, background='#fffdf6'):
    """Reject a clipped, simplified or overpainted specimen in a full record."""
    x, y, width, height = rectangle
    if (width, height) != contain(original.size, rectangle)[2:]:
        raise ValueError('A complete record must retain the original aspect ratio')
    expected = Image.new('RGBA', (width, height), background)
    expected.alpha_composite(original.convert('RGBA').resize((width, height), Image.Resampling.LANCZOS))
    actual = composed.convert('RGBA').crop((x, y, x + width, y + height))
    if actual.size != expected.size or actual.tobytes() != expected.tobytes():
        raise ValueError('A complete record must retain every original specimen pixel')


def ring(target, box, width=7):
    ImageDraw.Draw(target).ellipse(box, outline=MARK, width=width)


def save(key, image, sources, *, geometry=None):
    path = ASSETS / f'{key}.png'
    image.save(path, optimize=True)
    FIGURES[key] = {'assetKey': key, 'path': f'assets/{key}.png',
                    'sha256': sha256(path.read_bytes()).hexdigest(),
                    'width': image.width, 'height': image.height,
                    'kind': 'deterministic-layout', 'source': 'figures.py',
                    'inputs': [{'image': source, 'sha256': sha256((ASSETS / f'{source}.png').read_bytes()).hexdigest()}
                               for source in sources],
                    'geometry': geometry or 'contain original ratio; no semantic alteration',
                    'visualReview': 'composed image and Native minimum pending'}


def pair(key, left, right):
    image = canvas()
    paste(image, left, (12, 16, 276, 298)); paste(image, right, (312, 16, 276, 298))
    save(key, image, [left, right])


def green_contour(key):
    """A record outline sampled from the actual opaque leaf, never a stock shape."""
    image = Image.open(ASSETS / f'{key}.png').convert('RGBA')
    alpha = image.getchannel('A')
    # The source has true alpha. A high threshold excludes paper dust around it.
    mask = alpha.point(lambda value: 255 if value >= 140 else 0)
    bounds = mask.getbbox()
    if not bounds:
        raise ValueError('formal leaf has no visible contour')
    remaining = {(x, y) for y in range(bounds[1], bounds[3]) for x in range(bounds[0], bounds[2])
                 if mask.getpixel((x, y))}
    directions = [(-1, -1), (0, -1), (1, -1), (1, 0), (1, 1), (0, 1), (-1, 1), (-1, 0)]
    largest = set()
    while remaining:
        seed = remaining.pop(); component = {seed}; queue = [seed]
        while queue:
            x, y = queue.pop()
            for dx, dy in directions:
                point = (x + dx, y + dy)
                if point in remaining:
                    remaining.remove(point); component.add(point); queue.append(point)
        if len(component) > len(largest): largest = component
    start = min(largest, key=lambda point: (point[1], point[0]))
    point, backtrack, first_next, boundary = start, (start[0] - 1, start[1]), None, []
    for _ in range(len(largest) * 8):
        index = directions.index((backtrack[0] - point[0], backtrack[1] - point[1]))
        for step in range(1, 9):
            candidate_index = (index + step) % 8; dx, dy = directions[candidate_index]
            candidate = (point[0] + dx, point[1] + dy)
            if candidate in largest: break
        else: raise ValueError('leaf contour is disconnected')
        if first_next is not None and point == start and candidate == first_next: break
        if first_next is None: first_next = candidate
        boundary.append(point)
        dx, dy = directions[(candidate_index - 1) % 8]
        backtrack, point = (point[0] + dx, point[1] + dy), candidate
    else: raise ValueError('leaf contour did not close')
    return image.size, boundary


def visible_vein_trace(original):
    """Trace the visible pale veins of this registered teaching specimen.

    Every trace pixel stays within two pixels of a pale source pixel. A small
    closing joins antialiased gaps; keeping the main connected component avoids
    turning isolated paper flecks into invented veins.
    """
    original = original.convert('RGBA')
    pale = Image.new('L', original.size)
    pale.putdata([255 if a >= 220 and r >= 150 and g >= 160 and b >= 80 and r >= g - 22 else 0
                  for r, g, b, a in original.get_flattened_data()])
    closed = pale.filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.MinFilter(3))
    remaining = {(x, y) for y in range(original.height) for x in range(original.width)
                 if closed.getpixel((x, y))}
    largest = set()
    while remaining:
        seed = remaining.pop(); component = {seed}; queue = [seed]
        while queue:
            x, y = queue.pop()
            for dx, dy in ((-1, -1), (0, -1), (1, -1), (-1, 0), (1, 0), (-1, 1), (0, 1), (1, 1)):
                point = (x + dx, y + dy)
                if point in remaining:
                    remaining.remove(point); component.add(point); queue.append(point)
        if len(component) > len(largest): largest = component
    opaque = sum(a >= 220 for r, g, b, a in original.get_flattened_data())
    if len(largest) < 100 or len(largest) >= opaque * .2:
        raise ValueError('The actual teaching leaf has no connected visible vein trace')
    trace = Image.new('L', original.size)
    for point in largest: trace.putpixel(point, 255)
    # This is observation-diagram line weight, not a change to the plant art.
    trace = trace.filter(ImageFilter.MaxFilter(3))
    inside = original.getchannel('A').point(lambda value: 255 if value >= 140 else 0)
    return ImageChops.multiply(trace, inside)


def record(key, source, mode):
    image = canvas()
    d = ImageDraw.Draw(image)
    d.rounded_rectangle((12, 12, 588, 318), radius=14, fill='#fffdf6', outline='#b9c9b6', width=4)
    if mode == 'complete' and source == 'pale-camphor':
        # This is a finished teacher example. Reuse the registered specimen
        # unchanged; do not omit faint but visible side veins with a threshold.
        original = Image.open(ASSETS / f'{source}.png').convert('RGBA')
        placement = paste(image, source, (42, 36, 516, 246))
        check_complete_source_pixels(original, image, placement)
        save(key, image, [source], geometry={
            'record': mode, 'sourceDimensions': original.size,
            'sourceCrop': [0, 0, *original.size], 'placement': placement,
            'originalPixelsRetained': True,
            'meaning': 'complete registered original in a teacher record example; no invented or deleted veins'})
        return
    size, points = green_contour(source)
    x, y, width, height = contain(size, (42, 36, 516, 246))
    scale = width / size[0]
    outline = [(round(x + px * scale), round(y + py * scale)) for px, py in points]
    if mode == 'wrong':
        # A deliberately different observation record, not a plant illustration.
        d.ellipse((190, 58, 410, 278), outline=INK, width=5)
    elif mode == 'colour-only':
        d.rounded_rectangle((125, 75, 475, 260), radius=45, fill='#93ad64')
    else:
        if mode == 'complete':
            original = Image.open(ASSETS / f'{source}.png').convert('RGBA')
            pixels = [pixel for pixel in original.get_flattened_data() if pixel[3] >= 200]
            colour = tuple(round(sum(pixel[channel] for pixel in pixels) / len(pixels)) for channel in range(3))
            d.polygon(outline, fill=colour)
        d.line(outline + outline[:1], fill=INK, width=8, joint='curve')
        if mode == 'complete' and source == 'pale-camphor':
            original = Image.open(ASSETS / f'{source}.png').convert('RGBA')
            trace = visible_vein_trace(original).resize((width, height), Image.Resampling.NEAREST)
            ink = Image.new('RGBA', (width, height), INK)
            ink.putalpha(trace)
            image.alpha_composite(ink, (x, y))
        elif mode == 'complete':
            # Coordinates point to veins actually visible in these registered originals.
            lines = {'mid': [(12, 231), (138, 210), (215, 26)], 'sides': [[(138, 210), (49, 104)],
                [(138, 210), (346, 155)], [(138, 210), (296, 316)], [(138, 210), (117, 318)]]}
            for line in [lines['mid'], *lines['sides']]:
                d.line([(round(x + px * scale), round(y + py * scale)) for px, py in line], fill=INK, width=6)
    save(key, image, [source], geometry={'record': mode, 'contourSource': 'actual alpha >=140',
                                       'sourceDimensions': size, 'contourPoints': points,
                                       **({'veins': 'connected visible pale pixels of this exact original; no hand-guessed branches'}
                                          if mode == 'complete' and source == 'pale-camphor' else {})})


def safety(key, posture, *, plant='barrel-cactus'):
    image = canvas()
    # The hand/face clearance is authored geometry and is kept in the source.
    if posture == 'reach-child':
        paste(image, plant, (190, 90, 310, 230)); paste(image, 'careful-hand', (5, 0, 400, 210))
    elif posture == 'lean-child':
        paste(image, posture, (6, 24, 315, 286)); paste(image, plant, (220, 68, 230, 250))
    else:
        paste(image, posture, (12, 18, 176, 300)); paste(image, plant, (350, 40, 230, 270))
    save(key, image, ['careful-hand' if posture == 'reach-child' else posture, plant], geometry={'posture': posture, 'plant': plant,
                                               'meaning': 'compare hand/face proximity to visible spines'})


def main():
    # New transparent-margin crops are presentation derivatives of exact originals.
    for original, derivative in [('ginkgo-new-top', 'ginkgo-view-top'),
                                 ('ginkgo-new-side', 'ginkgo-view-side'),
                                 ('attached-broad-leaf-new', 'attached-broad-leaf-view')]:
        image = Image.open(ASSETS / f'{original}.png').convert('RGBA')
        bounds = image.getchannel('A').point(lambda value: 255 if value >= 140 else 0).getbbox()
        bounds = tuple(max(0, v - 10) if i < 2 else min(image.size[i - 2], v + 10)
                       for i, v in enumerate(bounds))
        save(derivative, image.crop(bounds), [original], geometry={'crop': bounds, 'originalBytesRetained': True})

    for key, a, b in [('fan-and-paper', 'ginkgo-view-top', 'paper-fan'),
                       ('needles-and-pencil', 'pine-needles', 'green-pencil'),
                       ('long-and-ribbon', 'maize-top', 'cloth-ribbon'),
                       ('round-and-plate', 'lotus-blade', 'round-plate'),
                       ('two-parts-samples', 'attached-broad-leaf-view', 'maple-blade'),
                       ('camera-start', 'leaf-camera', 'camphor-top'),
                       ('sort-start', 'caddy-still', 'ginkgo-view-top'),
                       ('q1-a', 'ginkgo-view-top', 'maize-top'),
                       ('q1-b', 'pale-camphor', 'camphor-top'),
                       ('q1-c', 'straw-maize', 'lotus-blade')]:
        pair(key, a, b)
    record('record-edge', 'pale-camphor', 'edge')
    record('record-complete', 'pale-camphor', 'complete')
    for key, mode in [('q4-a', 'wrong'), ('q4-b', 'colour-only'), ('q4-c', 'complete')]:
        record(key, 'maple-blade', mode)

    safe = canvas()
    paste(safe, 'camphor-top', (60, 198, 235, 118)); paste(safe, 'careful-hand', (18, 2, 270, 228))
    paste(safe, 'waft-child', (358, 12, 214, 302)); paste(safe, 'camphor-top', (270, 120, 126, 68))
    save('safe-sample-actions', safe, ['camphor-top', 'careful-hand', 'waft-child'])
    safety('safe-distance', 'observe-child')
    for key, posture in [('q3-a', 'reach-child'), ('q3-b', 'lean-child'), ('q3-c', 'observe-child')]:
        safety(key, posture)

    # Two source crops make the real external petiole/stem join and internal veins visible.
    petioles = canvas(920, 230)
    paste(petioles, 'attached-broad-leaf-new', (8, 8, 444, 214), crop=(160, 265, 740, 655))
    paste(petioles, 'maple-blade', (468, 8, 444, 214), crop=(0, 148, 180, 285))
    ring(petioles, (120, 58, 380, 176), 6); ring(petioles, (540, 75, 830, 180), 6)
    save('petiole-connections', petioles, ['attached-broad-leaf-new', 'maple-blade'],
         geometry={'sourceCrops': [[160, 265, 740, 655], [0, 148, 180, 285]], 'meaning': 'external petioles; left upright stem separate'})
    veins = canvas(920, 230)
    paste(veins, 'attached-broad-leaf-new', (8, 8, 444, 214), crop=(560, 85, 1720, 805))
    paste(veins, 'maple-blade', (468, 8, 444, 214), crop=(85, 30, 350, 310))
    save('veins-in-two-blades', veins, ['attached-broad-leaf-new', 'maple-blade'],
         geometry={'sourceCrops': [[560, 85, 1720, 805], [85, 30, 350, 310]], 'meaning': 'veins stay inside both leaf blades'})

    opening = canvas()
    paste(opening, 'green-scallion', (15, 15, 570, 300), crop=(70, 0, 143, 95))
    save('scallion-open-tip', opening, ['green-scallion'], geometry={'sourceCrop': [70, 0, 143, 95]})
    for key, box in [('q2-a', (30, 138, 158, 206)), ('q2-b', (205, 100, 350, 185)),
                     ('q2-c', (475, 130, 584, 218))]:
        image = canvas(); paste(image, 'pale-camphor', (20, 30, 560, 270)); ring(image, box)
        save(key, image, ['pale-camphor'], geometry={'circle': box, 'meaning': 'petiole' if key.endswith('a') else 'internal vein' if key.endswith('b') else 'tip'})
    for key, original in [('q5-a', 'ginkgo-view-side'), ('q5-b', 'ginkgo-view-top')]:
        image = canvas(); paste(image, original, (15, 15, 570, 300)); save(key, image, [original])
    image = canvas(); paste(image, 'ginkgo-new-top', (15, 15, 570, 300), crop=(45, 530, 510, 755))
    save('q5-c', image, ['ginkgo-new-top'], geometry={'sourceCrop': [45, 530, 510, 755], 'meaning': 'petiole detail only'})
    recap = canvas(); paste(recap, 'camphor-top', (8, 12, 280, 145)); paste(recap, 'ginkgo-view-top', (305, 12, 280, 145))
    paste(recap, 'maize-top', (25, 190, 550, 100)); save('recap-leaves', recap, ['camphor-top', 'ginkgo-view-top', 'maize-top'])

    for key, source, crop in [
        ('petiole-broad-focus', 'attached-broad-leaf-new', (165, 335, 755, 565)),
        ('petiole-maple-focus', 'maple-blade', (0, 166, 175, 265)),
        ('vein-broad-focus', 'attached-broad-leaf-new', (820, 315, 1270, 555)),
        ('vein-maple-focus', 'maple-blade', (85, 135, 295, 260)),
    ]:
        original = Image.open(ASSETS / f'{source}.png').convert('RGBA')
        save(key, original.crop(crop), [source], geometry={'sourceCrop': crop,
             'meaning': 'focus only; all original pixels retained in the source PNG'})

    manifest = ROOT / 'asset-sources.json'
    data = json.loads(manifest.read_text())
    data['assets'] = [entry for entry in data['assets'] if entry['assetKey'] not in FIGURES] + list(FIGURES.values())
    data['geometrySourceSha256'] = sha256(Path(__file__).read_bytes()).hexdigest()
    manifest.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n')
    print('Leaf figures', len(FIGURES), 'formal originals preserved')


if __name__ == '__main__':
    main()
