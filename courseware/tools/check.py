"""Static courseware release checks; browser and editorial audits use receipts."""
import argparse
from copy import deepcopy
from datetime import datetime
import hashlib
import html
from html.parser import HTMLParser
import json
import math
import re
import subprocess
import sys
from pathlib import Path
from urllib.parse import unquote

from courseware.kit import contract
from backend.content import g7_owner_decisions
from backend.content.courseware_official_notes import RESOURCE_NAMES, official_note_resources
from courseware.tools import game_audio


MEDIA_URL = re.compile(r'/api/classroom-media/[^/\s"\'<>]+/media/[^\s"\'<>+]+')
HASH = re.compile(r'([0-9a-fA-F]{64})(?:\.[^./]+)?$')
EMOJI = re.compile('[\U0001f000-\U0001faff\u2600-\u27bf\ufe0f\u20e3]')
OPERATIONS = {'widget_highlight', 'widget_setState', 'widget_annotation', 'widget_reveal'}
G7_OWNER_WAIVER_SCHEMA = 'mira.courseware.g7-owner-waiver.v1'


# The spoken explanation a page must carry when a lesson is checked as a teaching lesson. The pilot lesson 整理和复习 averages
# 162 characters on a slide and 131 on an interactive page; its thinnest slide has 6 lines and 100 characters.
NARRATION_MINIMUM = {'slide': (6, 100), 'interactive': (5, 90)}
# The speech voice cannot be trusted with pinyin letters: a spoken line names the character and its tone instead.
TONE_MARKED = re.compile('[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]')
# The numbered texts of a slide template (points, items, steps): the teacher lights each one while speaking about it.
NUMBERED_TEXT = re.compile(r'text_(?:point|item|step)-\d+$')
TRADITIONAL = frozenset(Path(__file__).with_name('traditional.txt').read_text(encoding='utf-8').strip())


def _g0_resources(notes):
    if not isinstance(notes, dict) or 'resourcesByOfficialPeriod' not in notes:
        return official_note_resources(notes)

    source = notes.get('source')
    if (not isinstance(source, dict) or not isinstance(source.get('path'), str)
            or not isinstance(source.get('sha256'), str)):
        raise ValueError('Legacy notes need a pinned official fetch inventory')
    root = Path(__file__).resolve().parents[2]
    try:
        path = (root / source['path']).resolve(strict=True)
        if not path.is_relative_to(root / 'output' / 'courseware-lessons'):
            raise ValueError('Legacy official fetch inventory is outside the courseware output')
        raw = path.read_bytes()
        if hashlib.sha256(raw).hexdigest() != source['sha256']:
            raise ValueError('Pinned legacy official fetch inventory changed')
        results = json.loads(raw)['results']
    except (OSError, KeyError, TypeError) as exc:
        raise ValueError('Legacy official fetch inventory is unavailable') from exc
    if not isinstance(results, list):
        raise ValueError('Legacy official fetch inventory needs a results list')
    pages = set()
    for row in results:
        if not isinstance(row, dict) or not isinstance(row.get('kind'), str):
            raise ValueError('Legacy official fetch inventory has an invalid result')
        if row.get('kind') not in RESOURCE_NAMES:
            continue
        hour, resource, page = (row.get(k) for k in ('period', 'resourceId', 'page'))
        key = (hour, row['kind'], resource, page)
        if (not isinstance(hour, str) or not hour.strip()
                or not isinstance(resource, str) or not resource.strip()
                or type(page) is not int or page < 1 or row.get('status') != 200
                or type(row.get('bytes')) is not int or row['bytes'] <= 0
                or not isinstance(row.get('sha256'), str) or not re.fullmatch('[0-9a-f]{64}', row['sha256'])
                or key in pages):
            raise ValueError('Legacy official fetch inventory has an invalid or duplicate page')
        pages.add(key)
    return official_note_resources(notes, expected_pages=pages)


def traditional(text):
    """Characters of text that exist only in Traditional Chinese; lessons are written in Simplified Chinese."""
    return ''.join(sorted({ch for ch in text if ch in TRADITIONAL}))


def body_hash(body):
    data = json.dumps(body, ensure_ascii=False, sort_keys=True, separators=(',', ':'))
    return hashlib.sha256(data.encode('utf-8')).hexdigest()


def valid_objectives(objectives):
    return isinstance(objectives, list) and bool(objectives) and all(
        isinstance(goal, str) and bool(goal.strip()) for goal in objectives)


def teaching_goal_count(notes):
    """The goals covered by verify.py: objectives plus the key and difficult points."""
    if not isinstance(notes, dict):
        return 0
    objectives = notes.get('objectives')
    count = len(objectives) if valid_objectives(objectives) else 0
    return count + sum(isinstance(notes.get(key), str) and bool(notes[key].strip()) for key in ('keyPoint', 'difficultPoint'))


def g7_owner_waiver(body, notes, verification, *, user_quote, confirmed_at):
    """Create a body-bound owner waiver without changing the earlier verification receipt."""
    try:
        stamp = datetime.fromisoformat(str(confirmed_at).replace('Z', '+00:00'))
    except (TypeError, ValueError):
        stamp = None
    if (not isinstance(user_quote, str) or not user_quote.strip() or stamp is None
            or stamp.utcoffset() is None or not isinstance(verification, dict)):
        raise ValueError('g7_owner_waiver_invalid')
    return {
        'schemaVersion': G7_OWNER_WAIVER_SCHEMA,
        'gate': 'G7',
        'bodySha256': body_hash(body),
        'notesSha256': body_hash(notes),
        'priorVerificationSha256': body_hash(verification),
        'confirmedBy': 'owner',
        'userQuote': user_quote.strip(),
        'confirmedAt': confirmed_at,
        'reason': 'owner_direct_publication_without_independent_verification',
    }


def valid_g7_owner_waiver(value, body, notes, verification):
    """Accept only the exact, current lesson scope and an untouched historical receipt."""
    if not isinstance(value, dict) or set(value) != {
            'schemaVersion', 'gate', 'bodySha256', 'notesSha256', 'priorVerificationSha256',
            'confirmedBy', 'userQuote', 'confirmedAt', 'reason'}:
        return False
    try:
        stamp = datetime.fromisoformat(str(value.get('confirmedAt', '')).replace('Z', '+00:00'))
    except (TypeError, ValueError):
        return False
    return (value.get('schemaVersion') == G7_OWNER_WAIVER_SCHEMA
            and value.get('gate') == 'G7'
            and value.get('bodySha256') == body_hash(body)
            and value.get('notesSha256') == body_hash(notes)
            and isinstance(verification, dict)
            and value.get('priorVerificationSha256') == body_hash(verification)
            and value.get('confirmedBy') == 'owner'
            and isinstance(value.get('userQuote'), str) and bool(value['userQuote'].strip())
            and stamp.utcoffset() is not None
            and value.get('reason') == 'owner_direct_publication_without_independent_verification')


def apply_g7_owner_waiver(issues, waiver, body, notes, verification):
    """Mark only G7 errors as waived; every other release gate stays blocking."""
    if waiver is None:
        return list(issues)
    if not valid_g7_owner_waiver(waiver, body, notes, verification):
        raise ValueError('g7_owner_waiver_invalid')
    found = False
    result = []
    for issue in issues:
        item = dict(issue)
        if item.get('gate') == 'G7' and item.get('severity') == 'error':
            item['severity'] = 'waived'
            item['waiver'] = G7_OWNER_WAIVER_SCHEMA
            found = True
        result.append(item)
    if not found:
        raise ValueError('g7_owner_waiver_unnecessary')
    return result


def play_issues(receipt):
    """Turn a current random-play receipt into blocking G6 issues."""
    if not isinstance(receipt, dict) or receipt.get('schemaVersion') != 'mira.courseware.autoplay-receipt.v1' \
            or not isinstance(receipt.get('pages'), list):
        return [dict(gate='G6', code='play_receipt_invalid', scene=None,
                     detail='the random-play receipt has an invalid shape', severity='error')]
    found = []
    for page in receipt['pages']:
        if not isinstance(page, dict) or type(page.get('scene')) is not int:
            found.append(dict(gate='G6', code='play_receipt_invalid', scene=None,
                              detail='a random-play page result has an invalid shape', severity='error'))
            continue
        scene, stuck = page['scene'], page.get('stuck')
        errors = page.get('errors') if isinstance(page.get('errors'), list) else []
        if errors:
            found.append(dict(gate='G6', code='page_error_in_play', scene=scene,
                              detail='; '.join(map(str, errors))[:300], severity='error'))
        if stuck and str(stuck).startswith(('no play-again', 'finish still showing')):
            found.append(dict(gate='G6', code='play_again_broken', scene=scene,
                              detail=str(stuck), severity='error'))
        elif stuck or page.get('finished') is not True:
            found.append(dict(gate='G6', code='play_unfinished', scene=scene,
                              detail=str(stuck or 'never finished'), severity='error'))
    if receipt.get('ok') is not True and not found:
        found.append(dict(gate='G6', code='play_receipt_failed', scene=None,
                          detail='the random-play receipt is not successful', severity='error'))
    return found


def strings(value):
    if isinstance(value, str):
        yield value
    elif isinstance(value, dict):
        for item in value.values():
            yield from strings(item)
    elif isinstance(value, list):
        for item in value:
            yield from strings(item)


def text_box(element):
    content = element.get('content', '')
    sizes = [float(x) for x in re.findall(r'font-size\s*:\s*([\d.]+)px', content, re.I)]
    size = max(sizes, default=16)
    paragraphs = re.split(r'</p\s*>|<br\s*/?>', content, flags=re.I)
    lines = 0
    width = max(float(element.get('width', 0)) - 20, 1)
    for part in paragraphs:
        text = html.unescape(re.sub(r'<[^>]*>', '', part))
        if text.strip():
            units = sum(1 if ord(ch) > 127 else 0.55 for ch in text)
            lines += max(1, math.ceil(units * size / width))
    height = 20 + max(lines, 1) * size * 1.5 + max(0, lines - 1) * 5
    left, top = float(element.get('left', 0)), float(element.get('top', 0))
    return left, top, left + float(element.get('width', 0)), top + height


def _enumerates_correct_quiz_label(text, options, answer):
    """Recognize literal option labels read out in their displayed order."""
    ordinals = ('第一项', '第二项', '第三项', '第四项', '第五项', '第六项')
    sides = {2: ('左边', '右边'), 3: ('左边', '中间', '右边')}.get(len(options))
    clauses = re.split(r'[，,、；;。！？!?\n]+', text)
    matched = []
    for index, option in enumerate(options):
        label = option.get('label')
        if not isinstance(label, str) or len(re.findall(r'\w', label.strip())) < 2:
            continue
        positions = (ordinals[index], sides[index]) if sides else (ordinals[index],)
        prefix = '|'.join(positions)
        pattern = rf'(?:{prefix})\s*[：:]?\s*[“「"]?{re.escape(label.strip())}[”」"]?'
        for clause_index, clause in enumerate(clauses):
            if re.fullmatch(pattern, clause.strip()):
                matched.append((clause_index, option.get('value')))
                break
    order = [clause for clause, _ in matched]
    return len(order) >= 2 and order == sorted(set(order)) and any(value == answer for _, value in matched)


def check_classroom(body, media_dir=None, *, notes=None, roster=None, receipt=None, play_receipt=None,
                    verification=None, grade=None, teaching=False, require_play=False, pending_audio=None,
                    marked_voice=None):
    """All gates over a built classroom; teaching=True also requires enough spoken explanation on every slide and page,
    no pinyin letters in a spoken line and every numbered text of a slide lit in turn."""
    issues = []

    def add(gate, code, scene, detail, severity='error'):
        issues.append(dict(gate=gate, code=code, scene=scene, detail=detail, severity=severity))

    if marked_voice is not None:
        from courseware.tools.marked_classroom_voice import ValidatedPlayback
        if (not isinstance(marked_voice, ValidatedPlayback) or marked_voice.body_sha256 != body_hash(body)
                or bool(marked_voice.playback_metadata) == (pending_audio is not None)):
            add('G3', 'marked_voice_binding_invalid', None, 'Marked pronunciation requires the exact current audio evidence')
            marked_voice = None
    game_only = set()
    try:
        if pending_audio is None:
            game_audio.verify_recordings(body)
        else:
            game_audio.verify_recordings(deepcopy(body), before_voice=True)
        game_only = game_audio.game_only_speech_ids(body)
    except ValueError as exc:
        add('G3', 'game_audio_invalid', None, str(exc))

    if notes is not None:
        if (teaching or 'objectives' in notes) and not valid_objectives(notes.get('objectives')):
            add('G0', 'objectives_invalid', None, 'Official notes objectives must be a nonempty list of nonblank strings')
        try:
            resources = _g0_resources(notes)
        except ValueError as exc:
            add('G0', 'notes_incomplete', None, str(exc))
            resources = None
        if not isinstance(resources, dict):
            resources = {}
        for name in ('teachingDesign', 'courseware', 'learningTaskSheet', 'afterClassExercise'):
            item = resources.get(name, {})
            if not isinstance(item, dict):
                add('G0', 'notes_incomplete', None, name + ' needs a resource object')
            elif item.get('status') == 'not_provided':
                # The official listing of this class hour has no such resource; the evidence names the saved listing.
                if not isinstance(item.get('evidence'), str) or not item['evidence'].strip():
                    add('G0', 'notes_incomplete', None, name + ' not_provided requires evidence')
            elif not isinstance(item.get('findings'), list) or not item['findings'] or not isinstance(item.get('pageRefs'), list) or not item['pageRefs']:
                add('G0', 'notes_incomplete', None, name + ' requires findings and pageRefs')
        bad = traditional(json.dumps(notes, ensure_ascii=False))
        if bad:
            add('G0', 'traditional_chinese', None, 'official notes: ' + bad)
        facts = notes.get('factChecks', [])
        if not isinstance(facts, list):
            add('G0', 'fact_check_incomplete', None, 'factChecks must be a list')
        else:
            for number, fact in enumerate(facts, 1):
                claims = fact.get('claims') if isinstance(fact, dict) else None
                sources = fact.get('sources') if isinstance(fact, dict) else None
                valid_sources = isinstance(sources, list) and len(sources) >= 2 and all(
                    isinstance(source, dict) and isinstance(source.get('resource'), str)
                    and source['resource'] in resources and isinstance(source.get('pageRefs'), list)
                    and bool(source['pageRefs']) and isinstance(source.get('finding'), str)
                    and bool(source['finding'].strip()) for source in sources or [])
                if not isinstance(claims, list) or not claims or not all(
                        isinstance(claim, str) and claim.strip() for claim in claims) or not valid_sources:
                    add('G0', 'fact_check_incomplete', None,
                        'factChecks[%d] needs claims and two cited official resources' % number)

    scenes = body.get('scenes', [])
    speech_count = question_count = 0
    answers = []
    referenced = set()
    for index, scene in enumerate(scenes, 1):
        actions = scene.get('actions', [])
        waits = [a for a in actions if 'waitForDemoResult' in a]
        if waits:
            html_source = scene.get('content', {}).get('html') or ''
            supported = scene.get('type') == 'interactive' and contract.WIDGET_DEMO_RESULT in html_source \
                and '<meta name="mira-activity-checkpoint" content="v1">' not in html_source
            valid = len(waits) == 1 and all(
                a.get('type') == 'widget_setState' and a['waitForDemoResult'] is True
                and contract.valid_demo_result_state(a.get('state')) for a in waits)
            if not supported or not valid:
                add('G3', 'widget_demo_result_invalid', index,
                    'Wait once for a supported kit game to start or release the first teacher demonstration')
        for position, action in enumerate(actions):
            if 'demoRecording' not in action:
                continue
            recording = action['demoRecording']
            sha256 = recording.get('sha256') if isinstance(recording, dict) else None
            stage_id = body.get('stage', {}).get('id')
            if (len(waits) != 1 or action.get('type') != 'widget_setState'
                    or action.get('waitForDemoResult') is not True
                    or 'recording-ready' not in (scene.get('content', {}).get('html') or '')
                    or not contract.valid_demo_recording_release(action.get('state'))
                    or not contract.has_demo_recording_hold(actions[:position])
                    or not isinstance(sha256, str) or not re.fullmatch('[a-f0-9]{64}', sha256)
                    or not isinstance(stage_id, str) or not re.fullmatch('[A-Za-z0-9_-]+', stage_id)
                    or set(recording) != {'audioUrl', 'sha256'}
                    or recording['audioUrl'] != f'/api/classroom-media/{stage_id}/media/recording-{sha256}.wav'):
                add('G3', 'widget_demo_recording_invalid', index,
                    'Play a registered same-classroom WAV only before releasing the first held teacher demonstration')
        speeches = [a for a in actions if a.get('type') == 'speech']
        teaching_speeches = [a for a in speeches if (scene.get('id'), a.get('id')) not in game_only]
        speech_count += len(speeches)
        if teaching and scene.get('type') in NARRATION_MINIMUM:
            lines, characters = NARRATION_MINIMUM[scene['type']]
            spoken = sum(len(a.get('text', '')) for a in teaching_speeches)
            if len(teaching_speeches) < lines or spoken < characters:
                add('G3', 'narration_thin', index, '%d lines and %d characters of speech; a %s needs at least %d lines and %d characters that explain the knowledge' % (
                    len(teaching_speeches), spoken, scene['type'], lines, characters))
        if teaching:
            for action in speeches:
                identity = (scene.get('id'), action.get('id'))
                marked_action = marked_voice is not None and identity in marked_voice.marked_actions
                if marked_action and pending_audio is not None:
                    add('G3', 'marked_voice_listening_pending', index, str(action.get('id')) +
                        ': planned registered phonics; the final recording still needs accepted human listening', 'warn')
                if TONE_MARKED.search(action.get('text', '')) and not marked_action:
                    add('G3', 'speech_pinyin', index, str(action.get('id', 'speech')) + ': say the character and its tone name, not pinyin letters')
            if scene.get('type') == 'slide':
                numbered = [e['id'] for e in scene.get('content', {}).get('canvas', {}).get('elements', []) if NUMBERED_TEXT.match(str(e.get('id', '')))]
                lit = list(dict.fromkeys(a.get('elementId') for a in actions if a.get('type') in ('spotlight', 'laser') and a.get('elementId') in numbered))
                if lit != [name for name in numbered if name in lit] or len(lit) < len(numbered):
                    add('G3', 'spotlight_gap', index, 'lit in the order %s; the teacher must light every one of %s in that order' % (lit, numbered))
        for action in speeches:
            if (not action.get('audioUrl') and not (pending_audio is not None
                    and 'audioUrl' not in action and action.get('id') in pending_audio[0])):
                add('G1', 'speech_audio_missing', index, str(action.get('id', 'speech')))
            text = action.get('text', '')
            if len(text) > 25:
                add('G3', 'speech_too_long', index, str(action.get('id', 'speech')) + ': %d characters' % len(text), 'error' if len(text) > 40 else 'warn')
            if any(phrase in text for phrase in ('自己读题', '请你读')):
                add('G4', 'self_read_instruction', index, str(action.get('id', 'speech')))

        for action in actions:
            if action.get('type') == 'discussion':
                # A live discussion calls a paid model (paid classroom interactions are off) and the student runtime
                # seats only its own roster. Write the question as a pre-recorded teacher line instead.
                add('G3', 'discussion_not_allowed', index, str(action.get('id', 'discussion')) + ': write it as a teacher line such as 小满问：…')

        texts = [(str(a.get('id', 'speech')), a.get('text', '')) for a in speeches]
        if scene.get('type') == 'slide':
            texts += [(str(e.get('id', '')), re.sub(r'<[^>]*>', '', e.get('content', ''))) for e in scene.get('content', {}).get('canvas', {}).get('elements', []) if e.get('type') == 'text']
        if scene.get('type') == 'quiz':
            for q in scene.get('content', {}).get('questions', []):
                texts.append((str(q.get('id', '')), ' '.join([q.get('question', ''), q.get('analysis', '')] + [str(o.get('label', '')) for o in q.get('options', [])])))
        for name, text in texts:
            bad = traditional(text)
            if bad:
                add('G3', 'traditional_chinese', index, name + ': ' + bad)

        if scene.get('type') == 'slide':
            elements = scene.get('content', {}).get('canvas', {}).get('elements', [])
            boxes = [(e.get('id', ''), text_box(e)) for e in elements if e.get('type') == 'text']
            for name, box in boxes:
                if box[0] < -1 or box[1] < -1 or box[2] > 1001 or box[3] > 563.5:
                    add('G2', 'slide_text_outside', index, str(name))
            for i, (name, a) in enumerate(boxes):
                for other, b in boxes[i + 1:]:
                    if min(a[2] - 10, b[2] - 10) - max(a[0] + 10, b[0] + 10) > 1 and min(a[3] - 10, b[3] - 10) - max(a[1] + 10, b[1] + 10) > 1:
                        add('G2', 'slide_text_overlap', index, '%s / %s' % (name, other))

        if scene.get('type') == 'interactive':
            page = scene.get('content', {}).get('html', '')
            if len([a for a in actions if a.get('type') in OPERATIONS]) < 3:
                add('G3', 'interactive_operations_missing', index, 'At least three page operations required')
            if len(teaching_speeches) < 3:
                add('G3', 'interactive_speech_missing', index, 'At least three speech actions required')
            if not re.search(r'#cv\s*\{[^}]*\bwidth\s*:\s*1280px\s*;[^}]*\bheight\s*:\s*720px\s*[;}]', page, re.I):
                add('G3', 'interactive_stage_missing', index, 'Fixed 1280 x 720 #cv stage required')
            for action in actions:
                kind = action.get('type')
                if kind in {'widget_highlight', 'widget_annotation', 'widget_reveal'}:
                    target = action.get('target', '')
                    ident = target[1:] if target.startswith('#') else ''
                    literal = bool(ident and re.search(r'(["\'])' + re.escape(ident) + r'\1', page))
                    dynamic = re.fullmatch(r'(.+?)-\d+(?:-\d+)*', ident)
                    if not literal and not (dynamic and dynamic.group(1) + '-' in page):
                        add('G3', 'interactive_target_missing', index, str(target))
                if kind == 'widget_setState':
                    keys = action.get('state', {})
                    missing = [key for key in keys if not re.search(r'(?<![\w$])' + re.escape(key) + r'(?![\w$])', page)]
                    if not keys:
                        add('G3', 'interactive_state_missing', index, 'No state keys')
                    for key in missing:
                        add('G3', 'interactive_state_missing', index, key, 'error' if len(missing) == len(keys) else 'warn')

        if scene.get('type') == 'quiz':
            for question in scene.get('content', {}).get('questions', []):
                question_count += 1
                name = str(question.get('id', question_count))
                options = question.get('options', [])
                values = [o.get('value') for o in options]
                if not 2 <= len(values) <= 6 or any(v is None for v in values) or len(set(map(str, values))) != len(values):
                    add('G4', 'quiz_options_invalid', index, name)
                answer = question.get('answer')
                if not isinstance(answer, list) or len(answer) != 1 or answer[0] not in values:
                    add('G4', 'quiz_answer_invalid', index, name)
                else:
                    answers.append(answer[0])
                    if (pending_audio is not None and grade in (1, 2) and 2 <= len(options) <= 6
                            and isinstance(question.get('question'), str)
                            and _enumerates_correct_quiz_label(question['question'], options, answer[0])):
                        add('G4', 'quiz_positional_label_disclosure', index,
                            f'{name}: 题干按位置读出多个选项的标签，包含正确项。请核对是否替孩子作答。', 'warn')
                for field in ('analysis', 'skill', 'questionAudioUrl'):
                    if (field == 'questionAudioUrl' and pending_audio is not None
                            and field not in question and question.get('id') in pending_audio[1]):
                        continue
                    if not isinstance(question.get(field), str) or not question[field].strip():
                        add('G4', 'quiz_' + field + '_missing', index, name)
                text = question.get('question', '')
                if any(phrase in text for phrase in ('自己读题', '请你读')):
                    add('G4', 'self_read_instruction', index, name)
                if grade in (1, 2):
                    visuals = question.get('optionVisuals')
                    if not isinstance(visuals, dict) or set(visuals) != set(map(str, values)) or any(not isinstance(v, dict) or v.get('kind') not in ('image', 'quantity', 'people') for v in visuals.values()):
                        add('G4', 'quiz_visuals_invalid', index, name)
                    if EMOJI.search(text) or any(EMOJI.search(str(o.get('label', ''))) for o in options):
                        add('G4', 'quiz_emoji', index, name)

    if len(answers) >= 2:
        # A child who always taps the same place must not pass by luck.
        value, count = max(((v, answers.count(v)) for v in set(answers)), key=lambda pair: (pair[1], str(pair[0])))
        if count * 2 > len(answers):
            add('G4', 'answer_position_skewed', None, '%s is the answer to %d of %d questions' % (value, count, len(answers)))

    if media_dir is not None:
        directory = Path(media_dir)
        for value in strings(body):
            for match in MEDIA_URL.finditer(value):
                filename = unquote(match.group().split('/media/', 1)[1].split('?', 1)[0].split('#', 1)[0])
                if not filename or '/' in filename or filename in ('.', '..'):
                    continue
                referenced.add(filename)
        for filename in sorted(referenced):
            path = directory / filename
            if not path.is_file():
                add('G1', 'media_missing', None, filename)
            else:
                match = HASH.search(filename)
                if match and hashlib.sha256(path.read_bytes()).hexdigest() != match.group(1).lower():
                    add('G1', 'media_hash_mismatch', None, filename)
        if directory.is_dir():
            for path in sorted(directory.iterdir()):
                if path.is_file() and path.name not in referenced:
                    add('G1', 'media_unreferenced', None, path.name, 'warn')
        else:
            add('G1', 'media_directory_missing', None, str(directory))

    # This checks configuration only, not the recorded audio.
    voices = json.loads(Path(__file__).with_name('voices.json').read_text(encoding='utf-8'))
    for agent in body.get('stage', {}).get('generatedAgentConfigs', []):
        name = agent.get('name', '')
        voice = agent.get('voiceConfig', {}).get('voiceId')
        if not voice:
            add('G5', 'voice_missing', None, name)
        if roster is not None:
            if name not in roster:
                add('G5', 'roster_agent_missing', None, name)
            elif voice and voice not in voices.get(roster[name], []):
                add('G5', 'voice_gender_mismatch', None, name + ': ' + str(voice))
        if marked_voice is not None and marked_voice.playback_metadata.get('teacherAgentId') == agent.get('id'):
            from courseware.tools.marked_classroom_voice import recorded_voice_gender
            metadata = marked_voice.playback_metadata
            if (metadata['dynamicVoiceConfiguration'] != agent.get('voiceConfig')
                    or not roster or recorded_voice_gender(metadata['preRecordedVoice']) != roster.get(name)):
                add('G5', 'marked_recording_voice_mismatch', None, name + ': prerecorded voice provenance or gender differs')

    digest = body_hash(body)
    if receipt is not None:
        if receipt.get('bodySha256') != digest or receipt.get('ok') is not True:
            add('G6', 'audit_receipt_stale', None, 'Body hash or audit result does not match')
        viewports = receipt.get('viewports', [])
        if not all(v in viewports for v in ('1280x720', '1000x563', '640x360')):
            add('G6', 'audit_receipt_missing_viewport', None, 'Required viewports: 1280x720, 1000x563, 640x360')
    if play_receipt is None:
        if require_play:
            add('G6', 'play_receipt_missing', None, 'the random-play check has not run')
    elif not isinstance(play_receipt, dict):
        issues += play_issues(play_receipt)
    elif play_receipt.get('bodySha256') != digest:
        add('G6', 'play_receipt_stale', None, 'the random-play receipt belongs to another build')
    else:
        expected = [index for index, scene in enumerate(scenes, 1) if scene.get('type') == 'interactive']
        actual = [page.get('scene') for page in play_receipt.get('pages', []) if isinstance(page, dict)]
        if actual != expected:
            add('G6', 'play_receipt_incomplete', None, 'played scenes %s; expected %s' % (actual, expected))
        for item in play_receipt.get('pages', []):
            if not isinstance(item, dict) or type(item.get('scene')) is not int:
                continue
            number = item['scene']
            if not 1 <= number <= len(scenes):
                continue
            content = scenes[number - 1].get('content') or {}
            if ('data-guided-media-activity' in str(content.get('html', ''))
                    and (item.get('method') != 'guided-media' or item.get('finishedAgain') is not True)):
                add('G6', 'guided_media_playback_unverified', number, 'Two complete real-media playbacks required')
        issues += play_issues(play_receipt)
    if verification is not None:
        if verification.get('bodySha256') != digest:
            add('G7', 'verification_receipt_stale', None, 'Body hash does not match')
        if verification.get('disagreements') != []:
            add('G7', 'verification_disagreements', None, 'Disagreements must be empty')
        if not isinstance(verification.get('speechChecked'), int) or verification['speechChecked'] < speech_count or not isinstance(verification.get('questionsChecked'), int) or verification['questionsChecked'] < question_count:
            add('G7', 'verification_incomplete', None, 'Counts must cover all speech and questions')
        if notes is not None and verification.get('notesSha256') != body_hash(notes):
            add('G7', 'verification_notes_stale', None, 'Official-notes hash does not match')
        goals = teaching_goal_count(notes)
        if goals and (type(verification.get('goalsChecked')) is not int or verification['goalsChecked'] < goals):
            add('G7', 'verification_teaching_incomplete', None, 'Checked %s of %s teaching goals' % (
                verification.get('goalsChecked'), goals))
    return issues


def prevoice_completion_warnings(body):
    """Find narrow, unconditional result claims in authored teaching speech.

    This is a lexical warning, not a semantic verdict or runtime attestation.
    Adjacent game pages and widget state commands cannot prove child completion.
    Runtime-generated feedback is not inspected; only frozen speech actions are.
    """
    completed = r'(?:完成|做完|走完|通过|通关|配对|匹配|写齐|收齐|拍到|核对过|走到|到达|答对|选对|找到)'
    explicit = re.compile(r'^(?P<actor>你们?|我们)(?P<prefix>[^，,。！？!?；;]{0,24}?)'
                          + r'(?P<verb>' + completed + r')(?P<suffix>[^，,。！？!?；;]{0,16})')
    passive = re.compile(r'^(?P<object>[^，,。！？!?；;]{1,16}?)(?:已经|都|按[^，,。！？!?；;]{1,8})?'
                         r'(?:写齐|收齐|拍到|核对过)(?:了)?[。！!，,]?$')
    task_object = re.compile(r'(?:[这本](?:一)?[关站轮]的[^，,。]{1,8}|'
                             r'[^，,。]{0,10}(?:卡|位|片段|看法|照片|路线|线索|顺序|地标|图形|数字|任务|题目))$')
    next_step = re.compile(r'^(?:请|再|现在|接着)?(?:把|沿|找出|继续|去|往|朝|这一[站关]通过)')
    conditional = re.compile(r'(?:如果|假如|假设|要是|只要|当你|当我们|等你|等我们|做完后|完成后|'
                             r'之后|以后|才能|才可以|再说|才说|假装|扮演|故事里|故事中)')
    conditional_completion = re.compile(r'(?:完成|做完|配对|写齐|拍到)[^，,。！？]{0,12}后|'
                                        r'(?:当|等)[^，,。！？]{1,16}(?:时|后)')
    negative = re.compile(r'(?:还没|没有|并未|并非|不是|不能|不代表|不等于|不要说|别说|尚未)')
    quotes = re.compile(r'“[^”]*”|「[^」]*」|『[^』]*』|"[^"]*"')
    # A compiler-reused cue is still spoken in its original teaching scene.
    # Reuse the existing manifest/text/speechId validator; neither a raw
    # gameAudio-looking field nor a nearby interactive page proves a reference.
    cue_references = {}
    try:
        for content, _clean, _urls in game_audio._recordings(body):
            targets = [scene for scene in body.get('scenes', [])
                       if scene.get('content') is content and content.get('type') == 'interactive']
            if len(targets) != 1:
                continue
            manifest = json.loads(game_audio._MANIFEST.findall(content['html'])[0])
            for cue in manifest['cues']:
                cue_references.setdefault(cue['speechId'], []).append({
                    'sceneId': targets[0]['id'], 'cueId': cue['id']})
    except (AttributeError, IndexError, KeyError, TypeError, ValueError):
        # Invalid narration retains its existing G3 game_audio_invalid check.
        # Do not infer references from an unvalidated manifest.
        pass
    cue_object = r'(?:[这那](?:一)?|[一二三四两几])?(?:张|块|条|个|组)?(?:边|纸片|拼片|图形|空位|缺口)'
    cue_result = re.compile(r'^' + cue_object + r'(?:把' + cue_object + r')?'
                            r'(?:都|已经|已|正好|刚好|刚刚|刚|也){0,2}'
                            r'(?:贴|对|补|填|拼)(?:齐|进|满|好)了(?P<after>[^，,。！？!?；;]{0,12})$')
    warnings = []
    digest = body_hash(body)
    for number, scene in enumerate(body.get('scenes', []), 1):
        if scene.get('type') not in ('slide', 'interactive'):
            continue
        for ordinal, action in enumerate(scene.get('actions', []), 1):
            if action.get('type') != 'speech' or not isinstance(action.get('text'), str):
                continue
            text = action['text']
            # Do not classify quoted characters' lines as classroom results.
            unquoted = quotes.sub('', text)
            sentences = re.findall(r'[^。！？!?；;]+[。！？!?；;]?', unquoted)
            candidate = None
            for sentence in sentences:
                if ('?' in sentence or '？' in sentence or conditional.search(sentence)
                        or conditional_completion.search(sentence)
                        or negative.search(sentence)):
                    continue
                clauses = re.split(r'[，,：:]', sentence)
                for clause in clauses:
                    match = explicit.match(clause.strip())
                    if not match:
                        continue
                    prefix, verb, suffix = match['prefix'], match['verb'], match['suffix']
                    marked_before = bool(re.match(r'^(?:也|都|现在)?(?:已经|已|刚刚|刚才|刚)', prefix))
                    marked_after = suffix.startswith('了') or suffix.endswith('了') or verb == '核对过'
                    has_aspect = marked_before or marked_after
                    modal = r'(?:要|可以|应该|试着|记得|请|先|再|想|准备|打算|需要)'
                    intended = bool(re.match(modal, prefix) or re.search(modal + '$', prefix))
                    sequence_condition = bool(re.match(r'^(?:了)?(?:就|后|才|再)', suffix))
                    teacher_example = match['actor'] == '我们' and bool(re.search(r'示范|演示|讲解|例子|例题', match.group()))
                    # 找到 is common in word explanations; require an explicit
                    # prior time/aspect marker rather than infer achievement.
                    definite_result = verb != '找到' or marked_before
                    if has_aspect and definite_result and not (intended or sequence_condition or teacher_example):
                        candidate = clause.strip()
                        break
                if candidate:
                    break
            if (candidate is None and not conditional.search(unquoted)
                    and not conditional_completion.search(unquoted) and not negative.search(unquoted)):
                # Elliptical result + immediate instruction/milestone, rather
                # than a mere count, a named story actor or teacher modeling.
                if not re.search(r'(?:我|老师)[^。！？]{0,12}(?:示范|演示|先来|先把)', unquoted):
                    clauses = [part.strip() for part in re.findall(r'[^。！？!?；;，,]+[。！？!?；;，,]?', unquoted)]
                    for clause, following in zip(clauses, clauses[1:]):
                        if '?' in clause or '？' in clause:
                            continue
                        clause = clause.rstrip('。！!；;，,')
                        match = passive.match(clause)
                        if (match and task_object.fullmatch(match['object']) and next_step.match(following)
                                and re.search(r'已经|了|过', clause)):
                            candidate = clause
                            break
            references = cue_references.get(action.get('id'), [])
            if (candidate is None and references and scene.get('type') == 'slide'
                    and scene.get('content', {}).get('type') == 'slide'
                    and not re.search(r'示范|演示|例子|例题|故事|图中|图里|图上', unquoted)):
                # Narrow object-result wording only when a real game cue
                # points back to this ordinary slide. Other cue instructions
                # remain G7's contextual review, not completion warnings.
                for sentence in sentences:
                    if ('?' in sentence or '？' in sentence or conditional.search(sentence)
                            or conditional_completion.search(sentence) or negative.search(sentence)
                            or re.search(r'一旦|就能|就可以|才算', sentence)):
                        continue
                    for clause in re.split(r'[，,：:]', sentence):
                        clause = clause.strip().rstrip('。！!；;')
                        match = cue_result.fullmatch(clause)
                        if match and not re.search(r'就|后|才|再|吗|呢', match['after']):
                            candidate = clause
                            break
                    if candidate:
                        break
            if candidate is not None:
                warnings.append(dict(gate='G3', code='unconditional_learner_completion', scene=number,
                    severity='warn', detail=(f"actionId={action.get('id')} actionOrdinal={ordinal} "
                        f"sceneType={scene.get('type')} bodySha256={digest} "
                        f"textSha256={hashlib.sha256(text.encode('utf-8')).hexdigest()} "
                        + (f"gameCueReferences={json.dumps(references, ensure_ascii=False, separators=(',', ':'))} "
                           if references else '') +
                        f"candidate={candidate!r}; authored speech does not prove child completion; "
                        'check conditional/runtime evidence independently (this warning is not G7).')))
    return warnings


def prevoice_handoff_error_warnings(body):
    """Flag narrow, unqualified miss language in the ordinary handoff lecture."""
    occurrence = re.compile(
        r'^(?:你们?)?(?:第一次|这次|这一轮|刚才|刚刚|刚|又)?'
        r'(?:没(?:有)?(?:配上|吃对|答对|选对|打中)|(?:又)?(?:答|选|吃|配|打)?错了)'
        r'(?!时|后|的时候|的话|怎么办|\s*就)'
    )
    conditional = re.compile(r'^(?:如果|假如|假设|要是|倘若|万一|当|等到|遇到)')
    try:
        managed = game_audio.game_only_speech_ids(body)
    except (AttributeError, IndexError, KeyError, TypeError, ValueError):
        # An invalid or ambiguous cue cannot exempt the ordinary speech.
        managed = set()

    warnings = []
    digest = body_hash(body)
    for number, scene in enumerate(body.get('scenes', []), 1):
        content = scene.get('content', {})
        if (scene.get('type') != 'interactive' or content.get('type') != 'interactive'
                or not re.search(r'\bK\s*\.\s*game\s*\(', content.get('html') or '')):
            continue
        handoff = None
        for ordinal, action in enumerate(scene.get('actions', []), 1):
            state = action.get('state')
            if action.get('type') == 'widget_setState' and isinstance(state, dict) and type(state.get('demo')) is bool:
                handoff = None if state['demo'] else action.get('id', ordinal)
            text = action.get('text')
            if (handoff is None or action.get('type') != 'speech' or not isinstance(text, str)
                    or (scene.get('id'), action.get('id')) in managed):
                continue
            sentences = re.findall(r'[^。！？!?；;]+[。！？!?；;]?', text)
            candidate = next((sentence.strip() for sentence in sentences
                              if not sentence.endswith(('?', '？'))
                              and not conditional.match(sentence.strip())
                              and occurrence.match(sentence.strip())), None)
            if candidate:
                warnings.append(dict(gate='G3', code='unconditional_handoff_error', scene=number,
                    severity='warn', detail=(f"sceneId={scene.get('id')} actionId={action.get('id')} "
                        f"actionOrdinal={ordinal} handoffActionId={handoff} bodySha256={digest} "
                        f"textSha256={hashlib.sha256(text.encode('utf-8')).hexdigest()} "
                        f"candidate={candidate!r}; ordinary handoff speech plays without a player miss; "
                        'check that the line names a condition or that the error event owns its playback.')))
    return warnings


def prevoice_demo_contract_issues(body):
    """New classic teacher sequences must use the existing ready/result protocol.

    The unvoiced compiler entry point owns this check. Frozen legacy release
    checks and their original evidence keep their previous contract.
    """
    issues = []
    catalog = json.loads((Path(__file__).resolve().parents[1] / 'kit/game_templates/catalog.json').read_bytes())
    entries = {version['entryPoint'] for template in catalog['templates'] for version in template['versions']
               if version.get('configuration') == 'classic' and version.get('teacherDemo') == 'firstAction'}
    entry_pattern = re.compile(r'\b(?:' + '|'.join(
        r'\s*\.\s*'.join(re.escape(part) for part in entry.split('.')) for entry in sorted(entries)) + r')\s*\(')
    for index, scene in enumerate(body.get('scenes', []), 1):
        html_source = scene.get('content', {}).get('html') or ''
        if scene.get('type') != 'interactive' or not entry_pattern.search(html_source):
            continue
        actions = scene.get('actions', [])
        starts = [(position, action) for position, action in enumerate(actions)
                  if action.get('type') == 'widget_setState'
                  and isinstance(action.get('state'), dict) and action['state'].get('demo') is True]
        valid = bool(starts) and contract.WIDGET_DEMO_RESULT in html_source
        for position, action in starts:
            if action.get('waitForDemoResult') is True and contract.valid_demo_result_state(action['state']):
                continue
            if not contract.has_demo_recording_hold([action]):
                valid = False
                break
            # A wait after a reset, handoff or another round mutation cannot
            # release this held demonstration. Speech/highlights may intervene.
            release = next((later for later in actions[position + 1:]
                            if later.get('type') == 'widget_setState'
                            and isinstance(later.get('state'), dict)
                            and later['state'].keys() & {'demo', 'pause', 'level', 'restart'}), None)
            if not (release and release.get('waitForDemoResult') is True
                    and contract.valid_demo_recording_release(release['state'])):
                valid = False
                break
        if not valid:
            issues.append(dict(gate='G3', code='prevoice_demo_contract_missing', scene=index,
                               detail='A classic teacher game needs a supported first-demo start or held release '
                                      'with waitForDemoResult before the player handoff', severity='error'))
    return issues


def _student_activity_controls():
    backend = str(Path(__file__).resolve().parents[2] / 'backend')
    sys.path.insert(0, backend)
    try:
        from content import student_activity_controls
        return student_activity_controls
    finally:
        sys.path.remove(backend)


def prevoice_listen_match_disclosure_warnings(body, source):
    """Flag listen-and-match cues that add a concrete instruction naming the picture."""
    controls = _student_activity_controls()
    command = re.compile(r'^听[，,][^，,。！？\s]{1,8}[。！]\s*找(?:到)?\s*'
                         r'(?P<clue>[^，,。！？]{1,24})(?:的(?:图(?:片|画)?|画(?:面)?|人)|的中间)[。！]?$')
    generic = {'对应', '相应', '合适', '正确', '合适词语', '和词语对应', '和这个词匹配'}
    try:
        lesson = json.loads((source / 'lesson.json').read_text(encoding='utf-8'))
        catalog_path = Path(__file__).resolve().parents[1] / 'kit/game_templates/catalog.json'
        catalog = json.loads(catalog_path.read_text(encoding='utf-8'))
        listening = {row['outlineId'] for row in controls._source_games(source, lesson, catalog)
                     if row['template'] == 'wordBubbles'}
        references = game_audio.cue_speech_references(body) if listening else []
    except (OSError, ValueError, KeyError, TypeError):
        return []  # Source/template or audio validation keeps its existing owning checks.
    selected = {row['id'] for row in body['scenes'] if row.get('outlineId') in listening}
    warnings = []
    for row in references:
        match = command.fullmatch(row['text'].strip())
        if row['targetSceneId'] in selected and match and match['clue'] not in generic:
            warnings.append(dict(gate='G3', code='listen_match_cue_picture_disclosure', severity='warn',
                scene=row['sourceSceneNumber'],
                detail=f"actionId={row['speechId']} cueId={row['cueId']} may describe the matching picture: {row['text']}"))
    return warnings


class _ExplicitInteractiveImages(HTMLParser):
    """Collect only directly identified authored images, not JS or CSS guesses."""

    def __init__(self):
        super().__init__()
        self.images = []

    def handle_starttag(self, tag, attrs):
        if tag == 'img':
            fields = dict(attrs)
            if fields.get('id') and fields.get('src'):
                self.images.append((fields['id'], fields['src']))


def prevoice_reused_stem_image_warnings(body, media_dir):
    """Report identical anchored teaching images for semantic review, not as a verdict."""
    if media_dir is None:
        return []
    root = Path(media_dir).resolve()
    stage_id = body.get('stage', {}).get('id')
    if not isinstance(stage_id, str) or not re.fullmatch(r'[\w-]+', stage_id):
        return []
    prefix = f'/api/classroom-media/{stage_id}/media/'
    checked = {}

    def image_digest(url):
        if not isinstance(url, str) or not url.startswith(prefix) or not MEDIA_URL.fullmatch(url):
            return None
        if url not in checked:
            name = unquote(url.split('/media/', 1)[1].split('?', 1)[0].split('#', 1)[0])
            path = root / name
            claimed = HASH.search(name)
            result = None
            if (claimed and Path(name).name == name and not path.is_symlink() and path.is_file()):
                raw_hash = hashlib.sha256(path.read_bytes()).hexdigest()
                if raw_hash == claimed.group(1).lower():
                    result = raw_hash
            # Unavailable or mismatched bytes are handled by the ordinary media gate.
            checked[url] = result
        return checked[url]

    scenes = body['scenes']
    anchored = {}
    for scene in scenes:
        scene_type = scene.get('type')
        content = scene.get('content', {})
        actions = scene.get('actions', [])
        if scene_type == 'slide':
            targets = {action.get('elementId') for action in actions
                       if action.get('type') in ('spotlight', 'laser')}
            images = [(element.get('id'), element.get('src')) for element in content.get('canvas', {}).get('elements', [])
                      if element.get('type') == 'image']
        elif scene_type == 'interactive':
            targets = {action['target'][1:] for action in actions
                       if action.get('type') in ('widget_highlight', 'widget_reveal')
                       and isinstance(action.get('target'), str)
                       and re.fullmatch(r'#[A-Za-z][\w:.-]*', action['target'])}
            markup = _ExplicitInteractiveImages()
            markup.feed(content.get('html') or '')
            images = markup.images
        else:
            continue
        for element_id, url in images:
            if element_id and element_id in targets:
                digest = image_digest(url)
                if digest:
                    anchored.setdefault(digest, []).append((scene.get('id'), element_id, url))

    warnings = []
    for index, scene in enumerate(scenes, 1):
        if scene.get('type') != 'quiz':
            continue
        for question in scene.get('content', {}).get('questions', []):
            visual = question.get('visual')
            if not isinstance(visual, dict) or visual.get('kind') != 'image':
                continue
            url = visual.get('src')
            digest = image_digest(url)
            for source_scene, target, source_url in anchored.get(digest, []):
                warnings.append(dict(gate='G3', code='quiz_stem_matches_teaching_image', scene=index, severity='warn',
                    detail=f"{scene.get('id')}/{question.get('id')}: 题干图 {url} 与课堂引用图 "
                           f"{source_scene}/{target} {source_url} 字节相同（SHA-256 {digest}）。"
                           "请核对是否重复完整例子，或仅复用通用素材。"))
    return warnings


def check_prevoice(draft, notes, media_dir, *, grade=None, marked_voice=None):
    """Check a build.prepare draft before sending it for review or recording."""
    # The publishing module imports from the backend deployment's root.
    backend = str(Path(__file__).resolve().parents[2] / 'backend')
    sys.path.insert(0, backend)
    try:
        from content.courseware_release import _finding, _page_reference, _text
    finally:
        sys.path.remove(backend)

    def issue(gate, code, detail):
        return dict(gate=gate, code=code, scene=None, detail=detail, severity='error')

    try:
        resources = _g0_resources(notes)
    except ValueError as exc:
        return [issue('G0', 'notes_incomplete', str(exc))]
    if not isinstance(resources, dict):
        return [issue('G0', 'notes_incomplete', 'Official notes need a resources object')]
    notes_issues = []
    for name in ('teachingDesign', 'courseware', 'learningTaskSheet', 'afterClassExercise'):
        item = resources.get(name)
        if not isinstance(item, dict):
            notes_issues.append(issue('G0', 'notes_incomplete', name + ' needs a resource object'))
            continue
        if item.get('status') == 'not_provided':
            if not _text(item.get('evidence')):
                notes_issues.append(issue('G0', 'notes_incomplete', name + ' not_provided requires evidence'))
            continue
        refs, findings = item.get('pageRefs'), item.get('findings')
        if not isinstance(refs, list) or not refs or not isinstance(findings, list) or not findings:
            notes_issues.append(issue('G0', 'notes_incomplete', name + ' requires findings and pageRefs'))
            continue
        for index, reference in enumerate(refs, 1):
            if not _page_reference(reference):
                notes_issues.append(issue('G0', 'page_reference_invalid', f'{name}.pageRefs[{index}]'))
        for index, finding in enumerate(findings, 1):
            if not _finding(finding, resource_name=name, resource_refs=refs):
                notes_issues.append(issue('G0', 'finding_reference_invalid', f'{name}.findings[{index}]'))
    if notes_issues:
        return notes_issues

    if (not isinstance(draft, dict) or not isinstance(draft.get('body'), dict)
            or not isinstance(draft.get('lines'), list) or not isinstance(draft.get('questionAudio'), dict)):
        raise ValueError('--prevoice requires a draft.json from build prepare')
    body = draft['body']
    scenes = body.get('scenes')
    if not isinstance(scenes, list) or not scenes:
        raise ValueError('--prevoice requires a draft with at least one scene')
    if not all(isinstance(row, dict) and isinstance(row.get('id'), str)
               and isinstance(row.get('text'), str) for row in draft['lines']):
        raise ValueError('--prevoice requires compiler-generated recording lines')
    lines = {row['id']: row['text'] for row in draft['lines']}
    if len(lines) != len(draft['lines']):
        raise ValueError('--prevoice found duplicate recording line IDs')
    expected = set()
    questions = set()
    audio_issues = []
    for scene in scenes:
        scene_expected = set()
        for action in scene.get('actions', []):
            if action.get('type') != 'speech':
                continue
            ident = action.get('id')
            if 'audioUrl' in action or 'audioId' in action:
                audio_issues.append(issue('G1', 'prevoice_audio_already_bound', str(ident)))
            elif ident in lines and action.get('text') == lines[ident]:
                scene_expected.add(ident)
        expected.update(scene_expected)
        if scene.get('type') == 'quiz':
            for question in scene.get('content', {}).get('questions', []):
                ident = question.get('id')
                if 'questionAudioUrl' in question:
                    audio_issues.append(issue('G4', 'prevoice_audio_already_bound', str(ident)))
                else:
                    recording = draft['questionAudio'].get(ident)
                    if isinstance(recording, str) and recording in scene_expected and lines[recording] == question.get('question'):
                        questions.add(ident)
    try:
        cue_warnings = game_audio.authoring_warnings(body)
    except (ValueError, KeyError, TypeError):
        cue_warnings = []  # Invalid manifests retain the existing blocking game_audio_invalid finding.
    return (audio_issues + prevoice_demo_contract_issues(body) + prevoice_completion_warnings(body)
            + prevoice_handoff_error_warnings(body) + prevoice_reused_stem_image_warnings(body, media_dir) + cue_warnings
            + check_classroom(body, media_dir, notes=notes, roster=draft.get('roster'),
                              grade=grade if grade is not None else draft.get('grade'), teaching=True,
                              pending_audio=(expected, questions), marked_voice=marked_voice))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--body', required=True)
    parser.add_argument('--media-dir')
    for name in ('notes', 'roster', 'receipt', 'verification'):
        parser.add_argument('--' + name)
    parser.add_argument('--g7-owner-decisions', help='separate record of the owner’s explicit decisions on individual review findings')
    parser.add_argument('--identity', help='release identity, including the author models, for G7 owner decisions')
    parser.add_argument('--play-receipt')
    parser.add_argument('--grade', type=int)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--require-all', action='store_true')
    mode.add_argument('--prevoice', action='store_true', help='validate an unvoiced build.prepare draft before review or recording')
    parser.add_argument('--student-activity-controls-source', type=Path,
                        help='with --prevoice, verify the editable lesson directory resolves in the stock release source lookup')
    parser.add_argument('--marked-pronunciation-source', type=Path,
                        help='with --prevoice, recompile this exact registered source and mark listening as pending')
    parser.add_argument('--marked-teaching-revision', default='1')
    parser.add_argument('--json', action='store_true')
    args = parser.parse_args()
    if args.prevoice and (args.notes is None or any((args.roster, args.receipt, args.verification, args.play_receipt))):
        parser.error('--prevoice requires --notes and uses the draft roster with no release receipts')
    if args.student_activity_controls_source is not None and not args.prevoice:
        parser.error('--student-activity-controls-source requires --prevoice')
    if args.marked_pronunciation_source is not None and not args.prevoice:
        parser.error('--marked-pronunciation-source requires --prevoice')
    if args.g7_owner_decisions and (args.prevoice or not all((args.notes, args.verification, args.identity))):
        parser.error('--g7-owner-decisions requires --notes, --verification and --identity for the reviewed build')

    def load(path):
        return json.loads(Path(path).read_text(encoding='utf-8')) if path else None

    try:
        if args.prevoice:
            draft = load(args.body)
            marked_voice = None
            if args.marked_pronunciation_source is not None:
                from courseware.tools.marked_classroom_voice import planned_playback
                marked_voice = planned_playback(args.marked_pronunciation_source, args.body,
                                                args.marked_teaching_revision)
            issues = check_prevoice(draft, load(args.notes), args.media_dir or Path(args.body).parent / 'media',
                                    grade=args.grade, marked_voice=marked_voice)
            if args.student_activity_controls_source is not None:
                student_activity_controls = _student_activity_controls()
                stage = draft['body'].get('stage')
                stage_id = stage.get('id') if isinstance(stage, dict) else None
                try:
                    source = student_activity_controls.preflight_authored_source(
                        args.student_activity_controls_source, stage, body=draft['body'])
                except (OSError, ValueError) as exc:
                    issues.append(dict(gate='G8', code='student_activity_controls_source_preflight', scene=None,
                                       detail=f"stage {stage_id} from {args.student_activity_controls_source}: {exc}",
                                       severity='error'))
                else:
                    issues.extend(prevoice_listen_match_disclosure_warnings(draft['body'], source))
                    brief = load(source / 'brief.json')
                    if 'criticalVisualChecks' in brief:
                        try:
                            subprocess.run(
                                ['node', str(Path(__file__).with_name('critical_visual_preflight.mjs')),
                                 str(source), sys.executable],
                                check=True, capture_output=True, text=True, timeout=60,
                            )
                        except (OSError, subprocess.SubprocessError) as exc:
                            detail = (exc.stderr or '').strip() if isinstance(exc, subprocess.CalledProcessError) else str(exc)
                            issues.append(dict(gate='G8', code='critical_visual_source_preflight', scene=None,
                                               detail=detail or str(exc), severity='error'))
        elif args.g7_owner_decisions:
            raw, values = g7_owner_decisions.read_inputs(body=args.body, notes=args.notes,
                verification=args.verification, decisions=args.g7_owner_decisions)
            media = args.media_dir or Path(args.body).parent / 'media'
            decision = g7_owner_decisions.validate(raw, values, load(args.identity), media)
            issues = check_classroom(values['body'], media, notes=values['notes'], roster=load(args.roster),
                receipt=load(args.receipt), play_receipt=load(args.play_receipt), verification=values['verification'],
                grade=args.grade, teaching=True, require_play=args.require_all)
            issues = g7_owner_decisions.apply_to_issues(issues, decision)
        else:
            issues = check_classroom(load(args.body), args.media_dir, notes=load(args.notes), roster=load(args.roster),
                                     receipt=load(args.receipt), play_receipt=load(args.play_receipt),
                                     verification=load(args.verification), grade=args.grade,
                                     require_play=args.require_all)
    except (OSError, ValueError) as exc:
        parser.error(str(exc))
    if args.require_all:
        for gate, name in (('G0', 'notes'), ('G6', 'receipt'), ('G7', 'verification')):
            if getattr(args, name) is None:
                issues.append(dict(gate=gate, code=name + '_missing', scene=None, detail=name + ' is required', severity='error'))
    if args.json:
        print(json.dumps(issues, ensure_ascii=False, indent=2))
    else:
        for issue in issues:
            print('{gate} {severity} {code} scene={scene}: {detail}'.format(**issue))
    return int(any(issue['severity'] == 'error' for issue in issues))


if __name__ == '__main__':
    raise SystemExit(main())
