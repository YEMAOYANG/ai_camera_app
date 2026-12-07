"""Source-only checks for registered covers and the orchard template's fruit.

The opt-in index's receipts object maps lesson image keys to {path, sha256}
pins of original atlas receipts or retained asset-origin.v1 direct masters.
Other visual roles still require image review.
"""
from collections import deque
from hashlib import sha256
from html.parser import HTMLParser
from io import BytesIO
import json
from pathlib import Path
import re
import subprocess

from PIL import Image, ImageOps

from courseware.tools import image_atlas


FILENAME = 'strict-illustration-sources.json'
SCHEMA = 'mira.courseware.strict-illustration-sources.v1'
ORCHARD_SLOTS = Path(__file__).with_name('strict_illustration_slots.cjs')


def _bytes(root, path, suffixes):
    if not isinstance(path, str):
        raise ValueError('expected a lesson-relative source path')
    parts = Path(path)
    if parts.is_absolute() or any(p.startswith('.') for p in parts.parts) or parts.suffix not in suffixes:
        raise ValueError(f'unsafe illustration source path: {path}')
    file = root
    for part in parts.parts:
        file /= part
        if file.is_symlink():
            raise ValueError(f'illustration source must not be a symlink: {path}')
    return file.read_bytes()


def _exact(raw, expected, label):
    if sha256(raw).hexdigest() != expected:
        raise ValueError(f'{label} SHA-256 changed')


def _read_pin(root, pin, suffixes, label):
    if not isinstance(pin, dict) or set(pin) != {'path', 'sha256'}:
        raise ValueError(f'expected a pinned {label}')
    raw = _bytes(root, pin['path'], suffixes)
    _exact(raw, pin['sha256'], label)
    return raw


class _Scripts(HTMLParser):
    def __init__(self):
        super().__init__()
        self.in_script = False
        self.scripts = []

    def handle_starttag(self, tag, attrs):
        if tag == 'script':
            if any(key == 'src' for key, _ in attrs):
                raise ValueError('external script cannot bind an illustration slot')
            self.in_script = True

    def handle_endtag(self, tag):
        if tag == 'script':
            self.in_script = False

    def handle_data(self, data):
        if self.in_script:
            self.scripts.append(data)


def _slots(root, scenes):
    for scene in scenes:
        if not isinstance(scene, dict) or scene.get('type') != 'interactive':
            continue
        page = scene.get('page', '')
        if not isinstance(page, str) or not re.fullmatch(r'[a-z0-9-]+', page):
            raise ValueError('cannot identify the interactive page for illustration checks')
        if 'startImage' in scene:
            yield (scene.get('key'), page, 'startImage', scene['startImage'])
        markup = _Scripts()
        markup.feed(_bytes(root, f'pages/{page}.html', {'.html'}).decode('utf-8'))
        js = _bytes(root, f'pages/{page}.js', {'.js'}).decode('utf-8')
        parsed = subprocess.run(
            ['node', str(ORCHARD_SLOTS)], input='\n'.join([*markup.scripts, js]),
            text=True, capture_output=True, timeout=10, check=False,
        )
        if parsed.returncode != 0:
            reason = next((line for line in parsed.stderr.splitlines() if line.startswith('Error: ')),
                          'Orchard renderer binding could not be checked')
            raise ValueError(f'{page}: {reason.removeprefix("Error: ")}')
        for key in json.loads(parsed.stdout):
            yield (scene.get('key'), page, 'orchardCatch.art.icons.fruit', key)


def _atlas(root, receipt, key, spec, raw):
    entries = [entry for entry in receipt['assets'] if entry['assetKey'] == key]
    if len(entries) != 1:
        raise ValueError('missing or ambiguous atlas asset')
    asset = entries[0]
    if asset['path'] != spec['file'] or asset['source'] not in image_atlas.ALLOWED_SOURCES:
        raise ValueError('atlas entry does not bind this registered built-in ImageGen output')
    _exact(raw, asset['sha256'], 'atlas output')
    prompt = asset['prompt']
    if not isinstance(prompt, str) or not prompt.strip():
        raise ValueError('atlas prompt missing')
    _exact(prompt.encode(), asset['promptSha256'], 'atlas prompt')
    master_path = asset['generatedSource']
    if not isinstance(master_path, str) or not master_path.startswith('art-source/'):
        raise ValueError('atlas master must be retained under art-source')
    master = _bytes(root, master_path, {'.png', '.jpg', '.jpeg', '.webp'})
    _exact(master, asset['generatedSourceSha256'], 'atlas master')
    with Image.open(BytesIO(master)) as sheet, Image.open(BytesIO(raw)) as output:
        box = asset['sourceCrop']
        if not isinstance(box, list) or len(box) != 4 or any(type(x) is not int for x in box):
            raise ValueError('atlas crop must have four integer coordinates')
        x1, y1, x2, y2 = box
        if (list(sheet.size) != receipt['sheetPixels'] or not (0 <= x1 < x2 <= sheet.width)
                or not (0 <= y1 < y2 <= sheet.height)
                or list(output.size) != [asset['width'], asset['height']]):
            raise ValueError('atlas crop does not match the original sheet')
        crop = sheet.convert('RGBA').crop(box)
        crop.thumbnail((max(output.size),) * 2, Image.Resampling.LANCZOS)
        if crop.size != output.size or crop.tobytes() != output.convert('RGBA').tobytes():
            raise ValueError('registered pixels do not match the atlas crop')


def _origin(receipt, spec, raw):
    # Older unmodified masters can be reused with their original hashed receipt.
    direct = [entry for entry in receipt['originals'].values() if entry.get('file') == spec['file']]
    if (len(direct) != 1 or direct[0].get('generator') not in image_atlas.ALLOWED_SOURCES
            or not isinstance(direct[0].get('prompt'), str) or not direct[0]['prompt'].strip()):
        raise ValueError('missing original built-in ImageGen output and prompt')
    _exact(raw, direct[0]['sha256'], 'original ImageGen output')


def _one(rows, label):
    if len(rows) != 1:
        raise ValueError(f'missing or ambiguous {label}')
    return rows[0]


def _derivative(root, claim, raw):
    expected = {'receipt', 'promptPlan', 'master', 'renderer', 'originId', 'outputSha256',
                'mode', 'crop', 'resize'}
    if not isinstance(claim, dict) or set(claim) - {'intent'} != expected:
        raise ValueError('invalid retained image derivative binding')
    output_sha = claim['outputSha256']
    _exact(raw, output_sha, 'registered derivative')
    master = _read_pin(root, claim['master'], {'.png', '.jpg', '.jpeg', '.webp'}, 'ImageGen master')
    master_sha = claim['master']['sha256']
    receipt = json.loads(_read_pin(root, claim['receipt'], {'.json'}, 'original generation receipt'))
    prompt_plan = json.loads(_read_pin(root, claim['promptPlan'], {'.json'}, 'original prompt plan'))
    _read_pin(root, claim['renderer'], {'.py', '.mjs', '.js', '.ts', '.json'}, 'recorded transform source')
    origin = claim['originId']

    if receipt.get('schemaVersion') == 'mira.courseware.imagegen-receipts.v1':
        if receipt['plan']['sha256'] != claim['promptPlan']['sha256']:
            raise ValueError('original board prompt plan changed')
        board = _one([r for r in receipt['boards'] if r['id'] == origin], 'original board')
        prompt = _one([r for r in prompt_plan['boards'] if r['id'] == origin], 'original board prompt')['prompt']
        if (board['mode'] != 'built-in imagegen'
                or board['preservedOriginal']['sha256'] != master_sha
                or board['provider']['sha256'] != master_sha
                or not any(r['sha256'] == claim['renderer']['sha256'] for r in receipt['sourceRenderers'])
                or not any(r['sha256'] == output_sha for r in receipt['assets'].values())):
            raise ValueError('original board, renderer or cutout identity changed')
    elif receipt.get('status') == 'two_built_in_returns_original_bytes_retained':
        record = _one([r for r in receipt['results'] if r['id'] == origin and r['sha256'] == master_sha],
                      'original built-in output')
        intent = json.loads(_read_pin(root, claim['intent'], {'.json'}, 'original generation intent'))
        row = _one([r for r in prompt_plan['rows'] if r['id'] == origin], 'original prompt')
        prompt = row['body']['prompt']
        provider_path = Path(record['providerPath'])
        if (not provider_path.is_absolute()
                or provider_path.parent.parent.name != 'generated_images'
                or provider_path.parent.parent.parent.name != '.codex'
                or Path(record['intent']).name != Path(claim['intent']['path']).name
                or Path(intent['exactPlanPath']).name != Path(claim['promptPlan']['path']).name
                or intent['tool'] != 'image_gen.imagegen' or intent['id'] != origin
                or intent['promptSha256'] != row['promptSha256']):
            raise ValueError('original built-in generation intent changed')
        _exact(prompt.encode(), row['promptSha256'], 'original sent prompt')
    elif 'promptSetSha256' in receipt:
        board = _one([r for r in receipt['boards'] if r['id'] == origin], 'original built-in board')
        emitted = _one([r for r in board['outputs'] if r['sha256'] == output_sha], 'registered board output')
        prompt = _one([r for r in prompt_plan['boards'] if r['id'] == origin], 'original board prompt')['prompt']
        if (receipt['promptSetSha256'] != claim['promptPlan']['sha256']
                or board['provider'] != 'Codex built-in ImageGen'
                or board['originalSha256'] != master_sha or board['prompt'] != prompt
                or claim['renderer']['sha256'] != claim['receipt']['sha256']
                or emitted.get('transform') != 'center aspect crop and area-preserving resample to 1280x720'
                or claim['mode'] != 'RGB' or claim['resize'] != 'fit-lanczos' or claim['crop'] is not None):
            raise ValueError('recorded board output, prompt or center-fit transform changed')
    else:
        record = receipt['reused'][origin]
        source_key = Path(record['source']['path']).stem
        original = prompt_plan['assets'][source_key]
        prompt = original['prompt']
        if (record['kind'] != 'codex-builtin-imagegen' or original['kind'] != 'codex-builtin-imagegen'
                or record['sourceCatalog']['sha256'] != claim['promptPlan']['sha256']
                or record['source']['sha256'] != output_sha or original['sha256'] != output_sha
                or record['originalImageGenOutputSha256'] != master_sha or original['sourceSha256'] != master_sha
                or record['originalPrompt'] != prompt
                or original['derivative'].get('mode') != claim['mode']
                or not original['derivative'].get('method', '').startswith('Pillow LANCZOS 全画幅')
                or claim['resize'] != 'lanczos' or claim['crop'] is not None):
            raise ValueError('registered full-frame ImageGen source, prompt or transform changed')
    if not isinstance(prompt, str) or not prompt.strip():
        raise ValueError('original generation prompt missing')

    with Image.open(BytesIO(master)) as source, Image.open(BytesIO(raw)) as output:
        mode, crop, resize = claim['mode'], claim['crop'], claim['resize']
        if mode not in ('RGB', 'RGBA') or output.mode != mode or resize not in ('none', 'lanczos', 'fit-lanczos'):
            raise ValueError('unsupported fixed image transform')
        pixels = source.convert(mode)
        if crop is not None:
            if (not isinstance(crop, list) or len(crop) != 4 or any(type(n) is not int for n in crop)
                    or not (0 <= crop[0] < crop[2] <= source.width and 0 <= crop[1] < crop[3] <= source.height)):
                raise ValueError('invalid fixed derivative crop')
            pixels = pixels.crop(crop)
        if resize == 'lanczos':
            pixels = pixels.resize(output.size, Image.Resampling.LANCZOS)
        elif resize == 'fit-lanczos':
            pixels = ImageOps.fit(pixels, output.size, Image.Resampling.LANCZOS)
        if ('promptSetSha256' in receipt and output.size != (1280, 720)
                or pixels.size != output.size or pixels.tobytes() != output.tobytes()):
            raise ValueError('registered derivative pixels do not match the frozen transform')


def _dimensions(value, count):
    if (not isinstance(value, list) or len(value) != count
            or any(type(n) is not int or not 0 <= n <= 4096 for n in value)):
        raise ValueError('invalid fixed crop or composition geometry')
    return value


def _clear_white_border(image):
    pixels = image.load()
    w, h = image.size
    edge = deque([(x, y) for x in range(w) for y in (0, h - 1)]
                 + [(x, y) for y in range(h) for x in (0, w - 1)])
    seen = set()
    while edge:
        x, y = edge.popleft()
        if (x, y) in seen or not (0 <= x < w and 0 <= y < h):
            continue
        seen.add((x, y))
        rgba = pixels[x, y]
        low, high = min(rgba[:3]), max(rgba[:3])
        if low >= 226 and high - low <= 28:
            pixels[x, y] = (0, 0, 0, 0)
            edge.extend(((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)))


def _legacy_crop(root, key, claim):
    required = {'receipt', 'promptPlan', 'master', 'intent', 'result', 'renderer', 'originId',
                'output', 'crop', 'thumbnailMax', 'clearNearWhiteFromBorder'}
    if not isinstance(claim, dict) or set(claim) != required:
        raise ValueError('invalid retained ImageGen crop binding')
    records = {name: json.loads(_read_pin(root, claim[name], {'.json'}, name))
               for name in ('receipt', 'promptPlan', 'intent', 'result')}
    _read_pin(root, claim['renderer'], {'.py', '.mjs', '.js'}, 'recorded crop renderer')
    master = _read_pin(root, claim['master'], {'.png'}, 'original ImageGen master')
    raw = _read_pin(root, claim['output'], {'.png'}, 'original crop output')
    origin = claim['originId']
    result, intent = records['result'], records['intent']
    board = _one([row for row in records['promptPlan']['boards'] if row['key'] == origin], 'original prompt board')
    prompt = board['prompt']
    source = Path(result['source'])
    if (result['provider'] != 'built-in ImageGen' or result['status'] != 'returned_preserved'
            or result['board'] != origin or intent['board'] != origin or intent['firstOnly'] is not True
            or result['sha256'] != claim['master']['sha256']
            or not source.is_absolute() or source.parent.parent.name != 'generated_images'
            or source.parent.parent.parent.name != '.codex'
            or intent['roleIds'] != board['roles'] or key not in board['roles']
            or not isinstance(prompt, str) or not prompt.strip()
            or not re.fullmatch(r'[a-f0-9]{64}', intent['bodySha256'])):
        raise ValueError('retained ImageGen result or intent changed')
    _exact(prompt.encode(), intent['rawPromptSha256'], 'original crop board prompt')
    row = records['receipt']['crops'][key]
    crop = _dimensions(claim['crop'], 4)
    maximum = _dimensions(claim['thumbnailMax'], 2)
    clear = claim['clearNearWhiteFromBorder']
    if (row['original']['sha256'] != result['sha256'] or row['crop'] != crop
            or row['asset']['sha256'] != claim['output']['sha256']
            or type(clear) is not bool or row['alpha'] is not clear or not all(maximum)):
        raise ValueError('retained crop geometry or output identity changed')
    with Image.open(BytesIO(master)) as original, Image.open(BytesIO(raw)) as output:
        x1, y1, x2, y2 = crop
        if (list(original.size) != result['dimensions'] or not 0 <= x1 < x2 <= original.width
                or not 0 <= y1 < y2 <= original.height):
            raise ValueError('invalid retained crop within original ImageGen master')
        computed = original.convert('RGBA').crop(crop)
        computed.thumbnail(maximum, Image.Resampling.BICUBIC)
        if clear:
            _clear_white_border(computed)
        if output.mode != 'RGBA' or computed.size != output.size or computed.tobytes() != output.tobytes():
            raise ValueError('retained ImageGen crop pixels changed')
    return computed


def _legacy_composite(root, index, key, spec, raw):
    claim = index['composites'][key]
    if set(claim) != {'receipt', 'renderer', 'background', 'sprite', 'backgroundFit', 'spriteContain', 'spriteCenter'}:
        raise ValueError('invalid two-source ImageGen composition binding')
    receipt = json.loads(_read_pin(root, claim['receipt'], {'.json'}, 'retained composition receipt'))
    _read_pin(root, claim['renderer'], {'.py', '.mjs', '.js'}, 'recorded composition renderer')
    listed = _one([row for row in receipt['composed']
                   if Path(row['path']).name == Path(spec['file']).name], 'original composition output')
    _exact(raw, listed['sha256'], 'original composition output')
    names = [claim['background'], claim['sprite']]
    if len(set(names)) != 2:
        raise ValueError('expected two distinct composition inputs')
    inputs = [index['legacyCrops'][name] for name in names]
    if (any(item['receipt']['sha256'] != receipt['crops']['sha256'] for item in inputs)
            or inputs[0]['master']['sha256'] == inputs[1]['master']['sha256']
            or inputs[0]['clearNearWhiteFromBorder'] is not False
            or inputs[1]['clearNearWhiteFromBorder'] is not True):
        raise ValueError('composition does not reference both retained crop sources')
    background, sprite = [_legacy_crop(root, name, item) for name, item in zip(names, inputs)]
    fit = _dimensions(claim['backgroundFit'], 2)
    contain = _dimensions(claim['spriteContain'], 2)
    center = _dimensions(claim['spriteCenter'], 2)
    if not all(fit) or not all(contain):
        raise ValueError('composition fit and contain must be positive')
    computed = ImageOps.fit(background, fit, Image.Resampling.BICUBIC)
    sprite = ImageOps.contain(sprite, contain, Image.Resampling.BICUBIC)
    x, y = (center[0] - sprite.width // 2, center[1] - sprite.height // 2)
    if not (0 <= x <= computed.width - sprite.width and 0 <= y <= computed.height - sprite.height):
        raise ValueError('composition sprite is outside the retained cover')
    computed.alpha_composite(sprite, (x, y))
    with Image.open(BytesIO(raw)) as output:
        if output.mode != 'RGBA' or computed.size != output.size or computed.tobytes() != output.tobytes():
            raise ValueError('registered composition pixels changed')


def check_registered_illustrations(root, lesson):
    index = None
    for scene, page, role, key in _slots(root, lesson['scenes']):
        try:
            if index is None:
                index = json.loads(_bytes(root, FILENAME, {'.json'}))
                if (set(index) - {'schemaVersion', 'receipts', 'diagrams', 'derivatives', 'legacyCrops', 'composites'}
                        or index['schemaVersion'] != SCHEMA):
                    raise ValueError('invalid strict illustration sources')
            spec = lesson['images'][key]
            if not isinstance(spec, dict) or not str(spec.get('file', '')).startswith('assets/'):
                raise ValueError('the illustration slot has no registered PNG')
            raw = _bytes(root, spec['file'], {'.png'})
            diagrams = index.get('diagrams', {})
            if role == 'startImage' and scene in diagrams:
                diagram = diagrams[scene]
                if (set(diagram) != {'kind', 'image', 'sha256', 'renderer'}
                        or diagram['kind'] != 'exact-diagram' or diagram['image'] != key):
                    raise ValueError('diagram declaration does not bind the actual scene and image key')
                _exact(raw, diagram['sha256'], 'diagram PNG')
                _read_pin(root, diagram['renderer'], {'.py', '.js', '.mjs', '.ts'}, 'diagram renderer')
                continue
            if key in index.get('derivatives', {}):
                _derivative(root, index['derivatives'][key], raw)
                continue
            if key in index.get('composites', {}):
                _legacy_composite(root, index, key, spec, raw)
                continue
            if key in index.get('legacyCrops', {}):
                claim = index['legacyCrops'][key]
                if claim['output']['path'] != spec['file']:
                    raise ValueError('retained crop does not bind this registered output path')
                _legacy_crop(root, key, claim)
                continue
            pin = index.get('receipts', {})[key]
            receipt_raw = _read_pin(root, pin, {'.json'}, 'illustration receipt')
            receipt = json.loads(receipt_raw)
            if receipt.get('schemaVersion') == 'mira.courseware.image-atlas-receipt.v1':
                _atlas(root, receipt, key, spec, raw)
            elif receipt.get('schemaVersion') == 'mira.courseware.asset-origin.v1':
                _origin(receipt, spec, raw)
            else:
                raise ValueError('expected an original built-in ImageGen receipt for this illustration')
        except (OSError, ValueError, KeyError, TypeError, AttributeError) as exc:
            raise ValueError(f'{page} {role} ({key}): {exc}') from exc
