"""Check approved source entrypoints, audible step bindings, and counted geometry."""
import json
from pathlib import Path
import re
import unittest

SOURCE = Path(__file__).resolve().parents[1]


class SayAndDoTest(unittest.TestCase):
    def test_games_match_approved_knowledge_and_record_each_step(self):
        catalog = json.loads((SOURCE.parents[1] / 'kit/game_templates/catalog.json').read_text())
        templates = {row['id']: row for row in catalog['templates']}
        lesson = json.loads((SOURCE / 'lesson.json').read_text())
        brief = json.loads((SOURCE / 'brief.json').read_text())
        for game, scene in zip(brief['games'], [s for s in lesson['scenes'] if s['type']=='interactive'], strict=True):
            template = templates[game['templateId']]
            spec = next(v for v in template['versions'] if v['version']==game['version'])
            self.assertEqual(spec['status'],'可用')
            self.assertIn(game['knowledgeRule'], template['knowledgeRules'])
            source = (SOURCE / 'pages' / f"{scene['page']}.js").read_text()
            self.assertRegex(source, re.escape(spec['entryPoint']) + r'\((?:stockConfig|config)\)')
            config = json.loads(re.search(r'const config = (\{.*?\});',source,re.S)[1])
            self.assertEqual(len(config['levels']),3)
            for level,cue in zip(config['levels'], config['cues'], strict=True):
                if 'orders' in level:
                    self.assertEqual(len(cue['steps']),2*len(level['orders']))
                    for good,drop in level['orders']:
                        self.assertIn(good,dict(level['pickup']))
                        self.assertIn(drop,dict(level['drop']))
                else:
                    self.assertEqual(len(cue['steps']),len(level['rounds']))
                    for turn in level['rounds']:
                        self.assertEqual(turn['cards'].count(turn['target']),1)
                for cue_id in cue['steps']:
                    index = int(scene['gameAudio'][cue_id].rsplit('-',1)[-1])
                    self.assertIn('say', scene['script'][index-1])

    def test_picture_quiz_visual_sources_exist(self):
        lesson = json.loads((SOURCE / 'lesson.json').read_text())
        quiz = next(s for s in lesson['scenes'] if s['type']=='quiz')
        self.assertEqual([x['answer'][0] for x in quiz['questions']], ['B','C','A','B'])
        for q in quiz['questions']:
            for visual in [q['visual'],*(o['visual'] for o in q['options'].values())]:
                self.assertTrue((SOURCE / lesson['images'][visual['image']]['file']).is_file())

if __name__=='__main__':
    unittest.main()
