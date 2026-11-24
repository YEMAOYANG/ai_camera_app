"""Opt-in request, retained-v1 and portable replay tests with synthetic evidence."""
from copy import deepcopy
import json
import os
from pathlib import Path
import shutil
import tempfile
import unittest
from unittest.mock import patch

from courseware.tools import verify, verify_delta, verify_runtime_excerpt as excerpt
from courseware.tools import verify_runtime_supplement as runtime
from courseware.tools.prevoice_native_preview import source_snapshot
from courseware.tools.tests.test_verify_runtime_excerpt import pin, synthetic_fixture


class RuntimeExcerptReplayTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(dir=os.environ['MIRA_TASK_TMPDIR'])
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name).resolve()
        self.f = synthetic_fixture(self.root)

    def v1(self):
        f = self.f
        receipt = {'schemaVersion': runtime.IMAGE_SCHEMA, 'mode': 'silent/prevoice-image-only',
            'ok': True, 'sourceUnchanged': True, 'formalGatesEvaluated': False,
            'formalVoicedG6': False, 'actualStudentAcceptance': False,
            'realDatabaseWrites': 0, 'paidRequestsSent': 0, 'errors': [],
            'network': {'paidRequestsSent': 0, 'paidAttemptsBlocked': 0,
                'audioRequestsBlocked': 0, 'unexpectedRequestsBlocked': 0, 'attempts': []},
            'sourceBinding': {'source': str(f['source']), 'work': str(f['work']),
                'draft': pin(f['work'] / 'draft.json'), 'notes': pin(f['notes_path'])},
            'observations': [{'sceneId': 'scene-play', 'type': 'game', 'execution': 'autopilot',
                'ok': True, 'firstResult': None, 'initial': {'phase': 'initial',
                    'screenshot': pin(f['png']), 'profile': {'passed': True}, 'renderChain': True}}]}
        files = source_snapshot(f['source'], f['work'])
        receipt['sourceBinding'].update(files=files, snapshotSha256=runtime.digest(runtime.canonical(files)))
        path = f['origin'] / 'receipt-v1.json'
        path.write_text(json.dumps(receipt, ensure_ascii=False))
        return runtime.build_bundle(body_path=f['body_path'], draft_path=f['work'] / 'draft.json',
            notes_path=f['notes_path'], source=f['source'], receipt=path, out=self.root / 'v1',
            selections=[{'kind': 'speech', 'id': k, 'sceneId': 'scene-play', 'phases': ['initial']}
                        for k in ('play-1', 'play-4', 'play-6')])

    def v2(self, retain=None):
        f = self.f
        with patch.object(excerpt, 'PRODUCER_ENTRYPOINTS', f['entries']):
            return excerpt.build_bundle(body_path=f['body_path'], draft_path=f['work'] / 'draft.json',
                notes_path=f['notes_path'], source=f['source'], receipt=f['receipt_path'], out=self.root / 'v2',
                selections=[{'kind': 'speech', 'id': 'play-4', 'sceneId': 'scene-play',
                             'captureIds': ['highlight']}], retain_runtime_supplement=retain)

    def requests(self, bundle, media=None, check_files=True):
        return verify.build_requests(self.f['body'], self.f['notes'], media=media or self.f['work'] / 'media',
            teaching=True, speech_context_version=3, runtime_supplement=bundle, check_files=check_files)

    def test_v2_opt_in_preserves_both_quiz_requests_byte_for_byte(self):
        original = self.requests(None)
        bundle = runtime.install(self.v2(), self.f['work'])
        current = self.requests(bundle)
        self.assertEqual([r for r in original if r['kind'].startswith('question_')],
                         [r for r in current if r['kind'].startswith('question_')])
        request = next(r for r in current if any(i['id'] == 'play-4' for i in r['items']))
        item = next(i for i in request['items'] if i['id'] == 'play-4')
        self.assertEqual(request['runtimeSupplementVersion'], 2)
        self.assertFalse(item['runtimeSupplement']['silent'])
        self.assertFalse(item['runtimeSupplement']['actualStudentAcceptance'])
        self.assertIn('authored_not_observed', request['prompt'])
        self.assertIn('setState {demo:true}', request['prompt'])
        self.assertIn('不能仅因为同一首关', request['prompt'])
        self.assertEqual(runtime.plain_requests(current, bundle, self.f['body'], self.f['notes']), original)

    def test_retained_v1_item_fingerprints_do_not_expand_delta_scope(self):
        old = runtime.install(self.v1(), self.f['work'])
        previous = self.requests(old)
        bundle = runtime.install(self.v2(old.root), self.f['work'])
        self.assertEqual((old.root / 'manifest.json').read_bytes(),
            (bundle.root / 'retained/runtime-supplements' / old.sha256 / 'manifest.json').read_bytes())
        current = self.requests(bundle)
        before = verify_delta._item_index(previous, verify_delta._read_pictures(previous, self.f['work'] / 'media'))
        after = verify_delta._item_index(current, verify_delta._read_pictures(current, self.f['work'] / 'media'))
        self.assertEqual([key for key in before if before[key] != after[key]], [('speech', 'play-4')])
        for ident in ('play-1', 'play-6'):
            prior_item = next(i for r in previous for i in r['items'] if i['id'] == ident)
            item = next(i for r in current for i in r['items'] if i['id'] == ident)
            self.assertEqual(item['runtimeSupplement'], prior_item['runtimeSupplement'])
            self.assertEqual(item['runtimeSupplement']['version'], 1)

    def test_prior_copy_from_evidence_and_move_replay_need_no_origin_or_rpc(self):
        old = runtime.install(self.v1(), self.f['work'])
        bundle = runtime.install(self.v2(old.root), self.f['work'])
        expected = self.requests(bundle)
        expected_hash = verify.evidence_input_hash(self.f['body'], expected)
        expected_pictures = verify_delta._read_pictures(expected, self.f['work'] / 'media')
        portable = json.dumps(expected, ensure_ascii=False, sort_keys=True).replace(str(self.f['work']), '/WORK')
        evidence = {'runtimeSupplement': bundle.evidence_record(),
            'prior': {'evidenceUtf8': json.dumps({'runtimeSupplement': old.evidence_record()})}}
        package = self.root / 'package'
        package.mkdir(); shutil.copytree(self.f['work'] / 'media', package / 'media')
        runtime.copy_evidence_bundles(evidence, self.f['work'], package)
        moved = self.root / 'moved'
        package.rename(moved)
        forbidden = [self.f['origin'], self.root / 'v1', self.root / 'v2']
        for path in forbidden: shutil.rmtree(path)
        original_read = runtime._regular
        reads = []

        def guarded(path, root=None):
            path = Path(path)
            self.assertFalse(any(path.is_relative_to(p) for p in forbidden), 'origin was reopened')
            reads.append(path)
            return original_read(path, root)

        with patch.object(runtime, '_regular', side_effect=guarded), \
             patch('socket.socket', side_effect=AssertionError('RPC forbidden')), \
             patch.object(verify, 'default_runner', side_effect=AssertionError('model forbidden')):
            restored = runtime.from_evidence(evidence, moved / 'media', self.f['body'], self.f['notes'])
            current = self.requests(restored, moved / 'media')
            self.assertEqual(verify.evidence_input_hash(self.f['body'], current), expected_hash)
            actual = json.dumps(current, ensure_ascii=False, sort_keys=True).replace(str(moved), '/WORK')
            self.assertEqual(actual, portable)
            virtual = runtime.from_evidence(evidence, Path('/virtual/media'), self.f['body'],
                                            self.f['notes'], virtual=True)
            simulated = self.requests(virtual, Path('/virtual/media'), check_files=False)
            self.assertTrue(any(r.get('runtimeSupplementVersion') == 2 for r in simulated))
            virtual_pictures = {str(Path('/virtual/media') / Path(p).name): sha
                                for p, sha in expected_pictures.items()}
            self.assertEqual(verify._evidence_input_hash(self.f['body'], simulated, virtual_pictures), expected_hash)
        self.assertGreater(len(reads), 10)

    def test_nonallowlisted_private_fields_never_reach_model(self):
        report = self.f['report']
        report['excerpts'][0]['captures'][0]['state']['rawPrivateWorld'] = {'secret': 'UNIQUE_PRIVATE_TOKEN'}
        report['excerpts'][0]['actionTrace'][0]['observed']['private'] = 'UNIQUE_PRIVATE_TOKEN'
        self.f['receipt_path'].write_text(json.dumps(report, ensure_ascii=False))
        bundle = runtime.install(self.v2(), self.f['work'])
        requests = self.requests(bundle)
        self.assertNotIn('UNIQUE_PRIVATE_TOKEN', json.dumps(requests, ensure_ascii=False))

    def test_missing_goal_citation_and_changed_standard_cannot_be_attached(self):
        f = self.f
        args = dict(body_path=f['body_path'], draft_path=f['work'] / 'draft.json',
            notes_path=f['notes_path'], source=f['source'], receipt=f['receipt_path'],
            out=self.root / 'bad-goal', selections=[{'kind': 'teaching', 'id': 'goal-1',
                                                   'sceneId': 'scene-play', 'captureIds': ['highlight']}])
        with patch.object(excerpt, 'PRODUCER_ENTRYPOINTS', f['entries']), \
             self.assertRaisesRegex(ValueError, 'goal_requires'):
            excerpt.build_bundle(**args)
        with self.assertRaisesRegex(ValueError, 'standard_excerpt_changed'):
            excerpt.standard_context(b'handwritten replacement policy')

    def test_current_media_replacement_cannot_reuse_an_old_voiced_observation(self):
        bundle = runtime.install(self.v2(), self.f['work'])
        wav = Path(self.f['report']['originalRecordings'][0]['wave']['path'])
        wav.write_bytes(wav.read_bytes()[:-2] + b'\x01\x02')
        with self.assertRaisesRegex(ValueError, 'current_pcm_changed'):
            self.requests(bundle)

    def test_mock_delta_rechecks_only_new_excerpt_item(self):
        old = runtime.install(self.v1(), self.f['work'])
        previous = self.requests(old)
        verdicts = []
        answers = {q['id']: q['answer'][0] for s in self.f['body']['scenes'] if s['type'] == 'quiz'
                   for q in s['content']['questions']}
        for request in previous:
            for item in request['items']:
                kind, ident = request['kind'], item['id']
                if kind == 'speech':
                    verdicts.append({'id': ident, 'ok': ident != 'play-4',
                                     'issue': 'missing runtime evidence' if ident == 'play-4' else None})
                elif kind == 'question_solve':
                    verdicts.append({'id': ident, 'solved': answers[ident], 'skillMatchesObjectives': True,
                                     'picturesMatch': True, 'issue': None})
                elif kind == 'question_analysis':
                    verdicts.append({'id': ident, 'analysisOk': True, 'issue': None})
                else:
                    verdicts.append({'id': ident, 'verdict': 'taught', 'taughtAt': '2', 'issue': None})
        evidence = {'schemaVersion': verify.EVIDENCE_SCHEMA,
            'inputSha256': verify.evidence_input_hash(self.f['body'], previous),
            'reviewedBodySha256': verify.body_hash(self.f['body']), 'notesSha256': verify.body_hash(self.f['notes']),
            'model': verify.VERIFIER_MODEL, 'effort': verify.VERIFIER_EFFORT,
            'ranAt': '2026-11-21T00:00:00+00:00', 'verdicts': verdicts,
            'speechContextVersion': 3, 'runtimeSupplement': old.evidence_record()}
        raw = json.dumps(evidence).encode()
        bundle = runtime.install(self.v2(old.root), self.f['work'])
        with patch('socket.socket', side_effect=AssertionError('RPC forbidden')):
            plan = verify_delta.plan_review(body=self.f['body'], notes=self.f['notes'], media=self.f['work'] / 'media',
                prior_body=self.f['body'], prior_notes=self.f['notes'], prior_media=self.f['work'] / 'media',
                prior_evidence=raw, prior_evidence_sha256=excerpt.digest(raw), runtime_supplement=bundle,
                speech_context_version=3, teaching_citation_version=2, delta_request_policy_version=2)
        self.assertEqual([(r['kind'], [i['id'] for i in r['items']]) for r in plan.requests],
                         [('speech', ['play-4'])])
        with patch.object(verify, 'run_requests', return_value=[{'id': 'play-4', 'ok': True, 'issue': None}]), \
             patch('socket.socket', side_effect=AssertionError('RPC forbidden')):
            receipt, fresh = verify_delta.run_review(plan)
            self.assertEqual(receipt['disagreements'], [])
            self.assertEqual(verify_delta.replay(self.f['body'], self.f['notes'], self.f['work'] / 'media', fresh), receipt)
            virtual_plan = verify_delta._replay_plan(self.f['body'], self.f['notes'], verify_delta._PRIOR_MEDIA,
                fresh, verify.VERIFIER_MODEL, verify.VERIFIER_EFFORT,
                picture_digests={Path(p).name: sha for p, sha in plan.pictures.items()})
            self.assertEqual(virtual_plan.input_sha256, plan.input_sha256)


if __name__ == '__main__':
    unittest.main()
