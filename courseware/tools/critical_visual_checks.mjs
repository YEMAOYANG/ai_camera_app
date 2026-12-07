// Deliberately limited visual checks: an approved local crop, a unique DOM
// target and ROI, and one connected RGB core. This does not judge semantics.
import { createHash } from 'node:crypto';
import { readFile, realpath, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { measureStudentTarget, measureStudentVisualTargets, readParentHitSamples } from './student_viewport_measurement.mjs';

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const positive = value => Number.isFinite(value) && value > 0;
const normalizedText = text => text.normalize('NFC').replace(/\s+/gu, ' ').trim();

export function validateCriticalVisualChecks(checks) {
  if (!Array.isArray(checks)) throw new Error('critical_visual_checks_not_array');
  const ids = new Set();
  for (const check of checks) {
    if (!check || typeof check.id !== 'string' || !check.id || ids.has(check.id)) throw new Error('critical_visual_id_invalid');
    ids.add(check.id);
    if (typeof check.sceneId !== 'string' || !check.sceneId) throw new Error('critical_visual_scene_missing');
    if (!['handoff', 'slide-initial', 'teacher-result', 'after-two-errors', 'level-complete'].includes(check.phase))
      throw new Error('critical_visual_phase_invalid');
    if (!/^[A-Za-z][\w:.-]{0,127}$/.test(check.targetId ?? '')) throw new Error('critical_visual_target_invalid');
    if (check.targetType !== undefined && check.targetType !== 'text') throw new Error('critical_visual_target_type_invalid');
    if (check.targetType === 'text' ? check.phase !== 'slide-initial' || typeof check.expectedText !== 'string'
        || !check.expectedText || check.expectedText.length > 256 || normalizedText(check.expectedText) !== check.expectedText
      : check.expectedText !== undefined) throw new Error('critical_visual_text_invalid');
    const validAction = id => typeof id === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(id);
    if (check.phase === 'teacher-result' ? !validAction(check.actionId) || !validAction(check.speechActionId)
        || check.actionId === check.speechActionId
      : check.actionId !== undefined || check.speechActionId !== undefined) {
      throw new Error('critical_visual_result_actions_invalid');
    }
    const roi = check.region;
    if (!Array.isArray(roi) || roi.length !== 4 || !roi.every(Number.isFinite) || roi[0] < 0 || roi[1] < 0 ||
        roi[2] <= 0 || roi[3] <= 0 || roi[0] + roi[2] > 1 || roi[1] + roi[3] > 1) throw new Error('critical_visual_region_invalid');
    const { rgb, tolerance } = check.colorCore ?? {};
    if (!Array.isArray(rgb) || rgb.length !== 3 || !rgb.every(value => Number.isInteger(value) && value >= 0 && value <= 255) ||
        !Number.isInteger(tolerance) || tolerance < 0 || tolerance > 24) throw new Error('critical_visual_color_unsupported');
    if (!['width', 'height', 'area'].every(name => positive(check.minimum?.[name]))) throw new Error('critical_visual_minimum_invalid');
    if (check.baseline?.approved !== true || typeof check.baseline.reviewedBy !== 'string' || !check.baseline.reviewedBy.trim() ||
        !/^[a-f0-9]{64}$/.test(check.baseline.sha256 ?? '') || typeof check.baseline.path !== 'string' ||
        !check.baseline.path.endsWith('.png')) throw new Error('critical_visual_baseline_unapproved');
  }
  return checks;
}

export async function loadCriticalVisualChecks(packageDir, { phase } = {}) {
  let brief;
  try { brief = JSON.parse(await readFile(path.join(packageDir, 'brief.json'), 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
  const declared = brief.criticalVisualChecks === undefined ? [] : brief.criticalVisualChecks;
  const checks = validateCriticalVisualChecks(phase && Array.isArray(declared)
    ? declared.filter(check => (Array.isArray(phase) ? phase.includes(check?.phase) : check?.phase === phase))
    : declared);
  if (!checks.length) return [];
  const root = await realpath(packageDir);
  const loaded = [];
  for (const check of checks) {
    const file = await realpath(path.resolve(root, check.baseline.path));
    if (!file.startsWith(root + path.sep)) throw new Error('critical_visual_baseline_outside_package');
    const bytes = await readFile(file);
    if (bytes.length > 6 * 1024 * 1024 || !bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])) ||
        digest(bytes) !== check.baseline.sha256) throw new Error('critical_visual_baseline_hash_mismatch');
    loaded.push({ ...check, baselineDataUrl: 'data:image/png;base64,' + bytes.toString('base64') });
  }
  return loaded;
}

// Count the largest four-connected matching component. Two distant specks do
// not establish one large feature, even when their combined bounds are large.
export function colorCoreComponent({ width, height, pixels }, { rgb, tolerance }) {
  const matches = new Uint8Array(width * height);
  for (let i = 0; i < matches.length; i++) matches[i] = pixels[i * 4 + 3] >= 250 &&
    rgb.every((value, channel) => Math.abs(pixels[i * 4 + channel] - value) <= tolerance) ? 1 : 0;
  let best = { width: 0, height: 0, area: 0 };
  for (let start = 0; start < matches.length; start++) {
    if (!matches[start]) continue;
    const queue = [start]; matches[start] = 0;
    let left = width, top = height, right = 0, bottom = 0;
    for (let at = 0; at < queue.length; at++) {
      const current = queue[at], x = current % width, y = Math.floor(current / width);
      left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
      for (const next of [x > 0 ? current - 1 : -1, x + 1 < width ? current + 1 : -1,
        y > 0 ? current - width : -1, y + 1 < height ? current + width : -1]) {
        if (next >= 0 && matches[next]) { matches[next] = 0; queue.push(next); }
      }
    }
    if (queue.length > best.area) best = { width: right - left + 1, height: bottom - top + 1, area: queue.length };
  }
  return best;
}

// Use identical integer CSS-pixel boundaries for geometry binding and pixel reads.
function pixelBox(rect) {
  const left = Math.ceil(rect.left), top = Math.ceil(rect.top);
  return { left, top, width: Math.floor(rect.left + rect.width) - left,
    height: Math.floor(rect.top + rect.height) - top };
}

// Unknown pixel alignment uses the best possible integer capacity.
export function assertCriticalVisualPixelCapacity(check, rect, { unknownOrigin = false } = {}) {
  const { width, height } = unknownOrigin
    ? { width: Math.floor(rect.width), height: Math.floor(rect.height) }
    : pixelBox(rect);
  const capacity = { width: Math.max(0, width), height: Math.max(0, height) };
  capacity.area = capacity.width * capacity.height;
  const { minimum } = check;
  if (!largeEnough(capacity, minimum)) {
    throw new Error(`critical_visual_roi_capacity_insufficient: ${check.id} (${check.sceneId}, ${check.speechActionId ?? check.phase}); capacity ${width}x${height}/${capacity.area}, minimum ${minimum.width}x${minimum.height}/${minimum.area}`);
  }
}

export async function readPixels(page, dataUrl, region) {
  return page.evaluate(async ({ dataUrl, region }) => {
    const image = new Image(); image.src = dataUrl; await image.decode();
    const { left, top, width, height } = region ?? { left: 0, top: 0, width: image.width, height: image.height };
    if (width <= 0 || height <= 0 || left < 0 || top < 0 || left + width > image.width || top + height > image.height) {
      throw new Error('critical_visual_pixels_outside_image');
    }
    const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(image, left, top, width, height, 0, 0, width, height);
    return { width, height, pixels: Array.from(context.getImageData(0, 0, width, height).data) };
  }, { dataUrl, region: region && pixelBox(region) });
}

export const largeEnough = (feature, minimum) => ['width', 'height', 'area'].every(name => feature[name] >= minimum[name]);

function sameCaptureGeometry(before, after) {
  const fields = ['left', 'top', 'width', 'height'];
  return before.samplePointsHit === after.samplePointsHit
    && before.passiveTextParentNinePointsHit === after.passiveTextParentNinePointsHit
    && JSON.stringify(before.passiveTextParentHits) === JSON.stringify(after.passiveTextParentHits)
    && before.passiveTextDocumentTimeOrigin === after.passiveTextDocumentTimeOrigin
    && JSON.stringify(before.textBinding) === JSON.stringify(after.textBinding) &&
    ['bounds', 'visible'].every(part => fields.every(key =>
      Math.abs(before[part][key] - after[part][key]) <= .05)) &&
    fields.every(key => pixelBox(before.visible)[key] === pixelBox(after.visible)[key]);
}

async function geometryAt(measure) {
  const startedEpochMs = Date.now();
  try { return { startedEpochMs, geometry: await measure(), endedEpochMs: Date.now() }; }
  catch (error) { return { startedEpochMs, error: error.message.split('\n')[0], endedEpochMs: Date.now() }; }
}

export function passiveTextFeature(original, hidden, restored, colorCore) {
  const { width, height, pixels } = original;
  if ([original, hidden, restored].some(frame => frame.width !== width || frame.height !== height
      || frame.pixels.length !== width * height * 4)
      || pixels.some((value, index) => value !== restored.pixels[index])) {
    throw new Error('critical_visual_text_original_pixels_changed');
  }
  const contributed = Uint8Array.from(pixels);
  for (let i = 0; i < pixels.length; i += 4) {
    if ([0, 1, 2, 3].every(channel => pixels[i + channel] === hidden.pixels[i + channel])) contributed[i + 3] = 0;
  }
  return colorCoreComponent({ width, height, pixels: contributed }, colorCore);
}

async function observePassiveTextContribution(page, check, target, geometry, original, measure, basePath) {
  if (!basePath) throw new Error('critical_visual_text_capture_path_missing');
  const handle = await target.elementHandle();
  if (!handle) throw new Error('critical_visual_text_target_detached');
  const snapshot = element => ({
    documentTimeOrigin: performance.timeOrigin, sourceHtml: element.innerHTML, style: element.getAttribute('style'),
    owner: element.closest('[id^="screen-element-"]')?.id, pointerEvents: getComputedStyle(element).pointerEvents,
    visibility: getComputedStyle(element).visibility, fontSetStatus: document.fonts.status,
  });
  let source, hidden, restored, after;
  try {
    source = await handle.evaluate(snapshot);
    if (source.owner !== 'screen-element-' + check.targetId || source.pointerEvents !== 'none'
        || source.visibility !== 'visible' || source.fontSetStatus !== 'loaded'
        || source.documentTimeOrigin !== geometry.passiveTextDocumentTimeOrigin) {
      throw new Error('critical_visual_text_identity_changed');
    }
    try {
      await handle.evaluate(element => {
        const inline = element.getAttribute('style') ?? '';
        element.setAttribute('style', inline + ';visibility:hidden!important');
      });
      const verifyHidden = () => handle.evaluate((element, expected) =>
        element.isConnected && performance.timeOrigin === expected.documentTimeOrigin
        && element.innerHTML === expected.sourceHtml
        && element.style.getPropertyValue('visibility') === 'hidden'
        && element.style.getPropertyPriority('visibility') === 'important'
        && [element, ...element.querySelectorAll('*')].every(node => getComputedStyle(node).visibility === 'hidden'),
      source);
      if (!await verifyHidden()) throw new Error('critical_visual_text_hide_unverified');
      hidden = await page.screenshot({ type: 'png', scale: 'css' });
      if (!await verifyHidden()) throw new Error('critical_visual_text_hide_unverified');
    } finally {
      await handle.evaluate((element, { previous }) => {
        if (previous === null) element.removeAttribute('style');
        else element.setAttribute('style', previous);
        if (element.getAttribute('style') !== previous) {
          throw new Error('critical_visual_text_style_not_restored');
        }
      }, { previous: source.style });
    }
    restored = await page.screenshot({ type: 'png', scale: 'css' });
    after = await handle.evaluate(snapshot);
    const changed = Object.keys(source).filter(key => source[key] !== after[key]);
    if (changed.length) throw new Error('critical_visual_text_restore_unverified: ' + changed.join(','));
    if (!sameCaptureGeometry(geometry, await measure(check))) throw new Error('critical_visual_text_restore_geometry_changed');
  } finally { await handle.dispose(); }
  const region = geometry.visible;
  const pixels = bytes => readPixels(page, 'data:image/png;base64,' + bytes.toString('base64'), region);
  const feature = passiveTextFeature(...await Promise.all([original, hidden, restored].map(pixels)), check.colorCore);
  const artifacts = {};
  for (const [role, bytes] of Object.entries({ hidden, restored })) {
    const filename = basePath + '.' + digest(check.id).slice(0, 16) + '.' + role + '.png';
    await writeFile(filename, bytes, { flag: 'wx', mode: 0o600 });
    artifacts[role] = { path: filename, sha256: digest(bytes) };
  }
  return { feature, proof: { schemaVersion: 'mira.courseware.passive-text-contribution.v1',
    sceneId: check.sceneId, targetId: check.targetId, original: { path: basePath, sha256: digest(original) },
    ...artifacts, documentTimeOrigin: source.documentTimeOrigin,
    sourceHtmlSha256: geometry.textBinding.authoredHtmlSha256, renderedHtmlSha256: digest(source.sourceHtml),
    originalInlineStyle: source.style, restoredInlineStyle: after.style,
    originalStyleAttributePresent: source.style !== null,
    leafPointerEvents: 'none', originalLeafHit: false, parentNinePointsHit: true, pixelRegion: pixelBox(region) } };
}

async function observeChecks(page, profile, checks, phase, resolveTarget, { failureScreenshotPath, textScreenshotPath, measureBatch } = {}) {
  const results = [], measurable = [], rejectedGeometry = [];
  const measure = async check => {
    const { frame, target, hitLeaf, textBinding, passiveText } = await resolveTarget(check);
    const geometry = await measureStudentTarget(page, frame, target, profile.frames, check.region, { hitLeaf });
    let passiveGeometry;
    if (passiveText && !geometry.samplePointsHit) {
      if (profile.frames.length !== 1 || frame.parentFrame() !== page.mainFrame()) {
        throw new Error('critical_visual_text_parent_frame_changed');
      }
      const owner = await frame.frameElement();
      try {
        const hits = await owner.evaluate(readParentHitSamples, { points: geometry.samplePoints });
        passiveGeometry = { passiveTextParentHits: hits,
          passiveTextParentNinePointsHit: hits.length === 9 && hits.every(hit => hit === true),
          passiveTextDocumentTimeOrigin: await target.evaluate(() => performance.timeOrigin) };
      } finally { await owner.dispose(); }
    }
    return textBinding ? { ...geometry, textBinding,
      ...passiveGeometry } : geometry;
  };
  const beforeBatch = measureBatch && profile?.passed && checks.length
    ? await geometryAt(() => measureBatch(checks)) : null;
  const one = (batch, check) => batch.geometry ? batch.geometry.get(check.id) : { error: batch.error };
  for (const check of checks) {
    const result = { id: check.id, phase, baselineSha256: check.baseline.sha256, passed: false,
      ...(check.targetType === 'text' ? { targetType: 'text', targetId: check.targetId } : {}) };
    results.push(result);
    try {
      validateCriticalVisualChecks([check]);
      if (check.phase !== phase) throw new Error('critical_visual_phase_not_reached');
      if (!profile?.passed) throw new Error('critical_visual_profile_missing');
      const baselineBytes = Buffer.from((check.baselineDataUrl ?? '').replace(/^data:image\/png;base64,/, ''), 'base64');
      if (digest(baselineBytes) !== check.baseline.sha256) throw new Error('critical_visual_baseline_hash_mismatch');
      // Resolve the scene/target both before and after the screenshot.
      const before = beforeBatch ? one(beforeBatch, check) : await geometryAt(() => measure(check));
      if (!before.geometry) throw new Error(before.error);
      result.geometry = before.geometry;
      if (before.geometry.textBinding) result.textBinding = before.geometry.textBinding;
      const { bounds, visible, samplePointsHit } = before.geometry;
      if (Math.abs(bounds.width - visible.width) > .5 || Math.abs(bounds.height - visible.height) > .5 ||
          (!samplePointsHit && before.geometry.passiveTextParentNinePointsHit !== true)) {
        rejectedGeometry.push({ check, before });
        throw new Error('critical_visual_clipped_or_obscured');
      }
      if (!measureBatch) {
        result.baselineFeature = colorCoreComponent(await readPixels(page, check.baselineDataUrl), check.colorCore);
        if (!largeEnough(result.baselineFeature, check.minimum)) throw new Error('critical_visual_baseline_feature_too_small');
      }
      measurable.push({ check, result, before });
    } catch (error) { result.error = error.message.split('\n')[0]; }
  }

  const captureRegions = [...measurable, ...rejectedGeometry];
  let bytes, captureStartedEpochMs, captureFinishedEpochMs, geometryChanged = false;
  if (measurable.length || (failureScreenshotPath && rejectedGeometry.length)) {
    captureStartedEpochMs = Date.now();
    try { bytes = await page.screenshot({ type: 'png', scale: 'css' }); }
    catch (error) {
      for (const { result } of measurable) result.error = error.message.split('\n')[0];
    }
    captureFinishedEpochMs = Date.now();
  }
  if (bytes) {
    // Bracket every ROI against the shared image before decoding any crops.
    const afterBatch = measureBatch ? await geometryAt(() => measureBatch(captureRegions.map(entry => entry.check))) : null;
    if (failureScreenshotPath) {
      for (const entry of rejectedGeometry) entry.after = afterBatch
        ? one(afterBatch, entry.check) : await geometryAt(() => measure(entry.check));
    }
    for (const entry of measurable) {
      const { check, result, before } = entry;
      entry.after = afterBatch ? one(afterBatch, check) : await geometryAt(() => measure(check));
      if (!entry.after.geometry || !sameCaptureGeometry(before.geometry, entry.after.geometry)
          || before.documentTimeOrigin !== entry.after.documentTimeOrigin || before.level !== entry.after.level
          || before.imageSource !== entry.after.imageSource) {
        result.error = 'critical_visual_capture_geometry_changed';
        geometryChanged = true;
      }
    }
    const dataUrl = 'data:image/png;base64,' + bytes.toString('base64');
    for (const { check, result, before } of measurable) {
      if (result.error) continue;
      try {
        if (measureBatch) {
          result.baselineFeature = colorCoreComponent(await readPixels(page, check.baselineDataUrl), check.colorCore);
          if (!largeEnough(result.baselineFeature, check.minimum)) throw new Error('critical_visual_baseline_feature_too_small');
        }
        if (before.geometry.passiveTextParentNinePointsHit === true) {
          const { target } = await resolveTarget(check);
          const { feature, proof } = await observePassiveTextContribution(
            page, check, target, before.geometry, bytes, measure, textScreenshotPath);
          result.feature = feature;
          result.passiveTextContribution = proof;
        } else {
          result.feature = colorCoreComponent(await readPixels(page, dataUrl, before.geometry.visible), check.colorCore);
        }
        if (!largeEnough(result.feature, check.minimum)) throw new Error('critical_visual_feature_too_small');
        result.passed = true;
      } catch (error) { result.error = error.message.split('\n')[0]; }
    }
  }

  let textCapture;
  if (bytes && captureRegions.some(({ check }) => check.targetType === 'text')) {
    textCapture = { sha256: digest(bytes), captureStartedEpochMs, captureFinishedEpochMs,
      regions: captureRegions.filter(({ check }) => check.targetType === 'text')
        .map(({ check, before, after }) => ({ id: check.id, targetId: check.targetId, before, after })) };
    if (textScreenshotPath) {
      try {
        await writeFile(textScreenshotPath, bytes, { flag: 'wx', mode: 0o600 });
        textCapture.path = textScreenshotPath;
      } catch (error) {
        for (const result of results.filter(result => result.targetType === 'text' && result.passed)) {
          result.passed = false;
          result.error = 'critical_visual_text_capture_persist_failed';
        }
        textCapture.writeError = error.message.split('\n')[0];
      }
    }
  }
  const passed = results.every(result => result.passed);
  let failureCapture;
  if (!passed && (failureScreenshotPath || geometryChanged)) {
    failureCapture = { basis: 'no-outer-screenshot-used-for-pixel-checks' };
    if (bytes) {
      const first = captureRegions[0];
      failureCapture = {
        basis: measurable.length ? 'original-outer-screenshot-used-for-pixel-checks'
          : 'original-outer-screenshot-of-rejected-geometry',
        firstSampleId: first.check.id, targetId: first.check.targetId,
        before: first.before, after: first.after, captureStartedEpochMs, captureFinishedEpochMs,
        regions: captureRegions.map(({ check, before, after }) =>
          ({ id: check.id, sceneId: check.sceneId, targetId: check.targetId, before, after })),
        sha256: digest(bytes),
      };
      try {
        if (failureScreenshotPath) {
          await writeFile(failureScreenshotPath, bytes, { flag: 'wx', mode: 0o600 });
          failureCapture.screenshot = { path: failureScreenshotPath, sha256: failureCapture.sha256 };
        }
      } catch (error) { failureCapture.writeError = error.message.split('\n')[0]; }
    }
  }
  return { passed, checks: results, ...(textCapture ? { textCapture } : {}), ...(failureCapture ? { failureCapture } : {}) };
}

export async function observeCriticalVisualChecks(page, game, profile, checks, { phase, handoff, failureScreenshotPath } = {}) {
  const measureBatch = async selected => {
    if (phase !== 'handoff' || !handoff) throw new Error('critical_visual_phase_not_reached');
    const owner = await game.frameElement();
    try {
      const title = await owner.getAttribute('title');
      if (selected.some(check => title !== `Interactive Scene ${check.sceneId}`))
        throw new Error('critical_visual_scene_mismatch');
    } finally { await owner.dispose(); }
    const observed = await measureStudentVisualTargets(page, game, profile.frames, selected);
    if (!observed.handoff) throw new Error('critical_visual_phase_not_reached');
    return new Map(selected.map((check, index) => [check.id, { ...observed.rows[index],
      documentTimeOrigin: observed.documentTimeOrigin, level: observed.level }]));
  };
  return observeChecks(page, profile, checks, phase, null, { failureScreenshotPath, measureBatch });
}

export function slideVisualSource(scene, check) {
  if (scene?.id !== check.sceneId || scene.type !== 'slide' || scene.content?.type !== 'slide') return undefined;
  const elements = scene.content.canvas?.elements?.filter(element => element.id === check.targetId);
  if (elements?.length !== 1 || elements[0].type !== (check.targetType ?? 'image')) return undefined;
  if (check.targetType === 'text' && (typeof elements[0].content !== 'string' || !elements[0].content)) return undefined;
  return elements[0];
}

async function readSlideTextBinding(native, target, source, expectedText) {
  await native.waitForFunction(() => document.fonts.status === 'loaded', null, { timeout: 10000 });
  const visible = await target.evaluate((element, { sourceHtml, expected }) => {
    const normalize = text => text.normalize('NFC').replace(/\s+/gu, ' ').trim();
    const template = document.createElement('template');
    template.innerHTML = sourceHtml;
    if (template.innerHTML !== element.innerHTML || normalize(template.content.textContent) !== expected
        || normalize(element.innerText) !== expected || !element.checkVisibility({ visibilityProperty: true, opacityProperty: true })
        || element.querySelector('img,svg,canvas,video,iframe,input,textarea,script,style,object')) return null;
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const styles = new Set();
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (!normalize(node.data)) continue;
      const parent = node.parentElement;
      if (!parent?.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return null;
      const style = getComputedStyle(parent);
      const font = [style.fontStyle, style.fontWeight, style.fontSize, style.fontFamily].join(' ');
      if (!document.fonts.check(font, node.data)) return null;
      const range = document.createRange();
      range.selectNodeContents(node);
      const boxes = [...range.getClientRects()];
      if (!boxes.some(box => box.width > 0 && box.height > 0)) return null;
      styles.add(font);
    }
    return styles.size && document.fonts.status === 'loaded' ? [...styles].sort() : null;
  }, { sourceHtml: source.content, expected: expectedText });
  if (!visible) throw new Error('critical_visual_text_source_or_visibility_mismatch');
  return { authoredHtmlSha256: digest(source.content), textSha256: digest(expectedText), fontSetStatus: 'loaded',
    observedFontStyles: visible };
}

export async function observeSlideCriticalVisualChecks(page, native, profile, sceneId, checks, options) {
  if (checks.length > 1 && checks.every(check => !check.targetType)) {
    const measureBatch = async selected => {
      if (selected.some(check => check.sceneId !== sceneId)) throw new Error('critical_visual_scene_mismatch');
      const observed = await measureStudentVisualTargets(page, native, profile.frames, selected, { slideId: sceneId });
      return new Map(selected.map((check, index) => {
        const { geometry, imageSource, error } = observed.rows[index];
        return [check.id, { geometry, error, documentTimeOrigin: observed.documentTimeOrigin,
          imageSource: imageSource ? digest(imageSource) : undefined }];
      }));
    };
    return observeChecks(page, profile, checks, 'slide-initial', null, { ...options, measureBatch });
  }
  return observeChecks(page, profile, checks, 'slide-initial', async check => {
    if (check.sceneId !== sceneId) throw new Error('critical_visual_scene_mismatch');
    const rendered = native.locator(`[data-mira-rendered-scene=${JSON.stringify(sceneId)}]`);
    if (await rendered.count() !== 1 || !(await rendered.isVisible())) throw new Error('critical_visual_scene_mismatch');
    const owner = rendered.locator(`[id="screen-element-${check.targetId}"]`);
    if (await owner.count() !== 1) throw new Error('visual_target_not_unique');
    if (check.targetType === 'text') {
      const source = slideVisualSource(options?.slide, check);
      if (!source) throw new Error('critical_visual_text_source_missing');
      const target = owner.locator('.text.ProseMirror-static');
      if (await target.count() !== 1) throw new Error('visual_target_not_unique');
      const textBinding = await readSlideTextBinding(native, target, source, check.expectedText);
      const passiveText = await target.evaluate(element => getComputedStyle(element).pointerEvents === 'none');
      return { frame: native, target, hitLeaf: true, textBinding, passiveText };
    }
    const target = owner.locator('img');
    if (await target.count() === 0) await target.waitFor({ state: 'attached', timeout: 10000 });
    if (await target.count() !== 1) throw new Error('visual_target_not_unique');
    await target.evaluate(image => image.decode());
    return { frame: native, target, hitLeaf: true };
  }, options);
}

// A result declaration attaches to one original held demonstration and its
// immediately following ordinary narration, never an initial or handoff clip.
export function resultVisualSource(scene, check) {
  if (scene?.type !== 'interactive' || scene.id !== check.sceneId || check.phase !== 'teacher-result') return false;
  const index = scene.actions.findIndex(action => action.id === check.actionId);
  return index >= 0 && scene.actions[index].type === 'widget_setState'
    && scene.actions[index].waitForDemoResult === true && scene.actions[index + 1]?.type === 'speech'
    && scene.actions[index + 1].id === check.speechActionId;
}

export async function measureResultVisualTargets(page, game, profile, checks) {
  if (!profile?.passed || profile.outerViewport?.join('x') !== '640x360' || profile.frames?.length !== 2) {
    throw new Error('critical_visual_profile_missing');
  }
  const observed = await measureStudentVisualTargets(page, game, profile.frames,
    checks.map(check => ({ ...check, result: true })));
  return observed.rows.map(({ geometry, type, error }, index) => {
    if (error) throw new Error(error);
    if (!geometry.samplePointsHit || !['left', 'top', 'width', 'height'].every(key =>
      Math.abs(geometry.bounds[key] - geometry.visible[key]) <= .5)) throw new Error('critical_visual_clipped_or_obscured');
    const pixelRegion = pixelBox(geometry.visible);
    if (pixelRegion.width <= 0 || pixelRegion.height <= 0) throw new Error('critical_visual_result_roi_empty');
    return { id: checks[index].id, targetId: checks[index].targetId, targetType: type, geometry, pixelRegion };
  });
}

export async function readBoundResultPixels(page, checks, bytes, before, after, phase = 'teacher-result') {
  if (!bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))
      || bytes.length < 24 || bytes.readUInt32BE(16) !== 640 || bytes.readUInt32BE(20) !== 360) {
    throw new Error('critical_visual_result_requires_original_640_png');
  }
  if (checks.length !== before.length || checks.length !== after.length) throw new Error('critical_visual_result_capture_incomplete');
  const dataUrl = 'data:image/png;base64,' + bytes.toString('base64');
  const results = [];
  for (const [i, check] of checks.entries()) {
    validateCriticalVisualChecks([check]);
    if (check.phase !== phase) throw new Error('critical_visual_phase_not_reached');
    const a = before[i], b = after[i];
    if (a.id !== check.id || b.id !== check.id || a.targetId !== check.targetId || b.targetId !== check.targetId
        || a.targetType !== b.targetType || !sameCaptureGeometry(a.geometry, b.geometry)) {
      throw new Error('critical_visual_capture_geometry_changed');
    }
    const baseline = Buffer.from((check.baselineDataUrl ?? '').replace(/^data:image\/png;base64,/, ''), 'base64');
    if (digest(baseline) !== check.baseline.sha256) throw new Error('critical_visual_baseline_hash_mismatch');
    const baselineFeature = colorCoreComponent(await readPixels(page, check.baselineDataUrl), check.colorCore);
    if (!largeEnough(baselineFeature, check.minimum)) throw new Error('critical_visual_baseline_feature_too_small');
    assertCriticalVisualPixelCapacity(check, a.geometry.visible);
    const feature = colorCoreComponent(await readPixels(page, dataUrl, a.geometry.visible), check.colorCore);
    results.push({ id: check.id, targetId: check.targetId, targetType: a.targetType,
      baselineSha256: check.baseline.sha256, before: a.geometry, after: b.geometry,
      pixelRegion: a.pixelRegion, baselineFeature, feature, passed: largeEnough(feature, check.minimum) });
  }
  return { phase, screenshotSha256: digest(bytes), checks: results,
    passed: results.length > 0 && results.every(result => result.passed) };
}
