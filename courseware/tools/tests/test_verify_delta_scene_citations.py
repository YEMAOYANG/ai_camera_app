"""Exact scene-list citation compatibility, without changing model verdicts."""
from copy import deepcopy
import unittest
from unittest.mock import patch

from courseware.tools import verify, verify_delta
from courseware.tools.tests import test_verify_delta as delta_fixture


class SceneCitationTests(unittest.TestCase):
    def test_exact_returned_scene_lists_use_the_same_bounded_page_indices(self):
        # These are the seven exact citation strings of the reported regression.
        cases = {'场景1、2': {1, 2}, '场景2、3': {2, 3}, '场景4、7': {4, 7},
                 '场景5': {5}, '场景3、7、8、11': {3, 7, 8, 11},
                 '场景1、2、3、7': {1, 2, 3, 7}, '场景2、4、5': {2, 4, 5}}
        for text, expected in cases.items():
            with self.subTest(text=text):
                self.assertEqual(verify_delta._cited_scenes(text, 11, 2), expected)
                self.assertIsNone(verify_delta._cited_scenes(text, 11, 1))

    def test_old_formats_and_default_policy_are_unchanged(self):
        for text in ('1,2', ' 1, 2 '):
            for version in (1, 2):
                with self.subTest(text=text, version=version):
                    self.assertEqual(verify_delta._cited_scenes(text, 11, version), {1, 2})
        for text in ('第1、2页', '第1，2页', ' 第 1, 2 页 '):
            with self.subTest(text=text):
                self.assertEqual(verify_delta._cited_scenes(text, 11, 2), {1, 2})
                self.assertIsNone(verify_delta._cited_scenes(text, 11))
        for text in ('场景1,2', '场景1，2', ' 场景 1、 2 '):
            with self.subTest(text=text):
                self.assertEqual(verify_delta._cited_scenes(text, 11, 2), {1, 2})

    def test_ranges_explanations_duplicates_and_out_of_bounds_remain_ambiguous(self):
        invalid = ('场景1—2', '场景1-2', '场景1至2', '场景1、2：有说明',
                   '场景1、场景2', '场景0', '场景01', '场景-1', '场景1.5',
                   '场景1、1', '场景1、12', '场景999999999999999999999',
                   '在场景1、2', '场景1、2页', '场景1、2或3', '场景')
        for text in invalid:
            with self.subTest(text=text):
                self.assertIsNone(verify_delta._cited_scenes(text, 11, 2))


class SceneCitationDeltaTests(unittest.TestCase):
    def setUp(self):
        self.fixture = delta_fixture.VerifyDeltaTest()
        self.fixture.setUp()
        self.addCleanup(self.fixture.doCleanups)
        self.fixture.question_disagreement_with_chinese_citations()
        for verdict in self.fixture.verdicts[5:]:
            verdict['taughtAt'] = verdict['taughtAt'].replace('第', '场景').removesuffix('页')

    def plan(self):
        raw, pin = self.fixture.baseline(speech_context_version=3)
        with patch('socket.socket', side_effect=AssertionError('RPC forbidden')), \
             patch.object(verify, 'run_requests', side_effect=AssertionError('model forbidden')):
            result = self.fixture.plan(prior_evidence=raw, prior_evidence_sha256=pin,
                speech_context_version=3, teaching_citation_version=2)
        self.assertEqual(result.prior['evidenceUtf8'].encode(), raw)
        return result

    def test_exact_scene_lists_reuse_original_successful_goals_without_resubmitting(self):
        original = deepcopy(self.fixture.verdicts[5:])
        plan = self.plan()
        self.assertEqual(delta_fixture.VerifyDeltaTest.selected(plan), [('question_solve', ['q'])])
        for verdict in original:
            self.assertEqual(plan.reused['teaching', verdict['id']], verdict)
            self.assertFalse(plan.teaching[verdict['id']]['reviewAgain'])
        self.assertEqual(self.fixture.verdicts[5:], original)

    def test_actual_cited_scene_changes_still_require_goal_review(self):
        self.fixture.body['scenes'][0]['actions'][0]['text'] += ' Explain the clue.'
        plan = self.plan()
        self.assertTrue(plan.teaching['goal-1']['reviewAgain'])
        self.assertEqual(plan.teaching['goal-1']['changedCitedScenes'], [1])
        self.assertIn('goal-1', dict(delta_fixture.VerifyDeltaTest.selected(plan))['teaching'])


if __name__ == '__main__':
    unittest.main()
