import unittest

from courseware.tools.compiled_game_literal import read_literal_game_roles


SCRIPT = """
const labels = {A:'★', B:'★'};
const config = {
  title:'Follow the route', sub:'Listen for each step',
  voiceLead: true, stepVoiceLead: true,
  levels:[{labels, route:['A','B'], facing:'east'}, {labels, route:['B','A'], facing:'north'}],
  cues:[
    {goal:'go-right', praise:'route-praise', steps:['go-right','go-left','go-exit']},
    {goal:'go-left', praise:'route-praise', steps:['go-left','go-right','go-exit']},
  ],
};
K.ready({title:config.title, sub:config.sub});
const label = K.$('#facing');
const activity = K.gameTemplates.bubbleMaze(config);
if (typeof document !== 'undefined') {
    const draw = activity.draw;
    activity.draw = (game, context) => draw(game, context);
}
const reset = activity.reset;
activity.reset = (game, level) => {
    reset(game, level);
    const angle = config.levels[level].facing === 'east' ? 'rotate(90deg)' : '';
    label.style.transform = angle;
};
K.game(activity);
"""


def read(script):
    return read_literal_game_roles(f'<script>window.loaded = true;</script><script>{script}</script>')


class CompiledLiteralTests(unittest.TestCase):
    def test_literal_cues_follow_the_actual_factory(self):
        self.assertEqual(read(SCRIPT), [
            {'goal': 'go-right', 'praise': 'route-praise', 'steps': ['go-right', 'go-left', 'go-exit']},
            {'goal': 'go-left', 'praise': 'route-praise', 'steps': ['go-left', 'go-right', 'go-exit']},
        ])

    def test_unbound_or_reassigned_game_and_config_are_rejected(self):
        cases = (
            SCRIPT.replace('bubbleMaze(config)', 'bubbleMaze(unrelated)'),
            SCRIPT.replace('K.game(activity);', 'K.game(other);'),
            SCRIPT.replace('K.game(activity);', 'K.game(another); K.game(activity);'),
            SCRIPT.replace('K.game(activity);', "config.cues[0].praise = 'wrong'; K.game(activity);"),
            SCRIPT.replace('K.game(activity);', 'useConfig(config); K.game(activity);'),
            SCRIPT.replace('K.game(activity);', 'act(activity); K.game(activity);'),
            SCRIPT.replace('const activity =', 'if (ready) { const activity =').replace(
                'bubbleMaze(config);', 'bubbleMaze(config); }'),
        )
        for script in cases[:-1]:
            with self.subTest(script=script), self.assertRaises(ValueError):
                read(script)
        self.assertIsNone(read(cases[-1]))

    def test_no_factory_fallback_and_malformed_literal_rejected(self):
        self.assertIsNone(read("const text = 'stepVoiceLead: true';"))
        for script in (
            SCRIPT.replace("praise:'route-praise'", "praise:unknown()"),
            SCRIPT.replace("praise:'route-praise'", "praise:'route-praise', praise:'other'"),
            SCRIPT.replace("praise:'route-praise'", "praise:'!bad'"),
            SCRIPT.replace('K.game(activity);', 'eval(code); K.game(activity);'),
        ):
            with self.subTest(script=script), self.assertRaises(ValueError):
                read(script)
