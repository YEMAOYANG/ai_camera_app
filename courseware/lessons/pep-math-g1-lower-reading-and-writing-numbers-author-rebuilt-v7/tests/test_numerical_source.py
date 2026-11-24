import importlib.util
import json
from pathlib import Path
import unittest

SOURCE = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('new_rw_diagrams', SOURCE / 'diagrams/render.py')
diagrams = importlib.util.module_from_spec(spec)
spec.loader.exec_module(diagrams)


class NumericalSourceTests(unittest.TestCase):
    def test_every_counter_encodes_the_actual_place_units(self):
        for number in range(100):
            positions = diagrams.bead_centres(number)
            self.assertEqual(10 * len(positions['tens']) + len(positions['ones']), number)
            for column in positions.values():
                self.assertTrue(all(54 < y < 380 for _, y in column))
                self.assertTrue(all(a[1] - b[1] > 26 for a, b in zip(column, column[1:])))
            self.assertTrue(all(x == 100 for x, _ in positions['tens']))
            self.assertTrue(all(x == 240 for x, _ in positions['ones']))

    def test_groups_are_exact_tens_and_singles_with_no_overlap(self):
        for number in (1, 10, 27, 33, 40, 42, 61, 99):
            model = diagrams.group_layout(number, (10, 10, 700, 400))
            self.assertEqual(len(model['tens']) * model['cardsPerTenFrame'] + len(model['ones']), number)
            bounds = model['tens'] + model['ones']
            self.assertTrue(all(w > 0 and h > 0 for x, y, w, h in bounds))
            for i, (x, y, w, h) in enumerate(bounds):
                for xx, yy, ww, hh in bounds[i + 1:]:
                    self.assertFalse(x < xx + ww and xx < x + w and y < yy + hh and yy < y + h)

    def test_quantity_inputs_do_not_silently_extend_to_hundreds(self):
        for number in (100, -1, True, 27.0):
            with self.assertRaises(ValueError):
                diagrams.parts(number)

    def test_only_actual_legal_historical_speeches_are_retained(self):
        lesson = json.loads((SOURCE / 'lesson.json').read_text())
        proof = json.loads((SOURCE / 'authoring-provenance.json').read_text())
        authored = {f"{s['key']}-{i}": beat['say'] for s in lesson['scenes']
                    for i, beat in enumerate(s.get('script', []), 1) if 'say' in beat}
        originals = {line['id']: line['text'] for scope in proof['historicalBoundary']['eligiblePartialAuthors']
                     for line in scope['lines']}
        self.assertEqual(len(proof['retainedSpeechBindings']), 17)
        for binding in proof['retainedSpeechBindings']:
            self.assertEqual(authored[binding['targetSpeechId']], originals[binding['sourceSpeechId']])

    def test_demo_wait_reset_and_local_cues_have_real_source_order(self):
        lesson = json.loads((SOURCE / 'lesson.json').read_text())
        for scene in lesson['scenes']:
            if scene['type'] != 'interactive':
                continue
            script = scene['script']; self.assertEqual(scene['gameAudioVersion'], 2)
            self.assertEqual(script[0], {'setState': {'demo': True, 'level': 1, 'pause': True}})
            releases = [i for i, beat in enumerate(script) if beat.get('waitForDemoResult') is True]
            self.assertEqual(len(releases), 1)
            self.assertEqual(script[releases[0]]['setState'], {'pause': False})
            reset = next(i for i, beat in enumerate(script) if beat.get('setState', {}).get('demo') is False)
            self.assertLess(releases[0], reset)
            self.assertGreaterEqual(sum('highlight' in beat for beat in script[:releases[0]]), 3)
            for speech_id in scene['gameAudio'].values():
                self.assertTrue(speech_id.startswith(scene['key'] + '-'))
                self.assertGreater(int(speech_id.rsplit('-', 1)[1]), reset)


if __name__ == '__main__':
    unittest.main()
