"""Policy 3 reuses only an exact successful submitted immediate-parent batch."""
from copy import deepcopy
from hashlib import sha256
from io import StringIO
import json
from pathlib import Path
import shutil
import unittest
from contextlib import redirect_stdout
from unittest.mock import patch

from courseware.tools import verify, verify_delta
from courseware.tools.tests.test_verify_delta import VerifyDeltaTest as _Fixture


class SuccessfulRequestReuseTests(unittest.TestCase):
    def setUp(self):
        self.f = _Fixture()
        self.f.setUp()
        self.addCleanup(self.f.doCleanups)
        self.f.repeated_picture_fixture()
        self.notes, self.body = deepcopy(self.f.notes), deepcopy(self.f.body)
        self.parent_media = self.f.media
        self.media = self.f.root / 'child-media'
        shutil.copytree(self.parent_media, self.media)
        raw, pin = self.f.baseline(speech_context_version=3)
        self.parent_plan = self.f.plan(prior_evidence=raw, prior_evidence_sha256=pin,
            speech_context_version=3, teaching_citation_version=2,
            delta_request_policy_version=2, prior_evidence_policy_version=2)
        self.parent_receipt, self.parent = self.run_mock(self.parent_plan, speech_ok=False)
        self.raw = self.encode(self.parent)

    @staticmethod
    def encode(value):
        return (json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode()

    @staticmethod
    def run_mock(plan, speech_ok=True):
        verdicts = [({'id': i['id'], 'ok': speech_ok or i['id'] != 'a',
                      'issue': 'Missing actual original cue evidence.' if not speech_ok and i['id'] == 'a' else None}
                     if r['kind'] == 'speech' else
                    {'id': i['id'], 'verdict': 'taught', 'taughtAt': '第1、2场', 'issue': None})
                    for r in plan.requests for i in r['items']]
        with patch.object(verify_delta, '_run_requests', return_value=verdicts):
            return verify_delta.run_review(plan)

    def child(self, *, parent=None, policy=3, **changes):
        raw = self.raw if parent is None else self.encode(parent)
        args = dict(body=self.body, notes=self.notes, media=self.media,
            prior_body=self.body, prior_notes=self.notes, prior_media=self.parent_media,
            prior_evidence=raw, prior_evidence_sha256=sha256(raw).hexdigest(),
            speech_context_version=3, teaching_citation_version=2,
            delta_request_policy_version=2, prior_evidence_policy_version=policy)
        args.update(changes)
        return verify_delta.plan_review(**args)

    @staticmethod
    def selected(plan):
        return [(r['kind'], [i['id'] for i in r['items']]) for r in plan.requests]

    def test_exact_successful_goal_batch_reuses_but_failed_speech_still_reviews(self):
        policy_two = self.child(policy=2)
        self.assertIn(('teaching', ['goal-1', 'goal-2', 'keyPoint']), self.selected(policy_two))
        plan = self.child()
        self.assertEqual(self.selected(plan), [('speech', ['a'])])
        self.assertEqual(plan.input_sha256, policy_two.input_sha256)
        self.assertEqual(len(plan.identical_successful_request_reuse), 1)
        record = plan.identical_successful_request_reuse[0]
        index = next(i for i, r in enumerate(self.parent_plan.requests) if r['kind'] == 'teaching')
        self.assertEqual(record['sourceEvidenceSha256'], sha256(self.raw).hexdigest())
        self.assertEqual(record['sourceRequestSha256'], self.parent['deltaRequestSha256'][index])
        self.assertEqual(record['sourceRequestIndex'], index)  # Zero-based actual submitted batch.
        self.assertEqual(record['itemIds'], ['goal-1', 'goal-2', 'keyPoint'])
        for ident in record['itemIds']:
            self.assertFalse(plan.teaching[ident]['reviewAgain'])
            self.assertEqual(plan.reused['teaching', ident]['taughtAt'], '第1、2场')

    def test_new_evidence_replays_with_exact_provenance_and_no_model(self):
        receipt, evidence = self.run_mock(self.child())
        self.assertEqual(evidence['priorEvidencePolicyVersion'], 3)
        self.assertEqual(evidence['identicalSuccessfulRequestReuse'],
                         list(self.child().identical_successful_request_reuse))
        with patch.object(verify_delta, '_run_requests', side_effect=AssertionError('RPC forbidden')):
            self.assertEqual(verify_delta.replay(self.body, self.notes, self.media, evidence), receipt)
        self.assertEqual(receipt['disagreements'], [])
        self.assertEqual((receipt['speechChecked'], receipt['questionsChecked'], receipt['goalsChecked']), (3, 1, 3))
        self.assertEqual(self.encode(self.parent), self.raw)

    def test_does_not_search_ancestor_or_reuse_parent_inherited_items(self):
        plan = self.child()
        _, immediate = self.run_mock(plan, speech_ok=False)
        next_plan = self.child(parent=immediate)
        self.assertEqual(next_plan.identical_successful_request_reuse, ())
        self.assertIn(('teaching', ['goal-1', 'goal-2', 'keyPoint']), self.selected(next_plan))
        self.assertIn(('speech', ['a']), self.selected(next_plan))

    def test_one_failed_or_conflicting_row_prevents_entire_batch_reuse(self):
        for changes in ({'verdict': 'weak', 'issue': 'Still thin.'},
                        {'verdict': 'taught', 'issue': 'Explicit unresolved conflict.'}):
            with self.subTest(changes=changes):
                parent = deepcopy(self.parent)
                next(r for r in parent['deltaVerdicts'] if r['id'] == 'goal-1').update(changes)
                plan = self.child(parent=parent)
                self.assertEqual(plan.identical_successful_request_reuse, ())
                self.assertIn(('teaching', ['goal-1', 'goal-2', 'keyPoint']), self.selected(plan))

    def test_missing_duplicate_or_tampered_parent_is_rejected(self):
        mutations = [lambda e: e['deltaVerdicts'].pop(),
                     lambda e: e['deltaVerdicts'].append(deepcopy(e['deltaVerdicts'][-1])),
                     lambda e: e['deltaVerdicts'][-1].update(id='goal-1'),
                     lambda e: e['deltaRequestSha256'].__setitem__(-1, '0' * 64),
                     lambda e: e.update(notesSha256='0' * 64),
                     lambda e: e.update(model='another-model'),
                     lambda e: e.update(effort='another-effort')]
        for mutate in mutations:
            with self.subTest(mutate=mutate):
                parent = deepcopy(self.parent); mutate(parent)
                with self.assertRaises((ValueError, KeyError)):
                    self.child(parent=parent)

    def test_partial_batch_is_not_reused_even_when_every_parent_goal_passed(self):
        parent = deepcopy(self.parent)
        for row in parent['deltaVerdicts']:
            if row['id'] in ('goal-2', 'keyPoint'):
                row['taughtAt'] = '2'
        plan = self.child(parent=parent)
        self.assertIn(('teaching', ['goal-1']), self.selected(plan))
        self.assertEqual(plan.identical_successful_request_reuse, ())

    def test_changed_sentence_or_action_order_cannot_reuse_goal_batch(self):
        for change in ('text', 'order'):
            with self.subTest(change=change):
                body = deepcopy(self.body)
                actions = body['scenes'][0]['actions']
                if change == 'text': actions[0]['text'] += ' New evidence.'
                else: actions.reverse()
                self.assertEqual(self.child(body=body).identical_successful_request_reuse, ())

    def test_changed_picture_cannot_reuse_batch(self):
        (self.media / 'option.png').write_bytes(b'changed current pixels')
        plan = self.child()
        self.assertEqual(plan.identical_successful_request_reuse, ())
        self.assertTrue(any(r['kind'] == 'teaching' for r in plan.requests))

    def test_notes_model_effort_context_change_is_rejected(self):
        for args in ({'notes': {**self.notes, 'keyPoint': 'different goal'}},
                     {'model': 'another-model'}, {'effort': 'another-effort'},
                     {'speech_context_version': 2}):
            with self.subTest(args=args), self.assertRaises(ValueError):
                self.child(**args)

    def test_explicit_review_goal_and_changed_request_policy_are_not_cached(self):
        for args in ({'extra_goals': ['goal-1']}, {'delta_request_policy_version': 1}):
            with self.subTest(args=args):
                self.assertEqual(self.child(**args).identical_successful_request_reuse, ())

    def test_provenance_cannot_be_omitted_or_forged(self):
        _, evidence = self.run_mock(self.child())
        mutations = [lambda e: e.pop('identicalSuccessfulRequestReuse'),
                     lambda e: e.update(identicalSuccessfulRequestReuse=[]),
                     lambda e: e['identicalSuccessfulRequestReuse'][0].update(sourceEvidenceSha256='0' * 64),
                     lambda e: e['identicalSuccessfulRequestReuse'][0].update(sourceRequestSha256='0' * 64),
                     lambda e: e['identicalSuccessfulRequestReuse'][0].update(sourceRequestIndex=99),
                     lambda e: e['identicalSuccessfulRequestReuse'][0].update(sourceRequestIndex=True),
                     lambda e: e['identicalSuccessfulRequestReuse'][0]['itemIds'].reverse(),
                     lambda e: e['identicalSuccessfulRequestReuse'][0]['attachmentSha256'].append('0' * 64),
                     lambda e: e.update(priorEvidencePolicyVersion=2)]
        for mutate in mutations:
            with self.subTest(mutate=mutate):
                bad = deepcopy(evidence); mutate(bad)
                with self.assertRaises((ValueError, KeyError)):
                    verify_delta.replay(self.body, self.notes, self.media, bad)

    def test_replay_uses_embedded_parent_not_origin_directories(self):
        receipt, evidence = self.run_mock(self.child())
        moved = self.f.root / 'moved-media'
        shutil.copytree(self.media, moved)
        blocked = (self.f.prior_media, self.parent_media, self.media)
        read = Path.read_bytes
        def guarded(path):
            if any(path.is_relative_to(root) for root in blocked):
                raise AssertionError('Original media read forbidden: ' + str(path))
            return read(path)
        with patch.object(Path, 'read_bytes', guarded), patch.object(
                verify_delta, '_run_requests', side_effect=AssertionError('RPC forbidden')):
            self.assertEqual(verify_delta.replay(self.body, self.notes, moved, evidence), receipt)

    def test_cli_exposes_only_explicit_policy_three(self):
        files = {'body': self.body, 'prior-body': self.body, 'notes': self.notes, 'parent': self.parent}
        for name, value in files.items():
            (self.f.root / (name + '.json')).write_bytes(self.encode(value))
        parent_raw = (self.f.root / 'parent.json').read_bytes()
        args = ['plan', '--body', str(self.f.root / 'body.json'), '--notes', str(self.f.root / 'notes.json'),
                '--media', str(self.media), '--prior-body', str(self.f.root / 'prior-body.json'),
                '--prior-media', str(self.parent_media), '--prior-evidence', str(self.f.root / 'parent.json'),
                '--prior-evidence-sha256', sha256(parent_raw).hexdigest(), '--speech-context-version', '3',
                '--teaching-citation-version', '2', '--delta-request-policy-version', '2']
        output = StringIO()
        with redirect_stdout(output):
            self.assertEqual(verify_delta.main(args + ['--prior-evidence-policy-version', '3']), 0)
        value = json.loads(output.getvalue())
        self.assertEqual(value['priorEvidencePolicyVersion'], 3)
        self.assertEqual(value['requests'][0]['ids'], ['a'])
        self.assertEqual(value['identicalSuccessfulRequestReuse'][0]['sourceEvidenceSha256'], sha256(parent_raw).hexdigest())


# Imported helpers are not test cases owned by this new module.
def load_tests(loader, tests, pattern):
    return loader.loadTestsFromTestCase(SuccessfulRequestReuseTests)

