"""Project final TAL box verdicts into same-paper practice from a private receipt."""
import re

from integrations.ai.tal_homework_stream import polygon, verdict
from services.homework_answer_quality import canonical_correction_answer, digest


METHOD = 'tal_answer_box.v1'
LESSON_SOURCE = 'tal_receipt_lesson.v1'


def _explanation_steps(value, answer):
    """Use the final explanation's own sections. Step numbers need not be blank indices."""
    if not isinstance(value, str) or not value.strip() or len(value) > 4000:
        return []
    value = re.sub(r'<br\s*/?>', '\n', value, flags=re.I)
    if re.search(r'https?://|</?[a-zA-Z][^>]*>', value):
        return []
    parts = re.split(r'【(分析|解析|详解|解答|点睛|答案)】', value)
    sections = list(zip(parts[1::2], parts[2::2]))
    if isinstance(answer, str):
        expected = [canonical_correction_answer(part) for part in re.split('[；;]', answer)]
        for heading, body in sections:
            if heading == '答案':
                stated = [canonical_correction_answer(part) for part in re.split('[；;]', body.strip())]
                if all(expected) and all(stated) and stated != expected:
                    return []
    detailed = [body for heading, body in sections if heading in {'详解', '解析', '解答'} and body.strip()]
    body = '\n'.join(detailed or [parts[0], *(body for heading, body in sections if heading != '答案')])
    if not body.strip() or re.fullmatch(r'\s*(?:答案[是为：:]?\s*)?[\d\s.,，；;、+\-=/]+\s*', body):
        return []
    paragraphs = []
    for part in re.split(r'【\d+】|\n\s*\n', body):
        lines = [line.strip() for line in part.splitlines() if line.strip()]
        if lines:
            paragraphs.append(''.join(line if i == len(lines)-1 or line[-1] in '。，、；：！？:;,.!?' else line+'。'
                                      for i, line in enumerate(lines)))
    # The student viewer supports eight steps including the return to the selected box.
    # Preserve all reasoning, combining sections on long papers.
    if len(paragraphs) <= 7 and all(len(text) <= 1000 for text in paragraphs):
        return paragraphs
    text = ' '.join(paragraphs)
    return [text[start:start+750] for start in range(0, len(text), 750)]


def receipt_lesson(result, mode):
    reference = result.get('_talReference')
    steps = result.get('_talLesson')
    if mode != 'explain' or not reference or not steps:
        return None
    source = result['_talBox']
    index = source['answerIndex']
    question_region = result['region']
    last = (f'回到第{index}空，试着自己填一遍。' if result['status'] == 'incorrect'
            else f'第{index}空原来已经答对了。看着图，再说一说你是怎么想的。')
    return {'teachingSource': LESSON_SOURCE, 'referenceDigest': reference['digest'],
            'teacherText': steps[0], 'mode': mode, 'message': '',
            'sourceCheck': {'status': 'matched', 'reason': '讲解来自这道原题已保存的批改解析。',
                            'answerOrdinal': index, 'questionRegion': question_region},
            'steps': [{'id': f'step-{i+1}', 'text': text, 'visual': {'kind': 'paper_region',
                       'region': source['region'] if i == len(steps) else question_region}}
                      for i, text in enumerate([*steps, last])],
            'assessment': {'status': 'guidance_only', 'method': 'ai_guidance', 'countsForAbility': False}}


def _short(value):
    return value.strip() if isinstance(value, str) and len(value) <= 120 else ''


def _stated_answer(entry):
    if not isinstance(entry, str):
        return ''
    tail = re.split(r'应为|答案为|答案是', entry.strip())
    if len(tail) > 1 or re.fullmatch(r'[+-]?\d+(?:[./]\d+)?|[A-Za-z]|[零〇一二两三四五六七八九十百]+|[√×对错]', tail[0]):
        return _short(tail[-1])
    return ''


def _references(question, boxes):
    """Bundle entries have a provider index. SSE insertion order is not an answer key."""
    bundled = question.get('answer')
    parts = re.split('[；;]', bundled) if isinstance(bundled, str) and bundled.strip() else []
    truth = question.get('answer_truth')
    indices = [box.get('index') for box in boxes.values()]
    indexed = (all(type(i) is int for i in indices) and sorted(indices) == list(range(len(boxes))))
    result = {}
    for ordinal, (aid, box) in enumerate(boxes.items(), 1):
        i = 0 if len(boxes) == 1 else box.get('index') if indexed else None
        direct = _short(box.get('answer'))
        expected = direct
        if parts and i is not None and len(parts) == len(boxes):
            individual = _short(parts[i])
            if direct and canonical_correction_answer(direct) != canonical_correction_answer(individual):
                continue
            expected = individual
        # TAL may return a separate ordered statement of the key for each blank.
        if isinstance(truth, list) and truth and i is not None:
            if len(truth) != len(boxes):
                continue
            stated = _stated_answer(truth[i])
            if stated and expected and canonical_correction_answer(stated) != canonical_correction_answer(expected):
                continue
            expected = expected or stated
        key = canonical_correction_answer(expected)
        written = canonical_correction_answer(_short(box.get('text')))
        status = verdict(box.get('correct_result'))
        if key is None or written is None or status != ('correct' if written == key else 'incorrect'):
            continue
        result[aid] = (i + 1 if i is not None else ordinal, expected, key)
    return result


def _inside(inner, outer):
    return (inner and outer and inner['x'] >= outer['x'] - 1e-6 and inner['y'] >= outer['y'] - 1e-6
            and inner['x'] + inner['width'] <= outer['x'] + outer['width'] + 1e-6
            and inner['y'] + inner['height'] <= outer['y'] + outer['height'] + 1e-6)


def _overlap(a, b):
    return (a and b and max(a['x'], b['x']) < min(a['x']+a['width'], b['x']+b['width']) - 1e-6
            and max(a['y'], b['y']) < min(a['y']+a['height'], b['y']+b['height']) - 1e-6)


def box_items(paper, saved, receipt_sha):
    """Use only the saved frame and the matching finished question and box identities."""
    for question in saved['questions']:
        raw = paper.questions.get(question['id'])
        if not raw or not raw['finished'] or verdict(raw.get('correct_result')) != question['verdict']:
            continue
        boxes = raw['answers']
        if set(boxes) != {a['id'] for a in question['answers']}:
            continue
        references = _references(raw, boxes)
        question_steps = _explanation_steps(raw.get('analysis'), raw.get('answer'))
        for ordinal, box in enumerate(question['answers'], 1):
            aid = box['id']
            original = boxes[aid]
            if (box['verdict'] != verdict(original.get('correct_result')) or box['text'] != (original.get('text') or '')
                    or box.get('bbox') != polygon(original)):
                continue
            located = bool(saved.get('frame') and question.get('bbox') == polygon(raw)
                           and _inside(box.get('region'), question.get('region'))
                           and not any(other is not box and _overlap(box.get('region'), other.get('region'))
                                       for other in question['answers']))
            ref = references.get(aid) if located else None
            index = ref[0] if ref else ordinal
            source = {'questionId': question['id'], 'boxId': aid, 'answerIndex': index, 'answerCount': len(boxes),
                      'region': box.get('region') if located else None}
            status = box['verdict'] if ref else 'blank' if box['verdict'] == 'unanswered' else 'pending'
            result = {'method': METHOD, 'type': 'answer_blank', 'prompt': question['text'] or '看图订正',
                      'studentAnswer': box['text'], 'status': status, 'sourceQuestionLabel': question['label'],
                      'region': question.get('region') if located else None, '_talBox': source,
                      'answerState': 'written' if box['text'] else 'blank' if status == 'blank' else 'unclear',
                      'recognitionConfirmed': bool(ref), 'recognitionNeedsConfirmation': not ref,
                      'answerMode': 'paper_box' if status == 'incorrect' else None}
            if ref:
                _, expected, key = ref
                result['numericEntry'] = key.isdecimal()
                result['_talReference'] = {'expectedAnswer': expected, 'canonicalExpectedAnswer': key,
                    'method': METHOD, 'authority': 'provider_consistent', 'originalStatus': status,
                    'analysis': '', 'knowledgePoints': [], 'countsForAbility': False,
                    'digest': digest([METHOD, receipt_sha, question['id'], aid, index, expected])}
                steps = _explanation_steps(original.get('analysis'), expected) or question_steps
                if steps:
                    result['_talLesson'] = steps
            yield source, result
