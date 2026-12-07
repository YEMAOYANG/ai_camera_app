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

    def next_level_report(self):
        report = deepcopy(self.report)
        observation = report['observations'][0]
        traces = [self.trace('left', 200), self.trace('next-level', 230),
                  self.trace('action', 260), self.trace('next-level', 290)]
        for index, level in ((1, 2), (3, 3)):
            trace = traces[index]
            trace['events'] = [trace['down'], trace['up']]
            trace['before'] = {'status': {'level': level - 1, 'levels': 3, 'state': 'between',
                                          'auto': False, 'misses': 2}}
            trace['after'] = {'status': {'level': level, 'levels': 3, 'state': 'play',
                                         'auto': False, 'misses': 2, 'levelMisses': 0}, 'progress': 0}
            phase = f'level-{level}-initial'
            capture = self.capture(phase, 240 if level == 2 else 300, False, 0, traces[:index + 1], misses=2)
            capture['state']['status'].update(level=level, levelMisses=0)
            screenshot = Path(capture['screenshot']['path'])
            Image.new('RGB', (640, 360), (80, 100, level * 50)).save(screenshot)
            capture['screenshot']['sha256'] = runtime.digest(screenshot.read_bytes())
            if level == 2:
                observation['captures'] = [observation['captures'][0]]
            observation['captures'].append(capture)
        result = self.capture('player-result', 320, False, 1, traces, misses=2)
        result['state']['status'].update(level=3)
        observation['captures'].append(result)
        recipe = report['interactionPlan']['scenes'][0]
        recipe['steps'] = [{k: trace[k] for k in ('input', 'holdMs', 'settleMs')} for trace in traces]
        recipe['captures'] = [{'phase': c['phase'], 'afterStep': len(c['trustedInputs'])}
                              for c in observation['captures']]
        self.plan_path.write_bytes(runtime.canonical(report['interactionPlan']))
        report['interactionPlanBinding'] = {
            'canonicalSha256': runtime.digest(self.plan_path.read_bytes()),
            'sourceFile': preview.file_ref(self.plan_path),
        }
        return report

    def test_next_level_screens_restore_as_bound_trusted_evidence(self):
        report = self.next_level_report()
        self.f['receipt_path'].write_bytes(runtime.canonical(report))
        selections = [{'kind': 'speech', 'id': next(a['id'] for a in self.scene['actions'] if a['type'] == 'speech'),
                       'sceneId': self.scene['id'], 'phases': ['level-2-initial', 'level-3-initial', 'player-result']}]
        draft = self.f['work'] / 'draft.json'
        bundle = runtime.build_bundle(body_path=draft, draft_path=draft, notes_path=self.f['notes_path'],
            source=self.f['source'], receipt=self.f['receipt_path'], selections=selections,
            out=self.owner.root / 'next-level-bundle')
        loaded = runtime.load_bundle(bundle.root, self.body, self.f['notes'])
        for level in (2, 3):
            proof = loaded.manifest['modelCaptures'][f"{self.scene['id']}:level-{level}-initial"]
            self.assertEqual(proof['execution'], 'trusted-operator')
            self.assertEqual(proof['visibleCounters'], {'progress': 0, 'score': 0, 'failures': 2,
                                                        'level': level, 'levelMisses': 0})
            self.assertEqual(proof['trustedInputs'][-1]['input'], 'next-level')
        result = loaded.manifest['modelCaptures'][f"{self.scene['id']}:player-result"]
        self.assertEqual(result['visibleCounters']['level'], 3)

    def test_untrusted_or_relabelled_next_level_is_rejected(self):
        report = self.next_level_report()
        for kind in ('skips_level', 'old_screenshot', 'other_document', 'other_scene', 'old_schema',
                     'unreset_progress', 'unreset_level_misses', 'erased_global_misses', 'failed_report'):
            broken = deepcopy(report)
            initial, capture, *_ = broken['observations'][0]['captures']
            trace = capture['trustedInputs'][-1]
            if kind == 'skips_level':
                trace['after']['status']['level'] = 3
            elif kind == 'old_screenshot':
                capture['screenshot'] = initial['screenshot']
            elif kind == 'other_document':
                trace['sequenceWindow']['frameIdentity']['documentToken'] = 'a' * 36
            elif kind == 'other_scene':
                trace['sequenceWindow']['sceneId'] = 'different'
            elif kind == 'old_schema':
                broken['schemaVersion'] = runtime.TEACHER_INPUT_SCHEMA
            elif kind == 'unreset_progress':
                capture['state']['progress'] = 1
            elif kind == 'unreset_level_misses':
                capture['state']['status']['levelMisses'] = 2
            elif kind == 'erased_global_misses':
                trace['after']['status']['misses'] = 0
            else:
                broken['ok'] = False
            with self.subTest(kind=kind), self.assertRaises(ValueError):
                self.admit(broken)

    def test_fifth_frame_requires_completion_before_the_same_trusted_next(self):
        report = self.next_level_report()
        rows = report['observations'][0]['captures']
        trace = rows[1]['trustedInputs']
        completed = self.capture('level-complete', 215, False, 3, trace[:1], misses=2)
        completed['state'].update(status=deepcopy(trace[1]['before']['status']), world={'i': 3},
                                  levelCompletion={'template': 'platformHop', 'version': 1,
                                                   'routeLength': 3, 'routeIndex': 3})
        trace[1]['before']['progress'] = 3
        rows.insert(1, completed)
        plan = report['interactionPlan']
        plan['scenes'][0]['captures'].insert(1, {'phase': 'level-complete', 'afterStep': 1})
        self.assertEqual(preview.validate_interaction_plan(plan, self.body, [self.scene['id']]), plan)
        captured = runtime._collector(report)[(self.scene['id'], 'level-complete')][0]
        summary = runtime._summary(self.scene['id'], 'level-complete', captured, 'trusted-operator')
        self.assertEqual(summary['levelCompletion']['routeLength'], 3)
        self.assertEqual(summary['visibleCounters']['level'], 1)
        for edit in (
            lambda c, r: c['state']['levelCompletion'].update(routeIndex=2),
            lambda c, r: c['state'].update(progress=2),
            lambda c, r: c['state']['status'].update(state='play'),
            lambda c, r: r[2]['trustedInputs'][1]['before'].update(progress=2),
            lambda c, r: c.update(screenshot=r[0]['screenshot']),
        ):
            changed = deepcopy(report)
            altered = changed['observations'][0]['captures']
            edit(altered[1], altered)
            with self.assertRaises(ValueError):
                runtime._collector(changed)
        for bad_phase in ('after-two-errors', None):
            invalid = deepcopy(plan)
            captures = invalid['scenes'][0]['captures']
            if bad_phase:
                captures[1]['phase'] = bad_phase
            else:
                captures.append({'phase': 'after-two-errors', 'afterStep': 4})
            with self.assertRaises(ValueError):
                preview.validate_interaction_plan(invalid, self.body, [self.scene['id']])

    def test_stopped_board_requires_real_errors_passive_span_and_following_direction(self):
        report = deepcopy(self.report)
        observation = report['observations'][0]
        traces = [self.trace('left', 200), self.trace('left', 220), self.trace('up', 300)]
        start = self.capture('after-error-idle-start', 240, False, 0, traces[:2], misses=2)
        start['sequenceFrame']['execution'] = 'passive-observation'
        end = self.capture('after-two-errors', 270, False, 0, traces[:2], misses=2)
        result = self.capture('player-result', 315, False, 1, traces, misses=2)
        for row in (start, end):
            row['state']['world'] = {'moving': False}
        observation['captures'] = [observation['captures'][0], end, result]
        world = '{"moving":false,"round":0}'
        before, after = (self.state(ms, False, 0, misses=2) for ms in (235, 285))
        for row in (before, after):
            row.update(worldJson=world, worldSha256=runtime.digest(world.encode()))
        surfaces = []
        for name in ('student-shell', 'native', 'game'):
            same = {'token': name, 'documentToken': name, 'timeOrigin': 1000000,
                    'visibilityObserved': True, 'events': [], 'invalidations': []}
            surfaces.append({'surface': name, 'before': {**same, 'epochMs': 1000234},
                             'after': {**same, 'epochMs': 1000286}})
        observation['afterErrorIdle'] = {'schemaVersion': 'mira.courseware.prevoice-after-error-idle.v1',
            'durationMs': 15, 'before': before, 'after': after, 'startCapture': start,
            'endCaptureSha256': end['screenshot']['sha256'], 'samples': [1000251, 1000266], 'surfaces': surfaces}
        recipe = report['interactionPlan']['scenes'][0]
        recipe['afterErrorIdleMs'] = 15
        recipe['steps'] = [{k: t[k] for k in ('input', 'holdMs', 'settleMs')} for t in traces]
        recipe['captures'] = [{'phase': c['phase'], 'afterStep': len(c['trustedInputs'])}
                              for c in observation['captures']]
        preview.validate_interaction_plan(report['interactionPlan'], self.body, [self.scene['id']])
        captures = runtime._collector(report)
        passive, execution = captures[(self.scene['id'], 'after-error-idle-start')]
        self.assertEqual(execution, 'passive-observation')
        self.assertEqual(passive['_afterErrorIdleEvidence']['trustedResumeDirection'], 'up')
        for damage in (
            lambda o: o['afterErrorIdle']['samples'].pop(),
            lambda o: o['afterErrorIdle']['surfaces'][0]['after']['events'].append({'type': 'click'}),
            lambda o: o['afterErrorIdle']['after'].update(worldSha256='a' * 64),
            lambda o: o['captures'][-1]['state'].update(progress=0),
        ):
            bad = deepcopy(report)
            damage(bad['observations'][0])
            with self.assertRaises(ValueError):
                runtime._collector(bad)
        del report['interactionPlan']['scenes'][0]['afterErrorIdleMs']
        with self.assertRaises(ValueError):
            runtime._collector(report)

    def test_public_start_baseline_admission_requires_bound_full_world_and_real_start(self):
        report = deepcopy(self.report)
        mode = 'trusted-public-start'
        plan = report['interactionPlan']
        plan['scenes'][0]['handoffBaseline'] = mode
        self.plan_path.write_bytes(runtime.canonical(plan))
        report['interactionPlanBinding'] = {
            'canonicalSha256': runtime.digest(runtime.canonical(plan)),
            'sourceFile': preview.file_ref(self.plan_path),
        }
        observation = report['observations'][0]
        setup = observation['setupInput']
        setup.update(events=[setup['down'], setup['up']], before={'status': {'state': 'ready'}})
        sequence = observation['demoBeforeHandoff']
        world = '{"targets":[3,8,4],"velocity":0,"time":0,"used":[]}'
        initial = self.state(14, False, 0)
        initial.update(worldJson=world, worldSha256=runtime.digest(world.encode()))
        initial['status']['levelMisses'] = 0
        rendered = {**deepcopy(initial), 'epochMs': 1000018, 'observedAnimationFrames': 2}
        sequence['freshLearnerStart'] = {
            'mode': mode, 'click': {'trusted': True, 'ms': 13}, 'state': initial,
            'rendered': rendered, 'window': self.window(14, 18),
            'target': {'visible': {'width': 44, 'height': 44}, 'samplePointsHit': True},
            'playfield': {'visible': {'width': 240, 'height': 135}, 'samplePointsHit': True},
        }
        after = sequence['commands'][2]['after']
        after.update(worldJson=world, worldSha256=runtime.digest(world.encode()))
        after['status']['levelMisses'] = 0
        self.assertNotEqual(sequence['commands'][0]['after']['worldSha256'], after['worldSha256'])
        self.assertEqual(self.admit(report)[(self.scene['id'], 'player-initial')][0]
                         ['_sequenceEvidence']['comparisonBaseline'], mode)
        self.f['receipt_path'].write_bytes(runtime.canonical(report))
        draft = self.f['work'] / 'draft.json'
        selection = [{'kind': 'speech', 'id': next(a['id'] for a in self.scene['actions'] if a['type'] == 'speech'),
                      'sceneId': self.scene['id'], 'phases': ['player-initial']}]
        bundle = runtime.build_bundle(body_path=draft, draft_path=draft, notes_path=self.f['notes_path'],
            source=self.f['source'], receipt=self.f['receipt_path'], selections=selection,
            out=self.owner.root / 'fresh-learner-bundle')
        loaded = runtime.load_bundle(bundle.root, self.body, self.f['notes'])
        self.assertEqual(loaded.manifest['modelCaptures'][self.scene['id'] + ':player-initial']
                         ['sameFrameAuthoredSequence']['comparisonBaseline'], mode)
        for change in ('targets', 'velocity', 'time', 'click', 'epoch', 'source', 'action',
                       'missing', 'not_opted_in', 'other_document', 'too_small'):
            broken = deepcopy(report)
            seq = broken['observations'][0]['demoBeforeHandoff']
            fresh = seq['freshLearnerStart']
            if change in ('targets', 'velocity', 'time'):
                false_world = json.loads(world)
                false_world[change] = [8, 3, 4] if change == 'targets' else 1
                row = seq['commands'][2]['after']
                row['worldJson'] = runtime.canonical(false_world).decode()
                row['worldSha256'] = runtime.digest(row['worldJson'].encode())
            elif change == 'click':
                fresh['click']['trusted'] = False
            elif change == 'epoch':
                fresh['click']['ms'] = 9
            elif change == 'source':
                fresh['window']['sourceContentSha256'] = 'd' * 64
            elif change == 'action':
                seq['commands'][2]['source']['actionId'] = 'new-action'
            elif change == 'missing':
                del seq['freshLearnerStart']
            elif change == 'not_opted_in':
                del broken['interactionPlan']['scenes'][0]['handoffBaseline']
            elif change == 'other_document':
                fresh['state']['frameIdentity']['documentToken'] = 'd' * 36
            else:
                fresh['target']['visible']['width'] = 43.5
            with self.subTest(change=change), self.assertRaises(ValueError):
                self.admit(broken)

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
