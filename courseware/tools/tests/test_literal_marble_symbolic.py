from unittest import TestCase

from courseware.tools.authored_action_excerpt import compiled_level_cue_roles
from courseware.tools.tests.test_literal_marble_sum import script
from courseware.tools.verify_runtime_excerpt import _observed_symbolic_pairs


def symbolic_script():
    return (script().replace('"queue": [3, 2], "total": 8',
        '"queue": ["first", "next"], "listenOnly": true, "pairs": [["first", 5], ["next", 6]]')
        .replace("const original=activity.draw;", """const labels={'first':'first step','next':'next step'};
const setupStock=activity.setup;
activity.setup=context=>{
  setupStock(context);
  context.follow("#game-goal",()=>({x:240,y:18,w:320,h:144}));
};
const original=activity.draw;""")
        .replace('function paint(engine, canvas)', '(engine, canvas)=>')
        .replace('const {level, w: world}=engine.data;', 'const level=engine.data.level; const world=engine.data.w;')
        .replace('  const value=level.queue[world.i];\n  if (!Number.isInteger(value)) return;',
                 '  const queue=level.queue;\n  const index=world.i;\n  const value=labels[queue[index]];'))


class SymbolicMarbleAimTests(TestCase):
    def test_explicit_listen_pairs_bind_and_reject_ambiguity_and_injection(self):
        html = symbolic_script()
        roles, (template, levels) = compiled_level_cue_roles(html, include_queue=True)
        self.assertEqual(roles, compiled_level_cue_roles(html))
        self.assertEqual(template, 'magnetMarbles')
        self.assertEqual(levels[0]['symbolicPairs'], [['first', 5], ['next', 6]])
        for before, after in [
            ('"listenOnly": true', '"listenOnly": false'),
            ('"listenOnly": true', '"listenOnly": true, "matches": null'),
            ('"listenOnly": true', '"listenOnly": true, "total": 8'),
            ('["first", "next"]', '["first", 1]'),
            ('["first", "next"]', '["first", ""]'),
            ('["first", "next"]', '["first", "too-long-to-be-a-token"]'),
            ('["next", 6]', '["next", 5]'),
            ('["next", 6]', '["next", 7]'),
            ('["next", 6]', '["next", 6 + 0]'),
            ('["next", 6]', '["first", 6]'),
            ('"x": 850', '"x": 1200'),
            ('const value=labels[queue[index]];', 'const value=labels[queue[index]].constructor;'),
            ('const value=labels[queue[index]];', 'const value=labels[queue[index]]=9;'),
            ('setupStock(context);', 'setupStock(context); context.level=2;'),
        ]:
            with self.subTest(after=after):
                _, aim = compiled_level_cue_roles(html.replace(before, after, 1), include_queue=True)
                self.assertIsNone(aim)

    def test_portable_symbolic_rule_requires_original_order_and_strict_integer_types(self):
        config = {'symbolicPairs': [['first', 0], ['next', 2]]}
        world = {'listenOnly': True, 'stockPairRule': True, 'symbolicPairs': config['symbolicPairs']}
        self.assertTrue(_observed_symbolic_pairs(world, config))
        for mutation in ({'listenOnly': False}, {'stockPairRule': False},
                         {'symbolicPairs': [['first', False], ['next', 2]]},
                         {'symbolicPairs': list(reversed(config['symbolicPairs']))}):
            self.assertFalse(_observed_symbolic_pairs({**world, **mutation}, config))
