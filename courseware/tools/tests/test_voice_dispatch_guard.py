import base64
from concurrent.futures import ThreadPoolExecutor
from contextlib import nullcontext, redirect_stderr, redirect_stdout
import hashlib
import io
import json
import os
from pathlib import Path
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch
import wave

from courseware.tools import media_dispatch as dispatch, voice


class VoiceDispatchGuardTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(dir=os.environ.get('MIRA_TASK_TMPDIR'))
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        self.source = self.root / 'sources' / 'lesson'
        self.source.mkdir(parents=True)
        self.work = self.root / 'work'
        self.work.mkdir()
        self.lines = [{'id': 'one', 'text': '看左边。', 'voice': 'Ethan'}]
        (self.work / 'lines.json').write_text(json.dumps(self.lines), encoding='utf-8')
        stream = io.BytesIO()
        with wave.open(stream, 'wb') as wav:
            wav.setnchannels(1)
            wav.setsampwidth(2)
            wav.setframerate(8000)
            wav.writeframes(b'\0\0' * 4000)
        self.answer = json.dumps({'data': {'base64': base64.b64encode(stream.getvalue()).decode()}}).encode()
        self.payload = voice._tts_payload(self.lines[0])
        self.url = 'http://127.0.0.1:3100/api/generate/tts'

    def cli_args(self):
        return ['--lines', str(self.work / 'lines.json'), '--media-dir', str(self.work / 'media'),
                '--cache', str(self.work / 'voice-cache.json'), '--jobs', '1']

    def dispatch(self, **kwargs):
        with patch.object(dispatch.shutil, 'disk_usage', return_value=SimpleNamespace(free=3 * 1024**3)):
            return dispatch.run_dispatch(
                'lesson', self.work, source_root=self.source.parent, steps=('voice',), jobs=1,
                slots_dir=self.root / 'slots', health_get=lambda _: (200, b'{"success":true,"status":"ok"}'),
                **kwargs)

    def test_pending_cli_and_direct_default_post_stop_before_http_or_retry(self):
        with patch.object(voice.urllib.request, 'urlopen') as http, patch.object(voice.time, 'sleep') as sleep:
            with self.assertRaises(voice.VoiceError) as caught:
                voice.default_post(self.url, self.payload)
            self.assertEqual(caught.exception.args[0], 'media_dispatch_required')
            diagnostics = io.StringIO()
            with redirect_stdout(io.StringIO()), redirect_stderr(diagnostics):
                self.assertEqual(voice.main(self.cli_args()), 1)
            self.assertIn('media_dispatch_required:', diagnostics.getvalue())
            http.assert_not_called()
            sleep.assert_not_called()
        self.assertFalse((self.work / 'media').exists())
        self.assertFalse((self.work / 'voice-cache.json').exists())

    def test_cache_only_cli_reuses_exact_audio_without_dispatch_or_network(self):
        made = voice.voice_lines(self.lines, self.work / 'media', post=lambda *_: (200, self.answer),
                                 cache_path=self.work / 'voice-cache.json', jobs=1)
        original = (self.work / 'media' / made['files']['one']).read_bytes()
        summary = io.StringIO()
        with patch.object(voice.urllib.request, 'urlopen') as http, redirect_stdout(summary):
            self.assertEqual(voice.main(self.cli_args()), 0)
            http.assert_not_called()
        self.assertIn('voiced 0, reused 1', summary.getvalue())
        self.assertEqual((self.work / 'media' / made['files']['one']).read_bytes(), original)

    def test_real_default_transport_sees_claim_first_and_keeps_response_bytes(self):
        observed = []

        def http(request, **_):
            digest = hashlib.sha256(dispatch._json_bytes(self.payload)).hexdigest()
            attempt = self.work / '.media-dispatch' / 'requests' / digest
            claim = json.loads((attempt / 'claim.json').read_bytes())
            self.assertEqual(claim['payload'], self.payload)
            self.assertFalse((attempt / 'response.json').exists())
            self.assertEqual(request.data, json.dumps(self.payload).encode('utf-8'))
            observed.append(attempt)
            return nullcontext(SimpleNamespace(status=200, read=lambda: self.answer))

        with patch.object(voice.urllib.request, 'urlopen', side_effect=http) as transport:
            self.assertEqual(self.dispatch()['voice']['voiced'], 1)
            self.assertEqual(self.dispatch()['voice']['reused'], 1)
            self.assertEqual(transport.call_count, 1)
        response = json.loads((observed[0] / 'response.json').read_bytes())
        self.assertEqual(base64.b64decode(response['bodyBase64']), self.answer)
        with self.assertRaises(voice.VoiceError):
            voice.default_post(self.url, self.payload)

    def test_scope_cannot_send_another_payload_or_endpoint_and_does_not_leak(self):
        for field in ('payload', 'url'):
            with self.subTest(field=field), patch.object(voice.urllib.request, 'urlopen') as http:
                work = self.work
                self.work = self.root / field
                self.work.mkdir()
                (self.work / 'lines.json').write_text(json.dumps(self.lines), encoding='utf-8')

                def changed(url, payload):
                    return voice.default_post(url + ('/other' if field == 'url' else ''),
                                              {**payload, 'audioId': 'other'} if field == 'payload' else payload)

                with self.assertRaises(voice.VoiceError) as rejected:
                    self.dispatch(post=changed)
                self.assertEqual(rejected.exception.args[0], 'tts_failed')
                self.assertIn('unreconciled_claim', rejected.exception.args[1])
                http.assert_not_called()
                with self.assertRaises(voice.VoiceError):
                    voice.default_post(self.url, self.payload)
                self.work = work

    def test_active_dispatch_scope_does_not_authorize_an_unrecorded_thread(self):
        def http(*_, **__):
            with ThreadPoolExecutor(max_workers=1) as executor:
                future = executor.submit(voice.default_post, self.url, self.payload)
                with self.assertRaises(voice.VoiceError):
                    future.result()
            return nullcontext(SimpleNamespace(status=200, read=lambda: self.answer))

        with patch.object(voice.urllib.request, 'urlopen', side_effect=http) as transport:
            self.assertEqual(self.dispatch()['voice']['voiced'], 1)
            self.assertEqual(transport.call_count, 1)


if __name__ == '__main__':
    unittest.main()
