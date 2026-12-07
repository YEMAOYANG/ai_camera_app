"""Project a frozen publication in a private interpreter with no database access."""

import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile


ROOT = Path(__file__).resolve().parents[2]
MODULE = 'courseware.tools.prepublish_offline_projection'


def run_projection(workspace, package, plan, manifest, manifest_sha256, observation_scenes=()):
    if not re.fullmatch(r'[a-f0-9]{64}', manifest_sha256):
        raise ValueError('Expected a lowercase canonical manifest SHA-256')
    sources = subprocess.check_output(
        ['git', 'ls-files', '-z', '--', 'backend/core/*.py'], cwd=ROOT,
    ).decode().split('\0')
    with tempfile.TemporaryDirectory(prefix='offline-projection-', dir=workspace) as folder:
        private = Path(folder).resolve()
        (private / 'backend/core').mkdir(parents=True)
        for source in filter(None, sources):
            path = ROOT / source
            if path.is_symlink() or not path.is_file() or path.suffix != '.py':
                raise ValueError('Offline projection requires tracked local configuration source')
            (private / source).parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(path, private / source)
        result = subprocess.run(
            [sys.executable, '-m', MODULE, str(private)], cwd=ROOT,
            env={'PATH': os.defpath, 'TMPDIR': str(private), 'PYTHONDONTWRITEBYTECODE': '1'},
            input=json.dumps({'package': str(package), 'plan': plan, 'manifest': str(manifest.resolve()),
                              'manifestSha256': manifest_sha256, 'observationScenes': observation_scenes}),
            capture_output=True, text=True, check=False,
        )
        if result.returncode:
            raise ValueError('Offline projection failed: ' + result.stderr.strip())
        return json.loads(result.stdout)


def _install_guard(private):
    live_runtime = ROOT / 'openmaic-runtime/.runtime'
    write_flags = os.O_WRONLY | os.O_RDWR | os.O_CREAT | os.O_TRUNC | os.O_APPEND

    def guard(event, args):
        if event.startswith(('socket.', 'subprocess.')) or event in ('os.system', 'os.posix_spawn', 'os.exec'):
            raise PermissionError('Offline projection forbids network and child processes')
        if event == 'open' and isinstance(args[0], (str, bytes, os.PathLike)):
            requested = Path(os.fsdecode(args[0]))
            path = requested.resolve()
            if (any(name == '.env' or name.startswith('.env.') for name in (requested.name, path.name))
                    or path.is_relative_to(live_runtime)):
                raise PermissionError('Offline projection forbids dotenv and live runtime files')
            if (args[2] or 0) & write_flags and not path.is_relative_to(private):
                raise PermissionError('Offline projection forbids writes outside its workspace')
        if event in ('os.remove', 'os.rmdir', 'os.mkdir', 'os.rename', 'os.symlink', 'os.link'):
            candidates = args[:2] if event in ('os.rename', 'os.symlink', 'os.link') else args[:1]
            if any(not Path(os.fsdecode(path)).resolve().is_relative_to(private) for path in candidates):
                raise PermissionError('Offline projection forbids mutations outside its workspace')

    sys.addaudithook(guard)


def _project(private, request):
    _install_guard(private)
    # The database driver can use native sockets, outside the Python socket hooks.
    for module in ('core.database', 'psycopg', 'psycopg2', 'psycopg_c', 'psycopg_binary'):
        if module in sys.modules:
            raise ValueError('Offline projection inherited a loaded database driver')
        sys.modules[module] = None
    sys.path[:0] = [str(private / 'backend'), str(ROOT / 'backend')]
    from core import config
    from core.errors import ApiError
    from content.textbook_catalog import digest, lesson_by_id
    from courseware.tools.prepublish_gateway_preview import prepare_projection

    if Path(config.__file__).resolve() != private / 'backend/core/config.py':
        raise ValueError('Offline projection did not load its private configuration source')
    manifest = json.loads(Path(request['manifest']).read_text(encoding='utf-8'))
    if not isinstance(manifest, dict) or digest(manifest) != request['manifestSha256']:
        raise ValueError('Offline manifest canonical SHA-256 mismatch')
    package = Path(request['package'])
    identity = json.loads((package / 'identity.json').read_text(encoding='utf-8'))
    if any(manifest.get(key) != identity[key] for key in ('editionId', 'revisionId')):
        raise ValueError('Offline manifest edition or revision does not match the frozen package')
    if 'manifest' in identity and identity['manifest'] != manifest:
        raise ValueError('Offline manifest conflicts with the manifest in the frozen package')
    try:
        lesson_by_id(manifest, identity['nodeId'])
    except (ApiError, KeyError, TypeError) as error:
        raise ValueError('Frozen package node is absent from the offline manifest') from error
    return prepare_projection(package, request['plan'], request['observationScenes'], offline_manifest=manifest)


if __name__ == '__main__':
    try:
        private = Path(sys.argv[1]).resolve(strict=True)
        if private.stat().st_mode & 0o077 or private != Path(os.environ['TMPDIR']).resolve():
            raise ValueError('Offline projection requires a private task directory')
        projection = _project(private, json.load(sys.stdin))
        print(json.dumps(projection, ensure_ascii=False))
    except (OSError, ValueError, KeyError, TypeError) as error:
        sys.exit(str(error))
