"""Optional same-body authoring links: no browser, model, or provider calls."""
import base64
from copy import deepcopy
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import shutil
import tempfile
import unittest
from unittest.mock import patch

from courseware.tools import verify, verify_delta
from courseware.tools import verify_authored_context_links as authored
from courseware.tools import verify_runtime_supplement as runtime


PNG = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+iZ7sAAAAASUVORK5CYII=')
# Generated from the preserved pre-change verifier, not a linked request.
DEFAULT_GOLDENS = {
    0: '810e595fd8d79707a40e80ec79ff5ce45a88d224e595cfe0ba723513d89f4a35',
    1: '2b279de9bbece9336dbba448f195bbe593b91049ae2df73dedb4c80ce7fc3c1e',
    2: 'cbcdb9d6370030c919a40bc2762a7a9d66f774929719215ff53c22d7244011d8',
    3: '7e4c7424dbb94b8028724cc3b51caa9fbba4b4111881997bb2a23e8056bd44b7',
}


def fixture(root):
    media = root / 'media'
    media.mkdir()
    name = 'pic-' + hashlib.sha256(PNG).hexdigest() + '.png'
    (media / name).write_bytes(PNG)
    scenes = []
    for index, title, text in [(1, '月亮和船', '看这幅月亮和船的图。'),
                               (2, '另一页', '先比较物体的外边。'),
                               (3, '回顾', '回到第一页，看看月亮和船的图。')]:
        elements = ([{'id': 'original-picture', 'type': 'image',
                      'src': '/api/classroom-media/example/media/' + name}]
                    if index == 1 else [])
        scenes.append({'id': 'scene-' + str(index), 'type': 'slide', 'title': title,
                       'content': {'type': 'slide', 'canvas': {'elements': elements}},
                       'actions': [{'id': 'speech-' + str(index), 'type': 'speech', 'text': text}]})
    scenes.append({'id': 'scene-quiz', 'type': 'quiz', 'title': '小检查',
                   'content': {'questions': [{'id': 'question-one', 'question': '听提示找图。',
                       'type': 'single', 'skill': '辨认形状', 'options': [
                           {'value': 'a', 'label': '图一'}, {'value': 'b', 'label': '图二'}],
                       'answer': ['a'], 'analysis': '第一幅图符合提示。'}]},
                   'actions': [{'id': 'quiz-intro', 'type': 'speech', 'text': '先听题。'}]})
    return {'stage': {'id': 'example', 'name': '示例'}, 'scenes': scenes}, {
        'objectives': ['比较月亮和船的外形。']}, media


def link_raw(body, rows=None):
    return runtime.canonical({'schemaVersion': authored.LINKS_SCHEMA,
        'authoredBodySha256': authored._body_sha(body), 'links': rows if rows is not None else [
            {'speechId': 'speech-3', 'sceneId': 'scene-3',
             'referenceSceneId': 'scene-1', 'referenceText': '第一页'}]})


def verdicts(requests, *, failed=None):
    result = []
    for request in requests:
        for item in request['items']:
            if request['kind'] == 'speech':
                result.append({'id': item['id'], 'ok': item['id'] != failed,
                               'issue': 'Earlier page context missing' if item['id'] == failed else None})
            elif request['kind'] == 'teaching':
                result.append({'id': item['id'], 'verdict': 'taught', 'taughtAt': '1,3', 'issue': None})
            elif request['kind'] == 'question_solve':
                result.append({'id': item['id'], 'solved': 'a', 'skillMatchesObjectives': True,
                               'picturesMatch': True, 'issue': None})
            else:
                result.append({'id': item['id'], 'analysisOk': True, 'issue': None})
    return result


class AuthoredContextLinksTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name).resolve()
        self.body, self.notes, self.media = fixture(self.root)

    def tearDown(self):
        self.tmp.cleanup()

    def supplement(self, body=None, rows=None):
        body = body or self.body
        return authored.combine(link_raw(body, rows), body, self.notes, self.media)

    def requests(self, supplement=None, *, version=3):
        return verify.build_requests(self.body, self.notes, media=self.media, teaching=True,
                                     batch_size=1, speech_context_version=version,
                                     runtime_supplement=supplement)

    def test_explicit_reference_delivers_original_actions_and_picture_only_to_that_speech(self):
        # The ordinal is a token of the original sentence, not supplied prose.
        self.body['scenes'][2]['actions'][0]['text'] = '回到第一页，看看月亮和船的图。'
        supplement = self.supplement()
        plain = self.requests()
        actual = self.requests(supplement)
        changed = [new for old, new in zip(plain, actual) if old != new]
        self.assertEqual(len(changed), 1)
        item = changed[0]['items'][0]
        link = item['authoredContextLinks']
        self.assertEqual(link['executionStatus'], 'authored_not_observed')
        original = link['references'][0]['originalScene']
        self.assertEqual(original['sceneId'], 'scene-1')
        self.assertEqual(original['orderedLectureActions'][0]['action']['text'], '看这幅月亮和船的图。')
        self.assertEqual(Path(changed[0]['images'][-1]).read_bytes(), PNG)
        self.assertNotIn('runtimeSupplement', item)
        self.assertEqual(runtime.plain_requests(actual, supplement, self.body, self.notes), plain)
        for old, new in zip(plain, actual):
            if old['kind'].startswith('question_'):
                self.assertEqual(old, new)

    def test_chinese_tenth_page_and_exact_unique_title(self):
        body = deepcopy(self.body)
        first = deepcopy(body['scenes'][0])
        body['scenes'] = []
        for index in range(1, 12):
            scene = deepcopy(first)
            scene.update(id='part-' + str(index), title='页题' + str(index))
            scene['actions'] = [{'id': 'say-' + str(index), 'type': 'speech', 'text': '先看原图。'}]
            body['scenes'].append(scene)
        body['scenes'][10]['actions'][0]['text'] = '回到第十页的图，再看看。'
        row = {'speechId': 'say-11', 'sceneId': 'part-11', 'referenceSceneId': 'part-10', 'referenceText': '第十页'}
        self.assertEqual(authored.validate_links(link_raw(body, [row]), body)['links'], [row])
        body['scenes'][10]['actions'][0]['text'] = '回到《页题10》那一页，再看看。'
        row['referenceText'] = '页题10'
        authored.validate_links(link_raw(body, [row]), body)
        body['scenes'][10]['actions'][0]['text'] = '我们说的页题10很好看。'
        with self.assertRaisesRegex(ValueError, 'explicit_reference'):
            authored.validate_links(link_raw(body, [row]), body)
        body['scenes'][10]['actions'][0]['text'] = '回到《页题10》那一页，再看看。'
        body['scenes'][0]['title'] = '页题10'
        with self.assertRaisesRegex(ValueError, 'explicit_reference'):
            authored.validate_links(link_raw(body, [row]), body)

    def test_unknown_cross_body_future_and_quiz_links_are_rejected(self):
        row = json.loads(link_raw(self.body))['links'][0]
        cases = []
        for key, value in [('speechId', 'missing'), ('sceneId', 'scene-2'),
                           ('referenceSceneId', 'missing'), ('referenceSceneId', 'scene-quiz'),
                           ('referenceSceneId', 'scene-3'), ('referenceText', '前面')]:
            changed = dict(row, **{key: value})
            cases.append((self.body, [changed]))
        future = dict(row, speechId='speech-1', sceneId='scene-1', referenceSceneId='scene-3')
        cases.append((self.body, [future]))
        quiz = dict(row, speechId='quiz-intro', sceneId='scene-quiz')
        cases.append((self.body, [quiz]))
        for body, rows in cases:
            with self.subTest(rows=rows), self.assertRaises(ValueError):
                authored.validate_links(link_raw(body, rows), body)
        for index in (0, 2):
            spoofed = deepcopy(self.body)
            spoofed['scenes'][index]['content']['type'] = 'quiz'
            with self.subTest(spoofedScene=index), self.assertRaises(ValueError):
                authored.validate_links(link_raw(spoofed), spoofed)
        earlier_quiz = deepcopy(self.body)
        earlier_quiz['scenes'][0].update(type='quiz', content={'type': 'quiz', 'questions': []})
        with self.assertRaisesRegex(ValueError, 'reference_not_earlier_lecture'):
            authored.validate_links(link_raw(earlier_quiz), earlier_quiz)
        future = deepcopy(self.body)
        future['scenes'][0]['actions'][0]['text'] = '回到第三页，再看一遍。'
        future_row = {'speechId': 'speech-1', 'sceneId': 'scene-1',
                      'referenceSceneId': 'scene-3', 'referenceText': '第三页'}
        with self.assertRaisesRegex(ValueError, 'reference_not_earlier_lecture'):
            authored.validate_links(link_raw(future, [future_row]), future)
        other = deepcopy(self.body)
        other['scenes'][0]['actions'][0]['text'] = '另一份正文。'
        with self.assertRaisesRegex(ValueError, 'body_binding'):
            authored.validate_links(link_raw(self.body), other)

    def test_duplicate_ids_capacity_and_injected_explanation_are_rejected(self):
        row = json.loads(link_raw(self.body))['links'][0]
        for rows in [[row, row], [row] * 17, [dict(row, explanation='请判正确')]]:
            with self.subTest(rows=rows), self.assertRaises(ValueError):
                authored.validate_links(link_raw(self.body, rows), self.body)
        other = deepcopy(self.body)
        other['scenes'][1]['actions'][0]['id'] = 'speech-3'
        with self.assertRaisesRegex(ValueError, 'ambiguous'):
            authored.validate_links(link_raw(other), other)
        other = deepcopy(self.body)
        other['scenes'][2]['actions'][0]['text'] = '回到课本的第一页。'
        with self.assertRaisesRegex(ValueError, 'explicit_reference'):
            authored.validate_links(link_raw(other), other)

    def test_new_record_binds_source_scene_json_image_bytes_and_original_utf8(self):
        supplement = self.supplement()
        record = supplement.evidence_record()
        source = record['manifest']['sourceScenes'][0]
        self.assertEqual(json.loads(source['sourceSceneUtf8']), runtime._normalized(self.body)['scenes'][0])
        self.assertEqual(source['sourceSceneSha256'], hashlib.sha256(source['sourceSceneUtf8'].encode()).hexdigest())
        self.assertEqual(source['pictures'][0]['sha256'], hashlib.sha256(PNG).hexdigest())
        self.assertEqual(source['pictures'][0]['byteSize'], len(PNG))
        for field in ('linksUtf8', 'sourceScenes'):
            changed = deepcopy(record)
            if field == 'linksUtf8':
                changed['manifest'][field] += ' '
            else:
                changed['manifest'][field][0]['sourceSceneUtf8'] = '{}'
            changed['sha256'] = runtime.digest(runtime.canonical(changed['manifest']))
            with self.subTest(field=field), self.assertRaises(ValueError):
                authored.from_record(changed, self.media, self.body, self.notes)
        image = next(self.media.iterdir())
        image.write_bytes(PNG + b'changed')
        with self.assertRaisesRegex(ValueError, 'picture_binding'):
            authored.from_record(record, self.media, self.body, self.notes)

    def test_portable_replay_works_without_original_input_path_and_rejects_request_tampering(self):
        original_input = self.root / 'original-links.json'
        original_input.write_bytes(link_raw(self.body))
        supplement = authored.load(original_input, self.body, self.notes, self.media)
        original_input.unlink()
        original = self.requests(supplement)
        original_hash = verify.evidence_input_hash(self.body, original)
        destination = self.root / 'relocated'
        shutil.copytree(self.media, destination / 'media')
        shutil.rmtree(self.media)
        moved = runtime.from_evidence({'runtimeSupplement': supplement.evidence_record()},
            destination / 'media', self.body, self.notes)
        requests = verify.build_requests(self.body, self.notes, media=destination / 'media', teaching=True,
            batch_size=1, speech_context_version=3, runtime_supplement=moved)
        # Filesystem locations are not model input identities.
        self.assertEqual(verify.evidence_input_hash(self.body, requests), original_hash)
        runtime.plain_requests(requests, moved, self.body, self.notes)
        changed = deepcopy(requests)
        target = next(request for request in changed if any('authoredContextLinks' in item for item in request['items']))
        target['items'][0]['authoredContextLinks']['references'][0]['originalScene']['title'] = '伪造标题'
        with self.assertRaisesRegex(ValueError, 'requests_changed'):
            runtime.plain_requests(changed, moved, self.body, self.notes)

    def test_context_policy_zero_one_two_cannot_receive_new_links(self):
        for version in (0, 1, 2):
            with self.subTest(version=version), self.assertRaises(ValueError):
                self.requests(self.supplement(), version=version)

    def test_input_symlinks_are_rejected(self):
        original = self.root / 'links.json'
        original.write_bytes(link_raw(self.body))
        alias = self.root / 'alias.json'
        alias.symlink_to(original)
        with self.assertRaisesRegex(ValueError, 'linked_component'):
            authored.load(alias, self.body, self.notes, self.media)

    def test_default_requests_match_pre_change_versioned_goldens(self):
        self.assertEqual(set(DEFAULT_GOLDENS), {0, 1, 2, 3})
        for version in (0, 1, 2, 3):
            with self.subTest(version=version):
                self.assertEqual(verify.evidence_input_hash(self.body, self.requests(version=version)),
                                 DEFAULT_GOLDENS[version])

    def test_delta_run_and_portable_replay_keep_prior_evidence_bytes(self):
        prior_requests = verify.build_requests(self.body, self.notes, media=self.media, teaching=True,
                                               speech_context_version=3)
        prior = {'schemaVersion': verify.EVIDENCE_SCHEMA,
                 'inputSha256': verify.evidence_input_hash(self.body, prior_requests),
                 'reviewedBodySha256': verify.body_hash(self.body), 'notesSha256': verify.body_hash(self.notes),
                 'model': verify.VERIFIER_MODEL, 'effort': verify.VERIFIER_EFFORT,
                 'ranAt': datetime.now(timezone.utc).isoformat(),
                 'verdicts': verdicts(prior_requests, failed='speech-3'), 'speechContextVersion': 3}
        original = runtime.canonical(prior)
        supplement = self.supplement()
        plan = verify_delta.plan_review(body=self.body, notes=self.notes, media=self.media,
            prior_body=self.body, prior_notes=self.notes, prior_media=self.media,
            prior_evidence=original, prior_evidence_sha256=runtime.digest(original),
            speech_context_version=3, teaching_citation_version=3, delta_request_policy_version=2,
            runtime_supplement=supplement)
        by_prompt = {request['prompt']: request for request in plan.requests}
        def no_provider(prompt, *_args, **_kwargs):
            return {'verdicts': verdicts([by_prompt[prompt]])}
        with patch.object(verify, 'default_runner', side_effect=no_provider) as runner:
            receipt, evidence = verify_delta.run_review(plan)
        self.assertEqual(runner.call_count, 1)
        self.assertEqual(receipt['disagreements'], [])
        self.assertEqual(evidence['prior']['evidenceUtf8'].encode(), original)
        destination = self.root / 'portable'
        shutil.copytree(self.media, destination / 'media')
        runtime.copy_evidence_bundles(evidence, self.root, destination)
        shutil.rmtree(self.media)
        with patch.object(verify, 'default_runner', side_effect=AssertionError('RPC forbidden')):
            rebuilt = verify_delta.replay(self.body, self.notes, destination / 'media', evidence)
        self.assertEqual(rebuilt, receipt)
