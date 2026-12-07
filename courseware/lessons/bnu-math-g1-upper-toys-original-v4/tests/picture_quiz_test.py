"""Project the exact lesson quiz through stock independent picture/audio preparation."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase, main

from courseware.tools.build import _resolve_assets
from courseware.tools.quiz_upgrade import upgrade_quiz

SOURCE = Path(__file__).parents[1]
LESSON = json.loads((SOURCE / "lesson.json").read_text())
SCENE = next(scene for scene in LESSON["scenes"] if scene["key"] == "p11")
STAGE = "offline-toys-quiz-contract"


class PictureQuizTest(TestCase):
    def test_separate_picture_stimulus_and_speech_for_each_question(self):
        urls = {name: f"/api/classroom-media/{STAGE}/media/{name}.png" for name in LESSON["images"]}
        exact = _resolve_assets(SCENE["questions"], urls, "p11")
        stock_scene = {"type":"quiz", "actions":[], "content":{"questions":[
            {"id": q["id"], "options":[{"value":value} for value in q["options"]]} for q in exact
        ]}}
        # Real asset bytes and actual narration are separately validated before publishing.
        with TemporaryDirectory() as folder:
            body, lines = upgrade_quiz({"scenes":[stock_scene]},
                {"scenes":[{"sceneIndex":1,"intro":SCENE["intro"],"questions":exact}]},
                stage_id=STAGE, media_dir=folder)
        rows = {q["id"]:q for q in body["scenes"][0]["content"]["questions"]}
        self.assertEqual(len(rows), 6)
        self.assertEqual({line["questionId"] for line in lines if line["questionId"]}, set(rows))
        for key in ("number", "total"):
            self.assertIn("visual", rows[key])
            pictures = [part["src"] for part in rows[key]["optionVisuals"].values()]
            self.assertTrue(all("/digit-" in picture for picture in pictures))
            self.assertNotIn(rows[key]["visual"]["src"], pictures)
            self.assertNotIn("五", rows[key]["visual"]["alt"])
        for key in ("dots", "colour", "ordinal", "transfer"):
            self.assertEqual([q["label"] for q in rows[key]["options"]], ["第一幅图","第二幅图","第三幅图"])


if __name__ == "__main__":
    main()
