"""Portable admission for optional original-audio Native action excerpts.

This is a separate input protocol. Silent v1 collector receipts are never
relabelled, and this module neither invokes a model nor asserts student learning.
"""
import argparse
import base64
import io
from copy import deepcopy
from dataclasses import dataclass
import json
import math
from pathlib import Path, PurePosixPath
import re
from urllib.parse import urlsplit

from courseware.tools import verify_runtime_supplement as legacy

SCHEMA = 'mira.courseware.g7-runtime-supplement.v2'
PRODUCER_SCHEMA = 'mira.courseware.native-action-excerpt.v1'
MODE = 'private-native-original-audio-action-excerpt'
PROMPT = Path(__file__).with_name('prompts') / 'verify_runtime_excerpt.v1.md'
STANDARD = Path(__file__).resolve().parents[2] / 'docs/learning/courseware-standard.md'
POLICY_ID = 'teacher-first-action-demo-handoff.v1'
POLICY_EXCERPT_SHA256 = '34918e245f0a5fb3801cbbb31769d402059ddd1eed5ee36a999a6eaf3e8cec36'
PRODUCER_ENTRYPOINTS = tuple(Path(__file__).with_name('authored_action_excerpt' + suffix)
                             for suffix in ('.py', '.mjs'))
PHASES = {'authored-highlight', 'teacher-first-result', 'original-handoff',
          'player-initial', 'player-result', 'after-errors', 'after-round-success',
          'level-complete', 'level-2-initial', 'level-3-initial', 'level-step-cue', 'level-entry-cue'}
ID = re.compile(r'[A-Za-z0-9_-]{1,180}\Z')

canonical = legacy.canonical
digest = legacy.digest


def require(value, code):
    if not value:
        raise ValueError('runtime_excerpt_' + code)


def _excerpt_order_interval(clock, epoch):
    require(isinstance(clock, dict), 'action_trace_clock_missing')
    monotonic, origin, wall, sequence = (clock.get(key) for key in ('monotonicMs', 'originMs', 'wallMs', 'sequence'))
    anchors = clock.get('anchor')
    require(number(monotonic) and number(origin) and origin > 0 and origin + monotonic == epoch
            and type(sequence) is int and 0 < sequence < 2**53 and type(wall) is int and abs(wall) < 2**53
            and isinstance(anchors, list) and len(anchors) == 2, 'action_trace_clock_uncalibrated')
    for tick in anchors:
        require(isinstance(tick, dict) and type(tick.get('wallMs')) is int and abs(tick['wallMs']) < 2**53
                and number(tick.get('beforeMs')) and number(tick.get('afterMs'))
                and 0 <= tick['beforeMs'] <= tick['afterMs'] <= monotonic
                and tick['afterMs'] - tick['beforeMs'] <= 0.5, 'action_trace_clock_uncalibrated')
    require(anchors[0]['wallMs'] < anchors[1]['wallMs'] and anchors[0]['afterMs'] <= anchors[1]['beforeMs'],
            'action_trace_clock_anchor_order')
    low = max(wall - 0.2, *(tick['wallMs'] + (monotonic - tick['afterMs']) - 0.2 for tick in anchors))
    high = min(wall + 1.2, *(tick['wallMs'] + (monotonic - tick['beforeMs']) + 0.2 for tick in anchors))
    require(low <= high, 'action_trace_wall_clock_changed')
    return low, high


def _native_frame_clock(frame_clock, document_key):
    require(isinstance(frame_clock, dict) and frame_clock.get('basis') == 'native-frame-monotonic-roundtrip-v1'
            and frame_clock.get('childKey') == document_key and isinstance(frame_clock.get('parentKey'), str)
            and frame_clock['parentKey'] and frame_clock['parentKey'] != document_key
            and isinstance(frame_clock.get('samples'), list) and len(frame_clock['samples']) == 12,
            'action_trace_frame_clock_missing')
    low, high = -math.inf, math.inf
    previous_child, previous_parent = 0, 0
    for position, sample in enumerate(frame_clock['samples'], 1):
        require(isinstance(sample, dict), 'action_trace_frame_clock_changed')
        cs, cr, pr, ps = (sample.get(key) for key in ('childSentMs', 'childReceivedMs', 'parentReceivedMs', 'parentSentMs'))
        require(type(sample.get('id')) is int and sample['id'] == position
                and sample.get('childKey') == document_key and sample.get('parentKey') == frame_clock['parentKey']
                and all(number(ms) for ms in (cs, cr, pr, ps))
                and previous_child <= cs <= cr and previous_parent <= pr <= ps, 'action_trace_frame_clock_changed')
        low, high = max(low, ps - cr - 0.2), min(high, pr - cs + 0.2)
        previous_child, previous_parent = cr, ps
    require(low <= high, 'action_trace_frame_clock_no_offset')
    return low, high


def _native_order_interval(clock, epoch, offsets):
    require(isinstance(clock, dict) and number(clock.get('monotonicMs')) and clock['monotonicMs'] >= 0
            and number(clock.get('originMs')) and clock['originMs'] > 0
            and clock['originMs'] + clock['monotonicMs'] == epoch
            and type(clock.get('sequence')) is int and 0 < clock['sequence'] < 2**53,
            'action_trace_clock_uncalibrated')
    return clock['monotonicMs'] + offsets[0] - 0.1, clock['monotonicMs'] + offsets[1] + 0.1


def _native_end_precedes_message(before, after, channel_id, child_offset_high):
    ended, message = before['observed'], after['observed']
    sent, received = ended.get('nativeEndMarker'), message.get('priorNativeEndMarker')
    clock = ended['orderClock']
    return (before['kind'] == 'speech-ended' and after['kind'] == 'native-message'
            and ended.get('isTrusted') is True and message.get('messageIsTrusted') is True
            and message.get('sourceIsParent') is True and isinstance(sent, dict) and isinstance(received, dict)
            and isinstance(channel_id, str) and bool(channel_id)
            and isinstance(ended.get('clipId'), str) and bool(ended['clipId'])
            and sent == {'channelId': channel_id, 'clipId': ended['clipId'], 'nativeDocumentKey': ended['orderDocumentKey'],
                         'nativeSequence': clock['sequence'], 'nativeMonotonicMs': clock['monotonicMs']}
            and all(received.get(key) == value for key, value in sent.items())
            and received.get('childDocumentKey') == message['orderDocumentKey']
            and type(received.get('childSequence')) is int
            and 0 < received['childSequence'] < message['orderClock']['sequence']
            and number(received.get('childMonotonicMs'))
            and 0 <= received['childMonotonicMs'] <= message['orderClock']['monotonicMs']
            and received['childMonotonicMs'] + child_offset_high + 0.1 >= clock['monotonicMs'] - 0.1)

def number(value):
    return type(value) in (int, float) and math.isfinite(value)


def sha(value):
    return isinstance(value, str) and legacy.SHA.fullmatch(value) is not None


def file_pin(pin, raw):
    require(isinstance(pin, dict) and set(pin) == {'path', 'sha256', 'byteSize'}
            and isinstance(pin['path'], str) and sha(pin['sha256'])
            and type(pin['byteSize']) is int and pin['byteSize'] == len(raw)
            and pin['sha256'] == digest(raw), 'file_binding_changed')


def standard_context(raw):
    lines = raw.splitlines(keepends=True)
    matches = [line for line in lines if digest(line) == POLICY_EXCERPT_SHA256]
    require(len(matches) == 1, 'standard_excerpt_changed')
    excerpt = matches[0]
    return {'id': POLICY_ID, 'section': 8, 'sourceSha256': digest(raw),
            'byteOffset': raw.index(excerpt), 'byteSize': len(excerpt),
            'excerptSha256': digest(excerpt), 'text': excerpt.decode('utf-8')}


def pcm_metadata(raw):
    # Producer and admission must interpret the same immutable paid bytes. Its
    # reader reuses voice._validate_wav and registers the existing streaming
    # RIFF exception without accepting ordinary truncated WAVs.
    from courseware.tools.authored_action_excerpt import pcm_metadata as read_pcm
    try:
        return read_pcm(raw)
    except ValueError as exc:
        raise ValueError('runtime_excerpt_wave_invalid') from exc


def _scope(body, notes, selections, captures, goal_evidence=None):
    from courseware.tools import verify, verify_delta, verify_linked_context
    scenes = body['scenes']
    by_id = {s['id']: s for s in scenes}
    ordered = verify_linked_context.scenes(legacy._normalized(body))
    require(isinstance(selections, list) and selections, 'selections_empty')
    seen = set()
    for row in selections:
        require(isinstance(row, dict) and set(row) == {'kind', 'id', 'sceneId', 'captureIds'}
                and row['kind'] in ('speech', 'teaching')
                and row['sceneId'] in by_id and by_id[row['sceneId']]['type'] in ('slide', 'interactive')
                and isinstance(row['captureIds'], list) and row['captureIds']
                and all(isinstance(k, str) and k in captures for k in row['captureIds'])
                and len(set(row['captureIds'])) == len(row['captureIds']), 'selection_invalid')
        key = row['kind'], row['id']
        require(key not in seen, 'selection_duplicate')
        seen.add(key)
        require(all(captures[k]['sceneId'] == row['sceneId'] for k in row['captureIds']),
                'capture_scene_mismatch')
        if row['kind'] == 'speech':
            found = [(i, a) for i, s in enumerate(scenes) for a in s.get('actions', [])
                     if a.get('type') == 'speech' and a.get('id') == row['id']]
            require(len(found) == 1, 'speech_missing_or_ambiguous')
            index = found[0][0]
            allowed = {scenes[index]['id']}
            allowed.update(scenes[r['targetSceneNumber'] - 1]['id']
                           for r in ordered[index]['cueSpeechReferences']
                           if r['sourceSceneNumber'] == index + 1 and r['speechId'] == row['id'])
            require(row['sceneId'] in allowed, 'speech_scene_mismatch')
            require(all(captures[k]['phase'] not in ('level-step-cue', 'level-entry-cue')
                        or captures[k]['speechActionId'] == row['id']
                        for k in row['captureIds']), 'level_step_picture_wrong_speech')
        else:
            require(isinstance(goal_evidence, dict)
                    and row['id'] in {g['id'] for g in verify._teaching_items(notes)},
                    'goal_requires_bound_citation_evidence')
            require(goal_evidence.get('notesSha256') == verify.body_hash(notes)
                    and goal_evidence.get('reviewedBodySha256') == verify.body_hash(body),
                    'goal_evidence_binding_changed')
            verdicts = goal_evidence.get('verdicts', goal_evidence.get('deltaVerdicts', []))
            matches = [v for v in verdicts if v.get('id') == row['id'] and 'taughtAt' in v]
            require(len(matches) == 1, 'goal_citation_missing')
            cited = verify_delta._cited_scenes(matches[0]['taughtAt'], len(scenes), 2)
            require(cited is not None and scenes.index(by_id[row['sceneId']]) + 1 in cited,
                    'goal_scene_mismatch')


def _input_bindings(report, raw_inputs, snapshots):
    binding = report.get('sourceBinding', {})
    require(set(binding) == {'source', 'work', 'draft', 'body', 'lines', 'notes', 'files',
                             'snapshotSha256', 'normalizedAuthoredBodySha256'}, 'source_binding_invalid')
    source, work = (PurePosixPath(binding[k]) for k in ('source', 'work'))
    require(source.is_absolute() and work.is_absolute() and '..' not in source.parts + work.parts,
            'source_origin_invalid')
    require(binding['draft']['path'] == str(work / 'draft.json')
            and binding['lines']['path'] == str(work / 'lines.json')
            and binding['notes']['path'] == str(source / 'official-notes.json'), 'input_origin_changed')
    for key in ('draft', 'body', 'lines', 'notes'):
        file_pin(binding[key], raw_inputs[key])
        require(snapshots.get(binding[key]['path']) == raw_inputs[key], 'snapshot_input_changed')
    files = binding['files']
    require(isinstance(files, list) and len({r['path'] for r in files}) == len(files)
            and set(snapshots) == {r['path'] for r in files}
            and digest(canonical(files)) == binding['snapshotSha256'], 'snapshot_changed')
    explicit = {binding[k]['path'] for k in ('draft', 'body', 'lines', 'notes')}
    body_media = PurePosixPath(binding['body']['path']).parent / 'media'
    for row in files:
        origin = PurePosixPath(row['path'])
        require(origin.is_absolute() and '..' not in origin.parts
                and (origin.is_relative_to(source) or origin.is_relative_to(work)
                     or str(origin) in explicit or origin.is_relative_to(body_media)), 'snapshot_origin_invalid')
        file_pin(row, snapshots[row['path']])
    original = legacy._body(json.loads(raw_inputs['body']))
    draft = legacy._body(json.loads(raw_inputs['draft']))
    require(legacy._normalized(draft) == legacy._normalized(original)
            and digest(canonical(legacy._normalized(original))) == binding['normalizedAuthoredBodySha256'],
            'authored_body_changed')
    return original


def _recordings(report, original, snapshots):
    scenes = {s['id']: s for s in original['scenes']}
    result = {}
    for row in report.get('originalRecordings', []):
        require(set(row) == {'kind', 'sceneId', 'actionId', 'actionOrdinal', 'actionSha256',
                             'textSha256', 'audioPath', 'servedAudioPath', 'wave', 'pcm'}
                and row['kind'] in ('speech', 'demoRecording') and row['sceneId'] in scenes,
                'recording_invalid')
        actions = scenes[row['sceneId']]['actions']
        ordinal = row['actionOrdinal']
        require(type(ordinal) is int and 1 <= ordinal <= len(actions), 'recording_action_missing')
        action = actions[ordinal - 1]
        require(action['id'] == row['actionId'] and digest(canonical(action)) == row['actionSha256'],
                'recording_action_changed')
        require(isinstance(row['audioPath'], str) and row['audioPath'].startswith('/api/classroom-media/')
                and '..' not in PurePosixPath(row['audioPath']).parts
                and PurePosixPath(row['audioPath']).name == PurePosixPath(row['wave']['path']).name,
                'recording_path_invalid')
        fixture_id = report.get('fixture', {}).get('classroomId')
        require(isinstance(fixture_id, str) and ID.fullmatch(fixture_id)
                and row['servedAudioPath'] == '/api/classroom-media/' + fixture_id
                    + '/audio/' + row['wave']['sha256'] + '.wav',
                'recording_projection_changed')
        if row['kind'] == 'speech':
            require(action['type'] == 'speech' and row['textSha256'] == digest(action['text'].encode())
                    and action.get('audioUrl') == action.get('audioId') == row['audioPath'],
                    'recording_text_changed')
            filename_sha = re.search(r'([a-f0-9]{64})\.wav\Z', row['audioPath'])
            require(filename_sha is not None and filename_sha[1] == row['wave']['sha256'],
                    'original_pcm_filename_changed')
        else:
            require(action['type'] == 'widget_setState' and action.get('demoRecording') is not None
                    and row['textSha256'] is None
                    and action['demoRecording'].get('audioUrl') == row['audioPath']
                    and action['demoRecording'].get('sha256') == row['wave']['sha256'],
                    'demo_recording_invalid')
        raw = snapshots.get(row['wave']['path'])
        require(raw is not None, 'recording_not_snapshotted')
        file_pin(row['wave'], raw)
        require(row['pcm'] == pcm_metadata(raw), 'recording_pcm_changed')
        key = row['sceneId'], row['actionId']
        require(key not in result, 'recording_duplicate')
        result[key] = row
    require(bool(result), 'recordings_empty')
    return result


def _producer_sources(report, raws, *, live=False):
    tools = report.get('producer', {}).get('tools')
    require(isinstance(tools, list) and tools and len({r['path'] for r in tools}) == len(tools)
            and set(raws) == {r['path'] for r in tools}, 'producer_sources_missing')
    names = {}
    for pin in tools:
        file_pin(pin, raws[pin['path']])
        names.setdefault(PurePosixPath(pin['path']).name, []).append(pin)
    for registered in PRODUCER_ENTRYPOINTS:
        require(len(names.get(registered.name, [])) == 1, 'producer_unregistered')
        if live:
            require(legacy._regular(registered) == raws[names[registered.name][0]['path']],
                    'producer_source_changed')


def _audio_events(events):
    require(isinstance(events, list) and events and all(isinstance(e, dict) for e in events),
            'audio_raw_events_invalid')
    trusted = [e for e in events if e.get('trusted') is True]
    playing = next((e for e in trusted if e.get('type') == 'playing'), None)
    ended = next((e for e in trusted if e.get('type') == 'ended'), None)
    require(playing is not None and ended is not None
            and not any(e.get('type') in ('error', 'abort') for e in trusted), 'audio_raw_events_invalid')
    initial_seeking, initial_seeked = None, False
    for event in [e for e in trusted if e.get('type') in ('seeking', 'seeked')]:
        initial = (number(event.get('time')) and event['time'] <= .05
                   and number(event.get('ms')) and number(playing.get('ms'))
                   and event['ms'] <= playing['ms'] + 75)
        if (initial and trusted.index(event) < trusted.index(playing)
                and event['type'] == 'seeking' and initial_seeking is None and not initial_seeked):
            initial_seeking = event
        elif initial and event['type'] == 'seeked' and initial_seeking is not None and not initial_seeked:
            initial_seeked = True
        else:
            require(False, 'unexpected_audio_seek')
    require(initial_seeking is None or initial_seeked, 'startup_seek_incomplete')
    for event in trusted:
        if (event.get('type') == 'pause' and all(number(e.get('ms')) for e in (event, playing, ended))
                and event['ms'] >= playing['ms'] and event['ms'] < ended['ms']
                and number(event.get('time')) and number(event.get('duration'))):
            require(event['time'] >= event['duration'] - .02, 'premature_audio_pause')


def _audio_source(clip, recording, raw):
    observation = clip.get('sourceObservation', {})
    require(set(observation) == {'src', 'bytesSha256', 'bindingBasis'}
            and observation['bytesSha256'] == recording['wave']['sha256']
            and isinstance(observation['src'], str), 'audio_source_unobserved')
    src, basis = observation['src'], observation['bindingBasis']
    if src.startswith('blob:'):
        require(basis in ('observed-response-blob-map', 'embedded-bytes-in-served-document'),
                'audio_blob_binding_invalid')
    elif src.startswith('data:'):
        require(basis == 'embedded-bytes-in-served-document', 'audio_embedded_binding_invalid')
        header, separator, payload = src.partition(',')
        require(separator and header in ('data:audio/wav;base64', 'data:audio/x-wav;base64'),
                'audio_embedded_format_invalid')
        try:
            decoded = base64.b64decode(payload, validate=True)
        except ValueError as exc:
            raise ValueError('runtime_excerpt_audio_embedded_invalid') from exc
        require(decoded == raw, 'audio_embedded_bytes_changed')
    else:
        parsed = urlsplit(src)
        require(basis == 'declared-http-resource' and parsed.scheme in ('http', 'https')
                and parsed.hostname in ('127.0.0.1', 'localhost', '::1')
                and parsed.path == recording['servedAudioPath'], 'audio_http_binding_invalid')


def _visibility(value, capture, action):
    require(isinstance(value, dict) and value.get('sceneId') == capture['sceneId']
            and value.get('actionId') == action['id']
            and value.get('actionOrdinal') == capture['triggerActionOrdinal']
            and value.get('actionSha256') == capture['triggerActionSha256']
            and value.get('target') == action.get('target')
            and value.get('schemaVersion') == 'mira.courseware.teaching-target-visibility.v1'
            and value.get('mode') == 'private-source-action-geometry-only'
            and value.get('formalVoicedG6') is False
            and value.get('actualStudentAcceptance') is False, 'highlight_binding_changed')
    witness = value.get('witness', {})
    present = witness.get('highlightPresent')
    truthful = (present is True and value.get('status') == 'observed' and value.get('passed') is True
                or present is False and value.get('status') == 'pending' and value.get('passed') is False
                and value.get('reason') == 'authored_highlight_not_observed')
    require(truthful and witness.get('iframeTitle') == capture['iframeTitle']
            and witness.get('targetCount') == 1
            and not witness.get('measurementError'), 'highlight_not_observed')
    before, after = witness.get('before', {}), witness.get('after', {})
    require(number(before.get('timeOriginMs')) and before['timeOriginMs'] > 0
            and before.get('timeOriginMs') == after.get('timeOriginMs'), 'highlight_document_changed')
    for state in (before, after):
        phase = None
        if state.get('level') == 0:
            if (state.get('auto') is True and state.get('autoLoop') is True
                    and state.get('state') == 'play' and state.get('paused') is True
                    and state.get('progress') == 0):
                phase = 'initial'
            elif (state.get('auto') is True and state.get('autoLoop') is True
                    and state.get('state') == 'between' and number(state.get('progress'))
                    and state['progress'] > 0 and state.get('firstDemoObserved') is True):
                phase = 'first-result'
            elif (state.get('auto') is False and state.get('state') == 'play'
                    and state.get('paused') is False and state.get('progress') == 0
                    and state.get('score') == 0 and state.get('stars') == []):
                phase = 'handoff'
        require(phase is not None and phase == value.get('phase'), 'highlight_phase_unobserved')
    geometry = witness.get('geometry', {})
    bounds, visible = geometry.get('bounds', {}), geometry.get('visible', {})
    require(all(number(r.get(k)) for r in (bounds, visible) for k in ('left', 'top', 'width', 'height'))
            and bounds['width'] > 0 and bounds['height'] > 0
            and all(abs(visible[k] - bounds[k]) <= .5 for k in ('left', 'top', 'width', 'height')),
            'highlight_clipped')


def _level_sequence_source(excerpt, original, scene, prefix):
    from courseware.tools.authored_action_excerpt import select_level_sequences
    interaction = excerpt.get('interaction') or {}
    plan = interaction.get('plan')
    if plan is None:
        require('levelPlayback' not in excerpt, 'unexpected_level_playback')
        return None
    from courseware.tools.prevoice_native_preview import validate_interaction_plan
    plan = validate_interaction_plan(plan, original, [scene['id']], allow_aim=True)
    scope = {'sceneId': scene['id'], 'throughOrdinal': len(prefix)}
    proposed = excerpt.get('levelPlayback', {}).get('source', {}).get('entryCaptures', [])
    require(isinstance(proposed, list) and len(proposed) <= 99
            and all(isinstance(row, dict) and set(row) == {'level', 'cueId'}
                    and type(row['level']) is int and 0 <= row['level'] < 99
                    and isinstance(row['cueId'], str) for row in proposed), 'level_entry_selection_invalid')
    entries = [(scene['id'], f"{row['level'] + 1}:{row['cueId']}") for row in proposed]
    selected = select_level_sequences(original, [scope], plan, entries)[0]
    source = selected.get('levelSequence')
    level = excerpt.get('levelPlayback')
    if source is None:
        require(level is None, 'unexpected_level_playback')
        return None
    require(isinstance(level, dict) and set(level) in ({'source', 'entry'}, {'source', 'entry', 'final'})
            and level['source'] == source and not any(key in excerpt for key in
                ('gameCueObservations', 'firstGameGoal', 'replayAfterHandoff', 'replayAfterErrors')),
            'level_playback_source_changed')
    return source


def _matches_level_cue_role(source, level, role, progress, cue_id):
    if role == 'entry' and any(row['level'] == level and row['cueId'] != cue_id
                               for row in source.get('entryCaptures', [])):
        return False
    roles = source.get('levelCueRoles')
    if roles is None:
        return (cue_id == 'praise') == (role == 'completion')
    if not 0 <= level < len(roles):
        return False
    current = roles[level]
    if role == 'completion':
        return cue_id == current['praise']
    steps = current['steps']
    if role == 'entry':
        return cue_id == (steps[0] if steps else current['goal'])
    return 0 <= progress < len(steps) and cue_id == steps[progress]


def _falling_tile_round(state, levels):
    if levels is None:
        return
    level, observed = state.get('level'), state.get('fallingTileRound')
    require(type(level) is int and 0 <= level < len(levels) and type(observed) is dict
            and set(observed) == {'pieces', 'bottom', 'index'}, 'falling_tile_round_unobserved')
    expected = levels[level]
    index = observed['index']
    require(type(index) is int and 0 <= index <= len(expected['pieces'])
            and index == state.get('progress') == state.get('roundIndex')
            and state.get('roundCount') == len(expected['pieces'])
            and legacy.canonical(observed['pieces']) == legacy.canonical(expected['pieces'])
            and legacy.canonical(observed['bottom']) == legacy.canonical(expected['bottom']),
            'falling_tile_round_changed')


def _level_cue(row, source, scene_id, level, role, progress, after, recording_map, document_key, native_clips, snapshots):
    extra = ({'pictureCaptureId'} if role in ('step', 'entry') and isinstance(row, dict)
             and 'pictureCaptureId' in row else set())
    require(isinstance(row, dict) and set(row) == {'source', 'role', 'level', 'signal', 'ready', 'playing',
        'ended', 'sourceObservation'} | extra and row['role'] == role and type(row['level']) is int and row['level'] == level,
        'level_cue_invalid')
    binding = row['source']
    require(isinstance(binding, dict) and binding in source['cueBindings']
            and _matches_level_cue_role(source, level, role, progress, binding['cueId']), 'level_cue_binding_changed')
    recording = recording_map.get((scene_id, binding['actionId']))
    require(recording is not None and recording['actionOrdinal'] == binding['ordinal']
            and recording['actionSha256'] == binding['actionSha256'], 'level_cue_recording_missing')
    signal, ready, playing, ended = (row[key] for key in ('signal', 'ready', 'playing', 'ended'))
    require(all(isinstance(event, dict) and number(event.get('epochMs')) for event in (signal, ready, playing, ended))
            and after <= playing['epochMs'] <= signal['epochMs'] <= ended['epochMs'] <= ready['epochMs']
            and playing['epochMs'] < ended['epochMs'], 'level_cue_clock_order_changed')
    for event, status in ((signal, 'playing'), (ready, 'ready')):
        state = event.get('state', {})
        require(event.get('kind') == 'game-cue' and event.get('cueId') == binding['cueId']
                and event.get('status') == status and event.get('fromChild') is True
                and event.get('sceneId', scene_id) == state.get('sceneId', scene_id) == scene_id
                and event.get('actionId', binding['actionId']) == state.get('actionId', binding['actionId']) == binding['actionId']
                and event.get('documentKey') == state.get('documentKey') == document_key
                and number(event.get('timeOriginMs')) and event['timeOriginMs'] > 0
                and event['timeOriginMs'] == state.get('timeOriginMs') == signal['timeOriginMs']
                and number(event.get('ms')) and event['epochMs'] == event['timeOriginMs'] + event['ms']
                and type(state.get('level')) is int and state['level'] == level
                and state.get('documentVisible') is True
                and all(state.get(key) is False for key in ('auto', 'autoLoop', 'paused')),
                'level_cue_state_or_document_changed')
        _falling_tile_round(state, source.get('fallingTileLevels'))
        if role == 'completion':
            require((state.get('state') == 'between' or state.get('state') == 'play' and state.get('completionPending') is True)
                    and type(state.get('roundCount')) is int and state['roundCount'] > 0
                    and state.get('roundIndex') == state.get('progress') == state['roundCount']
                    and state['roundCount'] == signal['state']['roundCount'], 'level_praise_before_completion')
            if 'orchardCompletion' in state:
                _orchard_completion(state, signal['state'].get('orchardCompletion'))
        else:
            require(state.get('state') == 'play' and state.get('progress') == progress
                    and (state.get('levelFailures') == 0 if role == 'entry' else
                         state.get('roundIndex') == progress and progress < state.get('roundCount', 0)),
                    'level_instruction_wrong_progress')
    wave = snapshots[recording['wave']['path']]
    _audio_source({'sourceObservation': row['sourceObservation']}, recording, wave)
    events = ended.get('events')
    _audio_events(events)
    for raw, kind in ((playing, 'playing'), (ended, 'ended')):
        event = raw.get('event', {})
        origin = raw.get('timeOriginMs')
        require(raw.get('kind') == 'audio' and raw.get('sceneId', scene_id) == scene_id
                and raw.get('actionId', binding['actionId']) == binding['actionId']
                and number(origin) and origin > 0 and number(event.get('ms')) and raw['epochMs'] == origin + event['ms']
                and (raw.get('fromChild') is True and raw.get('documentKey') == document_key and origin == signal['timeOriginMs']
                     or raw.get('fromChild') is False and any(c['sourceDocumentKey'] == raw.get('documentKey')
                         and any(e.get('type') == 'playing' and number(e.get('ms'))
                             and abs(c['startedEpochMs'] - e['ms'] - origin) <= .01 for e in c['events'])
                         for c in native_clips.values()))
                and [e for e in events if e.get('type') == kind and e.get('trusted') is True] == [event]
                and raw.get('src') == row['sourceObservation']['src']
                and number(raw.get('initialTime')) and 0 <= raw['initialTime'] <= .05, 'level_cue_audio_changed')
        if raw['src'].startswith('data:'):
            require(base64.b64decode(raw['src'].split(',', 1)[1], validate=True) == wave, 'level_cue_pcm_changed')
        elif raw['src'].startswith('blob:') and 'embeddedBytes' in raw:
            require(base64.b64decode(raw['embeddedBytes'], validate=True) == wave, 'level_cue_pcm_changed')
        else:
            require(urlsplit(raw.get('mappedSource', '')).path == recording['servedAudioPath'], 'level_cue_pcm_changed')
    require(isinstance(playing.get('clipId'), str) and playing['clipId'] and playing['clipId'] == ended.get('clipId')
            and all(playing.get(k) == ended.get(k) for k in ('documentKey', 'timeOriginMs', 'fromChild'))
            and all(e.get('muted') is False and number(e.get('rate')) and e['rate'] > 0 for e in events if e.get('trusted') is True)
            and number(playing['event'].get('duration'))
            and abs(playing['event']['duration'] * 1000 - recording['pcm']['durationMs']) <= 1
            and number(ended['event'].get('time')) and ended['event']['time'] >= recording['pcm']['durationMs']/1000 - .02,
            'level_cue_audio_not_natural')
    return ready['epochMs']


def _level_step_links(excerpt):
    playback = excerpt.get('levelPlayback', {})
    advances = [(item.get('advance') or {}) for item in (excerpt.get('interaction') or {}).get('trustedInputs', [])]
    rows = [cue for group in [*advances, playback.get('final', {})] for cue in group.get('stepCues', [])
            if 'pictureCaptureId' in cue]
    expected_entries = playback.get('source', {}).get('entryCaptures', [])
    entries = [group.get('entry') for group in [playback, *advances]]
    linked_entries = [row for row in entries if row and 'pictureCaptureId' in row]
    require([{'level': row['level'], 'cueId': row['source']['cueId']} for row in linked_entries]
            == expected_entries, 'level_entry_pictures_changed')
    rows.extend(linked_entries)
    require(all(isinstance(row['pictureCaptureId'], str) and ID.fullmatch(row['pictureCaptureId']) for row in rows)
            and len({row['pictureCaptureId'] for row in rows}) == len(rows), 'level_step_picture_duplicate')
    return {row['pictureCaptureId']: row for row in rows}


def _level_step_picture(capture, cue, recording, doc):
    value, window = capture.get('levelStep', {}), capture['captureWindow']
    signal, playing, ended = cue['signal'], cue['playing'], cue['ended']
    expected_role = 'entry' if capture.get('phase') == 'level-entry-cue' else 'step'
    require(cue.get('role') == expected_role and capture.get('speechActionId') == cue['source']['actionId']
            and (expected_role != 'entry' or value.get('progress') == 0)
            and capture.get('recordingSha256') == recording['wave']['sha256']
            and set(value) == {'cueId', 'level', 'progress', 'signalEpochMs', 'documentKey', 'timeOriginMs',
                               'before', 'after', 'profile'}
            and value['cueId'] == cue['source']['cueId'] and value['level'] == cue['level']
            and value['progress'] == signal['state']['progress'] and value['signalEpochMs'] == signal['epochMs']
            and value['documentKey'] == signal['documentKey'] == doc
            and value['timeOriginMs'] == signal['timeOriginMs']
            and playing['epochMs'] <= window['beforeEpochMs'] <= window['afterEpochMs'] <= ended['epochMs'],
            'level_step_picture_scope_changed')
    for state, at in ((value['before'], window['beforeEpochMs']), (value['after'], window['afterEpochMs'])):
        require(state.get('epochMs') == at >= signal['epochMs'] and state.get('documentKey') == doc
                and state.get('timeOriginMs') == value['timeOriginMs'] and state.get('documentVisible') is True
                and state.get('level') == value['level'] and state.get('roundIndex') == state.get('progress') == value['progress']
                and state.get('state') == 'play'
                and all(state.get(k) is False for k in ('auto', 'autoLoop', 'paused')), 'level_step_picture_state_changed')
    if 'fallingTileRound' in signal['state']:
        observed = signal['state']['fallingTileRound']
        levels = [None] * value['level'] + [observed]
        for state in (value['before'], value['after']):
            _falling_tile_round(state, levels)
    profile = value['profile']
    require(profile.get('passed') is True and profile.get('outerViewport') == [640, 360]
            and len(profile.get('frames', [])) == 2 and profile['frames'][-1].get('childViewport') == [640, 300]
            and profile['frames'][-1].get('classroomIframe') is True, 'level_step_picture_profile_changed')
    return {'actionId': recording['actionId'], 'actionSha256': recording['actionSha256'],
            'sha256': recording['wave']['sha256'], 'startedEpochMs': playing['epochMs'],
            'endedEpochMs': ended['epochMs'], 'playbackRate': playing['event']['rate'], 'muted': playing['event']['muted'],
            'pathBinding': 'stock-private-pcm-url-projection', 'sourceObservation': cue['sourceObservation']}


def _level_won(state, level, result):
    stars, wins = state.get('stars'), state.get('levelWins')
    require(state.get('state') == result and type(state.get('level')) is int and state['level'] == level
            and all(state.get(k) is False for k in ('auto', 'autoLoop', 'paused'))
            and type(state.get('levels')) is int and state['levels'] > level
            and type(state.get('roundCount')) is int and state['roundCount'] > 0
            and state.get('roundIndex') == state.get('progress') == state['roundCount']
            and number(state.get('score')) and state['score'] > 0
            and isinstance(stars, list) and len(stars) > level and type(stars[level]) is int and stars[level] > 0
            and isinstance(wins, list) and wins.count(f'win:{level + 1}:{stars[level]}') == 1,
            'level_result_not_a_real_win')


def _level_interaction(excerpt, source, document_key, inputs, recordings, snapshots):
    sid = excerpt['sceneId']
    playback = excerpt['levelPlayback']
    prefix_clips = {row['actionId']: row for row in excerpt['playback']['clips']}
    handoff = [r for r in excerpt['actionTrace'] if r['kind'] == 'native-message'
               and r['sourceActionId'] == source['handoffActionId']]
    require(len(handoff) == 1, 'level_handoff_unobserved')

    def cue(row, level, role, progress, after):
        return _level_cue(row, source, sid, level, role, progress, after, recordings,
                          document_key, prefix_clips, snapshots)

    level = 0
    since = cue(playback['entry'], level, 'entry', 0, handoff[0]['observed']['epochMs'])
    first = playback['entry']
    require(all(c['endedEpochMs'] <= first['playing']['epochMs'] or c['startedEpochMs'] >= first['ended']['epochMs']
                for c in prefix_clips.values()), 'level_entry_overlaps_teacher')
    total = first['signal']['state'].get('levels')
    require(type(total) is int and total >= 2, 'level_count_unobserved')
    if 'levelCueRoles' in source:
        require(total == len(source['levelCueRoles']), 'level_count_differs_from_compiled_audio')
    level_inputs = []

    def completed(row, step_cues, state, result):
        _level_won(state, level, result)
        require(state['levels'] == total and isinstance(step_cues, list)
                and len(step_cues) == (state['roundCount'] - 1 if source['stepVoiceLead'] else 0),
                'level_step_cues_incomplete')
        after = since
        for progress, observation in enumerate(step_cues, 1):
            after = cue(observation, level, 'step', progress, after)
            edge = [r for r in level_inputs if r['before'].get('progress') == progress - 1
                    and r['after'].get('progress') == progress]
            require(len(edge) == 1 and edge[0]['before']['timeOriginMs'] + edge[0]['down']['ms']
                    <= observation['playing']['epochMs'], 'level_step_cue_without_trusted_progress')
            edge_time = edge[0]['before']['epochMs']
            require(all(_earliest_aim_input(r) >= after for r in level_inputs
                        if r['before']['epochMs'] > edge_time), 'level_step_input_before_ready')
        ready = cue(row, level, 'completion', state['roundCount'], after)
        require(level_inputs and level_inputs[-1]['before']['timeOriginMs'] + level_inputs[-1]['down']['ms']
                <= row['playing']['epochMs'] <= ready <= state['epochMs'],
                'level_praise_not_before_transition')
        require(row['signal']['state']['roundCount'] == state['roundCount']
                and row['signal']['state']['score'] == state['score'], 'level_praise_result_changed')
        if 'orchardCompletion' in state:
            _orchard_completion(state, row['signal']['state'].get('orchardCompletion'))
        return ready

    for row in inputs:
        before, after = row['before'], row['after']
        for observed in (before, after):
            _falling_tile_round(observed, source.get('fallingTileLevels'))
        require(before.get('level') == level and before.get('levels') == after.get('levels') == total
                and before.get('documentKey') == after.get('documentKey') == document_key
                and number(before.get('timeOriginMs')) and before['timeOriginMs'] > 0
                and before['timeOriginMs'] == after.get('timeOriginMs') and _earliest_aim_input(row) >= since
                and before['epochMs'] <= before['timeOriginMs'] + row['down']['ms']
                <= before['timeOriginMs'] + row['up']['ms'] <= after['epochMs'],
                'level_trusted_input_clock_or_scope_changed')
        if 'advance' not in row:
            require(after.get('level') == level, 'level_changed_without_next_touch')
            if 'marbleAimLevels' in source:
                require('marbleAim' in row or after.get('progress') == before.get('progress'), 'marble_unobserved_lock')
            level_inputs.append(row)
            continue
        advance = row['advance']
        require(isinstance(advance, dict) and set(advance) == {'selector', 'frameDepth', 'geometry',
                'praise', 'entry', 'stepCues'} and advance['selector'] ==
                '#gcard button#g-next, body > button#g-next[data-mira-student-activity-card-action]'
                and advance['frameDepth'] == 2, 'level_next_control_changed')
        geometry = advance['geometry']
        visible, points, point = geometry.get('visible', {}), geometry.get('samplePoints'), row.get('point', {})
        require(geometry.get('samplePointsHit') is True and isinstance(points, list) and len(points) == 9
                and all(number(visible.get(k)) for k in ('left', 'top', 'width', 'height'))
                and visible['width'] >= 44 and visible['height'] >= 44
                and all(isinstance(p, dict) and all(number(p.get(k)) for k in ('x','y')) for p in [point, *points])
                and all(visible['left'] <= p['x'] <= visible['left'] + visible['width']
                     and visible['top'] <= p['y'] <= visible['top'] + visible['height'] for p in [point, *points]),
                'level_next_control_unhittable')
        completed(advance['praise'], advance['stepCues'], before, 'between')
        require(level + 1 < total and type(after.get('level')) is int and after['level'] == level + 1
                and after.get('state') == 'play' and all(after.get(k) is False for k in ('auto','autoLoop','paused'))
                and after.get('progress') == 0 and after.get('levelFailures') == 0
                and after.get('score') == before.get('score') and after.get('levelWins') == before.get('levelWins')
                and isinstance(after.get('stars'), list) and len(after['stars']) > level
                and after['stars'][level] == before['stars'][level], 'level_did_not_advance_once')
        level += 1
        since = cue(advance['entry'], level, 'entry', 0, before['timeOriginMs'] + row['up']['ms'])
        require(advance['entry']['signal']['state'].get('score') == before['score'], 'level_entry_score_changed')
        level_inputs = []
    final = playback.get('final')
    require((final is not None) == (level + 1 == total), 'level_final_evidence_missing_or_unexpected')
    if final is not None:
        require(isinstance(final, dict) and set(final) == {'praise','stepCues','state'}
                and final['state'].get('documentKey') == document_key,
                'level_final_evidence_invalid')
        completed(final['praise'], final['stepCues'], final['state'], 'done')


def _earliest_aim_input(row):
    corrections = row.get('marbleAim', {}).get('corrections', [])
    return (corrections[0] if corrections else row)['before']['epochMs']


def _observed_symbolic_pairs(world, config):
    if 'symbolicPairs' not in config:
        return True
    pairs = world.get('symbolicPairs')
    return (world.get('listenOnly') is True and world.get('stockPairRule') is True
            and type(pairs) is list and all(type(pair) is list and len(pair) == 2
                                          and type(pair[0]) is str and type(pair[1]) is int for pair in pairs)
            and pairs == config['symbolicPairs'])


def _marble_ray(state, config, level):
    w = state.get('marble') or {}
    queue = config['queue']
    canvas = w.get('canvas') or {}
    targets = w.get('targets')
    i = w.get('i')
    require(state.get('state') == 'play' and state.get('level') == level
            and all(state.get(key) is False for key in ('auto', 'autoLoop', 'paused', 'controlsDisabled'))
            and state.get('documentVisible') is True and w.get('air') is False and number(w.get('delay'))
            and w['delay'] <= 0 and w.get('x') == 640 and w.get('y') == 534
            and number(w.get('angle')) and abs(w['angle']) <= .79 and type(w.get('help')) is bool
            and number(w.get('time')) and w['time'] >= 0
            and number(w.get('speed')) and 320 <= w['speed'] <= 720
            and number(w.get('drift')) and 0 <= w['drift'] <= 34
            and type(w.get('width')) is int and 92 <= w['width'] <= 200
            and type(w.get('height')) is int and 82 <= w['height'] <= 128
            and isinstance(w.get('queue'), list) and all(type(value) is (str if 'symbolicPairs' in config else int) for value in w['queue'])
            and w['queue'] == queue and type(i) is int and 0 <= i < len(queue)
            and i == state.get('progress') == state.get('roundIndex')
            and isinstance(targets, list) and len(queue) <= len(targets) <= 8
            and all(type(t.get('value')) is int and type(t.get('used')) is bool and number(t.get('x'))
                    and 225 + w['width']/2 <= t['x'] <= 1055 - w['width']/2 for t in targets)
            and all(w[key] == config[key] for key in ('speed', 'drift', 'width', 'height'))
            and [{'x': t['x'], 'value': t['value']} for t in targets] == config['targets']
            and sum(t['used'] for t in targets) == i and canvas.get('visible') is True
            and all(number(canvas.get(key)) for key in ('left','top','width','height','viewportWidth','viewportHeight'))
            and canvas['width'] > 0 and canvas['height'] > 0, 'marble_aim_state_changed')
    if 'total' in config:
        require(type(w.get('total')) is int and w['total'] == config['total'], 'marble_aim_total_changed')
        matched = [index for index, target in enumerate(targets)
                   if not target['used'] and target['value'] + queue[i] == config['total']]
    else:
        require(_observed_symbolic_pairs(w, config), 'marble_aim_symbolic_pairs_changed')
        value = dict(config['symbolicPairs'])[queue[i]] if 'symbolicPairs' in config else queue[i]
        matched = [index for index, target in enumerate(targets) if not target['used'] and target['value'] == value]
    require(len(matched) == 1, 'marble_target_not_unique')
    index = matched[0]
    target_x, drift, width, height = targets[index]['x'], w['drift'], w['width'], w['height']
    def visible_x(x):
        return canvas['left'] + x / 1280 * canvas['width']
    def visible_y(y):
        return canvas['top'] + y / 720 * canvas['height']
    require(0 <= visible_x(target_x - drift - width/2)
            and visible_x(target_x + drift + width/2) <= canvas['viewportWidth']
            and 0 <= visible_y(229 - height/2) and visible_y(229 + height/2) <= canvas['viewportHeight'],
            'marble_target_not_visible')
    vx = math.sin(w['angle']) * w['speed'] * (.83 if w['help'] else 1)
    x = 640 + math.tan(w['angle']) * 305
    low, high = sorted((x, x + vx * .05))
    worst = max(abs(low - target_x), abs(high - target_x)) + drift
    safe = low >= 225 and high <= 1055 and worst < width/2 + (17 if w['help'] else 3) and all(
        pos == index or t['used'] or worst < max(low - t['x'] - drift, t['x'] - drift - high, 0)
        for pos, t in enumerate(targets))
    direction = 'left' if math.atan2(target_x - 640, 305) < w['angle'] else 'right'
    return index, safe, direction


def _marble_paint(png, width, height, help_target, card=None):
    from PIL import Image
    with Image.open(io.BytesIO(png)) as image:
        require(image.format == 'PNG' and image.size == (width, height), 'marble_paint_png_changed')
        color = bytes([*card['fill'], 255] if card else (249, 213, 138, 255) if help_target else (182, 212, 165, 255))
        pixels = image.convert('RGBA').tobytes()
        count = sum(pixels[i:i+4] == color for i in range(0, len(pixels), 4))
    require(count >= 12 and count * 5 >= width * height, 'marble_not_painted')
    if card:
        ink = bytes([*card['ink'], 255])
        points = [(x, y) for y in range(math.ceil(height * .1), math.floor(height * .9))
                  for x in range(math.ceil(width * .2), math.floor(width * .8))
                  if pixels[(y * width + x) * 4:(y * width + x + 1) * 4] == ink]
        require(len(points) >= 12 and max(x for x, _ in points) - min(x for x, _ in points) + 1 >= 3
                and max(y for _, y in points) - min(y for _, y in points) + 1 >= 7, 'marble_number_ink_missing')
    return count


def _marble_visual(visual, state, index, firing, card=None):
    fields = ('left', 'top', 'width', 'height')
    require(isinstance(visual, dict) and visual.get('index') == index
            and visual.get('documentKey') == state['documentKey']
            and isinstance(visual.get('frames'), list) and len(visual['frames']) == 2,
            'marble_visual_document_changed')
    w = state['marble']
    target_x = w['targets'][index]['x']
    dimensions = card or w
    width, height = dimensions['width'], dimensions['height']
    region = [(target_x - width/2 - w['drift']) / 1280, (229 - height/2) / 720,
              (width + 2 * w['drift']) / 1280, height / 720]
    require(visual.get('region') == region, 'marble_visual_region_changed')
    local = w['canvas']
    bounds = {'left': local['left'] + region[0] * local['width'],
              'top': local['top'] + region[1] * local['height'],
              'width': region[2] * local['width'], 'height': region[3] * local['height']}
    for pos, layer in enumerate(visual['frames']):
        viewport, box, clip = (layer.get(name) for name in ('childViewport', 'contentBox', 'visibleContentBox'))
        require(isinstance(viewport, list) and len(viewport) == 2 and all(number(v) and v > 0 for v in viewport)
                and (pos != 0 or viewport == [local['viewportWidth'], local['viewportHeight']])
                and layer.get('classroomIframe') is (pos == 1)
                and all(isinstance(rect, dict) and all(number(rect.get(k)) for k in fields)
                        and rect['width'] > 0 and rect['height'] > 0 for rect in (box, clip)),
                'marble_visual_frame_changed')
        dx, dy = box['width']/viewport[0], box['height']/viewport[1]
        bounds = {'left': box['left'] + bounds['left'] * dx, 'top': box['top'] + bounds['top'] * dy,
                  'width': bounds['width'] * dx, 'height': bounds['height'] * dy}
        require(bounds['left'] >= clip['left'] - .5 and bounds['top'] >= clip['top'] - .5
                and bounds['left'] + bounds['width'] <= clip['left'] + clip['width'] + .5
                and bounds['top'] + bounds['height'] <= clip['top'] + clip['height'] + .5,
                'marble_visual_outer_clip')
    geometry = visual.get('geometry') or {}
    for part in ('bounds', 'visible'):
        rect = geometry.get(part) or {}
        require(all(number(rect.get(k)) and abs(bounds[k] - rect[k]) <= .5 for k in fields),
                'marble_visual_projection_changed')
    if not firing:
        require('paint' not in visual, 'marble_unexpected_paint')
        return
    paint = visual.get('paint') or {}
    visible = geometry['visible']
    x, y = math.ceil(visible['left']), math.ceil(visible['top'])
    width = math.floor(visible['left'] + visible['width']) - x
    height = math.floor(visible['top'] + visible['height']) - y
    require(width > 0 and height > 0 and x >= 0 and y >= 0 and x + width <= 640 and y + height <= 360
            and paint.get('clip') == {'x': x, 'y': y, 'width': width, 'height': height}
            and isinstance(paint.get('base64'), str) and len(paint['base64']) <= 200000
            and sha(paint.get('sha256')), 'marble_visual_crop_changed')
    try:
        png = base64.b64decode(paint['base64'], validate=True)
        require(digest(png) == paint['sha256'] and _marble_paint(png, width, height, w['help'], card) == paint.get('matchingPixels'),
                'marble_paint_count_changed')
    except (ValueError, OSError) as exc:
        raise ValueError('runtime_excerpt_marble_paint_invalid') from exc


def _marble_input(row, config, level, document_key, since):
    aim = row.get('marbleAim')
    require(isinstance(aim, dict) and set(aim) == {'corrections'}, 'marble_corrections_invalid')
    corrections = aim['corrections']
    require(isinstance(corrections, list) and len(corrections) <= 12
            and all(isinstance(correction, dict) for correction in corrections), 'marble_corrections_invalid')
    for input_row in [*corrections, row]:
        firing = input_row is row
        before, after = input_row.get('before', {}), input_row.get('after', {})
        index, safe, direction = _marble_ray(before, config, level)
        control = input_row.get('marbleControl') or {}
        geometry, point = control.get('geometry') or {}, input_row.get('point') or {}
        visible = geometry.get('visible') or {}
        samples = geometry.get('samplePoints')
        require(control.get('input') == ('action' if firing else direction) and control.get('frameDepth') == 2
                and (not firing or safe) and geometry.get('samplePointsHit') is True
                and isinstance(samples, list) and len(samples) == 9
                and all(number(visible.get(key)) for key in ('left','top','width','height'))
                and visible['width'] >= 44 and visible['height'] >= 44
                and all(isinstance(p, dict) and number(p.get('x')) and number(p.get('y'))
                        and visible['left'] <= p['x'] <= visible['left'] + visible['width']
                        and visible['top'] <= p['y'] <= visible['top'] + visible['height'] for p in [*samples, point]),
                'marble_control_projection_changed')
        _marble_visual(control.get('visual'), before, index, firing, config.get('symbolicCardPaint'))
        down, up = input_row.get('down', {}), input_row.get('up', {})
        legacy._pointer({'trusted': down.get('trusted') is True and up.get('trusted') is True, 'down': down, 'up': up})
        require(type(down.get('pointerId')) is int and down.get('pointerId') == up.get('pointerId'),
                'marble_pointer_pair_changed')
        origin = before.get('timeOriginMs')
        w, result = before['marble'], after.get('marble') or {}
        require(before.get('documentKey') == after.get('documentKey') == input_row.get('documentKey') == document_key
                and after.get('level') == level and after.get('timeOriginMs') == origin and number(origin)
                and since <= before['epochMs'] <= origin + down['ms'] <= origin + up['ms'] <= after['epochMs']
                and number(control['visual'].get('checkEpochMs'))
                and before['epochMs'] <= control['visual']['checkEpochMs'] <= origin + down['ms']
                and all(after.get(k) is False for k in ('auto','autoLoop','paused'))
                and after.get('failures') == before.get('failures') and result.get('queue') == config['queue']
                and ('total' not in config or type(result.get('total')) is int and result['total'] == config['total'])
                and _observed_symbolic_pairs(result, config)
                and type(result.get('i')) is int, 'marble_input_scope_changed')
        if firing:
            require(after.get('progress') == before['progress'] + 1
                    and after.get('roundIndex') == result['i'] == w['i'] + 1
                    and number(after.get('score')) and after['score'] > before['score']
                    and result.get('angle') == w['angle']
                    and type(result.get('locked')) is int and result['locked'] == index
                    and result.get('targets') == [{**t, 'used': True} if j == index else t
                                                  for j,t in enumerate(w['targets'])],
                    'marble_matching_lock_unobserved')
        else:
            require(type(input_row.get('holdMs')) is int and 28 <= input_row['holdMs'] <= 100
                    and input_row.get('settleMs') == 55 and after['progress'] == before['progress'] == result['i']
                    and after.get('score') == before.get('score') and result.get('locked') == w['locked']
                    and result.get('targets') == w['targets'] and number(result.get('angle'))
                    and (result['angle'] <= w['angle'] if direction == 'left' else result['angle'] >= w['angle']),
                    'marble_correction_changed_round')
        since = after['epochMs']


def _interaction(excerpt, captures, document_key, body, *, level_source=None, recordings=None, snapshots=None):
    selected = [c for c in captures.values() if c['sceneId'] == excerpt['sceneId']
                and c['execution'] == 'trusted-operator']
    interaction = excerpt.get('interaction')
    if interaction is None:
        require(not selected, 'trusted_interaction_missing')
        return
    require(isinstance(interaction, dict) and set(interaction) == {'plan', 'planSha256', 'trustedInputs'}
            and digest(canonical(interaction['plan'])) == interaction['planSha256'], 'interaction_plan_changed')
    from courseware.tools.prevoice_native_preview import INTERACTION_SCHEMA, validate_interaction_plan
    plan = interaction['plan']
    require(isinstance(plan, dict) and plan.get('schemaVersion') == INTERACTION_SCHEMA
            and isinstance(plan.get('scenes'), list), 'interaction_plan_invalid')
    validate_interaction_plan(plan, body, [excerpt['sceneId']], allow_aim=True)
    recipes = [r for r in plan['scenes'] if r.get('sceneId') == excerpt['sceneId']]
    require(len(recipes) == 1, 'interaction_scene_mismatch')
    recipe = recipes[0]
    inputs = interaction['trustedInputs']
    require(isinstance(inputs, list) and len(inputs) == len(recipe.get('steps', [])),
            'interaction_inputs_incomplete')
    # A same-scene game-only cue may be played by the child after the original
    # handoff. It is still an original clip, never an ordinary lecture action or
    # permission to inject input while the actual instruction is playing.
    last = max((clip['endedEpochMs'] for clip in excerpt['playback']['clips']), default=-1)
    if 'replayAfterHandoff' in excerpt:
        last = max(last, excerpt['replayAfterHandoff']['clip']['endedEpochMs'])
    for index, (row, step) in enumerate(zip(inputs, recipe['steps']), 1):
        replay = excerpt.get('replayAfterErrors')
        if replay and index > replay['source']['afterStepIndex']:
            last = max(last, replay['clip']['endedEpochMs'])
        require(row.get('stepIndex') == index
                and isinstance(row.get('label'), str) and row['label']
                and {k: row.get(k) for k in ('holdMs', 'settleMs')} ==
                    {k: step[k] for k in ('holdMs', 'settleMs')}
                and step.get('input') in ('left', 'right', 'up', 'down', 'action', 'next-level')
                and ('advance' in row) == (step.get('input') == 'next-level')
                and ('marbleAim' in row) == ('aim' in step)
                and type(step.get('holdMs')) is int and 1 <= step['holdMs'] <= 2000
                and type(step.get('settleMs')) is int and 0 <= step['settleMs'] <= 10000
                and row.get('documentKey') == document_key, 'interaction_not_projected_recipe')
        legacy._pointer({'trusted': row.get('down', {}).get('trusted') is True
                         and row.get('up', {}).get('trusted') is True, 'down': row.get('down'), 'up': row.get('up')})
        before, after = row.get('before', {}), row.get('after', {})
        if 'aim' in step:
            queues = (level_source or {}).get('marbleAimLevels') or []
            level = before.get('level')
            require(type(level) is int and 0 <= level < len(queues), 'marble_aim_source_missing')
            _marble_input(row, queues[level], level, document_key, last)
        require(number(before.get('epochMs')) and number(after.get('epochMs'))
                and after['epochMs'] >= before['epochMs'] >= last
                and before.get('auto', before.get('status', {}).get('auto')) is False
                and after.get('auto', after.get('status', {}).get('auto')) is False,
                'interaction_state_or_clock_invalid')
        last = after['epochMs']
    if level_source:
        _level_interaction(excerpt, level_source, document_key, inputs, recordings, snapshots)
    for capture in selected:
        complete = [r for r in inputs if r['after']['epochMs'] <= capture['captureWindow']['beforeEpochMs']]
        if capture['phase'] == 'player-initial':
            require(not complete and capture['state'].get('progress') == 0
                    and capture['state'].get('score') == 0, 'player_initial_not_zero')
        elif capture['phase'] not in ('level-step-cue', 'level-entry-cue'):
            require(bool(complete), 'trusted_inputs_unobserved')
        if capture['phase'] == 'after-errors':
            require(number(capture['state'].get('failures')) and capture['state']['failures'] >= 1,
                    'errors_unobserved')
        if 'lateVisual' in capture:
            _late_visual_interaction(capture, recipe, complete, document_key)
        if capture['phase'] in ('level-2-initial', 'level-3-initial', 'level-complete'):
            require((level_source is not None or 'lateVisual' in capture) and (capture['state'].get('state') == 'between'
                    if capture['phase'] == 'level-complete' else capture['state'].get('state') == 'play'
                    and capture['state'].get('progress') == 0
                    and capture['state'].get('level') == int(capture['phase'][6]) - 1),
                    'level_capture_state_changed')


def _late_visual_interaction(capture, recipe, complete, document_key):
    value = capture['lateVisual']
    phase = value['phase']
    require(type(value.get('step')) is int and value['step'] > 0 and value['step'] == len(complete)
            and any(row['phase'] == phase and row['afterStep'] == value['step'] for row in recipe['captures']),
            'late_visual_recipe_changed')
    step = complete[-1]
    before, after = value['before'], value['after']
    a, b = before['state'], after['state']
    window = capture['captureWindow']
    require(a['documentKey'] == b['documentKey'] == document_key
            and window['beforeEpochMs'] <= a['epochMs'] <= b['epochMs'] <= window['afterEpochMs']
            and step['after']['epochMs'] <= a['epochMs']
            and all(a[k] == b[k] == step['after'][k] == capture['state'][k]
                    for k in ('state', 'level', 'score', 'failures', 'progress'))
            and all(row[k] is False for row in (a, b) for k in ('auto', 'autoLoop', 'paused')),
            'late_visual_input_or_world_changed')
    if phase == 'after-two-errors':
        x, y = before['hint'], after['hint']
        require(a['state'] == 'play' and a['failures'] >= 2 and step['before']['failures'] < a['failures']
                and x['kind'] == y['kind'] == 'no' and type(x['levelMisses']) is int
                and 2 <= x['levelMisses'] == y['levelMisses'] <= a['failures']
                and x['text'] and x['text'] == y['text'] and x['duration'] == y['duration']
                and 0 < x['elapsed'] <= y['elapsed'] <= x['duration'] - .3,
                'late_visual_second_hint_unobserved')
        return
    panel = value.get('card', {})
    require(phase == 'level-complete' and a['state'] == 'between' and step['before']['state'] == 'play'
            and step['before']['progress'] < a['progress'] and before['nextCard'] is after['nextCard'] is True
            and type(a['level']) is int and 0 <= a['level'] < len(a['stars'])
            and a['stars'] == b['stars'] and a['stars'][a['level']] > 0
            and all(number(panel.get(k)) for k in ('left', 'top', 'width', 'height'))
            and panel['width'] > 0 and panel['height'] > 0, 'late_visual_next_card_unobserved')
    for check in value['checks']:
        roi = check['pixelRegion']
        require(any(min(roi[p] + roi[n], panel[p] + panel[n]) <= max(roi[p], panel[p])
                    for p, n in (('left', 'width'), ('top', 'height'))), 'late_visual_next_card_obscures_roi')


def _task_replay(value, original, scene, prefix, recordings, clips, handoffs, document_key, snapshots,
                 *, after_errors=False, error_cues=None, interaction=None):
    """Independent admission of the opt-in public-button replay, never a verdict."""
    require(isinstance(value, dict) and set(value) - ({'priorErrorCaptureId'} if after_errors else set()) == {'schemaVersion', 'passed', 'sceneId', 'source',
        'goalEndedEpochMs', 'before', 'after', 'control', 'inputTrace', 'cueTrace', 'audioRows',
        'stateTrace', 'invalidations', 'clip'} and value['schemaVersion'] ==
        'mira.courseware.current-task-replay.v1' and value['passed'] is True
        and value['sceneId'] == scene['id'], 'replay_invalid')
    hands = [(i, a) for i, a in enumerate(prefix, 1) if a['type'] == 'widget_setState'
             and a.get('state') == {'demo': False, 'pause': False, 'level': 1}]
    require(len(hands) == 1 and bool(handoffs), 'replay_handoff_missing')
    ordinal, hand = hands[0]
    from courseware.tools.game_audio import cue_speech_references
    refs = [r for r in cue_speech_references(original) if r['targetSceneId'] == r['sourceSceneId'] == scene['id']
            and r['recordingPolicy'] == 'scene-or-teaching-v2'
            and ordinal < r['actionOrdinal'] <= len(prefix)]
    require(len(refs) == 1, 'replay_current_goal_ambiguous')
    ref = refs[0]; action = prefix[ref['actionOrdinal'] - 1]
    expected = {'handoffActionId': hand['id'], 'handoffOrdinal': ordinal,
        'handoffSha256': digest(canonical(hand)), 'goalActionId': action['id'],
        'goalOrdinal': ref['actionOrdinal'], 'goalSha256': digest(canonical(action)), 'cueId': ref['cueId']}
    error_cue = None
    if after_errors:
        choices = [r for r in (error_cues or {}).values() if 'role' not in r['source']]
        require(len(choices) == 1 and isinstance(interaction, dict), 'replay_error_cue_missing')
        error_cue = choices[0]
        require(all(error_cue['playingState'].get(k) == 0 for k in ('progress', 'score', 'roundIndex')),
                'replay_error_target_changed')
        index = value.get('source', {}).get('afterStepIndex')
        inputs = interaction.get('trustedInputs', [])
        require(type(index) is int and 1 <= index <= len(inputs)
                and error_cue['triggerStepIndex'] == index
                and value.get('priorErrorCaptureId') == error_cue['captureId'], 'replay_error_trigger_changed')
        expected.update(role='after-errors', afterStepIndex=index, afterErrorCueId=error_cue['source']['cueId'])
    require(value['source'] == expected, 'replay_source_changed')
    goal = clips.get(action['id']); recording = recordings.get((scene['id'], action['id']))
    require(goal is not None and recording is not None and value['goalEndedEpochMs'] == goal['endedEpochMs'],
            'replay_goal_not_ended')
    require(goal['sourceDocumentKey'] == document_key, 'replay_goal_document_changed')
    before, after = value['before'], value['after']
    goal_playing = [e for e in goal['events'] if e.get('type') == 'playing' and e.get('trusted') is True]
    require(len(goal_playing) == 1 and number(goal_playing[0].get('ms')), 'replay_original_clock_missing')
    goal_origin = goal['startedEpochMs'] - goal_playing[0]['ms']

    def scope(row):
        for source in (row, row.get('message')):
            if source is None:
                continue
            require(isinstance(source, dict), 'replay_trace_invalid')
            for key, expected_value in (('sceneId', scene['id']), ('actionId', action['id']),
                                        ('documentKey', document_key)):
                if key in source:
                    require(source[key] == expected_value, 'replay_explicit_' + key + '_changed')

    def zero(state, *, cue=False):
        if isinstance(state, dict):
            scope(state)
        require(isinstance(state, dict) and state.get('documentKey') == document_key
                and state.get('state') == 'play' and type(state.get('level')) is int and state['level'] == 0
                and state.get('auto') is False and state.get('autoLoop') is False
                and state.get('paused') is False
                and all(number(state.get(k)) and state[k] == 0 for k in ('progress', 'score'))
                and (number(state.get('failures')) and state['failures'] == before.get('failures')
                     and state['failures'] >= 2 and state.get('roundIndex') == 0 and state.get('help') is True
                     and state.get('documentVisible') is True
                     and all(number(state.get(k)) and state[k] >= 2 and state[k] == before.get(k)
                             for k in ('levelFailures', 'roundFailures'))
                     and state.get('timeOriginMs') == before.get('timeOriginMs') if after_errors
                     else number(state.get('failures')) and state['failures'] == 0)
                and state.get('stars') == []
                and number(state.get('epochMs')), 'replay_zero_state_changed')
        if cue:
            require(number(state.get('timeOriginMs')) and state.get('cueId') == (
                error_cue['source']['cueId'] if after_errors and state is before else ref['cueId'])
                    and state.get('cueStatus') == 'ready'
                    and state.get('cueBasis') == 'last-observed-game-cue', 'replay_target_changed')
    zero(before, cue=True); zero(after, cue=True)
    if after_errors:
        trigger = interaction['trustedInputs'][value['source']['afterStepIndex']-1]
        require(before['epochMs'] >= max(trigger['after']['epochMs'], error_cue['clip']['endedEpochMs'])
                and error_cue['playingState']['documentKey'] == document_key
                and all(row['before']['epochMs'] >= value['clip']['endedEpochMs']
                        for row in interaction['trustedInputs'][value['source']['afterStepIndex']:]),
                'replay_before_errors_or_input_overlap')
    require(abs(before['timeOriginMs'] - goal_origin) <= .01
            and before['timeOriginMs'] == after['timeOriginMs'] and after['epochMs'] >= before['epochMs']
            >= max(c['endedEpochMs'] for c in clips.values())
            and any(c['triggerActionId'] == hand['id']
                    and c['captureWindow']['afterEpochMs'] <= before['epochMs'] for c in handoffs),
            'replay_before_goal_or_handoff')
    control = value['control']; geometry = control.get('geometry', {})
    box, bounds = geometry.get('visible', {}), geometry.get('bounds', {})
    require(control.get('name') == '重听老师' and control.get('unique') is True and control.get('enabled') is True
            and geometry.get('samplePointsHit') is True and len(geometry.get('samplePoints', [])) == 9
            and all(number(box.get(k)) and number(bounds.get(k)) and abs(box[k] - bounds[k]) <= .5
                    for k in ('left', 'top', 'width', 'height'))
            and box['width'] >= 44 and box['height'] >= 44, 'replay_control_unusable')
    point = control.get('point', {})
    require(number(point.get('x')) and number(point.get('y'))
            and box['left'] <= point['x'] <= box['left'] + box['width']
            and box['top'] <= point['y'] <= box['top'] + box['height'], 'replay_point_changed')
    points = geometry.get('samplePoints')
    expected_points = [{'x': box['left']+x*box['width'], 'y': box['top']+y*box['height']}
                       for x, y in ((.5,.5),(.25,.25),(.75,.25),(.25,.75),(.75,.75))]
    expected_points += [{'x': box['left']+1, 'y': box['top']+box['height']/2},
        {'x': box['left']+box['width']-1, 'y': box['top']+box['height']/2},
        {'x': box['left']+box['width']/2, 'y': box['top']+1},
        {'x': box['left']+box['width']/2, 'y': box['top']+box['height']-1}]
    require(isinstance(points, list) and all(isinstance(p, dict)
            and all(number(p.get(k)) and abs(p[k]-expected[k]) <= .5 for k in ('x','y'))
            for p, expected in zip(points, expected_points)), 'replay_nine_points_changed')
    inputs = value['inputTrace']
    require(isinstance(inputs, list) and [r.get('event', {}).get('type') for r in inputs]
            == ['pointerdown', 'pointerup', 'click'], 'replay_not_one_click')
    last = before['epochMs']
    for row in inputs:
        scope(row)
        event = row['event']
        require(row.get('fromChild') is True and row.get('documentKey') == document_key
                and event.get('trusted') is True and event.get('label') == '重听老师'
                and number(event.get('ms')) and number(row.get('epochMs')) and row['epochMs'] >= last
                and row['epochMs'] == before['timeOriginMs'] + event['ms']
                and (event['type'] == 'click' or event.get('pointerType') == 'touch'), 'replay_untrusted_input')
        last = row['epochMs']
    rows, clip = value['audioRows'], value['clip']
    require(isinstance(rows, list) and len(rows) == 2
            and [r.get('event', {}).get('type') for r in rows] == ['playing', 'ended'], 'replay_audio_missing')
    require(clip.get('actionId') == action['id'] and clip.get('actionSha256') == recording['actionSha256']
            and clip.get('audioPath') == recording['audioPath']
            and clip.get('observedAudioPath') == recording['servedAudioPath']
            and clip.get('sha256') == recording['wave']['sha256']
            and clip.get('pathBinding') == 'stock-private-pcm-url-projection'
            and clip.get('sourceDocumentKey') == goal['sourceDocumentKey']
            and number(clip.get('timeOriginMs')), 'replay_audio_binding_changed')
    wave = snapshots[recording['wave']['path']]
    _audio_source(clip, recording, wave); _audio_events(clip.get('events'))
    require(all(number(e.get('rate')) and e['rate'] > 0 and e.get('muted') is False
                and e.get('type') not in ('error', 'abort') for e in clip['events'] if e.get('trusted') is True),
            'replay_audio_not_natural')
    for row in rows:
        scope(row)
        event = row['event']
        require(row.get('fromChild') is True and row.get('documentKey') == clip['sourceDocumentKey']
                and row.get('timeOriginMs') == clip['timeOriginMs']
                and event.get('trusted') is True and number(event.get('ms'))
                and row.get('epochMs') == clip['timeOriginMs'] + event['ms']
                and row.get('src') == clip['sourceObservation']['src'], 'replay_audio_clock_changed')
        if row['src'].startswith('data:'):
            require(base64.b64decode(row['src'].split(',', 1)[1], validate=True) == wave, 'replay_pcm_changed')
        elif row['src'].startswith('blob:') and 'embeddedBytes' in row:
            require(base64.b64decode(row['embeddedBytes'], validate=True) == wave, 'replay_pcm_changed')
        else:
            require(urlsplit(row.get('mappedSource', '')).path == recording['servedAudioPath'], 'replay_pcm_changed')
    require(abs(clip['timeOriginMs'] - goal_origin) <= .01, 'replay_source_clock_changed')
    start, end = rows[0]['epochMs'], rows[1]['epochMs']
    require(rows[0].get('clipId') == rows[1].get('clipId') and isinstance(rows[0].get('clipId'), str)
            and clip.get('startedEpochMs') == start >= last and clip.get('endedEpochMs') == end > start
            and after['epochMs'] >= end and clip.get('events') == rows[1].get('events')
            and clip.get('muted') is False and clip.get('interrupted') is False
            and number(clip.get('playbackRate')) and clip['playbackRate'] > 0
            and clip['playbackRate'] == rows[0]['event'].get('rate')
            and abs(clip.get('durationMs', -1) - recording['pcm']['durationMs']) <= 1
            and rows[1]['event'].get('time', -1) >= recording['pcm']['durationMs'] / 1000 - .02,
            'replay_not_naturally_ended')
    require(value['invalidations'] == [] and isinstance(value['stateTrace'], list), 'replay_invalidated')
    for row in value['stateTrace']:
        scope(row)
        require(row.get('kind') == 'state' and row.get('documentKey') == document_key, 'replay_reset_or_action')
        zero(row.get('state'))
        require(number(row.get('epochMs')) and before['epochMs'] <= row['epochMs'] <= after['epochMs']
                and before['epochMs'] <= row['state']['epochMs'] <= after['epochMs'], 'replay_state_clock_changed')
    cue_rows = value['cueTrace']
    require(isinstance(cue_rows, list) and any(r.get('cueId') == ref['cueId'] and r.get('status') == 'playing'
            for r in cue_rows) and any(r.get('cueId') == ref['cueId'] and r.get('status') == 'ready'
            and number(r.get('epochMs')) and r['epochMs'] >= end for r in cue_rows), 'replay_cue_unobserved')
    for row in cue_rows:
        scope(row)
        require(row.get('fromChild') is True and row.get('documentKey') == document_key
                and number(row.get('epochMs')) and before['epochMs'] <= row['epochMs'] <= after['epochMs']
                and (row.get('cueId') == ref['cueId'] and row.get('status') in ('playing', 'ready')
                     or after_errors and row.get('cueId') == error_cue['source']['cueId']
                     and row.get('status') == 'ready' and row['epochMs'] <= start
                     or row.get('cueId') is None and row.get('status') == 'ready' and row['epochMs'] <= start),
                'replay_wrong_cue')
        zero(row.get('state'))
        require(before['epochMs'] <= row['state']['epochMs'] <= after['epochMs'], 'replay_cue_clock_changed')
    result = {'observed': True, 'sourceHandoffActionId': hand['id'], 'currentCueId': ref['cueId'],
        'goalActionId': action['id'], 'originalGoalEndedEpochMs': goal['endedEpochMs'],
        'trustedPublicButton': '重听老师', 'activationCount': 1,
        'clickedEpochMs': inputs[-1]['epochMs'], 'startedEpochMs': start, 'endedEpochMs': end,
        'recordingSha256': recording['wave']['sha256'], 'sameDocumentAndZeroState': True,
        'pictureTiming': 'existing capture retains its original time; no synchronous replay picture asserted',
        'actualStudentAcceptance': False}
    if after_errors:
        result.pop('sameDocumentAndZeroState')
        result.update(role='after-errors', afterStepIndex=value['source']['afterStepIndex'],
            sameDocumentAndUnchangedErrorState=True, priorErrorCueId=error_cue['source']['cueId'],
            priorErrorCueEndedEpochMs=error_cue['clip']['endedEpochMs'])
    return result


def _game_clock(value, sid, document_key, content_sha, help_required, action_id):
    require(isinstance(value, dict) and value.get('basis') == 'observed-simulation-clock'
            and value.get('physicalPresentation') == 'not-measured'
            and value.get('interpretation') == 'drift-speed-inference-from-frozen-scene-html'
            and value.get('contentSha256') == content_sha
            and value.get('actionId') == action_id
            and value.get('inputs') == [] and value.get('invalidations') == [], 'game_clock_binding_changed')
    samples = value.get('samples')
    require(isinstance(samples, list) and len(samples) == 2, 'game_clock_samples_missing')
    a, b = samples
    for state in samples:
        require(isinstance(state, dict) and state.get('documentKey') == document_key
                and number(state.get('timeOriginMs')) and state['timeOriginMs'] > 0
                and state['timeOriginMs'] == a.get('timeOriginMs') and number(state.get('epochMs'))
                and number(state.get('worldTimeMs')) and state.get('documentVisible') is True
                and state.get('state') == 'play' and type(state.get('level')) is int and state['level'] == 0
                and state.get('auto') is False and state.get('autoLoop') is False and state.get('paused') is False
                and all(number(state.get(k)) and state[k] == 0 for k in ('progress', 'score'))
                and type(state.get('roundIndex')) is int and state['roundIndex'] == 0
                and state.get('help') is help_required and number(state.get('failures'))
                and (state['failures'] >= 2 if help_required else state['failures'] == 0)
                and ('sceneId' not in state or state['sceneId'] == sid)
                and ('actionId' not in state or state['actionId'] == action_id), 'game_clock_state_changed')
    require(0 < b['epochMs']-a['epochMs'] <= 1000 and b['worldTimeMs'] > a['worldTimeMs']
            and value.get('window') == {'beforeEpochMs': a['epochMs'], 'afterEpochMs': b['epochMs']},
            'game_clock_interval_changed')
    require(isinstance(value.get('guardEvents'), list), 'game_clock_guard_missing')
    for row in value['guardEvents']:
        state = row.get('state', {})
        require(row.get('kind') == 'state' and row.get('fromChild') is True
                and row.get('documentKey') == document_key and number(row.get('epochMs'))
                and a['epochMs'] <= row['epochMs'] <= b['epochMs']
                and state.get('documentKey') == document_key and state.get('state') == 'play'
                and state.get('level') == 0 and state.get('auto') is False and state.get('autoLoop') is False
                and state.get('paused') is False and state.get('documentVisible') is True
                and state.get('progress') == 0 and state.get('score') == 0 and state.get('roundIndex') == 0
                and state.get('help') is help_required and state.get('timeOriginMs') == a['timeOriginMs']
                and all(('sceneId' not in part or part['sceneId'] == sid)
                        and ('actionId' not in part or part['actionId'] == action_id) for part in (row, state)),
                'game_clock_guard_changed')


def _orchard_completion(row, expected):
    observed = row.get('orchardCompletion')
    require(isinstance(observed, dict) and set(observed) == {'batches', 'batchIndex', 'capacity', 'fill'}
        and observed == expected and type(observed['batchIndex']) is int
        and observed['batchIndex'] == row['roundIndex']
        and isinstance(observed['batches'], list) and 2 <= len(observed['batches']) <= 6
        and len(observed['batches']) == row['roundCount']
        and all(isinstance(pair, list) and len(pair) == 2 and type(pair[0]) is int and 1 <= pair[0] <= 4
                and type(pair[1]) is int and 0 <= pair[1] <= 2 for pair in observed['batches'])
        and isinstance(observed['capacity'], list) and len(observed['capacity']) == 2
        and all(type(n) is int and 1 <= n <= 8 for n in observed['capacity'])
        and sum(pair[0] for pair in observed['batches']) == sum(observed['capacity'])
        and isinstance(observed['fill'], list) and all(type(n) is int for n in observed['fill'])
        and observed['fill'] == observed['capacity'], 'orchard_completion_changed')


def _explicit_first_goal_source(excerpt, original, scene, prefix):
    if 'firstGameGoal' not in excerpt:
        return None
    from courseware.tools.authored_action_excerpt import select_success_cues
    value = excerpt['firstGameGoal']
    require(isinstance(value, dict) and set(value) == {'source', 'playing', 'ended', 'cueEvents', 'clip', 'passed'}
            and value['passed'] is True and isinstance(value['source'], dict)
            and isinstance(value['source'].get('goalCueId'), str)
            and 'replayAfterHandoff' not in excerpt and 'replayAfterErrors' not in excerpt, 'first_game_goal_invalid')
    rows = excerpt.get('gameCueObservations')
    require(isinstance(rows, list) and len(rows) == 1 and isinstance(rows[0], dict)
            and isinstance(rows[0].get('source'), dict) and rows[0]['source'].get('role') == 'after-round-success'
            and isinstance(rows[0]['source'].get('cueId'), str), 'first_game_goal_requires_success')
    sid = scene['id']
    selected = select_success_cues(original, [{'sceneId': sid, 'throughOrdinal': len(prefix)}],
        [(sid, rows[0]['source']['cueId'])], first_game_goals=[(sid, value['source']['goalCueId'])])
    expected = selected[0]['firstGameGoal']
    require(value['source'] == expected, 'first_game_goal_source_changed')
    return expected


def _first_game_goal(excerpt, source, scene, recordings, clip_map, action_rows, document_key, snapshots):
    value = excerpt['firstGameGoal']
    action_id = source['goalActionId']
    recording = recordings.get((scene['id'], action_id))
    require(recording is not None and recording['actionSha256'] == source['goalSha256'], 'first_game_goal_recording_missing')
    handoff = [row for row in action_rows[source['handoffActionId']] if row['kind'] == 'native-message']
    require(len(handoff) == 1, 'first_game_goal_handoff_missing')
    at_handoff = handoff[0]['observed']['epochMs']
    playing, ended, events, clip = (value[key] for key in ('playing', 'ended', 'cueEvents', 'clip'))
    require(all(isinstance(row, dict) for row in (playing, ended, clip)) and isinstance(events, list)
            and events and all(isinstance(row, dict) for row in events), 'first_game_goal_trace_invalid')
    start, end = playing.get('epochMs'), ended.get('epochMs')
    require(number(start) and number(end) and at_handoff <= start < end
            and all(row['endedEpochMs'] <= start or row['startedEpochMs'] >= end for row in clip_map.values()),
            'first_game_goal_audio_order_changed')
    played = [row for row in events if row.get('status') == 'playing']
    require(len(played) == 1 and played[0].get('cueId') == source['goalCueId']
            and number(played[0].get('epochMs')) and start <= played[0]['epochMs'] <= end, 'first_game_goal_signal_missing')
    first, ready = played[0], events[-1]
    require(ready.get('cueId') == source['goalCueId'] and ready.get('status') == 'ready'
            and number(ready.get('epochMs')) and ready['epochMs'] >= end, 'first_game_goal_ready_missing')
    origin = first.get('timeOriginMs')
    previous = at_handoff

    def scope(row):
        require(isinstance(row, dict)
                and row.get('sceneId', scene['id']) == scene['id']
                and row.get('actionId', action_id) == action_id, 'first_game_goal_scope_changed')

    for row in events:
        scope(row)
        state = row.get('state')
        scope(state)
        require(row.get('fromChild') is True and row.get('documentKey') == document_key and number(origin) and origin > 0
                and row.get('timeOriginMs') == origin and number(row.get('ms'))
                and row.get('epochMs') == origin + row['ms'] >= previous
                and state.get('documentKey') == document_key and state.get('timeOriginMs') == origin,
                'first_game_goal_game_clock_changed')
        previous = row['epochMs']
        ordinary_ready = row.get('status') == 'ready' and row.get('cueId') is None and row['epochMs'] < first['epochMs']
        hidden = row.get('status') == 'hidden' and row.get('cueId') == source['goalCueId'] and row['epochMs'] < first['epochMs']
        require(ordinary_ready or ((row is first or row is ready or hidden) and type(state.get('level')) is int
                and state['level'] == 0 and state.get('state') == 'play' and state.get('documentVisible') is True
                and all(state.get(k) is False for k in ('auto', 'autoLoop', 'paused'))
                and all(number(state.get(k)) and state[k] == 0 for k in ('progress', 'score', 'failures'))),
                'first_game_goal_not_zero_handoff')

    require(clip.get('actionId') == action_id and clip.get('actionSha256') == recording['actionSha256']
            and clip.get('audioPath') == recording['audioPath'] and clip.get('observedAudioPath') == recording['servedAudioPath']
            and clip.get('sha256') == recording['wave']['sha256'] and clip.get('pathBinding') == 'stock-private-pcm-url-projection',
            'first_game_goal_pcm_changed')
    wave = snapshots[recording['wave']['path']]
    _audio_source(clip, recording, wave)
    _audio_events(clip.get('events'))
    trusted = [event for event in clip['events'] if event.get('trusted') is True]
    require([e for e in trusted if e.get('type') == 'playing'] == [playing.get('event')]
            and [e for e in trusted if e.get('type') == 'ended'] == [ended.get('event')]
            and all(e.get('muted') is False and number(e.get('rate')) and e['rate'] > 0 for e in trusted),
            'first_game_goal_audio_events_ambiguous')
    for raw, kind in ((playing, 'playing'), (ended, 'ended')):
        scope(raw)
        event = raw.get('event', {})
        clock = raw.get('timeOriginMs')
        require(raw.get('kind') == 'audio' and event.get('type') == kind and event.get('trusted') is True
                and number(raw.get('initialTime')) and 0 <= raw['initialTime'] <= .05
                and number(clock) and clock > 0 and number(event.get('ms')) and raw['epochMs'] == clock + event['ms']
                and (raw.get('fromChild') is True and raw.get('documentKey') == document_key and clock == origin
                     or raw.get('fromChild') is False and any(c['sourceDocumentKey'] == raw.get('documentKey')
                        and any(e.get('type') == 'playing' and number(e.get('ms'))
                                and abs(c['startedEpochMs'] - e['ms'] - clock) <= .01 for e in c['events'])
                        for c in clip_map.values())), 'first_game_goal_audio_document_changed')
        require(raw.get('src') == clip['sourceObservation']['src'], 'first_game_goal_audio_source_changed')
        if raw['src'].startswith('data:'):
            require(base64.b64decode(raw['src'].split(',', 1)[1], validate=True) == wave, 'first_game_goal_pcm_changed')
        elif raw['src'].startswith('blob:') and 'embeddedBytes' in raw:
            require(base64.b64decode(raw['embeddedBytes'], validate=True) == wave, 'first_game_goal_pcm_changed')
        else:
            require(urlsplit(raw.get('mappedSource', '')).path == recording['servedAudioPath'], 'first_game_goal_pcm_changed')
    require(isinstance(playing.get('clipId'), str) and playing['clipId'] and playing['clipId'] == ended.get('clipId')
            and playing.get('documentKey') == ended.get('documentKey') == clip.get('sourceDocumentKey')
            and playing['timeOriginMs'] == ended['timeOriginMs']
            and clip.get('startedEpochMs') == start and clip.get('endedEpochMs') == end
            and clip.get('events') == ended.get('events')
            and playing['event'] in clip['events'] and ended['event'] in clip['events']
            and clip.get('muted') is False and clip.get('interrupted') is False
            and number(clip.get('playbackRate')) and clip['playbackRate'] > 0
            and clip['playbackRate'] == playing['event'].get('rate')
            and number(clip.get('durationMs')) and abs(clip['durationMs'] - recording['pcm']['durationMs']) <= 1
            and number(playing['event'].get('duration'))
            and abs(playing['event']['duration'] * 1000 - clip['durationMs']) <= 1
            and number(ended['event'].get('time')) and ended['event']['time'] >= clip['durationMs'] / 1000 - .02,
            'first_game_goal_audio_not_natural')
    inputs = excerpt.get('interaction', {}).get('trustedInputs')
    require(isinstance(inputs, list) and inputs and number(inputs[0].get('before', {}).get('epochMs'))
            and inputs[0]['before']['epochMs'] >= ready['epochMs'], 'first_game_goal_input_before_ready')
    return clip


def _game_cues(excerpt, original, scene, prefix, recordings, prefix_clips, document_key, snapshots,
               first_goal_source=None):
    """Admit only the opt-in observed post-prefix game cue, never queue it."""
    if 'gameCueObservations' not in excerpt:
        return {}
    from courseware.tools.game_audio import cue_speech_references, game_only_speech_ids
    from courseware.tools.authored_action_excerpt import orchard_success_without_goal
    rows = excerpt['gameCueObservations']
    require(isinstance(rows, list) and 1 <= len(rows) <= 2, 'game_cue_count_invalid')
    refs, managed = cue_speech_references(original), game_only_speech_ids(original)
    hands = [(i, a) for i, a in enumerate(prefix, 1) if a.get('type') == 'widget_setState'
             and a.get('state') == {'demo': False, 'pause': False, 'level': 1}]
    require(len(hands) == 1, 'game_cue_handoff_missing')
    hand_ordinal, hand = hands[0]
    completed_cues = {row['source']['cueId'] for row in rows
                      if isinstance(row, dict) and isinstance(row.get('source'), dict)
                      and row['source'].get('role') == 'after-round-success'
                      and row['source'].get('cueId') == 'praise'}
    goals = [r for r in refs if r['sourceSceneId'] == r['targetSceneId'] == scene['id']
             and r['recordingPolicy'] == 'scene-or-teaching-v2'
             and r['cueId'] not in completed_cues
             and (scene['id'], r['speechId']) in managed and hand_ordinal < r['actionOrdinal']
             and (r['actionOrdinal'] <= len(prefix) if first_goal_source is None
                  else r['cueId'] == first_goal_source['goalCueId'])]
    orchard = (first_goal_source is None and not goals and len(rows) == 1 and completed_cues == {'praise'}
               and orchard_success_without_goal(scene, refs, len(prefix), 'praise'))
    require(orchard or len(goals) == 1, 'game_cue_first_goal_missing')
    if not orchard:
        goal = goals[0]; goal_action = scene['actions'][goal['actionOrdinal'] - 1]
    result = {}
    for value in rows:
        require(isinstance(value, dict) and set(value) - {'motionObservation'} == {'sceneId', 'source', 'captureId', 'triggerStepIndex',
            'playing', 'ended', 'playingState', 'endedState', 'cueEvents', 'invalidations', 'guardEvents',
            'passed', 'clip'} and value['passed'] is True and value['sceneId'] == scene['id'], 'game_cue_invalid')
        success = value['source'].get('role') == 'after-round-success'
        matches = [r for r in refs if r['sourceSceneId'] == r['targetSceneId'] == scene['id']
                   and (scene['id'], r['speechId']) in managed and r['cueId'] == value['source'].get('cueId')
                   and (r['actionOrdinal'] > len(prefix)
                        or (not orchard and success and r['cueId'] in completed_cues
                            and r['actionOrdinal'] != goal['actionOrdinal']))]
        require(len(matches) == 1, 'game_cue_not_original_game_only')
        ref = matches[0]; action = scene['actions'][ref['actionOrdinal'] - 1]
        expected = {'handoffActionId': hand['id'], 'handoffOrdinal': hand_ordinal,
            'handoffSha256': digest(canonical(hand)), 'cueId': ref['cueId'], 'speechActionId': action['id'],
            'actionOrdinal': ref['actionOrdinal'], 'actionSha256': digest(canonical(action))}
        if orchard:
            expected['completionBasis'] = 'orchardCatch-full-baskets.v1'
        else:
            expected.update(goalActionId=goal_action['id'], goalOrdinal=goal['actionOrdinal'],
                            goalSha256=digest(canonical(goal_action)), goalCueId=goal['cueId'])
        if success:
            expected['role'] = 'after-round-success'
        require(action['id'] not in result and not any(
            (v['source'].get('role') == 'after-round-success') == success for v in result.values()),
            'game_cue_role_duplicate')
        require(value['source'] == expected, 'game_cue_source_changed')
        recording = recordings.get((scene['id'], action['id']))
        require(recording is not None, 'game_cue_recording_missing')
        before, after = value['playingState'], value['endedState']
        require(isinstance(before, dict) and isinstance(after, dict), 'game_cue_state_invalid')
        origin = before.get('timeOriginMs')

        def scope(row):
            for source in (row, row.get('message')):
                if source is None:
                    continue
                require(isinstance(source, dict), 'game_cue_trace_invalid')
                for key, expected_id in (('sceneId', scene['id']), ('actionId', action['id'])):
                    if key in source:
                        require(source[key] == expected_id, 'game_cue_explicit_scope_changed')
                if source is not row and 'documentKey' in source:
                    require(source['documentKey'] == row.get('documentKey'), 'game_cue_explicit_document_changed')

        def state(row, help_required=True):
            require(isinstance(row, dict), 'game_cue_state_invalid')
            scope(row)
            if success:
                require(row.get('documentKey') == document_key and number(origin) and origin > 0
                    and row.get('timeOriginMs') == origin and number(row.get('epochMs'))
                    and type(row.get('level')) is int and row['level'] == 0
                    and row.get('auto') is False and row.get('autoLoop') is False and row.get('paused') is False
                    and row.get('documentVisible') is True and type(row.get('roundCount')) is int
                    and row['roundCount'] >= 2 and row['roundCount'] == before.get('roundCount')
                    and row.get('roundIndex') == row['roundCount'] and row.get('progress') == row['roundCount']
                    and row['progress'] == before.get('progress') and number(row.get('score')) and row['score'] > 0
                    and row['score'] == before.get('score')
                    and ((row.get('state') == 'between'
                          or row.get('state') == 'play' and row.get('completionPending') is True) if orchard
                         else row.get('state') == 'play' and row.get('completionPending') is True
                         and type(row.get('controlsCount')) is int and row['controlsCount'] > 0
                         and row.get('controlsDisabled') is True if help_required
                         else row.get('state') in ('play', 'between')), 'game_cue_success_state_changed')
                if orchard:
                    _orchard_completion(row, before.get('orchardCompletion'))
                return
            require(row.get('documentKey') == document_key
                and number(origin) and origin > 0 and row.get('timeOriginMs') == origin
                and number(row.get('epochMs')) and row.get('state') == 'play'
                and type(row.get('level')) is int and row['level'] == 0
                and row.get('auto') is False and row.get('autoLoop') is False
                and all(number(row.get(k)) and row[k] >= 2 for k in ('failures', 'levelFailures'))
                and number(row.get('roundFailures')) and row['roundFailures'] >= (2 if help_required else 0)
                and type(row.get('roundIndex')) is int and row['roundIndex'] >= 0
                and all(row.get(k) == before.get(k) and number(row.get(k))
                        for k in ('roundIndex', 'progress', 'score'))
                and (not help_required or row.get('help') is True), 'game_cue_state_changed')
        state(before); state(after, not success)
        picture = next((c for c in excerpt['captures'] if c.get('captureId') == value['captureId']), None)
        require(picture is not None and picture.get('phase') == ('after-round-success' if success else 'after-errors')
                and picture.get('documentKey') == document_key
                and picture.get('speechActionId') == action['id']
                and picture.get('recordingSha256') == recording['wave']['sha256'], 'game_cue_picture_missing')
        states = picture.get('gameCueState', {})
        state(states.get('before')); state(states.get('after'))
        require(states['before']['epochMs'] == picture['captureWindow']['beforeEpochMs']
                and states['after']['epochMs'] == picture['captureWindow']['afterEpochMs']
                and all(picture['state'].get(k) == states['after'].get(k)
                        for k in picture['state']), 'game_cue_picture_state_changed')
        playing, ended, clip = value['playing'], value['ended'], value['clip']
        require(clip.get('actionId') == action['id'] and clip.get('actionSha256') == recording['actionSha256']
                and clip.get('audioPath') == recording['audioPath']
                and clip.get('observedAudioPath') == recording['servedAudioPath']
                and clip.get('sha256') == recording['wave']['sha256']
                and clip.get('pathBinding') == 'stock-private-pcm-url-projection', 'game_cue_pcm_changed')
        wave = snapshots[recording['wave']['path']]
        _audio_source(clip, recording, wave); _audio_events(clip.get('events'))
        for raw, kind in ((playing, 'playing'), (ended, 'ended')):
            scope(raw); event = raw.get('event', {})
            require(event.get('type') == kind and event.get('trusted') is True
                and number(event.get('ms')) and number(raw.get('timeOriginMs')) and raw['timeOriginMs'] > 0
                and raw.get('epochMs') == raw['timeOriginMs'] + event['ms']
                and isinstance(raw.get('documentKey'), str) and raw['documentKey']
                and (raw.get('fromChild') is True and raw['documentKey'] == document_key
                     and raw['timeOriginMs'] == origin or raw.get('fromChild') is False and raw['documentKey'] != document_key
                     and any(c['sourceDocumentKey'] == raw['documentKey'] and any(e.get('type') == 'playing'
                         and number(e.get('ms')) and abs(c['startedEpochMs']-e['ms']-raw['timeOriginMs']) <= .01
                         for e in c['events']) for c in prefix_clips.values())), 'game_cue_audio_clock_changed')
            require(raw.get('src') == clip['sourceObservation']['src'], 'game_cue_audio_source_changed')
            if raw['src'].startswith('data:'):
                require(base64.b64decode(raw['src'].split(',', 1)[1], validate=True) == wave, 'game_cue_pcm_changed')
            elif raw['src'].startswith('blob:') and 'embeddedBytes' in raw:
                require(base64.b64decode(raw['embeddedBytes'], validate=True) == wave, 'game_cue_pcm_changed')
            else:
                require(urlsplit(raw.get('mappedSource', '')).path == recording['servedAudioPath'], 'game_cue_pcm_changed')
        start, end = playing['epochMs'], ended['epochMs']
        require(playing.get('clipId') == ended.get('clipId') and isinstance(playing.get('clipId'), str)
                and playing['documentKey'] == ended['documentKey'] == clip.get('sourceDocumentKey')
                and playing['timeOriginMs'] == ended['timeOriginMs']
                and clip.get('startedEpochMs') == start >= max(c['endedEpochMs'] for c in prefix_clips.values())
                and clip.get('endedEpochMs') == end > start and clip.get('events') == ended.get('events')
                and playing['event'] == next(e for e in clip['events'] if e.get('type') == 'playing' and e.get('trusted'))
                and ended['event'] == next(e for e in clip['events'] if e.get('type') == 'ended' and e.get('trusted'))
                and clip.get('muted') is False and clip.get('interrupted') is False
                and number(clip.get('playbackRate')) and clip['playbackRate'] > 0
                and clip['playbackRate'] == playing['event'].get('rate')
                and abs(clip.get('durationMs', -1) - recording['pcm']['durationMs']) <= 1
                and ended['event'].get('time', -1) >= recording['pcm']['durationMs']/1000-.02
                and all(number(e.get('rate')) and e['rate'] > 0 and e.get('muted') is False
                        for e in clip['events'] if e.get('trusted') is True), 'game_cue_not_natural')
        window = picture['captureWindow']
        require(start <= window['beforeEpochMs'] <= window['afterEpochMs'] <= end
                and start <= before['epochMs'] <= window['beforeEpochMs']
                and after['epochMs'] >= end, 'game_cue_picture_outside_audio')
        inputs = excerpt.get('interaction', {}).get('trustedInputs', [])
        index = value.get('triggerStepIndex')
        require(type(index) is int and 1 <= index <= len(inputs), 'game_cue_input_missing')
        trigger = inputs[index-1]
        legacy._pointer({'trusted': trigger.get('down', {}).get('trusted') is True
            and trigger.get('up', {}).get('trusted') is True, 'down': trigger.get('down'), 'up': trigger.get('up')})
        require(trigger.get('documentKey') == document_key
                and trigger['before']['epochMs'] <= origin+trigger['down']['ms'] <= start
                and origin+trigger['down']['ms'] <= origin+trigger['up']['ms'] <= trigger['after']['epochMs']
                and all(row['before']['epochMs'] >= end for row in inputs[index:]), 'game_cue_input_clock_changed')
        if success:
            require(trigger['before'].get('progress') == before['progress'] - 1
                    and number(trigger['before'].get('score')) and trigger['before']['score'] < before['score']
                    and trigger['after'].get('progress') == before['progress']
                    and trigger['after'].get('score') == before['score'], 'game_cue_success_input_changed')
            if orchard:
                require(trigger['after'].get('state') == 'between', 'orchard_level_not_finished')
                completed = before['orchardCompletion']
                _orchard_completion(trigger['after'], completed)
                prior = trigger['before'].get('orchardCompletion', {})
                fill = prior.get('fill')
                require(prior.get('batchIndex') == completed['batchIndex'] - 1
                        and prior.get('batches') == completed['batches'] and prior.get('capacity') == completed['capacity']
                        and isinstance(fill, list) and len(fill) == 2
                        and all(type(n) is int and 0 <= n <= cap for n, cap in zip(fill, completed['fill']))
                        and sum(n != cap for n, cap in zip(fill, completed['fill'])) == 1
                        and sum(completed['fill']) - sum(fill) == completed['batches'][-1][0],
                        'orchard_final_catch_changed')
        cues = value['cueEvents']
        require(isinstance(cues, list) and any(r.get('cueId') == ref['cueId'] and r.get('status') == 'playing'
            and number(r.get('epochMs')) and origin+trigger['down']['ms'] <= r['epochMs']
            <= window['beforeEpochMs'] for r in cues)
            and any(r.get('cueId') in (None, ref['cueId']) and r.get('status') == 'ready'
                    and number(r.get('epochMs')) and r['epochMs'] >= end for r in cues), 'game_cue_unobserved')
        for raw in cues:
            scope(raw); state(raw.get('state'), False)
            require(raw.get('fromChild') is True and raw.get('documentKey') == document_key
                and raw.get('timeOriginMs') == origin and number(raw.get('ms'))
                and raw.get('epochMs') == origin+raw['ms']
                and (raw.get('cueId') == ref['cueId'] and raw.get('status') in ('playing','ready')
                     or raw.get('cueId') is None and raw.get('status') == 'ready' and raw['epochMs'] >= end),
                'game_cue_wrong_event')
            if raw['status'] == 'playing':
                require(origin+trigger['down']['ms'] <= raw['epochMs'] <= window['beforeEpochMs'],
                        'game_cue_event_outside_trigger')
            require(trigger['before']['epochMs'] <= raw['state']['epochMs'] <= raw['epochMs'],
                    'game_cue_state_clock_changed')
        require(value['invalidations'] == [] and isinstance(value['guardEvents'], list), 'game_cue_invalidated')
        for raw in value['guardEvents']:
            scope(raw)
            if isinstance(raw.get('state'), dict):
                scope(raw['state'])
            if success:
                state(raw.get('state'), False)
                require(raw.get('kind') == 'state' and raw.get('fromChild') is True
                    and raw.get('documentKey') == document_key and number(raw.get('epochMs'))
                    and min(start, *(r['epochMs'] for r in cues)) <= raw['epochMs'] <= after['epochMs']
                    and raw['state']['epochMs'] <= raw['epochMs'], 'game_cue_success_guard_changed')
                continue
            require(raw.get('kind') == 'state' and raw.get('documentKey') == document_key
                and raw.get('fromChild') is True and raw.get('state', {}).get('documentKey') == document_key
                and raw['state'].get('auto') is False and type(raw['state'].get('level')) is int
                and raw['state']['level'] == 0 and raw['state'].get('state') == 'play'
                and all(raw['state'].get(k) == before[k] for k in ('progress','score'))
                and number(raw['state'].get('failures')) and raw['state']['failures'] >= 2,
                'game_cue_reset_or_target_changed')
            lower = min(start, *(r['epochMs'] for r in cues))
            require(number(raw.get('epochMs')) and number(raw['state'].get('epochMs'))
                and lower <= raw['state']['epochMs'] <= raw['epochMs'] <= after['epochMs']
                and ('roundIndex' not in raw['state'] or type(raw['state']['roundIndex']) is int
                     and raw['state']['roundIndex'] == before['roundIndex'])
                and ('timeOriginMs' not in raw['state'] or raw['state']['timeOriginMs'] == origin)
                and ('autoLoop' not in raw['state'] or raw['state']['autoLoop'] is False),
                'game_cue_guard_target_or_clock_changed')
        if 'motionObservation' in value:
            motion = value['motionObservation']
            require(not success and isinstance(motion, dict), 'game_clock_role_changed')
            content_sha = digest(canonical(next(s for s in legacy._normalized(original)['scenes']
                                                if s['id'] == scene['id'])['content']))
            require(motion.get('contentSha256') == content_sha, 'game_clock_binding_changed')
            _game_clock(motion.get('baseline'), scene['id'], document_key, content_sha, False, goal_action['id'])
            _game_clock(motion.get('duringCue'), scene['id'], document_key, content_sha, True, action['id'])
            require(motion['baseline']['window']['afterEpochMs'] <= inputs[0]['before']['epochMs']
                    and start <= motion['duringCue']['window']['beforeEpochMs']
                    <= motion['duringCue']['window']['afterEpochMs'] <= end, 'game_clock_outside_cue')
        result[action['id']] = value
    return result


def _depot_state(capture, scene, action, following, clip):
    from courseware.tools.authored_action_excerpt import DEPOT_V1_SHA, sorting_depot_levels

    proof = capture['depotState']
    require(isinstance(proof, dict) and set(proof) == {'before', 'after', 'configSha256'}
            and capture['phase'] == 'teacher-first-result' and capture['withinAudioPlayback'] is True
            and action['type'] == 'widget_setState' and action.get('waitForDemoResult') is True
            and following.get('type') == 'speech' and following.get('id') == clip['actionId']
            and capture.get('iframeTitle') == 'Interactive Scene ' + scene['id'], 'depot_state_unbound')
    levels = sorting_depot_levels(scene['content']['html'])
    level = levels[0]
    require(proof['configSha256'] == digest(canonical(level)), 'depot_configuration_changed')
    rows = level['map']
    require(isinstance(rows, list) and 4 <= len(rows) <= 7 and isinstance(rows[0], str)
            and 6 <= len(rows[0]) <= 12
            and all(isinstance(row, str) and len(row) == len(rows[0]) and re.fullmatch('[#.S]+', row)
                    for row in rows), 'depot_configuration_changed')
    width = len(rows[0])
    floor = ''.join(rows)
    items, docks = level['items'], level['docks']
    require(isinstance(items, list) and isinstance(docks, list) and 2 <= len(items) == len(docks) <= 5,
            'depot_configuration_changed')
    dock_cells = {}
    for row in docks + items:
        x, y = row.get('x'), row.get('y')
        require(type(x) is int and type(y) is int and 0 <= x < width and 0 <= y < len(rows)
                and floor[y * width + x] == '.' and isinstance(row.get('group'), str)
                and isinstance(row.get('token' if row in items else 'sample'), str), 'depot_configuration_changed')
    for dock in docks:
        cell = dock['y'] * width + dock['x']
        require(cell not in dock_cells, 'depot_configuration_changed')
        dock_cells[cell] = dock
    window = capture['captureWindow']
    before, after = proof['before'], proof['after']
    require(isinstance(before, dict) and isinstance(after, dict), 'depot_state_invalid')
    for row in (before, after):
        require(set(row) == {'sample', 'config', 'clock', 'slideStart', 'previous', 'positions'}
                and row['config'] == level and number(row['clock']) and number(row['slideStart'])
                and row['clock'] >= row['slideStart'], 'depot_state_invalid')
        sample = row['sample']
        require(isinstance(sample, dict) and sample.get('documentKey') == capture['documentKey']
                and number(sample.get('epochMs'))
                and window['beforeEpochMs'] <= sample['epochMs'] <= window['afterEpochMs']
                and sample.get('auto') is True and sample.get('state') == 'between'
                and type(sample.get('level')) is int and sample['level'] == 0
                and all(sample.get(key) == capture['state'].get(key) for key in
                        ('level', 'auto', 'autoLoop', 'paused', 'progress', 'score', 'state')),
                'depot_picture_window_changed')
        for positions in (row['positions'], row['previous']):
            require(isinstance(positions, list) and len(positions) == len(items)
                    and all(type(p) is int for p in positions), 'depot_item_state_invalid')
            cells = [p if p >= 0 else -1 - p for p in positions]
            require(len(set(cells)) == len(cells) and all(0 <= p < len(floor) and floor[p] != '#' for p in cells),
                    'depot_item_state_invalid')
            for index, (position, cell) in enumerate(zip(positions, cells)):
                expected = dock_cells.get(cell)
                require((position < 0 and expected is not None and expected['group'] == items[index]['group'])
                        or (position >= 0 and expected is None), 'depot_dock_group_changed')
    require(before['sample']['epochMs'] <= after['sample']['epochMs'] and before['clock'] <= after['clock']
            and all(before[key] == after[key] for key in ('slideStart', 'previous', 'positions')),
            'depot_state_changed_during_picture')
    old, current = before['previous'], before['positions']
    changed = [i for i, (a, b) in enumerate(zip(old, current)) if a != b]
    require(len(changed) == 1, 'depot_delivery_unobserved')
    index = changed[0]
    a, b = old[index], -1 - current[index]
    require(a >= 0 and current[index] < 0
            and abs(a // width - b // width) + abs(a % width - b % width) == 1
            and sum(p < 0 for p in current) == capture['state']['progress'], 'depot_delivery_unobserved')
    return {'template': 'sortingDepot', 'templateSha256': DEPOT_V1_SHA, 'level': 1,
            'configSha256': proof['configSha256'], 'itemIndex': index,
            'token': items[index]['token'], 'group': items[index]['group'],
            'previousCell': a, 'dockCell': b, 'dockSample': dock_cells[b]['sample'],
            'remainingItems': [{'index': i, 'token': item['token'], 'group': item['group'], 'cell': p}
                               for i, (item, p) in enumerate(zip(items, current)) if p >= 0],
            'positionObservation': 'same-game-document-state-bracketing-original-audio-picture',
            'drawInterpolationSettledAtBothSamples': before['clock'] - before['slideStart'] >= .15,
            'collisionFrameObserved': False}


def _visual_declarations(report, snapshots):
    origin = str(PurePosixPath(report['sourceBinding']['source']) / 'brief.json')
    if origin not in snapshots:
        return []
    brief = json.loads(snapshots[origin])
    return [check for check in brief.get('criticalVisualChecks', [])
            if check.get('phase') in ('teacher-result', 'after-two-errors', 'level-complete')]


def _teacher_result_capture(capture, declarations, action, next_action):
    result = capture.get('resultVisual')
    require(isinstance(result, dict) and set(result) == {'phase', 'screenshotSha256', 'checks', 'passed'}
            and result['phase'] == 'teacher-result' and result['passed'] is True
            and result['screenshotSha256'] == capture['screenshot']['sha256'] and capture['withinAudioPlayback']
            and next_action.get('type') == 'speech' and next_action.get('id') == capture['speechActionId'],
            'teacher_result_visual_unbound')
    checks = [check for check in declarations if check['actionId'] == action['id']
              and check['speechActionId'] == next_action['id']]
    require(checks and [row.get('id') for row in result['checks']] == [check['id'] for check in checks],
            'teacher_result_visual_declaration_changed')
    _validate_result_geometry(result, checks)
    return checks


def _validate_result_geometry(result, checks):
    for proof, check in zip(result['checks'], checks):
        require(set(proof) == {'id', 'targetId', 'targetType', 'baselineSha256', 'before', 'after',
                              'pixelRegion', 'baselineFeature', 'feature', 'passed'}
                and proof['targetId'] == check['targetId']
                and proof['targetType'] == ('game-canvas' if check['targetId'] == 'gm' else 'authored-result-image')
                and proof['baselineSha256'] == check['baseline']['sha256'] and proof['passed'] is True,
                'teacher_result_visual_target_changed')
        fields = ('left', 'top', 'width', 'height')
        a, b = proof['before'], proof['after']
        require(all(row.get('samplePointsHit') is True and len(row.get('samplePoints', [])) == 9
                    and all(number(row[box].get(key)) for box in ('bounds', 'visible') for key in fields)
                    and all(abs(row['bounds'][key] - row['visible'][key]) <= .5 for key in fields)
                    for row in (a, b))
                and all(abs(a[box][key] - b[box][key]) <= .05 for box in ('bounds', 'visible') for key in fields)
                and _result_pixel_box(a['visible']) == _result_pixel_box(b['visible']) == proof['pixelRegion'],
                'teacher_result_visual_geometry_changed')


def _result_pixel_box(box):
    left, top = math.ceil(box['left']), math.ceil(box['top'])
    return {'left': left, 'top': top, 'width': math.floor(box['left'] + box['width']) - left,
            'height': math.floor(box['top'] + box['height']) - top}


def _result_color_feature(image, color):
    width, height = image.size
    rgba = image.convert('RGBA')
    hits = {i for i, pixel in enumerate(rgba.getdata()) if pixel[3] >= 250 and
            all(abs(value - pixel[channel]) <= color['tolerance'] for channel, value in enumerate(color['rgb']))}
    best = {'width': 0, 'height': 0, 'area': 0}
    for start in range(width * height):
        if start not in hits:
            continue
        hits.remove(start)
        queue = [start]
        left = right = start % width
        top = bottom = start // width
        for point in queue:
            x, y = point % width, point // width
            left, right, top, bottom = min(left, x), max(right, x), min(top, y), max(bottom, y)
            neighbors = (point - 1 if x else -1, point + 1 if x < width - 1 else -1,
                         point - width if y else -1, point + width if y < height - 1 else -1)
            for neighbor in neighbors:
                if neighbor in hits:
                    hits.remove(neighbor)
                    queue.append(neighbor)
        if len(queue) > best['area']:
            best = {'width': right - left + 1, 'height': bottom - top + 1, 'area': len(queue)}
    return best


def _replay_teacher_result_pixels(capture, raw, report, snapshots):
    from io import BytesIO
    from PIL import Image
    file_pin(capture['screenshot'], raw)
    scope = PurePosixPath(report['sourceBinding']['source'])
    with Image.open(BytesIO(raw)) as picture:
        require(picture.format == 'PNG' and picture.size == (640, 360), 'teacher_result_visual_png_invalid')
        field = 'resultVisual' if 'resultVisual' in capture else 'lateVisual'
        for proof, check in zip(capture[field]['checks'], capture[field + 'Declarations']):
            box = proof['pixelRegion']
            left, top, width, height = (box[k] for k in ('left', 'top', 'width', 'height'))
            require(0 <= left < left + width <= 640 and 0 <= top < top + height <= 360,
                    'teacher_result_visual_crop_changed')
            relative = PurePosixPath(check['baseline']['path'])
            require(not relative.is_absolute() and '..' not in relative.parts, 'teacher_result_visual_baseline_changed')
            raw_baseline = snapshots.get(str(scope / relative), b'')
            require(digest(raw_baseline) == proof['baselineSha256'], 'teacher_result_visual_baseline_changed')
            with Image.open(BytesIO(raw_baseline)) as baseline:
                baseline_feature = _result_color_feature(baseline, check['colorCore'])
            feature = _result_color_feature(picture.crop((left, top, left + width, top + height)), check['colorCore'])
            require(feature == proof['feature'] and baseline_feature == proof['baselineFeature']
                    and all(feature[k] >= check['minimum'][k] and baseline_feature[k] >= check['minimum'][k]
                            for k in ('width', 'height', 'area')), 'teacher_result_visual_pixels_changed')


def _replay_bound_visual(capture, raw, report, snapshots):
    if 'resultVisual' in capture or 'lateVisual' in capture:
        _replay_teacher_result_pixels(capture, raw, report, snapshots)
    else:
        file_pin(capture['screenshot'], raw)
        legacy._png(raw)


def _report(report, original, snapshots, producer_raws):
    require(isinstance(report, dict) and set(report) == {
        'schemaVersion', 'mode', 'ok', 'formalVoicedG6', 'actualStudentAcceptance',
        'realDatabaseWrites', 'sourceUnchanged', 'sourceBinding', 'producer', 'runtime',
        'fixture', 'originalRecordings', 'excerpts', 'paid', 'errors'}, 'producer_schema_invalid')
    require(report['schemaVersion'] == PRODUCER_SCHEMA and report['mode'] == MODE
            and report['ok'] is True and report['sourceUnchanged'] is True
            and report['formalVoicedG6'] is False and report['actualStudentAcceptance'] is False
            and report['realDatabaseWrites'] == 0 and report['errors'] == [], 'producer_not_successful')
    paid = report['paid']
    require(isinstance(paid, dict) and all(paid.get(k) == 0 for k in (
        'paidRequestsSent', 'paidAttemptsBlocked', 'audioRequestsBlocked', 'unexpectedRequestsBlocked'))
        and paid.get('attempts') == [], 'producer_network_not_private')
    runtime = report['runtime']
    before, after = runtime.get('fingerprintBefore', {}), runtime.get('fingerprintAfter', {})
    require(runtime.get('unchanged') is True and isinstance(before.get('buildId'), str)
            and before['buildId'] and before.get('buildId') == after.get('buildId')
            and all(sha(f.get(k)) for f in (before, after) for k in ('htmlSha256', 'healthSha256')),
            'runtime_changed_or_unbound')
    require(isinstance(runtime.get('assets'), list), 'runtime_assets_missing')
    _producer_sources(report, producer_raws)
    fixture = report['fixture']
    require(isinstance(fixture.get('classroomId'), str) and fixture['classroomId']
            and sha(fixture.get('sha256')) and sha(fixture.get('servedClassroomSha256'))
            and isinstance(fixture.get('scenes'), list), 'fixture_unbound')
    served = {s['sceneId']: s for s in fixture['scenes']}
    require(len(served) == len(fixture['scenes']), 'served_scene_duplicate')
    recordings = _recordings(report, original, snapshots)
    normalized = {s['id']: s for s in legacy._normalized(original)['scenes']}
    scenes = {s['id']: s for s in original['scenes']}
    captures, excerpts = {}, set()
    previous_by_document = {}
    native_order_document = None
    result_declarations = _visual_declarations(report, snapshots)
    for excerpt in report['excerpts']:
        sid = excerpt.get('sceneId')
        require(sid in scenes and sid not in excerpts and sid in served
                and scenes[sid]['type'] in ('slide', 'interactive')
                and excerpt.get('ok') is True and excerpt.get('errors') == [], 'excerpt_invalid')
        excerpts.add(sid)
        require(all(sha(served[sid].get(k)) for k in ('servedContentSha256',
                    'servedActionsSha256', 'servedHtmlSha256')), 'served_scene_unbound')
        scene, clean = scenes[sid], normalized[sid]
        actions = scene['actions']
        through = excerpt.get('range', {}).get('throughOrdinal')
        require(type(through) is int and 1 <= through <= len(actions), 'range_invalid')
        prefix = actions[:through]
        require(excerpt['range'] == {'fromOrdinal': 1, 'throughOrdinal': through,
            'throughActionId': prefix[-1]['id'], 'actionsSha256': digest(canonical(prefix))}
            and excerpt.get('fullActionsSha256') == digest(canonical(actions))
            and excerpt.get('authoredSceneSha256') == digest(canonical(clean))
            and excerpt.get('authoredContentSha256') == digest(canonical(clean['content']))
            and excerpt.get('originalActions') == [
                {'ordinal': i, 'id': a['id'], 'type': a['type'], 'sha256': digest(canonical(a))}
                for i, a in enumerate(prefix, 1)], 'authored_range_changed')
        continuity = excerpt.get('continuity', {})
        keys = continuity.get('documentKeys')
        require(continuity.get('sameDocument') is True and isinstance(keys, list)
                and len(keys) == 1 and isinstance(keys[0], str) and keys[0]
                and continuity.get('invalidations') == [] and continuity.get('unexpectedActions') == [],
                'document_continuity_failed')
        document_key = keys[0]
        trace = excerpt.get('actionTrace')
        require(isinstance(trace, list) and trace, 'action_trace_missing')
        first_goal_source = _explicit_first_goal_source(excerpt, original, scene, prefix)
        level_source = _level_sequence_source(excerpt, original, scene, prefix)
        linear_source = first_goal_source or level_source
        excluded = set(linear_source['linearExcludedActionIds']) if linear_source else set()
        action_rows, last_epoch, primary_ordinal = {}, -1, 0
        calibrated = any('orderClock' in row.get('observed', {}) for row in trace)
        frame_clock = excerpt.get('frameClock')
        frame_offsets = _native_frame_clock(frame_clock, document_key) if frame_clock is not None else None
        require(frame_offsets is None or calibrated, 'action_trace_clock_missing')
        previous_primary_clock = None
        for sequence, row in enumerate(trace, 1):
            ordinal = row.get('sourceOrdinal')
            require(row.get('sequence') == sequence and type(ordinal) is int and 1 <= ordinal <= through,
                    'action_trace_sequence_changed')
            action = prefix[ordinal - 1]
            require(action['id'] not in excluded and row.get('sourceActionId') == action['id']
                    and row.get('sourceActionSha256') == digest(canonical(action))
                    and row.get('bindingBasis') in ('native-explicit-action-id', 'matched-frozen-contiguous-order')
                    and row.get('kind') in ('native-message', 'speech-playing', 'speech-ended', 'highlight-change'),
                    'action_trace_binding_changed')
            observed = row.get('observed', {})
            require(number(observed.get('epochMs')) and (calibrated or observed['epochMs'] >= last_epoch)
                    and observed.get('documentKey') == document_key, 'action_trace_clock_or_document_changed')
            last_epoch = observed['epochMs']
            if calibrated:
                clock = observed.get('orderClock')
                clock_document = observed.get('orderDocumentKey')
                expected_document = observed.get('sourceDocumentKey') if row['kind'].startswith('speech-') else document_key
                require(isinstance(clock_document, str) and clock_document and clock_document == expected_document,
                        'action_trace_clock_or_document_changed')
                if clock_document != document_key:
                    native_order_document = native_order_document or clock_document
                    require(clock_document == native_order_document, 'action_trace_clock_or_document_changed')
                if frame_offsets is None:
                    low, high = _excerpt_order_interval(clock, last_epoch)
                else:
                    require(clock_document in (document_key, frame_clock['parentKey']),
                            'action_trace_clock_or_document_changed')
                    low, high = _native_order_interval(clock, last_epoch,
                                                      frame_offsets if clock_document == document_key else (0, 0))
                previous = previous_by_document.get(clock_document)
                if previous:
                    require(clock.get('anchor') == previous.get('anchor') and clock['originMs'] == previous['originMs']
                            and clock['sequence'] > previous['sequence']
                            and clock['monotonicMs'] >= previous['monotonicMs'], 'action_trace_document_order_changed')
                previous_by_document[clock_document] = clock
                if row['kind'] != 'highlight-change':
                    if previous_primary_clock and previous_primary_clock[0] != clock_document:
                        prior_document, prior_low, prior_high, prior_row = previous_primary_clock
                        require(prior_high < low or frame_clock is not None
                                and prior_document == frame_clock['parentKey'] and clock_document == document_key
                                and prior_low <= high and _native_end_precedes_message(
                                    prior_row, row, frame_clock.get('channelId'), frame_offsets[1]),
                                'action_trace_cross_document_order_unresolved')
                    previous_primary_clock = (clock_document, low, high, row)
            if row['kind'] != 'highlight-change':
                require(ordinal >= primary_ordinal, 'action_trace_reordered')
                primary_ordinal = ordinal
            if row['kind'] in ('speech-playing', 'speech-ended'):
                require(observed.get('isTrusted') is True, 'untrusted_original_audio')
            if row['kind'] == 'native-message' and action['type'] == 'widget_setState':
                require(observed.get('state') == action.get('state'), 'observed_state_not_authored')
            if row['kind'] in ('native-message', 'highlight-change') and action['type'] == 'widget_highlight':
                require(observed.get('target') == action.get('target'), 'observed_highlight_not_authored')
            action_rows.setdefault(action['id'], []).append(row)
        expected_audio = [a['id'] for a in prefix if a['id'] not in excluded
                          and (a['type'] == 'speech' or a.get('demoRecording') is not None)]
        for action in prefix:
            if action['id'] in excluded:
                continue
            rows = action_rows.get(action['id'], [])
            require(bool(rows), 'original_action_unobserved')
            if action['id'] not in expected_audio:
                require(any(r['kind'] == 'native-message' for r in rows), 'native_action_unobserved')
        playback = excerpt.get('playback', {})
        clips = playback.get('clips', [])
        require(playback.get('passed') is True and playback.get('errors') == []
                and playback.get('expectedAudioActionIds') == expected_audio
                and [c.get('actionId') for c in clips] == expected_audio, 'audio_sequence_incomplete')
        clip_map, previous_end = {}, -1
        for clip in clips:
            recording = recordings.get((sid, clip['actionId']))
            require(recording is not None and clip.get('actionSha256') == recording['actionSha256']
                    and clip.get('audioPath') == recording['audioPath']
                    and clip.get('observedAudioPath') == recording['servedAudioPath']
                    and clip.get('pathBinding') == 'stock-private-pcm-url-projection'
                    and clip.get('sha256') == recording['wave']['sha256'], 'audio_binding_changed')
            _audio_source(clip, recording, snapshots[recording['wave']['path']])
            start, end = clip.get('startedEpochMs'), clip.get('endedEpochMs')
            require(number(start) and number(end) and end > start >= previous_end
                    and number(clip.get('playbackRate')) and clip['playbackRate'] > 0
                    and clip.get('muted') is False and clip.get('interrupted') is False
                    and number(clip.get('durationMs'))
                    and abs(clip['durationMs'] - recording['pcm']['durationMs']) <= 1,
                    'audio_not_naturally_completed')
            for kind, epoch in (('speech-playing', start), ('speech-ended', end)):
                matched = [r for r in action_rows[clip['actionId']] if r['kind'] == kind]
                require(len(matched) == 1 and abs(matched[0]['observed']['epochMs'] - epoch) <= 1,
                        'audio_trace_changed')
                require(isinstance(clip.get('sourceDocumentKey'), str) and clip['sourceDocumentKey']
                        and matched[0]['observed'].get('sourceDocumentKey') == clip['sourceDocumentKey'],
                        'audio_source_document_changed')
                if calibrated:
                    clock = matched[0]['observed']['orderClock']
                    require(sum(event.get('type') == kind.removeprefix('speech-')
                                and event.get('trusted') is True and event.get('ms') == clock['monotonicMs']
                                for event in clip.get('events', [])) == 1, 'audio_trace_clock_changed')
            _audio_events(clip.get('events'))
            previous_end = end
            clip_map[clip['actionId']] = clip
        cue_prefix = clip_map
        if first_goal_source:
            first_clip = _first_game_goal(excerpt, first_goal_source, scene, recordings, clip_map, action_rows,
                                          document_key, snapshots)
            cue_prefix = clip_map | {first_clip['actionId']: first_clip}
        game_cues = _game_cues(excerpt, original, scene, prefix, recordings, cue_prefix, document_key, snapshots,
                              first_goal_source)
        cue_clips = {key: value['clip'] for key, value in game_cues.items()}
        handoffs = []
        step_links = _level_step_links(excerpt)
        own_results = [check for check in result_declarations if check.get('phase') == 'teacher-result' and check['sceneId'] == sid
                       and any(check['actionId'] == row['id'] for row in prefix)]
        own_late = [check for check in result_declarations if check['sceneId'] == sid
                    and check.get('phase') in ('after-two-errors', 'level-complete')]
        checked_late = []
        checked_results = []
        require(not step_links or level_source is not None, 'level_step_picture_without_level_proof')
        for capture in excerpt.get('captures', []):
            cid, ordinal = capture.get('captureId'), capture.get('triggerActionOrdinal')
            require(isinstance(cid, str) and ID.fullmatch(cid) and cid not in captures
                    and capture.get('phase') in PHASES and type(ordinal) is int and 1 <= ordinal <= through,
                    'capture_invalid')
            action = prefix[ordinal - 1]
            require(capture.get('triggerActionId') == action['id']
                    and capture.get('triggerActionSha256') == digest(canonical(action))
                    and capture.get('documentKey') == document_key
                    and isinstance(capture.get('iframeTitle'), str) and capture['iframeTitle']
                    and type(capture.get('actionTraceSequence')) is int
                    and 1 <= capture['actionTraceSequence'] <= len(trace), 'capture_action_changed')
            trigger = trace[capture['actionTraceSequence'] - 1]
            require(trigger['sourceActionId'] == action['id'], 'capture_trace_mismatch')
            window = capture.get('captureWindow', {})
            require(set(window) == {'beforeEpochMs', 'afterEpochMs'}
                    and all(number(x) for x in window.values())
                    and window['afterEpochMs'] >= window['beforeEpochMs'] >= trigger['observed']['epochMs'],
                    'capture_clock_invalid')
            copied = deepcopy(capture)
            copied['sceneId'] = sid
            copied['execution'] = ('trusted-operator' if capture['phase'].startswith(('player-', 'level-'))
                                   or capture['phase'] in ('after-errors', 'after-round-success') else 'authored-native-actions')
            speech_id = capture.get('speechActionId')
            if capture['phase'] in ('level-step-cue', 'level-entry-cue'):
                require(cid in step_links and speech_id is not None and (sid, speech_id) in recordings,
                        'level_step_picture_unbound')
                clip = _level_step_picture(capture, step_links.pop(cid), recordings[sid, speech_id], document_key)
                copied['levelStepAudio'] = clip
                copied['withinAudioPlayback'] = True
            elif speech_id is not None:
                require('levelStep' not in capture, 'level_step_picture_wrong_phase')
                available = clip_map | cue_clips
                require(speech_id in available and capture.get('recordingSha256') == available[speech_id]['sha256'],
                        'capture_audio_changed')
                clip = available[speech_id]
                copied['withinAudioPlayback'] = (window['beforeEpochMs'] >= clip['startedEpochMs']
                                                and window['afterEpochMs'] <= clip['endedEpochMs'])
                if speech_id in game_cues:
                    observation = game_cues[speech_id]
                    require(observation['captureId'] == cid and copied['withinAudioPlayback'], 'game_cue_capture_changed')
                    copied['currentGameCue'] = {'cueId': observation['source']['cueId'],
                        'trigger': 'trusted-player-after-two-errors', 'triggerStepIndex': observation['triggerStepIndex'],
                        'failures': observation['playingState']['failures'], 'helpStateObserved': True,
                        'roundIndex': observation['playingState']['roundIndex'],
                        'captureWindow': deepcopy(window),
                        'highlightPixelMeaning': 'manual-review-required', 'independentQuiz': False}
                    if observation['source'].get('role') == 'after-round-success':
                        copied['currentGameCue'] = {'cueId': observation['source']['cueId'],
                            'role': 'after-round-success', 'trigger': 'trusted-player-completed-round',
                            'triggerStepIndex': observation['triggerStepIndex'],
                            'progress': observation['playingState']['progress'],
                            'score': observation['playingState']['score'],
                            'roundCount': observation['playingState']['roundCount'],
                            'studentControls': 'not-asserted-in-completed-round-role',
                            'captureWindow': deepcopy(window), 'highlightPixelMeaning': 'manual-review-required',
                            'independentQuiz': False}
                    if 'motionObservation' in observation:
                        copied['currentGameCue']['simulationClockObservation'] = deepcopy(observation['motionObservation'])
            else:
                require(capture.get('recordingSha256') is None, 'capture_audio_unbound')
                copied['withinAudioPlayback'] = False
            if capture['phase'] == 'authored-highlight':
                require(action['type'] == 'widget_highlight', 'capture_phase_not_authored')
                _visibility(capture.get('targetVisibility'), copied, action)
                runs = [i for i, a in enumerate(actions, 1) if a.get('waitForDemoResult') is True]
                hands = [i for i, a in enumerate(actions, 1) if a.get('type') == 'widget_setState'
                         and a.get('state', {}).get('demo') is False and a['state'].get('level') == 1]
                require(len(runs) == len(hands) == 1 and runs[0] < hands[0], 'highlight_source_phase_ambiguous')
                expected_phase = 'initial' if ordinal < runs[0] else 'first-result' if ordinal < hands[0] else 'handoff'
                require(capture['targetVisibility']['phase'] == expected_phase, 'highlight_wrong_source_phase')
            state = capture.get('state', {})
            if capture['phase'] == 'after-round-success':
                require(speech_id in game_cues and game_cues[speech_id]['source'].get('role') == 'after-round-success'
                        and capture.get('interactionAvailability') == 'not-asserted-in-completed-round-role',
                        'success_capture_role_unbound')
            if capture['phase'] == 'teacher-first-result':
                require(action['type'] == 'widget_setState' and action.get('waitForDemoResult') is True
                        and state.get('auto') is True and state.get('state') == 'between',
                        'teacher_result_unobserved')
            if 'resultVisual' in capture:
                require(capture['phase'] == 'teacher-first-result', 'teacher_result_visual_wrong_phase')
                copied['resultVisualDeclarations'] = _teacher_result_capture(
                    copied, own_results, action, actions[ordinal] if ordinal < len(actions) else {})
                checked_results.extend(check['id'] for check in copied['resultVisualDeclarations'])
            if 'lateVisual' in capture:
                phase = {'after-errors': 'after-two-errors', 'level-complete': 'level-complete'}.get(capture['phase'])
                late = capture['lateVisual']
                checks = [check for check in own_late if check['phase'] == phase]
                require(checks and late.get('phase') == phase and late.get('passed') is True
                        and late.get('screenshotSha256') == capture['screenshot']['sha256']
                        and [row.get('id') for row in late['checks']] == [check['id'] for check in checks],
                        'late_critical_visual_declarations_changed')
                _validate_result_geometry(late, checks)
                copied['lateVisualDeclarations'] = checks
                checked_late.extend(check['id'] for check in checks)
            if 'depotState' in capture:
                require(speech_id in clip_map, 'depot_state_audio_unbound')
                copied['depotDelivery'] = _depot_state(
                    copied, scene, action, actions[ordinal] if ordinal < len(actions) else {}, clip_map[speech_id])
            if capture['phase'] == 'original-handoff':
                require(action['type'] == 'widget_setState' and action.get('state', {}).get('demo') is False
                        and action['state'].get('level') == 1 and state.get('auto') is False
                        and state.get('progress') == 0 and state.get('score') == 0,
                        'handoff_not_authored_or_zero')
                handoffs.append(capture)
            if copied['execution'] == 'trusted-operator':
                require(state.get('auto') is False and bool(handoffs)
                        and window['beforeEpochMs'] >= handoffs[-1]['captureWindow']['afterEpochMs'],
                        'player_before_original_handoff')
            captures[cid] = copied
        require(sorted(checked_late) == sorted(check['id'] for check in own_late),
                'late_critical_visual_missing')
        require(not step_links, 'level_step_picture_missing')
        require(sorted(checked_results) == sorted(check['id'] for check in own_results), 'teacher_result_visual_missing')
        if 'replayAfterHandoff' in excerpt:
            replay = _task_replay(excerpt['replayAfterHandoff'], original, scene, prefix,
                                  recordings, clip_map, handoffs, document_key, snapshots)
            for copied in captures.values():
                if copied['sceneId'] == sid:
                    copied['currentTaskReplay'] = replay
        if 'replayAfterErrors' in excerpt:
            replay = _task_replay(excerpt['replayAfterErrors'], original, scene, prefix,
                recordings, clip_map, handoffs, document_key, snapshots, after_errors=True,
                error_cues=game_cues, interaction=excerpt.get('interaction'))
            for copied in captures.values():
                if copied['sceneId'] == sid:
                    copied['currentTaskReplayAfterErrors'] = replay
        _interaction(excerpt, captures, document_key, original, level_source=level_source,
                     recordings=recordings, snapshots=snapshots)
    require(bool(excerpts) and bool(captures), 'captures_empty')
    return captures


def _summary(capture, report, original):
    from courseware.tools.game_audio import game_only_speech_ids
    game_only = game_only_speech_ids(original)
    def rect(value):
        return {k: value[k] for k in ('left', 'top', 'width', 'height')
                if number(value.get(k))}
    result = {k: deepcopy(capture[k]) for k in ('captureId', 'sceneId', 'phase', 'execution',
        'triggerActionId', 'triggerActionOrdinal', 'triggerActionSha256', 'speechActionId',
        'recordingSha256', 'withinAudioPlayback')}
    result['screenshotSha256'] = capture['screenshot']['sha256']
    result['documentKey'] = capture['documentKey']
    result['physicalPresentation'] = 'not-measured'
    if 'currentTaskReplay' in capture:
        result['currentTaskReplay'] = deepcopy(capture['currentTaskReplay'])
    if 'currentTaskReplayAfterErrors' in capture:
        result['currentTaskReplayAfterErrors'] = deepcopy(capture['currentTaskReplayAfterErrors'])
    if 'currentGameCue' in capture:
        result['currentGameCue'] = deepcopy(capture['currentGameCue'])
    result['visibleState'] = {k: capture['state'][k] for k in (
        'state', 'level', 'auto', 'autoLoop', 'paused', 'progress', 'score', 'failures', 'stars')
        if k in capture.get('state', {}) and (isinstance(capture['state'][k], bool)
        or number(capture['state'][k]) or k == 'stars' and isinstance(capture['state'][k], list)
        and all(number(x) for x in capture['state'][k]) or k == 'state'
        and capture['state'][k] in ('ready', 'play', 'between', 'done'))}
    excerpt = next(e for e in report['excerpts'] if e['sceneId'] == capture['sceneId'])
    if any(v['source'].get('role') == 'after-round-success' for v in excerpt.get('gameCueObservations', [])):
        # These are the already independently checked original events, not an
        # ACK, a physical presentation timestamp, or an invented shot count.
        result['observedOriginalPrefix'] = {
            'actions': [{k: deepcopy(row[k]) for k in ('sourceActionId', 'sourceOrdinal',
                'sourceActionSha256', 'bindingBasis', 'observed')}
                for row in excerpt['actionTrace'] if row['kind'] == 'native-message'],
            'audio': [{k: clip[k] for k in ('actionId', 'actionSha256', 'sha256',
                'startedEpochMs', 'endedEpochMs', 'sourceDocumentKey')} for clip in excerpt['playback']['clips']],
            'physicalPresentation': 'not-measured', 'inFlightBubbleCount': 'not-recorded'}
    trace = excerpt['actionTrace'][capture['actionTraceSequence'] - 1]
    result['actionBindingBasis'] = trace['bindingBasis']
    result['acknowledgement'] = 'not-asserted'
    if 'depotDelivery' in capture:
        result['depotDelivery'] = deepcopy(capture['depotDelivery'])
    if capture.get('speechActionId') is not None:
        available = excerpt['playback']['clips'] + [v['clip'] for v in excerpt.get('gameCueObservations', [])]
        clip = (capture.get('levelStepAudio') or next(c for c in available if c['actionId'] == capture['speechActionId']))
        result['originalAudio'] = {k: clip[k] for k in ('actionId', 'actionSha256', 'sha256',
            'startedEpochMs', 'endedEpochMs', 'playbackRate', 'muted')}
        result['originalAudio']['playingAndEndedObserved'] = True
        result['originalAudio']['pathBinding'] = clip['pathBinding']
        result['originalAudio']['sourceBindingBasis'] = clip['sourceObservation']['bindingBasis']
        result['originalAudio']['playbackRole'] = ('game-recording-only'
            if (capture['sceneId'], clip['actionId']) in game_only else 'native-speech')
    value = capture.get('targetVisibility')
    if isinstance(value, dict):
        witness = value['witness']
        result['highlight'] = {'target': value['target'], 'phase': value['phase'],
            'status': value['status'], 'highlightPresent': witness['highlightPresent'],
            'reason': value.get('reason'),
            'geometry': {k: rect(witness['geometry'][k]) for k in ('bounds', 'visible')}}
    if capture['execution'] == 'trusted-operator':
        result['completedGameAudio'] = [
            {**{key: clip[key] for key in ('actionId', 'actionSha256', 'sha256', 'endedEpochMs')},
             'playbackRole': 'game-recording-only'}
            for clip in excerpt['playback']['clips']
            if (capture['sceneId'], clip['actionId']) in game_only
            and clip['endedEpochMs'] <= capture['captureWindow']['beforeEpochMs']]
        inputs = excerpt['interaction']['trustedInputs']
        recipe = next(r for r in excerpt['interaction']['plan']['scenes'] if r['sceneId'] == capture['sceneId'])
        result['trustedInputs'] = [{'input': step['input'], 'trusted': True,
                                   'holdMs': row['holdMs'], 'settleMs': row['settleMs']}
                                  for row, step in zip(inputs, recipe['steps'])
                                  if row['after']['epochMs'] <= capture['captureWindow']['beforeEpochMs']]
    return result


def build_bundle(*, body_path, draft_path, notes_path, source, receipt, selections, out,
                 goal_evidence=None, capture_root=None, retain_runtime_supplement=None):
    source = legacy._no_links(source).resolve(strict=True)
    draft_path, body_path, notes_path = (legacy._no_links(p).resolve(strict=True)
                                        for p in (draft_path, body_path, notes_path))
    raw_inputs = {k: legacy._regular(p) for k, p in (
        ('draft', draft_path), ('body', body_path), ('notes', notes_path), ('receipt', receipt))}
    report = json.loads(raw_inputs['receipt'])
    require(isinstance(report, dict) and report.get('schemaVersion') == PRODUCER_SCHEMA
            and report.get('mode') == MODE, 'producer_schema_invalid')
    binding = report.get('sourceBinding', {})
    require(isinstance(binding, dict) and {'source', 'work', 'draft', 'body', 'lines', 'notes', 'files'}
            <= set(binding), 'source_binding_invalid')
    require(binding.get('source') == str(source) and binding.get('work') == str(draft_path.parent),
            'origin_binding_changed')
    raw_inputs['lines'] = legacy._regular(binding['lines']['path'])
    raw_inputs['standard'] = legacy._regular(STANDARD)
    notes, body = json.loads(raw_inputs['notes']), legacy._body(json.loads(raw_inputs['body']))
    snapshots = {r['path']: legacy._regular(r['path']) for r in binding['files']}
    original = _input_bindings(report, raw_inputs, snapshots)
    producer_raws = {p['path']: legacy._regular(p['path']) for p in report['producer']['tools']}
    _producer_sources(report, producer_raws, live=True)
    captures = _report(report, original, snapshots, producer_raws)
    goal_raw = legacy._regular(goal_evidence) if goal_evidence is not None else None
    _scope(original, notes, selections, captures, json.loads(goal_raw) if goal_raw else None)
    root = legacy._no_links(out).resolve()
    require(not root.exists() and not root.is_relative_to(source)
            and not root.is_relative_to(draft_path.parent) and not root.is_relative_to(body_path.parent),
            'output_inside_frozen_input_or_exists')
    root.mkdir(parents=True)
    (root / 'blobs').mkdir()
    (root / 'pngs').mkdir()

    def store(raw, *, origin=None, png=False):
        name = ('pngs/runtime-' + digest(raw) + '.png') if png else 'blobs/' + digest(raw)
        path = root / name
        if not path.exists():
            legacy._materialize_verified(raw, path, origin)
        else:
            require(legacy._regular(path, root) == raw, 'materialization_changed')
        return {'path': name, 'sha256': digest(raw), 'byteSize': len(raw)}

    paths = {'draft': draft_path, 'body': body_path, 'notes': notes_path,
             'receipt': receipt, 'lines': binding['lines']['path'], 'standard': STANDARD}
    refs = {k: store(raw, origin=paths[k]) for k, raw in raw_inputs.items()}
    if goal_raw is not None:
        refs['goalEvidence'] = store(goal_raw, origin=goal_evidence)
    frozen = [{'origin': row['path'], 'file': store(snapshots[row['path']], origin=row['path'])}
              for row in binding['files']]
    tools = [{'origin': row['path'], 'file': store(producer_raws[row['path']], origin=row['path'])}
             for row in report['producer']['tools']]
    selected_ids = {cid for row in selections for cid in row['captureIds']}
    capture_root = legacy._no_links(capture_root or Path(receipt).parent).resolve(strict=True)
    chosen, summaries = [], {}
    for cid in sorted(selected_ids):
        capture = captures[cid]
        pin = capture['screenshot']
        image = capture_root / PurePosixPath(pin['path']).name
        raw = legacy._regular(image, capture_root)
        file_pin(pin, raw)
        legacy._png(raw)
        chosen.append({'captureId': cid, 'sceneId': capture['sceneId'], 'phase': capture['phase'],
                       'screenshot': store(raw, origin=image, png=True)})
        summaries[cid] = _summary(capture, report, original)
    manifest = {'schemaVersion': SCHEMA, 'inputs': refs, 'snapshot': frozen, 'producerSources': tools,
        'sourceSnapshotSha256': binding['snapshotSha256'],
        'authoredBodySha256': digest(canonical(legacy._normalized(body))),
        'notesSha256': digest(canonical(notes)), 'selections': deepcopy(selections),
        'captures': chosen, 'modelCaptures': summaries, 'standardContext': standard_context(raw_inputs['standard'])}
    proofs = []
    for cid, capture in captures.items():
        if not any(k in capture for k in ('resultVisual', 'levelStepAudio', 'lateVisual')):
            continue
        pin = capture['screenshot']
        image = capture_root / PurePosixPath(pin['path']).name
        raw = legacy._regular(image, capture_root)
        _replay_bound_visual(capture, raw, report, snapshots)
        proofs.append({'captureId': cid, 'screenshot': store(raw, png=True, origin=image)})
    if proofs:
        manifest['resultVisualProofs'] = proofs
    if retain_runtime_supplement is not None:
        old = legacy.load_bundle(retain_runtime_supplement, body, notes)
        require(old.manifest['schemaVersion'] == legacy.SCHEMA, 'retained_must_be_unchanged_v1')
        _copy_retained_bytes(old, root / 'retained')
        manifest['retainedRuntime'] = old.evidence_record()
    (root / legacy.MANIFEST).write_bytes(canonical(manifest))
    return load_bundle(root, body, notes)


def load_bundle(path, body, notes):
    root = Path(path)
    if root.name == legacy.MANIFEST:
        root = root.parent
    root = legacy._no_links(root).resolve(strict=True)
    manifest = json.loads(legacy._regular(root / legacy.MANIFEST, root))
    require(manifest.get('schemaVersion') == SCHEMA
            and manifest.get('authoredBodySha256') == digest(canonical(legacy._normalized(body)))
            and manifest.get('notesSha256') == digest(canonical(notes)), 'body_or_notes_changed')
    require({'draft', 'body', 'lines', 'notes', 'receipt', 'standard'} <= set(manifest['inputs']) <=
            {'draft', 'body', 'lines', 'notes', 'receipt', 'standard', 'goalEvidence'}, 'inputs_invalid')
    raw_inputs = {k: legacy._read_ref(root, ref) for k, ref in manifest['inputs'].items()}
    report = json.loads(raw_inputs['receipt'])
    require(legacy._normalized(json.loads(raw_inputs['body'])) == legacy._normalized(body)
            and json.loads(raw_inputs['notes']) == notes, 'current_input_changed')
    snapshots = {row['origin']: legacy._read_ref(root, row['file']) for row in manifest['snapshot']}
    require([r['origin'] for r in manifest['snapshot']] == [r['path'] for r in report['sourceBinding']['files']],
            'snapshot_changed')
    original = _input_bindings(report, raw_inputs, snapshots)
    tools = {row['origin']: legacy._read_ref(root, row['file']) for row in manifest['producerSources']}
    require(len(tools) == len(manifest['producerSources']), 'producer_source_duplicate')
    captures = _report(report, original, snapshots, tools)
    require(manifest['sourceSnapshotSha256'] == report['sourceBinding']['snapshotSha256']
            and manifest['standardContext'] == standard_context(raw_inputs['standard']), 'policy_or_snapshot_changed')
    _scope(original, notes, manifest['selections'], captures,
           json.loads(raw_inputs['goalEvidence']) if 'goalEvidence' in raw_inputs else None)
    selected = {cid for row in manifest['selections'] for cid in row['captureIds']}
    require({row['captureId'] for row in manifest['captures']} == selected
            and len(manifest['captures']) == len(selected), 'capture_set_changed')
    summaries = {}
    for row in manifest['captures']:
        require(set(row) == {'captureId', 'sceneId', 'phase', 'screenshot'}, 'capture_record_invalid')
        capture = captures[row['captureId']]
        require(row['sceneId'] == capture['sceneId'] and row['phase'] == capture['phase'],
                'capture_binding_changed')
        raw = legacy._read_ref(root, row['screenshot'])
        file_pin(capture['screenshot'], raw)
        legacy._png(raw)
        summaries[row['captureId']] = _summary(capture, report, original)
    require(summaries == manifest['modelCaptures'], 'model_capture_changed')
    proofs = manifest.get('resultVisualProofs', [])
    expected_proofs = {cid for cid, capture in captures.items()
                       if any(k in capture for k in ('resultVisual', 'levelStepAudio', 'lateVisual'))}
    require(isinstance(proofs, list) and len(proofs) == len(expected_proofs)
            and {row['captureId'] for row in proofs} == expected_proofs, 'teacher_result_visual_proofs_changed')
    for row in proofs:
        require(set(row) == {'captureId', 'screenshot'}, 'teacher_result_visual_proofs_changed')
        _replay_bound_visual(captures[row['captureId']], legacy._read_ref(root, row['screenshot']),
                             report, snapshots)
    _retained(root, manifest, body, notes)
    return RuntimeExcerpt(root, manifest, deepcopy(body), deepcopy(notes))


@dataclass(frozen=True)
class RuntimeExcerpt:
    root: Path
    manifest: dict
    body: dict
    notes: dict
    virtual: bool = False

    @property
    def sha256(self):
        return digest(canonical(self.manifest))

    def evidence_record(self):
        return {'schemaVersion': SCHEMA, 'sha256': self.sha256, 'manifest': self.manifest}


def _references(manifest):
    refs = list(manifest['inputs'].values())
    refs += [r['file'] for r in manifest['snapshot']]
    refs += [r['file'] for r in manifest['producerSources']]
    refs += [c['screenshot'] for c in manifest['captures']]
    return refs


def _retained(root, manifest, body, notes, *, virtual=False, media=None):
    record = manifest.get('retainedRuntime')
    if record is None:
        return None
    require(set(record) == {'schemaVersion', 'sha256', 'manifest'}
            and record['schemaVersion'] == legacy.SCHEMA
            and record['sha256'] == digest(canonical(record['manifest'])), 'retained_record_changed')
    if virtual:
        require(record['manifest']['authoredBodySha256'] == digest(canonical(legacy._normalized(body)))
                and record['manifest']['notesSha256'] == digest(canonical(notes)), 'retained_body_changed')
        return legacy.RuntimeSupplement(Path(media), record['manifest'], True)
    value = legacy.load_bundle(Path(root) / 'retained/runtime-supplements' / record['sha256'], body, notes)
    require(value.evidence_record() == record, 'retained_record_changed')
    return value


def _copy_retained_bytes(supplement, destination):
    root = legacy._no_links(Path(destination) / 'runtime-supplements' / supplement.sha256)
    if not root.exists():
        root.mkdir(parents=True)
        refs = list(supplement.manifest['inputs'].values())
        refs += [r['file'] for r in supplement.manifest['snapshot']]
        refs += [r['screenshot'] for r in supplement.manifest['captures']]
        for ref in refs:
            raw = legacy._read_ref(supplement.root, ref)
            target = root / ref['path']
            target.parent.mkdir(parents=True, exist_ok=True)
            if not target.exists():
                legacy._materialize_verified(raw, target, legacy._relative(supplement.root, ref['path']))
        original = supplement.root / legacy.MANIFEST
        legacy._materialize_verified(legacy._regular(original), root / legacy.MANIFEST, original)
    require(legacy._regular(root / legacy.MANIFEST) == legacy._regular(supplement.root / legacy.MANIFEST),
            'retained_original_bytes_changed')
    body = legacy._body(json.loads(legacy._read_ref(supplement.root, supplement.manifest['inputs']['body'])))
    notes = json.loads(legacy._read_ref(supplement.root, supplement.manifest['inputs']['notes']))
    return legacy.load_bundle(root, body, notes)


def install(supplement, destination):
    root = legacy._no_links(Path(destination) / 'runtime-supplements' / supplement.sha256)
    if not root.exists():
        root.mkdir(parents=True)
        for ref in _references(supplement.manifest):
            raw = legacy._read_ref(supplement.root, ref)
            target = root / ref['path']
            target.parent.mkdir(parents=True, exist_ok=True)
            if not target.exists():
                legacy._materialize_verified(raw, target, legacy._relative(supplement.root, ref['path']))
        old = _retained(supplement.root, supplement.manifest, supplement.body, supplement.notes)
        if old is not None:
            _copy_retained_bytes(old, root / 'retained')
        (root / legacy.MANIFEST).write_bytes(canonical(supplement.manifest))
    result = load_bundle(root, supplement.body, supplement.notes)
    old = _retained(root, result.manifest, result.body, result.notes)
    if old is not None:
        legacy.install(old, destination)
    return result


def from_evidence(record, media, body, notes, *, virtual=False):
    require(isinstance(record, dict) and set(record) == {'schemaVersion', 'sha256', 'manifest'}
            and record['schemaVersion'] == SCHEMA
            and digest(canonical(record['manifest'])) == record['sha256'], 'evidence_record_changed')
    require(record['manifest'].get('schemaVersion') == SCHEMA
            and record['manifest'].get('authoredBodySha256') == digest(canonical(legacy._normalized(body)))
            and record['manifest'].get('notesSha256') == digest(canonical(notes)), 'body_or_notes_changed')
    if virtual:
        _retained(media, record['manifest'], body, notes, virtual=True, media=media)
        return RuntimeExcerpt(Path(media), record['manifest'], deepcopy(body), deepcopy(notes), True)
    result = load_bundle(legacy._no_links(media).resolve().parent / 'runtime-supplements' / record['sha256'],
                         body, notes)
    require(result.manifest == record['manifest'], 'evidence_record_changed')
    _current_audio(result, media)
    return result


def _current_audio(supplement, media):
    report = json.loads(legacy._read_ref(supplement.root, supplement.manifest['inputs']['receipt']))
    scenes = {s['id']: s for s in supplement.body['scenes']}
    for recording in report['originalRecordings']:
        scene = scenes.get(recording['sceneId'])
        action = scene['actions'][recording['actionOrdinal'] - 1] if scene is not None else None
        require(action is not None and action.get('id') == recording['actionId'], 'current_audio_action_changed')
        url = action.get('audioUrl') if recording['kind'] == 'speech' else action.get('demoRecording', {}).get('audioUrl')
        require(isinstance(url, str) and url.split('/')[4:] == recording['audioPath'].split('/')[4:],
                'current_audio_binding_changed')
        current = legacy._regular(Path(media) / PurePosixPath(recording['wave']['path']).name, media)
        require(digest(current) == recording['wave']['sha256'], 'current_pcm_changed')


def attach_requests(requests, supplement, media, *, virtual=False):
    from courseware.tools import verify
    manifest = supplement.manifest
    if not virtual:
        _current_audio(supplement, media)
    selected = {(r['kind'], r['id']): r for r in manifest['selections']}
    old_record = manifest.get('retainedRuntime')
    if old_record is not None:
        old = legacy.from_evidence({'runtimeSupplement': old_record}, media,
                                   supplement.body, supplement.notes, virtual=virtual)
        result = legacy.attach_requests(requests, old, media, virtual=virtual)
    else:
        result = deepcopy(requests)
    used = set()
    for request in result:
        if request['kind'] not in ('speech', 'teaching'):
            continue
        runtime_paths = {request['images'][p['attachment'] - 1] for item in request['items']
                         for p in item.get('pictures', []) if 'runtimeSha256' in p}
        for item in request['items']:
            choice = selected.get((request['kind'], item['id']))
            if choice is None:
                continue
            require(request.get('speechContextVersion') == 3, 'context_v3_required')
            used.add((request['kind'], item['id']))
            item.pop('runtimeSupplement', None)
            item['pictures'] = [p for p in item.get('pictures', []) if 'runtimeSha256' not in p]
        referenced = {request['images'][p['attachment'] - 1] for item in request['items']
                      for p in item.get('pictures', []) if 'attachment' in p}
        old_images = request['images']
        request['images'] = [p for p in old_images if p not in runtime_paths or p in referenced]
        for item in request['items']:
            for picture in item.get('pictures', []):
                if 'attachment' in picture:
                    picture['attachment'] = request['images'].index(old_images[picture['attachment'] - 1]) + 1
        new_attachments = {}
        for item in request['items']:
            choice = selected.get((request['kind'], item['id']))
            if choice is None:
                continue
            summaries = []
            for cid in choice['captureIds']:
                row = next(r for r in manifest['captures'] if r['captureId'] == cid)
                name = Path(row['screenshot']['path']).name
                filename = str(Path(media) / name) if virtual else str(supplement.root / row['screenshot']['path'])
                key = row['screenshot']['path']
                if key not in new_attachments:
                    if virtual or filename not in request['images']:
                        request['images'].append(filename)
                        new_attachments[key] = len(request['images'])
                    else:
                        new_attachments[key] = request['images'].index(filename) + 1
                item.setdefault('pictures', []).append({'for': 'private native excerpt ' + cid,
                    'attachment': new_attachments[key],
                    'runtimeSha256': row['screenshot']['sha256'], 'runtimeBundleSha256': supplement.sha256})
                summaries.append(deepcopy(manifest['modelCaptures'][cid]))
            item['runtimeSupplement'] = {'version': 2, 'private': True, 'silent': False,
                'mode': MODE, 'formalVoicedG6': False, 'actualStudentAcceptance': False,
                'originalAudioTimingObserved': any(s['withinAudioPlayback'] for s in summaries),
                'sourceSnapshotSha256': manifest['sourceSnapshotSha256'],
                'standardContext': deepcopy(manifest['standardContext']), 'captures': summaries}
        if any('runtimeSupplement' in item for item in request['items']):
            rebuilt = verify._request(request['kind'], request['items'], supplement.notes,
                images=request['images'], speech_context_version=3,
                narration=verify._narration(supplement.body, speech_context_version=3)
                          if request['kind'] == 'teaching' else None)
            request.clear()
            request.update(rebuilt)
    require(used == set(selected), 'selected_item_missing')
    return result


def runtime_prompt(items):
    old = [i for i in items if i.get('runtimeSupplement', {}).get('version') == 1]
    current = [i for i in items if i.get('runtimeSupplement', {}).get('version') == 2]
    require(bool(current), 'excerpt_items_missing')
    contexts = {canonical(i['runtimeSupplement']['standardContext']) for i in current}
    require(len(contexts) == 1, 'mixed_standard_context')
    context = json.loads(next(iter(contexts)))
    require(context.get('id') == POLICY_ID and context.get('excerptSha256') == POLICY_EXCERPT_SHA256
            and digest(context.get('text', '').encode()) == POLICY_EXCERPT_SHA256,
            'standard_excerpt_changed')
    rows = [{'id': i['id'], 'runtimeSupplement': i['runtimeSupplement'],
             'pictures': [p for p in i.get('pictures', []) if 'runtimeSha256' in p]} for i in current]
    prompt = PROMPT.read_text(encoding='utf-8').replace('$STANDARD_EXCERPTS', canonical(context).decode())
    prompt = prompt.replace('$RUNTIME_ITEMS', canonical(rows).decode())
    return legacy.runtime_prompt(old) + '\n\n' + prompt


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('body', 'draft', 'notes', 'source', 'receipt', 'selections', 'out'):
        parser.add_argument('--' + name, type=Path, required=True)
    parser.add_argument('--capture-root', type=Path)
    parser.add_argument('--goal-evidence', type=Path)
    parser.add_argument('--retain-runtime-supplement', type=Path,
                        help='keep an unchanged v1 bundle for items not replaced by this excerpt')
    args = parser.parse_args(argv)
    result = build_bundle(body_path=args.body, draft_path=args.draft, notes_path=args.notes,
        source=args.source, receipt=args.receipt, selections=json.loads(args.selections.read_bytes()),
        out=args.out, capture_root=args.capture_root, goal_evidence=args.goal_evidence,
        retain_runtime_supplement=args.retain_runtime_supplement)
    print(json.dumps({'schemaVersion': SCHEMA, 'sha256': result.sha256,
                      'bundle': str(result.root), 'selections': result.manifest['selections']}))


if __name__ == '__main__':
    main()
