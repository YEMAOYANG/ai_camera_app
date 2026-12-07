import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch
import wave

from courseware.tools import prepublish_gateway_preview


class PreviewOptionsTests(unittest.TestCase):
    def test_combined_voiced_roi_checks_registered_target_wav_before_browser(self):
        with tempfile.TemporaryDirectory() as folder:
            package = Path(folder)
            (package / 'media').mkdir()
            plan = package / 'plan.json'
            plan.write_text('{}', encoding='utf-8')
            clip = package / 'media' / 'marked.wav'
            with wave.open(str(clip), 'wb') as stream:
                stream.setparams((1, 2, 16000, 0, 'NONE', 'not compressed'))
                stream.writeframes(b'\0\0' * 16000)
            raw = clip.read_bytes()
            projection = {
                'classroom': {'scenes': [{'id': 'slide', 'actions': [
                    {'id': 'cue', 'type': 'speech', 'audioUrl': '/marked.wav'},
                ]}]},
                'release': {'media': [{'path': '/marked.wav', 'mimeType': 'audio/wav',
                                       'byteSize': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()}]},
                'paths': {'/marked.wav': clip.name},
            }
            base = ['--package', folder, '--plan', str(plan), '--student-minimum',
                    '--scene', 'game', '--teaching-scene', 'slide']
            mapper = ['--voiced-critical-roi', 'slide=cue:right-check']
            second = ['--voiced-critical-roi', 'slide=cue:right-check-2']
            with (
                patch.dict('os.environ', {'MIRA_TASK_TMPDIR': folder}),
                patch.object(prepublish_gateway_preview, 'prepare_projection', return_value=projection),
                patch.object(subprocess, 'run', return_value=subprocess.CompletedProcess([], 0)) as run,
            ):
                self.assertEqual(prepublish_gateway_preview.main(base + mapper), 0)
                self.assertEqual(json.loads(run.call_args.kwargs['input'])['options']['voicedCriticalRois'], [
                    {'sceneId': 'slide', 'speechId': 'cue', 'checkId': 'right-check', 'precedingWavMs': []},
                ])
                self.assertEqual(prepublish_gateway_preview.main(base + mapper + second), 0)
                self.assertEqual(json.loads(run.call_args.kwargs['input'])['options']['voicedCriticalRois'], [
                    {'sceneId': 'slide', 'speechId': 'cue', 'checkId': 'right-check', 'precedingWavMs': []},
                    {'sceneId': 'slide', 'speechId': 'cue', 'checkId': 'right-check-2', 'precedingWavMs': []},
                ])
                run.reset_mock()
                with self.assertRaises(SystemExit):
                    prepublish_gateway_preview.main(base + mapper + mapper)
                with self.assertRaises(SystemExit):
                    prepublish_gateway_preview.main(base + mapper + ['--voiced-critical-roi', 'slide=other:right-check-2'])
                clip.write_bytes(raw[:-1] + b'\1')
                with self.assertRaises(SystemExit):
                    prepublish_gateway_preview.main(base + mapper)
                run.assert_not_called()

    def test_normal_preview_uses_the_published_game_snapshot_identity_without_observation(self):
        classroom_id = 'tbpub_' + 'a' * 24
        html = '<!doctype html><p>一起来玩</p>'
        classroom = {'stage': {'id': classroom_id, 'agentIds': ['gen-teacher', 'default-2'],
                               'generatedAgentConfigs': [{'id': 'gen-teacher', 'role': 'teacher',
                                                          'avatar': '/avatars/teacher-1.png'}]}, 'scenes': [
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
                    'ok': True, 'prepared': {'release': release, 'frozen': {'media': [], 'subject': 'math'}},
                }
                projection = prepublish_gateway_preview.prepare_projection(package, plan)

        definition = {'sceneId': 'game', 'sceneIndex': 1,
                      'contentSha256': hashlib.sha256(html.encode('utf-8')).hexdigest()}
        self.assertNotIn('observationActivity', projection)
        stage = projection['classroom']['stage']
        self.assertEqual(stage['agentIds'], ['mira-textbook-math', 'default-2'])
        self.assertEqual(stage['generatedAgentConfigs'][0]['avatar'], '/avatars/teacher.png')
        self.assertEqual(stage['generatedAgentConfigs'][0]['role'], 'teacher')
        self.assertEqual(projection['release']['sha256'], plan['releaseSha256'])
        self.assertEqual(release['classroom']['stage']['generatedAgentConfigs'][0]['avatar'], '/avatars/teacher-1.png')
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

    def test_student_minimum_can_auto_select_guided_activity(self):
        with tempfile.TemporaryDirectory() as folder:
            plan = Path(folder) / 'plan.json'
            plan.write_text('{}', encoding='utf-8')
            with (
                patch.dict('os.environ', {'MIRA_TASK_TMPDIR': folder}),
                patch.object(prepublish_gateway_preview, 'prepare_projection', return_value={}),
                patch.object(subprocess, 'run', return_value=subprocess.CompletedProcess([], 0)) as run,
            ):
                result = prepublish_gateway_preview.main([
                    '--package', folder, '--plan', str(plan), '--student-minimum',
                ])
                self.assertEqual(result, 0)
                options = json.loads(run.call_args.kwargs['input'])['options']
                self.assertEqual(options['sceneIds'], [])
                self.assertEqual(options['viewport'], [640, 360])
                self.assertTrue(options['studentMinimum'])

    def test_registered_critical_slide_only_preserves_nested_student_profile(self):
        with tempfile.TemporaryDirectory() as folder:
            plan = Path(folder) / 'plan.json'
            plan.write_text('{}', encoding='utf-8')
            base = ['--package', folder, '--plan', str(plan), '--critical-slide-only', 'sample']
            with (
                patch.dict('os.environ', {'MIRA_TASK_TMPDIR': folder}),
                patch.object(prepublish_gateway_preview, 'prepare_projection', return_value={}),
                patch.object(subprocess, 'run', return_value=subprocess.CompletedProcess([], 0)) as run,
            ):
                self.assertEqual(prepublish_gateway_preview.main(base + ['--student-minimum']), 0)
                options = json.loads(run.call_args.kwargs['input'])['options']
                self.assertEqual(options['criticalSlideOnly'], 'sample')
                self.assertEqual(options['viewport'], [640, 360])
                self.assertEqual(options['sceneIds'], [])
                self.assertTrue(options['studentMinimum'])
                with self.assertRaises(SystemExit):
                    prepublish_gateway_preview.main(base + ['--student-minimum', '--scene', 'game'])

    def test_teaching_onset_roi_requires_one_nested_teaching_scene(self):
        with tempfile.TemporaryDirectory() as folder:
            plan = Path(folder) / 'plan.json'
            plan.write_text('{}', encoding='utf-8')
            media = Path(folder) / 'media'
            media.mkdir()
            clip = media / 'original.wav'
            with wave.open(str(clip), 'wb') as wav:
                wav.setparams((1, 2, 8000, 0, 'NONE', 'PCM'))
                wav.writeframes(bytes(16000))
            data = clip.read_bytes()
            projection = {
                'classroom': {'scenes': [{'id': 'sample', 'actions': [
                    {'id': 'example-1', 'type': 'speech', 'audioUrl': '/original.wav'},
                    {'id': 'example-2', 'type': 'speech'},
                ]}]},
                'release': {'media': [{'path': '/original.wav', 'mimeType': 'audio/wav',
                                       'byteSize': len(data), 'sha256': hashlib.sha256(data).hexdigest()}]},
                'paths': {'/original.wav': clip.name},
            }
            base = ['--package', folder, '--plan', str(plan), '--teaching-scene', 'sample']
            roi = ['--teaching-roi', 'sample=example-2:diagram']
            with (
                patch.dict('os.environ', {'MIRA_TASK_TMPDIR': folder}),
                patch.object(prepublish_gateway_preview, 'prepare_projection', return_value=projection),
                patch.object(subprocess, 'run', return_value=subprocess.CompletedProcess([], 0)) as run,
            ):
                with self.assertRaises(SystemExit):
                    prepublish_gateway_preview.main(base + roi)
                with self.assertRaises(SystemExit):
                    prepublish_gateway_preview.main(base + roi + ['--student-minimum', '--scene', 'game'])
                run.assert_not_called()
                self.assertEqual(prepublish_gateway_preview.main(base + roi + ['--student-minimum']), 0)
                options = json.loads(run.call_args.kwargs['input'])['options']
                self.assertEqual(options['teachingRoi'], {
                    'sceneId': 'sample', 'speechId': 'example-2', 'checkId': 'diagram',
                })
                self.assertEqual(options['precedingTeachingWavMs'], [1000])
                self.assertEqual(options['sceneIds'], [])
                clip.write_bytes(data[:-1] + bytes([1]))
                run.reset_mock()
                with self.assertRaises(SystemExit):
                    prepublish_gateway_preview.main(base + roi + ['--student-minimum'])
                run.assert_not_called()
