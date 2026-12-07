import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { runInNewContext } from 'node:vm';
import { installActionExcerptObserver, validateTaskReplay } from '../authored_action_excerpt.mjs';

const hash = b => createHash('sha256').update(b).digest('hex');
function fixture() {
  const bytes = Buffer.alloc(16044); bytes.write('RIFF'); bytes.writeUInt32LE(16036, 4);
  bytes.write('WAVEfmt ', 8); bytes.writeUInt32LE(16, 16); bytes.writeUInt16LE(1, 20);
  bytes.writeUInt16LE(1, 22); bytes.writeUInt32LE(16000, 24); bytes.writeUInt32LE(32000, 28);
  bytes.writeUInt16LE(2, 32); bytes.writeUInt16LE(16, 34); bytes.write('data', 36); bytes.writeUInt32LE(16000, 40);
  const sha256 = hash(bytes), url = '/api/classroom-media/fixture/audio/' + sha256 + '.wav';
  const spec = { handoffActionId: 'hand', handoffOrdinal: 7, handoffSha256: 'a'.repeat(64),
    goalActionId: 'goal', goalOrdinal: 8, goalSha256: 'b'.repeat(64), cueId: 'current-goal' };
  const state = epochMs => ({ documentKey: 'game-doc', timeOriginMs: 1000, epochMs, state: 'play',
    level: 0, auto: false, autoLoop: false, paused: false, progress: 0, score: 0, failures: 0,
    stars: [], cueId: spec.cueId, cueStatus: 'ready', cueBasis: 'last-observed-game-cue' });
  const events = [{ type: 'playing', ms: 200, time: 0, duration: .5, rate: 1, muted: false, trusted: true },
    { type: 'ended', ms: 700, time: .5, duration: .5, rate: 1, muted: false, trusted: true }];
  const audio = index => ({ kind: 'audio', clipId: 'one-clip', src: 'http://127.0.0.1' + url,
    mappedSource: 'http://127.0.0.1' + url, documentKey: 'game-doc', fromChild: true,
    timeOriginMs: 1000, epochMs: 1000 + events[index].ms, initialTime: 0,
    event: events[index], events: events.slice(0, index + 1), interrupted: false });
  const box = { left: 10, top: 10, width: 48, height: 48 };
  const points = [[34,34],[22,22],[46,22],[22,46],[46,46],[11,34],[57,34],[34,11],[34,57]]
    .map(([x,y])=>({x,y}));
  const value = { sceneId: 'scene-play', source: spec, goalEndedEpochMs: 1000,
    before: state(1100), after: state(1800), control: { name: '重听老师', unique: true, enabled: true,
      point: { x: 34, y: 34 }, geometry: { bounds: box, visible: box,
        samplePointsHit: true, samplePoints: points } },
    inputTrace: ['pointerdown', 'pointerup', 'click'].map((type, i) => ({ kind: 'replay-input',
      documentKey: 'game-doc', fromChild: true, epochMs: 1110 + i * 10,
      event: { type, ms: 110 + i * 10, trusted: true, pointerType: 'touch', label: '重听老师' } })),
    cueTrace: [{ kind: 'replay-cue', fromChild: true, documentKey: 'game-doc', cueId: spec.cueId,
      status: 'playing', epochMs: 1210, state: state(1210) }, { kind: 'replay-cue', fromChild: true,
      documentKey: 'game-doc', cueId: spec.cueId, status: 'ready', epochMs: 1710, state: state(1710) }],
    audioRows: [audio(0), audio(1)], stateTrace: [], invalidations: [] };
  return { value, spec, recording: { actionId: 'goal', actionSha256: spec.goalSha256,
    audioPath: '/api/classroom-media/source/media/goal-' + sha256 + '.wav', servedAudioPath: url,
    wave: { sha256 }, pcm: { durationMs: 500 } }, goal: { sourceDocumentKey: 'game-doc',
      startedEpochMs: 500, endedEpochMs: 1000, events: [{type:'playing',trusted:true,ms:-500}] },
    resources: new Map([[url, bytes]]) };
}

test('one trusted public replay keeps the original goal and zero state', () => {
  const f = fixture(), result = validateTaskReplay(f.value, f.spec, f.recording, f.goal, f.resources);
  assert.equal(result.passed, true); assert.equal(result.clip.endedEpochMs, 1700);
  assert.equal(result.clip.sha256, f.recording.wave.sha256);
});

test('wrong cue, source, document, input, geometry, reset or truncated end cannot pass', () => {
  for (const change of [
    f => { f.value.after.progress = 1; }, f => { f.value.after.documentKey = ''; },
    f => { f.value.inputTrace[0].event.trusted = false; },
    f => { f.value.inputTrace.push(structuredClone(f.value.inputTrace[2])); },
    f => { f.value.control.geometry.visible.width = 43; },
    f => { f.value.control.geometry.samplePoints = Array(9).fill({x:34,y:34}); },
    f => { f.value.cueTrace[0].cueId = 'wrong-goal'; },
    f => { f.resources.set(f.recording.servedAudioPath, Buffer.from('wrong PCM')); },
    f => { f.value.audioRows.pop(); }, f => { f.goal.endedEpochMs = 1200; },
    f => { f.value.stateTrace.push({ kind: 'native-message', documentKey: 'game-doc' }); },
    f => { f.value.invalidations.push({ reason: 'hidden' }); },
    f => { f.value.audioRows[1].documentKey = 'other-doc'; },
    f => { f.value.audioRows[0].actionId = 'wrong'; },
    f => { f.value.audioRows[0].sceneId = 'wrong'; },
    f => { f.value.audioRows[0].epochMs += 1; },
    f => { f.value.audioRows.forEach(row => { row.timeOriginMs = 2000; }); },
    f => { f.value.audioRows[0].fromChild = false; },
    f => { f.value.cueTrace[0].state.progress = 1; },
    f => { f.value.cueTrace[0].sceneId = 'wrong'; },
    f => { f.value.inputTrace[0].sceneId = 'wrong'; },
    f => { f.value.cueTrace[0].actionId = null; },
    f => { f.value.inputTrace[0].message = {actionId:''}; },
  ]) {
    const f = fixture(); change(f);
    assert.throws(() => validateTaskReplay(f.value, f.spec, f.recording, f.goal, f.resources));
  }
});

test('Native navigation before the current game is not replay input; actual child scope remains strict', () => {
  const documentListeners = new Map(), output = [];
  let sceneId = 'scene-before-navigation', now = 10;
  class Media { play() { return Promise.resolve(); } }
  class LocalURL extends URL { static createObjectURL() { return 'blob:fixture'; } }
  const context = { HTMLMediaElement: Media, HTMLAudioElement: Media, URL: LocalURL,
    Response: class { async blob() { return null; } }, Blob: class {}, parent: {}, navigator: {},
    performance: { timeOrigin: 1000, now: () => now }, crypto: { randomUUID: () => 'game-doc' },
    document: { addEventListener(type, listener) { documentListeners.set(type, listener); },
      querySelectorAll: () => [{ checkVisibility: () => true, getAttribute: () => sceneId }] },
    addEventListener() {}, MutationObserver: class { observe() {} }, setInterval() {},
    __miraExcerptEvent: async row => { output.push(structuredClone(row)); } };
  context.window = context;
  runInNewContext('(' + installActionExcerptObserver.toString()
    + ')({messageTypes:{},targets:[],observeTaskReplay:true})', context);
  const dispatch = (type, label) => documentListeners.get(type)({ type, isTrusted: true,
    pointerType: 'touch', target: { closest: () => ({ getAttribute: () => label }) } });
  for (const type of ['pointerdown', 'pointerup', 'click']) dispatch(type, 'Toggle sidebar');
  assert.deepEqual(output, [], 'Native old-scene navigation must not invalidate a future game');
  const f = fixture();
  context.K = { game: { current: { state: 'play', level: 0, auto: false, autoLoop: false,
    paused: false, data: { progress: 0, total: 0 }, stars: [] }, status: () => ({ misses: 0 }) } };
  const gameInputs = () => {
    output.length = 0;
    ['pointerdown', 'pointerup', 'click'].forEach((type, i) => { now = 110 + i * 10; dispatch(type, '重听老师'); });
    return output.map(row => ({ ...row, fromChild: true }));
  };
  sceneId = f.value.sceneId; f.value.inputTrace = gameInputs();
  assert.equal(validateTaskReplay(f.value, f.spec, f.recording, f.goal, f.resources).passed, true);
  sceneId = 'wrong-child-scene'; f.value.inputTrace = gameInputs();
  assert.throws(() => validateTaskReplay(f.value, f.spec, f.recording, f.goal, f.resources), /Explicit replay scene/);
});
