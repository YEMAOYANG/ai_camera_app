"""Regression checks for procedural audio leaking onto the preceding slides."""
import os
from pathlib import Path
import tempfile
import unittest

from courseware.tools.build import prepare
from courseware.tools.game_audio import cue_speech_references, game_only_speech_ids

SOURCE = Path(__file__).resolve().parents[1]


class NarrationContextTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.workspace = tempfile.TemporaryDirectory(dir=os.environ.get("MIRA_TASK_TMPDIR"))
        cls.draft = prepare(SOURCE, Path(cls.workspace.name),
                            stage_id="pep-chinese-g1-lower-one-minute-v5", now_ms=1)
        cls.body = cls.draft["body"]

    @classmethod
    def tearDownClass(cls):
        cls.workspace.cleanup()

    def test_procedural_cues_are_local_recordings_outside_the_lecture_queue(self):
        procedural = {"route-hint", "route-help", "route-exit", "route-praise",
                      "word-hint", "word-help", "word-praise"}
        references = [item for item in cue_speech_references(self.body)
                      if item["cueId"] in procedural]
        self.assertEqual({item["cueId"] for item in references}, procedural)
        excluded = game_only_speech_ids(self.body)
        for item in references:
            self.assertEqual(item["sourceSceneType"], "interactive")
            self.assertEqual(item["sourceSceneId"], item["targetSceneId"])
            self.assertIn((item["sourceSceneId"], item["speechId"]), excluded)
        # Describing a story picture still teaches on its original slide.
        story = next(item for item in cue_speech_references(self.body)
                     if item["cueId"] == "route-alarm")
        self.assertEqual(story["sourceSceneType"], "slide")
        self.assertNotIn((story["sourceSceneId"], story["speechId"]), excluded)

    def test_first_result_is_awaited_before_followup_and_clean_handoff(self):
        games = [scene for scene in self.body["scenes"] if scene["type"] == "interactive"]
        self.assertEqual(len(games), 2)
        for scene in games:
            actions = scene["actions"]
            waits = [i for i, action in enumerate(actions) if action.get("waitForDemoResult")]
            self.assertEqual(len(waits), 1)
            handoffs = [i for i, action in enumerate(actions)
                        if action.get("state", {}).get("demo") is False]
            self.assertEqual(len(handoffs), 1)
            wait, handoff = waits[0], handoffs[0]
            self.assertLess(wait, handoff)
            self.assertTrue(any(action["type"] == "speech" for action in actions[wait + 1:handoff]))
            self.assertEqual(actions[handoff]["state"], {"demo": False, "level": 1, "pause": False})


if __name__ == "__main__":
    unittest.main()
