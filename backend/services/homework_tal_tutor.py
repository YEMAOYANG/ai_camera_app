"""Source-bound DeepSeek teaching for a completed TAL question."""
import json
from pathlib import Path
import re

from core.errors import ApiError
from services.homework_answer_quality import _arithmetic_claims_consistent, _numeric_answer, canonical_correction_answer
from services.homework_assets import crop_region, transformed_image
from services.homework_tal_correction import METHOD
from services.homework_tal_grading import decode, result_rows


POLICY = json.loads((Path(__file__).resolve().parents[1] / 'content/homework_tal_tutor_policy.v1.json').read_text())
TEACHING_SOURCE = 'tal_deepseek_guidance.v1'


def question_reference(conn, row, item, result):
    """Collect only verified blanks from this provider question on the owned page."""
    selected = result['_talBox']
    references = {}
    analyses = {}
    for saved in conn.execute('SELECT result_json FROM homework_items WHERE submission_id=? AND page_id=?',
                              (row['id'], item['page_id'])).fetchall():
        candidate = decode(saved['result_json'])
        source = candidate.get('_talBox') or {}
        reference = candidate.get('_talReference')
        if (candidate.get('method') != METHOD or not reference
                or source.get('questionId') != selected['questionId']):
            continue
        index = source['answerIndex']
        if index in references:
            raise ApiError('homework_tutor_source_unconfirmed', '同一道题的作答框位置需要核对。', 409)
        references[index] = {'answerIndex': index, 'expectedAnswer': reference['expectedAnswer'],
                             'referenceDigest': reference['digest']}
        steps = tuple(candidate.get('_talLesson') or [])
        if steps:
            analyses.setdefault(steps, []).append(index)
    return {'question': result['prompt'], 'selectedAnswerIndex': selected['answerIndex'],
            'answerCount': selected['answerCount'], 'references': [references[i] for i in sorted(references)],
            'analyses': sorted([{'answerIndices': sorted(indices), 'steps': list(steps)}
                                for steps, indices in analyses.items()], key=lambda entry: entry['answerIndices'])}


def teaching_image(host, conn, row, item, result, source, mode):
    # Full saved analyses are sufficient for a grounded question. Send an image
    # only for a missing analysis, and crop to this question on the TAL frame.
    if mode == 'followup' and result.get('_talLesson'):
        return b'', None
    saved = result_rows(conn, row['id'], item['page_id']).get(item['page_id'], {})
    frame = saved.get('frame')
    region = crop_region(result.get('region'))
    if not frame or region is None:
        raise ApiError('homework_tutor_source_unconfirmed', '原题图片暂时打不开，请先核对作业照片。', 409)
    slot = result['_talBox']['region']
    answer_region = {key: round((slot[key] - region[key]) / region[axis], 6)
                     for key, axis in (('x', 'width'), ('y', 'height'))}
    answer_region.update(width=round(slot['width']/region['width'], 6),
                         height=round(slot['height']/region['height'], 6))
    image, _ = transformed_image(host.store.read(frame['storageKey']), 0, region)
    return image, {'schemaVersion': 'mira.homework-tal-question-crop.v1',
                   'pageId': item['page_id'], 'questionRegion': region,
                   'answerIndex': source['selectedAnswerIndex'], 'answerRegionInCrop': answer_region}


def guidance_reply(value, result, source, mode, message):
    """Build visuals and assessment on the server from the saved grading frame."""
    if not isinstance(value, dict) or value.get('status') not in {'guidance', 'needs_confirmation'}:
        raise ValueError('invalid TAL teaching')
    index = value.get('answerIndex')
    available = {entry['answerIndex']: entry for entry in source['references']}
    if value['status'] == 'guidance':
        if type(index) is not int or index not in available or mode == 'explain' and index != source['selectedAnswerIndex']:
            raise ValueError('unknown TAL answer box')
        expected = available[index]['expectedAnswer']
        if canonical_correction_answer(value.get('expectedAnswer')) != canonical_correction_answer(expected):
            raise ValueError('TAL teaching answer conflict')
        teacher = _teaching_text(value.get('teacherText'), 240)
        steps = value.get('steps')
        if not isinstance(steps, list) or not 1 <= len(steps) <= 4:
            raise ValueError('invalid TAL teaching steps')
        texts = [_teaching_text(step, 120) for step in steps]
        numeric = _numeric_answer(expected)
        if numeric is not None and not _arithmetic_claims_consistent(' '.join([teacher, *texts]), str(numeric)):
            raise ValueError('TAL teaching arithmetic conflict')
        status = 'guidance_only'
    else:
        index = source['selectedAnswerIndex']
        expected = ''
        teacher = '老师还需要核对这里的题目条件。'
        texts = ['先看原图，再说说你想弄清哪一步。']
        status = 'needs_confirmation'
    return {'teachingSource': TEACHING_SOURCE, 'referenceDigest': result['_talReference']['digest'],
            'teacherText': teacher, 'mode': mode, 'message': message,
            'steps': [{'id': f'step-{i+1}', 'text': text,
                       'visual': {'kind': 'paper_region', 'region': result['region']}}
                      for i, text in enumerate(texts)],
            'sourceCheck': {'status': 'matched' if status == 'guidance_only' else 'unclear',
                            'answerOrdinal': index, 'questionRegion': result['region']},
            'assessment': {'status': status, 'method': 'ai_guidance', 'expectedAnswer': expected,
                           'countsForAbility': False}}


def _teaching_text(value, maximum):
    if (not isinstance(value, str) or not value.strip() or len(value) > maximum
            or re.search(r'https?://|</?[a-zA-Z][^>]*>', value)):
        raise ValueError('invalid TAL teaching text')
    value.encode('utf-8')
    return value.strip()
