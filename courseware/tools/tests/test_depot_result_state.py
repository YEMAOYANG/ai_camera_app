"""Offline source and protocol tests. The state here is not a Native receipt."""
from copy import deepcopy
import json
from pathlib import Path
import unittest

from courseware.tools.authored_action_excerpt import sorting_depot_levels
from courseware.tools.verify_runtime_excerpt import _depot_state, canonical, digest


class DepotResultStateTests(unittest.TestCase):
    def setUp(self):
        level = {'map': ['########', '#......#', '#.S....#', '#......#', '########'],
                 'items': [dict(x=3, y=2, token='chair', group='seat'),
                           dict(x=3, y=3, token='paper', group='sheet')],
                 'docks': [dict(x=5, y=2, sample='seat-dock', group='seat'),
                           dict(x=5, y=3, sample='paper-dock', group='sheet')]}
        template = Path(__file__).resolve().parents[2] / 'kit/game_templates/sortingDepot.js'
        source = ('<script>\n' + template.read_text() + '</script><script>const config = '
                  + json.dumps({'levels': [level]}) + ';\n'
                  'const instance = K.gameTemplates.sortingDepot(config); K.game(instance);</script>')
        self.scene = {'id': 'example', 'content': {'html': source}}
        state = dict(documentKey='game', epochMs=110, auto=True, autoLoop=False, paused=False,
                     progress=1, score=0, state='between', level=0)
        first = dict(sample=state, config=level, clock=.4, slideStart=.2, previous=[20, 27], positions=[-22, 27])
        last = deepcopy(first)
        last['sample']['epochMs'] = 140
        last['clock'] = .42
        self.action = {'type': 'widget_setState', 'waitForDemoResult': True}
        self.following = {'type': 'speech', 'id': 'original'}
        self.clip = {'actionId': 'original'}
        self.capture = dict(depotState=dict(before=first, after=last, configSha256=digest(canonical(level))),
                            phase='teacher-first-result', withinAudioPlayback=True, documentKey='game',
                            iframeTitle='Interactive Scene example', state=deepcopy(state),
                            captureWindow=dict(beforeEpochMs=100, afterEpochMs=150))

    def verify(self):
        return _depot_state(self.capture, self.scene, self.action, self.following, self.clip)

    def test_recomputes_the_delivered_token_and_keeps_animation_separate(self):
        summary = self.verify()
        self.assertEqual((summary['token'], summary['dockCell']), ('chair', 21))
        self.assertEqual(summary['remainingItems'][0]['cell'], 27)
        self.assertTrue(summary['drawInterpolationSettledAtBothSamples'])
        self.capture['depotState']['before']['clock'] = .3
        self.assertFalse(self.verify()['drawInterpolationSettledAtBothSamples'])

    def test_rejects_nonmoving_or_wrong_group_and_unbound_capture(self):
        for key, data, error in (
            ('positions', [-30, 27], 'depot_dock_group_changed'),
            ('positions', [20, 27], 'depot_delivery_unobserved'),
            ('sample', {**self.capture['state'], 'documentKey': 'other'}, 'depot_picture_window_changed'),
            ('sample', {**self.capture['state'], 'epochMs': 99}, 'depot_picture_window_changed'),
            ('sample', {**self.capture['state'], 'level': 1}, 'depot_picture_window_changed'),
        ):
            with self.subTest(key=key, error=error):
                original = self.capture['depotState']
                changed = deepcopy(original)
                changed['before'][key] = changed['after'][key] = data
                self.capture['depotState'] = changed
                with self.assertRaisesRegex(ValueError, error):
                    self.verify()
                self.capture['depotState'] = original
        self.capture['withinAudioPlayback'] = False
        with self.assertRaisesRegex(ValueError, 'depot_state_unbound'):
            self.verify()

    def test_config_must_come_from_frozen_approved_attached_factory(self):
        html = self.scene['content']['html']
        self.assertEqual(len(sorting_depot_levels(html)), 1)
        for altered in (html.replace('K.game(instance);', 'K.game(other);'),
                        html.replace('// Sokoban', '// forged'),
                        html.replace('K.game(instance);', 'config.levels = []; K.game(instance);')):
            with self.assertRaises(ValueError):
                sorting_depot_levels(altered)
