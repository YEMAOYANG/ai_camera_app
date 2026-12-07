"""Append a pinned textbook crop and a separate Native result for one G7 claim."""
from copy import deepcopy
from dataclasses import dataclass
from io import BytesIO
import json
from pathlib import Path
import re
from urllib.parse import urlsplit

from PIL import Image

from courseware.tools import verify_runtime_supplement as runtime

SCHEMA = 'mira.courseware.official-material-supplement.v1'
PHASE_SCHEMA = 'mira.courseware.official-material-supplement.v2'
REVISION_SCHEMA = 'mira.courseware.official-material-supplement.v3'
SCHEMAS = (SCHEMA, PHASE_SCHEMA, REVISION_SCHEMA)
SELECTION_SCHEMA = 'mira.courseware.official-material-selection.v1'
PHASE_SELECTION_SCHEMA = 'mira.courseware.official-material-selection.v2'
REVISION_SELECTION_SCHEMA = 'mira.courseware.official-material-selection.v3'
PROMPT = Path(__file__).with_name('prompts') / 'verify_official_material_supplement.v1.md'
PROMPT_SHA = 'd664b37cf1dcfc0833028e64d62d643a67bfe01102ca122c3aa382491b59ec5f'
PHASE_PROMPT = PROMPT.with_name('verify_official_material_supplement.v2.md')
PHASE_PROMPT_SHA = '3fbbc254cb4c2c960fce59432dccffe490447f052e658f01e99ebf12513150c2'
MARKER = 'officialMaterialSha256'
ROOT = Path(__file__).resolve().parents[2]
ID = re.compile(r'[A-Za-z0-9_-]{1,128}\Z')
digest, canonical = runtime.digest, runtime.canonical


def require(ok, detail):
    if not ok:
        raise ValueError('official_material_' + detail)


@dataclass(frozen=True)
class Supplement:
    root: Path
    manifest: dict
    body: dict
    notes: dict
    base: object
    demo: object
    virtual: bool = False

    @property
    def sha256(self):
        return digest(canonical(self.manifest))

    def evidence_record(self):
        return {'schemaVersion': self.manifest['schemaVersion'], 'sha256': self.sha256, 'manifest': deepcopy(self.manifest)}


def _binding(notes):
    binding, evidence = notes['binding'], notes['sourceEvidence']
    fields = ('editionId', 'revisionId', 'nodeId')
    source_fields = ('officialMaterialId', 'officialTextbookId')
    require(all(isinstance(document.get(key), str) and ID.fullmatch(document[key])
                for document, keys in ((binding, fields), (evidence, source_fields)) for key in keys),
            'source_identity_invalid')
    return {**{key: binding[key] for key in fields}, **{key: evidence[key] for key in source_fields}}


def _selection(value, body):
    require(isinstance(value, dict) and set(value) == {'schemaVersion', 'sceneId', 'speechId', 'printedPage', 'crop'}
            and value['schemaVersion'] in (SELECTION_SCHEMA, PHASE_SELECTION_SCHEMA, REVISION_SELECTION_SCHEMA)
            and type(value['printedPage']) is int
            and value['printedPage'] > 0 and isinstance(value['crop'], list) and len(value['crop']) == 4
            and all(type(n) is int for n in value['crop'])
            and all(isinstance(value[k], str) and ID.fullmatch(value[k]) for k in ('sceneId', 'speechId')),
            'selection_invalid')
    from courseware.tools import game_audio
    matches = [(scene, index) for scene in body['scenes'] for index, action in enumerate(scene.get('actions', []))
               if action.get('id') == value['speechId']]
    require(len(matches) == 1, 'speech_binding_invalid')
    scene, index = matches[0]
    require(scene['id'] == value['sceneId'] and scene['type'] == 'interactive' and index > 0
            and scene['actions'][index]['type'] == 'speech'
            and (scene['id'], value['speechId']) not in game_audio.game_only_speech_ids(body),
            'speech_binding_invalid')
    run = scene['actions'][index - 1]
    require(run['type'] == 'widget_setState' and run.get('waitForDemoResult') is True, 'original_demo_wait_missing')
    return run['id']


def _read_crop(selection, notes, directory_raw, fetch_raw, *, read_page):
    binding = _binding(notes)
    source = notes['sourceEvidence']
    require(digest(fetch_raw) == source['fetchManifest']['sha256'], 'official_fetch_hash_changed')
    directory, fetch = json.loads(directory_raw), json.loads(fetch_raw)
    snapshot_sha = directory['directorySource'].get('snapshotSha256')
    require(directory.get('editionId') == binding['editionId'] and directory.get('revisionId') == binding['revisionId']
            and directory['source']['resourceId'] == binding['officialTextbookId']
            and directory['directorySource']['catalogId'] == binding['officialMaterialId']
            and isinstance(snapshot_sha, str) and runtime.SHA.fullmatch(snapshot_sha)
            and binding['revisionId'] == 'directory-' + snapshot_sha[:24]
            and fetch.get('nodeId') == binding['nodeId'], 'official_directory_identity_changed')
    nodes = [row for unit in directory['units'] for row in unit['lessons']
             if row.get('nodeId') == binding['nodeId']]
    require(len(nodes) == 1, 'official_directory_node_not_unique')
    node = nodes[0]
    printed = selection['printedPage']
    reviewed = notes['resources']['textbook']
    require(reviewed['status'] == 'reviewed' and printed in reviewed['pageRefs']
            and type(node['printedPage']) is int and type(node['pdfPage']) is int
            and printed >= node['printedPage'], 'official_printed_page_unreviewed')
    pdf_page = node['pdfPage'] + printed - node['printedPage']
    name = f'page-{pdf_page}.jpg'
    pages = [row for row in fetch['proof'] if row.get('name') == name]
    require(len(pages) == 1, 'official_page_not_pinned')
    row = pages[0]
    url = urlsplit(row['url'])
    path_suffix = (r'/' + re.escape(binding['officialTextbookId'])
                   + r'\.t/zh-CN/[0-9]+/transcode/image/' + str(pdf_page) + r'\.jpg')
    require(row['httpStatus'] == 200 and url.scheme == 'https'
            and url.netloc == 'r1-ndr.ykt.cbern.com.cn' and not url.query and not url.fragment
            and re.fullmatch(r'/edu_product/esp/assets' + path_suffix, url.path)
            and runtime.SHA.fullmatch(row['sha256']) and type(row['bytes']) is int and row['bytes'] > 0,
            'official_page_url_or_identity_changed')
    page = read_page(name)
    require(len(page) == row['bytes'] <= 12 * 1024 * 1024 and digest(page) == row['sha256'],
            'official_page_bytes_changed')
    with Image.open(BytesIO(page)) as image:
        require(image.format == 'JPEG' and max(image.size) <= 4096, 'official_page_format_changed')
        left, top, right, bottom = selection['crop']
        require(0 <= left < right <= image.width and 0 <= top < bottom <= image.height, 'crop_out_of_bounds')
        pixel_crop = image.convert('RGB').crop((left, top, right, bottom))
        crop_hash = digest(pixel_crop.tobytes())
        pixel_crop.thumbnail((800, 800), Image.Resampling.BICUBIC, reducing_gap=2.0)
        output = BytesIO()
        pixel_crop.save(output, format='PNG')
    info = {**binding, 'printedPage': printed, 'pdfPage': pdf_page, 'sourceName': name,
            'sourceSha256': row['sha256'], 'crop': selection['crop'], 'cropPixelSha256': crop_hash,
            'encoding': 'rgb-png-bicubic-fit-800-reducing-gap-2', 'pixelSha256': digest(pixel_crop.tobytes()),
            'dimensions': list(pixel_crop.size)}
    return info, page, output.getvalue()


def _official_inputs(selection, notes, root=ROOT):
    root = Path(root).resolve(strict=True)
    binding = _binding(notes)
    official = root / 'output/courseware-lessons'
    fetch_pin = notes['sourceEvidence']['fetchManifest']
    require(isinstance(fetch_pin, dict) and set(fetch_pin) == {'path', 'sha256'}, 'official_fetch_pin_invalid')
    fetch_path = runtime._relative(root, fetch_pin['path'])
    require(fetch_path.is_relative_to(official) and fetch_path.name == 'fetch.json'
            and fetch_path.parent.name == 'official', 'official_fetch_path_invalid')
    directory_root = root / 'backend/content/textbooks/official-directories-v1'
    directory_path = directory_root / (binding['editionId'] + '.' + binding['revisionId'] + '.json')
    directory_raw = runtime._regular(directory_path, directory_root)
    fetch_raw = runtime._regular(fetch_path, official)
    info, page, crop = _read_crop(selection, notes, directory_raw, fetch_raw,
                                  read_page=lambda name: runtime._regular(fetch_path.parent / name, official))
    return info, {'directory': directory_raw, 'fetch': fetch_raw, 'page': page, 'crop': crop}


def _native_binding(selection, body, base, demo):
    run_id = _selection(selection, body)
    target = {'kind': 'speech', 'id': selection['speechId'], 'sceneId': selection['sceneId'], 'phases': ['first-result']}
    require(base.manifest['schemaVersion'] == demo.manifest['schemaVersion'] == runtime.SCHEMA,
            'native_support_requires_silent_v1')
    require(not any(row['kind'] == 'speech' and row['id'] == target['id'] for row in base.manifest['selections'])
            and demo.manifest['selections'] == [target], 'native_selection_overlap_or_changed')
    summary = demo.manifest['modelCaptures'].get(selection['sceneId'] + ':first-result', {})
    sequence = summary.get('sameFrameAuthoredSequence', {})
    require(summary.get('execution') == 'autopilot' and sequence.get('sourceActionIds', {}).get('run') == run_id
            and sequence.get('observedTeacherResultProgress') == 1
            and sequence.get('frame', {}).get('phase') == 'first-result'
            and sequence.get('frame', {}).get('execution') == 'autopilot', 'native_original_result_missing')
    if not demo.virtual:
        receipt = json.loads(runtime._read_ref(demo.root, demo.manifest['inputs']['receipt']))
        require(receipt['schemaVersion'] == runtime.SEQUENCE_SCHEMA and receipt['formalVoicedG6'] is False,
                'native_original_sequence_required')


def _phase_projection(selection, body, demo):
    from courseware.tools.prevoice_native_preview import authored_demo_sequence

    receipt = json.loads(runtime._read_ref(demo.root, demo.manifest['inputs']['receipt']))
    draft = runtime._body(json.loads(runtime._read_ref(demo.root, demo.manifest['inputs']['draft'])))
    # The silent capture hashed the original unvoiced actions. The release may
    # add verified voice bindings, but its normalized authored form must match.
    require(runtime._normalized(body) == runtime._normalized(draft), 'phase_authored_body_changed')
    scene_id = selection['sceneId']
    scenes = [scene for scene in draft['scenes'] if scene['id'] == scene_id]
    observations = [row for row in receipt['observations'] if row['sceneId'] == scene_id]
    require(receipt['schemaVersion'] == runtime.SEQUENCE_SCHEMA and receipt['formalVoicedG6'] is False
            and len(scenes) == len(observations) == 1, 'phase_source_changed')
    sequence = observations[0]['demoBeforeHandoff']
    authored = authored_demo_sequence(scenes[0])
    commands = sequence['commands']
    require(sequence['authored'] == authored and [row['kind'] for row in commands] == ['prepare', 'run', 'handoff']
            and all(command['source'] == authored[command['kind']] for command in commands), 'phase_commands_changed')
    identity = sequence['frameIdentity']
    prepare, first, handoff = (sequence[key] for key in ('prepareRendered', 'firstResultRendered', 'handoffRendered'))

    def observed(row):
        require(row['frameIdentity'] == identity and row['gameIdentityStable'] is True
                and isinstance(row['worldJson'], str) and len(row['worldJson'].encode()) <= 4096
                and digest(row['worldJson'].encode()) == row['worldSha256'], 'phase_world_unbound')
        world = json.loads(row['worldJson'])
        require(isinstance(world, dict), 'phase_world_invalid')
        canonical(world)
        return world

    initial_world, first_world, handoff_world = (observed(row) for row in (prepare, first, handoff))
    snapshot = sequence['firstResult']
    frame = snapshot['sequenceFrame']
    expected_image = demo.manifest['modelCaptures'][scene_id + ':first-result']['screenshotSha256']
    require(frame['frameIdentity'] == identity and frame['sceneId'] == scene_id and frame['gameIdentityStable'] is True
            and frame['sourceContentSha256'] == authored['sourceContentSha256']
            and frame['phase'] == snapshot['phase'] == 'first-result' and frame['execution'] == 'autopilot'
            and snapshot['screenshot']['sha256'] == expected_image
            and commands[1]['after']['epochMs'] <= first['epochMs'] <= frame['startEpochMs'] <= frame['endEpochMs']
            <= commands[2]['before']['epochMs'] <= commands[2]['after']['epochMs'] <= handoff['epochMs']
            and prepare['epochMs'] < commands[1]['before']['epochMs'], 'phase_order_or_screenshot_changed')
    require(sequence['initial']['state']['world'] == initial_world == observed(commands[0]['after'])
            and snapshot['state']['world'] == first_world == observed(commands[2]['before'])
            and handoff_world == initial_world == observed(commands[2]['after'])
            and first_world != initial_world and first['worldSha256'] == commands[2]['before']['worldSha256']
            and prepare['worldSha256'] == handoff['worldSha256']
            and prepare['progress'] == handoff['progress'] == 0 and first['progress'] == snapshot['state']['progress'] == 1,
            'phase_worlds_do_not_establish_distinct_result_and_reset')

    def stage(row, world, command):
        return {'actualWorld': world, 'worldSha256': row['worldSha256'], 'renderedEpochMs': row['epochMs'],
                'progress': row['progress'], 'sourceCommand': {
                    k: authored[command][k] for k in ('actionId', 'actionSha256', 'stateSha256')}}

    return {'sceneId': scene_id, 'authoredBodySha256': demo.manifest['authoredBodySha256'],
            'sourceSnapshotSha256': demo.manifest['sourceSnapshotSha256'],
            'sourceContentSha256': authored['sourceContentSha256'],
            'throughHandoffActionsSha256': authored['throughHandoffActionsSha256'],
            'document': identity, 'originalAudioTimingObserved': False,
            'initial': stage(prepare, initial_world, 'prepare'),
            'firstResult': {**stage(first, first_world, 'run'), 'screenshotSha256': expected_image,
                            'screenshotWindow': {k: frame[k] for k in ('startEpochMs', 'endEpochMs')}},
            'handoff': {**stage(handoff, handoff_world, 'handoff'), 'actualWorldMatchesInitial': True}}


def _refs(inputs):
    return {key: {'path': ('pngs/official-' + digest(raw) + '.png' if key == 'crop' else 'blobs/' + digest(raw)),
                  'sha256': digest(raw), 'byteSize': len(raw)} for key, raw in inputs.items()}


def check_delta_scope(supplement, body, prior, selected, failed, changed):
    from courseware.tools import verify
    manifest = supplement.manifest
    focus = ('speech', manifest['selection']['speechId'])
    if manifest['schemaVersion'] == REVISION_SCHEMA:
        prior_record = json.loads(prior['evidenceUtf8']).get('runtimeSupplement', {})
        require(prior['evidenceSha256'] == manifest['priorEvidenceSha256']
                and prior_record.get('schemaVersion') == PHASE_SCHEMA
                and prior_record['manifest']['selection'] == {**manifest['selection'], 'schemaVersion': PHASE_SELECTION_SCHEMA}
                and prior_record['manifest']['source'] == manifest['source']
                and prior_record['manifest']['files'] == manifest['files']
                and verify._evidence_body(prior['body']) != verify._evidence_body(body)
                and focus in selected and focus in changed, 'revised_source_or_stock_review_scope_changed')
        return
    require(selected == failed == changed == {focus}
            and verify._evidence_body(prior['body']) == verify._evidence_body(body)
            and prior['evidenceSha256'] == manifest['priorEvidenceSha256'],
            'requires_one_unresolved_unchanged_speech')


def _install(manifest, inputs, destination):
    root = runtime._no_links(Path(destination).resolve() / 'runtime-supplements' / digest(canonical(manifest)))
    if not root.exists():
        root.mkdir(parents=True)
        for key, ref in manifest['files'].items():
            target = root / ref['path']
            target.parent.mkdir(exist_ok=True)
            runtime._materialize_verified(inputs[key], target)
        runtime._materialize_verified(canonical(manifest), root / runtime.MANIFEST)
    require(runtime._regular(root / runtime.MANIFEST) == canonical(manifest), 'installed_manifest_changed')
    require(all(runtime._read_ref(root, ref) == inputs[key] for key, ref in manifest['files'].items()),
            'installed_file_changed')
    return root


def prepare(path, body, notes, media, base, demo, prior_sha, *, current_base=None):
    raw = runtime._regular(path)
    require(len(raw) <= 4096, 'selection_size_invalid')
    selection = json.loads(raw)
    version = selection.get('schemaVersion')
    revised = version == REVISION_SELECTION_SCHEMA
    phased = version in (PHASE_SELECTION_SCHEMA, REVISION_SELECTION_SCHEMA)
    require(revised == (current_base is not None), 'current_base_required_only_for_revised_source')
    prior = base if phased else None
    if revised:
        require(prior.manifest['schemaVersion'] == PHASE_SCHEMA
                and prior.manifest['selection'] == {**selection, 'schemaVersion': PHASE_SELECTION_SCHEMA}
                and verify_current_bindings(body, notes, current_base, demo), 'revised_source_binding_changed')
        base = current_base
    elif phased:
        require(prior.manifest['schemaVersion'] == SCHEMA
                and prior.manifest['selection'] == {**selection, 'schemaVersion': SELECTION_SCHEMA}
                and demo.evidence_record() == prior.manifest['demoRuntime'], 'phase_requires_exact_prior_material')
        base = prior.base
    _native_binding(selection, body, base, demo)
    info, inputs = _official_inputs(selection, notes)
    schema = REVISION_SCHEMA if revised else PHASE_SCHEMA if phased else SCHEMA
    manifest = {'schemaVersion': schema, 'selection': selection, 'source': info, 'files': _refs(inputs),
                'authoredBodySha256': digest(canonical(runtime._normalized(body))),
                'notesSha256': digest(canonical(notes)), 'promptSha256': PHASE_PROMPT_SHA if phased else PROMPT_SHA,
                'priorEvidenceSha256': prior_sha, 'retainedRuntime': base.evidence_record(),
                'demoRuntime': demo.evidence_record()}
    if phased:
        require(prior.manifest['source'] == info and prior.manifest['files'] == manifest['files'],
                'phase_official_material_changed')
        manifest['nativePhases'] = _phase_projection(selection, body, demo)
    for child in (base, demo):
        runtime.install(child, Path(media).resolve().parent)
    root = _install(manifest, inputs, Path(media).resolve().parent)
    return from_record({'schemaVersion': schema, 'sha256': root.name, 'manifest': manifest}, media, body, notes)


def verify_current_bindings(body, notes, base, demo):
    authored = digest(canonical(runtime._normalized(body)))
    review = digest(canonical(notes))
    return (all(child.manifest['authoredBodySha256'] == authored and child.manifest['notesSha256'] == review
                for child in (base, demo))
            and base.manifest['sourceSnapshotSha256'] == demo.manifest['sourceSnapshotSha256']
            and base.manifest['inputs']['draft'] == demo.manifest['inputs']['draft'])


def from_record(record, media, body, notes, *, virtual=False):
    require(set(record) == {'schemaVersion', 'sha256', 'manifest'} and record['schemaVersion'] in SCHEMAS
            and digest(canonical(record['manifest'])) == record['sha256'], 'record_changed')
    manifest = record['manifest']
    revised = record['schemaVersion'] == REVISION_SCHEMA
    phased = record['schemaVersion'] in (PHASE_SCHEMA, REVISION_SCHEMA)
    prompt_file, prompt_sha = (PHASE_PROMPT, PHASE_PROMPT_SHA) if phased else (PROMPT, PROMPT_SHA)
    require(set(manifest) == {'schemaVersion', 'selection', 'source', 'files', 'authoredBodySha256', 'notesSha256',
                              'promptSha256', 'priorEvidenceSha256', 'retainedRuntime', 'demoRuntime'}
            | ({'nativePhases'} if phased else set())
            and manifest['schemaVersion'] == record['schemaVersion']
            and manifest['selection']['schemaVersion'] == (REVISION_SELECTION_SCHEMA if revised else
                                                         PHASE_SELECTION_SCHEMA if phased else SELECTION_SCHEMA)
            and manifest['authoredBodySha256'] == digest(canonical(runtime._normalized(body)))
            and manifest['notesSha256'] == digest(canonical(notes)) and manifest['promptSha256'] == prompt_sha
            and runtime.SHA.fullmatch(manifest['priorEvidenceSha256']) and digest(prompt_file.read_bytes()) == prompt_sha,
            'manifest_binding_changed')
    children = [manifest[name] for name in ('retainedRuntime', 'demoRuntime')]
    require(all(child['schemaVersion'] == runtime.SCHEMA for child in children), 'native_support_requires_silent_v1')
    base, demo = (runtime.from_evidence({'runtimeSupplement': child}, media, body, notes, virtual=virtual)
                  for child in children)
    selection = manifest['selection']
    _native_binding(selection, body, base, demo)
    if revised:
        require(verify_current_bindings(body, notes, base, demo), 'revised_source_binding_changed')
    require(all(manifest['source'].get(key) == value for key, value in _binding(notes).items())
            and all(manifest['source'].get(key) == selection[key] for key in ('printedPage', 'crop')),
            'source_selection_changed')
    require(set(manifest['files']) == {'directory', 'fetch', 'page', 'crop'}
            and all(runtime.SHA.fullmatch(ref['sha256']) for ref in manifest['files'].values()),
            'file_refs_changed')
    crop_ref = manifest['files']['crop']
    require(crop_ref['path'] == 'pngs/official-' + crop_ref['sha256'] + '.png', 'crop_ref_changed')
    root = Path(media) if virtual else Path(media).resolve().parent / 'runtime-supplements' / record['sha256']
    if not virtual:
        require(runtime._regular(root / runtime.MANIFEST) == canonical(manifest), 'installed_manifest_changed')
        inputs = {key: runtime._read_ref(root, ref) for key, ref in manifest['files'].items()}
        info, _, generated = _read_crop(selection, notes, inputs['directory'], inputs['fetch'],
                                         read_page=lambda _: inputs['page'])
        require(info == manifest['source'] and generated == inputs['crop'] and _refs(inputs) == manifest['files'],
                'crop_derivation_changed')
        if phased:
            require(_phase_projection(selection, body, demo) == manifest['nativePhases'], 'phase_projection_changed')
    return Supplement(root, manifest, body, notes, base, demo, virtual)


def copy_record(record, source, destination, *, depth):
    require(depth < 15, 'evidence_nesting_too_deep')
    base = record['manifest']['retainedRuntime']
    base_root = Path(source) / 'runtime-supplements' / base['sha256']
    body, notes = (json.loads(runtime._read_ref(base_root, base['manifest']['inputs'][key]))
                   for key in ('body', 'notes'))
    value = from_record(record, Path(source) / 'media', runtime._body(body), notes)
    inputs = {key: runtime._read_ref(value.root, ref) for key, ref in value.manifest['files'].items()}
    for child in (value.base, value.demo):
        runtime.install(child, destination)
    _install(value.manifest, inputs, destination)


def prompt(items):
    versions = {item['officialMaterial']['version'] for item in items if 'officialMaterial' in item}
    require(versions in ({1}, {2}), 'mixed_or_unknown_prompt_version')
    file, sha = (PHASE_PROMPT, PHASE_PROMPT_SHA) if versions == {2} else (PROMPT, PROMPT_SHA)
    require(digest(file.read_bytes()) == sha, 'prompt_changed')
    rows = [{'id': item['id'], 'source': item['officialMaterial'],
             'pictures': [p for p in item.get('pictures', []) if MARKER in p]}
            for item in items if 'officialMaterial' in item]
    return '\n\n' + file.read_text(encoding='utf-8') + '\n' + canonical(rows).decode()


def attach_requests(requests, supplement, media, *, virtual=False):
    from courseware.tools import verify
    selected = supplement.manifest['selection']['speechId']
    phased = supplement.manifest.get('schemaVersion') in (PHASE_SCHEMA, REVISION_SCHEMA)
    requests = runtime.attach_requests(requests, supplement.base, media, virtual=virtual)
    # The child selection is disjoint from all retained selections. It leaves
    # the exact retained item fingerprints and screenshot bindings untouched.
    requests = runtime.attach_requests(requests, supplement.demo, media, virtual=virtual)
    count = 0
    for request in requests:
        if request['kind'] != 'speech':
            continue
        for item in request['items']:
            if item['id'] != selected:
                continue
            require(request.get('speechContextVersion') == 3 and 'officialMaterial' not in item,
                    'speech_context_changed')
            count += 1
            ref = supplement.manifest['files']['crop']
            filename = str((Path(media) / Path(ref['path']).name) if virtual else (supplement.root / ref['path']))
            request['images'].append(filename)
            item.setdefault('pictures', []).append({'for': 'official textbook crop, not classroom execution',
                'attachment': len(request['images']), MARKER: ref['sha256'], 'officialBundleSha256': supplement.sha256})
            item['officialMaterial'] = {'version': 2 if phased else 1, 'basis': 'pinned-official-textbook-page-crop',
                'nativeRuntimeObservation': False, 'source': supplement.manifest['source']}
            if phased:
                captures = item['runtimeSupplement']['captures']
                require(len(captures) == 1 and captures[0]['phase'] == 'first-result'
                        and 'sameFrameAuthoredSequence' in captures[0], 'legacy_result_not_uniquely_bound')
                captures[0].pop('sameFrameAuthoredSequence')
                captures[0]['nativePhases'] = deepcopy(supplement.manifest['nativePhases'])
            rebuilt = verify._request('speech', request['items'], supplement.notes, images=request['images'],
                                      speech_context_version=3)
            request.clear()
            request.update(rebuilt)
    require(count == 1, 'target_speech_not_unique')
    return requests


def plain_requests(requests, supplement, body, notes):
    from courseware.tools import verify
    result = []
    for request in requests:
        items = deepcopy(request['items'])
        def added(picture):
            return MARKER in picture or 'runtimeSha256' in picture
        removed = {p['attachment'] for item in items for p in item.get('pictures', []) if added(p)}
        images = [name for i, name in enumerate(request['images'], 1) if i not in removed]
        version = request.get('speechContextVersion', 0)
        for item in items:
            item.pop('runtimeSupplement', None)
            item.pop('officialMaterial', None)
            if 'pictures' in item:
                item['pictures'] = [p for p in item['pictures'] if not added(p)]
                for p in item['pictures']:
                    if 'attachment' in p:
                        p['attachment'] = images.index(request['images'][p['attachment'] - 1]) + 1
        result.append(verify._request(request['kind'], items, notes, images=images, speech_context_version=version,
            narration=verify._narration(body, speech_context_version=version) if request['kind'] == 'teaching' else None))
    media = supplement.root if supplement.virtual else supplement.root.parents[1] / 'media'
    require(attach_requests(result, supplement, media, virtual=supplement.virtual) == requests, 'requests_changed')
    return result


def attachment_hash(picture, filename, media):
    sha, bundle = picture[MARKER], picture['officialBundleSha256']
    require(runtime.SHA.fullmatch(sha) and runtime.SHA.fullmatch(bundle), 'attachment_pin_invalid')
    expected = Path(media).resolve().parent / 'runtime-supplements' / bundle / 'pngs' / ('official-' + sha + '.png')
    require(Path(filename) == expected and digest(runtime._regular(expected, expected.parents[1])) == sha,
            'attachment_path_or_bytes_changed')
    return sha
