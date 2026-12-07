"""Bound earlier-scene authoring context, never a runtime observation.

The optional input names original actions and scenes in the same authored body.
It cannot supply explanatory text, pictures, execution labels or a verdict.
The enclosing record reuses the existing supplement transport so ordinary and
delta reviews retain the same portable replay path.
"""
from copy import deepcopy
from dataclasses import dataclass
import json
from pathlib import Path
import re


LINKS_SCHEMA = 'mira.courseware.authored-context-links.v1'
SCHEMA = 'mira.courseware.verifier-context-supplement.v1'
PROMPT = Path(__file__).with_name('prompts') / 'verify_authored_context_links.v1.md'
ID = re.compile(r'[A-Za-z0-9_-]{1,180}\Z')
PICTURE_MARKER = 'authoredContextSha256'


def require(value, code):
    if not value:
        raise ValueError('authored_context_' + code)


def _legacy():
    from courseware.tools import verify_runtime_supplement
    return verify_runtime_supplement


def _body_sha(body):
    legacy = _legacy()
    return legacy.digest(legacy.canonical(legacy._normalized(body)))


def _unique(pairs):
    result = {}
    for key, value in pairs:
        require(key not in result, 'duplicate_json_key')
        result[key] = value
    return result


def _han(number):
    digits = '零一二三四五六七八九'
    if number < 10:
        return digits[number]
    if number < 100:
        tens, units = divmod(number, 10)
        return (digits[tens] if tens != 1 else '') + '十' + (digits[units] if units else '')
    hundreds, rest = divmod(number, 100)
    return digits[hundreds] + '百' + ('零' + digits[rest] if 0 < rest < 10
                                  else digits[1] + _han(rest) if 10 <= rest < 20
                                  else _han(rest) if rest else '')


def _reference_matches(text, reference, scene, number, scenes):
    if not isinstance(reference, str) or not reference or text.count(reference) != 1:
        return False
    if reference in ('第' + str(number) + '页', '第' + _han(number) + '页'):
        # These explicit lesson-page tokens cannot silently reinterpret a
        # textbook page request as a classroom-scene reference.
        start = text.index(reference)
        return not re.search(r'(课本|教材|纸书|书上)(?:的)?\s*$', text[max(0, start - 8):start])
    title = scene.get('title')
    if not (isinstance(title, str) and len(title.strip()) >= 2 and reference == title
            and sum(other.get('title') == title for other in scenes) == 1):
        return False
    start = text.index(reference)
    # Merely mentioning the same objects as a page title is not an explicit
    # reference. A quoted complete title is an unambiguous finite alternative.
    return (start > 0 and (text[start - 1], text[start + len(reference):start + len(reference) + 1])
            in (('《', '》'), ('“', '”')))


def _lecture(scene):
    content = scene.get('content')
    return (scene.get('type') in ('slide', 'interactive') and isinstance(content, dict)
            and content.get('type') == scene['type'] and 'questions' not in content)


def validate_links(raw, body):
    legacy = _legacy()
    require(isinstance(raw, bytes) and len(raw) <= 32768, 'input_size_invalid')
    try:
        value = json.loads(raw, object_pairs_hook=_unique,
                           parse_constant=lambda _: require(False, 'nonfinite_json'))
    except (ValueError, UnicodeError) as error:
        raise ValueError('authored_context_invalid_json') from error
    require(isinstance(value, dict) and set(value) == {'schemaVersion', 'authoredBodySha256', 'links'}
            and value['schemaVersion'] == LINKS_SCHEMA, 'input_schema_invalid')
    require(value['authoredBodySha256'] == _body_sha(body), 'body_binding_changed')
    rows = value['links']
    require(isinstance(rows, list) and 0 < len(rows) <= 16, 'links_invalid')
    scenes = body.get('scenes', [])
    require(isinstance(scenes, list) and 0 < len(scenes) < 1000, 'scenes_invalid')
    ids = [scene.get('id') for scene in scenes]
    require(all(isinstance(sid, str) and ID.fullmatch(sid) for sid in ids)
            and len(set(ids)) == len(ids), 'scene_id_ambiguous')
    from courseware.tools.game_audio import game_only_speech_ids
    game_only = game_only_speech_ids(body)
    found = set()
    for row in rows:
        require(isinstance(row, dict)
                and set(row) == {'speechId', 'sceneId', 'referenceSceneId', 'referenceText'}
                and all(isinstance(row[key], str) and ID.fullmatch(row[key])
                        for key in ('speechId', 'sceneId', 'referenceSceneId')), 'link_invalid')
        matches = [(index, scene, action) for index, scene in enumerate(scenes)
                   for action in scene.get('actions', []) if action.get('id') == row['speechId']]
        require(len(matches) == 1, 'speech_missing_or_ambiguous')
        index, scene, action = matches[0]
        require(scene['id'] == row['sceneId'] and _lecture(scene)
                and action.get('type') == 'speech' and isinstance(action.get('text'), str)
                and (scene['id'], action['id']) not in game_only, 'target_not_ordinary_speech')
        require(row['referenceSceneId'] in ids, 'reference_scene_unknown')
        prior = ids.index(row['referenceSceneId'])
        require(prior < index and _lecture(scenes[prior]),
                'reference_not_earlier_lecture')
        require(_reference_matches(action['text'], row['referenceText'], scenes[prior], prior + 1, scenes),
                'explicit_reference_missing')
        key = row['speechId'], row['referenceSceneId']
        require(key not in found, 'link_duplicate')
        found.add(key)
    return value


def _source_scenes(raw, body, media, *, virtual=False, expected=None):
    legacy = _legacy()
    from courseware.tools import verify, verify_linked_context
    links = validate_links(raw, body)['links']
    normalized = legacy._normalized(body)
    ordered = verify_linked_context.scenes(normalized)
    selected = {row['referenceSceneId'] for row in links}
    require(expected is None or isinstance(expected, list) and all(isinstance(row, dict) for row in expected),
            'source_scenes_invalid')
    expected_by_id = {row.get('sceneId'): row for row in expected or []}
    result = []
    for index, scene in enumerate(normalized['scenes']):
        if scene['id'] not in selected:
            continue
        scene_raw = legacy.canonical(scene)
        _, images = verify._picture_batch([{'visuals': ordered[index]['visuals']}], media,
            check_files=not virtual, strict_media=not virtual, deduplicate=True)
        pictures = []
        stored = expected_by_id.get(scene['id'], {}).get('pictures', [])
        for filename in images:
            name = Path(filename).name
            hashes = re.findall(r'[0-9a-f]{64}', name)
            require(len(hashes) == 1, 'picture_not_content_addressed')
            if virtual:
                matches = [row for row in stored if row.get('sourceName') == name]
                require(len(matches) == 1 and set(matches[0]) == {'sourceName', 'sha256', 'byteSize'}
                        and matches[0]['sha256'] == hashes[0]
                        and type(matches[0]['byteSize']) is int and matches[0]['byteSize'] > 0,
                        'picture_binding_changed')
                pin = deepcopy(matches[0])
            else:
                image = legacy._regular(Path(filename), Path(media).resolve())
                require(legacy.digest(image) == hashes[0], 'picture_binding_changed')
                pin = {'sourceName': name, 'sha256': legacy.digest(image), 'byteSize': len(image)}
            pictures.append(pin)
        result.append({'sceneId': scene['id'], 'sceneNumber': index + 1,
                       'normalization': 'g7-authored-body', 'sourceSceneUtf8': scene_raw.decode(),
                       'sourceSceneSha256': legacy.digest(scene_raw), 'pictures': pictures})
    require(len(result) == len(selected), 'source_scene_missing')
    if expected is not None:
        require(result == expected, 'source_scene_binding_changed')
    return result


@dataclass(frozen=True)
class ContextSupplement:
    root: Path
    manifest: dict
    body: dict
    notes: dict
    media: Path
    runtime: object | None = None
    virtual: bool = False

    @property
    def sha256(self):
        legacy = _legacy()
        return legacy.digest(legacy.canonical(self.manifest))

    def evidence_record(self):
        return {'schemaVersion': SCHEMA, 'sha256': self.sha256, 'manifest': deepcopy(self.manifest)}


def combine(raw, body, notes, media, runtime=None, *, virtual=False, expected_sources=None):
    legacy = _legacy()
    validate_links(raw, body)
    require(runtime is None or runtime.manifest.get('schemaVersion') in (
        legacy.SCHEMA, 'mira.courseware.g7-runtime-supplement.v2'), 'nested_context_invalid')
    manifest = {'schemaVersion': SCHEMA, 'authoredBodySha256': _body_sha(body),
                'notesSha256': legacy.digest(legacy.canonical(notes)),
                'linksUtf8': raw.decode('utf-8'), 'linksSha256': legacy.digest(raw),
                'promptSha256': legacy.digest(PROMPT.read_bytes()),
                'sourceScenes': _source_scenes(raw, body, media, virtual=virtual, expected=expected_sources),
                'runtimeSupplement': runtime.evidence_record() if runtime is not None else None}
    return ContextSupplement(Path(media).parent, manifest, deepcopy(body), deepcopy(notes),
                             Path(media), runtime, virtual)


def load(path, body, notes, media, runtime=None):
    return combine(_legacy()._regular(path), body, notes, media, runtime)


def from_record(record, media, body, notes, *, virtual=False):
    legacy = _legacy()
    require(isinstance(record, dict) and set(record) == {'schemaVersion', 'sha256', 'manifest'}
            and record['schemaVersion'] == SCHEMA
            and legacy.digest(legacy.canonical(record['manifest'])) == record['sha256'], 'record_changed')
    manifest = record['manifest']
    require(isinstance(manifest, dict) and set(manifest) == {
        'schemaVersion', 'authoredBodySha256', 'notesSha256', 'linksUtf8', 'linksSha256',
        'promptSha256', 'sourceScenes', 'runtimeSupplement'} and manifest['schemaVersion'] == SCHEMA
        and isinstance(manifest['linksUtf8'], str), 'manifest_invalid')
    raw = manifest['linksUtf8'].encode('utf-8')
    require(legacy.digest(raw) == manifest['linksSha256'] and _body_sha(body) == manifest['authoredBodySha256']
            and legacy.digest(legacy.canonical(notes)) == manifest['notesSha256']
            and legacy.digest(PROMPT.read_bytes()) == manifest['promptSha256'], 'binding_changed')
    child_record = manifest['runtimeSupplement']
    require(child_record is None or isinstance(child_record, dict) and child_record.get('schemaVersion') in (
        legacy.SCHEMA, 'mira.courseware.g7-runtime-supplement.v2'), 'nested_context_invalid')
    child = (legacy.from_evidence({'runtimeSupplement': child_record}, media, body, notes, virtual=virtual)
             if child_record is not None else None)
    result = combine(raw, body, notes, media, child, virtual=virtual, expected_sources=manifest['sourceScenes'])
    require(result.manifest == manifest, 'record_changed')
    return result


def install(supplement, destination):
    child = _legacy().install(supplement.runtime, destination) if supplement.runtime is not None else None
    return combine(supplement.manifest['linksUtf8'].encode(), supplement.body, supplement.notes,
                   Path(destination) / 'media', child, virtual=supplement.virtual,
                   expected_sources=supplement.manifest['sourceScenes'])


def copy_record(record, source, destination, *, depth):
    # Link bytes are retained in the evidence itself. Only an actual runtime
    # child has sidecars, and its original reader owns their admission/copying.
    legacy = _legacy()
    require(isinstance(record, dict) and set(record) == {'schemaVersion', 'sha256', 'manifest'}
            and record['schemaVersion'] == SCHEMA
            and legacy.digest(legacy.canonical(record['manifest'])) == record['sha256'], 'record_changed')
    child = record.get('manifest', {}).get('runtimeSupplement')
    if child is not None:
        require(isinstance(child, dict) and child.get('schemaVersion') in (
            _legacy().SCHEMA, 'mira.courseware.g7-runtime-supplement.v2'), 'nested_context_invalid')
        _legacy().copy_evidence_bundles({'runtimeSupplement': child}, source, destination, depth=depth + 1)


def prompt(items):
    legacy = _legacy()
    rows = [{'id': item['id'], 'authoredContextLinks': item['authoredContextLinks'],
             'pictures': [picture for picture in item.get('pictures', []) if PICTURE_MARKER in picture]}
            for item in items if 'authoredContextLinks' in item]
    return '\n\n' + PROMPT.read_text(encoding='utf-8') + '\n' + legacy.canonical(rows).decode() if rows else ''


def attach_requests(requests, supplement, media, *, virtual=False):
    legacy = _legacy()
    from courseware.tools import verify, verify_linked_context, verify_playback_context
    result = legacy.attach_requests(requests, supplement.runtime, media, virtual=virtual)
    result = deepcopy(result)
    links = validate_links(supplement.manifest['linksUtf8'].encode(), supplement.body)['links']
    ordered = verify_linked_context.scenes(legacy._normalized(supplement.body))
    by_id = {scene['sceneId']: scene for scene in ordered}
    selected = {row['speechId'] for row in links}
    seen = set()
    for request in result:
        active = False
        if request['kind'] != 'speech':
            continue
        for item in request['items']:
            rows = [row for row in links if row['speechId'] == item['id']]
            if not rows:
                continue
            require(request.get('speechContextVersion') == 3, 'context_v3_required')
            require('authoredContextLinks' not in item, 'already_attached')
            active = True
            seen.add(item['id'])
            references = []
            for row in rows:
                scene = by_id[row['referenceSceneId']]
                source = next(value for value in supplement.manifest['sourceScenes']
                              if value['sceneId'] == scene['sceneId'])
                reference = {'referenceSceneId': scene['sceneId'], 'sceneNumber': scene['scene'],
                             'referenceText': row['referenceText'],
                             'sourceSceneSha256': source['sourceSceneSha256'],
                             'contextSha256': legacy.digest(legacy.canonical(scene)),
                             'originalScene': verify_playback_context.without_visuals(scene),
                             'executionStatus': 'authored_not_observed'}
                references.append(reference)
                prepared, pictures = verify._picture_batch([{'visuals': scene['visuals']}], media,
                    check_files=not virtual, strict_media=not virtual, deduplicate=True)
                for picture in prepared[0]['pictures']:
                    picture = deepcopy(picture)
                    picture['for'] = 'authored earlier scene ' + str(scene['scene']) + ': ' + picture['for']
                    picture[PICTURE_MARKER] = supplement.manifest['linksSha256']
                    if 'attachment' in picture:
                        path = pictures[picture['attachment'] - 1]
                        if path not in request['images']:
                            request['images'].append(path)
                        picture['attachment'] = request['images'].index(path) + 1
                    item.setdefault('pictures', []).append(picture)
            item['authoredContextLinks'] = {'version': 1, 'inputSha256': supplement.manifest['linksSha256'],
                'authoredBodySha256': supplement.manifest['authoredBodySha256'],
                'speechSceneId': rows[0]['sceneId'], 'executionStatus': 'authored_not_observed',
                'references': references}
        if active:
            changed = verify._request(request['kind'], request['items'], supplement.notes,
                images=request['images'], speech_context_version=request['speechContextVersion'])
            request.clear()
            request.update(changed)
    require(seen == selected, 'selected_speech_missing')
    return result


def plain_requests(requests, supplement, body, notes):
    from courseware.tools import verify
    legacy = _legacy()
    stripped = []
    for request in requests:
        items = deepcopy(request['items'])
        kept = {picture['attachment'] for item in items for picture in item.get('pictures', [])
                if PICTURE_MARKER not in picture and 'attachment' in picture}
        images = [path for number, path in enumerate(request['images'], 1) if number in kept]
        for item in items:
            item.pop('authoredContextLinks', None)
            if 'pictures' in item:
                item['pictures'] = [picture for picture in item['pictures'] if PICTURE_MARKER not in picture]
                for picture in item['pictures']:
                    if 'attachment' in picture:
                        picture['attachment'] = images.index(request['images'][picture['attachment'] - 1]) + 1
        version = request.get('speechContextVersion', 0)
        stripped.append(verify._request(request['kind'], items, notes, images=images,
            narration=verify._narration(body, speech_context_version=version) if request['kind'] == 'teaching' else None,
            speech_context_version=version))
    base = (legacy.plain_requests(stripped, supplement.runtime, body, notes)
            if supplement.runtime is not None else stripped)
    require(attach_requests(base, supplement, supplement.media, virtual=supplement.virtual) == requests,
            'requests_changed')
    return base


def for_requests(evidence, requests, body, notes):
    legacy = _legacy()
    record = evidence['runtimeSupplement']
    child_record = record['manifest']['runtimeSupplement']
    if child_record is not None:
        child = legacy.for_requests({'runtimeSupplement': child_record}, requests, body, notes)
        media = child.root if child.virtual else child.root.parents[1] / 'media'
        return from_record(record, media, body, notes, virtual=child.virtual)
    paths = [request['images'][picture['attachment'] - 1] for request in requests
             for item in request['items'] for picture in item.get('pictures', [])
             if PICTURE_MARKER in picture and 'attachment' in picture]
    media = Path(paths[0]).parent if paths else Path('.')
    return from_record(record, media, body, notes)
