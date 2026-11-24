import json
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from io import StringIO
from pathlib import Path
from unittest.mock import patch

from courseware.tools import package
from courseware.tools.tests.test_package import body


class PageAuthorTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        root = Path(self.tmp.name)
        self.lesson, self.build, self.out = root / 'lesson', root / 'build', root / 'package'
        self.lesson.mkdir()
        (self.lesson / 'official-notes.json').write_text('{"resources": {}}')
        (self.lesson / 'brief.json').write_text(json.dumps({'goals': ['认识6']}, ensure_ascii=False))
        (self.build / 'media').mkdir(parents=True)
        for name, value in (('body.json', body()), ('roster.json', {'老师': 'male'}), ('audit-receipt.json', {'ok': True}),
                            ('play-receipt.json', {'schemaVersion': 'mira.courseware.autoplay-receipt.v1', 'ok': True, 'pages': []}),
                            ('draft.json', {'grade': 1})):
            (self.build / name).write_text(json.dumps(value, ensure_ascii=False))

    def package(self, verifier, authors, page_authors):
        (self.build / 'verification.json').write_text(json.dumps({'verifier': {'model': verifier}, 'goalsChecked': 3}))
        with patch.object(package.check, 'check_classroom', return_value=[]):
            return package.package_lesson(self.lesson, self.build, self.out, edition_id='e', revision_id='r', node_id='n',
                                          teacher_code='mira_x', author_models=authors, page_author_models=page_authors)

    def test_a_page_only_author_may_verify_and_is_still_recorded_as_an_author(self):
        identity = self.package('gpt-6-luna', ['gpt-6.1-sol', 'claude-sonnet-5-5'], ['gpt-6-luna', 'gpt-6.1-sol'])
        self.assertEqual(identity['authorModels'], ['gpt-6.1-sol', 'claude-sonnet-5-5', 'gpt-6-luna'])

    def test_a_model_that_wrote_lines_or_questions_may_not_verify(self):
        with self.assertRaises(package.PackageError) as caught:
            self.package('GPT-6.1-SOL', ['gpt-6.1-sol'], ['gpt-6-luna'])
        self.assertEqual(caught.exception.args[0], 'verifier_not_independent')
        self.assertFalse(self.out.exists())

    def test_brand_placeholders_and_empty_authors_fail_before_artifact_reads(self):
        (self.build / 'play-receipt.json').unlink()
        values = ['Codex', '  cOdEx  ', 'Codex GPT-6', ' CoDeX \t GPT-6 ', 'Claude', 'CLAUDE', '', ' \t ', None, 42]
        for parameter in ('--author-model', '--page-author-model'):
            for value in values:
                with self.subTest(parameter=parameter, value=value):
                    authors = [value] if parameter == '--author-model' else ['gpt-6.2-astra']
                    page_authors = [value] if parameter == '--page-author-model' else []
                    with patch.object(package, '_load') as loader, self.assertRaises(package.PackageError) as caught:
                        self.package('gpt-6.1-terra', authors, page_authors)
                    self.assertEqual(caught.exception.args[0], 'author_models_unresolved')
                    self.assertIn(parameter, caught.exception.args[1])
                    self.assertIn(repr(value), caught.exception.args[1])
                    self.assertIn('actual historical model identifier', caught.exception.args[1])
                    loader.assert_not_called()
                    self.assertFalse(self.out.exists())

    def test_at_least_one_body_author_is_required_even_with_a_page_author(self):
        with patch.object(package, '_load') as loader, self.assertRaises(package.PackageError) as caught:
            self.package('gpt-6.1-terra', [], ['gpt-6.2-astra'])
        self.assertEqual(caught.exception.args[0], 'author_models_unresolved')
        self.assertIn('--author-model=[]', caught.exception.args[1])
        loader.assert_not_called()
        self.assertFalse(self.out.exists())

    def test_specific_models_keep_original_attribution_order_without_a_format_allowlist(self):
        authors = [' GPT-6.2-ASTRA ', 'claude-opus-4-6', 'historical-local-model']
        identity = self.package('gpt-6.1-terra', authors, [])
        self.assertEqual(identity['authorModels'], authors)

    def test_cli_reports_unresolved_author_before_a_missing_g6_receipt(self):
        (self.build / 'play-receipt.json').unlink()
        argv = ['--lesson', str(self.lesson), '--build', str(self.build), '--out', str(self.out),
                '--edition-id', 'e', '--revision-id', 'r', '--node-id', 'n', '--teacher-code', 'mira_x',
                '--author-model', 'Codex GPT-6']
        errors = StringIO()
        with redirect_stderr(errors), redirect_stdout(StringIO()):
            self.assertEqual(package.main(argv), 1)
        self.assertIn('author_models_unresolved', errors.getvalue())
        self.assertIn("--author-model='Codex GPT-6'", errors.getvalue())
        self.assertFalse(self.out.exists())


if __name__ == '__main__':
    unittest.main()
