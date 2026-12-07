"""Synthetic opt-in replay boundaries, never Native/student evidence."""
from copy import deepcopy
import json
import os
from pathlib import Path
import shutil
import tempfile
import unittest
from unittest.mock import patch

from courseware.tools import authored_action_excerpt as producer, verify_runtime_excerpt as reader
from courseware.tools.tests.test_verify_runtime_excerpt import synthetic_fixture


def add_replay(f):
    report = f['report']; excerpt = report['excerpts'][0]; sid = f['source_scene']
    selection = producer.select_replays(f['body'], [{'sceneId': sid,
        'throughOrdinal': len(f['body']['scenes'][1]['actions']), 'highlightActionIds': []}], [sid])[0]
    spec = selection['replayAfterHandoff']; goal = excerpt['playback']['clips'][-1]
    origin = 500
    for event in goal['events']:
        event['ms'] = event['epochMs'] - origin
    zero = {'documentKey': excerpt['continuity']['documentKeys'][0], 'state': 'play', 'level': 0,
            'auto': False, 'autoLoop': False, 'paused': False, 'progress': 0, 'score': 0,
            'failures': 0, 'stars': [], 'cueId': spec['cueId'], 'cueStatus': 'ready',
            'cueBasis': 'last-observed-game-cue', 'timeOriginMs': origin}
    before = {**zero, 'epochMs': goal['endedEpochMs'] + 100}
    click = before['epochMs'] + 30; start, end = click + 20, click + 520
    events = [{'type': 'playing', 'ms': start-origin, 'time': 0, 'duration': .5, 'rate': 1,
               'muted': False, 'trusted': True}, {'type': 'ended', 'ms': end-origin, 'time': .5,
               'duration': .5, 'rate': 1, 'muted': False, 'trusted': True}]
    clip = {**deepcopy(goal), 'timeOriginMs': origin, 'startedEpochMs': start,
            'endedEpochMs': end, 'events': events}
    record = report['originalRecordings'][-1]; src = 'http://127.0.0.1' + record['servedAudioPath']
    audio = [{'kind': 'audio', 'fromChild': True, 'documentKey': zero['documentKey'],
              'timeOriginMs': origin, 'epochMs': epoch, 'clipId': 'replay-clip',
              'src': src, 'mappedSource': src, 'initialTime': 0, 'interrupted': False,
              'event': events[i], 'events': events[:i+1]} for i, epoch in enumerate([start, end])]
    box = {'left': 10, 'top': 10, 'width': 48, 'height': 48}
    points = [{'x': x, 'y': y} for x, y in ((34,34),(22,22),(46,22),(22,46),(46,46),
                                          (11,34),(57,34),(34,11),(34,57))]
    excerpt['replayAfterHandoff'] = {'schemaVersion': 'mira.courseware.current-task-replay.v1',
        'passed': True, 'sceneId': sid, 'source': spec, 'goalEndedEpochMs': goal['endedEpochMs'],
        'before': before, 'after': {**zero, 'epochMs': end+20},
        'control': {'name': '重听老师', 'unique': True, 'enabled': True, 'point': {'x': 34, 'y': 34},
                    'geometry': {'bounds': box, 'visible': box, 'samplePointsHit': True,
                                 'samplePoints': points}},
        'inputTrace': [{'fromChild': True, 'documentKey': zero['documentKey'], 'epochMs': click-20+i*10,
                       'event': {'type': kind, 'ms': click-20+i*10-origin, 'trusted': True,
                                 'pointerType': 'touch', 'label': '重听老师'}}
                      for i, kind in enumerate(['pointerdown', 'pointerup', 'click'])],
        'audioRows': audio, 'clip': clip, 'cueTrace': [
            {'fromChild': True, 'documentKey': zero['documentKey'], 'cueId': spec['cueId'],
             'status': status, 'epochMs': epoch, 'state': {**zero, 'epochMs': epoch}}
            for status, epoch in [('playing', start+1), ('ready', end+1)]],
        'stateTrace': [], 'invalidations': []}
    for row in excerpt['interaction']['trustedInputs']:
        for name in ('before', 'after'):
            row[name]['epochMs'] += 2000
    for cap in excerpt['captures']:
        if cap['phase'].startswith('player-'):
            cap['captureWindow'] = {k: v+2000 for k, v in cap['captureWindow'].items()}
    return excerpt['replayAfterHandoff']


class PublicReplayTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(dir=os.environ['MIRA_TASK_TMPDIR'])
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name).resolve()
        self.f = synthetic_fixture(self.root, game_only=True)

    def bundle(self):
        f = self.f; f['receipt_path'].write_text(json.dumps(f['report']))
        with patch.object(reader, 'PRODUCER_ENTRYPOINTS', f['entries']):
            return reader.build_bundle(body_path=f['body_path'], draft_path=f['work']/'draft.json',
                notes_path=f['notes_path'], source=f['source'], receipt=f['receipt_path'],
                selections=[{'kind': 'speech', 'id': 'play-8', 'sceneId': f['source_scene'],
                             'captureIds': ['handoff']}], out=self.root/'bundle')

    def test_default_selection_has_no_new_keys_and_flag_scope_is_strict(self):
        body = self.f['body']; selected = [{'sceneId': self.f['source_scene'],
                                          'throughOrdinal': 8, 'highlightActionIds': []}]
        self.assertIs(producer.select_replays(body, selected, None), selected)
        self.assertIs(producer.select_replays(body, selected, []), selected)
        for args in [['scene-other'], [self.f['source_scene']]*2]:
            with self.assertRaises(ValueError): producer.select_replays(body, selected, args)
        with self.assertRaises(ValueError):
            producer.select_replays(body, [{**selected[0], 'throughOrdinal': 7}], [self.f['source_scene']])

    def test_current_goal_replay_is_in_model_material_and_moves_without_origin(self):
        add_replay(self.f); bundle = self.bundle()
        fact = bundle.manifest['modelCaptures']['handoff']['currentTaskReplay']
        self.assertTrue(fact['observed']); self.assertEqual(fact['activationCount'], 1)
        self.assertIn('original time', fact['pictureTiming'])
        body, notes = deepcopy(self.f['body']), json.loads(self.f['notes_path'].read_bytes())
        moved = self.root/'moved'; bundle.root.rename(moved)
        for name in ('source', 'work'):
            shutil.rmtree(self.f[name])
        self.f['receipt_path'].unlink()
        original_read = Path.read_bytes
        def local_read(path):
            if not path.is_relative_to(moved):
                raise AssertionError('Portable replay read origin: ' + str(path))
            return original_read(path)
        with patch.object(Path, 'read_bytes', local_read), patch(
                'courseware.tools.verify.default_runner', side_effect=AssertionError('RPC forbidden')):
            loaded = reader.load_bundle(moved, body, notes)
        self.assertEqual(loaded.manifest, bundle.manifest)

    def test_wrong_source_cue_doc_clock_input_pcm_goal_or_progress_is_rejected(self):
        original = deepcopy(self.f['report']); add_replay(self.f); positive = deepcopy(self.f['report'])
        changes = [lambda r: r['source'].update(cueId='wrong'),
                   lambda r: r['after'].update(documentKey='other'),
                   lambda r: r['after'].update(progress=1),
                   lambda r: r['before'].update(timeOriginMs=501),
                   lambda r: r['inputTrace'][0]['event'].update(trusted=False),
                   lambda r: r['control']['geometry']['visible'].update(width=43),
                   lambda r: r['control']['geometry'].update(samplePoints=[{'x':34,'y':34}]*9),
                   lambda r: r['clip'].update(sha256='0'*64),
                   lambda r: r['audioRows'][1].update(documentKey='other'),
                   lambda r: r['audioRows'][0].update(actionId='wrong'),
                   lambda r: r['audioRows'][0].update(sceneId='wrong'),
                   lambda r: r['audioRows'][0].update(epochMs=r['audioRows'][0]['epochMs']+1),
                   lambda r: r['audioRows'][0].update(fromChild=False),
                   lambda r: r['cueTrace'][0]['state'].update(progress=1),
                   lambda r: r['cueTrace'][0].update(sceneId='wrong'),
                   lambda r: r['inputTrace'][0].update(sceneId='wrong'),
                   lambda r: r['cueTrace'][0].update(actionId=None),
                   lambda r: r['inputTrace'][0].update(message={'actionId': ''}),
                   lambda r: r['audioRows'].pop(),
                   lambda r: r.update(goalEndedEpochMs=r['before']['epochMs']+1),
                   lambda r: r['invalidations'].append({'reason': 'hidden'}),
                   lambda r: r['stateTrace'].append({'kind': 'native-message'})]
        for change in changes:
            self.f['report'] = deepcopy(positive)
            change(self.f['report']['excerpts'][0]['replayAfterHandoff'])
            with self.assertRaises((ValueError, KeyError, TypeError)):
                self.bundle()
        self.f['report'] = original
        bundle = self.bundle()
        self.assertNotIn('currentTaskReplay', bundle.manifest['modelCaptures']['handoff'])
