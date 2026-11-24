"""Authorized retry reuse is local composition, never a dispatch or initial receipt."""
import base64
import copy
import json
from pathlib import Path
import unittest

from courseware.tools import voice_compose as compose
from courseware.tools.tests import test_voice_compose as fixtures

encoded = fixtures.encoded
sha = fixtures.sha


class AuthorizedRetryComposeTests(unittest.TestCase):
    def setUp(self):
        self.fixture = fixtures.VoiceComposeTests()
        self.fixture.setUp()
        self.addCleanup(self.fixture.doCleanups)
        f = self.fixture
        self.binding = copy.deepcopy(f.plan['bindings'][0])
        self.base = Path(self.binding['source']['claim']).parent
        self.original_claim = json.loads((self.base / 'claim.json').read_bytes())
        response = json.loads((self.base / 'response.json').read_bytes())
        prior = copy.deepcopy(response)
        prior['httpStatus'] = 500
        (self.base / 'response.json').write_bytes(encoded(prior))
        authorization = {
            'schemaVersion': 'mira.courseware.media-retry-authorization.v1',
            'lesson': 'demo-lesson', 'work': str(f.source),
            'payloadSha256': self.base.name,
            'previousResponseSha256': sha(encoded(prior)), 'maxResends': 1,
            'acceptedPossibleDuplicateCharge': True, 'question': 'One attempt?',
            'userAnswer': 'Yes, once.', 'recordedAt': '2026-11-19T00:00:00+00:00',
        }
        self.attempt = self.base / 'attempts/0002'
        self.attempt.mkdir(parents=True)
        claim = {**self.original_claim, 'retryReason': 'explicit_owner_authorization',
                 'previousAttempt': '.',
                 'previousClaimSha256': sha((self.base / 'claim.json').read_bytes()),
                 'previousResponseSha256': sha(encoded(prior)),
                 'authorization': authorization,
                 'authorizationRawBase64': base64.b64encode(encoded(authorization)).decode(),
                 'authorizationSha256': sha(encoded(authorization))}
        (self.attempt / 'claim.json').write_bytes(encoded(claim))
        (self.attempt / 'response.json').write_bytes(encoded(response))
        owner = f.source / '.media-dispatch/owner.json'
        owner.write_bytes(encoded({'lesson': 'demo-lesson'}))
        self.binding['receiptKind'] = 'authorized_retry'
        self.refresh_pins()
        f.plan['bindings'] = [self.binding]

    def refresh_pins(self):
        for kind in ['claim', 'response']:
            p = self.attempt / (kind + '.json')
            self.binding['source'][kind] = str(p)
            self.binding['source'][kind + 'Sha256'] = sha(p.read_bytes())

    def mutate_claim(self, mutate):
        p = self.attempt / 'claim.json'
        value = json.loads(p.read_bytes())
        mutate(value)
        p.write_bytes(encoded(value))
        self.refresh_pins()

    def test_verify_and_apply_preserve_chain_and_never_call_network(self):
        f = self.fixture
        before = {p: p.read_bytes() for p in f.source.rglob('*') if p.is_file()}
        result = f.run_plan()
        self.assertEqual((result['boundLines'], result['providerCalls']), (1, 0))
        self.assertFalse(f.destination.exists())
        f.run_plan(apply=True)
        self.assertEqual(before, {p: p.read_bytes() for p in before})
        provenance = json.loads((f.destination / '.voice-compose/provenance.json').read_bytes())
        entry = provenance['bindings'][0]
        self.assertEqual(entry['receiptKind'], 'authorized_retry')
        self.assertTrue(entry['originalUnknownPreserved'])
        archive = f.destination / entry['archive']
        self.assertEqual((archive / 'initial/response.json').read_bytes(),
                         (self.base / 'response.json').read_bytes())
        self.assertEqual((archive / 'claim.json').read_bytes(),
                         (self.attempt / 'claim.json').read_bytes())
        self.assertTrue((archive / 'authorization.json').is_file())
        self.assertEqual(f.run_plan(apply=True)['boundLines'], 1)

    def test_default_manifest_still_rejects_retry(self):
        del self.binding['receiptKind']
        self.fixture.assert_rejected('initial_receipt_required')

    def test_authorized_retry_requires_exact_text_without_apostrophe_mode(self):
        self.binding['textMatch'] = 'english_internal_apostrophe'
        self.fixture.assert_rejected('authorized_retry_exact_text_required')

    def test_prior_claim_and_response_tampering_rejected(self):
        for leaf in ['claim', 'response']:
            with self.subTest(leaf=leaf):
                path = self.base / (leaf + '.json')
                raw = path.read_bytes()
                path.write_bytes(raw + b' ')
                self.fixture.assert_rejected('authorized_retry_chain_invalid')
                path.write_bytes(raw)

    def test_frozen_authorization_hash_and_scope_rejected(self):
        raw = (self.attempt / 'claim.json').read_bytes()
        for field, value in [('authorizationSha256', '0' * 64),
                             ('previousClaimSha256', '0' * 64)]:
            with self.subTest(field=field):
                self.mutate_claim(lambda c: c.update({field: value}))
                self.fixture.assert_rejected('authorized_retry_chain_invalid')
                (self.attempt / 'claim.json').write_bytes(raw)
                self.refresh_pins()
        self.fixture.plan['lesson'] = 'another-lesson'
        self.fixture.assert_rejected('authorized_retry_lesson_mismatch')

    def test_non_success_and_wrong_settings_rejected(self):
        path = self.attempt / 'response.json'
        original = path.read_bytes()
        for status in [429, 500]:
            with self.subTest(status=status):
                response = json.loads(original)
                response['httpStatus'] = status
                path.write_bytes(encoded(response))
                self.refresh_pins()
                self.fixture.assert_rejected('authorized_retry_not_settled_latest')
        path.write_bytes(original)
        self.refresh_pins()
        self.fixture.lines[0]['voice'] = 'Ethan'
        for kind, value in [('lines', self.fixture.lines), ('draft', {'lines': self.fixture.lines})]:
            p = Path(self.fixture.plan[kind]['path'])
            p.write_bytes(encoded(value))
            self.fixture.plan[kind]['sha256'] = sha(p.read_bytes())
        self.fixture.assert_rejected('text_or_settings_mismatch')

    def test_pcm_hash_and_non_authorized_attempt_rejected(self):
        self.binding['source']['wavSha256'] = '0' * 64
        self.fixture.assert_rejected('wav_hash_mismatch')
        self.mutate_claim(lambda c: c.update(retryReason='rate_limit'))
        self.fixture.assert_rejected('authorized_retry_required')

    def test_frozen_authorization_cannot_expand_once_or_change_work(self):
        original = (self.attempt / 'claim.json').read_bytes()
        for key, value in [('maxResends', 2), ('acceptedPossibleDuplicateCharge', False),
                           ('lesson', 'another-lesson'), ('work', str(self.fixture.root)),
                           ('payloadSha256', '0' * 64)]:
            with self.subTest(key=key):
                claim = json.loads(original)
                authorization = claim['authorization']
                authorization[key] = value
                raw = encoded(authorization)
                claim['authorizationRawBase64'] = base64.b64encode(raw).decode()
                claim['authorizationSha256'] = sha(raw)
                (self.attempt / 'claim.json').write_bytes(encoded(claim))
                self.refresh_pins()
                self.fixture.assert_rejected('authorized_retry_chain_invalid')
        (self.attempt / 'claim.json').write_bytes(original)
        self.refresh_pins()

    def test_predecessor_must_be_original_500_even_with_updated_hashes(self):
        prior_path = self.base / 'response.json'
        prior = json.loads(prior_path.read_bytes())
        prior['httpStatus'] = 429
        prior_path.write_bytes(encoded(prior))
        def repin(claim):
            claim['previousResponseSha256'] = sha(prior_path.read_bytes())
            claim['authorization']['previousResponseSha256'] = sha(prior_path.read_bytes())
            raw = encoded(claim['authorization'])
            claim['authorizationRawBase64'] = base64.b64encode(raw).decode()
            claim['authorizationSha256'] = sha(raw)
        self.mutate_claim(repin)
        self.fixture.assert_rejected('authorized_retry_chain_invalid')

    def test_selected_success_cannot_hide_later_attempt(self):
        later = self.base / 'attempts/0003'
        later.mkdir()
        self.fixture.assert_rejected('authorized_retry_chain_invalid')


if __name__ == '__main__':
    unittest.main()
