"""Synthetic protocol boundary tests; none of these fixtures is Native evidence."""
from copy import deepcopy
from io import BytesIO
import json
import os
from pathlib import Path
import struct
import tempfile
import unittest
from unittest.mock import patch
import wave

from PIL import Image

from courseware.tools import build, verify, verify_runtime_excerpt as excerpt
from courseware.tools import verify_runtime_supplement as legacy
from courseware.tools.prevoice_native_preview import INTERACTION_SCHEMA, source_snapshot
from courseware.tools.tests import test_verify_runtime_supplement_review as old_fixtures


def pin(path):
    raw = path.read_bytes()
    return {'path': str(path), 'sha256': excerpt.digest(raw), 'byteSize': len(raw)}


def synthetic_fixture(root, label='A', *, game_only=False):
    helper = old_fixtures.RuntimeArtifactBoundaryReviewTests()
    helper.root = root
    fixture = helper.fixture(label)
    lesson_file = fixture['source'] / 'lesson.json'
    lesson = json.loads(lesson_file.read_bytes())
    lesson['scenes'][1]['script'] = [
        {'say': '先看操作。'}, {'setState': {'demo': True, 'pause': True, 'level': 1}},
        {'highlight': '#go'}, {'say': '这里有亮线。'},
        {'setState': {'pause': False}, 'waitForDemoResult': True},
        {'say': '这是结果。'}, {'setState': {'demo': False, 'pause': False, 'level': 1}},
    ]
    if game_only:
        lesson['scenes'][1]['script'].append({'say': '轮到你向右。'})
        lesson['scenes'][1]['gameAudioVersion'] = 2
        lesson['scenes'][1]['gameAudio'] = {'goal': 'play-8'}
        page = fixture['source'] / 'pages/play.js'
        page.write_text(page.read_text() + '\nK.game({});\n')
    lesson_file.write_text(json.dumps(lesson, ensure_ascii=False))
    draft = build.prepare(fixture['source'], fixture['work'], stage_id='fixture-source', now_ms=123)
    body = deepcopy(draft['body'])
    scene = body['scenes'][1]
    source_scene = scene['id']
    stream = BytesIO()
    with wave.open(stream, 'wb') as output:
        output.setnchannels(1); output.setsampwidth(2); output.setframerate(16000)
        output.writeframes(b'\0\0' * 8000)
    recordings = []
    for ordinal, action in enumerate(scene['actions'], 1):
        if action['type'] != 'speech':
            continue
        wav = fixture['work'] / 'media' / ('tts-' + action['id'] + '-'
                                         + excerpt.digest(stream.getvalue()) + '.wav')
        wav.write_bytes(stream.getvalue())
        path = '/api/classroom-media/fixture-source/media/' + wav.name
        action['audioId'] = action['audioUrl'] = path
        recordings.append({'kind': 'speech', 'sceneId': source_scene, 'actionId': action['id'],
            'actionOrdinal': ordinal, 'actionSha256': excerpt.digest(excerpt.canonical(action)),
            'textSha256': excerpt.digest(action['text'].encode()), 'audioPath': path,
            'servedAudioPath': '/api/classroom-media/synthetic-private-fixture/audio/'
                               + pin(wav)['sha256'] + '.wav',
            'wave': pin(wav), 'pcm': excerpt.pcm_metadata(wav.read_bytes())})
    if game_only:
        from courseware.tools.game_audio import bind_recordings
        bind_recordings(body)
    fixture['body_path'].write_text(json.dumps(body, ensure_ascii=False))
    fixture['body'] = body
    fixture['draft'] = draft
    paths = {Path(r['path']) for r in source_snapshot(fixture['source'], fixture['work'])}
    paths.add(fixture['body_path'])
    paths.update(Path(r['wave']['path']) for r in recordings)
    snapshot = [pin(p) for p in sorted(paths)]
    tools = fixture['origin'] / 'tools'
    tools.mkdir()
    entries = tuple(tools / ('authored_action_excerpt' + suffix) for suffix in ('.py', '.mjs'))
    for path in entries:
        path.write_text('synthetic unittest producer placeholder; not runtime evidence')
    actions = scene['actions']
    clean = legacy._normalized(body)['scenes'][1]
    document = 'synthetic-document-' + label
    trace = []
    clips = []

    def event(action, ordinal, kind, epoch, **data):
        trace.append({'sequence': len(trace) + 1, 'sourceActionId': action['id'],
            'sourceOrdinal': ordinal, 'sourceActionSha256': excerpt.digest(excerpt.canonical(action)),
            'kind': kind, 'bindingBasis': 'matched-frozen-contiguous-order',
            'observed': {'epochMs': epoch, 'documentKey': document, **data}})
    for ordinal, action in enumerate(actions, 1):
        epoch = 1000 + (ordinal - 1) * 600
        if action['type'] == 'speech':
            recording = next(r for r in recordings if r['actionId'] == action['id'])
            event(action, ordinal, 'speech-playing', epoch, isTrusted=True, sourceDocumentKey=document)
            event(action, ordinal, 'speech-ended', epoch + 500, isTrusted=True, sourceDocumentKey=document)
            clips.append({'actionId': action['id'], 'actionSha256': recording['actionSha256'],
                'audioPath': recording['audioPath'], 'observedAudioPath': recording['servedAudioPath'],
                'pathBinding': 'stock-private-pcm-url-projection', 'sha256': recording['wave']['sha256'],
                'sourceObservation': {'src': 'http://127.0.0.1' + recording['servedAudioPath'],
                    'bytesSha256': recording['wave']['sha256'], 'bindingBasis': 'declared-http-resource'},
                'startedEpochMs': epoch, 'endedEpochMs': epoch + 500, 'durationMs': 500,
                'playbackRate': 1, 'muted': False, 'interrupted': False,
                'sourceDocumentKey': document, 'rawInterrupted': False,
                'events': [{'type': 'playing', 'epochMs': epoch, 'trusted': True},
                           {'type': 'ended', 'epochMs': epoch + 500, 'trusted': True}]})
        else:
            event(action, ordinal, 'native-message', epoch, isTrusted=True,
                  **({'target': action['target']} if action['type'] == 'widget_highlight'
                     else {'state': action['state']}))
    png = fixture['origin'] / 'capture.png'
    Image.new('RGB', (640, 360), (37, 91, 68)).save(png)
    zero = {'state': 'play', 'level': 0, 'auto': False, 'autoLoop': False,
            'paused': False, 'progress': 0, 'score': 0, 'failures': 0, 'stars': []}

    def capture(cid, phase, ordinal, start, speech=None, state=None):
        action = actions[ordinal - 1]
        recording = next((r for r in recordings if r['actionId'] == speech), None)
        sequence = next(r['sequence'] for r in trace if r['sourceActionId'] == action['id'])
        return {'captureId': cid, 'phase': phase, 'triggerActionId': action['id'],
            'triggerActionOrdinal': ordinal, 'triggerActionSha256': excerpt.digest(excerpt.canonical(action)),
            'speechActionId': speech, 'recordingSha256': recording['wave']['sha256'] if recording else None,
            'documentKey': document, 'iframeTitle': 'Interactive Scene ' + source_scene,
            'captureWindow': {'beforeEpochMs': start, 'afterEpochMs': start + 10},
            'screenshot': pin(png), 'state': deepcopy(state or zero), 'targetVisibility': None,
            'actionTraceSequence': sequence}
    highlight = capture('highlight', 'authored-highlight', 3, 2810, 'play-4',
                        {**zero, 'auto': True, 'autoLoop': True, 'paused': True})
    initial = {**highlight['state'], 'timeOriginMs': 500}
    highlight['targetVisibility'] = {
        'schemaVersion': 'mira.courseware.teaching-target-visibility.v1', 'sceneId': source_scene,
        'actionId': 'play-3', 'actionOrdinal': 3, 'actionSha256': highlight['triggerActionSha256'],
        'target': '#go', 'phase': 'initial', 'mode': 'private-source-action-geometry-only',
        'formalVoicedG6': False, 'actualStudentAcceptance': False, 'semanticReview': 'manual',
        'status': 'observed', 'passed': True, 'reason': None,
        'witness': {'iframeTitle': highlight['iframeTitle'], 'before': initial, 'after': initial,
            'targetCount': 1, 'highlightPresent': True,
            'geometry': {k: {'left': 4, 'top': 4, 'width': 50, 'height': 40} for k in ('bounds', 'visible')}}}
    player_start = max(row['observed']['epochMs'] for row in trace) + 30
    captures = [highlight,
        capture('result', 'teacher-first-result', 5, 4010, 'play-6',
                {**zero, 'auto': True, 'autoLoop': True, 'state': 'between', 'progress': 1}),
        capture('handoff', 'original-handoff', 7, 4610),
        capture('initial', 'player-initial', 7, player_start),
        capture('player', 'player-result', 7, player_start + 180,
                state={**zero, 'progress': 1, 'score': 100})]
    plan = {'schemaVersion': INTERACTION_SCHEMA, 'scenes': [{'sceneId': source_scene,
        'steps': [{'input': 'right', 'holdMs': 90, 'settleMs': 330}],
        'captures': [{'afterStep': 0, 'phase': 'player-initial'}, {'afterStep': 1, 'phase': 'player-result'}]}]}
    interaction = {'plan': plan, 'planSha256': excerpt.digest(excerpt.canonical(plan)), 'trustedInputs': [{
        'stepIndex': 1, 'label': '向右', 'point': {'x': 30, 'y': 30}, 'holdMs': 90, 'settleMs': 330,
        'documentKey': document, 'before': {**zero, 'epochMs': player_start + 20},
        'down': {'type': 'pointerdown', 'trusted': True, 'pointerType': 'touch', 'ms': 10},
        'up': {'type': 'pointerup', 'trusted': True, 'pointerType': 'touch', 'ms': 100},
        'after': {**zero, 'epochMs': player_start + 170, 'progress': 1, 'score': 100}}]}
    fingerprint = {'buildId': 'synthetic-build', 'htmlSha256': 'b' * 64, 'healthSha256': 'c' * 64}
    report = {'schemaVersion': excerpt.PRODUCER_SCHEMA, 'mode': excerpt.MODE, 'ok': True,
        'formalVoicedG6': False, 'actualStudentAcceptance': False, 'realDatabaseWrites': 0,
        'sourceUnchanged': True, 'sourceBinding': {'source': str(fixture['source']),
            'work': str(fixture['work']), 'draft': pin(fixture['work'] / 'draft.json'),
            'body': pin(fixture['body_path']), 'lines': pin(fixture['work'] / 'lines.json'),
            'notes': pin(fixture['notes_path']), 'files': snapshot,
            'snapshotSha256': excerpt.digest(excerpt.canonical(snapshot)),
            'normalizedAuthoredBodySha256': excerpt.digest(excerpt.canonical(legacy._normalized(body)))},
        'producer': {'tools': [pin(p) for p in entries]},
        'runtime': {'fingerprintBefore': fingerprint, 'fingerprintAfter': fingerprint,
                    'assets': [], 'unchanged': True},
        'fixture': {'classroomId': 'synthetic-private-fixture', 'sha256': 'd' * 64,
            'servedClassroomSha256': 'e' * 64, 'scenes': [{'sceneId': source_scene,
            'servedContentSha256': 'f' * 64, 'servedActionsSha256': '1' * 64, 'servedHtmlSha256': '2' * 64}]},
        'originalRecordings': recordings, 'excerpts': [{'sceneId': source_scene,
            'authoredSceneSha256': excerpt.digest(excerpt.canonical(clean)),
            'authoredContentSha256': excerpt.digest(excerpt.canonical(clean['content'])),
            'fullActionsSha256': excerpt.digest(excerpt.canonical(actions)),
            'range': {'fromOrdinal': 1, 'throughOrdinal': len(actions), 'throughActionId': actions[-1]['id'],
                      'actionsSha256': excerpt.digest(excerpt.canonical(actions))},
            'originalActions': [{'ordinal': i, 'id': a['id'], 'type': a['type'],
                                'sha256': excerpt.digest(excerpt.canonical(a))} for i, a in enumerate(actions, 1)],
            'actionTrace': trace, 'playback': {'passed': True,
                'expectedAudioActionIds': [r['actionId'] for r in recordings], 'clips': clips, 'errors': []},
            'captures': captures, 'continuity': {'sameDocument': True, 'documentKeys': [document],
                'invalidations': [], 'unexpectedActions': []}, 'interaction': interaction, 'ok': True, 'errors': []}],
        'paid': {k: 0 for k in ('paidRequestsSent', 'paidAttemptsBlocked', 'audioRequestsBlocked',
                              'unexpectedRequestsBlocked')} | {'attempts': []}, 'errors': []}
    fixture.update(report=report, entries=entries, png=png, source_scene=source_scene,
                   receipt_path=fixture['origin'] / 'receipt-excerpt.json')
    fixture['receipt_path'].write_text(json.dumps(report, ensure_ascii=False))
    return fixture


class RuntimeExcerptTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(dir=os.environ['MIRA_TASK_TMPDIR'])
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name).resolve()
        self.f = synthetic_fixture(self.root)

    def bundle(self, **changes):
        self.f['receipt_path'].write_text(json.dumps(self.f['report'], ensure_ascii=False))
        args = dict(body_path=self.f['body_path'], draft_path=self.f['work'] / 'draft.json',
            notes_path=self.f['notes_path'], source=self.f['source'], receipt=self.f['receipt_path'],
            selections=[{'kind': 'speech', 'id': 'play-4', 'sceneId': 'scene-play', 'captureIds': ['highlight']}],
            out=self.root / 'bundle') | changes
        with patch.object(excerpt, 'PRODUCER_ENTRYPOINTS', self.f['entries']):
            return excerpt.build_bundle(**args)

    def test_original_audio_highlight_and_bound_standard_are_separate_from_v1(self):
        bundle = self.bundle()
        self.assertEqual(bundle.manifest['schemaVersion'], excerpt.SCHEMA)
        capture = bundle.manifest['modelCaptures']['highlight']
        self.assertTrue(capture['withinAudioPlayback'])
        self.assertTrue(capture['originalAudio']['playingAndEndedObserved'])
        self.assertEqual(capture['physicalPresentation'], 'not-measured')
        self.assertEqual(bundle.manifest['standardContext']['excerptSha256'], excerpt.POLICY_EXCERPT_SHA256)

    def test_real_handoff_and_projected_input_can_be_selected_without_student_claim(self):
        bundle = self.bundle(selections=[{'kind': 'speech', 'id': 'play-6', 'sceneId': 'scene-play',
            'captureIds': ['result', 'handoff', 'initial', 'player']}])
        self.assertEqual(bundle.manifest['modelCaptures']['player']['execution'], 'trusted-operator')
        self.assertEqual(bundle.manifest['modelCaptures']['player']['trustedInputs'][0]['input'], 'right')

    def test_mismatched_action_pcm_audio_order_or_current_document_is_rejected(self):
        cases = [lambda r: r['originalRecordings'][0].update(actionSha256='0' * 64),
                 lambda r: r['originalRecordings'][0]['pcm'].update(frames=10),
                 lambda r: r['excerpts'][0]['playback']['clips'][0].update(muted=True),
                 lambda r: r['excerpts'][0]['playback']['clips'][0].update(interrupted=True),
                 lambda r: r['excerpts'][0]['actionTrace'][0]['observed'].update(isTrusted=False),
                 lambda r: r['excerpts'][0]['continuity'].update(documentKeys=['other-document']),
                 lambda r: r['excerpts'][0]['actionTrace'].reverse()]
        original = deepcopy(self.f['report'])
        for index, change in enumerate(cases):
            with self.subTest(index=index):
                self.f['report'] = deepcopy(original); change(self.f['report'])
                with self.assertRaises(ValueError): self.bundle(out=self.root / ('bad-' + str(index)))

    def test_hl_label_or_passed_boolean_cannot_replace_real_phase_geometry(self):
        value = self.f['report']['excerpts'][0]['captures'][0]['targetVisibility']
        value['witness']['highlightPresent'] = False
        with self.assertRaisesRegex(ValueError, 'highlight_not_observed'): self.bundle()
        value['witness']['highlightPresent'] = True
        value['witness']['before']['auto'] = False
        with self.assertRaisesRegex(ValueError, 'highlight_phase_unobserved'): self.bundle()

    def test_natural_highlight_off_remains_a_pending_observed_fact(self):
        capture = self.f['report']['excerpts'][0]['captures'][0]
        value = capture['targetVisibility']
        value.update(status='pending', passed=False, reason='authored_highlight_not_observed')
        value['witness']['highlightPresent'] = False
        bundle = self.bundle()
        summary = bundle.manifest['modelCaptures']['highlight']
        self.assertFalse(summary['highlight']['highlightPresent'])
        self.assertEqual(summary['highlight']['status'], 'pending')
        self.assertTrue(summary['withinAudioPlayback'])

    def test_wrong_scene_or_quiz_selection_is_rejected(self):
        with self.assertRaisesRegex(ValueError, 'capture_scene_mismatch'):
            self.bundle(selections=[{'kind': 'speech', 'id': 'intro-1', 'sceneId': 'scene-intro',
                                     'captureIds': ['highlight']}])
        with self.assertRaisesRegex(ValueError, 'selection_invalid'):
            self.bundle(selections=[{'kind': 'question_solve', 'id': 'q1', 'sceneId': 'scene-quiz',
                                     'captureIds': ['highlight']}])

    def test_fake_png_and_leaf_or_ancestor_links_are_rejected(self):
        self.f['png'].write_bytes(b'not png')
        self.f['report']['excerpts'][0]['captures'][0]['screenshot'] = pin(self.f['png'])
        with self.assertRaisesRegex(ValueError, 'png_invalid'): self.bundle()
        linked = self.root / 'source-link'; linked.symlink_to(self.f['source'], target_is_directory=True)
        with self.assertRaises(ValueError): self.bundle(source=linked, out=self.root / 'link-out')

    def test_output_cannot_mutate_frozen_source_or_work(self):
        for out in (self.f['source'] / 'bad-output', self.f['work'] / 'bad-output'):
            with self.subTest(path=out), self.assertRaisesRegex(ValueError, 'output_inside'):
                self.bundle(out=out)

    def test_static_silent_receipt_cannot_be_promoted_by_renaming_a_phase(self):
        self.f['report']['schemaVersion'] = legacy.IMAGE_SCHEMA
        with self.assertRaisesRegex(ValueError, 'producer_schema_invalid'): self.bundle()

    def test_source_and_original_pcm_bytes_stay_immutable(self):
        wav = Path(self.f['report']['originalRecordings'][0]['wave']['path'])
        wav.write_bytes(wav.read_bytes()[:-2] + b'\x01\x02')
        with self.assertRaisesRegex(ValueError, 'file_binding_changed'): self.bundle()

    def test_other_genuine_body_and_receipt_are_not_interchangeable(self):
        other = synthetic_fixture(self.root, 'B')
        with patch.object(excerpt, 'PRODUCER_ENTRYPOINTS', other['entries']), self.assertRaises(ValueError):
            excerpt.build_bundle(body_path=self.f['body_path'], draft_path=other['work'] / 'draft.json',
                notes_path=other['notes_path'], source=other['source'], receipt=other['receipt_path'],
                selections=[{'kind': 'speech', 'id': 'play-4', 'sceneId': 'scene-play',
                             'captureIds': ['highlight']}], out=self.root / 'mixed')

    def test_formal_audio_projection_is_exact_pcm_hash_not_arbitrary_url_rewriting(self):
        recording = self.f['report']['originalRecordings'][0]
        recording['servedAudioPath'] = recording['servedAudioPath'].replace(
            recording['wave']['sha256'], '0' * 64)
        with self.assertRaisesRegex(ValueError, 'recording_projection_changed'): self.bundle()

    def test_explicit_voiced_sibling_body_is_frozen_without_moving_original_draft(self):
        sibling = self.f['origin'] / 'voiced-sibling'
        sibling.mkdir()
        body = sibling / 'body.json'
        body.write_bytes(self.f['body_path'].read_bytes())
        binding = self.f['report']['sourceBinding']
        binding['body'] = pin(body)
        binding['files'] = sorted(binding['files'] + [pin(body)], key=lambda r: r['path'])
        binding['snapshotSha256'] = excerpt.digest(excerpt.canonical(binding['files']))
        self.bundle(body_path=body)

    def test_unique_native_startup_zero_seek_does_not_erase_the_raw_events(self):
        clip = self.f['report']['excerpts'][0]['playback']['clips'][0]
        clip['events'] = [
            {'type': 'seeking', 'ms': 0, 'time': 0, 'trusted': True},
            {'type': 'seeked', 'ms': 10, 'time': 0, 'trusted': True},
            {'type': 'playing', 'ms': 20, 'time': 0, 'trusted': True},
            {'type': 'ended', 'ms': 520, 'time': .5, 'trusted': True}]
        bundle = self.bundle()
        stored = json.loads(legacy._read_ref(bundle.root, bundle.manifest['inputs']['receipt']))
        self.assertEqual(stored['excerpts'][0]['playback']['clips'][0]['events'], clip['events'])
        clip['events'][0]['time'] = .7
        with self.assertRaisesRegex(ValueError, 'unexpected_audio_seek'):
            self.bundle(out=self.root / 'seek-invalid')

    def test_opaque_data_source_must_decode_to_the_declared_original_pcm(self):
        import base64
        clip = self.f['report']['excerpts'][0]['playback']['clips'][0]
        wav = Path(self.f['report']['originalRecordings'][0]['wave']['path']).read_bytes()
        clip['sourceObservation'] = {'src': 'data:audio/wav;base64,' + base64.b64encode(wav).decode(),
            'bytesSha256': clip['sha256'], 'bindingBasis': 'embedded-bytes-in-served-document'}
        self.bundle()
        clip['sourceObservation']['src'] = 'data:audio/wav;base64,' + base64.b64encode(b'wrong').decode()
        with self.assertRaisesRegex(ValueError, 'audio_embedded_bytes_changed'):
            self.bundle(out=self.root / 'opaque-invalid')

    def test_gateway_blob_bytes_can_be_bound_to_the_original_served_document(self):
        clip = self.f['report']['excerpts'][0]['playback']['clips'][0]
        clip['sourceObservation'] = {'src': 'blob:null/synthetic',
            'bytesSha256': clip['sha256'], 'bindingBasis': 'embedded-bytes-in-served-document'}
        self.bundle()
        clip['sourceObservation']['bytesSha256'] = '0' * 64
        with self.assertRaisesRegex(ValueError, 'audio_source_unobserved'):
            self.bundle(out=self.root / 'blob-invalid')

    def test_shared_pcm_reader_preserves_streaming_bytes_and_rejects_truncation(self):
        stream = BytesIO()
        with wave.open(stream, 'wb') as output:
            output.setnchannels(1); output.setsampwidth(2); output.setframerate(24000)
            output.writeframes(b'\0\0' * 12000)
        ordinary = stream.getvalue()
        registered = bytearray(ordinary)
        struct.pack_into('<I', registered, 4, 0x7fffffbf)
        struct.pack_into('<I', registered, 40, 0x7fffff9b)
        original = bytes(registered)
        self.assertEqual(excerpt.pcm_metadata(original), {
            'channels': 1, 'sampleWidth': 2, 'sampleRate': 24000, 'frames': 12000,
            'durationMs': 500})
        self.assertEqual(bytes(registered), original)
        for invalid in (ordinary[:-2], original[:-1], original[:40] + b'\x00\xff\xff\x7f' + original[44:]):
            with self.subTest(size=len(invalid)), self.assertRaisesRegex(ValueError, 'wave_invalid'):
                excerpt.pcm_metadata(invalid)

    def test_same_scene_game_only_goal_must_naturally_end_before_operator_input(self):
        self.f = synthetic_fixture(self.root, 'game-only', game_only=True)
        bundle = self.bundle(selections=[{'kind': 'speech', 'id': 'play-6',
            'sceneId': 'scene-play', 'captureIds': ['handoff', 'initial', 'player']}])
        summary = bundle.manifest['modelCaptures']['player']
        self.assertEqual([(row['actionId'], row['playbackRole']) for row in summary['completedGameAudio']],
                         [('play-8', 'game-recording-only')])
        clip = self.f['report']['excerpts'][0]['playback']['clips'][-1]
        self.f['report']['excerpts'][0]['interaction']['trustedInputs'][0]['before']['epochMs'] = clip['endedEpochMs'] - 50
        with self.assertRaisesRegex(ValueError, 'interaction_state_or_clock_invalid'):
            self.bundle(out=self.root / 'input-before-original-goal-ended')

    def test_playing_and_ended_bind_the_actual_nonempty_source_document(self):
        original = deepcopy(self.f['report'])
        self.f['report']['excerpts'][0]['playback']['clips'][0]['sourceDocumentKey'] = 'native-parent-document'
        for row in self.f['report']['excerpts'][0]['actionTrace'][:2]:
            row['observed']['sourceDocumentKey'] = 'native-parent-document'
        self.bundle(out=self.root / 'audio-parent-document')
        changes = [lambda r: r['excerpts'][0]['playback']['clips'][0].update(sourceDocumentKey=''),
                   lambda r: r['excerpts'][0]['actionTrace'][0]['observed'].update(sourceDocumentKey='other'),
                   lambda r: r['excerpts'][0]['actionTrace'][1]['observed'].update(sourceDocumentKey='other')]
        for index, change in enumerate(changes):
            self.f['report'] = deepcopy(original); change(self.f['report'])
            with self.subTest(index=index), self.assertRaisesRegex(ValueError, 'audio_source_document_changed'):
                self.bundle(out=self.root / ('audio-document-' + str(index)))

    def test_portable_recomputes_cross_document_clock_order_and_rejects_ambiguous_or_early_actions(self):
        receipt = self.f['report']['excerpts'][0]
        trace = receipt['actionTrace']
        clip = receipt['playback']['clips'][0]
        ended = trace[1]['observed']['epochMs']
        boundary = trace[2]['observed']
        boundary['epochMs'] = ended - 2
        clip['sourceDocumentKey'] = 'native-clock'
        for row in trace[:2]:
            row['observed']['sourceDocumentKey'] = 'native-clock'
        sequences = {}
        for row in trace:
            observed = row['observed']
            key = observed.get('sourceDocumentKey', observed['documentKey'])
            origin, offset = (500, 0) if key == 'native-clock' else (600, 5)
            ms = observed['epochMs'] - origin
            sequences[key] = sequences.get(key, 0) + 1
            observed['orderDocumentKey'] = key
            observed['orderClock'] = {'originMs': origin, 'monotonicMs': ms,
                'wallMs': observed['epochMs'] + offset, 'sequence': sequences[key],
                'anchor': [{'wallMs': origin + offset + n, 'beforeMs': n - 0.05, 'afterMs': n + 0.05}
                           for n in (1, 2)]}
        for clip in receipt['playback']['clips']:
            origin = 500 if clip['sourceDocumentKey'] == 'native-clock' else 600
            for event in clip['events']:
                event['ms'] = event['epochMs'] - origin
        self.bundle(out=self.root / 'calibrated')
        original = deepcopy(boundary)
        for delta in (-3, -5):
            boundary.update(deepcopy(original))
            boundary['epochMs'] += delta
            boundary['orderClock']['monotonicMs'] += delta
            boundary['orderClock']['wallMs'] += delta
            with self.subTest(delta=delta), self.assertRaisesRegex(ValueError, 'cross_document_order_unresolved'):
                self.bundle(out=self.root / ('rejected-' + str(delta)))
        boundary.update(deepcopy(original))
        boundary['orderClock']['wallMs'] += 5
        with self.assertRaisesRegex(ValueError, 'wall_clock_changed'):
            self.bundle(out=self.root / 'wall-clock-jump')
        boundary.update(deepcopy(original))
        next_child = trace[3]['observed']['orderClock']
        for tick in next_child['anchor']:
            tick['beforeMs'] -= 0.01
        with self.assertRaisesRegex(ValueError, 'document_order_changed'):
            self.bundle(out=self.root / 'document-clock-anchor-replaced')
        for row in trace:
            clock = row['observed']['orderClock']
            del clock['anchor']
            del clock['wallMs']
        child = boundary['documentKey']
        samples = [{'id': n, 'childKey': child, 'parentKey': 'native-clock',
                    'childSentMs': n, 'childReceivedMs': n + 0.2,
                    'parentReceivedMs': n + 105.1, 'parentSentMs': n + 105.1} for n in range(1, 13)]
        receipt['frameClock'] = {'basis': 'native-frame-monotonic-roundtrip-v1',
            'parentKey': 'native-clock', 'childKey': child, 'samples': samples}
        self.bundle(out=self.root / 'native-frame-clock')
        boundary['epochMs'] -= 3
        boundary['orderClock']['monotonicMs'] -= 3
        with self.assertRaisesRegex(ValueError, 'cross_document_order_unresolved'):
            self.bundle(out=self.root / 'ambiguous-native-frame-clock')
        receipt['frameClock']['channelId'] = 'test-observer-channel'
        end = trace[1]['observed']
        end['clipId'] = 'recorded-native-clip'
        end['nativeEndMarker'] = {'channelId': 'test-observer-channel', 'clipId': end['clipId'],
                                  'nativeDocumentKey': 'native-clock', 'nativeSequence': end['orderClock']['sequence'],
                                  'nativeMonotonicMs': end['orderClock']['monotonicMs']}
        for row in trace[2:]:
            if row['observed']['orderDocumentKey'] == child:
                row['observed']['orderClock']['sequence'] += 1
        received = {**end['nativeEndMarker'], 'childDocumentKey': child,
                    'childSequence': boundary['orderClock']['sequence'] - 1,
                    'childMonotonicMs': boundary['orderClock']['monotonicMs']}
        boundary.update(priorNativeEndMarker=received, messageIsTrusted=True, sourceIsParent=True)
        self.bundle(out=self.root / 'causal-native-frame-clock')
        for index, wrong in enumerate([
            {'channelId': 'old-channel'}, {'clipId': 'another-clip'}, {'nativeDocumentKey': 'old-parent'},
            {'childDocumentKey': 'old-child'}, {'childSequence': boundary['orderClock']['sequence'] + 1},
            {'childMonotonicMs': boundary['orderClock']['monotonicMs'] + 1},
            {'childMonotonicMs': boundary['orderClock']['monotonicMs'] - 2},
        ]):
            boundary['priorNativeEndMarker'] = {**received, **wrong}
            with self.subTest(wrong=wrong), self.assertRaisesRegex(ValueError, 'cross_document_order_unresolved'):
                self.bundle(out=self.root / ('bad-causal-marker-' + str(index)))
        boundary['priorNativeEndMarker'] = received
        boundary['messageIsTrusted'] = False
        with self.assertRaisesRegex(ValueError, 'cross_document_order_unresolved'):
            self.bundle(out=self.root / 'untrusted-causal-command')
        boundary['messageIsTrusted'] = True
        boundary['epochMs'] -= 2
        boundary['orderClock']['monotonicMs'] -= 2
        received['childMonotonicMs'] -= 2
        with self.assertRaisesRegex(ValueError, 'cross_document_order_unresolved'):
            self.bundle(out=self.root / 'causal-claim-contradicts-physical-clock')
        samples[2]['parentKey'] = 'different-native-clock'
        with self.assertRaisesRegex(ValueError, 'frame_clock_changed'):
            self.bundle(out=self.root / 'crossed-native-frame-clock')

    def test_repinning_another_valid_pcm_cannot_redefine_original_filename_hash(self):
        report = self.f['report']
        wave_pin = report['originalRecordings'][0]['wave']
        path = Path(wave_pin['path'])
        path.write_bytes(path.read_bytes()[:-2] + b'\x01\x00')
        for row in report['originalRecordings']:
            old_sha = row['wave']['sha256']
            row['wave']['sha256'] = pin(Path(row['wave']['path']))['sha256']
            row['servedAudioPath'] = row['servedAudioPath'].replace(old_sha, row['wave']['sha256'])
        for row in report['sourceBinding']['files']:
            if row['path'] == str(path):
                row.update(pin(path))
        report['sourceBinding']['snapshotSha256'] = excerpt.digest(
            excerpt.canonical(report['sourceBinding']['files']))
        with self.assertRaisesRegex(ValueError, 'original_pcm_filename_changed'):
            self.bundle()


if __name__ == '__main__':
    unittest.main()


class ResultVisualAndStepPictureTests(unittest.TestCase):
    def test_late_visual_replay_refuses_an_early_result_an_overlapping_card_or_an_old_hint(self):
        state = {'documentKey': 'doc', 'epochMs': 35, 'state': 'between', 'level': 0, 'score': 10,
                 'failures': 2, 'progress': 1, 'auto': False, 'autoLoop': False, 'paused': False, 'stars': [2]}
        step = {'before': {**state, 'state': 'play', 'progress': 0}, 'after': {**state, 'epochMs': 30}}
        capture = {'state': state, 'captureWindow': {'beforeEpochMs': 34, 'afterEpochMs': 42},
                   'lateVisual': {'phase': 'level-complete', 'step': 1,
                       'before': {'state': state, 'nextCard': True},
                       'after': {'state': {**state, 'epochMs': 40}, 'nextCard': True},
                       'card': {'left': 200, 'top': 175, 'width': 60, 'height': 70},
                       'checks': [{'pixelRegion': {'left': 201, 'top': 150, 'width': 12, 'height': 14}}]}}
        recipe = {'captures': [{'phase': 'level-complete', 'afterStep': 1}]}
        excerpt._late_visual_interaction(capture, recipe, [step], 'doc')
        early = deepcopy(capture)
        early['lateVisual']['before']['nextCard'] = False
        with self.assertRaisesRegex(ValueError, 'next_card_unobserved'):
            excerpt._late_visual_interaction(early, recipe, [step], 'doc')
        covered = deepcopy(capture)
        covered['lateVisual']['checks'][0]['pixelRegion']['top'] = 193
        with self.assertRaisesRegex(ValueError, 'next_card_obscures_roi'):
            excerpt._late_visual_interaction(covered, recipe, [step], 'doc')
        with self.assertRaisesRegex(ValueError, 'input_or_world_changed'):
            excerpt._late_visual_interaction(capture, recipe, [step], 'other-document')

        error = {**state, 'state': 'play', 'stars': []}
        hint = {'kind': 'no', 'text': 'Look again', 'levelMisses': 2, 'elapsed': .3, 'duration': 1.5}
        hint_capture = {**capture, 'state': error, 'lateVisual': {
            'phase': 'after-two-errors', 'step': 1,
            'before': {'state': error, 'hint': hint},
            'after': {'state': {**error, 'epochMs': 40}, 'hint': {**hint, 'elapsed': .4}},
        }}
        recipe = {'captures': [{'phase': 'after-two-errors', 'afterStep': 1}]}
        retry = {'before': {**error, 'failures': 1}, 'after': {**error, 'epochMs': 30}}
        excerpt._late_visual_interaction(hint_capture, recipe, [retry], 'doc')
        with self.assertRaisesRegex(ValueError, 'second_hint_unobserved'):
            excerpt._late_visual_interaction(hint_capture, recipe, [{**retry, 'before': error}], 'doc')
        hint_capture['lateVisual']['after']['hint']['elapsed'] = 1.45
        with self.assertRaisesRegex(ValueError, 'second_hint_unobserved'):
            excerpt._late_visual_interaction(hint_capture, recipe, [retry], 'doc')

    def test_result_roi_replays_exact_glyph_pixels_and_rejects_larger_neighbor(self):
        from PIL import ImageDraw

        def png(size, glyph, neighbor=None):
            picture = Image.new('RGB', size, 'white')
            draw = ImageDraw.Draw(picture)
            draw.rectangle(glyph, fill=(72, 70, 60))
            if neighbor is not None:
                draw.rectangle(neighbor, fill=(72, 70, 60))
            buffer = BytesIO()
            picture.save(buffer, format='PNG')
            return buffer.getvalue()

        baseline = png((20, 20), (1, 1, 6, 15))
        readable = png((640, 360), (101, 201, 106, 215))
        too_small = png((640, 360), (101, 201, 102, 204), (120, 207, 165, 241))
        declaration = {'baseline': {'path': 'baseline.png'}, 'colorCore': {'rgb': [72, 70, 60], 'tolerance': 24},
                       'minimum': {'width': 5, 'height': 11, 'area': 20}}
        result = {'baselineSha256': excerpt.digest(baseline),
                  'pixelRegion': {'left': 100, 'top': 200, 'width': 12, 'height': 20},
                  'feature': {'width': 6, 'height': 15, 'area': 90},
                  'baselineFeature': {'width': 6, 'height': 15, 'area': 90}}
        capture = {'resultVisual': {'checks': [result]}, 'resultVisualDeclarations': [declaration]}
        report = {'sourceBinding': {'source': '/frozen/source'}}
        inputs = {'/frozen/source/baseline.png': baseline}

        def replay(raw):
            capture['screenshot'] = {'sha256': excerpt.digest(raw), 'byteSize': len(raw), 'path': '/original.png'}
            excerpt._replay_teacher_result_pixels(capture, raw, report, inputs)

        replay(readable)
        with self.assertRaisesRegex(ValueError, 'teacher_result_visual_pixels_changed'):
            replay(too_small)
        result['pixelRegion']['left'] = 120
        with self.assertRaisesRegex(ValueError, 'teacher_result_visual_pixels_changed'):
            replay(too_small)

    def test_requested_level_entry_cannot_borrow_another_level_or_progress(self):
        entries = [{'level': 0, 'cueId': 'one'}, {'level': 1, 'cueId': 'two'}]
        source = {'entryCaptures': entries}
        first = {'level': 0, 'source': {'cueId': 'one'}, 'pictureCaptureId': 'one-image'}
        second = {'level': 1, 'source': {'cueId': 'two'}, 'pictureCaptureId': 'two-image'}
        receipt = {'levelPlayback': {'source': source, 'entry': first},
                   'interaction': {'trustedInputs': [{'advance': {'entry': second}}]}}
        self.assertEqual(excerpt._level_step_links(receipt), {'one-image': first, 'two-image': second})
        self.assertTrue(excerpt._matches_level_cue_role(source, 1, 'entry', 0, 'two'))
        self.assertFalse(excerpt._matches_level_cue_role(source, 1, 'entry', 0, 'one'))
        second['source']['cueId'] = 'one'
        with self.assertRaisesRegex(ValueError, 'level_entry_pictures_changed'):
            excerpt._level_step_links(receipt)
        del second['pictureCaptureId']
        with self.assertRaisesRegex(ValueError, 'level_entry_pictures_changed'):
            excerpt._level_step_links(receipt)

    def test_level_step_portable_rejects_other_sound_document_or_after_end(self):
        snapshot = {'sceneId': 'scene-live', 'documentKey': 'one-world', 'timeOriginMs': 1000,
                    'level': 0, 'roundIndex': 2, 'progress': 2, 'state': 'play', 'auto': False,
                    'autoLoop': False, 'paused': False, 'documentVisible': True}
        cue = {'source': {'cueId': 'go-exit', 'actionId': 'speech-18'}, 'role': 'step', 'level': 0,
               'signal': {'epochMs': 1100, 'documentKey': 'one-world', 'timeOriginMs': 1000, 'state': snapshot},
               'playing': {'epochMs': 1090, 'event': {'rate': 1, 'muted': False}}, 'ended': {'epochMs': 1410},
               'sourceObservation': {'bindingBasis': 'local-response'}}
        recording = {'actionId': 'speech-18', 'actionSha256': 'a' * 64, 'wave': {'sha256': 'b' * 64}}
        picture = {'speechActionId': 'speech-18', 'recordingSha256': 'b' * 64,
                   'captureWindow': {'beforeEpochMs': 1130, 'afterEpochMs': 1132},
                   'levelStep': {'cueId': 'go-exit', 'level': 0, 'progress': 2, 'signalEpochMs': 1100,
                                 'documentKey': 'one-world', 'timeOriginMs': 1000,
                                 'before': {**snapshot, 'epochMs': 1130}, 'after': {**snapshot, 'epochMs': 1132},
                                 'profile': {'passed': True, 'outerViewport': [640, 360], 'frames':
                                             [{}, {'childViewport': [640, 300], 'classroomIframe': True}]}}}
        result = excerpt._level_step_picture(picture, cue, recording, 'one-world')
        self.assertEqual(result['startedEpochMs'], 1090)
        for patch_ in [
            {'speechActionId': 'different'},
            {'captureWindow': {'beforeEpochMs': 1409, 'afterEpochMs': 1411}},
            {'levelStep': {**picture['levelStep'], 'documentKey': 'previous-world'}},
        ]:
            with self.assertRaisesRegex(ValueError, 'level_step_picture_scope_changed'):
                excerpt._level_step_picture({**picture, **patch_}, cue, recording, 'one-world')
