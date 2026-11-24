import hashlib
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from PIL import Image

from courseware.tools import package
from courseware.tools.tests.test_package import body


class VisualBaselinePackageTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        self.lesson, self.build, self.out = (self.root / name for name in ('lesson', 'build', 'package'))
        self.lesson.mkdir()
        (self.build / 'media').mkdir(parents=True)
        (self.build / 'media/a.wav').write_bytes(b'recorded audio')
        (self.lesson / 'official-notes.json').write_text('{"resources": {}}')
        for name, data in {'body.json': body(), 'roster.json': {}, 'audit-receipt.json': {'ok': True},
                           'play-receipt.json': {}, 'verification.json': {'verifier': {'model': 'reviewer-model'},
                                                                       'goalsChecked': 4},
                           'draft.json': {'grade': 1}}.items():
            (self.build / name).write_text(json.dumps(data))
        self.brief = {'goals': ['认识数量']}

    def png(self, relative='visual-baselines/result.png'):
        target = self.lesson / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        with Image.new('RGB', (8, 8), (23, 63, 49)) as picture:
            picture.save(target, format='PNG')
        return target

    def declare(self, relative, digest):
        self.brief.setdefault('criticalVisualChecks', []).append(
            {'id': 'result', 'sceneId': 'scene-one', 'baseline': {'path': relative, 'sha256': digest}})

    def run_package(self):
        (self.lesson / 'brief.json').write_text(json.dumps(self.brief, ensure_ascii=False, indent=3) + '\n')
        with patch.object(package.check, 'check_classroom', return_value=[]):
            package.package_lesson(self.lesson, self.build, self.out, edition_id='e', revision_id='r',
                                   node_id='n', teacher_code='teacher', author_models=['writer-model'])

    def test_declared_png_is_packaged_outside_media_and_brief_bytes_are_preserved(self):
        picture = self.png()
        self.declare('visual-baselines/result.png', hashlib.sha256(picture.read_bytes()).hexdigest())
        self.run_package()
        self.assertEqual((self.out / 'visual-baselines/result.png').read_bytes(), picture.read_bytes())
        self.assertEqual((self.out / 'brief.json').read_bytes(), (self.lesson / 'brief.json').read_bytes())
        self.assertEqual(sorted(p.name for p in (self.out / 'media').iterdir()), ['a.wav'])

    def test_undeclared_baselines_do_not_change_legacy_package_contents(self):
        self.png()
        self.run_package()
        self.assertFalse((self.out / 'visual-baselines').exists())

    def test_absolute_parent_windows_and_media_paths_are_rejected_before_output_creation(self):
        for relative in ('/outside.png', '../outside.png', 'a/../outside.png', './outside.png',
                         'a//outside.png', 'C:/outside.png', 'a\\outside.png', 'media/result.png',
                         'body.json/result.png'):
            with self.subTest(relative=relative):
                self.brief['criticalVisualChecks'] = []
                self.declare(relative, 'a' * 64)
                with self.assertRaises(package.PackageError):
                    self.run_package()
                self.assertFalse(self.out.exists())

    def test_file_and_directory_symlinks_cannot_escape_the_source(self):
        outside = self.root / 'outside'
        outside.mkdir()
        image = self.png()
        raw = image.read_bytes()
        (outside / 'result.png').write_bytes(raw)
        for relative, link, target in (('link.png', self.lesson / 'link.png', outside / 'result.png'),
                                      ('linked/result.png', self.lesson / 'linked', outside)):
            with self.subTest(relative=relative):
                link.symlink_to(target, target_is_directory=target.is_dir())
                self.brief['criticalVisualChecks'] = []
                self.declare(relative, hashlib.sha256(raw).hexdigest())
                with self.assertRaises(package.PackageError) as caught:
                    self.run_package()
                self.assertEqual(caught.exception.args[0], 'visual_baseline_link')
                self.assertFalse(self.out.exists())

    def test_hash_mismatch_is_rejected(self):
        self.png()
        self.declare('visual-baselines/result.png', '0' * 64)
        with self.assertRaises(package.PackageError) as caught:
            self.run_package()
        self.assertEqual(caught.exception.args[0], 'visual_baseline_sha_mismatch')
        self.assertFalse(self.out.exists())

    def test_png_extension_does_not_accept_truncated_png_or_a_different_image_format(self):
        image = self.png()
        disguised = io.BytesIO()
        with Image.new('RGB', (2, 2)) as picture:
            picture.save(disguised, format='GIF')
        for raw in (b'\x89PNG\r\n\x1a\n', disguised.getvalue()):
            with self.subTest(raw=raw[:8]):
                image.write_bytes(raw)
                self.brief['criticalVisualChecks'] = []
                self.declare('visual-baselines/result.png', hashlib.sha256(raw).hexdigest())
                with self.assertRaises(package.PackageError) as caught:
                    self.run_package()
                self.assertEqual(caught.exception.args[0], 'visual_baseline_not_png')
                self.assertFalse(self.out.exists())

    def test_two_checks_can_share_one_exact_baseline(self):
        image = self.png()
        digest = hashlib.sha256(image.read_bytes()).hexdigest()
        self.declare('visual-baselines/result.png', digest)
        self.declare('visual-baselines/result.png', digest)
        self.run_package()
        self.assertEqual(list((self.out / 'visual-baselines').iterdir()), [self.out / 'visual-baselines/result.png'])


if __name__ == '__main__':
    unittest.main()
