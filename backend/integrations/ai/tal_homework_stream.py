"""Decode TAL 461. The SSE envelope ends a request, the payload finishes a page."""
from __future__ import annotations

import json
import re


class TalProtocolError(ValueError):
    pass


def counts(verdicts):
    result = dict.fromkeys(('total', 'correct', 'incorrect', 'unanswered', 'ungraded', 'unknown'), 0)
    for value in verdicts:
        result['total'] += 1
        result[value] += 1
    return result


def verdict(value):
    return {0: 'ungraded', 1: 'correct', 2: 'incorrect', 3: 'unanswered'}.get(
        value, 'unknown') if type(value) is int else 'unknown'


def identity(item):
    if isinstance(item.get('uuid'), str) and item['uuid']:
        return item['uuid']
    if type(item.get('index')) in (int, str):
        return 'index:' + str(item['index'])
    raise TalProtocolError('missing question or answer identity')


def merge_key(existing, item):
    key = identity(item)
    index = item.get('index')
    if type(index) not in (int, str):
        return key
    fallback = 'index:' + str(index)
    if key != fallback and fallback in existing and key not in existing:
        existing[key] = existing.pop(fallback)
    elif key == fallback and key not in existing:
        matching = [uid for uid, old in existing.items() if str(old.get('index')) == str(index)]
        if len(matching) == 1:
            return matching[0]
    return key


def records(items):
    if not isinstance(items, list) or any(not isinstance(i, dict) for i in items):
        raise TalProtocolError('invalid result list')
    return items


def polygon(item):
    points = item.get('bbox')
    if isinstance(points, list) and len(points) == 8 and all(type(v) is int and v >= 0 for v in points):
        return points
    return None


class TalPage:
    def __init__(self):
        self.image_id = self.processed_url = ''
        self.finished = False
        self.error = None
        self.questions = {}
        self.expected_questions = None
        self.correcting = 0

    def update(self, event, data):
        for attr, key in [('image_id', 'image_id'), ('processed_url', 'processed_image_url')]:
            value = data.get(key)
            if isinstance(value, str) and value:
                if attr == 'image_id' and self.image_id and self.image_id != value:
                    raise TalProtocolError('image identity changed')
                setattr(self, attr, value)
        code = data.get('execute_result', 0)
        if code not in (0, '0') or data.get('error') or event == 'error':
            self.error = code if type(code) is int and code else -1
        stat = data.get('stat_result')
        if isinstance(stat, dict) and stat:
            if type(stat.get('all')) is int:
                self.expected_questions = stat['all']
            self.correcting = stat.get('correcting', 0)
        if data.get('is_image_finish') in (1, True):
            self.finished = True
        deleted = data.get('deleted_uuids') or []
        if not isinstance(deleted, list) or any(not isinstance(uid, str) for uid in deleted):
            raise TalProtocolError('invalid deleted question ids')
        for uid in deleted:
            self.questions.pop(uid, None)
        result_event = data.get('event', event) if event == 'end' else event
        for item in records(data.get('results', [])):
            uid = merge_key(self.questions, item)
            prev = self.questions.get(uid, {})
            final = result_event in ('data', 'end') and item.get('is_finish') == 1
            if prev.get('finished') and not final:
                continue
            # A finished snapshot replaces provisional verdicts and placeholder answer boxes.
            answers = {} if final else prev.get('answers', {})
            if final:
                # A provisional question-level key must not grade a later final box.
                item = {**item, 'correct_result': item.get('correct_result'),
                        'answer': item.get('answer'), 'answer_truth': item.get('answer_truth'),
                        'analysis': item.get('analysis')}
            for answer in records(item.get('answers', [])):
                aid = merge_key(answers, answer)
                answers[aid] = {**answers.get(aid, {}), **answer}
            self.questions[uid] = {**prev, **item, 'answers': answers, 'finished': final}

    @property
    def status(self):
        if self.error is not None:
            return 'provider_error'
        if not self.questions:
            return 'no_results'
        if (not self.finished or self.correcting != 0 or not all(q['finished'] for q in self.questions.values())
                or self.expected_questions not in (None, len(self.questions))):
            return 'incomplete'
        return 'completed'

    def result(self):
        questions = []
        for uid, q in self.questions.items():
            if not q['finished']:
                continue
            answers = [{'id': aid, 'text': a.get('text') or '', 'bbox': polygon(a),
                        'verdict': verdict(a.get('correct_result'))}
                       for aid, a in q['answers'].items()]
            questions.append({'id': uid, 'label': str(q.get('label_seq') or ''), 'text': q.get('text') or '',
                              'verdict': verdict(q.get('correct_result')), 'bbox': polygon(q), 'answers': answers})
        return {'questions': questions, 'questionSummary': counts(q['verdict'] for q in questions),
                'answerBoxSummary': counts(a['verdict'] for q in questions for a in q['answers'])}


class Events:
    def __init__(self, expected_pages=1):
        if type(expected_pages) is not int or not 1 <= expected_pages <= 8:
            raise ValueError('expected 1 to 8 pages')
        self.pages = [TalPage() for _ in range(expected_pages)]
        self.pending = b''
        self.count = 0
        self.ended = False
        self.request_id = ''

    def feed(self, chunk):
        self.pending += chunk
        while not self.ended:
            boundary = re.search(br'\r?\n\r?\n', self.pending)
            if boundary is None:
                return
            block, self.pending = self.pending[:boundary.start()], self.pending[boundary.end():]
            event, data = 'message', []
            for line in block.decode('utf-8').splitlines():
                field, sep, value = line.partition(':')
                if sep and field == 'event':
                    event = value.lstrip(' ')
                elif sep and field == 'data':
                    data.append(value.removeprefix(' '))
            if not data and event != 'end':
                continue
            obj = json.loads('\n'.join(data)) if data else {}
            if not isinstance(obj, dict):
                raise TalProtocolError('invalid event')
            self.count += 1
            rid = obj.get('request_id')
            if isinstance(rid, str) and rid:
                if self.request_id and self.request_id != rid:
                    raise TalProtocolError('request identity changed')
                self.request_id = rid
            if event in ('check_image', 'handle_image', 'bbox', 'data', 'end', 'error') or obj.get('error'):
                index = obj.get('image_index', 0)
                if type(index) is not int or not 0 <= index < len(self.pages):
                    raise TalProtocolError('unexpected image index')
                self.pages[index].update(event, obj)
            self.ended = event == 'end'

    @property
    def status(self):
        states = [page.status for page in self.pages]
        if 'provider_error' in states:
            return 'provider_error'
        if not self.ended:
            return 'incomplete'
        if all(state == 'no_results' for state in states):
            return 'no_results'
        return 'completed' if all(state == 'completed' for state in states) else 'incomplete'

    def summary(self):
        results = [p.result() for p in self.pages]
        qs = [q for page in results for q in page['questions']]
        answers = [a for q in qs for a in q['answers']]
        return {'questionCount': len(qs), 'answerCount': len(answers),
                'coordinatesPresent': any(x['bbox'] for x in qs + answers),
                'questionSummary': counts(q['verdict'] for q in qs),
                'answerBoxSummary': counts(a['verdict'] for a in answers),
                'pages': [{'imageIndex': i, 'status': page.status, 'questionSummary': result['questionSummary'],
                           'answerBoxSummary': result['answerBoxSummary']}
                          for i, (page, result) in enumerate(zip(self.pages, results))]}
