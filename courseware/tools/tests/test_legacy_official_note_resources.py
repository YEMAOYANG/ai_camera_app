from copy import deepcopy
from hashlib import sha256
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch

from backend.content.courseware_official_notes import RESOURCE_NAMES, official_note_resources
from backend.tests.test_courseware_release import refresh_receipts, sample_inputs
from content.courseware_release import build_release, validate_light_release
from courseware.tools import check, verify, verify_dispatch_preflight


def legacy_review():
    return {
        'objectives': ['Compare quantities'],
        'binding': {'classHours': ['lesson_1', 'lesson_2']},
        'resourcesByOfficialPeriod': [
            {'id': f'lesson_{hour}', 'title': f'Period {hour}', 'resources': {
                kind: {'resourceId': f'{hour}-{kind}', 'status': 'reviewed', 'pageCount': 2,
                       'pages': [{'page': page, 'finding': f'Reviewed {hour}/{kind}/{page}'}
                                 for page in (1, 2)]}
                for kind in RESOURCE_NAMES
            }}
            for hour in (1, 2)
        ],
    }


def fetch_results(notes):
    return [
        {'period': period['id'], 'kind': kind, 'resourceId': item['resourceId'],
         'page': page['page'], 'status': 200, 'bytes': 10, 'sha256': 'a' * 64}
        for period in notes['resourcesByOfficialPeriod']
        for kind, item in period['resources'].items()
        for page in item['pages']
    ]


class LegacyOfficialNoteTests(TestCase):
    def test_projection_and_release_validation_preserve_the_raw_note(self):
        notes = legacy_review()
        unchanged = deepcopy(notes)
        projected = official_note_resources(notes)
        self.assertEqual(set(projected), set(RESOURCE_NAMES.values()))
        self.assertEqual(sum(len(r['findings']) for r in projected.values()), 16)
        self.assertEqual(notes, unchanged)
        inputs = sample_inputs()
        inputs['notes'] = notes
        refresh_receipts(inputs)
        self.assertEqual(validate_light_release(build_release(inputs), inputs['manifest']), [])
        self.assertEqual(inputs['notes'], unchanged)

    def test_legacy_requires_reviewed_consecutive_pages_and_both_periods(self):
        cases = (
            ('pages', [{'page': 2, 'finding': 'Second'}, {'page': 3, 'finding': 'Third'}], 'page 1'),
            ('pages', [{'page': 1, 'finding': ''}, {'page': 2, 'finding': 'Second'}], 'unread'),
            ('status', 'unread', 'reviewed resource'),
            ('pageCount', 3, 'declared page count'),
        )
        for field, value, error in cases:
            notes = legacy_review()
            notes['resourcesByOfficialPeriod'][0]['resources']['coursewares'][field] = value
            with self.subTest(field=field, value=value), self.assertRaisesRegex(ValueError, error):
                official_note_resources(notes)
        notes = legacy_review()
        notes['resourcesByOfficialPeriod'].pop()
        with self.assertRaisesRegex(ValueError, 'bound official periods'):
            official_note_resources(notes)

    def test_both_formats_must_describe_the_same_review(self):
        notes = legacy_review()
        notes['resources'] = official_note_resources(notes)
        self.assertEqual(official_note_resources(notes), notes['resources'])
        notes['resources']['courseware']['findings'][0]['finding'] = 'Unrelated content'
        with self.assertRaisesRegex(ValueError, 'reviews conflict'):
            official_note_resources(notes)

    def test_pinned_fetch_catches_trailing_omission_and_never_mutates_quiz_inputs(self):
        notes = legacy_review()
        with TemporaryDirectory() as folder:
            root = Path(folder)
            receipt = root / 'output/courseware-lessons/lesson/official/fetch.json'
            receipt.parent.mkdir(parents=True)
            receipt.write_text(json.dumps({'results': fetch_results(notes)}))
            notes['source'] = {'path': str(receipt.relative_to(root)),
                               'sha256': sha256(receipt.read_bytes()).hexdigest()}
            notes_file = root / 'official-notes.json'
            notes_file.write_text(json.dumps(notes))
            original_bytes = notes_file.read_bytes()

            sample = sample_inputs()
            body = sample['body']
            media = root / 'media'
            media.mkdir()
            for name, content in sample['media'].items():
                (media / name).write_bytes(content)
            questions = body['scenes'][1]['content']['questions']
            body['scenes'][1]['content']['questions'] = [
                {**questions[0], 'id': f'q{i}'} for i in range(5)
            ]

            def quiz_fingerprints(document):
                requests = verify.build_requests(body, document, media=media, speech_context_version=3)
                return [verify_dispatch_preflight._fingerprint(
                            r, [sha256(Path(path).read_bytes()).hexdigest() for path in r['images']])
                        for r in requests if r['kind'].startswith('question_')]

            before = quiz_fingerprints(notes)
            self.assertEqual(len(before), 4)
            with patch.object(check, '__file__', str(root / 'courseware/tools/check.py')):
                self.assertEqual(check._g0_resources(notes), official_note_resources(notes))
                self.assertEqual(quiz_fingerprints(notes), before)
                self.assertEqual(notes_file.read_bytes(), original_bytes)

                incomplete = deepcopy(notes)
                slides = incomplete['resourcesByOfficialPeriod'][1]['resources']['coursewares']
                slides['pages'].pop()
                slides['pageCount'] = 1
                with self.assertRaisesRegex(ValueError, 'pinned official fetch inventory'):
                    check._g0_resources(incomplete)

                receipt.write_text('{}')
                with self.assertRaisesRegex(ValueError, 'inventory changed'):
                    check._g0_resources(notes)
