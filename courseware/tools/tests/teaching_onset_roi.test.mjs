import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { activeCaptureNearOnset, measureTeachingOnsetChecks, observeTeachingOnsetRoi, planTeachingOnsetRoi, readTrustedTeachingOnset, stableSpotlight, teachingOnsetWaitMs } from '../teaching_onset_roi.mjs';
import { voicedCriticalRoiPlans } from '../prepublish_gateway_preview.mjs';

const selection = { sceneId: 'scene-2', speechId: 'speech-2', checkId: 'diagram' };
const check = { id: 'diagram', sceneId: 'scene-2', targetId: 'image_picture' };
const clip = { actionId: 'speech-2', audioPath: '/original.wav', sha256: 'a'.repeat(64) };
const entry = { scene: { id: 'scene-2', actions: [
  { id: 'light-1', type: 'spotlight', elementId: 'image_picture' },
  { id: 'speech-2', type: 'speech' },
] }, clips: [clip] };

test('onset diagnostics are opt-in and require the exact preceding image spotlight and original WAV', () => {
  assert.equal(planTeachingOnsetRoi(undefined, [entry], [check]), null);
  assert.deepEqual(planTeachingOnsetRoi(selection, [entry], [check]),
    { sceneId: 'scene-2', check, clip, spotlightActionId: 'light-1' });
  assert.throws(() => planTeachingOnsetRoi(selection, [entry], [{ ...check, targetId: 'text_point-1' }]),
    /spotlit immediately/);
  assert.throws(() => planTeachingOnsetRoi(selection, [entry], [{ ...check, sceneId: 'scene-3' }]),
    /spotlit immediately/);
  assert.throws(() => planTeachingOnsetRoi(selection,
    [{ ...entry, clips: [clip, { ...clip, actionId: 'speech-4' }] }], [check]), /one original speech/);
});

test('a combined preview relocates just the named check and rejects ambiguous or mismatched maps', () => {
  const left = { ...check, id: 'left', targetId: 'image_left' };
  const unrelated = { ...left, id: 'other', sceneId: 'scene-3' };
  const mapping = { ...selection, precedingWavMs: [] };
  const plan = voicedCriticalRoiPlans([mapping], [entry], [left, check, unrelated]);
  assert.deepEqual(plan.initialChecks, [left, unrelated]);
  assert.equal(plan.byScene.get(selection.sceneId).onsetPlan.clip, clip);
  const ordinary = voicedCriticalRoiPlans([], [entry], [left, check]);
  assert.equal(ordinary.byScene.size, 0);
  assert.deepEqual(ordinary.initialChecks, [left, check]);
  assert.throws(() => voicedCriticalRoiPlans([mapping, mapping], [entry], [left, check]), /Duplicate/);
  const second = { ...check, id: 'diagram-2', region: [0.1, 0.2, 0.3, 0.4] };
  const secondMapping = { ...mapping, checkId: second.id };
  const grouped = voicedCriticalRoiPlans([mapping, secondMapping], [entry], [check, second, unrelated]);
  assert.deepEqual(grouped.initialChecks, [unrelated]);
  assert.deepEqual(grouped.byScene.get(selection.sceneId).onsetPlan.checks, [check, second]);
  assert.throws(() => voicedCriticalRoiPlans([mapping, { ...secondMapping, speechId: 'speech-other' }],
    [entry], [check, second]), /one original speech per scene/);
  assert.throws(() => voicedCriticalRoiPlans([mapping, { ...secondMapping, precedingWavMs: [500] }],
    [entry], [check, second]), /WAV prefix changed/);
  assert.throws(() => voicedCriticalRoiPlans([mapping, { ...secondMapping, checkId: left.id }],
    [entry], [check, left]), /exact declared picture/);
  for (const change of [{ sceneId: 'scene-3' }, { speechId: 'speech-other' }, { checkId: 'undeclared' },
    { checkId: left.id }]) {
    assert.throws(() => voicedCriticalRoiPlans([{ ...mapping, ...change }], [entry], [left, check, unrelated]),
      /exact declared picture/);
  }
});

test('the actual onset observer retains one measured frame for single, grouped and failing checks', async t => {
  const hash = value => createHash('sha256').update(value).digest('hex');
  // Mock browser decoding below, while binding the exact screenshot bytes that
  // the observer passes to the pixel reader and saves to disk.
  const screenshot = Buffer.alloc(24);
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(screenshot);
  screenshot.writeUInt32BE(640, 16);
  screenshot.writeUInt32BE(360, 20);
  const dataUrl = bytes => 'data:image/png;base64,' + bytes.toString('base64');
  const baseline = Buffer.from('baseline');
  const first = { ...check, region: [0, 0, 1, 1], minimum: { width: 2, height: 2, area: 4 },
    baseline: { sha256: hash(baseline) }, baselineDataUrl: dataUrl(baseline),
    colorCore: { rgb: [9, 12, 18], tolerance: 0 } };
  const second = { ...first, id: 'second', region: [0, 0, .5, 1] };
  const topFrame = {};
  const view = { left: 0, top: 60, width: 640, height: 300 };
  const marker = value => ({ jsonValue: async () => value, dispose: async () => {} });
  for (const [kind, checks, small, collision] of [
    ['single', [first], false, false], ['grouped', [first, second], false, false],
    ['small', [first], true, false], ['collision', [first], false, true],
  ]) {
    await t.test(kind, async caseTest => {
      const workspace = await mkdtemp(path.join(tmpdir(), 'onset-retention-'));
      try {
        const file = path.join(workspace, 'scene-2-speech-2-onset-active.png');
        if (collision) await writeFile(file, 'existing evidence', { flag: 'wx' });
        caseTest.mock.method(Date, 'now', () => 1010);
        const onset = 1000;
        const spotlight = { epochMs: onset, geometry: 'observed', picture: [20, 10, 40, 30] };
        let captures = 0;
        const outer = {
          mainFrame: () => topFrame,
          screenshot: async () => { captures++; return screenshot; },
          evaluate: async (_callback, arg) => {
            if (!arg) return [640, 360];
            if (arg.region) assert.equal(arg.dataUrl, dataUrl(screenshot));
            else assert.equal(arg.dataUrl, dataUrl(baseline));
            const width = small && arg.region ? 1 : 2;
            return { width, height: 2, pixels: Array(width * 2).fill([9, 12, 18, 255]).flat() };
          },
        };
        const native = {
          parentFrame: () => topFrame,
          waitForFunction: async (fn) => fn === readTrustedTeachingOnset
            ? marker({ startedMs: 50, muted: false, playbackRate: 1, spotlightAtOnset: spotlight })
            : marker(true),
          evaluate: async (fn, arg) => {
            if (arg) return { timeOrigin: onset - 50, startedMs: 50, active: true };
            if (fn.toString().includes('roiSamples')) return [spotlight, { ...spotlight, epochMs: Date.now() }];
            if (fn.toString().includes('innerWidth')) return [640, 300];
            return onset - 50;
          },
          frameElement: async () => ({
            evaluate: async (_callback, arg) => arg?.points ? arg.points.map(() => true)
              : arg?.measureOnly ? { contentBox: view } : true,
            dispose: async () => {},
          }),
          locator: () => ({
            count: async () => 1,
            evaluate: async (_callback, arg) => {
              if (Array.isArray(arg)) return arg.map(() => true);
              const box = { left: 20, top: 10, width: 40 * arg.region[2], height: 30 };
              return { bounds: box, visible: box };
            },
          }),
        };
        const plan = { sceneId: selection.sceneId, check: first, checks, clip, spotlightActionId: 'light-1' };
        // The former combined single-ROI caller could suppress the saved frame.
        const result = await observeTeachingOnsetRoi(outer, native, plan, workspace, 1000,
          { preserveSuccessFrame: false });
        assert.equal(result.passed, !small && !collision, JSON.stringify(result));
        assert.equal(captures, 1);
        assert.equal(result.frames[0].sha256, hash(screenshot));
        assert.deepEqual(await readdir(workspace), [path.basename(file)]);
        if (collision) {
          assert.match(result.frameWriteError, /EEXIST/);
          assert.equal(result.frames[0].path, undefined);
          assert.equal(await readFile(file, 'utf8'), 'existing evidence');
        } else {
          assert.equal(result.frames[0].path, file);
          assert.deepEqual(await readFile(file), screenshot);
          assert.equal((await stat(file)).mode & 0o777, 0o600);
          if (small) assert.match(result.error, /unchanged threshold/);
          if (checks.length > 1) assert.ok(result.checks.every(row => row.frameSha256 === hash(screenshot)));
        }
      } finally {
        await rm(workspace, { recursive: true });
      }
    });
  }
});

test('each ROI measures its original floor and geometry against the same onset frame', async () => {
  const hash = value => createHash('sha256').update(value).digest('hex');
  const data = bytes => 'data:image/png;base64,' + Buffer.from(bytes).toString('base64');
  const makeCheck = (id, minimum) => ({ ...check, id, minimum,
    baseline: { sha256: hash(id) }, baselineDataUrl: data(id), colorCore: { rgb: [9, 12, 18], tolerance: 0 } });
  const first = makeCheck('first', { width: 2, height: 1, area: 2 });
  const second = makeCheck('second', { width: 3, height: 1, area: 3 });
  const clipped = makeCheck('clipped', first.minimum);
  const badBaseline = { ...makeCheck('bad-baseline', first.minimum), baselineDataUrl: data('different') };
  const frame = data('one observed screenshot'), frameSha256 = hash('one observed screenshot');
  const widths = { first: 10, second: 11, 'bad-baseline': 12 };
  const frameRegions = [];
  const results = await measureTeachingOnsetChecks([first, second, clipped, badBaseline], frame, frameSha256,
    async row => {
      if (row.id === clipped.id) throw new Error('clipped');
      return { visible: { left: widths[row.id] } };
    },
    async (url, geometry) => {
      if (geometry) {
        assert.equal(url, frame);
        frameRegions.push(geometry.left);
      }
      const width = geometry ? 2 : 4;
      return { width, height: 1, pixels: Array(width).fill([9, 12, 18, 255]).flat() };
    });
  assert.deepEqual(frameRegions, [10, 11]);
  assert.ok(results.every(row => row.frameSha256 === frameSha256));
  assert.deepEqual(results.map(row => row.passed), [true, false, false, false]);
  assert.deepEqual(results[1].minimum, second.minimum);
  assert.match(results[1].error, /unchanged threshold/);
  assert.equal(results[2].error, 'clipped');
  assert.match(results[3].error, /baseline hash changed/);
});

test('a report cannot treat a fake onset or a different WAV or undrawn target as real playback', () => {
  const actual = { audioPath: clip.audioPath, startedMs: 50, endedMs: null, trustedPlaying: true, muted: false,
    playbackRate: 1, spotlightAtOnset: { geometry: 'observed', picture: [10, 20, 30, 40] } };
  const capture = { sceneId: selection.sceneId, clips: [actual] };
  const request = { sceneId: selection.sceneId, audioPath: clip.audioPath };
  assert.equal(readTrustedTeachingOnset(request, capture), actual);
  assert.equal(readTrustedTeachingOnset(request, { ...capture, sceneId: 'scene-other' }), false);
  for (const changed of [{ trustedPlaying: false }, { audioPath: '/wrong.wav' }, { endedMs: 80 },
    { muted: true }, { interrupted: true }, { playbackRate: 2 }, { spotlightAtOnset: null },
    { spotlightAtOnset: { geometry: null, picture: [10, 20, 30, 40] } }]) {
    assert.equal(readTrustedTeachingOnset(request, { ...capture, clips: [{ ...actual, ...changed }] }), false);
  }
});

test('the single screenshot must be requested after onset and completed within the same budget', () => {
  assert.equal(activeCaptureNearOnset(1000, 1017, 1025), true);
  assert.equal(activeCaptureNearOnset(1000, 1017, 1180), true);
  assert.equal(activeCaptureNearOnset(1000, 993, 1010), false);
  assert.equal(activeCaptureNearOnset(1000, 1017, 1181), false);
  assert.equal(activeCaptureNearOnset(1000, 1025, 1017), false);
  assert.equal(activeCaptureNearOnset(1000, 1025, null), false);
});

test('later speech gets time for the original WAV prefix while the startup window remains bounded', () => {
  const opening = { clips: [clip], onsetPlan: { clip } };
  assert.equal(teachingOnsetWaitMs(opening, []), 20000);
  const durations = [2720, 3200, 4000, 2800, 3840];
  const later = { clips: [...durations.map((_, i) => ({ actionId: `previous-${i}` })), clip],
    onsetPlan: { clip } };
  assert.equal(teachingOnsetWaitMs(later, durations), 36560);
  for (const missing of [undefined, [], durations.slice(1), [0, ...durations.slice(1)],
    [NaN, ...durations.slice(1)]]) {
    assert.throws(() => teachingOnsetWaitMs(later, missing), /original duration/);
  }
  assert.throws(() => teachingOnsetWaitMs(later, Array(5).fill(60000)), /bounded/);
});

test('a matching image spotlight needs continuous measured geometry on both sides of onset', () => {
  const current = { geometry: '["mount-1","image_picture",10,20,70,60]', picture: [20, 30, 240, 100] };
  const samples = [970, 983, 999, 1016, 1030].map(epochMs => ({ epochMs, ...current }));
  assert.equal(stableSpotlight(samples, 975, 1025, current), true);
  for (const modification of [
    { geometry: null },
    { geometry: '["mount-1","text_point-1",10,20,70,60]' },
    { geometry: '["mount-2","image_picture",10,20,70,60]' },
    { picture: [20, 30, 239, 100] },
  ]) {
    assert.equal(stableSpotlight(samples.with(2, { ...samples[2], ...modification }), 975, 1025, current), false);
  }
  assert.equal(stableSpotlight([samples[0], samples.at(-1)], 975, 1025, current), false);
  assert.equal(stableSpotlight(samples, 975, 1040, current), false);
});
