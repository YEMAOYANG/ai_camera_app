"""Read-only, silent source-image rehearsal through the stock Native player.

Run inside tools/task_tmp.py --keep to retain the private pictures for author
inspection. This command neither checks nor asserts formal publication gates.
"""
import argparse
from copy import deepcopy
import hashlib
import html
import json
import mimetypes
import os
from pathlib import Path
import re
import subprocess
import sys
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[2]
BACKEND = ROOT / 'backend'
SCHEMA = 'mira.courseware.prevoice-native-images.v1'
QUIZ_IMAGE_SCHEMA = 'mira.courseware.prevoice-native-quiz-images.v1'
ACTION_SCHEMA = 'mira.courseware.prevoice-native-actions.v1'
SEQUENCE_SCHEMA = 'mira.courseware.prevoice-native-demo-actions.v1'
INTERACTION_SCHEMA = 'mira.courseware.prevoice-native-interaction-plan.v1'
SHA = re.compile(r'[a-f0-9]{64}')
ID = re.compile(r'[A-Za-z0-9_-]{1,128}')


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False).encode()


def file_ref(path):
    if path.is_symlink() or not path.is_file():
        raise ValueError('Input must be a regular, unlinked file: ' + str(path))
    raw = path.read_bytes()
    return {'path': str(path), 'sha256': digest(raw), 'byteSize': len(raw)}


def source_snapshot(source, work):
    paths = [path for path in source.rglob('*') if path.is_file() or path.is_symlink()]
    paths += [work / 'draft.json', work / 'lines.json']
    paths += [path for path in (work / 'media').iterdir() if path.suffix.lower() in ('.png', '.jpg', '.jpeg', '.webp')]
    return [file_ref(path) for path in sorted(set(paths))]


def unchanged(snapshot):
    return all(file_ref(Path(row['path'])) == row for row in snapshot)


def _directory(value, parent):
    raw = Path(value).absolute()
    path = raw.resolve(strict=True)
    if raw != path or path == parent or not path.is_relative_to(parent) or not path.is_dir():
        raise ValueError('Input directory must stay inside ' + str(parent))
    return path


def _pinned(path, expected):
    row = file_ref(path)
    if not SHA.fullmatch(expected) or row['sha256'] != expected:
        raise ValueError('Frozen SHA mismatch: ' + str(path))
    return json.loads(path.read_bytes()), row


def validate_interaction_plan(plan, body, scene_ids, *, allow_aim=False):
    """A bounded public-input recipe, never a world-state or success prescription."""
    def require(value):
        if not value:
            raise ValueError('Invalid interaction plan: select current games, bounded inputs and captures')
    require(isinstance(plan, dict) and set(plan) == {'schemaVersion', 'scenes'}
            and plan['schemaVersion'] == INTERACTION_SCHEMA
            and isinstance(plan['scenes'], list) and 0 < len(plan['scenes']) <= 8)
    games = {s['id'] for s in body['scenes'] if s['type'] == 'interactive'}
    seen = set()
    for row in plan['scenes']:
        require(isinstance(row, dict) and {'sceneId', 'steps', 'captures'} <= set(row)
                and set(row) <= {'sceneId', 'steps', 'captures', 'handoffBaseline', 'afterErrorIdleMs'}
                and ('handoffBaseline' not in row or row['handoffBaseline'] == 'trusted-public-start'))
        sid = row['sceneId']
        require(isinstance(sid, str) and sid in games and sid in scene_ids and sid not in seen)
        seen.add(sid)
        require(isinstance(row['steps'], list) and len(row['steps']) <= 128)
        duration = 0
        for step in row['steps']:
            require(isinstance(step, dict) and (set(step) == {'input', 'holdMs', 'settleMs'}
                    or allow_aim and set(step) == {'input', 'holdMs', 'settleMs', 'aim'}
                    and step.get('input') == 'action' and step.get('aim') == 'magnetMarbles')
                    and step['input'] in ('left', 'right', 'up', 'down', 'action', 'next-level')
                    and type(step['holdMs']) is int and 1 <= step['holdMs'] <= 2000
                    and type(step['settleMs']) is int and 0 <= step['settleMs'] <= 10000)
            duration += step['holdMs'] + step['settleMs']
        require(duration <= 120000 and isinstance(row['captures'], list) and 0 < len(row['captures']) <= 5)
        phases, previous = set(), -1
        for capture in row['captures']:
            require(isinstance(capture, dict) and set(capture) == {'afterStep', 'phase'}
                    and type(capture['afterStep']) is int
                    and 0 <= capture['afterStep'] <= len(row['steps'])
                    and previous <= capture['afterStep']
                    and capture['phase'] in ('player-initial', 'player-result', 'after-two-errors', 'before-action',
                                             'level-2-initial', 'level-3-initial', 'level-complete')
                    and capture['phase'] not in phases)
            require((capture['phase'] == 'player-initial') == (capture['afterStep'] == 0))
            phases.add(capture['phase'])
            previous = capture['afterStep']
            if capture['phase'] in ('level-2-initial', 'level-3-initial'):
                prefix = row['steps'][:previous]
                require(bool(prefix) and prefix[-1]['input'] == 'next-level'
                        and sum(step['input'] == 'next-level' for step in prefix) == int(capture['phase'][6]) - 1)
            if capture['phase'] == 'before-action':
                require(0 < capture['afterStep'] < len(row['steps'])
                        and row['steps'][capture['afterStep']]['input'] == 'action')
            if capture['phase'] == 'level-complete':
                step = capture['afterStep']
                require(0 < step < len(row['steps']) and row['steps'][step]['input'] == 'next-level'
                        and any(r.get('phase') in ('level-2-initial', 'level-3-initial')
                                and r.get('afterStep') == step + 1 for r in row['captures'] if isinstance(r, dict)))
        require('player-initial' in phases)
        require(len(row['captures']) <= 4 or 'level-complete' in phases)
        if 'afterErrorIdleMs' in row:
            duration = row['afterErrorIdleMs']
            require(type(duration) is int and 1 <= duration <= 5000 and 'after-two-errors' in phases)
            after_errors = next(c['afterStep'] for c in row['captures'] if c['phase'] == 'after-two-errors')
            require(after_errors < len(row['steps']) and row['steps'][after_errors]['input']
                    in ('left', 'right', 'up', 'down')
                    and any(c['phase'] == 'player-result' and c['afterStep'] == after_errors + 1
                            for c in row['captures']))
    require(seen == set(scene_ids))
    return deepcopy(plan)


def validate_no_input_observation(requested, interaction_plan, scene_ids, demo_before_handoff):
    """A passive interval before capture zero, never a disguised direction key."""
    if requested is None or requested == {}:
        return {}
    if (not isinstance(requested, dict) or interaction_plan is None or not demo_before_handoff
            or not set(requested) <= set(scene_ids)):
        raise ValueError('No-input observation requires selected original demo/handoff scenes and an interaction plan')
    recipes = {row['sceneId']: row for row in interaction_plan['scenes']}
    for sid, duration in requested.items():
        if (sid not in recipes or type(duration) is not int or not 1 <= duration <= 5000
                or not any(c['phase'] == 'player-initial' and c['afterStep'] == 0 for c in recipes[sid]['captures'])):
            raise ValueError('No-input observation needs 1–5000 ms and the original player-initial capture')
    return dict(requested)


def authored_handoff(scene):
    found = [a for a in scene.get('actions', []) if a.get('type') == 'widget_setState'
             and isinstance(a.get('state'), dict) and a['state'].get('demo') is False
             and a['state'].get('level', 1) == 1 and a['state'].get('pause') is not True
             and set(a['state']) <= {'demo', 'level', 'pause'}]
    if len(found) != 1 or not ID.fullmatch(str(found[0].get('id', ''))):
        raise ValueError('Interaction capture requires one existing first-level authored handoff')
    action = found[0]
    return {'actionId': action['id'], 'state': deepcopy(action['state']),
            'stateSha256': digest(canonical(action['state']))}


def authored_demo_sequence(scene):
    """One original paused first demo, its plain wait, then its original handoff."""
    actions = scene.get('actions', [])
    prepare = [a for a in actions if a.get('type') == 'widget_setState'
               and a.get('state', {}).get('demo') is True
               and a['state'].get('level', 1) == 1 and a['state'].get('pause') is True]
    run = [a for a in actions if a.get('type') == 'widget_setState'
           and a.get('state', {}).get('pause') is False
           and a['state'].get('demo') is not False and a.get('waitForDemoResult') is True]
    handoff = authored_handoff(scene)
    if len(prepare) != 1 or len(run) != 1:
        raise ValueError('Demo sequence requires one original paused first demo and plain result wait')
    chosen = [prepare[0], run[0], next(a for a in actions if a.get('id') == handoff['actionId'])]
    indices = [actions.index(a) for a in chosen]
    if indices != sorted(set(indices)) or len({a.get('id') for a in chosen}) != 3 or any(
            not ID.fullmatch(str(a.get('id', ''))) or
            not set(a['state']) <= {'demo', 'level', 'pause'} or a['state'].get('level', 1) != 1
            for a in chosen):
        raise ValueError('Demo sequence must retain original order and may not inject world state')
    # The source-only observer executes these three state changes, not arbitrary
    # widget calls. Skipping an intervening level/configuration change would
    # observe a different demonstration from the one in the frozen script.
    through_handoff = actions[:indices[-1] + 1]
    if any(a not in chosen and a.get('type') not in ('speech', 'widget_highlight')
           for a in through_handoff):
        raise ValueError('Demo sequence cannot skip other source mutations before the handoff')
    def ref(action):
        return {'actionId': action['id'], 'state': deepcopy(action['state']),
                'stateSha256': digest(canonical(action['state'])),
                'actionSha256': digest(canonical(action))}
    return {'sceneId': scene['id'], 'sourceContentSha256': digest(canonical(scene['content'])),
            'throughHandoffActionsSha256': digest(canonical(through_handoff)),
            **{key: ref(action) for key, action in zip(('prepare', 'run', 'handoff'), chosen)}}


def prepare_source_projection(source, work, draft_sha256, notes_sha256, scene_ids, workspace, *, root=ROOT,
                              interaction_plan=None, demo_before_handoff=False, no_input_observe=None,
                              capture_no_input_start=False, native_widget=False, teacher_before_input=False,
                              quiz_question=None):
    """Pure local source compilation and in-memory delivery projection; no DB/config/provider imports."""
    root = Path(root).resolve()
    source = _directory(source, root / 'courseware/lessons')
    work = _directory(work, root / 'output/courseware-lessons')
    workspace = Path(workspace).resolve(strict=True)
    if workspace == source or workspace.is_relative_to(source) or workspace == work or workspace.is_relative_to(work):
        raise ValueError('The disposable workspace must be outside frozen inputs')
    snapshot = source_snapshot(source, work)
    draft, draft_ref = _pinned(work / 'draft.json', draft_sha256)
    _, notes_ref = _pinned(source / 'official-notes.json', notes_sha256)
    if not scene_ids or len(scene_ids) != len(set(scene_ids)) or any(not ID.fullmatch(x) for x in scene_ids):
        raise ValueError('Select unique source scene IDs')
    if draft.get('lines') != json.loads((work / 'lines.json').read_bytes()):
        raise ValueError('Frozen draft and lines differ')
    body = draft['body']
    selected = [next((s for s in body['scenes'] if s['id'] == sid), None) for sid in scene_ids]
    if quiz_question is not None:
        sid, qid = quiz_question
        if (len(selected) != 1 or selected[0] is None or selected[0]['type'] != 'quiz'
                or selected[0]['id'] != sid or not ID.fullmatch(qid) or interaction_plan is not None or native_widget):
            raise ValueError('Silent quiz images require one exact quiz scene without gameplay')
        questions = selected[0]['content']['questions']
        if not questions or questions[0]['id'] != qid:
            raise ValueError('Silent quiz images require the first question; no answers are selected')
        first = questions[0]
        choices = first.get('options', [])
        visuals = first.get('optionVisuals', {})
        if (first.get('type') != 'single' or len(choices) not in (2, 3)
                or any(visuals.get(option['value'], {}).get('kind') != 'image' for option in choices)
                or (first.get('visual') or {}).get('kind') not in (None, 'image')):
            raise ValueError('Silent quiz images require two or three source image options and an optional image prompt')
    elif any(s is None or s['type'] not in ('slide', 'interactive') for s in selected):
        raise ValueError('Only existing slide/game scenes are supported')
    if interaction_plan is not None:
        interaction_plan = validate_interaction_plan(interaction_plan, body, scene_ids)
    if type(native_widget) is not bool or (native_widget and demo_before_handoff):
        raise ValueError('Native widgets do not claim the Classic identical-world sequence contract')
    if type(teacher_before_input) is not bool or (teacher_before_input and
            (interaction_plan is None or demo_before_handoff)):
        raise ValueError('Teacher images before input require a standalone public-input recipe')
    if type(demo_before_handoff) is not bool or (demo_before_handoff and interaction_plan is None):
        raise ValueError('Demo before handoff requires an interaction plan')
    if (interaction_plan is not None and not demo_before_handoff
            and any('handoffBaseline' in row or 'afterErrorIdleMs' in row
                    or any(c['phase'] == 'level-complete' for c in row['captures'])
                    for row in interaction_plan['scenes'])):
        raise ValueError('A public-start baseline or level completion requires the original authored demo sequence')
    no_input_observe = validate_no_input_observation(no_input_observe, interaction_plan, scene_ids, demo_before_handoff)
    if type(capture_no_input_start) is not bool or (capture_no_input_start and not no_input_observe):
        raise ValueError('No-input start pictures require an explicit bounded no-input observation')
    from courseware.tools import build
    with TemporaryDirectory(dir=workspace) as temporary:
        rebuilt = build.prepare(source, temporary, stage_id=body['stage']['id'], now_ms=body['stage']['createdAt'])
        if canonical(rebuilt) != canonical(draft):
            raise ValueError('Draft is not the exact current source compilation; prepare a new frozen draft')
        authored = json.dumps(body, ensure_ascii=False)
        for image in (Path(temporary) / 'media').iterdir():
            if image.suffix.lower() in ('.png', '.jpg', '.jpeg', '.webp') and '/media/' + image.name in authored:
                if file_ref(work / 'media' / image.name)['sha256'] != digest(image.read_bytes()):
                    raise ValueError('Frozen picture differs from the exact source compilation: ' + image.name)
    if str(BACKEND) not in sys.path:
        sys.path.insert(0, str(BACKEND))
    from content import student_activity_controls, textbook_release
    from services import textbook_activity_state
    from courseware.tools.prepublish_gateway_preview import initial_activity_fixture
    lesson = json.loads((source / 'lesson.json').read_bytes())
    catalog = json.loads((ROOT / 'courseware/kit/game_templates/catalog.json').read_bytes())
    original_stage = body['stage']['id']
    if not ID.fullmatch(original_stage):
        raise ValueError('Unsupported source namespace')
    fixture_sha = digest(canonical({'schemaVersion': SCHEMA, 'draft': draft_ref, 'notes': notes_ref, 'source': snapshot}))
    fixture_id = 'tbpub_' + fixture_sha[:24]
    old_prefix = '/api/classroom-media/' + original_stage + '/'
    new_prefix = '/api/classroom-media/' + fixture_id + '/'

    def project(value):
        if isinstance(value, dict):
            return {key: project(item) for key, item in value.items()}
        if isinstance(value, list):
            return [project(item) for item in value]
        if isinstance(value, str):
            return value.replace(old_prefix, new_prefix)
        return value

    classroom = project(deepcopy(body))
    classroom['id'] = classroom['stage']['id'] = fixture_id
    for scene in classroom['scenes']:
        scene['stageId'] = fixture_id
    media, paths = [], {}
    for row in snapshot:
        path = Path(row['path'])
        if path.parent != work / 'media':
            continue
        url = new_prefix + 'media/' + path.name
        paths[url] = path.name
        media.append({'path': url, 'sha256': row['sha256'], 'byteSize': row['byteSize'], 'mimeType': mimetypes.guess_type(path.name)[0]})
    interactive = {s['outlineId'] for s in selected if s['type'] == 'interactive'}
    subset = {**lesson, 'scenes': [s for s in lesson['scenes'] if s['key'] in interactive]}
    games = ([] if native_widget else
             [{**r, 'sceneId': 'scene-' + r['outlineId']} for r in student_activity_controls._source_games(source, subset, catalog)])
    controls = student_activity_controls.descriptors({'scenes': games}, classroom)
    release = {'classroomId': fixture_id, 'sha256': fixture_sha, 'classroom': classroom,
               'studentActivityControls': controls, 'media': media}
    public = textbook_release.public_classroom(release)
    cases = []
    for scene in selected:
        case = {'id': scene['id'], 'type': scene['type'], 'sourceContentSha256': digest(canonical(scene['content']))}
        if scene['type'] == 'interactive':
            if native_widget:
                from courseware.kit import game
                if not game.uses_game(scene['content']['html']):
                    raise ValueError('Native widgets must retain the public K.game lifecycle')
                case['nativeWidget'] = True
                binding = {'fixtureSha': fixture_sha, 'contentSha': case['sourceContentSha256']}
                target = next(s for s in public['scenes'] if s['id'] == scene['id'])
                marker = '<meta name="mira-private-widget" content="' + html.escape(json.dumps(binding), quote=True) + '">'
                target['content']['html'] = target['content']['html'].replace('</head>', marker + '</head>', 1)
            commands = [a['state'] for a in scene['actions'] if a.get('type') == 'widget_setState']
            prepare = next((x for x in commands if x.get('demo') is True and x.get('level', 1) == 1 and x.get('pause') is True), None)
            run = next((x for x in commands if x.get('pause') is False and x.get('demo') is not False), None)
            if prepare is None or run is None:
                raise ValueError('Game requires an authored paused first demonstration and release state')
            case.update(prepare=prepare, run=run)
            if interaction_plan is not None:
                case['handoff'] = authored_handoff(scene)
                if demo_before_handoff:
                    case['demoSequence'] = authored_demo_sequence(scene)
                    recipe = next(r for r in interaction_plan['scenes'] if r['sceneId'] == scene['id'])
                    match = next((g for g in games if g['sceneId'] == scene['id']), {})
                    if any(c['phase'] == 'level-complete' for c in recipe['captures']):
                        if (match.get('template'), match.get('version')) != ('platformHop', 1):
                            raise ValueError('Level completion currently requires approved Classic platformHop v1')
                        case['observePlatformCompletion'] = True
                    if 'afterErrorIdleMs' in recipe:
                        if (match.get('template'), match.get('version')) != ('compareSnake', 1):
                            raise ValueError('After-error idle evidence requires approved Classic compareSnake v1')
                        case['observeSnakeWrongStop'] = True
                if teacher_before_input:
                    case['teacherImageSequence'] = authored_demo_sequence(scene)
        elif scene['type'] == 'slide':
            case['pictureIds'] = [x['id'] for x in scene['content']['canvas']['elements'] if x['type'] == 'image']
        else:
            case['questionId'] = quiz_question[1]
        cases.append(case)
    # Only this private memory projection is silenced; frozen actions/recordings are never edited.
    for scene in public['scenes']:
        scene['actions'] = []
    fixture = initial_activity_fixture(release, textbook_activity_state.descriptors(release))
    if not unchanged(snapshot):
        raise ValueError('Frozen inputs changed during projection')
    result = {'release': release, 'classroom': public, 'paths': paths, 'activityPlayback': fixture, 'cases': cases,
              'sourceBinding': {'source': str(source), 'work': str(work), 'draft': draft_ref, 'notes': notes_ref,
                                'snapshotSha256': digest(canonical(snapshot)), 'files': snapshot}}
    if interaction_plan is not None:
        result.update(interactionPlan=interaction_plan,
                      interactionPlanSha256=digest(canonical(interaction_plan)))
    if demo_before_handoff:
        result['demoBeforeHandoff'] = True
    if teacher_before_input:
        result['teacherBeforeInput'] = True
    if no_input_observe:
        result['noInputObserveMs'] = no_input_observe
    if capture_no_input_start:
        result['captureNoInputStart'] = True
    return result, snapshot


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('source', 'work', 'draft-sha256', 'notes-sha256'):
        parser.add_argument('--' + name, required=True)
    parser.add_argument('--scene', action='append', required=True)
    parser.add_argument('--quiz', metavar='SCENE=FIRST_QUESTION',
                        help='observe the original first picture quiz question at 640x360 without answering')
    parser.add_argument('--target', action='append', default=[], metavar='SCENE=ELEMENT_ID')
    parser.add_argument('--runtime-port', type=int, choices=(3100, 3116), default=3100)
    parser.add_argument('--device-scale-factor', type=int, choices=(1, 2, 3), default=1,
                        help='capture the same CSS viewport at the actual browser pixel density')
    parser.add_argument('--native-widget', action='store_true',
                        help='read-only image rehearsal for self-contained K.game pages without Classic control rails')
    parser.add_argument('--teacher-before-input', action='store_true',
                        help='capture the original teacher demo, then the public-input recipe; no identical-world claim')
    parser.add_argument('--interaction-plan', type=Path,
                        help='opt-in bounded trusted button recipe; emits the separate actions-v1 schema')
    parser.add_argument('--demo-before-handoff', action='store_true',
                        help='with an interaction plan: observe the original first demo and same-frame handoff before player inputs')
    parser.add_argument('--observe-no-input', action='append', default=[], metavar='SCENE=MILLISECONDS',
                        help='opt in: wait 1–5000 real ms after the original handoff, observe no input through capture zero')
    parser.add_argument('--capture-no-input-start', action='store_true',
                        help='opt in: also retain the real post-handoff start PNG and bind both passive interval images')
    args = parser.parse_args(argv)
    try:
        quiz_question = None
        if args.quiz is not None:
            sid, separator, qid = args.quiz.partition('=')
            if not separator or not qid or args.target or args.device_scale_factor != 1:
                raise ValueError('Silent quiz images require SCENE=FIRST_QUESTION at 640x360 with no separate targets')
            quiz_question = sid, qid
        workspace = Path(os.environ['MIRA_TASK_TMPDIR']).resolve(strict=True)
        if not workspace.is_dir() or workspace.stat().st_mode & 0o077:
            raise ValueError('Run inside a private tools/task_tmp.py workspace')
        interaction_ref = file_ref(args.interaction_plan) if args.interaction_plan else None
        interaction_raw = args.interaction_plan.read_bytes() if args.interaction_plan else None
        if interaction_ref and digest(interaction_raw) != interaction_ref['sha256']:
            raise ValueError('Interaction plan changed during preparation')
        interaction = json.loads(interaction_raw) if interaction_raw is not None else None
        if args.demo_before_handoff and interaction is None:
            raise ValueError('Demo before handoff requires an interaction plan')
        no_input_observe = {}
        for spec in args.observe_no_input:
            sid, sep, duration = spec.partition('=')
            if not sep or sid in no_input_observe:
                raise ValueError('No-input observation requires one SCENE=MILLISECONDS per selected scene')
            no_input_observe[sid] = int(duration)
        payload, snapshot = prepare_source_projection(args.source, args.work, args.draft_sha256, args.notes_sha256,
            args.scene, workspace, interaction_plan=interaction, demo_before_handoff=args.demo_before_handoff,
            no_input_observe=no_input_observe, capture_no_input_start=args.capture_no_input_start,
            native_widget=args.native_widget, teacher_before_input=args.teacher_before_input, quiz_question=quiz_question)
        targets = {}
        for spec in args.target:
            sid, sep, element = spec.partition('=')
            if not sep or sid not in args.scene or not ID.fullmatch(element):
                raise ValueError('Targets require a selected scene and a safe element ID')
            targets.setdefault(sid, []).append(element)
        payload['options'] = {'runtimePort': args.runtime_port, 'targets': targets, 'workspace': str(workspace)}
        if args.device_scale_factor != 1:
            payload['options']['deviceScaleFactor'] = args.device_scale_factor
        if args.interaction_plan:
            payload['options']['interactionPlanSource'] = interaction_ref
        process = subprocess.run(['node', str(Path(__file__).with_suffix('.mjs')), str(Path(args.work).resolve())],
                                 input=json.dumps(payload, ensure_ascii=False), text=True, capture_output=True, cwd=ROOT)
        if process.stderr:
            print(process.stderr, file=sys.stderr, end='')
        report = json.loads(process.stdout)
        if quiz_question is not None and report.get('schemaVersion') != QUIZ_IMAGE_SCHEMA:
            raise ValueError('Silent quiz report schema does not match the selected mode')
        if report['ok'] and any('criticalVisualChecks' in row for row in report['observations']):
            from courseware.tools.passive_text_contribution import verify_passive_text_observation
            brief = json.loads((Path(args.source) / 'brief.json').read_bytes())
            for observation in report['observations']:
                verify_passive_text_observation(observation, payload['classroom']['scenes'], brief, workspace)
        report['sourceUnchanged'] = unchanged(snapshot)
        report['ok'] = bool(report['ok'] and report['sourceUnchanged'])
        if interaction_ref:
            report['interactionPlanUnchanged'] = file_ref(args.interaction_plan) == interaction_ref
            report['ok'] = bool(report['ok'] and report['interactionPlanUnchanged'])
        filename = ('prevoice-native-quiz-images.json' if quiz_question is not None else
                    'prevoice-native-teacher-inputs.json' if args.teacher_before_input else
                    'prevoice-native-demo-actions.json' if args.demo_before_handoff else
                    'prevoice-native-actions.json' if args.interaction_plan else 'prevoice-native-images.json')
        out = workspace / filename
        out.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
        print(json.dumps({'ok': report['ok'], 'mode': report['mode'], 'report': str(out), 'sourceUnchanged': report['sourceUnchanged'],
                          'paid': report['network'], 'scenes': [{k: row.get(k) for k in ('sceneId', 'type', 'ok', 'error')} for row in report['observations']]}, ensure_ascii=False))
        return int(not report['ok'])
    except (OSError, ValueError, KeyError, TypeError) as error:
        parser.exit(2, 'Silent Native image rehearsal failed: ' + str(error) + '\n')


if __name__ == '__main__':
    raise SystemExit(main())
