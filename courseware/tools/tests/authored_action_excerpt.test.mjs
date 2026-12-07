// Synthetic protocol tests. Nothing here is a Native or student receipt.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { access, chmod, link, lstat, mkdtemp, readFile, readdir, rm, utimes, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { runInNewContext } from 'node:vm';
import { bindExcerptTrace, createExcerptGuard, excerptSha256, resolveExcerptAudio, summarizeExcerptAudio, nativeMonotonicOffset,
  checkExcerptBrowserResources, materializeExcerptMedia, materializeVerifiedExcerptFile, installActionExcerptObserver, createExcerptFrameScope,
  readExcerptFrameTitle, validateExcerptPointerPair, bindLevelStepPicture } from '../authored_action_excerpt.mjs';
import { validateTrustedPointerTrace } from '../prevoice_native_preview.mjs';
import { requestedSpeechCapture, observedSpeechPCM, validateSpeechCaptureStates, validateSpeechCaptureWindow,
  readLateVisualPhase, sameLateVisualPhase, captureSpeechPicture } from '../authored_action_excerpt.mjs';

const hash = raw => createHash('sha256').update(raw).digest('hex');

test('the original speech frame checks its actual state before slow geometry and I/O can cross handoff', async () => {
  const ready = { documentKey: 'widget', epochMs: 110, state: 'between', level: 0,
    auto: true, autoLoop: true, paused: false, progress: 1, score: 0 };
  const spec = { teacherPhase: 'first-result', speechWindow: { documentKey: 'widget', playing: { epochMs: 100 } } };
  const png = Buffer.from('untouched compositor bytes');
  for (const earlyHandoff of [false, true]) {
    const events = [];
    let live = ready, frame = false, finishGeometry;
    const handoff = () => { live = { ...ready, epochMs: 935, state: 'play', auto: false, autoLoop: false, progress: 0 }; };
    const run = captureSpeechPicture(async () => {
      events.push(frame ? 'after' : 'before');
      return live;
    }, async () => {
      events.push('screenshot');
      frame = true;
      live = { ...ready, epochMs: 366 };
      if (earlyHandoff) handoff();
      return png;
    }, () => {
      events.push('geometry');
      return new Promise(resolve => {
        finishGeometry = () => { handoff(); resolve('bound geometry'); };
        queueMicrotask(finishGeometry);
      });
    }, async bytes => {
      assert.equal(bytes, png);
      events.push('persist');
    }, ready, spec);
    if (earlyHandoff) await assert.rejects(run, /actual first teacher demonstration/);
    else {
      const shot = await run;
      assert.equal(shot.after.epochMs, 366);
      assert.equal(shot.after.state, 'between');
      assert.equal(live.state, 'play');
      assert.equal(shot.bytes, png);
      assert.equal(shot.geometry, 'bound geometry');
    }
    assert.deepEqual(events, ['before', 'screenshot', 'after', 'geometry', 'persist']);
  }
});

test('late stages require the same player error hint or the visible next card on the trusted transition', () => {
  const state = { documentKey: 'game', state: 'play', epochMs: 60, level: 0, progress: 1,
    score: 10, failures: 2, auto: false, autoLoop: false, paused: false };
  const game = { level: 0, levelMisses: 2, bubbleObj: { kind: 'no', text: 'Original hint', t: .2, dur: 1.5 }, stars: [] };
  let button = null;
  const context = { window: { __miraExcerptRead: () => state, K: { game: { current: game }, log: [] } },
    document: { querySelector: () => button } };
  const read = phase => runInNewContext(`(${readLateVisualPhase.toString()})(${JSON.stringify(phase)})`, context);
  const hint = read('after-two-errors');
  const step = { before: { ...state, failures: 1 }, after: { ...state, epochMs: 55 } };
  sameLateVisualPhase(hint, hint, 'after-two-errors', step);
  assert.throws(() => sameLateVisualPhase(hint, { ...hint, hint: { ...hint.hint, text: 'Different hint' } },
    'after-two-errors', step), /current second-error hint/);
  game.bubbleObj.t = 1.45;
  assert.equal(read('after-two-errors'), null);
  state.state = 'between';
  game.stars[0] = 2;
  context.window.K.log.push('win:1:2');
  assert.equal(read('level-complete'), null, 'A first result before the button is not a late visual state');
  button = { disabled: false, checkVisibility: () => true, getBoundingClientRect: () => ({ width: 44 }) };
  const late = read('level-complete');
  const win = { before: { ...state, state: 'play', progress: 0 }, after: { ...state, epochMs: 55 } };
  sameLateVisualPhase(late, late, 'level-complete', win);
  assert.throws(() => sameLateVisualPhase(late, { ...late, state: { ...late.state, level: 1 } },
    'level-complete', win), /state changed/);
});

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

function crossDocumentClockFixture() {
  const f = fixture();
  const handoff = { id: 'handoff', type: 'widget_setState', state: { demo: false, pause: false } };
  f.scene.actions.push(handoff);
  f.records.push({ ...f.records[0], epochMs: 1118, message: { type: 'SET_WIDGET_STATE', state: handoff.state } });
  const counts = new Map();
  for (const row of f.records) {
    if (row.kind === 'audio') Object.assign(row, { fromChild: false, documentKey: 'native' });
    const originMs = row.fromChild ? 990 : row.timeOriginMs;
    const monotonicMs = row.epochMs - originMs;
    // The child's original epoch lags the Native epoch by 5ms.
    const offset = originMs + (row.fromChild ? 5 : 0);
    const sequence = (counts.get(row.documentKey) ?? 0) + 1;
    counts.set(row.documentKey, sequence);
    row.orderClock = { originMs, monotonicMs, wallMs: offset + monotonicMs, sequence,
      anchor: [1, 2].map(ms => ({ wallMs: offset + ms, beforeMs: ms - 0.05, afterMs: ms + 0.05 })) };
  }
  f.bind = () => bindExcerptTrace(f.scene, 4, [...f.records].reverse(), [f.recording], 'document', f.resources, 'native');
  return f;
}

test('two independently sampled clocks preserve actual cross-document handoff despite inverted raw epoch', () => {
  const f = crossDocumentClockFixture();
  const observed = f.bind().actionTrace.slice(-2).map(row => row.observed);
  assert.deepEqual(observed.map(row => [row.orderDocumentKey, row.epochMs]), [['native', 1120], ['document', 1118]]);
});

test('calibration rejects real early handoff, ambiguous overlap, corrupt clocks and same-document reorder', () => {
  for (const [mutate, error] of [
    [row => { row.epochMs -= 5; row.orderClock.monotonicMs -= 5; row.orderClock.wallMs -= 5; }, /message order/],
    [row => { row.epochMs -= 3; row.orderClock.monotonicMs -= 3; row.orderClock.wallMs -= 3; }, /order is unresolved/],
    [row => { row.orderClock.wallMs += 5; }, /wall clock changed/],
    [row => { row.orderClock.anchor[1].wallMs += 3; }, /wall clock changed/],
    [row => { row.orderClock.sequence = 1; }, /document observation order changed/],
    [row => { delete row.orderClock; }, /uncalibrated/],
  ]) {
    const f = crossDocumentClockFixture();
    mutate(f.records.at(-1));
    assert.throws(f.bind, error);
  }
  const f = crossDocumentClockFixture();
  f.records[0].message = f.records[1].message;
  assert.throws(f.bind, /message order/);
});

test('private frame clock requires independent round-trip bounds before using the Native monotonic timeline', () => {
  const f = crossDocumentClockFixture();
  const samples = Array.from({ length: 12 }, (_, index) => ({ id: index + 1, childKey: 'document',
    parentKey: 'native', childSentMs: index + 51, childReceivedMs: index + 51.2,
    parentReceivedMs: index + 36.1, parentSentMs: index + 36.1 }));
  for (const row of f.records) {
    delete row.orderClock.anchor;
    delete row.orderClock.wallMs;
  }
  const bind = () => bindExcerptTrace(f.scene, 4, f.records, [f.recording], 'document', f.resources, 'native', [], samples, 'test-channel');
  assert.ok(bind().playback.passed);
  assert.throws(() => nativeMonotonicOffset(samples.slice(1), 'document', 'native'), /incomplete/);
  assert.throws(() => nativeMonotonicOffset(samples, 'other', 'native'), /changed/);
  const handoff = f.records.at(-1);
  handoff.epochMs -= 3;
  handoff.orderClock.monotonicMs -= 3;
  assert.throws(bind, /order is unresolved/);
  const ended = f.records.at(-2);
  ended.nativeEndMarker = { channelId: 'test-channel', clipId: ended.clipId, nativeDocumentKey: ended.documentKey,
    nativeSequence: ended.orderClock.sequence, nativeMonotonicMs: ended.orderClock.monotonicMs };
  handoff.messageIsTrusted = true;
  handoff.orderClock.sequence += 1;
  handoff.priorNativeEndMarker = { ...ended.nativeEndMarker, childDocumentKey: handoff.documentKey,
    childSequence: handoff.orderClock.sequence - 1, childMonotonicMs: handoff.orderClock.monotonicMs };
  const proven = bind().actionTrace.slice(-2);
  assert.equal(proven[0].observed.clipId, ended.clipId);
  assert.deepEqual(proven[1].observed.priorNativeEndMarker, handoff.priorNativeEndMarker);
  const marker = handoff.priorNativeEndMarker;
  for (const wrong of [{ channelId: 'old-channel' }, { clipId: 'other' }, { nativeDocumentKey: 'other' }, { childDocumentKey: 'other' },
    { nativeSequence: ended.orderClock.sequence - 1 }, { childSequence: handoff.orderClock.sequence },
    { childMonotonicMs: handoff.orderClock.monotonicMs + 0.1 },
    { childMonotonicMs: handoff.orderClock.monotonicMs - 2 }]) {
    handoff.priorNativeEndMarker = { ...marker, ...wrong };
    assert.throws(bind, /order is unresolved/);
  }
  handoff.priorNativeEndMarker = marker;
  handoff.messageIsTrusted = false;
  assert.throws(bind, /order is unresolved/);
  handoff.messageIsTrusted = true;
  handoff.epochMs -= 2;
  handoff.orderClock.monotonicMs -= 2;
  marker.childMonotonicMs -= 2;
  assert.throws(bind, /message order/);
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

const unsupported = () => { throw Object.assign(new Error('force-clone unavailable'), { code: 'ENOSYS' }); };

test('Darwin force-clone fallback calls native clonefile without writing a byte-copy fallback', {
  skip: process.platform !== 'darwin',
}, async t => {
  const python = path.resolve('backend/.venv/bin/python');
  try { await access(python); } catch { t.skip('Backend Python environment is unavailable'); return; }
  await aliasFixture(async ({ root, input, names, bytes }) => {
    const source = input.mediaSources[names[1]], dated = new Date(1700000000123);
    await chmod(source, 0o640); await utimes(source, dated, dated);
    const before = await lstat(source, { bigint: true });
    input.options = { clonePython: python };
    const materialized = [];
    const result = await materializeExcerptMedia(input, path.join(root, 'native'), {
      copy: unsupported, write: () => assert.fail('native clonefile may not use byte-copy fallback'),
      onMaterialized: row => materialized.push(row),
    });
    assert.deepEqual(materialized, [{ cloned: true, byteSize: bytes.length }]);
    const target = result.physical[0].destination;
    const observed = await lstat(target, { bigint: true });
    assert.equal(observed.dev, before.dev);
    assert.notEqual(observed.ino, before.ino);
    assert.equal(Number(observed.mode & 0o7777n), 0o666 & ~process.umask());
    assert.deepEqual(await readFile(target), bytes);
    await writeFile(target, Buffer.from('changed cloned destination'));
    assert.deepEqual(await readFile(source), bytes);
    const after = await lstat(source, { bigint: true });
    assert.equal(after.mode, before.mode);
    assert.equal(after.mtimeNs, before.mtimeNs);
  });
});

test('native clone failures only fall back when unsupported and no output was left', async () => {
  await aliasFixture(async ({ root, input, names, bytes }) => {
    const source = input.mediaSources[names[1]];
    const ordinary = path.join(root, 'ordinary');
    assert.equal(await materializeVerifiedExcerptFile(source, ordinary, bytes, {
      copy: unsupported, nativeClone: async () => false,
    }), false);
    assert.deepEqual(await readFile(ordinary), bytes);
    await assert.rejects(materializeVerifiedExcerptFile(source, path.join(root, 'too-little-space'), bytes, {
      copy: unsupported, nativeClone: async () => false,
      beforeOrdinaryCopy: () => { throw new Error('full copy budget does not fit'); },
      write: () => assert.fail('ordinary copy attempted before its budget was checked'),
    }), /full copy budget/);
    for (const [index, nativeClone, expected] of [
      [1, async () => { throw new Error('permission denied'); }, /permission denied/],
      [2, async (src, dest) => { await writeFile(dest, bytes); return false; }, /left an output/],
      [3, async (src, dest) => { await link(src, dest); return true; }, /independent inode/],
    ]) {
      await assert.rejects(materializeVerifiedExcerptFile(source, path.join(root, 'fail-' + index), bytes,
        { copy: unsupported, nativeClone, write: () => assert.fail('unsafe ordinary copy') }), expected);
    }
  });
});

test('only genuine clone counts permit using observed allocation instead of the full ordinary-copy budget', () => {
  const floor = 5 * 1024 ** 3, mediaBytes = 21 * 1024 ** 2;
  const lessThanFullCopy = floor + 16 * 1024 ** 2;
  assert.equal(checkExcerptBrowserResources(lessThanFullCopy, floor + 4096,
    { fallbackFiles: 0, clonedFiles: 173, mediaBytes }).budgetBasis, 'actual-force-clone-materialization');
  assert.throws(() => checkExcerptBrowserResources(lessThanFullCopy, floor + 4096,
    { fallbackFiles: 1, clonedFiles: 172, mediaBytes }), /full original media budget/);
});

test('original 51323 failed shot cannot borrow the preceding trusted touch pairs', async () => {
  const raw = JSON.parse(await readFile(new URL('./fixtures/marble_touch_failure_51323.json', import.meta.url), 'utf8'));
  assert.deepEqual(raw.completedGestures.map(row => row.input), ['action', 'left', 'left']);
  for (const row of raw.completedGestures) assert.ok(validateTrustedPointerTrace(row.events));
  assert.equal(raw.failedAttempt.persistedEventPair, null);
  assert.throws(() => validateExcerptPointerPair({ documentKey: raw.failedAttempt.documentKey,
    events: raw.failedAttempt.persistedEventPair ?? [] }, raw.failedAttempt.documentKey), /trusted touch down\/up/);

  const scope = 'live-document';
  const down = { type: 'pointerdown', trusted: true, pointerType: 'touch', pointerId: 42, ms: 1 };
  const up = { ...down, type: 'pointerup', ms: 80 };
  assert.deepEqual(validateExcerptPointerPair({ documentKey: scope, events: [down, up] }, scope), { down, up });
  for (const events of [[down], [up], [up, down], [down, { ...up, pointerId: 41 }],
    [down, { ...up, trusted: false }], [down, { ...up, type: 'pointercancel' }, up]]) {
    assert.throws(() => validateExcerptPointerPair({ documentKey: scope, events }, scope));
  }
  assert.throws(() => validateExcerptPointerPair({ documentKey: 'different', events: [down, up] }, scope),
    /document changed/);
});

function mediaObserverFixture({ observerOptions = {}, fetch, origin, parentWindow = {}, childWindow } = {}) {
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
  const output = [], queued = [], messages = [];
  const context = { HTMLAudioElement: Audio, HTMLMediaElement: Media, URL: LocalURL, Response,
    Blob: class {}, fetch, origin, btoa: value => Buffer.from(value, 'binary').toString('base64'),
    crypto: { randomUUID: () => 'fixture-' + ++id },
    performance: { timeOrigin: 1000, now: () => clock }, navigator: {}, parent: parentWindow,
    document: { addEventListener() {}, querySelectorAll: selector => selector === 'iframe'
      ? childWindow ? [{ contentWindow: childWindow }] : []
      : [{ checkVisibility: () => true, getAttribute: () => scene }] },
    addEventListener(type, listener) { if (type === 'message') messages.push(listener); },
    queueMicrotask: task => queued.push(task),
    MutationObserver: class { observe() {} }, setInterval() {},
    __miraExcerptEvent: async row => { output.push(structuredClone(row)); } };
  context.window = context;
  runInNewContext('(' + installActionExcerptObserver.toString() + ')('
    + JSON.stringify({ messageTypes: {}, targets: [], ...observerOptions }) + ')', context);
  return { Audio, output, clock: value => { clock = value; }, scene: value => { scene = value; },
    setGame: current => { context.K = { game: { current, status: () => ({ misses: 0, levels: 3 }) }, log: [] }; },
    readGame: () => context.__miraExcerptRead(),
    runQueued: () => queued.splice(0).forEach(task => task()),
    message: (source, data, isTrusted = true) => messages.forEach(listener => listener({ source, data, isTrusted })) };
}

test('observer counts the approved maze exit after the three route awards, unlike a platform route or marble queue', async () => {
  const templateSource = await readFile(new URL('../../kit/game_templates/bubbleMaze.js', import.meta.url), 'utf8');
  const templates = {};
  runInNewContext(templateSource, { K: { gameTemplates: templates },
    Classic: { create: (_config, logic) => logic, ease: (_from, to) => to } });
  const logic = templates.bubbleMaze({});
  const level = { route: ['1', '2', '3'], step: 0.2, map: ['#######', '#S123E#', '#######', '#######'] };
  logic.validate(level);
  const world = logic.reset(level);
  const data = { level, w: world, progress: 0, total: 0, end: 0 };
  const observer = mediaObserverFixture({
    observerOptions: { observeLevelSequence: true, observeExtendedPlayerEvidence: true },
  });
  observer.setGame({ state: 'play', level: 0, auto: false, stars: [], data });
  const move = { press: () => false, held: dir => dir === 'right' };
  const feedback = { move() {}, fx() {}, award() {
    if (++data.progress === logic.goal(level)) data.end = 0.44;
  } };
  for (let i = 0; i < 3; i++) logic.update(world, level, move, 0.2, feedback);
  const beforeExit = observer.readGame();
  assert.deepEqual([beforeExit.progress, beforeExit.roundIndex, beforeExit.roundCount, beforeExit.completionPending],
    [3, 3, 4, false]);
  logic.update(world, level, move, 0.2, feedback);
  const atExit = observer.readGame();
  assert.equal(world.map[world.y][world.x], 'E');
  assert.deepEqual([atExit.progress, atExit.roundIndex, atExit.roundCount, atExit.completionPending],
    [4, 4, 4, true]);

  data.level = { route: ['landing-a', 'landing-b', 'landing-c'] };
  data.w = { i: 3 };
  assert.equal(observer.readGame().roundCount, 3);
  data.level = { queue: [1, 2, 3], map: level.map };
  data.w = world;
  assert.equal(observer.readGame().roundCount, 3);
  data.level = { ...level, map: ['#######', '#S123.#', '#######', '#######'] };
  assert.equal(observer.readGame().roundCount, 3);
});

test('observer emits a marker from trusted Native end and preserves actual child command delivery', async () => {
  const channel = 'test-posted-message-channel', messagesForChild = [];
  const childWindow = { postMessage: data => messagesForChild.push(data) };
  const parent = mediaObserverFixture({ childWindow, observerOptions: { frameSyncNonce: channel } });
  const parentWindow = { postMessage: data => parent.message(childWindow, data) };
  const child = mediaObserverFixture({ parentWindow, observerOptions: { frameSyncNonce: channel,
    messageTypes: { highlight: 'HIGHLIGHT_ELEMENT' } } });
  child.runQueued();
  child.message(parentWindow, messagesForChild.shift());
  const audio = new parent.Audio();
  await audio.play();
  audio.dispatch('ended', false);
  assert.equal(messagesForChild.length, 0);
  parent.clock(4000);
  audio.dispatch('ended');
  const packet = messagesForChild.shift();
  const command = { type: 'HIGHLIGHT_ELEMENT', target: '#target' };
  child.message(parentWindow, packet, false);
  child.message(parentWindow, command);
  assert.equal(child.output.at(-1).priorNativeEndMarker, undefined, 'synthetic message cannot create a marker');
  child.clock(2000);
  child.message(parentWindow, packet);
  child.message(parentWindow, command);
  const observed = child.output.at(-1);
  assert.deepEqual(observed.message, command);
  assert.equal(observed.messageIsTrusted, true);
  const recordedMarker = parent.output.at(-1).nativeEndMarker;
  assert.deepEqual({ ...packet.nativeEndMarker }, recordedMarker);
  assert.equal(observed.priorNativeEndMarker.clipId, recordedMarker.clipId);
  assert.ok(observed.priorNativeEndMarker.childSequence < observed.orderClock.sequence);
});
test('observer reads a missed same-document opaque WAV once at trusted playback', async () => {
  const source = 'blob:null/12345678-1234-1234-1234-123456789abc';
  const raw = Uint8Array.of(1, 2, 3), fetched = [];
  const f = mediaObserverFixture({ observerOptions: { opaqueWavByteSizes: [raw.length] }, origin: 'null',
    fetch: async url => {
      fetched.push(url);
      return { url, status: 200, headers: new Headers({ 'content-length': '3', 'content-type': 'audio/wav' }),
        arrayBuffer: async () => raw.buffer };
    } });
  const a = new f.Audio();
  a.src = a.currentSrc = source;
  await a.play();
  a.dispatch('playing', false);
  assert.deepEqual(fetched, []);
  a.dispatch('playing');
  a.dispatch('ended');
  await new Promise(setImmediate);
  assert.deepEqual(fetched, [source]);
  for (const row of f.output.filter(row => row.event.trusted)) {
    assert.equal(row.src, source);
    assert.equal(row.embeddedBytes, Buffer.from(raw).toString('base64'));
  }
});

test('opaque WAV fallback refuses foreign origins and unexpected byte lengths or MIME', async () => {
  const source = 'blob:null/12345678-1234-1234-1234-123456789abc';
  for (const [origin, length, mime] of [['http://localhost', 3, 'audio/wav'], ['null', 4, 'audio/wav'],
    ['null', 3, 'application/octet-stream']]) {
    let requests = 0;
    const f = mediaObserverFixture({ observerOptions: { opaqueWavByteSizes: [3] }, origin,
      fetch: async url => {
        requests++;
        return { url, status: 200, headers: new Headers({ 'content-length': String(length), 'content-type': mime }),
          arrayBuffer: async () => assert.fail('refused bytes must not be read') };
      } });
    const a = new f.Audio();
    a.src = a.currentSrc = source;
    await a.play();
    a.dispatch('playing');
    await new Promise(setImmediate);
    assert.equal(f.output.at(-1).embeddedBytes, undefined);
    assert.equal(requests, origin === 'null' ? 1 : 0);
  }
});

test('event frame lookup reuses only the checked frame and document, while snapshots read the current title', async () => {
  let title = 'Interactive Scene target', reads = 0, disposals = 0;
  const frame = { async frameElement() {
    reads++;
    return { getAttribute: async key => { assert.equal(key, 'title'); return title; },
      dispose: async () => { disposals++; } };
  } };
  const sameScene = createExcerptFrameScope('target');
  assert.deepEqual(await Promise.all([sameScene(frame, 'before'), sameScene(frame, 'before')]), [true, true]);
  assert.equal(reads, 1);
  title = 'Interactive Scene other';
  assert.equal(await readExcerptFrameTitle(frame), title, 'Snapshot checks the current frame owner independently');
  assert.equal(await sameScene(frame, 'after'), false, 'Navigation replaces document authorization');
  assert.equal(await sameScene({ ...frame }, 'after'), false, 'A different frame gets independently checked');
  assert.equal(await createExcerptFrameScope('other')(frame, 'after'), true, 'Scene lookup is scoped to its expected title');
  assert.equal(await sameScene(frame, ''), false);
  assert.equal(reads, 5);
  assert.equal(disposals, reads);
});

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

test('stepVoiceLead picture is wholly bound to the same original PCM, world and live progress', () => {
  const documentKey = 'game-doc', timeOriginMs = 1000, epochMs = 1095;
  const state = { documentKey, timeOriginMs, state: 'play', level: 0, progress: 2, roundIndex: 2,
    auto: false, autoLoop: false, paused: false, documentVisible: true };
  const cue = { level: 0, source: { cueId: 'route-exit', actionId: 'route-18' },
    signal: { state, epochMs, timeOriginMs, documentKey }, playing: { epochMs: 1090 },
    ended: { epochMs: 1300 }, sourceObservation: { bytesSha256: 'd'.repeat(64) } };
  const picture = { phase: 'level-step-cue', captureId: 'actual-picture', documentKey,
    speechActionId: cue.source.actionId, recordingSha256: cue.sourceObservation.bytesSha256,
    levelStep: { level: 0, progress: 2, cueId: cue.source.cueId, signalEpochMs: epochMs, documentKey, timeOriginMs,
      before: { ...state, epochMs: 1100 }, after: { ...state, epochMs: 1200 }, profile: { passed: true } },
    captureWindow: { beforeEpochMs: 1100, afterEpochMs: 1200 } };
  assert.equal(bindLevelStepPicture(picture, cue), 'actual-picture');
  assert.throws(() => bindLevelStepPicture({ ...picture, phase: 'level-entry-cue' },
    { ...cue, role: 'entry' }), /Original step picture/);
  for (const bad of [
    { ...picture, recordingSha256: 'e'.repeat(64) },
    { ...picture, captureWindow: { beforeEpochMs: 1100, afterEpochMs: 1301 } },
    { ...picture, levelStep: { ...picture.levelStep, level: 1 } },
    { ...picture, levelStep: { ...picture.levelStep, before: { ...picture.levelStep.before, auto: true } } },
    { ...picture, levelStep: { ...picture.levelStep, after: { ...picture.levelStep.after, documentKey: 'old' } } },
  ]) assert.throws(() => bindLevelStepPicture(bad, cue), /Original step picture/);
});

test('level entry picture is bound at zero progress only during the selected natural clip', () => {
  const state = { documentKey: 'current', timeOriginMs: 1000, documentVisible: true,
    state: 'play', level: 1, progress: 0, roundIndex: 0, auto: false, autoLoop: false, paused: false };
  const cue = { role: 'entry', level: 1, source: { cueId: 'second-goal', actionId: 'voice-second' },
    signal: { ...state, state, epochMs: 1050 }, playing: { epochMs: 1040 }, ended: { epochMs: 1250 },
    sourceObservation: { bytesSha256: 'a'.repeat(64) } };
  const picture = { phase: 'level-entry-cue', captureId: 'entry-picture', documentKey: 'current',
    speechActionId: 'voice-second', recordingSha256: 'a'.repeat(64),
    captureWindow: { beforeEpochMs: 1051, afterEpochMs: 1060 },
    levelStep: { ...state, cueId: 'second-goal', signalEpochMs: 1050,
      before: { ...state, epochMs: 1051 }, after: { ...state, epochMs: 1060 }, profile: { passed: true } } };
  assert.equal(bindLevelStepPicture(picture, cue), 'entry-picture');
  assert.throws(() => bindLevelStepPicture({ ...picture, phase: 'level-step-cue' }, cue), /not wholly inside/);
  assert.throws(() => bindLevelStepPicture(picture, { ...cue, ended: { epochMs: 1055 } }), /not wholly inside/);
});

test('falling-tile observation follows the approved world from zero through the final tile', async () => {
  const template = await readFile(new URL('../../kit/game_templates/fallingTiles.js', import.meta.url), 'utf8');
  const templates = {};
  runInNewContext(template, { K: { gameTemplates: templates },
    Classic: { create: (_config, logic) => logic, match: (a,b,l) => l.pairs.some(pair => pair[0] === a && pair[1] === b),
      ease: (_from,to) => to } });
  const logic = templates.fallingTiles({});
  const level = { pieces: ['a','b'], bottom: [null, 7, null, null, 6, 9], pairs: [['a',7], ['b',6]], interval: 1 };
  const data = { level, w: logic.reset(level), progress: 0, total: 0, end: 0 };
  const observer = mediaObserverFixture({ observerOptions: { observeLevelSequence: true,
    observeExtendedPlayerEvidence: true, observeFallingTiles: true } });
  observer.setGame({ state: 'play', level: 0, auto: false, stars: [], data });
  const check = i => {
    const state = observer.readGame();
    assert.deepEqual([state.progress, state.roundIndex, state.roundCount], [i,i,2]);
    assert.deepEqual([...state.fallingTileRound.pieces], ['a','b']);
  };
  check(0);
  const input = { press: key => key === 'action', held: () => false };
  const feedback = { move() {}, fx() {}, drop() {}, award() { data.progress++; } };
  logic.update(data.w, level, input, .1, feedback);
  check(1);
  logic.update(data.w, level, input, .2, feedback);
  data.w.x = 3;
  logic.update(data.w, level, input, .1, feedback);
  check(2);
  data.w.i = 3;
  assert.equal(observer.readGame().roundIndex, undefined);
  data.w.i = 2;
  data.w.level = { ...level };
  assert.equal(observer.readGame().fallingTileRound, undefined);
});
