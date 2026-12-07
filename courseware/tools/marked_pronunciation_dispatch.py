"""Verify or dispatch a registered, lesson-bound pronunciation cue once.

The default verifies the sealed plan locally. A provider response proves only
delivery and WAV integrity. Neither this command nor its receipt certifies
pronunciation, allows formal use, or changes a course's media.
"""
import argparse
import hashlib
import json
from pathlib import Path
import re
import sys
import time

from courseware.tools import media_dispatch


ROOT = Path(__file__).resolve().parents[2]
if str(ROOT / 'backend') not in sys.path:
    sys.path.insert(0, str(ROOT / 'backend'))

from content import textbook_pinyin_pronunciation as registry
from content.textbook_catalog import digest
from core.errors import ApiError
from scripts.plan_textbook_pronunciation_cues import build_plan
from services import textbook_pronunciation_probe_generation as transport_tools


STATE_DIRECTORY = ROOT / 'output/courseware-production/marked-pronunciation-dispatch'
AUTH_SCHEMA = 'mira.courseware.marked-pronunciation-authorization.v1'
RECEIPT_SCHEMA = 'mira.courseware.marked-pronunciation-receipt.v1'
IDENTIFIER = re.compile(r'[a-z0-9-]{1,128}')
SHA = re.compile(r'[a-f0-9]{64}')


class MarkedDispatchError(ValueError):
    pass


def read_object(path, description):
    path = Path(path)
    if path.is_symlink() or not path.is_file():
        raise MarkedDispatchError(f'{description} must be a regular file')
    return transport_tools.parse_json(path.read_bytes(), description=description)


def validate_plan(plan, lesson):
    """Re-derive the entire provided artifact from the live approved registry."""
    lesson = Path(lesson)
    binding = plan.get('binding')
    if (not isinstance(binding, dict) or lesson.is_symlink() or not lesson.is_file()
            or lesson.name != 'lesson.json'):
        raise MarkedDispatchError('An exact authored lesson and plan are required')
    identity = read_object(lesson.parent / 'identity.json', 'editable lesson identity')
    for field in ('editionId', 'nodeId', 'gradeCode', 'subject'):
        if identity.get(field) != binding.get(field):
            raise MarkedDispatchError(f'Editable lesson identity differs on {field}')
    if identity.get('revisionId') != binding.get('alignmentRevisionId'):
        raise MarkedDispatchError('Editable lesson revision differs from the plan')
    lesson_hash = hashlib.sha256(lesson.read_bytes()).hexdigest()
    expected = build_plan(binding, teaching_revision=plan.get('teachingRevision'), lesson_sha256=lesson_hash)
    if transport_tools.json_bytes(plan) != transport_tools.json_bytes(expected):
        raise MarkedDispatchError('Sealed plan does not match the current lesson and registered provider')
    return registry.select_policy(binding)


def validate_authorization(authorization, plan, body_sha256, now_ms):
    if body_sha256 not in plan['requestsByProviderBodySha256']:
        raise MarkedDispatchError('Request is outside the sealed pronunciation plan')
    expected = {
        'schemaVersion': AUTH_SCHEMA, 'source': 'user-message',
        'planSha256': plan['planSha256'], 'binding': plan['binding'],
        'lessonSha256': plan['lessonSha256'], 'teachingRevision': plan['teachingRevision'],
        'policyVersion': plan['policyVersion'], 'provider': plan['provider'],
        'providerBodySha256': body_sha256, 'paidProviderCallsAuthorized': True,
        'maximumPostAttempts': 1, 'formalUseAllowed': False,
    }
    recorded = authorization.get('recordedAtMs')
    statement = authorization.get('statement')
    fields = {**expected, 'recordedAtMs': recorded, 'statement': statement}
    if (type(recorded) is not int or not 0 < recorded <= now_ms
            or not isinstance(statement, str) or not statement.strip()
            or transport_tools.json_bytes(authorization)
                != transport_tools.json_bytes({**fields, 'sha256': digest(fields)})):
        raise MarkedDispatchError('Owner authorization must bind this exact one-use request and lesson')


def _write_json(path, value):
    transport_tools.immutable_write(path, transport_tools.json_bytes(value))


def _present(path):
    return path.exists() or path.is_symlink()


def _scope(state_directory, binding):
    parts = (binding['editionId'], binding['alignmentRevisionId'], binding['nodeId'])
    if not all(IDENTIFIER.fullmatch(part) for part in parts):
        raise MarkedDispatchError('Invalid stable lesson scope')
    scope = state_directory.joinpath(*parts)
    for directory in (state_directory, *reversed(scope.parents[:2]), scope):
        if directory.is_symlink() or (directory.exists() and not directory.is_dir()):
            raise MarkedDispatchError('Marked pronunciation state must use real directories')
    return scope


def _read_successes(scope):
    request_ids = set()
    for entry in scope.iterdir():
        if not SHA.fullmatch(entry.name):
            continue
        if entry.is_symlink() or not entry.is_dir():
            raise MarkedDispatchError('Unsafe marked pronunciation request directory')
        receipt = entry / 'receipt.json'
        if not _present(receipt):
            raise MarkedDispatchError(f'Unsettled prior request {entry.name}; no new paid call is allowed')
        state = read_object(receipt, 'existing pronunciation receipt')
        provider_request_id = state.get('providerRequestId')
        if (state.get('schemaVersion') != RECEIPT_SCHEMA or state.get('providerBodySha256') != entry.name
                or state.get('status') != 'wav_verified_listening_pending'
                or not isinstance(provider_request_id, str) or provider_request_id in request_ids):
            raise MarkedDispatchError(f'Prior request {entry.name} has no accepted delivery; reconcile first')
        for field, name in (('providerResponseSha256', 'provider-response.json'), ('wavSha256', 'pronunciation.wav')):
            artifact = entry / name
            if artifact.is_symlink() or not artifact.is_file() or transport_tools.sha_bytes(artifact.read_bytes()) != state.get(field):
                raise MarkedDispatchError(f'Prior request {entry.name} evidence changed; reconcile first')
        request_ids.add(provider_request_id)
    return request_ids


def dispatch_once(plan, *, lesson, body_sha256, authorization, state_directory=STATE_DIRECTORY,
                  transport_factory=transport_tools.AliyunCosyVoiceProbeTransport.from_environment, now_ms=None):
    """Persist one scoped claim, then make one provider POST. Never retries."""
    policy = validate_plan(plan, lesson)
    validate_authorization(authorization, plan, body_sha256,
                           int(time.time() * 1000) if now_ms is None else now_ms)
    scope = _scope(Path(state_directory), plan['binding'])
    media_dispatch._require_disk_space(scope)
    with transport_tools._locked(scope, create=True) as directory:
        target = directory / body_sha256
        if _present(target):
            raise MarkedDispatchError('An exact body claim already exists; it will not be submitted again')
        prior_ids = _read_successes(directory)
        transport = transport_factory(policy)
        if transport.endpoint != transport_tools.provider_endpoint(policy):
            raise MarkedDispatchError('Provider transport does not match the registered endpoint')
        request = plan['requestsByProviderBodySha256'][body_sha256]
        body_bytes = transport_tools.json_bytes(request['body'])
        if transport_tools.sha_bytes(body_bytes) != body_sha256:
            raise MarkedDispatchError('Provider body hash differs from the plan')
        target.mkdir(mode=0o700)
        transport_tools._fsync_directory(directory)
        _write_json(target / 'sealed-plan.json', plan)
        _write_json(target / 'authorization.json', authorization)
        transport_tools.immutable_write(target / 'provider-request.json', body_bytes)
        base = {'schemaVersion': RECEIPT_SCHEMA, 'binding': plan['binding'], 'lessonSha256': plan['lessonSha256'],
                'planSha256': plan['planSha256'], 'providerBodySha256': body_sha256,
                'policyVersion': plan['policyVersion'], 'authorizationSha256': authorization['sha256'],
                'endpoint': transport.endpoint, 'postAttempts': 1, 'formalUseAllowed': False,
                'nativeSpeakerListeningRequired': True}
        _write_json(target / 'intent.json', {**base, 'status': 'post_claimed', 'createdAt': transport_tools._utc_iso()})
        return _one_provider_request(target, base, body_bytes, prior_ids, transport, policy['modelId'])


def _one_provider_request(target, base, body_bytes, prior_ids, transport, model):
    status = 'post_outcome_unknown'
    facts = {}
    try:
        raw = transport.post(body_bytes)
        # Preserve the response unchanged even if it does not prove success.
        transport_tools.immutable_write(target / 'provider-response.json', raw)
        facts['providerResponseSha256'] = transport_tools.sha_bytes(raw)
        response, url = transport_tools._validated_response(raw, model=model)
        request_id = response['request_id']
        if request_id in prior_ids:
            raise MarkedDispatchError('Provider reused an earlier request ID')
        facts['providerRequestId'] = request_id
        status = 'provider_success_wav_unverified'
        provider_wav = transport.download(url, model=model)
        transport_tools.immutable_write(target / 'provider-original.wav', provider_wav)
        wav, normalization = transport_tools.normalize_wav(provider_wav)
        transport_tools.immutable_write(target / 'pronunciation.wav', wav)
        facts.update(providerWavSha256=transport_tools.sha_bytes(provider_wav),
                     wavSha256=transport_tools.sha_bytes(wav), wavValidation=normalization)
        status = 'wav_verified_listening_pending'
    except transport_tools.ProviderRejected as exc:
        facts['httpStatus'] = exc.status
        if exc.response_sha256:
            facts['providerRejectionSha256'] = exc.response_sha256
        status = 'post_outcome_unknown' if exc.status >= 500 else 'provider_rejected'
    except Exception as exc:
        # Provider error strings can contain sensitive URLs. Keep only the
        # stable local type/code and conservatively hold every unmatched intent.
        facts['errorKind'] = type(exc).__name__
    result = {**base, **facts, 'status': status, 'recordedAt': transport_tools._utc_iso()}
    _write_json(target / 'receipt.json', result)
    if status != 'wav_verified_listening_pending':
        raise MarkedDispatchError(f'{status}; original claim retained, no further paid call is allowed')
    return result


def main(argv=None):
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--plan', type=Path, required=True)
    cli.add_argument('--lesson', type=Path, required=True)
    cli.add_argument('--dispatch-body', metavar='SHA256')
    cli.add_argument('--owner-authorization', type=Path)
    args = cli.parse_args(argv)
    if bool(args.dispatch_body) != bool(args.owner_authorization):
        cli.error('dispatch requires both an exact request hash and its owner authorization')
    try:
        plan = read_object(args.plan, 'sealed pronunciation plan')
        if args.dispatch_body:
            if not SHA.fullmatch(args.dispatch_body):
                raise MarkedDispatchError('Expected the full SHA-256 of one request body')
            result = dispatch_once(plan, lesson=args.lesson, body_sha256=args.dispatch_body,
                                   authorization=read_object(args.owner_authorization, 'owner authorization'))
        else:
            validate_plan(plan, args.lesson)
            result = {'status': 'plan_verified_no_dispatch', 'planSha256': plan['planSha256'],
                      'uniqueRequestBodyCount': plan['uniqueRequestBodyCount'], 'formalUseAllowed': False}
    except (ApiError, MarkedDispatchError, OSError, ValueError, media_dispatch.DispatchError,
            transport_tools.PronunciationProbeError) as exc:
        cli.exit(2, f'Marked pronunciation: {exc}\n')
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0


if __name__ == '__main__':
    sys.exit(main())
