"""Offline regressions for the target edition and its actual reused pictures."""
import hashlib
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest

from PIL import Image, ImageChops

from courseware.tools import build, check, game_audio
from courseware.tools.prevoice_native_preview import authored_demo_sequence


SOURCE = Path(__file__).resolve().parents[1]
ROOT = SOURCE.parents[2]
OFFICIAL = ROOT / 'output/courseware-lessons/pep-54-chinese-g1-upper-little-boat/official'


class TargetAdaptationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.work = Path(cls.tmp.name)
        cls.lesson = json.loads((SOURCE / 'lesson.json').read_text())
        cls.notes = json.loads((SOURCE / 'official-notes.json').read_text())
        cls.draft = build.prepare(SOURCE, cls.work, stage_id='pep-54-chinese-g1-upper-little-boat', now_ms=1)

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def test_target_identity_and_both_official_hours_are_exact(self):
        binding = self.notes['binding']
        self.assertEqual(binding['nodeId'], 'd79ef39e-552f-4bbb-aa60-2eec306eebe7')
        self.assertEqual(binding['editionId'], 'pep-54-chinese-g1-upper-2022-standard')
        self.assertEqual(self.notes['officialTextbook']['printedPages'], [84, 85])
        manifest = json.loads((OFFICIAL / 'indexed-source-acquisition.json').read_text())
        self.assertEqual(manifest['activityId'], 'e8a5d0c4-f36b-2d93-e59c-f07481db2bb4')
        self.assertEqual(len(manifest['pages']), 72)
        self.assertEqual({p['hour'] for p in manifest['pages']}, {1, 2})
        for page in manifest['pages']:
            self.assertEqual(page['status'], 200)
            self.assertEqual(hashlib.sha256((ROOT / page['path']).read_bytes()).hexdigest(), page['sha256'])

    def test_each_real_first_demo_waits_then_uses_authored_clean_handoff(self):
        games = [s for s in self.draft['body']['scenes'] if s['type'] == 'interactive']
        self.assertEqual(len(games), 2)
        for scene in games:
            sequence = authored_demo_sequence(scene)
            self.assertIsInstance(sequence, dict)
            release = [a for a in scene['actions'] if a.get('waitForDemoResult')]
            self.assertEqual(len(release), 1)
            self.assertEqual(release[0]['state'], {'pause': False})
            handoff = [a for a in scene['actions'] if a.get('state', {}).get('demo') is False]
            self.assertEqual([a['state'] for a in handoff], [{'demo': False, 'level': 1, 'pause': False}])

    def test_all_game_cues_are_local_and_excluded_from_ordinary_narration(self):
        body = self.draft['body']
        refs = game_audio.cue_speech_references(body)
        self.assertEqual(len(refs), 14)
        self.assertTrue(all(r['sourceSceneId'] == r['targetSceneId'] for r in refs))
        self.assertEqual(len(game_audio.game_only_speech_ids(body)), 14)
        self.assertEqual(game_audio.authoring_warnings(body), [])

    def test_empty_box_picture_is_not_described_as_holding_the_windmill(self):
        scene = next(s for s in self.lesson['scenes'] if s['key'] == 'p04')
        spoken = ''.join(b.get('say', '') for b in scene['script'])
        self.assertNotIn('风车在盒子里', spoken)
        self.assertIn('里面空空的', spoken)
        records = json.loads((SOURCE / 'asset-sources.json').read_text())['assets']
        record = next(r for r in records if r['key'] == 'room-pinwheel')
        picture = SOURCE / record['file']
        self.assertEqual(hashlib.sha256(picture.read_bytes()).hexdigest(), record['sha256'])

    def test_target_characters_have_the_large_word_elements(self):
        for key in ['p02', 'p03', 'p04']:
            scene = next(s for s in self.draft['body']['scenes'] if s['outlineId'] == key)
            word = next(e for e in scene['content']['canvas']['elements'] if e['id'] == 'text_word')
            self.assertIn('font-size:100px', word['content'])
        self.assertEqual(next(s for s in self.lesson['scenes'] if s['key'] == 'p02')['data']['word'], '船 弯 两')

    def test_stroke_margin_crops_preserve_every_nonbackground_pixel(self):
        path = SOURCE / 'art-source/render_adaptation.py'
        spec = importlib.util.spec_from_file_location('boat_target_renderer', path)
        renderer = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(renderer)
        for name in ['moon', 'child', 'head', 'inside', 'see']:
            image = Image.open(SOURCE / f'assets/code/strokes-{name}.png').convert('RGB')
            cropped, box, active = renderer.active_crop(image)
            self.assertLessEqual(box[0], active[0])
            self.assertLessEqual(box[1], active[1])
            self.assertGreaterEqual(box[2], active[2])
            self.assertGreaterEqual(box[3], active[3])
            self.assertIsNone(ImageChops.difference(cropped, image.crop(box)).getbbox())

    def test_independent_questions_require_retrieval_instead_of_leaking_the_rule(self):
        quiz = next(s for s in self.lesson['scenes'] if s['type'] == 'quiz')
        shape = next(q for q in quiz['questions'] if q['id'] == 'boat-shape-new')
        self.assertNotIn('两头', shape['question'])
        self.assertNotIn('弯', shape['question'])
        radical = next(q for q in quiz['questions'] if q['id'] == 'boat-radical-new')
        self.assertNotIn('里面', radical['question'])
        self.assertNotIn('外面', radical['question'])
        counts = {}
        for q in quiz['questions']:
            self.assertEqual(len(q['answer']), 1)
            counts[q['answer'][0]] = counts.get(q['answer'][0], 0) + 1
        self.assertLessEqual(max(counts.values()), len(quiz['questions']) // 2)

    def test_ordinary_completion_claims_are_not_replayed_as_game_storage(self):
        excluded = game_audio.game_only_speech_ids(self.draft['body'])
        spoken = [a['text'] for s in self.draft['body']['scenes'] for a in s['actions']
                  if a['type'] == 'speech' and (s['id'], a['id']) not in excluded]
        self.assertNotIn('你先沿边看，再找两头。两个线索都抓住了！', spoken)
        self.assertNotIn('你听清了特征，也找对了收东西的朋友。', spoken)
        self.assertTrue(any('多一个只' in text for text in spoken))


if __name__ == '__main__':
    unittest.main()
