import importlib.util
from pathlib import Path
import unittest

from PIL import Image


SOURCE = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location("reading_sequence", SOURCE / "art/reading_sequence.py")
ART = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(ART)


class ReadingSequenceTest(unittest.TestCase):
    def test_speaker_order_and_sentence_identity_are_independent(self):
        with (
            Image.open(ART.ASSETS / "echo-read.png") as people,
            Image.open(ART.ASSETS / "take-turns.png") as book,
        ):
            echo = ART.render(people, book, True)
            turn = ART.render(people, book, False)
        utterance = (46, 54, 232, 145)
        shifted = tuple(value + (328 if index % 2 == 0 else 0) for index, value in enumerate(utterance))
        self.assertEqual(echo.crop(utterance).tobytes(), echo.crop(shifted).tobytes())
        self.assertEqual(echo.crop(utterance).tobytes(), turn.crop(utterance).tobytes())
        self.assertNotEqual(turn.crop(utterance).tobytes(), turn.crop(shifted).tobytes())
        for kind, rendered in (("echo", echo), ("turn", turn)):
            with Image.open(ART.ASSETS / f"quiz-{kind}-reading-sequence.png") as registered:
                self.assertEqual(rendered.tobytes(), registered.tobytes())
        self.assertNotEqual(echo.crop((30, 160, 254, 210)).tobytes(),
                            echo.crop((358, 160, 582, 210)).tobytes())


if __name__ == "__main__":
    unittest.main()
