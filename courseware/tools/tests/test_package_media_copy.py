import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from courseware.tools import package


class PackageMediaCopyTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        self.source = self.root / 'media'
        self.source.mkdir()
        (self.source / 'current.wav').write_bytes(b'original recorded audio')
        (self.source / 'unused.wav').write_bytes(b'previous draft')
        self.destination = self.root / 'package-media'

    def referenced_body(self):
        return {'audioUrl': '/api/classroom-media/stage/media/current.wav'}

    @unittest.skipUnless(sys.platform == 'darwin', 'APFS clonefile is macOS-only')
    def test_real_clone_keeps_bytes_and_source_independent(self):
        self.destination.mkdir()
        destination = self.destination / 'current.wav'
        # Call clonefile itself: a successful test must not be an ordinary-copy fallback.
        package._clone_file(self.source / 'current.wav', destination)
        self.assertEqual(destination.read_bytes(), b'original recorded audio')
        self.assertNotEqual(destination.stat().st_ino, (self.source / 'current.wav').stat().st_ino)
        destination.write_bytes(b'new package edit')
        self.assertEqual((self.source / 'current.wav').read_bytes(), b'original recorded audio')

    def test_unsupported_clone_falls_back_without_linking_or_including_unused_media(self):
        with patch.object(package, '_clone_file', side_effect=package.BackupError('unsupported')):
            package._copy_referenced_media(self.referenced_body(), self.source, self.destination)
        self.assertEqual(sorted(p.name for p in self.destination.iterdir()), ['current.wav'])
        destination = self.destination / 'current.wav'
        self.assertEqual(destination.read_bytes(), b'original recorded audio')
        destination.write_bytes(b'package-only change')
        self.assertEqual((self.source / 'current.wav').read_bytes(), b'original recorded audio')

    def test_os_clone_failure_falls_back_for_nested_synthetic_media(self):
        nested = self.source / 'images'
        nested.mkdir()
        (nested / 'picture.png').write_bytes(b'image bytes')
        with patch.object(package, '_clone_file', side_effect=OSError('cross-device clone')):
            package._copy_referenced_media({}, self.source, self.destination)
        self.assertEqual((self.destination / 'images/picture.png').read_bytes(), b'image bytes')
        self.assertEqual((self.destination / 'current.wav').read_bytes(), b'original recorded audio')

    def test_supported_clone_is_used_for_referenced_media(self):
        def clone(source, destination):
            destination.write_bytes(source.read_bytes())

        with patch.object(package, '_clone_file', side_effect=clone) as copier, \
                patch.object(package.shutil, 'copyfile', side_effect=AssertionError('ordinary copy used')):
            package._copy_referenced_media(self.referenced_body(), self.source, self.destination)
        copier.assert_called_once_with(self.source / 'current.wav', self.destination / 'current.wav')
        self.assertEqual((self.destination / 'current.wav').read_bytes(), b'original recorded audio')


if __name__ == '__main__':
    unittest.main()
