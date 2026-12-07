"""Fixed-layout explanation slides for the classroom player."""
import hashlib
import html
import json
import math
import re
import unicodedata


class LayoutError(ValueError):
    pass


BACKGROUND = {'type': 'solid', 'color': '#FFF6E5'}
THEME = {
    'shadow': {'h': 0, 'v': 0, 'blur': 10, 'color': '#000000'},
    'outline': {'color': '#d14424', 'style': 'solid', 'width': 2},
    'fontName': 'Microsoft YaHei', 'fontColor': '#333333',
    'themeColors': ['#5b9bd5', '#ed7d31', '#a5a5a5', '#ffc000', '#4472c4'],
    'backgroundColor': '#ffffff',
}
SIZES = (140, 120, 100, 88, 72, 60, 52, 44, 40, 36, 32, 28, 26, 24, 22, 20, 18)
INK = '#6B4423'
ORANGE = '#E76F51'


def text_box(element):
    content = element.get('content', '')
    sizes = [float(x) for x in re.findall(r'font-size\s*:\s*([\d.]+)px', content, re.I)]
    size = max(sizes, default=16)
    paragraphs = re.split(r'</p\s*>|<br\s*/?>', content, flags=re.I)
    lines = 0
    width = max(float(element.get('width', 0)) - 20, 1)
    for part in paragraphs:
        text = html.unescape(re.sub(r'<[^>]*>', '', part))
        if text.strip():
            units = sum(1 if ord(ch) > 127 else 0.55 for ch in text)
            lines += max(1, math.ceil(units * size / width))
    height = 20 + max(lines, 1) * size * 1.5 + max(0, lines - 1) * 5
    left, top = float(element.get('left', 0)), float(element.get('top', 0))
    return left, top, left + float(element.get('width', 0)), top + height


def _string(data, key, limit=60):
    value = data.get(key)
    if not isinstance(value, str) or not value.strip() or len(value) > limit:
        raise LayoutError('bad_data', key)
    return value


def _list(data, key, minimum, maximum):
    value = data.get(key)
    if not isinstance(value, list) or not minimum <= len(value) <= maximum:
        raise LayoutError('bad_data', key)
    for item in value:
        _string({'item': item}, 'item')
    return value


class _Slide:
    def __init__(self, image_urls, aspects):
        self.elements = []
        self.names = {}
        self.image_urls = image_urls
        self.aspects = aspects

    def text(self, name, value, box, maximum, align='center', color=INK, *, exact=False):
        left, top, width, height = box
        element = {'id': 'text_' + name, 'type': 'text', 'left': left, 'top': top,
                   'width': width, 'height': height, 'rotate': 0, 'content': '',
                   'defaultColor': color, 'defaultFontName': 'Microsoft YaHei'}
        for size in (maximum,) if exact else SIZES:
            if size > maximum:
                continue
            element['content'] = '<p style="font-size:%dpx; text-align:%s; color:%s;"><strong>%s</strong></p>' % (
                size, align, color, html.escape(value))
            if text_box(element)[3] <= top + height:
                self.elements.append(element)
                self.names[name] = element['id']
                return
        raise LayoutError('text_too_long', name)

    def shape(self, name, box, fill='#FFE3B3', path='M 0 0 L 1 0 L 1 1 L 0 1 Z'):
        left, top, width, height = box
        self.elements.append({'id': 'shape_' + name, 'type': 'shape', 'left': left,
                              'top': top, 'width': width, 'height': height, 'rotate': 0,
                              'fill': fill, 'path': path, 'viewBox': [1, 1], 'fixedRatio': False})

    def image(self, name, key, box):
        if key not in self.image_urls:
            raise LayoutError('image_missing', key)
        url = self.image_urls[key]
        aspect = self.aspects.get(key, 16 / 9)
        if not isinstance(url, str) or not url.strip() or isinstance(aspect, bool) or not isinstance(aspect, (int, float)) or not math.isfinite(aspect) or aspect <= 0:
            raise LayoutError('bad_data', name)
        left, top, width, height = box
        w = min(width, height * aspect)
        h = w / aspect
        element = {'id': 'image_' + name, 'type': 'image', 'src': url,
                   'left': left + (width - w) / 2, 'top': top + (height - h) / 2,
                   'width': w, 'height': h, 'rotate': 0, 'fixedRatio': True}
        self.elements.append(element)
        self.names[name] = element['id']

    def title(self, data):
        self.text('title', _string(data, 'title'), (60, 22, 880, 74), 40, color=ORANGE)


def _title_picture(s, data):
    s.title(data)
    s.image('picture', _string(data, 'picture'), (120, 108, 760, 332))
    if 'caption' in data:
        s.text('caption', _string(data, 'caption'), (60, 452, 880, 70), 28)


def _picture_points(s, data):
    s.title(data)
    s.image('picture', _string(data, 'picture'), (50, 112, 420, 300))
    points = _list(data, 'points', 1, 4)
    height = min(110, (408 - 14 * (len(points) - 1)) / len(points))
    for i, point in enumerate(points):
        top = 112 + i * (height + 14)
        name = 'point-%d' % (i + 1)
        s.shape('card-%d' % (i + 1), (500, top, 450, height))
        s.text(name, point, (512, top + 12, 426, height - 24), 28, 'left')


def _two_columns(s, data):
    s.title(data)
    has_detail = 'right_picture_detail' in data
    if has_detail and 'right_picture' not in data:
        raise LayoutError('bad_data', 'right_picture')
    columns = (('left', 50, 300), ('right', 365, 585)) if has_detail else (
        ('left', 50, 430), ('right', 520, 430))
    for name, left, width in columns:
        column = data.get(name)
        if not isinstance(column, dict):
            raise LayoutError('bad_data', name)
        heading = _string(column, 'heading')
        body = _string(column, 'body')
        s.shape(name + '-card', (left, 112, width, 418))
        inset, inner_width = left + 12, width - 24
        s.text(name + '-heading', heading, (inset, 124, inner_width, 54), 32)
        top = 190
        key = name + '_picture'
        if name == 'right' and has_detail:
            s.image('right-picture', _string(data, key), (inset, 181, inner_width, 140))
            s.image('right-picture-detail', _string(data, 'right_picture_detail'), (inset, 329, inner_width, 140))
            top = 470
        elif key in data:
            s.image(name + '-picture', _string(data, key), (inset, top, inner_width, 200))
            top = 402
        s.text(name + '-body', body, (inset, top, inner_width, 518 - top), 26, 'left')


def _big_word(s, data):
    if 'title' in data:
        s.title(data)
    word = _string(data, 'word', 6)
    if 'pinyin' in data:
        s.text('pinyin', _string(data, 'pinyin'), (50, 120, 430, 74), 36)
        word_top = 204
    else:
        word_top = 120
    s.text('word', word, (50, word_top, 430, 380 - word_top), 140, color=ORANGE)
    if 'picture' in data:
        s.image('picture', _string(data, 'picture'), (520, 110, 430, 290))
    s.text('hint', _string(data, 'hint'), (60, 420, 880, 100), 30)


def _steps(s, data):
    s.title(data)
    steps = _list(data, 'steps', 2, 5)
    width = (900 - 14 * (len(steps) - 1)) / len(steps)
    for i, step in enumerate(steps):
        left = 50 + i * (width + 14)
        s.shape('card-%d' % (i + 1), (left, 130, width, 340))
        s.shape('badge-%d' % (i + 1), (left + (width - 80) / 2, 150, 80, 80), '#F6A935',
                'M 0.5 0 A 0.5 0.5 0 1 1 0.5 1 A 0.5 0.5 0 1 1 0.5 0 Z')
        s.text('number-%d' % (i + 1), str(i + 1), (left + (width - 80) / 2, 150, 80, 80), 40)
        s.text('step-%d' % (i + 1), step, (left + 12, 245, width - 24, 213), 26)


def _summary(s, data):
    s.title(data)
    items = _list(data, 'items', 2, 5)
    height = min(90, (418 - 14 * (len(items) - 1)) / len(items))
    for i, item in enumerate(items):
        top = 112 + i * (height + 14)
        s.shape('card-%d' % (i + 1), (50, top, 900, height))
        s.text('tick-%d' % (i + 1), '✓', (62, top + 6, 56, height - 12), 28, color=ORANGE)
        s.text('item-%d' % (i + 1), item, (130, top + 6, 808, height - 12), 28, 'left')


TEMPLATES = {'title-picture': _title_picture, 'picture-points': _picture_points,
             'two-columns': _two_columns, 'big-word': _big_word, 'steps': _steps,
             'summary': _summary}


def template_names():
    return list(TEMPLATES)


def _presentation(slide, value):
    """Position named teaching objects and add separately targetable plain text."""
    if not isinstance(value, dict) or not value or set(value) - {'pictures', 'text', 'extraText'}:
        raise LayoutError('bad_presentation', 'pictures, text, extraText')
    elements = {element['id']: element for element in slide.elements}

    def box(value):
        if (not isinstance(value, list) or len(value) != 4
                or any(type(n) not in (int, float) or not math.isfinite(n) for n in value)):
            raise LayoutError('bad_presentation', 'box')
        left, top, width, height = value
        if left < 0 or top < 0 or width <= 0 or height <= 0 or left + width > 1000 or top + height > 562.5:
            raise LayoutError('bad_presentation', 'box outside canvas')
        return left, top, width, height

    for group, kind in (('pictures', 'image'), ('text', 'text')):
        if group not in value:
            continue
        specs = value[group]
        if not isinstance(specs, dict) or not specs or len(specs) > len(slide.names):
            raise LayoutError('bad_presentation', group)
        for name, spec in specs.items():
            element = elements.get(slide.names.get(name))
            fields = {'box'} if kind == 'image' else {'box', 'fontSize'}
            if element is None or element['type'] != kind or not isinstance(spec, dict) or set(spec) != fields:
                raise LayoutError('bad_presentation', str(name))
            left, top, width, height = box(spec['box'])
            if kind == 'image':
                aspect = element['width'] / element['height']
                fitted_width = min(width, height * aspect)
                fitted_height = fitted_width / aspect
                element.update(left=left + (width - fitted_width) / 2,
                               top=top + (height - fitted_height) / 2,
                               width=fitted_width, height=fitted_height)
            else:
                size = spec['fontSize']
                if type(size) is not int or not 18 <= size <= 140:
                    raise LayoutError('bad_presentation', 'fontSize')
                element.update(left=left, top=top, width=width, height=height)
                element['content'] = re.sub(r'font-size:\d+px', 'font-size:%dpx' % size, element['content'])
                if text_box(element)[3] > top + height:
                    raise LayoutError('text_too_long', name)
                # A point remains the same independent spotlight target. Its
                # existing background follows the box, rather than covering a
                # different object at the old template position.
                match = re.fullmatch(r'(?:point|step|item)-(\d+)', name)
                card = elements.get('shape_card-' + match.group(1)) if match else None
                if card is not None:
                    card.update(left=left, top=top, width=width, height=height)

    if 'extraText' in value:
        specs = value['extraText']
        if not isinstance(specs, list) or not 1 <= len(specs) <= 12:
            raise LayoutError('bad_presentation', 'extraText')
        for spec in specs:
            if not isinstance(spec, dict) or set(spec) != {'name', 'text', 'box', 'fontSize'}:
                raise LayoutError('bad_presentation', 'extraText entry')
            name, text, size = spec['name'], spec['text'], spec['fontSize']
            if (not isinstance(name, str) or re.fullmatch(r'[a-z][a-z0-9-]{0,47}', name) is None
                    or name in slide.names or 'text_' + name in elements):
                raise LayoutError('bad_presentation', 'extraText name')
            if (not isinstance(text, str) or not 1 <= len(text) <= 60 or not text.strip()
                    or text != ' '.join(text.split()) or unicodedata.normalize('NFC', text) != text
                    or any(unicodedata.category(char).startswith('C') for char in text)):
                raise LayoutError('bad_presentation', 'extraText plain text')
            if type(size) is not int or not 18 <= size <= 140:
                raise LayoutError('bad_presentation', 'fontSize')
            slide.text(name, text, box(spec['box']), size, exact=True)

    objects = [element for element in slide.elements if element['type'] in ('text', 'image')]
    for index, first in enumerate(objects):
        a = (first['left'], first['top'], first['left'] + first['width'], first['top'] + first['height'])
        for second in objects[index + 1:]:
            b = (second['left'], second['top'], second['left'] + second['width'], second['top'] + second['height'])
            if min(a[2], b[2]) > max(a[0], b[0]) and min(a[3], b[3]) > max(a[1], b[1]):
                raise LayoutError('presentation_overlap', first['id'] + ', ' + second['id'])
    # The renderer paints elements in list order. A card below its own text
    # is intentional; a later opaque card over a moved picture is not.
    for index, first in enumerate(slide.elements):
        if first['type'] not in ('text', 'image'):
            continue
        a = (first['left'], first['top'], first['left'] + first['width'], first['top'] + first['height'])
        for later in slide.elements[index + 1:]:
            if later['type'] != 'shape':
                continue
            b = (later['left'], later['top'], later['left'] + later['width'], later['top'] + later['height'])
            if min(a[2], b[2]) > max(a[0], b[0]) and min(a[3], b[3]) > max(a[1], b[1]):
                raise LayoutError('presentation_overlap', first['id'] + ', ' + later['id'])


def render(template, data, *, image_urls, aspects=None):
    if not isinstance(template, str) or template not in TEMPLATES:
        raise LayoutError('unknown_template', str(template))
    if not isinstance(data, dict) or not isinstance(image_urls, dict) or (aspects is not None and not isinstance(aspects, dict)):
        raise LayoutError('bad_data', 'data, image_urls or aspects')
    slide = _Slide(image_urls, aspects if aspects is not None else {})
    TEMPLATES[template](slide, data)
    if 'presentation' in data:
        _presentation(slide, data['presentation'])
    return {'elements': slide.elements, 'names': slide.names, 'background': dict(BACKGROUND)}


def canvas(elements, background=None):
    encoded = json.dumps(elements, ensure_ascii=False, sort_keys=True, separators=(',', ':'))
    return {'id': hashlib.sha256(encoded.encode('utf-8')).hexdigest(),
            'theme': json.loads(json.dumps(THEME)), 'elements': elements,
            'background': dict(BACKGROUND) if background is None else background,
            'viewportSize': 1000, 'viewportRatio': 0.5625}
