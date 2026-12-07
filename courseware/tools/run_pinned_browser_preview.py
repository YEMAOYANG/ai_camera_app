"""Run a frozen, single-use stock browser preview inside tools/task_tmp.py."""

import argparse
from datetime import datetime, timezone
from hashlib import file_digest, sha256
from http.client import HTTPConnection, HTTPException
import json
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import subprocess
import sys


ROOT = Path(__file__).resolve().parents[2]
MIN_FREE_BYTES = 5 * 1024**3
SCHEMA = 'mira.courseware.pinned-browser-preview.v1'
HASH = re.compile(r'[0-9a-f]{64}\Z')
BUILD = re.compile(r'[A-Za-z0-9_-]{1,96}\Z')
CLASSROOM = re.compile(r'tbpub_[0-9a-f]{24}\Z')
CAPTURE_NAME = re.compile(r'[a-z0-9][a-z0-9_.-]{0,95}\.json\Z')
MODULES = {
    'prevoice': ('prevoice_native_preview', {
        'source', 'work', 'draft-sha256', 'notes-sha256', 'scene', 'target', 'runtime-port',
        'device-scale-factor', 'interaction-plan', 'observe-no-input', 'quiz',
    }, {'native-widget', 'teacher-before-input', 'demo-before-handoff', 'capture-no-input-start'}),
    'formal': ('prepublish_gateway_preview', {
        'package', 'plan', 'manifest', 'manifest-sha256', 'scene', 'teaching-scene', 'teaching-roi',
        'voiced-critical-roi', 'observation-scene', 'tap', 'viewport', 'critical-slide-only', 'runtime-port',
    }, {'quiz', 'student-minimum', 'native-widget'}),
    'original-audio': ('authored_action_excerpt', {
        'source', 'work', 'body', 'draft-sha256', 'body-sha256', 'notes-sha256', 'expected-build', 'through',
        'highlight', 'capture-speech', 'interaction-plan', 'replay-after-handoff', 'capture-game-cue',
        'capture-success-cue', 'first-game-goal', 'replay-after-errors', 'capture-level-step', 'runtime-port',
    }, set()),
}
FILE_ARGS = {'body', 'plan', 'manifest', 'interaction-plan'}
DIRECTORY_ARGS = {
    'source': 'courseware/lessons', 'work': 'output/courseware-lessons',
    'package': 'output/courseware-lessons',
}
MANIFEST_FIELDS = {'schemaVersion', 'phase', 'argv', 'pins', 'classroomId', 'expectedBuild',
               'stdoutRelative', 'resultFrames'}
BUILD_MARKERS = (re.compile(rb'\\"b\\":\\"([\w-]+)\\"'), re.compile(rb'"b":"([\w-]+)"'))


def require(condition, message):
    if not condition:
        raise ValueError(message)


def repo_path(root, relative, *, directory=False):
    require(isinstance(relative, str), 'Use a repository-relative path')
    path = PurePosixPath(relative)
    require(path.parts and not path.is_absolute() and path.as_posix() == relative
            and all(part not in ('.', '..') and not part.startswith('.env')
                    and part.lower() not in ('secret', 'secrets', 'credentials') for part in path.parts),
            'Invalid repository path: ' + relative)
    target = root / path
    for candidate in (target, *target.parents):
        if candidate == root:
            break
        require(not candidate.is_symlink(), 'Linked repository path: ' + relative)
    require(target.is_dir() if directory else target.is_file(), 'Missing or nonregular repository path: ' + relative)
    return target


def parse_argv(manifest, root):
    module, values, switches = MODULES[manifest['phase']]
    argv = manifest['argv']
    require(isinstance(argv, list) and argv[:2] == ['-m', 'courseware.tools.' + module]
            and all(isinstance(token, str) and '\0' not in token for token in argv),
            'Use the stock module for the declared preview phase')
    options, seen_switches = {}, set()
    pending = iter(argv[2:])
    for token in pending:
        flag = token.removeprefix('--')
        require(flag != token and flag in values | switches, 'Unsupported stock preview argument: ' + token)
        if flag in switches:
            seen_switches.add(flag)
            continue
        value = next(pending, '')
        require(value and not value.startswith('--'), 'Missing value for: ' + token)
        if flag in FILE_ARGS:
            require(value in manifest['pins'], 'Preview input is not pinned: ' + value)
        if flag in DIRECTORY_ARGS:
            target = repo_path(root, value, directory=True)
            require(target.is_relative_to(root / DIRECTORY_ARGS[flag])
                    and target != root / DIRECTORY_ARGS[flag], 'Preview directory is outside its allowed scope')
        options.setdefault(flag, []).append(value)
    for flag in FILE_ARGS | set(DIRECTORY_ARGS) | {'runtime-port', 'expected-build'}:
        require(len(options.get(flag, [])) <= 1, 'Duplicate preview argument: ' + flag)
    port = options.get('runtime-port', ['3100'])[0]
    require(port in ('3100', '3116'), 'Unsupported Native loopback port')
    if manifest['phase'] == 'original-audio':
        require(options.get('expected-build') == [manifest['expectedBuild']],
                'Original-audio argv build differs from the manifest')
    if manifest['phase'] == 'prevoice' and 'quiz' in options:
        quizzes = options['quiz']
        match = re.fullmatch(r'([A-Za-z0-9_-]{1,128})=[A-Za-z0-9_-]{1,128}', quizzes[0])
        require(len(quizzes) == 1 and match and options.get('scene') == [match[1]],
                'Silent quiz requires one SCENE=FIRST_QUESTION matching the only selected scene')
        require(not seen_switches and not {'target', 'interaction-plan', 'observe-no-input'}.intersection(options)
                and options.get('device-scale-factor', ['1']) == ['1'],
                'Silent quiz requires the default pixel density and no gameplay or separate targets')
    return argv, int(port), module


def unique_object(pairs):
    result = {}
    for key, value in pairs:
        require(key not in result, 'Duplicate preview manifest key: ' + key)
        result[key] = value
    return result


def read_manifest(root, relative, expected_hash):
    require(HASH.fullmatch(expected_hash), 'Use the complete manifest SHA-256')
    raw = repo_path(root, relative).read_bytes()
    require(sha256(raw).hexdigest() == expected_hash, 'Preview manifest SHA-256 changed')
    manifest = json.loads(raw, object_pairs_hook=unique_object)
    require(isinstance(manifest, dict) and set(manifest) <= MANIFEST_FIELDS
            and MANIFEST_FIELDS - {'resultFrames'} <= set(manifest)
            and manifest['schemaVersion'] == SCHEMA and manifest['phase'] in MODULES,
            'Unsupported browser preview manifest')
    require(isinstance(manifest['expectedBuild'], str) and BUILD.fullmatch(manifest['expectedBuild'])
            and isinstance(manifest['classroomId'], str) and CLASSROOM.fullmatch(manifest['classroomId'])
            and isinstance(manifest['stdoutRelative'], str) and CAPTURE_NAME.fullmatch(manifest['stdoutRelative'])
            and type(manifest.get('resultFrames', False)) is bool
            and (not manifest.get('resultFrames') or manifest['phase'] == 'formal'),
            'Invalid browser preview identity, output name or capture option')
    require(isinstance(manifest['pins'], dict), 'Preview pins must map paths to SHA-256')
    argv, port, module = parse_argv(manifest, root)
    require({f'courseware/tools/{module}.{ext}' for ext in ('py', 'mjs')} <= manifest['pins'].keys(),
            'Pin both stock preview entry files')
    for path, digest in manifest['pins'].items():
        require(isinstance(digest, str) and HASH.fullmatch(digest), 'Invalid file SHA-256: ' + path)
        with repo_path(root, path).open('rb') as stream:
            require(file_digest(stream, 'sha256').hexdigest() == digest, 'Preview input SHA-256 changed: ' + path)
    if manifest['phase'] == 'formal':
        require('--plan' in argv, 'Formal preview needs its pinned dry-run plan')
        plan_path = repo_path(root, argv[argv.index('--plan') + 1])
        plan = json.loads(plan_path.read_bytes())
        require(plan.get('classroomId') == manifest['classroomId'],
                'Formal preview classroom differs from the pinned dry-run plan')
    return manifest, argv, port


def native_build(port, classroom):
    connection = HTTPConnection('127.0.0.1', port, timeout=15)
    try:
        connection.request('GET', f'/classroom/{classroom}?mira=1&textbook=1',
                           headers={'Accept-Encoding': 'identity'})
        response = connection.getresponse()
        require(response.status == 200, 'Native classroom HTML is unavailable')
        maximum = 4 * 1024**2
        html = response.read(maximum + 1)
        require(len(html) <= maximum, 'Native classroom HTML exceeded the probe limit')
        for pattern in BUILD_MARKERS:
            match = pattern.search(html)
            if match:
                return match[1].decode('ascii')
        raise ValueError('Native HTML has no observed build identity')
    finally:
        connection.close()


def workspace_path(root):
    value = os.environ['MIRA_TASK_TMPDIR']
    workspace = Path(value).resolve(strict=True)
    require(workspace.is_dir() and workspace.name.startswith('mira-task-')
            and workspace.stat().st_uid == os.geteuid() and not (workspace.stat().st_mode & 0o077)
            and not workspace.is_relative_to(root)
            and Path(os.environ['TMPDIR']).resolve(strict=True) == workspace,
            'Use tools/task_tmp.py with --keep for a private preview workspace')
    return workspace


def space(root, workspace):
    require(min(shutil.disk_usage(root).free, shutil.disk_usage(workspace).free) >= MIN_FREE_BYTES,
            'Browser hold: repository or task workspace has less than 5 GiB free')


def exclusive_json(path, data):
    with path.open('x', encoding='utf-8') as stream:
        json.dump(data, stream, ensure_ascii=False)
        stream.write('\n')
        stream.flush()
        os.fsync(stream.fileno())
    descriptor = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        os.fsync(descriptor)
    finally:
        os.close(descriptor)


def timestamp():
    return datetime.now(timezone.utc).isoformat()


def run(root, workspace, relative, expected_hash):
    manifest, argv, port = read_manifest(root, relative, expected_hash)
    space(root, workspace)
    require(native_build(port, manifest['classroomId']) == manifest['expectedBuild'],
            'Live Native build differs from the preview manifest')
    space(root, workspace)

    journal = repo_path(root, 'output/courseware-production', directory=True) / 'browser-preview-runs'
    journal.mkdir(mode=0o700, exist_ok=True)
    require(journal.is_dir() and not journal.is_symlink() and journal.stat().st_uid == os.geteuid()
            and not (journal.stat().st_mode & 0o077), 'Preview journal must be private and unlinked')
    stdout = workspace / manifest['stdoutRelative']
    require(not stdout.exists() and not stdout.is_symlink(), 'Preview stdout already exists')
    claim = journal / (expected_hash + '.intent.json')
    try:
        exclusive_json(claim, {'manifest': relative, 'manifestSha256': expected_hash, 'phase': manifest['phase'],
                               'expectedBuild': manifest['expectedBuild'], 'stdout': str(stdout),
                               'startedAt': timestamp()})
    except FileExistsError:
        raise ValueError('Preview manifest already claimed. Inspect its original intent/result before proceeding') from None

    env = dict(os.environ)
    env.pop('MIRA_DEMO_SAVE_FRAMES', None)
    env.pop('NODE_OPTIONS', None)
    if manifest.get('resultFrames'):
        env['MIRA_DEMO_SAVE_FRAMES'] = '1'
    # -E ignores the environment's PYTHONDONTWRITEBYTECODE, so pass -B directly.
    with stdout.open('xb') as stream:
        result = subprocess.run([sys.executable, '-EB', *argv], cwd=root, env=env, stdin=subprocess.DEVNULL,
                                stdout=stream, check=False)
        stream.flush()
        os.fsync(stream.fileno())
    with stdout.open('rb') as stream:
        digest = file_digest(stream, 'sha256').hexdigest()
    try:
        after = native_build(port, manifest['classroomId'])
        runtime_error = None if after == manifest['expectedBuild'] else 'Live Native build changed during preview'
    except (ValueError, OSError, HTTPException) as error:
        after, runtime_error = None, str(error)
    receipt = journal / (expected_hash + '.result.json')
    outcome = {'manifestSha256': expected_hash, 'childExit': result.returncode, 'stdout': str(stdout),
               'stdoutSha256': digest, 'runtimeBuildAfter': after, 'runtimeVerified': runtime_error is None,
               'runtimeError': runtime_error, 'finishedAt': timestamp()}
    exclusive_json(receipt, outcome)
    print(json.dumps({**outcome, 'receipt': str(receipt)}))
    return result.returncode if result.returncode >= 0 else 128 - result.returncode


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('manifest', help='repository-relative frozen browser preview manifest')
    parser.add_argument('--sha256', required=True, help='complete SHA-256 of the manifest supplied independently')
    args = parser.parse_args()
    try:
        return run(ROOT, workspace_path(ROOT), args.manifest, args.sha256)
    except (KeyError, TypeError, ValueError, OSError, HTTPException, subprocess.SubprocessError) as error:
        parser.exit(2, f'Pinned browser preview stopped: {error}\n')


if __name__ == '__main__':
    sys.exit(main())
