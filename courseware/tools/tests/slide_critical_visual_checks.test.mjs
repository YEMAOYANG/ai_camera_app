import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import path from 'node:path';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { chromium } from '../../../student-web/node_modules/playwright/index.mjs';
import { measureStudentClassroomProfile } from '../student_viewport_measurement.mjs';
import { browserFixtureOptions, launchBrowserFixture } from './browser_test_support.mjs';
import { observeSlideCriticalVisualChecks, passiveTextFeature, slideVisualSource, validateCriticalVisualChecks } from '../critical_visual_checks.mjs';

const baseline = Buffer.from('offline baseline fixture');
const baselineSha = createHash('sha256').update(baseline).digest('hex');
const rgb = [180, 127, 64];
const definition = {
  id: 'sample-feature', sceneId: 'example', phase: 'slide-initial', targetId: 'image_main',
  region: [.65, .4, .1, .25],
  colorCore: { rgb, tolerance: 8 }, minimum: { width: 11, height: 14, area: 120 },
  baseline: { path: 'baseline.png', sha256: baselineSha, approved: true, reviewedBy: 'fixture' },
  baselineDataUrl: 'data:image/png;base64,' + baseline.toString('base64'),
};

function raster(width, height) {
  const pixels = new Uint8Array(width * height * 4);
  for (let index = 0; index < pixels.length; index += 4) pixels.set([...rgb, 255], index);
  return { width, height, pixels };
}

function simulate({ feature, imageSize, covering = false, outerCover = false, clipped = false,
  imageCount = 1, sceneId = 'example', failureScreenshotPath, geometryShiftAfterScreenshot = 0 }) {
  let didScreenshot = false;
  const [imageWidth, imageHeight] = imageSize;
  const image = {
    count: async () => imageCount,
    async evaluate(callback, input) {
      if (input === undefined) return;
      if (Array.isArray(input)) return input.map((_, index) => !covering || index !== 0);
      assert.deepEqual(input.region, definition.region);
      const [x, y, width, height] = input.region;
      const bounds = { left: 100 + x * imageWidth + (didScreenshot ? geometryShiftAfterScreenshot : 0), top: 70 + y * imageHeight,
        width: width * imageWidth, height: height * imageHeight };
      return { bounds, visible: { ...bounds, ...(clipped ? { width: bounds.width - 2 } : {}) } };
    },
  };
  const native = {
    locator(selector) {
      assert.equal(selector, '[data-mira-rendered-scene="example"]');
      return { count: async () => 1, isVisible: async () => true, locator(selector) {
        assert.equal(selector, '[id="screen-element-image_main"]');
        return { count: async () => 1, locator(selector) { assert.equal(selector, 'img'); return image; } };
      } };
    },
    frameElement: async () => ({ evaluate: async (_, { points }) => points.map(() => !outerCover), dispose: async () => {} }),
  };
  const frame = {};
  native.parentFrame = () => frame;
  const page = {
    mainFrame: () => frame,
    screenshot: async options => {
      assert.equal(options.scale, 'css');
      assert.equal(didScreenshot, false);
      didScreenshot = true;
      return Buffer.from('actual screenshot bytes');
    },
    async evaluate(_, { dataUrl, region }) {
      if (!region) return raster(15, 18);
      assert.ok(region.width < imageWidth && region.height < imageHeight);
      assert.ok(feature[0] <= region.width && feature[1] <= region.height);
      assert.notEqual(dataUrl, definition.baselineDataUrl);
      return raster(...feature);
    },
  };
  const rect = { left: 0, top: 60, width: 640, height: 300 };
  const profile = { passed: true, frames: [{ childViewport: [640,300], contentBox: rect, visibleContentBox: rect }] };
  return observeSlideCriticalVisualChecks(page, native, profile, sceneId, [definition], { failureScreenshotPath });
}

test('slide-initial declarations reuse approved handoff schema and cannot waive a baseline', () => {
  assert.equal(validateCriticalVisualChecks([definition])[0], definition);
  const handoff = { ...definition, id: 'game-feature', phase: 'handoff' };
  assert.equal(validateCriticalVisualChecks([definition, handoff]).length, 2);
  assert.throws(() => validateCriticalVisualChecks([{ ...definition, baseline: undefined }]), /baseline_unapproved/);
});

test('slide ROI rejects a sub-readable feature in a visible composite and accepts a readable focused crop', async () => {
  const tiny = await simulate({ imageSize: [100,32], feature: [2,3] });
  assert.equal(tiny.passed, false);
  assert.equal(tiny.checks[0].error, 'critical_visual_feature_too_small');
  assert.deepEqual(tiny.checks[0].feature, { width: 2, height: 3, area: 6 });
  const close = await simulate({ imageSize: [210,79], feature: [12,16] });
  assert.equal(close.passed, true);
  assert.deepEqual(close.checks[0].feature, { width: 12, height: 16, area: 192 });
});

test('slide ROI rejects duplicate targets, wrong scenes, same-frame/outer overlays and clipping', async () => {
  const standard = { imageSize: [210,79], feature: [12,16] };
  for (const [overrides, error] of [
    [{ imageCount: 2 }, 'visual_target_not_unique'],
    [{ sceneId: 'neighbor' }, 'critical_visual_scene_mismatch'],
    [{ covering: true }, 'critical_visual_clipped_or_obscured'],
    [{ outerCover: true }, 'critical_visual_clipped_or_obscured'],
    [{ clipped: true }, 'critical_visual_clipped_or_obscured'],
  ]) {
    const result = await simulate({ ...standard, ...overrides });
    assert.equal(result.passed, false);
    assert.equal(result.checks[0].error, error);
  }
});


test('a shifted capture keeps the original pixels and brackets the geometry without accepting it', async () => {
  const directory = await mkdtemp(path.join(process.env.MIRA_TASK_TMPDIR, 'slide-roi-'));
  try {
    const failureScreenshotPath = path.join(directory, 'failed.png');
    const result = await simulate({ imageSize: [100,32], feature: [2,3], failureScreenshotPath,
      geometryShiftAfterScreenshot: 12 });
    const { failureCapture, checks } = result;
    assert.equal(result.passed, false);
    assert.equal(checks[0].error, 'critical_visual_capture_geometry_changed');
    assert.equal(failureCapture.basis, 'original-outer-screenshot-used-for-pixel-checks');
    assert.equal(failureCapture.firstSampleId, definition.id);
    assert.equal(failureCapture.after.geometry.visible.left - failureCapture.before.geometry.visible.left, 12);
    assert.deepEqual(checks[0].geometry, failureCapture.before.geometry);
    assert.ok(failureCapture.before.endedEpochMs <= failureCapture.captureStartedEpochMs);
    assert.ok(failureCapture.captureStartedEpochMs <= failureCapture.captureFinishedEpochMs);
    assert.ok(failureCapture.captureFinishedEpochMs <= failureCapture.after.startedEpochMs);
    const original = await readFile(failureScreenshotPath);
    assert.equal(original.toString(), 'actual screenshot bytes');
    assert.equal(failureCapture.screenshot.sha256, createHash('sha256').update(original).digest('hex'));
    const passPath = path.join(directory, 'pass.png');
    const good = await simulate({ imageSize: [210,79], feature: [12,16], failureScreenshotPath: passPath });
    assert.equal(good.passed, true);
    assert.equal(good.failureCapture, undefined);
    await assert.rejects(readFile(passPath), { code: 'ENOENT' });
    const clipped = await simulate({ imageSize: [210,79], feature: [12,16], clipped: true,
      failureScreenshotPath: path.join(directory, 'no-sampled-image.png') });
    assert.equal(clipped.checks[0].error, 'critical_visual_clipped_or_obscured');
    assert.equal(clipped.failureCapture.basis, 'original-outer-screenshot-of-rejected-geometry');
    assert.equal((await readFile(clipped.failureCapture.screenshot.path)).toString(), 'actual screenshot bytes');
    assert.equal(clipped.checks[0].feature, undefined);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

const textDefinition = { ...definition, targetType: 'text', targetId: 'text_real',
  expectedText: '江 jiāng', region: [0, 0, 1, 1],
  colorCore: { rgb: [107, 68, 35], tolerance: 24 }, minimum: { width: 8, height: 12, area: 30 } };
const textHtml = '<p style="margin:0"><strong>江 jiāng</strong></p>';
const textElement = { id: textDefinition.targetId, type: 'text', content: textHtml };
const textScene = { id: textDefinition.sceneId, type: 'slide',
  content: { type: 'slide', canvas: { elements: [textElement] } } };

test('text declarations bind one exact authored slide element without replacing the ordinary image contract', () => {
  assert.equal(validateCriticalVisualChecks([textDefinition])[0], textDefinition);
  assert.equal(slideVisualSource(textScene, textDefinition), textElement);
  for (const bad of [{ ...textDefinition, phase: 'handoff' }, { ...textDefinition, expectedText: '' },
    { ...textDefinition, expectedText: '  江 jiāng ' }, { ...definition, expectedText: '江' }]) {
    assert.throws(() => validateCriticalVisualChecks([bad]), /critical_visual_text_invalid/);
  }
  assert.equal(slideVisualSource(textScene, { ...textDefinition, targetId: 'wrong' }), undefined);
  for (const elements of [[textElement, textElement], [{ ...textElement, type: 'image' }]]) {
    assert.equal(slideVisualSource({ ...textScene, content: { ...textScene.content,
      canvas: { elements } } }, textDefinition), undefined);
  }
});

test('text ROI checks actual nested screenshot ink, rejects tiny text, obstruction and source mismatch',
  browserFixtureOptions(), async () => {
    const directory = await mkdtemp(path.join(process.env.MIRA_TASK_TMPDIR, 'slide-text-roi-'));
    try {
      const browser = await launchBrowserFixture(chromium, { channel: 'chrome' });
      try {
        const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
        await page.setContent('<style>body{margin:0}header{height:60px}' +
          'iframe{display:block;width:640px;height:300px;border:0}</style>' +
          '<header></header><iframe class="textbook-classroom-frame"></iframe>');
        const native = await (await page.locator('iframe').elementHandle()).contentFrame();
        await native.setContent('<style>body{margin:0}main{width:640px;height:300px}#screen-element-text_real{position:absolute;left:96px;top:70px}' +
          '.text{width:220px;height:48px;color:#6B4423;background:white;font:34px Arial,sans-serif}</style>' +
          '<main data-mira-rendered-scene="example"><div id="screen-element-text_real">' +
          '<div class="text ProseMirror-static">' + textHtml + '</div></div></main>');
        const target = native.locator('.text');
        const baselineBytes = await target.screenshot({ type: 'png', scale: 'css' });
        const check = { ...textDefinition,
          baseline: { ...textDefinition.baseline, sha256: createHash('sha256').update(baselineBytes).digest('hex') },
          baselineDataUrl: 'data:image/png;base64,' + baselineBytes.toString('base64') };
        const profile = await measureStudentClassroomProfile(page, native);
        const screenshotPath = path.join(directory, 'actual-readable.png');
        const observe = (declaration = check, capturePath) => observeSlideCriticalVisualChecks(
          page, native, profile, 'example', [declaration], { slide: textScene, textScreenshotPath: capturePath });
        const good = await observe(check, screenshotPath);
        assert.equal(good.passed, true, JSON.stringify(good));
        assert.equal(good.checks[0].textBinding.fontSetStatus, 'loaded');
        assert.equal(good.checks[0].geometry.visible.top, 130);
        assert.equal(good.textCapture.sha256, createHash('sha256').update(await readFile(screenshotPath)).digest('hex'));
        await target.evaluate(element => { element.style.fontSize = '7px'; });
        const tiny = await observe();
        assert.equal(tiny.checks[0].error, 'critical_visual_feature_too_small');
        await target.evaluate(element => { element.style.fontSize = '34px'; });
        const wrong = await observe({ ...check, expectedText: '江 jiàng' });
        assert.equal(wrong.checks[0].error, 'critical_visual_text_source_or_visibility_mismatch');
        await page.evaluate(() => {
          const cover = document.createElement('div');
          cover.style.cssText = 'position:fixed;left:96px;top:130px;width:220px;height:48px;background:white';
          document.body.append(cover);
        });
        const covered = await observe();
        assert.equal(covered.checks[0].error, 'critical_visual_clipped_or_obscured');
        await page.locator('body > div').last().evaluate(element => element.remove());
        const passiveBaseline = path.join(directory, 'actual-passive.png');
        await native.locator('#screen-element-text_real').evaluate(element => { element.style.pointerEvents = 'none'; });
        await target.evaluate(element => element.removeAttribute('style'));
        const passive = await observe(check, passiveBaseline);
        assert.equal(passive.passed, true, passive.checks[0].error);
        const contribution = passive.checks[0].passiveTextContribution;
        assert.equal(passive.checks[0].geometry.samplePointsHit, false);
        assert.equal(contribution.originalStyleAttributePresent, false);
        assert.equal(contribution.parentNinePointsHit, true);
        assert.equal(await target.getAttribute('style'), null);
        for (const [index, color, pointer] of [[1, '#6B4423', 'none'], [2, 'white', 'none'], [3, 'white', 'auto']]) {
          await native.evaluate(({ color, pointer }) => {
            const cover = document.createElement('div');
            cover.id = 'fixture-opaque';
            cover.style.cssText = 'position:fixed;z-index:10;left:96px;top:70px;width:220px;height:48px;'
              + 'background:' + color + ';pointer-events:' + pointer;
            document.body.append(cover);
          }, { color, pointer });
          const coveredText = await observe(check, path.join(directory, 'coverage-' + index + '.png'));
          assert.equal(coveredText.checks[0].error, 'critical_visual_feature_too_small');
          assert.equal(coveredText.checks[0].feature.area, 0);
          await native.locator('#fixture-opaque').evaluate(element => element.remove());
        }
      } finally { await browser.close(); }
    } finally { await rm(directory, { recursive: true, force: true }); }
  });

test('passive text counts only original ink attributable to the bound node', () => {
  const original = raster(4, 5);
  assert.equal(passiveTextFeature(original, original, original, { rgb, tolerance: 24 }).area, 0);
  const hidden = raster(4, 5);
  hidden.pixels.fill(255);
  assert.equal(passiveTextFeature(original, hidden, original, { rgb, tolerance: 24 }).area, 20);
  const changed = raster(4, 5);
  changed.pixels[0] += 1;
  assert.throws(() => passiveTextFeature(original, hidden, changed, { rgb, tolerance: 24 }),
    /critical_visual_text_original_pixels_changed/);
});
