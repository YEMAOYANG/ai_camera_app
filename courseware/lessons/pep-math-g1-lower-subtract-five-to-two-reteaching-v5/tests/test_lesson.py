from collections import Counter
from hashlib import sha256
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from backend.content.textbook_interactive_narration import interactive_cues
from courseware.tools.build import prepare
from courseware.tools.check import check_classroom
from courseware.tools.game_audio import verify_recordings, cue_speech_references, game_only_speech_ids


LESSON = Path(__file__).resolve().parents[1]
ROOT = LESSON.parents[2]


def read(path):
    return json.loads(path.read_text())


def digest(path):
    return sha256(path.read_bytes()).hexdigest()


class SubtractFiveToTwoLessonTest(unittest.TestCase):
    def test_official_scope_and_all_companion_pages(self):
        notes = read(LESSON / 'official-notes.json')
        identity = read(LESSON / 'identity.json')
        self.assertEqual(identity['editionId'], 'pep-math-g1-lower-2022-standard')
        self.assertEqual(identity['revisionId'], 'directory-6205d2037284e91f10b25edd')
        self.assertEqual(identity['nodeId'], '090d7805-fe17-41f0-8352-73c079fe6ac4')
        self.assertEqual(identity['officialActivityId'], '3bdb2177-6515-2e62-a6b8-b15b8a9c6ac9')
        textbook = notes['officialTextbook']
        self.assertEqual(textbook['directTeachingPrintedPages'], [16])
        self.assertEqual(textbook['assetPages'], [21])
        self.assertEqual(textbook['relatedPracticePrintedPages'], [])
        self.assertIn('印17', textbook['boundary'])
        for proof in textbook['pageProof']:
            path = ROOT / proof['path']
            self.assertEqual(path.stat().st_size, proof['bytes'])
            self.assertEqual(digest(path), proof['sha256'])
        sources = notes['sourceEvidence']
        for name in ('prepManifest', 'textbookPageManifest'):
            self.assertEqual(digest(ROOT / sources[name]), sources[name + 'Sha256'])
        activity = sources['exactActivity']
        self.assertEqual(digest(ROOT / activity['path']), activity['sha256'])
        manifest = ROOT / sources['prepManifest']
        pack = read(manifest)['classHours'][0]['resources']
        counts = {'courseware': 23, 'teachingDesign': 5, 'learningTaskSheet': 2, 'afterClassExercise': 1}
        self.assertEqual(sum(counts.values()), sources['companionPageCount'])
        for name, count in counts.items():
            pages = pack[name]['pages']
            self.assertEqual([p['page'] for p in pages], list(range(1, count + 1)))
            for record in pages:
                path = manifest.parent / record['path']
                self.assertEqual(path.stat().st_size, record['bytes'])
                self.assertEqual(digest(path), record['sha256'])

    def test_original_quiz_and_traced_art(self):
        lesson = read(LESSON / 'lesson.json')
        brief = read(LESSON / 'brief.json')
        notes = read(LESSON / 'official-notes.json')
        self.assertEqual(brief['goals'], notes['objectives'])
        self.assertEqual(brief['officialNotesSha256'], digest(LESSON / 'official-notes.json'))
        self.assertEqual([p['key'] for p in brief['pageSequence']], [s['key'] for s in lesson['scenes']])
        self.assertEqual([(g['template'], g['version']) for g in brief['games']],
                         [('magnetMarbles', 1), ('fallingTiles', 1)])
        provenance = read(LESSON / 'asset-provenance.json')
        for receipt in provenance['atlasReceipts'].values():
            self.assertEqual(digest(LESSON / receipt['path']), receipt['sha256'])
        art = provenance['assets']
        self.assertEqual({key for key, row in art.items() if row['usedBy']}, set(lesson['images']))
        self.assertEqual({key for row in notes['factChecks'] for key in row['images']}, set(art))
        for row in notes['factChecks']:
            self.assertGreaterEqual(len({source['resource'] for source in row['sources']}), 2)
            for source in row['sources']:
                self.assertLessEqual(set(source['pageRefs']), set(notes['resources'][source['resource']]['pageRefs']))
        for key, row in art.items():
            self.assertEqual(digest(LESSON / row['path']), row['sha256'], key)
            if 'generatedSource' in row:
                self.assertEqual(digest(LESSON / row['generatedSource']), row['generatedSourceSha256'], key)
            else:
                self.assertEqual(digest(LESSON / row['renderSource']), row['renderSourceSha256'], key)
                self.assertEqual(row['inputs'], {dep: art[dep]['sha256'] for dep in row['inputs']})
        questions = next(s['questions'] for s in lesson['scenes'] if s['type'] == 'quiz')
        self.assertEqual(Counter(q['answer'][0] for q in questions), {'a': 2, 'b': 2, 'c': 2})
        self.assertEqual(questions[1]['visual']['image'], 'q-tag-prompt')
        self.assertEqual(questions[-1]['options']['a']['visual']['image'], 'q-seed-a')

    def test_regular_builder_reaches_prevoice_boundary(self):
        with TemporaryDirectory() as workspace:
            draft = prepare(LESSON, workspace, stage_id='subtract-five-to-two-test', now_ms=1)
            body = draft['body']
            issues = check_classroom(body, Path(workspace) / 'media', notes=read(LESSON / 'official-notes.json'),
                                     roster=draft['roster'], grade=1, teaching=True, require_play=True)
            self.assertEqual({issue['code'] for issue in issues if issue['severity'] == 'error'}, {
                'speech_audio_missing', 'quiz_questionAudioUrl_missing', 'game_audio_invalid', 'play_receipt_missing',
            })
            self.assertNotIn('media_unreferenced', {issue['code'] for issue in issues})
            self.assertTrue(all(issue['code'] == 'speech_too_long' for issue in issues if issue['severity'] == 'warn'), issues)
            games = [interactive_cues(s['content']['html']) for s in body['scenes'] if s['type'] == 'interactive']
            self.assertEqual([len(cues) for cues in games], [14, 6])
            references = cue_speech_references(body)
            self.assertTrue(all(r['sourceSceneId'] == r['targetSceneId'] for r in references))
            self.assertEqual(len(game_only_speech_ids(body)), 20)
            self.assertLessEqual(max(len(line['text']) for line in draft['lines']), 40)
            verify_recordings(body, before_voice=True)


class CurrentTeacherHandoffContractTest(unittest.TestCase):
    def test_every_result_followup_waits_for_one_real_first_demo_before_clean_handoff(self):
        lesson = read(LESSON / 'lesson.json')
        for scene in [s for s in lesson['scenes'] if s['type'] == 'interactive']:
            script = scene['script']
            waits = [i for i, beat in enumerate(script) if beat.get('waitForDemoResult')]
            self.assertEqual(len(waits), 1)
            wait = waits[0]
            self.assertEqual(script[wait]['setState'], {'pause': False})
            self.assertEqual(script[0]['setState'], {'demo': True, 'level': 1, 'pause': True})
            handoff = next(i for i, beat in enumerate(script)
                if beat.get('setState') == {'demo': False, 'level': 1, 'pause': False})
            self.assertLess(wait, handoff)
            self.assertTrue(any('say' in beat for beat in script[wait + 1:handoff]))
            self.assertEqual(scene['gameAudioVersion'], 2)
