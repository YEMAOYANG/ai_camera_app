from unittest import TestCase

from courseware.tools.authored_action_excerpt import compiled_falling_tile_levels
from courseware.tools.verify_runtime_excerpt import _falling_tile_round


HTML = """<script>
K.ready({title:"Pair tiles"});
const config = {
    "levels":[{"pieces":["a","b"],"bottom":[null,7,null,null,6,9]},
              {"pieces":["c"],"bottom":[null,4,null,null,5,8]}],
    "cues":[{"goal":"start","steps":["start","next"],"praise":"done"},
            {"goal":"second","steps":["second"],"praise":"done"}]
};
const game = K.gameTemplates.fallingTiles(config);
K.game(game);
</script>"""


class FallingTileRoundTests(TestCase):
    def test_frozen_stock_factory_pieces_are_not_inferred_from_another_game(self):
        exact = compiled_falling_tile_levels(HTML)
        self.assertEqual(exact[0], {'pieces': ['a', 'b'], 'bottom': [None, 7, None, None, 6, 9]})
        self.assertIsNone(compiled_falling_tile_levels(HTML.replace('fallingTiles', 'otherGame')))
        for replacement in ('"pieces":[]', '"pieces":[pick()]', '"pieces":[""]'):
            with self.subTest(replacement=replacement), self.assertRaises(ValueError):
                compiled_falling_tile_levels(HTML.replace('"pieces":["a","b"]', replacement))
        with self.assertRaises(ValueError):
            compiled_falling_tile_levels(HTML.replace('K.game(game);', 'K.game(other);'))

    def test_independent_replay_rejects_mismatched_progress_index_or_piece_order(self):
        levels = compiled_falling_tile_levels(HTML)
        for i in range(3):
            state = {'level': 0, 'progress': i, 'roundIndex': i, 'roundCount': 2,
                     'fallingTileRound': {**levels[0], 'index': i}}
            _falling_tile_round(state, levels)
        for mismatch in ({'progress': 1}, {'roundIndex': 0}, {'level': 1}, {'roundCount': 3},
                         {'fallingTileRound': {**levels[0], 'pieces': ['b', 'a'], 'index': 2}},
                         {'fallingTileRound': None}):
            with self.subTest(mismatch=mismatch), self.assertRaises(ValueError):
                _falling_tile_round({**state, **mismatch}, levels)
