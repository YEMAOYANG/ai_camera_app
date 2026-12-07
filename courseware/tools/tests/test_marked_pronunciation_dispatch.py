import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import wave

from courseware.tools import marked_pronunciation_dispatch as dispatch


BINDING = {
    'editionId': 'pep-54-chinese-g1-upper-2022-standard',
    'alignmentRevisionId': 'directory-75c88883ddde9a0e5b2f4a3f',
    'nodeId': '292d5845-afaa-4408-9539-3b9bc2f4989b',
    'gradeCode': 'primary_1',
    'subject': 'chinese',
}


class NoNetworkTransport:
    endpoint = 'https://dashscope.aliyuncs.com/api/v1/services/audio/tts/SpeechSynthesizer'

    def __init__(self, error=None):
        self.calls = []
        self.error = error

    def post(self, request):
        self.calls.append(('post', request))
        if self.error:
            raise self.error
        request_id = '00000001-0000-0000-0000-000000000001'
        return dispatch.transport_tools.json_bytes({
            'request_id': request_id,
            'output': {'finish_reason': 'stop', 'audio': {
                'id': 'audio_' + request_id,
                'url': 'http://dashscope-result-bj.oss-cn-beijing.aliyuncs.com/'
                       'prod/cosyvoice-v3-flash/20261027/12345/' + request_id + '.wav?Signature=fake',
            }},
            'usage': {'characters': 1},
        })

    def download(self, url, *, model):
        self.calls.append(('get', model))
        output = io.BytesIO()
        with wave.open(output, 'wb') as stream:
            stream.setparams((1, 2, 24000, 0, 'NONE', 'not compressed'))
            stream.writeframes(b'\0\1' * 2400)
        return output.getvalue()


class MarkedPronunciationTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.base = Path(temporary.name).resolve()
        self.lesson = self.base / 'lesson.json'
        self.lesson.write_bytes(b'{"title":"2 i u"}\n')
        identity = {**BINDING, 'revisionId': BINDING['alignmentRevisionId']}
        (self.base / 'identity.json').write_text(json.dumps(identity))
        self.plan = dispatch.build_plan(BINDING, teaching_revision='1',
                                       lesson_sha256=dispatch.transport_tools.sha_bytes(self.lesson.read_bytes()))
        self.state = self.base / 'state'
        self.transport = NoNetworkTransport()
        self.keys = list(self.plan['requestsByProviderBodySha256'])
        disk = patch.object(dispatch.media_dispatch, '_require_disk_space', return_value=None)
        disk.start()
        self.addCleanup(disk.stop)

    def authorization(self, key):
        base = {
            'schemaVersion': dispatch.AUTH_SCHEMA, 'source': 'user-message', 'statement': 'Test fixture only',
            'recordedAtMs': 1, 'planSha256': self.plan['planSha256'], 'binding': BINDING,
            'lessonSha256': self.plan['lessonSha256'], 'teachingRevision': '1',
            'policyVersion': self.plan['policyVersion'], 'provider': self.plan['provider'],
            'providerBodySha256': key, 'paidProviderCallsAuthorized': True, 'maximumPostAttempts': 1,
            'formalUseAllowed': False,
        }
        return {**base, 'sha256': dispatch.digest(base)}

    def invoke(self, key, auth=None):
        return dispatch.dispatch_once(self.plan, lesson=self.lesson, body_sha256=key, now_ms=2,
                                      authorization=self.authorization(key) if auth is None else auth,
                                      state_directory=self.state, transport_factory=lambda policy: self.transport)

    def paths(self, key):
        return self.state / BINDING['editionId'] / BINDING['alignmentRevisionId'] / BINDING['nodeId'] / key

    def test_default_verifies_without_dispatch_or_state(self):
        plan_path = self.base / 'plan.json'
        plan_path.write_text(json.dumps(self.plan))
        with patch.object(dispatch, 'dispatch_once', side_effect=AssertionError('paid path must be disabled')):
            with patch('builtins.print') as printed:
                self.assertEqual(dispatch.main(['--plan', str(plan_path), '--lesson', str(self.lesson)]), 0)
        self.assertEqual(json.loads(printed.call_args.args[0])['formalUseAllowed'], False)
        self.assertFalse(self.state.exists())

    def test_checks_current_lesson_and_explicit_authorization_before_provider(self):
        key = self.keys[0]
        with self.assertRaisesRegex(dispatch.MarkedDispatchError, 'Owner authorization'):
            self.invoke(key, self.authorization(self.keys[1]))
        with self.assertRaisesRegex(dispatch.MarkedDispatchError, 'outside the sealed'):
            self.invoke('a' * 64)
        self.lesson.write_text('{"title":"edited"}')
        with self.assertRaisesRegex(dispatch.MarkedDispatchError, 'Sealed plan does not match'):
            self.invoke(key)
        self.assertEqual(self.transport.calls, [])
        self.assertFalse(self.state.exists())

    def test_exact_once_binds_immutable_delivery_and_requires_listening(self):
        key = self.keys[0]
        original_post = self.transport.post

        def verify_claim_before_post(raw):
            initial = dispatch.read_object(self.paths(key) / 'intent.json', 'intent')
            self.assertEqual(initial['providerBodySha256'], dispatch.transport_tools.sha_bytes(raw))
            self.assertEqual(initial['status'], 'post_claimed')
            return original_post(raw)

        self.transport.post = verify_claim_before_post
        outcome = self.invoke(key)
        self.assertEqual(outcome['status'], 'wav_verified_listening_pending')
        self.assertFalse(outcome['formalUseAllowed'])
        self.assertTrue(outcome['nativeSpeakerListeningRequired'])
        self.assertEqual(outcome['wavSha256'], dispatch.transport_tools.sha_bytes(
            (self.paths(key) / 'pronunciation.wav').read_bytes()))
        with self.assertRaisesRegex(dispatch.MarkedDispatchError, 'already exists'):
            self.invoke(key)
        self.assertEqual([call[0] for call in self.transport.calls], ['post', 'get'])

    def test_provider_500_holds_scope_and_saved_claim(self):
        key, other = self.keys[:2]
        self.transport.error = dispatch.transport_tools.ProviderRejected(500)
        with self.assertRaisesRegex(dispatch.MarkedDispatchError, 'post_outcome_unknown'):
            self.invoke(key)
        receipt = dispatch.read_object(self.paths(key) / 'receipt.json', 'receipt')
        self.assertEqual(receipt['httpStatus'], 500)
        self.assertFalse(receipt['formalUseAllowed'])
        with self.assertRaisesRegex(dispatch.MarkedDispatchError, 'already exists'):
            self.invoke(key)
        with self.assertRaisesRegex(dispatch.MarkedDispatchError, 'reconcile first'):
            self.invoke(other)
        self.assertEqual([call[0] for call in self.transport.calls], ['post'])

    def test_interrupted_claim_holds_even_a_different_body(self):
        key, other = self.keys[:2]
        self.paths(key).mkdir(parents=True)
        with self.assertRaisesRegex(dispatch.MarkedDispatchError, 'Unsettled prior request'):
            self.invoke(other)
        self.assertEqual(self.transport.calls, [])

    def test_rejects_duplicate_provider_id_before_second_get(self):
        key, other = self.keys[:2]
        self.invoke(key)
        with self.assertRaisesRegex(dispatch.MarkedDispatchError, 'post_outcome_unknown'):
            self.invoke(other)
        self.assertEqual([call[0] for call in self.transport.calls], ['post', 'get', 'post'])


if __name__ == '__main__':
    unittest.main()
