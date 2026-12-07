import copy
from contextlib import nullcontext
import io
import json
from pathlib import Path
import shutil
import tempfile
import unittest
from unittest.mock import MagicMock, patch
import wave

from courseware.tools import build, marked_classroom_voice as voice
from courseware.tools.tests.test_marked_pronunciation_dispatch import BINDING, NoNetworkTransport


class ClassroomVoiceTests(unittest.TestCase):
    def setUp(self):
        scratch = tempfile.TemporaryDirectory()
        self.addCleanup(scratch.cleanup)
        self.work = Path(scratch.name).resolve()
        self.media = self.work / 'media'
        self.media.mkdir()
        self.store = self.work / 'receipts'
        body = {'stage': {'id': 'phonics-test', 'generatedAgentConfigs': [{'id': 'teacher', 'role': 'teacher'}]},
                'scenes': [
                    {'id': 'scene-lesson', 'type': 'slide',
                     'actions': [{'id': 'first', 'type': 'speech', 'text': '请听 ǐ。'}]},
                    {'id': 'scene-quiz', 'type': 'quiz', 'content': {'questions': [{'id': 'q'}]},
                     'actions': [{'id': 'ask', 'type': 'speech', 'text': '看图再选。'}]},
                ]}
        self.draft = {'body': body, 'questionAudio': {'q': 'ask'},
                      'lines': [{'id': a['id'], 'text': a['text']} for s in body['scenes'] for a in s['actions']]}
        self.plan = voice.plan_for_draft(self.draft, BINDING, 'a' * 64, '1')

    def stage_proofs(self):
        approval = self.approval()
        proofs, self.files = [], {}
        for index, row in enumerate(self.plan['rows']):
            body_hash = row['providerBodySha256']
            folder = self.store / body_hash
            folder.mkdir(parents=True)
            identifier = f'00000001-0000-0000-0000-00000000000{index}'
            (folder / 'provider-request.json').write_bytes(voice.marked.transport_tools.json_bytes(
                self.plan['requestsBySha256'][body_hash]))
            endpoint = 'https://dashscope.aliyuncs.com/api/v1/services/audio/tts/SpeechSynthesizer'
            (folder / 'provider-response.json').write_bytes(voice.marked.transport_tools.json_bytes({
                'request_id': identifier,
                'output': {'finish_reason': 'stop', 'audio': {'id': 'audio_' + identifier, 'url': (
                    'http://dashscope-result-bj.oss-cn-beijing.aliyuncs.com/'
                    'prod/cosyvoice-v3-flash/20261027/12345/' + identifier + '.wav?Signature=fixture')}},
                'usage': {'characters': 1},
            }))
            data = io.BytesIO()
            with wave.open(data, 'wb') as output:
                output.setparams((1, 2, 24000, 0, 'NONE', 'not compressed'))
                output.writeframes(bytes([0, index + 1]) * 1200)
            wav = folder / 'pronunciation.wav'
            wav.write_bytes(data.getvalue())
            (folder / 'provider-original.wav').write_bytes(data.getvalue())
            wav_hash = voice.file_sha(wav)
            filename = f'tts-{row["actionId"]}-{wav_hash}.wav'
            (self.media / filename).write_bytes(data.getvalue())
            self.files[row['actionId']] = filename
            receipt = folder / 'receipt.json'
            claim = {
                'schemaVersion': voice.marked.RECEIPT_SCHEMA, 'binding': BINDING,
                'planSha256': self.plan['sha256'], 'lessonSha256': self.plan['lessonSha256'],
                'policyVersion': self.plan['policyVersion'], 'authorizationSha256': approval['sha256'],
                'endpoint': endpoint, 'postAttempts': 1, 'nativeSpeakerListeningRequired': bool(row['symbols']),
                'formalUseAllowed': False, 'providerBodySha256': body_hash,
            }
            (folder / 'intent.json').write_bytes(voice.marked.transport_tools.json_bytes(
                {**claim, 'status': 'post_claimed'}))
            (folder / 'authorization.json').write_bytes(voice.marked.transport_tools.json_bytes(approval))
            _, validation = voice.marked.transport_tools.normalize_wav(data.getvalue())
            receipt.write_bytes(voice.marked.transport_tools.json_bytes({
                **claim, 'status': 'wav_verified_listening_pending', 'providerRequestId': identifier,
                'providerWavSha256': wav_hash, 'wavValidation': validation,
                'wavSha256': wav_hash, 'providerResponseSha256': voice.file_sha(folder / 'provider-response.json'),
            }))
            proofs.append({'sceneId': row['sceneId'], 'actionId': row['actionId'],
                           'textSha256': row['textSha256'], 'providerBodySha256': body_hash,
                           'providerReceiptSha256': voice.file_sha(receipt),
                           'providerRequestId': identifier, 'wavSha256': wav_hash,
                           'nativeListening': {'verdict': 'accepted', 'method': 'human listened to exact full WAV',
                                               'reviewer': 'Fixture only', 'finding': 'Fixture only', 'atMs': 1}})
        self.original_evidence = {'schemaVersion': voice.LISTENING_SCHEMA, 'planSha256': self.plan['sha256'],
                                  'rows': proofs}
        self.body = build.finish(self.draft, self.work, self.files)

    def verify(self, *, evidence=None, body=None):
        return voice.verify_classroom(
            self.plan, voice.sealed(self.original_evidence if evidence is None else evidence), self.draft,
            self.body if body is None else body, self.media, self.store, now_ms=2)

    def test_full_lines_are_planned_and_kept_consistent_in_one_teacher_recording_voice(self):
        self.stage_proofs()
        self.assertEqual(len(self.plan['requestsBySha256']), 2)
        self.assertEqual(self.plan['recordedVoice']['voiceId'], 'longanwen_v3')
        self.assertEqual(self.plan['rows'][0]['symbols'], ['ǐ'])
        self.assertEqual(self.plan['rows'][1]['symbols'], [])
        self.assertEqual(self.plan['rows'][1]['quizAliases'], ['q'])
        self.assertFalse(self.verify()['formalUseAllowed'])

    def approval(self):
        hashes = sorted(self.plan['requestsBySha256'])
        return voice.sealed({'schemaVersion': voice.APPROVAL_SCHEMA, 'source': 'user-message',
                    'statement': 'Fixture only', 'recordedAtMs': 1, 'binding': BINDING,
                    'planSha256': self.plan['sha256'], 'requestBodySha256s': hashes,
                    'maximumAttemptsPerBody': 1, 'firstRequestsOnly': True})

    def test_one_exact_approval_can_cover_multiple_first_requests(self):
        approval = self.approval()
        hashes = approval['requestBodySha256s']
        self.assertEqual(voice.verify_first_batch_approval(self.plan, approval, now_ms=2), set(hashes))
        for changed in ({'firstRequestsOnly': False}, {'requestBodySha256s': hashes + [hashes[0]]},
                        {'requestBodySha256s': ['b' * 64]}, {'planSha256': 'c' * 64}):
            with self.assertRaises(voice.marked.MarkedDispatchError):
                original = {k: v for k, v in approval.items() if k != 'sha256'}
                voice.verify_first_batch_approval(self.plan, voice.sealed({**original, **changed}), now_ms=2)

    def test_batch_first_only_resumes_settled_and_holds_unknown_without_posting_more(self):
        class FailSecondPost(NoNetworkTransport):
            def post(self, request):
                if len(self.calls) >= 2:
                    self.error = voice.marked.transport_tools.ProviderRejected(500)
                return super().post(request)

        provider = FailSecondPost()
        options = {'state_directory': self.store, 'transport_factory': lambda _: provider,
                   'reserve': nullcontext, 'now_ms': 2}
        with patch.object(voice.marked.media_dispatch, '_require_disk_space'):
            with self.assertRaisesRegex(voice.marked.MarkedDispatchError, 'post_outcome_unknown'):
                voice.dispatch_first_batch(self.plan, self.approval(), **options)
            self.assertEqual([action for action, _ in provider.calls], ['post', 'get', 'post'])
            with self.assertRaisesRegex(voice.marked.MarkedDispatchError, 'reconcile first'):
                voice.dispatch_first_batch(self.plan, self.approval(), **options)
            self.assertEqual([action for action, _ in provider.calls], ['post', 'get', 'post'])

    def test_exact_batch_can_noop_a_settled_first_body(self):
        approval = {key:value for key,value in self.approval().items() if key != 'sha256'}
        approval = voice.sealed({**approval, 'requestBodySha256s': sorted(self.plan['requestsBySha256'])[:1]})
        provider = NoNetworkTransport()
        options = {'state_directory': self.store, 'transport_factory': lambda _: provider,
                   'reserve': nullcontext, 'now_ms': 2}
        with patch.object(voice.marked.media_dispatch, '_require_disk_space'):
            first = voice.dispatch_first_batch(self.plan, approval, **options)
            second = voice.dispatch_first_batch(self.plan, approval, **options)
        self.assertEqual(first[0]['status'], 'wav_verified_listening_pending')
        self.assertFalse(first[0]['formalUseAllowed'])
        self.assertEqual(second[0]['status'], 'already_settled_no_post')
        self.assertEqual([action for action, _ in provider.calls], ['post', 'get'])

    def test_rejects_missing_native_review_even_if_wav_was_verified(self):
        self.stage_proofs()
        evidence = copy.deepcopy(self.original_evidence)
        evidence['rows'].pop()
        with self.assertRaisesRegex(voice.marked.MarkedDispatchError, 'Evidence does not cover'):
            self.verify(evidence=evidence)
        evidence = copy.deepcopy(self.original_evidence)
        del evidence['rows'][1]['nativeListening']
        self.assertFalse(self.verify(evidence=evidence)['formalUseAllowed'])
        evidence = copy.deepcopy(self.original_evidence)
        evidence['rows'][0]['nativeListening']['method'] = 'ASR'
        with self.assertRaisesRegex(voice.marked.MarkedDispatchError, 'not accepted'):
            self.verify(evidence=evidence)

    def test_rejects_drift_in_quiz_binding_wav_and_other_compiled_content(self):
        self.stage_proofs()
        body = copy.deepcopy(self.body)
        body['scenes'][1]['content']['questions'][0]['questionAudioUrl'] = body['scenes'][0]['actions'][0]['audioUrl']
        with self.assertRaisesRegex(voice.marked.MarkedDispatchError, 'Quiz q'):
            self.verify(body=body)
        body = copy.deepcopy(self.body)
        body['scenes'][0]['title'] = 'changed'
        with self.assertRaisesRegex(voice.marked.MarkedDispatchError, 'does not reproduce'):
            self.verify(body=body)
        (self.media / self.files['first']).write_bytes(b'changed')
        with self.assertRaisesRegex(voice.marked.MarkedDispatchError, 'PCM'):
            self.verify()

    def test_stock_publish_check_and_dry_run_revalidate_exact_bundle(self):
        from services.courseware_publish_service import CoursewarePublishService
        from backend.tests.test_courseware_release import sample_inputs, refresh_receipts
        from backend.tests.test_courseware_publish_service import write_lesson
        from courseware.tools import post_publish

        trusted_root = self.work / 'source'
        source = trusted_root / 'authored'
        fixtures = Path(__file__).parent / 'fixtures' / 'build_lesson'
        shutil.copytree(fixtures, source)
        source_path = source / 'lesson.json'
        lesson = json.loads(source_path.read_text())
        lesson['roster']['teacher'].update(voice='Serena', gender='female')
        slide, _, quiz = lesson['scenes']
        slide['script'].extend({'say': text} for text in (
            '听老师念一个音，再观察图里的嘴是怎样张开的。',
            '听这个声音：ǐ。老师慢慢念，先往下，再向上。',
            '看老师的手势，手先往下走，再掉头往上走。',
            '自己也可以按住开始的位置，跟着老师慢慢比划。',
            '回到图上，找这个转弯的地方，为什么它先下又上？',
            '愿意的话，再跟着读一遍，把转弯的地方读清楚。',
        ))
        for index, question in enumerate(quiz['questions']):
            question['question'] = ('听老师说 ǐ，哪一幅是转弯以后往上的路？',
                                    '看看新的画，哪一幅表示一直往下？')[index]
        lesson['scenes'] = [slide, quiz]
        source_path.write_text(json.dumps(lesson, ensure_ascii=False))
        (source / 'identity.json').write_text(json.dumps({**BINDING, 'revisionId': BINDING['alignmentRevisionId']}))
        self.draft = build.prepare(source, self.work, stage_id='authored', now_ms=123)
        self.plan = voice.make_plan(source, self.work / 'draft.json', '1')
        self.stage_proofs()
        bundle = self.work / voice.BUNDLE_NAME
        bundle.mkdir()
        shutil.copyfile(self.work / 'draft.json', bundle / 'draft.json')
        shutil.move(self.store, bundle / 'receipts')
        listening_path = bundle / 'listening.json'
        listening_bytes = voice.marked.transport_tools.json_bytes(voice.sealed(self.original_evidence))
        listening_path.write_bytes(listening_bytes)
        inputs = sample_inputs()
        inputs['manifest'].update(editionId=BINDING['editionId'], revisionId=BINDING['alignmentRevisionId'],
                                  subject=BINDING['subject'])
        inputs['manifest']['units'][0]['lessons'][0]['nodeId'] = BINDING['nodeId']
        inputs['identity'].update(editionId=BINDING['editionId'], revisionId=BINDING['alignmentRevisionId'],
                                  nodeId=BINDING['nodeId'], title=lesson['title'])
        inputs.update(body=self.body, roster=self.draft['roster'],
                      media={item.name:item.read_bytes() for item in self.media.iterdir()})
        inputs['verification'].update(speechChecked=len(self.plan['rows']), questionsChecked=len(quiz['questions']))
        refresh_receipts(inputs)
        package = self.work / 'release'
        repository = MagicMock()
        repository.get_build.return_value = None
        service = CoursewarePublishService(repository, classroom_directory=self.work / 'classrooms', clock=lambda: 2)
        with patch.object(voice.marked.media_dispatch, 'SOURCE_ROOT', trusted_root):
            proof = voice.validate_bundle(bundle, self.body, self.media, identity=inputs['identity'], now_ms=2)
            inputs['identity']['markedClassroomVoice'] = voice.marked.digest(proof.playback_metadata)
            write_lesson(package, inputs)
            shutil.copytree(bundle, package / voice.BUNDLE_NAME)
            result = service.check(package)
            self.assertTrue(result['ok'], result)
            metadata = result['prepared']['release']['audioAudit']['markedClassroomVoice']
            self.assertEqual(metadata['preRecordedVoice']['voiceId'], 'longanwen_v3')
            self.assertEqual(metadata['dynamicVoiceConfiguration']['voiceId'], 'Serena')
            self.assertEqual(service.publish(package, apply=False)['status'], 'plan')
            self.check_independent_restore(package, source, service, result['prepared']['release'], post_publish)
            local_listening = package / voice.BUNDLE_NAME / 'listening.json'
            local_listening.write_text('{}')
            self.assertEqual(service.check(package)['errors'], ['marked_voice_evidence_invalid'])
            local_listening.write_bytes(listening_bytes)
            filename = next(iter(self.files.values()))
            media_file = package / 'media' / filename
            original_pcm = media_file.read_bytes()
            media_file.write_bytes(b'changed PCM')
            self.assertEqual(service.check(package)['errors'], ['marked_voice_evidence_invalid'])
            media_file.write_bytes(original_pcm)
            shutil.rmtree(package / voice.BUNDLE_NAME)
            self.assertEqual(service.check(package)['errors'], ['marked_voice_evidence_invalid'])
            del inputs['identity']['markedClassroomVoice']
            write_lesson(package, inputs)
            self.assertIn('speech_pinyin', [issue['code'] for issue in service.check(package)['issues']])
            shutil.copytree(bundle, package / voice.BUNDLE_NAME)
            self.assertEqual(service.check(package)['errors'], ['marked_voice_evidence_unrequested'])

    def check_independent_restore(self, package, source, service, release, post_publish):
        restored_source = self.work / 'courseware' / 'lessons' / source.name
        shutil.copytree(source, restored_source)
        archived = self.work / 'archives'
        backup = post_publish.courseware_backup.create_backup(
            post_publish.courseware_backup.build_plan(self.work, ['courseware/lessons', 'release']), archived)
        recovery = self.work / 'recovery'
        recovery.mkdir()
        missing = source.with_name('temporarily-absent')
        source.rename(missing)
        try:
            self.assertEqual(service.check(package)['errors'], ['marked_voice_evidence_invalid'])
            with patch.object(post_publish, 'ROOT', self.work):
                receipt = post_publish.verify_restore(archived, recovery, {'archiveSha256': backup['sha256'],
                    'releaseSha256': release['sha256']}, package, service.check)
            self.assertEqual(receipt['restoredReleaseSha256'], release['sha256'])
            restored_root = recovery / 'restored' / 'courseware' / 'lessons'
            (restored_root / source.name / 'lesson.json').write_text('{}')
            self.assertEqual(service.check(recovery / 'restored' / 'release',
                restored_source_root=restored_root)['errors'], ['marked_voice_evidence_invalid'])
        finally:
            missing.rename(source)


if __name__ == '__main__':
    unittest.main()
