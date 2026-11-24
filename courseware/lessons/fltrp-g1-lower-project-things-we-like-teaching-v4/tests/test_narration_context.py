"""Keep the recorded examples in the scene that actually depicts them."""

import json
from pathlib import Path
import runpy
import unittest

from PIL import Image, ImageChops


LESSON = Path(__file__).resolve().parents[1]
SCENES = {
    scene["key"]: scene
    for scene in json.loads((LESSON / "lesson.json").read_bytes())["scenes"]
}


class NarrationContextTests(unittest.TestCase):
    def test_game_only_recordings_belong_to_the_game_scene(self):
        for key, count in (("sort-the-stalls", 6), ("deliver-the-survey", 9)):
            with self.subTest(scene=key):
                scene = SCENES[key]
                mapped = set(scene["gameAudio"].values())
                self.assertEqual(scene["gameAudioVersion"], 2)
                self.assertEqual(mapped, {
                    f"{key}-{number}"
                    for number in range(len(scene["script"]) - count + 1,
                                        len(scene["script"]) + 1)
                })

    def test_listening_example_plays_question_and_answer_consecutively(self):
        lines = [step["say"] for step in SCENES["listen-to-the-reply"]["script"] if "say" in step]
        self.assertEqual(lines[lines.index("Do you like swimming?") + 1], "Yes, I do.")
        self.assertNotIn("你把听到的回答记对了。", lines)

    def test_survey_mark_is_the_recorded_example_and_visible_when_named(self):
        home = SCENES["show-it-at-home"]
        self.assertEqual(home["data"]["right_picture"], "family-reply-mark")
        first_mark_line = next(index for index, entry in enumerate(home["script"])
                               if "画个斜线爱心" in entry.get("say", ""))
        self.assertEqual(home["script"][first_mark_line - 1], {"spotlight": "right-picture"})

        source = runpy.run_path(str(LESSON / "art-source/record-family-answer.py"))
        with Image.open(LESSON / "assets/family-reply-mark.png") as actual:
            self.assertIsNone(ImageChops.difference(actual, source["survey_sheet"]()).getbbox())


if __name__ == "__main__":
    unittest.main()
