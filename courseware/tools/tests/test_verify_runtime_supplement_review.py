"""Independent compatibility and artifact-boundary review for runtime supplements.

The legacy goldens were measured before the supplement changed verify.py, from
e54ba1771ec343be244e16834f99d6e9a0249196a6a732b30ae0bfc4442c2c9c.
They were repeated in two different private temporary directories. They assert
the full request bytes as well as the evidence input hash; an ignored new field
must not slip through the input-hash assertion.
"""
from hashlib import sha256
from copy import deepcopy
import json
import os
from pathlib import Path
import shutil
import tempfile
import unittest

from PIL import Image

from courseware.tools import build
from courseware.tools import verify
from courseware.tools import verify_runtime_supplement as runtime
from courseware.tools.prevoice_native_preview import source_snapshot
from courseware.tools.tests import test_verify_action_context as action_fixture


class LegacyDefaultInputReviewTests(unittest.TestCase):
    GOLDENS = {
        0: ('bf543487fc148ea346daf0acd7b84eb1b02bc0a989088cc84721a7a4a440ac53',
            'bc4e2c45d7594c01fd98f809e4ad61df9008d6b03ec07fc7b46c8953e1d0d2f8'),
        1: ('9ceef4e9f2cef5de2670fc648a826767c04da82dff7eebc5b1ec024d3cc1a4bf',
            '60ffa109bb5712cbd808b2b044d70be97bdf8a9beb4e0c450092e30212b8dbd0'),
        2: ('10642da01c6bda7c2be98e7cf487903600aaecd23342424f7c7e3d8b5a10228c',
            '0f6cd06387ab21f3ca320132b27bf04e0f4e5feffbce9122b0914c3d03fcad7a'),
        3: ('0e9bcee0e667f0f64391ae727e7a0a99f06a0c99c24ce6d2d640727718ffdf6c',
            '57912784c28c5f9b11eeb13d5feaef39b5c5417577758933f1a39fc08f299f5c'),
    }

    def setUp(self):
        self.fixture = action_fixture.VerifyActionContextTests()
        self.fixture.setUp()
        self.addCleanup(self.fixture.doCleanups)

    def test_absent_option_keeps_all_legacy_request_bytes_and_input_hashes(self):
        for version, (input_digest, request_digest) in self.GOLDENS.items():
            with self.subTest(version=version):
                requests = verify.build_requests(
                    self.fixture.body, self.fixture.notes, media=self.fixture.media,
                    teaching=True, speech_context_version=version)
                canonical = json.dumps(requests, ensure_ascii=False, sort_keys=True,
                                       separators=(',', ':')).replace(
                                           str(self.fixture.media.resolve()), '/FIXTURE_MEDIA').encode()
                self.assertEqual(sha256(canonical).hexdigest(), request_digest)
                self.assertEqual(verify.evidence_input_hash(self.fixture.body, requests), input_digest)
                self.assertEqual([request['kind'] for request in requests],
                                 ['speech', 'question_solve', 'question_analysis', 'teaching'])
                self.assertEqual([len(request['items']) for request in requests], [7, 1, 1, 1])


class RuntimeArtifactBoundaryReviewTests(unittest.TestCase):
    """Synthetic stock-shaped receipts test admission, not real browser success."""

    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(dir=os.environ['MIRA_TASK_TMPDIR'])
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name).resolve()

    def fixture(self, label='A'):
        origin = self.root / ('origin-' + label)
        source = origin / 'courseware/lessons/fixture'
        source.parent.mkdir(parents=True)
        shutil.copytree(Path(__file__).parent / 'fixtures/build_lesson', source)
        lesson_path = source / 'lesson.json'
        lesson = json.loads(lesson_path.read_bytes())
        lesson['title'] += label
        lesson['scenes'][0]['data']['title'] += label
        lesson['scenes'][0]['script'][0]['say'] += label
        lesson_path.write_text(json.dumps(lesson, ensure_ascii=False))
        notes_path = source / 'official-notes.json'
        notes = {'objectives': ['count']}
        notes_path.write_text(json.dumps(notes))
        work = origin / 'output/courseware-lessons/fixture/work'
        draft = build.prepare(source, work, stage_id='fixture-source', now_ms=123)
        body_path = work / 'prevoice-body.json'
        body_path.write_text(json.dumps(draft['body'], ensure_ascii=False))
        captures = origin / 'captures'
        captures.mkdir()
        png = captures / 'scene-intro-initial.png'
        Image.new('RGB', (640, 360), (63, 139, 83) if label == 'A' else (139, 63, 83)).save(png)
        ref = lambda p: {'path': str(p), 'sha256': sha256(p.read_bytes()).hexdigest(),
                         'byteSize': p.stat().st_size}
        snapshot = source_snapshot(source, work)
        receipt = {
            'schemaVersion': runtime.IMAGE_SCHEMA, 'mode': 'silent/prevoice-image-only',
            'ok': True, 'sourceUnchanged': True, 'formalGatesEvaluated': False,
            'formalVoicedG6': False, 'actualStudentAcceptance': False,
            'realDatabaseWrites': 0, 'paidRequestsSent': 0, 'errors': [],
            'network': {'paidRequestsSent': 0, 'paidAttemptsBlocked': 0,
                        'audioRequestsBlocked': 0, 'unexpectedRequestsBlocked': 0, 'attempts': []},
            'sourceBinding': {
                'source': str(source), 'work': str(work), 'draft': ref(work / 'draft.json'),
                'notes': ref(notes_path), 'files': snapshot,
                'snapshotSha256': runtime.digest(runtime.canonical(snapshot)),
            },
            'observations': [{
                'sceneId': 'scene-intro', 'type': 'slide', 'ok': True,
                'imageSemantics': 'manual-review-required', 'firstResult': None,
                'initial': {
                    'phase': 'initial', 'screenshot': {'path': str(png), 'sha256': ref(png)['sha256']},
                    'profile': {'passed': True, 'outerViewport': [640, 360], 'frames': [{
                        'childViewport': [640, 300], 'classroomIframe': True,
                        'contentBox': {'left': 0, 'top': 60, 'width': 640, 'height': 300},
                        'visibleContentBox': {'left': 0, 'top': 60, 'width': 640, 'height': 300},
                    }]},
                },
            }],
        }
        receipt_path = captures / 'receipt.json'
        receipt_path.write_text(json.dumps(receipt, ensure_ascii=False))
        return {'origin': origin, 'source': source, 'work': work, 'draft': draft,
                'body': draft['body'], 'body_path': body_path, 'notes': notes,
                'notes_path': notes_path, 'receipt_path': receipt_path, 'receipt': receipt,
                'png': png, 'label': label}

    def bundle(self, fixture, **overrides):
        kwargs = {
            'body_path': fixture['body_path'], 'draft_path': fixture['work'] / 'draft.json',
            'notes_path': fixture['notes_path'], 'source': fixture['source'],
            'receipt': fixture['receipt_path'], 'out': self.root / ('bundle-' + fixture['label']),
            'selections': [{'kind': 'speech', 'id': 'intro-1', 'sceneId': 'scene-intro',
                            'phases': ['initial']}],
        }
        return runtime.build_bundle(**(kwargs | overrides))

    def requests(self, fixture, media=None):
        return verify.build_requests(fixture['body'], fixture['notes'],
                                     media=media or fixture['work'] / 'media',
                                     teaching=True, speech_context_version=3)

    def test_slide_auxiliary_metadata_is_bound_but_is_not_a_model_claim(self):
        fixture = self.fixture()
        brief = fixture['source'] / 'brief.json'
        feature = {'height': 18, 'width': 20, 'area': 158}
        check = {'id': 'picture-line', 'phase': 'slide-initial', 'baselineSha256': '5' * 64,
                 'passed': True, 'geometry': {}, 'feature': feature, 'baselineFeature': feature}
        report = fixture['receipt']
        observation = report['observations'][0]
        observation['criticalVisualChecks'] = {'passed': True, 'checks': [check]}
        declared = {'id': check['id'], 'phase': check['phase'], 'sceneId': 'scene-intro',
                    'baseline': {'sha256': check['baselineSha256']}}
        brief.write_text(json.dumps({'criticalVisualChecks': [declared]}))
        snapshot = source_snapshot(fixture['source'], fixture['work'])
        report['sourceBinding'].update(files=snapshot, snapshotSha256=runtime.digest(runtime.canonical(snapshot)))
        fixture['receipt_path'].write_text(json.dumps(report))
        bundle = self.bundle(fixture)
        self.assertEqual(runtime._read_ref(bundle.root, bundle.manifest['inputs']['receipt']),
                         fixture['receipt_path'].read_bytes())
        self.assertNotIn('criticalVisualChecks', bundle.manifest['modelCaptures']['scene-intro:initial'])
        for mutation, error in (
            ({'baselineSha256': '6' * 64}, 'auxiliary_slide_declarations_changed'),
            ({'unknownExtension': True}, 'auxiliary_slide_check_invalid'),
            ({'passed': False}, 'auxiliary_slide_check_invalid'),
        ):
            original = dict(check)
            check.update(mutation)
            fixture['receipt_path'].write_text(json.dumps(report))
            with self.assertRaisesRegex(ValueError, error):
                self.bundle(fixture, out=self.root / 'invalid')
            check.clear()
            check.update(original)
        observation['type'] = 'game'
        fixture['receipt_path'].write_text(json.dumps(report))
        with self.assertRaisesRegex(ValueError, 'auxiliary_slide_checks_invalid'):
            self.bundle(fixture, out=self.root / 'invalid')
        observation.update(type='slide', sceneId='scene-other')
        fixture['receipt_path'].write_text(json.dumps(report))
        with self.assertRaisesRegex(ValueError, 'auxiliary_slide_source_changed'):
            self.bundle(fixture, out=self.root / 'invalid')

    def test_selected_speech_adds_only_explicit_private_silent_runtime_context(self):
        fixture = self.fixture()
        supplement = self.bundle(fixture)
        original = self.requests(fixture)
        attached = runtime.attach_requests(original, supplement, fixture['work'] / 'media')
        self.assertEqual([r for r in original if r['kind'].startswith('question_')],
                         [r for r in attached if r['kind'].startswith('question_')])
        before = next(i for r in original if r['kind'] == 'speech' for i in r['items'] if i['id'] == 'intro-1')
        after = next(i for r in attached if r['kind'] == 'speech' for i in r['items'] if i['id'] == 'intro-1')
        for key, value in before.items():
            if key != 'pictures':
                self.assertEqual(after[key], value)
        extra = after['runtimeSupplement']
        self.assertTrue(extra['private'] and extra['silent'])
        self.assertFalse(extra['actualStudentAcceptance'] or extra['originalAudioTimingObserved'])
        self.assertEqual(extra['captures'][0]['execution'], 'static-render')
        self.assertIs(runtime.attach_requests(original, None, fixture['work'] / 'media'), original)

    def test_bundle_move_and_origin_deletion_keep_the_same_verifier_input(self):
        fixture = self.fixture()
        supplement = self.bundle(fixture)
        package = self.root / 'package'
        media = package / 'media'
        shutil.copytree(fixture['work'] / 'media', media)
        installed = runtime.install(supplement, package)
        before = runtime.attach_requests(self.requests(fixture, media), installed, media)
        before_digest = verify.evidence_input_hash(fixture['body'], before)
        moved = self.root / 'moved-package'
        shutil.move(str(package), moved)
        shutil.rmtree(fixture['origin'])
        loaded = runtime.load_bundle(moved / 'runtime-supplements' / supplement.sha256,
                                     fixture['body'], fixture['notes'])
        after = runtime.attach_requests(self.requests(fixture, moved / 'media'), loaded, moved / 'media')
        self.assertEqual(verify.evidence_input_hash(fixture['body'], after), before_digest)

    def test_public_opt_in_is_v3_only_and_virtual_reconstruction_keeps_its_hash(self):
        fixture = self.fixture()
        installed = runtime.install(self.bundle(fixture), fixture['work'])
        base = self.requests(fixture)
        actual = verify.build_requests(fixture['body'], fixture['notes'],
            media=fixture['work'] / 'media', teaching=True, speech_context_version=3,
            runtime_supplement=installed)
        self.assertEqual(actual, runtime.attach_requests(base, installed, fixture['work'] / 'media'))
        for version in (0, 1, 2):
            with self.subTest(unsupported_version=version), self.assertRaises(ValueError):
                verify.build_requests(fixture['body'], fixture['notes'],
                    media=fixture['work'] / 'media', teaching=True, speech_context_version=version,
                    runtime_supplement=installed)
        expected = verify.evidence_input_hash(fixture['body'], actual)
        digests = {Path(name).name: sha256(Path(name).read_bytes()).hexdigest()
                   for request in actual for name in request['images']}
        virtual_media = self.root / 'virtual-prior-media-not-present'
        virtual = runtime.from_evidence({'runtimeSupplement': installed.evidence_record()},
            virtual_media, fixture['body'], fixture['notes'], virtual=True)
        requests = verify.build_requests(fixture['body'], fixture['notes'], media=virtual_media,
            teaching=True, speech_context_version=3, check_files=False, runtime_supplement=virtual)
        pictures = {name: digests[Path(name).name] for request in requests for name in request['images']}
        self.assertEqual(verify._evidence_input_hash(fixture['body'], requests, pictures), expected)

    def test_bundle_parent_links_and_manifest_path_traversal_are_rejected(self):
        fixture = self.fixture()
        supplement = self.bundle(fixture)
        parent_alias = self.root / 'parent-alias'
        parent_alias.symlink_to(supplement.root.parent, target_is_directory=True)
        with self.assertRaises(ValueError):
            runtime.load_bundle(parent_alias / supplement.root.name, fixture['body'], fixture['notes'])
        original = deepcopy(supplement.manifest)
        for invalid in ('../outside', '/absolute', 'blobs//empty', 'C:\\outside', 'blobs/../outside'):
            with self.subTest(path=invalid):
                manifest = deepcopy(original)
                manifest['inputs']['draft']['path'] = invalid
                (supplement.root / runtime.MANIFEST).write_bytes(runtime.canonical(manifest))
                with self.assertRaises(ValueError):
                    runtime.load_bundle(supplement.root, fixture['body'], fixture['notes'])

    def test_private_raw_fields_and_nested_world_payload_never_reach_the_model(self):
        fixture = self.fixture()
        secret = 'PRIVATE_WORLD_OR_STORED_QUIZ_ANSWER'
        fixture['receipt']['rawWorld'] = {'answer': secret}
        capture = fixture['receipt']['observations'][0]['initial']
        capture['state'] = {'progress': secret, 'world': {'answer': secret}}
        capture['controls'] = [{'label': 'Move', 'enabled': False, 'geometry': {
            'bounds': {'left': 1, 'top': 1, 'width': 48, 'height': 48},
            'world': {'answer': secret},
        }}]
        fixture['receipt_path'].write_text(json.dumps(fixture['receipt']))
        try:
            supplement = self.bundle(fixture)
        except ValueError:
            return  # Rejecting malformed collector counters/geometry is also fail-closed.
        requests = runtime.attach_requests(self.requests(fixture), supplement, fixture['work'] / 'media')
        runtime_only = [item['runtimeSupplement'] for request in requests for item in request['items']
                        if 'runtimeSupplement' in item]
        self.assertNotIn(secret, json.dumps(runtime_only))

    def test_legacy_initial_capture_cannot_be_relabelled_as_a_player_or_error_phase(self):
        fixture = self.fixture()
        for phase in ('player-initial', 'player-result', 'after-two-errors', 'first-result'):
            with self.subTest(relabelled_phase=phase):
                report = deepcopy(fixture['receipt'])
                report['observations'][0]['initial']['phase'] = phase
                fixture['receipt_path'].write_text(json.dumps(report))
                with self.assertRaises(ValueError):
                    self.bundle(fixture, selections=[{'kind': 'speech', 'id': 'intro-1',
                        'sceneId': 'scene-intro', 'phases': [phase]}],
                        out=self.root / ('relabelled-' + phase))

    def test_teaching_capture_requires_this_body_notes_and_the_goals_actual_citation(self):
        fixture = self.fixture()
        evidence_path = self.root / 'original-goal-evidence.json'
        evidence = {'notesSha256': verify.body_hash(fixture['notes']),
                    'reviewedBodySha256': verify.body_hash(fixture['body']),
                    'verdicts': [{'id': 'goal-1', 'verdict': 'taught', 'taughtAt': '1'}]}
        evidence_path.write_text(json.dumps(evidence))
        selection = [{'kind': 'teaching', 'id': 'goal-1', 'sceneId': 'scene-intro', 'phases': ['initial']}]
        valid = self.bundle(fixture, selections=selection, goal_evidence=evidence_path)
        attached = runtime.attach_requests(self.requests(fixture), valid, fixture['work'] / 'media')
        self.assertTrue(any('runtimeSupplement' in item for request in attached if request['kind'] == 'teaching'
                            for item in request['items']))
        evidence['verdicts'][0]['taughtAt'] = '2'
        evidence_path.write_text(json.dumps(evidence))
        with self.assertRaises(ValueError):
            self.bundle(fixture, selections=selection, goal_evidence=evidence_path,
                        out=self.root / 'wrong-goal-citation')

    def test_one_real_capture_can_support_a_selected_speech_and_its_goal_once(self):
        fixture = self.fixture()
        evidence_path = self.root / 'shared-goal-evidence.json'
        evidence_path.write_text(json.dumps({
            'notesSha256': verify.body_hash(fixture['notes']),
            'reviewedBodySha256': verify.body_hash(fixture['body']),
            'verdicts': [{'id': 'goal-1', 'verdict': 'taught', 'taughtAt': '1'}],
        }))
        selections = [
            {'kind': 'speech', 'id': 'intro-1', 'sceneId': 'scene-intro', 'phases': ['initial']},
            {'kind': 'teaching', 'id': 'goal-1', 'sceneId': 'scene-intro', 'phases': ['initial']},
        ]
        supplement = self.bundle(fixture, selections=selections, goal_evidence=evidence_path)
        self.assertEqual(len(supplement.manifest['captures']), 1)
        requests = runtime.attach_requests(self.requests(fixture), supplement, fixture['work'] / 'media')
        selected = [item for request in requests for item in request['items'] if 'runtimeSupplement' in item]
        self.assertEqual({item['id'] for item in selected}, {'intro-1', 'goal-1'})
        self.assertTrue(all(len(item['runtimeSupplement']['captures']) == 1 for item in selected))

    def test_source_draft_notes_and_parent_symlinks_are_rejected_before_resolution(self):
        fixture = self.fixture()
        aliases = [
            ('source', fixture['source'], True),
            ('draft_path', fixture['work'] / 'draft.json', False),
            ('notes_path', fixture['notes_path'], False),
        ]
        for key, target, directory in aliases:
            with self.subTest(input=key):
                alias = self.root / ('alias-' + key)
                alias.symlink_to(target, target_is_directory=directory)
                with self.assertRaises(ValueError):
                    self.bundle(fixture, **{key: alias, 'out': self.root / ('out-' + key)})
        parent = self.root / 'linked-parent'
        parent.symlink_to(fixture['work'], target_is_directory=True)
        with self.assertRaises(ValueError):
            self.bundle(fixture, body_path=parent / 'prevoice-body.json', out=self.root / 'out-parent')

    def test_output_inside_frozen_source_or_work_is_rejected(self):
        fixture = self.fixture()
        for folder in ('source', 'work'):
            out = fixture[folder] / 'must-not-write-here'
            with self.subTest(folder=folder):
                try:
                    with self.assertRaises(ValueError):
                        self.bundle(fixture, out=out)
                finally:
                    if out.exists():
                        shutil.rmtree(out)

    def descriptor_fixture(self):
        f = self.fixture()
        game = next(scene for scene in f['draft']['body']['scenes'] if scene.get('type') == 'interactive')
        stage = f['draft']['body']['stage']['id']
        html = '<script>K.game(K.gameTemplates.wordBubbles({asset:"/api/classroom-media/' + stage + '/file.png"}))</script>'
        game['content']['html'] = html
        draft_path = f['work'] / 'draft.json'
        draft_path.write_text(json.dumps(f['draft']))
        f['body_path'].write_text(json.dumps(f['body']))
        report = f['receipt']
        b = report['sourceBinding']
        draft_bytes = draft_path.read_bytes()
        b['draft'].update(byteSize=len(draft_bytes), sha256=runtime.digest(draft_bytes))
        b['files'] = source_snapshot(f['source'], f['work'])
        b['snapshotSha256'] = runtime.digest(runtime.canonical(b['files']))
        fixture_sha = runtime.digest(runtime.canonical({'schemaVersion': runtime.IMAGE_SCHEMA, 'draft': b['draft'],
                                                       'notes': b['notes'], 'source': b['files']}))
        room = 'tbpub_' + fixture_sha[:24]
        fields = {'schemaVersion': 'mira.textbook.student-activity-controls.v1', 'releaseSha256': fixture_sha,
                  'contentSha256': runtime.digest(html.replace('/' + stage + '/', '/' + room + '/').encode()),
                  'template': 'wordBubbles', 'version': 1}
        status = {'status': 200, 'contentType': 'application/json; charset=utf-8'}
        witness = {'sceneId': game['id'], 'expected': fields.copy(), 'actual': fields.copy(),
                   'descriptor': fields.copy(), 'browserJsonReads': [{'status': 200, 'jsonError': 'body evicted'}],
                   'gateway': [status.copy()], 'completedBrowser': [status.copy()],
                   'href': f'http://127.0.0.1:4567/api/classroom?id={room}&scene={game["id"]}',
                   'status': 200, 'method': 'GET', 'responseSha256': 'd' * 64, 'equivalentCompletedGets': 1}
        initial = deepcopy(report['observations'][0]['initial'])
        initial['renderChain'] = True
        initial['profile'].update(mode='private-student-web-equivalent')
        initial['profile']['frames'].insert(0, {'childViewport': [448, 192], 'classroomIframe': False})
        observation = {'sceneId': game['id'], 'type': 'game', 'execution': 'autopilot', 'ok': True,
                       'initial': initial, 'firstResult': None, 'descriptorWitness': witness}
        report['observations'].append(observation)
        f['receipt_path'].write_text(json.dumps(report))
        return f, observation, witness

    def test_descriptor_witness_portable_roundtrip_preserves_original_observation_bytes(self):
        f, observation, _ = self.descriptor_fixture()
        bundle = self.bundle(f)
        raw = f['receipt_path'].read_bytes()
        self.assertEqual((bundle.root / bundle.manifest['inputs']['receipt']['path']).read_bytes(), raw)
        self.assertEqual(runtime.load_bundle(bundle.root, f['body'], f['notes']).manifest, bundle.manifest)
        self.assertNotIn('descriptorWitness', json.dumps(bundle.manifest['modelCaptures']))
        self.assertEqual(runtime._collector(f['receipt'])[(observation['sceneId'], 'initial')][1], 'autopilot')

    def test_descriptor_witness_rejects_wrong_get_shape_and_authored_content(self):
        f, observation, original = self.descriptor_fixture()
        for key, replacement, regex in [
            ('sceneId', 'scene-elsewhere', 'descriptor_witness_invalid'),
            ('responseSha256', 'invalid', 'descriptor_witness_invalid'),
            ('actual', {**original['actual'], 'version': True}, 'descriptor_witness_mismatch'),
            ('href', original['href'] + '&scene=scene-other', 'descriptor_request_changed'),
            ('completedBrowser', [], 'descriptor_completion_changed'),
        ]:
            with self.subTest(key=key):
                observation['descriptorWitness'] = {**original, key: replacement}
                with self.assertRaisesRegex(ValueError, regex):
                    runtime._collector(f['receipt'])
        observation['descriptorWitness'] = original
        observation['unknown'] = True
        with self.assertRaisesRegex(ValueError, 'unrecognized_collector_extension'):
            runtime._collector(f['receipt'])
        del observation['unknown']
        bad = {**original['descriptor'], 'contentSha256': 'e' * 64}
        observation['descriptorWitness'] = {**original, 'actual': bad, 'expected': bad, 'descriptor': bad}
        runtime._collector(f['receipt'])
        with self.assertRaisesRegex(ValueError, 'descriptor_authored_content_changed'):
            runtime._setup_bindings(f['receipt'], f['draft'])

    def test_a_second_real_receipt_snapshot_and_png_cannot_be_pasted_onto_first_body(self):
        first, second = self.fixture('A'), self.fixture('B')
        a, b = self.bundle(first), self.bundle(second)
        manifest = deepcopy(a.manifest)
        for folder in ('blobs', 'pngs'):
            shutil.copytree(b.root / folder, a.root / folder, dirs_exist_ok=True)
        manifest['inputs']['receipt'] = b.manifest['inputs']['receipt']
        for key in ('snapshot', 'sourceSnapshotSha256', 'captures', 'modelCaptures'):
            if key in b.manifest:
                manifest[key] = deepcopy(b.manifest[key])
        (a.root / runtime.MANIFEST).write_bytes(runtime.canonical(manifest))
        with self.assertRaises(ValueError):
            runtime.load_bundle(a.root, first['body'], first['notes'])

    def test_modified_png_and_symlinked_png_fail_when_loading(self):
        fixture = self.fixture()
        supplement = self.bundle(fixture)
        picture = supplement.root / supplement.manifest['captures'][0]['screenshot']['path']
        raw = picture.read_bytes()
        picture.write_bytes(raw[:-1] + bytes([raw[-1] ^ 1]))
        with self.assertRaises(ValueError):
            runtime.load_bundle(supplement.root, fixture['body'], fixture['notes'])
        picture.unlink()
        picture.symlink_to(fixture['png'])
        with self.assertRaises(ValueError):
            runtime.load_bundle(supplement.root, fixture['body'], fixture['notes'])

    def test_invalid_png_with_matching_declared_hash_is_rejected(self):
        fixture = self.fixture()
        fixture['png'].write_bytes(b'\x89PNG\r\n\x1a\nnot a decoded image')
        fixture['receipt']['observations'][0]['initial']['screenshot']['sha256'] = sha256(fixture['png'].read_bytes()).hexdigest()
        fixture['receipt_path'].write_text(json.dumps(fixture['receipt']))
        with self.assertRaises(ValueError):
            self.bundle(fixture)

    def test_wrong_scene_receipt_notes_and_draft_are_rejected(self):
        fixture = self.fixture()
        with self.assertRaises(ValueError):
            self.bundle(fixture, selections=[{'kind': 'speech', 'id': 'intro-1',
                'sceneId': 'scene-play', 'phases': ['initial']}])
        fixture['receipt']['ok'] = False
        fixture['receipt_path'].write_text(json.dumps(fixture['receipt']))
        with self.assertRaises(ValueError):
            self.bundle(fixture, out=self.root / 'not-ok')
        fixture['receipt']['ok'] = True
        fixture['receipt_path'].write_text(json.dumps(fixture['receipt']))
        for key in ('notes_path',):
            path = fixture[key]
            original = path.read_bytes()
            path.write_bytes(original + b' ')
            with self.assertRaises(ValueError):
                self.bundle(fixture, out=self.root / ('changed-' + key))
            path.write_bytes(original)
        draft = fixture['work'] / 'draft.json'
        draft.write_bytes(draft.read_bytes() + b' ')
        with self.assertRaises(ValueError):
            self.bundle(fixture, out=self.root / 'changed-draft')


if __name__ == '__main__':
    unittest.main()
