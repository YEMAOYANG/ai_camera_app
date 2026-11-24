// Deliberately limited visual checks: an approved local crop, a unique DOM
// target and ROI, and one connected RGB core. This does not judge semantics.
import { createHash } from 'node:crypto';
import { readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { measureStudentTarget } from './student_viewport_measurement.mjs';

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const positive = value => Number.isFinite(value) && value > 0;

export function validateCriticalVisualChecks(checks) {
  if (!Array.isArray(checks)) throw new Error('critical_visual_checks_not_array');
  const ids = new Set();
  for (const check of checks) {
    if (!check || typeof check.id !== 'string' || !check.id || ids.has(check.id)) throw new Error('critical_visual_id_invalid');
    ids.add(check.id);
    if (typeof check.sceneId !== 'string' || !check.sceneId) throw new Error('critical_visual_scene_missing');
    if (check.phase !== 'handoff') throw new Error('critical_visual_phase_invalid');
    if (!/^[A-Za-z][\w:.-]{0,127}$/.test(check.targetId ?? '')) throw new Error('critical_visual_target_invalid');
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

export async function loadCriticalVisualChecks(packageDir) {
  let brief;
  try { brief = JSON.parse(await readFile(path.join(packageDir, 'brief.json'), 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
  const checks = validateCriticalVisualChecks(brief.criticalVisualChecks ?? []);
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

async function readPixels(page, dataUrl, region) {
  return page.evaluate(async ({ dataUrl, region }) => {
    const image = new Image(); image.src = dataUrl; await image.decode();
    const box = region ?? { left: 0, top: 0, width: image.width, height: image.height };
    const left = Math.ceil(box.left), top = Math.ceil(box.top);
    const width = Math.floor(box.left + box.width) - left, height = Math.floor(box.top + box.height) - top;
    if (width <= 0 || height <= 0 || left < 0 || top < 0 || left + width > image.width || top + height > image.height) {
      throw new Error('critical_visual_pixels_outside_image');
    }
    const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(image, left, top, width, height, 0, 0, width, height);
    return { width, height, pixels: Array.from(context.getImageData(0, 0, width, height).data) };
  }, { dataUrl, region });
}

const largeEnough = (feature, minimum) => ['width', 'height', 'area'].every(name => feature[name] >= minimum[name]);

export async function observeCriticalVisualChecks(page, game, profile, checks, { phase, handoff } = {}) {
  const results = [];
  let screenshot;
  for (const check of checks) {
    const result = { id: check.id, phase, baselineSha256: check.baseline.sha256, passed: false };
    try {
      validateCriticalVisualChecks([check]);
      if (phase !== 'handoff' || !handoff) throw new Error('critical_visual_phase_not_reached');
      const realHandoff = await game.evaluate(() => {
        const kit = window.K, current = kit?.game?.current;
        return !!(current && kit.log?.includes('demo:action:1') && kit.log.includes('auto:0') &&
          kit.game.status().state === 'play' && current.auto === false && current.data?.progress === 0 &&
          current.data?.total === 0 && current.stars?.length === 0);
      });
      if (!realHandoff) throw new Error('critical_visual_phase_not_reached');
      const owner = await game.frameElement();
      try {
        if (await owner.getAttribute('title') !== `Interactive Scene ${check.sceneId}`) {
          throw new Error('critical_visual_scene_mismatch');
        }
      } finally { await owner.dispose(); }
      if (!profile?.passed) throw new Error('critical_visual_profile_missing');
      const baselineBytes = Buffer.from((check.baselineDataUrl ?? '').replace(/^data:image\/png;base64,/, ''), 'base64');
      if (digest(baselineBytes) !== check.baseline.sha256) throw new Error('critical_visual_baseline_hash_mismatch');
      const target = game.locator(`[id="${check.targetId}"]`);
      result.geometry = await measureStudentTarget(page, game, target, profile.frames, check.region, { hitLeaf: false });
      const { bounds, visible, samplePointsHit } = result.geometry;
      if (Math.abs(bounds.width - visible.width) > .5 || Math.abs(bounds.height - visible.height) > .5 ||
          !samplePointsHit) throw new Error('critical_visual_clipped_or_obscured');
      result.baselineFeature = colorCoreComponent(await readPixels(page, check.baselineDataUrl), check.colorCore);
      if (!largeEnough(result.baselineFeature, check.minimum)) throw new Error('critical_visual_baseline_feature_too_small');
      screenshot ??= 'data:image/png;base64,' + (await page.screenshot({ type: 'png', scale: 'css' })).toString('base64');
      result.feature = colorCoreComponent(await readPixels(page, screenshot, visible), check.colorCore);
      if (!largeEnough(result.feature, check.minimum)) throw new Error('critical_visual_feature_too_small');
      result.passed = true;
    } catch (error) { result.error = error.message.split('\n')[0]; }
    results.push(result);
  }
  return { passed: results.every(result => result.passed), checks: results };
}
