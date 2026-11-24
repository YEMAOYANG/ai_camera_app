"""Synthetic pixels test provenance admission; they are not browser evidence."""
from copy import deepcopy
import json
from pathlib import Path
import shutil
import unittest

from PIL import Image

from courseware.tools import build, prevoice_native_preview as preview
from courseware.tools import verify, verify_runtime_supplement as runtime
from courseware.tools.tests import test_verify_runtime_supplement_review as fixtures


class DemoHandoffSequenceTests(unittest.TestCase):
    def setUp(self):
        self.owner = fixtures.RuntimeArtifactBoundaryReviewTests(methodName='runTest')
        self.owner.setUp()
        self.addCleanup(self.owner.doCleanups)
        self.f = self.owner.fixture('sequence')
        path = self.f['source'] / 'lesson.json'
        lesson = json.loads(path.read_bytes())
        lesson['scenes'][1]['script'] = [
            {'setState': {'demo': True, 'level': 1, 'pause': True}}, {'say': '看当前图。'},
            {'setState': {'pause': False}, 'waitForDemoResult': True}, {'say': '看第一步的记录。'},
            {'setState': {'demo': False, 'level': 1}}, {'say': '从空记录开始。'}]
        path.write_text(json.dumps(lesson, ensure_ascii=False))
        self.f['draft'] = build.prepare(self.f['source'], self.f['work'], stage_id='fixture-source', now_ms=123)
        self.body = self.f['draft']['body']
        self.scene = next(s for s in self.body['scenes'] if s['id'] == 'scene-play')
        self.authored = preview.authored_demo_sequence(self.scene)
        self.identity = {'documentToken': '12345678-1234-1234-1234-123456789abc', 'timeOrigin': 1000000}
        self.plan = {'schemaVersion': preview.INTERACTION_SCHEMA, 'scenes': [{
            'sceneId': self.scene['id'], 'steps': [
                {'input': 'action', 'holdMs': 90, 'settleMs': 0},
                {'input': 'left', 'holdMs': 90, 'settleMs': 0},
                {'input': 'action', 'holdMs': 90, 'settleMs': 0}],
            'captures': [{'afterStep': 0, 'phase': 'player-initial'},
                         {'afterStep': 1, 'phase': 'player-result'},
                         {'afterStep': 3, 'phase': 'after-two-errors'}]}]}
        self.plan_path = self.f['receipt_path'].parent / 'plan.json'
        self.plan_path.write_bytes(runtime.canonical(self.plan))
        self.report = self.make_report()

    def state(self, ms, auto, progress, *, paused=False, between=False, misses=0):
        world = json.dumps({'items': [] if progress == 0 else [{'view': 'top'}]}, separators=(',', ':'))
        return {'frameIdentity': self.identity, 'gameIdentityStable': True, 'epochMs': 1000000 + ms,
                'status': {'auto': auto, 'level': 1, 'state': 'between' if between else 'play', 'misses': misses},
                'paused': paused, 'progress': progress, 'score': 0, 'worldJson': world,
                'worldSha256': runtime.digest(world.encode()), 'errors': [], 'log': ['demo:action:1'] if between else []}

    def window(self, start, end, **labels):
        return {'sceneId': self.scene['id'], 'sourceContentSha256': self.authored['sourceContentSha256'],
                'frameIdentity': self.identity, 'gameIdentityStable': True,
                'startEpochMs': 1000000 + start, 'endEpochMs': 1000000 + end, **labels}

    def trace(self, input_name, ms):
        return {'input': input_name, 'trusted': True, 'holdMs': 90, 'settleMs': 0,
                'down': {'type': 'pointerdown', 'trusted': True, 'pointerType': 'touch', 'ms': ms + 1},
                'up': {'type': 'pointerup', 'trusted': True, 'pointerType': 'touch', 'ms': ms + 2},
                'sequenceWindow': self.window(ms, ms + 5)}

    def capture(self, phase, ms, auto, progress, trace=(), misses=0):
        path = self.f['receipt_path'].parent / (self.scene['id'] + '-' + phase + '.png')
        Image.new('RGB', (640, 360), (30 + progress * 80, 100, 150)).save(path)
        state = self.state(ms + 5, auto, progress, between=phase == 'first-result', misses=misses)
        state.update(failures=misses, failureSource='K.game.status().misses')
        return {'phase': phase, 'screenshot': {'path': str(path), 'sha256': runtime.digest(path.read_bytes())},
                'profile': {'passed': True, 'outerViewport': [640, 360]}, 'renderChain': True, 'ok': True,
                'state': state, 'controls': [], 'trustedInputs': list(trace),
                'sequenceFrame': self.window(ms, ms + 10, phase=phase,
                    execution='autopilot' if auto else 'trusted-operator')}

    def make_report(self):
        report = deepcopy(self.f['receipt'])
        report['schemaVersion'] = runtime.SEQUENCE_SCHEMA
        snapshot = preview.source_snapshot(self.f['source'], self.f['work'])
        report['sourceBinding']['files'] = snapshot
        report['sourceBinding']['snapshotSha256'] = runtime.digest(runtime.canonical(snapshot))
        report['sourceBinding']['draft'] = preview.file_ref(self.f['work'] / 'draft.json')
        report.update(interactionPlan=self.plan, interactionPlanUnchanged=True,
            interactionPlanBinding={'canonicalSha256': runtime.digest(runtime.canonical(self.plan)),
                                    'sourceFile': preview.file_ref(self.plan_path)},
            runtimeFingerprint={'buildId': 'synthetic-test-build', 'healthSha256': '1' * 64})
        commands = [
            {'kind': 'prepare', 'source': self.authored['prepare'],
             'before': self.state(20, False, 0), 'after': self.state(21, True, 0, paused=True)},
            {'kind': 'run', 'source': self.authored['run'],
             'before': self.state(50, True, 0, paused=True), 'after': self.state(51, True, 0)},
            {'kind': 'handoff', 'source': self.authored['handoff'],
             'before': self.state(100, True, 1, between=True), 'after': self.state(101, False, 0)}]
        traces = [self.trace('action', 200), self.trace('left', 230), self.trace('action', 240)]
        setup_input = self.trace('action', 10)
        report['observations'] = [{'sceneId': self.scene['id'], 'type': 'game', 'execution': 'trusted-operator',
            'ok': True, 'setup': {'publicStart': True, 'publicReset': False, 'worldInjection': False,
                                 'authoredHandoff': preview.authored_handoff(self.scene)},
            'setupInput': setup_input,
            'demoBeforeHandoff': {'schemaVersion': runtime.SEQUENCE_CONTRACT, 'authored': self.authored,
                'frameIdentity': self.identity, 'commands': commands,
                'prepareRendered': {**self.state(25, True, 0, paused=True), 'observedAnimationFrames': 2},
                'firstResultRendered': {**self.state(60, True, 1, between=True), 'observedAnimationFrames': 2},
                'handoffRendered': {**self.state(110, False, 0), 'observedAnimationFrames': 2},
                'initial': self.capture('initial', 30, True, 0),
                'firstResult': self.capture('first-result', 70, True, 1)},
            'captures': [self.capture('player-initial', 130, False, 0),
                         self.capture('player-result', 210, False, 1, traces[:1]),
                         self.capture('after-two-errors', 250, False, 1, traces, misses=2)]}]
        return report

    def admit(self, report):
        captures = runtime._collector(report)
        runtime._setup_bindings(report, self.f['draft'])
        return captures

    def test_original_demo_handoff_and_trusted_inputs_have_separate_bound_phases(self):
        captures = self.admit(self.report)
        self.assertEqual(len(captures), 5)
        self.assertEqual(captures[(self.scene['id'], 'first-result')][1], 'autopilot')
        self.assertEqual(captures[(self.scene['id'], 'player-initial')][1], 'trusted-operator')
        cap, execution = captures[(self.scene['id'], 'player-initial')]
        summary = runtime._summary(self.scene['id'], 'player-initial', cap, execution)
        self.assertTrue(summary['sameFrameAuthoredSequence']['actualWorldMatchesInitial'])
        self.assertEqual(summary['sameFrameAuthoredSequence']['observedTeacherResultProgress'], 1)
        self.assertEqual(summary['sameFrameAuthoredSequence']['observedHandoffProgress'], 0)

    def test_wrong_source_order_document_reset_and_phase_labels_fail(self):
        def fake_world(report):
            state = report['observations'][0]['demoBeforeHandoff']['commands'][2]['after']
            state['worldJson'] = '{"items":[{"view":"top"}]}'
            state['worldSha256'] = runtime.digest(state['worldJson'].encode())
        def forged_source(report):
            seq = report['observations'][0]['demoBeforeHandoff']
            seq['authored']['run']['actionSha256'] = '0' * 64
            seq['commands'][1]['source'] = deepcopy(seq['authored']['run'])
        changes = [fake_world, forged_source,
            lambda r: r['observations'][0]['demoBeforeHandoff']['authored'].update(sceneId='other'),
            lambda r: r['observations'][0]['demoBeforeHandoff']['commands'].reverse(),
            lambda r: r['observations'][0]['demoBeforeHandoff']['commands'][2]['after'].update(gameIdentityStable=False),
            lambda r: r['observations'][0]['demoBeforeHandoff']['firstResult'].update(phase='player-result'),
            lambda r: r['observations'][0]['demoBeforeHandoff']['firstResult']['sequenceFrame'].update(execution='trusted-operator'),
            lambda r: r['observations'][0]['demoBeforeHandoff']['handoffRendered'].update(observedAnimationFrames=0),
            lambda r: r['observations'][0]['captures'][1]['trustedInputs'][0]['sequenceWindow'].update(startEpochMs=1000110),
            lambda r: r['observations'][0]['captures'][0]['sequenceFrame'].update(startEpochMs=1000001),
            lambda r: r.update(schemaVersion=runtime.ACTION_SCHEMA)]
        for change in changes:
            report = deepcopy(self.report); change(report)
            with self.subTest(change=change), self.assertRaises((ValueError, KeyError)):
                self.admit(report)

    def test_source_sequence_rejects_world_edits_missing_wait_and_reordered_handoff(self):
        for edit in ('world', 'wait', 'order'):
            scene = deepcopy(self.scene)
            actions = [a for a in scene['actions'] if a['type'] == 'widget_setState']
            if edit == 'world': actions[0]['state']['score'] = 100
            elif edit == 'wait': actions[1].pop('waitForDemoResult')
            else: scene['actions'].reverse()
            with self.subTest(edit=edit), self.assertRaises(ValueError):
                preview.authored_demo_sequence(scene)

    def test_observer_cannot_skip_an_intervening_level_change_or_widget_call(self):
        for action in [
                {'id': 'intervening-level-two', 'type': 'widget_setState',
                 'state': {'demo': True, 'level': 2, 'pause': True}},
                {'id': 'intervening-call', 'type': 'widget_call', 'method': 'advance'},
                {'id': 'earlier-config', 'type': 'widget_setState', 'state': {'step': 2}}]:
            scene = deepcopy(self.scene)
            scene['actions'].insert(1 if action['id'] != 'earlier-config' else 0, action)
            with self.subTest(action=action), self.assertRaisesRegex(ValueError, 'skip other source mutations'):
                preview.authored_demo_sequence(scene)

    def test_flag_requires_plan_and_default_projection_has_no_new_fields(self):
        from courseware.tools.tests.test_prevoice_native_preview import SilentSourceProjectionTests
        f = SilentSourceProjectionTests(methodName='runTest');f.setUp();self.addCleanup(f.doCleanups)
        with self.assertRaisesRegex(ValueError, 'requires an interaction plan'):
            f.prepare(demo_before_handoff=True)
        payload, _ = f.prepare()
        self.assertNotIn('demoBeforeHandoff', payload)
        self.assertNotIn('demoSequence', payload['cases'][0])

    def test_sequence_bundle_restores_without_origin_paths_and_cannot_relabel_pixels(self):
        self.f['receipt_path'].write_bytes(runtime.canonical(self.report))
        selections = [{'kind': 'speech', 'id': next(a['id'] for a in self.scene['actions'] if a['type'] == 'speech'),
                       'sceneId': self.scene['id'], 'phases': ['first-result', 'player-initial', 'after-two-errors']}]
        bundle = runtime.build_bundle(body_path=self.f['work'] / 'draft.json', draft_path=self.f['work'] / 'draft.json',
            notes_path=self.f['notes_path'], source=self.f['source'], receipt=self.f['receipt_path'],
            selections=selections, out=self.owner.root / 'sequence-bundle')
        installed = runtime.install(bundle, self.owner.root / 'restored')
        shutil.rmtree(self.f['origin'])
        loaded = runtime.load_bundle(installed.root, self.body, self.f['notes'])
        requests = verify.build_requests(self.body, self.f['notes'], media=installed.root.parent.parent / 'media',
            teaching=True, speech_context_version=3, check_files=False, runtime_supplement=loaded)
        observed = [item for req in requests for item in req['items'] if item.get('id') == selections[0]['id']]
        self.assertEqual(len(observed), 1)
        self.assertEqual(len(loaded.manifest['captures']), 3)
        raw = runtime._read_ref(loaded.root, loaded.manifest['inputs']['receipt'])
        self.assertEqual(json.loads(raw), self.report)
        forged = deepcopy(loaded.manifest)
        first = next(row for row in forged['captures'] if row['phase'] == 'first-result')
        first['execution'] = 'trusted-operator'
        (loaded.root / runtime.MANIFEST).write_bytes(runtime.canonical(forged))
        with self.assertRaisesRegex(ValueError, 'capture_changed'):
            runtime.load_bundle(loaded.root, self.body, self.f['notes'])


if __name__ == '__main__':
    unittest.main()
