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
from courseware.tools.compiled_game_config import read_compiled_game
from courseware.tools.compiled_game_literal import _assert_game_binding, _factory_bindings, read_literal_game_roles
from courseware.tools.compiled_game_config import _tokens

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


DEPOT_V1_SHA = '3d0c4b37fe2fb4400460f75a44d311065652311716b9bcc110bdf0e2990f485e'


def sorting_depot_levels(html):
    """Bind v1 template bytes and the literal config of the actual K.game."""
    template = re.search(r'^// Sokoban with category docks\..*?^\};\n', html, re.M | re.S)
    if not template or hashlib.sha256(template[0].encode()).hexdigest() != DEPOT_V1_SHA:
        raise ValueError('Sorting depot state requires approved v1 source bytes')
    scripts = re.findall(r'<script(?:\s[^>]*)?>(.*?)</script>', html, re.S)
    script = scripts[-1]
    tokens = _tokens(script)
    factories = list(_factory_bindings(tokens))
    if len(factories) != 1 or factories[0][3] != 'sortingDepot':
        raise ValueError('Sorting depot state requires the actual sortingDepot factory')
    start, end, instance, _, name = factories[0]
    declaration = list(re.finditer(r'\bconst\s+' + re.escape(name) + r'\s*=\s*', script))
    if len(declaration) != 1:
        raise ValueError('Sorting depot configuration is not unique')
    config, size = json.JSONDecoder().raw_decode(script[declaration[0].end():])
    finish = declaration[0].end() + size
    if not script[finish:].lstrip().startswith(';'):
        raise ValueError('Sorting depot configuration must be a literal')
    prefix_tokens = _tokens(script[:declaration[0].start()])
    suffix_tokens = _tokens(script[finish:].lstrip()[1:])
    if (tokens[:start] != prefix_tokens + _tokens(script[declaration[0].start():finish]) + [';']
            or suffix_tokens != tokens[start:]):
        raise ValueError('Sorting depot configuration does not directly bind the factory')
    rest = tokens[end:]
    art_read = ['Object', '.', 'entries', '(', name, '.', 'art', '.', 'icons', ')']
    icon_read = [name, '.', 'art', '.', 'icons', '[', 'item', '.', 'id', ']']
    if any(rest[i:i+2] == ['.', 'data'] for i in range(len(rest))):
        raise ValueError('Sorting depot visual wrapper accesses game state')
    rest = [part for i, part in enumerate(rest) if part != name or not (
        rest[i-4:i+6] == art_read or rest[i:i+10] == icon_read and rest[i+10] in (')', ';'))]
    _assert_game_binding(prefix_tokens + rest, instance, name, ())
    levels = config['levels']
    if not isinstance(levels, list) or not 1 <= len(levels) <= 20:
        raise ValueError('Sorting depot levels are outside the observation bounds')
    return [{key: row[key] for key in ('map', 'items', 'docks')} for row in levels]


def select_speech_captures(body, selected, requested, depot_states=()):
    """Opt in to a current ordinary speech; retain its original teacher anchor."""
    depot_states = list(depot_states)
    if len(set(depot_states)) != len(depot_states) or set(depot_states) - set(requested or ()):
        raise ValueError('Sorting depot state requires a matching --capture-speech')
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
        spec = {'speechActionId': aid, 'triggerActionId': prior['id'], 'phase': phase, 'teacherPhase': teacher_phase}
        if (sid, aid) in depot_states:
            if phase != 'teacher-first-result':
                raise ValueError('Sorting depot state requires an original teacher result wait')
            spec['depotLevels'] = sorting_depot_levels(scene['content']['html'])
        scope.setdefault('speechCaptureSpecs', []).append(spec)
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


def select_replays(body, selected, requested, *, completed_round_cue=None, first_game_goal=None):
    """Select the first authored game goal after a real zero handoff only."""
    if not requested:
        return selected
    from courseware.tools.game_audio import cue_speech_references, game_only_speech_ids
    refs = cue_speech_references(body)
    result, seen = deepcopy(selected), set()
    for sid in requested:
        if sid in seen or not prevoice.ID.fullmatch(sid):
            raise ValueError('Replay needs one selected scene, once')
        seen.add(sid)
        scope = next((r for r in result if r['sceneId'] == sid), None)
        if scope is None:
            raise ValueError('Replay must stay inside a selected excerpt')
        scene = next(s for s in body['scenes'] if s['id'] == sid)
        prefix = scene['actions'][:scope['throughOrdinal']]
        hands = [(i, a) for i, a in enumerate(prefix, 1) if a['type'] == 'widget_setState'
                 and a.get('state') == {'demo': False, 'pause': False, 'level': 1}]
        if len(hands) != 1:
            raise ValueError('Replay requires the unique authored first-level zero handoff')
        ordinal, hand = hands[0]
        goals = [r for r in refs if r['targetSceneId'] == r['sourceSceneId'] == sid
                 and r['recordingPolicy'] == 'scene-or-teaching-v2'
                 and r['cueId'] != completed_round_cue and ordinal < r['actionOrdinal']]
        if first_game_goal is None:
            goals = [r for r in goals if r['actionOrdinal'] <= len(prefix)]
        else:
            managed = game_only_speech_ids(body)
            goals = [r for r in goals if r['cueId'] == first_game_goal and (sid, r['speechId']) in managed]
            if len(goals) == 1 and any((sid, a['id']) not in managed
                    for a in scene['actions'][len(prefix):goals[0]['actionOrdinal']]):
                raise ValueError('Explicit first goal would omit an ordinary source action')
        if len(goals) != 1:
            raise ValueError('Replay range must include exactly the first same-scene game goal')
        goal = goals[0]; action = scene['actions'][goal['actionOrdinal'] - 1]
        scope['replayAfterHandoff'] = {'handoffActionId': hand['id'], 'handoffOrdinal': ordinal,
            'handoffSha256': digest(canonical(hand)), 'goalActionId': action['id'],
            'goalOrdinal': goal['actionOrdinal'], 'goalSha256': digest(canonical(action)),
            'cueId': goal['cueId']}
    return result


def orchard_success_without_goal(scene, refs, through, cue):
    """Classify the approved Orchard's registered, post-prefix praise-only route."""
    local = [r for r in refs if r['sourceSceneId'] == r['targetSceneId'] == scene['id']
             and r['recordingPolicy'] == 'scene-or-teaching-v2']
    return (cue == 'praise' and any(r['cueId'] == cue for r in local)
            and all(r['cueId'] in {'hint', 'hint2', 'help', 'praise'}
                    and r['actionOrdinal'] > through for r in local)
            and bool(re.search(r'\bK\.gameTemplates\.orchardCatch\s*\(',
                               scene.get('content', {}).get('html', ''))))


def select_game_cues(body, selected, requested, *, completed_round=False, first_game_goal=None):
    """One original, same-game recording observed after two real player errors."""
    if not requested:
        return selected
    from courseware.tools.game_audio import cue_speech_references, game_only_speech_ids
    refs, managed = cue_speech_references(body), game_only_speech_ids(body)
    result, seen = deepcopy(selected), set()
    for sid, cue_id in requested:
        if sid in seen or not prevoice.ID.fullmatch(cue_id):
            raise ValueError('Select one unique game cue per selected scene')
        seen.add(sid)
        scope = next((r for r in result if r['sceneId'] == sid), None)
        matches = [r for r in refs if r['sourceSceneId'] == r['targetSceneId'] == sid
                   and r['cueId'] == cue_id and (sid, r['speechId']) in managed]
        early_praise = completed_round and cue_id == 'praise'
        if (scope is None or len(matches) != 1
                or (not early_praise and matches[0]['actionOrdinal'] <= scope['throughOrdinal'])):
            raise ValueError('Game cue must be an original game-only recording after this prefix')
        ref = matches[0]
        scene = next(s for s in body['scenes'] if s['id'] == sid)
        action = scene['actions'][ref['actionOrdinal'] - 1]
        if first_game_goal is None and completed_round and orchard_success_without_goal(
                scene, refs, scope['throughOrdinal'], cue_id):
            prefix = scene['actions'][:scope['throughOrdinal']]
            hands = [(i, a) for i, a in enumerate(prefix, 1) if a['type'] == 'widget_setState'
                     and a.get('state') == {'demo': False, 'pause': False, 'level': 1}]
            if len(hands) != 1:
                raise ValueError('Orchard completion needs the unique authored first-level zero handoff')
            ordinal, hand = hands[0]
            scope_binding = {'handoffActionId': hand['id'], 'handoffOrdinal': ordinal,
                'handoffSha256': digest(canonical(hand)), 'completionBasis': 'orchardCatch-full-baskets.v1'}
        else:
            hand = select_replays(body, [scope], [sid],
                                  completed_round_cue=cue_id if early_praise or first_game_goal else None,
                                  first_game_goal=first_game_goal)[0]['replayAfterHandoff']
            scope_binding = {**{k: v for k, v in hand.items() if k != 'cueId'}, 'goalCueId': hand['cueId']}
        scope['gameCueSpecs'] = [{**scope_binding, 'cueId': cue_id, 'speechActionId': action['id'],
            'actionOrdinal': ref['actionOrdinal'], 'actionSha256': digest(canonical(action))}]
    return result


def select_success_cues(body, selected, requested, *, first_game_goals=()):
    """Keep a completed-round recording separate from the two-error role."""
    goals = dict(first_game_goals)
    if (len(goals) != len(first_game_goals) or not set(goals) <= {sid for sid, _ in requested or ()}
            or any(not prevoice.ID.fullmatch(cue) for cue in goals.values())):
        raise ValueError('Explicit first goal requires one cue per selected completed-round scene')
    if not requested:
        return selected
    result, seen = deepcopy(selected), set()
    for sid, cue in requested:
        if sid in seen:
            raise ValueError('Select one success cue per selected scene')
        seen.add(sid)
        checked = select_game_cues(body, selected, [(sid, cue)], completed_round=True,
                                   first_game_goal=goals.get(sid))
        spec = next(r for r in checked if r['sceneId'] == sid)['gameCueSpecs'][0]
        row = next(r for r in result if r['sceneId'] == sid)
        if any(s['cueId'] == cue for s in row.get('gameCueSpecs', [])):
            raise ValueError('The same cue cannot claim help and completed-round roles')
        if 'completionBasis' in spec and (row.get('gameCueSpecs') or row.get('replayAfterHandoff')):
            raise ValueError('Orchard completion without a goal can only capture its own praise')
        if sid in goals:
            if row.get('gameCueSpecs') or row.get('replayAfterHandoff'):
                raise ValueError('Explicit first goal cannot alter other replay or cue roles')
            from courseware.tools.game_audio import game_only_speech_ids
            scene = next(s for s in body['scenes'] if s['id'] == sid)
            managed = game_only_speech_ids(body)
            row['firstGameGoal'] = {
                name: spec[name] for name in ('handoffActionId', 'handoffOrdinal', 'handoffSha256',
                                               'goalActionId', 'goalOrdinal', 'goalSha256', 'goalCueId')}
            row['firstGameGoal']['linearExcludedActionIds'] = [
                action['id'] for action in scene['actions'][:row['throughOrdinal']] if (sid, action['id']) in managed]
        row['successCueSpecs'] = [{**spec, 'role': 'after-round-success'}]
        if row.get('gameCueSpecs'):
            row['observeGameClock'] = True
    return result


def select_original_help(body, selected, interaction, requested, goals):
    """Bind an explicit two-error recording without changing legacy cue ordering."""
    recipes = {row['sceneId']: row for row in (interaction or {}).get('scenes', [])}
    for sid, cue in requested:
        recipe = recipes.get(sid, {})
        if (sid not in goals or len(recipe.get('steps', [])) != 2
                or any(step['input'] == 'next-level' for step in recipe['steps'])
                or not any(cap['phase'] == 'after-two-errors' and cap['afterStep'] == 2
                           for cap in recipe.get('captures', []))):
            raise ValueError('Original help requires an explicit first goal and two-error capture after two inputs')
        row = next((r for r in selected if r['sceneId'] == sid), None)
        if row is None or any(name in row for name in ('gameCueSpecs', 'successCueSpecs',
                                                       'replayAfterHandoff', 'replayAfterErrors')):
            raise ValueError('Original help cannot combine with another game cue or replay scope')
        spec = select_game_cues(body, [row], [(sid, cue)], first_game_goal=goals[sid])[0]['gameCueSpecs'][0]
        from courseware.tools.game_audio import game_only_speech_ids
        managed = game_only_speech_ids(body)
        scene = next(s for s in body['scenes'] if s['id'] == sid)
        row['firstGameGoal'] = {k: v for k, v in spec.items()
                                if k.startswith(('goal', 'handoff'))}
        row['firstGameGoal']['linearExcludedActionIds'] = [
            a['id'] for a in scene['actions'][:row['throughOrdinal']] if (sid, a['id']) in managed]
        row['originalHelpCue'] = {k: spec[k] for k in ('cueId', 'speechActionId', 'actionSha256')}
    return selected


def select_error_replays(body, selected, requested):
    if not requested:
        return selected
    result, seen = deepcopy(selected), set()
    for sid, step in requested:
        if sid in seen or type(step) is not int or step < 1:
            raise ValueError('Replay-after-errors requires one positive input index per scene')
        seen.add(sid)
        row = next((r for r in result if r['sceneId'] == sid), None)
        if row is None or len(row.get('gameCueSpecs', [])) != 1:
            raise ValueError('Replay-after-errors requires the observed same-scene two-error cue')
        spec = select_replays(body, [row], [sid])[0]['replayAfterHandoff']
        row['replayAfterErrors'] = {**spec, 'role': 'after-errors', 'afterStepIndex': step,
                                  'afterErrorCueId': row['gameCueSpecs'][0]['cueId']}
    return result


# Recognize the mapped form this reader owns. Legacy template-literal cues
# are left on the existing literal-praise runtime verification path.
_MAPPED_LEVEL_CUES = re.compile(
    r'\bconst\s+[A-Za-z_$][\w$]*\s*=\s*[A-Za-z_$][\w$]*\.map\s*\(\s*\(\s*'
    r'\{\s*(?:queue|rounds)\s*\}\s*(?:,\s*[A-Za-z_$][\w$]*)?\s*\)\s*=>\s*'
    r'\(\s*\{\s*goal\s*:\s*(?=[A-Za-z_$"\'])')


def compiled_level_cue_roles(html, *, include_queue=False):
    """Bind a supported frozen configuration to the compiled game actually invoked."""
    configs = []
    declaration = r'(?m)^\s*const\s+([A-Za-z_$][\w$]*)\s*=\s*(\{)'
    scripts = re.findall(r'<script(?:\s[^>]*)?>(.*?)</script>', html, re.DOTALL)
    for index, script in enumerate(scripts):
        if _MAPPED_LEVEL_CUES.search(script):
            if any(later.strip() for later in scripts[index + 1:]):
                raise ValueError('Compiled mapped game must be the final script')
            config = read_compiled_game(script)
            rows = config.roles()
            # Numeric equality and its actual physical configuration are needed
            # only by the approved aimed-input operator.
            compiled_queue = None
            if include_queue and config.template == 'magnetMarbles':
                try:
                    compiled_queue = (config.template, config.marble_levels())
                except ValueError:
                    pass
            configs.append((len(rows), rows, compiled_queue))
        for match in re.finditer(declaration, script):
            name = re.escape(match[1])
            try:
                config, end = json.JSONDecoder().raw_decode(script[match.start(2):])
            except ValueError:
                continue
            rest = script[match.start(2) + end:]
            if not rest.lstrip().startswith(';'):
                continue
            direct = re.search(r'(?m)^\s*K\.game\(\s*' + name + r'\s*\)\s*;', rest)
            factory = re.search(r'(?m)^\s*const\s+([A-Za-z_$][\w$]*)\s*=\s*K\.gameTemplates\.[\w$]+'
                                r'\(\s*' + name + r'\s*\)\s*;', rest)
            if direct and 'narration' in config:
                configs.append((config.get('levels'), config['narration'], None))
            if factory and 'cues' in config and re.search(
                    r'(?m)^\s*K\.game\(\s*' + re.escape(factory[1]) + r'\s*\)\s*;', rest[factory.end():]):
                levels = config.get('levels')
                compiled_queue = None
                literal_levels = isinstance(levels, list) and bool(levels) and all(isinstance(level, dict) for level in levels)
                literal_sum = literal_levels and all('total' in level and 'matches' not in level and 'pairs' not in level
                                                     for level in levels)
                if include_queue and literal_levels and (literal_sum or any('pairs' in level for level in levels)):
                    try:
                        if any(later.strip() for later in scripts[index + 1:]):
                            raise ValueError('Compiled game must be the final script')
                        symbolic = all(level.get('listenOnly') is True and isinstance(level.get('queue'), list)
                                       and all(type(token) is str for token in level['queue']) for level in levels)
                        bound = read_compiled_game(script, allow_visual_setup=not literal_sum,
                                                   allow_sum_draw=literal_sum, allow_symbolic_draw=symbolic)
                        if bound.template == 'magnetMarbles' and bound.roles() == [
                            {key: cue[key] for key in ('goal', 'steps', 'praise')} for cue in config['cues']
                        ]:
                            compiled_queue = (bound.template, bound.marble_levels(allow_literal_pairs=not literal_sum, allow_literal_sum=literal_sum))
                    except (ValueError, KeyError, TypeError):
                        pass
                configs.append((len(levels) if isinstance(levels, list) else None, config['cues'], compiled_queue))
    if not configs:
        literal_roles = read_literal_game_roles(html)
        if literal_roles is None:
            return (None, None) if include_queue else None
        configs.append((len(literal_roles), literal_roles, None))
    if len(configs) != 1:
        raise ValueError('Ambiguous compiled level narration configuration')
    count, rows, compiled_queue = configs[0]
    if type(count) is not int or count < 2 or not isinstance(rows, list) or len(rows) != count:
        raise ValueError('Compiled level narration does not cover each game level')
    roles = []
    for row in rows:
        if not isinstance(row, dict):
            raise ValueError('Invalid compiled level narration roles')
        goal, praise, steps = row.get('goal'), row.get('praise'), row.get('steps', [])
        if (not isinstance(steps, list) or any(not isinstance(cue, str) or not prevoice.ID.fullmatch(cue)
                for cue in (goal, praise, *steps)) or praise in (goal, *steps)):
            raise ValueError('Invalid compiled level goal, step, or praise cue')
        roles.append({'goal': goal, 'praise': praise, 'steps': steps})
    return (roles, compiled_queue) if include_queue else roles


def compiled_falling_tile_levels(html):
    """Return exact original stock falling-tile queues for passive round witnessing."""
    scripts = re.findall(r'<script(?:\s[^>]*)?>(.*?)</script>', html, re.DOTALL)
    if not scripts or not re.search(r'\bK\.gameTemplates\.fallingTiles\s*\(', scripts[-1]):
        return None
    game = read_compiled_game(scripts[-1], allow_falling_tiles=True)
    if game.template != 'fallingTiles':
        raise ValueError('Falling-tile observation must bind the actual compiled factory')
    def token(value):
        return (type(value) is str and 0 < len(value) <= 18 and bool(value.strip())
                or type(value) is int and abs(value) <= 2**53 - 1)
    result = []
    for level in game.configuration['levels']:
        pieces, bottom = level.get('pieces'), level.get('bottom')
        if (type(pieces) is not tuple or not 1 <= len(pieces) <= 10 or not all(map(token, pieces))
                or type(bottom) is not tuple or len(bottom) != 6
                or not all(value is None or token(value) for value in bottom)):
            raise ValueError('Invalid compiled falling-tile pieces or bottom row')
        result.append({'pieces': list(pieces), 'bottom': list(bottom)})
    return result


def select_level_sequences(body, selected, interaction, entry_captures=()):
    """Bind multi-level public input to the original narration inventory."""
    if interaction is None:
        if entry_captures:
            raise ValueError('Level-entry pictures require a next-level recipe')
        return selected
    from courseware.tools.game_audio import cue_speech_references, game_only_speech_ids
    recipes = {r['sceneId']: r for r in interaction['scenes']
               if any(step['input'] == 'next-level' for step in r['steps'])}
    entries = {}
    for sid, spec in entry_captures:
        match = re.fullmatch(r'([1-9][0-9]?):([A-Za-z0-9_-]{1,128})', spec)
        if not match or sid not in recipes or sid not in {row['sceneId'] for row in selected}:
            raise ValueError('Level-entry pictures require a selected next-level recipe and LEVEL:CUE')
        level = int(match[1]) - 1
        scene_entries = entries.setdefault(sid, {})
        if level in scene_entries or level > sum(step['input'] == 'next-level' for step in recipes[sid]['steps']):
            raise ValueError('Duplicate or unreachable level-entry picture')
        scene_entries[level] = match[2]
    if any(r['sceneId'] not in recipes and any('aim' in step for step in r['steps'])
           for r in interaction['scenes']):
        raise ValueError('Aimed original input requires the multi-level audio scope')
    if not recipes:
        return selected
    result = deepcopy(selected)
    managed, refs = game_only_speech_ids(body), cue_speech_references(body)
    for row in result:
        sid = row['sceneId']
        if sid not in recipes:
            continue
        if any(key in row for key in ('gameCueSpecs', 'successCueSpecs', 'firstGameGoal',
                                      'replayAfterHandoff', 'replayAfterErrors')):
            raise ValueError('Multi-level audio has a separate scope from single-round cue and replay captures')
        scene = next(s for s in body['scenes'] if s['id'] == sid)
        prefix = scene['actions'][:row['throughOrdinal']]
        if any((sid, a['id']) not in managed for a in scene['actions'][row['throughOrdinal']:]):
            raise ValueError('Multi-level capture must preserve every ordinary source action')
        handoffs = [(i, a) for i, a in enumerate(prefix, 1) if a['type'] == 'widget_setState'
                    and a.get('state') == {'demo': False, 'pause': False, 'level': 1}]
        if len(handoffs) != 1:
            raise ValueError('Multi-level audio requires the unique original first-level handoff')
        ordinal, handoff = handoffs[0]
        entry = entries.get(sid, {})
        bindings = []
        for ref in refs:
            if (ref['sourceSceneId'] != sid or ref['targetSceneId'] != sid or
                    (sid, ref['speechId']) not in managed or
                    (ref['actionOrdinal'] <= ordinal and ref['cueId'] != entry.get(0))):
                continue
            action = scene['actions'][ref['actionOrdinal'] - 1]
            bindings.append({'cueId': ref['cueId'], 'actionId': action['id'], 'ordinal': ref['actionOrdinal'],
                             'actionSha256': digest(canonical(action))})
        html = scene.get('content', {}).get('html', '')
        roles, compiled_queue = compiled_level_cue_roles(html, include_queue=True)
        falling_tiles = compiled_falling_tile_levels(html) if entry else None
        aimed = any('aim' in step for step in recipes[sid]['steps'])
        if aimed and (compiled_queue is None or compiled_queue[0] != 'magnetMarbles'):
            raise ValueError('Aimed input requires the bound magnetMarbles queue configuration')
        if len(bindings) < 2 or (roles is None and sum(b['cueId'] == 'praise' for b in bindings) != 1):
            raise ValueError('Multi-level audio needs original same-scene goal and praise registrations')
        if roles is not None:
            for level in roles:
                if any(sum(b['cueId'] == cue for b in bindings) != 1 for cue in
                       (level['goal'], level['praise'], *level['steps'])):
                    raise ValueError('Compiled level narration cue is not uniquely registered in this scene')
        for level, cue in entry.items():
            if (sum(b['cueId'] == cue for b in bindings) != 1 or
                    (roles is None and cue == 'praise') or (roles is not None and
                     (level >= len(roles) or cue != (roles[level]['steps'] or [roles[level]['goal']])[0]))):
                raise ValueError('Level-entry cue is not its uniquely registered original role')
        row['levelSequence'] = {'handoffActionId': handoff['id'], 'handoffOrdinal': ordinal,
            'handoffSha256': digest(canonical(handoff)), 'cueBindings': bindings,
            'stepVoiceLead': bool(re.search(r'(?<![\w.])["\']?stepVoiceLead["\']?\s*:\s*true\b',
                                          html)),
            **({'levelCueRoles': roles} if roles is not None else {}),
            **({'entryCaptures': [{'level': level, 'cueId': cue} for level, cue in sorted(entry.items())]}
               if entry else {}),
            **({'marbleAimLevels': compiled_queue[1]} if aimed else {}),
            **({'fallingTileLevels': falling_tiles} if falling_tiles is not None else {}),
            'linearExcludedActionIds': [a['id'] for a in prefix if (sid, a['id']) in managed]}
    return result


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
                    through, highlights, workspace, *, root=ROOT, interaction_plan=None, capture_speeches=None,
                    replay_after_handoff=None, capture_game_cues=None, capture_success_cues=None,
                    replay_after_errors=None, first_game_goals=(), depot_states=(), level_entries=()):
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
    selected = select_speech_captures(original, selected, capture_speeches, depot_states)
    selected = select_replays(original, selected, replay_after_handoff)
    success_ids = {sid for sid, _ in capture_success_cues or ()}
    goals = dict(first_game_goals)
    help_cues = [(sid, cue) for sid, cue in capture_game_cues or () if sid in goals and sid not in success_ids]
    help_ids = {sid for sid, _ in help_cues}
    if len(goals) != len(first_game_goals) or len(help_ids) != len(help_cues):
        raise ValueError('Select each explicit first goal and help cue once')
    selected = select_game_cues(original, selected,
                                [(sid, cue) for sid, cue in capture_game_cues or () if sid not in help_ids])
    selected = select_success_cues(original, selected, capture_success_cues,
                                   first_game_goals=[pair for pair in first_game_goals if pair[0] not in help_ids])
    selected = select_error_replays(original, selected, replay_after_errors)
    interaction = None
    if interaction_plan is not None:
        ids = [r['sceneId'] for r in interaction_plan.get('scenes', [])]
        if not set(ids) <= {row['sceneId'] for row in selected}:
            raise ValueError('Interaction plan refers to an unselected scene')
        interaction = prevoice.validate_interaction_plan(interaction_plan, original, ids, allow_aim=True)
        for recipe in interaction['scenes']:
            prevoice.authored_handoff(next(s for s in original['scenes'] if s['id'] == recipe['sceneId']))
    selected = select_original_help(original, selected, interaction, help_cues, goals)
    selected = select_level_sequences(original, selected, interaction, level_entries)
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
    for scope in selected:
        if any(spec.get('completionBasis') == 'orchardCatch-full-baskets.v1' for spec in scope.get('successCueSpecs', [])):
            if not any(game['sceneId'] == scope['sceneId'] and game['template'] == 'orchardCatch'
                       and game['version'] == 1 for game in games):
                raise ValueError('Goal-free completion requires the approved orchardCatch v1 source')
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
        extra = {s['speechActionId'] for s in row.get('gameCueSpecs', []) + row.get('successCueSpecs', [])}
        if any(row.get(key) for key in ('successCueSpecs', 'replayAfterErrors', 'levelSequence', 'originalHelpCue')):
            # Inventory is not playback. Keep every original game cue available
            # for passive natural-end checks before the next real input.
            from courseware.tools.game_audio import game_only_speech_ids
            extra.update(aid for sid, aid in game_only_speech_ids(original) if sid == scene['id'])
        for ordinal, action in enumerate(scene['actions'], 1):
            if ordinal > row['throughOrdinal'] and action['id'] not in extra:
                continue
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
    cue_scenes = {r['sceneId'] for r in selected
                  if any(r.get(key) for key in ('gameCueSpecs', 'successCueSpecs', 'levelSequence', 'originalHelpCue'))}
    if cue_scenes:
        from courseware.tools.game_audio import game_only_speech_ids
        managed = game_only_speech_ids(original)
    for scene in public['scenes']:
        if scene['id'] in cue_scenes:
            # Preserve the stock game-only narration bindings as data. Native
            # skips these original cues; only the game may request their audio.
            scene['actions'] = [a for i, a in enumerate(scene['actions'], 1)
                                if i <= ranges[scene['id']] or (scene['id'], a['id']) in managed]
        else:
            scene['actions'] = scene['actions'][:ranges[scene['id']]] if scene['id'] in ranges else []
    if cue_scenes and (interaction is None or any(not next(
            (s.get('steps') for s in interaction_plan['scenes'] if s['sceneId'] == sid), None)
            for sid in cue_scenes)):
        raise ValueError('Game cue capture requires a real trusted interaction plan')
    if cue_scenes and any(c['phase'] == 'before-action' for s in interaction['scenes']
                          for c in s['captures']):
        raise ValueError('Excerpt v2 does not support before-action pictures; retain the same inputs without that optional capture')
    for row in selected:
        if row.get('replayAfterErrors'):
            recipe = next(s for s in interaction['scenes'] if s['sceneId'] == row['sceneId'])
            if row['replayAfterErrors']['afterStepIndex'] > len(recipe['steps']):
                raise ValueError('Replay-after-errors input index is outside the original plan')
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
    parser.add_argument('--capture-depot-state', action='append', default=[], metavar='SCENE=ACTION',
                        help='opt in: bind sortingDepot v1 state to a selected original teacher result picture')
    parser.add_argument('--interaction-plan', type=Path)
    parser.add_argument('--replay-after-handoff', action='append', default=[], metavar='SCENE',
                        help='opt in: one trusted public replay of the current first goal after its natural end')
    parser.add_argument('--capture-game-cue', action='append', default=[], metavar='SCENE=CUE',
                        help='opt in: observe one original game-only cue and picture after two trusted player errors')
    parser.add_argument('--capture-success-cue', action='append', default=[], metavar='SCENE=CUE',
                        help='opt in: observe a naturally played original cue after completing the current round')
    parser.add_argument('--first-game-goal', action='append', default=[], metavar='SCENE=CUE',
                        help='bind a completed-round scene to its actual first game-only cue independent of source ordinal')
    parser.add_argument('--replay-after-errors', action='append', default=[], metavar='SCENE=AFTER_STEP',
                        help='opt in: replay the original first goal once after the selected two-error cue ended')
    parser.add_argument('--capture-level-step', action='append', default=[], metavar='SCENE=LEVEL:PROGRESS',
                        help='capture one trusted current frame inside an original stepVoiceLead cue (one-based level)')
    parser.add_argument('--capture-level-entry', action='append', default=[], metavar='SCENE=LEVEL:CUE',
                        help='capture the original goal at entry to the selected one-based level')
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
            capture_speeches=specs(args.capture_speech), replay_after_handoff=args.replay_after_handoff,
            capture_game_cues=specs(args.capture_game_cue), capture_success_cues=specs(args.capture_success_cue),
            replay_after_errors=[(sid, int(step)) for sid, step in specs(args.replay_after_errors)],
            first_game_goals=specs(args.first_game_goal), depot_states=specs(args.capture_depot_state),
            level_entries=specs(args.capture_level_entry))
        step_captures = []
        for scene_id, index in specs(args.capture_level_step):
            match = re.fullmatch(r'([1-9][0-9]?):([1-9][0-9]?)', index)
            case = next((case for case in payload['cases'] if case['sceneId'] == scene_id), None)
            sequence = case.get('levelSequence') if case else None
            if not match or not sequence or not sequence['stepVoiceLead']:
                raise ValueError('Selected level-step image needs an existing stepVoiceLead next-level recipe')
            level, progress = map(int, match.groups())
            roles = sequence.get('levelCueRoles')
            if roles and (level > len(roles) or progress >= len(roles[level - 1]['steps'])):
                raise ValueError('Selected level-step image is outside its compiled levels')
            row = {'sceneId': scene_id, 'level': level - 1, 'progress': progress}
            if row in step_captures:
                raise ValueError('Duplicate selected level-step image')
            step_captures.append(row)
        if args.prepare_only:
            print(json.dumps({'ok': True, 'preparedOnly': True, 'browserStarted': False,
                'snapshotSha256': payload['sourceBinding']['snapshotSha256'],
                'ranges': [{k: c[k] for k in ('sceneId', 'throughOrdinal')} for c in payload['cases']]}))
            return 0
        payload['options'] = {'runtimePort': args.runtime_port, 'workspace': str(workspace),
                              'expectedBuild': args.expected_build, 'clonePython': sys.executable, 'levelStepCaptures': step_captures}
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
