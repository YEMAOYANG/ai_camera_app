import contextlib
import io
import json
import os
from pathlib import Path
import tarfile
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import Mock, patch

from courseware.tools import verify_published_legacy_release as legacy


class PublishedLegacyTests(unittest.TestCase):
    def setUp(self):
        temporary = TemporaryDirectory(dir=os.environ['MIRA_TASK_TMPDIR'])
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name).resolve()
        self.expected = {'contentKey': 'a' * 64, 'classroomId': 'tbpub_' + 'a' * 24, 'releaseSha256': 'b' * 64}

    def test_compiler_snapshot_changed_bytes_are_rejected_before_installing(self):
        stream = io.BytesIO()
        with tarfile.open(fileobj=stream, mode='w') as archive:
            contents = b'changed compiler'
            info = tarfile.TarInfo('courseware/tools/build.py')
            info.size = len(contents)
            archive.addfile(info, io.BytesIO(contents))
        with patch.object(legacy.subprocess, 'check_output', return_value=stream.getvalue()):
            with self.assertRaisesRegex(ValueError, 'legacy_compiler_files_changed'):
                legacy.install_compiler(self.root)
        self.assertEqual(list(self.root.iterdir()), [])

    def test_verified_tree_rejects_changed_pcm_changed_evidence_and_extra_file(self):
        files = {'media/voice.wav': b'original PCM', 'verification.json': b'original review'}
        rows = {}
        for name, raw in files.items():
            path = self.root / name
            path.parent.mkdir(exist_ok=True)
            path.write_bytes(raw)
            rows['package/' + name] = {'sha256': legacy.sha(raw), 'byteSize': len(raw)}
        self.assertEqual(legacy.verified_tree(self.root, Path('package'), rows), files)
        for name, raw in files.items():
            with self.subTest(name=name):
                (self.root / name).write_bytes(b'tampered')
                with self.assertRaisesRegex(ValueError, 'legacy_restore_file_changed'):
                    legacy.verified_tree(self.root, Path('package'), rows)
                (self.root / name).write_bytes(raw)
        (self.root / 'extra.json').write_text('{}')
        with self.assertRaisesRegex(ValueError, 'legacy_restore_file_set_changed'):
            legacy.verified_tree(self.root, Path('package'), rows)

    def test_same_index_is_required_for_both_independent_cloud_restores(self):
        index = {'schemaVersion': 'mira.courseware-backup.v1', 'sourceRoots': ['package'], 'symlinks': [],
                 'files': [{'path': 'package/body.json', 'sha256': 'c' * 64, 'byteSize': 17}]}
        scope = {'contentKeys': [self.expected['contentKey']], 'missingRoots': [],
                 'releases': [self.expected], 'roots': index['sourceRoots']}
        proof = {'archiveSha256': 'd' * 64, 'pathIndexSha256': legacy.sha(legacy.canonical(index) + b'\n'),
                 'files': 1, 'bytes': 17, 'portableRestoreToolMatched': True, 'publicationSnapshotMatched': True,
                 'restoredInternalLinks': 0, 'ok': True}

        def validate(cos):
            pins = []
            for name, value in zip(legacy.RECOVERY_FILES, (scope, index, proof, cos), strict=True):
                raw = json.dumps(value).encode()
                (self.root / name).write_bytes(raw)
                pins.append(legacy.sha(raw))
            return legacy.pinned_recovery(self.root, self.expected, pins)

        self.assertEqual(len(validate({**proof, 'independentCOSDownload': True})[0]), 1)
        for changes, error in [({'independentCOSDownload': False}, 'legacy_restore_not_independent'),
                               ({'archiveSha256': 'e' * 64}, 'legacy_restore_not_independent'),
                               ({'pathIndexSha256': 'e' * 64}, 'legacy_restore_receipt_invalid')]:
            with self.subTest(changes=changes), self.assertRaisesRegex(ValueError, error):
                validate({**proof, 'independentCOSDownload': True, **changes})

    def test_unpublished_identity_is_rejected_before_any_rebuild_or_scope_read(self):
        repository = Mock()
        conn = Mock(dialect='postgresql')
        repository.transaction.return_value = contextlib.nullcontext(conn)
        repository.get_build.return_value = {'status': 'prepared', 'part_index': 1}
        with self.assertRaisesRegex(ValueError, 'legacy_release_not_currently_published'):
            legacy.read_publication(repository, self.expected)
        conn.execute.assert_called_once_with('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY')

    def test_tampered_pcm_is_refused_before_running_historical_code(self):
        name = 'voice-' + legacy.sha(b'original') + '.wav'
        body = {'stage': {'id': 'frozen-stage', 'createdAt': 17},
                'scenes': [{'actions': [{'type': 'speech',
                                        'audioUrl': '/api/classroom-media/frozen-stage/media/' + name}]}]}
        with patch.object(legacy, 'install_compiler') as install:
            with self.assertRaisesRegex(ValueError, 'legacy_media_name_or_bytes_changed'):
                legacy.replay_compiler(self.root, self.root, 'frozen-stage', 17, body, {name: b'tampered'})
            install.assert_not_called()

    def test_cli_does_not_admit_apply_or_a_compiler_override(self):
        for option in ('--apply', '--compiler'):
            with self.subTest(option=option), contextlib.redirect_stderr(io.StringIO()), self.assertRaises(SystemExit):
                legacy.main(['--package', 'p', '--source', 's', '--recovery', 'r',
                             '--content-key', 'a' * 64, '--release-sha256', 'b' * 64,
                             '--recovery-sha256', *['c' * 64] * 4, option])
