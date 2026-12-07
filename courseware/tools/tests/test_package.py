import json
import sys
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from io import StringIO
from pathlib import Path
from unittest.mock import patch

from courseware.tools import package


def body(speech='x' * 40, interactive=2, quiz_questions=2, slides=1):
    scenes = [{'type': 'slide', 'actions': [{'type': 'speech', 'text': speech}]} for _ in range(slides)]
    scenes += [{'type': 'interactive', 'actions': []} for _ in range(interactive)]
    scenes.append({'type': 'quiz', 'actions': [], 'content': {'questions': [{}] * quiz_questions}})
    return {'stage': {'name': '本课'}, 'scenes': scenes}


class EstimateTests(unittest.TestCase):
    def test_estimate_rounds_up_to_five_minutes_and_is_clamped(self):
        # 40 characters = 10 s, one slide 20 s, two interactive pages 200 s, two questions 120 s: 350 s, under the minimum
        self.assertEqual(package.estimate_minutes(body()), 10)
        # 400 characters = 100 s, slide 20 s, six pages 600 s, four questions 240 s: 960 s = 16 minutes, rounded up to 20
        self.assertEqual(package.estimate_minutes(body('x' * 400, interactive=6, quiz_questions=4)), 20)
        self.assertEqual(package.estimate_minutes(body('x' * 40000, interactive=40)), 60)


class PackageTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        root = Path(self.tmp.name)
        self.lesson, self.build, self.out = root / 'lesson', root / 'build', root / 'package'
        self.lesson.mkdir()
        (self.lesson / 'official-notes.json').write_text('{"resources": {}}')
        (self.lesson / 'brief.json').write_text(json.dumps({'goals': ['认识6', '会数数']}, ensure_ascii=False))
        (self.build / 'media').mkdir(parents=True)
        (self.build / 'media' / 'a.wav').write_bytes(b'wav')
        for name, value in (('body.json', body()), ('roster.json', {'老师': 'male'}), ('audit-receipt.json', {'ok': True}),
                            ('play-receipt.json', {'schemaVersion': 'mira.courseware.autoplay-receipt.v1', 'ok': True, 'pages': []}),
                            ('verification.json', {'verifier': {'model': 'gpt-6.1-sol'}, 'goalsChecked': 4}), ('draft.json', {'grade': 1})):
            (self.build / name).write_text(json.dumps(value, ensure_ascii=False))
        self.ids = dict(edition_id='e', revision_id='r', node_id='n', teacher_code='mira_x', author_models=['gpt-6.1-terra', 'claude-sonnet-5-5'])

    def run_package(self, issues=()):
        with patch.object(package.check, 'check_classroom', return_value=list(issues)):
            return package.package_lesson(self.lesson, self.build, self.out, **self.ids)

    def test_package_has_every_file_and_a_derived_identity(self):
        identity = self.run_package()
        self.assertEqual(sorted(p.name for p in self.out.iterdir()),
                         ['audit-receipt.json', 'body.json', 'brief.json', 'identity.json', 'media', 'official-notes.json',
                          'play-receipt.json', 'roster.json', 'verification.json'])
        self.assertEqual((self.out / 'media' / 'a.wav').read_bytes(), b'wav')
        self.assertEqual(json.loads((self.out / 'identity.json').read_text(encoding='utf-8')), identity)
        self.assertEqual((identity['title'], identity['objective'], identity['teachingRevision'], identity['estimatedMinutes']),
                         ('本课', '认识6；会数数', '1', 10))
        self.assertEqual(identity['authorModels'], ['gpt-6.1-terra', 'claude-sonnet-5-5'])

    def test_normal_identity_keeps_legacy_bytes(self):
        self.run_package()
        self.assertEqual((self.out / 'identity.json').read_text(), '''{
  "editionId": "e",
  "revisionId": "r",
  "nodeId": "n",
  "teachingRevision": "1",
  "title": "本课",
  "objective": "认识6；会数数",
  "teacherCode": "mira_x",
  "authorModels": [
    "gpt-6.1-terra",
    "claude-sonnet-5-5"
  ],
  "estimatedMinutes": 10
}
''')

    def test_managed_group_package_is_accepted_by_release_builder_and_gets_server_pin(self):
        backend = str(Path(package.__file__).resolve().parents[2] / 'backend')
        with patch.object(sys, 'path', [backend, *sys.path]):
            from content import textbook_catalog as catalog
            from content.courseware_release import build_release, validate_light_release
            from backend.tests.test_courseware_release import sample_inputs

            group = catalog.directory_period_groups()[0]
            manifest = catalog.validate_manifest(json.loads((package.OFFICIAL_DIRECTORY_ROOT /
                f"{group['editionId']}.{group['revisionId']}.json").read_bytes()))
            inputs = sample_inputs()
            for name, value in [('body.json', inputs['body']), ('roster.json', inputs['roster']),
                    ('audit-receipt.json', inputs['receipt']), ('play-receipt.json', inputs['playReceipt']),
                    ('verification.json', inputs['verification'])]:
                (self.build / name).write_text(json.dumps(value, ensure_ascii=False))
            for name, data in inputs['media'].items():
                (self.build / 'media' / name).write_bytes(data)
            (self.lesson / 'official-notes.json').write_text(json.dumps(inputs['notes'], ensure_ascii=False))
            (self.lesson / 'brief.json').write_text(json.dumps(inputs['brief'], ensure_ascii=False))
            self.ids.update(edition_id=group['editionId'], revision_id=group['revisionId'],
                node_id=group['nodeIds'][0], teacher_code=inputs['identity']['teacherCode'],
                author_models=inputs['identity']['authorModels'], confirmation=inputs['confirmation'])

            identity = self.run_package()
            self.assertNotIn(catalog.PERIOD_GROUP_PIN, identity)
            self.assertEqual(identity['directoryAliasNodeIds'], group['nodeIds'][1:])
            self.assertEqual(json.loads((self.out / 'identity.json').read_bytes()), identity)
            prepared = build_release({**inputs, 'manifest': manifest, 'identity': identity})
            self.assertEqual(validate_light_release(prepared, manifest), [])
            frozen = prepared['frozen']['identity']
            self.assertEqual(frozen[catalog.PERIOD_GROUP_PIN], catalog.digest(group))
            self.assertEqual(catalog.lesson_release_aliases(manifest, identity['nodeId'], frozen),
                tuple(group['nodeIds'][1:]))

    def test_reviewed_group_refuses_alias_node_altered_manifest_and_symlink_before_output(self):
        backend = str(Path(package.__file__).resolve().parents[2] / 'backend')
        with patch.object(sys, 'path', [backend, *sys.path]):
            from content import textbook_catalog as catalog

            group = catalog.directory_period_groups()[0]
            self.ids.update(edition_id=group['editionId'], revision_id=group['revisionId'],
                node_id=group['nodeIds'][1])
            with self.assertRaisesRegex(package.PackageError, 'directory_period_group_primary_required'):
                self.run_package()
            self.assertFalse(self.out.exists())

            self.ids['node_id'] = group['nodeIds'][0]
            wrong_unit = {**group, 'unitId': 'wrong-unit'}
            with patch.object(catalog, 'directory_period_groups', return_value=(wrong_unit,)):
                with self.assertRaisesRegex(package.PackageError, 'directory_period_group_invalid'):
                    self.run_package()
                self.assertFalse(self.out.exists())

            copied = self.out.parent / 'catalog'
            copied.mkdir()
            filename = f"{group['editionId']}.{group['revisionId']}.json"
            source = package.OFFICIAL_DIRECTORY_ROOT / filename
            manifest = json.loads(source.read_bytes())
            manifest['title'] += ' (changed)'
            (copied / filename).write_text(json.dumps(manifest))
            with patch.object(package, 'OFFICIAL_DIRECTORY_ROOT', copied):
                with self.assertRaisesRegex(package.PackageError, 'directory_period_group_invalid'):
                    self.run_package()
                self.assertFalse(self.out.exists())
                (copied / filename).unlink()
                (copied / filename).symlink_to(source)
                with self.assertRaisesRegex(package.PackageError, 'directory_period_group_manifest_invalid'):
                    self.run_package()
                self.assertFalse(self.out.exists())

    def test_package_excludes_media_left_by_an_incremental_build(self):
        current = body()
        current['stage']['id'] = 'stage-one'
        current['scenes'][0]['actions'][0]['audioUrl'] = '/api/classroom-media/stage-one/media/a.wav'
        (self.build / 'body.json').write_text(json.dumps(current, ensure_ascii=False))
        (self.build / 'media' / 'stale.png').write_bytes(b'old draft')
        self.run_package()
        self.assertEqual(sorted(path.name for path in (self.out / 'media').iterdir()), ['a.wav'])

    def test_the_lesson_is_checked_as_a_teaching_lesson(self):
        with patch.object(package.check, 'check_classroom', return_value=[]) as checker:
            package.package_lesson(self.lesson, self.build, self.out, **self.ids)
        self.assertTrue(checker.call_args.kwargs['teaching'])
        self.assertTrue(checker.call_args.kwargs['require_play'])
        self.assertEqual(checker.call_args.kwargs['play_receipt']['schemaVersion'], 'mira.courseware.autoplay-receipt.v1')

    def test_a_failing_gate_stops_packaging(self):
        issue = {'gate': 'G6', 'code': 'audit_receipt_stale', 'severity': 'error'}
        with self.assertRaises(package.PackageError) as caught:
            self.run_package([issue, {'gate': 'G3', 'code': 'x', 'severity': 'warn'}])
        self.assertEqual(caught.exception.args[0], 'gates_failed')
        self.assertIn('G6 audit_receipt_stale', caught.exception.args[1])
        self.assertNotIn('G3', caught.exception.args[1])
        self.assertFalse(self.out.exists())

    def test_a_verification_without_the_teaching_pass_is_refused(self):
        (self.build / 'verification.json').write_text(json.dumps({'verifier': {'model': 'gpt-6.1-sol'}}))
        with self.assertRaises(package.PackageError) as caught:
            self.run_package()
        self.assertEqual(caught.exception.args[0], 'teaching_unchecked')
        self.assertFalse(self.out.exists())

    def test_explicit_owner_waiver_covers_only_g7_and_is_packaged(self):
        (self.build / 'verification.json').write_text(json.dumps({'verifier': {'model': 'gpt-6.1-sol'}}))
        issue = {'gate': 'G7', 'code': 'verification_teaching_incomplete', 'severity': 'error'}
        with patch.object(package.check, 'check_classroom', return_value=[issue]):
            identity = package.package_lesson(self.lesson, self.build, self.out, **self.ids,
                g7_owner_quote='直接发布这节课', g7_confirmed_at='2026-11-04T14:00:00+08:00')
        waiver = json.loads((self.out / 'owner-waiver.json').read_text(encoding='utf-8'))
        self.assertEqual(identity['title'], '本课')
        self.assertEqual(waiver['gate'], 'G7')
        self.assertEqual(waiver['confirmedBy'], 'owner')

    def test_owner_waiver_does_not_cover_non_g7_errors(self):
        issues = [{'gate': 'G7', 'code': 'verification_teaching_incomplete', 'severity': 'error'},
                  {'gate': 'G2', 'code': 'text_overlap', 'severity': 'error'}]
        with patch.object(package.check, 'check_classroom', return_value=issues), self.assertRaises(
                package.PackageError) as caught:
            package.package_lesson(self.lesson, self.build, self.out, **self.ids,
                g7_owner_quote='直接发布这节课', g7_confirmed_at='2026-11-04T14:00:00+08:00')
        self.assertEqual(caught.exception.args[0], 'gates_failed')
        self.assertIn('G2 text_overlap', caught.exception.args[1])

    def test_the_verifier_may_not_be_an_author(self):
        self.ids['author_models'] = ['GPT-6.1-SOL']
        with self.assertRaises(package.PackageError) as caught:
            self.run_package()
        self.assertEqual(caught.exception.args[0], 'verifier_not_independent')

    def test_existing_output_and_missing_goals_are_refused(self):
        self.out.mkdir()
        with self.assertRaises(package.PackageError) as caught:
            self.run_package()
        self.assertEqual(caught.exception.args[0], 'out_exists')
        self.out.rmdir()
        (self.lesson / 'brief.json').write_text('{"goals": []}')
        with self.assertRaises(package.PackageError) as caught:
            self.run_package()
        self.assertEqual(caught.exception.args[0], 'brief_goals_missing')

    def test_objectives_supply_goals_when_the_older_brief_has_no_goals_key(self):
        raw = '{"objectives": ["比较多少", "按顺序数"]}\n'.encode()
        (self.lesson / 'brief.json').write_bytes(raw)

        self.assertEqual(self.run_package()['objective'], '比较多少；按顺序数')
        self.assertEqual((self.out / 'brief.json').read_bytes(), raw)

    def test_explicit_goals_take_precedence_over_objectives(self):
        (self.lesson / 'brief.json').write_text(
            '{"goals": ["数到五"], "objectives": ["其他陈述"]}', encoding='utf-8')

        self.assertEqual(self.run_package()['objective'], '数到五')

    def test_invalid_explicit_goals_do_not_fall_back_to_objectives(self):
        for value in (None, [], [''], '不是数组', [1]):
            with self.subTest(goals=value):
                (self.lesson / 'brief.json').write_text(
                    json.dumps({'goals': value, 'objectives': ['比较多少']}), encoding='utf-8')
                with self.assertRaises(package.PackageError) as caught:
                    self.run_package()
                self.assertEqual(caught.exception.args[0], 'brief_goals_missing')
                self.assertFalse(self.out.exists())

    def test_cli_reports_errors_with_exit_code_one(self):
        argv = ['--lesson', str(self.lesson), '--build', str(self.build), '--out', str(self.out), '--edition-id', 'e', '--revision-id', 'r',
                '--node-id', 'n', '--teacher-code', 't', '--author-model', 'gpt-6.1-sol']
        errors = StringIO()
        with patch.object(package.check, 'check_classroom', return_value=[]), redirect_stderr(errors), redirect_stdout(StringIO()):
            self.assertEqual(package.main(argv), 1)
        self.assertIn('verifier_not_independent', errors.getvalue())


if __name__ == '__main__':
    unittest.main()
