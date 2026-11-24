"""Explicit citation-v3 lexicon; historical v1/v2 requests keep their meaning."""
from copy import deepcopy
import unittest
from unittest.mock import patch

from courseware.tools import verify, verify_delta
from courseware.tools.tests import test_verify_delta as fixtures


class BareCitationV3Tests(unittest.TestCase):
    def test_actual_finite_lists_are_opt_in_and_bounded(self):
        examples = ('1、2、6、7、10', '2、3、13、16', '3、16', '4、5', '8、9、10',
                    '1、6、11', '12、13、14', '2、3、16', '1、6、7、8、9、10', '2、3、5、9、10')
        for value in examples:
            with self.subTest(value=value):
                self.assertEqual(verify_delta._cited_scenes(value, 16, 3),
                                 {int(n) for n in value.split('、')})
                for old in (1, 2):
                    self.assertIsNone(verify_delta._cited_scenes(value, 16, old))
        self.assertEqual(verify_delta._cited_scenes(' 1 、 2、16 ', 16, 3), {1, 2, 16})

    def test_natural_language_duplicates_mixed_lists_and_bounds_are_rejected(self):
        invalid = ('0、1', '01、2', '-1、2', '1、17', '1、999999999999999999',
                   '1、1', '2、1', '1、3、2', '1、2：说明', '见1、2', '1、2页',
                   '1、2,3', '1,2、3', '1、2，3', '1、2–3', '1、场景2',
                   '1、', '、1', '1、、2', '一、二', '１、２', '1、\n2')
        for value in invalid:
            with self.subTest(value=value):
                self.assertIsNone(verify_delta._cited_scenes(value, 16, 3))

    def test_old_lexicons_are_not_modified(self):
        for value in ('1,2', '场景1、2', '第1、2页', '1–2, 4', 'bad'):
            with self.subTest(value=value):
                self.assertEqual(verify_delta._cited_scenes(value, 16, 3),
                                 verify_delta._cited_scenes(value, 16, 2))
        self.assertEqual(verify_delta._teaching_citation_version(3), 3)
        with self.assertRaises(ValueError): verify_delta._teaching_citation_version(4)


class BareCitationV3PlanTests(unittest.TestCase):
    def setUp(self):
        self.f = fixtures.VerifyDeltaTest(); self.f.setUp(); self.addCleanup(self.f.doCleanups)
        self.f.question_disagreement_with_chinese_citations()
        for row in self.f.verdicts[5:]: row['taughtAt'] = '1、2、3'

    def plan(self, version):
        raw, digest = self.f.baseline(speech_context_version=3)
        with patch('socket.socket', side_effect=AssertionError('RPC forbidden')):
            plan = self.f.plan(prior_evidence=raw, prior_evidence_sha256=digest,
                speech_context_version=3, teaching_citation_version=version)
        self.assertEqual(plan.prior['evidenceUtf8'].encode(), raw)
        return plan

    def test_new_scope_reuses_goals_but_old_v2_scope_is_unchanged(self):
        old = self.plan(2)
        self.assertIn('teaching', dict(fixtures.VerifyDeltaTest.selected(old)))
        current = self.plan(3)
        self.assertEqual(fixtures.VerifyDeltaTest.selected(current), [('question_solve', ['q'])])
        for original in self.f.verdicts[5:]:
            self.assertEqual(current.reused['teaching', original['id']], original)

    def test_v3_is_recorded_and_parent_bytes_are_retained_for_replay(self):
        plan = self.plan(3)
        corrected = {**self.f.verdicts[3], 'solved':'A', 'picturesMatch':True, 'issue':None}
        with patch.object(verify_delta, '_run_requests', return_value=[corrected]), \
             patch('socket.socket', side_effect=AssertionError('RPC forbidden')):
            receipt, evidence = verify_delta.run_review(plan)
            self.assertEqual(evidence['teachingCitationVersion'], 3)
            self.assertEqual(evidence['prior']['evidenceUtf8'], plan.prior['evidenceUtf8'])
            self.assertEqual(verify_delta.replay(self.f.body, self.f.notes, self.f.media, evidence), receipt)
            with self.assertRaises(ValueError):
                verify_delta.replay(self.f.body, self.f.notes, self.f.media,
                                    {**evidence, 'teachingCitationVersion':2})

    def test_actual_changed_cited_scene_still_requires_review(self):
        self.f.body['scenes'][0]['actions'][0]['text'] += ' A real change.'
        current = self.plan(3)
        self.assertTrue(current.teaching['goal-1']['reviewAgain'])
        self.assertEqual(current.teaching['goal-1']['changedCitedScenes'], [1])


if __name__ == '__main__': unittest.main()
