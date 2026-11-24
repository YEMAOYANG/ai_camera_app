// Synthetic protocol tests. Nothing here is a Native or student receipt.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { runInNewContext } from 'node:vm';
import { bindExcerptTrace, createExcerptGuard, excerptSha256, resolveExcerptAudio, summarizeExcerptAudio,
  materializeExcerptMedia, installActionExcerptObserver } from '../authored_action_excerpt.mjs';
import { requestedSpeechCapture, observedSpeechPCM, validateSpeechCaptureStates, validateSpeechCaptureWindow } from '../authored_action_excerpt.mjs';

const hash = raw => createHash('sha256').update(raw).digest('hex');
function fixture() {
  const raw = Buffer.from('synthetic PCM bytes, not a real runtime recording');
  const recording = { actionId: 'speech', audioPath: '/api/classroom-media/original/media/original.wav',
    servedAudioPath: '/api/classroom-media/tbpub_private/audio/' + hash(raw) + '.wav',
    wave: { sha256: hash(raw) }, pcm: { durationMs: 100 } };
  const scene = { id: 'scene-example', actions: [
    { id: 'prepare', type: 'widget_setState', state: { demo: true, pause: true, level: 1 } },
    { id: 'highlight', type: 'widget_highlight', target: '#target' },
    { id: 'speech', type: 'speech', text: 'Look here.', audioUrl: recording.audioPath },
  ] };
  const base = { sceneId: scene.id, documentKey: 'document', fromChild: true };
  const event = (type, ms, time) => ({ type, ms, time, duration: .1, rate: 1, muted: false, trusted: true });
  const playing = event('playing', 10, 0), ended = event('ended', 110, .1);
  const audio = { kind: 'audio', clipId: 'clip', src: 'http://127.0.0.1:1234' + recording.servedAudioPath,
    mappedSource: 'http://127.0.0.1:1234' + recording.servedAudioPath, initialTime: 0, timeOriginMs: 1010, ...base };
  const records = [
    { ...base, kind: 'native-message', epochMs: 1000, sourceIsParent: true,
      message: { type: 'SET_WIDGET_STATE', state: scene.actions[0].state } },
    { ...base, kind: 'native-message', epochMs: 1010, sourceIsParent: true,
      message: { type: 'HIGHLIGHT_ELEMENT', target: '#target' } },
    { ...base, kind: 'highlight-change', epochMs: 1011, target: '#target', highlightClassPresent: true },
    { ...audio, epochMs: 1020, event: playing, events: [playing] },
    { ...base, kind: 'highlight-change', epochMs: 1100, target: '#target', highlightClassPresent: false },
    { ...audio, epochMs: 1120, event: ended, events: [playing, ended] },
  ];
  const resources = new Map([[recording.servedAudioPath, raw]]);
  return { scene, records, recording, resources, raw,
    bind(rows = records) { return bindExcerptTrace(scene, 3, rows, [recording], 'document', resources); } };
}

test('actual message/audio order is bound to the entire frozen prefix, preserving natural HL-off', () => {
  const f = fixture(), result = f.bind();
  assert.equal(result.playback.passed, true);
  assert.deepEqual(result.actionTrace.map(r => r.kind), ['native-message', 'native-message', 'highlight-change',
    'speech-playing', 'highlight-change', 'speech-ended']);
  assert.equal(result.actionTrace[4].observed.highlightClassPresent, false);
  assert.equal(result.playback.clips[0].pathBinding, 'stock-private-pcm-url-projection');
  assert.deepEqual(result.playback.clips[0].events, f.records.at(-1).events);
});
for (const invalid of [null, '', 0, 'old-action']) test('explicit invalid action never falls back: ' + String(invalid), () => {
  const f = fixture(); f.records[0].message.actionId = invalid;
  assert.throws(() => f.bind(), /Explicit observed action/);
});
test('conflicting explicit action aliases are rejected', () => {
  const f = fixture(); f.records[0].actionId = 'prepare'; f.records[0].message.actionId = 'other';
  assert.throws(() => f.bind(), /Explicit observed action/);
});
for (const field of ['sceneId', 'documentKey']) for (const invalid of [null, '', 0, 'old'])
  test('explicit ' + field + ' conflict is rejected: ' + String(invalid), () => {
    const f = fixture(); f.records[0][field] = invalid;
    assert.throws(() => f.bind(), /Explicit observed (scene|document)/);
  });
test('missing action, changed state/target, reordered speech and untrusted audio do not pass', () => {
  for (const mutate of [f => f.records.splice(1, 1), f => { f.records[0].message.state = { demo: false }; },
    f => { f.records[1].message.target = '#other'; }, f => { f.records[3].epochMs = 1005; },
    f => { f.records[3].event.trusted = false; }, f => f.records.pop()]) {
    const f = fixture(); mutate(f); assert.throws(() => f.bind());
  }
});
test('unique startup zero-seek keeps original events; a later seek cannot become natural playback', () => {
  const f = fixture(), raw = f.records.at(-1);
  const seek = { type: 'seeking', ms: 1, time: 0, duration: .1, rate: 1, muted: false, trusted: true };
  const seeked = { ...seek, type: 'seeked', ms: 2 };
  raw.events.unshift(seek, seeked);
  assert.equal(f.bind().playback.passed, true);
  assert.deepEqual(raw.events.slice(0, 2), [seek, seeked]);
  raw.events.splice(3, 0, { ...seek, ms: 50, time: .05 });
  assert.throws(() => f.bind(), /naturally finish/);
});
test('HTTP, mapped Blob and embedded PCM are checked against actually observed bytes', () => {
  const f = fixture(), input = f.records[3];
  assert.equal(resolveExcerptAudio(input, f.recording, f.resources).bindingBasis, 'declared-http-resource');
  assert.equal(resolveExcerptAudio({ ...input, src: 'blob:null/uuid' }, f.recording, f.resources).bindingBasis, 'observed-response-blob-map');
  const data = 'data:audio/wav;base64,' + f.raw.toString('base64');
  assert.equal(resolveExcerptAudio({ ...input, src: data }, f.recording, new Map()).bindingBasis, 'embedded-bytes-in-served-document');
  assert.throws(() => resolveExcerptAudio({ ...input, src: 'blob:null/unmapped', mappedSource: 'blob:null/unmapped' }, f.recording, f.resources));
  assert.throws(() => resolveExcerptAudio({ ...input, src: data + 'AAAA' }, f.recording, f.resources));
  assert.throws(() => resolveExcerptAudio(input, f.recording, new Map()), /PCM bytes/);
  assert.equal(resolveExcerptAudio({ ...input, src: 'blob:null/embedded', mappedSource: 'blob:null/embedded',
    embeddedBytes: f.raw.toString('base64') }, f.recording, new Map()).bindingBasis, 'embedded-bytes-in-served-document');
  assert.throws(() => resolveExcerptAudio({ ...input, src: 'blob:null/embedded', embeddedBytes: 'wrong' }, f.recording, new Map()));
});
test('positive observed playback rates are preserved without inventing a fixed-1x gate', () => {
  const f = fixture(), raw = f.records.at(-1);
  raw.events.forEach(e => { e.rate = .75; });
  assert.equal(summarizeExcerptAudio(raw, f.recording.servedAudioPath).passed, true);
  raw.events[0].muted = true;
  assert.equal(summarizeExcerptAudio(raw, f.recording.servedAudioPath).passed, false);
});
test('explicit conflicts inside messages, highlight changes and ended audio cannot be overwritten', () => {
  for (const mutate of [f => { f.records[0].message.sceneId = null; },
    f => { f.records[0].message.documentKey = 'other'; }, f => { f.records[2].actionId = 'other'; },
    f => { f.records.at(-1).actionId = ''; }]) {
    const f = fixture(); mutate(f); assert.throws(() => f.bind(), /Explicit observed/);
  }
});
test('ended audio source, Native recorder document and authored annotation content are exact', () => {
  for (const mutate of [f => { f.records.at(-1).src = f.records.at(-1).mappedSource = 'http://127.0.0.1:1234/wrong.wav'; },
    f => { f.records[3].fromChild = false; f.records[3].documentKey = ''; },
    f => { f.records[3].fromChild = false; f.records[3].documentKey = 'native-one'; f.records.at(-1).fromChild = false; f.records.at(-1).documentKey = 'native-two'; },
    f => { f.scene.actions[1].type = 'widget_annotation'; f.scene.actions[1].content = 'Original';
      f.records[1].message.type = 'ANNOTATE_ELEMENT'; f.records[1].message.content = 'Wrong'; f.records.splice(4, 1); f.records.splice(2, 1); }]) {
    const f = fixture(); mutate(f); assert.throws(() => f.bind());
  }
  const f = fixture();
  for (const row of f.records.filter(r => r.kind === 'audio')) { row.fromChild = false; row.documentKey = 'native'; }
  assert.equal(bindExcerptTrace(f.scene, 3, f.records, [f.recording], 'document', f.resources, 'native').playback.passed, true);
});
test('event absolute clock and actual duration cannot be replaced with caller values', () => {
  for (const mutate of [f => { f.records[3].timeOriginMs = null; }, f => { f.records[3].epochMs += 2; },
    f => { f.records[3].event.duration = .5; }]) {
    const f = fixture(); mutate(f); assert.throws(() => f.bind());
  }
});
test('private request guard allows declared PCM but blocks paid, unknown audio, outside domains and writes', async () => {
  const f = fixture(), sent = [];
  const guard = createExcerptGuard(['http://127.0.0.1:1234'], [{ path: f.recording.servedAudioPath, mimeType: 'audio/wav' }], async () => sent.push('owned-event'));
  const route = (url, method = 'GET', resource = 'fetch') => ({ request: () => ({ url: () => url, method: () => method, resourceType: () => resource }),
    continue: async () => sent.push('continue'), abort: async () => sent.push('abort') });
  await guard.route(route('http://127.0.0.1:1234' + f.recording.servedAudioPath));
  await guard.route(route('http://127.0.0.1:1234/mira/runtime-events', 'POST'));
  await guard.route(route('http://127.0.0.1:1234/api/tts', 'POST'));
  await guard.route(route('http://127.0.0.1:1234/not-declared.wav'));
  await guard.route(route('https://outside.example/data'));
  await guard.route(route('http://127.0.0.1:1234/api/save', 'POST'));
  assert.deepEqual(sent, ['continue', 'owned-event', 'abort', 'abort', 'abort', 'abort']);
  assert.equal(guard.counts.paidRequestsSent, 0);
  assert.equal(guard.counts.paidAttemptsBlocked, 1); assert.equal(guard.counts.audioRequestsBlocked, 1);
  assert.equal(guard.counts.unexpectedRequestsBlocked, 2);
});
test('canonical action hash is stable without discarding action/audio fields', () => {
  assert.equal(excerptSha256({ b: 2, a: 1 }), excerptSha256({ a: 1, b: 2 }));
  assert.notEqual(excerptSha256({ audioUrl: 'one' }), excerptSha256({ audioUrl: 'two' }));
});

async function aliasFixture(run) {
  assert.ok(process.env.MIRA_TASK_TMPDIR, 'Run file fixtures through tools/task_tmp.py');
  const root = await mkdtemp(path.join(process.env.MIRA_TASK_TMPDIR, 'media-alias-'));
  try {
    const bytes = Buffer.from('identical original bytes, distinct logical filenames'), sha256 = hash(bytes);
    const names = ['first-' + sha256 + '.wav', 'second-' + sha256 + '.wav'];
    const files = [];
    for (const name of names) {
      const file = path.join(root, name); await writeFile(file, bytes);
      files.push({ path: file, sha256, byteSize: bytes.length });
    }
    const url = '/api/classroom-media/tbpub_alias/audio/' + sha256 + '.wav';
    const input = { release: { classroomId: 'tbpub_alias', media: [{ path: url, sha256, byteSize: bytes.length, mimeType: 'audio/wav' }] },
      paths: { [url]: names[1] }, mediaSources: Object.fromEntries(names.map((name, i) => [name, files[i].path])),
      sourceBinding: { files }, originalRecordings: [{ servedAudioPath: url, wave: files[0] }] };
    await run({ root, input, names, bytes, url });
  } finally { await rm(root, { recursive: true, force: true }); }
}
test('media preloader retains both logical aliases and verifies the one physical chosen source', async () => {
  await aliasFixture(async ({ root, input, names, bytes, url }) => {
    const before = JSON.stringify(input), output = path.join(root, 'fixture');
    const result = await materializeExcerptMedia(input, output);
    assert.equal(result.logical.length, 2); assert.equal(result.physical.length, 1);
    assert.ok(result.logical.every(row => row.servedPaths.length === 1 && row.servedPaths[0] === url));
    assert.deepEqual(await readdir(path.join(output, 'media')), [names[1]]);
    assert.deepEqual(await readFile(result.physical[0].destination), bytes);
    assert.equal(JSON.stringify(input), before, 'No source pin, recording identity or alias may be rewritten');
  });
});
test('media alias differences in bytes, size or selected path fail before installing any file', async () => {
  for (const change of [async f => writeFile(f.input.mediaSources[f.names[0]], Buffer.from('wrong bytes')),
    async f => { f.input.release.media[0].byteSize++; },
    async f => { f.input.paths[f.url] = 'missing.wav'; },
    async f => { f.input.originalRecordings[0].wave = { ...f.input.originalRecordings[0].wave, sha256: '0'.repeat(64) }; }]) {
    await aliasFixture(async f => {
      await change(f);
      await assert.rejects(materializeExcerptMedia(f.input, path.join(f.root, 'fixture')));
      await assert.rejects(readdir(path.join(f.root, 'fixture')));
    });
  }
});

function mediaObserverFixture() {
  // A DOM-dispatch model for listener ordering, not browser execution evidence.
  // Capture listeners at the target run before ordinary listeners, including an
  // earlier application callback which rewinds the completed element.
  class Media {
    constructor() { this.listeners = []; this.currentTime = 0; this.duration = 4.24;
      this.playbackRate = 1; this.muted = false; this.volume = 1; this.ended = false;
      this.src = this.currentSrc = 'http://127.0.0.1:1234/audio.wav'; }
    play() { return Promise.resolve(); }
    addEventListener(type, fn, options) { this.listeners.push({ type, fn, capture: options === true || options?.capture === true }); }
    removeEventListener(type, fn, options) {
      const capture = options === true || options?.capture === true;
      this.listeners = this.listeners.filter(r => !(r.type === type && r.fn === fn && r.capture === capture));
    }
    dispatch(type, trusted = true) {
      const rows = this.listeners.filter(r => r.type === type).sort((a, b) => Number(b.capture) - Number(a.capture));
      for (const row of rows) if (this.listeners.includes(row)) row.fn({ type, isTrusted: trusted });
    }
  }
  class Audio extends Media {}
  class LocalURL extends URL { static createObjectURL() { return 'blob:fixture'; } }
  class Response { async blob() { return null; } }
  let clock = 0, scene = 'scene-first', id = 0;
  const output = [], context = { HTMLAudioElement: Audio, HTMLMediaElement: Media, URL: LocalURL, Response,
    Blob: class {}, crypto: { randomUUID: () => 'fixture-' + ++id },
    performance: { timeOrigin: 1000, now: () => clock }, navigator: {}, parent: {},
    document: { addEventListener() {}, querySelectorAll: () => [{ checkVisibility: () => true,
      getAttribute: () => scene }] }, addEventListener() {},
    MutationObserver: class { observe() {} }, setInterval() {},
    __miraExcerptEvent: async row => { output.push(structuredClone(row)); } };
  context.window = context;
  runInNewContext('(' + installActionExcerptObserver.toString() + ')({messageTypes:{},targets:[]})', context);
  return { Audio, output, clock: value => { clock = value; }, scene: value => { scene = value; } };
}
test('media observer captures natural end before an earlier app bubble callback rewinds it', async () => {
  const f = mediaObserverFixture(), audio = new f.Audio();
  audio.addEventListener('ended', () => { audio.currentTime = 0; audio.ended = false; });
  await audio.play();
  f.clock(10); audio.dispatch('playing');
  f.clock(4250); audio.currentTime = 4.24; audio.ended = true; audio.dispatch('ended');
  const ended = f.output.find(r => r.kind === 'audio' && r.event.type === 'ended');
  assert.equal(ended.event.time, 4.24); assert.equal(audio.currentTime, 0, 'The application callback still ran');
  assert.equal(summarizeExcerptAudio(ended, '/audio.wav').passed, true);
  const originalLateObserverShape = structuredClone(ended);
  originalLateObserverShape.events.at(-1).time = 0;
  assert.equal(summarizeExcerptAudio(originalLateObserverShape, '/audio.wav').passed, false,
    'An old ended-at-zero observation is never rewritten or automatically accepted');
});
test('completed observer ignores later cleanup seeks and the same Audio can record a second full clip', async () => {
  const f = mediaObserverFixture(), audio = new f.Audio(); let appEnds = 0;
  audio.addEventListener('ended', () => { appEnds++; audio.currentTime = 0; audio.ended = false; });
  await audio.play(); f.clock(10); audio.dispatch('playing');
  f.clock(4250); audio.currentTime = 4.24; audio.ended = true; audio.dispatch('ended');
  const first = f.output.at(-1), firstCount = f.output.length;
  f.scene('scene-second'); f.clock(4251); audio.dispatch('seeking'); audio.dispatch('seeked');
  assert.equal(f.output.length, firstCount, 'Completed clip did not leak cleanup events into a different scene');
  await audio.play(); f.clock(4260); audio.dispatch('playing');
  f.clock(8500); audio.currentTime = 4.24; audio.ended = true; audio.dispatch('ended');
  const second = f.output.at(-1);
  assert.equal(appEnds, 2); assert.notEqual(first.clipId, second.clipId);
  assert.equal(second.sceneId, 'scene-second'); assert.equal(second.events.length, 2);
  assert.equal(summarizeExcerptAudio(first, '/audio.wav').passed, true);
  assert.equal(summarizeExcerptAudio(second, '/audio.wav').passed, true);
});

function teacherSpeechFixture() {
  const f = fixture();
  f.scene.actions.push({ id: 'run', type: 'widget_setState', state: { pause: false }, waitForDemoResult: true },
    { id: 'following', type: 'speech', text: 'This is the result.' },
    { id: 'handoff', type: 'widget_setState', state: { demo: false, level: 1, pause: false } });
  Object.assign(f.recording, { kind: 'speech', actionOrdinal: 3, actionSha256: excerptSha256(f.scene.actions[2]) });
  for (const row of f.records.filter(r => r.kind === 'audio')) { row.fromChild = false; row.documentKey = 'native'; }
  const item = { sceneId: f.scene.id, originalScene: f.scene, throughOrdinal: 3,
    speechCaptureSpecs: [{ speechActionId: 'speech', triggerActionId: 'highlight', phase: 'authored-highlight', teacherPhase: 'initial' }] };
  const spec = requestedSpeechCapture(item, f.records[3], f.records, [f.recording], 'native');
  spec.speechWindow.sourceObservation = resolveExcerptAudio(f.records[3], f.recording, f.resources);
  spec.speechWindow.documentKey = 'document';
  const clip = bindExcerptTrace(f.scene, 3, f.records, [f.recording], 'document', f.resources, 'native').playback.clips[0];
  const state = { state: 'play', level: 0, auto: true, autoLoop: true, paused: true, progress: 0, score: 0 };
  const picture = { iframeTitle: 'Interactive Scene ' + f.scene.id, documentKey: 'document', phase: spec.phase,
    triggerActionId: spec.action.id, triggerActionSha256: excerptSha256(spec.action), speechActionId: 'speech',
    recordingSha256: f.recording.wave.sha256, captureWindow: { beforeEpochMs: 1030, afterEpochMs: 1040 }, state };
  return { ...f, item, spec, clip, picture, before: { ...state, documentKey: 'document', epochMs: 1030 },
    after: { ...state, documentKey: 'document', epochMs: 1040 } };
}
test('opt-in teacher picture binds original playing/PCM and fits wholly inside the same natural clip', () => {
  const f = teacherSpeechFixture(), before = JSON.stringify(f.picture);
  assert.equal(validateSpeechCaptureStates(f.before, f.after, f.spec), true);
  assert.equal(validateSpeechCaptureWindow(f.picture, f.spec, f.clip, 'document'), true);
  assert.equal(JSON.stringify(f.picture), before, 'Time bounds and receipt fields are never adjusted');
});
test('speech option absent creates no new capture plan, and original aliases follow actual contiguous order', () => {
  const f = teacherSpeechFixture();
  assert.equal(requestedSpeechCapture({ ...f.item, speechCaptureSpecs: undefined }, f.records[3], f.records, [f.recording], 'native'), null);
  const opening = { id: 'opening', type: 'speech', text: 'First original line.' };
  f.item.originalScene = { ...f.scene, actions: [opening, ...f.scene.actions] }; f.item.throughOrdinal++;
  const prior = { ...f.records[3], clipId: 'prior-clip', epochMs: 500 };
  const earlierRecording = { ...f.recording, actionId: 'opening', actionOrdinal: 1, actionSha256: excerptSha256(opening) };
  const matched = requestedSpeechCapture(f.item, f.records[3], [prior, ...f.records], [earlierRecording, f.recording], 'native');
  assert.equal(matched.speechId, 'speech');
});
test('whole-window bounds, original clip/anchor/document and real teacher phase fail closed', () => {
  for (const mutate of [f => { f.picture.captureWindow.beforeEpochMs = 1019; },
    f => { f.picture.captureWindow.afterEpochMs = 1121; }, f => { f.picture.recordingSha256 = '0'.repeat(64); },
    f => { f.picture.speechActionId = 'other'; }, f => { f.picture.triggerActionId = 'run'; },
    f => { f.picture.documentKey = 'old'; }, f => { f.picture.iframeTitle = 'Interactive Scene other'; },
    f => { f.picture.state.auto = false; }, f => { f.picture.state.autoLoop = false; },
    f => { f.clip.sourceDocumentKey = 'other-native'; }, f => { delete f.spec.speechWindow.sourceObservation; }]) {
    const f = teacherSpeechFixture(); mutate(f);
    assert.throws(() => validateSpeechCaptureWindow(f.picture, f.spec, f.clip, 'document'));
  }
  for (const mutate of [f => { f.before.epochMs = 1019; }, f => { f.after.auto = false; },
    f => { f.after.documentKey = 'other'; }, f => { f.after.progress = 1; }, f => { f.after.paused = false; }]) {
    const f = teacherSpeechFixture(); mutate(f);
    assert.throws(() => validateSpeechCaptureStates(f.before, f.after, f.spec));
  }
});
test('selected speech rejects untrusted playing, child cue, wrong Native document and wrong PCM action', () => {
  for (const mutate of [f => { f.records[3].event.trusted = false; }, f => { f.records[3].fromChild = true; },
    f => { f.records[3].documentKey = 'old'; }, f => { f.recording.actionSha256 = '0'.repeat(64); },
    f => { delete f.records[3].event.muted; }, f => { f.records[3].event.rate = Infinity; },
    f => { f.records[3].initialTime = null; }]) {
    const f = teacherSpeechFixture(); mutate(f);
    assert.throws(() => requestedSpeechCapture(f.item, f.records[3], f.records, [f.recording], 'native'));
  }
});
test('ordinary result narration uses the original waiting action and the actual held teacher result', () => {
  const f = teacherSpeechFixture();
  f.scene.actions[4].audioUrl = f.recording.audioPath;
  const recording = { ...f.recording, actionId: 'following', actionOrdinal: 5,
    actionSha256: excerptSha256(f.scene.actions[4]) };
  const raw = { ...f.records[3], clipId: 'following-clip', epochMs: 1300,
    event: { ...f.records[3].event, ms: 290 } };
  const item = { ...f.item, throughOrdinal: 5, speechCaptureSpecs: [{ speechActionId: 'following',
    triggerActionId: 'run', phase: 'teacher-first-result', teacherPhase: 'first-result' }] };
  const spec = requestedSpeechCapture(item, raw, [...f.records, raw], [f.recording, recording], 'native');
  spec.speechWindow.sourceObservation = resolveExcerptAudio(raw, recording, f.resources);
  spec.speechWindow.documentKey = 'document';
  assert.equal(spec.action.id, 'run'); assert.equal(spec.action.waitForDemoResult, true);
  const state = { ...f.before, state: 'between', paused: false, progress: 1, score: 100 };
  assert.equal(validateSpeechCaptureStates({ ...state, epochMs: 1310 }, { ...state, epochMs: 1320 }, spec), true);
  const picture = { ...f.picture, phase: spec.phase, triggerActionId: 'run', triggerActionSha256: excerptSha256(spec.action),
    speechActionId: 'following', state, captureWindow: { beforeEpochMs: 1310, afterEpochMs: 1320 } };
  const clip = { ...f.clip, actionId: 'following', startedEpochMs: 1300, endedEpochMs: 1400 };
  assert.equal(validateSpeechCaptureWindow(picture, spec, clip, 'document'), true);
  picture.state = { ...state, auto: false };
  assert.throws(() => validateSpeechCaptureWindow(picture, spec, clip, 'document'), /teacher demonstration/);
});
test('opt-in waits for the actual selected PCM response; a declared path or changed bytes are insufficient', async () => {
  const f = teacherSpeechFixture(), resources = new Map(), loads = new Map();
  const pending = new Promise(resolve => setTimeout(() => { resources.set(f.recording.servedAudioPath, f.raw); resolve(); }, 1));
  loads.set(f.recording.servedAudioPath, pending);
  const observed = await observedSpeechPCM(f.records[3], f.recording, resources, loads);
  assert.equal(observed.bytesSha256, f.recording.wave.sha256);
  resources.set(f.recording.servedAudioPath, Buffer.from('different PCM'));
  await assert.rejects(observedSpeechPCM(f.records[3], f.recording, resources, loads), /PCM bytes/);
  await assert.rejects(observedSpeechPCM(f.records[3], f.recording, new Map(),
    new Map([[f.recording.servedAudioPath, Promise.resolve()]])), /no observed original PCM/);
});
