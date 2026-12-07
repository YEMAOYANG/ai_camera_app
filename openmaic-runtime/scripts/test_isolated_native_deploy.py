"""Offline native deployment tests. No server is started or stopped."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import sys
import tempfile
import unittest
from unittest.mock import patch

import isolated_native_deploy as deploy


class IsolatedNativeDeployTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(dir=os.environ['MIRA_TASK_TMPDIR'])
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name).resolve()

    @unittest.skipUnless(sys.platform == 'darwin', 'Uses native APFS clonefile')
    def test_native_directory_clones_do_not_share_files_or_resolve_relative_links_to_old_source(self):
        source, candidate = self.root / 'source', self.root / 'candidate'
        (source / 'packages').mkdir(parents=True)
        original = source / 'packages' / 'component'
        original.write_bytes(os.urandom(32000))
        (source / 'dependency').symlink_to('packages/component')
        deploy.clone(source, candidate)
        copied = candidate / 'dependency'
        self.assertEqual(copied.resolve(), candidate / 'packages/component')
        self.assertEqual(deploy.digest(copied), deploy.digest(original))
        self.assertNotEqual(copied.stat().st_ino, original.stat().st_ino)
        copied.write_bytes(b'candidate only')
        self.assertNotEqual(deploy.digest(copied), deploy.digest(original))

    def test_verifies_all_asset_and_avatar_bodies_and_rejects_one_changed_body(self):
        expected = {'/_next/static/a.js': 'a', '/_next/static/old%20build/b.js': 'b',
                    '/avatars/teacher.png': 'c', '/api/health': 'native', '/health': 'gateway'}
        requested = []
        def get(port, url):
            requested.append((port, url))
            return expected[url]
        with patch.object(deploy, 'get_body', get):
            result = deploy.verify_gets({'a.js': 'a', 'old build/b.js': 'b'}, {'teacher.png': 'c'})
            self.assertEqual(result, {'assetGetCount': 3, 'nativeHealthSha256': 'native', 'gatewayHealthSha256': 'gateway'})
            self.assertEqual(set(requested), {(3100, url) for url in expected if url != '/health'} | {(3101, '/health')})
            with self.assertRaisesRegex(RuntimeError, 'old%20build/b.js'):
                deploy.verify_gets({'a.js': 'a', 'old build/b.js': 'bad'}, {'teacher.png': 'c'})
        self.assertIsNone(deploy.NoRedirect().redirect_request(None, None, 302, None, {}, 'https://example.com'))

    def test_failed_candidate_restores_previous_build_and_uses_stock_loader(self):
        source, workspace = self.root / 'source', self.root / 'workspace'
        old, candidate = source / '.next', workspace / 'candidate/.next'
        for tree, name in ((old, 'prior'), (candidate, 'candidate')):
            (tree / 'static').mkdir(parents=True)
            (tree / 'static' / (name + '.js')).write_text(name)
            (tree / 'BUILD_ID').write_text(name)
        (workspace / 'before').mkdir()
        (source / 'public/avatars').mkdir(parents=True)
        (source / 'public/avatars/teacher.png').write_bytes(b'pinned')
        prepared = {'oldStatic': deploy.tree(old / 'static'), 'candidateStatic': deploy.tree(candidate / 'static'),
                    'candidateArtifact': deploy.tree(candidate), 'candidateBuildSha256': deploy.digest(candidate / 'BUILD_ID'),
                    'candidateBuild': 'candidate', 'avatars': {'teacher.png': hashlib.sha256(b'pinned').hexdigest()}}
        manifest = workspace / 'prepared.json'
        manifest.write_text(json.dumps(prepared))
        operations = []
        def managed(plan, op):
            build = (old / 'BUILD_ID').read_text()
            operations.append((op, build))
            if op == 'start' and build == 'candidate':
                raise RuntimeError('health failed')
        def readback(static, avatars):
            operations.append(('readback', tuple(static)))
            return {}
        with (patch.object(deploy, 'SOURCE', source), patch.object(deploy, 'pins'), patch.object(deploy, 'identity'),
              patch.object(deploy, 'managed', managed), patch.object(deploy, 'verify_gets', readback),
              patch.object(deploy, 'process_ids', return_value=[]), patch.object(deploy, 'clone', shutil.copytree)):
            with self.assertRaisesRegex(RuntimeError, 'receipt bytes'):
                deploy.activate({'minimumSwitchFreeBytes': 1}, workspace, '0' * 64)
            self.assertEqual(operations, [])
            with self.assertRaisesRegex(RuntimeError, 'health failed'):
                deploy.activate({'minimumSwitchFreeBytes': 1}, workspace, deploy.digest(manifest))
        self.assertEqual((old / 'BUILD_ID').read_text(), 'prior')
        self.assertEqual((workspace / '.next.rejected/BUILD_ID').read_text(), 'candidate')
        self.assertEqual(operations, [('readback', ('prior.js',)), ('stop', 'prior'), ('start', 'candidate'),
                                      ('start', 'prior'), ('readback', ('prior.js',))])


if __name__ == '__main__':
    unittest.main()
