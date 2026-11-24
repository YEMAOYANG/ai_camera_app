"""Keep the pictured seedling amounts and quiz answers in agreement."""
import hashlib
import json
from pathlib import Path
import unittest

from PIL import Image

LESSON = Path(__file__).resolve().parents[1]


def read(relative):
    return json.loads((LESSON / relative).read_text())


def sha(relative):
    return hashlib.sha256((LESSON / relative).read_bytes()).hexdigest()


class DiagramContract(unittest.TestCase):
    def test_all_registered_pictures_have_exact_source_evidence(self):
        provenance = read("asset-provenance.json")
        assets = provenance["assets"]
        self.assertEqual(set(read("lesson.json")["images"]), set(assets))
        self.assertEqual(sha(provenance["plan"]), provenance["planSha256"])
        for key, row in assets.items():
            with self.subTest(key=key):
                self.assertEqual(sha(row["path"]), row["sha256"])
                self.assertEqual(sha(row["renderSource"]), row["renderSourceSha256"])
                if row["source"] == "codex_imagegen":
                    self.assertEqual(sha(row["original"]), row["originalSha256"])
                    self.assertTrue(row["prompt"])

    def test_quiz_from_the_drawn_operands(self):
        assets = read("asset-provenance.json")["assets"]
        quiz = next(s for s in read("lesson.json")["scenes"] if s["type"] == "quiz")
        for question in quiz["questions"]:
            with self.subTest(question=question["id"]):
                inputs = assets[question["visual"]["image"]]["semantics"]["groups"]
                pairs = inputs if isinstance(inputs[0], list) else [inputs]
                solved = [initial["value"] - removed["value"] for initial, removed in pairs]
                for initial, removed in pairs:
                    self.assertGreaterEqual(initial["tens"], removed["tens"])
                    self.assertGreaterEqual(initial["ones"], removed["ones"])
                matching = []
                for letter, option in question["options"].items():
                    asset = assets[option["visual"]["image"]]
                    values = [g["value"] for g in asset["semantics"]["values"]]
                    if values == solved:
                        matching.append(letter)
                    if len(values) == 2:
                        with Image.open(LESSON / asset["path"]) as image:
                            self.assertLess(image.width, image.height)
                        self.assertIn("上面", option["visual"]["alt"])
                        self.assertIn("下面", option["visual"]["alt"])
                self.assertEqual(question["answer"], matching)
