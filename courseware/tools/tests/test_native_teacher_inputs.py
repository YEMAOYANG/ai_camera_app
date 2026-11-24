from copy import deepcopy
import unittest

from courseware.tools import prevoice_native_preview as preview
from courseware.tools import verify_runtime_supplement as runtime


class NativeTeacherInputAdmissionTests(unittest.TestCase):
    def fixture(self):
        actions = [
            {'id': 'prepare', 'type': 'widget_setState', 'state': {'demo': True, 'level': 1, 'pause': True}},
            {'id': 'run', 'type': 'widget_setState', 'state': {'pause': False}, 'waitForDemoResult': True},
            {'id': 'handoff', 'type': 'widget_setState', 'state': {'demo': False, 'level': 1, 'pause': False}}]
        scene = {'id': 'game', 'type': 'interactive', 'content': {'html': 'source'}, 'actions': actions}
        pointer = {'trusted': True, 'holdMs': 100, 'settleMs': 0, 'input': 'left',
                   'down': {'type': 'pointerdown', 'trusted': True, 'pointerType': 'touch', 'ms': 1},
                   'up': {'type': 'pointerup', 'trusted': True, 'pointerType': 'touch', 'ms': 101}}
        def capture(phase, auto=False, traces=()):
            return {'phase': phase, 'profile': {'passed': True}, 'renderChain': True, 'ok': True,
                    'state': {'status': {'auto': auto, 'misses': 0, 'stars': [],
                                        'state': 'between' if phase == 'first-result' else 'play'},
                              'failures': 0, 'failureSource': 'K.game.status().misses'},
                    'trustedInputs': list(traces)}
        recipe = {'schemaVersion': preview.INTERACTION_SCHEMA, 'scenes': [{'sceneId': 'game',
            'steps': [{'input': 'left', 'holdMs': 100, 'settleMs': 0}], 'captures': [
                {'afterStep': 0, 'phase': 'player-initial'}, {'afterStep': 1, 'phase': 'player-result'}]}]}
        report = {'schemaVersion': runtime.TEACHER_INPUT_SCHEMA, 'mode': 'silent/prevoice-image-only',
            'ok': True, 'sourceUnchanged': True, 'formalGatesEvaluated': False, 'formalVoicedG6': False,
            'actualStudentAcceptance': False, 'realDatabaseWrites': 0, 'paidRequestsSent': 0, 'errors': [],
            'network': {'paidRequestsSent': 0, 'paidAttemptsBlocked': 0, 'unexpectedRequestsBlocked': 0},
            'runtimeFingerprint': {'buildId': 'actual-build', 'healthSha256': 'a' * 64},
            'interactionPlan': recipe, 'interactionPlanUnchanged': True,
            'interactionPlanBinding': {'canonicalSha256': preview.digest(preview.canonical(recipe))},
            'observations': [{'sceneId': 'game', 'type': 'game', 'ok': True, 'execution': 'trusted-operator',
                'setup': {'publicStart': True, 'publicReset': False, 'worldInjection': False,
                          'authoredHandoff': preview.authored_handoff(scene)},
                'setupInput': pointer,
                'teacherImages': {'authored': preview.authored_demo_sequence(scene),
                                  'initial': capture('initial', True), 'firstResult': capture('first-result', True)},
                'captures': [capture('player-initial'), capture('player-result', traces=[pointer])]}]}
        return report, {'scenes': [scene]}

    def test_teacher_and_player_keep_distinct_execution_labels_and_original_commands(self):
        report, draft = self.fixture()
        captures = runtime._collector(report)
        runtime._setup_bindings(report, draft)
        self.assertEqual(captures['game', 'initial'][1], 'autopilot')
        self.assertEqual(captures['game', 'player-result'][1], 'trusted-operator')
        changed = deepcopy(report)
        changed['observations'][0]['teacherImages']['authored']['run']['state']['score'] = 100
        with self.assertRaisesRegex(ValueError, 'teacher_images_source_changed'):
            runtime._setup_bindings(changed, draft)

    def test_relabelling_an_old_schema_or_player_frame_as_teacher_is_rejected(self):
        report, _ = self.fixture()
        for schema in (runtime.ACTION_SCHEMA, runtime.IMAGE_SCHEMA):
            changed = deepcopy(report); changed['schemaVersion'] = schema
            with self.assertRaises(ValueError):
                runtime._collector(changed)
        report['observations'][0]['teacherImages']['initial']['state']['status']['auto'] = False
        with self.assertRaisesRegex(ValueError, 'teacher_image_state_changed'):
            runtime._collector(report)


if __name__ == '__main__':
    unittest.main()
