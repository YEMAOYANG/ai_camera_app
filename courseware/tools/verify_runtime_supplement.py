"""Bound, portable private-runtime pictures for an opt-in context-v3 review.

No providers, browser launch or publication mutations live here. Original
collector bytes and frozen inputs are retained; only a small allowlist reaches
the model. Absolute origin paths are provenance labels, never replay inputs.
"""
import argparse
from copy import deepcopy
from dataclasses import dataclass
import errno
from hashlib import sha256
from io import BytesIO
import json
import math
import os
from pathlib import Path, PurePosixPath
import re
import stat
from urllib.parse import parse_qsl, urlsplit

from PIL import Image
from tools.courseware_backup import BackupError, _clone_file

SCHEMA = 'mira.courseware.g7-runtime-supplement.v1'
IMAGE_SCHEMA = 'mira.courseware.prevoice-native-images.v1'
ACTION_SCHEMA = 'mira.courseware.prevoice-native-actions.v1'
SEQUENCE_SCHEMA = 'mira.courseware.prevoice-native-demo-actions.v1'
TEACHER_INPUT_SCHEMA = 'mira.courseware.prevoice-native-teacher-inputs.v1'
SEQUENCE_CONTRACT = 'mira.courseware.authored-demo-handoff-sequence.v1'
MANIFEST = 'manifest.json'
PROMPT = Path(__file__).with_name('prompts') / 'verify_runtime_supplement.v1.md'
SHA = re.compile(r'[a-f0-9]{64}\Z')
LEVEL_INITIAL_PHASES = {'level-2-initial': 2, 'level-3-initial': 3}
PHASES = {'initial', 'first-result', 'player-initial', 'player-result', 'after-two-errors',
          'no-input-start', 'before-action', 'level-complete', 'after-error-idle-start', *LEVEL_INITIAL_PHASES}


def canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False).encode()


def digest(raw):
    return sha256(raw).hexdigest()


def _require(value, message):
    if not value:
        raise ValueError('runtime_supplement_' + message)


def _regular(path, root=None):
    path = Path(path).absolute()
    _no_links(path)
    _require(not path.is_symlink() and path.is_file(), 'file_missing_or_linked')
    if root is not None:
        root = Path(root).resolve(strict=True)
        _require(path.is_relative_to(root), 'path_outside_bundle')
        cursor = root
        for part in path.relative_to(root).parts:
            cursor /= part
            _require(not cursor.is_symlink(), 'linked_component')
    return path.read_bytes()


def _clone_unsupported(error):
    codes = {errno.EXDEV, errno.ENOSYS, errno.ENOTSUP, errno.EOPNOTSUPP}
    if isinstance(error, OSError):
        return error.errno in codes
    return isinstance(error, BackupError) and str(error) in {
        'sidecar_clone_requires_macos; no ordinary-copy fallback',
        'sidecar_clone_requires_same_filesystem; no ordinary-copy fallback',
        *('sidecar_clone_failed: ' + os.strerror(code) for code in codes),
    }


def _materialize_verified(raw, destination, origin=None):
    """Create a new immutable object; a clone failure is not a blanket copy retry."""
    destination = _no_links(destination)
    _require(not destination.exists(), 'materialization_destination_exists')
    source = _no_links(origin) if origin is not None else None
    def key(info):
        return info.st_dev, info.st_ino, info.st_size, stat.S_IMODE(info.st_mode), info.st_mtime_ns
    before = source.stat() if source is not None else None
    if source is not None:
        _require(_regular(source) == raw, 'materialization_source_changed')
    cloned = False
    try:
        if source is not None:
            try:
                _clone_file(source, destination)
                cloned = True
            except (BackupError, OSError) as error:
                if not _clone_unsupported(error):
                    raise
                _require(not destination.exists(), 'unsupported_clone_created_output')
        if not cloned:
            with destination.open('xb') as output:
                output.write(raw)
        _require(_regular(destination) == raw, 'materialization_content_changed')
        if source is not None:
            after, target = source.stat(), destination.stat()
            _require(key(after) == key(before) and _regular(source) == raw,
                     'materialization_source_changed')
            if cloned:
                _require((after.st_dev, after.st_ino) != (target.st_dev, target.st_ino),
                         'materialization_hardlink_forbidden')
                _require(stat.S_IMODE(target.st_mode) == stat.S_IMODE(before.st_mode)
                         and target.st_mtime_ns == before.st_mtime_ns, 'clone_metadata_changed')
        return cloned
    except BaseException:
        # This path did not exist on entry and belongs only to the new bundle.
        destination.unlink(missing_ok=True)
        raise


def _no_links(path):
    """Check the supplied spelling before resolving away linked components."""
    path = Path(path).absolute()
    cursor = Path(path.anchor)
    for part in path.parts[1:]:
        _require(part not in ('.', '..'), 'path_invalid')
        cursor /= part
        _require(not cursor.is_symlink(), 'linked_component')
    return path


def _relative(root, value):
    _require(isinstance(value, str) and value and '\\' not in value and ':' not in value,
             'path_invalid')
    parts = value.split('/')
    _require(all(p not in ('', '.', '..') for p in parts) and not Path(value).is_absolute(), 'path_invalid')
    return Path(root).resolve(strict=True).joinpath(*parts)


def _read_ref(root, ref):
    _no_links(root)
    _require(isinstance(ref, dict) and set(ref) == {'path', 'sha256', 'byteSize'}
             and SHA.fullmatch(str(ref['sha256'])) and type(ref['byteSize']) is int,
             'file_ref_invalid')
    raw = _regular(_relative(root, ref['path']), root)
    _require(len(raw) == ref['byteSize'] and digest(raw) == ref['sha256'], 'file_changed')
    return raw


def _png(raw):
    _require(raw.startswith(b'\x89PNG\r\n\x1a\n') and len(raw) <= 6 * 1024 * 1024, 'png_invalid')
    try:
        with Image.open(BytesIO(raw)) as image:
            _require(image.format == 'PNG' and image.width <= 4096 and image.height <= 4096,
                     'png_invalid')
            image.verify()
        with Image.open(BytesIO(raw)) as image:
            image.load()
            return image.size
    except (OSError, SyntaxError) as exc:
        raise ValueError('runtime_supplement_png_invalid') from exc


def _body(value):
    return value['body'] if 'body' in value and 'stage' not in value else value


def _normalized(value):
    from courseware.tools import verify
    return verify._evidence_body(_body(value))


def _selection_scope(body, notes, selections, goal_evidence=None):
    from courseware.tools import verify_linked_context, verify_delta
    scenes = body['scenes']
    ordered = verify_linked_context.scenes(_normalized(body))
    valid_scenes = {s['id'] for s in scenes if s['type'] in ('interactive', 'slide')}
    _require(isinstance(selections, list) and selections, 'selections_empty')
    seen = set()
    for row in selections:
        _require(isinstance(row, dict) and set(row) == {'kind', 'id', 'sceneId', 'phases'}
                 and row['kind'] in ('speech', 'teaching') and row['sceneId'] in valid_scenes
                 and isinstance(row['phases'], list) and row['phases']
                 and len(set(row['phases'])) == len(row['phases']) and set(row['phases']) <= PHASES,
                 'selection_invalid')
        key = row['kind'], row['id']
        _require(key not in seen, 'selection_duplicate')
        seen.add(key)
        if row['kind'] == 'speech':
            found = [(i, a) for i, s in enumerate(scenes) for a in s.get('actions', [])
                     if a.get('type') == 'speech' and a.get('id') == row['id']]
            _require(len(found) == 1, 'speech_missing_or_ambiguous')
            number = found[0][0] + 1
            allowed = {scenes[number - 1]['id']}
            allowed.update(scenes[r['targetSceneNumber'] - 1]['id']
                           for r in ordered[number - 1]['cueSpeechReferences']
                           if r['sourceSceneNumber'] == number and r['speechId'] == row['id'])
            _require(row['sceneId'] in allowed, 'speech_scene_mismatch')
        else:
            _require(goal_evidence is not None, 'goal_requires_bound_citation_evidence')
            from courseware.tools import verify
            _require(row['id'] in {g['id'] for g in verify._teaching_items(notes)}, 'goal_missing')
            _require(goal_evidence.get('notesSha256') == verify.body_hash(notes)
                     and goal_evidence.get('reviewedBodySha256') == verify.body_hash(body),
                     'goal_evidence_binding_changed')
            verdicts = goal_evidence.get('verdicts', goal_evidence.get('deltaVerdicts', []))
            matches = [v for v in verdicts if v.get('id') == row['id'] and 'taughtAt' in v]
            _require(len(matches) == 1, 'goal_citation_missing')
            citations = verify_delta._cited_scenes(matches[0]['taughtAt'], len(scenes), 2)
            _require(citations is not None and scenes.index(next(s for s in scenes if s['id'] == row['sceneId'])) + 1
                     in citations, 'goal_scene_mismatch')


def _no_input_pictures(observation, identity, source_sha, handoff_epoch, end):
    """Admit an opt-in same-handoff pair, never a teacher/reset-spanning comparison."""
    passive = observation.get('noInputObservation', {})
    if passive.get('schemaVersion') != 'mira.courseware.prevoice-no-input-observation.v2':
        return None
    sid = observation['sceneId']
    number = lambda value: type(value) in (int, float) and math.isfinite(value)
    def zero(row):
        _require(isinstance(row, dict) and row.get('status', {}).get('auto') is False
                 and row['status'].get('level') == 1 and row['status'].get('state') == 'play'
                 and row['status'].get('misses') == 0 and row.get('paused') is False
                 and row.get('progress') == 0 and row.get('score') == 0, 'no_input_zero_state_changed')
    _require(passive.get('passed') is True and passive.get('sceneId') == sid
             and passive.get('execution') == 'passive-observation'
             and passive.get('actualStudentAcceptance') is False
             and type(passive.get('requestedMs')) is int and 1 <= passive['requestedMs'] <= 5000,
             'no_input_contract_invalid')
    before, after = passive.get('before', {}), passive.get('after', {})
    for row in (before, after):
        zero(row)
        _require(row.get('frameIdentity') == identity and row.get('gameIdentityStable') is True
                 and number(row.get('epochMs')), 'no_input_document_changed')
    low, high = before['epochMs'], after['epochMs']
    _require(passive.get('startEpochMs') == low and passive.get('endEpochMs') == high
             and passive.get('elapsedMs') == high-low and handoff_epoch <= low <= high,
             'no_input_clock_changed')
    start = passive.get('startCapture', {})
    _require(start.get('phase') == 'no-input-start' and start.get('ok') is True
             and start.get('profile', {}).get('passed') is True and start.get('renderChain') is True
             and start.get('trustedInputs') == [] and end.get('trustedInputs') == []
             and passive.get('endCapturePhase') == 'player-initial'
             and passive.get('endCaptureSha256') == end.get('screenshot', {}).get('sha256'),
             'no_input_picture_missing_or_changed')
    windows = []
    for capture, phase, execution in ((start, 'no-input-start', 'passive-observation'),
                                       (end, 'player-initial', 'trusted-operator')):
        zero(capture.get('state'))
        _require(capture.get('state', {}).get('failureSource') == 'K.game.status().misses'
                 and capture['state'].get('failures') == 0
                 and SHA.fullmatch(str(capture.get('screenshot', {}).get('sha256', ''))), 'no_input_picture_invalid')
        stamp = capture.get('sequenceFrame', {})
        _require(stamp.get('sceneId') == sid and stamp.get('sourceContentSha256') == source_sha
                 and stamp.get('phase') == phase and stamp.get('execution') == execution
                 and stamp.get('frameIdentity') == identity and stamp.get('gameIdentityStable') is True
                 and number(stamp.get('startEpochMs')) and number(stamp.get('endEpochMs'))
                 and low <= stamp['startEpochMs'] <= stamp['endEpochMs'] <= high,
                 'no_input_picture_window_changed')
        windows.append(stamp)
    _require(windows[0]['endEpochMs'] + passive['requestedMs'] <= windows[1]['startEpochMs'],
             'no_input_interval_too_short')
    surfaces = passive.get('surfaces', [])
    _require(len(surfaces) == 3 and {s.get('surface') for s in surfaces} == {'game', 'native', 'student-shell'},
             'no_input_surfaces_missing')
    for surface in surfaces:
        a, b = surface.get('before', {}), surface.get('after', {})
        event_types = ['keydown', 'keyup', 'pointerdown', 'pointerup', 'pointermove', 'pointercancel',
                       'mousedown', 'mouseup', 'click', 'touchstart', 'touchmove', 'touchend', 'wheel']
        _require(not surface.get('error') and isinstance(a.get('token'), str) and a['token']
                 and isinstance(a.get('documentToken'), str) and a['documentToken']
                 and number(a.get('timeOrigin')) and a['timeOrigin'] > 0
                 and all(b.get(k) == a.get(k) for k in ('token', 'documentToken', 'timeOrigin'))
                 and number(a.get('epochMs')) and number(b.get('epochMs'))
                 and a['timeOrigin'] <= a['epochMs'] <= low <= high <= b['epochMs']
                 and a.get('visibilityObserved') is True and b.get('visibilityObserved') is True
                 and a.get('observedEventTypes') == event_types and b.get('observedEventTypes') == event_types
                 and a.get('events') == [] and b.get('events') == []
                 and a.get('invalidations') == [] and b.get('invalidations') == [], 'no_input_surface_invalidated')
    samples = next(s for s in surfaces if s['surface'] == 'game')['after'].get('gameSamples', [])
    _require(next(s for s in surfaces if s['surface'] == 'game')['before']['timeOrigin'] == identity['timeOrigin'],
             'no_input_game_clock_changed')
    _require(2 <= len(samples) <= 1000 and number(samples[0].get('epochMs'))
             and number(samples[-1].get('epochMs')) and samples[0]['epochMs'] <= low
             and samples[-1]['epochMs'] >= high, 'no_input_samples_missing')
    previous = None
    for row in samples:
        zero(row)
        _require(row.get('frameIdentity') == identity and row.get('gameIdentityStable') is True
                 and row.get('worldIdentityStable') is True and number(row.get('epochMs'))
                 and (previous is None or row['epochMs'] >= previous), 'no_input_sample_changed')
        previous = row['epochMs']
    for capture in observation.get('captures', []):
        for trace in capture.get('trustedInputs', []):
            _require(number(trace.get('sequenceWindow', {}).get('startEpochMs'))
                     and trace['sequenceWindow']['startEpochMs'] >= high, 'no_input_later_trace_overlaps')
    summary = {'execution': 'passive-observation', 'requestedMs': passive['requestedMs'],
               'startEpochMs': low, 'endEpochMs': high, 'elapsedMs': high-low,
               'frameIdentity': deepcopy(identity), 'clockBasis': 'same-document-performance-epoch',
               'observedInputEvents': 0, 'observedInvalidations': 0,
               'observedSameGameAndWorld': True, 'observedZeroProgressThroughout': True,
               'start': {'phase': 'no-input-start', 'screenshotSha256': start['screenshot']['sha256'],
                         'frame': deepcopy(windows[0])},
               'end': {'phase': 'player-initial', 'screenshotSha256': end['screenshot']['sha256'],
                       'frame': deepcopy(windows[1])},
               'physicalPresentation': 'not-measured', 'imageSemantics': 'independent-review-required'}
    return start, summary


def _require_no_input_pairs(selections, captures):
    for selection in selections:
        sid, phases = selection['sceneId'], selection['phases']
        if 'no-input-start' in phases or ('player-initial' in phases and
                '_noInputEvidence' in captures.get((sid, 'player-initial'), ({}, None))[0]):
            _require({'no-input-start', 'player-initial'} <= set(phases), 'no_input_pair_not_selected')
        if any('_afterErrorIdleEvidence' in captures.get((sid, phase), ({}, None))[0]
               for phase in phases):
            _require({'after-error-idle-start', 'after-two-errors', 'player-result'} <= set(phases),
                     'after_error_idle_sequence_not_selected')


def _sequence_observation(observation, baseline_mode=None, after_error_ms=None):
    """Validate causal continuity, not a claimed reset or a renamed player image."""
    sequence = observation.get('demoBeforeHandoff', {})
    _require(sequence.get('schemaVersion') == SEQUENCE_CONTRACT, 'sequence_contract_invalid')
    authored, identity = sequence.get('authored', {}), sequence.get('frameIdentity', {})
    sid = observation['sceneId']
    _require(authored.get('sceneId') == sid and SHA.fullmatch(str(authored.get('sourceContentSha256', '')))
             and SHA.fullmatch(str(authored.get('throughHandoffActionsSha256', ''))),
             'sequence_scene_changed')
    _require(set(identity) == {'documentToken', 'timeOrigin'} and
             re.fullmatch(r'[a-f0-9-]{36}', str(identity['documentToken'])) and
             type(identity['timeOrigin']) in (int, float) and math.isfinite(identity['timeOrigin'])
             and identity['timeOrigin'] > 0, 'sequence_frame_invalid')
    def number(value):
        return type(value) in (int, float) and math.isfinite(value) and value >= identity['timeOrigin']
    def state(row):
        _require(isinstance(row, dict) and row.get('frameIdentity') == identity
                 and row.get('gameIdentityStable') is True and number(row.get('epochMs'))
                 and row.get('errors') == [], 'sequence_state_invalid')
        world = row.get('worldJson')
        _require(isinstance(world, str) and len(world) <= 131072
                 and digest(world.encode()) == row.get('worldSha256'), 'sequence_world_changed')
        try:
            _require(isinstance(json.loads(world), dict), 'sequence_world_invalid')
        except (ValueError, TypeError) as exc:
            raise ValueError('runtime_supplement_sequence_world_invalid') from exc
    def at(row, auto, progress):
        _require(row.get('status', {}).get('auto') is auto and row['status'].get('level') == 1
                 and row.get('progress') == progress, 'sequence_counter_invalid')
    def window(value):
        _require(isinstance(value, dict) and value.get('frameIdentity') == identity
                 and value.get('gameIdentityStable') is True and value.get('sceneId') == sid
                 and value.get('sourceContentSha256') == authored['sourceContentSha256']
                 and number(value.get('startEpochMs')) and number(value.get('endEpochMs'))
                 and value['endEpochMs'] >= value['startEpochMs'], 'sequence_window_invalid')
        return value['startEpochMs'], value['endEpochMs']
    commands = sequence.get('commands', [])
    _require([r.get('kind') for r in commands] == ['prepare', 'run', 'handoff'], 'sequence_order_invalid')
    for command in commands:
        _require(command.get('source') == authored.get(command['kind']), 'sequence_command_changed')
        state(command.get('before')); state(command.get('after'))
    prepare, run, handoff = commands
    rendered = [sequence.get(k) for k in ('prepareRendered', 'firstResultRendered', 'handoffRendered')]
    for row in rendered:
        state(row)
        _require(row.get('observedAnimationFrames') == 2, 'sequence_frames_not_observed')
    prepare_rendered, first_rendered, handoff_rendered = rendered
    at(prepare['after'], True, 0)
    at(prepare_rendered, True, 0)
    at(run['before'], True, 0); at(run['after'], True, 0)
    _require(prepare['after'].get('paused') is True and run['before'].get('paused') is True
             and run['after'].get('paused') is False, 'sequence_pause_invalid')
    at(handoff['before'], True, 1)
    at(first_rendered, True, 1)
    _require(handoff['before']['status'].get('state') == 'between'
             and 'demo:action:1' in handoff['before'].get('log', []), 'sequence_demo_not_observed')
    at(handoff['after'], False, 0)
    reset = handoff['after']
    setup_input = observation.get('setupInput', {})
    _pointer(setup_input)
    learner_start = sequence.get('freshLearnerStart')
    reset_world = prepare['after']['worldJson']
    if baseline_mode == 'trusted-public-start':
        _require(isinstance(learner_start, dict)
                 and set(learner_start) == {'mode', 'click', 'state', 'rendered', 'window', 'target', 'playfield'}
                 and learner_start['mode'] == baseline_mode, 'sequence_learner_baseline_missing')
        fresh, drawn = learner_start['state'], learner_start['rendered']
        click, target = learner_start['click'], learner_start['target']
        _require(isinstance(click, dict) and set(click) == {'trusted', 'ms'} and click['trusted'] is True
                 and type(click['ms']) in (int, float) and math.isfinite(click['ms'])
                 and setup_input.get('events') == [setup_input['down'], setup_input['up']]
                 and setup_input.get('before', {}).get('status', {}).get('state') == 'ready',
                 'sequence_learner_start_untrusted')
        for bounds, minimum in ((target, 44), (learner_start['playfield'], 0)):
            _require(isinstance(bounds, dict) and bounds.get('samplePointsHit') is True
                     and isinstance(bounds.get('visible'), dict)
                     and all(type(bounds['visible'].get(side)) in (float, int)
                             and math.isfinite(bounds['visible'][side]) and bounds['visible'][side] > 0
                             and bounds['visible'][side] >= minimum
                             for side in ('width', 'height')), 'sequence_learner_start_geometry_invalid')
        for row in (fresh, drawn):
            state(row)
            at(row, False, 0)
            _require(row['status'].get('state') == 'play' and row['status'].get('misses') == 0
                     and row['status'].get('levelMisses') == 0 and row.get('score') == 0
                     and row.get('paused') is False, 'sequence_learner_start_counter_invalid')
        _require(drawn.get('observedAnimationFrames') == 2
                 and window(learner_start['window']) == (fresh['epochMs'], drawn['epochMs'])
                 and setup_input['up']['ms'] <= click['ms']
                 and identity['timeOrigin'] + click['ms'] <= fresh['epochMs']
                 and drawn['epochMs'] <= prepare['before']['epochMs'],
                 'sequence_learner_start_order_invalid')
        _require(reset['status'].get('levelMisses') == 0, 'sequence_reset_not_observed')
        reset_world = fresh['worldJson']
    else:
        _require(baseline_mode is None and 'freshLearnerStart' not in sequence,
                 'sequence_learner_baseline_unbound')
    _require(reset.get('paused') is False and reset['status'].get('state') == 'play'
             and reset['status'].get('misses') == 0 and reset.get('score') == 0
             and reset['worldJson'] == reset_world, 'sequence_reset_not_observed')
    at(handoff_rendered, False, 0)
    _require(handoff_rendered.get('score') == 0 and handoff_rendered['status'].get('misses') == 0,
             'sequence_reset_not_observed')
    initial, first = sequence.get('initial', {}), sequence.get('firstResult', {})
    teacher_windows = []
    for capture, phase, progress in ((initial, 'initial', 0), (first, 'first-result', 1)):
        _require(capture.get('phase') == phase and capture.get('ok') is True
                 and capture.get('profile', {}).get('passed') is True and capture.get('renderChain') is True,
                 'sequence_teacher_capture_invalid')
        at(capture.get('state', {}), True, progress)
        _require(capture['state']['status'].get('state') == ('between' if phase == 'first-result' else 'play'),
                 'sequence_teacher_state_invalid')
        stamp = capture.get('sequenceFrame', {})
        _require(stamp.get('phase') == phase and stamp.get('execution') == 'autopilot', 'sequence_label_changed')
        teacher_windows.extend(window(stamp))
    epochs = [prepare['before']['epochMs'], prepare['after']['epochMs'], prepare_rendered['epochMs'], *teacher_windows[:2],
              run['before']['epochMs'], run['after']['epochMs'], first_rendered['epochMs'], *teacher_windows[2:],
              handoff['before']['epochMs'], handoff['after']['epochMs'], handoff_rendered['epochMs']]
    _require(all(a <= b for a, b in zip(epochs, epochs[1:])), 'sequence_order_invalid')
    _require(identity['timeOrigin'] + setup_input['up']['ms'] <= epochs[0],
             'sequence_start_order_invalid')
    previous = handoff_rendered['epochMs']
    rows = observation.get('captures', [])
    _require(rows and rows[0].get('phase') == 'player-initial', 'sequence_player_initial_missing')
    previous_trace = []
    completed = None
    for capture in rows:
        stamp = capture.get('sequenceFrame', {})
        _require(stamp.get('phase') == capture.get('phase') and stamp.get('execution') == 'trusted-operator',
                 'sequence_label_changed')
        start, end = window(stamp)
        _require(start >= previous, 'sequence_order_invalid')
        previous = end
        if capture['phase'] == 'player-initial':
            at(capture.get('state', {}), False, 0)
            _require(capture['state'].get('score') == 0 and capture['state']['status'].get('misses') == 0
                     and not capture.get('trustedInputs'),
                     'sequence_player_reset_invalid')
        input_end = rows[0]['sequenceFrame']['endEpochMs']
        level = 1
        traces = capture.get('trustedInputs', [])
        if completed is not None:
            completed_trace, completed_state = completed
            count = len(completed_trace)
            _require(capture['phase'] in LEVEL_INITIAL_PHASES and traces[:count] == completed_trace
                     and len(traces) == count + 1 and traces[count].get('input') == 'next-level'
                     and traces[count].get('before', {}).get('status') == completed_state['status']
                     and traces[count]['before'].get('progress') == completed_state['progress'],
                     'level_completion_transition_changed')
            completed = None
        for trace in traces:
            low, high = window(trace.get('sequenceWindow', {}))
            _pointer(trace)
            down = identity['timeOrigin'] + trace['down']['ms']
            up = identity['timeOrigin'] + trace['up']['ms']
            _require(input_end <= low <= down <= up <= high <= start, 'sequence_input_order_invalid')
            input_end = high
            if trace.get('input') == 'next-level':
                before, after = trace.get('before'), trace.get('after')
                _require(isinstance(before, dict) and isinstance(after, dict)
                         and isinstance(before.get('status'), dict) and isinstance(after.get('status'), dict),
                         'next_level_transition_invalid')
                from_status, to_status = before.get('status', {}), after.get('status', {})
                _require(trace.get('events') == [trace['down'], trace['up']]
                         and type(from_status.get('level')) is int and from_status['level'] == level
                         and type(to_status.get('level')) is int and to_status['level'] == level + 1
                         and from_status.get('state') == 'between' and to_status.get('state') == 'play'
                         and from_status.get('auto') is False and to_status.get('auto') is False
                         and type(from_status.get('levels')) is int
                         and to_status.get('levels') == from_status['levels'] and level < from_status['levels']
                         and type(from_status.get('misses')) is int and from_status['misses'] >= 0
                         and to_status.get('misses') == from_status['misses']
                         and type(to_status.get('levelMisses')) is int and to_status['levelMisses'] == 0
                         and type(after.get('progress')) is int and after['progress'] == 0,
                         'next_level_transition_invalid')
                level += 1
        expected_level = LEVEL_INITIAL_PHASES.get(capture['phase'])
        if expected_level is not None or level > 1:
            status = capture.get('state', {}).get('status', {})
            _require(traces[:len(previous_trace)] == previous_trace
                     and type(status.get('level')) is int and status['level'] == level,
                     'next_level_capture_state_invalid')
        if expected_level is not None:
            capture_state = capture['state']
            _require(level == expected_level and traces and traces[-1].get('input') == 'next-level'
                     and PurePosixPath(capture['screenshot']['path']).name == f"{sid}-{capture['phase']}.png"
                     and capture['screenshot']['sha256'] not in (
                         initial['screenshot']['sha256'], first['screenshot']['sha256'], rows[0]['screenshot']['sha256'])
                     and status.get('state') == 'play' and status.get('auto') is False
                     and status.get('misses') == traces[-1]['after']['status']['misses']
                     and type(status.get('levelMisses')) is int and status['levelMisses'] == 0
                     and type(capture_state.get('progress')) is int and capture_state['progress'] == 0,
                     'next_level_initial_invalid')
        if capture['phase'] == 'level-complete':
            result = capture.get('state', {})
            status = result.get('status', {})
            goal = result.get('levelCompletion', {})
            _require(isinstance(goal, dict) and set(goal) == {'template', 'version', 'routeLength', 'routeIndex'}
                     and goal['template'] == 'platformHop' and type(goal['version']) is int and goal['version'] == 1
                     and type(goal['routeLength']) is int and goal['routeLength'] > 0
                     and type(goal['routeIndex']) is int and goal['routeIndex'] == goal['routeLength']
                     and type(result.get('progress')) is int and result['progress'] == goal['routeLength']
                     and result.get('world', {}).get('i') == goal['routeIndex']
                     and status.get('state') == 'between' and status.get('auto') is False and status.get('level') == level
                     and traces and traces[:len(previous_trace)] == previous_trace
                     and PurePosixPath(capture['screenshot']['path']).name == f'{sid}-level-complete.png'
                     and capture['screenshot']['sha256'] not in (
                         initial['screenshot']['sha256'], first['screenshot']['sha256'], rows[0]['screenshot']['sha256']),
                     'level_completion_not_observed')
            completed = (traces, result)
        previous_trace = traces
    _require(completed is None, 'level_completion_transition_missing')
    idle = observation.get('afterErrorIdle')
    if after_error_ms is None:
        _require(idle is None, 'after_error_idle_unbound')
    else:
        _require(isinstance(idle, dict) and idle.get('schemaVersion') == 'mira.courseware.prevoice-after-error-idle.v1'
                 and type(after_error_ms) is int and 1 <= after_error_ms <= 5000
                 and idle.get('durationMs') == after_error_ms, 'after_error_idle_contract_invalid')
        before, after = idle['before'], idle['after']
        for row in (before, after):
            state(row)
            _require(row['status'].get('state') == 'play' and row['status'].get('auto') is False
                     and row['status'].get('level') == 1 and row['status'].get('misses', 0) >= 2
                     and row.get('paused') is False and json.loads(row['worldJson']).get('moving') is False,
                     'after_error_idle_game_not_stopped')
        _require(before['worldSha256'] == after['worldSha256'], 'after_error_idle_world_changed')
        start = idle['startCapture']
        end = next((row for row in rows if row['phase'] == 'after-two-errors'), {})
        resumed = next((row for row in rows if row['phase'] == 'player-result'), {})
        directions = resumed.get('trustedInputs', [])
        trace = end.get('trustedInputs', [])
        _require(start.get('phase') == 'after-error-idle-start' and start.get('ok') is True
                 and start.get('profile', {}).get('passed') is True and start.get('renderChain') is True
                 and start.get('trustedInputs') == trace and trace
                 and start.get('state', {}).get('world', {}).get('moving') is False
                 and end.get('state', {}).get('world', {}).get('moving') is False
                 and idle.get('endCaptureSha256') == end.get('screenshot', {}).get('sha256')
                 and start.get('screenshot', {}).get('path') != end.get('screenshot', {}).get('path')
                 and len(directions) == len(trace) + 1 and directions[:-1] == trace
                 and directions[-1]['input'] in ('left', 'right', 'up', 'down')
                 and resumed['state']['progress'] > end['state']['progress'],
                 'after_error_idle_frames_or_resume_changed')
        start_frame, end_frame = start['sequenceFrame'], end['sequenceFrame']
        a, b = window(start_frame)
        c, d = window(end_frame)
        _require(start_frame.get('execution') == 'passive-observation' and start_frame.get('phase') == start['phase']
                 and window(trace[-1]['sequenceWindow'])[1] <= before['epochMs'] <= a <= b
                 and b+after_error_ms <= c <= d <= after['epochMs'] <= window(directions[-1]['sequenceWindow'])[0],
                 'after_error_idle_interval_changed')
        samples = idle.get('samples', [])
        _require(2 <= len(samples) <= 1000 and all(number(t) for t in samples)
                 and all(a < b for a, b in zip(samples, samples[1:]))
                 and b <= samples[0] <= samples[-1] <= c and samples[-1] >= b + after_error_ms,
                 'after_error_idle_frames_not_observed')
        surfaces = idle.get('surfaces', [])
        _require(len(surfaces) == 3 and {s['surface'] for s in surfaces} == {'game', 'native', 'student-shell'},
                 'after_error_idle_surfaces_missing')
        for surface in surfaces:
            low, high = surface['before'], surface['after']
            _require(low.get('visibilityObserved') is True and high.get('visibilityObserved') is True
                     and all(low.get(k) and low.get(k) == high.get(k) for k in ('token', 'documentToken', 'timeOrigin'))
                     and low['epochMs'] <= before['epochMs'] <= after['epochMs'] <= high['epochMs']
                     and low.get('events') == [] and high.get('events') == []
                     and low.get('invalidations') == [] and high.get('invalidations') == [],
                     'after_error_idle_surface_changed')
        idle_summary = {'requestedMs': after_error_ms, 'elapsedBetweenImagesMs': c-b,
                        'sameWorldSha256': before['worldSha256'], 'trustedResumeDirection': directions[-1]['input'],
                        'stoppedAtMisses': before['status']['misses'], 'samples': len(samples)}
    context = {'sourceActionIds': {key: authored[key]['actionId'] for key in ('prepare', 'run', 'handoff')},
               'throughHandoffActionsSha256': authored['throughHandoffActionsSha256'],
               'observedTeacherResultProgress': handoff['before']['progress'],
               'observedHandoffProgress': reset['progress'], 'actualWorldMatchesInitial': True}
    if learner_start is not None:
        context['comparisonBaseline'] = baseline_mode
    passive = _no_input_pictures(observation, identity, authored['sourceContentSha256'],
                                handoff_rendered['epochMs'], rows[0])
    result = []
    for capture, execution in ([(initial, 'autopilot'), (first, 'autopilot')] +
                               ([(passive[0], 'passive-observation')] if passive else []) +
                               ([(idle['startCapture'], 'passive-observation')] if idle else []) +
                               [(c, 'trusted-operator') for c in rows]):
        copied = deepcopy(capture)
        copied['_sequenceEvidence'] = {**context, 'frame': deepcopy(capture['sequenceFrame'])}
        if passive and capture['phase'] in ('no-input-start', 'player-initial'):
            copied['_noInputEvidence'] = deepcopy(passive[1])
        if idle and capture['phase'] in ('after-error-idle-start', 'after-two-errors', 'player-result'):
            copied['_afterErrorIdleEvidence'] = deepcopy(idle_summary)
        result.append((copied, execution))
    return result


def _descriptor_witness(report, observation):
    witness = observation.get('descriptorWitness')
    fields = {'sceneId', 'expected', 'actual', 'browserJsonReads', 'gateway', 'completedBrowser',
              'href', 'status', 'method', 'responseSha256', 'descriptor', 'equivalentCompletedGets'}
    sid = observation.get('sceneId')
    _require(observation.get('type') == 'game' and isinstance(witness, dict) and set(witness) == fields
             and witness['sceneId'] == sid and witness['method'] == 'GET'
             and witness['status'] == 200 and isinstance(witness['responseSha256'], str)
             and SHA.fullmatch(witness['responseSha256']), 'descriptor_witness_invalid')
    expected = witness['expected']
    _require(isinstance(expected, dict) and set(expected) == {
        'schemaVersion', 'releaseSha256', 'contentSha256', 'template', 'version'}
             and all(isinstance(witness[field], dict) and canonical(expected) == canonical(witness[field])
                     for field in ('actual', 'descriptor'))
             and expected['schemaVersion'] == 'mira.textbook.student-activity-controls.v1'
             and all(isinstance(expected[key], str) and SHA.fullmatch(expected[key])
                     for key in ('releaseSha256', 'contentSha256'))
             and isinstance(expected['template'], str) and re.fullmatch(r'[A-Za-z][A-Za-z0-9]{0,63}', expected['template'])
             and type(expected['version']) is int and expected['version'] == 1, 'descriptor_witness_mismatch')
    binding = report['sourceBinding']
    fixture_sha = digest(canonical({'schemaVersion': IMAGE_SCHEMA, 'draft': binding['draft'],
                                    'notes': binding['notes'], 'source': binding['files']}))
    _require(expected['releaseSha256'] == fixture_sha, 'descriptor_fixture_changed')
    href = witness['href']
    _require(isinstance(href, str), 'descriptor_request_changed')
    url = urlsplit(href)
    _require(url.scheme == 'http' and re.fullmatch(r'127\.0\.0\.1:[1-9][0-9]{0,4}', url.netloc)
             and url.port <= 65535 and url.path == '/api/classroom' and not url.fragment
             and sorted(parse_qsl(url.query, keep_blank_values=True)) == [('id', 'tbpub_' + fixture_sha[:24]), ('scene', sid)],
             'descriptor_request_changed')
    count = witness['equivalentCompletedGets']
    gateway, completed = witness['gateway'], witness['completedBrowser']
    _require(type(count) is int and count >= 1 and isinstance(gateway, list) and isinstance(completed, list)
             and len(gateway) == len(completed) == count and gateway == completed
             and all(isinstance(row, dict) and set(row) == {'status', 'contentType'}
                     and row['status'] == 200 and isinstance(row['contentType'], str)
                     and re.match(r'application/json(?:;|$)', row['contentType'], re.I) for row in gateway),
             'descriptor_completion_changed')
    reads = witness['browserJsonReads']
    _require(isinstance(reads, list) and len(reads) <= count and all(isinstance(row, dict)
             and set(row) == {'status', 'jsonError'} and row['status'] == 200
             and (row['jsonError'] is None or isinstance(row['jsonError'], str) and len(row['jsonError']) <= 180)
             for row in reads), 'descriptor_browser_read_changed')
    return expected


def _auxiliary_slide_visuals(observation):
    """Admit stock metadata without treating it as G7 visual or semantic proof."""
    block = observation['criticalVisualChecks']
    _require(observation.get('type') == 'slide' and observation.get('firstResult') is None
             and isinstance(block, dict) and {'passed', 'checks'} <= set(block) <= {'passed', 'checks', 'textCapture'}
             and block['passed'] is True and isinstance(block['checks'], list) and 0 < len(block['checks']) <= 128,
             'auxiliary_slide_checks_invalid')
    ids = set()
    for row in block['checks']:
        fields = {'id', 'phase', 'baselineSha256', 'passed', 'geometry', 'baselineFeature', 'feature'}
        _require(isinstance(row, dict)
                 and fields <= set(row) <= fields | {'targetType', 'targetId', 'textBinding', 'passiveTextContribution'}
                 and row['phase'] == 'slide-initial' and row['passed'] is True
                 and isinstance(row['id'], str) and bool(row['id']) and row['id'] not in ids
                 and isinstance(row['geometry'], dict) and SHA.fullmatch(str(row['baselineSha256']))
                 and all(isinstance(row[k], dict) and set(row[k]) == {'width', 'height', 'area'}
                         and all(type(n) is int and n > 0 for n in row[k].values())
                         for k in ('baselineFeature', 'feature')), 'auxiliary_slide_check_invalid')
        if 'targetType' in row:
            _require(row['targetType'] == 'text' and isinstance(row.get('targetId'), str)
                     and isinstance(row.get('textBinding'), dict), 'auxiliary_slide_text_invalid')
        else:
            _require(not ({'targetId', 'textBinding', 'passiveTextContribution'} & set(row)),
                     'auxiliary_slide_text_invalid')
        ids.add(row['id'])
    if 'textCapture' in block:
        capture = block['textCapture']
        _require(isinstance(capture, dict) and set(capture) == {
                    'sha256', 'captureStartedEpochMs', 'captureFinishedEpochMs', 'regions', 'path'}
                 and SHA.fullmatch(str(capture['sha256'])) and isinstance(capture['path'], str)
                 and isinstance(capture['regions'], list)
                 and all(isinstance(row, dict) and set(row) == {'id', 'targetId', 'before', 'after'}
                         for row in capture['regions'])
                 and sorted((row['id'], row['targetId']) for row in capture['regions'])
                 == sorted((row['id'], row['targetId']) for row in block['checks']
                           if row.get('targetType') == 'text'),
                 'auxiliary_slide_text_capture_invalid')
    else:
        _require(not any(row.get('targetType') == 'text' for row in block['checks']),
                 'auxiliary_slide_text_capture_invalid')


def _auxiliary_slide_declarations(report, read_source):
    observations = [row for row in report['observations'] if 'criticalVisualChecks' in row]
    if not observations:
        return
    source = Path(report['sourceBinding']['source'])
    declarations = json.loads(read_source(source / 'brief.json')).get('criticalVisualChecks', [])
    for observation in observations:
        expected = {(check['id'], check['baseline']['sha256'], check.get('targetType'),
                     check['targetId'] if check.get('targetType') == 'text' else None)
                    for check in declarations if check['sceneId'] == observation['sceneId']
                    and check['phase'] == 'slide-initial'}
        actual = {(check['id'], check['baselineSha256'], check.get('targetType'), check.get('targetId'))
                  for check in observation['criticalVisualChecks']['checks']}
        _require(actual == expected, 'auxiliary_slide_declarations_changed')


def _collector(report):
    _require(isinstance(report, dict) and report.get('schemaVersion') in (IMAGE_SCHEMA, ACTION_SCHEMA, SEQUENCE_SCHEMA, TEACHER_INPUT_SCHEMA),
             'collector_schema_unsupported')
    _require(report.get('mode') == 'silent/prevoice-image-only' and report.get('ok') is True
             and report.get('sourceUnchanged') is True and report.get('formalGatesEvaluated') is False
             and report.get('formalVoicedG6') is False and report.get('actualStudentAcceptance') is False
             and report.get('realDatabaseWrites') == 0 and report.get('paidRequestsSent') == 0
             and report.get('errors') == [], 'collector_not_successful_private_silent')
    network = report.get('network', {})
    _require(all(network.get(k) == 0 for k in ('paidRequestsSent', 'paidAttemptsBlocked',
                                              'unexpectedRequestsBlocked')), 'collector_network_not_silent')
    captures = {}
    for observation in report.get('observations', []):
        sid = observation.get('sceneId')
        _require(observation.get('ok') is True and isinstance(sid, str), 'observation_invalid')
        _require(report['schemaVersion'] == TEACHER_INPUT_SCHEMA or 'teacherImages' not in observation,
                 'teacher_images_schema_relabelled')
        if report['schemaVersion'] != SEQUENCE_SCHEMA:
            _require('demoBeforeHandoff' not in observation and all(
                'sequenceFrame' not in c and all('sequenceWindow' not in t for t in c.get('trustedInputs', []))
                for c in observation.get('captures', [])), 'sequence_schema_relabelled')
        has_descriptor = 'descriptorWitness' in observation
        if has_descriptor:
            _descriptor_witness(report, observation)
        if report['schemaVersion'] == IMAGE_SCHEMA:
            _require(set(observation) <= {'sceneId', 'type', 'execution', 'initial', 'firstResult',
                                          'imageSemantics', 'ok', 'descriptorWitness', 'criticalVisualChecks'},
                     'unrecognized_collector_extension')
            if 'criticalVisualChecks' in observation:
                _auxiliary_slide_visuals(observation)
            _require(observation.get('execution') == 'autopilot' or observation.get('type') == 'slide',
                     'execution_invalid')
            rows = [observation.get('initial'), observation.get('firstResult')]
            for slot, expected_phase in zip(rows, ('initial', 'first-result')):
                if slot is not None:
                    _require(slot.get('phase', 'initial') == expected_phase, 'capture_phase_invalid')
            execution = 'autopilot' if observation.get('type') == 'game' else 'static-render'
        else:
            setup = observation.get('setup', {})
            _require(observation.get('execution') == 'trusted-operator'
                     and set(setup) == {'publicStart', 'publicReset', 'authoredHandoff', 'worldInjection'}
                     and setup['publicStart'] is True and setup['publicReset'] is False
                     and setup['worldInjection'] is False, 'setup_invalid')
            _pointer(observation.get('setupInput'))
            rows = observation.get('captures', [])
            execution = 'trusted-operator'
        if report['schemaVersion'] == SEQUENCE_SCHEMA:
            plan = report.get('interactionPlan', {})
            _require(isinstance(plan, dict) and isinstance(plan.get('scenes', []), list),
                     'interaction_plan_changed')
            recipe = next((r for r in plan.get('scenes', [])
                           if isinstance(r, dict) and r.get('sceneId') == observation['sceneId']), {})
            pairs = _sequence_observation(observation, recipe.get('handoffBaseline'), recipe.get('afterErrorIdleMs'))
        else:
            pairs = [(row, execution) for row in rows]
        if report['schemaVersion'] == TEACHER_INPUT_SCHEMA:
            teacher = observation.get('teacherImages', {})
            _require(set(teacher) == {'authored', 'initial', 'firstResult'}, 'teacher_images_missing')
            for field, phase, status in [('initial', 'initial', 'play'), ('firstResult', 'first-result', 'between')]:
                capture = teacher[field]
                _require(capture.get('phase') == phase and capture.get('state', {}).get('status', {}).get('auto') is True
                         and capture['state']['status'].get('state') == status
                         and capture['state']['status'].get('stars') == [], 'teacher_image_state_changed')
                pairs.insert(0, (capture, 'autopilot'))
        for capture, execution in pairs:
            if capture is None:
                continue
            phase = capture.get('phase', 'initial')
            _require(phase in PHASES and capture.get('ok', True) is True
                     and capture.get('profile', {}).get('passed') is True, 'capture_invalid')
            if phase in LEVEL_INITIAL_PHASES or phase == 'level-complete':
                _require(report['schemaVersion'] == SEQUENCE_SCHEMA and execution == 'trusted-operator',
                         'next_level_requires_sequence')
            if phase == 'no-input-start':
                _require(execution == 'passive-observation' and '_noInputEvidence' in capture,
                         'no_input_start_without_contract')
            if phase == 'after-error-idle-start':
                _require(report['schemaVersion'] == SEQUENCE_SCHEMA and execution == 'passive-observation'
                         and '_afterErrorIdleEvidence' in capture, 'after_error_idle_start_without_contract')
            if observation.get('type') != 'slide':
                _require(capture.get('renderChain') is True, 'render_chain_invalid')
            if has_descriptor:
                profile = capture['profile']
                frames = profile.get('frames')
                _require(profile.get('mode') == 'private-student-web-equivalent'
                         and profile.get('outerViewport') == [640, 360] and isinstance(frames, list)
                         and len(frames) == 2 and frames[-1].get('classroomIframe') is True
                         and frames[-1].get('childViewport') == [640, 300], 'descriptor_capture_profile_changed')
            if execution == 'trusted-operator':
                trace = capture.get('trustedInputs')
                inputs = ('left', 'right', 'up', 'down', 'action')
                if report['schemaVersion'] == SEQUENCE_SCHEMA:
                    inputs += ('next-level',)
                _require(isinstance(trace, list) and all(t.get('trusted') is True and t.get('input') in
                         inputs and
                         type(t.get('holdMs')) is int and 1 <= t['holdMs'] <= 2000 and
                         type(t.get('settleMs')) is int and 0 <= t['settleMs'] <= 10000
                         for t in trace), 'trusted_trace_invalid')
                for item in trace:
                    _pointer(item)
                state = capture.get('state', {})
                _require(state.get('failureSource') == 'K.game.status().misses' and
                         type(state.get('status', {}).get('misses')) is int and
                         state['status'].get('auto') is False and
                         state.get('failures') == state['status']['misses'], 'player_counter_invalid')
                if phase != 'player-initial':
                    _require(bool(trace), 'trusted_trace_empty')
                if phase == 'after-two-errors':
                    _require(capture.get('state', {}).get('failures', -1) >= 2,
                             'two_errors_not_observed')
            key = sid, phase
            _require(key not in captures, 'capture_duplicate')
            captures[key] = (capture, execution)
    return captures


def _pointer(row):
    _require(isinstance(row, dict) and row.get('trusted') is True, 'trusted_pointer_missing')
    for key, event_type in (('down', 'pointerdown'), ('up', 'pointerup')):
        event = row.get(key, {})
        _require(event.get('type') == event_type and event.get('trusted') is True and
                 event.get('pointerType') == 'touch' and type(event.get('ms')) in (int, float)
                 and math.isfinite(event['ms']), 'trusted_pointer_invalid')
    _require(row['up']['ms'] >= row['down']['ms'], 'trusted_pointer_order_invalid')


def _setup_bindings(report, draft):
    if any('criticalVisualChecks' in observation for observation in report['observations']):
        slides = {scene['id'] for scene in _body(draft)['scenes'] if scene['type'] == 'slide'}
        _require(report['schemaVersion'] == IMAGE_SCHEMA and all(
            observation['sceneId'] in slides for observation in report['observations']
            if 'criticalVisualChecks' in observation), 'auxiliary_slide_source_changed')
    witnesses = [observation for observation in report['observations'] if 'descriptorWitness' in observation]
    if witnesses:
        from courseware.kit.game_templates import _CALL
        body = _body(draft)
        scenes = {scene['id']: scene for scene in body['scenes']}
        prefix = '/api/classroom-media/' + body['stage']['id'] + '/'
        for observation in witnesses:
            descriptor = observation['descriptorWitness']['descriptor']
            scene = scenes.get(observation['sceneId'], {})
            content = scene.get('content', {})
            html = content.get('html')
            _require(scene.get('type') == content.get('type') == 'interactive' and isinstance(html, str)
                     and set(_CALL.findall(html)) == {descriptor['template']}, 'descriptor_authored_scene_changed')
            projected = html.replace(prefix, '/api/classroom-media/tbpub_' + descriptor['releaseSha256'][:24] + '/')
            _require(digest(projected.encode()) == descriptor['contentSha256'], 'descriptor_authored_content_changed')
    if report['schemaVersion'] not in (ACTION_SCHEMA, SEQUENCE_SCHEMA, TEACHER_INPUT_SCHEMA):
        return
    fingerprint = report.get('runtimeFingerprint', {})
    _require(isinstance(fingerprint.get('buildId'), str) and fingerprint['buildId'] and
             SHA.fullmatch(str(fingerprint.get('healthSha256', ''))), 'runtime_fingerprint_missing')
    plan = report.get('interactionPlan')
    _require(isinstance(plan, dict) and report.get('interactionPlanUnchanged') is True and
             digest(canonical(plan)) == report.get('interactionPlanBinding', {}).get('canonicalSha256'),
             'interaction_plan_changed')
    from courseware.tools.prevoice_native_preview import validate_interaction_plan
    validate_interaction_plan(plan, _body(draft), [o['sceneId'] for o in report['observations']])
    for observation in report['observations']:
        scene = next((s for s in _body(draft)['scenes'] if s['id'] == observation['sceneId']), None)
        _require(scene is not None, 'setup_scene_missing')
        handoff = observation['setup']['authoredHandoff']
        matches = [a for a in scene.get('actions', []) if a.get('id') == handoff.get('actionId')
                   and a.get('type') == 'widget_setState']
        _require(len(matches) == 1 and digest(canonical(matches[0]['state'])) == handoff.get('stateSha256')
                 and matches[0]['state'].get('demo') is False, 'setup_not_authored_handoff')
        if report['schemaVersion'] == SEQUENCE_SCHEMA:
            from courseware.tools.prevoice_native_preview import authored_demo_sequence
            expected = authored_demo_sequence(scene)
            _require(observation.get('demoBeforeHandoff', {}).get('authored') == expected,
                     'sequence_source_changed')
            _require(expected['handoff']['actionId'] == handoff.get('actionId')
                     and expected['handoff']['stateSha256'] == handoff.get('stateSha256'),
                     'sequence_handoff_changed')
        if report['schemaVersion'] == TEACHER_INPUT_SCHEMA:
            from courseware.tools.prevoice_native_preview import authored_demo_sequence
            _require(observation['teacherImages']['authored'] == authored_demo_sequence(scene),
                     'teacher_images_source_changed')
        recipe = next(r for r in plan['scenes'] if r['sceneId'] == scene['id'])
        if any(c['phase'] == 'level-complete' for c in recipe['captures']):
            template = Path(__file__).parents[1] / 'kit/game_templates/platformHop.js'
            _require(report['schemaVersion'] == SEQUENCE_SCHEMA
                     and template.read_text(encoding='utf-8').strip() in scene['content']['html'],
                     'level_completion_template_changed')
        if 'afterErrorIdleMs' in recipe:
            template = Path(__file__).parents[1] / 'kit/game_templates/compareSnake.js'
            _require(report['schemaVersion'] == SEQUENCE_SCHEMA
                     and template.read_text(encoding='utf-8').strip() in scene['content']['html'],
                     'after_error_idle_template_changed')
        if 'handoffBaseline' in recipe:
            _require(report['schemaVersion'] == SEQUENCE_SCHEMA
                     and observation['demoBeforeHandoff'].get('freshLearnerStart', {}).get('mode')
                     == recipe['handoffBaseline'], 'sequence_learner_baseline_unbound')
        _require(len(observation['captures']) == len(recipe['captures']), 'plan_capture_changed')
        for capture, spec in zip(observation['captures'], recipe['captures']):
            _require(capture['phase'] == spec['phase'] and
                     [{k: t[k] for k in ('input', 'holdMs', 'settleMs')}
                      for t in capture['trustedInputs']] == recipe['steps'][:spec['afterStep']],
                     'plan_trace_changed')


def _summary(sid, phase, capture, execution):
    state = capture.get('state', {})
    def number(value):
        return type(value) in (int, float) and math.isfinite(value)
    def geometry(value):
        result = {}
        for field in ('bounds', 'visible'):
            if isinstance(value.get(field), dict):
                result[field] = {k: v for k, v in value[field].items()
                                 if k in ('left', 'top', 'width', 'height') and number(v)}
        if type(value.get('samplePointsHit')) is bool:
            result['samplePointsHit'] = value['samplePointsHit']
        return result
    result = {'sceneId': sid, 'phase': phase, 'execution': execution,
            'screenshotSha256': capture['screenshot']['sha256'],
            'visibleCounters': {k: state[k] for k in ('progress', 'score', 'failures')
                                if k in state and number(state[k])},
            'controls': [{'label': c.get('label', '')[:160] if isinstance(c.get('label', ''), str) else '',
                          'enabled': c.get('enabled') is True, 'geometry': geometry(c.get('geometry', {}))}
                         for c in capture.get('controls', [])],
            'trustedInputs': [{k: t[k] for k in ('input', 'trusted', 'holdMs', 'settleMs') if k in t}
                              for t in capture.get('trustedInputs', [])]}
    if '_sequenceEvidence' in capture:
        result['sameFrameAuthoredSequence'] = deepcopy(capture['_sequenceEvidence'])
    if phase == 'level-complete':
        result['levelCompletion'] = deepcopy(state['levelCompletion'])
        result['visibleCounters']['level'] = state['status']['level']
    if any(t['input'] == 'next-level' for t in result['trustedInputs']):
        status = state['status']
        result['visibleCounters']['level'] = status['level']
        if type(status.get('levelMisses')) is int:
            result['visibleCounters']['levelMisses'] = status['levelMisses']
    if '_noInputEvidence' in capture:
        result['passiveNoInputInterval'] = deepcopy(capture['_noInputEvidence'])
    if '_afterErrorIdleEvidence' in capture:
        result['stoppedAfterErrors'] = deepcopy(capture['_afterErrorIdleEvidence'])
    return result


def _pins(manifest, raw_inputs, snapshot_raw):
    report = json.loads(raw_inputs['receipt'])
    binding = report['sourceBinding']
    for key in ('draft', 'notes'):
        pin = binding[key]
        _require(digest(raw_inputs[key]) == pin['sha256'] and len(raw_inputs[key]) == pin['byteSize'],
                 'receipt_input_binding_changed')
    if report['schemaVersion'] in (ACTION_SCHEMA, SEQUENCE_SCHEMA, TEACHER_INPUT_SCHEMA):
        pin = report['interactionPlanBinding']['sourceFile']
        _require('interactionPlan' in raw_inputs and digest(raw_inputs['interactionPlan']) == pin['sha256'] and
                 len(raw_inputs['interactionPlan']) == pin['byteSize'] and
                 json.loads(raw_inputs['interactionPlan']) == report['interactionPlan'], 'plan_file_changed')
    files = binding['files']
    _require(len({r['path'] for r in files}) == len(files), 'snapshot_duplicate')
    for row in files:
        origin = PurePosixPath(row['path'])
        _require(origin.is_absolute() and '..' not in origin.parts and
                 (origin.is_relative_to(PurePosixPath(binding['source'])) or
                  origin.is_relative_to(PurePosixPath(binding['work']))), 'snapshot_origin_invalid')
        _require(digest(snapshot_raw[row['path']]) == row['sha256'] and
                 len(snapshot_raw[row['path']]) == row['byteSize'], 'snapshot_changed')
    _require(binding['draft']['path'] == str(PurePosixPath(binding['work']) / 'draft.json') and
             binding['notes']['path'] == str(PurePosixPath(binding['source']) / 'official-notes.json') and
             snapshot_raw.get(binding['draft']['path']) == raw_inputs['draft'] and
             snapshot_raw.get(binding['notes']['path']) == raw_inputs['notes'], 'snapshot_input_binding_changed')
    draft = _body(json.loads(raw_inputs['draft']))
    _require(manifest['sceneContentSha256'] == {s['id']: digest(canonical(s['content']))
             for s in draft['scenes']}, 'scene_binding_changed')


@dataclass(frozen=True)
class RuntimeSupplement:
    root: Path
    manifest: dict
    virtual: bool = False

    @property
    def sha256(self):
        return digest(canonical(self.manifest))

    def evidence_record(self):
        return {'schemaVersion': SCHEMA, 'sha256': self.sha256, 'manifest': self.manifest}


def build_bundle(*, body_path, draft_path, notes_path, source, receipt, selections, out,
                 goal_evidence=None, capture_root=None, interaction_plan=None):
    """Admission checks actual frozen inputs once, then copies their original bytes."""
    from courseware.tools.prevoice_native_preview import source_snapshot
    source = _no_links(source).resolve(strict=True)
    draft_path, notes_path = (_no_links(p).resolve(strict=True) for p in (draft_path, notes_path))
    work = draft_path.parent
    report_raw = _regular(receipt)
    report = json.loads(report_raw)
    captures = _collector(report)
    binding = report['sourceBinding']
    _require(Path(binding['source']).resolve() == source and Path(binding['work']).resolve() == work,
             'origin_binding_changed')
    snapshot = source_snapshot(source, work)
    _require(snapshot == binding['files'] and digest(canonical(snapshot)) == binding['snapshotSha256'],
             'source_snapshot_changed')
    draft_raw, body_raw, notes_raw = _regular(draft_path), _regular(body_path), _regular(notes_path)
    _require(digest(draft_raw) == binding['draft']['sha256'] and len(draft_raw) == binding['draft']['byteSize']
             and digest(notes_raw) == binding['notes']['sha256'], 'draft_or_notes_changed')
    draft, body, notes = json.loads(draft_raw), _body(json.loads(body_raw)), json.loads(notes_raw)
    _setup_bindings(report, draft)
    _auxiliary_slide_declarations(report, _regular)
    _require(_normalized(draft) == _normalized(body), 'body_not_same_authored_draft')
    goal_raw = _regular(goal_evidence) if goal_evidence is not None else None
    _selection_scope(_body(draft), notes, selections, json.loads(goal_raw) if goal_raw else None)
    _require_no_input_pairs(selections, captures)
    root = _no_links(out).resolve()
    _require(not root.is_relative_to(source) and not root.is_relative_to(work), 'output_inside_frozen_input')
    _require(not root.exists(), 'output_exists')
    root.mkdir(parents=True)
    (root / 'blobs').mkdir()
    (root / 'pngs').mkdir()

    def store(raw, png=False, origin=None):
        name = ('pngs/runtime-' + digest(raw) + '.png') if png else ('blobs/' + digest(raw))
        path = root / name
        if not path.exists():
            _materialize_verified(raw, path, origin)
        else:
            _require(_regular(path, root) == raw, 'materialization_content_changed')
        return {'path': name, 'sha256': digest(raw), 'byteSize': len(raw)}

    refs = {'draft': store(draft_raw, origin=draft_path), 'body': store(body_raw, origin=body_path),
            'notes': store(notes_raw, origin=notes_path), 'receipt': store(report_raw, origin=receipt)}
    if goal_raw is not None:
        refs['goalEvidence'] = store(goal_raw, origin=goal_evidence)
    if report['schemaVersion'] in (ACTION_SCHEMA, SEQUENCE_SCHEMA, TEACHER_INPUT_SCHEMA):
        pin = report['interactionPlanBinding']['sourceFile']
        raw = _regular(interaction_plan or pin['path'])
        _require(digest(raw) == pin['sha256'] and len(raw) == pin['byteSize'], 'plan_file_changed')
        refs['interactionPlan'] = store(raw, origin=interaction_plan or pin['path'])
    frozen = []
    for row in snapshot:
        raw = _regular(row['path'], source if Path(row['path']).is_relative_to(source) else work)
        _require(digest(raw) == row['sha256'] and len(raw) == row['byteSize'], 'source_snapshot_changed')
        frozen.append({'origin': row['path'], 'file': store(raw, origin=row['path'])})
    chosen, summaries = [], {}
    capture_root = _no_links(capture_root or Path(receipt).parent).resolve(strict=True)
    for selection in selections:
        for phase in selection['phases']:
            _require((selection['sceneId'], phase) in captures, 'selected_capture_missing')
            if any(r['sceneId'] == selection['sceneId'] and r['phase'] == phase for r in chosen):
                continue
            capture, execution = captures[selection['sceneId'], phase]
            picture = capture['screenshot']
            image_path = capture_root / Path(picture['path']).name
            raw = _regular(image_path, capture_root)
            _require(digest(raw) == picture['sha256'], 'png_changed')
            _png(raw)
            chosen.append({'sceneId': selection['sceneId'], 'phase': phase,
                           'screenshot': store(raw, True, origin=image_path), 'execution': execution})
            summaries[selection['sceneId'] + ':' + phase] = _summary(selection['sceneId'], phase, capture, execution)
    manifest = {'schemaVersion': SCHEMA, 'inputs': refs, 'snapshot': frozen,
                'sourceSnapshotSha256': binding['snapshotSha256'],
                'authoredBodySha256': digest(canonical(_normalized(body))),
                'notesSha256': digest(canonical(notes)), 'selections': deepcopy(selections), 'captures': chosen,
                'sceneContentSha256': {s['id']: digest(canonical(s['content'])) for s in _body(draft)['scenes']},
                'modelCaptures': summaries}
    (root / MANIFEST).write_bytes(canonical(manifest))
    return load_bundle(root, body, notes)


def load_bundle(path, body, notes):
    root = Path(path)
    if root.name == MANIFEST:
        root = root.parent
    _no_links(root)
    root = root.resolve(strict=True)
    manifest = json.loads(_regular(root / MANIFEST, root))
    if manifest.get('schemaVersion') == 'mira.courseware.g7-runtime-supplement.v2':
        from courseware.tools import verify_runtime_excerpt
        return verify_runtime_excerpt.load_bundle(root, body, notes)
    _require(manifest.get('schemaVersion') == SCHEMA and
             manifest.get('authoredBodySha256') == digest(canonical(_normalized(body))) and
             manifest.get('notesSha256') == digest(canonical(notes)), 'body_or_notes_binding_changed')
    _require({'body', 'draft', 'notes', 'receipt'} <= set(manifest['inputs']) <=
             {'body', 'draft', 'notes', 'receipt', 'goalEvidence', 'interactionPlan'}, 'inputs_invalid')
    raw_inputs = {key: _read_ref(root, ref) for key, ref in manifest['inputs'].items()}
    inputs = {key: json.loads(raw) for key, raw in raw_inputs.items()}
    _require(_normalized(inputs['draft']) == _normalized(body) and _normalized(inputs['body']) == _normalized(body)
             and inputs['notes'] == notes, 'frozen_input_changed')
    captures = _collector(inputs['receipt'])
    _setup_bindings(inputs['receipt'], inputs['draft'])
    _selection_scope(_body(inputs['draft']), notes, manifest['selections'], inputs.get('goalEvidence'))
    _require_no_input_pairs(manifest['selections'], captures)
    snapshot = inputs['receipt']['sourceBinding']['files']
    _require(manifest['sourceSnapshotSha256'] == digest(canonical(snapshot))
             == inputs['receipt']['sourceBinding']['snapshotSha256'] and
             [r['origin'] for r in manifest['snapshot']] == [r['path'] for r in snapshot], 'snapshot_changed')
    snapshot_raw = {}
    for frozen, original in zip(manifest['snapshot'], snapshot):
        raw = _read_ref(root, frozen['file'])
        _require(digest(raw) == original['sha256'] and len(raw) == original['byteSize'], 'snapshot_changed')
        snapshot_raw[original['path']] = raw
    _pins(manifest, raw_inputs, snapshot_raw)
    _auxiliary_slide_declarations(inputs['receipt'], lambda path: snapshot_raw[str(path)])
    expected = {(s['sceneId'], phase) for s in manifest['selections'] for phase in s['phases']}
    _require({(c['sceneId'], c['phase']) for c in manifest['captures']} == expected, 'capture_set_changed')
    _require(len(manifest['captures']) == len(expected), 'capture_duplicate')
    summaries = {}
    for row in manifest['captures']:
        capture, execution = captures[row['sceneId'], row['phase']]
        raw = _read_ref(root, row['screenshot'])
        _png(raw)
        _require(digest(raw) == capture['screenshot']['sha256'] and row['execution'] == execution,
                 'capture_changed')
        summaries[row['sceneId'] + ':' + row['phase']] = _summary(row['sceneId'], row['phase'], capture, execution)
    _require(manifest['modelCaptures'] == summaries, 'model_capture_changed')
    return RuntimeSupplement(root, manifest)


def install(supplement, destination):
    if supplement.manifest.get('schemaVersion') == 'mira.courseware.verifier-context-supplement.v1':
        from courseware.tools import verify_authored_context_links as authored
        return authored.install(supplement, destination)
    if supplement.manifest.get('schemaVersion') == 'mira.courseware.g7-runtime-supplement.v2':
        from courseware.tools import verify_runtime_excerpt
        return verify_runtime_excerpt.install(supplement, destination)
    root = _no_links(Path(destination) / 'runtime-supplements' / supplement.sha256)
    if not root.exists():
        root.mkdir(parents=True)
        refs = list(supplement.manifest['inputs'].values())
        refs += [r['file'] for r in supplement.manifest['snapshot']]
        refs += [r['screenshot'] for r in supplement.manifest['captures']]
        for ref in refs:
            raw = _read_ref(supplement.root, ref)
            target = root / ref['path']
            target.parent.mkdir(exist_ok=True)
            if not target.exists():
                _materialize_verified(raw, target, _relative(supplement.root, ref['path']))
        (root / MANIFEST).write_bytes(canonical(supplement.manifest))
    return load_bundle(root, json.loads(_read_ref(supplement.root, supplement.manifest['inputs']['body'])),
                       json.loads(_read_ref(supplement.root, supplement.manifest['inputs']['notes'])))


def copy_evidence_bundles(evidence, source, destination, *, depth=0):
    """Copy retained sidecars, including any original prior-delta bundles."""
    _require(depth < 16, 'evidence_nesting_too_deep')
    if not isinstance(evidence, dict):
        return
    record = evidence.get('runtimeSupplement')
    if record is not None:
        if record.get('schemaVersion') == 'mira.courseware.verifier-context-supplement.v1':
            from courseware.tools import verify_authored_context_links as authored
            authored.copy_record(record, source, destination, depth=depth)
        elif record.get('schemaVersion') in ('mira.courseware.official-material-supplement.v1', 'mira.courseware.official-material-supplement.v2', 'mira.courseware.official-material-supplement.v3'):
            from courseware.tools import verify_official_material_supplement as official
            official.copy_record(record, source, destination, depth=depth)
        else:
            _require(SHA.fullmatch(str(record.get('sha256', ''))), 'evidence_record_changed')
            root = Path(source) / 'runtime-supplements' / record['sha256']
            # Use retained local input blobs, never the absolute origin labels.
            body = json.loads(_read_ref(root, record['manifest']['inputs']['body']))
            notes = json.loads(_read_ref(root, record['manifest']['inputs']['notes']))
            supplement = from_evidence(evidence, Path(source) / 'media', _body(body), notes)
            install(supplement, destination)
    prior = evidence.get('prior')
    if isinstance(prior, dict) and isinstance(prior.get('evidenceUtf8'), str):
        copy_evidence_bundles(json.loads(prior['evidenceUtf8']), source, destination, depth=depth + 1)


def from_evidence(evidence, media, body, notes, *, virtual=False):
    record = evidence.get('runtimeSupplement') if isinstance(evidence, dict) else None
    if record is None:
        return None
    if isinstance(record, dict) and record.get('schemaVersion') in ('mira.courseware.official-material-supplement.v1', 'mira.courseware.official-material-supplement.v2', 'mira.courseware.official-material-supplement.v3'):
        from courseware.tools import verify_official_material_supplement as official
        return official.from_record(record, media, body, notes, virtual=virtual)
    if isinstance(record, dict) and record.get('schemaVersion') == 'mira.courseware.verifier-context-supplement.v1':
        from courseware.tools import verify_authored_context_links as authored
        return authored.from_record(record, media, body, notes, virtual=virtual)
    if isinstance(record, dict) and record.get('schemaVersion') == 'mira.courseware.g7-runtime-supplement.v2':
        from courseware.tools import verify_runtime_excerpt
        return verify_runtime_excerpt.from_evidence(record, media, body, notes, virtual=virtual)
    _require(isinstance(record, dict) and set(record) == {'schemaVersion', 'sha256', 'manifest'}
             and record['schemaVersion'] == SCHEMA and digest(canonical(record['manifest'])) == record['sha256'],
             'evidence_record_changed')
    if virtual:
        _require(record['manifest'].get('authoredBodySha256') == digest(canonical(_normalized(body))) and
                 record['manifest'].get('notesSha256') == digest(canonical(notes)), 'body_or_notes_binding_changed')
        return RuntimeSupplement(Path(media), record['manifest'], True)
    root = _no_links(media).resolve().parent / 'runtime-supplements' / record['sha256']
    result = load_bundle(root, body, notes)
    _require(result.manifest == record['manifest'], 'evidence_record_changed')
    return result


def attach_requests(requests, supplement, media, *, virtual=False):
    """Add only explicit speech/goal items; quiz dictionaries are never touched."""
    if supplement is None:
        return requests
    if supplement.manifest.get('schemaVersion') in ('mira.courseware.official-material-supplement.v1', 'mira.courseware.official-material-supplement.v2', 'mira.courseware.official-material-supplement.v3'):
        from courseware.tools import verify_official_material_supplement as official
        return official.attach_requests(requests, supplement, media, virtual=virtual)
    if supplement.manifest.get('schemaVersion') == 'mira.courseware.verifier-context-supplement.v1':
        from courseware.tools import verify_authored_context_links as authored
        return authored.attach_requests(requests, supplement, media, virtual=virtual)
    if supplement.manifest.get('schemaVersion') == 'mira.courseware.g7-runtime-supplement.v2':
        from courseware.tools import verify_runtime_excerpt
        return verify_runtime_excerpt.attach_requests(requests, supplement, media, virtual=virtual)
    result = deepcopy(requests)
    manifest = supplement.manifest
    selected = {(s['kind'], s['id']): s for s in manifest['selections']}
    used = set()
    for request in result:
        if request['kind'] not in ('speech', 'teaching'):
            continue
        active = False
        for item in request['items']:
            selection = selected.get((request['kind'], item['id']))
            if selection is None:
                continue
            _require(request.get('speechContextVersion') == 3, 'context_v3_required')
            used.add((request['kind'], item['id']))
            active = True
            summaries = []
            for row in manifest['captures']:
                if row['sceneId'] != selection['sceneId'] or row['phase'] not in selection['phases']:
                    continue
                name = Path(row['screenshot']['path']).name
                filename = str(Path(media) / name) if virtual else str(supplement.root / row['screenshot']['path'])
                if filename not in request['images']:
                    request['images'].append(filename)
                item.setdefault('pictures', []).append({'for': 'private runtime ' + row['phase'],
                    'attachment': request['images'].index(filename) + 1,
                    'runtimeSha256': row['screenshot']['sha256'], 'runtimeBundleSha256': supplement.sha256})
                summary = deepcopy(manifest['modelCaptures'][row['sceneId'] + ':' + row['phase']])
                summaries.append(summary)
            item['runtimeSupplement'] = {'version': 1, 'private': True, 'silent': True,
                'actualStudentAcceptance': False, 'originalAudioTimingObserved': False,
                'sourceSnapshotSha256': manifest['sourceSnapshotSha256'], 'captures': summaries}
        if active:
            request['runtimeSupplementVersion'] = 1
            request['prompt'] += runtime_prompt(request['items'])
    _require(used == set(selected), 'selected_item_missing')
    return result


def request_version(items):
    versions = {i['runtimeSupplement'].get('version') for i in items if 'runtimeSupplement' in i}
    _require(bool(versions) and all(type(v) is int and v in (1, 2) for v in versions), 'request_version_invalid')
    return max(versions)


def runtime_prompt(items):
    if any(i.get('runtimeSupplement', {}).get('version') == 2 for i in items):
        from courseware.tools import verify_runtime_excerpt
        return verify_runtime_excerpt.runtime_prompt(items)
    rows = [{'id': i['id'], 'runtimeSupplement': i['runtimeSupplement'],
             'pictures': [p for p in i.get('pictures', []) if 'runtimeSha256' in p]}
            for i in items if 'runtimeSupplement' in i]
    return '\n\n' + PROMPT.read_text(encoding='utf-8') + '\n' + canonical(rows).decode() if rows else ''


def plain_requests(requests, supplement, body, notes):
    """Reconstruct the unchanged authored requests and validate the exact add-on."""
    if supplement.manifest.get('schemaVersion') in ('mira.courseware.official-material-supplement.v1', 'mira.courseware.official-material-supplement.v2', 'mira.courseware.official-material-supplement.v3'):
        from courseware.tools import verify_official_material_supplement as official
        return official.plain_requests(requests, supplement, body, notes)
    if supplement.manifest.get('schemaVersion') == 'mira.courseware.verifier-context-supplement.v1':
        from courseware.tools import verify_authored_context_links as authored
        return authored.plain_requests(requests, supplement, body, notes)
    from courseware.tools import verify
    result = []
    for request in requests:
        items = deepcopy(request['items'])
        runtime_attachments = {p['attachment'] for item in items for p in item.get('pictures', [])
                               if 'runtimeSha256' in p}
        images = [p for i, p in enumerate(request['images'], 1) if i not in runtime_attachments]
        for item in items:
            item.pop('runtimeSupplement', None)
            if 'pictures' in item:
                item['pictures'] = [p for p in item['pictures'] if 'runtimeSha256' not in p]
                for picture in item['pictures']:
                    if 'attachment' in picture:
                        picture['attachment'] = images.index(request['images'][picture['attachment'] - 1]) + 1
        version = request.get('speechContextVersion', 0)
        result.append(verify._request(request['kind'], items, notes, images=images,
            narration=verify._narration(body, speech_context_version=version) if request['kind'] == 'teaching' else None,
            speech_context_version=version))
    media = supplement.root if supplement.virtual else supplement.root.parents[1] / 'media'
    _require(attach_requests(result, supplement, media, virtual=supplement.virtual) == requests,
             'requests_changed')
    return result


def for_requests(evidence, requests, body, notes):
    if 'runtimeSupplement' not in evidence:
        return None
    if evidence['runtimeSupplement'].get('schemaVersion') == 'mira.courseware.verifier-context-supplement.v1':
        from courseware.tools import verify_authored_context_links as authored
        return authored.for_requests(evidence, requests, body, notes)
    paths = [request['images'][p['attachment'] - 1] for request in requests for item in request['items']
             for p in item.get('pictures', []) if 'runtimeSha256' in p]
    _require(bool(paths), 'runtime_pictures_missing')
    return from_evidence(evidence, Path(paths[0]).parents[3] / 'media', body, notes)


def runtime_picture_hashes(requests, media):
    result = {}
    for request in requests:
        for item in request['items']:
            for picture in item.get('pictures', []):
                if 'officialMaterialSha256' in picture:
                    from courseware.tools import verify_official_material_supplement as official
                    filename = request['images'][picture['attachment'] - 1]
                    result[filename] = official.attachment_hash(picture, filename, media)
                    continue
                if 'runtimeSha256' not in picture:
                    continue
                _require(SHA.fullmatch(str(picture['runtimeSha256'])) and
                         SHA.fullmatch(str(picture.get('runtimeBundleSha256', ''))), 'picture_ref_invalid')
                value = request['images'][picture['attachment'] - 1]
                expected = Path(media).resolve().parent / 'runtime-supplements' / picture['runtimeBundleSha256'] / 'pngs' / ('runtime-' + picture['runtimeSha256'] + '.png')
                _require(Path(value) == expected, 'runtime_picture_path_invalid')
                _require(digest(_regular(expected, expected.parents[1])) == picture['runtimeSha256'], 'png_changed')
                result[value] = picture['runtimeSha256']
    return result


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('body', 'draft', 'notes', 'source', 'receipt', 'out'):
        parser.add_argument('--' + name, type=Path, required=True)
    select = parser.add_mutually_exclusive_group(required=True)
    select.add_argument('--selections', type=Path)
    select.add_argument('--select', action='append', metavar='KIND=ID@SCENE:PHASE,PHASE')
    parser.add_argument('--goal-evidence', type=Path)
    parser.add_argument('--capture-root', type=Path, help='directory containing the original collector PNG filenames')
    parser.add_argument('--interaction-plan', type=Path, help='original plan bytes if its origin file has moved')
    args = parser.parse_args(argv)
    selections = json.loads(args.selections.read_bytes()) if args.selections else []
    for value in args.select or []:
        match = re.fullmatch(r'(speech|teaching)=([A-Za-z0-9_-]+)@([A-Za-z0-9_-]+):([a-z0-9,-]+)', value)
        if not match:
            parser.error('select requires KIND=ID@SCENE:PHASE,PHASE')
        selections.append(dict(zip(('kind', 'id', 'sceneId', 'phases'),
                                   (*match.groups()[:3], match.group(4).split(',')))))
    result = build_bundle(body_path=args.body, draft_path=args.draft, notes_path=args.notes,
        source=args.source, receipt=args.receipt, selections=selections,
        out=args.out, goal_evidence=args.goal_evidence, capture_root=args.capture_root,
        interaction_plan=args.interaction_plan)
    print(json.dumps({'schemaVersion': SCHEMA, 'sha256': result.sha256,
                      'bundle': str(result.root), 'selections': result.manifest['selections']}))


if __name__ == '__main__':
    main()
