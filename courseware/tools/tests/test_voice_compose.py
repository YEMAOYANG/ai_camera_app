import base64
from contextlib import redirect_stderr, redirect_stdout
import copy
import fcntl
import hashlib
import io
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch
import wave

from courseware.tools import voice, voice_compose as compose


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def encoded(value):
    return json.dumps(value, ensure_ascii=False, indent=2).encode('utf-8') + b'\n'


def pcm():
    stream = io.BytesIO()
    with wave.open(stream, 'wb') as output:
        output.setnchannels(1)
        output.setsampwidth(2)
        output.setframerate(8000)
        output.writeframes(b'\x01\x00' * 4000)
    return stream.getvalue()


class VoiceComposeTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(dir=os.environ.get('MIRA_TASK_TMPDIR'))
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name).resolve()
        self.source = self.root / 'source'
        self.source.mkdir()
        self.destination = self.root / 'composed'
        self.lines = [{'id': 'a', 'text': '一起看看。', 'voice': 'Jennifer'},
                      {'id': 'alias', 'text': '一起看看。', 'voice': 'Jennifer'}]
        self.plan = {'schemaVersion': compose.SCHEMA, 'lesson': 'demo-lesson',
                     'destination': str(self.destination), 'bindings': []}
        for key, value in [('lines', self.lines), ('draft', {'lines': self.lines, 'grade': 1})]:
            path = self.source / (key + '.json')
            path.write_bytes(encoded(value))
            self.plan[key] = {'path': str(path), 'sha256': sha(path.read_bytes())}
        self.plan['bindings'] = [self.binding('a'), self.binding('alias')]
        self.manifest = self.root / 'plan.json'
        self.no_network = patch('urllib.request.urlopen', side_effect=AssertionError('network forbidden'))
        self.no_network.start()
        self.addCleanup(self.no_network.stop)

    def binding(self, target, *, payload=None, status=200, audio=None, work=None):
        line = next(line for line in self.lines if line['id'] == target)
        payload = voice._tts_payload({**line, 'id': 'original'}) if payload is None else payload
        digest = sha(compose._canonical(payload))
        attempt = (work or self.source) / '.media-dispatch/requests' / digest
        attempt.mkdir(parents=True, exist_ok=True)
        data = pcm() if audio is None else audio
        body = encoded({'data': {'base64': base64.b64encode(data).decode()}})
        url = 'http://127.0.0.1:3100/api/generate/tts'
        claim = {'schemaVersion': compose.RECEIPT_SCHEMA, 'url': url,
                 'payload': payload, 'payloadSha256': digest}
        response = {'schemaVersion': compose.RECEIPT_SCHEMA, 'url': url,
                    'payloadSha256': digest, 'httpStatus': status,
                    'bodyBase64': base64.b64encode(body).decode(), 'bodyBytes': len(body), 'bodySha256': sha(body)}
        for name, value in [('claim', claim), ('response', response)]:
            (attempt / (name + '.json')).write_bytes(encoded(value))
        return {'targetId': target, 'source': {
            'claim': str(attempt / 'claim.json'), 'claimSha256': sha(encoded(claim)),
            'response': str(attempt / 'response.json'), 'responseSha256': sha(encoded(response)),
            'wavSha256': sha(data)}}

    def run_plan(self, *, apply=False):
        self.manifest.write_bytes(encoded(self.plan))
        return compose.compose(self.manifest, sha(self.manifest.read_bytes()), apply=apply, root=self.root)

    def edit_receipt(self, kind, mutate, binding=0):
        source = self.plan['bindings'][binding]['source']
        path = Path(source[kind])
        value = json.loads(path.read_bytes())
        mutate(value)
        path.write_bytes(encoded(value))
        source[kind + 'Sha256'] = sha(path.read_bytes())

    def assert_rejected(self, code=None):
        with self.assertRaises(compose.ComposeError) as caught:
            self.run_plan(apply=True)
        if code:
            self.assertEqual(caught.exception.args[0], code)
        self.assertFalse(self.destination.exists())

    def test_verify_is_read_only_and_apply_is_archivable_and_cache_compatible(self):
        before = {p: p.read_bytes() for p in self.source.rglob('*') if p.is_file()}
        result = self.run_plan()
        self.assertEqual((result['mode'], result['providerCalls'], result['boundLines']), ('verify', 0, 2))
        self.assertFalse(self.destination.exists())
        self.run_plan(apply=True)
        self.assertEqual(before, {p: p.read_bytes() for p in before})
        for key in ('draft', 'lines'):
            self.assertEqual((self.destination / (key + '.json')).read_bytes(), Path(self.plan[key]['path']).read_bytes())
        result = voice.voice_lines(self.lines, self.destination / 'media',
                                   cache_path=self.destination / 'voice-cache.json',
                                   post=lambda *_: self.fail('must reuse the real voice cache'))
        self.assertEqual((result['voiced'], result['reused']), (0, 2))
        provenance = json.loads((self.destination / '.voice-compose/provenance.json').read_bytes())
        self.assertEqual(provenance['providerCalls'], 0)
        for entry in provenance['bindings']:
            for kind in ('claim', 'response'):
                self.assertEqual((self.destination / entry['archive'] / (kind + '.json')).read_bytes(),
                                 Path(entry['source'][kind]).read_bytes())
        before = {p: (p.read_bytes(), p.stat().st_mtime_ns) for p in self.destination.rglob('*') if p.is_file()}
        self.run_plan(apply=True)
        self.assertEqual(before, {p: (p.read_bytes(), p.stat().st_mtime_ns) for p in before})

    def test_cross_work_success_and_unreferenced_unknown_are_not_modified(self):
        external = self.root / 'other-work'
        self.plan['bindings'][1] = self.binding('alias', work=external)
        unknown = self.source / '.media-dispatch/requests' / ('f' * 64)
        unknown.mkdir()
        (unknown / 'claim.json').write_bytes(b'unknown claim deliberately not parsed')
        (unknown / 'response.json').write_bytes(b'original500')
        self.run_plan(apply=True)
        self.assertEqual((unknown / 'response.json').read_bytes(), b'original500')

    def test_missing_bindings_remain_explicit_not_all_lines_bound(self):
        self.plan['bindings'] = self.plan['bindings'][:1]
        result = self.run_plan(apply=True)
        self.assertEqual(result['missingIds'], ['alias'])
        self.assertFalse(result['allLinesBound'])
        completed = json.loads((self.destination / '.voice-compose/complete.json').read_bytes())
        self.assertFalse(completed['allLinesBound'])

    def test_changed_text_voice_provider_model_or_extra_setting_is_rejected(self):
        original = copy.deepcopy(self.plan)
        for field, value in [('text', '一起 看看。'), ('ttsVoice', 'Ethan'),
                             ('ttsProviderId', 'other'), ('ttsModelId', 'other'), ('speed', 1)]:
            with self.subTest(field=field):
                self.plan = copy.deepcopy(original)
                payload = {**voice._tts_payload(self.lines[0]), field: value}
                self.plan['bindings'] = [self.binding('a', payload=payload)]
                self.assert_rejected('text_or_settings_mismatch')

    def test_only_explicit_internal_english_apostrophe_equivalence_is_allowed(self):
        self.lines[0]['text'] = 'They’re big.'
        for key, value in [('lines', self.lines), ('draft', {'lines': self.lines})]:
            path = Path(self.plan[key]['path']); path.write_bytes(encoded(value))
            self.plan[key]['sha256'] = sha(path.read_bytes())
        payload = {**voice._tts_payload(self.lines[0]), 'text': "They're big."}
        self.plan['bindings'] = [self.binding('a', payload=payload)]
        self.assert_rejected('text_or_settings_mismatch')
        self.plan['bindings'][0]['textMatch'] = 'english_internal_apostrophe'
        self.run_plan(apply=True)
        entry = json.loads((self.destination / '.voice-compose/provenance.json').read_bytes())['bindings'][0]
        self.assertEqual(entry['textMatch'], 'english_internal_apostrophe')
        self.assertNotEqual(entry['sourceTextSha256'], entry['targetTextSha256'])

    def test_apostrophe_mode_rejects_quotes_chinese_punctuation_settings_and_unknown_transform(self):
        for source_text, target_text, extra in [("'hello'", '’hello’', {}),
                ('你好,', '你好，', {}), ("They're big.", 'They’re big.', {'speed': 1}),
                ('same', 'same', {})]:
            with self.subTest(source=source_text):
                self.lines[0]['text'] = target_text
                for key, value in [('lines', self.lines), ('draft', {'lines': self.lines})]:
                    path = Path(self.plan[key]['path']); path.write_bytes(encoded(value))
                    self.plan[key]['sha256'] = sha(path.read_bytes())
                payload = {**voice._tts_payload(self.lines[0]), 'text': source_text, **extra}
                self.plan['bindings'] = [{**self.binding('a', payload=payload), 'textMatch': 'english_internal_apostrophe'}]
                self.assert_rejected('text_or_settings_mismatch')
        self.plan['bindings'][0]['textMatch'] = 'normalize_everything'
        self.assert_rejected('text_match_invalid')

    def test_500_missing_response_bad_pcm_and_tampered_hashes_do_not_materialize(self):
        original = copy.deepcopy(self.plan)
        for kind in ('500', 'unknown-outcome', 'missing', 'pcm', 'claim-sha', 'wav-sha', 'body-sha', 'url'):
            with self.subTest(kind=kind):
                self.plan = copy.deepcopy(original)
                self.plan['bindings'] = [self.binding('a', status=500 if kind == '500' else 200,
                                                     audio=b'notPCM' if kind == 'pcm' else None)]
                source = self.plan['bindings'][0]['source']
                if kind == 'missing': Path(source['response']).unlink()
                if kind == 'claim-sha': source['claimSha256'] = '0' * 64
                if kind == 'wav-sha': source['wavSha256'] = '0' * 64
                if kind == 'body-sha': self.edit_receipt('response', lambda v: v.update(bodySha256='0' * 64))
                if kind == 'unknown-outcome': self.edit_receipt('response', lambda v: v.update(outcome='unknown_upstream_outcome'))
                if kind == 'url': self.edit_receipt('response', lambda v: v.update(url='http://other/api/generate/tts'))
                self.assert_rejected()

    def test_manifest_and_full_draft_lines_are_pinned(self):
        self.manifest.write_bytes(encoded(self.plan))
        with self.assertRaises(compose.ComposeError):
            compose.compose(self.manifest, '0' * 64, apply=True, root=self.root)
        draft = Path(self.plan['draft']['path'])
        draft.write_bytes(encoded({'lines': self.lines[:1]}))
        self.plan['draft']['sha256'] = sha(draft.read_bytes())
        self.assert_rejected('draft_lines_mismatch')

    def test_duplicate_target_and_noninitial_attempt_are_rejected(self):
        self.plan['bindings'].append(copy.deepcopy(self.plan['bindings'][0]))
        self.assert_rejected('target_invalid_or_duplicate')
        self.plan['bindings'] = self.plan['bindings'][:1]
        source = self.plan['bindings'][0]['source']
        for key in ('claim', 'response'):
            path = Path(source[key]); moved = path.parent / 'attempts/0002' / path.name
            moved.parent.mkdir(parents=True, exist_ok=True); moved.write_bytes(path.read_bytes())
            source[key] = str(moved)
        self.assert_rejected('initial_receipt_required')

    def test_existing_foreign_destination_symlinks_and_source_overlap_are_refused(self):
        self.destination.mkdir()
        marker = self.destination / 'foreign'; marker.write_bytes(b'keep')
        with self.assertRaises(compose.ComposeError): self.run_plan(apply=True)
        self.assertEqual(marker.read_bytes(), b'keep')
        marker.unlink(); self.destination.rmdir()
        self.destination.symlink_to(self.source, target_is_directory=True)
        with self.assertRaises(compose.ComposeError): self.run_plan(apply=True)
        self.destination.unlink()
        self.plan['destination'] = str(self.source / 'nested')
        self.assert_rejected('destination_source_overlap')

    def test_changed_plan_or_existing_output_collision_is_never_overwritten(self):
        self.run_plan(apply=True)
        path = self.destination / 'media' / next((self.destination / 'media').iterdir()).name
        path.write_bytes(b'keep collision')
        with self.assertRaises(compose.ComposeError): self.run_plan(apply=True)
        self.assertEqual(path.read_bytes(), b'keep collision')
        self.plan['bindings'] = self.plan['bindings'][:1]
        with self.assertRaises(compose.ComposeError): self.run_plan(apply=True)

    def test_partial_failure_has_no_completion_and_identical_manifest_can_resume(self):
        original = compose._publish
        def fail_cache(path, data, temporary_dir):
            if path.name == 'voice-cache.json': raise OSError('simulated crash before cache publication')
            return original(path, data, temporary_dir)
        with patch.object(compose, '_publish', side_effect=fail_cache), self.assertRaises(OSError):
            self.run_plan(apply=True)
        self.assertFalse((self.destination / '.voice-compose/complete.json').exists())
        result = self.run_plan(apply=True)
        self.assertTrue(result['allLinesBound'])
        self.assertTrue((self.destination / '.voice-compose/complete.json').exists())

    def test_existing_child_symlink_and_concurrent_owner_are_refused(self):
        self.run_plan(apply=True)
        metadata = self.destination / '.voice-compose'
        renamed = self.root / 'original-metadata'
        metadata.rename(renamed)
        metadata.symlink_to(renamed, target_is_directory=True)
        with self.assertRaises(compose.ComposeError) as caught:
            self.run_plan(apply=True)
        self.assertEqual(caught.exception.args[0], 'symlink_forbidden')
        metadata.unlink(); renamed.rename(metadata)
        with (metadata / 'lock').open('rb') as lock:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            with self.assertRaises(compose.ComposeError) as caught:
                self.run_plan(apply=True)
            self.assertEqual(caught.exception.args[0], 'destination_locked')

    def test_hard_exit_staging_is_read_only_verified_then_resumed(self):
        self.manifest.write_bytes(encoded(self.plan))
        command = '''
import os,sys
from courseware.tools import voice_compose as c
original=c.os.link
def hard_exit(source,target):
    if str(target).endswith('/voice-cache.json'): os._exit(73)
    return original(source,target)
c.os.link=hard_exit
c.compose(sys.argv[1],sys.argv[2],apply=True)
'''
        result = subprocess.run([sys.executable, '-c', command, str(self.manifest),
                                 sha(self.manifest.read_bytes())], cwd=compose.ROOT)
        self.assertEqual(result.returncode, 73)
        staging = self.destination / '.voice-compose/staging'
        remnants = list(staging.iterdir())
        self.assertEqual(len(remnants), 1)
        # A kill during write may leave only a prefix, which is also recognized.
        remnants[0].write_bytes(remnants[0].read_bytes()[:7])
        before = remnants[0].read_bytes(), remnants[0].stat().st_mtime_ns
        self.run_plan()
        self.assertEqual(before, (remnants[0].read_bytes(), remnants[0].stat().st_mtime_ns))
        self.assertFalse((self.destination / '.voice-compose/complete.json').exists())
        self.run_plan(apply=True)
        self.assertEqual(list(staging.iterdir()), [])
        self.assertTrue((self.destination / '.voice-compose/complete.json').exists())

    def test_staging_foreign_content_and_unowned_initialization_remain_blocked(self):
        self.run_plan(apply=True)
        staging = self.destination / '.voice-compose/staging'
        for name in ('foreign', '.pending-' + 'a' * 32):
            path = staging / name
            path.write_bytes(b'foreign bytes must stay')
            with self.assertRaises(compose.ComposeError): self.run_plan(apply=True)
            self.assertEqual(path.read_bytes(), b'foreign bytes must stay')
            path.unlink()
        other = self.root / 'interrupted-initialization'
        (other / '.voice-compose').mkdir(parents=True)
        self.plan['destination'] = str(other)
        with self.assertRaises(compose.ComposeError) as caught: self.run_plan(apply=True)
        self.assertEqual(caught.exception.args[0], 'destination_not_owned')
        self.assertIn('incomplete initial owner publication', caught.exception.args[1])
        self.assertEqual(list((other / '.voice-compose').iterdir()), [])

    def test_relative_paths_and_source_symlink_refusal(self):
        self.plan['lines']['path'] = str(Path(self.plan['lines']['path']).relative_to(self.root))
        self.run_plan()
        path = Path(self.plan['draft']['path'])
        renamed = path.with_suffix('.original')
        path.rename(renamed); path.symlink_to(renamed)
        self.assert_rejected('symlink_forbidden')

    def test_cli_defaults_to_verification_and_rejects_unpinned_manifest(self):
        self.manifest.write_bytes(encoded(self.plan))
        with redirect_stdout(io.StringIO()) as out:
            code = compose.main(['--manifest', str(self.manifest), '--manifest-sha256', sha(self.manifest.read_bytes())])
        self.assertEqual(code, 0)
        self.assertEqual(json.loads(out.getvalue())['mode'], 'verify')
        self.assertFalse(self.destination.exists())
        with redirect_stderr(io.StringIO()):
            self.assertEqual(compose.main(['--manifest', str(self.manifest), '--manifest-sha256', '0' * 64]), 1)


if __name__ == '__main__':
    unittest.main()
