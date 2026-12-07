from hashlib import sha256
import importlib.util
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from PIL import Image


SOURCE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SOURCE))
spec = importlib.util.spec_from_file_location("subtract_remediation_renderer", SOURCE / "render_remediation.py")
renderer = importlib.util.module_from_spec(spec)
spec.loader.exec_module(renderer)


class SubtractionRemediationMediaTest(unittest.TestCase):
    def test_deterministic_diagrams_keep_every_registered_pixel(self):
        names = ("five-three-story-and-blocks", "five-three-number-line", "five-three-from-equation",
                 "story-pinwheel-original", "story-pinwheel-remaining", "story-craft-paper",
                 "quiz-five-pencil-story")
        with TemporaryDirectory() as tmp:
            with patch.object(renderer, "ASSETS", Path(tmp)):
                pinwheel = Image.open(SOURCE / "art-source/generated-pinwheel.png").convert("RGBA")
                paper = Image.open(SOURCE / "art-source/generated-paper.png").convert("RGBA")
                marker = Image.open(SOURCE / "art-source/prop-marker.png").convert("RGBA")
                renderer.story_and_blocks(pinwheel)
                renderer.number_line()
                renderer.from_equation()
                renderer.tray_picture("story-pinwheel-original", pinwheel, 0)
                renderer.tray_picture("story-pinwheel-remaining", pinwheel, 3)
                renderer.tray_picture("story-craft-paper", paper, 3)
                renderer.pencil_story(marker)
            for name in names:
                with self.subTest(name=name):
                    file = f"{name}.png"
                    self.assertEqual(sha256((Path(tmp) / file).read_bytes()).hexdigest(),
                                     sha256((SOURCE / "assets" / file).read_bytes()).hexdigest())


if __name__ == "__main__":
    unittest.main()
