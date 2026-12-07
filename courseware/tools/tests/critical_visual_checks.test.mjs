import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, writeFile, rm, symlink } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { chromium } from '../../../student-web/node_modules/playwright/index.mjs';
import { colorCoreComponent, loadCriticalVisualChecks, observeCriticalVisualChecks,
  readBoundResultPixels, resultVisualSource, validateCriticalVisualChecks } from '../critical_visual_checks.mjs';
import { observeGame } from '../prepublish_gateway_preview.mjs';
import { measureStudentMinimum } from '../student_viewport_measurement.mjs';

const rgb = [31, 91, 69];
const definition = {
  id: 'paper-strip', sceneId: 'example', phase: 'handoff', targetId: 'gm',
  region: [20 / 212, 20 / 119, 37 / 212, 18 / 119],
  colorCore: { rgb, tolerance: 8 }, minimum: { width: 30, height: 14, area: 400 },
  baseline: { path: 'baseline.png', sha256: 'a'.repeat(64), approved: true, reviewedBy: 'fixture-reviewer' },
};

test('critical visual declarations require one handoff target, local ROI, restricted color and reviewed baseline', () => {
  assert.deepEqual(validateCriticalVisualChecks([]), []);
  assert.equal(validateCriticalVisualChecks([definition])[0], definition);
  for (const change of [{ phase: undefined }, { phase: 'guess' }, { targetId: '#gm' },
    { region: [0, 0, 2, 1] }, { colorCore: { rgb, tolerance: 25 } },
    { minimum: { width: 0, height: 14, area: 400 } },
    { baseline: { ...definition.baseline, approved: false } }]) {
    assert.throws(() => validateCriticalVisualChecks([{ ...definition, ...change }]));
  }
  assert.throws(() => validateCriticalVisualChecks([definition, definition]), /id_invalid/);
});

test('color cores keep 8×4 tiny and do not merge distant specks into a large feature', () => {
  const pixels = new Uint8Array(50 * 30 * 4);
  const fill = (x, y, width, height) => {
    for (let row = y; row < y + height; row++) for (let col = x; col < x + width; col++) {
      pixels.set([...rgb, 255], (row * 50 + col) * 4);
    }
  };
  fill(1, 1, 8, 4); fill(40, 20, 2, 2);
  assert.deepEqual(colorCoreComponent({ width: 50, height: 30, pixels }, definition.colorCore), { width: 8, height: 4, area: 32 });
  pixels.fill(0); fill(1, 1, 37, 18);
  assert.deepEqual(colorCoreComponent({ width: 50, height: 30, pixels }, definition.colorCore), { width: 37, height: 18, area: 666 });
});

test('Chrome critical visual checks participate in the full nested game observation', async t => {
  const directory = await mkdtemp(path.join(process.env.MIRA_TASK_TMPDIR ?? os.tmpdir(), 'critical-visual-'));
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 360 }, hasTouch: true });
    await page.setContent('<style>body{margin:0}header{height:60px}iframe{display:block;width:640px;height:300px;border:0}</style>' +
      '<header></header><iframe class="textbook-classroom-frame"></iframe>');
    const classroom = await (await page.locator('iframe').elementHandle()).contentFrame();
    await classroom.setContent('<style>body{margin:0}#clip{position:absolute;left:0;top:0;width:448px;height:192px;overflow:hidden}' +
      'iframe{display:block;width:448px;height:192px;border:0}</style>' +
      '<div data-mira-short-game-chat style="position:absolute;right:0;width:160px;height:192px"></div>' +
      '<div id="clip"><iframe title="Interactive Scene example"></iframe></div>');
    const game = await (await classroom.locator('iframe').elementHandle()).contentFrame();
    await game.setContent('<div id="cv"><canvas width="212" height="119" id="gm" ' +
      'style="position:absolute;left:100px;top:0;width:212px;height:119px;pointer-events:none"></canvas></div>' +
      '<div class="arc-controls" data-mira-student-activity-rails style="position:absolute;inset:0"><button aria-label="Go" ' +
      'style="position:absolute;left:6px;top:20px;width:48px;height:48px;border-radius:14px">Go</button></div>' +
      '<script>window.K={log:["demo:action:1","auto:0"],errs:[],game:{status:()=>({state:"play"}),' +
      'current:{auto:false,data:{progress:0,total:0},stars:[]}}};</script>');
    const draw = (width, height) => game.evaluate(({ width, height, rgb }) => {
      const ctx = document.querySelector('#gm').getContext('2d'); ctx.clearRect(0, 0, 212, 119);
      ctx.fillStyle = `rgb(${rgb.join(',')})`; ctx.fillRect(20, 20, width, height);
    }, { width, height, rgb });
    await draw(37, 18);
    const baseline = await page.screenshot({ type: 'png', scale: 'css', clip: { x: 120, y: 80, width: 37, height: 18 } });
    const check = { ...definition, baseline: { ...definition.baseline,
      sha256: createHash('sha256').update(baseline).digest('hex') } };
    await writeFile(path.join(directory, 'baseline.png'), baseline);
    await writeFile(path.join(directory, 'brief.json'), JSON.stringify({ criticalVisualChecks: [check] }));
    const checks = await loadCriticalVisualChecks(directory);
    const observe = (entries = checks) => observeGame(classroom, { id: 'example', order: 1 }, new Map(), true,
      undefined, undefined, true, {}, { studentMinimum: true, outerPage: page }, entries);

    await t.test('37×18 approved color core and rounded 48px control pass', async () => {
      const result = await observe();
      assert.equal(result.passed, true, JSON.stringify(result));
      assert.deepEqual(result.criticalVisualChecks.checks[0].feature, { width: 37, height: 18, area: 666 });
    });
    await t.test('8×4 feature fails despite the same large canvas and ROI', async () => {
      await draw(8, 4);
      const result = await observe(); assert.equal(result.passed, false);
      assert.equal(result.criticalVisualChecks.checks[0].error, 'critical_visual_feature_too_small');
      await draw(37, 18);
    });
    await t.test('leaf overlay that preserves iframe hit tests still fails the screenshot color core', async () => {
      await game.evaluate(() => {
        const overlay = document.createElement('div'); overlay.id = 'leaf-overlay';
        overlay.style = 'position:absolute;left:120px;top:20px;width:37px;height:18px;background:white;pointer-events:none';
        document.body.append(overlay);
      });
      const result = await observe(); assert.equal(result.layoutProfile.passed, true); assert.equal(result.passed, false);
      assert.equal(result.criticalVisualChecks.checks[0].error, 'critical_visual_feature_too_small');
      await game.locator('#leaf-overlay').evaluate(element => element.remove());
    });
    await t.test('ROI ancestor clipping fails even while the remaining board stays visible', async () => {
      await classroom.locator('#clip').evaluate(element => { element.style.width = '140px'; });
      const result = await observe(); assert.equal(result.passed, false);
      assert.equal(result.criticalVisualChecks.checks[0].error, 'critical_visual_clipped_or_obscured');
      await classroom.locator('#clip').evaluate(element => { element.style.width = '448px'; });
    });
    await t.test('missing unique target and missing handoff phase fail', async () => {
      const result = await observe([{ ...checks[0], targetId: 'missing-target' }]); assert.equal(result.passed, false);
      assert.equal(result.criticalVisualChecks.checks[0].error, 'visual_target_not_unique');
      const profile = await measureStudentMinimum(page, classroom, game);
      const absent = await observeCriticalVisualChecks(page, game, profile, checks, { handoff: true });
      assert.equal(absent.passed, false); assert.equal(absent.checks[0].error, 'critical_visual_phase_not_reached');
    });
    await t.test('a nonzero game cannot claim the handoff phase', async () => {
      await game.evaluate(() => { window.K.game.current.data.progress = 1; });
      const result = await observe(); assert.equal(result.passed, false);
      assert.equal(result.criticalVisualChecks.checks[0].error, 'critical_visual_phase_not_reached');
      const forged = await observeCriticalVisualChecks(page, game, result.layoutProfile, checks, { phase: 'handoff', handoff: true });
      assert.equal(forged.passed, false, 'a caller cannot override the actual runtime phase');
      assert.equal(forged.checks[0].error, 'critical_visual_phase_not_reached');
      await game.evaluate(() => { window.K.game.current.data.progress = 0; });
    });
    await t.test('a check for a different scene cannot reuse this frame', async () => {
      const result = await observe([{ ...checks[0], sceneId: 'other-scene' }]);
      assert.equal(result.passed, false); assert.equal(result.criticalVisualChecks.checks[0].error, 'critical_visual_scene_mismatch');
    });
    await t.test('altered baseline bytes and symlink escape fail', async () => {
      const altered = await observe([{ ...checks[0], baselineDataUrl: 'data:image/png;base64,YWJj' }]);
      assert.equal(altered.passed, false); assert.equal(altered.criticalVisualChecks.checks[0].error, 'critical_visual_baseline_hash_mismatch');
      await mkdir(path.join(directory, 'package')); await symlink(path.join(directory, 'baseline.png'), path.join(directory, 'package', 'baseline.png'));
      await writeFile(path.join(directory, 'package', 'brief.json'), JSON.stringify({ criticalVisualChecks: [check] }));
      await assert.rejects(loadCriticalVisualChecks(path.join(directory, 'package')), /baseline_outside_package/);
    });
  } finally { await browser.close(); await rm(directory, { recursive: true, force: true }); }
});

test('teacher-result checks bind the exact original waiting action and next speech', () => {
  const declared = { ...definition, phase: 'teacher-result', actionId: 'demo-run', speechActionId: 'result-words' };
  validateCriticalVisualChecks([declared]);
  const scene = { id: 'example', type: 'interactive', actions: [
    { id: 'demo-run', type: 'widget_setState', waitForDemoResult: true },
    { id: 'result-words', type: 'speech' },
  ] };
  assert.equal(resultVisualSource(scene, declared), true);
  assert.equal(resultVisualSource({ ...scene, id: 'neighbor' }, declared), false);
  assert.equal(resultVisualSource({ ...scene, actions: [{ ...scene.actions[0], waitForDemoResult: false }, scene.actions[1]] },
    declared), false);
  assert.equal(resultVisualSource(scene, { ...declared, speechActionId: 'handoff-words' }), false);
  assert.throws(() => validateCriticalVisualChecks([{ ...declared, phase: 'handoff' }]), /result_actions_invalid/);
});

test('bound result PNG only checks exact local target pixels and rejects switched geometry', async () => {
  const raw = Buffer.alloc(24);
  Buffer.from([137,80,78,71,13,10,26,10]).copy(raw);
  raw.writeUInt32BE(640, 16); raw.writeUInt32BE(360, 20);
  const baseline = Buffer.from('baseline PNG surrogate for this pixel-geometry unit test');
  const check = { ...definition, phase: 'teacher-result', actionId: 'demo-run', speechActionId: 'result-words',
    baseline: { ...definition.baseline, sha256: createHash('sha256').update(baseline).digest('hex') },
    baselineDataUrl: 'data:image/png;base64,' + baseline.toString('base64') };
  const box = { left: 260, top: 148, width: 49, height: 32 };
  const row = { id: check.id, targetId: check.targetId, targetType: 'game-canvas',
    geometry: { bounds: box, visible: box, samplePointsHit: true }, pixelRegion: box };
  const frame = (good) => ({
    async evaluate(_, options) {
      if (options.region) assert.deepEqual(options.region, box);
      const width = options.region && !good ? 8 : 38, height = options.region && !good ? 8 : 24;
      const pixels = new Uint8Array(width * height * 4);
      for (let i = 0; i < width * height; ++i) pixels.set([...rgb, 255], i * 4);
      return { width, height, pixels };
    },
  });
  assert.equal((await readBoundResultPixels(frame(true), [check], raw, [row], [row])).passed, true);
  assert.equal((await readBoundResultPixels(frame(false), [check], raw, [row], [row])).passed, false);
  await assert.rejects(readBoundResultPixels(frame(true), [check], raw, [row], [{ ...row, targetId: 'top-option' }]),
    /capture_geometry_changed/);
  await assert.rejects(readBoundResultPixels(frame(true), [check], Buffer.alloc(24), [row], [row]),
    /requires_original_640_png/);
});
