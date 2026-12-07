from pathlib import Path
import importlib.util
import json
import unittest
from collections import deque
from PIL import Image, ImageChops

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("snow_assets", ROOT / "art-source/render_assets.py")
assets = importlib.util.module_from_spec(spec)
spec.loader.exec_module(assets)


def components(image):
    mask = image.getchannel("A").point(lambda n: 255 if n > 200 else 0)
    width, height = mask.size
    data = list(mask.get_flattened_data())
    count = 0
    for y in range(height):
        for x in range(width):
            index = y * width + x
            if not data[index]:
                continue
            count += 1
            data[index] = 0
            todo = deque([(x, y)])
            while todo:
                px, py = todo.popleft()
                for nx, ny in ((px-1, py), (px+1, py), (px, py-1), (px, py+1)):
                    if 0 <= nx < width and 0 <= ny < height:
                        other = ny * width + nx
                        if data[other]:
                            data[other] = 0
                            todo.append((nx, ny))
    return count


class SnowAssetsTests(unittest.TestCase):
    def test_real_alpha_gutters_keep_whole_subjects_separate(self):
        image = Image.open(ROOT / "art-source/snow-subjects-v1.png")
        regions = assets.subject_regions(image)
        self.assertEqual(len(regions), 12)
        for box in regions:
            alpha = image.crop(box).getchannel("A")
            self.assertIsNotNone(alpha.getbbox())
            self.assertEqual(alpha.crop((0,0,1,alpha.height)).getextrema()[1], 0)
            self.assertEqual(alpha.crop((alpha.width-1,0,alpha.width,alpha.height)).getextrema()[1], 0)

    def test_paw_is_four_toe_pads_and_one_central_pad(self):
        self.assertEqual(components(assets.footprint("dog")), 5)

    def test_crop_finishing_preserves_visible_alpha_and_the_original_png(self):
        path = ROOT / "art-source/snow-subjects-v1.png"
        original_sha = assets.sha(path)
        image = Image.open(path)
        before = image.getchannel("A")
        assets.subject_regions(image)
        after = image.getchannel("A")
        changed = ImageChops.difference(before, after)
        visible = before.point(lambda n: 255 if n >= 3 else 0)
        self.assertIsNone(ImageChops.multiply(changed, visible).getbbox())
        self.assertEqual(assets.sha(path), original_sha)

    def test_other_schematic_outlines_are_single_connected_figures(self):
        for key in ("chick", "duck", "horse"):
            self.assertEqual(components(assets.footprint(key)), 1, key)

    def test_three_paths_begin_in_the_correct_direction_and_remain_continuous(self):
        paths = assets.STROKES
        for name in ("vertical-fold", "double-fold-hook"):
            first, second = paths[name][:2]
            self.assertEqual(first[0], second[0])
            self.assertGreater(second[1], first[1])
        first, second = paths["horizontal-fold-hook"][:2]
        self.assertEqual(first[1], second[1])
        self.assertGreater(second[0], first[0])
        for path in paths.values():
            self.assertTrue(all(a != b for a, b in zip(path, path[1:])))

    def test_every_generated_board_has_native_completed_result_identity(self):
        receipt = json.loads((ROOT / "art-source/imagegen-receipts.json").read_text())
        self.assertEqual(len(receipt["boards"]), 3)
        for board in receipt["boards"]:
            event = board["nativeEvent"]
            self.assertEqual(event["kind"], "image_gen.generation")
            self.assertEqual(event["status"], "completed")
            self.assertEqual(event["decodedResultSha256"], board["sha256"])
            self.assertEqual(assets.sha(ROOT / "art-source" / (board["boardId"] + ".png")), board["sha256"])


if __name__ == "__main__":
    unittest.main()
