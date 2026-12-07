// Local-only rehearsal of an exact checked release through the stock gateway and player.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { lstat, readFile, realpath, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { createGateway } from '../../openmaic-runtime/gateway/src/server.mjs';
import { chromium, errors } from '../../student-web/node_modules/playwright/index.mjs';
import { observeClassroomSceneDescriptor } from './classroom_scene_descriptor_witness.mjs';
import { measureGuidedMediaStudentControls } from './guided_media_transport.mjs';
import { projectBrowserInput } from './projected_browser_input.mjs';
import { measureStudentClassroomProfile, measureStudentMinimum, measureStudentTarget, studentMinimumHeaderHeight, studentMinimumViewport } from './student_viewport_measurement.mjs';
import { loadCriticalVisualChecks, observeCriticalVisualChecks, observeSlideCriticalVisualChecks, slideVisualSource, measureResultVisualTargets, readBoundResultPixels, resultVisualSource } from './critical_visual_checks.mjs';
import { observeTeachingOnsetRoi, planTeachingOnsetRoi, teachingOnsetWaitMs } from './teaching_onset_roi.mjs';

const loopback = '127.0.0.1';
const upstreamOrigin = 'http://127.0.0.1:3100';
const studentOrigin = 'http://localhost:3000';
const runtimeToken = 'tbpr_ephemeral_prepublish_preview';
const api = '/internal/learning/textbooks/runtime/';
const learningSessionId = 'prepublish-preview-learning';
const activityStateSchema = 'mira.textbook.activity-state.v1';
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
export function fingerprintPlayerDocument(bytes) {
  const html = Buffer.from(bytes).toString('utf8');
  const buildId = /\\"b\\":\\"([\w-]+)\\"/.exec(html)?.[1] ?? /"b":"([\w-]+)"/.exec(html)?.[1];
  assert.ok(buildId, 'Native HTML has no observed build identity');
  return { buildId, htmlSha256: digest(bytes) };
}

export function verifyResultCapturePins(before, { browserNavigationFingerprint, runtimeFingerprintAfter,
  nativeFingerprintBefore, nativeFingerprintAfter, packageIdentitySha256, packageIdentitySha256After }) {
  const validFingerprint = value => /^[\w-]+$/.test(value?.buildId ?? '')
    && /^[a-f0-9]{64}$/.test(value?.htmlSha256 ?? '');
  assert.ok(validFingerprint(before) && validFingerprint(nativeFingerprintBefore),
    'Missing original Native HTML fingerprint');
  // The stock gateway injects the student layout into Native HTML. Verify
  // each transport's bytes independently and require the same build on both.
  assert.equal(before.buildId, nativeFingerprintBefore.buildId, 'Gateway and Native builds differ');
  assert.deepEqual(browserNavigationFingerprint, before, 'Browser opened a different Gateway HTML document');
  assert.deepEqual(runtimeFingerprintAfter, before, 'Gateway HTML changed during result capture');
  assert.deepEqual(nativeFingerprintAfter, nativeFingerprintBefore, 'Native HTML changed during result capture');
  assert.ok(/^[a-f0-9]{64}$/.test(packageIdentitySha256), 'Missing checked package identity hash');
  assert.equal(packageIdentitySha256After, packageIdentitySha256, 'Checked package identity changed during result capture');
}

const mediaName = /^[a-zA-Z0-9_.-]+$/;
const json = (response, body, status = 200) => {
  response.writeHead(status, { 'content-type': 'application/json' });
  response.end(JSON.stringify(body));
};

export function isPublicPlayerPath(requestPath, classroomId) {
  const url = new URL(requestPath, upstreamOrigin);
  if (!requestPath.startsWith('/') || url.origin !== upstreamOrigin || url.hash) return false;
  if (url.pathname === '/classroom/' + classroomId) {
    return url.searchParams.size === 2 && url.searchParams.get('mira') === '1'
      && url.searchParams.get('textbook') === '1';
  }
  if (url.pathname === '/api/server-providers') return !url.search;
  return !url.search && /^\/(?:_next\/static\/|avatars\/|icons\/|images\/|fonts\/|favicon\.ico$)/.test(url.pathname);
}

// Inspect authored floating details, separately from the main game canvas.
export function collectAuthoredVisualBounds() {
  return [...document.querySelectorAll('body > canvas, body > img, body > :not(#cv):not(.arc-controls) img')]
    .filter(element => {
      for (let node = element; node && node !== document.body; node = node.parentElement) {
        const style = getComputedStyle(node);
        if (node.hidden || node.getAttribute('aria-hidden') === 'true'
            || ['none', 'presentation'].includes(node.getAttribute('role'))
            || node.hasAttribute('data-decorative') || style.display === 'none'
            || style.visibility === 'hidden' || Number(style.opacity) < .05) return false;
      }
      if (element instanceof HTMLImageElement && element.hasAttribute('alt')
          && element.alt === '' && !element.getAttribute('aria-label')) return false;
      const rect = element.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return false;
      const fullCanvas = element instanceof HTMLCanvasElement
        && element.getAttribute('role') !== 'img'
        && rect.left <= 1 && rect.top <= 1
        && rect.right >= innerWidth - 1 && rect.bottom >= innerHeight - 1;
      return !fullCanvas;
    })
    .map(element => ({ id: element.id || null, tag: element.tagName,
      label: element.getAttribute('aria-label') || element.getAttribute('alt') || null,
      bounds: element.getBoundingClientRect().toJSON() }));
}

export function visualControlOverlaps(visuals, controls) {
  const overlaps = [];
  for (const visual of visuals) for (const control of controls) {
    const a = visual.bounds, b = control.bounds;
    const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
    const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
    if (width > 0 && height > 0 && width * height >= 1) {
      overlaps.push({ visual: visual.id || visual.label || visual.tag, control: control.label,
        intersection: { width, height, area: width * height } });
    }
  }
  return overlaps;
}

export function gradePreviewAnswers(questions, submission) {
  const answers = submission.answers;
  if (!answers || typeof answers !== 'object' || Array.isArray(answers)) throw new Error('Invalid quiz submission');
  const byId = new Map(questions.map(question => [question.id, question]));
  return Object.entries(answers).map(([questionId, response]) => {
    const question = byId.get(questionId);
    if (!question || question.type !== 'single' || question.answer?.length !== 1
        || !question.options.some(option => option.value === response)) {
      throw new Error('Quiz answer does not match an exact single-choice question');
    }
    return { questionId, response, correct: response === question.answer[0],
      correctAnswer: question.answer[0], explanation: question.analysis };
  });
}

// One entry per quiz scene in lesson order: that scene's archived questions and how many questions
// are answered once it has been handed in (the in-memory grader accumulates across scenes).
export function quizPlan(releaseClassroom, publicClassroom) {
  const plan = [];
  let answered = 0;
  for (const scene of [...publicClassroom.scenes].sort((a, b) => a.order - b.order).filter(item => item.type === 'quiz')) {
    const questions = releaseClassroom.scenes.find(item => item.id === scene.id)?.content?.questions;
    assert.ok(Array.isArray(questions) && questions.length > 0, 'Quiz scene has no archived questions');
    const shown = scene.content?.questions;
    assert.ok(Array.isArray(shown) && shown.length === questions.length
      && shown.every((question, index) => question.id === questions[index].id),
    'Public and archived quiz questions differ');
    answered += questions.length;
    plan.push({ scene, questions, answeredAfter: answered });
  }
  assert.ok(plan.length > 0, 'Picture quiz rehearsal requires a quiz scene');
  return plan;
}

const guidedRoot = '[data-guided-media-activity]';

export function guidedStudentPlans(release, classroom) {
  const audio = new Map(release.media.filter(item => item.mimeType.startsWith('audio/'))
    .map(item => [item.path, item.sha256]));
  return classroom.scenes.flatMap(scene => {
    if (scene.type !== 'interactive') return [];
    const markup = String(scene.content?.html ?? '')
      .replace(/<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '');
    const declares = name => new RegExp(`<[a-z][^<>]*\\s${name}(?=[\\s=/>])`, 'i').test(markup);
    if (!declares('data-guided-media-activity')) return [];
    const clips = scene.actions.filter(action => action.type === 'speech').map(action => {
      const sha256 = audio.get(action.audioUrl);
      assert.ok(sha256, 'Guided activity narration is outside the checked release');
      return { actionId: action.id, audioPath: action.audioUrl, sha256 };
    });
    assert.ok(clips.length && scene.actions.at(-1)?.type === 'widget_setState',
      'Guided activity needs recorded narration and an authored handoff');
    const previous = classroom.scenes.find(item => item.order === scene.order - 1);
    assert.ok(scene.order === 1 || previous, 'Guided activity is missing its preceding scene');
    const previousClip = previous?.actions?.find(action => action.type === 'speech');
    assert.ok(!previous || (previousClip && audio.has(previousClip.audioUrl)),
      'Guided activity predecessor needs checked recorded narration');
    return [{ scene, previous, previousClip: previousClip && { audioPath: previousClip.audioUrl },
      clips, pictureIds: [], gesture: declares('data-media-gesture') }];
  });
}

export function checkGuidedControlDeclaration(count, gestures, expectedGesture) {
  assert.equal(count, 1, 'Guided activity must render one declared root');
  assert.equal(gestures, Number(expectedGesture), 'Guided gesture declaration does not match its DOM');
}

async function observeGuidedStudent(outer, classroom, plan, startsClassroom) {
  const { scene, previous, previousClip, gesture } = plan;
  let entrance;
  if (!startsClassroom) {
    await armTeaching(classroom, { scene: previous, pictureIds: [] });
    const navigation = await openScene(classroom, previous);
    const playbackControls = async () => ({
      playVisible: await classroom.getByRole('button', { name: 'Play', exact: true }).first().isVisible(),
      pauseVisible: await classroom.getByRole('button', { name: 'Pause', exact: true }).first().isVisible(),
    });
    const before = await playbackControls();
    const startup = await startObservedTeaching(classroom, previous, previousClip);
    entrance = { sceneId: previous.id, navigation, before, startup, after: await playbackControls() };
    if (startup.started.state !== 'started') {
      return { sceneId: scene.id, type: 'guided-media-controls', passed: false, entrance,
        error: 'Preceding narration did not start: ' + startup.started.state };
    }
  }
  await ensureNativeChatOpen(classroom);
  let frame;
  const teaching = await observeTeaching(classroom, plan, startsClassroom, undefined, async () => {
    const owner = await classroom.locator(`iframe[title="Interactive Scene ${scene.id}"]`)
      .elementHandle({ timeout: 20000 });
    try {
      frame = await owner.contentFrame();
      assert.ok(frame, 'Guided activity frame did not load');
    } finally {
      await owner.dispose();
    }
    const root = frame.locator(guidedRoot);
    await root.first().waitFor({ state: 'visible', timeout: 20000 });
    checkGuidedControlDeclaration(await root.count(),
      await root.locator(':scope > [data-media-gesture]').count(), gesture);
  });
  if (!teaching.passed) {
    return { sceneId: scene.id, type: 'guided-media-controls', passed: false, entrance, teaching,
      error: teaching.error ?? 'Guided activity narration did not finish naturally' };
  }
  assert.equal(teaching.navigation, startsClassroom ? 'classroom-start' : 'next-scene');
  await frame.locator(`${guidedRoot}[data-phase="ready"]`).waitFor({ state: 'visible', timeout: 15000 });
  const controls = await measureGuidedMediaStudentControls(outer, classroom, frame, { requireGesture: gesture });
  return { sceneId: scene.id, type: 'guided-media-controls', passed: true, entrance, teaching, controls };
}

export function teachingPlan(release, classroom, sceneIds) {
  const audio = new Map(release.media.filter(item => item.mimeType.startsWith('audio/'))
    .map(item => [item.path, item.sha256]));
  return sceneIds.map(id => {
    const scene = classroom.scenes.find(item => item.id === id && item.type === 'slide');
    assert.ok(scene && scene.content?.type === 'slide', 'Teaching rehearsal requires an ordinary slide');
    const clips = scene.actions.filter(action => action.type === 'speech').map(action => {
      const sha256 = audio.get(action.audioUrl);
      assert.ok(sha256, 'Teaching slide has a narration clip outside the checked release');
      return { actionId: action.id, audioPath: action.audioUrl, sha256 };
    });
    assert.ok(clips.length > 0, 'Teaching slide has no recorded narration');
    const pictureIds = scene.content.canvas.elements.filter(element => element.type === 'image')
      .map(element => element.id);
    return { scene, clips, pictureIds };
  }).sort((a, b) => a.scene.order - b.scene.order);
}

export function voicedCriticalRoiPlans(selections, teaching, slideChecks) {
  const byScene = new Map();
  const relocated = new Set(), speechScenes = new Map();
  for (const selection of selections ?? []) {
    assert.ok(!relocated.has(selection.checkId), 'Duplicate voiced critical ROI mapping');
    const { sceneId, speechId, precedingWavMs } = selection;
    const existing = byScene.get(sceneId);
    assert.ok((!existing || existing.onsetPlan.clip.actionId === speechId)
      && (!speechScenes.has(speechId) || speechScenes.get(speechId) === sceneId),
    'Voiced critical ROIs need one original speech per scene');
    const onsetPlan = planTeachingOnsetRoi(selection, teaching, slideChecks);
    if (existing) {
      assert.equal(onsetPlan.check.targetId, existing.onsetPlan.check.targetId);
      assert.deepEqual(precedingWavMs, existing.precedingWavMs, 'Voiced critical ROI WAV prefix changed');
      existing.onsetPlan.checks.push(onsetPlan.check);
    } else {
      const original = teaching.find(plan => plan.scene.id === sceneId);
      const plan = { ...original, precedingWavMs, onsetPlan: { ...onsetPlan, checks: [onsetPlan.check] } };
      plan.waitForOnsetMs = teachingOnsetWaitMs(plan, precedingWavMs);
      byScene.set(sceneId, plan);
    }
    relocated.add(selection.checkId);
    speechScenes.set(speechId, sceneId);
  }
  return { byScene, initialChecks: slideChecks.filter(check => !relocated.has(check.id)) };
}

// The stock student player often plays a Blob after reading the released audio
// URL. Keep that source binding while observing the actual browser media events.
export function installTeachingCapture(options) {
  const published = options?.publishedClassroomId
    && location.pathname === '/classroom/' + options.publishedClassroomId;
  if (options?.publishedClassroomId)
    window.__miraPublishedLectureTrace = { documentKey: crypto.randomUUID(), requestedDocument: !!published,
      clips: [], audioPlayCalls: 0 };
  const blobPaths = new WeakMap();
  const objectPaths = new Map();
  const readBlob = Response.prototype.blob;
  Response.prototype.blob = async function (...args) {
    const blob = await readBlob.apply(this, args);
    if (this.ok && this.url) {
      const url = new URL(this.url);
      if (url.origin === location.origin && url.pathname.startsWith('/api/classroom-media/')) {
        blobPaths.set(blob, url.pathname);
      }
    }
    return blob;
  };
  const create = URL.createObjectURL;
  URL.createObjectURL = function (object) {
    const url = create.call(this, object);
    if (blobPaths.has(object)) objectPaths.set(url, blobPaths.get(object));
    return url;
  };
  const revoke = URL.revokeObjectURL;
  URL.revokeObjectURL = function (url) {
    objectPaths.delete(url);
    return revoke.call(this, url);
  };

  function screen(scene, pictureIds) {
    const dimensions = ({ width, height }) => [width, height].map(value => Math.round(value * 10) / 10);
    const canvas = scene.getBoundingClientRect();
    return { canvasCssPixels: dimensions(canvas), pictures: pictureIds.map(elementId => {
      // Both slide renderers use the screen-element id for spotlight targeting.
      const element = scene.querySelector(`#${CSS.escape('screen-element-' + elementId)}`);
      const picture = element?.querySelector('img');
      if (!picture) return { elementId, loaded: false, state: element
        ? element.querySelector('[data-media-state]')?.dataset.mediaState ?? 'no-image'
        : 'not-rendered' };
      const box = picture.getBoundingClientRect();
      let left = Math.max(0, canvas.left, box.left);
      let top = Math.max(0, canvas.top, box.top);
      let right = Math.min(innerWidth, canvas.right, box.right);
      let bottom = Math.min(innerHeight, canvas.bottom, box.bottom);
      for (let parent = picture.parentElement; parent && parent !== scene; parent = parent.parentElement) {
        const { overflowX, overflowY } = getComputedStyle(parent);
        if (overflowX === 'visible' && overflowY === 'visible') continue;
        const bounds = parent.getBoundingClientRect();
        if (overflowX !== 'visible') { left = Math.max(left, bounds.left); right = Math.min(right, bounds.right); }
        if (overflowY !== 'visible') { top = Math.max(top, bounds.top); bottom = Math.min(bottom, bounds.bottom); }
      }
      const loaded = picture.complete && picture.naturalWidth > 0;
      const cssVisible = picture.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) !== false;
      return { elementId, loaded, intrinsicPixels: [picture.naturalWidth, picture.naturalHeight],
        displayedCssPixels: dimensions(box), cssVisible, clippedCssPixels: dimensions({
          width: Math.max(0, right - left), height: Math.max(0, bottom - top),
        }) };
    }) };
  }

  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function (...args) {
    const capture = window.__previewTeaching;
    const scene = capture && document.querySelector(`[data-mira-rendered-scene="${CSS.escape(capture.sceneId)}"]`);
    if ((!scene && !published) || !(this instanceof HTMLAudioElement)) return play.apply(this, args);
    const source = this.currentSrc || this.src;
    const url = source ? new URL(source) : null;
    const audioPath = objectPaths.get(source) ?? (url?.origin === location.origin ? url.pathname : undefined);
    if (published) {
      const state = window.__miraPublishedLectureTrace;
      state.audioPlayCalls++;
      if (state.clips.length >= 128) return play.apply(this, args);
      const player = this;
      const mediaPath = audioPath?.startsWith('/api/classroom-media/') ? audioPath : null;
      const sourceKind = mediaPath ? (source.startsWith('blob:') ? 'mapped-blob' : 'classroom-http')
        : !source ? 'empty' : source.startsWith('blob:') ? 'unmapped-blob'
          : url?.pathname.startsWith('/mira/runtime-audio/') ? 'runtime-audio'
            : source.startsWith('data:') ? 'inline-data' : 'other';
      const clip = { clipId: crypto.randomUUID(), documentKey: state.documentKey, source: mediaPath, sourceKind,
        initialTime: player.currentTime, events: [] };
      state.clips.push(clip);
      const listeners = new Map();
      for (const type of ['playing', 'ended', 'pause', 'seeking', 'seeked', 'error', 'abort', 'emptied', 'ratechange', 'volumechange']) {
        const listener = event => {
          const scenes = [...document.querySelectorAll('[data-mira-rendered-scene]')].filter(el =>
            el.checkVisibility({opacityProperty: true, visibilityProperty: true}) && el.getBoundingClientRect().width > 0);
          clip.events.push({ type, ms: performance.now(), time: player.currentTime, duration: player.duration,
            rate: player.playbackRate, muted: player.muted || player.volume === 0, trusted: event.isTrusted,
            sceneId: scenes.length === 1 ? scenes[0].dataset.miraRenderedScene : null,
            markerCount: scenes.length, sameSrc: (player.currentSrc || player.src) === source,
            ended: player.ended, documentKey: state.documentKey });
          if (type === 'ended' && event.isTrusted) {
            for (const [eventType, handler] of listeners) player.removeEventListener(eventType, handler, true);
          }
        };
        listeners.set(type, listener);
        player.addEventListener(type, listener, true);
      }
      return play.apply(player, args);
    }
    if (!audioPath?.startsWith('/api/classroom-media/')) return play.apply(this, args);
    const clip = { audioPath, startedMs: null, endedMs: null };
    capture.clips.push(clip);
    this.addEventListener('playing', event => {
      if (!event.isTrusted || clip.startedMs !== null) return;
      clip.startedMs = performance.now();
      clip.trustedPlaying = true;
      clip.durationMs = this.duration * 1000;
      clip.playbackRate = this.playbackRate;
      clip.muted = this.muted || this.volume === 0;
      if (capture.roiAudioPath === audioPath) {
        const onset = capture.readRoiState();
        clip.spotlightAtOnset = onset;
        capture.roiStartedEpochMs = performance.timeOrigin + clip.startedMs;
        capture.roiPlaybackState = () => ({ paused: this.paused, ended: this.ended,
          muted: this.muted || this.volume === 0, playbackRate: this.playbackRate });
      }
      clip.screen = screen(scene, capture.pictureIds);
      // The real game document is an opaque-origin sandbox in a stable portal.
      // Its parent can observe the iframe element, never its contentWindow.
      const iframe = document.querySelector('iframe[title="Interactive Scene ' + capture.sceneId + '"]');
      if (iframe) clip.resultFrameVisibility = { sceneId: capture.sceneId,
        frameVisible: iframe.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
        sceneVisible: scene.checkVisibility({ opacityProperty: true, visibilityProperty: true }) };
    });
    this.addEventListener('seeking', event => {
      if (event.isTrusted && clip.endedMs === null) clip.interrupted = true;
    });
    this.addEventListener('ended', event => {
      if (event.isTrusted && this.ended) clip.endedMs = performance.now();
    }, { capture: true });
    this.addEventListener('error', event => {
      if (event.isTrusted) clip.error = 'media-error';
    });
    const playback = play.apply(this, args);
    playback.catch(error => { clip.error = error.name; });
    return playback;
  };
}

export function summarizeTeachingPlayback(expected, observed) {
  const clips = expected.map(({ actionId, audioPath, sha256 }, index) => {
    const clip = observed[index];
    const started = Number.isFinite(clip?.startedMs);
    const ended = Number.isFinite(clip?.endedMs) && started && clip.endedMs > clip.startedMs;
    const previousEnd = observed[index - 1]?.endedMs;
    return { actionId, audioPath, sha256, started, ended,
      passed: audioPath === clip?.audioPath && ended && !clip.error && !clip.interrupted && !clip.muted
        && Number.isFinite(clip.durationMs) && clip.durationMs > 0
        && (index === 0 || Number.isFinite(previousEnd) && clip.startedMs >= previousEnd),
      ...(clip && audioPath !== clip.audioPath ? { observedAudioPath: clip.audioPath } : {}),
      ...(clip?.error ? { error: clip.error } : {}),
      ...(clip?.interrupted ? { interrupted: true } : {}),
      ...(clip?.muted ? { muted: true } : {}),
      ...(started ? { durationMs: Math.round(clip.durationMs), playbackRate: clip.playbackRate, screen: clip.screen } : {}),
      ...(ended ? { elapsedMs: Math.round(clip.endedMs - clip.startedMs) } : {}),
      ...(started && Number.isFinite(previousEnd) ? { gapMs: Math.round(clip.startedMs - previousEnd) } : {}),
    };
  });
  return { passed: observed.length === clips.length && clips.every(clip => clip.passed),
    clipCount: observed.length, clips };
}

export function demoRecordingPlan(release, scene, { includePlainWait = false } = {}) {
  const actions = scene.actions ?? [];
  const waits = actions.filter(action => action.demoRecording !== undefined);
  const assets = new Map(release.media.filter(item => item.mimeType === 'audio/wav')
    .map(item => [item.path, item.sha256]));
  if (!waits.length) {
    if (!includePlainWait) return undefined;
    const plain = actions.filter(action => action.type === 'widget_setState' && action.waitForDemoResult === true);
    if (!plain.length) return undefined;
    assert.equal(plain.length, 1, 'Use one unambiguous first demonstration wait on a minimum game page');
    const action = plain[0], index = actions.indexOf(action);
    const earlier = actions.slice(0, index);
    const setup = [...earlier].reverse().find(item => item.type === 'widget_setState' && item.state?.demo !== undefined);
    const previous = [...earlier].reverse().find(item => item.type === 'speech');
    const next = actions.slice(index + 1).find(item => item.type === 'speech');
    assert.ok(action.state?.pause === false && setup?.state?.demo === true && setup.state.pause === true
      && previous?.audioUrl !== next?.audioUrl && assets.has(previous?.audioUrl) && assets.has(next?.audioUrl),
    'The plain demonstration wait needs its paused setup and separate original WAVs on both sides');
    return { mode: 'plain-wait', actionId: action.id, audioPath: previous.audioUrl, sha256: assets.get(previous.audioUrl),
      followingPath: next.audioUrl, followingSha256: assets.get(next.audioUrl) };
  }
  assert.equal(waits.length, 1, 'Use one recorded first demonstration on a game page');
  const action = waits[0];
  const { audioUrl, sha256 } = action.demoRecording;
  const next = actions.slice(actions.indexOf(action) + 1).find(item => item.type === 'speech');
  assert.ok(action.type === 'widget_setState' && action.waitForDemoResult === true
    && /^[a-f0-9]{64}$/.test(sha256)
    && audioUrl === '/api/classroom-media/' + release.classroomId + '/audio/' + sha256 + '.wav'
    && audioUrl !== next?.audioUrl && assets.get(audioUrl) === sha256 && assets.has(next?.audioUrl),
    'The demonstration and following narration need separate WAVs in the checked release');
  return { actionId: action.id, audioPath: audioUrl, sha256,
    followingPath: next.audioUrl, followingSha256: assets.get(next.audioUrl) };
}

export function summarizeDemoRecording(plan, clips, firstDemoMs, timeOriginMs) {
  const played = clips.filter(clip => clip.audioPath === plan.audioPath);
  const following = clips.filter(clip => clip.audioPath === plan.followingPath);
  const cue = played[0];
  const next = following[0];
  const firstResultMs = Number.isFinite(firstDemoMs) ? firstDemoMs - timeOriginMs : null;
  const passed = played.length === 1 && following.length === 1
    && !cue.error && !cue.interrupted && !cue.muted && cue.durationMs > 0
    && !next.error && !next.muted && next.durationMs > 0
    && [cue.startedMs, cue.endedMs, cue.durationMs, firstResultMs, next.startedMs, next.durationMs].every(Number.isFinite)
    && cue.startedMs < cue.endedMs && cue.endedMs < firstResultMs && firstResultMs < next.startedMs;
  return { ...plan, passed, startedMs: cue?.startedMs ?? null, endedMs: cue?.endedMs ?? null,
    firstResultMs, followingStartedMs: next?.startedMs ?? null };
}

export function bindFollowingResultClip(clips, recording, capture, timeOriginMs) {
  const matches = clips.filter(clip => clip.audioPath === recording.followingPath);
  if (matches.length !== 1 || capture.actionId !== recording.actionId
      || capture.audioPath !== recording.followingPath || capture.sha256 !== recording.followingSha256
      || timeOriginMs !== capture.clock?.audio?.timeOriginMs) return null;
  const clip = matches[0];
  const order = capture.observedEvidence?.order;
  const after = capture.frames?.find(row => row.phase === 'after');
  if (!clip.trustedPlaying || clip.muted !== false || clip.playbackRate !== 1 || clip.error || clip.interrupted
      || ![timeOriginMs, clip.startedMs, clip.endedMs, order?.firstSuccessEpochMs, after?.captureCompletedEpochMs]
        .every(Number.isFinite)
      || order.followingStartedEpochMs !== capture.startedEpochMs
      || capture.observedEvidence?.audio?.path !== clip.audioPath
      || capture.observedEvidence.audio.sha256 !== capture.sha256
      || order.firstSuccessEpochMs >= capture.startedEpochMs
      || timeOriginMs + clip.startedMs !== capture.startedEpochMs
      || clip.endedMs <= clip.startedMs || after.captureCompletedEpochMs < capture.startedEpochMs
      || after.captureCompletedEpochMs > timeOriginMs + clip.endedMs
      || capture.observedEvidence?.frameIdentity?.current !== true
      || capture.observedEvidence.frameIdentity.parentMatches !== true
      || capture.observedEvidence.frameIdentity.sceneId !== capture.sceneId
      || capture.observedEvidence.frameIdentity.actionId !== capture.actionId) return null;
  const { audioPath, startedMs, endedMs, trustedPlaying, muted, playbackRate, interrupted, error } = clip;
  return { audioPath, startedMs, endedMs, trustedPlaying, muted, playbackRate,
    ...(interrupted !== undefined ? { interrupted } : {}), ...(error !== undefined ? { error } : {}) };
}

const resultHash = /^[a-f0-9]{64}$/;
const canonicalResultValue = value => Array.isArray(value) ? value.map(canonicalResultValue)
  : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort()
    .map(key => [key, canonicalResultValue(value[key])])) : value;

// Paths and a previous pass/fail are not the evidence. Keep this binding portable,
// while binding the actual pixels, callback times, current release and witnesses.
export function resultAudioEvidenceSha256(capture, evidence) {
  return digest(JSON.stringify(canonicalResultValue({
    sceneId: capture.sceneId, actionId: capture.actionId, audioPath: capture.audioPath,
    sha256: capture.sha256, startedEpochMs: capture.startedEpochMs,
    frames: (capture.frames ?? []).map(frame => ({ phase: frame.phase, sha256: frame.sha256,
      captureCompletedEpochMs: frame.captureCompletedEpochMs,
      ms: frame.ms, traceTimestampUs: frame.traceTimestampUs })), evidence,
  })));
}

function preciseResultContract(pins) {
  return Array.isArray(pins) && ['kit', 'native'].every(role =>
    pins.some(pin => pin.role === role && resultHash.test(pin.sha256 ?? '')));
}

/** Evaluate existing observations; this neither fabricates ACKs nor edits an old receipt.
 * The caller verifies source/artifact bytes with replayResultAudioEvidence before
 * using this summary for acceptance. A human must approve these exact frame SHAs.
 */
export function summarizeResultAudioEvidence(capture, evidence = {}, approval) {
  const errors = [];
  const need = (condition, reason) => { if (!condition) errors.push(reason); };
  const { binding = {}, audio = {}, order = {}, frameIdentity = {}, retention = {} } = evidence;
  const rendering = evidence.renderingBasis;
  const contractSupported = rendering?.mode === 'contract-supported';
  const frames = capture.frames ?? [];
  const before = frames.find(frame => frame.phase === 'before');
  const after = frames.find(frame => frame.phase === 'after');
  const onset = capture.startedEpochMs;
  need(/^[\w-]+$/.test(capture.sceneId ?? '') && /^[\w-]+$/.test(capture.actionId ?? ''), 'scene_or_action_missing');
  need(binding.sceneId === capture.sceneId && binding.actionId === capture.actionId, 'source_scope_mismatch');
  need(/^tbpub_[a-f0-9]{24}$/.test(binding.classroomId ?? '')
    && ['releaseSha256', 'contentSha256', 'packageIdentitySha256', 'runtimeHtmlSha256', 'sourceReceiptSha256']
      .every(key => resultHash.test(binding[key] ?? ''))
    && typeof binding.runtimeBuildId === 'string' && binding.runtimeBuildId.length > 0, 'source_binding_missing');
  need(audio.path === capture.audioPath && audio.sha256 === capture.sha256 && resultHash.test(capture.sha256 ?? '')
    && audio.trustedPlaying === true && audio.muted === false
    && (Number.isFinite(audio.playbackRate) && audio.playbackRate > 0
      || audio.basis === 'pinned-original-recorder-inference' && audio.playbackRate === null
        && audio.rateObservation === 'not-recorded')
    && Number.isFinite(onset) && audio.startedEpochMs === onset, 'original_trusted_audio_missing');
  need([order.precedingEndedEpochMs, order.firstSuccessEpochMs, order.followingStartedEpochMs].every(Number.isFinite)
    && order.precedingEndedEpochMs < order.firstSuccessEpochMs && order.firstSuccessEpochMs < onset
    && order.followingStartedEpochMs === onset, 'first_success_audio_order_missing');
  need(before && after && frames.length === 2
    && frames.every(frame => resultHash.test(frame.sha256 ?? '') && Number.isFinite(frame.captureCompletedEpochMs))
    && (contractSupported || before.captureCompletedEpochMs >= order.firstSuccessEpochMs)
    && before.captureCompletedEpochMs < onset && after.captureCompletedEpochMs >= onset, 'actual_result_frames_missing');
  need(frameIdentity.current === true && frameIdentity.parentMatches === true
    && frameIdentity.sceneId === capture.sceneId && frameIdentity.actionId === capture.actionId
    && (frameIdentity.basis === 'observed-current-iframe' && typeof frameIdentity.documentKey === 'string'
      && frameIdentity.documentKey.length > 0
      || frameIdentity.basis === 'live-contract-inference' && preciseResultContract(frameIdentity.contractPins)),
  'current_iframe_scope_missing');
  need(retention.sceneId === capture.sceneId && retention.visible === true && retention.resultHeld === true
    && Number.isFinite(retention.observedFromEpochMs) && retention.observedFromEpochMs <= onset
    && Number.isFinite(retention.observedThroughEpochMs)
    && retention.observedThroughEpochMs >= (after?.captureCompletedEpochMs ?? Infinity)
    && (retention.basis === 'observed' && retention.documentKey === frameIdentity.documentKey
      && typeof retention.documentKey === 'string'
      || retention.basis === 'live-contract-inference' && preciseResultContract(retention.contractPins)),
  'result_retention_not_proven');
  need(Array.isArray(retention.invalidations) && retention.invalidations.every(event => Number.isFinite(event.epochMs)
    && (event.epochMs < order.firstSuccessEpochMs || event.epochMs > (after?.captureCompletedEpochMs ?? Infinity))),
  'result_invalidated_across_audio');
  if (rendering !== undefined) need(contractSupported
    && rendering.acknowledgement === 'not-directly-observed' && rendering.runtimeBuildId === binding.runtimeBuildId
    && rendering.waitAction?.sceneId === capture.sceneId && rendering.waitAction.id === capture.actionId
    && rendering.waitAction.type === 'widget_setState' && rendering.waitAction.waitForDemoResult === true
    && Array.isArray(rendering.contracts) && rendering.contracts.length === 3
    && ['widget-lease-render', 'action-await', 'playback-advance'].every(role =>
      rendering.contracts.some(pin => pin.role === role && resultHash.test(pin.sha256 ?? '')))
    && typeof rendering.followingClipPointer === 'string' && rendering.followingClipPointer.startsWith('/')
    && Number.isFinite(rendering.followingEndedEpochMs) && rendering.followingEndedEpochMs > onset
    && (after?.captureCompletedEpochMs ?? Infinity) <= rendering.followingEndedEpochMs,
  'rendering_contract_support_missing');
  const technicalComplete = errors.length === 0;
  const evidenceSha256 = resultAudioEvidenceSha256(capture, evidence);
  const reviewed = approval?.approved === true && typeof approval.reviewedBy === 'string' && approval.reviewedBy.trim()
    && approval.evidenceSha256 === evidenceSha256 && Array.isArray(approval.frames) && approval.frames.length === 2
    && frames.every(frame => approval.frames.some(item => item.phase === frame.phase && item.sha256 === frame.sha256
      && (contractSupported ? item.sceneRecognizable === true
        && item.classification === (frame.phase === 'before' ? 'pre-result' : 'result')
        && item.recognizableResult === (frame.phase === 'after') : item.recognizableResult === true)));
  return { schemaVersion: contractSupported ? 'mira.courseware.result-audio-evidence.v2' : 'mira.courseware.result-audio-evidence.v1',
    passed: technicalComplete && !!reviewed,
    technicalComplete, technicalCaptureComplete: errors.every(error => error === 'source_binding_missing'),
    status: !technicalComplete ? 'insufficient_evidence' : reviewed ? 'accepted' : 'semantic_review_required',
    errors, evidenceSha256, binding: structuredClone(binding), frameIdentity: structuredClone(frameIdentity),
    captureCallbackSpanMs: before && after ? after.captureCompletedEpochMs - before.captureCompletedEpochMs : null,
    physicalPresentation: 'not-measured',
    audioObservation: audio.basis ?? 'observed-trusted-playing',
    playbackRateObservation: audio.rateObservation ?? 'observed',
    rendering: { basis: contractSupported ? technicalComplete ? 'contract-supported' : 'not-proven'
      : technicalComplete && reviewed ? 'observed-pixels-captured-before-audio'
      : technicalComplete ? 'observed-capture-before-audio-pending-image-review' : 'not-proven',
      acknowledgement: 'not-directly-observed',
      ...(contractSupported ? { completionBeforeAudio: technicalComplete ? 'inferred-from-pinned-live-wait-contract' : 'not-proven',
        observedResultFrame: 'after', stalePreResultFrame: 'before' } : {}) },
    ...(approval ? { semanticReview: structuredClone(approval) } : {}) };
}

/** Offline derived acceptance. Originals and their previous outcomes remain untouched. */
export async function replayResultAudioEvidence({ capture, evidence, approval, sources,
  capturePointer, gamePointer, packageProjection, checkedPackageBinding, retentionWitness }) {
  assert.ok(Array.isArray(sources), 'Original result evidence sources are required');
  const at = (value, pointer) => {
    assert.ok(typeof pointer === 'string' && pointer.startsWith('/'), 'Use an original JSON pointer');
    return pointer.slice(1).split('/').map(key => key.replaceAll('~1', '/').replaceAll('~0', '~'))
      .reduce((node, key) => node?.[key], value);
  };
  const required = [evidence.binding.sourceReceiptSha256, evidence.binding.packageIdentitySha256,
    ...(evidence.audio.recorderSha256 ? [evidence.audio.recorderSha256] : []),
    ...(evidence.renderingBasis?.contracts ?? []).map(pin => pin.sha256),
    ...(evidence.frameIdentity.contractPins ?? []).map(pin => pin.sha256),
    ...(evidence.retention.contractPins ?? []).map(pin => pin.sha256)];
  for (const sha256 of required) assert.ok(sources.some(source => source.sha256 === sha256), 'Original evidence source missing');
  const originalBytes = new Map();
  for (const source of sources) {
    assert.ok(resultHash.test(source.sha256 ?? '') && path.isAbsolute(source.file), 'Invalid original result evidence source');
    const bytes = await readFile(source.file);
    assert.equal(digest(bytes), source.sha256, 'Original result evidence source changed');
    originalBytes.set(source.sha256, bytes);
  }
  const binding = evidence.binding;
  const receipt = JSON.parse(originalBytes.get(binding.sourceReceiptSha256));
  const identity = JSON.parse(originalBytes.get(binding.packageIdentitySha256));
  const released = packageProjection?.release;
  assert.ok(released && released.classroomId === binding.classroomId && released.sha256 === binding.releaseSha256,
    'Checked package projection does not match the original release');
  assert.deepEqual(checkedPackageBinding && { editionId: checkedPackageBinding.editionId,
    revisionId: checkedPackageBinding.alignmentRevisionId, nodeId: checkedPackageBinding.nodeId },
    { editionId: identity.editionId, revisionId: identity.revisionId, nodeId: identity.nodeId },
    'Package identity differs from the checked textbook binding');
  assert.equal(receipt.classroomId, binding.classroomId, 'Original classroom changed');
  assert.equal(receipt.releaseSha256, binding.releaseSha256, 'Original release changed');
  const runtime = receipt.runtimeFingerprint ?? receipt.fingerprintBefore;
  assert.equal(runtime?.buildId, binding.runtimeBuildId, 'Original runtime build changed');
  assert.equal(runtime?.htmlSha256, binding.runtimeHtmlSha256, 'Original runtime HTML changed');
  if (receipt.resultCapturePins) {
    const pins = receipt.resultCapturePins;
    assert.equal(pins.packageIdentitySha256, binding.packageIdentitySha256, 'Original package identity changed');
    verifyResultCapturePins(runtime, pins);
  }
  const game = at(receipt, gamePointer);
  const original = at(receipt, capturePointer);
  assert.ok(game?.sceneId === binding.sceneId && game.recordingOrder?.actionId === binding.actionId,
    'Original game/action scope changed');
  const owner = at(receipt, capturePointer.slice(0, capturePointer.lastIndexOf('/')) || '/');
  if (original?.sceneId !== undefined) assert.equal(original.sceneId, binding.sceneId, 'Original frame scene changed');
  else assert.ok(owner?.sceneId === binding.sceneId || owner?.result?.sceneId === binding.sceneId,
    'Original frame scene changed');
  if (original?.actionId !== undefined) assert.equal(original.actionId, binding.actionId, 'Original frame action changed');
  const expected = released.studentActivityControls?.scenes.find(scene => scene.sceneId === binding.sceneId);
  assert.ok(expected?.contentSha256 === binding.contentSha256
    && game.descriptor?.contentSha256 === binding.contentSha256
    && game.descriptor?.releaseSha256 === binding.releaseSha256, 'Original scene differs from checked package');
  for (const key of ['audioPath', 'sha256', 'startedEpochMs']) assert.equal(capture[key], original[key], 'Original audio onset changed');
  assert.ok(released.media.some(media => media.path === capture.audioPath && media.sha256 === capture.sha256),
    'Original audio is not in the checked package');
  assert.equal(game.recordingOrder.passed, true, 'Original success/audio order was not proven');
  assert.equal(game.recordingOrder.followingPath, capture.audioPath, 'Original following audio changed');
  assert.equal(game.recordingOrder.followingSha256, capture.sha256, 'Original following WAV changed');
  const origin = original.clock?.audio?.timeOriginMs;
  assert.ok(Number.isFinite(origin), 'Original trusted audio clock is missing');
  assert.deepEqual(evidence.order, {
    precedingEndedEpochMs: origin + game.recordingOrder.endedMs,
    firstSuccessEpochMs: origin + game.recordingOrder.firstResultMs,
    followingStartedEpochMs: origin + game.recordingOrder.followingStartedMs,
  }, 'Original first success/audio sequence changed');
  if (!original.observedEvidence?.audio) {
    const recorderSha = evidence.audio.recorderSha256;
    assert.equal(evidence.audio.basis, 'pinned-original-recorder-inference', 'Missing original audio events require explicit recorder inference');
    assert.equal(evidence.audio.playbackRate, null, 'An unrecorded legacy playback rate must not be filled in');
    assert.equal(evidence.audio.rateObservation, 'not-recorded', 'The missing legacy rate must be explicit');
    assert.ok(receipt.toolPins?.some(pin => pin.path?.endsWith('/prepublish_gateway_preview.mjs') && pin.sha256 === recorderSha)
      && originalBytes.has(recorderSha), 'Original trusted recorder source is not pinned');
    const source = originalBytes.get(recorderSha).toString('utf8');
    const begin = source.indexOf('export function installTeachingCapture()');
    const end = source.indexOf('export function summarizeTeachingPlayback(', begin);
    const recorder = source.slice(begin, end).replaceAll(/\s+/g, '');
    assert.ok(begin >= 0 && end > begin
      && recorder.includes("this.addEventListener('playing',event=>{")
      && recorder.includes('if(!event.isTrusted||clip.startedMs!==null)return;')
      && recorder.includes('clip.startedMs=performance.now();')
      && recorder.includes('clip.muted=this.muted||this.volume===0;')
      && source.includes('!next.muted'), 'Original recorder/order does not establish trusted unmuted playback');
    assert.equal(original.clock.audioTimestampSource, 'performance.timeOrigin + trusted playing startedMs', 'Original audio clock is missing');
  }
  if (evidence.renderingBasis?.mode === 'contract-supported') {
    const rendering = evidence.renderingBasis;
    const scene = released.classroom?.scenes.find(scene => scene.id === binding.sceneId);
    const index = scene?.actions?.findIndex(action => action.id === binding.actionId) ?? -1;
    const action = scene?.actions?.[index];
    assert.ok(index >= 0 && action.type === 'widget_setState' && action.waitForDemoResult === true,
      'Checked scene does not declare this original demonstration wait');
    assert.deepEqual(rendering.waitAction, { sceneId: binding.sceneId, id: action.id,
      type: action.type, waitForDemoResult: action.waitForDemoResult }, 'Original wait scope changed');
    assert.equal(scene.actions.slice(index + 1).find(action => action.type === 'speech')?.audioUrl,
      capture.audioPath, 'Following clip does not follow the original wait');
    assert.equal(game.resultAudioFrames?.startedEpochMs, original.startedEpochMs, 'Game and capture attempts differ');
    assert.equal(game.resultAudioFrames?.clock?.audio?.timeOriginMs, origin, 'Game and capture documents differ');
    const following = at(receipt, rendering.followingClipPointer);
    assert.ok(following?.audioPath === capture.audioPath && following.trustedPlaying === true
      && following.muted === false && !following.error && !following.interrupted && Number.isFinite(following.startedMs)
      && Number.isFinite(following.endedMs) && following.endedMs > following.startedMs
      && origin + following.startedMs === capture.startedEpochMs, 'Original following clip/ended observation missing');
    assert.equal(rendering.followingEndedEpochMs, origin + following.endedMs, 'Original following end changed');
    const signatures = {
      'widget-lease-render': ['newMessageChannel()', 'currentEntry()?.lease===lease', 'options.isCurrent()',
        "data.status==='frame-rendered'", 'hostFrame=requestAnimationFrame', 'if(canContinue())finish();'],
      'action-await': ['if(action.waitForDemoResult===true)', "this.widgetMessageCallback?.('SET_WIDGET_STATE'", 'awaitconfirmation;'],
      'playback-advance': ["if(action.type==='widget_setState'&&action.waitForDemoResult===true)",
        'awaitthis.actionEngine.execute(action,{signal:pending.signal});', 'this.actionIndex++;', 'this.processNext(generation);'],
    };
    assert.equal(rendering.runtimeBuildId, runtime.buildId, 'Rendering contract runtime changed');
    for (const [role, tokens] of Object.entries(signatures)) {
      const pin = rendering.contracts?.find(pin => pin.role === role);
      const source = originalBytes.get(pin?.sha256)?.toString('utf8').replaceAll(/\s+/g, '');
      assert.ok(source && tokens.every(token => source.includes(token)), 'Pinned runtime wait/render contract is unavailable: ' + role);
    }
    const kit = scene.content?.html?.replaceAll(/\s+/g, '');
    assert.ok(kit && ['g.followers.forEach(function(f)', 'if(demoReceipt?.succeeded&&!demoReceipt.scheduled)',
      'W.requestAnimationFrame(function()', "finishDemoReceipt(receipt,visible?'frame-rendered':'unavailable')"]
      .every(token => kit.includes(token)), 'Checked widget does not contain the drawn-result contract');
  }
  const trace = original.sampling?.compositor;
  let traceEvents;
  if (trace?.timestampSource === 'original Tracing Screenshot event microseconds') {
    assert.equal(trace.complete, true, 'Original trace is incomplete');
    assert.equal(trace.dataLossOccurred, false, 'Original trace lost data');
    assert.ok(Number.isFinite(trace.epochOffsetMs) && originalBytes.has(trace.raw?.sha256), 'Original trace/clock source missing');
    traceEvents = JSON.parse(originalBytes.get(trace.raw.sha256)).traceEvents;
  }
  for (const frame of capture.frames ?? []) {
    assert.ok(path.isAbsolute(frame.file), 'Use the original result frame file');
    const bytes = await readFile(frame.file);
    assert.equal(digest(bytes), frame.sha256, 'Original result frame changed');
    assert.ok(bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
      || bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255, 'Original result frame is not PNG or JPEG');
    const previous = original.frames?.find(item => item.phase === frame.phase);
    assert.ok(previous && previous.sha256 === frame.sha256 && previous.ms === frame.ms, 'Frame does not belong to the original capture');
    if (traceEvents) {
      const event = traceEvents.find(event => event.name === 'Screenshot'
        && String(event.cat).split(',').includes('disabled-by-default-devtools.screenshot')
        && event.ts / 1000 + trace.epochOffsetMs === previous.ms
        && digest(Buffer.from(event.args?.snapshot ?? '', 'base64')) === frame.sha256);
      assert.ok(event, 'Frame has no matching original trace event');
      assert.equal(frame.captureCompletedEpochMs, event.ts / 1000 + trace.epochOffsetMs, 'Original callback timestamp changed');
      if (frame.traceTimestampUs !== undefined) assert.equal(frame.traceTimestampUs, event.ts, 'Original trace timestamp changed');
    } else assert.equal(frame.captureCompletedEpochMs,
      previous.captureCompletedEpochMs ?? previous.receivedEpochMs, 'Original completion callback is missing or changed');
  }
  if (original.observedEvidence) {
    if (original.observedEvidence.audio) assert.deepEqual(evidence.audio, original.observedEvidence.audio, 'Observed audio trust changed');
    assert.deepEqual(evidence.frameIdentity, original.observedEvidence.frameIdentity, 'Observed iframe identity changed');
    assert.deepEqual(evidence.retention, original.observedEvidence.retention, 'Observed retention interval changed');
  } else {
    assert.equal(evidence.frameIdentity.basis, 'live-contract-inference', 'A missing original lease cannot become observed');
    assert.equal(evidence.retention.basis, 'live-contract-inference', 'Missing original retention cannot become observed');
    const held = at(receipt, retentionWitness?.statePointer);
    const coverage = at(receipt, retentionWitness?.messagesPointer);
    assert.ok(held?.parentSceneId === binding.sceneId && held.game?.state === 'between' && held.game.auto === true
      && held.game.level === 0 && held.game.progress > 0, 'Original held result witness missing');
    assert.equal(evidence.retention.observedFromEpochMs, held.epochMs, 'Original held result time changed');
    assert.equal(evidence.retention.observedThroughEpochMs, coverage?.epochMs, 'Original mutation coverage changed');
    assert.ok(Array.isArray(coverage?.messages), 'Original mutation log missing');
    const invalidations = coverage.messages.filter(message => message.trusted === true && message.fromParent === true
      && message.type === 'SET_WIDGET_STATE' && message.epochMs >= evidence.order.firstSuccessEpochMs
      && message.state && (message.state.demo !== undefined || message.state.level !== undefined
        || message.state.restart === true || message.state.pause === true))
      .map(message => ({ kind: 'state-reset-or-pause', epochMs: message.epochMs }));
    assert.deepEqual(evidence.retention.invalidations, invalidations, 'Original reset/navigation evidence changed');
  }
  return { ...summarizeResultAudioEvidence(capture, evidence, approval), derivedFromOriginals: true,
    replayInput: { capture: structuredClone(capture), evidence: structuredClone(evidence),
      capturePointer, gamePointer, ...(retentionWitness ? { retentionWitness: structuredClone(retentionWitness) } : {}) },
    checkedPackageBinding: structuredClone(checkedPackageBinding),
    originalSources: sources.map(({ file, sha256 }) => ({ file, sha256 })) };
}

export function validateObservationActivity(release, sceneIds, fixture) {
  if (!sceneIds.length) {
    assert.equal(fixture, undefined);
    return undefined;
  }
  const scenes = [...release.classroom.scenes].sort((a, b) => a.order - b.order);
  assert.equal(new Set(sceneIds).size, sceneIds.length);
  const descriptors = sceneIds.map(sceneId => {
    const sceneIndex = scenes.findIndex(scene => scene.id === sceneId);
    const scene = scenes[sceneIndex];
    assert.ok(scene?.type === 'interactive' && scene.content?.type === 'interactive'
      && scene.content.html.includes('<script type="application/json" id="mira-observation-card">'),
    'Observation state is restricted to reviewed observation-card scenes');
    return { sceneId, sceneIndex, contentSha256: digest(scene.content.html) };
  }).sort((a, b) => a.sceneIndex - b.sceneIndex);
  assert.deepEqual(fixture?.descriptors, descriptors);
  const receipt = { ok: true, schemaVersion: activityStateSchema, classroomId: release.classroomId,
    learningSessionId, releaseSha256: release.sha256,
    activities: descriptors.map(descriptor => ({ ...descriptor, revision: 0, state: null, mutationId: null })) };
  assert.deepEqual(fixture.receipt, receipt);
  return { descriptors, receipt };
}

async function readJson(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 24576) throw new Error('Unexpected preview request size');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

const localServer = handler => createServer((request, response) => {
  if (request.socket.remoteAddress !== loopback) return json(response, { ok: false }, 403);
  Promise.resolve(handler(request, response)).catch(() => {
    if (!response.headersSent) json(response, { ok: false }, 500);
    else response.destroy();
  });
});
const listen = (server, port = 0) => new Promise((resolve, reject) => {
  server.once('error', reject);
  server.listen(port, loopback, () => resolve(`http://${loopback}:${server.address().port}`));
});
const close = server => new Promise(resolve => {
  server.close(resolve);
  server.closeAllConnections();
});

function previewBackend(release, classroom, questions, observationActivity, activityPlayback = observationActivity) {
  const { classroomId, sha256: releaseSha256 } = release;
  const status = { ok: true, schemaVersion: 'mira.openmaic.student-runtime-event-receipt.v1', classroomId,
    runtimeSessionId: 'prepublish-preview', learningSessionId,
    releaseId: releaseSha256, resumeScene: null, lastSequence: 0, nextSequence: 1,
    completed: false, completionReady: false, answeredQuestionIds: [] };
  const graded = new Map();
  let activityReads = 0;
  const runtime = { ...status, purpose: 'fixed_textbook', releaseSha256, media: release.media,
    expiresAt: Date.now() + 600000, studentActivityControls: release.studentActivityControls };
  if (activityPlayback) runtime.activityPersistence = activityPlayback.descriptors;
  const server = localServer(async (request, response) => {
    if (request.url === api + 'validate' && request.method === 'POST') {
      const input = await readJson(request);
      return input.runtimeToken === runtimeToken
        ? json(response, runtime) : json(response, { ok: false }, 401);
    }
    if (request.headers['x-mira-textbook-token'] !== runtimeToken) return json(response, { ok: false }, 401);
    if (request.url === api + 'classroom' && request.method === 'GET') {
      return json(response, { success: true, classroom });
    }
    if (request.url === api + 'events') {
      if (request.method === 'GET') return json(response, status);
      if (request.method === 'POST') {
        const event = await readJson(request);
        status.lastSequence = event.sequence;
        status.nextSequence = event.sequence + 1;
        return json(response, { ...status, sequence: event.sequence, receiptSha256: digest(JSON.stringify(event)) });
      }
    }
    if (request.url === api + 'activity-state') {
      if (request.method !== 'GET') return json(response, { ok: false }, 405);
      if (observationActivity) activityReads++;
      return json(response, activityPlayback?.receipt ?? { ok: true });
    }
    if (request.url === api + 'quiz' && ['GET', 'POST'].includes(request.method)) {
      if (request.method === 'POST') {
        for (const result of gradePreviewAnswers(questions, await readJson(request))) graded.set(result.questionId, result);
      }
      const result = graded.size ? { partial: { results: Array.from(graded.values()) } } : {};
      return json(response, { ok: true, ...result });
    }
    return json(response, { ok: false }, 404);
  });
  return { server, graded, activityReads: () => activityReads };
}

function packageUpstream(packageDir, release, sources, nativeOrigin) {
  const media = new Map(release.media.map(entry => [entry.path, entry]));
  return localServer(async (request, response) => {
    if (request.method !== 'GET') return json(response, { ok: false }, 405);
    const entry = media.get(request.url);
    if (entry) {
      const source = sources[entry.path];
      if (!mediaName.test(source ?? '') || path.basename(source) !== source) return json(response, { ok: false }, 422);
      const bytes = await readFile(path.join(packageDir, 'media', source));
      if (bytes.length !== entry.byteSize || digest(bytes) !== entry.sha256) return json(response, { ok: false }, 422);
      response.writeHead(200, { 'content-type': entry.mimeType });
      return response.end(bytes);
    }
    if (!isPublicPlayerPath(request.url, release.classroomId)) return json(response, { ok: false }, 404);
    const fetched = await fetch(new URL(request.url, nativeOrigin), {
      redirect: 'error', signal: AbortSignal.timeout(30000),
    });
    const headers = {};
    for (const name of ['content-type', 'content-security-policy', 'cache-control']) {
      if (fetched.headers.has(name)) headers[name] = fetched.headers.get(name);
    }
    response.writeHead(fetched.status, headers);
    return response.end(Buffer.from(await fetched.arrayBuffer()));
  });
}

function blockPreviewServiceWorkerRegistration() {
  // Match the silent preview's prototype guard. The Navigator getter throws
  // in opaque game frames even when all registration calls would be blocked.
  if (typeof ServiceWorkerContainer !== 'undefined') {
    ServiceWorkerContainer.prototype.register = function () {
      return Promise.reject(new Error('Service worker disabled in offline preview'));
    };
  }
}

export async function isolatePreviewBrowser(context, gatewayOrigin, shellOrigin) {
  const origins = new Set([gatewayOrigin, shellOrigin]);
  for (const origin of origins) {
    const url = new URL(origin);
    assert.ok(url.protocol === 'http:' && url.hostname === loopback
      && url.port && url.origin === origin, 'Offline browser requires exact loopback fixture origins');
  }
  await context.route('**/*', route => origins.has(new URL(route.request().url()).origin)
    ? route.continue() : route.abort('blockedbyclient'));
  await context.routeWebSocket('**/*', socket => socket.close());
  await context.addInitScript(blockPreviewServiceWorkerRegistration);
}

export async function openScene(page, scene) {
  assert.ok(Number.isInteger(scene.order) && scene.order > 0 && /^[\w-]+$/.test(scene.id));
  const items = page.getByTestId('scene-item');
  const activeIndex = await items.evaluateAll(elements => elements.findIndex(element =>
    element.getAttribute('data-mira-scene-active') === 'true'));
  let navigation;
  if (activeIndex >= 0 && activeIndex === scene.order - 2) {
    await page.getByRole('button', { name: 'Next scene', exact: true }).tap();
    navigation = 'next-scene';
  } else {
    const target = items.nth(scene.order - 1);
    if (!await target.isVisible()) await page.getByRole('button', { name: 'Toggle sidebar' }).tap();
    assert.equal(await target.getByTestId('scene-title').textContent(), scene.title);
    await target.tap();
    navigation = 'sidebar';
  }
  await page.locator(`[data-mira-rendered-scene="${scene.id}"]`).waitFor({ state: 'visible' });
  return navigation;
}

export async function waitForStaticSlideLayout(sample, { timeoutMs = 2500 } = {}) {
  let timer, expired = false;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      expired = true;
      reject(new Error('critical_visual_slide_layout_not_ready'));
    }, timeoutMs);
  });
  async function wait() {
    let previous, consecutive = 0;
    while (!expired) {
      const sampleBoxes = await sample();
      if (!sampleBoxes?.length || !sampleBoxes.every(Number.isFinite)) {
        previous = undefined;
        consecutive = 0;
        continue;
      }
      const same = previous?.length === sampleBoxes.length
        && previous.every((value, index) => Math.abs(value - sampleBoxes[index]) < .5);
      if (!same) previous = sampleBoxes;
      consecutive = same ? consecutive + 1 : 1;
      if (consecutive === 3) return;
    }
  }
  try { await Promise.race([wait(), timeout]); }
  finally { clearTimeout(timer); }
}

async function confirmStaticSlideLayout(native, scene, checks) {
  const frame = await native.frameElement();
  try {
    await waitForStaticSlideLayout(async () => {
      const sceneBoxes = await native.evaluate(({ id, order, targets }) => new Promise(resolve => {
        requestAnimationFrame(() => {
          const items = [...document.querySelectorAll('[data-testid="scene-item"]')];
          const active = items.filter(node => node.getAttribute('data-mira-scene-active') === 'true');
          const presented = document.querySelector('[data-mira-scene-content]');
          const rendered = presented?.querySelector('[data-mira-rendered-scene]');
          if (active.length !== 1 || active[0] !== items[order - 1]
              || presented?.getAttribute('data-mira-scene-content') !== id
              || rendered?.getAttribute('data-mira-rendered-scene') !== id
              || !rendered.checkVisibility({ opacityProperty: true, visibilityProperty: true })) {
            return resolve(null);
          }
          const pictures = targets.map(({ id: target, text }) => rendered.querySelector(
            `[id="screen-element-${CSS.escape(target)}"] ${text ? '.text.ProseMirror-static' : 'img'}`));
          const boxes = [presented, rendered].map(node => node.getBoundingClientRect());
          if (boxes.some(box => box.width <= 0 || box.height <= 0)) return resolve(null);
          // A clipped target is still measured once its position settles.
          boxes.push(...pictures.map(picture => picture?.getBoundingClientRect() ??
            { x: 0, y: 0, width: 0, height: 0 }));
          resolve([innerWidth, innerHeight, ...boxes.flatMap(({ x, y, width, height }) => [x, y, width, height])]);
        });
      }), { id: scene.id, order: scene.order, targets: checks.map(check => ({ id: check.targetId, text: check.targetType === 'text' })) });
      const outer = await frame.boundingBox();
      return sceneBoxes && outer && [outer.x, outer.y, outer.width, outer.height, ...sceneBoxes];
    });
  } finally { await frame.dispose(); }
}

async function armTeaching(page, { scene, pictureIds, onsetPlan }) {
  await page.evaluate(({ capture, stimulus }) => {
    window.__previewTeaching = capture;
    if (!stimulus) return;
    capture.roiAudioPath = stimulus.audioPath;
    capture.roiSamples = [];
    capture.readRoiState = () => {
      const scene = document.querySelector(`[data-mira-rendered-scene="${CSS.escape(capture.sceneId)}"]`);
      const picture = scene?.querySelector(`[id="screen-element-${CSS.escape(stimulus.targetId)}"] img`);
      const layers = [...document.querySelectorAll('[data-mira-spotlight-geometry]')].filter(node =>
        node.checkVisibility({ opacityProperty: true, visibilityProperty: true }));
      let geometry = null;
      if (layers.length === 1 && scene?.contains(layers[0]) && getComputedStyle(layers[0]).opacity === '1') {
        const encoded = layers[0].getAttribute('data-mira-spotlight-geometry');
        try {
          const [scope, target, ...box] = JSON.parse(encoded);
          if (scope && target === stimulus.targetId && box.length === 4 && box.every(Number.isFinite)) geometry = encoded;
        } catch {}
      }
      const bounds = picture?.getBoundingClientRect();
      return { epochMs: performance.timeOrigin + performance.now(), geometry,
        picture: picture?.complete && picture.naturalWidth > 0 && bounds?.width > 0 && bounds?.height > 0
          ? [bounds.left, bounds.top, bounds.width, bounds.height] : null };
    };
    const sample = () => {
      if (window.__previewTeaching !== capture) return;
      const state = capture.readRoiState();
      capture.roiSamples.push(state);
      if (capture.roiSamples.length > 240) capture.roiSamples.shift();
      if (capture.roiStartedEpochMs == null || state.epochMs < capture.roiStartedEpochMs + 350) requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  }, { capture: { sceneId: scene.id, pictureIds, clips: [] }, stimulus: onsetPlan
    ? { audioPath: onsetPlan.clip.audioPath, targetId: onsetPlan.check.targetId } : null });
}

function readTeachingStartup({ id, audioPath, allowPlay, diagnostic = false }) {
  const rendered = document.querySelector(`[data-mira-rendered-scene="${CSS.escape(id)}"]`);
  const rect = rendered?.getBoundingClientRect();
  const current = !!(rect?.width > 0 && rect?.height > 0
    && rendered.checkVisibility({ visibilityProperty: true, opacityProperty: true }));
  const capture = window.__previewTeaching;
  const first = capture?.clips[0];
  const detail = { expectedSceneId: id, currentSceneVisible: current,
    captureSceneId: capture?.sceneId ?? null, clipCount: capture?.clips.length ?? 0,
    firstAudioPath: first?.audioPath ?? null };
  if (!current) return { state: 'scene-changed', ...detail };
  if (capture?.sceneId !== id) return { state: 'capture-changed', ...detail };
  if (first && (first.audioPath !== audioPath || first.error || first.interrupted || first.muted)) {
    return { state: 'invalid-first-audio', ...detail };
  }
  if (Number.isFinite(first?.startedMs)) return { state: 'started', ...detail, startedMs: first.startedMs };
  const playVisible = [...document.querySelectorAll('button[aria-label="Play"]')].some(button => {
    const box = button.getBoundingClientRect();
    return box.width > 0 && box.height > 0 && !button.disabled && button.getAttribute('aria-disabled') !== 'true'
      && button.checkVisibility({ visibilityProperty: true, opacityProperty: true });
  });
  if (allowPlay && playVisible) return { state: 'play-visible', ...detail };
  return diagnostic ? { state: 'waiting', ...detail, playVisible } : false;
}

async function waitForTeachingStartup(page, scene, first, allowPlay) {
  const binding = { id: scene.id, audioPath: first.audioPath, allowPlay };
  try {
    const handle = await page.waitForFunction(readTeachingStartup, binding, { timeout: 20000 });
    try { return await handle.jsonValue(); } finally { await handle.dispose(); }
  } catch (error) {
    if (!(error instanceof errors.TimeoutError)) throw error;
    return { state: 'timeout', timeoutMs: 20000,
      observed: await page.evaluate(readTeachingStartup, { ...binding, diagnostic: true }) };
  }
}

async function startObservedTeaching(page, scene, first) {
  const play = page.getByRole('button', { name: 'Play', exact: true });
  const startup = { ready: await waitForTeachingStartup(page, scene, first, true), action: 'not-clicked' };
  if (startup.ready.state === 'play-visible') {
    // Autoplay may begin after the Play button was observed. Recheck the exact
    // current scene and original first clip before sending any browser input.
    startup.beforeClick = await waitForTeachingStartup(page, scene, first, true);
  }
  if (startup.beforeClick?.state === 'play-visible') {
    try {
      await play.click({ timeout: 5000 });
      startup.action = 'clicked-play';
    } catch (failure) {
      // Scene navigation can start the real recording between the visibility
      // check and click, replacing Play with Pause. Keep that exact playback.
      if (!(failure instanceof errors.TimeoutError) || !await page.evaluate(({ sceneId, audioPath }) => {
        const capture = window.__previewTeaching;
        const first = capture?.first;
        const rendered = document.querySelector(`[data-mira-rendered-scene="${CSS.escape(sceneId)}"]`);
        const box = rendered?.getBoundingClientRect();
        return capture?.sceneId === sceneId && first?.audioPath === audioPath
          && Number.isFinite(first?.startedMs) && !first.error && !first.interrupted && !first.muted
          && box?.width > 0 && box?.height > 0
          && rendered.checkVisibility({ visibilityProperty: true, opacityProperty: true });
      }, { sceneId: scene.id, audioPath: first.audioPath })) throw failure;
      startup.action = 'autoplay-during-click';
    }
  }
  const ready = startup.beforeClick ?? startup.ready;
  startup.started = ready.state === 'started' ? ready
    : ready.state === 'play-visible' ? await waitForTeachingStartup(page, scene, first, false) : ready;
  return startup;
}

export async function observeTeaching(page, plan, startsClassroom, onsetCapture, observeInitial) {
  const { scene, clips } = plan;
  if (!startsClassroom) await armTeaching(page, plan);
  const roiProof = onsetCapture && observeTeachingOnsetRoi(onsetCapture.outer, page, plan.onsetPlan,
    onsetCapture.workspace, plan.waitForOnsetMs);
  try {
    const rendered = page.locator(`[data-mira-rendered-scene="${scene.id}"]`);
    const navigation = startsClassroom ? 'classroom-start' : await openScene(page, scene);
    await rendered.waitFor({ state: 'visible' });
    if (observeInitial) await observeInitial();
    const startup = await startObservedTeaching(page, scene, clips[0]);
    if (startup.started.state !== 'started') {
      const observed = await page.evaluate(() => window.__previewTeaching?.clips ?? []);
      return { sceneId: scene.id, type: 'teaching', navigation, startup,
        ...summarizeTeachingPlayback(clips, observed), passed: false,
        error: 'Recorded narration did not start: ' + startup.started.state };
    }
    let error;
    try {
      await page.waitForFunction(({ id, paths }) => {
        const { clips } = window.__previewTeaching;
        return !document.querySelector(`[data-mira-rendered-scene="${CSS.escape(id)}"]`)
          || clips.some((clip, index) => clip.audioPath !== paths[index] || clip.error || clip.interrupted)
          || Number.isFinite(clips[paths.length - 1]?.endedMs);
      }, { id: scene.id, paths: clips.map(clip => clip.audioPath) }, { timeout: 180000 });
    } catch (failure) {
      if (failure.name !== 'TimeoutError') throw failure;
      error = 'Recorded narration did not finish';
    }
    const observed = await page.evaluate(() => window.__previewTeaching.clips);
    const playback = summarizeTeachingPlayback(clips, observed);
    const onsetRoi = roiProof ? await roiProof : null;
    return { sceneId: scene.id, type: 'teaching', navigation, startup, ...playback,
      ...(onsetRoi ? { onsetRoi, passed: playback.passed && onsetRoi.passed } : {}),
      ...(error ? { passed: false, error } : {}) };
  } finally {
    await page.evaluate(() => { window.__previewTeaching = null; });
  }
}

export async function ensureNativeChatOpen(page) {
  const visible = () => page.evaluate(() => {
    const elements = [...document.querySelectorAll('[data-mira-chrome="chat"]')];
    if (elements.length !== 1 || !elements[0].checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
    const rect = elements[0].getBoundingClientRect();
    return rect.width >= 44 && rect.height >= 44;
  });
  let toggled = false;
  if (!await visible()) {
    await page.getByRole('button', { name: 'Toggle chat', exact: true }).tap();
    toggled = true;
  }
  await page.waitForFunction(() => {
    const elements = [...document.querySelectorAll('[data-mira-chrome="chat"]')];
    if (elements.length !== 1 || !elements[0].checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
    const rect = elements[0].getBoundingClientRect();
    return rect.width >= 44 && rect.height >= 44;
  }, null, { timeout: 15000 });
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  return { visible: true, toggled, bounds: await page.locator('[data-mira-chrome="chat"]').boundingBox() };
}

export async function saveResultAudioFrames(classroom, scene, recording, compositor, observation = {}) {
  const requested = process.env.MIRA_TASK_TMPDIR;
  assert.ok(requested && path.isAbsolute(requested), 'Use a private task workspace for result frames');
  const workspace = await realpath(requested), info = await stat(workspace), claimed = await lstat(requested);
  assert.ok(claimed.isDirectory() && !claimed.isSymbolicLink() && claimed.ino === info.ino && claimed.dev === info.dev
    && info.isDirectory() && info.uid === process.getuid()
    && !(info.mode & 0o077) && /^[\w-]+$/.test(scene.id), 'Invalid private result-frame workspace');
  await classroom.waitForFunction(({ id, audioPath }) => {
    const capture = window.__previewTeaching;
    return capture?.sceneId === id && capture.clips.some(clip => clip.audioPath === audioPath && Number.isFinite(clip.startedMs));
  }, { id: scene.id, audioPath: recording.followingPath }, { timeout: 90000 });
  const onset = await classroom.evaluate(audioPath => {
    const clip = window.__previewTeaching.clips.find(clip => clip.audioPath === audioPath && Number.isFinite(clip.startedMs));
    return performance.timeOrigin + clip.startedMs;
  }, recording.followingPath);
  const audioClock = await classroom.evaluate(() => ({ timeOriginMs: performance.timeOrigin,
    sampledPerformanceEpochMs: performance.timeOrigin + performance.now(), sampledWallClockEpochMs: Date.now() }));
  // A metadata/display estimate is not a completed capture. Screencast records
  // its receive callback explicitly; modern Tracing Screenshot.ts is emitted in
  // OnFrameFromVideoConsumer after the actual bitmap is available.
  const completedAt = frame => Number.isFinite(frame.receivedEpochMs) ? frame.receivedEpochMs
    : Number.isFinite(frame.traceTimestampUs) && Number.isFinite(frame.ms) ? frame.ms : null;
  for (let attempt = 0; attempt < 25 && !compositor.frames.some(frame => completedAt(frame) >= onset); attempt++) {
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  const actual = compositor.frames.filter(frame => Number.isFinite(completedAt(frame)))
    .sort((a, b) => completedAt(a) - completedAt(b));
  // Keep diagnostic pixels even for an older sampler without completion times.
  // Such a sample is never accepted as proof that its capture completed first.
  const selected = actual.length ? actual : compositor.frames;
  const selectionTime = frame => completedAt(frame) ?? frame.ms;
  const before = selected.filter(frame => selectionTime(frame) < onset).at(-1);
  const after = selected.find(frame => selectionTime(frame) >= onset);
  let retention, retentionError;
  if (before && after && observation.readRetention) {
    try { retention = await observation.readRetention(); }
    catch (error) { retentionError = error; }
  }
  // Freeze the original compositor pair before an independent screenshot can
  // compete for the same rendering pipeline.
  const visualAtOnset = observation.captureVisual
    ? await observation.captureVisual(onset).catch(error => ({ passed: false, error: error.message.split('\n')[0] }))
    : undefined;
  const frameSample = frame => ({ ms: frame.ms, relativeToAudioMs: frame.ms - onset,
    captureCompletedEpochMs: completedAt(frame),
    ...(Number.isFinite(frame.traceTimestampUs) ? { traceTimestampUs: frame.traceTimestampUs } : {}),
    ...(Number.isFinite(frame.receivedEpochMs) ? { receivedEpochMs: frame.receivedEpochMs,
      deliveryLagMs: frame.receivedEpochMs - frame.ms } : {}) });
  const nearestFrames = [...compositor.frames].sort((a, b) => Math.abs(a.ms - onset) - Math.abs(b.ms - onset))
    .slice(0, 8).sort((a, b) => a.ms - b.ms).map(frameSample);
  const result = { schemaVersion: 'mira.courseware.result-audio-frames.v2', passed: false, captureComplete: false,
    status: 'insufficient_evidence', sceneId: scene.id, actionId: recording.actionId,
    audioPath: recording.followingPath, sha256: recording.followingSha256,
    startedEpochMs: onset, captureCallbackSpanMs: before && after
      && Number.isFinite(completedAt(before)) && Number.isFinite(completedAt(after))
      ? completedAt(after) - completedAt(before) : null,
    physicalPresentation: 'not-measured', frames: [], semanticReview: 'manual',
    ...(visualAtOnset ? { visualAtOnset } : {}),
    sampling: { bufferedFrames: compositor.frames.length, firstBufferedEpochMs: compositor.frames[0]?.ms ?? null,
      lastBufferedEpochMs: compositor.frames.at(-1)?.ms ?? null, nearestFrames,
      ...(compositor.diagnostics ? { compositor: structuredClone(compositor.diagnostics) } : {}) },
    clock: { audioTimestampSource: 'performance.timeOrigin + trusted playing startedMs',
      compositorTimestampSource: compositor.diagnostics?.timestampSource ?? 'sampler metadata; not physical presentation',
      captureCompletionSource: 'original receive callback or Tracing Screenshot callback; never expected_display_time',
      ...(audioClock && typeof audioClock === 'object' ? { audio: audioClock } : {}) } };
  try {
    // Preserve actual bytes. Neither interpolation nor a nominal frame-rate
    // interval can supply a missing pre-audio result picture.
    for (const [phase, frame] of [['before', before], ['after', after]]) {
      if (!frame) continue;
      const bytes = Buffer.from(frame.data, 'base64');
      const extension = bytes[0] === 255 && bytes[1] === 216 ? 'jpg' : 'png';
      const file = path.join(workspace, `${scene.id}-result-audio-${phase}.${extension}`);
      await writeFile(file, bytes, { flag: 'wx', mode: 0o600 });
      result.frames.push({ phase, file, ...frameSample(frame), sha256: digest(bytes) });
    }
    assert.ok(before && after, 'Missing compositor frames around result speech');
    if (retentionError) throw retentionError;
    const evidence = typeof observation.readEvidence === 'function'
      ? await observation.readEvidence(onset, retention) : observation.evidence;
    result.observedEvidence = evidence ?? null;
    const summary = summarizeResultAudioEvidence(result, evidence, observation.approval);
    result.captureComplete = summary.technicalCaptureComplete;
    result.evaluation = summary;
    result.passed = summary.passed;
    result.status = summary.technicalCaptureComplete && !summary.passed ? 'semantic_review_required' : summary.status;
    if (!summary.technicalCaptureComplete) {
      const failure = new Error('Result speech evidence insufficient: ' + summary.errors.join(', '));
      failure.resultAudioFrames = result;
      throw failure;
    }
    return result;
  } catch (error) {
    error.resultAudioFrames = { ...result, error: error.message.split('\n')[0] };
    throw error;
  }
}

async function privatePreviewWorkspace() {
  const requested = process.env.MIRA_TASK_TMPDIR;
  if (!requested || !path.isAbsolute(requested)) return undefined;
  const workspace = await realpath(requested);
  const info = await stat(workspace);
  const claimed = await lstat(requested);
  assert.ok(claimed.isDirectory() && !claimed.isSymbolicLink() && claimed.ino === info.ino && claimed.dev === info.dev
    && info.isDirectory() && info.uid === process.getuid() && !(info.mode & 0o077), 'Invalid private preview workspace');
  return workspace;
}

async function criticalFailureScreenshot(sceneId, phase) {
  const workspace = await privatePreviewWorkspace();
  if (!workspace) return undefined;
  assert.match(sceneId, /^[\w-]+$/);
  return path.join(workspace, `${sceneId}${phase === 'handoff' ? '-handoff' : ''}-critical-visual-failure.png`);
}

async function captureTeacherResultVisual(outer, native, game, scene, recording, checks, onset) {
  const read = () => game.evaluate(() => window.__previewResultSnapshot());
  const before = await read();
  assert.ok(before?.visible && before.current && before.resultHeld && before.successResultHeld
    && before.sceneId === scene.id && before.actionId === recording.actionId
    && before.firstSuccessEpochMs < onset && onset <= before.epochMs,
  'Teacher visual check has no actual first result at the original audio onset');
  const profile = await measureStudentMinimum(outer, native, game);
  const geometry = await measureResultVisualTargets(outer, game, profile, checks);
  const bytes = await outer.screenshot({ type: 'png', scale: 'css' });
  const [after, afterGeometry] = await Promise.all([
    read(), measureResultVisualTargets(outer, game, profile, checks),
  ]);
  assert.ok(after?.visible && after.current && after.resultHeld && after.successResultHeld
    && after.documentKey === before.documentKey && after.timeOriginMs === before.timeOriginMs
    && after.firstSuccessEpochMs === before.firstSuccessEpochMs && after.sceneId === before.sceneId
    && after.actionId === before.actionId && !after.invalidations?.length
    && before.epochMs <= after.epochMs && after.epochMs - onset <= 650,
  'Teacher visual screenshot did not remain in its actual result onset window');
  const speech = await native.evaluate(audioPath => {
    const clip = window.__previewTeaching?.clips.find(item => item.audioPath === audioPath);
    return clip?.trustedPlaying && !clip.muted && !clip.error && !clip.interrupted
      ? { start: performance.timeOrigin + clip.startedMs,
        end: Number.isFinite(clip.endedMs) ? performance.timeOrigin + clip.endedMs : null } : null;
  }, recording.followingPath);
  assert.ok(speech?.start === onset && (speech.end == null || speech.end >= after.epochMs),
    'Teacher visual screenshot is outside the original playing clip');
  const workspace = await privatePreviewWorkspace();
  assert.ok(workspace, 'Teacher visual check requires a private task workspace');
  const file = path.join(workspace, `${scene.id}-teacher-result-visual.png`);
  await writeFile(file, bytes, { flag: 'wx', mode: 0o600 });
  const result = await readBoundResultPixels(outer, checks, bytes, geometry, afterGeometry);
  return { ...result, file, sceneId: scene.id, actionId: recording.actionId, speechActionId: checks[0].speechActionId,
    followingSha256: recording.followingSha256, onsetEpochMs: onset, before, after };
}

export async function observeGame(page, scene, descriptors, compact, tapLabel, recording, startedClassroom, entrance = {},
  minimum = null, criticalChecks = [], nativeWidget = false, proveDescriptor, resultVisualChecks = []) {
  const containerSelector = nativeWidget ? '.phaser-controls' : '.arc-controls';
  const controlSelector = nativeWidget
    ? '.phaser-controls button,[data-phaser-action],.g-replay-cue:not([hidden])'
    : '.arc-controls button';
  if (minimum?.studentMinimum && !startedClassroom && page !== minimum.outerPage.mainFrame()) {
    entrance.chatBeforeNavigation = await ensureNativeChatOpen(page);
  }
  if (recording && !startedClassroom) await armTeaching(page, { scene, pictureIds: [] });
  entrance.navigation = startedClassroom ? 'classroom-start' : await openScene(page, scene);
  const iframe = page.locator(`iframe[title="Interactive Scene ${scene.id}"]`);
  const element = await iframe.elementHandle({ timeout: 20000 });
  const frame = await element.contentFrame();
  assert.ok(frame, 'Interactive frame did not load');
  if (minimum?.studentMinimum) {
    assert.equal(await frame.locator(guidedRoot).count(), 0, 'Undeclared guided activity in a game frame');
  }
  let resultDocument;
  if (recording) {
    await frame.waitForFunction(() => typeof window.K?.game?.current?.demoAction === 'function');
    resultDocument = await frame.evaluate(({ sceneId, actionId, followingPath }) => {
      const game = window.K.game.current;
      if (window.K.log.includes('demo:action:1')) throw new Error('First demonstration happened before observation');
      window.__previewFirstDemo = null;
      const attempt = { sceneId, actionId, followingPath, documentKey: crypto.randomUUID(),
        documentTimeOriginMs: performance.timeOrigin, firstSuccessEpochMs: null, invalidations: [] };
      window.__previewResultAttempt = attempt;
      window.__previewResultSnapshot = () => ({ sceneId, actionId, documentKey: attempt.documentKey,
        documentTimeOriginMs: performance.timeOrigin, epochMs: performance.timeOrigin + performance.now(),
        firstSuccessEpochMs: attempt.firstSuccessEpochMs, successResultHeld: attempt.successResultHeld,
        invalidations: attempt.invalidations.slice(),
        current: window.K?.game?.current === game && window.__previewResultAttempt === attempt,
        visible: document.visibilityState === 'visible',
        resultHeld: game.state === 'between' && game.level === 0 && game.auto && game.autoLoop });
      const invalidate = kind => {
        if (Number.isFinite(attempt.firstSuccessEpochMs)) attempt.invalidations.push({ kind,
          epochMs: performance.timeOrigin + performance.now() });
      };
      window.addEventListener('message', event => {
        const state = event.data?.state;
        if (event.source === window.parent && event.data?.type === 'SET_WIDGET_STATE' && state
          && (state.demo !== undefined || state.level !== undefined || state.restart === true || state.pause === true)) invalidate('state-reset-or-pause');
      });
      document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'visible') invalidate('hidden'); });
      window.addEventListener('pagehide', () => invalidate('pagehide'));
      const demonstrate = game.demoAction;
      game.demoAction = function (...args) {
        const succeeded = demonstrate.apply(this, args);
        if (succeeded && this.level === 0 && window.__previewFirstDemo === null) {
          window.__previewFirstDemo = performance.timeOrigin + performance.now();
          attempt.firstSuccessEpochMs = window.__previewFirstDemo;
          attempt.successResultHeld = this.state === 'between' && this.level === 0 && this.auto && this.autoLoop;
        }
        return succeeded;
      };
      return { documentKey: attempt.documentKey, documentTimeOriginMs: attempt.documentTimeOriginMs };
    }, { sceneId: scene.id, actionId: recording.actionId, followingPath: recording.followingPath });
  }
  let resultFramesPromise;
  if (minimum?.studentMinimum && (process.env.MIRA_DEMO_SAVE_FRAMES === '1' || resultVisualChecks.length)) {
    if (recording) {
      const { observeCompositor } = await import('./demo_playback.mjs');
      const compositor = await observeCompositor(minimum.outerPage.context(), minimum.outerPage);
      resultFramesPromise = saveResultAudioFrames(page, scene, recording, compositor, {
        ...(resultVisualChecks.length ? { captureVisual: onset => captureTeacherResultVisual(
          minimum.outerPage, page, frame, scene, recording, resultVisualChecks, onset) } : {}),
        readRetention: () => frame.evaluate(() => window.__previewResultSnapshot()),
        readEvidence: async (onset, current) => {
          const parent = await page.evaluate(() => ({ capture: window.__previewTeaching,
            timeOriginMs: performance.timeOrigin }));
          const clips = parent.capture?.clips ?? [];
          const before = clips.find(clip => clip.audioPath === recording.audioPath);
          const following = clips.find(clip => clip.audioPath === recording.followingPath);
          const atOnset = following?.resultFrameVisibility;
          const descriptor = proveDescriptor ? (await proveDescriptor()).descriptor : descriptors.get(scene.id);
          return { binding: { ...minimum.resultBinding, classroomId: recording.followingPath.split('/')[3],
            releaseSha256: descriptor?.releaseSha256, contentSha256: descriptor?.contentSha256,
            sceneId: scene.id, actionId: recording.actionId },
          audio: { path: following?.audioPath, sha256: recording.followingSha256, startedEpochMs: onset,
            trustedPlaying: following?.trustedPlaying === true, muted: following?.muted, playbackRate: following?.playbackRate },
          order: { precedingEndedEpochMs: Number.isFinite(before?.endedMs) ? parent.timeOriginMs + before.endedMs : null,
            firstSuccessEpochMs: current?.firstSuccessEpochMs,
            followingStartedEpochMs: Number.isFinite(following?.startedMs) ? parent.timeOriginMs + following.startedMs : null },
          frameIdentity: { basis: 'observed-current-iframe', sceneId: current?.sceneId, actionId: current?.actionId,
            documentKey: current?.documentKey, current: current?.current === true
              && current.documentKey === resultDocument?.documentKey
              && current.documentTimeOriginMs === resultDocument?.documentTimeOriginMs
              && parent.capture?.sceneId === scene.id && atOnset?.sceneId === scene.id,
            parentMatches: frame.parentFrame() === page },
          retention: { basis: 'observed', sceneId: scene.id, documentKey: current?.documentKey,
            observedFromEpochMs: current?.firstSuccessEpochMs, observedThroughEpochMs: current?.epochMs,
            visible: current?.visible === true && atOnset?.frameVisible === true && atOnset?.sceneVisible === true,
            resultHeld: current?.resultHeld === true && current?.successResultHeld === true,
            invalidations: current?.invalidations },
          observed: { atOnset, afterCapture: current }, acknowledgement: 'not-directly-observed' };
        },
      })
        .catch(error => error.resultAudioFrames ?? ({ passed: false, error: error.message.split('\n')[0] }))
        .finally(() => compositor.close().catch(() => {}));
    } else resultFramesPromise = Promise.resolve({ passed: false, error: 'No bound result speech for compositor capture' });
  }
  const play = page.getByRole('button', { name: 'Play', exact: true });
  const fallbackVisible = await play.isVisible();
  entrance.playFallback = fallbackVisible ? 'attempted' : 'not-used';
  if (fallbackVisible) {
    await play.click();
    entrance.playFallback = 'clicked';
  }
  await frame.waitForFunction(() => window.K?.log?.includes('demo:action:1'), null, { timeout: 90000 });
  await frame.waitForFunction(() => window.K.log.includes('auto:0') && window.K.game.status().state === 'play'
    && !window.K.game.current.auto, null, { timeout: 90000 });
  await frame.locator(containerSelector).waitFor({ state: 'visible' });
  let layoutProfile;
  if (minimum?.studentMinimum) {
    // Native keeps the real controls disabled until the final recorded handoff
    // cue ends, even after the game has reset to auto:0 and zero score.
    await frame.waitForFunction(selector => {
      const controls = [...document.querySelectorAll(selector)].filter(button => button.offsetWidth);
      return controls.length > 0 && controls.every(button => !button.disabled && button.getAttribute('aria-disabled') !== 'true');
    }, controlSelector, { timeout: 90000 });
    const outerPage = minimum.outerPage;
    const classroom = frame.parentFrame();
    const chat = classroom.locator('[data-mira-short-game-chat]');
    if (classroom !== outerPage.mainFrame() && !await chat.count()) {
      await page.getByRole('button', { name: 'Toggle chat', exact: true }).tap();
      await chat.first().waitFor({ state: 'attached' });
      await frame.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    }
    layoutProfile = await measureStudentMinimum(outerPage, classroom, frame);
  }
  const details = await frame.evaluate(selector => ({
    viewport: [innerWidth, innerHeight], log: window.K.log.slice(-16), scriptErrors: window.K.errs,
    progress: window.K.game.current.data.progress, score: window.K.game.current.data.total,
    stars: window.K.game.current.stars, rails: document.querySelectorAll('[data-mira-student-activity-rails]').length,
    controls: Array.from(document.querySelectorAll(selector)).map((button, sourceIndex) => ({ button, sourceIndex }))
      .filter(({ button }) => button.offsetWidth).map(({ button, sourceIndex }) => {
        const rect = button.getBoundingClientRect();
        return { label: button.getAttribute('aria-label'), sourceIndex, width: rect.width, height: rect.height,
          bounds: rect.toJSON(),
          centerHits: button.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)) };
      }),
  }), controlSelector);
  const outer = await element.boundingBox();
  const [width, height] = details.viewport;
  const physicalFrame = layoutProfile?.gameFrame?.bounds ?? outer;
  const controls = details.controls.map(control => ({ ...control,
    width: control.width * physicalFrame.width / width, height: control.height * physicalFrame.height / height }));
  if (minimum?.studentMinimum && layoutProfile?.frames) {
    for (const control of controls) {
      try {
        control.profileTouch = await measureStudentTarget(minimum.outerPage, frame,
          frame.locator(controlSelector).nth(control.sourceIndex), layoutProfile.frames);
        control.width = control.profileTouch.visible.width;
        control.height = control.profileTouch.visible.height;
      } catch (error) {
        control.profileTouch = { samplePointsHit: false, error: error.message.split('\n')[0] };
      }
    }
  }
  const handoff = details.progress === 0 && details.score === 0 && details.stars.length === 0;
  const criticalVisualChecks = criticalChecks.length ? await observeCriticalVisualChecks(
    minimum?.outerPage ?? page, frame, layoutProfile, criticalChecks, { phase: 'handoff', handoff,
      failureScreenshotPath: await criticalFailureScreenshot(scene.id, 'handoff') }) : undefined;
  const authoredVisuals = await frame.evaluate(collectAuthoredVisualBounds);
  const visualOverlaps = visualControlOverlaps(authoredVisuals, details.controls);
  let recordingOrder;
  let observedClips;
  if (recording) {
    const firstDemoMs = await frame.evaluate(() => window.__previewFirstDemo);
    observedClips = await page.evaluate(() => ({
      clips: window.__previewTeaching.clips, timeOriginMs: performance.timeOrigin,
    }));
    recordingOrder = summarizeDemoRecording(recording, observedClips.clips, firstDemoMs, observedClips.timeOriginMs);
  }
  const resultAudioFrames = resultFramesPromise ? await resultFramesPromise : undefined;
  const followingResultClip = recordingOrder?.passed && resultAudioFrames
    ? bindFollowingResultClip(observedClips.clips, recording, resultAudioFrames, observedClips.timeOriginMs)
    : null;
  if (resultAudioFrames?.visualAtOnset?.passed) {
    const visual = resultAudioFrames.visualAtOnset;
    const ended = await page.evaluate(({ audioPath, onset }) => {
      const clip = window.__previewTeaching?.clips.find(row => row.audioPath === audioPath
        && performance.timeOrigin + row.startedMs === onset);
      return clip?.trustedPlaying && !clip.error && !clip.interrupted && !clip.muted && clip.playbackRate === 1
        && Number.isFinite(clip.endedMs) ? performance.timeOrigin + clip.endedMs : null;
    }, { audioPath: recording.followingPath, onset: visual.onsetEpochMs });
    if (ended >= visual.after.epochMs) visual.endedEpochMs = ended;
    else {
      visual.passed = false;
      visual.error = 'Original teacher result narration did not naturally end after capture';
    }
  }
  const automaticChecksPassed = (recordingOrder?.passed ?? true)
    && (resultAudioFrames?.captureComplete ?? true)
    && (!resultVisualChecks.length || resultAudioFrames?.visualAtOnset?.passed === true)
    && handoff && details.scriptErrors.length === 0 && controls.length > 0
    && controls.every(control => control.width >= 44 && control.height >= 44 && control.centerHits
      && (control.profileTouch?.samplePointsHit ?? !minimum?.studentMinimum))
    && visualOverlaps.length === 0
    && (layoutProfile?.passed ?? true)
    && (criticalVisualChecks?.passed ?? true)
    && (!compact || details.rails === (nativeWidget ? 0 : 1));
  const passed = automaticChecksPassed && (resultAudioFrames?.passed ?? true);
  let tap;
  if (automaticChecksPassed && tapLabel) {
    const target = frame.getByRole('button', { name: tapLabel, exact: true });
    await frame.waitForFunction(({label,selector}) => Array.from(document.querySelectorAll(selector)).some(button =>
      button.getAttribute('aria-label') === label && !button.disabled && button.offsetWidth), {label:tapLabel,selector:controlSelector},
      { timeout: 15000 });
    const browserPage = minimum?.outerPage ?? page;
    const point = await projectBrowserInput(browserPage, frame, target);
    await target.evaluate(button => {
      window.__previewGameTap = false;
      button.addEventListener('pointerdown', event => {
        window.__previewGameTap = event.isTrusted && event.pointerType === 'touch';
      }, { once: true });
    });
    await browserPage.touchscreen.tap(point.point.x, point.point.y);
    await frame.waitForFunction(() => window.__previewGameTap, null, { timeout: 5000 });
    const observed = await frame.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => {
      const { data } = window.K.game.current;
      resolve({ progress: data.progress, score: data.total, log: window.K.log.slice(-6) });
    }))));
    tap = { label: tapLabel, trustedTouch: true, position: point.point, observed };
  }
  const descriptorWitness = proveDescriptor ? await proveDescriptor() : undefined;
  return { sceneId: scene.id, ...entrance,
    descriptor: descriptorWitness?.descriptor ?? descriptors.get(scene.id), outer, ...details,
    ...(descriptorWitness ? { descriptorWitness } : {}),
    controls, handoff, passed, automaticChecksPassed,
    ...(automaticChecksPassed && !passed ? { status: 'semantic_review_required' } : {}), authoredVisuals, visualOverlaps,
    ...(layoutProfile ? { layoutProfile } : {}), ...(criticalVisualChecks ? { criticalVisualChecks } : {}),
    ...(resultAudioFrames ? { resultAudioFrames } : {}),
    ...(followingResultClip ? { followingResultClip } : {}),
    ...(recordingOrder ? { recordingOrder } : {}), ...(tap ? { tap } : {}) };
}

export async function observeQuiz(page, scene, questions, graded, answeredAfter) {
  const navigation = await openScene(page, scene);
  const quiz = page.getByRole('region', { name: '课堂练习', exact: true });
  await quiz.waitFor({ timeout: 20000 });
  const observations = [];
  for (const [index, question] of questions.entries()) {
    assert.equal(question.type, 'single');
    const choices = quiz.getByRole('radio');
    await choices.first().waitFor();
    assert.equal(await choices.count(), question.options.length);
    assert.equal(await choices.locator('img').count(), question.options.length);
    for (const image of await choices.locator('img').all()) {
      await image.evaluate(element => element.decode());
    }
    const boxes = await Promise.all((await choices.all()).map(choice => choice.boundingBox()));
    assert.ok(boxes.every(box => box && box.width >= 44 && box.height >= 44));
    const publicQuestion = scene.content.questions[index];
    assert.equal(publicQuestion.id, question.id);
    assert.ok(publicQuestion.questionAudioUrl);
    await quiz.getByRole('button', { name: `听第 ${index + 1} 题`, exact: true }).tap();
    await page.waitForFunction(source => window.__previewAudio.some(url => new URL(url).pathname === source),
      publicQuestion.questionAudioUrl, { timeout: 12000 });
    await choices.nth(question.options.findIndex(option => option.value === question.answer[0])).tap();
    observations.push({ questionId: question.id, pictures: boxes.length, targets: boxes.map(({ width, height }) => [width, height]),
      audioPath: publicQuestion.questionAudioUrl });
    if (index < questions.length - 1) await quiz.getByRole('button', { name: '下一题', exact: true }).tap();
  }
  const networkPage = typeof page.waitForResponse === 'function' ? page : page.page();
  const saved = networkPage.waitForResponse(response => new URL(response.url()).pathname === '/mira/textbook-quiz'
    && response.request().method() === 'POST', { timeout: 15000 });
  await quiz.getByRole('button', { name: '完成练习', exact: true }).tap();
  assert.equal((await saved).status(), 200);
  assert.equal(graded.size, answeredAfter);
  assert.ok(Array.from(graded.values()).every(result => result.correct));
  return { sceneId: scene.id, passed: true, navigation, questions: observations, grading: 'in-memory reviewed answer key' };
}

export function nativeWidgetBinding(release, sceneId) {
  const scene = release.classroom?.scenes.find(item => item.id === sceneId);
  const source = scene?.content?.html;
  if (scene?.type !== 'interactive' || scene.content.type !== 'interactive'
      || typeof source !== 'string' || !source.includes('W.MiraPhaser = function (spec)')
      || !source.includes('K.game=function') || !/^[a-f0-9]{64}$/.test(release.sha256)) return;
  return {schemaVersion:'mira.native-physics-playback-binding.v1',
    releaseSha256:release.sha256,contentSha256:digest(source)};
}

async function preview(packageDir, { release, classroom, paths, options, observationActivity, activityPlayback }) {
  assert.match(release.classroomId, /^tbpub_[a-f0-9]{24}$/);
  assert.match(release.sha256, /^[a-f0-9]{64}$/);
  assert.equal(classroom.stage.id, release.classroomId);
  assert.equal(classroom.stage.fixedTextbook, true);
  const criticalChecks = await loadCriticalVisualChecks(packageDir);
  const slideChecks = criticalChecks.filter(check => check.phase === 'slide-initial');
  const gameChecks = criticalChecks.filter(check => check.phase === 'handoff');
  const resultChecks = criticalChecks.filter(check => check.phase === 'teacher-result');
  assert.ok(gameChecks.every(check => classroom.scenes.some(scene => scene.id === check.sceneId && scene.type === 'interactive')),
    'A game critical visual check must identify an exact interactive scene');
  assert.ok(slideChecks.every(check => classroom.scenes.some(scene => check.targetType === 'text'
    ? slideVisualSource(scene, check) : scene.id === check.sceneId
    && scene.type === 'slide' && scene.content?.canvas?.elements?.some(element =>
      element.type === 'image' && element.id === check.targetId))),
  'A slide critical visual check must identify its exact teaching element');
  if (slideChecks.length) assert.ok(options.studentMinimum, 'Slide critical visual checks require Student Web minimum');
  const checkedSlides = options.teachingRoi ? [] : classroom.scenes.filter(scene =>
    slideChecks.some(check => check.sceneId === scene.id)
    && (!options.criticalSlideOnly || options.criticalSlideOnly === scene.id));
  if (options.criticalSlideOnly) assert.ok(options.studentMinimum && checkedSlides.length === 1
    && !options.sceneIds.length && !options.teachingScenes?.length && !options.quiz,
  'Standalone static ROI preview requires one declared slide and no other preview steps');
  const guided = options.studentMinimum && !options.criticalSlideOnly && !options.teachingRoi
    ? guidedStudentPlans(release, classroom) : [];
  const guidedIds = new Set(guided.map(plan => plan.scene.id));
  const games = options.sceneIds.filter(id => !guidedIds.has(id)).map(id => {
    const scene = classroom.scenes.find(item => item.id === id && item.type === 'interactive');
    assert.ok(scene, 'Requested interactive scene is absent');
    const controls = release.studentActivityControls?.scenes.find(item => item.sceneId === id);
    assert.ok(controls || options.nativeWidget && nativeWidgetBinding(release, id),
      'Requested game has no checked student controls descriptor or bound native widget');
    return scene;
  });
  if (options.studentMinimum) {
    assert.deepEqual(options.viewport, studentMinimumViewport);
    assert.ok(games.length || guided.length || options.criticalSlideOnly || options.teachingRoi,
      'Student Web minimum requires a selected game or declared slide diagnostic');
  }
  const quizzes = options.quiz ? quizPlan(release.classroom, classroom) : [];
  const teaching = teachingPlan(release, classroom, options.teachingScenes ?? []);
  assert.ok(!options.teachingRoi || (options.studentMinimum && teaching.length === 1 && !games.length
    && !options.criticalSlideOnly && !options.quiz), 'Teaching ROI requires a standalone Student Web minimum diagnostic');
  const onsetPlan = planTeachingOnsetRoi(options.teachingRoi, teaching, slideChecks.filter(check => !check.targetType));
  assert.ok(!options.voicedCriticalRois?.length
    || (options.studentMinimum && games.length && !options.teachingRoi && !options.criticalSlideOnly),
  'Voiced critical ROI requires an ordinary game and teaching preview at Student Web minimum');
  const combinedRois = voicedCriticalRoiPlans(options.voicedCriticalRois, teaching, slideChecks.filter(check => !check.targetType));
  if (onsetPlan) {
    const plan = teaching.find(plan => plan.scene.id === onsetPlan.sceneId);
    plan.onsetPlan = onsetPlan;
    plan.waitForOnsetMs = teachingOnsetWaitMs(plan, options.precedingTeachingWavMs);
  }
  const recordings = new Map(games.map(scene => [scene.id,
    demoRecordingPlan(release, scene, { includePlainWait: options.studentMinimum === true })]));
  assert.ok(resultChecks.every(check => classroom.scenes.some(scene => resultVisualSource(scene, check))),
    'Declared teacher result differs from the original wait and narration');
  const selectedResults = resultChecks.filter(check => games.some(scene => scene.id === check.sceneId));
  assert.ok(!selectedResults.length || options.studentMinimum && selectedResults.every(check =>
    recordings.get(check.sceneId)?.actionId === check.actionId),
  'Declared teacher-result check requires the bound Student minimum recording');
  const openingRecordingGame = !teaching.length && games[0]?.order === 1 && recordings.get(games[0].id)
    ? games[0] : undefined;
  assert.ok(options.observationScenes.every(id => options.sceneIds.includes(id)));
  const observation = validateObservationActivity(release, options.observationScenes, observationActivity);
  assert.ok([3100, 3116].includes(options.runtimePort));
  assert.ok(!options.offlineProjection || (options.runtimePort === 3116 && options.studentMinimum === true));
  const nativeOrigin = `http://${loopback}:${options.runtimePort}`;
  const captureBoundResult = options.studentMinimum && (process.env.MIRA_DEMO_SAVE_FRAMES === '1' || selectedResults.length)
    && [...recordings.values()].some(Boolean);
  const identityPath = path.join(packageDir, 'identity.json');
  const runtimeDocument = async (endpoint, headers) => {
    const response = await fetch(endpoint, { headers, redirect: 'error', signal: AbortSignal.timeout(30000) });
    assert.equal(response.status, 200, 'Native HTML is unavailable');
    return fingerprintPlayerDocument(Buffer.from(await response.arrayBuffer()));
  };
  const nativeUrl = `${nativeOrigin}/classroom/${release.classroomId}?mira=1&textbook=1`;
  const nativeFingerprintBefore = captureBoundResult ? await runtimeDocument(nativeUrl) : null;
  const packageIdentitySha256 = captureBoundResult ? digest(await readFile(identityPath)) : null;
  const questions = release.classroom.scenes.flatMap(scene => scene.content?.questions ?? []);
  const backend = previewBackend(release, classroom, questions, observation, activityPlayback);
  const upstream = packageUpstream(packageDir, release, paths, nativeOrigin);
  const reservation = createServer();
  const origin = await listen(reservation);
  await close(reservation);
  const url = `${origin}/classroom/${release.classroomId}?mira=1&textbook=1`;
  const studentShell = options.studentMinimum ? localServer((request, response) => {
    if (request.method !== 'GET' || request.url !== '/') return json(response, { ok: false }, 404);
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'referrer-policy': 'no-referrer' });
    response.end(`<!doctype html><style>body{margin:0}header{height:${studentMinimumHeaderHeight}px}
      .textbook-classroom-frame{display:block;width:100%;height:calc(100dvh - ${studentMinimumHeaderHeight}px);border:0}</style>
      <header></header><iframe class="textbook-classroom-frame" allow="microphone; autoplay; fullscreen"
      allowfullscreen referrerpolicy="no-referrer" src="${url.replaceAll('&', '&amp;')}"></iframe>`);
  }) : null;
  let gateway, browser;
  try {
    const shellOrigin = studentShell ? await listen(studentShell) : studentOrigin;
    gateway = createGateway({
      backendUrl: await listen(backend.server), upstreamUrl: await listen(upstream), publicOrigin: origin,
      studentWebOrigin: shellOrigin, secureCookie: false, internalToken: 'ephemeral-prepublish-preview',
    });
    await listen(gateway, Number(new URL(origin).port));
    const gatewayDocument = () => runtimeDocument(url, { cookie: `mira_openmaic_runtime=${runtimeToken}` });
    const runtimeFingerprint = captureBoundResult ? await gatewayDocument() : null;
    browser = await chromium.launch({
      channel: 'chrome',
      ...(options.offlineProjection ? {
        proxy: { server: 'http://127.0.0.1:1', bypass: loopback },
        args: ['--force-webrtc-ip-handling-policy=disable_non_proxied_udp'],
      } : {}),
    });
    const [width, height] = options.viewport;
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: true });
    if (options.offlineProjection) await isolatePreviewBrowser(context, origin, shellOrigin);
    await context.addCookies([{ name: 'mira_openmaic_runtime', value: runtimeToken, url: origin,
      httpOnly: true, sameSite: 'Lax' }]);
    await context.addInitScript(() => {
      window.__previewAudio = [];
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function (...args) {
        const playback = play.apply(this, args);
        playback.then(() => { if (this.duration > 0) window.__previewAudio.push(this.currentSrc); }, () => {});
        return playback;
      };
    });
    if (guided.length || teaching.length || [...recordings.values()].some(Boolean)) {
      await context.addInitScript(installTeachingCapture);
    }
    const page = await context.newPage();
    const errors = [];
    const descriptors = new Map();
    const descriptorObservers = new Map(options.nativeWidget ? [] : games.map(scene => [scene.id,
      observeClassroomSceneDescriptor(gateway, page, { origin, classroomId: release.classroomId, sceneId: scene.id })]));
    const browserReads = [];
    page.on('pageerror', error => errors.push(/Minified React error #418/.test(error.message)
      ? 'React hydration #418' : error.name));
    page.on('response', response => {
      const url = new URL(response.url());
      if (url.origin !== origin || url.pathname !== '/api/classroom' || url.searchParams.size !== 2
          || url.searchParams.get('id') !== release.classroomId
          || !descriptorObservers.has(url.searchParams.get('scene'))) return;
      const row = { href: url.href, status: response.status(), jsonError: null };
      // The response body can already have been evicted by Chromium. Preserve the
      // failure, but use only the matched, completed Gateway GET as evidence.
      const read = response.json().catch(error => { row.jsonError = error.message; });
      browserReads.push({ row, read });
    });
    let classroomPage = page;
    let browserNavigationFingerprint;
    if (studentShell) {
      const native = page.waitForResponse(response => response.url() === url && response.request().isNavigationRequest());
      const responses = await Promise.all([page.goto(shellOrigin, { waitUntil: 'domcontentloaded' }), native]);
      for (const response of responses) assert.equal(response.status(), 200);
      if (captureBoundResult) {
        browserNavigationFingerprint = fingerprintPlayerDocument(await responses[1].body());
        assert.deepEqual(browserNavigationFingerprint, runtimeFingerprint, 'Browser opened a different Gateway HTML document');
      }
      const owner = await page.locator('iframe.textbook-classroom-frame').elementHandle();
      classroomPage = await owner.contentFrame();
      assert.ok(classroomPage, 'Student Web equivalent classroom frame did not load');
    } else {
      assert.equal((await page.goto(url, { waitUntil: 'domcontentloaded' })).status(), 200);
    }
    const earlyTeaching = teaching.filter(plan => !combinedRois.byScene.has(plan.scene.id));
    const initialTeaching = earlyTeaching[0]?.scene.order === 1 ? earlyTeaching[0] : undefined;
    const initialGuided = guided.find(plan => plan.scene.order === 1);
    let onsetCapture;
    if (onsetPlan || combinedRois.byScene.size) {
      const workspace = await privatePreviewWorkspace();
      assert.ok(workspace, 'Teaching ROI requires a private task workspace');
      onsetCapture = { outer: page, workspace };
    }
    if (initialTeaching || initialGuided) await armTeaching(classroomPage, initialTeaching || initialGuided);
    if (openingRecordingGame) await armTeaching(classroomPage, { scene: openingRecordingGame, pictureIds: [] });
    await classroomPage.getByRole('button', { name: '开始上课', exact: true }).click({ timeout: 20000 });
    if (options.studentMinimum) await ensureNativeChatOpen(classroomPage);
    const evidence = [];
    const checkGuided = async (plan, startsClassroom = false) => {
      try {
        evidence.push(await observeGuidedStudent(page, classroomPage, plan, startsClassroom));
      } catch (error) {
        evidence.push({ sceneId: plan.scene.id, type: 'guided-media-controls', passed: false,
          error: error.message.split('\n')[0] });
      }
    };
    if (initialGuided) await checkGuided(initialGuided, true);
    for (const plan of earlyTeaching) {
      try {
        evidence.push(await observeTeaching(classroomPage, plan, plan === initialTeaching,
          plan.onsetPlan ? onsetCapture : undefined));
      } catch (error) {
        evidence.push({ sceneId: plan.scene.id, type: 'teaching', passed: false, error: error.message.split('\n')[0] });
      }
    }
    for (const scene of games) {
      const entrance = {};
      try {
        const expected = options.nativeWidget ? nativeWidgetBinding(release, scene.id)
          : release.studentActivityControls.scenes.find(item => item.sceneId === scene.id);
        if (options.nativeWidget) descriptors.set(scene.id, expected);
        const observer = descriptorObservers.get(scene.id);
        const proof = observer && (() => {
          let result;
          return () => (result ??= (async () => {
            const relevant = browserReads.filter(({ row }) => new URL(row.href).searchParams.get('scene') === scene.id);
            await Promise.all(relevant.map(({ read }) => read));
            return observer.prove({ schemaVersion: release.studentActivityControls.schemaVersion,
              releaseSha256: release.sha256, contentSha256: expected.contentSha256,
              template: expected.template, version: expected.version }, relevant.map(({ row }) => row));
          })());
        })();
        const compact = width <= 640 && height <= 380 && width > height;
        const minimum = options.studentMinimum ? { studentMinimum: true, outerPage: page,
          ...(captureBoundResult ? { resultBinding: { packageIdentitySha256,
            runtimeBuildId: runtimeFingerprint.buildId, runtimeHtmlSha256: runtimeFingerprint.htmlSha256 } } : {}) } : null;
        if (captureBoundResult && recordings.get(scene.id) && scene.order > 1) {
          const previous = classroom.scenes.find(item => item.order === scene.order - 1);
          assert.ok(previous, 'Natural demo entrance is missing its previous scene');
          await openScene(classroomPage, previous);
        }
        const result = await observeGame(classroomPage, scene, descriptors, compact, options.taps[scene.id],
          recordings.get(scene.id), scene === openingRecordingGame, entrance, minimum,
          gameChecks.filter(check => check.sceneId === scene.id), !!options.nativeWidget, proof,
          selectedResults.filter(check => check.sceneId === scene.id));
        if (captureBoundResult && recordings.get(scene.id) && scene.order > 1) {
          assert.equal(result.navigation, 'next-scene', 'Demo did not enter naturally from the previous scene');
        }
        assert.equal(result.descriptor?.releaseSha256, release.sha256);
        assert.equal(result.descriptor?.contentSha256, expected.contentSha256);
        evidence.push(result);
      } catch (error) {
        evidence.push({ sceneId: scene.id, ...entrance, passed: false, error: error.message.split('\n')[0],
          ...(error.descriptorWitness ? { descriptorWitness: error.descriptorWitness } : {}) });
      } finally {
        if (recordings.get(scene.id)) await classroomPage.evaluate(() => { window.__previewTeaching = null; });
      }
    }
    for (const plan of guided) {
      if (plan !== initialGuided) await checkGuided(plan);
    }
    async function checkInitialSlide(scene) {
      try {
        const checks = combinedRois.initialChecks.filter(check => check.sceneId === scene.id);
        const voicedChecks = combinedRois.byScene.get(scene.id)?.onsetPlan.checks ?? [];
        await confirmStaticSlideLayout(classroomPage, scene, [...checks, ...voicedChecks]);
        const profile = await measureStudentClassroomProfile(page, classroomPage);
        const failureScreenshotPath = await criticalFailureScreenshot(scene.id, 'slide-initial');
        const textScreenshotPath = checks.some(check => check.targetType === 'text') && failureScreenshotPath
          ? path.join(path.dirname(failureScreenshotPath), `${scene.id}-critical-text.png`) : undefined;
        const criticalVisualChecks = await observeSlideCriticalVisualChecks(
          page, classroomPage, profile, scene.id, checks,
          { failureScreenshotPath, textScreenshotPath, slide: scene });
        let initialLayoutFrame;
        if (!checks.length && voicedChecks.length) {
          const bytes = await page.screenshot({ type: 'png', scale: 'css' });
          const filename = path.join(onsetCapture.workspace, `${scene.id}-initial-layout.png`);
          await writeFile(filename, bytes, { flag: 'wx', mode: 0o600 });
          initialLayoutFrame = { phase: 'slide-initial-layout-only', path: filename, sha256: digest(bytes),
            onsetCheckIds: voicedChecks.map(check => check.id) };
        }
        evidence.push({ sceneId: scene.id, type: 'slide-critical-visual', passed: criticalVisualChecks.passed,
          criticalVisualChecks, ...(initialLayoutFrame ? { initialLayoutFrame } : {}) });
      } catch (error) {
        evidence.push({ sceneId: scene.id, type: 'slide-critical-visual', passed: false, error: error.message.split('\n')[0] });
      }
    }
    for (const scene of checkedSlides) {
      const voicedPlan = combinedRois.byScene.get(scene.id);
      if (voicedPlan) {
        try {
          evidence.push(await observeTeaching(classroomPage, voicedPlan, false, onsetCapture,
            () => checkInitialSlide(scene)));
        } catch (error) {
          evidence.push({ sceneId: scene.id, type: 'teaching', passed: false, error: error.message.split('\n')[0] });
        }
      } else {
        try {
          await openScene(classroomPage, scene);
          await checkInitialSlide(scene);
        } catch (error) {
          evidence.push({ sceneId: scene.id, type: 'slide-critical-visual', passed: false, error: error.message.split('\n')[0] });
        }
      }
    }
    // A lesson may spread its questions over several in-class checks; each is handed in on its own, in lesson order.
    for (const { scene, questions: own, answeredAfter } of quizzes) {
      try {
        evidence.push(await observeQuiz(classroomPage, scene, own, backend.graded, answeredAfter));
      } catch (error) {
        evidence.push({ sceneId: scene.id, passed: false, error: error.message.split('\n')[0] });
        break;
      }
    }
    const reads = backend.activityReads();
    let resultCapturePins;
    if (captureBoundResult) {
      const [runtimeFingerprintAfter, nativeFingerprintAfter] = await Promise.all([
        gatewayDocument(), runtimeDocument(nativeUrl),
      ]);
      const packageIdentitySha256After = digest(await readFile(identityPath));
      resultCapturePins = { browserNavigationFingerprint, runtimeFingerprintAfter,
        nativeFingerprintBefore, nativeFingerprintAfter, packageIdentitySha256, packageIdentitySha256After };
      verifyResultCapturePins(runtimeFingerprint, resultCapturePins);
    }
    return { ok: evidence.every(record => record.passed) && errors.every(error => error === 'React hydration #418')
        && (!observation || reads > 0),
      classroomId: release.classroomId, releaseSha256: release.sha256, viewport: options.viewport,
      nativeOrigin, mode: studentShell ? 'private Student Web equivalent with stock gateway and player'
        : 'stock gateway and player with isolated progress', dedicatedAccountUsed: false,
      evidence, errors, ...(resultCapturePins ? { runtimeFingerprint, resultCapturePins } : {}),
      ...(observation ? { observationActivity: { initializedScenes: observation.descriptors,
        initialStateReads: reads, stateWrites: false } } : {}) };
  } finally {
    await browser?.close();
    await Promise.all([gateway, backend.server, upstream, studentShell].filter(Boolean).map(close));
  }
}

if (import.meta.main) {
  try {
    const chunks = [];
    for await (const chunk of process.stdin) chunks.push(chunk);
    const report = await preview(process.argv[2], JSON.parse(Buffer.concat(chunks).toString('utf8')));
    console.log(JSON.stringify(report));
    process.exitCode = report.ok ? 0 : 1;
  } catch (error) {
    console.error(`Gateway rehearsal stopped: ${error.message.split('\n')[0]}`);
    process.exitCode = 2;
  }
}

// Source-only image rehearsal shares these exact servers; the formal CLI above is unchanged.
export { previewBackend, packageUpstream, listen, close, createGateway, runtimeToken, chromium };
