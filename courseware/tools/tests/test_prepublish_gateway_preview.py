import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

from courseware.tools import prepublish_gateway_preview


class PreviewOptionsTests(unittest.TestCase):
    def test_normal_preview_uses_the_published_game_snapshot_identity_without_observation(self):
        classroom_id = 'tbpub_' + 'a' * 24
        html = '<!doctype html><p>一起来玩</p>'
        classroom = {'stage': {'id': classroom_id}, 'scenes': [
            {'id': 'game', 'type': 'interactive', 'order': 2,
             'content': {'type': 'interactive', 'html': html}},
            {'id': 'teach', 'type': 'slide', 'order': 1, 'content': {'type': 'slide'}},
        ]}
        release = {'contentKey': 'b' * 64, 'classroomId': classroom_id, 'sha256': 'c' * 64,
                   'classroom': classroom, 'media': []}
        plan = {'ok': True, 'applied': False, 'status': 'plan', 'contentKey': release['contentKey'],
                'classroomId': classroom_id, 'releaseSha256': release['sha256']}
        with tempfile.TemporaryDirectory() as folder:
            package = Path(folder)
            (package / 'identity.json').write_text('{"manifest": true}', encoding='utf-8')
            with (
                patch.object(sys, 'path', [str(prepublish_gateway_preview.BACKEND), *sys.path]),
                patch('services.courseware_publish_service.CoursewarePublishService') as service,
            ):
                service.return_value.check.return_value = {
                    'ok': True, 'prepared': {'release': release, 'frozen': {'media': []}},
                }
                projection = prepublish_gateway_preview.prepare_projection(package, plan)

        definition = {'sceneId': 'game', 'sceneIndex': 1,
                      'contentSha256': hashlib.sha256(html.encode('utf-8')).hexdigest()}
        self.assertNotIn('observationActivity', projection)
        self.assertEqual(projection['activityPlayback']['descriptors'], [definition])
        receipt = projection['activityPlayback']['receipt']
        self.assertEqual(receipt['releaseSha256'], release['sha256'])
        self.assertEqual(receipt['activities'], [{**definition, 'revision': 0,
                                                  'state': None, 'mutationId': None}])

    def test_teaching_only_preview_and_existing_game_preview(self):
        with tempfile.TemporaryDirectory() as folder:
            workspace = Path(folder)
            plan = workspace / 'plan.json'
            plan.write_text('{}', encoding='utf-8')
            base = ['--package', folder, '--plan', str(plan)]
            with (
                patch.dict('os.environ', {'MIRA_TASK_TMPDIR': folder}),
                patch.object(prepublish_gateway_preview, 'prepare_projection', return_value={}),
                patch.object(subprocess, 'run', return_value=subprocess.CompletedProcess([], 0)) as run,
            ):
                self.assertEqual(prepublish_gateway_preview.main(base + ['--teaching-scene', 'worked-example']), 0)
                options = json.loads(run.call_args.kwargs['input'])['options']
                self.assertEqual(options['teachingScenes'], ['worked-example'])
                self.assertEqual(options['sceneIds'], [])

                self.assertEqual(prepublish_gateway_preview.main(base + ['--scene', 'interactive-example']), 0)
                options = json.loads(run.call_args.kwargs['input'])['options']
                self.assertEqual(options['sceneIds'], ['interactive-example'])
                self.assertNotIn('teachingScenes', options)
                self.assertNotIn('studentMinimum', options)

                self.assertEqual(prepublish_gateway_preview.main(
                    base + ['--scene', 'interactive-example', '--student-minimum']), 0)
                options = json.loads(run.call_args.kwargs['input'])['options']
                self.assertTrue(options['studentMinimum'])
