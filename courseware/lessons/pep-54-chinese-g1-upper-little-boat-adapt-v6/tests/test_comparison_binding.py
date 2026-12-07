import hashlib
import json
import unittest
from pathlib import Path

SOURCE=Path(__file__).resolve().parents[1]

class ComparisonBinding(unittest.TestCase):
    def setUp(self):
        self.old=json.loads((SOURCE/'tests/fixtures/prior-v5-lesson.json').read_text())
        self.new=json.loads((SOURCE/'lesson.json').read_text())

    def test_only_the_named_comparison_beat_is_added(self):
        old=next(x for x in self.old['scenes'] if x['key']=='p06')
        new=next(x for x in self.new['scenes'] if x['key']=='p06')
        self.assertEqual(new['script'][:8],old['script'][:8])
        self.assertEqual(new['script'][9:],old['script'][8:])
        self.assertEqual(new['script'][8],{'highlight':'#boat-body-length-view'})

    def test_other_scenes_and_all_spoken_words_remain_identical(self):
        for old,new in zip(self.old['scenes'],self.new['scenes']):
            if old['key']!='p06':self.assertEqual(new,old)
            else:self.assertEqual([x['say'] for x in new['script'] if 'say' in x],[x['say'] for x in old['script'] if 'say' in x])
        self.assertEqual(self.new['images'],self.old['images'])

    def test_each_existing_game_cue_still_selects_the_same_original_words(self):
        old=next(x for x in self.old['scenes'] if x['key']=='p06')
        new=next(x for x in self.new['scenes'] if x['key']=='p06')
        for cue,old_id in old['gameAudio'].items():
            new_id=new['gameAudio'][cue]
            self.assertEqual(int(new_id.split('-')[-1]),int(old_id.split('-')[-1])+1)
            self.assertEqual(new['script'][int(new_id.split('-')[-1])-1]['say'],old['script'][int(old_id.split('-')[-1])-1]['say'])

    def test_the_official_notes_and_unique_comparison_target_are_preserved(self):
        self.assertEqual(hashlib.sha256((SOURCE/'official-notes.json').read_bytes()).hexdigest(),'d88f35dea75ad107c82d975385dec95a6de06e23ecbe734ee852ba498319f8ae')
        self.assertEqual((SOURCE/'pages/shape-snake.html').read_text().count('id="boat-body-length-view"'),1)

if __name__=='__main__':unittest.main()
