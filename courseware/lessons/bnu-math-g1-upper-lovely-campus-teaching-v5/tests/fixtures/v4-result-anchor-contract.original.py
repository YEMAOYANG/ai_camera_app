import json
from pathlib import Path
import tempfile
import unittest

from courseware.tools import build
from courseware.tools.authored_action_excerpt import select_speech_captures


SOURCE = Path(__file__).resolve().parents[1]


class ResultAnchorContract(unittest.TestCase):
    def test_all_words_and_local_game_recordings_stay_in_the_same_order(self):
        before = json.loads((SOURCE / "tests/fixtures/before-result-anchor.original.json").read_text())
        after = json.loads((SOURCE / "lesson.json").read_text())
        words = lambda lesson: [a["say"] for s in lesson["scenes"] for a in s.get("script", []) if "say" in a]
        self.assertEqual(words(before), words(after))
        old = next(s for s in before["scenes"] if s["key"] == "catch-birds")
        new = next(s for s in after["scenes"] if s["key"] == "catch-birds")
        self.assertEqual(new["script"][13], {"highlight": "#campus-catch-proof"})
        self.assertEqual(new["script"][:13] + new["script"][14:], old["script"])
        for cue, action in new["gameAudio"].items():
            original = int(old["gameAudio"][cue].rsplit("-", 1)[1]) - 1
            current = int(action.rsplit("-", 1)[1]) - 1
            self.assertEqual(new["script"][current]["say"], old["script"][original]["say"])

    def test_three_current_speeches_have_their_own_real_original_anchor(self):
        with tempfile.TemporaryDirectory() as out:
            draft = build.prepare(SOURCE, Path(out), stage_id="campus-anchor-test")
            selected = [{"sceneId": "scene-catch-birds", "throughOrdinal": 15}]
            requests = [("scene-catch-birds", f"catch-birds-{n}") for n in (10, 13, 15)]
            actual = select_speech_captures(draft["body"], selected, requests)[0]["speechCaptureSpecs"]
            self.assertEqual([(r["speechActionId"], r["triggerActionId"]) for r in actual],
                             [("catch-birds-10", "catch-birds-9"),
                              ("catch-birds-13", "catch-birds-12"),
                              ("catch-birds-15", "catch-birds-14")])
            self.assertEqual([r["teacherPhase"] for r in actual],
                             ["initial", "first-result", "first-result"])
            # A later unanchored sentence must still be rejected by the stock producer.
            with self.assertRaisesRegex(ValueError, "immediately preceding"):
                select_speech_captures(draft["body"],
                    [{"sceneId": "scene-catch-birds", "throughOrdinal": 16}],
                    [("scene-catch-birds", "catch-birds-16")])


if __name__ == "__main__":
    unittest.main()
