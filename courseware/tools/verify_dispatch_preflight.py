"""Journal first-only independent review and reuse byte-identical settled batches.

The opt-in configuration names a pinned currentPlan, journalDirectory and
priorJournals. Each prior journal supplies pinned plan/body/notes files, its
mediaDirectory, journalDirectory and every journal JSON file in journalFiles.
Pins have path and sha256 fields. All paths are relative to the invocation cwd
or absolute. A journal is dedicated to one frozen review plan.
An earlier full plan that used runtime evidence must pin its original
runtimeSupplement manifest. The replay reads the portable bundle in place.
Full review may opt in to a narrower replay by naming the exact expected
fingerprints in partialQuizReplay. Every prior quiz plan must still be settled.
"""

from datetime import datetime, timezone
from hashlib import sha256
import json
import os
from pathlib import Path

from courseware.tools import verify


def _read_json(path):
    return json.loads(Path(path).read_bytes())


def _digest(path):
    return sha256(Path(path).read_bytes()).hexdigest()


def _pinned(pin):
    path = Path(pin['path'])
    if not path.is_file() or path.is_symlink() or _digest(path) != pin['sha256']:
        raise ValueError(f'Verification journal pin does not match: {path}')
    return path


def _create(path, data):
    with path.open('x', encoding='utf-8') as output:
        json.dump(data, output, ensure_ascii=False, indent=2)
        output.write('\n')
        output.flush()
        os.fsync(output.fileno())


def _now():
    return datetime.now(timezone.utc).isoformat()


def _fingerprint(request, images):
    return verify.body_hash({'kind': request['kind'], 'items': request['items'],
                             'prompt': request['prompt'], 'schema': verify._schema(request['kind']),
                             'attachmentSha256': images})


def _plan_rows(plan_path, body_path, notes_path, body, requests, model, effort):
    plan = _read_json(plan_path)
    if (plan['draftSha256'] != _digest(body_path) or plan['notesSha256'] != _digest(notes_path)
            or plan['model'] != model or plan['effort'] != effort
            or plan['speechContextVersion'] != verify.CURRENT_CONTEXT_VERSION
            or plan['inputSha256'] != verify.evidence_input_hash(body, requests)):
        raise ValueError(f'Exact verification plan does not match current inputs: {plan_path}')
    rows = []
    for index, (item, request) in enumerate(zip(plan['requests'], requests, strict=True), 1):
        images = [_digest(path) for path in request['images']]
        fingerprint = _fingerprint(request, images)
        if (item['index'] != index or item['kind'] != request['kind']
                or item['items'] != len(request['items']) or item['requestSha256'] != fingerprint
                or [attachment['sha256'] for attachment in item['attachments']] != images):
            raise ValueError(f'Exact verification request or attachment changed: {plan_path} batch {index}')
        rows.append((f'{index:02d}-{item["kind"]}-{fingerprint[:12]}', fingerprint, images, request))
    if len({fingerprint for _, fingerprint, _, _ in rows}) != len(rows):
        raise ValueError('Duplicate request fingerprints within one verification plan')
    return rows


def _journal_entries(directory, rows, plan_sha, model, effort):
    if directory.is_symlink():
        raise ValueError(f'Verification journal cannot be a symlink: {directory}')
    expected = set()
    entries = {}
    for stem, fingerprint, _, request in rows:
        intent, response, unknown = (directory / f'{stem}.{kind}.json'
                                     for kind in ('intent', 'response', 'unknown'))
        paths = (intent, response, unknown)
        expected.update(paths)
        if any(path.is_symlink() for path in paths):
            raise ValueError(f'Verification journal entry is a symlink: {stem}')
        if not intent.exists():
            if response.exists() or unknown.exists():
                raise ValueError(f'Verification receipt has no intent: {stem}')
            continue
        claim = _read_json(intent)
        if (claim.get('planSha256') != plan_sha or claim.get('requestSha256') != fingerprint
                or claim.get('model') != model or claim.get('effort') != effort):
            raise ValueError(f'Verification intent does not match frozen request: {stem}')
        if unknown.exists():
            if _read_json(unknown).get('requestSha256') != fingerprint or response.exists():
                raise ValueError(f'Inconsistent verification outcome: {stem}')
        if not response.exists():
            entries[fingerprint] = None
            continue
        saved = _read_json(response)
        if (saved.get('requestSha256') != fingerprint or saved.get('model') != model
                or saved.get('effort') != effort):
            raise ValueError(f'Verification response does not match frozen request: {stem}')
        verify._validate(request, saved['rawResponse'])
        entries[fingerprint] = (response, saved)
    if directory.exists() and set(directory.glob('*.json')) - expected:
        raise ValueError(f'Unmatched verification journal entries: {directory}')
    return entries


def _prior_entries(prior, model, effort):
    plan_path, body_path, notes_path = (_pinned(prior[name]) for name in ('plan', 'body', 'notes'))
    body = _read_json(body_path)
    if 'stage' not in body and 'body' in body and 'lines' in body:
        body = body['body']
    notes = _read_json(notes_path)
    scope = prior.get('requestScope', 'full')
    runtime_supplement = None
    if 'runtimeSupplement' in prior:
        if scope != 'full':
            raise ValueError('Prior runtime supplement requires a full verification plan')
        from courseware.tools import verify_runtime_supplement as runtime
        runtime_supplement = runtime.load_bundle(_pinned(prior['runtimeSupplement']), body, notes)
    requests = verify.build_requests(body, notes, media=prior['mediaDirectory'], teaching=True,
                                     strict_media=True, speech_context_version=verify.CURRENT_CONTEXT_VERSION,
                                     runtime_supplement=runtime_supplement)
    if scope == 'quiz':
        quiz = _quiz_requests(requests)
        prior_plan = _read_json(plan_path)
        planned = prior_plan['requests']
        if not quiz or [item.get('fullPlanIndex') for item in planned] != [index for index, _ in quiz]:
            raise ValueError('Prior quiz plan must cover all original quiz requests in stock order')
        if ('fullInputSha256' in prior_plan
                and quiz_plan(body_path, notes_path, body, requests, model=model, effort=effort) != prior_plan):
            raise ValueError('Prior quiz plan does not match all original stock verification inputs')
        requests = [request for _, request in quiz]
    elif scope != 'full':
        raise ValueError(f'Unsupported prior verification request scope: {scope}')
    rows = _plan_rows(plan_path, body_path, notes_path, body, requests, model, effort)
    directory = _pinned_journal(prior)
    entries = _journal_entries(directory, rows, _digest(plan_path), model, effort)
    if scope == 'quiz' and (len(entries) != len(rows) or any(value is None for value in entries.values())):
        raise ValueError('Prior quiz verification journal must settle every original quiz request')
    if 'runtimeSupplement' in prior and len(entries) != len(rows):
        raise ValueError('Prior runtime verification journal is missing planned requests')
    return entries


def _pinned_journal(record):
    directory = Path(record['journalDirectory'])
    pins = record['journalFiles']
    names = {_pinned(pin).resolve() for pin in pins}
    if (not directory.is_dir() or len(names) != len(pins)
            or names != {path.resolve() for path in directory.glob('*.json')}):
        raise ValueError(f'Pinned verification journal inventory is incomplete: {directory}')
    return directory


def _select_prior(fingerprint, prior_entries):
    matches = [entries[fingerprint] for entries in prior_entries if fingerprint in entries]
    if None in matches:
        raise ValueError(f'Verification request outcome unknown, no resend: {fingerprint}')
    if not matches:
        return None
    raw = sorted(matches[0][1]['rawResponse']['verdicts'], key=lambda verdict: verdict['id'])
    if any(sorted(saved['rawResponse']['verdicts'], key=lambda verdict: verdict['id']) != raw
           for _, saved in matches[1:]):
        raise ValueError(f'Conflicting settled verification responses: {fingerprint}')
    return matches[0]


def run_guarded(config_path, body_path, notes_path, body, requests, *, model, effort, runner=None):
    """Validate all pinned plans and journals before any new provider send."""
    config = _read_json(config_path)
    plan_path = _pinned(config['currentPlan'])
    rows = _plan_rows(plan_path, body_path, notes_path, body, requests, model, effort)
    return _run_config(config, plan_path, rows, model, effort, runner=runner, strict_quiz=True)


def _quiz_requests(requests):
    return [(index, request) for index, request in enumerate(requests, 1)
            if request['kind'] in ('question_solve', 'question_analysis')]


def quiz_plan(body_path, notes_path, body, requests, *, model, effort):
    quiz = _quiz_requests(requests)
    if not quiz:
        raise ValueError('Stock verification plan has no quiz requests')
    rows = []
    for index, (full_index, request) in enumerate(quiz, 1):
        attachments = [{'sha256': _digest(path)} for path in request['images']]
        rows.append({'index': index, 'fullPlanIndex': full_index, 'kind': request['kind'],
                     'items': len(request['items']), 'attachments': attachments,
                     'requestSha256': _fingerprint(request, [attachment['sha256'] for attachment in attachments])})
    return {'draftSha256': _digest(body_path), 'notesSha256': _digest(notes_path),
            'model': model, 'effort': effort, 'speechContextVersion': verify.CURRENT_CONTEXT_VERSION,
            'inputSha256': verify.evidence_input_hash(body, [request for _, request in quiz]),
            'fullInputSha256': verify.evidence_input_hash(body, requests), 'requests': rows}


def run_guarded_quiz(config_path, body_path, notes_path, body, requests, *, model, effort, runner=None):
    config = _read_json(config_path)
    plan_path = _pinned(config['currentPlan'])
    if _read_json(plan_path) != quiz_plan(body_path, notes_path, body, requests, model=model, effort=effort):
        raise ValueError('Exact quiz plan does not match all current stock verification inputs')
    quiz = [request for _, request in _quiz_requests(requests)]
    rows = _plan_rows(plan_path, body_path, notes_path, body, quiz, model, effort)
    _run_config(config, plan_path, rows, model, effort, runner=runner)
    return len(rows)


def delta_manifest(plan, body_path, notes_path, requests, stock_hashes, *, scope):
    rows = []
    for request, stock_hash in zip(requests, stock_hashes, strict=True):
        pictures = [plan.pictures[path] for path in request['images']]
        rows.append({'kind': request['kind'], 'requestSha256': _fingerprint(request, pictures),
                     'deltaRequestSha256': stock_hash, 'attachmentSha256': pictures})
    return {
        'scope': scope, 'draftSha256': _digest(body_path), 'notesSha256': _digest(notes_path),
        'inputSha256': plan.input_sha256, 'model': plan.model, 'effort': plan.effort,
        'requests': rows,
    }


def _delta_rows(manifest, requests):
    rows = []
    for index, (item, request) in enumerate(zip(manifest['requests'], requests, strict=True), 1):
        pictures = [_digest(path) for path in request['images']]
        fingerprint = _fingerprint(request, pictures)
        if (item['kind'] != request['kind'] or item['requestSha256'] != fingerprint
                or item['attachmentSha256'] != pictures):
            raise ValueError('Frozen delta request or attachment changed')
        rows.append((f'{index:02d}-{item["kind"]}-{fingerprint[:12]}', fingerprint, pictures, request))
    if len({fingerprint for _, fingerprint, _, _ in rows}) != len(rows):
        raise ValueError('Duplicate delta request fingerprints')
    return rows


def run_delta_guarded(config, manifest, requests, *, prior_quiz_manifest=None):
    plan_path = _pinned(config['currentPlan'])
    if _read_json(plan_path) != manifest:
        raise ValueError('Exact delta journal plan does not match current stock inputs')
    rows = _delta_rows(manifest, requests)
    prior = config.get('priorQuizJournal')
    quiz_entries = []
    if prior is not None:
        prior_plan = _pinned(prior['plan'])
        if manifest['scope'] != 'final' or prior_quiz_manifest is None or _read_json(prior_plan) != prior_quiz_manifest:
            raise ValueError('Prior quiz journal does not match the original stock delta')
        quiz = [(item, request) for item, request in zip(manifest['requests'], requests, strict=True)
                if item['kind'] in ('question_solve', 'question_analysis')]
        if [item for item, _ in quiz] != prior_quiz_manifest['requests']:
            raise ValueError('Prior quiz rows differ from the final stock delta')
        prior_rows = _delta_rows(prior_quiz_manifest, [request for _, request in quiz])
        directory = _pinned_journal(prior)
        if directory.resolve() == Path(config['journalDirectory']).resolve():
            raise ValueError('Final delta journal must differ from the prior quiz journal')
        entries = _journal_entries(directory, prior_rows, _digest(prior_plan), manifest['model'], manifest['effort'])
        if set(entries) != {fingerprint for _, fingerprint, _, _ in prior_rows}:
            raise ValueError('Prior quiz journal is missing planned requests')
        quiz_entries.append(entries)
    return _run_config(config, plan_path, rows, manifest['model'], manifest['effort'], extra_priors=quiz_entries)


def _resolve_replays(config, plan_path, rows, model, effort, *, extra_priors=(), strict_quiz=False):
    expected_partial = config.get('partialQuizReplay')
    if 'partialQuizReplay' in config and (
            not strict_quiz or not isinstance(expected_partial, list) or not expected_partial
            or any(not isinstance(value, str) or len(value) != 64
                   or any(char not in '0123456789abcdef' for char in value) for value in expected_partial)
            or len(set(expected_partial)) != len(expected_partial)):
        raise ValueError('Invalid exact partial quiz replay fingerprints')
    directory = Path(config['journalDirectory'])
    priors = config['priorJournals']
    if any(Path(prior['journalDirectory']).resolve() == directory.resolve() for prior in priors):
        raise ValueError('The current verification journal must differ from prior journals')
    current = _journal_entries(directory, rows, _digest(plan_path), model, effort)
    previous = list(extra_priors)
    current_quiz = {fingerprint for _, fingerprint, _, request in rows
                    if request['kind'] in ('question_solve', 'question_analysis')}
    quiz_replays = set()
    for prior in priors:
        entries = _prior_entries(prior, model, effort)
        if prior.get('requestScope') == 'quiz':
            quiz_replays.update(entries.keys() & current_quiz)
            if (strict_quiz and expected_partial is None
                    and 'fullInputSha256' in _read_json(_pinned(prior['plan']))
                    and set(entries) != current_quiz):
                raise ValueError('Prior quiz requests differ from the final stock plan')
        previous.append(entries)
    if expected_partial is not None and (set(expected_partial) != quiz_replays or quiz_replays == current_quiz):
        raise ValueError('Partial quiz replay does not match the exact settled overlap')
    resolved = {fingerprint: _select_prior(fingerprint, [*previous, current])
                for _, fingerprint, _, _ in rows}
    return current, resolved


def _run_config(config, plan_path, rows, model, effort, *, runner=None, extra_priors=(), strict_quiz=False):
    current, resolved = _resolve_replays(config, plan_path, rows, model, effort,
                                         extra_priors=extra_priors, strict_quiz=strict_quiz)
    plan_sha = _digest(plan_path)
    directory = Path(config['journalDirectory'])
    directory.mkdir(parents=True, exist_ok=True)
    runner = runner or verify.default_runner
    verdicts = []
    for stem, fingerprint, expected_images, request in rows:
        match = resolved[fingerprint]
        if [_digest(path) for path in request['images']] != expected_images:
            raise ValueError(f'Verification attachment changed before dispatch: {stem}')
        intent = {'planSha256': plan_sha, 'requestSha256': fingerprint, 'model': model, 'effort': effort}
        if match is not None:
            path, saved = match
            raw = saved['rawResponse']
            if fingerprint not in current:
                origin = {'path': str(path), 'sha256': _digest(path)}
                intent.update(settledReuseRecordedAt=_now(), dispatchStatus='not_dispatched', origin=origin)
                _create(directory / f'{stem}.intent.json', intent)
                _create(directory / f'{stem}.response.json', {**intent, 'rawResponse': raw})
        else:
            verify._check_review_disk_space()
            _create(directory / f'{stem}.intent.json', {**intent, 'requestedAt': _now()})
            try:
                raw = runner(request['prompt'], verify._schema(request['kind']), model, effort,
                             request['images'], attempts=1)
            except Exception as exc:
                _create(directory / f'{stem}.unknown.json', {
                    'requestSha256': fingerprint, 'recordedAt': _now(), 'retryAllowed': False,
                    'errorType': type(exc).__name__, 'error': str(exc)[-350:]})
                raise
            _create(directory / f'{stem}.response.json', {**intent, 'rawResponse': raw, 'returnedAt': _now()})
        verdicts.extend(verify._validate(request, raw))
    return verdicts
