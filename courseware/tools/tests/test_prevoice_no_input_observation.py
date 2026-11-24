"""Bounded, opt-in passive observation; no browser/model or lesson mutation."""
from copy import deepcopy
import unittest

from courseware.tools.prevoice_native_preview import validate_no_input_observation, validate_interaction_plan, INTERACTION_SCHEMA


class NoInputObservationOptionTests(unittest.TestCase):
    def setUp(self):
        self.body = {'scenes': [{'id': 'scene-first', 'type': 'interactive'}, {'id': 'scene-second', 'type': 'interactive'}]}
        self.plan = {'schemaVersion': INTERACTION_SCHEMA, 'scenes': [
            {'sceneId': sid, 'steps': [{'input': 'action', 'holdMs': 90, 'settleMs': 330}],
             'captures': [{'afterStep': 0, 'phase': 'player-initial'}, {'afterStep': 1, 'phase': 'player-result'}]}
            for sid in ('scene-first', 'scene-second')]}

    def test_default_adds_no_option_and_does_not_change_the_existing_plan(self):
        before = deepcopy(self.plan)
        self.assertEqual(validate_no_input_observation(None, None, [], False), {})
        self.assertEqual(validate_no_input_observation({}, self.plan, list(self.body['scenes']), True), {})
        self.assertEqual(before, self.plan)

    def test_one_scene_wait_keeps_both_original_input_recipes_and_phases(self):
        before = deepcopy(self.plan)
        checked = validate_interaction_plan(self.plan, self.body, ['scene-first', 'scene-second'])
        self.assertEqual(validate_no_input_observation({'scene-first': 1200}, checked,
            ['scene-first', 'scene-second'], True), {'scene-first': 1200})
        self.assertEqual(before, self.plan)
        self.assertEqual(checked, before)

    def test_invalid_or_unbounded_wait_and_missing_original_sequence_are_rejected(self):
        for duration in (0, -1, 5001, 1.2, True, '1200'):
            with self.subTest(duration=duration), self.assertRaises(ValueError):
                validate_no_input_observation({'scene-first': duration}, self.plan, ['scene-first'], True)
        for requested, plan, scenes, demo in [({'scene-unknown': 1200}, self.plan, ['scene-first'], True),
                ({'scene-first': 1200}, None, ['scene-first'], True),
                ({'scene-first': 1200}, self.plan, ['scene-first'], False)]:
            with self.assertRaises(ValueError):
                validate_no_input_observation(requested, plan, scenes, demo)

    def test_wait_cannot_relabel_an_after_input_capture_as_player_initial(self):
        changed = deepcopy(self.plan)
        changed['scenes'][0]['captures'][0]['afterStep'] = 1
        with self.assertRaises(ValueError):
            validate_no_input_observation({'scene-first': 1200}, changed, ['scene-first'], True)

    def test_optional_raw_diagnostic_needs_no_admission_or_model_summary_change(self):
        from courseware.tools.tests.test_prevoice_demo_handoff_sequence import DemoHandoffSequenceTests
        from courseware.tools import verify_runtime_supplement as runtime
        fixture = DemoHandoffSequenceTests(methodName='runTest')
        fixture.setUp(); self.addCleanup(fixture.doCleanups)
        original = fixture.admit(fixture.report)
        changed = deepcopy(fixture.report)
        changed['observations'][0]['noInputObservation'] = {
            'schemaVersion': 'mira.courseware.prevoice-no-input-observation.v1',
            'requestedMs': 1200, 'execution': 'passive-observation', 'passed': True,
            'note': 'synthetic test only; raw diagnostic is not admitted as a new model assertion'}
        admitted = fixture.admit(changed)
        self.assertEqual(original, admitted)
        for key in admitted:
            before, execution = original[key]
            after, _ = admitted[key]
            self.assertEqual(runtime._summary(*key, before, execution), runtime._summary(*key, after, execution))


if __name__ == '__main__':
    unittest.main()
