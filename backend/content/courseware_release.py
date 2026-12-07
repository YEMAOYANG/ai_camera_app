"""Build immutable light releases from in-memory evidence and media bytes.

Inputs: identity, manifest, body, notes, brief, receipt, playReceipt, verification, roster,
confirmation, media (source filename -> bytes), and gateIssues from the shared
checker. Identity names every author in authorModels and requires integer
estimatedMinutes (5-120). The verification receipt's verifier.model must differ
from every author model, case-insensitively. Evidence hashes are over canonical
JSON records. The only external input used for alias validation is the shipped
reviewed directory-period registry.
"""
from copy import deepcopy
from datetime import datetime
import hashlib
from pathlib import PurePosixPath
import re

from content.textbook_catalog import (
    PERIOD_GROUP_PIN, canonical, digest, identifier, lesson_by_id, publication_directory_aliases,
)
from content.courseware_observation import scene_card
from content.courseware_official_notes import official_note_resources
from content import g7_owner_decisions, student_activity_controls
from content.courseware_vendor_assets import without_registered_vendor_bodies
from content.textbook_release import INPUT_SCHEMA, RELEASE_SCHEMA, MEDIA, check_questions, validate_release
from content.textbook_release_media import media_mime_type
from core.errors import ApiError

LIGHT_SCHEMA = 'mira.courseware.light-release.v2'
WAIVER_LIGHT_SCHEMA = 'mira.courseware.light-release.v3'
ADJUDICATED_LIGHT_SCHEMA = 'mira.courseware.light-release.v4'
OWNER_DECISION_EVIDENCE_KEYS = {'ownerDecisionsSha256', 'ownerDecisionsFileSha256'}
# Namespace identifiers inside page scripts and inline SVG are not fetched media.
NAMESPACE = re.compile(r'https?://www\.w3\.org/(?:2000/svg|1999/xlink|1999/xhtml)')
GATES = tuple('G%d' % i for i in range(8))
AUDIO_METHOD = ('every speech action has an audio file whose bytes match the sha256 in its file name; '
                'no speech recognition and no listening review')
MARKED_AUDIO_METHOD = ('every speech WAV is tied to its exact provider request and original PCM; '
                       'a human reviewed every line with marked phonics, and game and quiz audio use the same bound recordings')


def require(condition, code):
    if not condition:
        raise ValueError(code)


def _text(value):
    return isinstance(value, str) and bool(value.strip())


def _page_reference(value):
    if isinstance(value, dict):
        pages = value.get('pages')
        return (_text(value.get('package')) and _text(value.get('resourceId'))
                and isinstance(pages, list) and bool(pages)
                and all(type(page) is int and page > 0 for page in pages))
    return _text(value) or type(value) is int and value > 0


def _finding(value, *, resource_name, resource_refs):
    if not isinstance(value, dict):
        return _text(value)
    class_hour = value.get('classHour')
    if not _text(class_hour) or not _text(value.get('finding')):
        return False
    if 'pageRefs' in value:
        refs = value['pageRefs']
        return isinstance(refs, list) and bool(refs) and all(_page_reference(ref) for ref in refs)
    if value.keys() != {'classHour', 'finding'} or not re.fullmatch(r'lesson_[1-9][0-9]*', class_hour):
        return False
    # Older notes list scoped page references at the resource level. Validate
    # against them without rewriting the notes bound to the verification receipt.
    scoped_ref = re.compile(rf'{class_hour}/{re.escape(resource_name)}:[1-9][0-9]*')
    return any(isinstance(ref, str) and scoped_ref.fullmatch(ref) is not None for ref in resource_refs)


def _independent_verifier(author_models, verifier):
    require(isinstance(author_models, list) and bool(author_models) and all(_text(model) for model in author_models)
            and isinstance(verifier, dict) and _text(verifier.get('model'))
            and verifier['model'].strip().casefold() not in {model.strip().casefold() for model in author_models},
            'verification_not_independent')
    return verifier['model']


def _confirmation(value):
    require(isinstance(value, dict) and _text(value.get('userQuote'))
            and value.get('confirmedBy') == 'owner', 'authorization_missing')
    try:
        stamp = datetime.fromisoformat(value.get('confirmedAt', '').replace('Z', '+00:00'))
        require(stamp.utcoffset() is not None, 'confirmation_time_invalid')
    except (ValueError, TypeError, AttributeError):
        raise ValueError('confirmation_time_invalid') from None
    attestation = value.get('authorAttestation')
    require(_text(attestation) and len(attestation.strip()) >= 20
            and any(mark in attestation for mark in ('.', '。', '!', '！'))
            and all(re.search(pattern, attestation, re.I) for pattern in (
                r'\bI\b|\bauthor\b|我|作者', r'original|原创', r'official|官方',
                r'text|原文|文字', r'picture|image|图片', r'question|题目', r'layout|布局|版式',
                r'\bno\b|\bnot\b|没有|未', r'reproduc|复制|复刻|照搬')), 'attestation_missing')
    # The author supplies the sentence; this is not an originality detector.
    return deepcopy(value)


def _evidence(inputs, speech, questions, confirmation):
    notes, verification, receipt, play_receipt = (inputs.get(key) for key in ('notes', 'verification', 'receipt', 'playReceipt'))
    require(isinstance(notes, dict), 'notes_invalid')
    resources = official_note_resources(notes)
    require(isinstance(resources, dict), 'notes_invalid')
    for name in ('teachingDesign', 'courseware', 'learningTaskSheet', 'afterClassExercise'):
        item = resources.get(name, {})
        if isinstance(item, dict) and item.get('status') == 'not_provided':
            # The official listing of this class hour has no such resource; the evidence names the saved listing.
            require(_text(item.get('evidence')), 'notes_invalid')
            continue
        require(isinstance(item, dict) and isinstance(item.get('findings'), list) and bool(item['findings'])
                and isinstance(item.get('pageRefs'), list) and bool(item['pageRefs'])
                and all(_page_reference(v) for v in item['pageRefs'])
                and all(_finding(v, resource_name=name, resource_refs=item['pageRefs'])
                        for v in item['findings']), 'notes_invalid')
    objectives = notes.get('objectives')
    require(isinstance(objectives, list) and bool(objectives) and all(_text(value) for value in objectives),
            'objectives_invalid')
    require(isinstance(inputs.get('brief'), dict) and bool(inputs['brief']), 'brief_missing')
    body_sha = digest(inputs['body'])
    verification_valid = (isinstance(verification, dict) and verification.get('bodySha256') == body_sha
        and verification.get('notesSha256') == digest(notes)
        and type(verification.get('speechChecked')) is int and verification['speechChecked'] >= len(speech)
        and type(verification.get('questionsChecked')) is int and verification['questionsChecked'] >= len(questions)
        and type(verification.get('goalsChecked')) is int
        and verification['goalsChecked'] >= sum(_text(goal) for goal in objectives)
            + sum(_text(notes.get(key)) for key in ('keyPoint', 'difficultPoint')))
    waiver = inputs.get('ownerWaiver')
    adjudication = inputs.get('ownerAdjudication')
    if adjudication is not None:
        require(waiver is None, 'g7_owner_decisions_conflict_with_waiver')
        require(isinstance(adjudication, g7_owner_decisions.OwnerAdjudication) and verification_valid
                and g7_owner_decisions.SHA.fullmatch(adjudication.record_file_sha256), 'verification_invalid')
        remaining = g7_owner_decisions.remaining_disagreements(adjudication.record, verification, inputs['identity'])
        require(not remaining and not adjudication.remaining, 'g7_owner_disagreements_remain')
        g7_owner_decisions.check_original_verification(adjudication.record, verification, adjudication.original_verification)
        verifier_model = _independent_verifier(inputs['identity'].get('authorModels'), verification['verifier'])
        verification_status = {'status': 'owner_adjudicated', 'verifierModel': verifier_model,
                               'count': len(verification['disagreements'])}
    elif verification_valid and verification.get('disagreements') == []:
        require(waiver is None, 'g7_owner_waiver_unnecessary')
        verifier_model = _independent_verifier(inputs['identity'].get('authorModels'), verification.get('verifier'))
        verification_status = {'status': 'passed', 'verifierModel': verifier_model}
    else:
        require(isinstance(waiver, dict)
                and waiver.get('schemaVersion') == 'mira.courseware.g7-owner-waiver.v1'
                and waiver.get('gate') == 'G7'
                and waiver.get('bodySha256') == body_sha
                and waiver.get('notesSha256') == digest(notes)
                and isinstance(verification, dict)
                and waiver.get('priorVerificationSha256') == digest(verification)
                and waiver.get('confirmedBy') == 'owner'
                and waiver.get('userQuote') == confirmation['userQuote']
                and waiver.get('confirmedAt') == confirmation['confirmedAt']
                and waiver.get('reason') == 'owner_direct_publication_without_independent_verification',
                'verification_invalid')
        verification_status = {'status': 'waived', 'waiver': deepcopy(waiver)}
    require(isinstance(receipt, dict) and receipt.get('bodySha256') == body_sha and receipt.get('ok') is True
            and isinstance(receipt.get('viewports'), list)
            and all(v in receipt['viewports'] for v in ('1280x720', '1000x563', '640x360')), 'audit_invalid')
    expected_scenes = [index for index, scene in enumerate(inputs['body'].get('scenes', []), 1)
                       if scene.get('type') == 'interactive']
    require(isinstance(play_receipt, dict)
            and play_receipt.get('schemaVersion') == 'mira.courseware.autoplay-receipt.v1'
            and play_receipt.get('bodySha256') == body_sha and play_receipt.get('ok') is True
            and isinstance(play_receipt.get('pages'), list)
            and [page.get('scene') for page in play_receipt['pages'] if isinstance(page, dict)] == expected_scenes
            and all(isinstance(page, dict) and page.get('ok') is True and page.get('finished') is True
                    and page.get('errors') == [] and page.get('stuck') is None for page in play_receipt['pages']),
            'play_receipt_invalid')
    require(isinstance(inputs.get('roster'), dict) and bool(inputs['roster']), 'roster_missing')
    issues = inputs.get('gateIssues')
    require(isinstance(issues, list) and not any(i.get('severity') == 'error' for i in issues), 'gates_failed')
    if verification_status['status'] == 'waived':
        require(any(i.get('gate') == 'G7' and i.get('severity') == 'waived' for i in issues),
                'g7_owner_waiver_unnecessary')
    evidence = {name: digest(inputs[key]) for name, key in (
        ('notesSha256', 'notes'), ('briefSha256', 'brief'), ('receiptSha256', 'receipt'),
        ('playReceiptSha256', 'playReceipt'),
        ('verificationSha256', 'verification'))}
    if verification_status['status'] == 'waived':
        evidence['waiverSha256'] = digest(waiver)
    elif adjudication is not None:
        evidence['ownerDecisionsSha256'] = digest(adjudication.record)
        evidence['ownerDecisionsFileSha256'] = adjudication.record_file_sha256
    return evidence, verification_status


def _review(evidence, confirmation, author_models, verification_status):
    if verification_status['status'] == 'passed':
        reviewer = 'owner (quoted) + automated gates G0-G7'
        verification_basis = ('Independent AI verification (not a human review), sha256 %s, covers every speech '
            'action, question and teaching goal. Author models: %s; verifier model: %s. ' % (
                evidence['verificationSha256'], canonical(author_models),
                canonical(verification_status['verifierModel'])))
    elif verification_status['status'] == 'owner_adjudicated':
        reviewer = 'independent AI review + owner decisions + automated gates G0-G7'
        verification_basis = ('Independent AI review covered every speech action, question and teaching goal. '
            'The owner adjudicated all %d model findings. Release verification receipt sha256 %s. '
            'Owner decisions file sha256 %s. Author models: %s. Verifier model: %s. ' % (
                verification_status['count'], evidence['verificationSha256'], evidence['ownerDecisionsFileSha256'],
                canonical(author_models), canonical(verification_status['verifierModel'])))
    else:
        waiver = verification_status['waiver']
        reviewer = 'owner-authorized G7 waiver + automated gates G0-G6'
        verification_basis = ('G7 independent verification was not performed for this body. The owner explicitly '
            'waived G7 for direct publication; waiver sha256 %s, owner quote %s, confirmedAt %s. The earlier '
            'verification receipt sha256 %s is retained as historical evidence and is not represented as current. ' % (
                evidence['waiverSha256'], canonical(waiver['userQuote']), waiver['confirmedAt'],
                evidence['verificationSha256']))
    return {'alignmentConfirmed': True, 'originalExpressionConfirmed': True, 'sourceUsageConfirmed': True,
        'publicationAuthorized': True, 'reviewer': reviewer,
        'basis': (verification_basis +
            'Official notes passed G0, sha256 %s. Author attestation (not an independent originality check): %s '
            'Owner authorization: %s; confirmedAt %s. Browser audit receipt sha256 %s; random-play receipt sha256 %s; brief sha256 %s.' % (
                evidence['notesSha256'], canonical(confirmation['authorAttestation']),
                canonical(confirmation['userQuote']), confirmation['confirmedAt'], evidence['receiptSha256'],
                evidence['playReceiptSha256'], evidence['briefSha256']))}


def build_release(inputs, *, published_replay=None):
    identity, manifest, body = (inputs[key] for key in ('identity', 'manifest', 'body'))
    require(all(_text(identity.get(k)) for k in ('title', 'objective', 'teacherCode'))
            and identifier(identity.get('teachingRevision')), 'identity_invalid')
    require(type(identity.get('estimatedMinutes')) is int and 5 <= identity['estimatedMinutes'] <= 120,
            'estimated_minutes_invalid')
    require(identity.get('editionId') == manifest.get('editionId')
            and identity.get('revisionId') == manifest.get('revisionId'), 'manifest_mismatch')
    try:
        _, node = lesson_by_id(manifest, identity.get('nodeId'))
    except ApiError:
        raise ValueError('node_missing') from None
    aliases, period_group_pin = publication_directory_aliases(manifest, identity['nodeId'], identity)
    source_id = body.get('stage', {}).get('id')
    require(isinstance(source_id, str) and re.fullmatch(r'[A-Za-z0-9_-]+', source_id)
            and body.get('id', source_id) == source_id and bool(body.get('scenes'))
            and body['stage'].get('name') == identity['title'], 'classroom_invalid')
    try:
        questions = check_questions(body)
    except (ApiError, KeyError, TypeError):
        raise ValueError('questions_invalid') from None
    require(all(_text(q.get('skill')) for q in questions), 'questions_invalid')
    speech = [a for s in body['scenes'] for a in s.get('actions', []) if a.get('type') == 'speech']
    require(bool(speech), 'speech_missing')
    confirmation = _confirmation(inputs.get('confirmation'))
    evidence, verification_status = _evidence(inputs, speech, questions, confirmation)
    # The registered catalog stays as it is (its brief may still be a draft); the lesson's own goals come from the reviewed notes.
    objectives = inputs['notes'].get('objectives')
    require(isinstance(objectives, list) and bool(objectives) and all(_text(v) for v in objectives), 'objectives_invalid')
    raw_media = inputs.get('media', {})
    require(isinstance(raw_media, dict) and bool(raw_media), 'media_missing')
    assets = {}
    for name, raw in sorted(raw_media.items()):
        require(isinstance(name, str) and PurePosixPath(name).name == name
                and isinstance(raw, bytes), 'media_invalid')
        suffix = PurePosixPath(name).suffix.lower()
        sha = hashlib.sha256(raw).hexdigest()
        filename_hash = re.search(r'([a-fA-F0-9]{64})\.[^.]+$', name)
        require(filename_hash is not None and filename_hash.group(1).lower() == sha, 'media_hash_mismatch')
        try:
            mime = media_mime_type(suffix, raw)
        except ApiError:
            raise ValueError('media_invalid') from None
        assets[name] = {'sha256': sha, 'byteSize': len(raw), 'mimeType': mime,
                        'relative': ('audio/' if mime.startswith('audio/') else 'media/') + sha + suffix}
    referenced = set()

    def asset(match):
        require(match.group(1) == source_id and not match.group(0).startswith('http'), 'media_reference_invalid')
        name = match.group(2).split('/', 1)[1]
        require(name in assets, 'media_missing')
        referenced.add(name)
        return assets[name]

    def scan(value):
        if isinstance(value, dict):
            for item in value.values():
                scan(item)
        elif isinstance(value, list):
            for item in value:
                scan(item)
        elif isinstance(value, str):
            for match in MEDIA.finditer(value):
                asset(match)
            require('/api/classroom-media/' not in MEDIA.sub('', value), 'media_reference_invalid')
            authored = without_registered_vendor_bodies(value)
            require(not re.search(r'(?:https?://|data:|file:|blob:)', NAMESPACE.sub('', authored)), 'external_media')
    scan(body)
    require(referenced == set(assets), 'media_unreferenced')
    for url in [a.get('audioUrl') for a in speech] + [q.get('questionAudioUrl') for q in questions]:
        match = MEDIA.fullmatch(url or '')
        require(match is not None and asset(match)['mimeType'].startswith('audio/'), 'audio_invalid')
    binding = {'editionId': manifest['editionId'], 'alignmentRevisionId': manifest['revisionId'],
        'alignmentManifestSha256': digest(manifest), 'nodeId': identity['nodeId'],
        'partIndex': 1, 'teachingRevision': identity['teachingRevision']}
    gates = {gate: {'passed': True, 'warnings': sorted({issue['code'] for issue in inputs['gateIssues']
        if issue.get('gate') == gate and issue.get('severity') == 'warn'})} for gate in GATES}
    marked_voice = inputs.get('markedVoice')
    if marked_voice is not None:
        require(identity.get('markedClassroomVoice') == digest(marked_voice)
                and marked_voice.get('bodySha256') == digest(body)
                and marked_voice.get('actionCount') == len(speech), 'marked_voice_evidence_identity_mismatch')
        gates['G5']['markedClassroomVoice'] = deepcopy(marked_voice)
    else:
        require('markedClassroomVoice' not in identity, 'marked_voice_evidence_missing')
    light_schema = LIGHT_SCHEMA
    if verification_status['status'] == 'waived':
        light_schema = WAIVER_LIGHT_SCHEMA
        gates['G7'] = {'passed': False, 'waived': True, 'waiverSha256': evidence['waiverSha256']}
    elif verification_status['status'] == 'owner_adjudicated':
        light_schema = ADJUDICATED_LIGHT_SCHEMA
        gates['G7'].update(reviewMode='owner_adjudicated', modelDisagreements=verification_status['count'],
                           ownerDecisions=verification_status['count'], unresolvedDisagreements=0)
    frozen = {'schemaVersion': INPUT_SCHEMA, 'textbookBinding': binding,
        'knowledgeBrief': deepcopy(node['brief']), 'gradeCode': manifest['gradeCode'], 'subject': manifest['subject'],
        'sourceSha256': digest(body), 'identity': {k: deepcopy(identity[k]) for k in (
            'editionId', 'revisionId', 'nodeId', 'teachingRevision', 'title', 'objective', 'teacherCode',
            'authorModels', 'estimatedMinutes')},
        **({'verifier': deepcopy(inputs['verification']['verifier'])}
           if verification_status['status'] != 'waived'
           else {'verificationWaiver': deepcopy(verification_status['waiver'])}),
        'media': [{'sourceName': name, **entry} for name, entry in sorted(assets.items())],
        'rosterSha256': digest(inputs['roster']), 'authorAttestation': confirmation['authorAttestation'],
        'coursewareLight': {'schemaVersion': light_schema,
            'source': {'stageId': source_id, 'bodySha256': digest(body)},
            'gates': gates,
            'confirmation': {k: confirmation[k] for k in ('userQuote', 'confirmedAt', 'confirmedBy')},
            'evidence': evidence}}
    if light_schema == ADJUDICATED_LIGHT_SCHEMA:
        adjudication = inputs['ownerAdjudication']
        bundle = {'decisions': deepcopy(adjudication.record), 'verification': deepcopy(inputs['verification'])}
        if adjudication.original_verification is not None:
            bundle['originalVerification'] = deepcopy(adjudication.original_verification)
        frozen['verificationAdjudication'] = bundle
    if aliases:
        frozen['identity']['directoryAliasNodeIds'] = list(aliases)
    if period_group_pin:
        frozen['identity'][PERIOD_GROUP_PIN] = period_group_pin
    control_field = student_activity_controls.FIELD
    if control_field in identity:
        control_options = ({'source_root': inputs['restoredSourceRoot']} if 'restoredSourceRoot' in inputs else {})
        frozen[control_field] = student_activity_controls.compile_evidence(
            identity[control_field], inputs['brief'], body, raw_media, binding,
            published_replay=published_replay, **control_options)
    else:
        require(published_replay is None, 'legacy_replay_requires_controls')
    key = digest(frozen)
    frozen['contentKey'] = key
    classroom_id = 'tbpub_' + key[:24]

    def convert(value):
        if isinstance(value, dict):
            return {k: convert(v) for k, v in value.items()}
        if isinstance(value, list):
            return [convert(v) for v in value]
        if isinstance(value, str):
            return classroom_id if value == source_id else MEDIA.sub(
                lambda match: '/api/classroom-media/' + classroom_id + '/' + asset(match)['relative'], value)
        return value
    classroom = convert(body)
    classroom['id'] = classroom_id
    # The student delivery boundary reads the complete Native document, which carries createdAt.
    created = body.get('createdAt', body['stage'].get('createdAt'))
    require(type(created) is int and created > 0 or isinstance(created, str) and bool(created.strip()), 'classroom_invalid')
    classroom['createdAt'] = created
    for scene in classroom['scenes']:
        scene['stageId'] = classroom_id
    inventory = sorted({entry['relative']: {'path': '/api/classroom-media/' + classroom_id + '/' + entry['relative'],
        **{k: entry[k] for k in ('sha256', 'byteSize', 'mimeType')}} for entry in assets.values()}.values(),
        key=lambda entry: entry['path'])
    release = {'schemaVersion': RELEASE_SCHEMA, 'contentKey': key, 'classroomId': classroom_id,
        'classroom': classroom, 'classroomSha256': digest(classroom), 'media': inventory,
        'audioAudit': {'passed': True, 'segments': len(speech), 'method': AUDIO_METHOD}}
    if marked_voice is not None:
        release['audioAudit']['markedClassroomVoice'] = deepcopy(marked_voice)
        release['audioAudit']['method'] = MARKED_AUDIO_METHOD
    if control_field in frozen:
        release[control_field] = student_activity_controls.descriptors(frozen[control_field], classroom)
    release['sha256'] = digest(release)
    review = {**_review(evidence, confirmation, identity['authorModels'], verification_status),
        'release': release}
    content = {'schemaVersion': 'mira.learning.fixed-textbook-course.v1', 'textbookBinding': binding,
        'title': identity['title'], 'objectives': objectives, 'estimatedMinutes': identity['estimatedMinutes'],
        'questions': [{'id': q['id'], 'type': 'single_choice', 'prompt': q['question'],
            'choices': [{'id': o['value'], 'text': o['label']} for o in q['options']],
            'answer': q['answer'][0] if isinstance(q['answer'], list) else q['answer'],
            'explanation': q['analysis'], 'skill': q['skill']} for q in questions], 'releaseSha256': release['sha256']}
    observation_cards = {}
    for scene in classroom['scenes']:
        card = scene_card(scene)
        if card is not None:
            observation_cards[scene['id']] = {'card': card,
                'contentSha256': hashlib.sha256(scene['content']['html'].encode('utf-8')).hexdigest()}
    if observation_cards:
        require(manifest['subject'] == 'science', 'observation_cards_require_science')
        require(len(observation_cards) <= 3, 'observation_cards_limit')
        content['observationCards'] = observation_cards
        content['observationClassroomId'] = classroom_id
    course = {'id': 'textbook_' + key[:40], 'version': identity['teachingRevision'],
        'grade_code': manifest['gradeCode'], 'subject': manifest['subject'],
        'node_code': 'textbook:%s:%s' % (manifest['editionId'], identity['nodeId']),
        'title': identity['title'], 'objective': identity['objective'], 'content_json': canonical(content),
        'status': 'published', 'quality_status': 'released', 'retired_at': None, 'content_origin': 'openmaic_generated'}
    prepared = {'frozen': frozen, 'release': release, 'review': review, 'course': course,
        'content_json': content, 'media': inventory, 'classroom': classroom, 'manifest': deepcopy(manifest)}
    errors = validate_light_release(prepared, manifest)
    require(not errors, errors[0] if errors else 'release_invalid')
    return prepared


def validate_frozen_owner_adjudication(frozen):
    """Validate the archived G7 disposition without the original local files."""
    light = frozen['coursewareLight']
    evidence, summary = light['evidence'], light['gates']['G7']
    bundle = frozen.get('verificationAdjudication')
    required = {'decisions', 'verification'}
    require(light['schemaVersion'] == ADJUDICATED_LIGHT_SCHEMA and 'verificationWaiver' not in frozen
            and isinstance(bundle, dict) and required <= bundle.keys() <= required | {'originalVerification'}
            and set(light['gates']) == set(GATES)
            and all(isinstance(gate, dict) and gate.get('passed') is True for gate in light['gates'].values()),
            'release_invalid')
    decisions, verification = bundle['decisions'], bundle['verification']
    require(not g7_owner_decisions.remaining_disagreements(decisions, verification, frozen['identity']), 'release_invalid')
    g7_owner_decisions.check_original_verification(decisions, verification, bundle.get('originalVerification'))
    count = len(verification['disagreements'])
    require(isinstance(summary, dict) and isinstance(summary.get('warnings'), list)
            and all(type(summary.get(key)) is int for key in ('modelDisagreements', 'ownerDecisions', 'unresolvedDisagreements'))
            and verification['bodySha256'] == light['source']['bodySha256'] == frozen['sourceSha256']
            and verification['notesSha256'] == evidence['notesSha256'] and digest(verification) == evidence['verificationSha256']
            and verification['verifier'] == frozen['verifier'] and digest(decisions) == evidence['ownerDecisionsSha256']
            and all(type(verification.get(key)) is int and verification[key] >= 0
                    for key in ('speechChecked', 'questionsChecked', 'goalsChecked'))
            and summary == {'passed': True, 'reviewMode': 'owner_adjudicated', 'modelDisagreements': count,
                            'ownerDecisions': count, 'unresolvedDisagreements': 0, 'warnings': summary['warnings']},
            'release_invalid')
    verifier_model = _independent_verifier(frozen['identity']['authorModels'], verification['verifier'])
    return {'status': 'owner_adjudicated', 'verifierModel': verifier_model, 'count': count}


def validate_light_release(prepared, manifest):
    """Use the unchanged student validator as the final release authority."""
    try:
        frozen, course = prepared['frozen'], prepared['course']
        light = frozen['coursewareLight']
        released = prepared['release']
        confirmation = _confirmation({**light['confirmation'], 'authorAttestation': frozen['authorAttestation']})
        schema = light['schemaVersion']
        additional_evidence = {WAIVER_LIGHT_SCHEMA: {'waiverSha256'}, ADJUDICATED_LIGHT_SCHEMA: OWNER_DECISION_EVIDENCE_KEYS}
        require(schema in (LIGHT_SCHEMA, WAIVER_LIGHT_SCHEMA, ADJUDICATED_LIGHT_SCHEMA) and set(light) == {
            'schemaVersion', 'source', 'gates', 'confirmation', 'evidence'}
            and set(light['confirmation']) == {'userQuote', 'confirmedAt', 'confirmedBy'}
            and set(light['evidence']) == ({'notesSha256', 'briefSha256', 'receiptSha256',
                'playReceiptSha256', 'verificationSha256'} | additional_evidence.get(schema, set()))
            and all(isinstance(sha, str) and re.fullmatch(r'[a-f0-9]{64}', sha) for sha in light['evidence'].values())
            and set(light['source']) == {'stageId', 'bodySha256'}
            and isinstance(light['source']['stageId'], str)
            and re.fullmatch(r'[A-Za-z0-9_-]+', light['source']['stageId'])
            and isinstance(frozen['sourceSha256'], str) and re.fullmatch(r'[a-f0-9]{64}', frozen['sourceSha256'])
            and light['source']['bodySha256'] == frozen['sourceSha256']
            and set(light['gates']) == set(GATES),
            'release_invalid')
        require(schema == ADJUDICATED_LIGHT_SCHEMA or 'verificationAdjudication' not in frozen, 'release_invalid')
        marked_voice = light['gates']['G5'].get('markedClassroomVoice')
        require(released['audioAudit'].get('markedClassroomVoice') == marked_voice, 'marked_voice_release_mismatch')
        if marked_voice is not None:
            agents = released['classroom']['stage'].get('generatedAgentConfigs', [])
            teacher = [agent for agent in agents if agent.get('id') == marked_voice.get('teacherAgentId')
                       and agent.get('role') == 'teacher']
            require(marked_voice.get('schemaVersion') == 'mira.courseware.marked-recorded-voice.v1'
                    and released['audioAudit'].get('method') == MARKED_AUDIO_METHOD
                    and marked_voice.get('bodySha256') == frozen['sourceSha256']
                    and marked_voice.get('actionCount') == released['audioAudit'].get('segments')
                    and type(marked_voice.get('markedActionCount')) is int
                    and 0 < marked_voice['markedActionCount'] <= marked_voice['actionCount']
                    and all(isinstance(marked_voice.get(field), str) and re.fullmatch(r'[a-f0-9]{64}', marked_voice[field])
                        for field in ('planSha256', 'listeningSha256'))
                    and len(teacher) == 1
                    and marked_voice.get('dynamicVoiceConfiguration') == teacher[0].get('voiceConfig'),
                    'marked_voice_release_mismatch')
        if schema == LIGHT_SCHEMA:
            require('verificationWaiver' not in frozen, 'release_invalid')
            verifier_model = _independent_verifier(frozen['identity'].get('authorModels'), frozen.get('verifier'))
            require(all(isinstance(light['gates'][gate], dict)
                        and light['gates'][gate].get('passed') is True for gate in GATES), 'release_invalid')
            verification_status = {'status': 'passed', 'verifierModel': verifier_model}
        elif schema == ADJUDICATED_LIGHT_SCHEMA:
            verification_status = validate_frozen_owner_adjudication(frozen)
        else:
            waiver = frozen.get('verificationWaiver')
            require('verifier' not in frozen and isinstance(waiver, dict) and set(waiver) == {
                'schemaVersion', 'gate', 'bodySha256', 'notesSha256', 'priorVerificationSha256',
                'confirmedBy', 'userQuote', 'confirmedAt', 'reason'}
                and waiver.get('schemaVersion') == 'mira.courseware.g7-owner-waiver.v1'
                and waiver.get('gate') == 'G7'
                and waiver.get('bodySha256') == light['source']['bodySha256']
                and waiver.get('notesSha256') == light['evidence']['notesSha256']
                and waiver.get('priorVerificationSha256') == light['evidence']['verificationSha256']
                and waiver.get('confirmedBy') == 'owner'
                and waiver.get('userQuote') == confirmation['userQuote']
                and waiver.get('confirmedAt') == confirmation['confirmedAt']
                and waiver.get('reason') == 'owner_direct_publication_without_independent_verification'
                and digest(waiver) == light['evidence']['waiverSha256']
                and all(isinstance(light['gates'][gate], dict)
                        and light['gates'][gate].get('passed') is True for gate in GATES[:-1])
                and light['gates']['G7'] == {'passed': False, 'waived': True,
                    'waiverSha256': light['evidence']['waiverSha256']}, 'release_invalid')
            verification_status = {'status': 'waived', 'waiver': waiver}
        require({k: v for k, v in prepared['review'].items() if k != 'release'} == _review(
            light['evidence'], confirmation, frozen['identity']['authorModels'], verification_status),
            'release_invalid')
        binding = frozen['textbookBinding']
        build = {'status': 'published', 'content_key': frozen['contentKey'], 'node_id': binding['nodeId'],
            'part_index': 1, 'teaching_revision': binding['teachingRevision'], 'input_json': canonical(frozen),
            'review_json': canonical(prepared['review']), 'course_id': course['id'], 'course_version': course['version'],
            'course_content_sha256': digest(prepared['content_json'])}
        result = validate_release(build, manifest, course)
        if result is None or result != prepared['release'] or result['sha256'] != prepared['content_json']['releaseSha256']:
            return ['release_invalid']
    except (ApiError, KeyError, TypeError, ValueError):
        return ['release_invalid']
    return []
