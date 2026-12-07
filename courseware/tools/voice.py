import argparse
import base64
import hashlib
import json
import re
import struct
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from contextvars import ContextVar
from pathlib import Path
from threading import Lock


class VoiceError(Exception):
    pass


# Seconds to wait before each retry; the speech service answers 429 when several lessons are voiced at once.
RETRY_DELAYS = (1, 4, 10, 25)
_DISPATCH_POST = ContextVar('courseware_voice_dispatch_post', default=None)


def _payload_sha256(payload):
    return hashlib.sha256(json.dumps(
        payload, ensure_ascii=False, sort_keys=True, separators=(',', ':'),
        allow_nan=False).encode('utf-8')).hexdigest()


@contextmanager
def _recorded_post_scope(claim_path, url, payload):
    """Permit only the exact transport whose dispatch claim is already durable."""
    digest = _payload_sha256(payload)
    try:
        claim = json.loads(Path(claim_path).read_bytes())
    except (OSError, ValueError) as exc:
        raise VoiceError('media_dispatch_required', 'A persisted dispatch claim is required before TTS.') from exc
    if (not isinstance(claim, dict)
            or claim.get('schemaVersion') != 'mira.courseware.media-dispatch.v1'
            or claim.get('url') != url or claim.get('payload') != payload
            or claim.get('payloadSha256') != digest
            or not isinstance(claim.get('claimedAt'), str)):
        raise VoiceError('media_dispatch_required', 'The dispatch claim must bind this exact TTS request.')
    token = _DISPATCH_POST.set((url, digest))
    try:
        yield
    finally:
        _DISPATCH_POST.reset(token)


def default_post(url, payload):
    if _DISPATCH_POST.get() != (url, _payload_sha256(payload)):
        raise VoiceError('media_dispatch_required',
                         'Run courseware.tools.media_dispatch for missing voice media; this CLI only reuses cached clips.')
    request = urllib.request.Request(
        url, data=json.dumps(payload).encode('utf-8'),
        headers={'Content-Type': 'application/json'}, method='POST',
    )
    with urllib.request.urlopen(request, timeout=180) as response:
        return response.status, response.read()


def _wav_bytes(body):
    try:
        answer = json.loads(body)
        encoded = answer['data']['base64'] if 'data' in answer else answer['base64']
        return base64.b64decode(encoded, validate=True)
    except (ValueError, TypeError, KeyError, AttributeError) as exc:
        raise ValueError(f'invalid TTS response: {exc}') from exc


def _validate_wav(data):
    """Validate the PCM clip and return its actual whole-millisecond duration, rounded up."""
    if len(data) < 12 or data[:4] != b'RIFF' or data[8:12] != b'WAVE':
        raise VoiceError('wav_invalid', 'expected RIFF/WAVE header')
    offset = 12
    fmt = None
    while offset + 8 <= len(data):
        chunk_id = data[offset:offset + 4]
        size = struct.unpack_from('<I', data, offset + 4)[0]
        start = offset + 8
        if chunk_id == b'data':
            if fmt is None:
                break
            tag, channels, rate, _, _, bits = struct.unpack_from('<HHIIHH', fmt)
            if tag == 0xfffe:
                if len(fmt) < 40 or fmt[24:40] != bytes.fromhex('0100000000001000800000aa00389b71'):
                    raise VoiceError('wav_invalid', 'expected PCM subformat')
            elif tag != 1:
                raise VoiceError('wav_invalid', 'expected PCM format')
            if channels not in (1, 2) or not 8000 <= rate <= 48000 or bits != 16:
                raise VoiceError('wav_invalid', 'unsupported PCM format')
            payload = min(size, len(data) - start)
            frame_size = channels * 2
            if payload % frame_size or not 0.3 <= payload / (rate * frame_size) <= 60:
                raise VoiceError('wav_invalid', 'invalid PCM payload length or duration')
            samples_per_second = rate * frame_size
            return (payload * 1000 + samples_per_second - 1) // samples_per_second
        if start + size > len(data):
            break
        if chunk_id == b'fmt ':
            if size < 16:
                raise VoiceError('wav_invalid', 'truncated fmt chunk')
            fmt = data[start:start + size]
        offset = start + size + (size & 1)
    raise VoiceError('wav_invalid', 'missing fmt or data chunk')


def _write_cache(cache_path, cache):
    """Replace the cache atomically so an interrupted batch keeps prior progress."""
    cache_path.parent.mkdir(parents=True, exist_ok=True)
    temporary = cache_path.with_name(cache_path.name + '.tmp')
    temporary.write_text(
        json.dumps(cache, ensure_ascii=False, sort_keys=True, indent=1) + '\n',
        encoding='utf-8',
    )
    temporary.replace(cache_path)


def _validate_lines(lines, jobs):
    voices = json.loads(Path(__file__).with_name('voices.json').read_text(encoding='utf-8'))
    allowed = {voice for group in voices.values() for voice in group}
    if not isinstance(lines, list) or not isinstance(jobs, int) or isinstance(jobs, bool) or jobs < 1:
        raise VoiceError('line_invalid', 'lines must be a list and jobs must be positive')
    seen = set()
    for line in lines:
        if not isinstance(line, dict):
            raise VoiceError('line_invalid', 'line must be an object')
        line_id, text, voice = line.get('id'), line.get('text'), line.get('voice')
        if (not isinstance(line_id, str) or not re.fullmatch(r'[A-Za-z0-9_-]+', line_id)
                or line_id in seen or not isinstance(text, str) or not text.strip()):
            raise VoiceError('line_invalid', f'invalid or duplicate line: {line_id}')
        if not isinstance(voice, str) or voice not in allowed:
            raise VoiceError('voice_unknown', str(voice))
        seen.add(line_id)


def _tts_payload(line):
    return {'text': line['text'], 'audioId': line['id'],
            'ttsProviderId': 'qwen-tts', 'ttsModelId': 'qwen3-tts-flash',
            'ttsVoice': line['voice']}


def _cache_key(line):
    return f"{line['id']}|{line['voice']}|{line['text']}"


def _cached_name(line, media_dir, cache, *, require_pcm=False):
    name = cache.get(_cache_key(line))
    pattern = rf"tts-{re.escape(line['id'])}-([0-9a-f]{{64}})\.wav"
    match = re.fullmatch(pattern, name) if isinstance(name, str) else None
    if not match:
        return None
    try:
        data = (media_dir / name).read_bytes()
        if hashlib.sha256(data).hexdigest() != match.group(1):
            return None
        if require_pcm:
            _validate_wav(data)
    except (OSError, VoiceError):
        return None
    return name


def voice_lines(lines, media_dir, *, post, cache_path,
                endpoint='http://127.0.0.1:3100', jobs=4, sleep=time.sleep, stop_on_error=False):
    _validate_lines(lines, jobs)
    if stop_on_error and jobs != 1:
        raise VoiceError('arguments_invalid', 'stopping on voice errors requires one job')
    media_dir, cache_path = Path(media_dir), Path(cache_path)
    try:
        cache = json.loads(cache_path.read_text(encoding='utf-8'))
        if not isinstance(cache, dict):
            cache = {}
    except (OSError, ValueError):
        cache = {}
    files, pending = {}, []
    for line in lines:
        name = _cached_name(line, media_dir, cache)
        if name:
            files[line['id']] = name
        else:
            pending.append((line, _cache_key(line)))
    reused = len(files)
    cache_lock = Lock()
    attempts = 1 if stop_on_error else len(RETRY_DELAYS) + 1

    def record(item):
        line, key = item
        payload = _tts_payload(line)
        data = None
        error = None
        for attempt in range(attempts):
            try:
                status, body = post(endpoint.rstrip('/') + '/api/generate/tts', payload)
                if status != 200:
                    raise ValueError(f'HTTP {status}')
                data = _wav_bytes(body)
                _validate_wav(data)
                break
            except Exception as exc:
                if isinstance(exc, VoiceError) and exc.args[0] == 'media_dispatch_required':
                    raise
                data = None
                error = f'{exc.args[0]}: {exc.args[1]}' if isinstance(exc, VoiceError) else str(exc)
                if attempt + 1 < attempts:
                    sleep(RETRY_DELAYS[attempt])
        if data is None:
            return key, None, error

        name = f"tts-{line['id']}-{hashlib.sha256(data).hexdigest()}.wav"
        try:
            media_dir.mkdir(parents=True, exist_ok=True)
            target = media_dir / name
            temporary = media_dir / ('.' + name + '.tmp')
            temporary.write_bytes(data)
            temporary.replace(target)
            with cache_lock:
                cache[key] = name
                files[line['id']] = name
                _write_cache(cache_path, cache)
            for old in media_dir.glob(f"tts-{line['id']}-*.wav"):
                if old.name != name and re.fullmatch(
                        rf"tts-{re.escape(line['id'])}-[0-9a-f]{{64}}\.wav", old.name):
                    try:
                        old.unlink()
                    except OSError:
                        pass
            return key, name, None
        except Exception as exc:
            return key, None, str(exc)

    if stop_on_error:
        outcomes = []
        for item in pending:
            outcome = record(item)
            outcomes.append(outcome)
            _, _, error = outcome
            if error is not None:
                break
    else:
        with ThreadPoolExecutor(max_workers=jobs) as executor:
            outcomes = list(executor.map(record, pending))
    failures = []
    for (line, _), (key, name, error) in zip(pending, outcomes):
        if error is not None:
            failures.append(f"{line['id']}: {error}")
    with cache_lock:
        _write_cache(cache_path, cache)
    if failures:
        raise VoiceError('tts_failed', '; '.join(failures))
    return {'voiced': len(pending), 'reused': reused,
            'files': {line['id']: files[line['id']] for line in lines}}


def main(argv=None):
    parser = argparse.ArgumentParser(description='Record lesson lines as WAV clips')
    parser.add_argument('--lines', required=True)
    parser.add_argument('--media-dir', required=True)
    parser.add_argument('--cache', required=True)
    parser.add_argument('--endpoint', default='http://127.0.0.1:3100')
    parser.add_argument('--jobs', type=int, default=4)
    args = parser.parse_args(argv)
    try:
        try:
            lines = json.loads(Path(args.lines).read_text(encoding='utf-8'))
        except (OSError, ValueError) as exc:
            raise VoiceError('line_invalid', str(exc)) from exc
        result = voice_lines(lines, args.media_dir, post=default_post, cache_path=args.cache,
                             endpoint=args.endpoint, jobs=args.jobs)
    except VoiceError as exc:
        print(f'{exc.args[0]}: {exc.args[1]}', file=sys.stderr)
        return 1
    print(f"voiced {result['voiced']}, reused {result['reused']}")
    return 0


if __name__ == '__main__':
    sys.exit(main())
