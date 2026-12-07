import hashlib
import json
from pathlib import Path
import shutil
import tempfile
import types
import unittest
from unittest.mock import Mock, patch
from PIL import Image

from courseware.tools import build
from courseware.tools import prevoice_native_preview as preview


class SilentSourceProjectionTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name).resolve()
        self.source = self.root / 'courseware/lessons/fixture'
        self.source.parent.mkdir(parents=True)
        shutil.copytree(Path(__file__).parent / 'fixtures/build_lesson', self.source)
        (self.source / 'official-notes.json').write_text('{}\n')
        self.work = self.root / 'output/courseware-lessons/fixture/work'
        self.work.mkdir(parents=True)
        self.workspace = self.root / 'disposable'
        self.workspace.mkdir(mode=0o700)
        self.draft = build.prepare(self.source, self.work, stage_id='fixture-source', now_ms=123)

    def prepare(self, scenes=('scene-intro',), **kwargs):
        sha = lambda path: hashlib.sha256(path.read_bytes()).hexdigest()
        return preview.prepare_source_projection(self.source, self.work,
            sha(self.work / 'draft.json'), sha(self.source / 'official-notes.json'),
            list(scenes), self.workspace, root=self.root, **kwargs)

    def test_current_compiler_projection_never_opens_a_real_database_or_model(self):
        before = preview.source_snapshot(self.source, self.work)
        trap = types.ModuleType('core.database')
        trap.Database = Mock(side_effect=AssertionError('A DB must not be constructed'))
        config = types.ModuleType('core.config')
        config.AppConfig = Mock(side_effect=AssertionError('No real application configuration'))
        with patch.dict('sys.modules', {'core.database': trap, 'core.config': config}):
            payload, frozen = self.prepare()
        trap.Database.assert_not_called()
        config.AppConfig.assert_not_called()
        self.assertEqual(before, frozen)
        self.assertTrue(preview.unchanged(frozen))
        self.assertTrue(payload['classroom']['stage']['fixedTextbook'])
        self.assertTrue(all(not scene['actions'] for scene in payload['classroom']['scenes']))
        self.assertEqual(payload['cases'][0]['type'], 'slide')
        self.assertEqual(payload['release']['studentActivityControls']['scenes'], [])
        self.assertTrue(all(row['mimeType'].startswith('image/') for row in payload['release']['media']))
        self.assertFalse((self.work / 'body.json').exists())
        self.assertEqual(list(self.workspace.iterdir()), [])

    def test_stale_source_is_rejected_instead_of_hand_editing_the_frozen_draft(self):
        file = self.source / 'lesson.json'
        lesson = json.loads(file.read_bytes())
        lesson['title'] = 'a necessary source correction'
        file.write_text(json.dumps(lesson))
        before = (self.work / 'draft.json').read_bytes()
        with self.assertRaisesRegex(ValueError, 'exact current source compilation'):
            self.prepare()
        self.assertEqual((self.work / 'draft.json').read_bytes(), before)

    def test_quiz_requires_the_real_first_question_and_keeps_frozen_image_choices(self):
        source = self.source / 'lesson.json'
        lesson = json.loads(source.read_bytes())
        quiz = next(item for item in lesson['scenes'] if item['type'] == 'quiz')
        first = quiz['questions'][0]
        for option in first['options'].values():
            option['visual'] = {'kind': 'asset', 'image': 'picture', 'alt': option['label']}
        source.write_text(json.dumps(lesson))
        draft = build.prepare(self.source, self.work, stage_id='fixture-source', now_ms=123)
        quiz_id, question_id = 'scene-' + quiz['key'], first['id']
        with self.assertRaisesRegex(ValueError, 'first question'):
            self.prepare((quiz_id,), quiz_question=(quiz_id, 'incorrect-question'))
        with self.assertRaisesRegex(ValueError, 'existing slide/game'):
            self.prepare((quiz_id,))
        payload, snapshot = self.prepare((quiz_id,), quiz_question=(quiz_id, question_id))
        self.assertTrue(preview.unchanged(snapshot))
        projected = next(scene for scene in payload['classroom']['scenes'] if scene['id'] == quiz_id)
        actual = projected['content']['questions'][0]
        self.assertNotIn('answer', actual)
        self.assertNotIn('questionAudioUrl', actual)
        self.assertEqual(payload['cases'][0]['questionId'], question_id)
        self.assertEqual(payload['cases'][0]['sourceContentSha256'], preview.digest(preview.canonical(
            next(scene['content'] for scene in draft['body']['scenes'] if scene['id'] == quiz_id))))
        refs = {row['path']: row for row in payload['release']['media']}
        for visual in actual['optionVisuals'].values():
            self.assertEqual(visual['kind'], 'image')
            self.assertIn(visual['src'], refs)
            self.assertTrue(visual['src'].startswith('/api/classroom-media/' + payload['classroom']['id'] + '/media/'))

    def test_finished_work_may_omit_unreferenced_registered_picture(self):
        lesson_file = self.source / 'lesson.json'
        lesson = json.loads(lesson_file.read_bytes())
        Image.new('RGB', (2, 3), (83, 177, 23)).save(self.source / 'assets/unused.png')
        lesson['images']['unused'] = {'file': 'assets/unused.png'}
        lesson_file.write_text(json.dumps(lesson))
        build.prepare(self.source, self.work, stage_id='fixture-source', now_ms=123)
        draft_text = (self.work / 'draft.json').read_text()
        removed = []
        for picture in (self.work / 'media').glob('*.png'):
            if '/media/' + picture.name not in draft_text:
                removed.append(picture.name)
                picture.unlink()
        self.assertTrue(removed)
        payload, frozen = self.prepare()
        self.assertEqual(payload['cases'][0]['type'], 'slide')
        self.assertTrue(preview.unchanged(frozen))

    def test_wrong_hash_and_modified_picture_fail_before_any_browser(self):
        with self.assertRaisesRegex(ValueError, 'Frozen SHA mismatch'):
            preview.prepare_source_projection(self.source, self.work, '0' * 64, '0' * 64,
                ['scene-intro'], self.workspace, root=self.root)
        picture = next((self.work / 'media').glob('pic-*.png'))
        picture.write_bytes(b'changed frozen PNG')
        with self.assertRaisesRegex(ValueError, 'Frozen picture differs'):
            self.prepare()

    def test_quiz_duplicate_and_linked_inputs_cannot_expand_the_scope(self):
        for scenes in [('scene-quiz',), ('scene-intro', 'scene-intro')]:
            with self.subTest(scenes=scenes), self.assertRaises(ValueError):
                self.prepare(scenes)
        alias = self.source / 'linked-file'
        alias.symlink_to(self.work / 'draft.json')
        with self.assertRaisesRegex(ValueError, 'unlinked file'):
            self.prepare()


if __name__ == '__main__':
    unittest.main()
