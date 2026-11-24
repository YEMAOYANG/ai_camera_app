"""Validate and freeze owner decisions on findings in an unchanged independent review."""
from dataclasses import dataclass
from datetime import datetime
from hashlib import sha256
import json
from pathlib import Path
import re


SCHEMA = 'mira.courseware.g7-owner-decisions.v1'
FILENAME = 'g7-owner-decisions.json'
EVIDENCE_FILENAME = 'verification-evidence.json'
REVIEWED_BODY_FILENAME = 'verification-source-body.json'
ORIGINAL_VERIFICATION_FILENAME = 'verification-original.json'
IDENTITY_FIELDS = ('editionId', 'revisionId', 'nodeId', 'teachingRevision')
FILE_HASH_FIELDS = {
    'body': 'bodyFileSha256', 'notes': 'notesFileSha256',
    'verification': 'verificationFileSha256', 'evidence': 'verificationEvidenceFileSha256',
}
ORIGINAL_FILE_HASH_FIELDS = {'sourceBody': 'verificationSourceBodyFileSha256',
                             'originalVerification': 'verificationOriginalFileSha256'}
KINDS = {'speech', 'unsolved', 'answer', 'picture', 'skill', 'teaching', 'analysis'}
SHA = re.compile(r'[a-f0-9]{64}\Z')


@dataclass(frozen=True)
class OwnerAdjudication:
    record: dict
    record_file_sha256: str
    remaining: tuple
    original_verification: dict | None


def _require(condition, code):
    if not condition:
        raise ValueError(code)


def _nonblank(value):
    return isinstance(value, str) and bool(value.strip())


def issue_sha256(issue):
    """Hash the exact JSON value so null and the literal text 'null' remain distinct."""
    return sha256(json.dumps(issue, ensure_ascii=False, separators=(',', ':'), allow_nan=False).encode('utf-8')).hexdigest()


def _timestamp(value):
    try:
        stamp = datetime.fromisoformat(value)
        if stamp.utcoffset() is not None:
            return stamp
    except (ValueError, TypeError):
        pass
    raise ValueError('g7_owner_decision_time_invalid')


def remaining_disagreements(record, verification, identity):
    """Check scope and exact issue identities. This is also usable on a frozen release."""
    fields = {'schemaVersion', 'identity', 'files', 'decisions'}
    _require(isinstance(record, dict) and fields <= record.keys() <= fields | {'verificationBatchSize'}
             and record['schemaVersion'] == SCHEMA, 'g7_owner_decisions_invalid')
    if 'verificationBatchSize' in record:
        batch_size = record['verificationBatchSize']
        _require(type(batch_size) is int and batch_size >= 1, 'g7_owner_decision_batch_size_invalid')
    scope = record['identity']
    _require(isinstance(scope, dict) and scope.keys() == set(IDENTITY_FIELDS)
             and all(_nonblank(value) for value in scope.values())
             and isinstance(identity, dict) and scope == {key: identity.get(key) for key in IDENTITY_FIELDS},
             'g7_owner_decision_scope_changed')
    hashes = record['files']
    required_hashes = set(FILE_HASH_FIELDS.values())
    _require(isinstance(hashes, dict) and hashes.keys() in (required_hashes, required_hashes | set(ORIGINAL_FILE_HASH_FIELDS.values()))
             and all(isinstance(value, str) and SHA.fullmatch(value) for value in hashes.values()),
             'g7_owner_decision_file_hashes_invalid')
    _require(isinstance(verification, dict) and verification.get('schemaVersion') == 'mira.courseware.verification.v1',
             'g7_owner_decision_verification_invalid')
    original = verification.get('disagreements')
    _require(isinstance(original, list) and bool(original), 'g7_owner_decisions_require_disagreements')
    findings = {}
    for issue in original:
        _require(isinstance(issue, dict) and issue.keys() == {'kind', 'id', 'issue'}
                 and isinstance(issue['kind'], str) and issue['kind'] in KINDS and _nonblank(issue['id'])
                 and (issue['issue'] is None or isinstance(issue['issue'], str)),
                 'g7_owner_decision_verification_invalid')
        key = issue['kind'], issue['id'], issue_sha256(issue['issue'])
        _require(key not in findings, 'g7_owner_decision_verification_invalid')
        findings[key] = issue

    verifier = verification.get('verifier')
    _require(isinstance(verifier, dict), 'g7_owner_decision_verification_invalid')
    _timestamp(verifier.get('ranAt'))
    decisions = record['decisions']
    _require(isinstance(decisions, list) and bool(decisions), 'g7_owner_decisions_empty')
    seen, dismissed = set(), set()
    for decision in decisions:
        _require(isinstance(decision, dict) and decision.keys() == {
            'kind', 'id', 'issueSha256', 'decision', 'confirmedBy', 'userQuote', 'confirmedAt', 'reason'}
            and all(_nonblank(decision[key]) for key in ('kind', 'id', 'issueSha256', 'userQuote', 'reason'))
            and decision['decision'] in ('dismissed_as_misread', 'upheld') and decision['confirmedBy'] == 'owner',
            'g7_owner_decision_invalid')
        _timestamp(decision['confirmedAt'])
        key = decision['kind'], decision['id'], decision['issueSha256']
        _require(key in findings and key not in seen, 'g7_owner_decision_unknown_or_duplicate')
        seen.add(key)
        if decision['decision'] == 'dismissed_as_misread':
            dismissed.add(key)
    return tuple(value for key, value in findings.items() if key not in dismissed)


def read_inputs(*, body, notes, verification, decisions):
    """Read the actual bytes whose checksums will be frozen, avoiding linked files."""
    paths = {'body': body, 'notes': notes, 'verification': verification,
             'evidence': Path(verification).parent / EVIDENCE_FILENAME, 'decisions': decisions}
    raw, values = {}, {}

    def read(name, value):
        path = Path(value)
        _require(path.is_file() and not path.is_symlink(), 'g7_owner_decision_file_missing_or_linked: ' + name)
        raw[name] = path.read_bytes()
        try:
            values[name] = json.loads(raw[name].decode('utf-8'))
        except ValueError as exc:
            raise ValueError('g7_owner_decision_file_invalid: ' + name) from exc

    for name, value in paths.items():
        read(name, value)
    record = values['decisions']
    hashes = record.get('files') if isinstance(record, dict) else None
    if isinstance(hashes, dict) and hashes.keys() & set(ORIGINAL_FILE_HASH_FIELDS.values()):
        read('sourceBody', Path(verification).parent / REVIEWED_BODY_FILENAME)
        read('originalVerification', Path(verification).parent / ORIGINAL_VERIFICATION_FILENAME)
    return raw, values


def _replay(body, notes, verification, evidence, media, *, batch_size=None):
    from courseware.tools import verify, verify_delta, verify_presentation

    verifier = verification['verifier']
    model, effort = verifier['model'], verifier['effort']
    schema = evidence.get('schemaVersion') if isinstance(evidence, dict) else None
    _require(batch_size is None or schema == verify.EVIDENCE_SCHEMA, 'g7_owner_decision_batch_size_invalid')
    if schema == verify.EVIDENCE_SCHEMA:
        from courseware.tools import verify_runtime_supplement as runtime
        answers = {q['id']: q['answer'] for scene in body['scenes'] if scene['type'] == 'quiz'
                   for q in scene['content']['questions']}
        options = {'batch_size': batch_size} if batch_size is not None else {}
        requests = verify.build_requests(body, notes, media=media, teaching=True, **options,
                                         speech_context_version=verify.speech_context_version(evidence),
                                         runtime_supplement=runtime.from_evidence(evidence, media, body, notes))
        rebuilt = verify.verification_from_evidence(body, notes, requests, answers, evidence, model=model, effort=effort)
        if 'reusedEvidence' not in verification:
            # A direct --save-evidence run recorded the same verdicts without this replay annotation.
            _require(evidence['reviewedBodySha256'] == verification['bodySha256'], 'g7_owner_decision_evidence_changed')
            rebuilt.pop('reusedEvidence')
    elif schema == verify_delta.EVIDENCE_SCHEMA:
        rebuilt = verify_delta.replay(body, notes, media, evidence, model=model, effort=effort)
    elif schema == verify_presentation.EVIDENCE_SCHEMA:
        rebuilt = verify_presentation.replay(body, notes, media, evidence, model=model, effort=effort)
    else:
        raise ValueError('g7_owner_decision_evidence_schema_invalid')
    _require(rebuilt == verification, 'g7_owner_decision_evidence_changed')


def check_original_verification(record, verification, original):
    """A rebound receipt still carries the original review and its complete findings."""
    reference = verification.get('reusedEvidence')
    body_sha = verification.get('bodySha256')
    _require(isinstance(body_sha, str) and SHA.fullmatch(body_sha)
             and (reference is None or isinstance(reference, dict)), 'g7_owner_decision_verification_invalid')
    reviewed_sha = reference.get('reviewedBodySha256') if reference is not None else body_sha
    _require(isinstance(reviewed_sha, str) and SHA.fullmatch(reviewed_sha), 'g7_owner_decision_verification_invalid')
    needs_original = reviewed_sha != verification['bodySha256']
    has_original = all(field in record['files'] for field in ORIGINAL_FILE_HASH_FIELDS.values())
    _require((not needs_original or has_original) and has_original == (original is not None),
             'g7_owner_decision_original_review_required')
    if original is not None:
        _require(isinstance(original, dict) and original.get('bodySha256') == reviewed_sha
                 and all(original.get(key) == verification[key] for key in (
                     'schemaVersion', 'notesSha256', 'verifier', 'speechChecked', 'questionsChecked', 'goalsChecked', 'disagreements')),
                 'g7_owner_decision_original_review_changed')


def _replay_original(values, media):
    from courseware.tools import verify, verify_presentation

    source_body = values['sourceBody']
    original_verification = values['originalVerification']
    _require(isinstance(source_body, dict), 'g7_owner_decision_reviewed_body_invalid')
    if 'stage' not in source_body and 'body' in source_body and 'lines' in source_body:
        source_body = source_body['body']
    _require(verify.body_hash(source_body) == original_verification['bodySha256'], 'g7_owner_decision_reviewed_body_changed')
    evidence = values['evidence']
    if evidence['schemaVersion'] == verify_presentation.EVIDENCE_SCHEMA:
        # The successful presentation replay already checked this exact embedded prior evidence.
        evidence = json.loads(evidence['prior']['evidenceUtf8'])
    _replay(source_body, values['notes'], original_verification, evidence, media,
            batch_size=values['decisions'].get('verificationBatchSize'))


def validate(raw, values, identity, media):
    """Replay the original independent review from the exact, bound local files."""
    record, verification = values['decisions'], values['verification']
    remaining = remaining_disagreements(record, verification, identity)
    hashes = {field: sha256(raw[name]).hexdigest() for name, field in FILE_HASH_FIELDS.items()}
    if 'sourceBody' in raw:
        hashes.update({field: sha256(raw[name]).hexdigest() for name, field in ORIGINAL_FILE_HASH_FIELDS.items()})
    _require(record['files'] == hashes, 'g7_owner_decision_file_changed')
    original = values.get('originalVerification')
    check_original_verification(record, verification, original)
    models, verifier = identity.get('authorModels'), verification['verifier'].get('model')
    _require(isinstance(models, list) and bool(models) and all(_nonblank(model) for model in models)
             and _nonblank(verifier) and verifier.strip().casefold() not in {model.strip().casefold() for model in models},
             'verification_not_independent')
    try:
        _replay(values['body'], values['notes'], verification, values['evidence'], Path(media),
                batch_size=record.get('verificationBatchSize'))
        if original is not None:
            _replay_original(values, Path(media))
    except (OSError, ValueError, KeyError, TypeError, AttributeError) as exc:
        raise ValueError('g7_owner_decision_evidence_invalid: ' + str(exc)) from exc
    return OwnerAdjudication(record, sha256(raw['decisions']).hexdigest(), remaining, original)


def apply_to_issues(issues, adjudication):
    """Only the aggregate disagreement finding can change, never another gate."""
    result = [issue for issue in issues if not (issue['gate'] == 'G7' and issue['code'] == 'verification_disagreements')]
    if adjudication.remaining:
        for finding in adjudication.remaining:
            result.append({'gate': 'G7', 'code': 'verification_disagreements', 'scene': None, 'severity': 'error',
                           'detail': f"Still blocking {finding['kind']} {finding['id']}: {finding['issue']}"})
    else:
        result.append({'gate': 'G7', 'code': 'verification_owner_adjudicated', 'scene': None, 'severity': 'warn',
                       'detail': f"Independent review completed. Owner adjudicated {len(adjudication.record['decisions'])} findings."})
    return result
