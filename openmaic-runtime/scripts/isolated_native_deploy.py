"""Stage an already reviewed Native patch on APFS and switch only its build.

The stock loader continues to own runtime configuration and process identity.
Preparing the candidate makes no HTTP requests and never stops a listener.
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
from urllib.parse import quote
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener


REPO = Path(__file__).resolve().parents[2]
RUNTIME = REPO / 'openmaic-runtime'
sys.path.insert(0, str(REPO))
from tools.courseware_backup import _clone_file

SOURCE = RUNTIME / '.runtime/OpenMAIC'
LOADER = RUNTIME / 'scripts/native-runtime.sh'
BOOTSTRAP = RUNTIME / 'scripts/bootstrap-upstream.sh'
LOCK = RUNTIME / 'upstream.lock.json'
SIBLINGS = (8000, 3000, 3101)
DIST = ('dsl', 'generation', 'renderer')
APP_PROBE_PORT = 3100


def need(condition, message):
    if not condition:
        raise RuntimeError(message)


def digest(path):
    with path.open('rb') as handle:
        return hashlib.file_digest(handle, 'sha256').hexdigest()


def run(argv, **options):
    return subprocess.run(argv, check=True, **options)


def git(*args, source=SOURCE):
    return run(['git', '-C', str(source), *args], stdout=subprocess.PIPE).stdout


def pins(plan, *, check_before=True):
    info = json.loads(LOCK.read_bytes())
    patch = RUNTIME / 'patches' / info['patchManifest']['latest']
    need(info['commit'] == plan['commit'] and len(list(patch.parent.glob('*.patch'))) == info['patchManifest']['count'],
         'Reviewed upstream commit or patch count changed')
    expected = {'loader': LOADER, 'bootstrap': BOOTSTRAP, 'lock': LOCK, 'patch': patch,
                'package': SOURCE / 'package.json', 'pnpm': SOURCE / 'pnpm-lock.yaml',
                'beforeBuild': SOURCE / '.next/BUILD_ID', 'broker': Path(__file__).resolve(),
                'node': Path(shutil.which('node') or '/unavailable-node'), 'npm': Path(shutil.which('npm') or '/unavailable-npm')}
    if not check_before:
        expected.pop('beforeBuild')
    need({k: digest(p) for k, p in expected.items()} == {k: plan['pins'][k] for k in expected},
         'Pinned source or process loader bytes changed')
    need(info['patchManifest']['latestSha256'] == plan['pins']['patch'], 'Patch lock digest changed')
    need(git('rev-parse', 'HEAD').decode().strip() == plan['commit'], 'Live source HEAD does not match the lock')
    git('apply', '--reverse', '--check', '--whitespace=error', str(patch))
    return patch


def process_ids(port):
    command = subprocess.run(['lsof', '-nP', '-iTCP:' + str(port), '-sTCP:LISTEN', '-Fp'],
                             stdout=subprocess.PIPE, check=False, text=True)
    return sorted(int(line[1:]) for line in command.stdout.splitlines() if re.fullmatch(r'p[1-9][0-9]*', line))


def identity(plan):
    logs = Path(plan['managedLogs'])
    result = {key: digest(logs / key) for key in ('openmaic.pid', 'openmaic.mode')}
    need(result == plan['processPins'] and process_ids(APP_PROBE_PORT) == [plan['nativePid']],
         'Stock PID, mode, or actual listener drifted')
    need({str(port): process_ids(port) for port in SIBLINGS} == plan['siblings'], 'Sibling listeners changed')
    managed(plan, 'verify')


def managed(plan, operation):
    code = '''
set -euo pipefail
source "$1"
case "$2" in
  verify) openmaic_production_mode_is_current ;;
  stop) stop_pid OpenMAIC "$OPENMAIC_PID_FILE" ;;
  start) start_openmaic && openmaic_production_mode_is_current ;;
  *) exit 2 ;;
esac
'''
    run(['/bin/bash', '-c', code, 'isolated-native', str(LOADER), operation], env=environment(plan, SOURCE))


def environment(plan, source):
    keys = ('PATH', 'HOME', 'TMPDIR', 'LANG')
    env = {key: os.environ[key] for key in keys if key in os.environ}
    settings = {'MIRA_RUNTIME_PORT': '3101', 'MIRA_BACKEND_INTERNAL_URL': 'http://127.0.0.1:8000',
                'MIRA_OPENMAIC_ENABLE_MODEL_PROVIDER': '1', 'MIRA_OPENMAIC_ENABLE_QWEN_TTS': '1',
                'MIRA_OPENMAIC_ENABLE_QWEN_ASR': '1', 'MIRA_LOCAL_LAN_PRODUCTION_MODE': '1',
                'TTS_REQUEST_TIMEOUT_MS': '90000'}
    need(plan['managedEnv'] == settings, 'Plan drifted from the accepted local managed runtime settings')
    env.update(settings)
    env.update(OPENMAIC_SOURCE_DIR=str(source), MIRA_OPENMAIC_LOG_DIR=plan['managedLogs'],
               OPENMAIC_ADMIN_PORT=str(APP_PROBE_PORT))
    return env


def record(path, value):
    with path.open('x', encoding='utf-8') as output:
        json.dump(value, output, sort_keys=True, indent=2)
        output.write('\n')


def clone(source, target):
    old = source.lstat()
    need(not source.is_symlink() and not target.exists() and not target.is_symlink(), 'Required clone path is missing or linked')
    _clone_file(source, target)
    new = target.lstat()
    need((old.st_dev, old.st_ino) != (new.st_dev, new.st_ino), 'APFS clone shared an inode')


def tree(root):
    paths = sorted(root.rglob('*'))
    need(not any(path.is_symlink() for path in paths), 'Build or served-static tree contains a symlink: ' + str(root))
    return {str(path.relative_to(root)): digest(path) for path in paths if path.is_file()}


def minimum_space(root, floor):
    need(shutil.disk_usage(root).free >= floor, 'The deployment workspace lacks the pinned build headroom')


def stage(plan, workspace):
    patch = pins(plan)
    identity(plan)
    minimum_space(workspace.parent, plan['minimumBuildFreeBytes'])
    workspace.mkdir(mode=0o700)
    candidate = workspace / 'candidate'
    candidate.mkdir(mode=0o700)
    history = workspace / 'before'
    history.mkdir(mode=0o700)
    logs = Path(plan['managedLogs'])
    for name in ('openmaic.pid', 'openmaic.mode'):
        clone(logs / name, history / name)
    clone(SOURCE / '.next/BUILD_ID', history / 'BUILD_ID')
    for name in ('gateway.pid', 'gateway.identity'):
        if (logs / name).is_file():
            clone(logs / name, history / name)
    record(history / 'identity.json', {'nativePid': plan['nativePid'], 'siblings': plan['siblings'],
                                      'source': str(SOURCE), 'processPins': plan['processPins']})
    prior_source = history / 'source'
    prior_source.mkdir()
    changed = git('apply', '--numstat', '-z', str(patch)).decode().split('\0')
    for row in filter(None, changed):
        name = row.split('\t', 2)[2]
        target = prior_source / name
        need(target.is_relative_to(prior_source) and '..' not in Path(name).parts, 'Unsafe rollback source path')
        target.parent.mkdir(parents=True, exist_ok=True)
        clone(SOURCE / name, target)
    run(['git', 'apply', '--reverse', str(patch)], cwd=prior_source)
    files = git('ls-files', '-z', '--cached', '--others', '--exclude-standard').decode().split('\0')
    tops = {Path(name).parts[0] for name in filter(None, files)}
    omitted = {'data', '.next', 'node_modules', '.git'}
    for name in sorted((tops - omitted) | {'.git', 'node_modules'}):
        if name.startswith('.next') or (name.startswith('.env') and name != '.env.example'):
            continue
        if (SOURCE / name).exists():
            clone(SOURCE / name, candidate / name)
    for name in DIST:
        local = candidate / 'node_modules/@openmaic' / name
        need(local.resolve() == candidate / 'packages/@openmaic' / name, 'Workspace dependency escapes isolated checkout')
    need(digest(candidate / 'pnpm-lock.yaml') == plan['pins']['pnpm'], 'Isolated dependency lock changed')
    with (workspace / 'build.log').open('xb') as log:
        run([str(LOADER), 'build-openmaic-production'], env=environment(plan, candidate),
            stdout=log, stderr=subprocess.STDOUT)
    minimum_space(workspace, plan['minimumSwitchFreeBytes'])
    pins(plan)
    identity(plan)
    for name in DIST:
        relative = Path('packages/@openmaic') / name / 'dist'
        need(tree(SOURCE / relative) == tree(candidate / relative), 'External compiled dependency differs: ' + name)
    old, new = SOURCE / '.next/static', candidate / '.next/static'
    previous, current = tree(old), tree(new)
    need(previous and current, 'Static output missing')
    for relative, sha in previous.items():
        target = new / relative
        if relative in current:
            need(current[relative] == sha, 'Conflicting static URL prevents rollback-safe deployment: ' + relative)
        else:
            target.parent.mkdir(parents=True, exist_ok=True)
            clone(old / relative, target)
    all_static = tree(new)
    need(all_static == previous | current, 'Static union differs from pinned old and candidate bytes')
    build = (candidate / '.next/BUILD_ID').read_text().strip()
    need(re.fullmatch(r'[A-Za-z0-9_-]+', build) and digest(candidate / '.next/BUILD_ID') != plan['pins']['beforeBuild'],
         'Candidate did not produce a new build ID')
    records = {'oldStatic': previous, 'candidateStatic': all_static, 'candidateBuild': build,
               'candidateBuildSha256': digest(candidate / '.next/BUILD_ID'), 'candidateArtifact': tree(candidate / '.next'),
               'avatars': {n: digest(candidate / 'public/avatars' / n) for n in ('teacher.png', 'assist.png')}}
    record(workspace / 'prepared.json', records)
    return {'build': build, 'oldStatic': len(previous), 'allStatic': len(all_static), 'workspace': str(workspace)}


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def get_body(port, url):
    req = Request('http://127.0.0.1:' + str(port) + url, headers={'Accept-Encoding': 'identity'})
    with build_opener(ProxyHandler({}), NoRedirect()).open(req, timeout=8) as response:
        need(response.status == 200 and response.geturl() == req.full_url, 'Unexpected loopback GET status or redirect')
        return hashlib.file_digest(response, 'sha256').hexdigest()


def verify_gets(static, avatars):
    assets = {'/_next/static/' + quote(path, safe='/'): sha for path, sha in static.items()}
    assets.update({'/avatars/' + name: sha for name, sha in avatars.items()})
    def verify(item):
        url, sha = item
        need(get_body(APP_PROBE_PORT, url) == sha, 'Exact Native GET body changed: ' + url)
    with ThreadPoolExecutor(max_workers=8) as workers:
        list(workers.map(verify, assets.items()))
    return {'assetGetCount': len(assets), 'nativeHealthSha256': get_body(APP_PROBE_PORT, '/api/health'),
            'gatewayHealthSha256': get_body(3101, '/health')}


def verified_record(path, sha):
    need(isinstance(sha, str) and re.fullmatch(r'[a-f0-9]{64}', sha) and digest(path) == sha,
         'Operator-selected deployment receipt bytes changed')
    return json.loads(path.read_bytes())


def activate(plan, workspace, prepared_sha):
    pins(plan)
    identity(plan)
    minimum_space(workspace, plan['minimumSwitchFreeBytes'])
    prepared = verified_record(workspace / 'prepared.json', prepared_sha)
    candidate = workspace / 'candidate/.next'
    live = SOURCE / '.next'
    fallback = workspace / 'before/.next.original'
    staged = workspace / '.next.incoming'
    need(tree(candidate) == prepared['candidateArtifact'], 'Candidate build changed')
    need(tree(live / 'static') == prepared['oldStatic'], 'New live static assets appeared since preparation')
    clone(candidate, staged)
    old_avatars = {n: digest(SOURCE / 'public/avatars' / n) for n in prepared['avatars']}
    need(old_avatars == prepared['avatars'], 'Published avatar bytes changed')
    before = verify_gets(prepared['oldStatic'], old_avatars)
    identity(plan)
    managed(plan, 'stop')
    try:
        live.rename(fallback)
        staged.rename(live)
        managed(plan, 'start')
        need(digest(live / 'BUILD_ID') == prepared['candidateBuildSha256'], 'Running candidate BUILD_ID changed')
        after = verify_gets(prepared['candidateStatic'], prepared['avatars'])
        need({str(port): process_ids(port) for port in SIBLINGS} == plan['siblings'], 'Sibling listeners changed')
    except BaseException:
        if process_ids(APP_PROBE_PORT):
            managed(plan, 'stop')
        if fallback.is_dir():
            if live.is_dir():
                live.rename(workspace / '.next.rejected')
            fallback.rename(live)
        managed(plan, 'start')
        verify_gets(prepared['oldStatic'], old_avatars)
        raise
    result = {'build': prepared['candidateBuild'], 'nativePids': process_ids(APP_PROBE_PORT),
              'rollbackBuild': str(fallback), 'beforeGets': before, 'afterGets': after,
              'preparedSha256': prepared_sha,
              'newProcessPins': {key: digest(Path(plan['managedLogs']) / key) for key in ('openmaic.pid','openmaic.mode')}}
    record(workspace / 'activated.json', result)
    return result


def rollback(plan, workspace, activated_sha):
    pins(plan, check_before=False)
    active = verified_record(workspace / 'activated.json', activated_sha)
    prepared = verified_record(workspace / 'prepared.json', active['preparedSha256'])
    live, fallback = SOURCE / '.next', workspace / 'before/.next.original'
    parked = workspace / '.next.reverted-candidate'
    need(not parked.exists() and not parked.is_symlink(), 'Rollback already ran or its parked destination exists')
    need(process_ids(APP_PROBE_PORT) == active['nativePids']
         and {key: digest(Path(plan['managedLogs']) / key) for key in active['newProcessPins']} == active['newProcessPins']
         and digest(live / 'BUILD_ID') == prepared['candidateBuildSha256']
         and digest(fallback / 'BUILD_ID') == plan['pins']['beforeBuild']
         and tree(fallback / 'static') == prepared['oldStatic'],
         'Rollback candidate or running identity changed')
    need({str(port): process_ids(port) for port in SIBLINGS} == plan['siblings'], 'Sibling listeners changed')
    managed(plan, 'verify')
    managed(plan, 'stop')
    live.rename(parked)
    try:
        fallback.rename(live)
        managed(plan, 'start')
        after = verify_gets(prepared['oldStatic'], prepared['avatars'])
        need({str(port): process_ids(port) for port in SIBLINGS} == plan['siblings'], 'Sibling listeners changed')
    except BaseException:
        if process_ids(APP_PROBE_PORT):
            managed(plan, 'stop')
        if live.is_dir():
            live.rename(fallback)
        parked.rename(live)
        managed(plan, 'start')
        verify_gets(prepared['candidateStatic'], prepared['avatars'])
        raise
    result = {'build': (live / 'BUILD_ID').read_text().strip(), 'nativePids': process_ids(APP_PROBE_PORT),
              'candidate': str(parked), 'afterGets': after}
    record(workspace / 'rolled-back.json', result)
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('phase', choices=('audit', 'stage', 'activate', 'rollback'))
    parser.add_argument('plan', type=Path)
    parser.add_argument('--receipt-sha256')
    args = parser.parse_args()
    os.umask(0o077)
    plan = json.loads(args.plan.read_bytes())
    workspace = Path(plan['workspace'])
    need(workspace.parent == RUNTIME / '.runtime' and re.fullmatch(r'isolated-native-[0-9]{4}-[a-z0-9-]+', workspace.name)
         and not workspace.is_symlink(), 'Deployment workspace is outside its managed directory')
    if args.phase == 'audit':
        pins(plan)
        identity(plan)
        result = {'workspace': str(workspace), 'freeBytes': shutil.disk_usage(workspace.parent).free,
                  'nativePid': plan['nativePid'], 'phase': 'audit'}
    elif args.phase == 'stage':
        result = stage(plan, workspace)
    else:
        result = (activate if args.phase == 'activate' else rollback)(plan, workspace, args.receipt_sha256)
    print(json.dumps(result, sort_keys=True))


if __name__ == '__main__':
    main()
