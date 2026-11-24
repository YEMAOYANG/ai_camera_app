import importlib.util
import json
from pathlib import Path
import unittest

SOURCE = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('rw_revision_diagrams', SOURCE / 'diagrams/render.py')
diagrams = importlib.util.module_from_spec(spec)
spec.loader.exec_module(diagrams)


class RevisionAlignmentTests(unittest.TestCase):
    def test_written_digits_have_two_distinct_places_including_the_empty_ones_zero(self):
        for number, digits in ((27, [2, 7]), (33, [3, 3]), (40, [4, 0])):
            cells = diagrams.written_place_cells(number, (25, 254, 450, 84))
            self.assertEqual([c['place'] for c in cells], ['tens', 'ones'])
            self.assertEqual([c['digit'] for c in cells], digits)
            self.assertEqual(10 * cells[0]['digit'] + cells[1]['digit'], number)
            left, right = [c['bounds'] for c in cells]
            self.assertLessEqual(left[0] + left[2], right[0])
            self.assertLess(cells[0]['centre'][0], cells[1]['centre'][0])

    def test_child_invitation_follows_the_real_source_reset(self):
        lesson = json.loads((SOURCE / 'lesson.json').read_bytes())
        scene = next(s for s in lesson['scenes'] if s['key'] == 'take-the-number-cards')
        reset = next(i for i, b in enumerate(scene['script']) if b.get('setState', {}).get('demo') is False)
        invitation = next(i for i, b in enumerate(scene['script']) if b.get('say', '').startswith('到你了'))
        self.assertLess(reset, invitation)

    def test_maze_goals_require_reading_the_picture_instead_of_naming_the_answer(self):
        lesson = json.loads((SOURCE / 'lesson.json').read_bytes())
        scene = next(s for s in lesson['scenes'] if s['key'] == 'take-the-number-cards')
        for cue, speech_id in scene['gameAudio'].items():
            if cue.endswith(('-tens', '-ones')):
                text = scene['script'][int(speech_id.rsplit('-', 1)[1]) - 1]['say']
                self.assertFalse(any(answer in text for answer in ('三十', '七十二', '二十七', '五十八', '八十五', '取零')))


if __name__ == '__main__':
    unittest.main()
