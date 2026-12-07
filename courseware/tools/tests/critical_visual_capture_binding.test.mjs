import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { observeCriticalVisualChecks, observeSlideCriticalVisualChecks } from '../critical_visual_checks.mjs';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const baseline = Buffer.from('approved historical crop');
const baselineDataUrl = 'data:image/png;base64,' + baseline.toString('base64');
const original = Buffer.from('original outer screenshot');
const rgb = [52, 84, 71];
const fixtures = [0, 1].map(i => ({
  id: `glyph-${i}`, sceneId: 'lesson-scene', phase: 'slide-initial', targetId: `image_${i}`,
  region: [0, 0, 1, 1], colorCore: { rgb, tolerance: 24 },
  minimum: { width: 4, height: 5, area: 15 },
  baseline: { path: 'approved.png', sha256: sha(baseline), approved: true, reviewedBy: 'fixture' },
  baselineDataUrl,
}));

function raster(width, height, color = rgb) {
  return { width, height, pixels: new Uint8Array(Array(width * height).fill([...color, 255]).flat()) };
}

function fixture({ left = [120, 165], afterOffset = [0, 0], cover = false, dim = false, sceneChanged = false,
  coverAfter = false } = {}) {
  const events = [];
  let captured = false;
  const top = {};
  const native = {
    parentFrame: () => top,
    frameElement: async () => ({ evaluate: async (_, { points }) => points.map(() => true), async dispose() {} }),
    async evaluate(_, { samples }) {
      events.push(`hit-${captured ? 'after' : 'before'}`);
      return samples.flatMap(({ id, points }) => points.map(() =>
        !(cover === 'all' || ((cover || coverAfter && captured) && id === 'image_1'))));
    },
    locator() {
      return {
        async evaluateAll(_, { targets }) {
          events.push(`batch-${captured ? 'after' : 'before'}`);
          return { scenePresent: !(captured && sceneChanged), documentTimeOrigin: 100, rects: targets.map(({ targetId }) => {
            const index = Number(targetId.match(/image_(\d+)/)[1]);
            const bounds = { left: left[index] + (captured ? afterOffset[index] : 0), top: 80, width: 12, height: 14 };
            return { rect: { bounds, visible: { ...bounds } }, imageSource: targetId };
          }) };
        },
      };
    },
  };
  const page = {
    mainFrame: () => top,
    async screenshot() { events.push('screenshot'); assert.equal(captured, false); captured = true; return original; },
    async evaluate(_, { dataUrl, region }) {
      if (!region) return raster(7, 7);
      assert.equal(dataUrl, 'data:image/png;base64,' + original.toString('base64'));
      events.push('pixels-' + region.left);
      return dim && region.left >= 160 ? raster(6, 8, [140, 140, 140]) : raster(6, 8);
    },
  };
  const rect = { left: 0, top: 60, width: 640, height: 300 };
  const profile = { passed: true, frames: [{ childViewport: [640, 300], contentBox: rect, visibleContentBox: rect }] };
  return { events, run: options => observeSlideCriticalVisualChecks(page, native, profile, 'lesson-scene', fixtures, options) };
}

test('a static scene binds all ROIs to one PNG before reading either crop', async () => {
  const { events, run } = fixture();
  const result = await run();
  assert.equal(result.passed, true);
  assert.deepEqual(events, ['batch-before', 'hit-before', 'screenshot', 'batch-after',
    'hit-after', 'pixels-120', 'pixels-165']);
  assert.deepEqual(result.checks.map(x => x.feature), Array(2).fill({ width: 6, height: 8, area: 48 }));
});

test('a newly shifted second ROI cannot read an older PNG and preserves both time points', async () => {
  const { events, run } = fixture({ afterOffset: [0, 15.5] });
  const failureScreenshotPath = path.join(process.env.MIRA_TASK_TMPDIR, 'shifted.png');
  const out = await run({ failureScreenshotPath });
  assert.equal(out.passed, false);
  assert.equal(out.checks[0].passed, true);
  assert.equal(out.checks[1].error, 'critical_visual_capture_geometry_changed');
  assert.equal(out.checks[1].feature, undefined);
  assert.deepEqual(events.filter(x => x.startsWith('pixels')), ['pixels-120']);
  assert.equal(out.failureCapture.regions[1].before.geometry.bounds.left, 165);
  assert.equal(out.failureCapture.regions[1].after.geometry.bounds.left, 180.5);
  assert.deepEqual(await readFile(failureScreenshotPath), original);
  assert.equal(out.failureCapture.screenshot.sha256, sha(original));
});

test('an unchanged scene marker and integer pixel box are required through capture', async () => {
  const tinyStable = await fixture({ left: [120.2, 165.2], afterOffset: [.02, .02] }).run();
  assert.equal(tinyStable.passed, true);
  const pixelMoved = await fixture({ left: [120.2, 165.99], afterOffset: [0, .02] }).run();
  assert.equal(pixelMoved.checks[1].error, 'critical_visual_capture_geometry_changed');
  const renderMoved = await fixture({ sceneChanged: true }).run();
  assert.equal(renderMoved.checks[0].error, 'critical_visual_capture_geometry_changed');
  assert.equal(renderMoved.failureCapture.regions[0].after.error, 'critical_visual_scene_mismatch');
});

test('stable coordinates still reject an obscured object and a dim connected core', async () => {
  const covered = await fixture({ cover: true }).run();
  assert.equal(covered.checks[1].error, 'critical_visual_clipped_or_obscured');
  const dim = await fixture({ dim: true }).run();
  assert.equal(dim.checks[1].error, 'critical_visual_feature_too_small');
  assert.deepEqual(dim.checks[1].feature, { width: 0, height: 0, area: 0 });
  const appeared = await fixture({ coverAfter: true }).run();
  assert.equal(appeared.checks[1].error, 'critical_visual_capture_geometry_changed');
  assert.deepEqual(appeared.failureCapture.regions[1].before.geometry.bounds,
    appeared.failureCapture.regions[1].after.geometry.bounds);
  assert.equal(appeared.failureCapture.regions[1].before.geometry.samplePointsHit, true);
  assert.equal(appeared.failureCapture.regions[1].after.geometry.samplePointsHit, false);
});


test('all blocked ROIs retain the original outer PNG with opt-in but never read rejected pixels', async () => {
  const { events, run } = fixture({ cover: 'all' });
  const failureScreenshotPath = path.join(process.env.MIRA_TASK_TMPDIR, 'all-blocked.png');
  const out = await run({ failureScreenshotPath });
  assert.equal(out.passed, false);
  assert.deepEqual(out.checks.map(x => x.error), Array(2).fill('critical_visual_clipped_or_obscured'));
  assert.equal(out.failureCapture.basis, 'original-outer-screenshot-of-rejected-geometry');
  assert.equal(out.failureCapture.regions.length, 2);
  assert.deepEqual(events, ['batch-before', 'hit-before', 'screenshot', 'batch-after', 'hit-after']);
  assert.deepEqual(await readFile(failureScreenshotPath), original);
  const omitted = fixture({ cover: 'all' });
  assert.equal((await omitted.run()).failureCapture, undefined);
  assert.equal(omitted.events.includes('screenshot'), false);
});

test('a stable game handoff keeps the low-contrast error and saves pixels only to an explicit path', async () => {
  const check = { ...fixtures[0], phase: 'handoff' };
  const top = {};
  const bounds = { left: 120, top: 80, width: 12, height: 14 };
  const label = { async evaluateAll(_, { targets }) {
    return { handoff: true, documentTimeOrigin: 100, level: 0,
      rects: targets.map(() => ({ rect: { bounds, visible: { ...bounds } } })) };
  } };
  const game = {
    parentFrame: () => top, async evaluate() { return true; }, locator: () => label,
    frameElement: async () => ({
      getAttribute: async () => 'Interactive Scene lesson-scene',
      evaluate: async (_, { points }) => points.map(() => true), async dispose() {},
    }),
  };
  const page = {
    mainFrame: () => top, async screenshot() { return original; },
    async evaluate(_, { region }) { return region ? raster(6, 8, [140, 140, 140]) : raster(7, 7); },
  };
  const rect = { left: 0, top: 60, width: 640, height: 300 };
  const profile = { passed: true, frames: [{ childViewport: [640,300], contentBox: rect, visibleContentBox: rect }] };
  const options = { phase: 'handoff', handoff: true };
  const folder = process.env.MIRA_TASK_TMPDIR;
  const prior = await readdir(folder);
  const noPath = await observeCriticalVisualChecks(page, game, profile, [check], options);
  assert.equal(noPath.checks[0].error, 'critical_visual_feature_too_small');
  assert.equal(noPath.failureCapture, undefined);
  assert.deepEqual(await readdir(folder), prior);
  const failureScreenshotPath = path.join(folder, 'game-low-contrast.png');
  const out = await observeCriticalVisualChecks(page, game, profile, [check], { ...options, failureScreenshotPath });
  assert.equal(out.checks[0].error, 'critical_visual_feature_too_small');
  assert.deepEqual(out.checks[0].feature, { width: 0, height: 0, area: 0 });
  assert.deepEqual(await readFile(failureScreenshotPath), original);
});

test('all handoff ROIs share two widget queries and one PNG; late progress cannot reuse its pixels', async () => {
  const checks = fixtures.map(check => ({ ...check, phase: 'handoff' }));
  const top = {};
  const bounds = { left: 120, top: 80, width: 12, height: 14 };
  const rect = { left: 0, top: 60, width: 640, height: 300 };
  const profile = { passed: true, frames: [{ childViewport: [640, 300], contentBox: rect, visibleContentBox: rect }] };
  for (const advance of [false, true]) {
    const events = [];
    let photographed = false;
    const game = {
      parentFrame: () => top,
      locator: () => ({ async evaluateAll(_, { targets }) {
        events.push('widget-batch');
        assert.deepEqual(targets, checks);
        return { handoff: !advance || !photographed, documentTimeOrigin: 100, level: 0,
          rects: targets.map(() => ({ rect: { bounds, visible: { ...bounds } } })) };
      } }),
      frameElement: async () => ({
        getAttribute: async () => 'Interactive Scene lesson-scene', async dispose() {},
        evaluate: async (_, { points }) => { events.push('parent-batch'); return points.map(() => true); },
      }),
    };
    const page = {
      mainFrame: () => top,
      async screenshot() { events.push('screenshot'); photographed = true; return original; },
      async evaluate() { events.push('decode'); return raster(7, 7); },
    };
    const out = await observeCriticalVisualChecks(page, game, profile, checks, { phase: 'handoff', handoff: true });
    assert.equal(out.passed, !advance);
    assert.deepEqual(events.slice(0, 5), ['widget-batch', 'parent-batch', 'screenshot', 'widget-batch', 'parent-batch']);
    if (advance) {
      assert.deepEqual(events.slice(5), []);
      assert.deepEqual(out.checks.map(check => check.error), Array(2).fill('critical_visual_capture_geometry_changed'));
    }
  }
});
