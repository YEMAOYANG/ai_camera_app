import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, realpath, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { observeCompositor } from '../demo_playback.mjs';
import { saveResultAudioFrames } from '../prepublish_gateway_preview.mjs';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==', 'base64');
const recording = { actionId: 'run', followingPath: '/original-result.wav', followingSha256: 'a'.repeat(64) };
const frame = ms => ({ ms, data: png.toString('base64'), receivedEpochMs: ms + 12 });
const classroom = { waitForFunction: async () => {}, evaluate: async fn => fn.length ? 1000 : {
  timeOriginMs: 900, sampledPerformanceEpochMs: 1012.5, sampledWallClockEpochMs: 1013,
} };
const observation = sceneId => ({ evidence: {
  binding: { classroomId: 'tbpub_' + 'a'.repeat(24), sceneId, actionId: 'run', releaseSha256: 'b'.repeat(64),
    contentSha256: 'c'.repeat(64), packageIdentitySha256: 'd'.repeat(64), runtimeHtmlSha256: 'e'.repeat(64),
    sourceReceiptSha256: 'f'.repeat(64), runtimeBuildId: 'actual-fixture-build' },
  audio: { path: recording.followingPath, sha256: recording.followingSha256, startedEpochMs: 1000,
    trustedPlaying: true, muted: false, playbackRate: 1 },
  order: { precedingEndedEpochMs: 500, firstSuccessEpochMs: 600, followingStartedEpochMs: 1000 },
  frameIdentity: { basis: 'observed-current-iframe', sceneId, actionId: 'run', documentKey: 'fixture-document', current: true, parentMatches: true },
  retention: { basis: 'observed', sceneId, documentKey: 'fixture-document', visible: true, resultHeld: true,
    observedFromEpochMs: 600, observedThroughEpochMs: 2000, invalidations: [] },
} });

async function workspace(run) {
  const previous = process.env.MIRA_TASK_TMPDIR;
  const directory = await mkdtemp(path.join(previous ?? os.tmpdir(), 'frame-diagnostics-'));
  process.env.MIRA_TASK_TMPDIR = directory;
  try { return await run(await realpath(directory)); }
  finally {
    if (previous === undefined) delete process.env.MIRA_TASK_TMPDIR;
    else process.env.MIRA_TASK_TMPDIR = previous;
    await rm(directory, { recursive: true, force: true });
  }
}

test('a wide callback gap retains numeric diagnostics, clocks and exact PNGs without automatically accepting image meaning', () => workspace(async directory => {
  const compositor = { frames: [frame(700), frame(960), frame(1040), frame(1100)],
    diagnostics: { receivedFrames: 7, acceptedFrames: 4, rejectedMetadataFrames: 2, rejectedNonIncreasingFrames: 1 } };
  const result = await saveResultAudioFrames(classroom, { id: 'wide' }, recording, compositor, observation('wide'));
  assert.equal(result.passed, false);
  assert.equal(result.captureComplete, true);
  assert.equal(result.status, 'semantic_review_required');
  assert.equal(result.startedEpochMs, 1000);
  assert.equal(result.captureCallbackSpanMs, 80);
  assert.equal(result.physicalPresentation, 'not-measured');
  assert.equal(result.maximumCompositorWindowMs, undefined);
  assert.equal(result.clock.audio.timeOriginMs, 900);
  assert.deepEqual(result.sampling.compositor, compositor.diagnostics);
  assert.deepEqual(result.frames.map(item => [item.phase, item.ms, item.relativeToAudioMs]),
    [['before', 960, -40], ['after', 1040, 40]]);
  for (const saved of result.frames) {
    assert.ok(saved.file.startsWith(directory + path.sep));
    assert.deepEqual(await readFile(saved.file), png);
    assert.equal(saved.sha256, createHash('sha256').update(png).digest('hex'));
    assert.equal((await stat(saved.file)).mode & 0o777, 0o600);
    assert.equal(saved.deliveryLagMs, 12);
  }
}));

test('a one-sided sample stays failed and saves only the available real frame', () => workspace(async () => {
  for (const [id, frames, expectedPhase] of [['before-only', [frame(980)], 'before'], ['after-only', [frame(1010)], 'after']]) {
    await assert.rejects(saveResultAudioFrames(classroom, { id }, recording, { frames }), error => {
      assert.match(error.message, /Missing compositor frames/);
      assert.equal(error.resultAudioFrames.passed, false);
      assert.equal(error.resultAudioFrames.captureCallbackSpanMs, null);
      assert.deepEqual(error.resultAudioFrames.frames.map(item => item.phase), [expectedPhase]);
      assert.equal(error.resultAudioFrames.sampling.bufferedFrames, 1);
      return true;
    });
  }
}));

test('nearest-before/first-after use completed captures and neither a short nor a wide gap bypasses image review', () => workspace(async () => {
  const accepted = await saveResultAudioFrames(classroom, { id: 'within' }, recording,
    { frames: [frame(800), frame(980), frame(1013), frame(1016)] }, observation('within'));
  assert.equal(accepted.passed, false);
  assert.equal(accepted.captureComplete, true);
  assert.equal(accepted.captureCallbackSpanMs, 33);
  assert.deepEqual(accepted.frames.map(item => item.ms), [980, 1013]);
  const outside = await saveResultAudioFrames(classroom, { id: 'outside' }, recording,
    { frames: [frame(980), frame(1014)] }, observation('outside'));
  assert.equal(outside.passed, false);
  assert.equal(outside.captureComplete, true);
  assert.equal(outside.captureCallbackSpanMs, 34);
  assert.equal(outside.frames.length, 2);
  const exact = await saveResultAudioFrames(classroom, { id: 'exact' }, recording,
    { frames: [frame(970), frame(988), frame(1000)] }, observation('exact'));
  assert.deepEqual(exact.frames.map(item => item.ms), [970, 988]);
  assert.equal(exact.frames[1].captureCompletedEpochMs, 1000);
}));

test('clock diagnostics retain only nearby actual samples without shifting compositor timestamps', () => workspace(async () => {
  const frames = Array.from({ length: 30 }, (_, index) => frame(500 + index * 40));
  const result = await saveResultAudioFrames(classroom, { id: 'nearby' }, recording, { frames }, observation('nearby'));
    assert.equal(result.captureCallbackSpanMs, 40);
    assert.equal(result.passed, false);
    assert.equal(result.captureComplete, true);
    assert.equal(result.sampling.firstBufferedEpochMs, 500);
    assert.equal(result.sampling.lastBufferedEpochMs, 1660);
    assert.deepEqual(result.sampling.nearestFrames.map(item => item.ms), [860, 900, 940, 980, 1020, 1060, 1100, 1140]);
    assert.equal(result.frames[0].ms, 980);
    assert.equal(result.frames[1].ms, 1020);
}));

test('the independent result screenshot cannot change the selected original compositor pair', () => workspace(async () => {
  const compositor = { frames: [frame(960), frame(1040)] };
  const result = await saveResultAudioFrames(classroom, { id: 'pair-first' }, recording, compositor, {
    ...observation('pair-first'),
    async captureVisual(onset) {
      assert.equal(onset, 1000);
      compositor.frames.push(frame(982), frame(995));
      return { passed: true };
    },
  });
  assert.deepEqual(result.frames.map(item => item.ms), [960, 1040]);
  assert.equal(result.visualAtOnset.passed, true);
  assert.equal(result.passed, false);
}));

test('the sampler counts rejected metadata, nonincreasing timestamps and ring eviction without synthesizing frames', async () => {
  let receive;
  const calls = [];
  const cdp = { on(name, callback) { assert.equal(name, 'Page.screencastFrame'); receive = callback; },
    async send(method, args) { calls.push({ method, args }); } };
  const capture = await observeCompositor({ newCDPSession: async () => cdp }, {});
  const emit = (timestamp, changes = {}) => receive({ data: png.toString('base64'), sessionId: calls.length,
    metadata: { timestamp, pageScaleFactor: 1, offsetTop: 0, scrollOffsetX: 0, scrollOffsetY: 0, ...changes } });
  emit(1);
  emit(2, { pageScaleFactor: 2 });
  emit(2, { scrollOffsetY: 1 });
  emit(NaN);
  emit(1);
  for (let index = 2; index <= 482; index++) emit(index);
  assert.equal(capture.diagnostics.receivedFrames, 486);
  assert.equal(capture.diagnostics.acceptedFrames, 482);
  assert.equal(capture.diagnostics.rejectedMetadataFrames, 3);
  assert.equal(capture.diagnostics.rejectedNonIncreasingFrames, 1);
  assert.equal(capture.diagnostics.evictedFrames, 2);
  assert.equal(capture.frames.length, 480);
  assert.equal(capture.frames[0].ms, 3000);
  assert.equal(capture.frames.at(-1).ms, 482000);
  assert.ok(capture.frames.every(item => Number.isFinite(item.receivedEpochMs)));
  assert.equal(calls.filter(item => item.method === 'Page.screencastFrameAck').length, 486);
  await capture.close();
  assert.equal(calls.at(-1).method, 'Page.stopScreencast');
});
