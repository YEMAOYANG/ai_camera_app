import json
import os
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from copy import deepcopy
from datetime import datetime
from hashlib import sha256
from io import StringIO
from pathlib import Path
from unittest.mock import Mock, patch

from courseware.kit import slides
from courseware.tools import check, package, verify, verify_delta


class VerifyDeltaTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory(dir=os.environ['MIRA_TASK_TMPDIR'])
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.prior_media, self.media = self.root / 'prior', self.root / 'current'
        for path in (self.prior_media, self.media):
            path.mkdir()
            (path / 'option.png').write_bytes(b'one original picture')
        self.notes = {'objectives': ['sort by color', 'count objects'], 'keyPoint': 'use the clue'}
        self.prior = {
            'stage': {'id': 'stage', 'name': 'Review', 'createdAt': 10},
            'scenes': [
                {'id': 'scene-a', 'type': 'slide', 'title': 'Color', 'actions': [
                    {'id': 'a', 'type': 'speech', 'text': 'Look at the red card.'},
                    {'id': 'b', 'type': 'speech', 'text': 'Sort cards by color.'},
                ]},
                {'id': 'scene-b', 'type': 'slide', 'title': 'Count', 'actions': [
                    {'id': 'c', 'type': 'speech', 'text': 'Count every object once.'},
                ]},
                {'id': 'scene-quiz', 'type': 'quiz', 'title': 'Check', 'actions': [],
                 'content': {'questions': [{
                     'id': 'q', 'question': 'Which is one?', 'answer': ['A'], 'skill': 'counting',
                     'analysis': 'One dot.', 'options': [
                         {'label': 'one', 'value': 'A'}, {'label': 'two', 'value': 'B'},
                     ], 'optionVisuals': {'A': {
                         'kind': 'image', 'src': '/api/classroom-media/stage/media/option.png',
                     }},
                 }]}},
            ],
        }
        self.body = deepcopy(self.prior)
        self.body['scenes'][0]['actions'][0]['text'] = 'Look at the red card beside the blue card.'
        self.verdicts = [
            {'id': 'a', 'ok': True, 'issue': None},
            {'id': 'b', 'ok': True, 'issue': 'verbatim old verdict field'},
            {'id': 'c', 'ok': True, 'issue': None},
            {'id': 'q', 'solved': 'A', 'skillMatchesObjectives': True, 'picturesMatch': True, 'issue': None},
            {'id': 'q', 'analysisOk': True, 'issue': None},
            {'id': 'goal-1', 'verdict': 'taught', 'taughtAt': '1', 'issue': None},
            {'id': 'goal-2', 'verdict': 'taught', 'taughtAt': '2', 'issue': None},
            {'id': 'keyPoint', 'verdict': 'weak', 'taughtAt': '2', 'issue': 'Explain the clue.'},
        ]
        self.fresh = [
            {'id': 'a', 'ok': True, 'issue': None},
            {'id': 'goal-1', 'verdict': 'taught', 'taughtAt': '1', 'issue': None},
            {'id': 'keyPoint', 'verdict': 'taught', 'taughtAt': '2', 'issue': None},
        ]

    def baseline(self, *, speech_context_version=0):
        requests = verify.build_requests(self.prior, self.notes, media=self.prior_media, teaching=True,
                                         speech_context_version=speech_context_version)
        value = {'schemaVersion': verify.EVIDENCE_SCHEMA,
                 'inputSha256': verify.evidence_input_hash(self.prior, requests),
                 'reviewedBodySha256': verify.body_hash(self.prior), 'notesSha256': verify.body_hash(self.notes),
                 'model': verify.VERIFIER_MODEL, 'effort': verify.VERIFIER_EFFORT,
                 'ranAt': '2026-11-10T15:00:00+00:00', 'verdicts': self.verdicts}
        if speech_context_version:
            value['speechContextVersion'] = speech_context_version
        raw = (json.dumps(value, indent=2) + '\n').encode()
        return raw, sha256(raw).hexdigest()

    def plan(self, **changes):
        raw, pin = self.baseline()
        fields = dict(body=self.body, notes=self.notes, media=self.media, prior_body=self.prior,
                      prior_notes=self.notes, prior_media=self.prior_media, prior_evidence=raw,
                      prior_evidence_sha256=pin)
        fields.update(changes)
        return verify_delta.plan_review(**fields)

    @staticmethod
    def selected(plan):
        return [(r['kind'], [x['id'] for x in r['items']]) for r in plan.requests]

    def run_fixture(self, plan=None):
        runner = Mock(return_value=self.fresh)
        with patch.object(verify, 'run_requests', runner):
            receipt, evidence = verify_delta.run_review(plan or self.plan(), jobs=1)
        runner.assert_called_once()
        self.assertEqual(runner.call_args.args[0], (plan or self.plan()).requests)
        return receipt, evidence

    def test_opt_in_teaching_assessment_keeps_other_requests_and_replays_exact_pictures(self):
        question = self.prior['scenes'][2]['content']['questions'][0]
        for role, color in [('question', b'original prompt'), ('A', b'original choice A'),
                            ('B', b'original choice B')]:
            name = f"pic-{sha256(color).hexdigest()}.png"
            for media in (self.media, self.prior_media):
                (media / name).write_bytes(color)
            visual = {'kind': 'image', 'src': '/api/classroom-media/stage/media/' + name}
            if role == 'question':
                question['visual'] = visual
            else:
                question['optionVisuals'][role] = visual
        self.body = deepcopy(self.prior)
        self.verdicts[-1] = {'id': 'keyPoint', 'verdict': 'taught', 'taughtAt': '2', 'issue': None}
        raw, pin = self.baseline(speech_context_version=3)
        plan = self.plan(prior_evidence=raw, prior_evidence_sha256=pin, speech_context_version=3,
                         delta_request_policy_version=2, assessment_goal='goal-1')
        plain = verify.build_requests(self.body, self.notes, media=self.media, teaching=True, speech_context_version=3)
        self.assertEqual([r for r in plan.full if r['kind'] != 'teaching'], plain[:-1])
        self.assertEqual(self.selected(plan), [('teaching', ['goal-1'])])
        request, = plan.requests
        annotation = request['items'][0][verify.assessment.FIELD]
        item, = annotation['questions']
        self.assertEqual((annotation['scope'], item['sceneId'], item['sceneNumber'], item['questionId']),
                         ('authored_assessment_only', 'scene-quiz', 3, 'q'))
        self.assertEqual([p['role'] for p in item['pictures']], ['question', 'option A', 'option B'])
        self.assertIn('does not supply a worked explanation', request['prompt'])
        self.assertIn('No child interaction, mastery', request['prompt'])
        self.assertNotIn(question['analysis'], request['prompt'])
        self.assertNotIn('"answer"', json.dumps(annotation))
        for picture, filename in zip(item['pictures'], request['images'], strict=True):
            self.assertEqual(picture['sha256'], sha256(Path(filename).read_bytes()).hexdigest())
        with patch.object(verify, 'run_requests', return_value=[self.verdicts[-3]]):
            receipt, evidence = verify_delta.run_review(plan)
        self.assertEqual(evidence[verify.assessment.FIELD], {'version': 1, 'goalId': 'goal-1'})
        self.assertEqual(verify_delta.replay(self.body, self.notes, self.media, evidence), receipt)
        bad_policy = deepcopy(evidence)
        bad_policy[verify.assessment.FIELD]['goalId'] = 'goal-2'
        with self.assertRaises(ValueError):
            verify_delta.replay(self.body, self.notes, self.media, bad_policy)
        for mutation in (lambda q: q.update(id='other-question'),
                         lambda q: q['options'].reverse(),
                         lambda q: q.update(visual=q['optionVisuals']['A'])):
            changed = deepcopy(self.body)
            mutation(changed['scenes'][2]['content']['questions'][0])
            with self.assertRaises(ValueError):
                verify_delta.replay(changed, self.notes, self.media, evidence)
        duplicated = deepcopy(self.body)
        questions = duplicated['scenes'][2]['content']['questions']
        questions.append(deepcopy(questions[0]))
        with self.assertRaisesRegex(ValueError, 'unique'):
            verify.build_requests(duplicated, self.notes, media=self.media, teaching=True,
                                  speech_context_version=3, assessment_goal='goal-1')
        for bound in ('MAX_PICTURES', 'MAX_PICTURE_BYTES'):
            with patch.object(verify.assessment, bound, 2), self.assertRaisesRegex(ValueError, 'budget'):
                verify_delta.replay(self.body, self.notes, self.media, evidence)
        Path(request['images'][0]).write_bytes(b'different bytes with identical filename')
        with self.assertRaisesRegex(ValueError, 'picture differs'):
            verify_delta.replay(self.body, self.notes, self.media, evidence)

    def test_opt_in_completed_delta_chain_replays_and_rejects_tampering(self):
        _, first = self.run_fixture()
        raw = json.dumps(first).encode()
        current = deepcopy(self.body)
        current['scenes'][1]['actions'][0]['text'] = 'Count each object carefully.'
        args = dict(body=current, notes=self.notes, media=self.media, prior_body=self.body,
                    prior_notes=self.notes, prior_media=self.media, prior_evidence=raw,
                    prior_evidence_sha256=sha256(raw).hexdigest(), prior_evidence_policy_version=2)
        plan = verify_delta.plan_review(**args)
        self.assertIn(('speech', ['c']), self.selected(plan))
        self.assertNotIn(('speech', ['a']), self.selected(plan))
        verdicts = []
        for request in plan.requests:
            for item in request['items']:
                verdicts.append({'id': item['id'], 'ok': True, 'issue': None} if request['kind'] == 'speech'
                                else {'id': item['id'], 'verdict': 'taught', 'taughtAt': '2', 'issue': None})
        with patch.object(verify, 'run_requests', return_value=verdicts):
            receipt, second = verify_delta.run_review(plan)
        self.assertEqual(second['priorEvidencePolicyVersion'], 2)
        self.assertEqual(verify_delta.replay(current, self.notes, self.media, second), receipt)
        self.assertEqual((receipt['speechChecked'], receipt['questionsChecked'], receipt['goalsChecked']), (3, 1, 3))
        third_body = deepcopy(current)
        third_body['scenes'][0]['actions'][1]['text'] = 'Now sort the cards.'
        second_raw = json.dumps(second).encode()
        third = verify_delta.plan_review(**{**args, 'body': third_body, 'prior_body': current,
            'prior_evidence': second_raw, 'prior_evidence_sha256': sha256(second_raw).hexdigest()})
        self.assertTrue(third.requests)
        self.assertIn(('speech', ['b']), self.selected(third))
        for mutation in (
            lambda e: e.update(state='started_outcome_unconfirmed'),
            lambda e: e.update(reviewedBodySha256='0' * 64),
            lambda e: e['deltaVerdicts'].pop(),
            lambda e: e['prior']['pictures'].update({'option.png': '0' * 64}),
            lambda e: e.update(model='another-model'),
        ):
            bad = deepcopy(first); mutation(bad); data = json.dumps(bad).encode()
            with self.assertRaises((ValueError, KeyError)):
                verify_delta.plan_review(**{**args, 'prior_evidence': data, 'prior_evidence_sha256': sha256(data).hexdigest()})
        with self.assertRaises(ValueError):
            verify_delta.plan_review(**{**args, 'prior_evidence_policy_version': 1})

    def repeated_picture_fixture(self):
        for body in (self.prior, self.body):
            for scene in body['scenes'][:2]:
                scene['content'] = {'canvas': slides.canvas([{
                    'id': 'picture', 'type': 'image',
                    'src': '/api/classroom-media/stage/media/option.png',
                }])}

    def delta_cli_args(self, command='plan', *, prior_speech_context_version=0, **options):
        raw, pin = self.baseline(speech_context_version=prior_speech_context_version)
        for name, value in [('body', self.body), ('prior-body', self.prior), ('notes', self.notes)]:
            (self.root / (name + '.json')).write_text(json.dumps(value))
        (self.root / 'prior-evidence.json').write_bytes(raw)
        args = [command, '--body', str(self.root / 'body.json'), '--notes', str(self.root / 'notes.json'),
                '--prior-body', str(self.root / 'prior-body.json'),
                '--prior-evidence', str(self.root / 'prior-evidence.json'), '--prior-evidence-sha256', pin,
                '--media', str(self.media), '--prior-media', str(self.prior_media)]
        for key, value in options.items():
            args.extend(['--' + key.replace('_', '-'), str(value)])
        return args

    def test_cli_warns_once_for_a_new_namespace_without_reusing_unchanged_speech(self):
        self.body = deepcopy(self.prior)
        self.repeated_picture_fixture()
        raw, pin = self.baseline(speech_context_version=3)
        stable = self.plan(prior_evidence=raw, prior_evidence_sha256=pin, speech_context_version=3)
        self.assertNotIn('speech', dict(self.selected(stable)))

        self.body['stage']['id'] = 'renamed-stage'
        for scene in self.body['scenes'][:2]:
            elements = scene['content']['canvas']['elements']
            elements[0]['src'] = '/api/classroom-media/renamed-stage/media/option.png'
            scene['content']['canvas'] = slides.canvas(elements)
        self.body['scenes'][2]['content']['questions'][0]['optionVisuals']['A']['src'] = (
            '/api/classroom-media/renamed-stage/media/option.png')
        self.assertNotEqual(self.body['scenes'][0]['content']['canvas']['id'],
                            self.prior['scenes'][0]['content']['canvas']['id'])
        self.assertEqual(verify_delta._changed_scenes(self.prior, self.body), set())
        plan = self.plan(prior_evidence=raw, prior_evidence_sha256=pin, speech_context_version=3,
                         delta_request_policy_version=2)
        self.assertEqual(dict(self.selected(plan))['speech'], ['a', 'b', 'c'])

        with redirect_stdout(StringIO()) as stdout, redirect_stderr(StringIO()) as stderr:
            self.assertEqual(verify_delta.main(self.delta_cli_args(prior_speech_context_version=3)), 0)
        warning = stderr.getvalue()
        self.assertEqual(len(warning.splitlines()), 1)
        self.assertIn("'stage'", warning)
        self.assertIn("'renamed-stage'", warning)
        self.assertIn('media', warning.lower())
        self.assertIn('canvas', warning.lower())
        self.assertEqual(json.loads(stdout.getvalue())['inputSha256'], plan.input_sha256)

        verdicts = verify_delta._verdict_index(plan.full, self.verdicts)
        verdicts['teaching', 'keyPoint'] = self.fresh[-1]
        fresh = [verdicts[request['kind'], item['id']]
                 for request in plan.requests for item in request['items']]
        out, evidence = self.root / 'receipt.json', self.root / 'evidence.json'
        args = self.delta_cli_args('run', prior_speech_context_version=3, out=out, save_evidence=evidence,
                                   expected_input_sha256=plan.input_sha256)
        with (patch.object(verify_delta, '_run_requests', return_value=fresh) as runner,
              redirect_stdout(StringIO()), redirect_stderr(StringIO()) as stderr):
            self.assertEqual(verify_delta.main(args), 0)
        self.assertEqual(stderr.getvalue(), warning)
        runner.assert_called_once_with(plan, 1)
        self.assertEqual(verify_delta.replay(self.body, self.notes, self.media, json.loads(evidence.read_bytes())),
                         json.loads(out.read_bytes()))

    def test_cli_is_quiet_when_a_revision_keeps_its_namespace(self):
        with redirect_stdout(StringIO()) as stdout, redirect_stderr(StringIO()) as stderr:
            self.assertEqual(verify_delta.main(self.delta_cli_args()), 0)
        self.assertEqual(stderr.getvalue(), '')
        self.assertTrue(json.loads(stdout.getvalue())['requests'])

    def test_cli_default_plan_deduplicates_repeated_picture_references(self):
        self.repeated_picture_fixture()
        old_plan = self.plan(speech_context_version=3)
        self.assertTrue(any(len(r['images']) > len(set(r['images'])) for r in old_plan.requests))
        with redirect_stdout(StringIO()) as output:
            self.assertEqual(verify_delta.main(self.delta_cli_args(speech_context_version=3)), 0)
        result = json.loads(output.getvalue())
        self.assertEqual([r['images'] for r in result['requests']],
                         [len(set(r['images'])) for r in old_plan.requests])
        self.assertEqual(result['deltaRequestPolicyVersion'], 2)
        with redirect_stdout(StringIO()) as output:
            self.assertEqual(verify_delta.main(self.delta_cli_args(
                speech_context_version=3, delta_request_policy_version=1)), 0)
        legacy = json.loads(output.getvalue())
        self.assertNotIn('deltaRequestPolicyVersion', legacy)
        self.assertEqual([r['images'] for r in legacy['requests']],
                         [len(r['images']) for r in old_plan.requests])

    def test_policy_two_keeps_full_attachment_order_names_and_quantity_bindings(self):
        images = [str(self.media / name) for name in ('first.png', 'same-bytes.png', 'unused.png')]
        request = verify._request('speech', [
            {'id': 'omit', 'text': 'Before.', 'pictures': [{'for': 'before', 'attachment': 1}]},
            {'id': 'keep', 'text': 'Compare.', 'pictures': [
                {'for': 'right', 'attachment': 2}, {'for': 'left', 'attachment': 1},
                {'for': 'right-again', 'attachment': 2}, {'for': 'quantity', 'count': 3}]},
        ], self.notes, images=images, speech_context_version=3)
        original = deepcopy(request)
        requests = verify_delta._subset([request], {('speech', 'keep')}, self.body, self.notes,
                                        delta_request_policy_version=2)
        self.assertEqual(request, original)
        self.assertEqual(requests[0]['images'], images[:2])
        self.assertEqual(requests[0]['items'][0]['pictures'], [
            {'for': 'right', 'attachment': 2}, {'for': 'left', 'attachment': 1},
            {'for': 'right-again', 'attachment': 2}, {'for': 'quantity', 'count': 3}])
        # Equal bytes under distinct names remain distinct registered attachments.
        pictures = {name: 'a' * 64 for name in images}
        self.assertEqual(verify_delta._item_index(requests, pictures)['speech', 'keep'],
                         verify_delta._item_index([request], pictures)['speech', 'keep'])

    def test_policy_two_preserves_existing_speech_batches_and_51_unique_images(self):
        scene = deepcopy(self.prior['scenes'][0])
        scene['actions'] = [{'id': f'line-{n}', 'type': 'speech', 'text': f'Look at picture {n}.'}
                            for n in range(81)]
        scene['content'] = {'canvas': slides.canvas([
            {'id': f'image-{n}', 'type': 'image', 'src': f'/api/classroom-media/stage/media/{n}.png'}
            for n in range(51)])}
        body = {'stage': self.prior['stage'], 'scenes': [scene]}
        full = verify.build_requests(body, self.notes, media=self.media, teaching=True,
                                     check_files=False, speech_context_version=3)
        selected = {(r['kind'], item['id']) for r in full for item in r['items']}
        requests = verify_delta._subset(full, selected, body, self.notes, delta_request_policy_version=2)
        self.assertEqual([len(r['items']) for r in requests if r['kind'] == 'speech'], [40, 40, 1])
        self.assertTrue(all(len(r['images']) == len(set(r['images'])) == 51 for r in requests))
        self.assertEqual(requests, full)

    def test_policy_two_records_replays_and_rejects_changed_or_unknown_policy(self):
        # No repeated attachments here: the policy must still be hash-bound.
        plan = self.plan(delta_request_policy_version=2)
        self.assertEqual(plan.requests, self.plan().requests)
        self.assertNotEqual(verify_delta._request_hashes(plan), verify_delta._request_hashes(self.plan()))
        with patch.object(verify_delta, '_run_requests', return_value=self.fresh):
            receipt, evidence = verify_delta.run_review(plan)
        self.assertEqual(evidence['deltaRequestPolicyVersion'], 2)
        self.assertEqual(verify_delta.replay(self.body, self.notes, self.media, evidence), receipt)
        for marker in (1, 'missing'):
            damaged = deepcopy(evidence)
            if marker == 'missing':
                damaged.pop('deltaRequestPolicyVersion')
            else:
                damaged['deltaRequestPolicyVersion'] = marker
            with self.subTest(marker=marker), self.assertRaisesRegex(ValueError, 'Delta requests do not match'):
                verify_delta.replay(self.body, self.notes, self.media, damaged)
        for unsupported in (0, 3, '2', True, None):
            with self.subTest(unsupported=unsupported):
                with self.assertRaisesRegex(ValueError, 'Unsupported delta request policy version'):
                    verify_delta.replay(self.body, self.notes, self.media,
                                        {**evidence, 'deltaRequestPolicyVersion': unsupported})
        plan.delta_request_policy_version = 3
        with patch.object(verify_delta, '_run_requests') as runner:
            with self.assertRaisesRegex(ValueError, 'Unsupported delta request policy version'):
                verify_delta.run_review(plan)
        runner.assert_not_called()

    def test_cli_started_claim_retains_policy_after_an_unconfirmed_call(self):
        self.repeated_picture_fixture()
        plan = self.plan(speech_context_version=3, delta_request_policy_version=2)
        out, evidence = self.root / 'receipt.json', self.root / 'evidence.json'
        args = self.delta_cli_args('run', speech_context_version=3, out=out, save_evidence=evidence,
                                   expected_input_sha256=plan.input_sha256)
        with (patch.object(verify_delta, '_run_requests', side_effect=RuntimeError('unconfirmed')) as runner,
              redirect_stderr(StringIO()) as errors, self.assertRaises(SystemExit) as status):
            verify_delta.main(args)
        self.assertEqual(status.exception.code, 2)
        self.assertIn('unconfirmed', errors.getvalue())
        runner.assert_called_once()
        started = json.loads(evidence.read_text())
        self.assertEqual(started['state'], 'started_outcome_unconfirmed')
        self.assertEqual(started['deltaRequestPolicyVersion'], 2)
        self.assertEqual(started['deltaRequestSha256'], verify_delta._request_hashes(plan))
        self.assertFalse(out.exists())

    def test_policy_two_append_inherits_its_frozen_request_policy(self):
        second_plan = self.plan(delta_request_policy_version=2)
        second_verdicts = deepcopy(self.fresh)
        second_verdicts[1].update(verdict='weak', issue='Show the color clue aloud.')
        second_verdicts[2].update(taughtAt='1,2')
        with patch.object(verify_delta, '_run_requests', return_value=second_verdicts):
            _, second = verify_delta.run_review(second_plan)
        prior = json.dumps(second, ensure_ascii=False, indent=2).encode()
        body = deepcopy(self.body)
        body['scenes'][0]['actions'][0]['text'] += ' Follow the red edge.'
        body['scenes'][0]['actions'][1]['text'] += ' Follow me once.'
        fields = self.append_fields(body, prior)
        plan = verify_delta.plan_review(**fields)
        self.assertEqual(plan.delta_request_policy_version, 2)
        with patch.object(verify_delta, '_run_requests', return_value=[deepcopy(self.verdicts[i]) for i in (0, 1, 5)]):
            receipt, evidence = verify_delta.run_review(plan)
        self.assertEqual(evidence['deltaRequestPolicyVersion'], 2)
        self.assertEqual(verify_delta.replay(body, self.notes, self.media, evidence), receipt)
        with self.assertRaisesRegex(ValueError, 'frozen append authorization cannot change the delta request policy'):
            verify_delta.plan_review(**fields, delta_request_policy_version=1)
        damaged = {**evidence, 'deltaRequestPolicyVersion': 1}
        with self.assertRaisesRegex(ValueError, 'frozen append authorization cannot change the delta request policy'):
            verify_delta.replay(body, self.notes, self.media, damaged)

    def test_legacy_request_policies_keep_original_v0_to_v3_and_append_bytes(self):
        # Captured from the unmodified v1 scheduler, including repeated pictures.
        expected = {
            0: ('d22f4a40e84ad229f840e8b997ad9c3e185bbc9c4114ba2c3b39d704e54e9ae5',
                '52151f2b0ce5ef86eff2d51f81ac6b3f91de17256c5e37f883ae0591a013008c'),
            1: ('e1a5467028388cf7d2e4d6f269d8c15e426bf2c882004b3d1f3f62fbbd217f85',
                '385b39a9f9ea00fa780503bc06953564c0e2df56770f243cbc29574e09a5c9a5'),
            2: ('8ac3fd119ddc4992ada803084e06b60b81fcf3aa7cdeee98e74be049e43e70a8',
                'bb111e3ccd818b84f75fb59fe9894ddf473df8c7c4959c8727b0e34bf560fb77'),
            3: ('56d61fe6bc402cfc6b8a42a7589baae0071d72529f6a240cf1d2d501006a2ef9',
                'cdd496ba7aee5c03c74033c68793e3ee88b44ec65931adc9f205a636d7a0aeeb'),
        }
        with patch.object(verify_delta, 'datetime', wraps=datetime) as clock:
            clock.now.return_value = datetime.fromisoformat('2026-11-20T01:02:03+00:00')
            for version, digests in expected.items():
                fixture = VerifyDeltaTest()
                fixture.setUp()
                try:
                    fixture.repeated_picture_fixture()
                    raw, pin = fixture.baseline(speech_context_version=version)
                    plan = fixture.plan(prior_evidence=raw, prior_evidence_sha256=pin, speech_context_version=version)
                    fresh = [{'id': i['id'], 'ok': True, 'issue': None} if r['kind'] == 'speech' else
                             {'id': i['id'], 'verdict': 'taught', 'taughtAt': '1,2', 'issue': None}
                             for r in plan.requests for i in r['items']]
                    with patch.object(verify_delta, '_run_requests', return_value=fresh):
                        receipt, evidence = verify_delta.run_review(plan)
                    self.assertNotIn('deltaRequestPolicyVersion', evidence)
                    replayed = verify_delta.replay(fixture.body, fixture.notes, fixture.media, evidence)
                    for value, digest in ((evidence, digests[0]), (receipt, digests[1]), (replayed, digests[1])):
                        self.assertEqual(sha256((json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode()).hexdigest(), digest)
                finally:
                    fixture.doCleanups()
            body, prior = self.append_fixture()
            plan = verify_delta.plan_review(**self.append_fields(body, prior))
            with patch.object(verify_delta, '_run_requests', return_value=[deepcopy(self.verdicts[i]) for i in (0, 1, 5)]):
                receipt, evidence = verify_delta.run_review(plan)
            self.assertNotIn('deltaRequestPolicyVersion', evidence)
            replayed = verify_delta.replay(body, self.notes, self.media, evidence)
            for value, digest in (
                (evidence, 'f2ec080f3d9768dea8f1dc3765bb1b6959d965bf6cfe1868b3786593663475cd'),
                (receipt, '4149b123f753d5c2e2fda70b934c41bd18d8acf9330970df3ee0f28e27ebd756'),
                (replayed, '4149b123f753d5c2e2fda70b934c41bd18d8acf9330970df3ee0f28e27ebd756'),
            ):
                self.assertEqual(sha256((json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode()).hexdigest(), digest)

    def test_reuses_exact_old_verdicts_and_reviews_affected_and_previously_weak_targets(self):
        plan = self.plan()
        self.assertEqual(self.selected(plan), [('speech', ['a']), ('teaching', ['goal-1', 'keyPoint'])])
        receipt, evidence = self.run_fixture(plan)
        self.assertEqual(receipt['schemaVersion'], 'mira.courseware.verification.v1')
        self.assertEqual(receipt['disagreements'], [])
        self.assertEqual((receipt['speechChecked'], receipt['questionsChecked'], receipt['goalsChecked']), (3, 1, 3))
        self.assertEqual(evidence['deltaVerdicts'], self.fresh)
        for kind, ident, expected in [
            ('speech', 'b', self.verdicts[1]), ('question_solve', 'q', self.verdicts[3]),
            ('question_analysis', 'q', self.verdicts[4]), ('teaching', 'goal-2', self.verdicts[6]),
        ]:
            self.assertEqual(plan.reused[(kind, ident)], expected)

    def test_old_input_and_old_evidence_must_match_before_a_plan_exists(self):
        raw, pin = self.baseline()
        prior = deepcopy(self.prior)
        prior['scenes'][0]['actions'][0]['text'] = 'Changed historical text.'
        with self.assertRaisesRegex(ValueError, 'prior body'):
            self.plan(prior_body=prior)
        with self.assertRaisesRegex(ValueError, 'prior evidence SHA'):
            self.plan(prior_evidence=raw + b' ', prior_evidence_sha256=pin)
        with self.assertRaisesRegex(ValueError, 'official notes'):
            self.plan(notes={**self.notes, 'keyPoint': 'A different clue'})
        (self.prior_media / 'option.png').write_bytes(b'changed historical picture')
        with self.assertRaisesRegex(ValueError, 'prior verifier inputs'):
            self.plan(prior_evidence=raw, prior_evidence_sha256=pin)

    def test_current_picture_bytes_select_both_quiz_kinds(self):
        (self.media / 'option.png').write_bytes(b'a new picture under the same filename')
        selected = dict(self.selected(self.plan()))
        self.assertEqual(selected['question_solve'], ['q'])
        self.assertEqual(selected['question_analysis'], ['q'])

    def test_old_rejection_is_never_reused_and_bad_scene_reference_requires_review(self):
        self.verdicts[1]['ok'] = False
        self.verdicts[1]['issue'] = 'Needs correction.'
        self.verdicts[6]['taughtAt'] = '2 and elsewhere'
        selected = dict(self.selected(self.plan()))
        self.assertEqual(selected['speech'], ['a', 'b'])
        self.assertEqual(selected['teaching'], ['goal-1', 'goal-2', 'keyPoint'])

    def test_removing_a_cited_speech_rechecks_the_goal(self):
        self.body['scenes'][1]['actions'].clear()
        self.assertIn('goal-2', dict(self.selected(self.plan()))['teaching'])

    def question_disagreement_with_chinese_citations(self):
        self.notes.update(objectives=['Sort', 'Count', 'Compare', 'Explain'], difficultPoint='Combine clues')
        self.body = deepcopy(self.prior)
        self.verdicts[3].update(solved='B', picturesMatch=False, issue='Misread the picture.')
        self.verdicts[5:] = [
            {'id': ident, 'verdict': 'taught', 'taughtAt': pages, 'issue': None}
            for ident, pages in (
                ('goal-1', '第1、2页'), ('goal-2', '第2页'), ('goal-3', '第1， 2页'),
                ('goal-4', '第1,2页'), ('keyPoint', '第1、2、3页'), ('difficultPoint', '第2、3页'),
            )
        ]

    def test_version_two_reviews_only_the_disputed_question_and_replays_with_original_verdicts(self):
        self.question_disagreement_with_chinese_citations()
        raw, pin = self.baseline(speech_context_version=3)
        fields = {'prior_evidence': raw, 'prior_evidence_sha256': pin, 'speech_context_version': 3}
        old_plan = self.plan(**fields)
        self.assertEqual(self.selected(old_plan), [('question_solve', ['q']),
            ('teaching', ['goal-1', 'goal-2', 'goal-3', 'goal-4', 'keyPoint', 'difficultPoint'])])
        plan = self.plan(**fields, teaching_citation_version=2)
        self.assertEqual(plan.requests, old_plan.requests[:1])
        self.assertEqual(plan.input_sha256, old_plan.input_sha256)
        self.assertEqual(len(plan.reused), 10)
        for original in self.verdicts[5:]:
            self.assertEqual(plan.reused['teaching', original['id']], original)
        self.assertEqual(plan.teaching['keyPoint']['citedScenes'], [1, 2, 3])
        corrected = {**self.verdicts[3], 'solved': 'A', 'picturesMatch': True, 'issue': None}
        with patch.object(verify_delta, '_run_requests', return_value=[corrected]) as runner:
            receipt, evidence = verify_delta.run_review(plan)
        runner.assert_called_once_with(plan, 1)
        self.assertEqual(evidence['teachingCitationVersion'], 2)
        self.assertEqual(evidence['prior']['evidenceUtf8'].encode('utf-8'), raw)
        self.assertEqual(evidence['prior']['evidenceSha256'], pin)
        self.assertEqual(receipt['disagreements'], [])
        self.assertEqual(verify_delta.replay(self.body, self.notes, self.media, evidence), receipt)
        without_version = dict(evidence)
        without_version.pop('teachingCitationVersion')
        with self.assertRaisesRegex(ValueError, 'Delta requests do not match'):
            verify_delta.replay(self.body, self.notes, self.media, without_version)
        # Citation v3 is now an explicit opt-in; the next unknown version still rejects.
        for unsupported in (0, 4, '2', True, None):
            with self.subTest(unsupported=unsupported):
                with self.assertRaisesRegex(ValueError, 'Unsupported teaching citation version'):
                    self.plan(teaching_citation_version=unsupported)
                with self.assertRaisesRegex(ValueError, 'Unsupported teaching citation version'):
                    verify_delta.replay(self.body, self.notes, self.media,
                                        {**evidence, 'teachingCitationVersion': unsupported})

    def test_version_two_keeps_ambiguous_citations_and_incomplete_goals_in_review(self):
        self.question_disagreement_with_chinese_citations()
        for verdict, pages in zip(self.verdicts[5:], ('第1至2页', '第2、4页', '第1页，见上', '第1、1页', '第1页', '2, 3')):
            verdict['taughtAt'] = pages
        self.verdicts[-2].update(verdict='weak', issue='Show why the clue works.')
        self.verdicts[-1].update(verdict='missing', issue='No explanation of the combined clues.')
        plan = self.plan(teaching_citation_version=2)
        self.assertEqual(dict(self.selected(plan))['teaching'], list(plan.teaching))
        self.assertTrue(all(item['citedScenes'] is None for item in list(plan.teaching.values())[:4]))
        self.assertTrue(plan.teaching['keyPoint']['priorFailed'])
        self.assertTrue(plan.teaching['difficultPoint']['priorFailed'])
        self.assertEqual(plan.teaching['difficultPoint']['citedScenes'], [2, 3])

    def test_version_two_reviews_cited_scene_changes_and_changed_picture_bytes(self):
        self.question_disagreement_with_chinese_citations()
        self.body['scenes'][0]['actions'][0]['text'] += ' Show the blue card.'
        plan = self.plan(teaching_citation_version=2)
        self.assertEqual(plan.teaching['goal-1']['changedCitedScenes'], [1])
        self.assertTrue(plan.teaching['goal-1']['reviewAgain'])
        self.assertFalse(plan.teaching['goal-2']['reviewAgain'])
        self.prior['scenes'][0]['content'] = {'canvas': slides.canvas([{
            'id': 'exhibit', 'type': 'image', 'src': '/api/classroom-media/stage/media/teaching.png',
        }])}
        self.body = deepcopy(self.prior)
        (self.prior_media / 'teaching.png').write_bytes(b'original slide picture')
        (self.media / 'teaching.png').write_bytes(b'changed slide picture under the same name')
        raw, pin = self.baseline(speech_context_version=3)
        plan = self.plan(prior_evidence=raw, prior_evidence_sha256=pin, speech_context_version=3,
                         teaching_citation_version=2)
        self.assertTrue(plan.teaching['goal-1']['reviewAgain'])
        self.assertIn('goal-1', dict(self.selected(plan))['teaching'])

    def test_legacy_delta_selection_and_replayed_receipt_keep_identical_bytes(self):
        self.question_disagreement_with_chinese_citations()
        plan = self.plan()
        corrected = {**self.verdicts[3], 'solved': 'A', 'picturesMatch': True, 'issue': None}
        with (patch.object(verify_delta, '_run_requests', return_value=[corrected, *self.verdicts[5:]]),
              patch.object(verify_delta, 'datetime', wraps=datetime) as clock):
            clock.now.return_value = datetime.fromisoformat('2026-11-20T01:02:03+00:00')
            receipt, evidence = verify_delta.run_review(plan)
        self.assertNotIn('teachingCitationVersion', evidence)
        self.assertEqual(len(evidence['deltaRequestSha256']), 2)
        # These hashes were captured from the CSV-only tool before introducing v2.
        for name, value, expected in (
            ('delta.json', evidence, 'e57254547dc9c41dae546097ef279901bd0e2b0ace396a52eb03bc1b49c1f430'),
            ('receipt.json', receipt, '9fe860ddf57a6e63b1966c676e4911af6f0b29e9f272b3332463c26b8875920d'),
            ('replayed.json', verify_delta.replay(self.body, self.notes, self.media, evidence),
             '9fe860ddf57a6e63b1966c676e4911af6f0b29e9f272b3332463c26b8875920d'),
        ):
            path = self.root / name
            verify_delta._write_json(path, value)
            self.assertEqual(sha256(path.read_bytes()).hexdigest(), expected)

    def test_current_speech_context_replays_after_an_explicit_downgrade(self):
        self.question_disagreement_with_chinese_citations()
        raw, pin = self.baseline(speech_context_version=3)
        original = verify_delta._verdict_index(
            verify.build_requests(self.prior, self.notes, media=self.prior_media, teaching=True, speech_context_version=3),
            self.verdicts)
        original['question_solve', 'q'] = {**self.verdicts[3], 'solved': 'A', 'picturesMatch': True, 'issue': None}
        for version in (3, 0, 1):
            with self.subTest(version=version):
                plan = self.plan(prior_evidence=raw, prior_evidence_sha256=pin,
                                 speech_context_version=version, teaching_citation_version=2)
                fresh = [original[request['kind'], item['id']]
                         for request in plan.requests for item in request['items']]
                with patch.object(verify_delta, '_run_requests', return_value=fresh) as runner:
                    receipt, evidence = verify_delta.run_review(plan)
                runner.assert_called_once_with(plan, 1)
                self.assertEqual(evidence['speechContextVersion'], version)
                self.assertEqual(receipt['disagreements'], [])
                self.assertEqual(verify_delta.replay(self.body, self.notes, self.media, evidence), receipt)

    def test_cli_rejects_unapproved_current_input_before_claim_or_runner(self):
        raw, pin = self.baseline()
        prior, current, notes, proof = (self.root / name for name in ('prior.json', 'next.json', 'notes.json', 'prior-proof.json'))
        for path, data in ((prior, self.prior), (current, self.body), (notes, self.notes)):
            path.write_text(json.dumps(data))
        proof.write_bytes(raw)
        receipt, evidence = self.root / 'receipt.json', self.root / 'evidence.json'
        args = [
            'run', '--body', str(current), '--notes', str(notes), '--media', str(self.media),
            '--prior-body', str(prior), '--prior-media', str(self.prior_media),
            '--prior-evidence', str(proof), '--prior-evidence-sha256', pin,
            '--out', str(receipt), '--save-evidence', str(evidence), '--expected-input-sha256', '0' * 64,
        ]
        errors = StringIO()
        with patch.object(verify, 'run_requests') as runner, redirect_stderr(errors), self.assertRaises(SystemExit) as status:
            verify_delta.main(args)
        self.assertEqual(status.exception.code, 2)
        self.assertIn('Current input does not match the approved SHA', errors.getvalue())
        runner.assert_not_called()
        self.assertFalse(receipt.exists())
        self.assertFalse(evidence.exists())

    def test_ignores_only_proven_derived_stage_names_and_canvas_ids(self):
        for body, stage in ((self.prior, 'prior-stage'), (self.body, 'next-stage')):
            body['stage']['id'] = stage
            for scene in body['scenes']:
                scene['stageId'] = stage
            slide = body['scenes'][1]
            slide['content'] = {'canvas': slides.canvas([{
                'id': 'exhibit', 'type': 'image', 'src': f'/api/classroom-media/{stage}/media/option.png',
            }])}
            quiz = body['scenes'][2]['content']['questions'][0]
            quiz['optionVisuals']['A']['src'] = f'/api/classroom-media/{stage}/media/option.png'
        selected = dict(self.selected(self.plan()))
        self.assertEqual(selected['teaching'], ['goal-1', 'keyPoint'])
        self.assertNotIn('question_solve', selected)
        canvas = self.body['scenes'][1]['content']['canvas']
        canvas['id'] = 'not-the-compiler-id'
        self.assertIn('goal-2', dict(self.selected(self.plan()))['teaching'])
        canvas['elements'][0]['src'] = '/api/classroom-media/next-stage/media/different.png'
        self.body['scenes'][1]['content']['canvas'] = slides.canvas(canvas['elements'])
        self.assertIn('goal-2', dict(self.selected(self.plan()))['teaching'])

    def test_replay_works_without_original_media_and_rejects_tampering(self):
        receipt, evidence = self.run_fixture()
        (self.prior_media / 'option.png').unlink()
        voiced = deepcopy(self.body)
        voiced['stage']['updatedAt'] = 20
        voiced['scenes'][0]['actions'][0].update(audioId='audio', audioUrl='url')
        replayed = verify_delta.replay(voiced, self.notes, self.media, evidence)
        self.assertEqual(replayed['bodySha256'], verify.body_hash(voiced))
        self.assertEqual(replayed['verifier'], receipt['verifier'])
        damaged = deepcopy(evidence)
        damaged['deltaVerdicts'].append(self.verdicts[1])
        with self.assertRaises(ValueError):
            verify_delta.replay(voiced, self.notes, self.media, damaged)
        damaged = deepcopy(evidence)
        damaged['prior']['pictures']['option.png'] = '0' * 64
        with self.assertRaisesRegex(ValueError, 'prior verifier inputs'):
            verify_delta.replay(voiced, self.notes, self.media, damaged)
        (self.media / 'option.png').write_bytes(b'current picture has changed')
        with self.assertRaisesRegex(ValueError, 'current verifier inputs'):
            verify_delta.replay(voiced, self.notes, self.media, evidence)

    def test_package_rejects_arbitrary_combination_even_if_sidecar_hash_matches(self):
        receipt, evidence = self.run_fixture()
        source, work = self.root / 'source', self.root / 'work'
        source.mkdir()
        work.mkdir()
        self.media.rename(work / 'media')
        for name, data in {
            'official-notes.json': self.notes, 'brief.json': {'goals': self.notes['objectives']},
        }.items():
            (source / name).write_text(json.dumps(data))
        for name, data in {
            'body.json': self.body, 'roster.json': {}, 'audit-receipt.json': {},
            'play-receipt.json': {}, 'draft.json': {'grade': 1},
            'verification.json': receipt, package.VERIFICATION_EVIDENCE: evidence,
        }.items():
            (work / name).write_text(json.dumps(data))

        def pack(name):
            return package.package_lesson(source, work, self.root / name, edition_id='e', revision_id='r',
                                          node_id='n', teacher_code='teacher', author_models=['author'])

        with patch.object(check, 'check_classroom', return_value=[]):
            pack('good')
            evidence['deltaVerdicts'].pop()
            receipt['reusedEvidence']['sha256'] = verify.body_hash(evidence)
            (work / package.VERIFICATION_EVIDENCE).write_text(json.dumps(evidence))
            (work / 'verification.json').write_text(json.dumps(receipt))
            with self.assertRaisesRegex(package.PackageError, 'verification_evidence_changed'):
                pack('bad')
        self.assertFalse((self.root / 'bad').exists())

    def append_fixture(self, *, extra_failure=False):
        second_plan = self.plan()
        second_verdicts = deepcopy(self.fresh)
        second_verdicts[1].update(verdict='weak', issue='Show the color clue aloud.')
        second_verdicts[2].update(taughtAt='1,2')
        if extra_failure:
            second_verdicts[2].update(verdict='weak', issue='Explain the clue again.')
        with patch.object(verify_delta, '_run_requests', return_value=second_verdicts):
            _, second = verify_delta.run_review(second_plan)
        prior = json.dumps(second, ensure_ascii=False, indent=2).encode()
        candidate = deepcopy(self.body)
        candidate['scenes'][0]['actions'][0]['text'] += ' Follow the red edge.'
        candidate['scenes'][0]['actions'][1]['text'] += ' Follow me once.'
        return candidate, prior

    def append_fields(self, candidate, prior):
        requests = verify.build_requests(candidate, self.notes, media=self.media, teaching=True)
        prior_pin = sha256(prior).hexdigest()
        auth = {'schemaVersion': verify_delta.APPEND_AUTHORIZATION_SCHEMA, 'confirmedBy': 'owner',
                'userQuote': 'Review these two additions and this learning goal once.',
                'confirmedAt': json.loads(prior)['ranAt'], 'priorDeltaSha256': prior_pin,
                'canonicalBodySha256': verify.body_hash(verify._evidence_body(candidate)),
                'inputSha256': verify.evidence_input_hash(candidate, requests),
                'speechIds': ['a', 'b'], 'goalId': 'goal-1'}
        return dict(body=candidate, notes=self.notes, media=self.media, prior_body=self.body,
                    prior_notes=self.notes, prior_media=self.prior_media, prior_evidence=prior,
                    prior_evidence_sha256=prior_pin, append_authorization=auth)

    def test_append_only_uses_real_second_round_and_replays_for_packaging(self):
        body, prior = self.append_fixture()
        fields = self.append_fields(body, prior)
        plan = verify_delta.plan_review(**fields)
        self.assertEqual(self.selected(plan), [('speech', ['a', 'b']), ('teaching', ['goal-1'])])
        self.assertEqual(plan.reused['teaching', 'keyPoint']['taughtAt'], '1,2')
        self.assertFalse(any(request['images'] for request in plan.requests))
        self.assertIn('Count every object once.', plan.requests[-1]['prompt'])
        new_verdicts = [deepcopy(self.verdicts[i]) for i in (0, 1, 5)]
        with patch.object(verify_delta, '_run_requests', return_value=new_verdicts) as runner:
            receipt, evidence = verify_delta.run_review(plan)
        runner.assert_called_once()
        self.assertEqual(receipt['disagreements'], [])
        self.assertEqual(evidence['appendAuthorization'], fields['append_authorization'])
        self.assertEqual(verify_delta.replay(body, self.notes, self.media, evidence), receipt)

        voiced = deepcopy(body)
        voiced['scenes'][0]['actions'][0].update(audioId='voice-id', audioUrl='voice-url')
        voiced_receipt = verify_delta.replay(voiced, self.notes, self.media, evidence)
        self.assertEqual(voiced_receipt['bodySha256'], verify.body_hash(voiced))
        (self.root / package.VERIFICATION_EVIDENCE).write_text(json.dumps(evidence))
        # The package uses work/media; expose the already verified fixture under that normal name.
        self.media.rename(self.root / 'media')
        package._check_verification_evidence(self.root, voiced, self.notes, voiced_receipt)
        voiced_receipt['goalsChecked'] += 1
        with self.assertRaisesRegex(package.PackageError, 'does not reconstruct'):
            package._check_verification_evidence(self.root, voiced, self.notes, voiced_receipt)

    def test_append_only_rejects_deletion_replacement_or_other_content_changes(self):
        body, prior = self.append_fixture()
        for change in ('remove', 'replace', 'empty', 'third-speech', 'quiz', 'title'):
            with self.subTest(change=change):
                candidate = deepcopy(body)
                actions = candidate['scenes'][0]['actions']
                if change == 'remove':
                    actions.pop()
                elif change == 'replace':
                    actions[0]['text'] = 'Replace the approved prefix.'
                elif change == 'empty':
                    actions[0]['text'] = self.body['scenes'][0]['actions'][0]['text'] + ' '
                elif change == 'third-speech':
                    candidate['scenes'][1]['actions'][0]['text'] += ' An unapproved sentence.'
                elif change == 'quiz':
                    candidate['scenes'][2]['content']['questions'][0]['analysis'] = 'Different analysis.'
                else:
                    candidate['scenes'][0]['title'] = 'Different page title.'
                with self.assertRaisesRegex(ValueError, 'Append-only review'):
                    verify_delta.plan_review(**self.append_fields(candidate, prior))

    def test_append_only_rejects_wrong_authority_extra_unresolved_item_and_image_changes(self):
        body, prior = self.append_fixture()
        fields = self.append_fields(body, prior)
        for field in ('priorDeltaSha256', 'inputSha256', 'canonicalBodySha256', 'confirmedBy', 'userQuote'):
            with self.subTest(field=field):
                invalid = {**fields['append_authorization'], field: ''}
                with self.assertRaisesRegex(ValueError, 'authorization does not match'):
                    verify_delta.plan_review(**{**fields, 'append_authorization': invalid})
        with self.assertRaisesRegex(ValueError, 'scope comes exclusively'):
            verify_delta.plan_review(**fields, extra_goals=('keyPoint',))
        with self.assertRaisesRegex(ValueError, 'original first-round'):
            verify_delta.plan_review(**{**fields, 'append_authorization': None})
        bad_body, bad_prior = self.append_fixture(extra_failure=True)
        with self.assertRaisesRegex(ValueError, 'only unresolved prior item'):
            verify_delta.plan_review(**self.append_fields(bad_body, bad_prior))
        (self.media / 'option.png').write_bytes(b'changed picture')
        with self.assertRaisesRegex(ValueError, 'unchanged quiz pictures'):
            verify_delta.plan_review(**self.append_fields(body, prior))

    def test_append_only_rejects_tampered_historical_or_current_request_and_records_disagreement(self):
        body, prior = self.append_fixture()
        fields = self.append_fields(body, prior)
        bad_prior = json.loads(prior)
        bad_prior['deltaRequestSha256'][0] = '0' * 64
        with self.assertRaisesRegex(ValueError, 'Delta requests do not match'):
            verify_delta.plan_review(**self.append_fields(body, json.dumps(bad_prior).encode()))
        plan = verify_delta.plan_review(**fields)
        verdicts = [deepcopy(self.verdicts[i]) for i in (0, 1, 5)]
        verdicts[-1].update(verdict='weak', issue='The new example still needs guidance.', taughtAt='无')
        with patch.object(verify_delta, '_run_requests', return_value=verdicts):
            receipt, evidence = verify_delta.run_review(plan)
        self.assertEqual([row['id'] for row in receipt['disagreements']], ['goal-1'])
        self.assertEqual(evidence['deltaVerdicts'][-1]['taughtAt'], '无')
        verdicts[-1].update(verdict='missing', issue='No model example.', taughtAt='')
        with patch.object(verify_delta, '_run_requests', return_value=verdicts):
            rejected, saved = verify_delta.run_review(plan)
        self.assertEqual([row['id'] for row in rejected['disagreements']], ['goal-1'])
        self.assertEqual(saved['deltaVerdicts'][-1]['taughtAt'], '')
        tampered = deepcopy(evidence)
        tampered['deltaRequestSha256'][0] = '0' * 64
        with self.assertRaisesRegex(ValueError, 'requests or timestamp'):
            verify_delta.replay(body, self.notes, self.media, tampered)
        tampered = deepcopy(evidence)
        tampered['deltaVerdicts'][-1].update(verdict='taught', issue=None, taughtAt='2')
        with self.assertRaisesRegex(ValueError, 'invalid teaching citations'):
            verify_delta.replay(body, self.notes, self.media, tampered)
        save_received = Mock()
        with patch.object(verify_delta, '_run_requests', return_value=tampered['deltaVerdicts']):
            with self.assertRaisesRegex(ValueError, 'invalid teaching citations'):
                verify_delta.run_review(plan, save_received=save_received)
        save_received.assert_called_once()
        self.assertEqual(save_received.call_args.args[0]['deltaVerdicts'], tampered['deltaVerdicts'])
        plan.requests[0]['prompt'] += ' Changed after the approved plan.'
        with patch.object(verify_delta, '_run_requests') as runner:
            with self.assertRaisesRegex(ValueError, 'plan changed before submission'):
                verify_delta.run_review(plan)
        runner.assert_not_called()

    def test_append_only_cli_claim_prevents_a_second_submission(self):
        body, prior = self.append_fixture()
        fields = self.append_fields(body, prior)
        candidate, previous, notes, evidence, owner = (
            self.root / name for name in ('next.json', 'previous.json', 'notes.json', 'old-delta.json', 'owner.json'))
        for path, data in ((candidate, body), (previous, self.body), (notes, self.notes),
                           (owner, fields['append_authorization'])):
            path.write_text(json.dumps(data))
        evidence.write_bytes(prior)
        auth = fields['append_authorization']
        args = ['run', '--body', str(candidate), '--media', str(self.media), '--notes', str(notes),
                '--prior-body', str(previous), '--prior-media', str(self.prior_media),
                '--prior-evidence', str(evidence), '--prior-evidence-sha256', auth['priorDeltaSha256'],
                '--append-authorization', str(owner), '--expected-input-sha256', auth['inputSha256']]
        fresh = [deepcopy(self.verdicts[i]) for i in (0, 1, 5)]
        def output_args(name):
            return ['--out', str(self.root / f'{name}-receipt.json'),
                    '--save-evidence', str(self.root / f'{name}-evidence.json')]
        with patch.object(verify_delta, '_run_requests', return_value=fresh) as runner:
            self.assertEqual(verify_delta.main(args + output_args('first')), 0)
            with redirect_stderr(StringIO()) as errors, self.assertRaises(SystemExit) as status:
                verify_delta.main(args + output_args('second'))
            self.assertEqual(status.exception.code, 2)
            self.assertIn('already been claimed', errors.getvalue())
        runner.assert_called_once()
        self.assertFalse((self.root / 'second-evidence.json').exists())

    def presentation_fixture(self):
        art = b'content-addressed slide picture'
        self.slide_picture = 'pic-' + sha256(art).hexdigest() + '.png'
        for media in (self.prior_media, self.media):
            (media / self.slide_picture).write_bytes(art)
        for body in (self.prior, self.body):
            for n, scene in enumerate(body['scenes'][:2]):
                scene['content'] = {'canvas': slides.canvas([
                    {'id': 'left', 'type': 'text', 'content': 'Left'},
                    {'id': 'right', 'type': 'text', 'content': 'Right'},
                    {'id': 'illustration', 'type': 'image',
                     'src': '/api/classroom-media/stage/media/' + self.slide_picture},
                ])}
                scene['actions'][0:0] = [
                    {'id': f'{n}-left', 'type': 'spotlight', 'elementId': 'left'},
                    {'id': f'{n}-right', 'type': 'spotlight', 'elementId': 'right'},
                ]
        return self.run_fixture()

    @staticmethod
    def swap(body, index=0):
        result = deepcopy(body)
        first, second = result['scenes'][index]['actions'][:2]
        first['elementId'], second['elementId'] = second['elementId'], first['elementId']
        return result

    def test_rebinds_only_a_proven_in_scene_spotlight_swap_to_the_new_body(self):
        prior_receipt, evidence = self.presentation_fixture()
        original_proof = deepcopy(evidence)
        current = self.swap(self.body)
        with patch.object(verify, 'run_requests') as runner:
            receipt = verify_delta.replay(current, self.notes, self.media, evidence)
            self.assertEqual(verify_delta.replay(self.body, self.notes, self.media, evidence), prior_receipt)
        runner.assert_not_called()
        self.assertEqual(evidence, original_proof)
        self.assertEqual(receipt['bodySha256'], verify.body_hash(current))
        self.assertNotEqual(receipt['bodySha256'], prior_receipt['bodySha256'])
        self.assertEqual(receipt['disagreements'], prior_receipt['disagreements'])
        self.assertEqual(receipt['reusedEvidence']['sha256'], prior_receipt['reusedEvidence']['sha256'])
        self.assertEqual(receipt['reusedEvidence']['presentationRebind']['sceneId'], 'scene-a')

        work = self.root / 'work'
        work.mkdir()
        self.media.rename(work / 'media')
        (work / package.VERIFICATION_EVIDENCE).write_text(json.dumps(evidence))
        package._check_verification_evidence(work, current, self.notes, receipt)
        forged = deepcopy(receipt)
        forged['reusedEvidence']['presentationRebind']['sceneId'] = 'scene-b'
        with self.assertRaisesRegex(package.PackageError, 'verification_evidence_changed'):
            package._check_verification_evidence(work, current, self.notes, forged)

    def test_rebind_rejects_non_swap_deleted_invalid_and_cross_scene_actions(self):
        _, evidence = self.presentation_fixture()
        invalid = self.swap(self.body)
        invalid['scenes'][0]['actions'][0]['elementId'] = 'missing'
        deleted = self.swap(self.body)
        deleted['scenes'][0]['actions'].pop(0)
        reordered = self.swap(self.body)
        reordered['scenes'][0]['actions'].reverse()
        cross_scene = deepcopy(self.body)
        cross_scene['scenes'][0]['actions'][0]['elementId'] = 'right'
        cross_scene['scenes'][1]['actions'][1]['elementId'] = 'left'
        moved_both = self.swap(self.swap(self.body), index=1)
        other_field = self.swap(self.body)
        other_field['scenes'][0]['actions'][0]['type'] = 'laser'
        for altered in (invalid, deleted, reordered, cross_scene, moved_both, other_field):
            with self.subTest(altered=altered), self.assertRaises(ValueError):
                verify_delta.replay(altered, self.notes, self.media, evidence)

    def test_rebind_rejects_spoken_text_quiz_picture_and_original_proof_changes(self):
        _, evidence = self.presentation_fixture()
        narration = self.swap(self.body)
        narration['scenes'][0]['actions'][2]['text'] = 'Different spoken instructions.'
        quiz = self.swap(self.body)
        quiz['scenes'][2]['content']['questions'][0]['answer'] = ['B']
        altered_canvas = self.swap(self.body)
        altered_canvas['scenes'][0]['content']['canvas']['elements'][0]['content'] = 'Different visual text'
        for altered in (narration, quiz, altered_canvas):
            with self.assertRaises(ValueError):
                verify_delta.replay(altered, self.notes, self.media, evidence)
        broken = deepcopy(evidence)
        broken['deltaVerdicts'].pop()
        with self.assertRaises(ValueError):
            verify_delta.replay(self.swap(self.body), self.notes, self.media, broken)
        picture = self.media / self.slide_picture
        original = picture.read_bytes()
        picture.write_bytes(b'changed slide image under the same content-addressed name')
        with self.assertRaisesRegex(ValueError, 'Presentation media differs'):
            verify_delta.replay(self.swap(self.body), self.notes, self.media, evidence)
        picture.write_bytes(original)
        (self.media / 'option.png').write_bytes(b'changed quiz image')
        with self.assertRaises(ValueError):
            verify_delta.replay(self.swap(self.body), self.notes, self.media, evidence)
