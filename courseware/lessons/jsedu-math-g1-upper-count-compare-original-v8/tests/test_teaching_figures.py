import importlib.util
from pathlib import Path
import unittest
from unittest.mock import Mock, patch


source = Path(__file__).resolve().parents[1] / "quantity_diagrams.py"
spec = importlib.util.spec_from_file_location("quantity_diagrams", source)
diagrams = importlib.util.module_from_spec(spec)
spec.loader.exec_module(diagrams)


class TeachingFigureTest(unittest.TestCase):
    def test_every_placement_preserves_the_same_five_items(self):
        for placed in range(6):
            with patch.object(diagrams, "dot") as dots:
                diagrams.count_frame(Mock(), 12, 9, placed)
            self.assertEqual(5, dots.call_count)
            self.assertEqual(placed, sum(call.args[2] == 88 for call in dots.call_args_list))
            self.assertEqual(5 - placed, sum(call.args[2] == 38 for call in dots.call_args_list))
            self.assertEqual(5, len({call.args[1] for call in dots.call_args_list}))

    def test_ten_identifiers_are_unique_and_preserved_across_the_map(self):
        with patch.object(diagrams, "shell") as shells:
            diagrams.draw_ten(Mock())
        calls = [call.args[1:] for call in shells.call_args_list]
        before, after = calls[:20:2], calls[1:20:2]
        self.assertEqual(list(range(1, 11)), [i for i, _ in before])
        self.assertEqual([i for i, _ in before], [i for i, _ in after])
        self.assertEqual(10, len({pos for _, pos in after}))
        self.assertEqual(1, calls[-1][0])

    def test_three_examples_keep_the_same_reference(self):
        with patch.object(diagrams, "compare_pair_rows") as rows:
            diagrams.draw_compare(Mock())
        self.assertEqual([(6, 4), (2, 3), (3, 3), (4, 3)],
                         [call.args[1:3] for call in rows.call_args_list])


if __name__ == "__main__":
    unittest.main()
