"""Run the exact, read-only publication plan through a private stock gateway."""

import argparse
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


def prepare_projection(package, plan, observation_scenes=()):
    sys.path.insert(0, str(BACKEND))
    from content.textbook_release import public_classroom
    from core.config import AppConfig
    from core.database import Database
    from repositories.textbook_repository import TextbookRepository
    from services.courseware_publish_service import CoursewarePublishService
    from services.textbook_activity_state import descriptors

    identity = json.loads((package / 'identity.json').read_text(encoding='utf-8'))
    repository = None
    if not identity.get('manifest'):
        database_url = AppConfig.from_env().DATABASE_URL
        if urlsplit(database_url).hostname not in DATABASE_HOSTS:
            raise ValueError('The preview can only read the local textbook database')
        repository = TextbookRepository(Database(database_url))
    service = CoursewarePublishService(repository, classroom_directory=package.parent)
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
    projection = {'release': release, 'classroom': public_classroom(release),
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
    parser.add_argument('--scene', action='append', default=[], help='interactive scene ID, repeatable')
    parser.add_argument('--teaching-scene', action='append', default=[], metavar='SCENE',
                        help='observe the whole recorded lecture and visible pictures on an ordinary slide')
    parser.add_argument('--observation-scene', action='append', default=[], metavar='SCENE',
                        help='allow read-only empty activity state for a selected, reviewed science card')
    parser.add_argument('--tap', action='append', default=[], metavar='SCENE=CONTROL',
                        help='send one trusted touch to a visible game button by its accessible label')
    parser.add_argument('--quiz', action='store_true',
                        help='play and submit every picture quiz scene in memory, in lesson order')
    parser.add_argument('--viewport', default='640x360')
    parser.add_argument('--student-minimum', action='store_true',
                        help='rehearse selected games in a private Student Web-equivalent nested 640×360 layout')
    parser.add_argument('--native-widget', action='store_true',
                        help='measure a self-contained Phaser/K.game page using its own visible controls')
    parser.add_argument('--runtime-port', type=int, choices=(3100, 3116), default=3100,
                        help='live or isolated native loopback player')
    args = parser.parse_args(argv)
    match = re.fullmatch(r'([1-9]\d{1,3})x([1-9]\d{1,3})', args.viewport)
    if not match or not (args.scene or args.teaching_scene or args.quiz):
        parser.error('provide a WIDTHxHEIGHT viewport and select games, teaching scenes and/or the quiz')
    if len(set(args.scene + args.teaching_scene)) != len(args.scene + args.teaching_scene):
        parser.error('select each scene once')
    if args.student_minimum and (args.viewport != '640x360' or not args.scene):
        parser.error('--student-minimum requires 640x360 and at least one --scene')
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
        projection = prepare_projection(package, plan, args.observation_scene)
        script = Path(__file__).with_suffix('.mjs')
        options = {'sceneIds': args.scene, 'quiz': args.quiz, 'viewport': list(map(int, match.groups())),
                   'taps': taps, 'runtimePort': args.runtime_port, 'observationScenes': args.observation_scene}
        if args.teaching_scene:
            options['teachingScenes'] = args.teaching_scene
        if args.student_minimum:
            options['studentMinimum'] = True
        if args.native_widget:
            options['nativeWidget'] = True
        payload = json.dumps({'options': options, **projection}, ensure_ascii=False)
        return subprocess.run(['node', str(script), str(package)], input=payload, text=True,
                              cwd=ROOT, check=False).returncode
    except (OSError, ValueError, KeyError) as error:
        parser.exit(2, f'Gateway trial could not start: {error}\n')


if __name__ == '__main__':
    raise SystemExit(main())
