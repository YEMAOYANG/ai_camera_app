"""New runtime objects may share extents, never inodes or mutable contents."""
import errno
import os
from pathlib import Path
import stat
import sys
import tempfile
import unittest
from unittest.mock import patch

from courseware.tools import verify_runtime_supplement as runtime
from courseware.tools.tests import test_verify_runtime_supplement_review as review_fixtures


class RuntimeMaterializationTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(dir=os.environ['MIRA_TASK_TMPDIR'])
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name).resolve()
        self.source = self.root / 'verified-original'
        self.raw = b'original verified object\n' * 4096
        self.source.write_bytes(self.raw)
        self.source.chmod(0o640)
        os.utime(self.source, ns=(1700000000000000000, 1700000000123456789))
        self.destination = self.root / 'new-object'

    @unittest.skipUnless(sys.platform == 'darwin', 'Real clonefile requires macOS/APFS')
    def test_real_clone_preserves_bytes_mode_mtime_and_has_independent_inode(self):
        self.assertTrue(runtime._materialize_verified(self.raw, self.destination, self.source))
        original, copied = self.source.stat(), self.destination.stat()
        self.assertEqual(self.destination.read_bytes(), self.raw)
        self.assertEqual(stat.S_IMODE(copied.st_mode), stat.S_IMODE(original.st_mode))
        self.assertEqual(copied.st_mtime_ns, original.st_mtime_ns)
        self.assertNotEqual(copied.st_ino, original.st_ino)
        self.destination.write_bytes(b'new object edited independently')
        self.assertEqual(self.source.read_bytes(), self.raw)

    def test_only_explicit_platform_or_filesystem_unsupported_errors_fall_back(self):
        for error in [runtime.BackupError('sidecar_clone_requires_macos; no ordinary-copy fallback'),
                      OSError(errno.ENOTSUP, 'not supported'), OSError(errno.EXDEV, 'different filesystem')]:
            with self.subTest(error=error), patch.object(runtime, '_clone_file', side_effect=error):
                self.assertFalse(runtime._materialize_verified(self.raw, self.destination, self.source))
            self.assertEqual(self.destination.read_bytes(), self.raw)
            self.assertNotEqual(self.destination.stat().st_ino, self.source.stat().st_ino)
            self.destination.write_bytes(b'independent copy')
            self.assertEqual(self.source.read_bytes(), self.raw)
            self.destination.unlink()

    def test_real_io_errors_are_not_disguised_as_unsupported_copy_fallback(self):
        for error in [OSError(errno.EIO, 'I/O failure'), OSError(errno.ENOSPC, 'full'),
                      runtime.BackupError('sidecar_clone_failed: ' + os.strerror(errno.EACCES))]:
            with self.subTest(error=error), patch.object(runtime, '_clone_file', side_effect=error):
                with self.assertRaises(type(error)):
                    runtime._materialize_verified(self.raw, self.destination, self.source)
            self.assertFalse(self.destination.exists())
            self.assertEqual(self.source.read_bytes(), self.raw)

    def test_bad_clone_content_and_hardlinks_are_rejected_and_new_target_removed(self):
        def wrong(source, destination):
            destination.write_bytes(b'not the verified original')
        for operation in [wrong, os.link]:
            with self.subTest(operation=operation), patch.object(runtime, '_clone_file', side_effect=operation):
                with self.assertRaises(ValueError):
                    runtime._materialize_verified(self.raw, self.destination, self.source)
            self.assertFalse(self.destination.exists())
            self.assertEqual(self.source.read_bytes(), self.raw)

    def test_source_change_during_clone_is_rejected_without_repairing_the_source(self):
        def changed(source, destination):
            destination.write_bytes(self.raw)
            source.write_bytes(b'external source change')
        with patch.object(runtime, '_clone_file', side_effect=changed), self.assertRaisesRegex(ValueError, 'source_changed'):
            runtime._materialize_verified(self.raw, self.destination, self.source)
        self.assertFalse(self.destination.exists())
        self.assertEqual(self.source.read_bytes(), b'external source change')

    def test_existing_frozen_destination_is_never_rewritten(self):
        self.destination.write_bytes(b'frozen object')
        before = self.destination.stat()
        with patch.object(runtime, '_clone_file') as cloner, self.assertRaisesRegex(ValueError, 'destination_exists'):
            runtime._materialize_verified(self.raw, self.destination, self.source)
        cloner.assert_not_called()
        self.assertEqual(self.destination.read_bytes(), b'frozen object')
        self.assertEqual(self.destination.stat().st_mtime_ns, before.st_mtime_ns)

    def test_clone_and_plain_copy_produce_identical_manifest_and_model_context_bytes(self):
        owner = review_fixtures.RuntimeArtifactBoundaryReviewTests(methodName='runTest')
        owner.setUp();self.addCleanup(owner.doCleanups)
        fixture = owner.fixture('materialization')
        first = owner.bundle(fixture, out=owner.root / 'first-bundle')
        with patch.object(runtime, '_clone_file', side_effect=OSError(errno.ENOTSUP, 'unsupported')):
            second = owner.bundle(fixture, out=owner.root / 'copy-bundle')
        self.assertEqual((first.root / runtime.MANIFEST).read_bytes(), (second.root / runtime.MANIFEST).read_bytes())
        self.assertEqual(first.sha256, second.sha256)
        self.assertEqual(first.manifest['modelCaptures'], second.manifest['modelCaptures'])


if __name__ == '__main__':
    unittest.main()
