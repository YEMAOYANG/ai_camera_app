"""Rebuild a currently published legacy release for read-only acceptance."""
import argparse
import hashlib
import io
import json
import os
from pathlib import Path, PurePosixPath
import re
import subprocess
import sys
import tarfile
from tempfile import TemporaryDirectory
from urllib.parse import urlsplit


ROOT = Path(__file__).resolve().parents[2]
COMPILER = '897829c155e147a81a94eecdff593ed75f18d622'
COMPILER_FILES_SHA = '124da8af5fc25f7caf152d3eabafd57ab66954a07401c2fb28a4ada6fb407a54'
COMPILER_PATHS = (
    'courseware/kit', 'courseware/tools/build.py', 'courseware/tools/check.py',
    'courseware/tools/game_audio.py', 'courseware/tools/glyph_picture.py',
    'courseware/tools/observation_card.py', 'courseware/tools/quiz_upgrade.py',
    'courseware/tools/cast.json', 'courseware/tools/voices.json', 'courseware/tools/traditional.txt',
    'backend/content/textbook_interactive_narration.py', 'backend/content/courseware_observation.py',
)
RECOVERY_FILES = ('complete-scope.json', 'backup-index.json', 'minio-restore.json', 'cos-restore.json')
HEX = re.compile(r'[a-f0-9]{64}')


def canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':')).encode()


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def regular(path):
    require(path.resolve(strict=True) == path and path.is_file(), 'legacy_input_linked_or_missing')
    return path.read_bytes()


def pinned_recovery(recovery, expected, pins):
    documents = []
    for name, pin in zip(RECOVERY_FILES, pins, strict=True):
        raw = regular(recovery / name)
        require(HEX.fullmatch(pin) and sha(raw) == pin, 'legacy_recovery_receipt_changed')
        documents.append(json.loads(raw))
    scope, index, minio, cos = documents
    require(scope['contentKeys'] == [expected['contentKey']] and not scope['missingRoots']
            and len(scope['releases']) == 1
            and all(scope['releases'][0][key] == value for key, value in expected.items())
            and index['sourceRoots'] == scope['roots'] and not index['symlinks']
            and index['schemaVersion'] == 'mira.courseware-backup.v1', 'legacy_recovery_scope_changed')
    rows = {item['path']: item for item in index['files']}
    require(len(rows) == len(index['files']) and all(
        PurePosixPath(path).as_posix() == path and not PurePosixPath(path).is_absolute()
        and '..' not in PurePosixPath(path).parts and HEX.fullmatch(row['sha256'])
        and type(row['byteSize']) is int and row['byteSize'] >= 0
        for path, row in rows.items()), 'legacy_restore_index_invalid')
    index_sha = sha(canonical(index) + b'\n')
    for receipt in (minio, cos):
        require(all(receipt.get(key) is True for key in (
            'ok', 'portableRestoreToolMatched', 'publicationSnapshotMatched'))
            and receipt['restoredInternalLinks'] == 0 and receipt['files'] == len(rows)
            and receipt['bytes'] == sum(row['byteSize'] for row in rows.values())
            and receipt['pathIndexSha256'] == index_sha and HEX.fullmatch(receipt['archiveSha256']),
            'legacy_restore_receipt_invalid')
    require(cos.get('independentCOSDownload') is True and minio['archiveSha256'] == cos['archiveSha256'],
            'legacy_restore_not_independent')
    return rows, index_sha


def verified_tree(directory, relative, rows):
    require(directory.is_dir() and directory.resolve() == directory, 'legacy_input_directory_invalid')
    prefix = relative.as_posix() + '/'
    expected = {key[len(prefix):]: row for key, row in rows.items() if key.startswith(prefix)}
    nodes = list(directory.rglob('*'))
    require(not any(path.is_symlink() for path in nodes)
            and {path.relative_to(directory).as_posix() for path in nodes if path.is_file()} == set(expected)
            and bool(expected), 'legacy_restore_file_set_changed')
    files = {name: regular(directory / name) for name in expected}
    require(all(sha(raw) == expected[name]['sha256'] and len(raw) == expected[name]['byteSize']
                for name, raw in files.items()), 'legacy_restore_file_changed')
    return files


def install_compiler(workspace):
    archive = subprocess.check_output(
        ['/usr/bin/git', '--no-replace-objects', 'archive', COMPILER, *COMPILER_PATHS],
        cwd=ROOT, env={'PATH': '/usr/bin:/bin', 'GIT_NO_LAZY_FETCH': '1',
                       'GIT_CONFIG_NOSYSTEM': '1', 'GIT_CONFIG_GLOBAL': os.devnull}, timeout=30)
    with tarfile.open(fileobj=io.BytesIO(archive)) as tar:
        files = {entry.name: tar.extractfile(entry).read() for entry in tar if entry.isfile()}
    require(sha(canonical({name: sha(raw) for name, raw in files.items()})) == COMPILER_FILES_SHA,
            'legacy_compiler_files_changed')
    for name, raw in files.items():
        target = workspace / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(raw)


COMPILER_RUN = """
import hashlib
import json
from pathlib import Path
import sys
sys.path.insert(0, str(Path.cwd()))
from courseware.tools import build
assert Path(build.__file__).resolve().is_relative_to(Path.cwd())
source, work, media, body_file = map(Path, sys.argv[1:])
body = json.loads(body_file.read_bytes())
stage = body['stage']
draft = build.prepare(source, work, stage_id=stage['id'], now_ms=stage['createdAt'])
voices = {a['id']: Path(a['audioUrl']).name for s in body['scenes']
          for a in s['actions'] if a['type'] == 'speech'}
for name in set(voices.values()):
    (work / 'media' / name).write_bytes((media / name).read_bytes())
finished = build.finish(draft, work, voices)
(work / 'legacy-result.json').write_text(json.dumps(finished, ensure_ascii=False))
"""


def replay_compiler(workspace, source, stage_id, created, body, media):
    require(body['stage']['id'] == stage_id and body['stage']['createdAt'] == created,
            'legacy_compiler_stage_changed')
    compiler = workspace / 'compiler'
    work = workspace / 'compiled'
    pcm = workspace / 'frozen-media'
    pcm.mkdir()
    prefix = f'/api/classroom-media/{stage_id}/media/'
    for scene in body['scenes']:
        for action in scene['actions']:
            if action['type'] == 'speech':
                url = action.get('audioUrl', '')
                require(url.startswith(prefix) and url[len(prefix):] in media, 'legacy_pcm_binding_changed')
    for name, raw in media.items():
        require(Path(name).name == name and Path(name).stem.endswith(sha(raw)), 'legacy_media_name_or_bytes_changed')
        (pcm / name).write_bytes(raw)
    body_path = workspace / 'frozen-body.json'
    body_path.write_bytes(canonical(body))
    install_compiler(compiler)
    subprocess.run([sys.executable, '-IB', '-c', COMPILER_RUN, str(source), str(work), str(pcm), str(body_path)],
                   cwd=compiler, env={'PATH': '/usr/bin:/bin'}, capture_output=True, check=True, timeout=60)
    require(canonical(json.loads(regular(work / 'legacy-result.json'))) == canonical(body),
            'legacy_compiler_body_changed')
    require({path.name: regular(path) for path in (work / 'media').iterdir()} == media,
            'legacy_compiler_media_changed')


def read_publication(repository, expected):
    with repository.transaction() as conn:
        if conn.dialect == 'postgresql':
            conn.execute('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY')
        build = repository.get_build(conn, expected['contentKey'])
        require(build and build['status'] == 'published' and build['part_index'] == 1,
                'legacy_release_not_currently_published')
        row = conn.execute('SELECT content_key FROM learning_textbook_course_builds '
                           'WHERE edition_id=? AND revision_id=? AND node_id=? AND part_index=1 AND status=?',
                           (build['edition_id'], build['revision_id'], build['node_id'], 'published')).fetchall()
        require([item['content_key'] for item in row] == [expected['contentKey']], 'legacy_release_not_current')
        scopes = conn.execute('SELECT content_key FROM course_storage_scopes WHERE classroom_id=?',
                              (expected['classroomId'],)).fetchall()
        require(any(item['content_key'] == expected['contentKey'] for item in scopes), 'legacy_release_not_registered')
        revision = repository.get_revision(conn, build['edition_id'], build['revision_id'])
        require(revision is not None, 'legacy_directory_not_current')
        manifest = repository.manifest(revision)
        course = conn.execute('SELECT id,version,content_json,status,quality_status,retired_at '
                              'FROM learning_courses WHERE id=? AND version=?',
                              (build['course_id'], build['course_version'])).fetchone()
    frozen = repository.parse(build['input_json'])
    review = repository.parse(build['review_json'])
    release = review['release']
    require(all(release.get(key) == value for key, value in (
        ('sha256', expected['releaseSha256']), ('classroomId', expected['classroomId']),
        ('contentKey', expected['contentKey']))) and frozen['contentKey'] == expected['contentKey']
        and course and course['status'] == 'published' and course['quality_status'] == 'released'
        and course['retired_at'] is None, 'legacy_publication_identity_changed')
    return frozen, review, manifest, repository.parse(course['content_json'])


def verify(workspace, package, source, expected, rows, index_sha, repository):
    from content.courseware_release import build_release
    from content.textbook_catalog import digest
    from services.courseware_publish_service import CoursewarePublishService

    published = read_publication(repository, expected)
    frozen, review, manifest, course = published
    package_files = verified_tree(package, package.relative_to(ROOT), rows)
    source_files = verified_tree(source, source.relative_to(ROOT), rows)
    source_root = workspace / 'source'
    stage_id = frozen['coursewareLight']['source']['stageId']
    require(isinstance(stage_id, str) and re.fullmatch('[A-Za-z0-9_-]{1,128}', stage_id),
            'legacy_source_stage_invalid')
    source_copy = source_root / stage_id
    package_copy = workspace / 'package'
    for folder, files in ((source_copy, source_files), (package_copy, package_files)):
        for name, raw in files.items():
            target = folder / name
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(raw)
    service = CoursewarePublishService(None, classroom_directory=workspace, manifest=manifest)
    inputs = service._inputs(package_copy, None, restored_source_root=source_root)
    prepared = build_release(inputs, published_replay=lambda *args: replay_compiler(workspace, *args))
    require(prepared['frozen'] == frozen and prepared['review'] == review
            and prepared['content_json'] == course and prepared['release']['sha256'] == expected['releaseSha256'],
            'legacy_rebuilt_publication_changed')
    require(read_publication(repository, expected) == published, 'legacy_publication_changed_during_verification')
    return {'schemaVersion': 'mira.courseware.published-legacy-replay.v1', 'ok': True, **expected,
            'compilerCommit': COMPILER, 'compilerFilesSha256': COMPILER_FILES_SHA,
            'archivePathIndexSha256': index_sha, 'sourceFiles': len(source_files),
            'bodySha256': digest(inputs['body']), 'mediaFiles': len(inputs['media']),
            'gates': {**prepared['frozen']['coursewareLight']['gates'], 'G8': {'passed': True}},
            'studentPlaybackTested': False, 'applied': False}


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    for flag in ('package', 'source', 'recovery'):
        parser.add_argument('--' + flag, required=True, type=Path)
    for flag in ('content-key', 'release-sha256'):
        parser.add_argument('--' + flag, required=True)
    parser.add_argument('--recovery-sha256', nargs=4, required=True,
                        metavar=('SCOPE', 'INDEX', 'MINIO', 'COS'))
    args = parser.parse_args(argv)
    try:
        from core.database import Database, DatabaseError
        from repositories.textbook_repository import TextbookRepository

        require(HEX.fullmatch(args.content_key) and HEX.fullmatch(args.release_sha256), 'legacy_identity_invalid')
        expected = {'contentKey': args.content_key, 'releaseSha256': args.release_sha256,
                    'classroomId': 'tbpub_' + args.content_key[:24]}
        paths = [(Path(os.path.abspath(path)), ROOT / parent) for path, parent in (
            (args.package, 'output/courseware-lessons'), (args.source, 'courseware/lessons'),
            (args.recovery, 'backend/data/course-storage/offload'))]
        require(all(path.resolve() == path and path != parent and path.is_relative_to(parent)
                    for path, parent in paths), 'legacy_input_outside_workspace')
        package, source, recovery = (path for path, _ in paths)
        require(recovery.name == args.content_key, 'legacy_recovery_directory_changed')
        rows, index_sha = pinned_recovery(recovery, expected, args.recovery_sha256)
        url = os.environ.get('APP_DATABASE_URL', '')
        require(urlsplit(url).scheme == 'postgresql' and urlsplit(url).hostname in ('localhost', '127.0.0.1', '::1'),
                'legacy_loopback_database_environment_required')
        task = Path(os.environ['MIRA_TASK_TMPDIR']).resolve(strict=True)
        require(task.is_dir() and not task.stat().st_mode & 0o077, 'legacy_private_task_required')
        with TemporaryDirectory(dir=task) as directory:
            result = verify(Path(directory), package, source, expected, rows, index_sha,
                            TextbookRepository(Database(url)))
        print(json.dumps(result, ensure_ascii=False))
        return 0
    except DatabaseError:
        print(json.dumps({'ok': False, 'error': 'legacy_database_read_failed'}))
        return 1
    except (OSError, ValueError, TypeError, KeyError, subprocess.SubprocessError) as exc:
        print(json.dumps({'ok': False, 'error': str(exc)}, ensure_ascii=False))
        return 1


if __name__ == '__main__':
    raise SystemExit(main())
