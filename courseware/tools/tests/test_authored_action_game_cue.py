"""Synthetic optional game-cue admission tests, not actual Native receipts."""
import base64
from copy import deepcopy
import io
import json
import math
import os
from pathlib import Path
import re
import shutil
import tempfile
import unittest
from unittest.mock import patch
from PIL import Image

from courseware.tools import authored_action_excerpt as producer, verify_runtime_excerpt as reader, build
from courseware.tools.tests.test_verify_runtime_excerpt import synthetic_fixture


def fixture(root, *, extra_success=False):
    stock_prepare = build.prepare
    def prepare(source, *args, **kwargs):
        path = Path(source) / 'lesson.json'
        lesson = json.loads(path.read_bytes())
        scene = lesson['scenes'][1]
        if scene.get('gameAudioVersion') == 2 and 'hint2' not in scene.get('gameAudio', {}):
            scene['script'].append({'say': '看亮起来的图，再试一次。'})
            scene['gameAudio']['hint2'] = 'play-9'
            path.write_text(json.dumps(lesson, ensure_ascii=False))
        if extra_success and scene.get('gameAudioVersion') == 2 and 'praise' not in scene.get('gameAudio', {}):
            scene['script'].append({'say': '这一关完成了。'})
            scene['gameAudio']['praise'] = 'play-10'
            path.write_text(json.dumps(lesson, ensure_ascii=False))
        return stock_prepare(source, *args, **kwargs)
    with patch.object(build, 'prepare', side_effect=prepare):
        f = synthetic_fixture(root, game_only=True)
    e = f['report']['excerpts'][0]; actions = f['body']['scenes'][1]['actions']; prefix = actions[:8]
    e['range'] = {'fromOrdinal': 1, 'throughOrdinal': 8, 'throughActionId': prefix[-1]['id'],
                  'actionsSha256': reader.digest(reader.canonical(prefix))}
    e['originalActions'] = e['originalActions'][:8]
    e['actionTrace'] = [r for r in e['actionTrace'] if r['sourceOrdinal'] <= 8]
    e['playback']['clips'] = [c for c in e['playback']['clips'] if c['actionId'] in {a['id'] for a in prefix}]
    e['playback']['expectedAudioActionIds'] = [c['actionId'] for c in e['playback']['clips']]
    origin = 500; document = e['continuity']['documentKeys'][0]
    for c in e['playback']['clips']:
        for event in c['events']:
            event['ms'] = event['epochMs'] - origin
    selected = producer.select_game_cues(f['body'], [{'sceneId': f['source_scene'],
        'throughOrdinal': 8, 'highlightActionIds': []}], [(f['source_scene'], 'hint2')])
    spec = selected[0]['gameCueSpecs'][0]
    recording = next(r for r in f['report']['originalRecordings'] if r['actionId'] == 'play-9')
    state = {'documentKey': document, 'timeOriginMs': origin, 'state': 'play', 'level': 0,
        'auto': False, 'autoLoop': False, 'paused': False, 'progress': 1, 'score': 100,
        'failures': 2, 'levelFailures': 2, 'roundFailures': 2, 'roundIndex': 1, 'help': True, 'stars': []}
    at = lambda epoch: {**state, 'epochMs': epoch}
    steps = [{'input': 'action', 'holdMs': 90, 'settleMs': 200} for _ in range(3)]
    rows = []
    for i, start in enumerate((6500, 7000, 7900), 1):
        rows.append({'stepIndex': i, 'label': '发射', 'point': {'x': 30, 'y': 30},
            'holdMs': 90, 'settleMs': 200, 'documentKey': document,
            'before': {**at(start), 'failures': max(0, i-2)},
            'down': {'type': 'pointerdown', 'trusted': True, 'pointerType': 'touch', 'ms': start+1-origin},
            'up': {'type': 'pointerup', 'trusted': True, 'pointerType': 'touch', 'ms': start+91-origin},
            'after': at(start+200)})
    plan = e['interaction']['plan']; plan['scenes'][0]['steps'] = steps
    plan['scenes'][0]['captures'][-1]['afterStep'] = 3
    e['interaction'] = {'plan': plan, 'planSha256': reader.digest(reader.canonical(plan)), 'trustedInputs': rows}
    e['captures'][-1]['captureWindow'] = {'beforeEpochMs': 8800, 'afterEpochMs': 8810}
    e['captures'][-1]['state'].update(progress=1, score=100, failures=2)
    picture = deepcopy(e['captures'][-1]); picture.update(captureId='cue', phase='after-errors',
        speechActionId='play-9', recordingSha256=recording['wave']['sha256'],
        captureWindow={'beforeEpochMs': 8100, 'afterEpochMs': 8200},
        gameCueState={'before': at(8100), 'after': at(8200)})
    e['captures'].append(picture)
    events = [{'type': 'playing', 'ms': 7500, 'time': 0, 'duration': .5, 'rate': 1, 'muted': False, 'trusted': True},
              {'type': 'ended', 'ms': 8000, 'time': .5, 'duration': .5, 'rate': 1, 'muted': False, 'trusted': True}]
    url = 'http://127.0.0.1' + recording['servedAudioPath']
    audio = [{'kind': 'audio', 'fromChild': True, 'documentKey': document, 'timeOriginMs': origin,
        'epochMs': origin+event['ms'], 'clipId': 'hint-clip', 'src': url, 'mappedSource': url,
        'initialTime': 0, 'interrupted': False, 'event': event, 'events': events[:i+1]}
        for i, event in enumerate(events)]
    clip = {**deepcopy(e['playback']['clips'][-1]), 'actionId': 'play-9',
        'actionSha256': recording['actionSha256'], 'audioPath': recording['audioPath'],
        'startedEpochMs': 8000, 'endedEpochMs': 8500, 'events': events}
    e['gameCueObservations'] = [{'sceneId': f['source_scene'], 'source': spec, 'captureId': 'cue',
        'triggerStepIndex': 3, 'playing': audio[0], 'ended': audio[1], 'playingState': at(8001),
        'endedState': at(8510), 'cueEvents': [{'kind': 'game-cue', 'fromChild': True,
            'documentKey': document, 'timeOriginMs': origin, 'ms': epoch-origin, 'epochMs': epoch,
            'cueId': 'hint2', 'status': status, 'state': at(epoch)}
            for status, epoch in (('playing', 7999), ('ready', 8501))],
        'invalidations': [], 'guardEvents': [], 'passed': True, 'clip': clip}]
    f['cue'] = e['gameCueObservations'][0]
    return f


class GameCueTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(dir=os.environ['MIRA_TASK_TMPDIR']); self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name).resolve(); self.f = fixture(self.root); self.count = 0

    def bundle(self, selections=None):
        f = self.f; f['receipt_path'].write_text(json.dumps(f['report'], ensure_ascii=False)); self.count += 1
        with patch.object(reader, 'PRODUCER_ENTRYPOINTS', f['entries']):
            return reader.build_bundle(body_path=f['body_path'], draft_path=f['work']/'draft.json',
                source=f['source'], notes_path=f['notes_path'], receipt=f['receipt_path'],
                selections=selections or [{'kind': 'speech', 'id': 'play-9', 'sceneId': f['source_scene'], 'captureIds': ['cue']}],
                out=self.root/('bundle-'+str(self.count)))

    def test_portable_next_level_requires_bound_praise_and_exact_touch_sequence(self):
        root = self.root/'next-level'; root.mkdir()
        f = fixture(root, extra_success=True)
        sid = f['source_scene']; doc = 'observed-game'; origin = 1000
        recordings = {(r['sceneId'], r['actionId']): r for r in f['report']['originalRecordings']}
        snapshots = {r['wave']['path']: Path(r['wave']['path']).read_bytes() for r in recordings.values()}
        bindings = [{'cueId': cue, 'actionId': aid, 'ordinal': recordings[(sid, aid)]['actionOrdinal'],
                     'actionSha256': recordings[(sid, aid)]['actionSha256']}
                    for cue, aid in [('goal', 'play-8'), ('hint2', 'play-9'), ('praise', 'play-10')]]
        source = {'handoffActionId': 'play-7', 'stepVoiceLead': True, 'cueBindings': bindings}

        def state(level, progress, epoch, *, phase='play', score=0, wins=()):
            return {'documentKey': doc, 'timeOriginMs': origin, 'epochMs': epoch, 'level': level, 'levels': 3,
                    'state': phase, 'roundCount': 2, 'roundIndex': progress, 'progress': progress, 'score': score,
                    'completionPending': progress == 2, 'levelFailures': 0, 'documentVisible': True,
                    'auto': False, 'autoLoop': False, 'paused': False, 'stars': [3] if wins else [],
                    'levelWins': list(wins)}

        def cue(binding, role, level, progress, start, score):
            recording = recordings[(sid, binding['actionId'])]
            wav, uri = recording['wave']['sha256'], 'http://127.0.0.1' + recording['servedAudioPath']
            events = [{'type': kind, 'ms': epoch-origin, 'trusted': True, 'duration': .5,
                       'time': time, 'rate': 1, 'muted': False}
                      for kind, epoch, time in [('playing', start, 0), ('ended', start+500, .5)]]
            playing, ended = [{'kind': 'audio', 'fromChild': True, 'documentKey': doc, 'timeOriginMs': origin,
                'epochMs': origin+event['ms'], 'clipId': f'c-{start}', 'initialTime': 0,
                'src': uri, 'mappedSource': uri, 'event': event, 'events': events[:i+1]}
                for i, event in enumerate(events)]
            observed, ready = [{'kind': 'game-cue', 'fromChild': True, 'documentKey': doc, 'timeOriginMs': origin,
                'epochMs': epoch, 'ms': epoch-origin, 'status': status, 'cueId': binding['cueId'],
                'state': state(level, progress, epoch, score=score)}
                for status, epoch in [('playing', start+1), ('ready', start+501)]]
            return {'source': binding, 'role': role, 'level': level, 'signal': observed, 'ready': ready,
                    'playing': playing, 'ended': ended, 'sourceObservation': {
                        'src': uri, 'bytesSha256': wav, 'bindingBasis': 'declared-http-resource'}}

        def touch(before, after):
            return {'before': before, 'after': after, 'point': {'x': 35, 'y': 35},
                    'down': {'ms': before['epochMs']-origin+1}, 'up': {'ms': before['epochMs']-origin+25}}

        first = cue(bindings[0], 'entry', 0, 0, 1100, 0)
        middle = cue(bindings[1], 'step', 0, 1, 1750, 100)
        praise = cue(bindings[2], 'completion', 0, 2, 2350, 225)
        second = cue(bindings[0], 'entry', 1, 0, 3050, 225)
        one = touch(state(0, 0, 1700), state(0, 1, 1800, score=100))
        two = touch(state(0, 1, 2300, score=100), state(0, 2, 2400, score=225))
        forward = touch(state(0, 2, 3000, phase='between', score=225, wins=['win:1:3']),
                        state(1, 0, 3100, score=225, wins=['win:1:3']))
        forward['advance'] = {'selector': '#gcard button#g-next, body > button#g-next[data-mira-student-activity-card-action]',
            'frameDepth': 2, 'geometry': {'samplePointsHit': True, 'visible': {'left': 0, 'top': 0, 'width': 60, 'height': 60},
                'samplePoints': [{'x': 20+i, 'y': 20+i} for i in range(9)]},
            'praise': praise, 'entry': second, 'stepCues': [middle]}
        excerpt = {'sceneId': sid, 'levelPlayback': {'entry': first}, 'playback': {'clips': []},
                   'actionTrace': [{'kind': 'native-message', 'sourceActionId': 'play-7', 'observed': {'epochMs': 1000}}]}
        inputs = [one, two, forward]
        reader._level_interaction(excerpt, source, doc, inputs, recordings, snapshots)
        for edit in (
            lambda rows: rows[2]['before'].update(levelWins=[]),
            lambda rows: rows[2]['before'].update(epochMs=2500),
            lambda rows: rows[2]['after'].update(level=2),
            lambda rows: rows[2]['advance'].update(stepCues=[]),
            lambda rows: rows[2]['advance']['stepCues'][0]['signal']['state'].update(progress=0),
            lambda rows: rows[2]['advance']['geometry'].update(samplePointsHit=False),
            lambda rows: rows[2]['advance']['praise']['ended']['event'].update(trusted=False),
            lambda rows: rows[2]['advance']['praise']['sourceObservation'].update(bytesSha256='e'*64),
            lambda rows: rows[2]['advance']['entry']['signal'].update(sceneId='other-scene'),
        ):
            changed = deepcopy(inputs); edit(changed)
            with self.assertRaises(ValueError):
                reader._level_interaction(excerpt, source, doc, changed, recordings, snapshots)

        # A full portable replay can also use strict compiled level-specific roles
        # with an original cue name that contains no "praise" suffix at all.
        configured = deepcopy(source)
        configured['cueBindings'][2]['cueId'] = 'celebrate-first'
        alternate = {**configured['cueBindings'][2], 'cueId': 'celebrate-second'}
        configured['cueBindings'].append(alternate)
        configured['levelCueRoles'] = [
            {'goal': 'goal', 'praise': name, 'steps': ['goal', 'hint2']}
            for name in ('celebrate-first', 'celebrate-second', 'celebrate-second')]
        configured_inputs = deepcopy(inputs)
        configured_praise = configured_inputs[2]['advance']['praise']
        configured_praise.update(source=configured['cueBindings'][2])
        for key in ('signal', 'ready'):
            configured_praise[key]['cueId'] = 'celebrate-first'
        reader._level_interaction(excerpt, configured, doc, configured_inputs, recordings, snapshots)
        configured_praise['source'] = alternate
        for key in ('signal', 'ready'):
            configured_praise[key]['cueId'] = 'celebrate-second'
        with self.assertRaisesRegex(ValueError, 'level_cue_binding_changed'):
            reader._level_interaction(excerpt, configured, doc, configured_inputs, recordings, snapshots)

    def test_compiled_narration_only_binds_config_used_by_the_current_game(self):
        root = self.root/'compiled-cues'; root.mkdir()
        f = fixture(root, extra_success=True)
        body, sid = f['body'], f['source_scene']
        content = body['scenes'][1]['content']
        old_html = content['html']
        config = {'levels': [{}, {}, {}], 'cues': [{'goal': 'goal', 'praise': 'praise'}] * 3}
        def script(config, use):
            return '\n<script>\nconst exercise = ' + json.dumps(config) + ';\n' + use + '\n</script>'
        use = 'const game = K.gameTemplates.fallingTiles(exercise);\nK.game(game);'
        requested = {'scenes': [{'sceneId': sid, 'steps': [{'input': 'next-level'}]}]}
        scope = [{'sceneId': sid, 'throughOrdinal': 8}]
        content['html'] = old_html + script(config, use)
        selected = producer.select_level_sequences(body, scope, requested)[0]['levelSequence']
        self.assertEqual(selected['levelCueRoles'], [{'goal': 'goal', 'praise': 'praise', 'steps': []}] * 3)
        content['html'] = old_html + script(config, use.replace('K.game(game);', 'K.game(unrelated);'))
        self.assertNotIn('levelCueRoles', producer.select_level_sequences(body, scope, requested)[0]['levelSequence'])
        config['cues'][1] = {'goal': 'goal', 'praise': 'not-registered-praise'}
        content['html'] = old_html + script(config, use)
        with self.assertRaisesRegex(ValueError, 'not uniquely registered'):
            producer.select_level_sequences(body, scope, requested)
        config['cues'].pop()
        content['html'] = old_html + script(config, use)
        with self.assertRaisesRegex(ValueError, 'cover each game level'):
            producer.select_level_sequences(body, scope, requested)

    def test_compiled_queue_map_binds_actual_levels_through_portable_replay(self):
        root = self.root/'queue-cues'; root.mkdir()
        f = fixture(root, extra_success=True)
        body, scene = f['body'], f['body']['scenes'][1]
        sid, content = scene['id'], scene['content']
        from courseware.tools.game_audio import _MANIFEST
        manifest = _MANIFEST.search(content['html'])
        cue_data = json.loads(manifest[1])
        cue_names = {'goal': 'say-3', 'hint2': 'say-7', 'praise': 'round-complete'}
        for row in cue_data['cues']:
            row['id'] = cue_names[row['id']]
        html = content['html'][:manifest.start(1)] + json.dumps(cue_data) + content['html'][manifest.end(1):]
        program = """
<script>
const levelFor = (pictures, spaces, queue, speed, drift) => ({
  queue, speed, drift, listenOnly:true, targetWidth:108, targetHeight:116,
  matches:(heard,shown)=>heard===shown,
  targets:pictures.map((picture,position)=>({value:picture,x:spaces[position]}))
});
const rounds=[levelFor([7,3],[500,650],[7,3],356,2),
              levelFor([3,7],[500,650],[3,7],380,4),
              levelFor([3,7,8],[430,600,750],[7],350,6)];
const pictures={backdrop:'paint',icons:{3:'dots'}};
const prompts=rounds.map(({queue})=>({
  goal:'say-'+queue[0],steps:queue.map(number=>'say-'+number),
  hint:'help',hint2:'retry',praise:'round-complete'
}));
K.ready({title:'Queue',sub:'Listen first'});
const activity=K.gameTemplates.magnetMarbles({levels:rounds,art:pictures,cues:prompts,voiceLead:true,stepVoiceLead:true});
const oldDraw=activity.draw;
activity.draw=(game,canvas)=>oldDraw(game,canvas);
K.game(activity);
</script>
"""
        plan = {'schemaVersion': f['report']['excerpts'][0]['interaction']['plan']['schemaVersion'],
                'scenes': [{'sceneId': sid, 'steps': [{'input': 'next-level', 'holdMs': 90, 'settleMs': 200}],
                            'captures': [{'afterStep': 0, 'phase': 'player-initial'}]}]}
        scope = [{'sceneId': sid, 'throughOrdinal': 8}]
        content['html'] = html + program
        selected = producer.select_level_sequences(body, scope, plan)[0]['levelSequence']
        self.assertEqual(selected['levelCueRoles'], [
            {'goal': 'say-7', 'steps': ['say-7', 'say-3'], 'praise': 'round-complete'},
            {'goal': 'say-3', 'steps': ['say-3', 'say-7'], 'praise': 'round-complete'},
            {'goal': 'say-7', 'steps': ['say-7'], 'praise': 'round-complete'},
        ])
        excerpt = {'interaction': {'plan': plan}, 'levelPlayback': {'source': selected, 'entry': {}}}
        self.assertEqual(reader._level_sequence_source(excerpt, body, scene, scene['actions'][:8]), selected)
        aimed = deepcopy(plan)
        aimed['scenes'][0]['steps'].insert(0, {'input': 'action', 'holdMs': 90, 'settleMs': 200,
                                            'aim': 'magnetMarbles'})
        levels = producer.select_level_sequences(body, scope, aimed)[0]['levelSequence']['marbleAimLevels']
        self.assertEqual([level['queue'] for level in levels], [[7, 3], [3, 7], [7]])
        self.assertEqual(levels[0]['targets'], [{'value': 7, 'x': 500}, {'value': 3, 'x': 650}])
        content['html'] = html + program.replace('magnetMarbles', 'otherTemplate')
        with self.assertRaisesRegex(ValueError, 'bound magnetMarbles'):
            producer.select_level_sequences(body, scope, aimed)
        content['html'] = html + program
        altered = deepcopy(excerpt)
        altered['levelPlayback']['source']['levelCueRoles'].reverse()
        with self.assertRaisesRegex(ValueError, 'level_playback_source_changed'):
            reader._level_sequence_source(altered, body, scene, scene['actions'][:8])
        for old, new in [
            ('[7],350', '[99],350'),
            ('[7],350', '[call()],350'),
            ("praise:'round-complete'", "praise:eval('round-complete')"),
            ('{levels:rounds,art:pictures,cues:prompts,', '{levels:rounds,art:pictures,cues:unused,'),
            ('{levels:rounds,art:pictures,cues:prompts,', '{levels:rounds,art:pictures,cues:prompts,cues:prompts,'),
            ('{levels:rounds,art:pictures,cues:prompts,', '{rounds,pictures,prompts,'),
            ('K.game(activity);', 'K.game(unrelated);'),
            ('K.game(activity);', 'rounds[0].queue.reverse();\nK.game(activity);'),
            ('K.game(activity);', "prompts[0].praise='other';\nK.game(activity);"),
            ('</script>', '</script><script>rounds.reverse();</script>'),
        ]:
            with self.subTest(change=new), self.assertRaises(ValueError):
                content['html'] = html + program.replace(old, new)
                producer.select_level_sequences(body, scope, plan)

    def test_portable_marble_corrections_and_shot_require_real_matching_lock(self):
        target = {'x': 500, 'value': 7, 'used': False}
        base = {'state': 'play', 'level': 0, 'auto': False, 'autoLoop': False, 'paused': False,
                'controlsDisabled': False, 'documentVisible': True, 'progress': 0, 'roundIndex': 0,
                'failures': 0, 'score': 0, 'documentKey': 'marbles', 'timeOriginMs': 1000,
                'marble': {'air': False, 'delay': 0, 'x': 640, 'y': 534, 'angle': 0, 'help': False, 'time': 2,
                           'speed': 360, 'drift': 8, 'width': 108, 'height': 116, 'i': 0, 'locked': -1,
                           'queue': [7, 2], 'targets': [target, {'x': 640, 'value': 2, 'used': False}],
                           'visibleTargets': [True, True], 'canvas': {'left': 0, 'top': 0, 'width': 640,
                               'height': 360, 'viewportWidth': 640, 'viewportHeight': 360, 'visible': True}}}
        def state(epoch, angle):
            result = deepcopy(base)
            result['epochMs'] = epoch
            result['marble']['angle'] = angle
            return result
        def gesture(before, after, key):
            point = {'x': 30, 'y': 30}
            region = [(500 - 54 - 8) / 1280, (229 - 58) / 720, 124 / 1280, 116 / 720]
            target_box = dict(zip(('left','top','width','height'),
                                  [region[0]*640,region[1]*360,region[2]*640,region[3]*360]))
            frame_box = {'left': 0, 'top': 0, 'width': 640, 'height': 360}
            visual = {'region': region, 'index': 0, 'documentKey': 'marbles', 'checkEpochMs': before['epochMs'],
                      'frames': [{'childViewport': [640, 360], 'contentBox': frame_box,
                                  'visibleContentBox': frame_box, 'classroomIframe': classroom}
                                 for classroom in (False, True)],
                      'geometry': {'bounds': target_box, 'visible': target_box}}
            if key == 'action':
                x, y = math.ceil(target_box['left']), math.ceil(target_box['top'])
                width = math.floor(target_box['left'] + target_box['width']) - x
                height = math.floor(target_box['top'] + target_box['height']) - y
                buf = io.BytesIO()
                Image.new('RGB', (width, height), (182, 212, 165)).save(buf, format='PNG')
                png = buf.getvalue()
                visual['paint'] = {'clip': {'x': x, 'y': y, 'width': width, 'height': height},
                                   'sha256': reader.digest(png), 'base64': base64.b64encode(png).decode(),
                                   'matchingPixels': width * height}
            return {'before': before, 'after': after, 'holdMs': 70, 'settleMs': 55, 'point': point,
                    'documentKey': 'marbles', 'marbleControl': {'input': key, 'frameDepth': 2,
                    'visual': visual,
                    'geometry': {'samplePointsHit': True, 'samplePoints': [point] * 9,
                                 'visible': {'left': 0, 'top': 0, 'width': 60, 'height': 60}}},
                    'down': {'type': 'pointerdown', 'trusted': True, 'pointerType': 'touch', 'pointerId': before['epochMs'],
                             'ms': before['epochMs'] - 999},
                    'up': {'type': 'pointerup', 'trusted': True, 'pointerType': 'touch', 'pointerId': before['epochMs'],
                           'ms': before['epochMs'] - 929}}
        angle = math.atan2(-140, 305)
        correction = gesture(state(1100, 0), state(1200, angle), 'left')
        result = state(1430, angle)
        result.update(progress=1, roundIndex=1, score=100)
        result['marble'].update(i=1, locked=0, targets=[{**target, 'used': True}, base['marble']['targets'][1]])
        shot = gesture(state(1210, angle), result, 'action')
        shot['marbleAim'] = {'corrections': [correction]}
        config = {'queue': [7, 2], 'speed': 360, 'drift': 8, 'width': 108, 'height': 116,
                  'targets': [{'x': 500, 'value': 7}, {'x': 640, 'value': 2}]}
        reader._marble_input(shot, config, 0, 'marbles', 1100)
        for change in [
            lambda row: row['after']['marble'].update(locked=1),
            lambda row: row['after']['marble'].update(i=2),
            lambda row: row['after']['marble']['targets'][1].update(used=True),
            lambda row: row['before'].update(controlsDisabled=True),
            lambda row: row['before']['marble']['canvas'].update(visible=False),
            lambda row: row['marbleAim']['corrections'][0]['down'].update(trusted=False),
            lambda row: row['up'].update(pointerId=999),
            lambda row: row['marbleAim']['corrections'][0]['marbleControl'].update(frameDepth=1),
            lambda row: row['marbleControl']['visual']['frames'][1].update(
                visibleContentBox={'left': 250, 'top': 0, 'width': 390, 'height': 360}),
            lambda row: row['marbleControl']['visual']['paint'].update(matchingPixels=0),
            lambda row: row['marbleControl']['visual']['paint'].update(base64='not-original'),
        ]:
            changed = deepcopy(shot)
            change(changed)
            with self.assertRaises(ValueError):
                reader._marble_input(changed, config, 0, 'marbles', 1100)
        with self.assertRaisesRegex(ValueError, 'marble_input_scope_changed'):
            reader._marble_input(shot, config, 0, 'marbles', 1101)

    def test_actual_52471_target_paint_survives_failed_canvas_pointer_hit(self):
        path = Path(__file__).with_name('fixtures') / 'marble_canvas_projection_52471.json'
        fixture = json.loads(path.read_text())
        self.assertEqual(fixture['pointerHitsCanvas'], [False, False, False])
        self.assertEqual(fixture['canvas']['width'], 212)
        crop = fixture['screenCrop']
        png = base64.b64decode(fixture['croppedPaintBase64'], validate=True)
        self.assertEqual(reader._marble_paint(png, crop['width'], crop['height'], False),
                         fixture['targetFillPixels'])
        buf = io.BytesIO()
        Image.new('RGB', (crop['width'], crop['height']), '#fff').save(buf, format='PNG')
        with self.assertRaisesRegex(ValueError, 'marble_not_painted'):
            reader._marble_paint(buf.getvalue(), crop['width'], crop['height'], False)

    def test_multilevel_scope_cannot_drop_an_ordinary_line_after_handoff(self):
        root = self.root/'multilevel-scope'; root.mkdir()
        f = fixture(root, extra_success=True)
        body, sid = f['body'], f['source_scene']
        body['scenes'][1]['actions'].insert(7, {'id': 'ordinary-handoff-line', 'type': 'speech', 'text': '普通交接讲解。'})
        recipe = {'scenes': [{'sceneId': sid, 'steps': [{'input': 'next-level'}]}]}
        with self.assertRaisesRegex(ValueError, 'every ordinary source action'):
            producer.select_level_sequences(body, [{'sceneId': sid, 'throughOrdinal': 7}], recipe)
        selected = producer.select_level_sequences(body, [{'sceneId': sid, 'throughOrdinal': 8}], recipe)[0]
        self.assertEqual(selected['levelSequence']['handoffOrdinal'], 7)
        self.assertEqual(selected['levelSequence']['linearExcludedActionIds'], [])

    def test_opt_in_material_contains_original_game_role_and_portable_concurrent_picture(self):
        bundle = self.bundle(); summary = bundle.manifest['modelCaptures']['cue']
        self.assertTrue(summary['withinAudioPlayback']); self.assertEqual(summary['originalAudio']['playbackRole'], 'game-recording-only')
        self.assertEqual(summary['currentGameCue']['triggerStepIndex'], 3)
        self.assertFalse(summary['currentGameCue']['independentQuiz'])
        body, notes = deepcopy(self.f['body']), json.loads(self.f['notes_path'].read_bytes())
        moved = self.root/'moved'; bundle.root.rename(moved); shutil.rmtree(self.f['origin'])
        read = Path.read_bytes
        def package_only(path):
            if not path.is_relative_to(moved): raise AssertionError('origin read: '+str(path))
            return read(path)
        with patch.object(Path, 'read_bytes', package_only), patch('courseware.tools.verify.default_runner',
                side_effect=AssertionError('RPC forbidden')):
            restored = reader.load_bundle(moved, body, notes)
        self.assertEqual(restored.manifest, bundle.manifest)

    def test_default_is_unchanged_and_non_game_only_or_unselected_requests_are_rejected(self):
        selected = [{'sceneId': self.f['source_scene'], 'throughOrdinal': 8, 'highlightActionIds': []}]
        self.assertIs(producer.select_game_cues(self.f['body'], selected, None), selected)
        for requested in ([('other', 'hint2')], [(self.f['source_scene'], 'unknown')], [(self.f['source_scene'], 'goal')]):
            with self.assertRaises(ValueError): producer.select_game_cues(self.f['body'], selected, requested)

    def test_original_native_audio_source_and_game_document_keep_their_own_clocks(self):
        e = self.f['report']['excerpts'][0]; previous = e['playback']['clips'][0]
        previous['sourceDocumentKey'] = 'native-source'
        for event in previous['events']:
            event['ms'] = event['epochMs'] - 700
        for row in e['actionTrace']:
            if row['sourceActionId'] == previous['actionId']:
                row['observed']['sourceDocumentKey'] = 'native-source'
        value = e['gameCueObservations'][0]
        for row in (value['playing'], value['ended']):
            row.update(documentKey='native-source', fromChild=False, timeOriginMs=700)
            row['event']['ms'] = row['epochMs'] - 700
        value['clip']['sourceDocumentKey'] = 'native-source'
        self.assertTrue(self.bundle().manifest['modelCaptures']['cue']['withinAudioPlayback'])

    def test_bad_cue_doc_pcm_clock_input_two_errors_end_or_picture_are_rejected(self):
        original = deepcopy(self.f['report'])
        for mutate in (
            lambda v: v['source'].update(cueId='wrong'), lambda v: v['playing'].update(actionId=None),
            lambda v: v['playing'].update(message={'documentKey': ''}),
            lambda v: v['playing'].update(sceneId='wrong'), lambda v: v['playing'].update(fromChild=False),
            lambda v: v['ended'].update(documentKey='other'),
            lambda v: v['playing'].update(epochMs=8001), lambda v: v['playing']['event'].update(trusted=False),
            lambda v: v['clip'].update(sha256='0'*64), lambda v: v['playingState'].update(failures=1),
            lambda v: v['endedState'].update(help=False),
            lambda v: v['playingState'].update(sceneId='wrong'),
            lambda v: v['endedState'].update(actionId='wrong'),
            lambda v: v['cueEvents'][0]['state'].update(sceneId='wrong'),
            lambda v: v['playingState'].update(epochMs=8201),
            lambda v: v['cueEvents'][0]['state'].update(epochMs=8001),
            lambda v: v['guardEvents'].append({'kind':'state','fromChild':True,
                'documentKey': v['playingState']['documentKey'],'epochMs':8150,
                'state':{**v['playingState'],'epochMs':8150,'roundIndex':2}}),
            lambda v: v['endedState'].update(roundIndex=2), lambda v: v['ended']['event'].update(time=0),
            lambda v: v['cueEvents'][0].update(cueId='wrong'), lambda v: v['invalidations'].append({'reason':'hidden'}),
            lambda v: v.update(triggerStepIndex=True), lambda v: v['guardEvents'].append({'kind':'native-message'}),
        ):
            self.f['report'] = deepcopy(original); mutate(self.f['report']['excerpts'][0]['gameCueObservations'][0])
            with self.assertRaises((ValueError, KeyError, StopIteration)): self.bundle()
        for field, value in (('beforeEpochMs',7999),('afterEpochMs',8501)):
            self.f['report'] = deepcopy(original); cap = self.f['report']['excerpts'][0]['captures'][-1]
            cap['captureWindow'][field] = value
            cap['gameCueState']['before' if field == 'beforeEpochMs' else 'after']['epochMs'] = value
            with self.assertRaises(ValueError): self.bundle()
        self.f['report'] = deepcopy(original)
        self.f['report']['excerpts'][0]['interaction']['trustedInputs'][-1]['down']['trusted'] = False
        with self.assertRaises(ValueError): self.bundle()

    def _success_role(self):
        e = self.f['report']['excerpts'][0]; v = e['gameCueObservations'][0]
        v['source']['role'] = 'after-round-success'
        picture = next(c for c in e['captures'] if c['captureId'] == v['captureId'])
        picture.update(phase='after-round-success',
            interactionAvailability='not-asserted-in-completed-round-role')
        states = [v['playingState'], v['endedState'], *picture['gameCueState'].values(),
                  *(r['state'] for r in v['cueEvents'])]
        for state in states:
            state.update(progress=2, score=225, roundIndex=2, roundCount=2, completionPending=True,
                         controlsDisabled=True, controlsCount=3, documentVisible=True)
        v['endedState']['state'] = 'between'
        picture['state'].update(progress=2, score=225)
        trigger = e['interaction']['trustedInputs'][v['triggerStepIndex']-1]
        trigger['before'].update(progress=1, score=100)
        trigger['after'].update(progress=2, score=225)
        return v, picture

    def test_completed_round_is_a_separate_portable_natural_audio_role(self):
        self._success_role(); bundle = self.bundle(); view = bundle.manifest['modelCaptures']['cue']
        self.assertEqual(view['phase'], 'after-round-success')
        self.assertEqual(view['currentGameCue']['role'], 'after-round-success')
        self.assertEqual(view['currentGameCue']['studentControls'], 'not-asserted-in-completed-round-role')
        self.assertTrue(view['withinAudioPlayback'])
        body, notes = deepcopy(self.f['body']), json.loads(self.f['notes_path'].read_bytes())
        moved = self.root/'portable-success'; bundle.root.rename(moved); shutil.rmtree(self.f['origin'])
        read = Path.read_bytes
        def package_only(path):
            if not path.is_relative_to(moved): raise AssertionError('origin read: '+str(path))
            return read(path)
        with patch.object(Path, 'read_bytes', package_only), patch('courseware.tools.verify.default_runner',
                side_effect=AssertionError('RPC forbidden')):
            restored = reader.load_bundle(moved, body, notes)
        self.assertEqual(restored.manifest, bundle.manifest)

    def _separate_first_goal(self):
        self._success_role()
        f = self.f
        e = f['report']['excerpts'][0]
        sid = f['source_scene']
        spec = producer.select_success_cues(f['body'], [{'sceneId': sid, 'throughOrdinal': 8}],
            [(sid, 'hint2')], first_game_goals=[(sid, 'goal')])[0]['firstGameGoal']
        action = spec['goalActionId']
        clip = e['playback']['clips'].pop()
        self.assertEqual(clip['actionId'], action)
        e['playback']['expectedAudioActionIds'].remove(action)
        e['actionTrace'] = [row for row in e['actionTrace'] if row['sourceActionId'] != action]
        origin = 500
        document = e['continuity']['documentKeys'][0]
        start, end = clip['startedEpochMs'], clip['endedEpochMs']
        events = [{'type': kind, 'ms': epoch-origin, 'time': time, 'duration': .5,
            'rate': 1, 'muted': False, 'trusted': True}
            for kind, epoch, time in [('playing', start, 0), ('ended', end, .5)]]
        clip['events'] = events
        url = clip['sourceObservation']['src']
        raw = [{'kind': 'audio', 'fromChild': True, 'documentKey': document, 'timeOriginMs': origin,
            'epochMs': origin + event['ms'], 'clipId': 'first-cue-clip', 'src': url, 'mappedSource': url,
            'initialTime': 0, 'interrupted': False, 'event': event, 'events': events[:i+1]}
            for i, event in enumerate(events)]
        cues = [{'kind': 'game-cue', 'fromChild': True, 'documentKey': document, 'timeOriginMs': origin,
                 'ms': epoch-origin, 'epochMs': epoch, 'status': status, 'cueId': 'goal',
                 'state': {'documentKey': document, 'timeOriginMs': origin, 'epochMs': epoch, 'state': 'play',
                           'level': 0, 'auto': False, 'autoLoop': False, 'paused': False, 'documentVisible': True,
                           'progress': 0, 'score': 0, 'failures': 0}}
                for status, epoch in [('playing', start+1), ('ready', end+1)]]
        e['firstGameGoal'] = {'source': spec, 'playing': raw[0], 'ended': raw[1], 'cueEvents': cues,
                              'clip': clip, 'passed': True}

    def test_explicit_first_goal_portable_replay_preserves_full_authored_order(self):
        self._separate_first_goal()
        bundle = self.bundle()
        e = self.f['report']['excerpts'][0]
        self.assertEqual(e['originalActions'][-1]['id'], 'play-8')
        self.assertNotIn('play-8', e['playback']['expectedAudioActionIds'])
        self.assertTrue(bundle.manifest['modelCaptures']['cue']['withinAudioPlayback'])
        body, notes = deepcopy(self.f['body']), json.loads(self.f['notes_path'].read_bytes())
        moved = self.root/'portable-first-goal'
        bundle.root.rename(moved)
        shutil.rmtree(self.f['origin'])
        read = Path.read_bytes
        def package_only(path):
            if not path.is_relative_to(moved):
                raise AssertionError('origin read: '+str(path))
            return read(path)
        with patch.object(Path, 'read_bytes', package_only):
            self.assertEqual(reader.load_bundle(moved, body, notes).manifest, bundle.manifest)

    def test_explicit_first_goal_refuses_foreign_sources_and_incomplete_playback(self):
        self._separate_first_goal()
        baseline = deepcopy(self.f['report'])
        for edit in (
            lambda e: e.pop('firstGameGoal'),
            lambda e: e['firstGameGoal']['source'].update(linearExcludedActionIds=['play-1']),
            lambda e: e['firstGameGoal']['source'].update(goalActionId='play-9'),
            lambda e: e['firstGameGoal']['cueEvents'][0].update(sceneId='another-scene'),
            lambda e: e['firstGameGoal']['cueEvents'][0]['state'].update(level=1),
            lambda e: e['firstGameGoal']['cueEvents'][0].update(cueId='another-cue'),
            lambda e: e['firstGameGoal']['ended']['event'].update(trusted=False),
            lambda e: e['firstGameGoal']['ended'].update(clipId='another-clip'),
            lambda e: e['firstGameGoal']['clip'].update(sha256='b'*64),
            lambda e: e['firstGameGoal']['playing'].update(actionId='play-1'),
            lambda e: e['interaction']['trustedInputs'][0]['before'].update(epochMs=5600),
        ):
            self.f['report'] = deepcopy(baseline)
            edit(self.f['report']['excerpts'][0])
            with self.assertRaises(ValueError):
                self.bundle()

    def test_explicit_goal_registration_can_follow_the_selected_prefix(self):
        root = self.root/'source-order'
        root.mkdir()
        f = fixture(root, extra_success=True)
        body, sid = f['body'], f['source_scene']
        request = [(sid, 'praise')]
        for through, excluded in ((8, ['play-8']), (9, ['play-8', 'play-9'])):
            scope = [{'sceneId': sid, 'throughOrdinal': through}]
            chosen = producer.select_success_cues(body, scope, request, first_game_goals=[(sid, 'hint2')])[0]
            self.assertEqual(chosen['firstGameGoal']['goalActionId'], 'play-9')
            self.assertEqual(chosen['firstGameGoal']['linearExcludedActionIds'], excluded)
            self.assertEqual(chosen['successCueSpecs'][0]['goalCueId'], 'hint2')
        for spec in ([(sid, 'praise')], [('other', 'goal')], [(sid, 'missing')], [(sid, 'goal'), (sid, 'hint2')]):
            with self.assertRaises(ValueError):
                producer.select_success_cues(body, scope, request, first_game_goals=spec)
        changed = deepcopy(body)
        changed['scenes'][1]['actions'].insert(8, {'id': 'ordinary-continuation', 'type': 'speech', 'text': '普通讲解。'})
        with self.assertRaisesRegex(ValueError, 'omit an ordinary source action'):
            producer.select_success_cues(changed, [{'sceneId': sid, 'throughOrdinal': 8}], request,
                first_game_goals=[(sid, 'hint2')])

    def test_success_rejects_wrong_phase_progress_cue_document_pcm_or_incomplete_original_audio(self):
        self._success_role(); baseline = deepcopy(self.f['report'])
        for mutate in (
            lambda v,p: v['playingState'].update(progress=1),
            lambda v,p: v['playingState'].update(roundCount=3),
            lambda v,p: v['playingState'].update(score=0),
            lambda v,p: p.update(phase='after-errors'),
            lambda v,p: p['gameCueState']['before'].update(controlsDisabled=False),
            lambda v,p: v['endedState'].update(documentKey='old'),
            lambda v,p: v['source'].update(cueId='wrong'),
            lambda v,p: v['clip'].update(sha256='0'*64),
            lambda v,p: v['ended']['event'].update(time=0),
            lambda v,p: p['captureWindow'].update(afterEpochMs=8501),
            lambda v,p: v['playingState'].update(sceneId='wrong'),
            lambda v,p: v['invalidations'].append({'reason':'hidden'}),
            lambda v,p: p.update(interactionAvailability='enabled'),
        ):
            self.f['report'] = deepcopy(baseline); e = self.f['report']['excerpts'][0]
            v = e['gameCueObservations'][0]; p = next(c for c in e['captures'] if c['captureId'] == 'cue')
            mutate(v,p)
            with self.assertRaises((ValueError, KeyError, StopIteration)): self.bundle()

    def test_simulation_clock_summary_is_bound_but_never_calls_it_physical_presentation(self):
        e = self.f['report']['excerpts'][0]; v = e['gameCueObservations'][0]
        picture = next(c for c in e['captures'] if c['captureId'] == 'cue')
        for s in [v['playingState'], v['endedState'], *picture['gameCueState'].values(),
                  *(r['state'] for r in v['cueEvents'])]:
            s.update(progress=0, score=0, roundIndex=0)
        picture['state'].update(progress=0, score=0)
        content_sha = reader.digest(reader.canonical(next(s for s in reader.legacy._normalized(self.f['body'])['scenes']
                                                          if s['id'] == self.f['source_scene'])['content']))
        def clock(first, last, help, action):
            samples = [{**v['playingState'], 'epochMs': epoch, 'worldTimeMs': world,
                        'documentVisible': True, 'help': help, 'failures': 2 if help else 0}
                       for epoch,world in ((first,1000),(last,1110 if help else 1200))]
            return {'basis':'observed-simulation-clock', 'physicalPresentation':'not-measured',
                'interpretation':'drift-speed-inference-from-frozen-scene-html', 'contentSha256':content_sha,
                'actionId':action, 'samples':samples, 'window':{'beforeEpochMs':first,'afterEpochMs':last},
                'inputs':[], 'invalidations':[], 'guardEvents':[]}
        v['motionObservation'] = {'contentSha256':content_sha,
            'baseline':clock(6200,6400,False,v['source']['goalActionId']),
            'duringCue':clock(8100,8200,True,v['source']['speechActionId'])}
        bundle = self.bundle(); motion = bundle.manifest['modelCaptures']['cue']['currentGameCue']['simulationClockObservation']
        self.assertEqual(motion['baseline']['physicalPresentation'],'not-measured')
        baseline = deepcopy(self.f['report'])
        for mutate in (lambda m:m['duringCue']['samples'][1].update(documentKey='wrong'),
            lambda m:m['baseline']['inputs'].append({'type':'pointerdown'}),
            lambda m:m['duringCue']['window'].update(afterEpochMs=9000),
            lambda m:m.update(contentSha256='0'*64),
            lambda m:m['duringCue']['samples'][0].update(actionId='wrong'),
            lambda m:m['duringCue']['guardEvents'].append({'kind':'native-message'})):
            self.f['report'] = deepcopy(baseline); mutate(self.f['report']['excerpts'][0]['gameCueObservations'][0]['motionObservation'])
            with self.assertRaises((ValueError,KeyError)): self.bundle()

    def test_after_error_replay_is_bound_to_the_actual_help_and_first_goal(self):
        e = self.f['report']['excerpts'][0]; v = e['gameCueObservations'][0]
        picture = next(c for c in e['captures'] if c['captureId'] == 'cue')
        for s in [v['playingState'], v['endedState'], *picture['gameCueState'].values(),
                  *(r['state'] for r in v['cueEvents'])]:
            s.update(progress=0, score=0, roundIndex=0)
        picture['state'].update(progress=0, score=0)
        selected = [{'sceneId':self.f['source_scene'],'throughOrdinal':8,'highlightActionIds':[],
                     'gameCueSpecs':[deepcopy(v['source'])]}]
        spec = producer.select_error_replays(self.f['body'],selected,[(self.f['source_scene'],3)])[0]['replayAfterErrors']
        goal = e['playback']['clips'][-1]; origin = v['playingState']['timeOriginMs']
        recording = next(r for r in self.f['report']['originalRecordings'] if r['actionId'] == spec['goalActionId'])
        zero = {**v['playingState'],'documentVisible':True,'cueId':spec['cueId'],
                'cueStatus':'ready','cueBasis':'last-observed-game-cue'}
        at = lambda epoch: {**zero,'epochMs':epoch}
        start,end = 8800,9300
        events = [{'type':kind,'ms':epoch-origin,'time':time,'duration':.5,'rate':1,'muted':False,'trusted':True}
                  for kind,epoch,time in [('playing',start,0),('ended',end,.5)]]
        src = 'http://127.0.0.1'+recording['servedAudioPath']
        audio = [{'kind':'audio','fromChild':True,'documentKey':zero['documentKey'],'timeOriginMs':origin,
                  'epochMs':epoch,'clipId':'post-error-replay','src':src,'mappedSource':src,'initialTime':0,
                  'interrupted':False,'event':events[i],'events':events[:i+1]}
                 for i,epoch in enumerate((start,end))]
        box={'left':10,'top':10,'width':48,'height':48}
        points=[{'x':x,'y':y} for x,y in ((34,34),(22,22),(46,22),(22,46),(46,46),(11,34),(57,34),(34,11),(34,57))]
        e['replayAfterErrors']={'schemaVersion':'mira.courseware.current-task-replay.v1','passed':True,
            'sceneId':self.f['source_scene'],'source':spec,'goalEndedEpochMs':goal['endedEpochMs'],
            'priorErrorCaptureId':'cue','before':{**at(8600),'cueId':spec['afterErrorCueId']},'after':at(9350),
            'control':{'name':'重听老师','unique':True,'enabled':True,'point':{'x':34,'y':34},
                       'geometry':{'bounds':box,'visible':box,'samplePointsHit':True,'samplePoints':points}},
            'inputTrace':[{'kind':'replay-input','fromChild':True,'documentKey':zero['documentKey'],
                'epochMs':epoch,'event':{'type':kind,'ms':epoch-origin,'trusted':True,'pointerType':'touch','label':'重听老师'}}
                for kind,epoch in [('pointerdown',8610),('pointerup',8700),('click',8701)]],
            'audioRows':audio,'clip':{**deepcopy(goal),'timeOriginMs':origin,'startedEpochMs':start,
                'endedEpochMs':end,'events':events},'cueTrace':[{'fromChild':True,'documentKey':zero['documentKey'],
                'cueId':spec['cueId'],'status':status,'epochMs':epoch,'state':at(epoch)}
                for status,epoch in [('playing',8801),('ready',9301)]],'stateTrace':[],'invalidations':[]}
        bundle=self.bundle();summary=bundle.manifest['modelCaptures']['cue']['currentTaskReplayAfterErrors']
        self.assertEqual(summary['role'],'after-errors');self.assertEqual(summary['afterStepIndex'],3)
        baseline=deepcopy(self.f['report'])
        for mutate in (lambda r:r['source'].update(afterErrorCueId='wrong'),
            lambda r:r['before'].update(cueId=spec['cueId']), lambda r:r['after'].update(cueId='hint2'),
            lambda r:r['before'].update(failures=1),lambda r:r['before'].update(epochMs=8400),
            lambda r:r['audioRows'][0].update(documentKey='old'),
            lambda r:r['audioRows'][0]['event'].update(trusted=False),
            lambda r:r['audioRows'][1]['event'].update(time=0),
            lambda r:r['cueTrace'][0]['state'].update(sceneId='wrong'),
            lambda r:r.update(priorErrorCaptureId='wrong')):
            self.f['report']=deepcopy(baseline);mutate(self.f['report']['excerpts'][0]['replayAfterErrors'])
            with self.assertRaises((ValueError,KeyError)):self.bundle()

    def test_new_selections_are_explicit_and_absent_flags_leave_the_original_shape(self):
        selected=[{'sceneId':self.f['source_scene'],'throughOrdinal':8,'highlightActionIds':[]}]
        self.assertIs(producer.select_success_cues(self.f['body'],selected,[]),selected)
        self.assertIs(producer.select_error_replays(self.f['body'],selected,None),selected)
        for request in ([('other','hint2')],[(self.f['source_scene'],'unknown')],[(self.f['source_scene'],'goal')]):
            with self.assertRaises(ValueError):producer.select_success_cues(self.f['body'],selected,request)
        for request in ([(self.f['source_scene'],0)],[(self.f['source_scene'],True)],[(self.f['source_scene'],2)]):
            with self.assertRaises(ValueError):producer.select_error_replays(self.f['body'],selected,request)

    def test_original_round_praise_before_goal_is_a_separate_game_cue(self):
        root = self.root / 'early-praise'
        root.mkdir()
        f = fixture(root, extra_success=True)
        scene = f['body']['scenes'][1]
        praise = scene['actions'].pop()
        self.assertEqual(praise['id'], 'play-10')
        scene['actions'].insert(7, praise)
        scope = [{'sceneId': f['source_scene'], 'throughOrdinal': 9, 'highlightActionIds': []}]
        request = [(f['source_scene'], 'praise')]
        cue = producer.select_success_cues(f['body'], scope, request)[0]['successCueSpecs'][0]
        self.assertEqual((cue['actionOrdinal'], cue['goalOrdinal'], cue['goalCueId']), (8, 9, 'goal'))
        with self.assertRaises(ValueError):
            producer.select_game_cues(f['body'], scope, request)
        with self.assertRaises(ValueError):
            producer.select_success_cues(f['body'], scope, [(f['source_scene'], 'goal')])
        with self.assertRaises(ValueError):
            producer.select_success_cues(f['body'], [{**scope[0], 'throughOrdinal': 8}], request)
        with self.assertRaises(ValueError):
            producer.select_success_cues(f['body'], scope, [('other', 'praise')])

    def test_orchard_goal_free_praise_only_binds_the_unique_handoff(self):
        scene_id = 'scene-orchard'
        scene = {'id': scene_id, 'content': {'html': '<script>K.gameTemplates.orchardCatch(config);</script>'},
                 'actions': [{'id': 'handoff', 'type': 'widget_setState',
                              'state': {'demo': False, 'pause': False, 'level': 1}},
                             {'id': 'ordinary', 'type': 'speech'}, {'id': 'praise-audio', 'type': 'speech'}]}
        scope = [{'sceneId': scene_id, 'throughOrdinal': 2}]
        body = {'scenes': [scene]}
        ref = {'sourceSceneId': scene_id, 'targetSceneId': scene_id, 'actionOrdinal': 3,
               'speechId': 'praise-audio', 'cueId': 'praise', 'recordingPolicy': 'scene-or-teaching-v2'}
        with patch('courseware.tools.game_audio.cue_speech_references', return_value=[ref]), \
             patch('courseware.tools.game_audio.game_only_speech_ids', return_value={(scene_id, 'praise-audio')}):
            spec = producer.select_success_cues(body, scope, [(scene_id, 'praise')])[0]['successCueSpecs'][0]
            self.assertEqual(spec['completionBasis'], 'orchardCatch-full-baskets.v1')
            self.assertEqual(spec['handoffActionId'], 'handoff')
            self.assertNotIn('goalCueId', spec)
            with self.assertRaises(ValueError):
                producer.select_game_cues(body, scope, [(scene_id, 'praise')])
            scene['actions'][0]['state']['demo'] = True
            with self.assertRaisesRegex(ValueError, 'zero handoff'):
                producer.select_success_cues(body, scope, [(scene_id, 'praise')])
        self.assertFalse(producer.orchard_success_without_goal(
            scene, [ref, {**ref, 'cueId': 'authored-goal', 'actionOrdinal': 4}], 2, 'praise'))

    def test_portable_orchard_state_rejects_unfinished_or_overfull_baskets(self):
        complete = {'batches': [[3, 1], [1, 2], [1, 0]], 'batchIndex': 3, 'capacity': [4, 1], 'fill': [4, 1]}
        row = {'roundIndex': 3, 'roundCount': 3, 'orchardCompletion': complete}
        reader._orchard_completion(row, complete)
        for changed in ({'fill': [3, 1]}, {'fill': [3, 2]}, {'fill': [5, 1]}, {'batchIndex': 2}):
            candidate = {**complete, **changed}
            with self.assertRaisesRegex(ValueError, 'orchard_completion_changed'):
                reader._orchard_completion({**row, 'orchardCompletion': candidate}, candidate)

    def test_one_packet_retains_both_help_and_completed_round_clips_and_model_images(self):
        root=self.root/'both-roles';root.mkdir();self.f=fixture(root,extra_success=True)
        f=self.f;e=f['report']['excerpts'][0];help_cue=e['gameCueObservations'][0]
        help_picture=next(c for c in e['captures'] if c['captureId']=='cue')
        for state in [help_cue['playingState'],help_cue['endedState'],*help_picture['gameCueState'].values(),
                      *(r['state'] for r in help_cue['cueEvents'])]:
            state.update(progress=0,score=0,roundIndex=0)
        help_picture['state'].update(progress=0,score=0)
        for row in e['interaction']['trustedInputs']:
            for name in ('before','after'):row[name].update(progress=0,score=0,roundIndex=0)
        initial=next(c for c in e['captures'] if c['phase']=='player-initial')
        initial['captureWindow']={'beforeEpochMs':6200,'afterEpochMs':6210}
        initial['state'].update(progress=0,score=0)
        scope={'sceneId':f['source_scene'],'throughOrdinal':8,'highlightActionIds':[],
               'gameCueSpecs':[help_cue['source']]}
        spec=producer.select_success_cues(f['body'],[scope],[(f['source_scene'],'praise')])[0]['successCueSpecs'][0]
        praise=deepcopy(help_cue);praise.update(source=spec,captureId='round-success',triggerStepIndex=5)
        recording=next(r for r in f['report']['originalRecordings'] if r['actionId']=='play-10')
        picture=deepcopy(next(c for c in e['captures'] if c['captureId']=='cue'))
        picture.update(captureId='round-success',phase='after-round-success',speechActionId='play-10',
            recordingSha256=recording['wave']['sha256'],interactionAvailability='not-asserted-in-completed-round-role')
        for state in [praise['playingState'],praise['endedState'],*picture['gameCueState'].values(),
                      *(r['state'] for r in praise['cueEvents'])]:
            state.update(epochMs=state['epochMs']+3000,progress=2,score=225,roundIndex=2,roundCount=2,
                         completionPending=True,controlsDisabled=True,controlsCount=3,documentVisible=True)
        picture['state'].update(progress=2,score=225)
        picture['captureWindow']={k:v+3000 for k,v in picture['captureWindow'].items()}
        for row in [praise['playing'],praise['ended']]:
            row.update(clipId='success-clip',epochMs=row['epochMs']+3000)
            row['event']['ms']+=3000
        praise['clip'].update(actionId='play-10',actionSha256=recording['actionSha256'],
            audioPath=recording['audioPath'],startedEpochMs=11000,endedEpochMs=11500)
        for row in praise['cueEvents']:
            row.update(cueId='praise',epochMs=row['epochMs']+3000,ms=row['ms']+3000)
        for i,start,progress,score,after_progress,after_score in (
                (4,9000,0,0,1,100),(5,10900,1,100,2,225)):
            row=deepcopy(e['interaction']['trustedInputs'][0]);row.update(stepIndex=i)
            row['before'].update(epochMs=start,progress=progress,score=score)
            row['after'].update(epochMs=start+700,progress=after_progress,score=after_score)
            row['down']['ms']=start+1-praise['playingState']['timeOriginMs']
            row['up']['ms']=start+91-praise['playingState']['timeOriginMs']
            e['interaction']['trustedInputs'].append(row)
            e['interaction']['plan']['scenes'][0]['steps'].append({'input':'action','holdMs':90,'settleMs':200})
        e['interaction']['plan']['scenes'][0]['captures'][-1]['afterStep']=5
        e['interaction']['planSha256']=reader.digest(reader.canonical(e['interaction']['plan']))
        final=next(c for c in e['captures'] if c['phase']=='player-result')
        final['captureWindow']={'beforeEpochMs':12000,'afterEpochMs':12010}
        final['state'].update(progress=2,score=225)
        e['captures'].append(picture);e['gameCueObservations'].append(praise)
        selections=[{'kind':'speech','id':aid,'sceneId':f['source_scene'],'captureIds':[cid]}
                    for aid,cid in [('play-9','cue'),('play-10','round-success')]]
        bundle=self.bundle(selections)
        self.assertEqual(set(bundle.manifest['modelCaptures']),{'cue','round-success'})
        self.assertEqual(bundle.manifest['modelCaptures']['cue']['phase'],'after-errors')
        self.assertEqual(bundle.manifest['modelCaptures']['round-success']['phase'],'after-round-success')


if __name__ == '__main__': unittest.main()
