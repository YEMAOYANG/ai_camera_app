"""Page-scoped TAL receipts, paper results and their local correction projection."""
from __future__ import annotations

import hashlib
import hmac
import http.client
import json
import os
from PIL import Image

from core.errors import ApiError
from integrations.ai.tal_homework_provider import MAX_BYTES, TalHomeworkProvider, submission_jpeg
from integrations.ai.tal_homework_stream import Events, counts
from services.homework_assets import transformed_image
from services.homework_answer_quality import digest
from services.homework_tal_correction import box_items

SCHEMA = 'mira.homework-tal-page.v1'
MARKER = 'tal-parent-grading.v1'
PAGE_ERRORS = {'homework_tal_incomplete', 'homework_tal_no_results', 'homework_tal_rejected',
               'homework_tal_image_download', 'homework_tal_image_invalid', 'homework_tal_response_invalid'}


def decode(value):
    return json.loads(value) if isinstance(value, str) else value


def result_rows(conn, submission_id, page_id=None):
    sql = """SELECT a.item_id AS page_id,c.result_json FROM homework_actions a
             JOIN homework_provider_calls c ON c.submission_id=a.submission_id AND c.page_id=a.item_id
             AND c.request_sha256=a.request_sha256
             WHERE a.submission_id=? AND a.idempotency_key=? AND c.provider='tal' AND c.status='succeeded'"""
    args = (submission_id, MARKER)
    if page_id is not None:
        sql += ' AND a.item_id=?'
        args += (page_id,)
    return {r['page_id']: decode(r['result_json']) for r in conn.execute(sql, args).fetchall()}


def parent_fields(conn, row, pages, corrections):
    saved = result_rows(conn, row['id'])
    if not saved:
        return {}
    total = {key: counts(()) for key in ('questionSummary', 'answerBoxSummary')}
    corrected = 0
    for page in pages:
        result = saved.get(page['id'])
        if result is None:
            continue
        page['talGrading'] = {key: result[key] for key in ('questions', 'questionSummary', 'answerBoxSummary')}
        for question in page['talGrading']['questions']:
            for box in question['answers']:
                linked = corrections.get((page['id'], question['id'], box['id']))
                if linked:
                    box['answerIndex'] = linked[0]
                    if box['verdict'] == 'incorrect':
                        box['studentCorrection'] = linked[1]
            if question['verdict'] == 'incorrect':
                wrong = [box for box in question['answers'] if box['verdict'] == 'incorrect']
                complete = (bool(wrong) and all(b['verdict'] in {'correct', 'incorrect'} for b in question['answers'])
                            and all(b.get('studentCorrection', {}).get('correct') is True for b in wrong))
                question['correctionStatus'] = 'corrected' if complete else 'pending'
                corrected += int(complete)
        if result.get('frame'):
            page['talGrading']['frame'] = {key: result['frame'][key] for key in ('width', 'height')}
        for unit, summary in total.items():
            for category in summary:
                summary[category] += result[unit][category]
    return {'talGrading': {**total, 'correctedQuestions': corrected, 'completedPages': len(saved),
                           'totalPages': len(pages), 'countsForAbility': False}}


def _pending_boxes(conn, identity):
    return conn.execute("""SELECT a.id AS marker_id,a.result_json AS marker,c.page_id,c.result_json,c.receipt_json
        FROM homework_actions a JOIN homework_provider_calls c ON c.submission_id=a.submission_id
        AND c.page_id=a.item_id AND c.request_sha256=a.request_sha256
        WHERE a.submission_id=? AND a.idempotency_key=? AND a.result_json->>'lessonProjection' IS NULL
        AND c.provider='tal' AND c.status='succeeded'""", (identity, MARKER)).fetchall()


def ensure_boxes(host, conn, row):
    if not _pending_boxes(conn, row['id']):
        return row
    # The job, legacy reads, page edits and student answers take the same locks.
    current = host.repository.submission(conn, row['family_id'], row['id'], child=row['child_id'], lock=True)
    for call in _pending_boxes(conn, current['id']):
        receipt = decode(call['receipt_json'])
        if not receipt.get('responseJournalKey') or not receipt.get('responseSha256'):
            continue
        try:
            paper = read_receipt(host.store, receipt['responseJournalKey'], receipt)
        except ApiError:
            continue  # Keep the saved paper readable if its private journal needs restoration.
        saved = decode(call['result_json'])
        now = host.clock()
        for order, (source, result) in enumerate(box_items(paper, saved, receipt['responseSha256'])):
            identity = 'hwi_' + digest([call['marker_id'], source['questionId'], source['boxId']])[:56]
            existing = conn.execute('SELECT result_json FROM homework_items WHERE id=? AND submission_id=? AND page_id=?',
                                    (identity, current['id'], call['page_id'])).fetchone()
            if existing:
                prior = decode(existing['result_json'])
                if (result.get('_talLesson') and prior.get('_talReference') == result['_talReference']
                        and prior.get('_talBox') == source and prior.get('region') == result['region']):
                    prior['_talLesson'] = result['_talLesson']
                    conn.execute('UPDATE homework_items SET result_json=? WHERE id=?',
                                 (json.dumps(prior, ensure_ascii=False), identity))
                continue
            encoded = json.dumps(result, ensure_ascii=False)
            conn.execute("""INSERT INTO homework_items (id,submission_id,page_id,revision,analysis_revision,
                item_order,result_json,media_json,correction_json,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)""",
                (identity, current['id'], call['page_id'], 1, current['revision'], order, encoded, '{}', '{}', now))
            conn.execute("""INSERT INTO homework_item_revisions
                (item_id,revision,submission_id,result_json,reason,created_at) VALUES (?,?,?,?,?,?)""",
                (identity, 1, current['id'], encoded, 'recognition', now))
        conn.execute('UPDATE homework_actions SET result_json=? WHERE id=?',
                     (json.dumps({**decode(call['marker']), 'boxProjection': 1, 'lessonProjection': 1}), call['marker_id']))
    return current


def attach_page(host, conn, row, job, page, recognized):
    key = recognized['requestSha256']
    action_id = 'hwgt_' + hashlib.sha256((page['id']+':'+str(job['revision'])).encode()).hexdigest()
    if not conn.execute('SELECT id FROM homework_actions WHERE id=?', (action_id,)).fetchone():
        conn.execute('INSERT INTO homework_actions (id,submission_id,item_id,idempotency_key,request_sha256,result_json,created_at) VALUES (?,?,?,?,?,?,?)',
                     (action_id, row['id'], page['id'], MARKER, key, '{}', host.clock()))
    if row['source'] == 'paid_validation':
        saved = result_rows(conn, row['id'], page['id'])[page['id']]
        host._validation_bounds(row, items=saved['questions'])
    ensure_boxes(host, conn, row)
    conn.execute("UPDATE homework_pages SET status='ready',error_code=NULL WHERE id=?", (page['id'],))


def delivery_image(host, call_id, expires, signature):
    p = host.provider
    denied = ApiError('homework_image_expired', '图片链接已失效', 404)
    if not host.enabled or not host.processing_enabled or not isinstance(p, TalHomeworkProvider) or not expires.isascii() or not expires.isdecimal() or len(expires) > 12:
        raise denied
    now = host.clock() // 1000
    if not now < int(expires) <= now+p.image_ttl_seconds or not hmac.compare_digest(
            p.image_signature(call_id, expires).encode(), signature.encode()):
        raise denied
    with host.repository.transaction() as conn:
        record = conn.execute("""SELECT c.receipt_json,p.storage_key,p.rotation,p.crop_json,s.revision
            FROM homework_provider_calls c JOIN homework_submissions s ON s.id=c.submission_id
            JOIN homework_pages p ON p.id=c.page_id AND p.submission_id=s.id
            WHERE c.id=? AND c.provider='tal' AND c.status='dispatched' AND s.deleted_at IS NULL
            AND s.consent_at IS NOT NULL""", (call_id,)).fetchone()
        if not record:
            raise denied
        receipt = decode(record['receipt_json'])
        if receipt['revision'] != record['revision'] or receipt['expires'] != int(expires):
            raise denied
        data, _ = transformed_image(host.store.read(record['storage_key']), record['rotation'], decode(record['crop_json']))
        jpeg = submission_jpeg(data)
        if hashlib.sha256(jpeg).hexdigest() != receipt['jpegSha256']:
            raise denied
        return jpeg, 'image/jpeg'


def persist_stream(file, source):
    """Flush each chunk before interpreting it. Recovery can read a completed but unlinked stream."""
    events = Events()
    size = 0
    started = False
    try:
        for status, chunk in source:
            if not started:
                file.write(f'{status}\n'.encode('ascii'))
                started = True
            available = MAX_BYTES - size
            file.write(chunk[:available+1])
            os.fsync(file.fileno())
            size += len(chunk)
            if size > MAX_BYTES:
                raise ValueError('TAL response limit')
            if status == 200:
                events.feed(chunk)
                if events.ended:
                    break
    finally:
        if hasattr(source, 'close'):
            source.close()


def read_receipt(store, key, receipt):
    raw = store.read(key)
    status, _, wire = raw.partition(b'\n')
    if len(wire) > MAX_BYTES:
        raise ApiError('homework_tal_response_invalid', '批改回执超出大小限制', 409)
    if not status:
        raise ApiError('homework_provider_unknown', '批改回执尚未确认', 409)
    receipt['httpStatus'] = int(status) if status.isdigit() else None
    receipt['responseBytes'] = len(wire)
    if status != b'200':
        raise ApiError('homework_tal_rejected', '好未来拒绝了批改请求', 409)
    events = Events()
    try:
        events.feed(wire)
    except (ValueError, TypeError, UnicodeError) as exc:
        raise ApiError('homework_tal_response_invalid', '批改回执格式有误', 409) from exc
    if not events.ended:
        raise ApiError('homework_provider_unknown', '好未来的批改流中断，结果尚未确认', 409)
    page = events.pages[0]
    sha = hashlib.sha256(wire).hexdigest()
    if receipt.get('responseSha256', sha) != sha:
        raise ApiError('homework_tal_response_invalid', '已保存的批改回执校验失败', 409)
    receipt.update(responseSha256=sha, providerRequestId=events.request_id, providerImageId=page.image_id,
                   executeResult=page.error if page.error is not None else 0)
    if events.status != 'completed':
        error = {'incomplete': 'homework_tal_incomplete', 'no_results': 'homework_tal_no_results',
                 'provider_error': 'homework_tal_rejected'}[events.status]
        if page.error == 1001:
            error = 'homework_tal_image_download'
        elif page.error in (1000, 1002, 1003, 1004, 1005, 1006, 1007):
            error = 'homework_tal_image_invalid'
        raise ApiError(error, '好未来未完成本页批改', 409)
    return page


def add_regions(questions, width, height):
    for question in questions:
        for record in (question, *question['answers']):
            points = record.get('bbox')
            if not points:
                continue
            left, right = min(points[::2]), max(points[::2])
            top, bottom = min(points[1::2]), max(points[1::2])
            if 0 <= left < right <= width and 0 <= top < bottom <= height:
                record['region'] = {'x': left/width, 'y': top/height, 'width': (right-left)/width,
                                    'height': (bottom-top)/height}


def recognize(host, job, row, page, png):
    provider = host.provider
    jpeg_sha = hashlib.sha256(submission_jpeg(png)).hexdigest()
    request_sha = hashlib.sha256(f'{SCHEMA}/{row["subject"]}/{row["grade_code"]}/{jpeg_sha}'.encode()).hexdigest()
    call_id = 'hwtal_' + hashlib.sha256(f'{row["id"]}/{page["id"]}/{request_sha}'.encode()).hexdigest()
    result_ref = {'schemaVersion': SCHEMA, 'requestSha256': request_sha}
    now = host.clock()
    key = host.store.response_key('tal:'+call_id, suffix='sse')
    receipt = {'revision': job['revision'], 'responseJournalKey': key, 'jpegSha256': jpeg_sha,
               'expires': now//1000 + provider.image_ttl_seconds}
    dispatch = False
    with host.repository.transaction() as conn:
        host._current(conn, job)
        call = conn.execute('SELECT * FROM homework_provider_calls WHERE id=? FOR UPDATE', (call_id,)).fetchone()
        if call:
            if call['status'] == 'succeeded':
                return result_ref
            if call['status'] == 'returned_invalid':
                raise ApiError(call['error_code'], '已保存本页的批改回执', 409)
            receipt = decode(call['receipt_json'])
        else:
            prior = conn.execute("""SELECT c.* FROM homework_provider_calls c JOIN homework_submissions s
                ON s.id=c.submission_id WHERE s.family_id=? AND c.child_id=? AND c.request_sha256=?
                AND c.provider='tal' AND s.deleted_at IS NULL ORDER BY c.created_at DESC LIMIT 1""",
                (row['family_id'], row['child_id'], request_sha)).fetchone()
            if prior and prior['status'] != 'succeeded':
                raise ApiError(prior['error_code'] or 'homework_provider_unknown', '相同图片已有批改请求', 409)
            limit = host.policy['maxProviderCallsPerSubmission']
            used = conn.execute('SELECT COUNT(*) AS n FROM homework_provider_calls WHERE submission_id=?', (row['id'],)).fetchone()['n']
            if not prior and used >= limit:
                raise ApiError('homework_budget_exceeded', '已达到本份作业的分析次数上限', 409)
            conn.execute("""INSERT INTO homework_provider_calls
                (id,submission_id,page_id,child_id,request_sha256,status,provider,model,prompt_version,result_json,
                 receipt_json,dispatched_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                (call_id,row['id'],page['id'],row['child_id'],request_sha,'succeeded' if prior else 'dispatched','tal',
                 provider.model_name,MARKER,json.dumps(decode(prior['result_json'])) if prior else None,
                 json.dumps(decode(prior['receipt_json']) if prior else receipt),None if prior else now,now,now))
            if prior:
                return result_ref
            dispatch = True
    if dispatch:
        try:
            with host.store.open_stream(key) as file:
                # Recheck ownership after the reservation commits and before issuing the request.
                with host.repository.transaction() as conn:
                    host._current(conn, job)
                persist_stream(file, provider.stream(call_id, receipt['expires'], row['child_id'], row['family_id']))
        except (OSError, ValueError, http.client.HTTPException):
            # A bounded partial response still belongs to this dispatch. Never resubmit it.
            pass
        except ApiError:
            with host.repository.transaction() as conn:
                host._enqueue_delete(conn, key)
            raise
    try:
        paper = read_receipt(host.store, key, receipt)
    except ApiError as exc:
        code = 'homework_provider_unknown' if exc.code == 'homework_asset_missing' else exc.code
        with host.repository.transaction() as conn:
            host._current(conn, job)
            conn.execute('UPDATE homework_provider_calls SET status=?,error_code=?,receipt_json=?,updated_at=? WHERE id=?',
                         ('unknown' if code == 'homework_provider_unknown' else 'returned_invalid',
                          code, json.dumps(receipt), host.clock(), call_id))
        raise ApiError(code, '本页批改未完成，已保留调用记录', 409) from exc
    result = paper.result()
    corrected = None
    if paper.processed_url:
        try:
            corrected = provider.corrected_image(paper.processed_url)
        except (OSError, ValueError, http.client.HTTPException, Image.DecompressionBombError):
            pass  # Verdicts are usable; overlays require the exact corrected image.
    with host.repository.transaction() as conn:
        host._current(conn, job)
        if corrected:
            data, width, height = corrected
            frame_key = host.store.put(data, namespace='tal-frame:'+call_id, suffix='jpg')
            add_regions(result['questions'], width, height)
            result['frame'] = {'width': width, 'height': height, 'storageKey': frame_key}
            receipt['correctedImageKey'] = frame_key
        conn.execute("UPDATE homework_provider_calls SET result_json=?,receipt_json=?,status='succeeded',error_code=NULL,updated_at=? WHERE id=?",
                     (json.dumps(result, ensure_ascii=False), json.dumps(receipt), host.clock(), call_id))
    return result_ref
