from copy import deepcopy
import unittest
from courseware.tools.prevoice_native_preview import validate_interaction_plan, INTERACTION_SCHEMA


class BeforeActionEvidenceTests(unittest.TestCase):
    def test_before_action_must_immediately_precede_a_bounded_public_action(self):
        body = {'scenes': [{'id': 'game', 'type': 'interactive'}]}
        plan = {'schemaVersion': INTERACTION_SCHEMA, 'scenes': [{'sceneId': 'game',
            'steps': [{'input': 'left', 'holdMs': 100, 'settleMs': 100},
                      {'input': 'action', 'holdMs': 90, 'settleMs': 200}],
            'captures': [{'afterStep': 0, 'phase': 'player-initial'},
                         {'afterStep': 1, 'phase': 'player-result'},
                         {'afterStep': 1, 'phase': 'before-action'},
                         {'afterStep': 2, 'phase': 'after-two-errors'}]}]}
        self.assertEqual(validate_interaction_plan(plan, body, ['game']), plan)
        for changed in ('left', 'up', 'right'):
            other = deepcopy(plan); other['scenes'][0]['steps'][1]['input'] = changed
            with self.assertRaises(ValueError):
                validate_interaction_plan(other, body, ['game'])
        other = deepcopy(plan); other['scenes'][0]['captures'][2]['afterStep'] = 2
        with self.assertRaises(ValueError):
            validate_interaction_plan(other, body, ['game'])


if __name__ == '__main__':
    unittest.main()
