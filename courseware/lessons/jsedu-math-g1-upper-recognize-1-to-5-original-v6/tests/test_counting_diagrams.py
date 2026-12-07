"""Verify that the new teaching frames add one item at a time."""
from pathlib import Path
from unittest import TestCase

from PIL import Image, ImageChops


ASSETS = Path(__file__).resolve().parents[1] / "assets"
PAPER = (255, 244, 217)
GREEN = (38, 91, 87)
RED = (169, 67, 49)


class CountingDiagramsTest(TestCase):
    def test_bead_review_keeps_the_first_three_and_adds_one_in_each_frame(self):
        centers = (125, 277, 429, 581, 733)
        expected = (
            (GREEN, GREEN, GREEN, PAPER, PAPER),
            (GREEN, GREEN, GREEN, RED, PAPER),
            (GREEN, GREEN, GREEN, RED, RED),
        )
        pictures = []
        for count, colors in zip((3, 4, 5), expected, strict=True):
            with Image.open(ASSETS / f"review-beads-{count}.png") as picture:
                self.assertEqual(tuple(picture.getpixel((x, 181)) for x in centers), colors)
                pictures.append(picture.copy())
        self.assertEqual(ImageChops.difference(pictures[0], pictures[1]).getbbox(), (537, 161, 626, 250))
        self.assertEqual(ImageChops.difference(pictures[1], pictures[2]).getbbox(), (689, 161, 778, 250))

    def test_counting_a_kind_only_adds_the_smaller_red_circle(self):
        with Image.open(ASSETS / "same-kind-discs-1.png") as before:
            with Image.open(ASSETS / "same-kind-discs-2.png") as after:
                self.assertEqual(before.getpixel((130, 170)), GREEN)
                self.assertEqual(after.getpixel((305, 170)), RED)
                self.assertEqual(ImageChops.difference(before, after).getbbox(), (266, 132, 343, 209))
