import hashlib
import json
from pathlib import Path
import shutil
import tempfile
import unittest

from courseware.tools import build, prevoice_native_preview as preview


class NativeWidgetProjectionTests(unittest.TestCase):
    def test_custom_widget_stays_bound_and_does_not_claim_classic_approval(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary).resolve()
            source = root / 'courseware/lessons/fixture'
            source.parent.mkdir(parents=True)
            shutil.copytree(Path(__file__).parent / 'fixtures/build_lesson', source)
            (source / 'official-notes.json').write_text('{}')
            lesson = json.loads((source / 'lesson.json').read_text())
            scene = next(s for s in lesson['scenes'] if s['type'] == 'interactive')
            scene['script'] = [{'setState': {'demo': True, 'level': 1, 'pause': True}},
                               {'setState': {'demo': True, 'level': 1, 'pause': False}}]
            (source / 'lesson.json').write_text(json.dumps(lesson))
            (source / 'pages/play.js').write_text('K.game({levels:3}); K.ready({title:"Test"});')
            work = root / 'output/courseware-lessons/fixture/work'
            workspace = root / 'disposable'
            workspace.mkdir()
            build.prepare(source, work, stage_id='widget', now_ms=123)
            digest = lambda p: hashlib.sha256(p.read_bytes()).hexdigest()
            payload, snapshot = preview.prepare_source_projection(
                source, work, digest(work / 'draft.json'), digest(source / 'official-notes.json'),
                ['scene-play'], workspace, root=root, native_widget=True)
            self.assertTrue(preview.unchanged(snapshot))
            self.assertEqual(payload['release']['studentActivityControls']['scenes'], [])
            self.assertTrue(payload['cases'][0]['nativeWidget'])
            public = next(s for s in payload['classroom']['scenes'] if s['id'] == 'scene-play')
            original = next(s for s in payload['release']['classroom']['scenes'] if s['id'] == 'scene-play')
            self.assertIn('mira-private-widget', public['content']['html'])
            self.assertNotIn('mira-private-widget', original['content']['html'])


if __name__ == '__main__':
    unittest.main()
