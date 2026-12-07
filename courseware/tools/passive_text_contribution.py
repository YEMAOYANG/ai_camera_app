"""Independently replay the optional passive slide-text pixel witness."""
import hashlib
import html
from io import BytesIO
import math
from pathlib import Path
import re
import unicodedata

from PIL import Image

from courseware.tools.verify_runtime_excerpt import _result_color_feature, _result_pixel_box


SCHEMA = 'mira.courseware.passive-text-contribution.v1'


def _check(holds, detail):
    if not holds:
        raise ValueError('passive_text_contribution: ' + detail)


def _sha(raw):
    return hashlib.sha256(raw).hexdigest()


def _png(ref, root, roi):
    _check(isinstance(ref, dict) and set(ref) == {'path', 'sha256'}, 'screenshot reference changed')
    file = Path(ref['path'])
    _check(file.parent.resolve() == root and not file.is_symlink() and file.is_file(), 'screenshot path changed')
    raw = file.read_bytes()
    _check(_sha(raw) == ref['sha256'], 'screenshot SHA changed')
    with Image.open(BytesIO(raw)) as png:
        _check(png.format == 'PNG' and png.size == (640, 360), 'screenshot size or format changed')
        return png.convert('RGBA').crop(roi)


def _nine_points(box):
    left, top, width, height = (box[key] for key in ('left', 'top', 'width', 'height'))
    inset_x, inset_y = min(1, width / 4), min(1, height / 4)
    fractions = [(left + x * width, top + y * height)
                 for x, y in ((.5, .5), (.25, .25), (.75, .25), (.25, .75), (.75, .75))]
    return [dict(x=x, y=y) for x, y in [*fractions, (left + inset_x, top + height / 2),
            (left + width - inset_x, top + height / 2), (left + width / 2, top + inset_y),
            (left + width / 2, top + height - inset_y)]]


def verify_passive_text_observation(observation, scenes, brief, workspace):
    """Validate original, hidden and restored frame bytes before accepting an observation."""
    checks = observation.get('criticalVisualChecks', {})
    results = [row for row in checks.get('checks', []) if row.get('passed') is True
               and ('passiveTextContribution' in row or row.get('targetType') == 'text'
                    and row.get('geometry', {}).get('samplePointsHit') is False)]
    if not results:
        return
    root = Path(workspace).resolve(strict=True)
    scene_id = observation['sceneId']
    by_id = [scene for scene in scenes if scene['id'] == scene_id and scene['type'] == 'slide']
    _check(len(by_id) == 1, 'wrong authored scene')
    scene = by_id[0]
    capture = checks['textCapture']
    _check(len({row['id'] for row in results}) == len(results), 'duplicate proof')
    for result in results:
        proof = result.get('passiveTextContribution', {})
        _check(proof.get('schemaVersion') == SCHEMA, 'passive observation is missing its typed proof')
        declared = [row for row in brief['criticalVisualChecks'] if row.get('id') == result['id']]
        _check(len(declared) == 1, 'wrong declared check')
        check = declared[0]
        geometry = result['geometry']
        target_id = check['targetId']
        _check(result['phase'] == check['phase'] == 'slide-initial'
               and result['targetType'] == check['targetType'] == 'text'
               and proof['sceneId'] == check['sceneId'] == scene_id
               and proof['targetId'] == result['targetId'] == target_id
               and proof['originalLeafHit'] is geometry['samplePointsHit'] is False
               and proof['parentNinePointsHit'] is geometry['passiveTextParentNinePointsHit'] is True
               and proof['leafPointerEvents'] == 'none'
               and result['baselineSha256'] == check['baseline']['sha256']
               and proof['originalInlineStyle'] == proof['restoredInlineStyle']
               and proof['originalStyleAttributePresent'] is (proof['originalInlineStyle'] is not None),
               'typed observation, original hit, or style restoration changed')
        rows = [row for row in capture['regions'] if row['id'] == result['id']]
        _check(len(rows) == 1 and rows[0]['targetId'] == target_id, 'frame region is not uniquely bound')
        before, after = rows[0]['before'], rows[0]['after']
        _check(before['geometry'] == geometry and len(geometry['samplePoints']) == 9
               and before['endedEpochMs'] <= capture['captureStartedEpochMs']
               <= capture['captureFinishedEpochMs'] <= after['startedEpochMs'],
               'screenshot geometry window changed')
        restored = after['geometry']
        bounds = geometry['bounds']
        visible = geometry['visible']
        _check(proof['documentTimeOrigin'] == restored['passiveTextDocumentTimeOrigin']
               == geometry['passiveTextDocumentTimeOrigin']
               and math.isfinite(proof['documentTimeOrigin'])
               and restored['samplePointsHit'] is False
               and restored['passiveTextParentNinePointsHit'] is True
               and all(row['passiveTextParentHits'] == [True] * 9
                       and row['samplePoints'] == _nine_points(row['visible']) for row in (geometry, restored))
               and abs(bounds['width'] - visible['width']) <= .5
               and abs(bounds['height'] - visible['height']) <= .5
               and all(abs(geometry[box][key] - restored[box][key]) <= .05
                       for box in ('bounds', 'visible') for key in ('left', 'top', 'width', 'height'))
               and geometry['textBinding'] == restored['textBinding'], 'frame geometry, document or text changed')
        elements = [element for element in scene['content']['canvas']['elements'] if element['id'] == target_id]
        _check(len(elements) == 1 and elements[0]['type'] == 'text', 'wrong authored text element')
        element_html = elements[0]['content']
        text = unicodedata.normalize('NFC', ' '.join(html.unescape(re.sub(r'<[^>]+>', '', element_html)).split()))
        binding = geometry['textBinding']
        _check(text == check['expectedText']
               and _sha(text.encode()) == binding['textSha256']
               and proof['sourceHtmlSha256'] == binding['authoredHtmlSha256'] == _sha(element_html.encode())
               and binding['fontSetStatus'] == 'loaded'
               and bool(binding['observedFontStyles'])
               and re.fullmatch('[a-f0-9]{64}', proof['renderedHtmlSha256']) is not None,
               'source text or font binding changed')
        box = proof['pixelRegion']
        _check(box == _result_pixel_box(visible) == _result_pixel_box(restored['visible'])
               and proof['original'] == {'path': capture['path'], 'sha256': capture['sha256']}
               and len({proof[role]['path'] for role in ('original', 'hidden', 'restored')}) == 3,
               'screenshot or pixel region changed')
        left, top, width, height = (box[key] for key in ('left', 'top', 'width', 'height'))
        _check(0 <= left < left + width <= 640 and 0 <= top < top + height <= 360, 'screenshot region outside image')
        roi = (left, top, left + width, top + height)
        original, hidden, restored_image = (_png(proof[role], root, roi) for role in ('original', 'hidden', 'restored'))
        _check(original.tobytes() == restored_image.tobytes(), 'restored original pixels changed')
        contributed = Image.new('RGBA', original.size)
        contributed.putdata([a if a != b else (0, 0, 0, 0) for a, b in
                             zip(original.get_flattened_data(), hidden.get_flattened_data())])
        feature = _result_color_feature(contributed, check['colorCore'])
        _check(feature == result['feature'] and all(feature[k] >= check['minimum'][k] for k in ('width', 'height', 'area')),
               'original text pixel contribution changed or below minimum')
