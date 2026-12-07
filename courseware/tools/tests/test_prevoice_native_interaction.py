from copy import deepcopy
import unittest

from courseware.tools import prevoice_native_preview as preview
from courseware.tools.tests import test_prevoice_native_preview as projection_fixture


class InteractionRecipeTests(unittest.TestCase):
    def setUp(self):
        self.body = {'scenes': [{'id': 'game', 'type': 'interactive', 'actions': [
            {'id': 'handoff', 'type': 'widget_setState',
             'state': {'demo': False, 'level': 1, 'pause': False}}]},
            {'id': 'quiz', 'type': 'quiz'}, {'id': 'slide', 'type': 'slide'}]}
        self.plan = {'schemaVersion': preview.INTERACTION_SCHEMA, 'scenes': [{
            'sceneId': 'game', 'steps': [{'input': 'left', 'holdMs': 90, 'settleMs': 330}],
            'captures': [{'afterStep': 0, 'phase': 'player-initial'},
                         {'afterStep': 1, 'phase': 'player-result'}]}]}

    def test_recipe_is_data_only_and_handoff_is_bound_to_the_original_action(self):
        result = preview.validate_interaction_plan(self.plan, self.body, ['game'])
        self.assertEqual(result, self.plan)
        self.assertIsNot(result, self.plan)
        handoff = preview.authored_handoff(self.body['scenes'][0])
        self.assertEqual(handoff['actionId'], 'handoff')
        self.assertEqual(handoff['state'], self.body['scenes'][0]['actions'][0]['state'])
        self.assertEqual(handoff['stateSha256'], preview.digest(preview.canonical(handoff['state'])))

    def test_wrong_scene_quiz_world_injection_and_unbounded_timing_are_rejected(self):
        changes = [
            lambda p: p['scenes'][0].update(sceneId='quiz'),
            lambda p: p['scenes'][0].update(world={'score': 100}),
            lambda p: p['scenes'][0]['steps'][0].update(input='set-score'),
            lambda p: p['scenes'][0]['steps'][0].update(holdMs=True),
            lambda p: p['scenes'][0]['steps'][0].update(settleMs=10001),
            lambda p: p['scenes'][0]['captures'][1].update(afterStep=-1),
            lambda p: p['scenes'][0]['captures'][1].update(afterStep=2),
            lambda p: p['scenes'][0]['captures'][1].update(phase='player-initial'),
        ]
        for change in changes:
            plan = deepcopy(self.plan); change(plan)
            with self.subTest(plan=plan), self.assertRaises(ValueError):
                preview.validate_interaction_plan(plan, self.body, ['game'])
        with self.assertRaises(ValueError):
            preview.validate_interaction_plan(self.plan, self.body, ['game', 'slide'])

    def test_missing_ambiguous_or_world_editing_handoff_is_rejected(self):
        for actions in [[], self.body['scenes'][0]['actions'] * 2, [
                {'id': 'wrong', 'type': 'widget_setState', 'state': {'demo': False, 'score': 100}}]]:
            with self.subTest(actions=actions), self.assertRaises(ValueError):
                preview.authored_handoff({'actions': actions})

    def test_later_level_initial_captures_must_follow_the_corresponding_public_next_button(self):
        plan = deepcopy(self.plan)
        row = plan['scenes'][0]
        next_level = {'input': 'next-level', 'holdMs': 90, 'settleMs': 330}
        row['steps'].extend([next_level, row['steps'][0], next_level])
        row['captures'][1:] = [
            {'afterStep': 2, 'phase': 'level-2-initial'}, {'afterStep': 4, 'phase': 'level-3-initial'}]
        self.assertEqual(preview.validate_interaction_plan(plan, self.body, ['game']), plan)
        for wrong_order in (1, 3):
            broken = deepcopy(plan)
            broken['scenes'][0]['captures'][1]['afterStep'] = wrong_order
            with self.assertRaises(ValueError):
                preview.validate_interaction_plan(broken, self.body, ['game'])

    def test_no_plan_retains_the_original_projection_contract(self):
        fixture = projection_fixture.SilentSourceProjectionTests(methodName='runTest')
        fixture.setUp()
        self.addCleanup(fixture.doCleanups)
        payload, _ = fixture.prepare()
        self.assertEqual(set(payload), {'release', 'classroom', 'paths', 'activityPlayback',
                                        'cases', 'sourceBinding'})
        self.assertEqual(set(payload['cases'][0]), {'id', 'type', 'sourceContentSha256', 'pictureIds'})


if __name__ == '__main__':
    unittest.main()
