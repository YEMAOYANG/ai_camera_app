"""Portable admission for optional original-audio Native action excerpts.

This is a separate input protocol. Silent v1 collector receipts are never
relabelled, and this module neither invokes a model nor asserts student learning.
"""
import argparse
import base64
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
          'player-initial', 'player-result', 'after-errors'}
ID = re.compile(r'[A-Za-z0-9_-]{1,180}\Z')

canonical = legacy.canonical
digest = legacy.digest


def require(value, code):
    if not value:
        raise ValueError('runtime_excerpt_' + code)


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


def _interaction(excerpt, captures, document_key, body):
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
    validate_interaction_plan(plan, body, [excerpt['sceneId']])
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
    for index, (row, step) in enumerate(zip(inputs, recipe['steps']), 1):
        require(row.get('stepIndex') == index
                and isinstance(row.get('label'), str) and row['label']
                and {k: row.get(k) for k in ('holdMs', 'settleMs')} ==
                    {k: step[k] for k in ('holdMs', 'settleMs')}
                and step.get('input') in ('left', 'right', 'up', 'down', 'action')
                and type(step.get('holdMs')) is int and 1 <= step['holdMs'] <= 2000
                and type(step.get('settleMs')) is int and 0 <= step['settleMs'] <= 10000
                and row.get('documentKey') == document_key, 'interaction_not_projected_recipe')
        legacy._pointer({'trusted': row.get('down', {}).get('trusted') is True
                         and row.get('up', {}).get('trusted') is True, 'down': row.get('down'), 'up': row.get('up')})
        before, after = row.get('before', {}), row.get('after', {})
        require(number(before.get('epochMs')) and number(after.get('epochMs'))
                and after['epochMs'] >= before['epochMs'] >= last
                and before.get('auto', before.get('status', {}).get('auto')) is False
                and after.get('auto', after.get('status', {}).get('auto')) is False,
                'interaction_state_or_clock_invalid')
        last = after['epochMs']
    for capture in selected:
        complete = [r for r in inputs if r['after']['epochMs'] <= capture['captureWindow']['beforeEpochMs']]
        if capture['phase'] == 'player-initial':
            require(not complete and capture['state'].get('progress') == 0
                    and capture['state'].get('score') == 0, 'player_initial_not_zero')
        else:
            require(bool(complete), 'trusted_inputs_unobserved')
        if capture['phase'] == 'after-errors':
            require(number(capture['state'].get('failures')) and capture['state']['failures'] >= 1,
                    'errors_unobserved')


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
        action_rows, last_epoch, primary_ordinal = {}, -1, 0
        for sequence, row in enumerate(trace, 1):
            ordinal = row.get('sourceOrdinal')
            require(row.get('sequence') == sequence and type(ordinal) is int and 1 <= ordinal <= through,
                    'action_trace_sequence_changed')
            action = prefix[ordinal - 1]
            require(row.get('sourceActionId') == action['id']
                    and row.get('sourceActionSha256') == digest(canonical(action))
                    and row.get('bindingBasis') in ('native-explicit-action-id', 'matched-frozen-contiguous-order')
                    and row.get('kind') in ('native-message', 'speech-playing', 'speech-ended', 'highlight-change'),
                    'action_trace_binding_changed')
            observed = row.get('observed', {})
            require(number(observed.get('epochMs')) and observed['epochMs'] >= last_epoch
                    and observed.get('documentKey') == document_key, 'action_trace_clock_or_document_changed')
            last_epoch = observed['epochMs']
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
        expected_audio = [a['id'] for a in prefix if a['type'] == 'speech' or a.get('demoRecording') is not None]
        for action in prefix:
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
            _audio_events(clip.get('events'))
            previous_end = end
            clip_map[clip['actionId']] = clip
        handoffs = []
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
            copied['execution'] = ('trusted-operator' if capture['phase'].startswith('player-')
                                   or capture['phase'] == 'after-errors' else 'authored-native-actions')
            speech_id = capture.get('speechActionId')
            if speech_id is not None:
                require(speech_id in clip_map and capture.get('recordingSha256') == clip_map[speech_id]['sha256'],
                        'capture_audio_changed')
                clip = clip_map[speech_id]
                copied['withinAudioPlayback'] = (window['beforeEpochMs'] >= clip['startedEpochMs']
                                                and window['afterEpochMs'] <= clip['endedEpochMs'])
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
            if capture['phase'] == 'teacher-first-result':
                require(action['type'] == 'widget_setState' and action.get('waitForDemoResult') is True
                        and state.get('auto') is True and state.get('state') == 'between',
                        'teacher_result_unobserved')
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
        _interaction(excerpt, captures, document_key, original)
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
    result['visibleState'] = {k: capture['state'][k] for k in (
        'state', 'level', 'auto', 'autoLoop', 'paused', 'progress', 'score', 'failures', 'stars')
        if k in capture.get('state', {}) and (isinstance(capture['state'][k], bool)
        or number(capture['state'][k]) or k == 'stars' and isinstance(capture['state'][k], list)
        and all(number(x) for x in capture['state'][k]) or k == 'state'
        and capture['state'][k] in ('ready', 'play', 'between', 'done'))}
    excerpt = next(e for e in report['excerpts'] if e['sceneId'] == capture['sceneId'])
    trace = excerpt['actionTrace'][capture['actionTraceSequence'] - 1]
    result['actionBindingBasis'] = trace['bindingBasis']
    result['acknowledgement'] = 'not-asserted'
    if capture.get('speechActionId') is not None:
        clip = next(c for c in excerpt['playback']['clips'] if c['actionId'] == capture['speechActionId'])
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
