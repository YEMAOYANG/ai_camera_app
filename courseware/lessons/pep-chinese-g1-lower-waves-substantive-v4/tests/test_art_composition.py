"""Check the comparison pictures and separation of lesson and game narration."""

import json
from pathlib import Path
import runpy
from tempfile import TemporaryDirectory
import unittest

from PIL import Image

from courseware.tools import build, game_audio


LESSON = Path(__file__).resolve().parents[1]
ART = runpy.run_path(str(LESSON / 'art-source' / 'compose.py'))


class ArtCompositionTests(unittest.TestCase):
    def test_room_cards_differ_at_real_positions(self):
        colors = {
            'basket': (115, 69, 25), 'scallop': (255, 175, 130), 'box': (102, 69, 34),
            'red-ball': (220, 38, 30), 'blue-ball': (21, 75, 161), 'brick': (225, 152, 34),
            'truck': (201, 52, 34),
        }
        artwork = {key: Image.new('RGBA', (80, 80), (*color, 255)) for key, color in colors.items()}
        cards = ART['capacity_cards'](artwork)

        # All three truck scenes depict exactly the same box and truck scale.
        fit = cards['truck-box-fit']
        full = cards['truck-box-full']
        room = cards['truck-box-roomy']
        self.assertEqual(fit.getpixel((158, 167)), colors['truck'])
        self.assertEqual(room.getpixel((158, 167)), colors['box'])
        self.assertEqual(room.getpixel((375, 167)), colors['truck'])
        self.assertEqual(full.getpixel((375, 167)), colors['truck'])
        self.assertNotEqual(fit.getpixel((375, 167)), colors['truck'])
        self.assertEqual(room.getpixel((76, 119)), colors['blue-ball'])
        for x, y in ART['BOX_CENTERS']:
            self.assertEqual(cards['box-full'].getpixel((x, y)), colors['red-ball'])
        self.assertEqual(cards['box-room'].getpixel((96, 183)), colors['red-ball'])
        self.assertEqual(cards['box-room'].getpixel((230, 168)), colors['box'])
        for center in ART['BASKET_CENTERS']:
            self.assertEqual(cards['basket-full'].getpixel(center), colors['scallop'])

    def test_car_returns_to_same_child_only_in_return_choice(self):
        red = (228, 44, 25)
        art = {'toy-return-track': Image.new('RGBA', (125, 30), (132, 71, 24, 255)),
               'toy-return-car': Image.new('RGBA', (61, 44), (*red, 255))}
        child = Image.new('RGB', (340, 340), (46, 127, 101))
        expected = {
            'toy-first-sequence': (204, 153, 99),
            'toy-return-sequence': (99, 204, 99),
            'toy-still-sequence': (204, 204, 204),
        }
        for name, positions in expected.items():
            sequence = ART['toy_sequence'](art, child, ART['TOY_POSITIONS'][name])
            for panel, position in enumerate(positions):
                left = panel * 267
                self.assertEqual(sequence.getpixel((left + 40, 77)), (46, 127, 101))
                self.assertEqual(sequence.getpixel((left + position, 89)), red)
                for other in {99, 153, 204} - {position}:
                    self.assertNotEqual(sequence.getpixel((left + other, 89)), red)

    def test_frozen_art_can_be_reproduced_from_registered_sources(self):
        records = json.loads((LESSON / 'asset-sources.json').read_text(encoding='utf-8'))['assets']
        with TemporaryDirectory() as folder:
            rebuilt = ART['build'](LESSON, Path(folder))
            self.assertEqual(len(rebuilt), 35)
            for key, record in rebuilt.items():
                self.assertEqual(record['sha256'], records[key]['sha256'], key)
                self.assertEqual(record['inputs'], records[key]['inputs'], key)

    def test_comparison_has_one_pointing_hand_with_a_gap_to_the_pebble(self):
        pebble_color = (212, 180, 112)
        cupped_hands = Image.new('RGB', (340, 340), pebble_color)
        picture = ART['stone_on_table'](cupped_hands)
        self.assertEqual(picture.getpixel((253, 234)), pebble_color)
        self.assertNotEqual(picture.getpixel((195, 190)), picture.getpixel((209, 191)))
        self.assertEqual(picture.getpixel((209, 191)), picture.getpixel((270, 185)))


class GameNarrationTests(unittest.TestCase):
    def test_completed_game_feedback_is_outside_the_compiled_lecture_queue(self):
        with TemporaryDirectory() as folder:
            draft = build.prepare(LESSON, folder, stage_id=LESSON.name, now_ms=1)
        body = draft['body']
        excluded = game_audio.game_only_speech_ids(body)
        for scene in [item for item in body['scenes'] if item['type'] == 'interactive']:
            key = scene['outlineId']
            actions = scene['actions']
            self.assertEqual(actions[0]['type'], 'widget_setState')
            self.assertEqual(actions[0]['state'], {'demo': True, 'pause': True, 'level': 1})
            retained = [item['text'] for item in actions if item['type'] == 'speech'
                        and (scene['id'], item['id']) not in excluded]
            self.assertEqual(len(retained), 6)
            self.assertGreaterEqual(sum(map(len, retained)), 90)
            self.assertEqual(len(set(retained)), len(retained))
            self.assertIn((scene['id'], f'{key}-17'), excluded)
            self.assertNotIn('你看清图里的意思，再把任务完成了。', retained)


if __name__ == '__main__':
    unittest.main()
