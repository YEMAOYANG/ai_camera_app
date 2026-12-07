import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

from courseware.tools.prepublish_offline_projection import ROOT, run_projection


def digest(value):
    return hashlib.sha256(json.dumps(value, ensure_ascii=False, sort_keys=True,
                                     separators=(',', ':')).encode()).hexdigest()


class OfflineProjectionTests(unittest.TestCase):
    def test_child_rejects_bad_hash_wrong_revision_and_missing_node_before_release_check(self):
        with tempfile.TemporaryDirectory() as folder:
            workspace = Path(folder)
            package = workspace / 'frozen-package'
            package.mkdir()
            identity = {'editionId': 'edition', 'revisionId': 'revision', 'nodeId': 'node'}
            (package / 'identity.json').write_text(json.dumps(identity), encoding='utf-8')
            manifest = {**identity, 'units': [{'lessons': [{'nodeId': 'node'}]}]}
            manifest_path = workspace / 'manifest.json'
            cases = (
                (manifest, '0' * 64, 'canonical SHA-256 mismatch'),
                ({**manifest, 'revisionId': 'other'}, None, 'edition or revision'),
                ({**manifest, 'units': []}, None, 'node is absent'),
                (manifest, None, 'G0–G8 check failed'),
            )
            for value, expected, error in cases:
                with self.subTest(error=error):
                    manifest_path.write_text(json.dumps(value, indent=2), encoding='utf-8')
                    with self.assertRaisesRegex(ValueError, error):
                        run_projection(workspace, package, {}, manifest_path, expected or digest(value))

    def test_child_guard_denies_dotenv_live_runtime_network_and_outside_write(self):
        guard_code = """
import os
from pathlib import Path
import socket
import sys
from courseware.tools.prepublish_offline_projection import _install_guard
private = Path(sys.argv[1]).resolve()
_install_guard(private)
for action in (lambda: open(private / '.env'), lambda: open(sys.argv[2]),
               socket.socket, lambda: open(private.parent / 'must-not-write', 'w')):
    try:
        action()
    except PermissionError:
        continue
    raise AssertionError('Expected the guard to stop the operation')
"""
        with tempfile.TemporaryDirectory() as folder:
            result = subprocess.run(
                [sys.executable, '-c', guard_code, folder, str(ROOT / 'openmaic-runtime/.runtime/no-read')],
                cwd=ROOT, env={'PATH': os.defpath, 'PYTHONDONTWRITEBYTECODE': '1'},
                capture_output=True, text=True,
            )
        self.assertEqual(result.returncode, 0, result.stderr)
