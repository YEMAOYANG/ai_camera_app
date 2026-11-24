"""No model/browser: count pure replay and preserve original verification gates."""
from collections import Counter
from copy import deepcopy
from hashlib import sha256
import importlib.util
import json
import os
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

from courseware.tools import verify, verify_delta as original
from courseware.tools.tests import test_verify_delta as fixtures


def candidate_module():
    path = os.environ.get('MIRA_REPLAY_CANDIDATE')
    if not path:
        return original
    name = 'courseware.tools._linear_replay_candidate'
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


candidate = candidate_module()


def fresh(requests, **kwargs):
    result = []
    for request in requests:
        for item in request['items']:
            value = {'id': item['id'], 'issue': None}
            if request['kind'] == 'speech': value['ok'] = True
            elif request['kind'] == 'teaching': value.update(verdict='taught', taughtAt='1')
            elif request['kind'] == 'question_solve':
                value.update(solved='A', skillMatchesObjectives=True, picturesMatch=True)
            else: value['analysisOk'] = True
            result.append(value)
    return result


class LinearReplayTests(unittest.TestCase):
    def setUp(self):
        self.fixture = fixtures.VerifyDeltaTest(methodName='runTest')
        self.fixture.setUp()
        self.addCleanup(self.fixture.doCleanups)
        self.addCleanup(patch.stopall)

    def chain(self, depth):
        f = self.fixture
        rows = []
        with patch.object(verify, 'run_requests', side_effect=fresh), patch.object(
                verify, 'default_runner', side_effect=AssertionError('RPC prohibited')):
            receipt, evidence = original.run_review(f.plan())
            rows.append((deepcopy(f.body), evidence, receipt))
            for index in range(2, depth+1):
                previous, evidence, _ = rows[-1]
                current = deepcopy(previous)
                current['scenes'][0]['actions'][0]['text'] = 'Synthetic statement ' + str(index)
                raw = json.dumps(evidence).encode()
                plan = original.plan_review(body=current, notes=f.notes, media=f.media, prior_body=previous,
                    prior_notes=f.notes, prior_media=f.media, prior_evidence=raw,
                    prior_evidence_sha256=sha256(raw).hexdigest(), prior_evidence_policy_version=2)
                receipt, evidence = original.run_review(plan)
                rows.append((current, evidence, receipt))
        return rows

    def test_one_checked_plan_per_ancestor_and_identical_original_receipt_bytes(self):
        f = self.fixture
        counts = []
        for depth, (body, evidence, expected) in enumerate(self.chain(6), 1):
            raw = json.dumps(evidence, ensure_ascii=False, sort_keys=True)
            with patch.object(candidate, '_plan', wraps=candidate._plan) as plans, patch.object(
                    verify, 'build_requests', wraps=verify.build_requests) as requests:
                actual = candidate.replay(body, f.notes, f.media, evidence)
            self.assertEqual(plans.call_count, depth)
            self.assertEqual(requests.call_count, depth+1)
            self.assertEqual(json.dumps(actual, ensure_ascii=False, indent=2),
                             json.dumps(expected, ensure_ascii=False, indent=2))
            self.assertEqual(json.dumps(evidence, ensure_ascii=False, sort_keys=True), raw)
            counts.append((depth, plans.call_count, requests.call_count))
        print('LINEAR_REPLAY_COUNTS', counts)

    def test_same_object_mutations_cannot_reuse_a_previous_success(self):
        f = self.fixture
        body, evidence, expected = self.chain(3)[-1]
        self.assertEqual(candidate.replay(body, f.notes, f.media, evidence), expected)
        changes = [lambda e: e.update(schemaVersion='invalid'), lambda e: e.update(model='other'),
            lambda e: e.update(effort='different'), lambda e: e.update(priorEvidencePolicyVersion=0),
            lambda e: e.update(speechContextVersion=99), lambda e: e.update(ranAt='2000-01-01T00:00:00Z'),
            lambda e: e['prior'].update(evidenceSha256='0'*64),
            lambda e: e['prior']['pictures'].update({'option.png':'0'*64}),
            lambda e: e['prior']['body']['scenes'][0]['actions'][0].update(text='changed'),
            lambda e: e['deltaRequestSha256'].__setitem__(0, '0'*64),
            lambda e: e['deltaVerdicts'].pop(), lambda e: e.update(reviewedBodySha256='0'*64)]
        for change in changes:
            damaged = deepcopy(evidence); change(damaged)
            for implementation in (original, candidate):
                with self.subTest(change=change, module=implementation.__name__), self.assertRaises((ValueError, KeyError)):
                    implementation.replay(body, f.notes, f.media, damaged)
        notes = deepcopy(f.notes); notes['keyPoint'] = 'different'
        with self.assertRaises(ValueError): candidate.replay(body, notes, f.media, evidence)
        changed = deepcopy(body); changed['scenes'][0]['actions'][0]['text'] = 'different current body'
        with self.assertRaises(ValueError): candidate.replay(changed, f.notes, f.media, evidence)

    def test_existing_legacy_goldens_append_and_presentation_boundaries(self):
        names = ['test_legacy_request_policies_keep_original_v0_to_v3_and_append_bytes',
                 'test_opt_in_completed_delta_chain_replays_and_rejects_tampering',
                 'test_append_only_rejects_tampered_historical_or_current_request_and_records_disagreement',
                 'test_rebinds_only_a_proven_in_scene_spotlight_swap_to_the_new_body']
        with patch.object(fixtures, 'verify_delta', candidate):
            suite = unittest.TestSuite(fixtures.VerifyDeltaTest(name) for name in names)
            result = unittest.TestResult(); suite.run(result)
        self.assertEqual(result.errors, [])
        self.assertEqual(result.failures, [])
        self.assertEqual(result.testsRun, len(names))


if __name__ == '__main__':
    unittest.main()
