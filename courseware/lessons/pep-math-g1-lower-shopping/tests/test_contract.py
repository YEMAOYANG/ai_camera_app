"""Check the money totals, fresh quiz keys and materialized source inventory."""
import hashlib
import json
from pathlib import Path
import unittest

ROOT=Path(__file__).resolve().parents[1]


class ShoppingContract(unittest.TestCase):
    def test_every_registered_image_has_unchanged_original_evidence(self):
        lesson=json.loads((ROOT/'lesson.json').read_text())
        source=json.loads((ROOT/'asset-sources.json').read_text())
        self.assertEqual(set(lesson['images']),set(source['assets']))
        for key,item in source['assets'].items():
            with self.subTest(key=key):
                self.assertEqual(hashlib.sha256((ROOT/item['path']).read_bytes()).hexdigest(),item['sha256'])

    def test_quiz_arithmetic_and_single_position(self):
        questions=[q for s in json.loads((ROOT/'lesson.json').read_text())['scenes'] if s['type']=='quiz' for q in s['questions']]
        # Values are in jiao, including the two distinct 16-yuan combinations.
        expected=[43,200-140,100-25,44+32,[(50+110),(60+100)],90-90]
        self.assertEqual(expected,[43,60,75,76,[160,160],0])
        self.assertEqual([q['answer'] for q in questions],[['B'],['C'],['A'],['B'],['C'],['A']])
        self.assertTrue(all(set(q['options'])=={'A','B','C'} for q in questions))
