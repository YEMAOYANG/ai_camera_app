import importlib.util
import json
from pathlib import Path
import unittest

from PIL import Image, ImageDraw
from courseware.kit import page, slides


SOURCE = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("campus_semantic_diagrams", SOURCE / "semantic_diagrams.py")
art = importlib.util.module_from_spec(spec)
spec.loader.exec_module(art)


class SemanticDiagramTest(unittest.TestCase):
    def test_actual_sprite_board_cuts_keep_single_assets_and_clear_margins(self):
        board = Image.new("RGBA", (200, 100))
        draw = ImageDraw.Draw(board)
        draw.rectangle((20, 30, 69, 69), fill="#244f42")
        draw.ellipse((125, 25, 174, 74), fill="#b85337")
        cuts = art.extract_board(board, {"left": [0, 0, 100, 100],
                                         "right": [100, 0, 200, 100]}, transparent=True)
        self.assertEqual(cuts["left"].size, (66, 56))
        self.assertEqual(cuts["left"].getchannel("A").getbbox(), (8, 8, 58, 48))
        self.assertEqual(cuts["right"].getpixel((cuts["right"].width // 2,
                                               cuts["right"].height // 2))[:3], (184, 83, 55))

    def test_board_cut_must_not_hide_clipping_overlap_or_an_empty_cell(self):
        board = Image.new("RGBA", (100, 100))
        ImageDraw.Draw(board).rectangle((0, 30, 30, 60), fill=art.GREEN)
        with self.assertRaisesRegex(ValueError, "touches"):
            art.extract_board(board, {"cut": [0, 0, 50, 100]}, transparent=True)
        with self.assertRaisesRegex(ValueError, "overlapping"):
            art.extract_board(board, {"a": [0, 0, 60, 100], "b": [50, 0, 100, 100]}, transparent=True)
        with self.assertRaisesRegex(ValueError, "empty"):
            art.extract_board(board, {"empty": [60, 0, 100, 100]}, transparent=True)

    def test_background_cuts_use_actual_pixel_rectangles_without_sprite_trimming(self):
        board = Image.new("RGBA", (120, 160), art.CREAM)
        cuts = art.extract_board(board, {"campus": [0, 0, 120, 60],
                                         "desk": [0, 70, 120, 160]}, transparent=False)
        self.assertEqual(cuts["campus"].size, (120, 60))
        self.assertEqual(cuts["desk"].size, (120, 90))
        with self.assertRaises(ValueError):
            art.extract_board(board, {"planned-normalized": [0, 0, 1, .5]}, transparent=False)

    def test_three_views_keep_the_same_three_objects(self):
        views = [art.count_layout(3, n) for n in (1, 2, 3)]
        self.assertEqual([[c["index"] for c in v] for v in views], [[0, 1, 2]] * 3)
        self.assertEqual([sum(c["marked"] for c in v) for v in views], [1, 2, 3])
        self.assertEqual([c["number"] for c in views[-1]], [1, 2, 3])


    def test_lower_butterfly_row_continues_same_group_at_six(self):
        rows = art.butterfly_group()
        self.assertEqual([c["number"] for row in rows for c in row], list(range(1, 11)))
        self.assertTrue(all(c["marked"] for row in rows for c in row))
        self.assertEqual([len(row) for row in rows], [5, 5])


    def test_invalid_count_or_mark_is_refused(self):
        for count, marked in [(0, 0), (11, 1), (3, 4), (3, -1), (True, 1)]:
            with self.subTest(count=count, marked=marked), self.assertRaises(ValueError):
                art.count_layout(count, marked)


    def test_object_boundary_trace_follows_actual_ink_instead_of_canvas_box(self):
        sprite = Image.new("RGBA", (100, 100))
        ImageDraw.Draw(sprite).rectangle((35, 10, 64, 89), fill="#244f42")
        rendered = art.traced_object(sprite)
        pixels = rendered.load()
        ring = [(x, y) for y in range(rendered.height) for x in range(rendered.width)
                if pixels[x, y][:3] == (184, 83, 55)]
        self.assertTrue(ring)
        xs, ys = zip(*ring)
        self.assertLess(max(xs) - min(xs), (max(ys) - min(ys)) * .5)


    def test_original_point_quiz_remains_held_out_from_all_game_totals(self):
        data = json.loads((SOURCE / "game-data.json").read_text())
        levels = data["games"]["catch-birds"]["levels"]
        self.assertEqual([sum(l["capacity"]) for l in levels], [2, 3, 4, 5])
        self.assertTrue(all(n == 1 for l in levels for n, _lane in l["batches"]))
        self.assertFalse({6, 8} & {sum(l["capacity"]) for l in levels})

    def test_school_route_has_exactly_two_balls_and_three_butterflies(self):
        # Unique flat fixture colours expose accidental extra copies or reuse
        # of an illustration containing a prepainted counting group.
        backdrop = Image.new("RGBA", (960, 540), "white")
        ball = Image.new("RGBA", (40, 40), "#ff0000")
        butterfly = Image.new("RGBA", (40, 40), "#0000ff")
        playground, garden = art.school_region_examples(backdrop, ball, butterfly)
        for image, colour, expected in ((playground, (255, 0, 0), 2),
                                         (garden, (0, 0, 255), 3)):
            spans = []
            for x in range(image.width):
                active = any(image.getpixel((x, y))[:3] == colour for y in range(image.height))
                if active and (not spans or x != spans[-1][-1] + 1):
                    spans.append([x])
                elif active:
                    spans[-1].append(x)
            self.assertEqual(len(spans), expected)
        self.assertEqual(playground.size, (600, 360))
        self.assertEqual(garden.size, (600, 360))

    def test_evaluation_status_stays_in_metadata_not_child_narration(self):
        lesson = json.loads((SOURCE / "lesson.json").read_text())
        speech = [b["say"] for s in lesson["scenes"] for b in s.get("script", []) if "say" in b]
        self.assertFalse(any("表达能力还待观察" in line or "口头表达，仍需要大人观察" in line
                             for line in speech))


    def test_game_feedback_does_not_claim_unobserved_speech_or_home_mastery(self):
        lesson = json.loads((SOURCE / "lesson.json").read_text())
        game_cues = {target for s in lesson["scenes"] for target in s.get("gameAudio", {}).values()}
        lines = {f"{s['key']}-{i}": b["say"] for s in lesson["scenes"]
                 for i, b in enumerate(s.get("script", []), 1) if "say" in b}
        self.assertEqual(len(game_cues), 8)
        self.assertTrue(all(len(t) <= 40 for t in lines.values()))
        self.assertFalse(any("你学会" in lines[k] or "你会说" in lines[k] for k in game_cues))

    def test_slide_layout_and_highlight_targets_use_the_stock_contract(self):
        lesson = json.loads((SOURCE / "lesson.json").read_text())
        aspects = {key: 1 for key in lesson["images"]}
        aspects.update(campus=16 / 9, desk=4 / 3,
                       **{f"count-bird-{n}": 660 / 280 for n in ("one", "two", "three")},
                       **{f"butterfly-{n}-five": 1120 / 240 for n in ("top", "bottom")},
                       **{f"shape-{n}-outline": 600 / 500 for n in ("ball", "book")},
                       **{"nearby-book": 1200 / 900, "campus-two-balls": 600 / 360,
                          "campus-three-butterflies": 600 / 360})
        urls = {key: "https://layout.invalid/" + key + ".png" for key in aspects}
        for scene in lesson["scenes"]:
            with self.subTest(scene=scene["key"]):
                if scene["type"] == "slide":
                    rendered = slides.render(scene["template"], scene["data"],
                                             image_urls=urls, aspects=aspects)
                    targets = rendered["names"]
                    for action in scene["script"]:
                        if "spotlight" in action:
                            self.assertIn(action["spotlight"], targets)
                elif scene["type"] == "interactive":
                    html = (SOURCE / "pages" / (scene["page"] + ".html")).read_text()
                    js = (SOURCE / "pages" / (scene["page"] + ".js")).read_text()
                    targets = page.defined_ids(html + js)
                    self.assertFalse(targets & page.reserved_ids())
                    for action in scene["script"]:
                        if "highlight" in action:
                            self.assertIn(action["highlight"][1:], targets)


if __name__ == "__main__":
    unittest.main()

