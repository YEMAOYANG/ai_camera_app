"""Regressions for the five issues in the preserved target-edition R2 review."""
import json
from pathlib import Path
import tempfile
import unittest

from courseware.tools import build, game_audio


SOURCE = Path(__file__).resolve().parents[1]


class CompletionLanguageTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.draft = build.prepare(SOURCE, cls.tmp.name,
                                  stage_id='pep-54-chinese-g1-upper-little-boat', now_ms=1)
        cls.lines = {line['id']: line['text'] for line in cls.draft['lines']}

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def test_only_the_five_reviewed_utterances_change(self):
        prior = json.loads((SOURCE / 'tests/fixtures/prior-v3-lines.json').read_text())
        before = {line['id']: line['text'] for line in prior}
        self.assertEqual(set(before), set(self.lines))
        self.assertEqual({key for key in before if before[key] != self.lines[key]},
                         {'p01-7', 'p06-9', 'p06-15', 'p08-23', 'p15-11'})

    def test_earned_praise_does_not_infer_an_unobserved_listening_strategy(self):
        praise = [ref for ref in game_audio.cue_speech_references(self.draft['body'])
                  if 'praise' in ref['cueId']]
        self.assertEqual({ref['speechId'] for ref in praise}, {'p06-15', 'p08-23'})
        for ref in praise:
            for inference in ('你先沿边看', '听清了特征', '两个线索都抓住'):
                self.assertNotIn(inference, ref['text'])

    def test_first_result_explains_the_result_without_an_unrecorded_route(self):
        self.assertNotIn('先往上走', self.lines['p06-9'])
        self.assertIn('吃到了小船', self.lines['p06-9'])
        self.assertIn('身体变长', self.lines['p06-9'])
        self.assertNotIn('两个船头', self.lines['p01-7'])

    def test_recap_names_both_picture_groups_and_the_actual_return_page(self):
        text = self.lines['p15-11']
        self.assertIn('第十页', text)
        self.assertIn('月亮和船', text)
        self.assertIn('坐进船里看夜空', text)
        scene = self.draft['body']['scenes'][9]
        self.assertEqual(scene['id'], 'scene-p10')
        self.assertTrue(any('第一组想月亮和船' in action.get('text', '')
                            for action in scene['actions']))


if __name__ == '__main__':
    unittest.main()
