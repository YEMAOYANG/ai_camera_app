"""Run the exact, read-only publication plan through a private stock gateway."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
from urllib.parse import urlsplit


ROOT = Path(__file__).resolve().parents[2]
BACKEND = ROOT / 'backend'
DATABASE_HOSTS = {None, 'localhost', '127.0.0.1', '::1'}
PREVIEW_LEARNING_SESSION = 'prepublish-preview-learning'


def preceding_teaching_wav_ms(package, projection, selection, *, check_selected=False):
    from courseware.tools.voice import VoiceError, _validate_wav

    scenes = projection['classroom']['scenes']
    scene = next((scene for scene in scenes if scene['id'] == selection['sceneId']), None)
    clips = [action for action in (scene or {}).get('actions', []) if action['type'] == 'speech']
    index = next((i for i, action in enumerate(clips) if action['id'] == selection['speechId']), None)
    if index is None:
        raise ValueError('Teaching onset speech is missing from the checked slide')
    media = {entry['path']: entry for entry in projection['release']['media']}
    durations = []
    for clip in clips[:index + int(check_selected)]:
        url = clip['audioUrl']
        entry = media[url]
        name = projection['paths'][url]
        if (entry['mimeType'] != 'audio/wav' or not re.fullmatch(r'[a-zA-Z0-9_.-]+', name)
                or name in ('.', '..')):
            raise ValueError('Earlier teaching speech is missing its checked WAV')
        data = (package / 'media' / name).read_bytes()
        if len(data) != entry['byteSize'] or hashlib.sha256(data).hexdigest() != entry['sha256']:
            raise ValueError('Earlier teaching WAV differs from the checked release')
        try:
            durations.append(_validate_wav(data))
        except VoiceError as exc:
            raise ValueError('Earlier teaching WAV has no verifiable PCM duration') from exc
    return durations[:index]


def initial_activity_fixture(release, definitions):
    from services import textbook_activity_state

    receipt, changed = textbook_activity_state.exchange(
        {}, session_id=PREVIEW_LEARNING_SESSION, release=release, definitions=definitions)
    if changed:
        raise ValueError('Activity bootstrap unexpectedly requested a state write')
    return {'descriptors': definitions, 'receipt': receipt}


def observation_activity_fixture(prepared, scene_ids):
    from services import textbook_activity_state

    release = prepared['release']
    content = prepared['content_json']
    cards = content.get('observationCards', {})
    if (prepared['manifest']['subject'] != 'science' or content.get('observationClassroomId') != release['classroomId']
            or any(scene_id not in cards for scene_id in scene_ids)):
        raise ValueError('Observation preview requires reviewed science cards on the selected scenes')
    selected = set(scene_ids)
    definitions = [definition for definition in textbook_activity_state.descriptors(release)
                   if definition['sceneId'] in selected]
    if (len(definitions) != len(selected) or any(
            cards[item['sceneId']]['contentSha256'] != item['contentSha256'] for item in definitions)):
        raise ValueError('Observation card and activity state descriptors differ')
    return initial_activity_fixture(release, definitions)


def prepare_projection(package, plan, observation_scenes=(), *, offline_manifest=None):
    sys.path.insert(0, str(BACKEND))
    from content.textbook_classroom import classroom_roster
    from content.textbook_release import public_classroom
    from services.courseware_publish_service import CoursewarePublishService
    from services.textbook_activity_state import descriptors

    identity = json.loads((package / 'identity.json').read_text(encoding='utf-8'))
    repository = None
    if offline_manifest is None and not identity.get('manifest'):
        from core.config import AppConfig
        from core.database import Database
        from repositories.textbook_repository import TextbookRepository

        database_url = AppConfig.from_env().DATABASE_URL
        if urlsplit(database_url).hostname not in DATABASE_HOSTS:
            raise ValueError('The preview can only read the local textbook database')
        repository = TextbookRepository(Database(database_url))
    service = CoursewarePublishService(repository, classroom_directory=package.parent, manifest=offline_manifest)
    report = service.check(package)
    if not report['ok']:
        raise ValueError('G0–G8 check failed: ' + ', '.join(report['errors']))
    prepared = report['prepared']
    release = prepared['release']
    expected = {'ok': True, 'applied': False, 'status': 'plan',
                'contentKey': release['contentKey'], 'classroomId': release['classroomId'],
                'releaseSha256': release['sha256']}
    if any(plan.get(key) != value for key, value in expected.items()):
        raise ValueError('The read-only plan does not identify this exact checked release')
    sources = {entry['relative']: entry['sourceName'] for entry in prepared['frozen']['media']}
    classroom = public_classroom(release)
    agent_ids, agents = classroom_roster(prepared['frozen'], release)
    classroom['stage'].update(agentIds=agent_ids, generatedAgentConfigs=agents)
    projection = {'release': release, 'classroom': classroom,
                  'activityPlayback': initial_activity_fixture(release, descriptors(release)),
                  'paths': {entry['path']: sources[entry['path'].split('/', 4)[-1]]
                            for entry in release['media']}}
    if observation_scenes:
        projection['observationActivity'] = observation_activity_fixture(prepared, observation_scenes)
    return projection


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--package', type=Path, required=True)
    parser.add_argument('--plan', type=Path, required=True, help='publish_courseware.py dry-run JSON')
    parser.add_argument('--manifest', type=Path, help='offline registered edition manifest, read only')
    parser.add_argument('--manifest-sha256', help='expected SHA-256 of canonical manifest JSON')
    parser.add_argument('--scene', action='append', default=[], help='interactive scene ID, repeatable')
    parser.add_argument('--teaching-scene', action='append', default=[], metavar='SCENE',
                        help='observe the whole recorded lecture and visible pictures on an ordinary slide')
    parser.add_argument('--teaching-roi', metavar='SCENE=SPEECH:CHECK',
                        help='retain original outer frames around one trusted teaching clip onset')
    parser.add_argument('--voiced-critical-roi', metavar='SCENE=SPEECH:CHECK',
                        action='append', default=[],
                        help='measure a declared slide ROI at its original recorded onset; repeat for the same scene and speech')
    parser.add_argument('--observation-scene', action='append', default=[], metavar='SCENE',
                        help='allow read-only empty activity state for a selected, reviewed science card')
    parser.add_argument('--tap', action='append', default=[], metavar='SCENE=CONTROL',
                        help='send one trusted touch to a visible game button by its accessible label')
    parser.add_argument('--quiz', action='store_true',
                        help='play and submit every picture quiz scene in memory, in lesson order')
    parser.add_argument('--viewport', default='640x360')
    parser.add_argument('--student-minimum', action='store_true',
                        help='rehearse selected games in a private Student Web-equivalent nested 640×360 layout')
    parser.add_argument('--critical-slide-only', metavar='SCENE',
                        help='at Student Web minimum, run only a declared critical slide ROI check')
    parser.add_argument('--native-widget', action='store_true',
                        help='measure a self-contained Phaser/K.game page using its own visible controls')
    parser.add_argument('--runtime-port', type=int, choices=(3100, 3116), default=3100,
                        help='live or isolated native loopback player')
    args = parser.parse_args(argv)
    if (args.manifest is None) != (args.manifest_sha256 is None):
        parser.error('--manifest and --manifest-sha256 must be supplied together')
    if args.manifest is not None and (args.runtime_port != 3116 or not args.student_minimum):
        parser.error('Offline manifest rehearsal requires --student-minimum and isolated runtime port 3116')
    match = re.fullmatch(r'([1-9]\d{1,3})x([1-9]\d{1,3})', args.viewport)
    if not match or not (args.scene or args.teaching_scene or args.quiz or args.critical_slide_only or args.student_minimum):
        parser.error('provide a WIDTHxHEIGHT viewport and select games, teaching scenes and/or the quiz')
    if len(set(args.scene + args.teaching_scene)) != len(args.scene + args.teaching_scene):
        parser.error('select each scene once')
    teaching_roi = None
    if args.teaching_roi:
        selected = re.fullmatch(r'([\w-]+)=([\w-]+):([\w-]+)', args.teaching_roi)
        if (not selected or not args.student_minimum or args.teaching_scene != [selected[1]]
                or args.scene or args.quiz or args.critical_slide_only):
            parser.error('--teaching-roi requires one standalone --teaching-scene and --student-minimum')
        teaching_roi = dict(zip(('sceneId', 'speechId', 'checkId'), selected.groups()))
    voiced_critical_rois = []
    for value in args.voiced_critical_roi:
        selected = re.fullmatch(r'([\w-]+)=([\w-]+):([\w-]+)', value)
        if (not selected or not args.student_minimum or not args.scene or selected[1] not in args.teaching_scene
                or args.teaching_roi or args.critical_slide_only):
            parser.error('--voiced-critical-roi requires a selected teaching scene and game in a full Student Web minimum preview')
        voiced_critical_rois.append(dict(zip(('sceneId', 'speechId', 'checkId'), selected.groups())))
    scene_speeches = {}
    check_ids = set()
    speech_scenes = {}
    for row in voiced_critical_rois:
        scene, speech, check = row['sceneId'], row['speechId'], row['checkId']
        if (check in check_ids or scene_speeches.setdefault(scene, speech) != speech
                or speech_scenes.setdefault(speech, scene) != scene):
            parser.error('each voiced ROI must be unique, with one original speech per scene')
        check_ids.add(check)
    if args.critical_slide_only and (not args.student_minimum or args.scene or args.teaching_scene or args.quiz
            or args.tap or args.observation_scene or args.native_widget):
        parser.error('--critical-slide-only requires --student-minimum and a standalone slide diagnostic')
    if args.student_minimum and args.viewport != '640x360':
        parser.error('--student-minimum requires 640x360')
    if (len(set(args.observation_scene)) != len(args.observation_scene)
            or not set(args.observation_scene) <= set(args.scene)):
        parser.error('each observation scene must be selected once with --scene')
    taps = {}
    for value in args.tap:
        scene, separator, label = value.partition('=')
        if not separator or scene not in args.scene or not label.strip() or scene in taps:
            parser.error('each tap needs a selected scene and one control label')
        taps[scene] = label
    try:
        workspace = Path(os.environ['MIRA_TASK_TMPDIR']).resolve(strict=True)
        if not workspace.is_dir() or workspace.stat().st_mode & 0o077:
            raise ValueError('Run in a private tools/task_tmp.py workspace')
        package = args.package.resolve(strict=True)
        plan = json.loads(args.plan.read_text(encoding='utf-8'))
        if args.manifest is None:
            projection = prepare_projection(package, plan, args.observation_scene)
        else:
            from courseware.tools.prepublish_offline_projection import run_projection

            projection = run_projection(workspace, package, plan, args.manifest, args.manifest_sha256,
                                        args.observation_scene)
        script = Path(__file__).with_suffix('.mjs')
        options = {'sceneIds': args.scene, 'quiz': args.quiz, 'viewport': list(map(int, match.groups())),
                   'taps': taps, 'runtimePort': args.runtime_port, 'observationScenes': args.observation_scene}
        if args.manifest is not None:
            options['offlineProjection'] = True
        if args.teaching_scene:
            options['teachingScenes'] = args.teaching_scene
        if teaching_roi is not None:
            options['teachingRoi'] = teaching_roi
            options['precedingTeachingWavMs'] = preceding_teaching_wav_ms(package, projection, teaching_roi)
        if voiced_critical_rois:
            preceding_by_scene = {
                scene: preceding_teaching_wav_ms(
                    package, projection, {'sceneId': scene, 'speechId': speech},
                    check_selected=True)
                for scene, speech in scene_speeches.items()
            }
            options['voicedCriticalRois'] = [
                {**row, 'precedingWavMs': preceding_by_scene[row['sceneId']]}
                for row in voiced_critical_rois
            ]
        if args.critical_slide_only:
            options['criticalSlideOnly'] = args.critical_slide_only
        if args.student_minimum:
            options['studentMinimum'] = True
        if args.native_widget:
            options['nativeWidget'] = True
        payload = json.dumps({'options': options, **projection}, ensure_ascii=False)
        command = ['node', str(script), str(package)]
        brief_path = package / 'brief.json'
        brief = json.loads(brief_path.read_bytes()) if brief_path.is_file() else {}
        has_text_checks = any(isinstance(row, dict) and row.get('targetType') == 'text'
                              for row in brief.get('criticalVisualChecks', []) or [])
        if not has_text_checks:
            return subprocess.run(command, input=payload, text=True, cwd=ROOT, check=False).returncode
        process = subprocess.run(command, input=payload, text=True,
                                 cwd=ROOT, stdout=subprocess.PIPE, check=False)
        if process.returncode == 0:
            report = json.loads(process.stdout)
            slides = [row for row in report.get('evidence', []) if row.get('type') == 'slide-critical-visual']
            if slides:
                from courseware.tools.passive_text_contribution import verify_passive_text_observation
                for observation in slides:
                    verify_passive_text_observation(observation, projection['classroom']['scenes'], brief,
                                                    os.environ.get('MIRA_TASK_TMPDIR', ''))
        sys.stdout.write(process.stdout)
        return process.returncode
    except (OSError, ValueError, KeyError) as error:
        parser.exit(2, f'Gateway trial could not start: {error}\n')


if __name__ == '__main__':
    raise SystemExit(main())
