"""Compose exact, previously successful TTS receipts locally; never dispatch requests.

Paths in the pinned v1 manifest are absolute or relative to the repository root.
Verification is the default. --apply writes only an exclusively owned new work
directory, which can subsequently be resumed with the identical manifest.
A hard exit before the initial owner manifest is complete leaves an unowned
directory: verification rejects it instead of silently adopting that path.
Bindings may explicitly set receiptKind="authorized_retry" for a same-lesson
native 0002 success; the original 500 and frozen once-only authorization are
verified and archived separately. This mode never permits text normalization.
"""
import argparse
import base64
from contextlib import contextmanager
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import sys
from urllib.parse import urlsplit
import uuid

from courseware.tools import voice


ROOT = Path(__file__).resolve().parents[2]
SCHEMA = 'mira.courseware.voice-compose-plan.v1'
RECEIPT_SCHEMA = 'mira.courseware.media-dispatch.v1'
HEX = re.compile(r'[0-9a-f]{64}')


class ComposeError(Exception):
    pass


def _fail(code, detail):
    raise ComposeError(code, str(detail))


def _sha(data):
    return hashlib.sha256(data).hexdigest()


def _canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'),
                      allow_nan=False).encode('utf-8')


def _json(raw):
    def unique(pairs):
        value = {}
        for key, item in pairs:
            if key in value:
                _fail('duplicate_json_key', key)
            value[key] = item
        return value
    try:
        return json.loads(raw, object_pairs_hook=unique,
                          parse_constant=lambda value: _fail('nonfinite_json', value))
    except (ValueError, UnicodeError) as exc:
        _fail('json_invalid', exc)


def _fields(value, keys, label):
    if not isinstance(value, dict) or set(value) != set(keys):
        _fail('manifest_invalid', label)


def _hash(value):
    if not isinstance(value, str) or not HEX.fullmatch(value):
        _fail('hash_invalid', value)
    return value


def _path(value, root):
    if not isinstance(value, str) or not value or '..' in Path(value).parts:
        _fail('path_invalid', value)
    path = Path(value)
    path = path if path.is_absolute() else root / path
    path = Path(os.path.abspath(path))
    for component in reversed((path, *path.parents)):
        if component.is_symlink():
            _fail('symlink_forbidden', component)
    return path


def _read(path, expected):
    _hash(expected)
    try:
        fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW)
        with os.fdopen(fd, 'rb') as stream:
            if not stat.S_ISREG(os.fstat(stream.fileno()).st_mode):
                _fail('source_not_file', path)
            raw = stream.read()
    except OSError as exc:
        _fail('source_unreadable', f'{path}: {exc}')
    if _sha(raw) != expected:
        _fail('source_hash_mismatch', path)
    return raw


def _overlap(a, b):
    return a.is_relative_to(b) or b.is_relative_to(a)


def _authorized_retry(attempt, lesson, root):
    """Read one native, explicitly authorized 500 -> 200 chain without posting."""
    from courseware.tools.media_dispatch import RecordedPost, DispatchError

    base = attempt.parent.parent
    if (attempt.name != '0002' or attempt.parent.name != 'attempts'
            or not HEX.fullmatch(base.name) or base.parent.name != 'requests'
            or base.parent.parent.name != '.media-dispatch'):
        _fail('authorized_retry_chain_invalid', attempt)
    work = base.parent.parent.parent
    paths = [base / 'claim.json', base / 'response.json',
             attempt / 'claim.json', attempt / 'response.json']
    for path in paths:
        _path(str(path), root)
    snapshots = {path: path.read_bytes() for path in paths}
    original = _json(snapshots[paths[0]])
    selected = _json(snapshots[paths[2]])
    prior_response = _json(snapshots[paths[1]])
    if (not isinstance(original, dict) or original.get('schemaVersion') != RECEIPT_SCHEMA
            or not isinstance(selected, dict) or not isinstance(prior_response, dict)
            or any(key in original for key in ('retryReason', 'previousAttempt'))
            or prior_response.get('schemaVersion') != RECEIPT_SCHEMA):
        _fail('authorized_retry_chain_invalid', attempt)
    if selected.get('retryReason') != 'explicit_owner_authorization':
        _fail('authorized_retry_required', attempt)

    def no_network(*args, **kwargs):
        _fail('network_forbidden', attempt)

    try:
        _path(str(work / '.media-dispatch' / 'owner.json'), root)
        reader = RecordedPost(work, post=no_network, health_get=no_network)
        if reader.lesson != lesson:
            _fail('authorized_retry_lesson_mismatch', work)
        latest, number = reader._latest_attempt(
            base, original['url'], original['payload'], base.name)
        prior_status, _ = reader._read_attempt(base, original['url'], original['payload'], base.name)
        status, _ = reader._read_attempt(attempt, original['url'], original['payload'], base.name)
        if latest != attempt or number != 2 or prior_status != 500 or status != 200:
            _fail('authorized_retry_not_settled_latest', attempt)
    except (DispatchError, KeyError, ValueError, TypeError, OSError) as exc:
        _fail('authorized_retry_chain_invalid', exc)
    for path, snapshot in snapshots.items():
        _read(path, _sha(snapshot))
    # Snapshot the original unknown and its frozen authorization, never relabel
    # the successful retry as an initial response.
    archive = {'initial/claim.json': snapshots[paths[0]],
               'initial/response.json': snapshots[paths[1]],
               'authorization.json': base64.b64decode(selected['authorizationRawBase64'], validate=True)}
    return work, base.name, archive


def _prepare(manifest_path, manifest_sha256, root):
    manifest_path = _path(str(manifest_path), root)
    raw = _read(manifest_path, manifest_sha256)
    plan = _json(raw)
    _fields(plan, ('schemaVersion', 'lesson', 'lines', 'draft', 'destination', 'bindings'), 'plan')
    if (plan['schemaVersion'] != SCHEMA or not isinstance(plan['lesson'], str)
            or not re.fullmatch(r'[a-z0-9][a-z0-9-]*', plan['lesson'])):
        _fail('manifest_invalid', 'schemaVersion or lesson')
    frozen, inputs = {}, [manifest_path]
    source_works = set()
    for kind in ('lines', 'draft'):
        item = plan[kind]
        _fields(item, ('path', 'sha256'), kind)
        path = _path(item['path'], root)
        frozen[kind] = _read(path, item['sha256'])
        inputs.append(path)
        source_works.add(path.parent)
    lines, draft = _json(frozen['lines']), _json(frozen['draft'])
    try:
        voice._validate_lines(lines, 1)
    except voice.VoiceError as exc:
        _fail('lines_invalid', exc)
    if not isinstance(draft, dict) or _canonical(draft.get('lines')) != _canonical(lines):
        _fail('draft_lines_mismatch', 'draft.lines must equal the complete frozen lines')
    indexed = {line['id']: line for line in lines}
    if not isinstance(plan['bindings'], list):
        _fail('manifest_invalid', 'bindings')
    files, cache, evidence, seen = {}, {}, [], set()
    for binding in plan['bindings']:
        if (not isinstance(binding, dict) or not {'targetId', 'source'} <= set(binding)
                or set(binding) - {'targetId', 'source', 'textMatch', 'receiptKind'}):
            _fail('manifest_invalid', 'binding')
        retry = binding.get('receiptKind') == 'authorized_retry'
        if 'receiptKind' in binding and not retry:
            _fail('receipt_kind_invalid', binding['receiptKind'])
        match_mode = binding.get('textMatch', 'strict')
        if 'textMatch' in binding and match_mode != 'english_internal_apostrophe':
            _fail('text_match_invalid', match_mode)
        if retry and match_mode != 'strict':
            _fail('authorized_retry_exact_text_required', binding['targetId'])
        target = binding['targetId']
        if not isinstance(target, str) or target not in indexed or target in seen:
            _fail('target_invalid_or_duplicate', target)
        seen.add(target)
        source = binding['source']
        _fields(source, ('claim', 'claimSha256', 'response', 'responseSha256', 'wavSha256'), 'source')
        claim_path, response_path = (_path(source[key], root) for key in ('claim', 'response'))
        attempt = claim_path.parent
        retry_archive = {}
        if retry:
            if claim_path.name != 'claim.json' or response_path != attempt / 'response.json':
                _fail('authorized_retry_chain_invalid', claim_path)
            work, receipt_digest, retry_archive = _authorized_retry(attempt, plan['lesson'], root)
            source_works.add(work)
            inputs.extend((attempt.parent.parent / 'claim.json', attempt.parent.parent / 'response.json'))
        elif (claim_path.name != 'claim.json' or response_path != attempt / 'response.json'
                or not HEX.fullmatch(attempt.name) or attempt.parent.name != 'requests'
                or attempt.parent.parent.name != '.media-dispatch'):
            _fail('initial_receipt_required', claim_path)
        else:
            receipt_digest = attempt.name
            source_works.add(attempt.parent.parent.parent)
        inputs.extend((claim_path, response_path))
        claim_raw = _read(claim_path, source['claimSha256'])
        response_raw = _read(response_path, source['responseSha256'])
        claim, response = _json(claim_raw), _json(response_raw)
        if (not isinstance(claim, dict) or not isinstance(response, dict)
                or claim.get('schemaVersion') != RECEIPT_SCHEMA
                or response.get('schemaVersion') != RECEIPT_SCHEMA
                or (not retry and any(key in claim for key in ('retryReason', 'previousAttempt')))):
            _fail('receipt_invalid', target)
        payload, url = claim.get('payload'), claim.get('url')
        if not isinstance(payload, dict) or not isinstance(url, str):
            _fail('receipt_invalid', target)
        try:
            parsed = urlsplit(url)
            valid_url = (not any(char.isspace() or ord(char) < 32 for char in url)
                         and parsed.scheme in ('http', 'https') and parsed.hostname and parsed.port != 0
                         and parsed.path == '/api/generate/tts' and not parsed.query
                         and not parsed.fragment and not parsed.username and not parsed.password)
        except ValueError:
            valid_url = False
        digest = _sha(_canonical(payload))
        if (not valid_url or claim.get('payloadSha256') != digest or receipt_digest != digest
                or response.get('url') != url or response.get('payloadSha256') != digest):
            _fail('receipt_identity_mismatch', target)
        source_id = payload.get('audioId')
        if not isinstance(source_id, str) or not re.fullmatch(r'[A-Za-z0-9_-]+', source_id):
            _fail('source_audio_id_invalid', target)
        target_payload = voice._tts_payload(indexed[target])
        source_settings = {k: v for k, v in payload.items() if k not in ('audioId', 'text')}
        target_settings = {k: v for k, v in target_payload.items() if k not in ('audioId', 'text')}
        source_text, target_text = payload.get('text'), target_payload['text']
        same_text = isinstance(source_text, str) and source_text == target_text
        if match_mode == 'english_internal_apostrophe':
            normalize = lambda text: re.sub(r"(?<=[A-Za-z])\u2019(?=[A-Za-z])", "'", text)
            same_text = (isinstance(source_text, str) and source_text != target_text
                         and normalize(source_text) == normalize(target_text))
        if not same_text or _canonical(source_settings) != _canonical(target_settings):
            _fail('text_or_settings_mismatch', target)
        if (type(response.get('httpStatus')) is not int or response['httpStatus'] != 200
                or response.get('outcome', 'http_success') != 'http_success'):
            _fail('source_not_http_200', target)
        try:
            body = base64.b64decode(response['bodyBase64'], validate=True)
            if (response.get('bodySha256') != _sha(body)
                    or type(response.get('bodyBytes')) is not int or response['bodyBytes'] != len(body)):
                _fail('response_body_mismatch', target)
            pcm = voice._wav_bytes(body)
            voice._validate_wav(pcm)
        except (ValueError, KeyError, TypeError, voice.VoiceError) as exc:
            _fail('source_pcm_invalid', f'{target}: {exc}')
        if _sha(pcm) != _hash(source['wavSha256']):
            _fail('wav_hash_mismatch', target)
        name = f'tts-{target}-{_sha(pcm)}.wav'
        cache[voice._cache_key(indexed[target])] = name
        files['media/' + name] = pcm
        archive = '.voice-compose/sources/' + source['claimSha256']
        for leaf, data in [('claim.json', claim_raw), ('response.json', response_raw), *retry_archive.items()]:
            key = archive + '/' + leaf
            if key in files and files[key] != data:
                _fail('source_archive_collision', key)
            files[key] = data
        evidence.append({'targetId': target, 'targetPayloadSha256': _sha(_canonical(target_payload)),
                         'source': source, 'sourceAudioId': source_id, 'sourcePayloadSha256': digest,
                         'textMatch': match_mode, 'sourceTextSha256': _sha(source_text.encode('utf-8')),
                         'targetTextSha256': _sha(target_text.encode('utf-8')),
                         'sourceUrl': url, 'archive': archive, 'wavFile': 'media/' + name})
        if retry:
            evidence[-1].update(receiptKind='authorized_retry', attempt='0002',
                                originalUnknownPreserved=True,
                                authorizationSha256=_sha(retry_archive['authorization.json']))
    destination = _path(plan['destination'], root)
    if destination == root or any(_overlap(destination, work) for work in source_works):
        _fail('destination_source_overlap', destination)
    if any(path.is_relative_to(destination) for path in inputs):
        _fail('destination_input_overlap', destination)
    missing = [line['id'] for line in lines if line['id'] not in seen]
    result = {'lesson': plan['lesson'], 'destination': str(destination), 'providerCalls': 0,
              'totalLines': len(lines), 'boundLines': len(seen), 'missingIds': missing,
              'allLinesBound': not missing, 'manifestSha256': manifest_sha256}
    files.update({'lines.json': frozen['lines'], 'draft.json': frozen['draft'],
                  'voice-cache.json': (json.dumps(cache, ensure_ascii=False, sort_keys=True, indent=1) + '\n').encode(),
                  '.voice-compose/manifest.json': raw,
                  '.voice-compose/provenance.json': _canonical({**result, 'bindings': evidence}) + b'\n',
                  '.voice-compose/complete.json': _canonical({**result, 'status': 'selected_bindings_materialized'}) + b'\n'})
    return destination, files, result


def _check_destination(destination, files):
    if not destination.exists():
        if not destination.parent.is_dir():
            _fail('destination_parent_missing', destination.parent)
        return
    if destination.is_symlink() or (destination / '.voice-compose').is_symlink():
        _fail('symlink_forbidden', destination)
    owner = destination / '.voice-compose/manifest.json'
    if not owner.is_file() or owner.is_symlink() or owner.read_bytes() != files['.voice-compose/manifest.json']:
        _fail('destination_not_owned', f'{destination}: foreign owner or incomplete initial owner publication')
    allowed_dirs = {str(parent) for name in files for parent in Path(name).parents if str(parent) != '.'}
    allowed_dirs.add('.voice-compose/staging')
    for parent, dirs, names in os.walk(destination, followlinks=False):
        for name in dirs + names:
            path = Path(parent) / name
            relative = path.relative_to(destination).as_posix()
            if path.is_symlink():
                _fail('symlink_forbidden', path)
            if path.is_dir():
                if relative not in allowed_dirs:
                    _fail('destination_foreign_entry', relative)
            elif relative == '.voice-compose/lock':
                if not path.is_file() or path.stat().st_size:
                    _fail('destination_foreign_entry', relative)
            elif path.parent == destination / '.voice-compose/staging':
                # Only interrupted files belonging to this pinned plan can be
                # removed later, after acquiring the destination lock.
                if not re.fullmatch(r'\.pending-[0-9a-f]{32}', name) or not path.is_file():
                    _fail('destination_foreign_entry', relative)
                partial = path.read_bytes()
                if not any(data.startswith(partial) for data in files.values()):
                    _fail('destination_foreign_entry', relative)
            elif relative not in files or not path.is_file() or path.read_bytes() != files[relative]:
                _fail('destination_collision', relative)


def _publish(path, data, temporary_dir):
    if path.exists():
        if path.is_symlink() or not path.is_file() or path.read_bytes() != data:
            _fail('destination_collision', path)
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    staging = temporary_dir / 'staging'
    staging.mkdir(mode=0o700, exist_ok=True)
    temporary = staging / ('.pending-' + uuid.uuid4().hex)
    try:
        with temporary.open('xb') as stream:
            stream.write(data)
            stream.flush()
            os.fsync(stream.fileno())
        os.link(temporary, path)
        fd = os.open(path.parent, os.O_RDONLY)
        try:
            os.fsync(fd)
        finally:
            os.close(fd)
    finally:
        temporary.unlink(missing_ok=True)


@contextmanager
def _lock(destination, files):
    if not destination.exists():
        destination.mkdir(mode=0o700)
        metadata = destination / '.voice-compose'
        metadata.mkdir(mode=0o700)
        # Establish ownership before any resumable staging files exist. An
        # incomplete initial marker is intentionally not adoptable.
        with (metadata / 'manifest.json').open('xb') as stream:
            stream.write(files['.voice-compose/manifest.json'])
            stream.flush()
            os.fsync(stream.fileno())
        directory_fd = os.open(metadata, os.O_RDONLY)
        try:
            os.fsync(directory_fd)
        finally:
            os.close(directory_fd)
    _check_destination(destination, files)
    fd = os.open(destination / '.voice-compose/lock', os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600)
    try:
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            _fail('destination_locked', destination)
        yield
    finally:
        os.close(fd)


def compose(manifest_path, manifest_sha256, *, apply=False, root=ROOT):
    root = Path(root).resolve()
    destination, files, result = _prepare(manifest_path, manifest_sha256, root)
    _check_destination(destination, files)
    if apply:
        with _lock(destination, files):
            _check_destination(destination, files)
            metadata = destination / '.voice-compose'
            staging = metadata / 'staging'
            # The lock and full destination check above prove these UUID
            # remnants are this plan's interrupted local publications.
            if staging.exists():
                for path in staging.iterdir():
                    path.unlink()
            # Complete is last, and missing input lines remain explicit in it.
            for name, data in files.items():
                if name != '.voice-compose/complete.json':
                    _publish(destination / name, data, metadata)
            _publish(metadata / 'complete.json', files['.voice-compose/complete.json'], metadata)
    return {**result, 'mode': 'apply' if apply else 'verify'}


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--manifest', required=True)
    parser.add_argument('--manifest-sha256', required=True)
    parser.add_argument('--apply', action='store_true')
    args = parser.parse_args(argv)
    try:
        print(json.dumps(compose(args.manifest, args.manifest_sha256, apply=args.apply), ensure_ascii=False))
    except (ComposeError, OSError, ValueError) as exc:
        print(f'{type(exc).__name__}: {exc}', file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
