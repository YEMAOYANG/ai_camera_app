import unittest

from courseware.tools import check, game_audio


class HandoffErrorWarningTests(unittest.TestCase):
    def scene(self, *lines):
        return {
            'id': 'scene-game',
            'type': 'interactive',
            'content': {'type': 'interactive', 'html': (
                '<head></head><script>const game = K.gameTemplates.compareSnake({'
                'cues:[{hint:"wrong",hint2:"help"}]});K.game(game);</script>'
            )},
            'actions': [
                {'id': 'prepare', 'type': 'widget_setState', 'state': {'demo': True}},
                {'id': 'handoff', 'type': 'widget_setState', 'state': {'demo': False}},
                *({'id': name, 'type': 'speech', 'text': text} for name, text in lines),
            ],
        }

    def test_occurrence_language_identifies_line_and_handoff_positions(self):
        body = {'scenes': [self.scene(
            ('matched', '没配上先别急。重新数两边。'),
            ('eaten', '没吃对，先看上面那张卡。'),
            ('another', '又错了，先回起点。'),
        )]}
        warnings = check.prevoice_handoff_error_warnings(body)
        self.assertEqual([warning['code'] for warning in warnings], ['unconditional_handoff_error'] * 3)
        for warning, name, position in zip(warnings, ('matched', 'eaten', 'another'), (3, 4, 5)):
            self.assertIn(f'actionId={name} actionOrdinal={position} handoffActionId=handoff', warning['detail'])
            self.assertIn('bodySha256=', warning['detail'])
            self.assertIn('textSha256=', warning['detail'])

    def test_explicit_conditions_and_questions_are_not_occurrences(self):
        body = {'scenes': [self.scene(
            ('if', '如果没吃对，就停一下。再数参照卡。'),
            ('suppose', '假如没配上，重新数两边。'),
            ('when', '没配上的时候，先看左边。'),
            ('question', '没配上怎么办？'),
        )]}
        self.assertEqual(check.prevoice_handoff_error_warnings(body), [])

    def test_implicit_condition_and_first_miss_are_distinct(self):
        body = {'scenes': [self.scene(
            ('condition', '没配上就再数数。'),
            ('first-miss', '第一次没吃对，先比较点卡。'),
            ('occurred', '没配上了，就再数数。'),
        )]}
        warnings = check.prevoice_handoff_error_warnings(body)
        self.assertEqual(len(warnings), 2)
        self.assertIn('actionId=first-miss actionOrdinal=4', warnings[0]['detail'])
        self.assertIn('actionId=occurred actionOrdinal=5', warnings[1]['detail'])

    def test_exact_local_wrong_cue_does_not_exempt_an_ordinary_line_with_the_cue_name(self):
        scene = self.scene(
            ('wrong', '没吃对。先看看点卡。'),
            ('miss-feedback', '没配上。再数一次。'),
        )
        body = {'scenes': [scene]}
        game_audio.compile_cues(body, {'scene-game': {'wrong': 'miss-feedback'}},
                                {'miss-feedback'}, versions={'scene-game': 2})
        warnings = check.prevoice_handoff_error_warnings(body)
        self.assertEqual(len(warnings), 1)
        self.assertIn('actionId=wrong actionOrdinal=3', warnings[0]['detail'])

    def test_wrong_cue_text_mismatch_does_not_exempt_ordinary_speech(self):
        scene = self.scene(('miss-feedback', '没配上。再数一次。'))
        body = {'scenes': [scene]}
        game_audio.compile_cues(body, {'scene-game': {'wrong': 'miss-feedback'}},
                                {'miss-feedback'}, versions={'scene-game': 2})
        scene['actions'][2]['text'] = '没配上。先数左边。'
        warnings = check.prevoice_handoff_error_warnings(body)
        self.assertEqual(len(warnings), 1)
        self.assertIn('actionId=miss-feedback actionOrdinal=3', warnings[0]['detail'])

    def test_non_game_and_pre_handoff_speech_are_out_of_scope(self):
        slide = {'id': 'scene-story', 'type': 'slide', 'actions': [
            {'id': 'story', 'type': 'speech', 'text': '又错了。'},
        ]}
        scene = self.scene()
        scene['actions'].insert(1, {'id': 'before', 'type': 'speech', 'text': '又错了。'})
        non_game = self.scene(('widget', '没配上。'))
        non_game['content']['html'] = '<p>ordinary non-game widget</p>'
        self.assertEqual(check.prevoice_handoff_error_warnings({'scenes': [slide, scene, non_game]}), [])
