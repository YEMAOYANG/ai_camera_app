"""Full-line marked voice planning, guarded first requests, and playback proof.

Planning and proof checking are offline. Only explicit first-batch dispatch
with exact scoped authorization can contact the registered provider.
"""
import argparse
from collections import defaultdict
import hashlib
import json
import os
from pathlib import Path
import shutil
import tempfile
import time
from dataclasses import dataclass

from courseware.tools import build, game_audio, marked_pronunciation_dispatch as marked


PLAN_SCHEMA = 'mira.courseware.marked-classroom-line-plan.v1'
APPROVAL_SCHEMA = 'mira.courseware.marked-classroom-first-batch-authorization.v1'
LISTENING_SCHEMA = 'mira.courseware.marked-classroom-native-listening.v1'
BUNDLE_NAME = 'marked-classroom-voice'
RECORD_FILES = ('intent.json', 'authorization.json', 'receipt.json', 'provider-request.json',
                'provider-response.json', 'provider-original.wav', 'pronunciation.wav')


@dataclass(frozen=True)
class ValidatedPlayback:
    """Result of validating this exact body, with prerecorded provenance."""
    body_sha256: str
    marked_actions: frozenset
    playback_metadata: dict


def planned_playback(source, draft_path, teaching_revision):
    plan = make_plan(source, draft_path, teaching_revision)
    draft = marked.read_object(draft_path, 'compiled draft')
    return ValidatedPlayback(marked.digest(draft['body']), frozenset(
        (row['sceneId'], row['actionId']) for row in plan['rows'] if row['symbols']), {})


def fail(message):
    raise marked.MarkedDispatchError(message)


def recorded_voice_gender(profile):
    entries = marked.read_object(Path(__file__).with_name('marked-recorded-voices.v1.json'),
                                 'recorded voice registry')['voices']
    return next((entry['gender'] for entry in entries if entry['profile'] == profile), None)


def sealed(record):
    return {**record, 'sha256': marked.digest(record)}


def file_sha(path):
    path = Path(path)
    if not path.is_file() or path.is_symlink():
        fail('Expected a regular voice evidence file')
    return hashlib.sha256(path.read_bytes()).hexdigest()


def plan_for_draft(draft, binding, author_sha, teaching_revision):
    policy = marked.registry.select_policy(binding)
    version = policy['policyVersion']
    body = draft['body']
    stage = body['stage']
    agents = {agent['id']: agent for agent in stage['generatedAgentConfigs']}
    teachers = [agent for agent in agents.values() if agent['role'] == 'teacher']
    if len(teachers) != 1:
        fail('The marked lesson must have exactly one teacher')
    teacher = teachers[0]['id']
    game_aliases = defaultdict(list)
    for reference in game_audio.cue_speech_references(body):
        game_aliases[reference['speechId']].append([reference['targetSceneId'], reference['cueId']])
    quiz_aliases = defaultdict(list)
    for quiz, action in draft['questionAudio'].items():
        quiz_aliases[action].append(quiz)
    actions = [(scene['id'], action) for scene in body['scenes'] for action in scene['actions']
               if action['type'] == 'speech']
    if len({action['id'] for _, action in actions}) != len(actions) or {
            action['id']: action['text'] for _, action in actions} != {
                line['id']: line['text'] for line in draft['lines']}:
        fail('Compiled speech inventory does not match its recording lines')
    rows, requests = [], {}
    for scene, action in actions:
        action_id = action['id']
        if action.get('agentId', teacher) != teacher:
            fail('This one-voice plan does not authorize using the teacher voice for another speaker')
        text = action['text']
        symbols = marked.registry.pronunciation_symbols(text, policy_version=version)
        profile = marked.registry.provider_pronunciation(text, policy_version=version)
        body_sha = profile['providerBodySha256']
        request = marked.registry.provider_body(text, policy_version=version)
        requests.setdefault(body_sha, request)
        rows.append({'sceneId': scene, 'actionId': action_id, 'sourceText': text,
                     'textSha256': profile['sourceTextSha256'], 'providerBodySha256': body_sha,
                     'ssmlSha256': profile['ssmlSha256'],
                     'symbols': [symbol['symbol'] for symbol in symbols],
                     'gameAliases': game_aliases[action_id], 'quizAliases': quiz_aliases[action_id]})
    if not any(row['symbols'] for row in rows):
        fail('This classroom has no registered phonics instruction')
    return sealed({'schemaVersion': PLAN_SCHEMA, 'binding': binding, 'teachingRevision': teaching_revision,
                   'lessonSha256': author_sha, 'draftSha256': marked.digest(draft), 'stageId': stage['id'],
                   'policyVersion': version, 'policySha256': marked.digest(policy),
                   'recordedVoice': {'providerId': policy['providerId'], 'modelId': policy['modelId'],
                                     'voiceId': policy['voiceId']},
                   'teacherAgentId': teacher, 'rows': rows, 'requestsBySha256': requests,
                   'formalUseAllowed': False})


def make_plan(source, draft_path, teaching_revision):
    source, draft_path = Path(source), Path(draft_path)
    if not marked.IDENTIFIER.fullmatch(teaching_revision):
        fail('Expected the exact teaching revision')
    identity = marked.read_object(source / 'identity.json', 'editable identity')
    scope = {field: identity.get(field) for field in ('editionId', 'nodeId', 'gradeCode', 'subject')}
    scope['alignmentRevisionId'] = identity.get('revisionId')
    draft = marked.read_object(draft_path, 'saved compiler draft')
    stage = draft['body']['stage']
    try:
        with tempfile.TemporaryDirectory(prefix='mira-marked-recompile-') as temp:
            actual = build.prepare(source, temp, stage_id=stage['id'], now_ms=stage['createdAt'])
    except build.BuildError as exc:
        fail(f'Editable marked lesson did not compile: {exc}')
    if marked.digest(actual) != marked.digest(draft):
        fail('Saved draft does not reproduce from the exact current lesson')
    return plan_for_draft(draft, scope, file_sha(source / 'lesson.json'), teaching_revision)


def verify_first_batch_approval(plan, approval, *, now_ms):
    """One exact scope approval can cover all listed first attempts, never a retry."""
    hashes = approval.get('requestBodySha256s')
    recorded = approval.get('recordedAtMs')
    statement = approval.get('statement')
    if (not isinstance(hashes, list) or not hashes or not all(isinstance(item, str) for item in hashes)
            or hashes != sorted(set(hashes)) or not set(hashes) <= set(plan['requestsBySha256'])
            or type(recorded) is not int or not 0 < recorded <= now_ms
            or not isinstance(statement, str) or not statement.strip()):
        fail('Expected exact approved first-request scope')
    expected = {
        'schemaVersion': APPROVAL_SCHEMA, 'source': 'user-message',
        'statement': statement, 'recordedAtMs': recorded, 'binding': plan['binding'],
        'planSha256': plan['sha256'], 'requestBodySha256s': hashes,
        'maximumAttemptsPerBody': 1, 'firstRequestsOnly': True,
    }
    if marked.transport_tools.json_bytes(approval) != marked.transport_tools.json_bytes(sealed(expected)):
        fail('Approval is not bound to this exact first-only plan')
    return frozenset(hashes)


def dispatch_first_batch(plan, approval, *, state_directory=marked.STATE_DIRECTORY,
                         transport_factory=marked.transport_tools.AliyunCosyVoiceProbeTransport.from_environment,
                         reserve=None, now_ms):
    """Post only approved untouched bodies; a failure holds every later item."""
    hashes = verify_first_batch_approval(plan, approval, now_ms=now_ms)
    policy = marked.registry.select_policy(plan['binding'])
    if marked.digest(policy) != plan['policySha256'] or policy['policyVersion'] != plan['policyVersion']:
        fail('Marked voice policy changed before dispatch')
    for body_sha in hashes:
        request = marked.transport_tools.json_bytes(plan['requestsBySha256'][body_sha])
        if marked.transport_tools.sha_bytes(request) != body_sha:
            fail('Approved provider request bytes do not match their hash')
    scope = marked._scope(Path(state_directory), plan['binding'])
    space = lambda: marked.media_dispatch._require_disk_space(scope)
    space()
    if reserve is None:
        # Use the same process-wide TTS capacity allocation as ordinary
        # courseware. The lock name is not the external HTTPS destination.
        reserve = lambda: marked.media_dispatch.post_slot(
            marked.media_dispatch.DEFAULT_ENDPOINT + '/api/generate/tts', check=space)
    results = []
    listening_bodies = {row['providerBodySha256'] for row in plan['rows'] if row['symbols']}
    with marked.transport_tools._locked(scope, create=True) as directory:
        prior_ids = marked._read_successes(directory)
        pending = []
        for body_sha in plan['requestsBySha256']:
            if body_sha not in hashes:
                continue
            target = directory / body_sha
            if not marked._present(target):
                pending.append((body_sha, target))
                continue
            saved = marked.read_object(target / 'receipt.json', 'prior full-line receipt')
            if saved.get('planSha256') != plan['sha256'] or saved.get('authorizationSha256') != approval['sha256']:
                fail('This approved body has another prior provenance; reconcile it before continuing')
            results.append({'providerBodySha256': body_sha, 'status': 'already_settled_no_post'})
        if not pending:
            return results
        transport = transport_factory(policy)
        if transport.endpoint != marked.transport_tools.provider_endpoint(policy):
            fail('Provider transport does not match the registered endpoint')
        for body_sha, target in pending:
            with reserve():
                space()
                target.mkdir(mode=0o700)
                marked.transport_tools._fsync_directory(directory)
                body_bytes = marked.transport_tools.json_bytes(plan['requestsBySha256'][body_sha])
                marked._write_json(target / 'sealed-plan.json', plan)
                marked._write_json(target / 'authorization.json', approval)
                marked.transport_tools.immutable_write(target / 'provider-request.json', body_bytes)
                base = {'schemaVersion': marked.RECEIPT_SCHEMA, 'binding': plan['binding'],
                        'lessonSha256': plan['lessonSha256'], 'planSha256': plan['sha256'],
                        'providerBodySha256': body_sha, 'policyVersion': plan['policyVersion'],
                        'authorizationSha256': approval['sha256'], 'endpoint': transport.endpoint,
                        'postAttempts': 1, 'formalUseAllowed': False,
                        'nativeSpeakerListeningRequired': body_sha in listening_bodies}
                marked._write_json(target / 'intent.json', {**base, 'status': 'post_claimed',
                                                            'createdAt': marked.transport_tools._utc_iso()})
                result = marked._one_provider_request(target, base, body_bytes, prior_ids, transport, policy['modelId'])
                prior_ids.add(result['providerRequestId'])
                results.append(result)
    return results


def _evidence_by_action(plan, evidence, now_ms):
    if (evidence.get('schemaVersion') != LISTENING_SCHEMA or evidence.get('planSha256') != plan['sha256']
            or set(evidence) != {'schemaVersion', 'planSha256', 'rows', 'sha256'}
            or evidence['sha256'] != marked.digest({k:v for k,v in evidence.items() if k != 'sha256'})):
        fail('Listening evidence does not identify this exact recording plan')
    expected = {(row['sceneId'], row['actionId']): row for row in plan['rows']}
    found = {}
    if not isinstance(evidence['rows'], list):
        fail('Listening rows are missing')
    for proof in evidence['rows']:
        key = (proof['sceneId'], proof['actionId'])
        row = expected.get(key)
        heard = proof.get('nativeListening')
        if (key in found or row is None or proof['textSha256'] != row['textSha256']
                or proof['providerBodySha256'] != row['providerBodySha256']
                or not marked.SHA.fullmatch(proof['wavSha256'])
                or not marked.SHA.fullmatch(proof['providerReceiptSha256'])
                or not isinstance(proof['providerRequestId'], str) or not proof['providerRequestId'].strip()):
            fail('Provider/audio evidence is missing, stale, or duplicate')
        if row['symbols'] and (not isinstance(heard, dict) or heard.get('verdict') != 'accepted'
                or heard.get('method') != 'human listened to exact full WAV'
                or any(not isinstance(heard.get(field), str) or not heard[field].strip()
                       for field in ('reviewer', 'finding'))
                or type(heard.get('atMs')) is not int or not 0 < heard['atMs'] <= now_ms):
            fail('Listening evidence is missing, stale, duplicate, or not accepted')
        found[key] = proof
    if found.keys() != expected.keys():
        fail('Evidence does not cover every final full recording')
    return found


def verify_classroom(plan, evidence, draft, final_body, media_dir, receipt_store, *, now_ms):
    """Verify rendered speech aliases and exact received WAV, preserving native decisions."""
    if marked.digest(draft) != plan['draftSha256'] or final_body['stage']['id'] != plan['stageId']:
        fail('Final classroom is not bound to the planned compiler draft')
    proofs = _evidence_by_action(plan, evidence, now_ms)
    media_dir = Path(media_dir)
    game_audio.verify_recordings(final_body)
    final_game_aliases = defaultdict(list)
    for reference in game_audio.cue_speech_references(final_body):
        final_game_aliases[reference['speechId']].append([reference['targetSceneId'], reference['cueId']])
    actions = {(scene['id'], action['id']): action for scene in final_body['scenes']
               for action in scene['actions'] if action['type'] == 'speech'}
    if actions.keys() != proofs.keys() or len(actions) != sum(
            action['type'] == 'speech' for scene in final_body['scenes'] for action in scene['actions']):
        fail('Final classroom has missing or ambiguous speech')
    stage = final_body['stage']['id']
    quizzes = {question['id']: question for scene in final_body['scenes'] if scene['type'] == 'quiz'
               for question in scene['content']['questions']}
    files = {}
    for row in plan['rows']:
        key = (row['sceneId'], row['actionId'])
        action, proof = actions[key], proofs[key]
        filename = f'tts-{row["actionId"]}-{proof["wavSha256"]}.wav'
        url = f'/api/classroom-media/{stage}/media/{filename}'
        if (action['text'] != row['sourceText'] or action.get('audioUrl') != url or action.get('audioId') != url
                or file_sha(media_dir / filename) != proof['wavSha256']):
            fail(f'Final PCM or action changed: {row["actionId"]}')
        _verify_provider_receipt(plan, row, proof, Path(receipt_store), now_ms)
        for quiz in row['quizAliases']:
            if quizzes[quiz].get('questionAudioUrl') != url:
                fail(f'Quiz {quiz} does not use the reviewed recording')
        if final_game_aliases[row['actionId']] != row['gameAliases']:
            fail(f'Game cue aliases changed: {row["actionId"]}')
        files[row['actionId']] = filename
    with tempfile.TemporaryDirectory(prefix='mira-marked-final-', dir=media_dir.parent) as temp:
        work = Path(temp)
        (work / 'media').mkdir()
        for filename in files.values():
            os.link(media_dir / filename, work / 'media' / filename)
        if marked.digest(build.finish(draft, work, files)) != marked.digest(final_body):
            fail('Final classroom does not reproduce through stock audio compilation')
    return sealed({'status': 'exact_voice_playback_binding_verified', 'planSha256': plan['sha256'],
                   'listeningSha256': evidence['sha256'], 'bodySha256': marked.digest(final_body),
                   'verifiedActionCount': len(actions), 'formalUseAllowed': False})


def _verify_provider_receipt(plan, row, proof, store, now_ms):
    directory = store / proof['providerBodySha256']
    if directory.is_symlink():
        fail('Provider evidence must use the stable request directory')
    path = directory / 'receipt.json'
    receipt = marked.read_object(path, 'final recording provider receipt')
    intent = marked.read_object(directory / 'intent.json', 'final recording provider intent')
    authorization = marked.read_object(directory / 'authorization.json', 'first-batch authorization')
    allowed = verify_first_batch_approval(plan, authorization, now_ms=now_ms)
    response_bytes = (directory / 'provider-response.json').read_bytes()
    response, _ = marked.transport_tools._validated_response(
        response_bytes, model=plan['recordedVoice']['modelId'])
    provider_wav = directory / 'provider-original.wav'
    pcm, validation = marked.transport_tools.normalize_wav(provider_wav.read_bytes())
    if (file_sha(path) != proof['providerReceiptSha256']
            or receipt.get('schemaVersion') != marked.RECEIPT_SCHEMA
            or receipt.get('binding') != plan['binding'] or receipt.get('planSha256') != plan['sha256']
            or receipt.get('lessonSha256') != plan['lessonSha256']
            or receipt.get('policyVersion') != plan['policyVersion']
            or receipt.get('status') != 'wav_verified_listening_pending'
            or receipt.get('formalUseAllowed') is not False
            or receipt.get('nativeSpeakerListeningRequired') is not bool(row['symbols'])
            or receipt.get('providerBodySha256') != row['providerBodySha256']
            or row['providerBodySha256'] not in allowed
            or receipt.get('authorizationSha256') != authorization['sha256']
            or receipt.get('providerRequestId') != proof['providerRequestId']
            or receipt.get('providerRequestId') != response['request_id']
            or intent.get('status') != 'post_claimed'
            or any(intent.get(field) != receipt.get(field) for field in (
                'schemaVersion', 'binding', 'planSha256', 'lessonSha256', 'policyVersion',
                'providerBodySha256', 'authorizationSha256', 'endpoint', 'postAttempts',
                'formalUseAllowed', 'nativeSpeakerListeningRequired'))
            or type(receipt.get('postAttempts')) is not int or receipt['postAttempts'] != 1
            or not marked.SHA.fullmatch(receipt.get('authorizationSha256', ''))
            or file_sha(provider_wav) != receipt.get('providerWavSha256')
            or validation != receipt.get('wavValidation')
            or marked.transport_tools.sha_bytes(pcm) != proof['wavSha256']
            or receipt.get('wavSha256') != proof['wavSha256']
            or file_sha(directory / 'provider-request.json') != row['providerBodySha256']
            or file_sha(directory / 'provider-response.json') != receipt.get('providerResponseSha256')
            or file_sha(directory / 'pronunciation.wav') != proof['wavSha256']):
        fail(f'Provider provenance differs: {row["actionId"]}')


def _plain_dir(directory):
    if directory.is_symlink() or not directory.is_dir():
        fail(f'Marked classroom evidence directory is missing or unsafe: {directory.name}')
    return directory


def _entry_names(directory, expected):
    if {entry.name for entry in _plain_dir(directory).iterdir()} != set(expected):
        fail(f'Marked classroom evidence inventory changed: {directory.name}')


def validate_bundle(bundle, body, media, *, identity, trusted_source=None, source_root=None, now_ms):
    """Independently reconstruct an attached publication bundle from exact source."""
    bundle = Path(bundle)
    _entry_names(bundle, ('draft.json', 'listening.json', 'receipts'))
    stage = body['stage']['id']
    if not marked.IDENTIFIER.fullmatch(stage):
        fail('Marked release must keep its exact editable-source stage ID')
    source = _plain_dir(Path(source_root) if source_root is not None else marked.media_dispatch.SOURCE_ROOT) / stage
    if trusted_source is not None and source.resolve() != Path(trusted_source).resolve():
        fail('Marked release does not bind the selected editable source')
    if source.is_symlink() or not source.is_dir():
        fail('Marked release requires an exact trusted editable lesson')
    plan = make_plan(source, bundle / 'draft.json', identity['teachingRevision'])
    expected = {'editionId': identity['editionId'], 'alignmentRevisionId': identity['revisionId'],
                'nodeId': identity['nodeId']}
    if any(plan['binding'][field] != value for field, value in expected.items()):
        fail('Marked voice proof belongs to a different textbook lesson')
    receipts = bundle / 'receipts'
    _entry_names(receipts, plan['requestsBySha256'])
    for body_sha in plan['requestsBySha256']:
        _entry_names(receipts / body_sha, RECORD_FILES)
    evidence = marked.read_object(bundle / 'listening.json', 'native listening record')
    draft = marked.read_object(bundle / 'draft.json', 'compiled draft')
    verified = verify_classroom(plan, evidence, draft, body, media, receipts, now_ms=now_ms)
    profile = plan['recordedVoice']
    roles = [agent for agent in body['stage']['generatedAgentConfigs'] if agent['id'] == plan['teacherAgentId']]
    if len(roles) != 1:
        fail('Marked classroom recording teacher changed')
    metadata = {
        'schemaVersion': 'mira.courseware.marked-recorded-voice.v1',
        'bodySha256': verified['bodySha256'],
        'planSha256': plan['sha256'],
        'listeningSha256': evidence['sha256'],
        'teacherAgentId': plan['teacherAgentId'],
        'preRecordedVoice': profile,
        'dynamicVoiceConfiguration': roles[0]['voiceConfig'],
        'actionCount': len(plan['rows']),
        'markedActionCount': sum(bool(row['symbols']) for row in plan['rows']),
    }
    return ValidatedPlayback(metadata['bodySha256'], frozenset(
        (row['sceneId'], row['actionId']) for row in plan['rows'] if row['symbols']), metadata)


def copy_bundle(bundle, destination):
    """Copy only the previously checked exact evidence inventory."""
    bundle = _plain_dir(Path(bundle))
    destination.mkdir()
    for name in ('draft.json', 'listening.json'):
        shutil.copyfile(bundle / name, destination / name)
    (destination / 'receipts').mkdir()
    for receipt in _plain_dir(bundle / 'receipts').iterdir():
        target = destination / 'receipts' / receipt.name
        target.mkdir()
        for name in RECORD_FILES:
            shutil.copyfile(receipt / name, target / name)


def main(argv=None):
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--source', type=Path, required=True)
    cli.add_argument('--draft', type=Path, required=True)
    cli.add_argument('--teaching-revision', required=True)
    cli.add_argument('--verify-classroom', type=Path)
    cli.add_argument('--listening', type=Path)
    cli.add_argument('--receipt-store', type=Path)
    cli.add_argument('--first-batch-authorization', type=Path, help='explicitly dispatch only the approved first bodies')
    args = cli.parse_args(argv)
    if any((args.verify_classroom, args.listening, args.receipt_store)) and not all(
            (args.verify_classroom, args.listening, args.receipt_store)):
        cli.error('Classroom verification requires the body, listening record, and provider receipt store')
    if args.first_batch_authorization and args.verify_classroom:
        cli.error('Run dispatch and offline verification separately')
    try:
        plan = make_plan(args.source, args.draft, args.teaching_revision)
        result = plan
        if args.first_batch_authorization:
            identity = plan['stageId']
            if (args.source.resolve() != (marked.media_dispatch.SOURCE_ROOT / identity).resolve()
                    or args.source.is_symlink()):
                fail('First dispatch requires the exact trusted editable lesson')
            results = dispatch_first_batch(plan, marked.read_object(args.first_batch_authorization, 'batch approval'),
                                           now_ms=int(time.time() * 1000))
            result = {'planSha256': plan['sha256'], 'requests': results, 'formalUseAllowed': False}
        elif args.verify_classroom:
            result = verify_classroom(
                plan, marked.read_object(args.listening, 'native listening evidence'),
                marked.read_object(args.draft, 'draft'), marked.read_object(args.verify_classroom, 'classroom body'),
                args.verify_classroom.parent / 'media', args.receipt_store, now_ms=int(time.time() * 1000))
    except (OSError, ValueError, TypeError, AttributeError, KeyError, build.BuildError,
            marked.MarkedDispatchError, marked.ApiError, marked.media_dispatch.DispatchError,
            marked.transport_tools.PronunciationProbeError) as exc:
        cli.exit(2, f'Marked classroom voice: {exc}\n')
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
