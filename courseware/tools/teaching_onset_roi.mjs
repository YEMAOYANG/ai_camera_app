import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { assertCriticalVisualPixelCapacity, colorCoreComponent, largeEnough, readPixels } from './critical_visual_checks.mjs';
import { measureStudentClassroomProfile, measureStudentTarget } from './student_viewport_measurement.mjs';

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const format = 'mira.courseware.teaching-onset-roi.v1';
const maxGapMs = 180;
const startupAndTransitionAllowanceMs = 20000;
const maxWaitForOnsetMs = 120000;

export function planTeachingOnsetRoi(selection, teaching, checks) {
  if (!selection) return null;
  const { sceneId, speechId, checkId } = selection;
  assert.ok([sceneId, speechId, checkId].every(value => /^[\w-]+$/.test(value)));
  const plan = teaching.find(row => row.scene.id === sceneId);
  const check = checks.find(row => row.id === checkId && row.sceneId === sceneId);
  const actions = plan?.scene.actions ?? [];
  const index = actions.findIndex(action => action.id === speechId);
  const preceding = actions[index - 1];
  const clip = plan?.clips.find(candidate => candidate.actionId === speechId);
  assert.ok(check && clip && preceding?.type === 'spotlight' && preceding.elementId === check.targetId,
    'Teaching ROI requires the exact declared picture spotlit immediately before its original speech');
  assert.equal(plan.clips.filter(candidate => candidate.audioPath === clip.audioPath).length, 1,
    'Teaching onset WAV must identify one original speech action on its slide');
  return { sceneId, check, clip, spotlightActionId: preceding.id };
}

export function activeCaptureNearOnset(onset, requested, completed) {
  return [onset, requested, completed].every(Number.isFinite)
    && onset <= requested && requested <= completed && completed - onset <= maxGapMs;
}

export function teachingOnsetWaitMs(plan, precedingWavMs) {
  const selected = plan.clips.findIndex(clip => clip.actionId === plan.onsetPlan.clip.actionId);
  assert.ok(selected >= 0 && Array.isArray(precedingWavMs) && precedingWavMs.length === selected
    && precedingWavMs.every(ms => Number.isSafeInteger(ms) && ms > 0),
  'Teaching onset needs the original duration of every preceding WAV');
  const wait = precedingWavMs.reduce((total, ms) => total + ms, startupAndTransitionAllowanceMs);
  assert.ok(wait <= maxWaitForOnsetMs, 'Teaching onset exceeds the bounded diagnostic window');
  return wait;
}

export function stableSpotlight(samples, start, end, onsetVisual) {
  if (!onsetVisual?.geometry || !onsetVisual?.picture) return false;
  const before = samples.filter(row => row.epochMs <= start).at(-1);
  const after = samples.find(row => row.epochMs >= end);
  if (!before || !after || start - before.epochMs > 40 || after.epochMs - end > 40) return false;
  const span = samples.filter(row => row.epochMs >= before.epochMs && row.epochMs <= after.epochMs);
  return span.every((row, index) => row.geometry === onsetVisual.geometry
    && JSON.stringify(row.picture) === JSON.stringify(onsetVisual.picture)
    && (!index || row.epochMs - span[index - 1].epochMs <= 40));
}

export function readTrustedTeachingOnset({ sceneId, audioPath }, capture = window.__previewTeaching) {
  if (capture?.sceneId !== sceneId) return false;
  const clip = capture.clips.at(-1);
  return clip?.audioPath === audioPath && clip.trustedPlaying === true && Number.isFinite(clip.startedMs)
    && clip.endedMs === null && !clip.error && !clip.interrupted && clip.muted === false
    && clip.playbackRate === 1 && clip.spotlightAtOnset?.geometry && clip.spotlightAtOnset?.picture
    ? clip : false;
}

export async function measureTeachingOnsetChecks(checks, frameUrl, frameSha256, measure, pixels) {
  // Read each region's geometry before decoding any pixels from the shared frame.
  const measured = [];
  for (const check of checks) {
    const result = { checkId: check.id, targetId: check.targetId, baselineSha256: check.baseline.sha256,
      frameSha256, minimum: check.minimum, passed: false };
    measured.push({ check, result });
    try {
      result.geometry = await measure(check);
    } catch (error) {
      result.error = error.message.split('\n')[0];
    }
  }
  for (const { check, result } of measured) {
    if (result.error) continue;
    try {
      const baseline = Buffer.from(check.baselineDataUrl.replace(/^data:image\/png;base64,/, ''), 'base64');
      assert.equal(digest(baseline), check.baseline.sha256, 'Declared teaching ROI baseline hash changed');
      result.baselineFeature = colorCoreComponent(await pixels(check.baselineDataUrl), check.colorCore);
      assert.ok(largeEnough(result.baselineFeature, check.minimum), 'Declared teaching ROI baseline is too small');
      result.feature = colorCoreComponent(await pixels(frameUrl, result.geometry.visible), check.colorCore);
      assert.ok(largeEnough(result.feature, check.minimum),
        'Teaching ROI color core does not reach the unchanged threshold in the onset window');
      result.passed = true;
    } catch (error) {
      result.error = error.message.split('\n')[0];
    }
  }
  return measured.map(({ result }) => result);
}

export async function observeTeachingOnsetRoi(outer, native, plan, workspace, waitForOnsetMs) {
  const { sceneId, check, clip, spotlightActionId } = plan;
  const checks = plan.checks ?? [check];
  const grouped = checks.length > 1;
  const result = { schemaVersion: format, passed: false, sceneId, spotlightActionId, actionId: clip.actionId,
    phase: 'recorded-teaching-onset',
    audioPath: clip.audioPath, wavSha256: clip.sha256,
    ...(grouped ? { checkIds: checks.map(item => item.id), checks: [] }
      : { checkId: check.id, baselineSha256: check.baseline.sha256 }),
    frames: [], maximumOnsetDistanceMs: maxGapMs, waitForOnsetMs,
    precision: 'one active outer screenshot after trusted playing, with stable spotlight observations bracketing onset and capture; not simultaneous physical presentation' };
  let measuredBytes;
  try {
    const marker = await native.waitForFunction(readTrustedTeachingOnset,
      { sceneId, audioPath: clip.audioPath }, { timeout: waitForOnsetMs });
    const clipState = await marker.jsonValue();
    await marker.dispose();
    assert.ok(!clipState.muted && clipState.playbackRate === 1, 'Original teaching audio is muted or retimed');
    const epoch = await native.evaluate(() => performance.timeOrigin);
    const onset = epoch + clipState.startedMs;
    result.startedEpochMs = onset;
    result.spotlightAtTrustedPlaying = clipState.spotlightAtOnset ?? null;
    const requested = Date.now();
    const budget = Math.floor(onset + maxGapMs - requested);
    assert.ok(budget > 0 && requested >= onset, 'Active screenshot cannot begin within the onset time window');
    const bytes = await outer.screenshot({ type: 'png', scale: 'css', timeout: budget });
    const completed = Date.now();
    assert.ok(bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])), 'Original frame is not PNG');
    assert.equal(bytes.readUInt32BE(16), 640, 'Wrong original frame width');
    assert.equal(bytes.readUInt32BE(20), 360, 'Wrong original frame height');
    measuredBytes = bytes;
    const frame = { phase: 'onset-window', sha256: digest(bytes),
      captureRequestedEpochMs: requested, captureCompletedEpochMs: completed };
    result.frames.push(frame);
    assert.ok(activeCaptureNearOnset(onset, requested, completed), 'Active screenshot exceeded the trusted onset window');
    const covered = await native.waitForFunction(end =>
      window.__previewTeaching?.roiSamples.at(-1)?.epochMs >= end, completed,
    { timeout: 250 });
    await covered.dispose();
    const samples = await native.evaluate(() => window.__previewTeaching?.roiSamples ?? []);
    const playbackAfterCapture = await native.evaluate(({ sceneId, audioPath }) => {
      const capture = window.__previewTeaching;
      const current = capture?.sceneId === sceneId && capture.clips.at(-1);
      const media = capture?.roiPlaybackState?.();
      return current?.audioPath === audioPath ? {
        timeOrigin: performance.timeOrigin, startedMs: current.startedMs,
        active: current.trustedPlaying && current.endedMs === null && !current.error && !current.interrupted
          && media?.paused === false && !media.ended && !media.muted && media.playbackRate === 1,
      } : null;
    }, { sceneId, audioPath: clip.audioPath });
    result.playbackAfterCapture = playbackAfterCapture;
    assert.ok(playbackAfterCapture?.active && playbackAfterCapture.timeOrigin === epoch
      && playbackAfterCapture.startedMs === clipState.startedMs, 'The recording or scene changed during capture');
    const onsetVisual = result.spotlightAtTrustedPlaying;
    assert.ok(onsetVisual && Math.abs(onsetVisual.epochMs - onset) <= 25,
      'Spotlight observation could not be tied to the trusted playing callback');
    assert.ok(stableSpotlight(samples, onset, completed, onsetVisual),
      'Spotlight target, scope or geometry may have changed between onset and the original screenshot');
    const profile = await measureStudentClassroomProfile(outer, native);
    const target = native.locator(`[data-mira-rendered-scene="${sceneId}"] [id="screen-element-${check.targetId}"] img`);
    const frameUrl = 'data:image/png;base64,' + bytes.toString('base64');
    const measured = await measureTeachingOnsetChecks(checks, frameUrl, frame.sha256, async current => {
      assert.equal(current.targetId, check.targetId, 'Teaching ROI is bound to another image');
      const geometry = await measureStudentTarget(outer, native, target, profile.frames, current.region, { hitLeaf: true });
      const { bounds, visible, samplePointsHit } = geometry;
      assert.ok(samplePointsHit && ['left','top','width','height'].every(k => Math.abs(bounds[k] - visible[k]) <= .5),
        'Declared teaching ROI is clipped or obscured');
      const picture = onsetVisual.picture;
      const [x,y,w,h] = current.region;
      const { contentBox } = profile.frames[0];
      const expected = { left: contentBox.left + picture[0] + picture[2]*x,
        top: contentBox.top + picture[1] + picture[3]*y, width: picture[2]*w, height: picture[3]*h };
      assert.ok(Object.keys(expected).every(k => Math.abs(expected[k] - bounds[k]) <= .5),
        'Current nested ROI geometry differs from the observed onset geometry');
      assertCriticalVisualPixelCapacity({ ...current, speechActionId: clip.actionId }, visible);
      return geometry;
    }, (url, region) => readPixels(outer, url, region));
    if (grouped) {
      result.checks = measured;
    } else {
      const [single] = measured;
      for (const key of ['geometry', 'baselineFeature', 'error']) {
        if (single[key] !== undefined) result[key] = single[key];
      }
      if (single.feature !== undefined) frame.feature = single.feature;
    }
    result.passed = measured.every(item => item.passed);
  } catch (error) {
    result.error = error.message.split('\n')[0];
  }
  if (measuredBytes) {
    const capture = path.join(workspace, `${sceneId}-${clip.actionId}-onset-active.png`);
    try {
      await writeFile(capture, measuredBytes, { flag: 'wx', mode: 0o600 });
      result.frames[0].path = capture;
    } catch (error) {
      result.passed = false;
      result.frameWriteError = error.message.split('\n')[0];
    }
  }
  return result;
}
