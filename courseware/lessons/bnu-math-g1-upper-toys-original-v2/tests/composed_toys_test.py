"""Exercise exact counts and choice differences in the composed toy pictures."""
from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path
from unittest import TestCase, main
from unittest.mock import patch

from PIL import ImageChops

SPEC = spec_from_file_location("toy_composition", Path(__file__).parents[1] / "assets/compose-toy-pictures.py")
ART = module_from_spec(SPEC)
SPEC.loader.exec_module(ART)


class ToyFiguresTest(TestCase):
    def test_shelf_and_bell_figures_have_the_exact_counts(self):
        with patch.object(ART, "place", wraps=ART.place) as placement:
            ART.toy_room()
            self.assertEqual([call.args[1] for call in placement.call_args_list],
                ["toy-car","toy-car","cloth-bear","toy-car","toy-car"])
        with patch.object(ART, "place", wraps=ART.place) as placement:
            ART.five_bells()
            self.assertEqual([call.args[1] for call in placement.call_args_list], ["bell"]*5)
            self.assertEqual(len({call.args[2][0] for call in placement.call_args_list}), 5)

    def test_ordinal_options_reuse_same_positions_and_only_move_the_ring(self):
        unchanged = ART.wagon_row()
        for index in (1,3,4):
            diff = ImageChops.difference(unchanged, ART.wagon_row(index)).getbbox()
            x = 46+116*(index-1)
            self.assertEqual(diff, (x-3,79,x+106,181))


if __name__ == "__main__":
    main()
