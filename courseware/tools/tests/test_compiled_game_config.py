from unittest import TestCase

from courseware.tools.compiled_game_config import read_compiled_game


_MARBLES = """
const targets = (values, spots) => values.map((value, index) => ({x: spots[index], value}));
const common = {
  listenOnly: true, targetWidth: 104, targetHeight: 120, matches: (n, m) => n === m,
  targetFallbackCounts: Object.fromEntries(Array.from({length: 5}, (_, i) => [i+1, i+1]))
};
const stages = [
  {...common, queue: [8,2], targets: targets([8,2], [510,720]), speed: 365, drift: 3},
  {...common, queue: [7], targets: targets([7,2], [600,800]), speed: 370, drift: 5},
];
const icons = {2:'dots', 8:'more'};
const art = {icons, backdrop:'paper'};
const phrases = stages.map(({queue}) => ({
  goal:'heard-'+queue[0], steps:queue.map(n=>'heard-'+n), praise:'complete'
}));
K.ready({title:'Talk',sub:'Listen'});
const game = K.gameTemplates.magnetMarbles({levels:stages,art,cues:phrases,voiceLead:true,stepVoiceLead:true});
const drawStock = game.draw;
game.draw = (current, ctx) => {
  const targets = current.data.w.targets;
  drawStock(current, ctx);
};
K.game(game);
"""

_SNAKE = """
const levels = [
  {start:4,seconds:.82,display:'dots',walls:[],rounds:[
    {relation:'a',foods:[[7,3,9],[2,4,1]]},{relation:'b',foods:[[7,1,4],[2,4,7]]}
  ]},
  {start:5,seconds:.72,display:'dots',walls:[[3,2]],rounds:[
    {relation:'b',foods:[[3,3,5],[6,4,2]]},{relation:'a',foods:[[2,3,7],[3,2,4]]}
  ]},
];
const calls = ['left','right'];
const cues = levels.map(({rounds}, index) => ({
  goal:calls[index],steps:rounds.map(({relation})=>({a:'left',b:'right'})[relation]),praise:'yay'
}));
K.ready({title:'Listen',sub:'Choose'});
const exercise = K.gameTemplates.compareSnake({levels,cues,voiceLead:true,stepVoiceLead:true});
let cached=null;
const stock=exercise.draw;
exercise.draw=(game,ctx)=>{
  const point=(p)=>({x:p,y:p});
  const card=point(2);
  card.y-=18;
  cached=game.data.w;
  stock(game,ctx);
};
K.game(exercise);
"""


class CompiledGameConfigTests(TestCase):
    def test_static_spread_helper_and_map_bind_the_invoked_factory(self):
        game = read_compiled_game(_MARBLES)
        self.assertEqual(game.template, 'magnetMarbles')
        self.assertEqual(game.roles(), [
            {'goal': 'heard-8', 'steps': ['heard-8', 'heard-2'], 'praise': 'complete'},
            {'goal': 'heard-7', 'steps': ['heard-7'], 'praise': 'complete'},
        ])
        self.assertEqual(game.marble_levels(), [
            {'queue': [8, 2], 'width': 104, 'height': 120, 'speed': 365, 'drift': 3,
             'targets': [{'value': 8, 'x': 510}, {'value': 2, 'x': 720}]},
            {'queue': [7], 'width': 104, 'height': 120, 'speed': 370, 'drift': 5,
             'targets': [{'value': 7, 'x': 600}, {'value': 2, 'x': 800}]},
        ])
        direct = _MARBLES.replace('''{
  const targets = current.data.w.targets;
  drawStock(current, ctx);
}''', 'drawStock(current, ctx)')
        self.assertEqual(read_compiled_game(direct).roles(), game.roles())

    def test_rounds_map_resolves_own_relation_index_per_round(self):
        game = read_compiled_game(_SNAKE)
        self.assertEqual(game.template, 'compareSnake')
        self.assertIsNone(game.marble_levels())
        self.assertEqual(game.roles(), [
            {'goal': 'left', 'steps': ['left', 'right'], 'praise': 'yay'},
            {'goal': 'right', 'steps': ['right', 'left'], 'praise': 'yay'},
        ])

    def test_producer_uses_the_mapped_roles_while_legacy_literal_path_stays_eligible(self):
        from courseware.tools.authored_action_excerpt import compiled_level_cue_roles
        compiled = lambda script: '<script>' + script + '</script>'
        self.assertEqual(compiled_level_cue_roles(compiled(_SNAKE)), read_compiled_game(_SNAKE).roles())
        self.assertEqual(compiled_level_cue_roles(compiled(_MARBLES), include_queue=True),
                         (read_compiled_game(_MARBLES).roles(),
                          ('magnetMarbles', read_compiled_game(_MARBLES).marble_levels())))
        legacy = _MARBLES.replace("goal:'heard-'+queue[0]", "goal:`heard-${queue[0]}`")
        self.assertIsNone(compiled_level_cue_roles(compiled(legacy)))
        with self.assertRaisesRegex(ValueError, 'final script'):
            compiled_level_cue_roles(compiled(_SNAKE) + '<script>levels.reverse();</script>')

    def test_apparent_or_unbound_configuration_is_rejected(self):
        for original, old, changed in [
            (_MARBLES, 'K.game(game);', 'K.game(unrelated);'),
            (_MARBLES, 'K.game(game);', 'K.game(game); K.game(game);'),
            (_MARBLES, 'cues:phrases', 'cues:unrelated'),
            (_MARBLES, 'cues:phrases', 'cues:phrases,cues:phrases'),
            (_MARBLES, 'queue: [8,2]', 'queue: [8,2],targetWidth:105'),
            (_MARBLES, '...common', '...stages'),
            (_MARBLES, 'length: 5', 'length: 999'),
            (_MARBLES, 'targets([8,2]', 'arbitraryRun([8,2]'),
            (_MARBLES, "praise:'complete'", "praise:eval('complete')"),
            (_MARBLES, 'const art =', 'const icons = {}; const art ='),
            (_SNAKE, '{a:\'left\',b:\'right\'}', '{a:\'left\',a:\'right\'}'),
            (_SNAKE, 'calls[index]', 'calls[index+1]'),
            (_SNAKE, "relation:'a'", "relation:'__proto__'"),
            (_SNAKE, 'K.game(exercise);', '/* K.game(exercise); */'),
            (_SNAKE, 'K.game(exercise);', 'levels.reverse(); K.game(exercise);'),
            (_SNAKE, 'cached=game.data.w;', 'levels.reverse();'),
            (_SNAKE, 'cached=game.data.w;', 'game.data.level.rounds.reverse();'),
            (_SNAKE, 'cached=game.data.w;', 'game.data.level.rounds=[];'),
            (_SNAKE, 'cached=game.data.w;', "document['default'+'View']();"),
            (_SNAKE, 'cached=game.data.w;', "document.write('script');"),
        ]:
            with self.subTest(changed=changed), self.assertRaises(ValueError):
                read_compiled_game(original.replace(old, changed, 1))

    def test_only_numeric_equality_can_supply_aimed_marble_levels(self):
        game = read_compiled_game(_MARBLES.replace('n === m', 'n === n'))
        with self.assertRaisesRegex(ValueError, 'numeric queue equality'):
            game.marble_levels()
