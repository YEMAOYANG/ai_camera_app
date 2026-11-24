import importlib.util
import json
from pathlib import Path
import unittest
from unittest.mock import patch
from hashlib import sha256

SOURCE = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("number_operations_diagrams", SOURCE/"diagrams.py")
diagrams = importlib.util.module_from_spec(spec)
spec.loader.exec_module(diagrams)


class DiagramTests(unittest.TestCase):
    def test_quantity_keeps_separate_units(self):
        for value in (23, 66, 74, 100):
            with patch.object(diagrams, "blocks") as draw:
                diagrams.quantity(value)
            self.assertEqual(draw.call_args.args[3:5], divmod(value, 10))

    def test_exchange_conserves_quantity(self):
        for tens, ones, new_tens, new_ones in ((5,10,6,0),(5,12,6,2),(7,2,6,12)):
            self.assertEqual(10*tens+ones, 10*new_tens+new_ones)
            with patch.object(diagrams, "blocks") as draw:
                diagrams.exchange(tens, ones, "exchange", new_tens, new_ones)
            self.assertEqual([c.args[3:5] for c in draw.call_args_list],
                             [(tens, ones), (new_tens, new_ones)])

    def test_all_used_pictures_match_their_original_sources(self):
        lesson=json.loads((SOURCE/"lesson.json").read_text())
        evidence=json.loads((SOURCE/"asset-sources.json").read_text())
        for key, item in lesson["images"].items():
            self.assertEqual(sha256((SOURCE/item["file"]).read_bytes()).hexdigest(),
                             evidence["assets"][key]["sha256"])
        for item in evidence["plates"].values():
            self.assertEqual(sha256((SOURCE/item["source"]).read_bytes()).hexdigest(),
                             item["sha256"])


if __name__ == "__main__":
    unittest.main()
