"""Exercise the G7 owner-decision path with offline independent-review fixtures."""
from contextlib import nullcontext, redirect_stdout
from copy import deepcopy
from hashlib import sha256
from io import BytesIO, StringIO
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import Mock, patch

from PIL import Image

from content import g7_owner_decisions as g7
from content.courseware_release import ADJUDICATED_LIGHT_SCHEMA, validate_light_release
from courseware.tools import check, package, post_publish, verify, verify_delta
from services.course_archive_exporter import CourseArchiveError, CourseArchiveExporter
from services.courseware_publish_service import CoursewarePublishService
from tests.test_courseware_publish_service import snapshot, write_lesson
from tests.test_courseware_release import refresh_receipts, sample_inputs
from tools import courseware_backup


def raw_json(value):
    return (json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode('utf-8')


class CoursewareOwnerDecisionsTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory(dir=os.environ['TMPDIR'])
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name).resolve()
        self.work = self.root / 'build'
        self.source = self.root / 'source'
        self.source.mkdir()
        self.inputs = sample_inputs()
        self.inputs['brief']['goals'] = self.inputs['notes']['objectives']
        prior_name = next(name for name in self.inputs['media'] if name.endswith('.png'))
        png = BytesIO()
        Image.new('RGB', (16, 16), '#e6ac31').save(png, 'PNG')
        picture = png.getvalue()
        picture_name = sha256(picture).hexdigest() + '.png'
        for question in self.inputs['body']['scenes'][1]['content']['questions']:
            for visual in question['optionVisuals'].values():
                visual['src'] = visual['src'].replace(prior_name, picture_name)
        self.inputs['media'].pop(prior_name)
        self.inputs['media'][picture_name] = picture
        refresh_receipts(self.inputs)
        self.decisions = self.work / g7.FILENAME
        self.repository = Mock()
        self.service = CoursewarePublishService(self.repository, classroom_directory=self.root / 'classrooms',
                                                manifest=self.inputs['manifest'])

    def write_review(self, findings=('speech-1',), *, prevoice=False, batch_size=40):
        write_lesson(self.work, self.inputs)
        (self.work / 'draft.json').write_bytes(raw_json({'grade': 1}))
        for filename in ('official-notes.json', 'brief.json'):
            (self.source / filename).write_bytes((self.work / filename).read_bytes())
        body = json.loads((self.work / 'body.json').read_bytes())
        notes = json.loads((self.work / 'official-notes.json').read_bytes())
        media = self.work / 'media'
        reviewed_body = deepcopy(body)
        if prevoice:
            for action in reviewed_body['scenes'][0]['actions']:
                action.pop('audioUrl')
            for question in reviewed_body['scenes'][1]['content']['questions']:
                question.pop('questionAudioUrl')
            (self.work / g7.REVIEWED_BODY_FILENAME).write_bytes(raw_json({'body': reviewed_body, 'lines': []}))
        requests = verify.build_requests(reviewed_body, notes, media=media, teaching=True,
                                         speech_context_version=3, batch_size=batch_size)
        answers = {q['id']: q['answer'] for q in body['scenes'][1]['content']['questions']}
        verdicts = []
        for request in requests:
            for item in request['items']:
                ident, kind = item['id'], request['kind']
                verdict = {'id': ident, 'issue': None}
                if kind == 'speech':
                    verdict.update(ok=ident not in findings, issue='A model finding. 原文\n细节。' if ident in findings else None)
                elif kind == 'question_solve':
                    verdict.update(solved=answers[ident][0], skillMatchesObjectives=True, picturesMatch=True)
                elif kind == 'question_analysis':
                    verdict.update(analysisOk=True)
                else:
                    verdict.update(verdict='taught', taughtAt='第1页')
                verdicts.append(verdict)
        actor = self.inputs['verification']['verifier']
        receipt = verify.build_receipt(reviewed_body, notes, requests, verdicts, answers,
            model=actor['model'], effort=actor['effort'], ran_at=actor['ranAt'])
        evidence = {'schemaVersion': verify.EVIDENCE_SCHEMA, 'inputSha256': verify.evidence_input_hash(reviewed_body, requests),
                    'reviewedBodySha256': receipt['bodySha256'], 'notesSha256': receipt['notesSha256'],
                    **actor, 'verdicts': verdicts, 'speechContextVersion': 3}
        if prevoice:
            (self.work / g7.ORIGINAL_VERIFICATION_FILENAME).write_bytes(raw_json(receipt))
            current_requests = verify.build_requests(body, notes, media=media, teaching=True,
                                                     speech_context_version=3, batch_size=batch_size)
            receipt = verify.verification_from_evidence(body, notes, current_requests, answers, evidence,
                                                       model=actor['model'], effort=actor['effort'])
        (self.work / 'verification.json').write_bytes(raw_json(receipt))
        (self.work / g7.EVIDENCE_FILENAME).write_bytes(raw_json(evidence))
        return receipt

    def bind(self, findings, *, upheld=(), reviewed_body=False):
        names = {'body': 'body.json', 'notes': 'official-notes.json', 'verification': 'verification.json',
                 'evidence': g7.EVIDENCE_FILENAME}
        files = {field: sha256((self.work / names[key]).read_bytes()).hexdigest()
                 for key, field in g7.FILE_HASH_FIELDS.items()}
        if reviewed_body:
            original_names = {'sourceBody': g7.REVIEWED_BODY_FILENAME, 'originalVerification': g7.ORIGINAL_VERIFICATION_FILENAME}
            files.update({field: sha256((self.work / original_names[key]).read_bytes()).hexdigest()
                          for key, field in g7.ORIGINAL_FILE_HASH_FIELDS.items()})
        record = {'schemaVersion': g7.SCHEMA, 'identity': {key: self.inputs['identity'][key] for key in g7.IDENTITY_FIELDS},
                  'files': files, 'decisions': [
                      {'kind': issue['kind'], 'id': issue['id'], 'issueSha256': g7.issue_sha256(issue['issue']),
                       'decision': 'upheld' if issue['id'] in upheld else 'dismissed_as_misread',
                       'confirmedBy': 'owner', 'userQuote': 'Keep this exact wording.', 'reason': 'The fixture is a generic example.',
                       'confirmedAt': '2026-11-03T11:30:00+08:00'} for issue in findings]}
        self.decisions.write_bytes(raw_json(record))
        return record

    def pack(self, dest):
        identity = self.inputs['identity']
        return package.package_lesson(self.source, self.work, dest, edition_id=identity['editionId'],
            revision_id=identity['revisionId'], node_id=identity['nodeId'], teaching_revision=identity['teachingRevision'],
            teacher_code=identity['teacherCode'], author_models=identity['authorModels'], confirmation=self.inputs['confirmation'],
            g7_owner_decisions_path=self.decisions)

    def test_full_prevoice_replay_package_and_portable_restore_preserve_original_files(self):
        verification = self.write_review(prevoice=True)
        self.assertNotEqual(verification['bodySha256'], verification['reusedEvidence']['reviewedBodySha256'])
        self.bind(verification['disagreements'], reviewed_body=True)
        original = snapshot(self.work)
        publication = self.root / 'package'
        with patch.object(verify, 'run_requests', side_effect=AssertionError('No model calls during adjudication')):
            self.pack(publication)
            report = self.service.check(publication)
        self.assertTrue(report['ok'], report)
        self.assertEqual(snapshot(self.work), original)
        self.repository.transaction.assert_not_called()
        for name in ('body.json', 'official-notes.json', 'verification.json', g7.EVIDENCE_FILENAME,
                     g7.REVIEWED_BODY_FILENAME, g7.ORIGINAL_VERIFICATION_FILENAME, g7.FILENAME):
            self.assertEqual((publication / name).read_bytes(), original[name])
        prepared = report['prepared']
        frozen = prepared['frozen']
        self.assertEqual(frozen['coursewareLight']['schemaVersion'], ADJUDICATED_LIGHT_SCHEMA)
        self.assertEqual(frozen['verificationAdjudication']['verification'], verification)
        self.assertEqual(frozen['verificationAdjudication']['originalVerification'],
                         json.loads(original[g7.ORIGINAL_VERIFICATION_FILENAME]))
        self.assertEqual(report['gates']['G7']['reviewMode'], 'owner_adjudicated')
        self.assertEqual(report['gates']['G7']['modelDisagreements'], 1)
        self.assertTrue(report['gates']['G7']['passed'])
        self.assertIn('owner adjudicated all 1 model findings', prepared['review']['basis'])
        self.assertIn('Release verification receipt sha256', prepared['review']['basis'])
        self.assertEqual(validate_light_release(prepared, self.inputs['manifest']), [])
        CourseArchiveExporter._validate_light_release(frozen)
        broken = deepcopy(frozen)
        broken['verificationAdjudication']['decisions']['decisions'][0]['reason'] = 'Changed after publication.'
        with self.assertRaisesRegex(CourseArchiveError, 'light_release_owner_decisions_invalid'):
            CourseArchiveExporter._validate_light_release(broken)

        backup = self.root / 'backup'
        receipt = courseware_backup.create_backup(courseware_backup.build_plan(self.root, ['package']), backup)
        recovery = self.root / 'recovery'
        recovery.mkdir()
        with patch.object(post_publish, 'ROOT', self.root):
            restored = post_publish.verify_restore(backup, recovery, {'archiveSha256': receipt['sha256'],
                'releaseSha256': prepared['release']['sha256']}, publication, self.service.check)
        self.assertTrue(restored['portableRestore'])
        self.assertEqual(snapshot(recovery / 'restored' / 'package'), snapshot(publication))

    def test_no_decision_and_partial_or_upheld_decisions_remain_blocked(self):
        review = self.write_review(('speech-1', 'speech-2'))
        default = self.service.check(self.work)
        self.assertFalse(default['ok'])
        self.assertEqual(default['errors'], ['verification_invalid'])
        for findings, upheld in ((review['disagreements'][:1], ()), (review['disagreements'], ('speech-2',))):
            self.bind(findings, upheld=upheld)
            report = self.service.check(self.work)
            self.assertEqual(report['errors'], ['g7_owner_disagreements_remain'])
            self.assertEqual([item['detail'] for item in report['issues'] if item['code'] == 'verification_disagreements'],
                             ['Still blocking speech speech-2: A model finding. 原文\n细节。'])
            with self.assertRaisesRegex(package.PackageError, 'gates_failed'):
                self.pack(self.root / 'blocked-package')

    def test_file_bytes_scope_item_and_waiver_rejection(self):
        review = self.write_review()
        good = self.bind(review['disagreements'])
        for name in ('body.json', 'official-notes.json', 'verification.json', g7.EVIDENCE_FILENAME):
            path = self.work / name
            raw = path.read_bytes()
            path.write_bytes(raw + b' ')
            self.assertEqual(self.service.check(self.work)['errors'], ['g7_owner_decision_file_changed'])
            path.write_bytes(raw)
        for field, value, reason in (
                ('issueSha256', '0' * 64, 'g7_owner_decision_unknown_or_duplicate'),
                ('confirmedAt', '2026-11-03T11:30:00', 'g7_owner_decision_time_invalid'),
                ('userQuote', '', 'g7_owner_decision_invalid'),
                ('reason', ' ', 'g7_owner_decision_invalid'),
                ('confirmedBy', 'agent', 'g7_owner_decision_invalid')):
            record = deepcopy(good)
            record['decisions'][0][field] = value
            self.decisions.write_bytes(raw_json(record))
            self.assertEqual(self.service.check(self.work)['errors'], [reason])
        record = deepcopy(good)
        record['identity']['teachingRevision'] = '2'
        self.decisions.write_bytes(raw_json(record))
        self.assertEqual(self.service.check(self.work)['errors'], ['g7_owner_decision_scope_changed'])
        record = deepcopy(good)
        record['decisions'].append(deepcopy(record['decisions'][0]))
        self.decisions.write_bytes(raw_json(record))
        self.assertEqual(self.service.check(self.work)['errors'], ['g7_owner_decision_unknown_or_duplicate'])
        self.decisions.write_bytes(raw_json(good))
        (self.work / 'owner-waiver.json').write_bytes(b'{}')
        self.assertEqual(self.service.check(self.work)['errors'], ['g7_owner_decisions_conflict_with_waiver'])
        with self.assertRaisesRegex(ValueError, 'g7_owner_decisions_conflict_with_waiver'):
            self.service.publish(self.work, apply=True)
        self.repository.transaction.assert_not_called()

    def test_scope_bound_receipt_still_replays_and_requires_independence_and_g6(self):
        review = self.write_review(prevoice=True)
        self.bind(review['disagreements'])
        self.assertEqual(self.service.check(self.work)['errors'], ['g7_owner_decision_original_review_required'])
        self.bind(review['disagreements'], reviewed_body=True)
        self.assertTrue(self.service.check(self.work)['ok'])
        original_receipt_path = self.work / g7.ORIGINAL_VERIFICATION_FILENAME
        original_receipt = original_receipt_path.read_bytes()
        original_receipt_path.write_bytes(original_receipt + b' ')
        self.assertEqual(self.service.check(self.work)['errors'], ['g7_owner_decision_file_changed'])
        original_receipt_path.write_bytes((self.work / 'verification.json').read_bytes())
        self.bind(review['disagreements'], reviewed_body=True)
        self.assertEqual(self.service.check(self.work)['errors'], ['g7_owner_decision_original_review_changed'])
        original_receipt_path.write_bytes(original_receipt)
        original_review_path = self.work / g7.REVIEWED_BODY_FILENAME
        original_review_body = original_review_path.read_bytes()
        original_review_path.write_bytes((self.work / 'body.json').read_bytes())
        self.bind(review['disagreements'], reviewed_body=True)
        self.assertIn('g7_owner_decision_reviewed_body_changed', self.service.check(self.work)['errors'][0])
        original_review_path.write_bytes(original_review_body)

        evidence_path = self.work / g7.EVIDENCE_FILENAME
        evidence = json.loads(evidence_path.read_bytes())
        original_evidence = evidence_path.read_bytes()
        evidence['verdicts'].pop()
        evidence_path.write_bytes(raw_json(evidence))
        self.bind(review['disagreements'], reviewed_body=True)
        self.assertIn('Verdict count differs', self.service.check(self.work)['errors'][0])
        evidence_path.write_bytes(original_evidence)
        self.bind(review['disagreements'], reviewed_body=True)

        identity_path = self.work / 'identity.json'
        identity = json.loads(identity_path.read_bytes())
        original_identity = identity_path.read_bytes()
        identity['authorModels'].append(review['verifier']['model'].upper())
        identity_path.write_bytes(raw_json(identity))
        self.assertEqual(self.service.check(self.work)['errors'], ['verification_not_independent'])
        identity_path.write_bytes(original_identity)
        play_path = self.work / 'play-receipt.json'
        play_path.write_bytes(raw_json({**self.inputs['playReceipt'], 'ok': False}))
        self.assertEqual(self.service.check(self.work)['errors'], ['play_receipt_invalid'])

    def test_check_cli_and_publisher_dry_run_use_the_same_explicit_decision(self):
        review = self.write_review()
        self.bind(review['disagreements'])
        argv = ['check', '--body', str(self.work / 'body.json'), '--notes', str(self.work / 'official-notes.json'),
                '--roster', str(self.work / 'roster.json'), '--receipt', str(self.work / 'audit-receipt.json'),
                '--play-receipt', str(self.work / 'play-receipt.json'), '--verification', str(self.work / 'verification.json'),
                '--identity', str(self.work / 'identity.json'), '--g7-owner-decisions', str(self.decisions),
                '--grade', '1', '--json', '--require-all']
        stdout = StringIO()
        with patch('sys.argv', argv), redirect_stdout(stdout):
            self.assertEqual(check.main(), 0)
        self.assertIn('verification_owner_adjudicated', [entry['code'] for entry in json.loads(stdout.getvalue())])
        connection = Mock()
        connection.execute.return_value.fetchall.return_value = []
        self.repository.transaction.return_value = nullcontext(connection)
        self.repository.get_build.return_value = None
        before = snapshot(self.root)
        plan = self.service.publish(self.work)
        report = self.service.check(self.work)
        self.assertTrue(plan['ok'])
        self.assertFalse(plan['applied'])
        self.assertEqual(plan['releaseSha256'], report['prepared']['release']['sha256'])
        self.assertEqual(snapshot(self.root), before)

    def test_existing_explicit_decision_time_can_be_preserved_with_a_fresh_binding(self):
        review = self.write_review()
        record = self.bind(review['disagreements'])
        record['decisions'][0]['confirmedAt'] = '2026-11-03T10:00:00+08:00'
        self.decisions.write_bytes(raw_json(record))
        report = self.service.check(self.work)
        self.assertTrue(report['ok'], report)
        self.assertEqual(report['prepared']['frozen']['verificationAdjudication']['decisions'], record)

    def test_direct_evidence_can_replay_its_recorded_nondefault_batch_size(self):
        review = self.write_review(prevoice=True, batch_size=3)
        record = self.bind(review['disagreements'], reviewed_body=True)
        self.assertIn('Lesson or verifier inputs differ', self.service.check(self.work)['errors'][0])
        record['verificationBatchSize'] = 3
        self.decisions.write_bytes(raw_json(record))
        self.assertTrue(self.service.check(self.work)['ok'])
        record['verificationBatchSize'] = 2
        self.decisions.write_bytes(raw_json(record))
        self.assertIn('Lesson or verifier inputs differ', self.service.check(self.work)['errors'][0])

    def test_delta_review_rebind_keeps_its_original_receipt_and_findings(self):
        self.write_review(prevoice=True)
        body_path = self.work / g7.REVIEWED_BODY_FILENAME
        prior = json.loads(body_path.read_bytes())['body']
        current = deepcopy(prior)
        text = '再仔细看右边的两个物品，也逐个数清楚。'
        current['scenes'][0]['actions'][2]['text'] = text
        self.inputs['body']['scenes'][0]['actions'][2]['text'] = text
        refresh_receipts(self.inputs)
        write_lesson(self.work, self.inputs)
        notes = json.loads((self.work / 'official-notes.json').read_bytes())
        media = self.work / 'media'
        evidence_path = self.work / g7.EVIDENCE_FILENAME
        prior_evidence = evidence_path.read_bytes()
        actor = self.inputs['verification']['verifier']
        model_args = {'model': actor['model'], 'effort': actor['effort']}
        prior_requests = verify.build_requests(prior, notes, media=media, teaching=True, speech_context_version=3)
        indexed = dict(zip(((request['kind'], item['id']) for request in prior_requests for item in request['items']),
                           json.loads(prior_evidence)['verdicts']))
        plan = verify_delta.plan_review(body=current, notes=notes, media=media, prior_body=prior, prior_notes=notes,
            prior_media=media, prior_evidence=prior_evidence, prior_evidence_sha256=sha256(prior_evidence).hexdigest(),
            **model_args)
        verdicts = [indexed[request['kind'], item['id']] for request in plan.requests for item in request['items']]
        with patch.object(verify_delta, '_run_requests', return_value=verdicts):
            original, evidence = verify_delta.run_review(plan)
        voiced = json.loads((self.work / 'body.json').read_bytes())
        verification = verify_delta.replay(voiced, notes, media, evidence, **model_args)
        body_path.write_bytes(raw_json(current))
        (self.work / g7.ORIGINAL_VERIFICATION_FILENAME).write_bytes(raw_json(original))
        evidence_path.write_bytes(raw_json(evidence))
        (self.work / 'verification.json').write_bytes(raw_json(verification))
        self.bind(verification['disagreements'], reviewed_body=True)
        result = self.service.check(self.work)
        self.assertTrue(result['ok'], result)
        stored = result['prepared']['frozen']['verificationAdjudication']
        self.assertEqual(stored['originalVerification'], original)
        self.assertEqual(stored['verification']['disagreements'], original['disagreements'])


if __name__ == '__main__':
    unittest.main()
