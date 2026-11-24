from contextlib import redirect_stderr, redirect_stdout
from io import StringIO
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from courseware.tools import package
from courseware.tools.tests.test_package import body


class PackageConfirmationTest(unittest.TestCase):
    args = ['--lesson', 'lesson', '--build', 'build', '--out', 'package',
            '--edition-id', 'edition', '--revision-id', 'revision', '--node-id', 'node',
            '--teacher-code', 'teacher', '--author-model', 'author']

    def test_passes_the_exact_owner_quote_and_attestation(self):
        quote = '我授权：每门课通过后直接发布。'
        time = '2026-11-09T14:14:27+08:00'
        attestation = '使用原创插画。'
        with patch.object(package, 'package_lesson', return_value={}) as pack, redirect_stdout(StringIO()):
            self.assertEqual(package.main(self.args + ['--owner-quote', quote, '--confirmed-at', time,
                                                       '--author-attestation', attestation]), 0)
        self.assertEqual(pack.call_args.kwargs['confirmation'],
                         {'userQuote': quote, 'confirmedAt': time, 'confirmedBy': 'owner',
                          'authorAttestation': attestation})

    def test_partial_confirmation_never_creates_a_package(self):
        with patch.object(package, 'package_lesson') as pack, redirect_stderr(StringIO()):
            with self.assertRaises(SystemExit):
                package.main(self.args + ['--owner-quote', '我授权'])
        pack.assert_not_called()


class EarlyPackageConfirmationTest(unittest.TestCase):
    valid = {'userQuote': 'Publish this reviewed lesson.', 'confirmedAt': '2026-11-09T14:14:27+08:00',
             'confirmedBy': 'owner', 'authorAttestation':
             'I authored the original text, pictures, questions and layout; no official content was reproduced.'}
    ids = dict(edition_id='e', revision_id='r', node_id='n', teacher_code='teacher',
               author_models=['gpt-6.1-sol'])

    def test_invalid_supplied_confirmation_stops_before_reads_output_and_media_copy(self):
        cases = [({}, 'authorization_missing'),
                 ({**self.valid, 'authorAttestation': '使用原创插画。'}, 'attestation_missing'),
                 ({**self.valid, 'authorAttestation': self.valid['authorAttestation'].replace('official', 'other')},
                  'attestation_missing'),
                 ({**self.valid, 'confirmedAt': '2026-11-09'}, 'confirmation_time_invalid'),
                 ({**self.valid, 'confirmedBy': 'operator'}, 'authorization_missing'),
                 ({**self.valid, 'userQuote': ' '}, 'authorization_missing')]
        with tempfile.TemporaryDirectory() as directory:
            out = Path(directory) / 'package'
            for confirmation, code in cases:
                with self.subTest(code=code, confirmation=confirmation):
                    with patch.object(package, '_load', side_effect=AssertionError('artifacts read before validation')) as loader, \
                            patch.object(package, '_copy_referenced_media') as media, \
                            patch.object(package, '_copy_media_file') as copier, \
                            self.assertRaises(package.PackageError) as caught:
                        package.package_lesson('missing-source', 'missing-build', out,
                                               confirmation=confirmation, **self.ids)
                    self.assertEqual(caught.exception.args[0], code)
                    loader.assert_not_called()
                    media.assert_not_called()
                    copier.assert_not_called()
                    self.assertFalse(out.exists())

    def test_valid_text_is_preserved_and_absent_optional_confirmation_stays_compatible(self):
        for confirmation in (None, {**self.valid, 'provenance': ['original operator input']}):
            with self.subTest(confirmation=confirmation), tempfile.TemporaryDirectory() as directory:
                root = Path(directory)
                lesson, build, out = root / 'lesson', root / 'build', root / 'package'
                lesson.mkdir()
                (lesson / 'official-notes.json').write_text('{"resources": {}}')
                (lesson / 'brief.json').write_text('{"goals": ["goal"]}')
                (build / 'media').mkdir(parents=True)
                (build / 'media' / 'clip.wav').write_bytes(b'fixture media')
                for name, value in [('body.json', body()), ('roster.json', {}),
                                    ('audit-receipt.json', {}), ('play-receipt.json', {}),
                                    ('draft.json', {'grade': 1}),
                                    ('verification.json', {'verifier': {'model': 'gpt-6.1-terra'}, 'goalsChecked': 1})]:
                    (build / name).write_text(json.dumps(value))
                with patch.object(package.check, 'check_classroom', return_value=[]):
                    identity = package.package_lesson(lesson, build, out, confirmation=confirmation, **self.ids)
                if confirmation is None:
                    self.assertNotIn('confirmation', identity)
                else:
                    self.assertEqual(identity['confirmation'], confirmation)
                    self.assertEqual(json.loads((out / 'identity.json').read_text())['confirmation'], confirmation)
                self.assertEqual((out / 'media' / 'clip.wav').read_bytes(), b'fixture media')

    def test_cli_reports_invalid_attestation_before_missing_build_artifacts(self):
        with tempfile.TemporaryDirectory() as directory:
            out = Path(directory) / 'package'
            argv = ['--lesson', 'missing-source', '--build', 'missing-build', '--out', str(out),
                    '--edition-id', 'e', '--revision-id', 'r', '--node-id', 'n', '--teacher-code', 'teacher',
                    '--author-model', 'gpt-6.1-sol', '--owner-quote', self.valid['userQuote'],
                    '--confirmed-at', self.valid['confirmedAt'], '--author-attestation', '使用原创插画。']
            errors = StringIO()
            with redirect_stderr(errors), redirect_stdout(StringIO()):
                self.assertEqual(package.main(argv), 1)
            self.assertIn('attestation_missing', errors.getvalue())
            self.assertFalse(out.exists())
