"""Reflow this lesson's registered illustration pixels for its picture area."""
from hashlib import sha256
from pathlib import Path

from PIL import Image

BACKGROUND = '#FFF8E8'
# Integer source boxes, then destination boxes. No new objects or outcomes.
PANELS = {
    'paper-intro-wide': [
        ('paper-workshop-cover', (5, 54, 219, 252), (10, 120, 180, 280)),
        ('four-paper-samples', (8, 102, 104, 311), (215, 20, 385, 420)),
        ('four-paper-samples', (108, 102, 203, 311), (410, 20, 580, 420)),
        ('four-paper-samples', (207, 102, 302, 311), (605, 20, 775, 420)),
        ('four-paper-samples', (305, 102, 389, 311), (800, 20, 970, 420)),
    ],
    'paper-methods-wide': [
        ('paper-fiber-methods', (12, 9, 168, 158), (15, 10, 355, 210)),
        ('paper-fiber-methods', (180, 18, 390, 163), (15, 230, 355, 430)),
        ('paper-fiber-methods', (17, 155, 390, 387), (385, 10, 985, 430)),
    ],
    'paper-water-wide': [
        ('water-comparison-identified', (75, 180, 690, 510), (0, 110, 1000, 440)),
        ('water-comparison-identified', (232, 18, 286, 72), (250, 5, 350, 105)),
        ('water-comparison-identified', (500, 18, 554, 72), (690, 5, 790, 105)),
    ],
}

DETAILS = {**{f'paper-top-{paper}': (40, 40, 370, 280) for paper in ('kraft', 'news', 'print')},
           **{f'paper-side-{paper}': (35, 0, 385, 280) for paper in ('kraft', 'news', 'print')},
           'paper-scraps': (12, 85, 475, 419), 'paper-pulp': (25, 28, 459, 448),
           'paper-on-mesh': (26, 48, 457, 458), 'paper-dry': (16, 49, 465, 455)}


def render_panel(assets, key):
    canvas = Image.new('RGB', (1000, 440), BACKGROUND)
    provenance = []
    for source, bbox, destination in PANELS[key]:
        path = Path(assets) / (source + '.png')
        raw = path.read_bytes()
        with Image.open(path) as original:
            crop = original.convert('RGB').crop(bbox)
        left, top, right, bottom = destination
        # The water record is an equal affine reflow of both columns; distance
        # comparisons and the shared waterline are preserved, with no values.
        if key == 'paper-water-wide':
            shown = crop.resize((right - left, bottom - top), Image.Resampling.LANCZOS)
        else:
            shown = crop.copy()
            shown.thumbnail((right - left, bottom - top), Image.Resampling.LANCZOS)
        x, y = left + (right - left - shown.width) // 2, top + (bottom - top - shown.height) // 2
        canvas.paste(shown, (x, y))
        provenance.append({'source': source, 'sourceSha256': sha256(raw).hexdigest(),
                           'crop': list(bbox), 'placed': [x, y, shown.width, shown.height]})
    return canvas, provenance


def write_panels(assets):
    result = {}
    for key in PANELS:
        image, records = render_panel(assets, key)
        target = Path(assets) / (key + '.png')
        image.save(target)
        result[key] = {'file': 'assets/' + target.name, 'sha256': sha256(target.read_bytes()).hexdigest(),
                       'kind': 'original-illustration-crop-reflow', 'source': 'diagrams/focus_layout.py',
                       'sourceSha256': sha256(Path(__file__).read_bytes()).hexdigest(),
                       'sourceCrops': records, 'newGenerationRequests': 0}
    for source, bbox in DETAILS.items():
        original = Path(assets) / (source + '.png')
        target = Path(assets) / (source + '-detail.png')
        with Image.open(original) as image:
            image.crop(bbox).save(target)
        result[source + '-detail'] = {'file': 'assets/' + target.name,
            'sha256': sha256(target.read_bytes()).hexdigest(), 'kind': 'original-illustration-pixel-crop',
            'source': 'diagrams/focus_layout.py', 'sourceSha256': sha256(Path(__file__).read_bytes()).hexdigest(),
            'sourceCrops': [{'source': source, 'sourceSha256': sha256(original.read_bytes()).hexdigest(),
                             'crop': list(bbox)}], 'newGenerationRequests': 0}
    return result
