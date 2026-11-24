"""Bounded numeric range citations reuse successful, unchanged model verdicts."""
from copy import deepcopy
import unittest
from unittest.mock import patch

from courseware.tools import verify, verify_delta
from courseware.tools.tests import test_verify_delta as delta_fixture


class NumericSceneRangeTests(unittest.TestCase):
    def test_exact_original_ranges_expand_to_finite_scene_sets(self):
        cases = {'2–3': {2, 3}, '5–6, 10': {5, 6, 10},
                 '2–3, 5–7, 10': {2, 3, 5, 6, 7, 10}, '2–3, 7': {2, 3, 7},
                 ' 1 - 3, 5 ': {1, 2, 3, 5}, '1—2,4': {1, 2, 4}}
        for text, expected in cases.items():
            with self.subTest(text=text):
                self.assertEqual(verify_delta._cited_scenes(text, 10, 2), expected)
                self.assertIsNone(verify_delta._cited_scenes(text, 10, 1))

    def test_invalid_or_ambiguous_ranges_are_not_reused(self):
        cases = ('3–2', '1–1', '5,2–3', '0–2', '01–2', '-1–2', '1–11', '1–999999999999999999',
                 '1–2,2', '1–3,2–4', '1–2,1–2', '1–2,4,4', '1–2, 0',
                 '1–2, 11', '1–2,3.5', '1–2,', '1–2–3', '1至3',
                 '场景1–2', '第1–2页', '1–2：已经讲了', '1–2 and 4',
                 '1–2、4', '1–2，4', '1–2\n4', '一–二')
        for text in cases:
            with self.subTest(text=text):
                self.assertIsNone(verify_delta._cited_scenes(text, 10, 2))

    def test_existing_lists_and_historical_bare_chinese_lists_do_not_change(self):
        for version in (1, 2):
            self.assertEqual(verify_delta._cited_scenes('2, 3, 7', 10, version), {2, 3, 7})
            self.assertIsNone(verify_delta._cited_scenes('2、3', 10, version))
        for text in ('场景2、3', '第2、3页'):
            self.assertEqual(verify_delta._cited_scenes(text, 10, 2), {2, 3})
            self.assertIsNone(verify_delta._cited_scenes(text, 10, 1))


class NumericSceneRangeDeltaTests(unittest.TestCase):
    def setUp(self):
        self.fixture = delta_fixture.VerifyDeltaTest()
        self.fixture.setUp()
        self.addCleanup(self.fixture.doCleanups)
        self.fixture.question_disagreement_with_chinese_citations()
        for verdict in self.fixture.verdicts[5:]:
            verdict['taughtAt'] = '1–3'

    def plan(self):
        raw, digest = self.fixture.baseline(speech_context_version=3)
        with patch('socket.socket', side_effect=AssertionError('RPC forbidden')), \
             patch.object(verify, 'run_requests', side_effect=AssertionError('model forbidden')):
            plan = self.fixture.plan(prior_evidence=raw, prior_evidence_sha256=digest,
                speech_context_version=3, teaching_citation_version=2)
        self.assertEqual(plan.prior['evidenceUtf8'].encode(), raw)
        return plan

    def test_successful_range_goals_are_reused_with_their_original_verdicts(self):
        originals = deepcopy(self.fixture.verdicts[5:])
        plan = self.plan()
        self.assertEqual(delta_fixture.VerifyDeltaTest.selected(plan), [('question_solve', ['q'])])
        for original in originals:
            self.assertEqual(plan.reused['teaching', original['id']], original)
            self.assertEqual(plan.teaching[original['id']]['citedScenes'], [1, 2, 3])
        self.assertEqual(self.fixture.verdicts[5:], originals)

    def test_changed_cited_scene_still_rechecks_the_goal(self):
        self.fixture.body['scenes'][0]['actions'][0]['text'] += ' Explain this changed clue.'
        plan = self.plan()
        self.assertEqual(plan.teaching['goal-1']['changedCitedScenes'], [1])
        self.assertTrue(plan.teaching['goal-1']['reviewAgain'])
        self.assertIn('goal-1', dict(delta_fixture.VerifyDeltaTest.selected(plan))['teaching'])


if __name__ == '__main__':
    unittest.main()
