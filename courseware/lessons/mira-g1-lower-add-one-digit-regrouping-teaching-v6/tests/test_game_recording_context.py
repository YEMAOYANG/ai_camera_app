from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from courseware.tools import build, game_audio


class GameRecordingContextTests(unittest.TestCase):
    def test_game_goals_match_each_level_and_stay_out_of_ordinary_narration(self):
        lesson = Path(__file__).resolve().parents[1]
        with TemporaryDirectory() as work:
            body = build.prepare(lesson, work, stage_id='addition-voice-context')['body']

        references = game_audio.cue_speech_references(body)
        self.assertEqual(len(references), 13)
        dedicated = game_audio.game_only_speech_ids(body)
        self.assertEqual(dedicated, {(cue['targetSceneId'], cue['speechId']) for cue in references})

        sound = {cue['cueId']: cue['text'] for cue in references}
        self.assertIn('十一张', sound['tiles-eleven'])
        self.assertIn('十三张', sound['tiles-thirteen'])
        self.assertIn('十六张', sound['tiles-sixteen'])
        self.assertIn('余张保留', sound['tiles-praise'])
        self.assertIn('另有一张', sound['tiles-eleven-praise'])
        self.assertIn('没有余张', sound['docks-three'])
        self.assertIn('一位数放左边', sound['docks-four'])
        self.assertIn('看换好的整套和余张', sound['docks-praise'])

        slides = {scene['id']: scene['actions'] for scene in body['scenes'] if scene['type'] == 'slide'}
        self.assertIn('一共三十三张', slides['scene-put-back-original-tens'][-1]['text'])
        self.assertIn('别把散张小计当成最后的总数', slides['scene-read-the-other-way'][-1]['text'])
        self.assertFalse({action['text'] for actions in slides.values() for action in actions
                          if action['type'] == 'speech'} & set(sound.values()))


if __name__ == '__main__':
    unittest.main()
