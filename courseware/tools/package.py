"""Assemble a built and verified lesson into the folder that backend/scripts/publish_courseware.py checks and publishes.

The folder holds body.json and media/ (from the lane's work folder), roster.json, audit-receipt.json, play-receipt.json and
verification.json (also from the work folder), official-notes.json and brief.json (from the lesson source) and identity.json. The catalog ids
(edition, revision, node) come from the textbook catalogue and are passed in; title, objective and length are derived.
Nothing is packaged while a gate of courseware/tools/check.py reports an error.
"""
import argparse
import hashlib
import io
import json
import math
import re
import shutil
import sys
import time
from pathlib import Path

from PIL import Image

from backend.content import g7_owner_decisions
from courseware.tools import check, verify, verify_delta, verify_presentation
from tools.courseware_backup import BackupError, _clone_file


class PackageError(Exception):
    pass


MEDIA_REFERENCE = re.compile(
    r'/api/classroom-media/[A-Za-z0-9_-]+/(?:audio|media)/([A-Za-z0-9_.-]+)'
)
VERIFICATION_EVIDENCE = 'verification-evidence.json'
AUTHOR_MODEL_PLACEHOLDERS = {'codex', 'codex gpt-6', 'claude'}
OFFICIAL_DIRECTORY_ROOT = Path(__file__).resolve().parents[2] / 'backend/content/textbooks/official-directories-v1'


def _check_author_models(author_models, page_author_models):
    """Reject unresolved attribution before reading artifacts; preserve recorded model strings."""
    if not author_models:
        raise PackageError('author_models_unresolved',
                           f'--author-model={author_models!r}: record at least one actual historical model identifier')
    for parameter, models in (('--author-model', author_models), ('--page-author-model', page_author_models)):
        for model in models:
            normalized = ' '.join(model.split()).casefold() if isinstance(model, str) else ''
            if not normalized or normalized in AUTHOR_MODEL_PLACEHOLDERS:
                raise PackageError('author_models_unresolved',
                                   f'{parameter}={model!r}: record the actual historical model identifier, '
                                   'not an empty value or brand placeholder')


def _checked_confirmation(value):
    if value is None:
        return None  # Existing callers may supply confirmation later at publish.
    backend = str(Path(__file__).resolve().parents[2] / 'backend')
    sys.path.insert(0, backend)
    try:
        from content.courseware_release import _confirmation
    finally:
        sys.path.remove(backend)
    try:
        return _confirmation(value)
    except ValueError as exc:
        raise PackageError(str(exc), 'identity.confirmation') from exc


def _load(path):
    try:
        return json.loads(Path(path).read_text(encoding='utf-8'))
    except (OSError, ValueError) as exc:
        raise PackageError('input_unreadable', f'{path}: {exc}') from exc


def _reviewed_directory_aliases(scope):
    backend = str(Path(__file__).resolve().parents[2] / 'backend')
    sys.path.insert(0, backend)
    try:
        from content import textbook_catalog as catalog
        from core.errors import ApiError

        edition, revision, node = (scope[key] for key in ('editionId', 'revisionId', 'nodeId'))
        current = catalog.directory_period_groups()
        historical = catalog.directory_period_group_history().values()
        group = next((row for row in (*current, *historical)
                      if (row['editionId'], row['revisionId']) == (edition, revision)
                      and node in row['nodeIds']), None)
        if group is None:
            return ()
        if not all(catalog.identifier(group[key]) for key in ('editionId', 'revisionId')):
            raise ValueError('directory_period_group_invalid')
        root = OFFICIAL_DIRECTORY_ROOT.resolve(strict=True)
        manifest_path = root / f"{group['editionId']}.{group['revisionId']}.json"
        if manifest_path.is_symlink():
            raise ValueError('directory_period_group_manifest_invalid')
        manifest = catalog.validate_manifest(_load(manifest_path))
        if (manifest['editionId'], manifest['revisionId']) != (edition, revision):
            raise ValueError('directory_period_group_manifest_invalid')
        approved = catalog.reviewed_directory_period_group(manifest, node)
        if approved is None:
            raise ValueError('directory_period_group_invalid')
        if approved['nodeIds'][0] != node:
            raise ValueError('directory_period_group_primary_required')
        return tuple(approved['nodeIds'][1:])
    except (ApiError, ValueError, OSError) as exc:
        raise PackageError(getattr(exc, 'code', str(exc)), 'identity.directoryAliasNodeIds') from exc
    finally:
        sys.path.remove(backend)


def estimate_minutes(body):
    """Rough lesson length: speech at 4 characters a second, 100 seconds per interactive page, 60 per quiz question and
    20 per slide, rounded up to 5 minutes and kept between 10 and 60."""
    seconds = 0
    for scene in body.get('scenes', []):
        seconds += sum(len(a.get('text', '')) for a in scene.get('actions', []) if a.get('type') == 'speech') / 4
        kind = scene.get('type')
        if kind == 'interactive':
            seconds += 100
        elif kind == 'quiz':
            seconds += 60 * len(scene.get('content', {}).get('questions', []))
        else:
            seconds += 20
    return min(60, max(10, 5 * math.ceil(seconds / 60 / 5)))


def _copy_media_file(source, destination):
    """Give a new package its own file, sharing APFS blocks when cloning is available."""
    source, destination = Path(source), Path(destination)
    try:
        _clone_file(source, destination)
    except (BackupError, OSError, AttributeError):
        shutil.copyfile(source, destination)
    return destination


def _visual_baseline_attachments(brief, lesson):
    """Validate declared review PNGs separately from the classroom media inventory."""
    checks = brief.get('criticalVisualChecks', [])
    if not isinstance(checks, list):
        raise PackageError('visual_baseline_invalid', 'criticalVisualChecks must be a list')
    reserved = {'media', 'body.json', 'identity.json', 'brief.json', 'official-notes.json',
                'roster.json', 'verification.json', VERIFICATION_EVIDENCE,
                'audit-receipt.json', 'play-receipt.json', 'owner-waiver.json', 'marked-classroom-voice'}
    attachments = {}
    for item in checks:
        if not isinstance(item, dict):
            raise PackageError('visual_baseline_invalid', 'criticalVisualChecks item must be an object')
        baseline = item.get('baseline')
        if baseline is None:
            continue
        relative = baseline.get('path') if isinstance(baseline, dict) else None
        expected = baseline.get('sha256') if isinstance(baseline, dict) else None
        if (not isinstance(relative, str) or not relative or '\\' in relative or ':' in relative
                or any(ord(character) < 32 or ord(character) == 127 for character in relative)
                or any(part in ('', '.', '..') for part in relative.split('/'))
                or Path(relative).is_absolute() or Path(relative).suffix.lower() != '.png'
                or relative.split('/')[0].casefold() in reserved
                or not isinstance(expected, str) or re.fullmatch(r'[0-9a-f]{64}', expected) is None):
            raise PackageError('visual_baseline_invalid', str(relative))
        key = relative.casefold()
        if key in attachments:
            previous = attachments[key]
            if (relative, expected) != (previous[0], previous[2]):
                raise PackageError('visual_baseline_conflict', relative)
            continue
        source = lesson
        for part in ('', *relative.split('/')):
            source = source / part
            if source.is_symlink():
                raise PackageError('visual_baseline_link', relative)
        try:
            if not source.is_file() or not source.resolve().is_relative_to(lesson.resolve()):
                raise PackageError('visual_baseline_invalid', relative)
            raw = source.read_bytes()
            if hashlib.sha256(raw).hexdigest() != expected:
                raise PackageError('visual_baseline_sha_mismatch', relative)
            with Image.open(io.BytesIO(raw)) as picture:
                if picture.format != 'PNG':
                    raise PackageError('visual_baseline_not_png', relative)
                picture.verify()
            with Image.open(io.BytesIO(raw)) as picture:
                picture.load()
        except (OSError, ValueError, SyntaxError, Image.DecompressionBombError) as exc:
            raise PackageError('visual_baseline_not_png', relative) from exc
        attachments[key] = (relative, source, expected)
    return list(attachments.values())


def _copy_visual_baselines(attachments, destination):
    for relative, source, expected in attachments:
        target = destination / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        _copy_media_file(source, target)
        if hashlib.sha256(target.read_bytes()).hexdigest() != expected:
            raise PackageError('visual_baseline_sha_mismatch', relative)


def _copy_referenced_media(body, source, destination):
    """Incremental builds keep content-addressed files from earlier drafts; a release package must not carry them."""
    names = sorted(set(MEDIA_REFERENCE.findall(json.dumps(body, ensure_ascii=False))))
    # Valid built lessons always have namespaced media. Keeping this fallback makes the helper compatible with synthetic
    # callers whose checker is replaced in tests, while the real checker still rejects a lesson without bound media.
    if not names:
        shutil.copytree(source, destination, copy_function=_copy_media_file)
        return
    missing = [name for name in names if not (source / name).is_file()]
    if missing:
        raise PackageError('media_missing', ', '.join(missing))
    destination.mkdir()
    for name in names:
        _copy_media_file(source / name, destination / name)


def _check_verification_evidence(build, body, notes, verification):
    replayers = {verify_delta.EVIDENCE_SCHEMA: verify_delta.replay,
                 verify_presentation.EVIDENCE_SCHEMA: verify_presentation.replay}
    reference = verification.get('reusedEvidence')
    path = build / VERIFICATION_EVIDENCE
    if reference is None:
        # A legacy direct review may leave an unused v1 sidecar.
        if path.is_file():
            try:
                evidence = _load(path)
            except PackageError:
                return
            schema = evidence.get('schemaVersion') if isinstance(evidence, dict) else None
            if isinstance(schema, str) and schema in replayers:
                raise PackageError('verification_evidence_changed', 'missing replay evidence reference')
            if schema == verify.EVIDENCE_SCHEMA and 'runtimeSupplement' in evidence:
                reference = {'sha256': check.body_hash(evidence)}
        if reference is None:
            return
    evidence = _load(path)
    if not isinstance(reference, dict) or reference.get('sha256') != check.body_hash(evidence):
        raise PackageError('verification_evidence_changed', VERIFICATION_EVIDENCE)
    schema = evidence.get('schemaVersion') if isinstance(evidence, dict) else None
    reference_schema = reference.get('schemaVersion')
    if schema == verify.EVIDENCE_SCHEMA and 'runtimeSupplement' in evidence:
        try:
            from courseware.tools import verify_runtime_supplement as runtime
            requests = verify.build_requests(body, notes, media=build / 'media', teaching=True,
                speech_context_version=verify.speech_context_version(evidence),
                runtime_supplement=runtime.from_evidence(evidence, build / 'media', body, notes))
            answers = {q['id']: q['answer'] for s in body['scenes'] if s['type'] == 'quiz'
                       for q in s['content']['questions']}
            verifier = verification['verifier']
            rebuilt = verify.verification_from_evidence(body, notes, requests, answers, evidence,
                                                        model=verifier['model'], effort=verifier['effort'])
            if 'reusedEvidence' not in verification:
                rebuilt.pop('reusedEvidence')
            if rebuilt != verification:
                raise ValueError('Runtime evidence does not reconstruct the supplied receipt')
        except (OSError, ValueError, KeyError, TypeError) as exc:
            raise PackageError('verification_evidence_changed', str(exc)) from exc
    if any(isinstance(name, str) and name in replayers for name in (reference_schema, schema)):
        try:
            if reference_schema != schema:
                raise ValueError('Verification replay schema differs from the supplied evidence')
            verifier = verification['verifier']
            rebuilt = replayers[schema](body, notes, build / 'media', evidence,
                                       model=verifier['model'], effort=verifier['effort'])
            if rebuilt != verification:
                raise ValueError('The evidence does not reconstruct the supplied receipt')
        except (OSError, ValueError, KeyError, TypeError) as exc:
            raise PackageError('verification_evidence_changed', str(exc)) from exc


def package_lesson(lesson_dir, build_dir, out_dir, *, edition_id, revision_id, node_id, teacher_code, author_models,
                   page_author_models=(), teaching_revision='1', g7_owner_quote=None,
                   g7_confirmed_at=None, confirmation=None, student_activity_controls=False,
                   g7_owner_decisions_path=None, marked_voice_bundle_path=None):
    """author_models wrote lines or questions and so may not verify them; page_author_models wrote only page code, which
    the verifier does not read, so one of them may verify. Both are recorded as authors."""
    lesson, build, out = Path(lesson_dir), Path(build_dir), Path(out_dir)
    if out.exists():
        raise PackageError('out_exists', str(out))
    _check_author_models(author_models, page_author_models)
    confirmation = _checked_confirmation(confirmation)
    scope = {'editionId': edition_id, 'revisionId': revision_id, 'nodeId': node_id,
             'teachingRevision': str(teaching_revision)}
    aliases = _reviewed_directory_aliases(scope)
    models = list(author_models) + [model for model in page_author_models if model not in author_models]
    adjudication = None
    if g7_owner_decisions_path is None:
        body = _load(build / 'body.json')
        notes = _load(lesson / 'official-notes.json')
    else:
        if g7_owner_quote is not None or g7_confirmed_at is not None:
            raise PackageError('g7_owner_decisions_conflict_with_waiver', '')
        try:
            raw, values = g7_owner_decisions.read_inputs(body=build / 'body.json', notes=lesson / 'official-notes.json',
                verification=build / 'verification.json', decisions=g7_owner_decisions_path)
            adjudication = g7_owner_decisions.validate(raw, values, {**scope, 'authorModels': models}, build / 'media')
        except (OSError, ValueError) as exc:
            raise PackageError(str(exc), '') from exc
        body, notes, verification = (values[key] for key in ('body', 'notes', 'verification'))
    brief = _load(lesson / 'brief.json')
    roster, receipt = _load(build / 'roster.json'), _load(build / 'audit-receipt.json')
    play_receipt = _load(build / 'play-receipt.json')
    if adjudication is None:
        verification = _load(build / 'verification.json')
        _check_verification_evidence(build, body, notes, verification)
    reused_evidence = verification.get('reusedEvidence')
    if bool(g7_owner_quote) != bool(g7_confirmed_at):
        raise PackageError('g7_owner_waiver_invalid', 'owner quote and confirmation time are both required')
    waiver = None
    if g7_owner_quote:
        try:
            waiver = check.g7_owner_waiver(body, notes, verification,
                                            user_quote=g7_owner_quote, confirmed_at=g7_confirmed_at)
        except ValueError as exc:
            raise PackageError(str(exc), '') from exc
    grade = _load(build / 'draft.json').get('grade')
    marked_voice_options = {}
    if marked_voice_bundle_path is not None:
        from courseware.tools import marked_classroom_voice as recorded
        try:
            marked_voice = recorded.validate_bundle(marked_voice_bundle_path, body, build / 'media',
                identity=scope, trusted_source=lesson, now_ms=int(time.time() * 1000))
        except (OSError, ValueError, TypeError, KeyError, recorded.marked.ApiError,
                recorded.marked.transport_tools.PronunciationProbeError) as exc:
            raise PackageError('marked_voice_evidence_invalid', str(exc)) from exc
        marked_voice_options['marked_voice'] = marked_voice
    checked = check.check_classroom(body, build / 'media', notes=notes, roster=roster, receipt=receipt,
                                    play_receipt=play_receipt, verification=verification, grade=grade,
                                    teaching=True, require_play=True, **marked_voice_options)
    try:
        checked = check.apply_g7_owner_waiver(checked, waiver, body, notes, verification)
        if adjudication is not None:
            checked = g7_owner_decisions.apply_to_issues(checked, adjudication)
    except ValueError as exc:
        raise PackageError(str(exc), '') from exc
    issues = [i for i in checked if i['severity'] == 'error']
    if issues:
        raise PackageError('gates_failed', '; '.join(f"{i['gate']} {i['code']}" for i in issues))
    if waiver is None and (type(verification.get('goalsChecked')) is not int
                           or verification['goalsChecked'] < check.teaching_goal_count(notes)):
        raise PackageError('teaching_unchecked', 'the verification did not check that the narration teaches the learning goals')
    verifier = str(verification.get('verifier', {}).get('model', '')).lower()
    if waiver is None and (not verifier or verifier in {str(m).lower() for m in author_models}):
        raise PackageError('verifier_not_independent', verifier or 'no verifier recorded')
    goals = brief.get('goals', brief.get('objectives'))
    if not isinstance(goals, list) or not goals or not all(isinstance(g, str) and g.strip() for g in goals):
        raise PackageError('brief_goals_missing', 'brief.json needs a non-empty goals list')
    title = body.get('stage', {}).get('name')
    if not isinstance(title, str) or not title.strip():
        raise PackageError('title_missing', 'body.stage.name')
    identity = {**scope,
                'title': title, 'objective': '；'.join(g.strip() for g in goals), 'teacherCode': teacher_code,
                'authorModels': models, 'estimatedMinutes': estimate_minutes(body)}
    if aliases:
        identity['directoryAliasNodeIds'] = list(aliases)
    if confirmation is not None:
        identity['confirmation'] = confirmation
    if student_activity_controls:
        identity['studentActivityControls'] = True
    if marked_voice_bundle_path is not None:
        identity['markedClassroomVoice'] = recorded.marked.digest(marked_voice.playback_metadata)
    attachments = _visual_baseline_attachments(brief, lesson)
    out.mkdir(parents=True)
    _copy_referenced_media(body, build / 'media', out / 'media')
    for name in ('roster.json', 'audit-receipt.json', 'play-receipt.json'):
        shutil.copyfile(build / name, out / name)
    shutil.copyfile(lesson / 'brief.json', out / 'brief.json')
    _copy_visual_baselines(attachments, out)
    if marked_voice_bundle_path is not None:
        recorded.copy_bundle(marked_voice_bundle_path, out / recorded.BUNDLE_NAME)
    if (build / VERIFICATION_EVIDENCE).is_file():
        from courseware.tools import verify_runtime_supplement as runtime
        try:
            evidence = _load(build / VERIFICATION_EVIDENCE)
        except PackageError:
            # Historical direct reviews may have an unused, unreadable sidecar.
            if reused_evidence is not None or adjudication is not None:
                raise
        else:
            runtime.copy_evidence_bundles(evidence, build, out)
    if adjudication is None:
        for name in ('body.json', 'verification.json'):
            shutil.copyfile(build / name, out / name)
        shutil.copyfile(lesson / 'official-notes.json', out / 'official-notes.json')
        if reused_evidence is not None:
            shutil.copyfile(build / VERIFICATION_EVIDENCE, out / VERIFICATION_EVIDENCE)
    else:
        filenames = {'body': 'body.json', 'notes': 'official-notes.json', 'verification': 'verification.json',
                     'evidence': VERIFICATION_EVIDENCE, 'decisions': g7_owner_decisions.FILENAME}
        if 'sourceBody' in raw:
            filenames['sourceBody'] = g7_owner_decisions.REVIEWED_BODY_FILENAME
            filenames['originalVerification'] = g7_owner_decisions.ORIGINAL_VERIFICATION_FILENAME
        for key, name in filenames.items():
            (out / name).write_bytes(raw[key])
    if waiver is not None:
        (out / 'owner-waiver.json').write_text(
            json.dumps(waiver, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    (out / 'identity.json').write_text(json.dumps(identity, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    return identity


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--lesson', required=True, help='lesson source folder (official-notes.json, brief.json)')
    parser.add_argument('--build', required=True, help="the lane's work folder")
    parser.add_argument('--out', required=True, help='new package folder (must not exist)')
    parser.add_argument('--edition-id', required=True)
    parser.add_argument('--revision-id', required=True)
    parser.add_argument('--node-id', required=True)
    parser.add_argument('--teacher-code', required=True)
    parser.add_argument('--author-model', action='append', required=True, help='every model that wrote lines or questions')
    parser.add_argument('--page-author-model', action='append', default=[], help='every model that wrote only page code')
    parser.add_argument('--teaching-revision', default='1')
    parser.add_argument('--owner-quote')
    parser.add_argument('--confirmed-at')
    parser.add_argument('--author-attestation')
    parser.add_argument('--waive-g7-owner-quote')
    parser.add_argument('--waive-g7-confirmed-at')
    parser.add_argument('--g7-owner-decisions', type=Path, help='existing owner decisions, separate from the model evidence')
    parser.add_argument('--marked-voice-bundle', type=Path, help='exact recorded-voice and native listening bundle')
    parser.add_argument('--student-activity-controls', action='store_true',
                        help='request controls for approved templates, verified against the local source at G8')
    args = parser.parse_args(argv)
    fields = (args.owner_quote, args.confirmed_at, args.author_attestation)
    confirmation = None
    if any(field is not None for field in fields):
        if not all(field and field.strip() for field in fields):
            parser.error('Provide --owner-quote, --confirmed-at and --author-attestation together.')
        confirmation = {'userQuote': args.owner_quote, 'confirmedAt': args.confirmed_at,
                        'confirmedBy': 'owner', 'authorAttestation': args.author_attestation}
    try:
        identity = package_lesson(args.lesson, args.build, args.out, edition_id=args.edition_id, revision_id=args.revision_id,
                                  node_id=args.node_id, teacher_code=args.teacher_code, author_models=args.author_model,
                                  page_author_models=args.page_author_model, teaching_revision=args.teaching_revision,
                                  g7_owner_quote=args.waive_g7_owner_quote,
                                  g7_confirmed_at=args.waive_g7_confirmed_at, confirmation=confirmation,
                                  student_activity_controls=args.student_activity_controls,
                                  g7_owner_decisions_path=args.g7_owner_decisions,
                                  marked_voice_bundle_path=args.marked_voice_bundle)
    except PackageError as exc:
        print(f'PackageError: {exc.args[0]}: {exc.args[1] if len(exc.args) > 1 else ""}', file=sys.stderr)
        return 1
    print(json.dumps(identity, ensure_ascii=False, indent=2))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
