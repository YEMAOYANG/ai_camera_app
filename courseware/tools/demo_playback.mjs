/**
 * Compare explicitly declared result pictures and original clips in a private native preview.
 *
 * Run under tools/task_tmp.py with a preview.py --binding-only file:
 *   node courseware/tools/demo_playback.mjs BUILD BINDING < PLAN
 * PLAN identifies the alias, bodyFileSha256 and sceneId and supplies checks:
 * [{ actionId, phase: "demo" or "gameplay", image: "pic-<sha>.png", box: [x,y,w,h],
 *    alternatives: [{ image: "pic-<sha>.png", region: [left,top,width,height] }] }].
 * Each alternative is a different result from the same scene. Its optional normalized
 * region (0–1) identifies the part that would display that different result.
 * Optional inputs tap named kit controls. MIRA_DEMO_SAVE_FRAMES=1 keeps at most
 * two actual 640×360 compositor frames per action in the private task directory.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, realpath, stat, statfs, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { basename, isAbsolute, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from '../../student-web/node_modules/playwright/index.mjs';
import { startPrivatePreviewRelay } from './private_preview_relay.mjs';
import { installPrivatePreviewProgress, observePreviewClassroom, readPreviewBinding } from './student_playback.mjs';

const hex = /^[a-f0-9]{64}$/;
const id = /^[A-Za-z0-9_-]+$/;
const buttons = new Set(['up', 'down', 'left', 'right', 'action']);
const colorTolerance = 20;
const wholePicture = [0, 0, 1, 1];
// The evidence must resolve the first start within one 30 fps frame.
const maxCompositorWindowMs = 1000 / 30;
const require = createRequire(new URL('../../student-web/package.json', import.meta.url));

export function planDemoPlayback(binding, plan) {
  assert.ok(hex.test(plan.bodyFileSha256) && plan.bodyFileSha256 === binding.bodyFileSha256,
    'Demo plan must identify the exact frozen body file');
  assert.ok(id.test(plan.sceneId), 'Use an exact interactive scene ID');
  const scene = binding.projection.scenes.find(item => item.id === plan.sceneId && item.type === 'interactive');
  assert.ok(scene, 'The requested interactive scene is absent');
  assert.ok(Array.isArray(plan.checks) && plan.checks.length, 'Declare the speech actions that require a picture');
  const inputs = plan.inputs ?? [];
  assert.ok(Array.isArray(inputs) && inputs.every(input => buttons.has(input)), 'Use named kit touch controls');
  const mediaPrefix = '/api/classroom-media/' + binding.classroomId + '/media/';
  function pictureReference(image) {
    const imageSha256 = /^pic-([a-f0-9]{64})\.png$/.exec(image)?.[1];
    const imagePath = mediaPrefix + image;
    assert.ok(imageSha256 && scene.content.html.includes(imagePath),
      'The result and alternatives must be registered pictures in the exact scene');
    return { imagePath, imageSha256 };
  }
  const seen = new Set();
  const checks = plan.checks.map(({ actionId, phase, image, box, alternatives = [] }) => {
    assert.ok(id.test(actionId) && !seen.has(actionId) && ['demo', 'gameplay'].includes(phase),
      'Use one phase and result picture for each exact speech action');
    seen.add(actionId);
    const action = scene.actions.find(action => action.id === actionId && action.type === 'speech');
    const audioPath = action?.audioUrl;
    const audioName = audioPath?.slice(mediaPrefix.length);
    const audioSha256 = /([a-f0-9]{64})\.wav$/.exec(audioName ?? '')?.[1];
    assert.ok(audioPath?.startsWith(mediaPrefix) && /^[\w.-]+\.wav$/.test(audioName) && audioSha256
      && scene.actions.filter(item => item.audioUrl === audioPath).length === 1,
    'The speech must have its own exact recorded audio URL');
    assert.ok(Array.isArray(box) && box.length === 4 && box.every(Number.isFinite)
      && box[0] >= 0 && box[1] >= 0 && box[2] > 0 && box[3] > 0, 'Declare the actual result draw rectangle');
    const picture = pictureReference(image);
    assert.ok(Array.isArray(alternatives), 'Declare alternatives as a list of result pictures');
    const declared = new Map();
    for (const { image: source, region = wholePicture } of alternatives) {
      const other = pictureReference(source);
      assert.ok(Array.isArray(region) && region.length === 4 && region.every(Number.isFinite)
        && region[0] >= 0 && region[1] >= 0 && region[2] > 0 && region[3] > 0
        && region[0] + region[2] <= 1 && region[1] + region[3] <= 1, 'Use a normalized result contrast region');
      if (other.imageSha256 === picture.imageSha256) continue;
      assert.ok(!declared.has(other.imageSha256), 'Declare each alternative picture once');
      declared.set(other.imageSha256, { ...other, region });
    }
    return { actionId, phase, audioPath, audioSha256, ...picture, box, alternatives: [...declared.values()] };
  });
  return { scene, checks, inputs };
}

// The private relay's normal direct media route is observable without changing
// the browser's media sources. Record the first trusted playing per episode.
export function captureDemoPlayback({ sceneId, checks }) {
  const root = window === window.top;
  const clips = [];
  const tracked = new WeakMap();
  window.__miraDemoCapture = { clips };
  function path(element) {
    try {
      const source = element.currentSrc || element.src;
      const url = new URL(source, document.baseURI);
      return url.protocol === 'http:' ? url.pathname : null;
    } catch { return null; }
  }
  function track(element) {
    const state = { episode: null };
    tracked.set(element, state);
    element.addEventListener('playing', event => {
      const { episode } = state;
      if (!event.isTrusted || !episode || episode.started || path(element) !== episode.audioPath) return;
      episode.started = true;
      if (!element.muted && element.volume > 0 && element.duration > 0
          && (!root || document.querySelector('[data-mira-rendered-scene="' + sceneId + '"]'))) {
        clips.push({ audioPath: episode.audioPath, startedMs: performance.timeOrigin + event.timeStamp,
          durationMs: element.duration * 1000 });
      }
    });
    element.addEventListener('timeupdate', event => {
      if (event.isTrusted && state.episode?.started && element.currentTime > 0) state.episode.advanced = true;
    });
    element.addEventListener('ended', event => {
      if (event.isTrusted && state.episode && element.ended) state.episode.ended = true;
    });
    return state;
  }
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function (...args) {
    const audioPath = path(this);
    const check = checks.find(check => check.audioPath === audioPath
      && (root ? check.phase === 'demo' : check.phase === 'gameplay'));
    if (this instanceof HTMLAudioElement && check) {
      const state = tracked.get(this) ?? track(this);
      const { episode } = state;
      if (!episode || episode.audioPath !== audioPath || episode.ended || this.ended
          || (episode.advanced && this.paused && this.currentTime === 0)) {
        state.episode = { audioPath, started: false, advanced: false, ended: false };
      }
    }
    return play.apply(this, args);
  };
}

function channelDistance(left, leftAt, right, rightAt) {
  return Math.max(Math.abs(left[leftAt] - right[rightAt]), Math.abs(left[leftAt + 1] - right[rightAt + 1]),
    Math.abs(left[leftAt + 2] - right[rightAt + 2]));
}

// Compare the immutable PNG against the visible pixels in a top-level Chrome
// frame. Low-gradient samples avoid mistaking different fractional resampling
// of fine lettering for a different picture. Require coverage and color detail.
function resultPictureConfidence(screen, expected, width, height) {
  let opaque = 0, samples = 0, matches = 0;
  const colors = new Set();
  for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) {
    const at = (y * width + x) * 4;
    if (expected[at + 3] < 245) continue;
    opaque++;
    const close = offset => expected[at + offset + 3] >= 245
      && channelDistance(expected, at, expected, at + offset) <= colorTolerance;
    if ((!close(-4) && !close(4)) || (!close(-4 * width) && !close(4 * width))) continue;
    const [red, green, blue] = expected.subarray(at, at + 3);
    colors.add((red >> 5) * 64 + (green >> 5) * 8 + (blue >> 5));
    samples++;
    let found = false;
    for (let dy = -1; dy <= 1 && !found; dy++) for (let dx = -1; dx <= 1 && !found; dx++) {
      const pixel = ((y + dy) * width + x + dx) * 4;
      found = channelDistance(screen, pixel, expected, at) <= colorTolerance;
    }
    if (found) matches++;
  }
  const matchedFraction = samples ? matches / samples : 0;
  return { matches: samples >= Math.max(32, opaque / 2) && colors.size >= 4 && matchedFraction >= 0.98,
    matchedFraction, comparedPixels: samples };
}

export function resultPictureMatches(screen, expected, width, height) {
  return resultPictureConfidence(screen, expected, width, height).matches;
}

function compareContrast(screen, expected, alternative, width, height) {
  const { pixels, region, imageSha256 } = alternative;
  const [left, top, spanX, spanY] = region;
  const expectedHits = { count: 0, columns: new Set(), rows: new Set() };
  const otherHits = { count: 0, columns: new Set(), rows: new Set() };
  let contrastPixels = 0;
  for (let y = Math.ceil(top * height); y < Math.floor((top + spanY) * height); y++) {
    for (let x = Math.ceil(left * width); x < Math.floor((left + spanX) * width); x++) {
      const at = (y * width + x) * 4;
      if (expected[at + 3] < 245 || pixels[at + 3] < 245
        || channelDistance(expected, at, pixels, at) <= 2 * colorTolerance) continue;
      // Do not move individual pixels to make numbers match. These source
      // colors are far enough apart to preclude matching both at this point.
      contrastPixels++;
      const hit = channelDistance(screen, at, expected, at) <= colorTolerance ? expectedHits
        : channelDistance(screen, at, pixels, at) <= colorTolerance ? otherHits : null;
      if (hit) {
        hit.count++;
        hit.columns.add(x);
        hit.rows.add(y);
      }
    }
  }
  // An isolated speck is too weak. Require unopposed samples across both axes.
  const clear = (own, opposite) => own.count >= Math.max(4, contrastPixels / 2)
    && own.columns.size >= 2 && own.rows.size >= 2 && opposite.count === 0;
  const favored = clear(expectedHits, otherHits) ? 'expected'
    : clear(otherHits, expectedHits) ? 'alternative' : 'ambiguous';
  return { imageSha256, region, contrastPixels, expectedHits: expectedHits.count, alternativeHits: otherHits.count, favored };
}

export function identifyResultPicture(screen, expected, alternatives, width, height) {
  const presence = resultPictureConfidence(screen, expected, width, height);
  const contrasts = presence.matches
    ? alternatives.map(other => compareContrast(screen, expected, other, width, height)) : [];
  const other = contrasts.find(item => item.favored === 'alternative');
  const pictureIdentity = !presence.matches ? 'not_matched' : other ? 'different_picture'
    : contrasts.length && contrasts.every(item => item.favored === 'expected') ? 'confirmed' : 'ambiguous_picture';
  return { ...presence, pictureIdentity, contrasts, ...(other ? { alternativeSha256: other.imageSha256 } : {}) };
}

export function compareDemoPlayback(check, clips, frames, verifiedMedia) {
  const audio = clips.filter(clip => clip.audioPath === check.audioPath);
  const exactMedia = [ [check.audioPath, check.audioSha256], [check.imagePath, check.imageSha256] ]
    .every(([path, sha256]) => verifiedMedia.some(item => item.path === path && item.sha256 === sha256 && item.requests > 0));
  const start = audio.length === 1 ? audio[0].startedMs : null;
  const firstSimilarCard = frames.find(frame => frame.matches);
  const firstVisible = frames.find(frame => frame.pictureIdentity === 'confirmed');
  const boundary = frames.findIndex(frame => frame.ms >= start);
  const bracket = boundary > 0 ? frames.slice(boundary - 1, boundary + 1) : [];
  const [before, after] = bracket;
  // A long gap cannot certify visibility. Use the median surrounding cadence
  // so one unrelated dropped frame does not widen the evidence window.
  const local = frames.slice(Math.max(0, boundary - 4), boundary + 5);
  const neighbors = local.slice(1).map((frame, index) => frame.ms - local[index].ms)
    .filter((delta, index) => delta > 0 && local[index + 1] !== after).sort((a, b) => a - b);
  const clockQuanta = delta => Math.round(delta * 10);
  const typicalMs = neighbors[Math.floor((neighbors.length - 1) / 2)];
  const precisionMs = Math.min(maxCompositorWindowMs, typicalMs);
  const bracketing = before && after && before.ms < start && after.ms > start && neighbors.length >= 2
    && clockQuanta(after.ms - before.ms) <= clockQuanta(precisionMs);
  const status = !exactMedia || !Number.isFinite(start) || !firstSimilarCard ? 'insufficient_evidence'
    : !bracketing ? 'timing_uncertain'
    : before.pictureIdentity === 'confirmed' && after.pictureIdentity === 'confirmed' ? 'result_visible_at_start'
    : before.pictureIdentity === 'different_picture' && after.pictureIdentity === 'different_picture'
        && before.alternativeSha256 === after.alternativeSha256
      ? 'different_picture_at_start'
    : before.matches && after.matches ? 'ambiguous_picture'
    : !before.matches && !after.matches && firstVisible?.ms > after.ms ? 'audio_before_result' : 'timing_uncertain';
  return { ...check, status, passed: status === 'result_visible_at_start',
    audioStartedMs: start, clipMatches: audio.length, firstVisibleMs: firstVisible?.ms ?? null,
    firstSimilarCardMs: firstSimilarCard?.ms ?? null,
    compositorFramesAtStart: bracket, compositorWindowMs: before && after ? after.ms - before.ms : null,
    evidencePrecisionLimitMs: Number.isFinite(precisionMs) ? precisionMs : null };
}

export async function observeCompositor(context, page) {
  const cdp = await context.newCDPSession(page);
  const frames = [];
  const diagnostics = { timestampSource: 'Page.screencastFrame metadata.timestamp * 1000',
    timestampUnit: 'epoch milliseconds', startedEpochMs: Date.now(), receivedFrames: 0, acceptedFrames: 0,
    rejectedMetadataFrames: 0, rejectedNonIncreasingFrames: 0, evictedFrames: 0, bufferLimit: 480 };
  cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    const receivedEpochMs = Date.now();
    diagnostics.receivedFrames++;
    diagnostics.lastReceivedEpochMs = receivedEpochMs;
    cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
    if (!Number.isFinite(metadata.timestamp) || metadata.pageScaleFactor !== 1
        || metadata.offsetTop !== 0 || metadata.scrollOffsetX !== 0 || metadata.scrollOffsetY !== 0) {
      diagnostics.rejectedMetadataFrames++;
      return;
    }
    const ms = metadata.timestamp * 1000;
    if (ms <= (frames.at(-1)?.ms ?? -Infinity)) {
      diagnostics.rejectedNonIncreasingFrames++;
      return;
    }
    diagnostics.acceptedFrames++;
    frames.push({ data, ms, receivedEpochMs });
    if (frames.length > diagnostics.bufferLimit) {
      frames.shift();
      diagnostics.evictedFrames++;
    }
  });
  await cdp.send('Page.startScreencast', { format: 'png', maxWidth: 640, maxHeight: 360, everyNthFrame: 1 });
  return { frames, diagnostics, close: () => cdp.send('Page.stopScreencast') };
}

async function projectResult(frameElement, frame, check) {
  const geometry = await frame.evaluate(() => {
    const canvas = window.K?.game?.current?.canvas;
    if (!canvas || !canvas.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return null;
    const { x, y, width, height } = canvas.getBoundingClientRect();
    return { x, y, width, height, logical: [canvas.width, canvas.height], viewport: [innerWidth, innerHeight] };
  });
  assert.ok(geometry, 'The declared result has no visible native canvas');
  const host = await frameElement.boundingBox();
  assert.ok(host, 'The native iframe is outside the visible classroom');
  const [x, y, w, h] = check.box;
  const kx = geometry.width / geometry.logical[0] * host.width / geometry.viewport[0];
  const ky = geometry.height / geometry.logical[1] * host.height / geometry.viewport[1];
  const crop = { left: Math.round(host.x + geometry.x * host.width / geometry.viewport[0] + x * kx),
    top: Math.round(host.y + geometry.y * host.height / geometry.viewport[1] + y * ky),
    width: Math.round(w * kx), height: Math.round(h * ky) };
  assert.ok(crop.left >= 0 && crop.top >= 0 && crop.width >= 8 && crop.height >= 8
    && crop.left + crop.width <= 640 && crop.top + crop.height <= 360, 'Result pixels do not fit the visible 640×360 view');
  return crop;
}

async function checkPixels(buildDir, check, crop, frames) {
  const sharp = require('sharp');
  async function reference({ imagePath, imageSha256 }) {
    const original = await readFile(join(buildDir, 'media', basename(imagePath)));
    assert.equal(createHash('sha256').update(original).digest('hex'), imageSha256, 'Result image has drifted');
    return sharp(original).resize(crop.width, crop.height, { fit: 'fill', kernel: 'linear' })
      .toColourspace('srgb').ensureAlpha().raw().toBuffer();
  }
  const expected = await reference(check);
  const alternatives = await Promise.all(check.alternatives.map(async other => ({ ...other, pixels: await reference(other) })));
  const results = [];
  for (const frame of frames) {
    const pixels = await sharp(Buffer.from(frame.data, 'base64')).extract(crop).toColourspace('srgb')
      .ensureAlpha().raw().toBuffer();
    results.push({ ms: frame.ms, ...identifyResultPicture(pixels, expected, alternatives, crop.width, crop.height) });
  }
  return results;
}

async function privateWorkspace(bindingPath) {
  const workspace = await realpath(process.env.MIRA_TASK_TMPDIR);
  const [info, space, binding] = await Promise.all([stat(workspace), statfs(workspace), realpath(bindingPath)]);
  const relativeBinding = relative(workspace, binding);
  assert.ok(info.isDirectory() && info.uid === process.getuid() && !(info.mode & 0o077)
    && relativeBinding && relativeBinding !== '..' && !relativeBinding.startsWith('../') && !isAbsolute(relativeBinding),
  'Run with a private binding from tools/task_tmp.py');
  assert.ok(space.bavail * space.bsize >= 5 * 1024 ** 3, 'Less than 5 GiB available for browser testing');
}

export async function observeDemoPlayback(buildDir, bindingPath, plan) {
  await privateWorkspace(bindingPath);
  // Loading only the compositor from the preview CLI must not wait for that
  // CLI's unfinished top-level await. Navigation is needed only in this flow.
  const { openScene } = await import('./prepublish_gateway_preview.mjs');
  const binding = await readPreviewBinding(bindingPath, plan.alias);
  const { scene, checks, inputs } = planDemoPlayback(binding, plan);
  const relay = await startPrivatePreviewRelay({ bindingPath, buildDir, alias: plan.alias });
  let browser, compositor;
  try {
    browser = await chromium.launch({ channel: 'chrome' });
    const context = await browser.newContext({ viewport: { width: 640, height: 360 }, hasTouch: true, deviceScaleFactor: 1 });
    await context.route('**/*', route => new URL(route.request().url()).origin === relay.origin
      ? route.continue() : route.abort());
    await installPrivatePreviewProgress(context, { runtimeOrigin: relay.origin });
    await context.addInitScript(captureDemoPlayback, { sceneId: scene.id, checks });
    const page = await context.newPage();
    const projection = observePreviewClassroom(page, binding, { runtimeOrigin: relay.origin });
    projection.catch(() => {});
    assert.equal((await page.goto(relay.previewUrl, { waitUntil: 'domcontentloaded' })).status(), 200);
    const verified = await projection;
    await page.getByRole('button', { name: '开始上课', exact: true }).click({ timeout: 20000 });
    if (scene.order !== 1) await openScene(page, scene);
    const frameElement = await page.locator(`iframe[title="Interactive Scene ${scene.id}"]`).elementHandle({ timeout: 20000 });
    const frame = await frameElement.contentFrame();
    assert.ok(frame, 'The verified scene did not mount an interactive iframe');
    const iframeViewport = await frame.evaluate(() => [innerWidth, innerHeight]);
    const crops = new Map();
    for (const check of checks) crops.set(check.actionId, await projectResult(frameElement, frame, check));
    compositor = await observeCompositor(context, page);
    const play = page.getByRole('button', { name: 'Play', exact: true });
    const playing = frame.waitForFunction(() => window.K?.log?.includes('auto:1:loop'),
      null, { timeout: 15000 }).then(() => true, () => false);
    const available = play.waitFor({ state: 'visible', timeout: 15000 }).then(() => true, () => false);
    const start = await Promise.race([playing.then(found => found ? 'started' : null),
      available.then(found => found ? 'play' : null)]);
    if (start === 'play') await play.click();
    if (!start) throw new Error('Native Play and the start of the demonstration were not observed');
    const results = [];
    let phaseStart = -Infinity;
    for (const phase of ['demo', 'gameplay']) {
      const own = checks.filter(check => check.phase === phase);
      if (!own.length) continue;
      const source = phase === 'demo' ? page.mainFrame() : frame;
      let failure;
      let inputIndex = 0;
      if (phase === 'gameplay') {
        try {
          await frame.waitForFunction(() => window.K?.log?.includes('auto:0')
            && !K.game.current.auto && K.game.current.state === 'play', null, { timeout: 45000 });
          phaseStart = await frame.evaluate(() => performance.timeOrigin + performance.now());
          for (const input of inputs) {
            await frame.waitForFunction(() => (window.K?.game?.current?.data?.w?.cool ?? 0) === 0, null, { timeout: 5000 });
            const button = frame.locator(`button[data-arc-input="${input}"]`);
            await button.waitFor({ state: 'visible', timeout: 10000 });
            await frame.waitForFunction(name => document.querySelector(`button[data-arc-input="${name}"]`)?.disabled === false,
              input, { timeout: 10000 });
            await button.tap({ timeout: 10000 });
            await frame.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
            inputIndex++;
          }
        } catch (error) {
          failure = (inputIndex < inputs.length ? `Input ${inputIndex + 1} (${inputs[inputIndex]}): ` : '')
            + error.message.split('\n')[0];
        }
      }
      if (!failure) {
        const audio = source.waitForFunction(paths => paths.every(path =>
          window.__miraDemoCapture.clips.some(clip => clip.audioPath === path)),
        own.map(check => check.audioPath), { timeout: 45000 }).catch(() => {});
        // Wait for the kit event as an end of observation, not as evidence
        // that a child could see the result. The top-level frames decide that.
        const demonstration = phase === 'demo' ? frame.waitForFunction(() => window.K?.log
          ?.some(entry => entry.startsWith('demo:action:')), null, { timeout: 45000 }).then(() => true, () => false) : true;
        const [, happened] = await Promise.all([audio, demonstration]);
        if (!happened) failure = 'No native kit demonstration result was observed';
      }
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const clips = await source.evaluate(() => window.__miraDemoCapture.clips);
      const savedFrames = compositor.frames.filter(frame => frame.ms > phaseStart);
      for (const check of own) {
        try {
          const crop = crops.get(check.actionId);
          assert.deepEqual(await projectResult(frameElement, frame, check), crop, 'Result region moved during playback');
          const frames = !failure && clips.length ? await checkPixels(buildDir, check, crop, savedFrames) : [];
          const report = compareDemoPlayback(check, clips, frames, relay.mediaEvidence());
          if (process.env.MIRA_DEMO_SAVE_FRAMES === '1') {
            for (const [index, observed] of report.compositorFramesAtStart.entries()) {
              const image = savedFrames.find(frame => frame.ms === observed.ms);
              await writeFile(join(process.env.MIRA_TASK_TMPDIR, `${check.actionId}-start-${index}.png`),
                Buffer.from(image.data, 'base64'), { flag: 'wx' });
            }
          }
          results.push({ ...report, crop, ...(failure ? { error: failure } : {}) });
        } catch (error) {
          results.push({ ...compareDemoPlayback(check, clips, [], relay.mediaEvidence()), error: error.message });
        }
      }
    }
    return { schemaVersion: 'mira.courseware.private-demo-playback.v1',
      ok: results.every(check => check.passed), sceneId: scene.id, viewport: [640, 360],
      iframeViewport, clock: 'Chrome compositor and first trusted media playing, epoch milliseconds',
      mode: 'verified private native projection with isolated progress',
      verifiedPreview: verified, checks: results };
  } finally {
    await compositor?.close().catch(() => {});
    await browser?.close();
    await relay.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const plan = JSON.parse(await new Response(process.stdin).text());
    const [buildDir, bindingPath] = process.argv.slice(2);
    const report = await observeDemoPlayback(buildDir, bindingPath, plan);
    console.log(JSON.stringify(report, null, 2));
    process.exitCode = report.ok ? 0 : 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
