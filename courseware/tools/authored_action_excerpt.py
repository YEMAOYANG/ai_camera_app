"""Private, original-audio excerpts of an unmodified continuous Native action prefix.

This opt-in collector is not a publication gate, a replacement G6, or student
acceptance. Run in tools/task_tmp.py --keep; it never dispatches paid media.
"""
import argparse
from copy import deepcopy
import hashlib
from io import BytesIO
import json
import mimetypes
import os
from pathlib import Path
import re
import shutil
import struct
import subprocess
import sys
from tempfile import TemporaryDirectory
import wave

from courseware.tools import prevoice_native_preview as prevoice

ROOT = Path(__file__).resolve().parents[2]
SCHEMA = 'mira.courseware.native-action-excerpt.v1'
MODE = 'private-native-original-audio-action-excerpt'
SUPPORTED = {'speech', 'widget_setState', 'widget_highlight', 'widget_reveal', 'widget_annotation'}


def canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False).encode()


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def regular(path):
    from courseware.tools.verify_runtime_supplement import _no_links
    path = _no_links(path)
    if not path.is_file():
        raise ValueError('Missing regular input: ' + str(path))
    return path.read_bytes()


def file_ref(path):
    raw = regular(path)
    return {'path': str(Path(path).absolute()), 'sha256': digest(raw), 'byteSize': len(raw)}


def pcm_metadata(raw):
    from courseware.tools.voice import _validate_wav, VoiceError
    try:
        _validate_wav(raw)
        with wave.open(BytesIO(raw), 'rb') as audio:
            result = {'channels': audio.getnchannels(), 'sampleWidth': audio.getsampwidth(),
                      'sampleRate': audio.getframerate(), 'frames': audio.getnframes()}
            if audio.getcomptype() != 'NONE' or not all(value > 0 for value in result.values()):
                raise ValueError('Recording is not nonempty PCM')
            frames = audio.readframes(result['frames'])
            frame_size = result['channels'] * result['sampleWidth']
            if len(frames) != result['frames'] * frame_size:
                # Existing provider streaming WAVs use these exact RIFF/data
                # sentinels. Count their actual PCM; never rewrite paid bytes.
                cursor, data_size = 12, None
                while cursor + 8 <= len(raw):
                    kind, size = raw[cursor:cursor + 4], struct.unpack_from('<I', raw, cursor + 4)[0]
                    if kind == b'data':
                        data_size = size; break
                    cursor += 8 + size + size % 2
                if (raw[:4] != b'RIFF' or struct.unpack_from('<I', raw, 4)[0] != 0x7fffffbf
                        or data_size != 0x7fffff9b or cursor != 36 or raw[12:16] != b'fmt '
                        or struct.unpack_from('<I', raw, 16)[0] != 16
                        or struct.unpack_from('<HHIIHH', raw, 20) != (1, 1, 24000, 48000, 2, 16)
                        or not frames or len(frames) % frame_size):
                    raise ValueError('Truncated PCM')
                result['frames'] = len(frames) // frame_size
    except (wave.Error, EOFError, VoiceError) as error:
        raise ValueError('Invalid existing WAV') from error
    return {**result, 'durationMs': result['frames'] * 1000 / result['sampleRate']}


def select_ranges(body, through, highlights):
    """Only explicit, contiguous prefixes; quiz/slide/unknown commands fail early."""
    selected, seen = [], set()
    for sid, aid in through:
        if sid in seen or not prevoice.ID.fullmatch(sid) or not prevoice.ID.fullmatch(aid):
            raise ValueError('Select a unique scene and exact through action')
        seen.add(sid)
        scene = next((s for s in body['scenes'] if s['id'] == sid), None)
        if scene is None or scene['type'] != 'interactive':
            raise ValueError('Excerpt v1 only supports existing interactive classic scenes')
        actions = scene['actions']
        ids = [a.get('id') for a in actions]
        if ids.count(aid) != 1 or len(ids) != len(set(ids)):
            raise ValueError('Source action identity is missing or ambiguous')
        stop = ids.index(aid) + 1
        prefix = actions[:stop]
        if any(a.get('type') not in SUPPORTED for a in prefix):
            raise ValueError('Unsupported action in the continuous prefix')
        requested = [a for scene_id, a in highlights if scene_id == sid]
        if len(requested) != len(set(requested)) or any(
                not any(a['id'] == target and a['type'] == 'widget_highlight' for a in prefix)
                for target in requested):
            raise ValueError('Highlight must be an original action inside this prefix')
        selected.append({'sceneId': sid, 'throughOrdinal': stop, 'highlightActionIds': requested})
    if not selected or any(sid not in seen for sid, _ in highlights):
        raise ValueError('Provide selected ranges for all requested highlights')
    return selected


def select_speech_captures(body, selected, requested):
    """Opt in to a current ordinary speech; retain its original teacher anchor."""
    if not requested:
        return selected
    from courseware.tools.game_audio import game_only_speech_ids
    managed = game_only_speech_ids(body)
    result = deepcopy(selected)
    scopes = {row['sceneId']: row for row in result}
    scenes = {scene['id']: scene for scene in body['scenes']}
    seen = set()
    for sid, aid in requested:
        if (sid, aid) in seen or sid not in scopes:
            raise ValueError('Capture speech must select one unique action in an excerpt range')
        seen.add((sid, aid))
        scene, scope = scenes[sid], scopes[sid]
        actions = scene['actions']
        found = [i for i, action in enumerate(actions[:scope['throughOrdinal']]) if action['id'] == aid]
        if (len(found) != 1 or actions[found[0]]['type'] != 'speech'
                or (sid, aid) in managed or found[0] == 0):
            raise ValueError('Capture speech requires an original ordinary speech inside the continuous prefix')
        index = found[0]
        sequence = prevoice.authored_demo_sequence(scene)
        positions = {key: next(i for i, action in enumerate(actions) if action['id'] == sequence[key]['actionId'])
                     for key in ('prepare', 'run', 'handoff')}
        prior = actions[index - 1]
        if (prior['type'] == 'widget_highlight'
                and positions['prepare'] < index - 1 < positions['handoff']):
            phase = 'authored-highlight'
            teacher_phase = 'initial' if index - 1 < positions['run'] else 'first-result'
        elif prior['id'] == sequence['run']['actionId'] and prior.get('waitForDemoResult') is True:
            phase, teacher_phase = 'teacher-first-result', 'first-result'
        else:
            raise ValueError('Capture speech needs its immediately preceding original teacher highlight or result wait')
        scope.setdefault('speechCaptureSpecs', []).append({'speechActionId': aid,
            'triggerActionId': prior['id'], 'phase': phase, 'teacherPhase': teacher_phase})
    return result


def _project(value, before, after, replacements=None):
    if isinstance(value, dict):
        return {key: _project(item, before, after, replacements) for key, item in value.items()}
    if isinstance(value, list):
        return [_project(item, before, after, replacements) for item in value]
    if isinstance(value, str):
        if replacements:
            from content.courseware_release import MEDIA
            value = MEDIA.sub(lambda match: replacements[match.group(0)], value)
        return after.strip('/').split('/')[-1] if value == before.strip('/').split('/')[-1] else value.replace(before, after)
    return value


def _tool_refs():
    """Freeze first-party producer/preparation dependencies, never configuration."""
    paths = {Path(__file__).resolve(), Path(__file__).with_suffix('.mjs').resolve()}
    # Python's actual loaded project modules include stock prepare/finish and the
    # descriptor/public projection. No AppConfig, provider or DB is constructed.
    for module in tuple(sys.modules.values()):
        name = getattr(module, '__file__', None)
        if name:
            path = Path(name).resolve()
            if path.is_relative_to(ROOT) and path.suffix == '.py' and not path.is_relative_to(ROOT / 'backend/.venv'):
                paths.add(path)
    pending = [Path(__file__).with_suffix('.mjs').resolve()]
    visited = set()
    while pending:
        path = pending.pop()
        if path in visited:
            continue
        visited.add(path); paths.add(path)
        for relative in re.findall(r"(?:from\s*|import\s*)['\"](\.[^'\"]+)['\"]", regular(path).decode()):
            target = (path.parent / relative).resolve()
            if target.is_relative_to(ROOT) and 'node_modules' not in target.parts and target.suffix in ('.mjs', '.js'):
                pending.append(target)
    return [file_ref(path) for path in sorted(paths)]


def prepare_excerpt(source, work, body_path, draft_sha256, body_sha256, notes_sha256,
                    through, highlights, workspace, *, root=ROOT, interaction_plan=None, capture_speeches=None):
    root = Path(root).resolve()
    source = prevoice._directory(source, root / 'courseware/lessons')
    work = prevoice._directory(work, root / 'output/courseware-lessons')
    body_path = Path(body_path).absolute()
    if not body_path.is_relative_to(root / 'output/courseware-lessons'):
        raise ValueError('Voiced body must be explicitly inside courseware work')
    workspace = Path(workspace).resolve(strict=True)
    if any(workspace == p or workspace.is_relative_to(p) for p in (source, work, body_path.parent)):
        raise ValueError('Disposable output must be outside all frozen inputs')
    draft, draft_ref = prevoice._pinned(work / 'draft.json', draft_sha256)
    original, body_ref = prevoice._pinned(body_path, body_sha256)
    regular(body_path)
    selected = select_ranges(original, through, highlights)
    selected = select_speech_captures(original, selected, capture_speeches)
    silent, _ = prevoice.prepare_source_projection(source, work, draft_sha256, notes_sha256,
        [r['sceneId'] for r in selected], workspace, root=root)
    from courseware.tools import build, verify
    from content import student_activity_controls, textbook_release
    from services import textbook_activity_state
    from courseware.tools.prepublish_gateway_preview import initial_activity_fixture
    if verify._evidence_body(draft['body']) != verify._evidence_body(original):
        raise ValueError('Voiced body differs from frozen authored content')
    media_root = body_path.parent / 'media'
    files, all_waves = {}, set()
    original_stage = original['stage']['id']
    old_prefix = '/api/classroom-media/' + original_stage + '/'
    for scene in original['scenes']:
        for action in scene['actions']:
            if action['type'] == 'speech':
                url = action.get('audioUrl')
                if not isinstance(url, str) or not url.startswith(old_prefix + 'media/') or action.get('audioId') != url:
                    raise ValueError('Original speech recording path is not exact')
                filename = url[len(old_prefix + 'media/'):]
                if Path(filename).name != filename or not filename.endswith('.wav'):
                    raise ValueError('Unsafe recording filename')
                raw = regular(media_root / filename)
                filename_hash = re.search(r'([a-f0-9]{64})\.wav\Z', filename)
                if filename_hash is None or filename_hash[1] != digest(raw):
                    raise ValueError('Frozen speech PCM no longer matches its original filename SHA')
                pcm_metadata(raw)
                files[action['id']] = filename; all_waves.add(media_root / filename)
            recording = action.get('demoRecording')
            if recording:
                url = recording.get('audioUrl', '')
                if not url.startswith(old_prefix + 'media/') or Path(url).name != url[len(old_prefix + 'media/'):]:
                    raise ValueError('Unsafe demo recording path')
                path = media_root / Path(url).name
                if digest(regular(path)) != recording['sha256']:
                    raise ValueError('Demo recording changed')
                pcm_metadata(regular(path)); all_waves.add(path)
    # Finish writes only into this private temporary compile, with real existing
    # PCM. This checks all speech/game-cue bindings, not a normalised guess.
    with TemporaryDirectory(dir=workspace) as temporary:
        rebuilt = build.prepare(source, temporary, stage_id=original_stage, now_ms=original['stage']['createdAt'])
        if canonical(rebuilt) != canonical(draft):
            raise ValueError('Current source compilation changed')
        for path in all_waves:
            shutil.copyfile(path, Path(temporary) / 'media' / path.name)
        finished = build.finish(rebuilt, temporary, files)
        if canonical(finished) != canonical(original):
            raise ValueError('Existing PCM finish is not the exact frozen voiced body')
    snapshot_paths = {Path(r['path']) for r in silent['sourceBinding']['files']}
    snapshot_paths.update(all_waves)
    snapshot_paths.add(body_path)
    snapshot = [file_ref(p) for p in sorted(snapshot_paths)]
    binding = {**{k: silent['sourceBinding'][k] for k in ('source', 'work', 'draft', 'notes')},
               'body': body_ref, 'lines': file_ref(work / 'lines.json'), 'files': snapshot,
               'snapshotSha256': digest(canonical(snapshot)),
               'normalizedAuthoredBodySha256': digest(canonical(verify._evidence_body(original)))}
    fixture_sha = digest(canonical({'schemaVersion': SCHEMA, 'sourceBinding': binding, 'ranges': selected}))
    fixture_id = 'tbpub_' + fixture_sha[:24]
    new_prefix = '/api/classroom-media/' + fixture_id + '/'
    by_name = {}
    for pin in snapshot:
        path = Path(pin['path'])
        if path.parent in {work / 'media', media_root}:
            if path.name in by_name and by_name[path.name]['sha256'] != pin['sha256']:
                raise ValueError('Two different media bytes share a name')
            by_name[path.name] = pin
    # Same pure URL rule as courseware_release.build_release: audio/SHA.ext,
    # media/SHA.ext. It is essential for original game-cue ownership in Native.
    from content.textbook_release_media import media_mime_type
    inventory, source_paths, replacements = {}, {}, {}
    for name, pin in sorted(by_name.items()):
        suffix = Path(name).suffix.lower()
        mime = media_mime_type(suffix, regular(pin['path']))
        url = new_prefix + ('audio/' if mime.startswith('audio/') else 'media/') + pin['sha256'] + suffix
        inventory[url] = {'path': url, 'sha256': pin['sha256'], 'byteSize': pin['byteSize'], 'mimeType': mime}
        source_paths[url] = name
        replacements[old_prefix + 'media/' + name] = url
    media = sorted(inventory.values(), key=lambda m: m['path'])
    classroom = _project(deepcopy(original), old_prefix, new_prefix, replacements)
    classroom['id'] = classroom['stage']['id'] = fixture_id
    for scene in classroom['scenes']:
        scene['stageId'] = fixture_id
    lesson = json.loads(regular(source / 'lesson.json'))
    lesson['scenes'] = [s for s in lesson['scenes'] if 'scene-' + s['key'] in {r['sceneId'] for r in selected}]
    catalog = json.loads(regular(ROOT / 'courseware/kit/game_templates/catalog.json'))
    games = [{**r, 'sceneId': 'scene-' + r['outlineId']} for r in student_activity_controls._source_games(source, lesson, catalog)]
    controls = student_activity_controls.descriptors({'scenes': games}, classroom)
    release = {'classroomId': fixture_id, 'sha256': fixture_sha, 'classroom': classroom,
               'studentActivityControls': controls, 'media': media}
    public = textbook_release.public_classroom(release)
    recordings, cases = [], []
    for row in selected:
        scene = next(s for s in original['scenes'] if s['id'] == row['sceneId'])
        prefix = scene['actions'][:row['throughOrdinal']]
        # Game-only cues can be played by the authored game, not queued a second
        # time by Native. Reject a range that expects an unsupported cue action.
        # Source game-only cues stay in their authored positions; the stock
        # page-narration contract owns their real child playback.
        clean = next(s for s in verify._evidence_body(original)['scenes'] if s['id'] == scene['id'])
        cases.append({**row, 'originalScene': scene, 'authoredSceneSha256': digest(canonical(clean)),
                      'authoredContentSha256': digest(canonical(clean['content']))})
        for ordinal, action in enumerate(prefix, 1):
            if action['type'] != 'speech' and not action.get('demoRecording'):
                continue
            url = action['audioUrl'] if action['type'] == 'speech' else action['demoRecording']['audioUrl']
            path = media_root / Path(url).name
            recordings.append({'kind': 'speech' if action['type'] == 'speech' else 'demoRecording',
                'sceneId': scene['id'], 'actionId': action['id'], 'actionOrdinal': ordinal,
                'actionSha256': digest(canonical(action)),
                'textSha256': digest(action['text'].encode()) if action['type'] == 'speech' else None,
                'audioPath': url, 'servedAudioPath': replacements[url],
                'wave': file_ref(path), 'pcm': pcm_metadata(regular(path))})
    ranges = {r['sceneId']: r['throughOrdinal'] for r in selected}
    for scene in public['scenes']:
        scene['actions'] = scene['actions'][:ranges[scene['id']]] if scene['id'] in ranges else []
    interaction = None
    if interaction_plan is not None:
        ids = [r['sceneId'] for r in interaction_plan.get('scenes', [])]
        if not set(ids) <= set(ranges):
            raise ValueError('Interaction plan refers to an unselected scene')
        interaction = prevoice.validate_interaction_plan(interaction_plan, original, ids)
        for recipe in interaction['scenes']:
            prevoice.authored_handoff(next(s for s in original['scenes'] if s['id'] == recipe['sceneId']))
    fixture = initial_activity_fixture(release, textbook_activity_state.descriptors(release))
    if not prevoice.unchanged(snapshot):
        raise ValueError('Frozen inputs changed during preparation')
    return {'release': release, 'classroom': public, 'activityPlayback': fixture,
        'paths': source_paths,
        'mediaSources': {name: pin['path'] for name, pin in by_name.items()},
        'sourceBinding': binding, 'producer': {'tools': _tool_refs()},
        'originalRecordings': recordings, 'cases': cases, 'interactionPlan': interaction}


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('source', 'work', 'body', 'draft-sha256', 'body-sha256', 'notes-sha256', 'expected-build'):
        parser.add_argument('--' + name, required=True)
    parser.add_argument('--through', action='append', required=True, metavar='SCENE=ACTION')
    parser.add_argument('--highlight', action='append', default=[], metavar='SCENE=ACTION')
    parser.add_argument('--capture-speech', action='append', default=[], metavar='SCENE=ACTION',
                        help='opt in: capture the original teacher frame wholly inside this ordinary speech playback')
    parser.add_argument('--interaction-plan', type=Path)
    parser.add_argument('--runtime-port', type=int, choices=(3100, 3116), default=3100)
    parser.add_argument('--prepare-only', action='store_true', help='verify frozen inputs without HTTP or a browser')
    args = parser.parse_args(argv)
    def specs(values):
        result = []
        for value in values:
            sid, sep, aid = value.partition('=')
            if not sep:
                raise ValueError('Expected SCENE=ACTION')
            result.append((sid, aid))
        return result
    try:
        workspace = Path(os.environ['MIRA_TASK_TMPDIR']).resolve(strict=True)
        if not workspace.is_dir() or workspace.stat().st_mode & 0o077:
            raise ValueError('Use a private tools/task_tmp.py workspace')
        plan = json.loads(regular(args.interaction_plan)) if args.interaction_plan else None
        payload = prepare_excerpt(args.source, args.work, args.body, args.draft_sha256, args.body_sha256,
            args.notes_sha256, specs(args.through), specs(args.highlight), workspace, interaction_plan=plan,
            capture_speeches=specs(args.capture_speech))
        if args.prepare_only:
            print(json.dumps({'ok': True, 'preparedOnly': True, 'browserStarted': False,
                'snapshotSha256': payload['sourceBinding']['snapshotSha256'],
                'ranges': [{k: c[k] for k in ('sceneId', 'throughOrdinal')} for c in payload['cases']]}))
            return 0
        payload['options'] = {'runtimePort': args.runtime_port, 'workspace': str(workspace), 'expectedBuild': args.expected_build}
        process = subprocess.run(['node', str(Path(__file__).with_suffix('.mjs'))],
            input=json.dumps(payload, ensure_ascii=False), text=True, capture_output=True, cwd=ROOT)
        if process.stderr:
            print(process.stderr, end='', file=sys.stderr)
        report = json.loads(process.stdout)
        report['sourceUnchanged'] = prevoice.unchanged(payload['sourceBinding']['files'])
        report['ok'] = report['ok'] and report['sourceUnchanged']
        target = workspace / 'authored-action-excerpt.json'
        with target.open('x') as output:
            json.dump(report, output, ensure_ascii=False, indent=2); output.write('\n')
        print(json.dumps({'ok': report['ok'], 'report': str(target), 'paid': report['paid'],
            'excerpts': [{k: e[k] for k in ('sceneId', 'ok', 'errors')} for e in report['excerpts']]}))
        return int(not report['ok'])
    except (OSError, ValueError, KeyError, TypeError) as error:
        parser.exit(2, 'Original-action excerpt failed: ' + str(error) + '\n')


if __name__ == '__main__':
    raise SystemExit(main())
