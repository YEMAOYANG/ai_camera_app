"""Offline boundary checks for a separately labeled official G7 crop."""
from copy import deepcopy
from io import BytesIO
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from PIL import Image

from courseware.tools import verify, verify_delta, verify_dispatch_preflight as guard
from courseware.tools import verify_official_material_supplement as official
from courseware.tools import verify_runtime_supplement as runtime
from courseware.tools.prevoice_native_preview import authored_demo_sequence


class OfficialMaterialSupplementTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(dir=os.environ['MIRA_TASK_TMPDIR'])
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        self.book = 'book-source'
        self.edition = 'edition'
        self.revision = 'directory-' + '6' * 24
        self.node = 'node'
        self.directory = {
            'editionId': self.edition, 'revisionId': self.revision,
            'source': {'resourceId': self.book},
            'directorySource': {'catalogId': 'official-catalog', 'snapshotSha256': '6' * 64},
            'units': [{'lessons': [{'nodeId': self.node, 'printedPage': 101, 'pdfPage': 106}]}],
        }
        decoded = BytesIO()
        Image.new('RGB', (80, 90), '#eabc00').save(decoded, format='JPEG')
        self.jpg = decoded.getvalue()
        self.fetch = {'nodeId': self.node, 'proof': [{
            'name': 'page-106.jpg', 'httpStatus': 200, 'sha256': official.digest(self.jpg), 'bytes': len(self.jpg),
            'url': f'https://r1-ndr.ykt.cbern.com.cn/edu_product/esp/assets/{self.book}.t/zh-CN/7/transcode/image/106.jpg',
        }]}
        self.fetch_path = self.root / 'output/courseware-lessons/one/official/fetch.json'
        self.fetch_path.parent.mkdir(parents=True)
        self.fetch_path.write_bytes(official.canonical(self.fetch))
        self.fetch_path.with_name('page-106.jpg').write_bytes(self.jpg)
        registry = self.root / 'backend/content/textbooks/official-directories-v1'
        registry.mkdir(parents=True)
        self.directory_path = registry / (self.edition + '.' + self.revision + '.json')
        self.directory_path.write_bytes(official.canonical(self.directory))
        self.notes = {'objectives': ['对照课本'], 'binding': {
            'editionId': self.edition, 'nodeId': self.node, 'revisionId': self.revision},
            'sourceEvidence': {'officialTextbookId': self.book, 'officialMaterialId': 'official-catalog',
                'fetchManifest': {'path': str(self.fetch_path.relative_to(self.root)),
                                  'sha256': official.digest(self.fetch_path.read_bytes())}},
            'resources': {'textbook': {'status': 'reviewed', 'pageRefs': [101, 102]}}}
        self.select = {'schemaVersion': official.SELECTION_SCHEMA, 'sceneId': 'game', 'speechId': 'target',
                       'printedPage': 101, 'crop': [8, 9, 50, 70]}
        self.body = {'stage': {'id': 'stage'}, 'scenes': [
            {'id': 'old', 'type': 'slide', 'content': {'type': 'slide', 'canvas': {'elements': []}},
             'actions': [{'id': f'old-{i}', 'type': 'speech', 'text': '听原先的老师。'} for i in range(12)]},
            {'id': 'game', 'type': 'interactive', 'content': {'type': 'interactive', 'html': '<div></div>'},
             'actions': [{'id': 'run', 'type': 'widget_setState', 'waitForDemoResult': True, 'state': {'pause': False}},
                         {'id': 'target', 'type': 'speech', 'text': '看刚才的结果。'}]}]}

    def image_files(self):
        return official._official_inputs(self.select, self.notes, root=self.root)

    def test_derives_original_pixels_and_rejects_wrong_edition_page_and_paths(self):
        info, inputs = self.image_files()
        self.assertEqual((info['printedPage'], info['pdfPage'], info['dimensions']), (101, 106, [42, 61]))
        with Image.open(BytesIO(inputs['crop'])) as crop, Image.open(BytesIO(self.jpg)) as original:
            self.assertEqual(crop.tobytes(), original.convert('RGB').crop(tuple(self.select['crop'])).tobytes())
        for page, reason in ((100, 'printed_page_unreviewed'), (102, 'page_not_pinned')):
            with self.subTest(page=page), self.assertRaisesRegex(ValueError, reason):
                official._official_inputs({**self.select, 'printedPage': page}, self.notes, root=self.root)
        with self.assertRaisesRegex(ValueError, 'crop_out_of_bounds'):
            official._official_inputs({**self.select, 'crop': [-1, 9, 50, 70]}, self.notes, root=self.root)
        self.directory_path.write_bytes(official.canonical({**self.directory, 'editionId': 'wrong-edition'}))
        with self.assertRaisesRegex(ValueError, 'directory_identity_changed'):
            self.image_files()
        self.directory_path.write_bytes(official.canonical(self.directory))
        bad = deepcopy(self.notes)
        bad['sourceEvidence']['fetchManifest']['path'] = '../../fetch.json'
        with self.assertRaises(ValueError):
            official._official_inputs(self.select, bad, root=self.root)
        self.fetch_path.with_name('page-106.jpg').write_bytes(b'wrong')
        with self.assertRaisesRegex(ValueError, 'page_bytes_changed'):
            self.image_files()

    def native(self, *, demo=False):
        sid, phase = ('game', 'first-result') if demo else ('old', 'initial')
        hashes = '9' * 64 if demo else '8' * 64
        ids = ['target'] if demo else [f'old-{i}' for i in range(12)]
        summary = {'execution': 'autopilot' if demo else 'static-render'}
        if demo:
            summary['sameFrameAuthoredSequence'] = {
                'sourceActionIds': {'run': 'run'}, 'observedTeacherResultProgress': 1,
                'frame': {'phase': phase, 'execution': 'autopilot'}}
        manifest = {'schemaVersion': runtime.SCHEMA,
            'authoredBodySha256': official.digest(official.canonical(runtime._normalized(self.body))),
            'notesSha256': official.digest(official.canonical(self.notes)),
            'selections': [{'kind': 'speech', 'id': item, 'sceneId': sid, 'phases': [phase]} for item in ids],
            'modelCaptures': {sid + ':' + phase: summary}, 'sourceSnapshotSha256': hashes,
            'captures': [{'sceneId': sid, 'phase': phase,
                          'screenshot': {'path': 'pngs/runtime-' + hashes + '.png', 'sha256': hashes}}]}
        return runtime.RuntimeSupplement(self.root, manifest, True)

    def test_combines_disjoint_native_evidence_without_changing_the_twelve_retained_items(self):
        base, demo = self.native(), self.native(demo=True)
        official._native_binding(self.select, self.body, base, demo)
        no_demo = self.native(demo=True)
        no_demo.manifest['modelCaptures']['game:first-result'].pop('sameFrameAuthoredSequence')
        with self.assertRaisesRegex(ValueError, 'native_original_result_missing'):
            official._native_binding(self.select, self.body, base, no_demo)
        no_demo.manifest['schemaVersion'] = 'mira.courseware.g7-runtime-supplement.v2'
        with self.assertRaisesRegex(ValueError, 'requires_silent_v1'):
            official._native_binding(self.select, self.body, base, no_demo)
        with self.assertRaisesRegex(ValueError, 'selection_overlap'):
            official._native_binding(self.select, self.body, demo, demo)
        info, inputs = self.image_files()
        manifest = {'selection': self.select, 'files': official._refs(inputs), 'source': info}
        supplement = official.Supplement(self.root, manifest, self.body, self.notes, base, demo, True)
        plain = verify.build_requests(self.body, self.notes, media=self.root, speech_context_version=3)
        previous = runtime.attach_requests(plain, base, self.root, virtual=True)
        current = official.attach_requests(plain, supplement, self.root, virtual=True)
        old_items = [item for req in previous for item in req['items'] if item['id'] != 'target']
        new_items = [item for req in current for item in req['items'] if item['id'] != 'target']
        self.assertEqual(len(old_items), 12)
        self.assertEqual(old_items, new_items)
        selected = next(req for req in current if any(i['id'] == 'target' for i in req['items']))
        item = next(i for i in selected['items'] if i['id'] == 'target')
        self.assertIs(item['officialMaterial']['nativeRuntimeObservation'], False)
        self.assertIs(item['runtimeSupplement']['originalAudioTimingObserved'], False)
        self.assertEqual(official.plain_requests(current, supplement, self.body, self.notes), plain)
        selected_cites = verify_delta._subset(current, {('speech', 'target')}, self.body, self.notes)
        self.assertEqual(len(selected_cites), 1)
        self.assertEqual([i['id'] for i in selected_cites[0]['items']], ['target'])
        self.assertEqual(sum(official.MARKER in p for p in selected_cites[0]['items'][0]['pictures']), 1)

    def test_attachment_wrong_bytes_and_repeat_dispatch_are_rejected_or_reused(self):
        info, inputs = self.image_files()
        manifest = {'files': official._refs(inputs)}
        root = official._install(manifest, inputs, self.root)
        crop = root / manifest['files']['crop']['path']
        proof = {official.MARKER: manifest['files']['crop']['sha256'], 'officialBundleSha256': root.name}
        self.assertEqual(official.attachment_hash(proof, str(crop), self.root / 'media'), proof[official.MARKER])
        with self.assertRaisesRegex(ValueError, 'attachment_path_or_bytes_changed'):
            official.attachment_hash(proof, str(self.root / 'other.png'), self.root / 'media')
        crop.write_bytes(b'tampered')
        with self.assertRaisesRegex(ValueError, 'attachment_path_or_bytes_changed'):
            official.attachment_hash(proof, str(crop), self.root / 'media')
        crop.write_bytes(inputs['crop'])
        req = {'kind': 'speech', 'items': [{'id': 'target'}], 'images': [str(crop)], 'prompt': 'Exact crop.'}
        fingerprint = guard._fingerprint(req, [proof[official.MARKER]])
        rows = [('01-speech-' + fingerprint[:12], fingerprint, [proof[official.MARKER]], req)]
        plan = self.root / 'plan.json'
        plan.write_text('{}')
        config = {'journalDirectory': str(self.root / 'journal'), 'priorJournals': []}
        response = {'verdicts': [{'id': 'target', 'ok': True, 'issue': None}]}
        with patch.object(verify, '_check_review_disk_space'), patch.object(verify, 'default_runner', return_value=response) as runner:
            for _ in range(2):
                self.assertEqual(guard._run_config(config, plan, rows, 'model', 'low'), response['verdicts'])
            runner.assert_called_once()

    def test_portable_replay_recomputes_crop_and_delta_cannot_add_other_items(self):
        base, demo = self.native(), self.native(demo=True)
        info, inputs = self.image_files()
        prior_sha = 'a' * 64
        def record(files):
            manifest = {'schemaVersion': official.SCHEMA, 'selection': self.select, 'source': info,
                'files': official._refs(files), 'authoredBodySha256': base.manifest['authoredBodySha256'],
                'notesSha256': base.manifest['notesSha256'], 'promptSha256': official.PROMPT_SHA,
                'priorEvidenceSha256': prior_sha, 'retainedRuntime': base.evidence_record(),
                'demoRuntime': demo.evidence_record()}
            bundle = official._install(manifest, files, self.root)
            return {'schemaVersion': official.SCHEMA, 'sha256': bundle.name, 'manifest': manifest}

        # The child validators are tested in their own suites. Here the local
        # replay still reads, hashes and independently derives portable PNG bytes.
        with patch.object(runtime, 'from_evidence', side_effect=[base, demo, base, demo]):
            valid = official.from_record(record(inputs), self.root / 'media', self.body, self.notes)
            fake = BytesIO()
            Image.new('RGB', (42, 61), 'blue').save(fake, format='PNG')
            with self.assertRaisesRegex(ValueError, 'crop_derivation_changed'):
                official.from_record(record({**inputs, 'crop': fake.getvalue()}),
                                     self.root / 'media', self.body, self.notes)
        prior = {'body': self.body, 'evidenceSha256': prior_sha}
        scope = {('speech', 'target')}
        official.check_delta_scope(valid, self.body, prior, scope, scope, scope)
        with self.assertRaisesRegex(ValueError, 'one_unresolved'):
            official.check_delta_scope(valid, self.body, prior, scope | {('speech', 'old-1')}, scope, scope)
        with self.assertRaisesRegex(ValueError, 'one_unresolved'):
            official.check_delta_scope(valid, self.body, {**prior, 'evidenceSha256': 'b' * 64}, scope, scope, scope)

    def test_revision_binds_two_current_snapshots_and_only_extends_stock_delta(self):
        base, demo = self.native(), self.native(demo=True)
        for child in (base, demo):
            child.manifest['inputs'] = {'draft': {'sha256': '8' * 64}}
            child.manifest['sourceSnapshotSha256'] = '9' * 64
        self.assertTrue(official.verify_current_bindings(self.body, self.notes, base, demo))
        for field, wrong in (('sourceSnapshotSha256', 'a' * 64),
                             ('inputs', {'draft': {'sha256': 'a' * 64}}),
                             ('authoredBodySha256', 'a' * 64), ('notesSha256', 'a' * 64)):
            correct = demo.manifest[field]
            demo.manifest[field] = wrong
            self.assertFalse(official.verify_current_bindings(self.body, self.notes, base, demo))
            demo.manifest[field] = correct
        selection = {**self.select, 'schemaVersion': official.REVISION_SELECTION_SCHEMA}
        info, inputs = self.image_files()
        manifest = {'schemaVersion': official.REVISION_SCHEMA, 'selection': selection, 'source': info,
                    'files': official._refs(inputs), 'priorEvidenceSha256': 'b' * 64}
        supplement = official.Supplement(self.root, manifest, self.body, self.notes, base, demo, True)
        old_manifest = {**manifest, 'selection': {**selection, 'schemaVersion': official.PHASE_SELECTION_SCHEMA}}
        prior_body = deepcopy(self.body)
        prior_body['stage']['name'] = 'Different authored title'
        prior = {'body': prior_body, 'evidenceSha256': manifest['priorEvidenceSha256'],
                 'evidenceUtf8': json.dumps({'runtimeSupplement': {
                     'schemaVersion': official.PHASE_SCHEMA, 'manifest': old_manifest}})}
        scope = {('speech', 'target'), ('speech', 'old-1')}
        official.check_delta_scope(supplement, self.body, prior, scope, set(), scope)
        for incorrect_prior, selected in ((prior, {('speech', 'old-1')}),
                                          ({**prior, 'body': self.body}, scope)):
            with self.assertRaisesRegex(ValueError, 'revised_source_or_stock_review_scope_changed'):
                official.check_delta_scope(supplement, self.body, incorrect_prior, selected, set(), scope)

    def test_phase_projection_separates_first_result_from_the_later_reset(self):
        scene = self.body['scenes'][1]
        scene['actions'].insert(0, {'id': 'prepare', 'type': 'widget_setState',
                                    'state': {'demo': True, 'pause': True, 'level': 1}})
        scene['actions'].append({'id': 'handoff', 'type': 'widget_setState',
                                 'state': {'demo': False, 'pause': False, 'level': 1}})
        authored = authored_demo_sequence(scene)
        identity = {'documentToken': 'fixture', 'timeOrigin': 1}
        initial, result = {'state': {'items': [19, 27]}}, {'state': {'items': [-22, 27]}}
        def sample(world, clock, progress):
            raw = official.canonical(world)
            return {'worldJson': raw.decode(), 'worldSha256': official.digest(raw),
                    'epochMs': clock, 'progress': progress, 'gameIdentityStable': True, 'frameIdentity': identity}
        image = '7' * 64
        sequence = {'authored': authored, 'frameIdentity': identity,
            'prepareRendered': sample(initial, 2, 0),
            'firstResultRendered': sample(result, 5, 1), 'handoffRendered': sample(initial, 10, 0),
            'initial': {'state': {'world': initial}},
            'firstResult': {'phase': 'first-result', 'state': {'world': result, 'progress': 1},
                            'screenshot': {'sha256': image}, 'sequenceFrame': {
                                'frameIdentity': identity, 'sceneId': 'game', 'gameIdentityStable': True,
                                'sourceContentSha256': authored['sourceContentSha256'],
                                'phase': 'first-result', 'execution': 'autopilot', 'startEpochMs': 6, 'endEpochMs': 7}},
            'commands': [{'kind': 'prepare', 'source': authored['prepare'], 'after': sample(initial, 1.5, 0)},
                         {'kind': 'run', 'source': authored['run'], 'before': sample(initial, 3, 0),
                          'after': sample(initial, 4, 0)},
                         {'kind': 'handoff', 'source': authored['handoff'], 'before': sample(result, 8, 1),
                          'after': sample(initial, 9, 0)}]}
        report = {'schemaVersion': runtime.SEQUENCE_SCHEMA, 'formalVoicedG6': False,
                  'observations': [{'sceneId': 'game', 'demoBeforeHandoff': sequence}]}
        demo = self.native(demo=True)
        draft_ref, receipt_ref = {'fixture': 'draft'}, {'fixture': 'receipt'}
        demo.manifest['inputs'] = {'receipt': receipt_ref, 'draft': draft_ref}
        overview = demo.manifest['modelCaptures']['game:first-result']
        overview.update(screenshotSha256=image, phase='first-result')
        overview['sameFrameAuthoredSequence']['actualWorldMatchesInitial'] = True
        def project(body=None):
            frozen = { 'draft': {'body': self.body}, 'receipt': report }
            with patch.object(runtime, '_read_ref', side_effect=lambda _, ref: official.canonical(frozen[ref['fixture']])):
                return official._phase_projection(self.select, body if body is not None else self.body, demo)
        phases = project()
        self.assertEqual(phases['firstResult']['actualWorld'], result)
        self.assertNotIn('actualWorldMatchesInitial', phases['firstResult'])
        self.assertTrue(phases['handoff']['actualWorldMatchesInitial'])
        self.assertEqual(phases['handoff']['actualWorld'], initial)
        voiced = deepcopy(self.body)
        voiced['scenes'][1]['actions'][2].update(audioId='recorded', audioUrl='/api/classroom-media/stage/media/voice.wav')
        self.assertEqual(project(voiced), phases)
        for change in (
            lambda actions: actions[2].update(text='改了要说的话。'),
            lambda actions: actions[1]['state'].update(x=3),
            lambda actions: actions[1].update(waitForDemoResult=False),
            lambda actions: actions.reverse(),
        ):
            changed = deepcopy(voiced)
            change(changed['scenes'][1]['actions'])
            with self.assertRaisesRegex(ValueError, 'phase_authored_body_changed'):
                project(changed)
        info, inputs = self.image_files()
        manifest = {'schemaVersion': official.PHASE_SCHEMA, 'selection': self.select, 'source': info,
                    'files': official._refs(inputs), 'nativePhases': phases}
        supplement = official.Supplement(self.root, manifest, self.body, self.notes, self.native(), demo, True)
        plain = verify.build_requests(self.body, self.notes, media=self.root, speech_context_version=3)
        requests = official.attach_requests(plain, supplement, self.root, virtual=True)
        selected = next(i for req in requests for i in req['items'] if i['id'] == 'target')
        capture = selected['runtimeSupplement']['captures'][0]
        self.assertNotIn('sameFrameAuthoredSequence', capture)
        self.assertEqual(capture['nativePhases']['firstResult']['actualWorld'], result)
        self.assertTrue(overview['sameFrameAuthoredSequence']['actualWorldMatchesInitial'])
        sequence['firstResult']['state']['world'] = initial
        with self.assertRaisesRegex(ValueError, 'distinct_result_and_reset'):
            project()
        sequence['firstResult']['state']['world'] = result
        sequence['firstResult']['sequenceFrame']['endEpochMs'] = 8.1
        with self.assertRaisesRegex(ValueError, 'phase_order_or_screenshot_changed'):
            project()
