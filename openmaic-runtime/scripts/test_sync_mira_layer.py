"""Unit tests for sync-mira-layer.py (overlay + 6 domain patches architecture)."""

from __future__ import annotations

import importlib.util
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


SCRIPT_PATH = Path(__file__).resolve().parent / "sync-mira-layer.py"
SPEC = importlib.util.spec_from_file_location("sync_mira_layer", SCRIPT_PATH)
sync_layer = importlib.util.module_from_spec(SPEC)
assert SPEC and SPEC.loader
SPEC.loader.exec_module(sync_layer)


class SyncMiraLayerTest(unittest.TestCase):
    def test_classify_upstream_file_covers_all_six_domains(self) -> None:
        self.assertEqual(
            sync_layer.classify_upstream_file("middleware.ts"),
            "0001-mira-auth-media-health.patch",
        )
        self.assertEqual(
            sync_layer.classify_upstream_file("lib/utils/audio-player.ts"),
            "0001-mira-auth-media-health.patch",
        )
        self.assertEqual(
            sync_layer.classify_upstream_file("components/edit/PlaybackChromeRoot.tsx"),
            "0002-mira-student-player-chrome.patch",
        )
        self.assertEqual(
            sync_layer.classify_upstream_file("lib/server/agent-runtime/runner.ts"),
            "0003-mira-generation-agent-providers.patch",
        )
        self.assertEqual(
            sync_layer.classify_upstream_file("packages/@openmaic/storage/src/agent-session/pg.ts"),
            "0004-mira-storage-persistence.patch",
        )
        self.assertEqual(
            sync_layer.classify_upstream_file("next.config.ts"),
            "0005-mira-build-config-lockfile.patch",
        )
        self.assertEqual(
            sync_layer.classify_upstream_file("tests/playback/action-navigation.test.ts"),
            "0006-mira-upstream-test-adjustments.patch",
        )

    def test_apply_clean_and_dirty_refusal_lifecycle(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            repo = root / "upstream"
            overlay = root / "overlay"
            patches = root / "patches"
            lock = root / "upstream.lock.json"

            repo.mkdir()
            subprocess.run(["git", "-C", str(repo), "init", "-q"], check=True)
            (repo / "README.md").write_text("upstream\n", encoding="utf-8")
            subprocess.run(["git", "-C", str(repo), "add", "README.md"], check=True)
            subprocess.run(
                [
                    "git",
                    "-C",
                    str(repo),
                    "-c",
                    "user.name=Test",
                    "-c",
                    "user.email=test@local",
                    "commit",
                    "-q",
                    "-m",
                    "init",
                ],
                check=True,
            )

            (overlay / "app").mkdir(parents=True)
            (overlay / "app" / "mira.css").write_text("body { color: #333; }\n", encoding="utf-8")
            patches.mkdir()
            (patches / "0001-mira-auth-media-health.patch").write_text("", encoding="utf-8")

            # Apply overlay cleanly
            rc = subprocess.run(
                [
                    sys.executable,
                    str(SCRIPT_PATH),
                    "--overlay",
                    str(overlay),
                    "--patches",
                    str(patches),
                    "--lock",
                    str(lock),
                    "apply-overlay",
                    "--source",
                    str(repo),
                ],
                check=False,
            ).returncode
            self.assertEqual(rc, 0)
            self.assertTrue((repo / "app" / "mira.css").is_file())
            self.assertTrue((repo / ".git" / "mira-overlay-state.json").is_file())

            # Modifying an applied overlay file causes clean-overlay to refuse
            (repo / "app" / "mira.css").write_text("/* dirty */\n", encoding="utf-8")
            dirty_res = subprocess.run(
                [
                    sys.executable,
                    str(SCRIPT_PATH),
                    "clean-overlay",
                    "--source",
                    str(repo),
                ],
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
                check=False,
            )
            self.assertNotEqual(dirty_res.returncode, 0)
            self.assertIn("refusing to overwrite", dirty_res.stderr)

            # Restoring original bytes allows clean-overlay to remove it cleanly
            (repo / "app" / "mira.css").write_text("body { color: #333; }\n", encoding="utf-8")
            clean_res = subprocess.run(
                [
                    sys.executable,
                    str(SCRIPT_PATH),
                    "clean-overlay",
                    "--source",
                    str(repo),
                ],
                check=False,
            )
            self.assertEqual(clean_res.returncode, 0)
            self.assertFalse((repo / "app" / "mira.css").exists())

            # Collision with tracked upstream file must be rejected
            (overlay / "README.md").write_text("collision\n", encoding="utf-8")
            collision_res = subprocess.run(
                [
                    sys.executable,
                    str(SCRIPT_PATH),
                    "--overlay",
                    str(overlay),
                    "apply-overlay",
                    "--source",
                    str(repo),
                ],
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
                check=False,
            )
            self.assertNotEqual(collision_res.returncode, 0)
            self.assertIn("collides with tracked upstream file", collision_res.stderr)

    def test_verify_lock_passes_on_live_runtime_and_detects_tamper(self) -> None:
        res = subprocess.run(
            [sys.executable, str(SCRIPT_PATH), "verify-lock"],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            check=False,
        )
        self.assertEqual(res.returncode, 0, res.stderr)

        with tempfile.TemporaryDirectory() as tmp:
            fake_lock = Path(tmp) / "upstream.lock.json"
            real_lock = json.loads(sync_layer.LOCK_FILE.read_text(encoding="utf-8"))
            real_lock["overlayManifest"]["treeSha256"] = "0" * 64
            fake_lock.write_text(json.dumps(real_lock), encoding="utf-8")
            tamper = subprocess.run(
                [sys.executable, str(SCRIPT_PATH), "--lock", str(fake_lock), "verify-lock"],
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
                check=False,
            )
            self.assertNotEqual(tamper.returncode, 0)
            self.assertIn("overlay tree checksum mismatch", tamper.stderr)


if __name__ == "__main__":
    unittest.main()
