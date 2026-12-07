import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { installPrivatePreviewProgress, observeDirectoryCourse, observePlayback, observePreviewClassroom, readPreviewBinding,
  validateDirectoryLaunch, bindPublishedOriginalAudio, publishedAudioFailureDiagnostic,
  validatePublishedAudioBinding } from '../student_playback.mjs';

const contentKey = 'a'.repeat(64);
const directoryQuery = 'editionId=pep-chinese-g1&revisionId=review-1&unitId=unit-1';
const contentsUrl = 'http://localhost:3000/api/learning/textbooks/pep-chinese-g1/contents?alignmentRevisionId=review-1';
const coursePath = '/learning/textbooks/courses/' + contentKey;

test('published original narration binds the clip actually played, not the first prefetched WAV', () => {
  function wave(value) {
    const raw = Buffer.alloc(44 + 16000, value);
    raw.write('RIFF', 0); raw.writeUInt32LE(raw.length - 8, 4); raw.write('WAVEfmt ', 8);
    raw.writeUInt32LE(16, 16); raw.writeUInt16LE(1, 20); raw.writeUInt16LE(1, 22);
    raw.writeUInt32LE(8000, 24); raw.writeUInt32LE(16000, 28); raw.writeUInt16LE(2, 32);
    raw.writeUInt16LE(16, 34); raw.write('data', 36); raw.writeUInt32LE(16000, 40);
    return raw;
  }
  const classroomId = 'tbpub_' + contentKey.slice(0, 24);
  const bodies = [wave(1), wave(2)];
  const actions = bodies.map((bytes, i) => {
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    return { sceneId: 'scene-' + i, actionId: 'speech-' + i,
      path: '/api/classroom-media/' + classroomId + '/audio/' + sha256 + '.wav', sha256, byteSize: bytes.length };
  });
  const bindings = validatePublishedAudioBinding({ schemaVersion: 'mira.courseware.published-original-audio.v1',
    contentKey, classroomId, releaseSha256: 'b'.repeat(64), actions }, contentKey, classroomId);
  const documentKey = 'current-doc';
  const playing = { type: 'playing', trusted: true, sameSrc: true, sceneId: 'scene-1',
    duration: 1, rate: 1, muted: false, ms: 10, time: 0, documentKey };
  const ended = { ...playing, type: 'ended', time: 1, ms: 1010, ended: true };
  const clip = { clipId: 'actual-clip', documentKey, source: actions[1].path, initialTime: 0, events: [playing, ended] };
  const responses = new Map([[actions[0].path, bodies[0]]]);
  const validate = (candidate = clip) => bindPublishedOriginalAudio({ documentKey, clips: [candidate] }, bindings, responses);
  assert.equal(validate(), null);
  responses.set(actions[1].path, bodies[0]);
  assert.equal(validate(), null);
  responses.set(actions[1].path, bodies[1]);
  assert.equal(validate()?.audioSha256, actions[1].sha256);
  assert.equal(validate()?.actionId, 'speech-1');
  for (const events of [[playing], [playing, { ...ended, time: .4 }], [playing, { ...ended, ms: 200 }],
    [playing, { ...ended, type: 'seeking', ms: 500 }, ended], [playing, { ...ended, trusted: false }],
    [playing, { ...ended, sameSrc: false }], [playing, { ...ended, documentKey: 'other' }],
    [playing, { ...ended, sceneId: 'scene-0' }], [playing, { ...ended, rate: 1.5 }],
    [playing, { ...ended, duration: 1.2, time: 1.2, ms: 1210 }]]) {
    assert.equal(validate({ ...clip, events }), null);
  }
  const credential = 'never-record-private-grant';
  const unknown = { ...clip, source: null, sourceKind: 'runtime-audio',
    events: [{ ...playing, sceneId: credential, documentKey: credential, rawSrc: credential }] };
  const incomplete = { ...clip, sourceKind: 'mapped-blob', events: [playing] };
  const notFetched = { ...clip, sourceKind: 'classroom-http' };
  const report = publishedAudioFailureDiagnostic({ documentKey, requestedDocument: true, audioPlayCalls: 3,
    clips: [unknown, incomplete, notFetched] }, bindings, new Map([
    [actions[0].path, bodies[0]], [credential, bodies[1]],
  ]), { runtimeAudio: 1, privateRequest: credential });
  assert.deepEqual(report.reasons, { 'source-unmapped': 1, 'no-trusted-ended': 1, 'matching-resource-missing': 1 });
  assert.equal(report.clips[0].events[0].sceneId, null);
  assert.equal(report.clips[1].actionId, 'speech-1');
  assert.equal(report.resources.length, 1);
  assert.equal(report.networkCounts.runtimeAudio, 1);
  assert.ok(!JSON.stringify(report).includes(credential));
  const absent = publishedAudioFailureDiagnostic(null, bindings, new Map());
  assert.equal(absent.observerPresent, false);
  assert.equal(absent.clipCount, 0);
});

test('provider-style 24 kHz PCM uses exact header sentinels and actual complete bytes', () => {
  const classroomId = 'tbpub_' + contentKey.slice(0, 24);
  const header = Buffer.from('52494646bfffff7f57415645666d74201000000001000100c05d000080bb000002001000646174619bffff7f', 'hex');
  const raw = Buffer.concat([header, Buffer.alloc(192000)]);
  const documentKey = 'current-document';
  const playing = { type: 'playing', trusted: true, sameSrc: true, sceneId: 'scene-source',
    duration: 4, rate: 1, muted: false, ms: 1845.6, time: 0, documentKey };
  const ended = { ...playing, type: 'ended', time: 4, ms: 5859.2, ended: true };
  const validate = (bytes, end = ended) => {
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    const path = `/api/classroom-media/${classroomId}/audio/${sha256}.wav`;
    const action = { sceneId: playing.sceneId, actionId: 'original-speech', path, sha256, byteSize: bytes.length };
    const binding = validatePublishedAudioBinding({ schemaVersion: 'mira.courseware.published-original-audio.v1',
      contentKey, classroomId, releaseSha256: 'b'.repeat(64), actions: [action] }, contentKey, classroomId);
    const clip = { clipId: 'clip', documentKey, source: path, initialTime: 0, events: [playing, end] };
    return bindPublishedOriginalAudio({ documentKey, clips: [clip] }, binding, new Map([[path, bytes]]));
  };
  assert.equal(validate(raw)?.durationMs, 4000);
  const wrongSentinel = Buffer.from(raw);
  wrongSentinel.writeUInt32LE(0xffffffff, 40);
  const wrongFormat = Buffer.from(raw);
  wrongFormat.writeUInt32LE(16000, 24);
  for (const bytes of [wrongSentinel, wrongFormat, raw.subarray(0, -1), raw.subarray(0, -960),
    Buffer.concat([raw, Buffer.alloc(960)])]) assert.equal(validate(bytes), null);
  for (const duration of [3.98, 4.02])
    assert.equal(validate(raw, { ...ended, duration, time: duration, ms: 1845.6 + duration * 1000 }), null);
});

function contents(selected = true) {
  const course = { contentKey, delivery: 'fixed_textbook' };
  return {
    ok: true,
    schemaVersion: 'mira.learning.textbooks.v1',
    book: { editionId: 'pep-chinese-g1', revisionId: 'review-1' },
    selected,
    accessMode: 'published',
    units: [
      { unitId: 'unit-1', lessons: [
        { nodeId: 'part-a', status: 'ready', course: { ...course, entry: 'part-a' } },
        { nodeId: 'part-b', status: 'ready', course: { ...course, entry: 'part-b' } },
        { nodeId: 'whole-lesson', status: 'ready', course },
      ] },
    ],
  };
}

function response(url, payload, { method = 'GET', status = 200 } = {}) {
  return { url: () => url, request: () => ({ method: () => method }), status: () => status,
    json: async () => payload };
}

function pageWith(...responses) {
  return { async waitForResponse(matches) {
    const found = responses.find(matches);
    assert.ok(found, 'No matching directory response');
    return found;
  } };
}

function observe(detail, nodeId = 'part-b') {
  return observeDirectoryCourse(pageWith(response(contentsUrl, detail)), directoryQuery, nodeId, contentKey);
}

test('uses the exact directory response and section link even when sibling lessons share a content key', async () => {
  const page = pageWith(
    response(contentsUrl.replace(':3000', ':3100'), {}),
    response(contentsUrl.replace('review-1', 'review-2'), {}),
    response(contentsUrl + '&alignmentRevisionId=review-1', {}),
    response(contentsUrl, {}, { method: 'POST' }),
    response(contentsUrl, contents()),
  );
  const proof = await observeDirectoryCourse(page, directoryQuery, 'part-b', contentKey);
  assert.deepEqual(proof.directoryIdentity, { editionId: 'pep-chinese-g1', revisionId: 'review-1', nodeId: 'part-b', selected: true });
  assert.equal(proof.href, coursePath + '?entry=part-b');
  assert.equal((await observe(contents(), 'whole-lesson')).href, coursePath);
});

test('records the observed selection without substituting true', async () => {
  assert.equal((await observe(contents(false))).directoryIdentity.selected, false);
  const detail = contents();
  delete detail.selected;
  assert.equal(Object.hasOwn((await observe(detail)).directoryIdentity, 'selected'), false);
  await assert.rejects(observe(contents('true')), /selection is not a boolean/);
});

test('rejects the wrong edition, revision, unit, lesson or course key', async () => {
  const detail = contents();
  await assert.rejects(observe({ ...detail, book: { ...detail.book, editionId: 'other' } }), /edition and revision/);
  await assert.rejects(observe({ ...detail, book: { ...detail.book, revisionId: 'other' } }), /edition and revision/);
  await assert.rejects(observe({ ...detail, units: [] }), /requested unit/);
  await assert.rejects(observe(detail, 'other'), /requested lesson/);
  detail.units[0].lessons[1].course.contentKey = 'b'.repeat(64);
  await assert.rejects(observe(detail), /requested classroom/);
});

test('rejects a launch that does not bind the same directory and section', async () => {
  const proof = await observe(contents());
  const launch = { ok: true, contentKey, editionId: 'pep-chinese-g1', revisionId: 'review-1', unitId: 'unit-1', entry: 'part-b' };
  validateDirectoryLaunch(launch, proof, contentKey);
  for (const field of ['contentKey', 'editionId', 'revisionId', 'unitId', 'entry']) {
    assert.throws(() => validateDirectoryLaunch({ ...launch, [field]: 'other' }, proof, contentKey),
      /does not match the verified directory lesson/);
  }
});

test('published directory policy records the actual unselected mode and the same exact unit, node and course', async () => {
  const published = (detail, node = 'part-b') => observeDirectoryCourse(
    pageWith(response(contentsUrl, detail)), directoryQuery, node, contentKey, 2);
  const proof = await published(contents(false));
  assert.deepEqual(proof.directoryIdentity, { editionId: 'pep-chinese-g1', revisionId: 'review-1', nodeId: 'part-b',
    selected: false, accessMode: 'published', unitId: 'unit-1', contentKey, entry: 'part-b' });
  assert.equal(proof.href, coursePath + '?entry=part-b');
  for (const changed of [contents(true), { ...contents(false), selected: undefined },
    { ...contents(false), accessMode: undefined }, { ...contents(false), accessMode: 'public' }]) {
    await assert.rejects(published(changed), /unselected published access|selection is not a boolean/);
  }
  const changedEntry = contents(false);
  changedEntry.units[0].lessons[1].course.entry = 'part-a';
  await assert.rejects(published(changedEntry), /entry does not match the requested lesson/);
  const whole = await published(contents(false), 'whole-lesson');
  const launch = { ok: true, contentKey, editionId: 'pep-chinese-g1', revisionId: 'review-1', unitId: 'unit-1' };
  validateDirectoryLaunch(launch, whole, contentKey, 2);
  assert.throws(() => validateDirectoryLaunch({ ...launch, entry: 'part-b' }, whole, contentKey, 2),
    /does not match the verified directory lesson/);
});

test('published playback binds the clicked link, launch response, exact frame and recorded WAV', async () => {
  const room = 'tbpub_' + contentKey.slice(0, 24);
  const raw = Buffer.from('recorded archive WAV');
  const sha = createHash('sha256').update(raw).digest('hex');
  const mediaPath = `/api/classroom-media/${room}/audio/${sha}.wav`;
  const launchPath = '/api' + coursePath + '/launch';
  const launchPayload = { ok: true, contentKey, editionId: 'pep-chinese-g1', revisionId: 'review-1',
    unitId: 'unit-1', entry: 'part-b' };
  const listeners = [];
  const trace = [];
  function emit(item) {
    for (const listener of listeners.filter(candidate => candidate.match(item))) listener.resolve(item);
  }
  const classroom = {
    getByRole: (role, { name }) => ({ click: async () => {
      assert.equal(role, 'button');
      assert.equal(name, '开始上课');
      trace.push('start');
      emit({ ...response('http://localhost:3101' + mediaPath, null), body: async () => raw });
    } }),
    locator: () => ({ evaluate: async () => trace.push('recorded audio played') }),
  };
  const courseHref = coursePath + '?entry=part-b';
  const page = {
    on() {},
    waitForResponse(match) { return new Promise(resolve => listeners.push({ match, resolve })); },
    async goto(url) {
      assert.equal(url, 'http://localhost:3000/learning/textbooks?' + directoryQuery);
      emit(response(contentsUrl, contents(false)));
      return { status: () => 200 };
    },
    getByRole(role, { name }) {
      if (role === 'button') {
        assert.equal(name, '完整目录');
        return { count: async () => 1, click: async () => trace.push('full directory') };
      }
      assert.equal(role, 'region');
      assert.equal(name, '完整目录');
      return { locator(selector) {
        assert.equal(selector, `a[href="${courseHref}"]`);
        return { first: () => ({ getAttribute: async () => courseHref, click: async () => {
          trace.push('clicked exact lesson');
          emit(response('http://localhost:3000' + launchPath, launchPayload, { method: 'POST' }));
        } }) };
      } };
    },
    locator: () => ({ waitFor: async () => {}, getAttribute: async () => 'http://localhost:3101/classroom/' + room,
      contentFrame: () => classroom }),
  };
  const result = await observePlayback({ contentKey, classroomId: room, directoryQuery, nodeId: 'part-b',
    directoryAccessPolicyVersion: 2 }, { readFixture: async () => ({ cookies: [] }), launchBrowser: async () => ({
    newContext: async () => ({ addInitScript: async () => {}, newPage: async () => page }), close: async () => trace.push('close'),
  }) });
  assert.deepEqual(trace, ['full directory', 'clicked exact lesson', 'start', 'recorded audio played', 'close']);
  assert.equal(result.directoryAccessPolicyVersion, 2);
  assert.equal(result.directoryHref, courseHref);
  assert.equal(result.classroomPath, '/classroom/' + room);
  assert.deepEqual(result.launchBinding, { editionId: 'pep-chinese-g1', revisionId: 'review-1', unitId: 'unit-1',
    contentKey, entry: 'part-b', method: 'POST', path: launchPath, httpStatus: 200 });
  assert.equal(result.mode, 'student-launch');
  assert.equal(result.audioSha256, sha);
  assert.equal(result.audioBytes, raw.length);
});

test('published policy rejects previews and direct launches before touching the fixture or Chrome', async () => {
  const noFixture = { readFixture: async () => assert.fail('Published mode must reject before loading a fixture'),
    launchBrowser: async () => assert.fail('Published mode must reject before starting Chrome') };
  await assert.rejects(observePlayback({ previewStage: 'lesson-test', directoryAccessPolicyVersion: 2 }, noFixture),
    /requires a real textbook lesson and directory/);
  await assert.rejects(observePlayback({ contentKey, classroomId: 'tbpub_' + contentKey.slice(0, 24),
    directoryAccessPolicyVersion: 2 }, noFixture), /requires a real textbook lesson and directory/);
});

const previewStage = 'lesson-exact';
const previewApi = `http://localhost:3100/api/classroom?id=${previewStage}`;
const audioBytes = Buffer.from('fixture audio');
const audioSha = createHash('sha256').update(audioBytes).digest('hex');
const audioPath = `/api/classroom-media/${previewStage}/media/tts-first-${audioSha}.wav`;
const projection = {
  stage: { id: previewStage, name: '精确课堂' },
  scenes: [
    { id: 'a', content: { html: '<h1>Exact teaching content</h1>' }, actions: [{ audioUrl: audioPath }] },
    { id: 'b', content: { questions: [{ id: 'quiz', answer: ['picture'] }] } },
  ],
};

async function privateBinding(t) {
  const dir = await mkdtemp(join(tmpdir(), 'mira-preview-binding-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, 'binding.json');
  await writeFile(path, JSON.stringify({ schemaVersion: 'mira.courseware.preview-binding.v1',
    classroomId: previewStage, bodyFileSha256: 'a'.repeat(64), bodySha256: 'b'.repeat(64), projection }),
  { mode: 0o600 });
  return path;
}

function mockPreview(responses, { played = true } = {}) {
  const frame = {};
  const listeners = [];
  const trace = [];
  const audio = { ...response('http://localhost:3100' + audioPath, null), body: async () => audioBytes };
  const page = {
    on() {}, mainFrame: () => frame,
    waitForResponse: match => new Promise((resolve, reject) => listeners.push({ match, resolve, reject })),
    async goto() {
      assert.ok(listeners.length > 0, 'Response observers must be active before navigation');
      for (const { match, resolve, reject } of listeners) {
        const found = [...responses.map(item => ({ frame: () => frame, ...item })), audio].find(match);
        if (found) resolve(found);
        else reject(new Error('No matching response'));
      }
      return { status: () => 200 };
    },
    getByRole: () => ({ click: async () => trace.push('start') }),
    locator: () => ({ evaluate: async () => {
      if (!played) throw new Error('Audio did not play');
      trace.push('played');
    } }),
  };
  return { trace, launchBrowser: async () => ({
    newContext: async () => ({ route: async () => {}, addInitScript: async () => {}, newPage: async () => page }),
    close: async () => trace.push('close'),
  }) };
}

function previewResponse(value = projection, url = previewApi, options) {
  return response(url, { success: true, classroom: { ...value, id: previewStage, createdAt: 'runtime-created' } }, options);
}

test('natural playback callers can bind the direct preview before navigation', async t => {
  const path = await privateBinding(t);
  await assert.rejects(readPreviewBinding(path, 'other-preview'), /Invalid preview binding/);
  const binding = await readPreviewBinding(path, previewStage);
  const mainFrame = {};
  let matches;
  let deliver;
  const page = {
    mainFrame: () => mainFrame,
    waitForResponse(match) {
      matches = match;
      return new Promise(resolve => { deliver = resolve; });
    },
  };
  const candidate = (value, frame = mainFrame) => ({ ...value, frame: () => frame });
  const proof = observePreviewClassroom(page, binding);
  for (const unrelated of [
    candidate(previewResponse(projection, previewApi.replace('/api/classroom', '/api/classrooms'))),
    candidate(previewResponse(projection, previewApi.replace(previewStage, 'other-preview'))),
    candidate(previewResponse(), {}),
  ]) assert.equal(matches(unrelated), false);
  const exact = candidate(previewResponse());
  assert.equal(matches(exact), true);
  deliver(exact);
  const verified = await proof;
  assert.equal(verified.classroomId, previewStage);
  assert.equal(verified.bodyFileSha256, binding.bodyFileSha256);
  assert.equal(verified.bodySha256, binding.bodySha256);
  assert.match(verified.runtimeProjectionSha256, /^[a-f0-9]{64}$/);

  const mismatch = observePreviewClassroom(page, binding);
  const different = structuredClone(projection);
  different.scenes[0].content.html = '<h1>Different lesson</h1>';
  const wrongBody = candidate(previewResponse(different));
  assert.equal(matches(wrongBody), true);
  deliver(wrongBody);
  await assert.rejects(mismatch, /Verified preview classroom content mismatch/);
});

test('private preview progress registers only the local runtime route and stays in its context', async () => {
  async function install() {
    const registrations = [];
    await installPrivatePreviewProgress({
      route: async (url, handler) => registrations.push({ url, handler }),
    });
    assert.deepEqual(registrations.map(({ url }) => url), ['http://localhost:3100/mira/runtime-events']);
    return (method, event) => registrations[0].handler({
      request: () => ({ method: () => method, postDataJSON: () => event }),
      fulfill: async ({ json }) => json,
    });
  }

  const first = await install();
  const second = await install();
  const fresh = { ok: true, schemaVersion: 'mira.openmaic.student-runtime-event-receipt.v1',
    runtimeSessionId: 'private-courseware-preview', lastSequence: 0, nextSequence: 1,
    completed: false, completionReady: false, answeredQuestionIds: [] };
  assert.deepEqual(await first('GET'), fresh);
  const event = { sequence: 1, eventType: 'scene-entered' };
  assert.deepEqual(await first('POST', event), {
    ok: true, sequence: 1, receiptSha256: createHash('sha256').update(JSON.stringify(event)).digest('hex'),
  });
  assert.deepEqual(await first('GET'), { ...fresh, lastSequence: 1, nextSequence: 2 });
  assert.deepEqual(await second('GET'), fresh);
});

test('private preview helpers only accept the original or a canonical IPv4 loopback origin', async () => {
  const page = { waitForResponse: () => assert.fail('An invalid origin must fail before observing') };
  const context = { route: () => assert.fail('An invalid origin must fail before installing progress') };
  for (const runtimeOrigin of [
    'https://127.0.0.1:5000', 'http://127.0.0.1:5000/', 'http://127.0.0.1:5000/path',
    'http://127.0.0.1:5000?query=1', 'http://operator:fixture@127.0.0.1:5000',
    'http://127.0.0.1.example:5000', 'http://127.0.0.1:05000', 'http://127.0.0.1:65536',
    'http://localhost:5000', 'http://192.0.2.1:5000', 'http://[::1]:5000',
  ]) {
    await assert.rejects(observePreviewClassroom(page, {}, { runtimeOrigin }), /Invalid private preview runtime origin/);
    await assert.rejects(installPrivatePreviewProgress(context, { runtimeOrigin }), /Invalid private preview runtime origin/);
  }
});

test('an exact isolated loopback projection and progress use only the selected relay origin', async t => {
  const runtimeOrigin = 'http://127.0.0.1:5000';
  const api = runtimeOrigin + '/api/classroom?id=' + previewStage;
  const binding = await readPreviewBinding(await privateBinding(t), previewStage);
  const frame = {};
  const candidates = [
    previewResponse(),
    previewResponse(projection, api.replace(':5000', ':5001')),
    previewResponse(projection, api.replace('://', '://fixture:credential@')),
    previewResponse(projection, api.replace('/api/classroom', '/api/classroom/sibling')),
    previewResponse(projection, api),
  ].map(item => ({ ...item, frame: () => frame }));
  const page = { mainFrame: () => frame, waitForResponse: async matches => {
    assert.deepEqual(candidates.map(matches), [false, false, false, false, true]);
    return candidates.at(-1);
  } };
  const result = await observePreviewClassroom(page, binding, { runtimeOrigin });
  assert.equal(result.schemaVersion, 'mira.courseware.verified-loopback-preview-projection.v1');
  assert.equal(result.runtimeOrigin, runtimeOrigin);
  assert.equal(result.bodyFileSha256, binding.bodyFileSha256);

  const handlers = new Map();
  const makeContext = expected => ({ route: async (url, handler) => {
    assert.equal(url, expected + '/mira/runtime-events');
    handlers.set(expected, handler);
  } });
  const nativeOrigin = 'http://localhost:3100';
  await installPrivatePreviewProgress(makeContext(nativeOrigin));
  await installPrivatePreviewProgress(makeContext(runtimeOrigin), { runtimeOrigin });
  const call = (origin, method, event) => handlers.get(origin)({
    request: () => ({ method: () => method, postDataJSON: () => event }),
    fulfill: async ({ json }) => json,
  });
  assert.equal((await call(runtimeOrigin, 'GET')).nextSequence, 1);
  assert.equal((await call(runtimeOrigin, 'POST', { sequence: 1 })).sequence, 1);
  assert.equal((await call(runtimeOrigin, 'GET')).nextSequence, 2);
  assert.equal((await call(nativeOrigin, 'GET')).nextSequence, 1);
});

test('binds the actual browser response only after successful recorded playback', async t => {
  const previewBindingPath = await privateBinding(t);
  const responseProjection = { scenes: projection.scenes, stage: { name: projection.stage.name, id: previewStage } };
  const browser = mockPreview([
    previewResponse(projection, previewApi.replace(':3100', ':3000')),
    previewResponse(projection, previewApi + '&id=' + previewStage),
    previewResponse(projection, previewApi, { method: 'POST' }),
    { ...previewResponse(), frame: () => ({ other: true }) },
    previewResponse(responseProjection),
  ]);
  const result = await observePlayback({ previewStage, previewBindingPath }, browser);
  assert.deepEqual(browser.trace, ['start', 'played', 'close']);
  assert.deepEqual(result.verifiedPreview, {
    schemaVersion: 'mira.courseware.verified-preview-playback.v1', classroomId: previewStage,
    bodyFileSha256: 'a'.repeat(64), bodySha256: 'b'.repeat(64),
    runtimeProjectionSha256: result.verifiedPreview.runtimeProjectionSha256,
  });
  assert.match(result.verifiedPreview.runtimeProjectionSha256, /^[a-f0-9]{64}$/);
  assert.equal(result.openedFromDirectory, false);
  await assert.rejects(observePlayback({ previewStage, previewBindingPath }, mockPreview([previewResponse()], { played: false })),
    /playing recorded audio/);
});

test('rejects the same preview alias with different HTML, order or audio before play', async t => {
  const previewBindingPath = await privateBinding(t);
  for (const change of [
    value => { value.scenes[0].content.html = 'private different classroom'; },
    value => value.scenes.reverse(),
    value => { value.scenes[0].actions[0].audioUrl += '-different'; },
  ]) {
    const altered = structuredClone(projection);
    change(altered);
    const browser = mockPreview([previewResponse(altered)]);
    await assert.rejects(observePlayback({ previewStage, previewBindingPath }, browser), {
      message: 'verifying the preview classroom: Verified preview classroom content mismatch',
    });
    assert.deepEqual(browser.trace, ['close']);
  }
});

test('requires the exact successful runtime response and private expected binding', async t => {
  const previewBindingPath = await privateBinding(t);
  const observed = [
    previewResponse(projection, previewApi.replace(':3100', ':3000')),
    previewResponse(projection, previewApi.replace(previewStage, 'other-preview')),
  ];
  await assert.rejects(observePlayback({ previewStage, previewBindingPath }, mockPreview(observed)),
    /Verified preview classroom response missing/);
  await assert.rejects(observePlayback({ previewStage, previewBindingPath }, mockPreview([previewResponse(projection, previewApi, { status: 404 })])),
    /Verified preview classroom request failed/);
  await assert.rejects(observePlayback({ previewStage, previewBindingPath }, mockPreview([response(previewApi, { success: false })])),
    /Invalid verified preview response/);
  await assert.rejects(observePlayback({ previewStage, previewBindingPath: previewBindingPath + '.missing' }, {
    launchBrowser: async () => assert.fail('Missing binding must fail before starting Chrome'),
  }), /Could not read a private preview binding/);
});

test('legacy preview playback stays diagnostic without a version proof', async () => {
  const result = await observePlayback({ previewStage }, mockPreview([]));
  assert.equal(result.mode, 'student-chrome-preview');
  assert.equal(result.recordedAudioPlayed, true);
  assert.equal(Object.hasOwn(result, 'verifiedPreview'), false);
});

test('verified playback rejects published, frozen and registered runtime aliases before Chrome', async () => {
  for (const reserved of ['tbpub_release', 'tbprev_frozen', 'omclass_existing']) {
    await assert.rejects(observePlayback({ previewStage: reserved, previewBindingPath: 'unused' }, {
      launchBrowser: async () => assert.fail('Reserved alias must fail before starting Chrome'),
    }), /A preview binding requires a direct preview/);
  }
});
