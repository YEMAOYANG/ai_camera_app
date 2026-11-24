"""Preserve recorded wording while correcting the demonstrated context."""

import json
from pathlib import Path
import unittest


LESSON = Path(__file__).resolve().parents[1]
PARENT = LESSON.with_name("fltrp-g1-lower-project-things-we-like-teaching-v4")
CURRENT = json.loads((LESSON / "lesson.json").read_bytes())
ORIGINAL = json.loads((PARENT / "lesson.json").read_bytes())
SCENES = {scene["key"]: scene for scene in CURRENT["scenes"]}


def spoken(scene):
    return [step["say"] for step in scene.get("script", []) if "say" in step]


class ContextRepairTests(unittest.TestCase):
    def test_group_example_hears_both_individuals_before_we(self):
        lines = spoken(SCENES["my-likes"])
        before_we = lines[:lines.index("We like kites.")]
        self.assertEqual(before_we.count("I like kites."), 2)
        confirmation = next(index for index, line in enumerate(before_we)
                            if line.startswith("另一个伙伴也画了风筝。"))
        self.assertEqual(before_we[:confirmation].count("I like kites."), 2)
        self.assertFalse(any("伙伴喜欢玩具机器人" in line for line in lines))

    def test_only_four_necessary_new_lines_and_an_unchanged_picture_quiz(self):
        original_words = {line for scene in ORIGINAL["scenes"] for line in spoken(scene)}
        current_words = {line for scene in CURRENT["scenes"] for line in spoken(scene)}
        self.assertEqual(current_words - original_words, {
            '兔子图已经进了同类托盘。', '游泳图已经放到了小车上。',
            'I like red.', '红色和黄色她都喜欢。最喜欢的，要再听她选。',
        })
        old_quiz = next(scene for scene in ORIGINAL["scenes"] if scene["type"] == "quiz")
        new_quiz = next(scene for scene in CURRENT["scenes"] if scene["type"] == "quiz")
        self.assertEqual(new_quiz, old_quiz)
        self.assertFalse(any("她喜欢红色，也喜欢黄色" in line
                             for line in spoken(SCENES["favourite-colour"])))

    def test_both_demonstrations_wait_for_the_real_result_before_handoff(self):
        for key in ("sort-the-stalls", "deliver-the-survey"):
            with self.subTest(scene=key):
                script = SCENES[key]["script"]
                release = next(index for index, step in enumerate(script)
                               if step.get("setState") == {"pause": False})
                handoff = next(index for index, step in enumerate(script)
                               if step.get("setState", {}).get("demo") is False)
                self.assertIs(script[release]["waitForDemoResult"], True)
                self.assertLess(release, handoff)
                instruction = ('按箭头沿格走。我把这一张推到托盘就停下来。'
                               if key == 'sort-the-stalls' else
                               '看小车靠近游泳图。图卡拿到车顶才停。')
                process = next(i for i,b in enumerate(script)
                               if b.get('say') == instruction)
                result = next(i for i,b in enumerate(script)
                              if b.get('say','').startswith(('兔子图已经', '游泳图已经')))
                self.assertLess(process, release)
                self.assertLess(release, result)
                self.assertLess(result, handoff)

    def test_paused_sort_explains_the_full_operation_without_claiming_motion(self):
        script = SCENES['sort-the-stalls']['script']
        release = next(i for i, step in enumerate(script)
                       if step.get('setState') == {'pause': False})
        before = [step.get('say') for step in script[:release]]
        self.assertIn('先看小兔图。兔子是动物。我把车开到图卡后面。', before)
        self.assertIn('看见托盘里的另一只小动物了吗？这张兔子卡该往那个托盘推。', before)
        self.assertIn('按箭头沿格走。我把这一张推到托盘就停下来。', before)
        self.assertFalse(any((line or '').startswith('看小车靠近') for line in before))


if __name__ == "__main__":
    unittest.main()
