"""Mira OpenMAIC Runtime Contract Regression Gate.

Verifies that the five critical Mira product contracts remain intact across
OpenMAIC upstream upgrades (`v1.0.0` -> `v1.6.1` -> future releases):
  1. Cryptographic two-layer lockfile integrity (`overlay/` + `patches/`).
  2. Student auth, classroom-media boundary & iframe postMessage bridge.
  3. Formal Qwen TTS/ASR audio lifecycle & student audible output contract.
  4. Full playback toolbar visibility & `classroom-controls.ts` touch targets.
  5. Interactive game iframe bridge & courseware checkpoint adapters.
"""

from __future__ import annotations

import json
from pathlib import Path
import subprocess
import sys
import unittest


RUNTIME_ROOT = Path(__file__).resolve().parents[1]
OVERLAY_DIR = RUNTIME_ROOT / "overlay"
PATCHES_DIR = RUNTIME_ROOT / "patches"
LOCK_FILE = RUNTIME_ROOT / "upstream.lock.json"
SYNC_TOOL = RUNTIME_ROOT / "scripts" / "sync-mira-layer.py"


def combined_patch_text() -> str:
    return "\n".join(
        p.read_text(encoding="utf-8", errors="ignore")
        for p in sorted(PATCHES_DIR.glob("*.patch"))
    )


class MiraOpenMaicContractTest(unittest.TestCase):
    def test_1_lockfile_and_two_layer_architecture_integrity(self) -> None:
        res = subprocess.run(
            [sys.executable, str(SYNC_TOOL), "verify-lock"],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            check=False,
        )
        self.assertEqual(res.returncode, 0, res.stderr)
        lock = json.loads(LOCK_FILE.read_text(encoding="utf-8"))
        self.assertIn("overlayManifest", lock)
        self.assertGreater(lock["overlayManifest"]["fileCount"], 300)
        self.assertLessEqual(lock["patchManifest"]["count"], 8)
        self.assertEqual(lock["license"], "MIT")

    def test_2_auth_media_and_student_boundary_contract(self) -> None:
        patches_text = combined_patch_text()
        self.assertIn("middleware.ts", patches_text)
        self.assertIn("app/api/classroom-media/[classroomId]/[...path]/route.ts", patches_text)
        self.assertTrue((OVERLAY_DIR / "lib" / "mira" / "student-runtime-events.ts").is_file()
                        or any((OVERLAY_DIR / "lib").rglob("*student*event*")))
        self.assertIn("MIRA_INTERNAL_API_TOKEN", patches_text + "\n" + "".join(
            p.read_text(encoding="utf-8", errors="ignore")
            for p in (OVERLAY_DIR / "lib").rglob("*.ts")
        ))

    def test_3_qwen_audio_and_student_audible_output_contract(self) -> None:
        formal_audio = OVERLAY_DIR / "lib" / "server" / "mira-formal-audio.ts"
        self.assertTrue(formal_audio.is_file(), "overlay/lib/server/mira-formal-audio.ts missing")
        audio_text = formal_audio.read_text(encoding="utf-8")
        self.assertIn("dashscope-result-bj.oss-cn-beijing.aliyuncs.com", audio_text)
        self.assertIn("qwenLanguageType: 'Chinese'", audio_text)

        patches_text = combined_patch_text()
        self.assertIn("MIRA_STUDENT_AUDIO_GAIN", patches_text)
        self.assertIn("prepareStudentPlayback", patches_text)

    def test_4_toolbar_and_classroom_controls_sizing_contract(self) -> None:
        controls = OVERLAY_DIR / "lib" / "ui" / "classroom-controls.ts"
        self.assertTrue(controls.is_file(), "overlay/lib/ui/classroom-controls.ts missing")
        controls_text = controls.read_text(encoding="utf-8")
        self.assertIn("CLASSROOM_TOUCH_CONTROL_SIZE = 48", controls_text)
        self.assertIn("--mira-classroom-toolbar-size: 30px", controls_text)
        self.assertIn("--mira-classroom-secondary-size: 36px", controls_text)
        self.assertIn("--mira-classroom-primary-size: 40px", controls_text)

        orbit_css = OVERLAY_DIR / "app" / "mira-student-orbit.css"
        self.assertTrue(orbit_css.is_file(), "overlay/app/mira-student-orbit.css missing")
        css_text = orbit_css.read_text(encoding="utf-8")
        self.assertIn("html[data-mira-student-theme='storybook']", css_text)
        self.assertIn("[data-mira-chrome='playback-controls']", css_text)
        self.assertIn("[data-mira-fixed-game-landscape]", css_text)

    def test_5_interactive_game_bridge_and_formal_policy_contract(self) -> None:
        policy = OVERLAY_DIR / "lib" / "server" / "mira-formal-generation-policy.ts"
        self.assertTrue(policy.is_file(), "overlay/lib/server/mira-formal-generation-policy.ts missing")
        policy_text = policy.read_text(encoding="utf-8")
        self.assertIn("mira.openmaic.formal-image-policy.v1", policy_text)
        self.assertIn("mira.openmaic.formal-image-policy.v2", policy_text)
        self.assertIn("qwen-image-3.0", policy_text)
        self.assertIn("MIRA_PROFESSIONAL_MODEL_POLICY_ID", policy_text)
        self.assertIn("deepseek-v4-pro-flash-v1", combined_patch_text())

        controls_text = (OVERLAY_DIR / "lib" / "ui" / "classroom-controls.ts").read_text(encoding="utf-8")
        self.assertIn("mira:courseware-game-card-scale", controls_text)
        self.assertTrue(
            (OVERLAY_DIR / "lib" / "mira" / "activity-checkpoint-common-adapters.ts").is_file()
        )


if __name__ == "__main__":
    unittest.main()
