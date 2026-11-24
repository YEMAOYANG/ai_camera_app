"""Synthetic PNGs exercise provenance only; no browser or semantic acceptance."""
from copy import deepcopy
import json
import shutil
import unittest

from courseware.tools import verify, verify_runtime_supplement as runtime
from courseware.tools.tests.test_prevoice_demo_handoff_sequence import DemoHandoffSequenceTests


class NoInputPictureTests(unittest.TestCase):
    def setUp(self):
        self.f = DemoHandoffSequenceTests(methodName='runTest')
        self.f.setUp()
        self.addCleanup(self.f.doCleanups)
        self.report = deepcopy(self.f.report)
        row = self.report['observations'][0]
        start = self.f.capture('no-input-start', 115, False, 0)
        start['sequenceFrame']['execution'] = 'passive-observation'
        row['captures'][0] = self.f.capture('player-initial', 1340, False, 0)
        # Original trusted recipe remains intact, after the complete passive window.
        traces = [self.f.trace('action', 1400), self.f.trace('left', 1430), self.f.trace('action', 1440)]
        row['captures'][1] = self.f.capture('player-result', 1410, False, 1, traces[:1])
        row['captures'][2] = self.f.capture('after-two-errors', 1450, False, 1, traces, misses=2)
        public = lambda ms: {k: v for k, v in self.f.state(ms, False, 0).items()
                             if k not in ('worldJson', 'worldSha256', 'errors', 'log')}
        events = ['keydown', 'keyup', 'pointerdown', 'pointerup', 'pointermove', 'pointercancel',
                  'mousedown', 'mouseup', 'click', 'touchstart', 'touchmove', 'touchend', 'wheel']
        surfaces = []
        for name in ('student-shell', 'native', 'game'):
            sample = {'token': name, 'documentToken': name, 'timeOrigin': 1000000,
                      'observedEventTypes': events, 'events': [], 'invalidations': [], 'visibilityObserved': True}
            a, b = {**deepcopy(sample), 'epochMs': 1000110}, {**deepcopy(sample), 'epochMs': 1001360}
            if name == 'game':
                b['gameSamples'] = [{**public(ms), 'worldIdentityStable': True} for ms in (110, 120, 500, 1355)]
            surfaces.append({'surface': name, 'before': a, 'after': b})
        row['noInputObservation'] = {'schemaVersion': 'mira.courseware.prevoice-no-input-observation.v2',
            'sceneId': self.f.scene['id'], 'execution': 'passive-observation', 'requestedMs': 1200,
            'before': public(112), 'after': public(1355), 'startEpochMs': 1000112, 'endEpochMs': 1001355,
            'elapsedMs': 1243, 'surfaces': surfaces, 'actualStudentAcceptance': False, 'passed': True,
            'startCapture': start, 'endCapturePhase': 'player-initial',
            'endCaptureSha256': row['captures'][0]['screenshot']['sha256']}
        self.row = row

    def test_model_request_and_portable_restore_really_contain_both_passive_pngs_and_result(self):
        sid = self.f.scene['id']
        speech = next(a['id'] for a in self.f.scene['actions'] if a['type'] == 'speech')
        selections = [{'kind': 'speech', 'id': speech, 'sceneId': sid,
                       'phases': ['no-input-start', 'player-initial', 'player-result']}]
        self.f.f['receipt_path'].write_bytes(runtime.canonical(self.report))
        bundle = runtime.build_bundle(body_path=self.f.f['work'] / 'draft.json',
            draft_path=self.f.f['work'] / 'draft.json', notes_path=self.f.f['notes_path'],
            source=self.f.f['source'], receipt=self.f.f['receipt_path'], selections=selections,
            out=self.f.owner.root / 'passive-bundle')
        installed = runtime.install(bundle, self.f.owner.root / 'restored-passive')
        shutil.rmtree(self.f.f['origin'])
        loaded = runtime.load_bundle(installed.root, self.f.body, self.f.f['notes'])
        requests = verify.build_requests(self.f.body, self.f.f['notes'], media=installed.root.parent / 'media',
            teaching=True, speech_context_version=3, check_files=False, runtime_supplement=loaded)
        item = next(i for r in requests for i in r['items'] if i['id'] == speech)
        captures = item['runtimeSupplement']['captures']
        self.assertEqual([c['phase'] for c in captures], selections[0]['phases'])
        for capture in captures[:2]:
            interval = capture['passiveNoInputInterval']
            self.assertEqual(interval['observedInputEvents'], 0)
            self.assertEqual(interval['start']['screenshotSha256'], captures[0]['screenshotSha256'])
            self.assertEqual(interval['end']['screenshotSha256'], captures[1]['screenshotSha256'])
        self.assertEqual(captures[2]['trustedInputs'][0]['input'], 'action')
        self.assertEqual(len([p for p in item['pictures'] if 'runtimeSha256' in p]), 3)
        request = next(r for r in requests if any(i['id'] == speech for i in r['items']))
        self.assertIn('passiveNoInputInterval', request['prompt'])
        self.assertIn('no-input-start', request['prompt'])

    def test_missing_begin_reset_hide_input_cross_document_clock_and_fake_trace_fail(self):
        def change(path, value):
            def apply(row):
                target = row
                for key in path[:-1]: target = target[key]
                target[path[-1]] = value
            return apply
        changes = [
            change(['startCapture'], {}), change(['passed'], False),
            change(['startCapture', 'sequenceFrame', 'sceneId'], 'other'),
            change(['startCapture', 'sequenceFrame', 'startEpochMs'], 1000001),
            change(['startCapture', 'sequenceFrame', 'endEpochMs'], 1000200),
            change(['startCapture', 'sequenceFrame', 'frameIdentity'], {'documentToken': 'other', 'timeOrigin': 1000000}),
            change(['endCaptureSha256'], '0' * 64), change(['startCapture', 'trustedInputs'], [{'trusted': True}]),
            change(['surfaces', 0, 'after', 'events'], [{'type': 'pointerdown', 'trusted': False}]),
            change(['surfaces', 1, 'after', 'invalidations'], [{'type': 'pagehide'}]),
            change(['surfaces', 1, 'after', 'visibilityObserved'], False),
            change(['surfaces', 2, 'after', 'documentToken'], 'other'),
            change(['surfaces', 2, 'after', 'gameSamples', 1, 'worldIdentityStable'], False),
            change(['surfaces', 2, 'after', 'gameSamples', 1, 'progress'], 1),
            change(['surfaces', 2, 'after', 'gameSamples', 2, 'epochMs'], 1000001),
            change(['surfaces', 2, 'after', 'gameSamples'], []),
            change(['surfaces', 0, 'after', 'observedEventTypes'], []),
            change(['after', 'frameIdentity'], {'documentToken': 'wrong', 'timeOrigin': 1}),
            change(['elapsedMs'], 1200)]
        for apply in changes:
            report = deepcopy(self.report); apply(report['observations'][0]['noInputObservation'])
            with self.subTest(change=apply), self.assertRaises((ValueError, KeyError)):
                self.f.admit(report)
        report = deepcopy(self.report)
        report['observations'][0]['noInputObservation']['after']['epochMs'] = 1001405
        passive = report['observations'][0]['noInputObservation']
        passive.update(endEpochMs=1001405, elapsedMs=1293)
        for surface in passive['surfaces']:
            surface['after']['epochMs'] = 1001406
        passive['surfaces'][2]['after']['gameSamples'][-1]['epochMs'] = 1001405
        with self.assertRaisesRegex(ValueError, 'no_input_later_trace_overlaps'):
            self.f.admit(report)

    def test_pair_is_required_but_old_diagnostic_does_not_change_old_model_material(self):
        captures = self.f.admit(self.report)
        for phases in (['no-input-start'], ['player-initial', 'player-result']):
            with self.assertRaisesRegex(ValueError, 'no_input_pair_not_selected'):
                runtime._require_no_input_pairs([{'sceneId': self.f.scene['id'], 'phases': phases}], captures)
        old = deepcopy(self.f.report)
        before = self.f.admit(old)
        old['observations'][0]['noInputObservation'] = {'schemaVersion':
            'mira.courseware.prevoice-no-input-observation.v1', 'passed': True}
        self.assertEqual(before, self.f.admit(old))

    def test_source_opt_in_is_explicit_and_requires_the_existing_bounded_wait(self):
        from courseware.tools.tests.test_prevoice_native_preview import SilentSourceProjectionTests
        fixture = SilentSourceProjectionTests(methodName='runTest')
        fixture.setUp(); self.addCleanup(fixture.doCleanups)
        original, _ = fixture.prepare()
        self.assertNotIn('captureNoInputStart', original)
        with self.assertRaisesRegex(ValueError, 'explicit bounded'):
            fixture.prepare(capture_no_input_start=True)


if __name__ == '__main__':
    unittest.main()
