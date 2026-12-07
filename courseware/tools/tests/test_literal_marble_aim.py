import json
from unittest import TestCase

from courseware.tools.authored_action_excerpt import compiled_level_cue_roles


_CONFIG = {
    'voiceLead': True,
    'stepVoiceLead': True,
    'levels': [{
        'queue': [5, 2],
        'pairs': [[5, 5], [2, 2]],
        'targets': [{'value': 7, 'x': 410}, {'value': 5, 'x': 640}, {'value': 2, 'x': 870}],
        'targetWidth': 186, 'targetHeight': 128, 'speed': 422, 'drift': 0,
    }] * 2,
    'cues': [{'goal': 'goal', 'steps': ['goal', 'next'], 'praise': 'praise'}] * 2,
}


def config_script():
    return f'''<script>
K.ready({{title:"Number match"}});
const config={json.dumps(_CONFIG)};
const activity=K.gameTemplates.magnetMarbles(config);
const setupStock=activity.setup,drawStock=activity.draw;
activity.setup=context=>{{
  setupStock(context);
  context.follow("#game-goal",()=>({{x:240,y:18,w:320,h:144}}));
}};
activity.draw=(context,canvas)=>{{
  drawStock(context,canvas);
  const target=context.data.w.locked;
  if(target){{ K.draw.circle(canvas,283,58,19); canvas.fill(); }}
}};
K.game(activity);
</script>'''


class LiteralMarbleAimTests(TestCase):
    def test_pairs_bind_complete_queue_and_original_stock_targets(self):
        html = config_script()
        roles, (template, levels) = compiled_level_cue_roles(html, include_queue=True)
        self.assertEqual(roles, compiled_level_cue_roles(html))
        self.assertEqual(template, 'magnetMarbles')
        for level in levels:
            self.assertEqual(level, {'queue': [5, 2], 'targets': _CONFIG['levels'][0]['targets'],
                'width': 186, 'height': 128, 'speed': 422, 'drift': 0})

    def test_rejects_ambiguous_or_different_rule_and_unsafe_visual_wrappers(self):
        for before, after in [
            ('[[5, 5], [2, 2]]', '[[5, 2], [2, 2]]'),
            ('[[5, 5], [2, 2]]', '[[5, 5], [5, 5]]'),
            ('[[5, 5], [2, 2]]', '[[5, 5], [2, 2], [7, 7]]'),
            ('[[5, 5], [2, 2]]', '[[5, 5], [2, 2 + 0]]'),
            ('"value": 7', '"value": 5'),
            ('"value": 2', '"value": 3'),
            ('"x": 870', '"notX": 870'),
            ('"x": 870', '"x": 640'),
            ('setupStock(context);', 'setupStock(context); context.level=2;'),
            ('setupStock(context);', 'setupStock(context); setupStock(context);'),
            ('drawStock(context,canvas);', 'drawStock(context,canvas); arbitrary(context);'),
            ('drawStock(context,canvas);', 'drawStock(canvas,context);'),
            ('K.game(activity);', 'K.game(activity); config.levels[0].pairs=[];'),
        ]:
            with self.subTest(after=after):
                _, aim = compiled_level_cue_roles(config_script().replace(before, after, 1), include_queue=True)
                self.assertIsNone(aim)
