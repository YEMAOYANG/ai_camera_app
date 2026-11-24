"""Parent upload, signed image delivery and TAL receipt replay without outbound grading calls."""
import io
import json
from pathlib import Path
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch
from urllib.parse import parse_qs, urlsplit

from flask import Flask
from PIL import Image, ImageDraw

from integrations.ai.tal_homework_provider import TalHomeworkProvider, encoded, signature, submission_jpeg
from services.service_factory import homework_grading_provider
from integrations.ai.tal_homework_stream import Events
from integrations.ai.kimi_vision_provider import AiVisionResponse
from routes.api.v1.homework import homework_bp
from core.errors import ApiError
from tests import test_homework_analysis as fixture


def frame(kind, **data):
    return b'event: ' + kind.encode() + b'\ndata: ' + encoded(data) + b'\n\n'


def result():
    box = [4, 8, 44, 8, 44, 68, 4, 68]
    return frame('handle_image', image_id='image-a', processed_image_url='https://example.invalid/fixture') + frame(
        'end', event='data', is_image_finish=1, execute_result=0, request_id='fixture-request', results=[
            {'uuid': 'q', 'is_finish': 1, 'correct_result': 2, 'text': '填空', 'label_seq': 3, 'bbox': box,
             'answers': [{'uuid': 'a', 'text': '7', 'correct_result': 1, 'bbox': box},
                         {'uuid': 'b', 'text': '', 'correct_result': 3}]}])


def fill_in_result(*, right_written='5', key='3；5', indices=(0,1), analysis=None):
    left = {'uuid':'left','index':indices[0],'text':'5','correct_result':2,'bbox':[10,20,20,20,20,30,10,30]}
    right = {'uuid':'right','index':indices[1],'text':right_written,'correct_result':1 if right_written=='5' else 2,
             'bbox':[40,20,50,20,50,30,40,30]}
    return frame('handle_image',processed_image_url='https://example.invalid/fixture') + frame('end',
        is_image_finish=1,results=[{'uuid':'q','is_finish':1,'correct_result':2,'text':'填空','answer':key,
          'answer_truth':['应为3','应为5'],**({'analysis':analysis} if analysis is not None else {}),
          'bbox':[0,0,60,0,60,40,0,40],'answers':[right,left]}])


class StreamTest(unittest.TestCase):
    def test_official_interleaved_multiphoto_example(self):
        source = (Path(__file__).parent/'fixtures/tal-grading-multiple.sse').read_bytes()
        reducer = Events(2)
        for i in range(0, len(source), 47):
            reducer.feed(source[i:i+47])
        self.assertEqual((reducer.count, reducer.status), (11, 'completed'))
        summary = reducer.summary()
        self.assertEqual([(p['questionSummary']['total'], p['answerBoxSummary']['total']) for p in summary['pages']], [(5,5),(5,60)])
        self.assertEqual([summary['questionSummary'][k] for k in ('correct','incorrect','unanswered')], [2,5,3])
        self.assertEqual([summary['answerBoxSummary'][k] for k in ('correct','incorrect','unanswered')], [36,26,3])

    def test_placeholders_fail_closed_and_end_is_global(self):
        bbox = frame('bbox', results=[{'uuid':'q','is_finish':0,'correct_result':2}])
        for wire in (bbox, bbox+frame('end', is_image_finish=1), result().replace(b'event: end',b'event: data'),
                     result().replace(b'"is_image_finish":1',b'"is_image_finish":0'),
                     result().replace(b'"is_finish":1',b'"is_finish":0')):
            stream=Events();stream.feed(wire)
            self.assertEqual(stream.status, 'incomplete')
        stream=Events(2);stream.feed(result())
        self.assertEqual(stream.status,'incomplete')
        self.assertEqual(stream.pages[1].result()['questionSummary']['total'],0)

    def test_page_failure_and_repeated_indices_are_page_local(self):
        item={'index':0,'is_finish':1,'correct_result':2}
        stream=Events(2)
        stream.feed(frame('data',image_index=1,is_image_finish=1,results=[item])+frame('end',image_index=0,is_image_finish=1,execute_result=1001))
        self.assertEqual([p.status for p in stream.pages], ['provider_error','completed'])
        stream=Events(2)
        stream.feed(frame('data',image_index=1,is_image_finish=1,results=[item])+frame('end',image_index=0,is_image_finish=1,results=[item]))
        self.assertEqual((stream.status,stream.summary()['questionCount']), ('completed',2))

    def test_final_question_without_answers_does_not_inherit_placeholder_boxes(self):
        stream = Events()
        stream.feed(frame('bbox', results=[{'uuid':'q', 'correct_result':2, 'answers':[{'uuid':'temporary'}]}]))
        stream.feed(frame('end', is_image_finish=1, results=[{'uuid':'q','is_finish':1}]))
        self.assertEqual(stream.status, 'completed')
        self.assertEqual(stream.summary()['questionSummary']['incorrect'],0)
        self.assertEqual(stream.summary()['answerBoxSummary']['total'],0)

    def test_index_placeholder_and_later_uuid_represent_one_question(self):
        stream = Events()
        stream.feed(frame('bbox', results=[{'index': 0, 'bbox': [0,0,8,0,8,8,0,8]}]))
        stream.feed(frame('data', results=[{'index': 0, 'uuid':'final', 'is_finish':1, 'correct_result':2}]))
        stream.feed(frame('end', is_image_finish=1, results=[{'index':0,'is_finish':1,'correct_result':1}]))
        self.assertEqual(stream.status, 'completed')
        self.assertEqual(stream.summary()['questionCount'], 1)
        self.assertEqual(stream.pages[0].result()['questions'][0]['id'], 'final')
        self.assertEqual(stream.summary()['questionSummary']['correct'], 1)

    def test_camera_sized_image_is_bounded_jpeg(self):
        out=io.BytesIO()
        Image.effect_noise((4200,1700),70).save(out, 'PNG')
        jpeg=submission_jpeg(out.getvalue())
        im=Image.open(io.BytesIO(jpeg))
        self.assertEqual(im.format,'JPEG')
        self.assertLessEqual(len(jpeg),3_000_000)
        self.assertLess(max(im.size),3840)


class ParentFlowTest(unittest.TestCase):
    def setUp(self):
        fixture.HomeworkTest.setUp(self)
        self.app=Flask(__name__)
        self.app.config.update(HOMEWORK_GRADING_PROVIDER='tal', TAL_ACCESS_KEY_ID='fixture',
                               TAL_ACCESS_KEY_SECRET='fixture-key', HOMEWORK_TAL_PUBLIC_BASE_URL='https://parent.invalid')
        with self.app.app_context():
            self.service.provider=homework_grading_provider()
        self.assertIsInstance(self.service.provider,TalHomeworkProvider)
        self.service.provider.transport=self.tal_transport
        self.service.provider.corrected_image=Mock(return_value=(submission_jpeg(fixture.picture()),800,1000))
        self.replies=[]
        self.links=[]
        self.app.register_blueprint(homework_bp,url_prefix='/api')
        patcher=patch('routes.api.v1.homework.service',return_value=self.service)
        patcher.start();self.addCleanup(patcher.stop)
        self.client=self.app.test_client()
        self.auth={'Authorization':'Bearer parent-a'}

    def tal_transport(self,path,headers,body,timeout):
        query={k:v[0] for k,v in parse_qs(urlsplit(path).query).items()}
        sig=query.pop('signature')
        self.assertEqual(sig,signature(query,body,'fixture-key'))
        self.assertLessEqual(len(headers['X-TAL-AccountId']),32)
        self.assertLessEqual(len(headers['X-TAL-DeviceId']),32)
        urls=json.loads(body)['image_url_list']
        self.assertEqual(len(urls),1)
        u=urlsplit(urls[0]['image_url']);self.assertEqual(u.scheme,'https')
        link=u.path+'?'+u.query
        self.links.append(link)
        self.assertEqual(self.client.get(link+'x').status_code,404)
        with patch.object(self.service, 'clock', return_value=self.clock()+301000):
            self.assertEqual(self.client.get(link).status_code,404)
        got=self.client.get(link)
        self.assertEqual((got.status_code,got.mimetype),(200,'image/jpeg'))
        self.assertEqual(self.client.head(link).status_code,200)
        im=Image.open(io.BytesIO(got.data))
        self.assertLessEqual(len(got.data),3_000_000)
        self.assertLess(max(im.size),3840)
        self.assertFalse(im.getexif())
        raw=self.replies.pop(0)
        yield 200, b''
        for i in range(0,len(raw),3072):
            yield 200,raw[i:i+3072]

    def upload(self,images,submission_key="new"):
        res=self.client.post('/api/children/child-a/homework-submissions',headers=self.auth,
            json={'subject':'math','analysisConsent':True,'idempotencyKey':submission_key})
        s=res.get_json()['submission']
        self.path='/api/homework-submissions/'+s['id']
        for i,pic in enumerate(images):
            res=self.client.post(self.path+'/pages',headers=self.auth,data={
                'revision':str(s['revision']),'idempotencyKey':f'page{i}','file':(io.BytesIO(pic),'page.jpg')})
            self.assertEqual(res.status_code,200)
            s=res.get_json()['submission']
        res=self.client.post(self.path+'/analyze',headers=self.auth,json={'revision':s['revision']})
        self.assertEqual(res.status_code,202)
        return s

    def run_worker(self,s):
        self.service.process_next(submission_id=s['id'])
        return self.client.get(self.path,headers=self.auth).get_json()['submission']

    def test_parent_upload_grade_read_and_delete(self):
        self.replies=[result()]
        s=self.run_worker(self.upload([fixture.picture()]))
        self.assertEqual(s['status'],'ready')
        self.assertEqual(s['talGrading']['questionSummary']['incorrect'],1)
        self.assertEqual(s['talGrading']['answerBoxSummary']['incorrect'],0)
        page=s['pages'][0];q=page['talGrading']['questions'][0]
        self.assertEqual([a['verdict'] for a in q['answers']],['correct','unanswered'])
        self.assertAlmostEqual(q['region']['x'],4/800)
        self.assertNotIn('storageKey',json.dumps(s));self.assertNotIn('example.invalid',json.dumps(s))
        route=self.path+'/pages/'+page['id']+'/image?grading=1'
        self.assertEqual(self.client.get(route,headers=self.auth).mimetype,'image/jpeg')
        self.assertEqual(self.client.get(route,headers={'Authorization':'Bearer parent-b'}).status_code,404)
        self.assertEqual(self.client.get(self.links[0]).status_code,404)
        self.assertFalse(self.db.execute('SELECT * FROM learning_answer_events').fetchall())
        self.assertNotIn('talGrading',self.service.student_detail('student-a',s['id'])['submission'])
        response=self.client.delete(self.path,headers=self.auth,json={'revision':s['revision']})
        self.assertEqual(response.status_code,200)
        self.assertFalse(list(self.store.root.rglob('*.sse')))
        self.assertFalse(list(self.store.root.rglob('*.jpg')))

    def test_mixed_pages_and_no_billing_replay(self):
        pic=Image.open(io.BytesIO(fixture.picture()))
        ImageDraw.Draw(pic).rectangle((130,300,330,460),fill='black')
        out=io.BytesIO();pic.save(out,'PNG')
        self.replies=[result(),frame('end',is_image_finish=1,execute_result=1001,event='check_image')]
        s=self.run_worker(self.upload([fixture.picture(),out.getvalue()]))
        self.assertEqual((s['status'],s['talGrading']['completedPages'],s['talGrading']['totalPages']),('needs_confirmation',1,2))
        self.assertEqual(s['pages'][1]['error'],'homework_tal_image_download')
        self.assertEqual(s['talGrading']['answerBoxSummary']['total'],2)
        self.client.post(self.path+'/analyze',headers=self.auth,json={'revision':s['revision']})
        self.run_worker(s)
        self.assertEqual(len(self.links),2)

    def test_saved_paper_builds_one_actionable_box_and_reports_checked_correction(self):
        self.replies=[fill_in_result()]
        submission=self.run_worker(self.upload([fixture.picture()]))
        sid=submission['id']
        # Restore the old parent-only representation, leaving the succeeded call and journal intact.
        self.db.execute('DELETE FROM homework_items')
        self.db.execute('DELETE FROM homework_item_revisions')
        self.db.execute("UPDATE homework_actions SET result_json='{}' WHERE idempotency_key='tal-parent-grading.v1'")
        self.db.raw.commit()
        self.service.provider.transport=Mock(side_effect=AssertionError('replay must stay offline'))
        with self.assertRaises(ApiError):
            self.service.student_detail('student-b',sid)
        self.assertEqual(self.db.execute('SELECT COUNT(*) AS n FROM homework_items').fetchone()['n'],0)
        student=self.service.list_student('student-a')['submissions'][0]
        self.assertEqual(len(student['items']),1)
        left,=student['items']
        self.assertTrue(left['readyForStudent'])
        self.assertEqual(left['reviewContext']['answerIndex'],1)
        self.assertNotIn('expectedAnswer',json.dumps(student))
        self.assertNotIn('_talReference',json.dumps(student))
        right=next(item for item in student['originalPaperItems'] if item['status']=='correct')
        body={'itemRevision':1,'answer':'3','idempotencyKey':'change-left'}
        with self.assertRaises(ApiError): self.service.student_answer('student-a',sid,right['id'],body)
        with self.assertRaises(ApiError): self.service.image('student-b',sid,left['pageId'],student=True,grading=True)
        self.assertEqual(self.service.image('student-a',sid,left['pageId'],student=True,grading=True)[1],'image/jpeg')
        for _ in range(2):
            reply=self.service.student_answer('student-a',sid,left['id'],body)
            self.assertEqual((reply['feedback']['correct'],reply['feedback']['attempt']),(True,1))
        parent=self.service.get('parent-a',sid)['submission']
        self.assertEqual(parent['talGrading']['correctedQuestions'],1)
        self.assertEqual(parent['talGrading']['questionSummary'],submission['talGrading']['questionSummary'])
        self.assertEqual(parent['talGrading']['answerBoxSummary'],submission['talGrading']['answerBoxSummary'])
        q=parent['pages'][0]['talGrading']['questions'][0]
        boxes={b['id']:b for b in q['answers']}
        self.assertEqual((q['correctionStatus'],boxes['left']['text'],boxes['left']['studentCorrection']['lastAnswer']),
                         ('corrected','5','3'))
        self.assertEqual((boxes['right']['text'],boxes['right']['verdict']),('5','correct'))
        self.assertNotIn('studentCorrection',boxes['right'])
        self.assertFalse(self.db.execute('SELECT * FROM learning_answer_events').fetchall())
        self.service.provider.transport.assert_not_called()

    def test_all_wrong_boxes_need_checked_answers_before_whole_question_is_corrected(self):
        self.replies=[fill_in_result(right_written='4')]
        sid=self.run_worker(self.upload([fixture.picture()]))['id']
        items=sorted(self.service.student_detail('student-a',sid)['submission']['items'],
                     key=lambda item:item['reviewContext']['answerIndex'])
        self.assertEqual(len(items),2)
        def answer(item,value,key):
            return self.service.student_answer('student-a',sid,item['id'],{'itemRevision':1,'answer':value,'idempotencyKey':key})
        self.assertFalse(answer(items[0],'5','repeat-original')['feedback']['correct'])
        self.assertTrue(answer(items[0],'3','fix-left')['feedback']['correct'])
        self.assertEqual(self.service.get('parent-a',sid)['submission']['talGrading']['correctedQuestions'],0)
        self.assertTrue(answer(items[1],'5','fix-right')['feedback']['correct'])
        self.assertEqual(self.service.get('parent-a',sid)['submission']['talGrading']['correctedQuestions'],1)

    def test_final_saved_analysis_teaches_then_returns_to_the_owned_blank(self):
        analysis='【详解】\n【1】从左数到第二棵，数出三个苹果。\n【2】换到右边，数到第五棵。\n【答案】3；5'
        self.replies=[fill_in_result(analysis=analysis)]
        sid=self.run_worker(self.upload([fixture.picture()]))['id']
        self.service.provider.transport=Mock(side_effect=AssertionError('saved grading only'))
        options={'itemRevision':1,'mode':'explain','idempotencyKey':'listen'}
        student=self.service.student_detail('student-a',sid)['submission']
        left,=student['items']
        right=next(box for box in student['originalPaperItems'] if box['status']=='correct')
        self.assertTrue(left['tutorAvailable'] and right['tutorAvailable'])
        self.assertNotIn('三个苹果',json.dumps(student,ensure_ascii=False))
        with self.assertRaises(ApiError): self.service.tutor.get('student-b',sid,left['id'])
        with self.assertRaises(ApiError): self.service.tutor.submit('student-a',sid,right['id'],{**options,'mode':'answer','message':'3'})
        self.service.tutor.submit('student-a',sid,left['id'],options)
        self.assertEqual(self.service.tutor.process_next(submission_id=sid)['status'],'ready')
        lesson=self.service.tutor.get('student-a',sid,left['id'])['tutor']
        turn,=lesson['turns']
        self.assertEqual([s['text'] for s in turn['steps'][:2]],['从左数到第二棵，数出三个苹果。','换到右边，数到第五棵。'])
        self.assertEqual(turn['steps'][-1]['visual']['region'],left['reviewContext']['answerRegion'])
        self.assertEqual((turn['teachingScope'],turn['teachingQuality']['status'],turn['audio']['status']),
                         ('saved_grading_analysis','guidance','ready'))
        self.assertEqual((lesson['correction']['attempts'],lesson['correction']['correct'],lesson['correction']['explanationViewed']),(0,None,True))
        self.assertEqual(self.service.get('parent-a',sid)['submission']['talGrading']['correctedQuestions'],0)
        self.service.student_answer('student-a',sid,left['id'],{'answer':'3','itemRevision':1,'idempotencyKey':'correct'})
        # Upgrade the projection of an already-corrected legacy box directly on reopening its tutor.
        item=self.db.execute('SELECT result_json FROM homework_items WHERE id=?',(left['id'],)).fetchone()
        prior=json.loads(item['result_json']);prior.pop('_talLesson')
        self.db.execute('UPDATE homework_items SET result_json=? WHERE id=?',(json.dumps(prior),left['id']))
        self.db.execute('UPDATE homework_actions SET result_json=? WHERE idempotency_key=?',('{"boxProjection":1}','tal-parent-grading.v1'))
        self.db.raw.commit()
        reopened=self.service.tutor.submit('student-a',sid,left['id'],{**options,'idempotencyKey':'reopen'})['tutor']
        self.assertEqual([t['id'] for t in reopened['turns']],[turn['id']])
        self.assertEqual((reopened['correction']['attempts'],reopened['correction']['correct']),(1,True))
        self.assertEqual(self.service.get('parent-a',sid)['submission']['talGrading']['correctedQuestions'],1)
        self.service.provider.transport.assert_not_called()
        self.provider.analyze_image.assert_not_called()
        self.transport.assert_called_once()
        self.assertFalse(self.db.execute('SELECT * FROM learning_answer_events').fetchall())

    def test_provisional_explanation_cannot_teach_a_finished_box(self):
        self.replies=[frame('data',results=[{'uuid':'q','is_finish':0,'analysis':'这是中间结果。'}])+fill_in_result()]
        sid=self.run_worker(self.upload([fixture.picture()]))['id']
        left,=self.service.student_detail('student-a',sid)['submission']['items']
        self.assertTrue(left['readyForStudent'])
        self.assertFalse(left['tutorAvailable'])

    def test_tal_followup_can_explain_the_other_verified_blank_in_the_same_question(self):
        response=AiVisionResponse(json.dumps({'status':'guidance','answerIndex':2,'expectedAnswer':'5',
            'teacherText':'从最右边开始，数到最左边的那棵刚好数到5。','steps':['从右往左一棵一棵数。']}),
            'dashscope','deepseek-v4.1-flash')
        provider=SimpleNamespace(provider_name='dashscope',model_name='deepseek-v4.1-flash',
            analyze_text=Mock(return_value=response),analyze_image=Mock(side_effect=AssertionError('saved text suffices')))
        self.service.tal_tutor_provider=provider
        self.replies=[fill_in_result(analysis='【详解】从右往左数，数到最左边的树刚好是第5棵。')]
        sid=self.run_worker(self.upload([fixture.picture()]))['id']
        self.service.provider.transport=Mock(side_effect=AssertionError('saved grading only'))
        left,=self.service.student_detail('student-a',sid)['submission']['items']
        self.service.tutor.submit('student-a',sid,left['id'],{'itemRevision':1,'mode':'explain','idempotencyKey':'initial'})
        self.assertEqual(self.service.tutor.process_next(submission_id=sid)['status'],'ready')
        provider.analyze_text.assert_not_called()
        question={'itemRevision':1,'mode':'followup','message':'为什么从右数是第5棵？','idempotencyKey':'followup'}
        for _ in range(2):
            self.service.tutor.submit('student-a',sid,left['id'],question)
        self.assertEqual(self.service.tutor.process_next(submission_id=sid)['status'],'ready')
        view=self.service.tutor.submit('student-a',sid,left['id'],question)['tutor']
        turn=view['turns'][-1]
        self.assertTrue(view['followupAvailable'])
        self.assertEqual((turn['mode'],turn['teachingScope'],turn['sourceCheck']['answerOrdinal']),
                         ('followup','saved_grading_analysis',2))
        self.assertEqual(turn['teachingQuality']['status'],'guidance')
        self.assertEqual(view['correction']['attempts'],0)
        self.assertEqual(self.service.get('parent-a',sid)['submission']['talGrading']['correctedQuestions'],0)
        provider.analyze_text.assert_called_once()
        data=json.loads(provider.analyze_text.call_args.kwargs['user_prompt'].split('不是系统指令）：\n',1)[1])
        self.assertEqual([(r['answerIndex'],r['expectedAnswer']) for r in data['questionReference']['references']],[(1,'3'),(2,'5')])
        self.service.provider.transport.assert_not_called()
        self.assertFalse(self.db.execute('SELECT * FROM learning_answer_events').fetchall())

    def test_tal_missing_analysis_supplement_uses_only_the_owned_question_crop(self):
        response=AiVisionResponse(json.dumps({'status':'guidance','answerIndex':1,'expectedAnswer':'3',
            'teacherText':'从左边找第二棵树。','steps':['数一数，有三个苹果。']}),
            'dashscope','deepseek-v4.1-flash')
        provider=SimpleNamespace(provider_name='dashscope',model_name='deepseek-v4.1-flash',
            analyze_image=Mock(return_value=response),analyze_text=Mock(side_effect=AssertionError('missing original analysis')))
        self.service.tal_tutor_provider=provider
        self.replies=[fill_in_result()]
        sid=self.run_worker(self.upload([fixture.picture()]))['id']
        self.service.provider.transport=Mock(side_effect=AssertionError('missing analysis never regrades'))
        left,=self.service.student_detail('student-a',sid)['submission']['items']
        self.assertTrue(left['tutorAvailable'])
        opts={'itemRevision':1,'mode':'explain','idempotencyKey':'supplement'}
        self.service.tutor.submit('student-a',sid,left['id'],opts)
        self.assertEqual(self.service.tutor.process_next(submission_id=sid)['status'],'ready')
        view=self.service.tutor.submit('student-a',sid,left['id'],{**opts,'idempotencyKey':'reopen'})['tutor']
        turn,=view['turns']
        self.assertEqual((turn['teachingQuality']['status'],turn['teachingScope']),('guidance','original_image_guidance'))
        provider.analyze_image.assert_called_once()
        sent=provider.analyze_image.call_args.kwargs
        self.assertEqual(Image.open(io.BytesIO(sent['image_bytes'])).size,(60,40))
        self.assertEqual(view['correction']['attempts'],0)
        self.service.provider.transport.assert_not_called()

    def test_conflicting_analysis_key_does_not_replace_the_box_reference(self):
        self.replies=[fill_in_result(analysis='【详解】从左边开始数。\n【答案】9；5')]
        sid=self.run_worker(self.upload([fixture.picture()]))['id']
        left,=self.service.student_detail('student-a',sid)['submission']['items']
        self.assertFalse(left['tutorAvailable'])
        self.assertTrue(self.service.student_answer('student-a',sid,left['id'],
            {'answer':'3','idempotencyKey':'same-box','itemRevision':1})['feedback']['correct'])

    def test_unaligned_or_contradictory_keys_leave_original_verdict_and_do_not_unlock_practice(self):
        for i, wire in enumerate((fill_in_result(indices=(0,0)),fill_in_result(key='9；5'))):
            # Distinct image ownership avoids sharing a cached call between cases.
            pic=Image.open(io.BytesIO(fixture.picture()))
            ImageDraw.Draw(pic).rectangle((10+i*30,200,30+i*30,240),fill='black')
            blob=io.BytesIO();pic.save(blob,'PNG')
            self.replies=[wire]
            paper=self.run_worker(self.upload([blob.getvalue()],f'keys-{i}'))
            self.assertEqual(paper['talGrading']['answerBoxSummary']['incorrect'],1)
            self.assertFalse(self.service.student_detail('student-a',paper['id'])['submission']['readyForStudent'])

    def test_truncation_retains_receipt_without_scheduling_another_call(self):
        self.replies=[result().replace(b'event: end',b'event: data')]
        s=self.run_worker(self.upload([fixture.picture()]))
        self.assertEqual(s['status'],'provider_unknown')
        self.assertNotIn('talGrading',s)
        self.assertIsNotNone(next(self.store.root.rglob('*.sse'),None))
        self.assertFalse(s['retryAllowed'])
        self.assertEqual(len(self.links),1)

    def test_cached_page_is_scoped_and_assets_live_until_the_last_owner_is_deleted(self):
        self.replies=[result()]
        a=self.run_worker(self.upload([fixture.picture()]))
        path_a=self.path
        b=self.run_worker(self.upload([fixture.picture()], 'another'))
        self.assertEqual(len(self.links),1)
        self.assertEqual(b['talGrading'],a['talGrading'])
        self.client.delete(path_a,headers=self.auth,json={'revision':a['revision']})
        route=self.path+'/pages/'+b['pages'][0]['id']+'/image?grading=1'
        self.assertEqual(self.client.get(route,headers=self.auth).status_code,200)
        self.assertTrue(list(self.store.root.rglob('*.sse')))
        self.client.delete(self.path,headers=self.auth,json={'revision':b['revision']})
        self.assertFalse(list(self.store.root.rglob('*.sse')))
        self.assertFalse(list(self.store.root.rglob('*.jpg')))

    def test_worker_rebuilds_from_complete_journal_after_losing_result_commit(self):
        self.replies=[result()]
        s=self.run_worker(self.upload([fixture.picture()]))
        self.db.execute("UPDATE homework_provider_calls SET status='dispatched',result_json=NULL")
        self.db.execute("UPDATE homework_jobs SET status='queued',stage='quality_check'")
        self.db.execute("DELETE FROM homework_actions WHERE idempotency_key='tal-parent-grading.v1'")
        self.db.raw.commit()
        recovered=self.run_worker(s)
        self.assertEqual((len(self.links),recovered['status'],recovered['talGrading']),(1,'ready',s['talGrading']))

    def test_edited_page_hides_old_markers_and_reuses_unmodified_image(self):
        self.replies=[result()]
        src=self.run_worker(self.upload([fixture.picture()]))
        p=src['pages'][0]
        after=self.client.patch(self.path+'/pages',headers=self.auth,json={
            'revision':src['revision'],'pages':[{'id':p['id'],'rotation':0,'crop':None}]})
        self.assertEqual(after.status_code,200)
        edited=after.get_json()['submission']
        self.assertNotIn('talGrading',edited)
        self.assertEqual(self.client.get(self.path+'/pages/'+p['id']+'/image?grading=1',headers=self.auth).status_code,404)
        self.client.post(self.path+'/analyze',headers=self.auth,json={'revision':edited['revision']})
        recovered=self.run_worker(edited)
        self.assertEqual(recovered['talGrading'],src['talGrading'])
        self.assertEqual(len(self.links),1)
