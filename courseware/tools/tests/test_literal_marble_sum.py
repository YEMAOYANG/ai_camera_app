import json
from unittest import TestCase
from unittest.mock import patch

from courseware.tools.authored_action_excerpt import compiled_level_cue_roles
from courseware.tools.verify_runtime_excerpt import _marble_input, _marble_ray


def script():
    config = {
        'voiceLead': True, 'stepVoiceLead': True,
        'levels': [{'queue': [3, 2], 'total': 8,
                    'targets': [{'x': 640, 'value': 5}, {'x': 850, 'value': 6}],
                    'targetWidth': 104, 'targetHeight': 120, 'speed': 360, 'drift': 0}] * 2,
        'cues': [{'goal': 'start', 'steps': ['start', 'second'], 'praise': 'done'}] * 2,
    }
    return f'''<script>
K.ready({{title:"Pair amounts"}});
const config={json.dumps(config)};
const activity=K.gameTemplates.magnetMarbles(config);
const original=activity.draw;
activity.draw=function paint(engine, canvas){{
  original(engine, canvas);
  const {{level, w: world}}=engine.data;
  const value=level.queue[world.i];
  if (!Number.isInteger(value)) return;
  canvas.fillText(String(value), world.x, world.y);
}};
K.game(activity);
</script>'''


class LiteralMarbleSumTests(TestCase):
    def test_stock_sum_binds_each_level_and_rejects_unknown_sources(self):
        html = script()
        roles, (template, levels) = compiled_level_cue_roles(html, include_queue=True)
        self.assertEqual(roles, compiled_level_cue_roles(html))
        self.assertEqual(template, 'magnetMarbles')
        self.assertEqual(levels[1]['total'], 8)
        for before, after in [
            ('"total": 8, ', ''), ('"total": 8', '"total": 9'), ('"total": 8', '"total": 8 + 0'),
            ('"value": 6', '"value": 5'), ('[3, 2]', '[3, 3]'),
            ('"total": 8', '"total": 8, "pairs": [[3,5],[2,6]]'),
            ('"total": 8', '"total": 8, "matches": null'),
            ('original(engine, canvas);', 'original(canvas, engine);'),
            ('original(engine, canvas);', 'original(engine, canvas); external(engine);'),
            ('original(engine, canvas);', 'original(engine, canvas); leaked=engine;'),
            ('original(engine, canvas);', 'original(engine, canvas); engine.data.w.i=2;'),
        ]:
            with self.subTest(after=after):
                _, aim = compiled_level_cue_roles(html.replace(before, after, 1), include_queue=True)
                self.assertIsNone(aim)

    def test_portable_replay_recalculates_second_target_and_rejects_wrong_lock(self):
        config = compiled_level_cue_roles(script(), include_queue=True)[1][1][0]
        w = {**config, 'air': False, 'delay': 0, 'x': 640, 'y': 534, 'angle': .60,
             'help': False, 'time': 2, 'i': 1, 'locked': 0,
             'targets': [{**target, 'used': i == 0} for i, target in enumerate(config['targets'])],
             'canvas': {'left': 0, 'top': 0, 'width': 640, 'height': 360, 'visible': True,
                        'viewportWidth': 640, 'viewportHeight': 360}}
        before = {'state': 'play', 'level': 0, 'auto': False, 'autoLoop': False, 'paused': False,
                  'controlsDisabled': False, 'documentVisible': True, 'progress': 1, 'roundIndex': 1,
                  'documentKey': 'game', 'timeOriginMs': 1000, 'epochMs': 1001, 'failures': 0,
                  'score': 10, 'marble': w}
        self.assertEqual(_marble_ray(before, config, 0)[:2], (1, True))
        with self.assertRaisesRegex(ValueError, 'marble_aim_total_changed'):
            _marble_ray({**before, 'marble': {**w, 'total': 7}}, config, 0)
        with self.assertRaisesRegex(ValueError, 'marble_aim_state_changed'):
            _marble_ray({**before, 'marble': {**w, 'targets': [w['targets'][0],
                {**w['targets'][1], 'value': 2}]}}, config, 0)
        targets = [{**target, 'used': True} for target in w['targets']]
        after = {**before, 'epochMs': 1020, 'progress': 2, 'roundIndex': 2, 'score': 20,
                 'marble': {**w, 'i': 2, 'locked': 1, 'targets': targets}}
        point = {'x': 20, 'y': 20}
        row = {'before': before, 'after': after, 'point': point, 'documentKey': 'game',
               'marbleAim': {'corrections': []},
               'down': {'pointerId': 1, 'ms': 10}, 'up': {'pointerId': 1, 'ms': 12},
               'marbleControl': {'input': 'action', 'frameDepth': 2, 'visual': {'checkEpochMs': 1009},
                   'geometry': {'visible': {'left': 0, 'top': 0, 'width': 48, 'height': 48},
                                'samplePointsHit': True, 'samplePoints': [point] * 9}}}
        with patch('courseware.tools.verify_runtime_excerpt._marble_visual'), patch(
                'courseware.tools.verify_runtime_excerpt.legacy._pointer'):
            _marble_input(row, config, 0, 'game', 1000)
            after['marble']['locked'] = 0
            with self.assertRaisesRegex(ValueError, 'marble_matching_lock_unobserved'):
                _marble_input(row, config, 0, 'game', 1000)
