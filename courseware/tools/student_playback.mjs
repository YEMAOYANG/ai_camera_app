// Courseware acceptance through the authorized, local grade-one browser fixture.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { chromium } from '../../student-web/node_modules/playwright/index.mjs';
import { summarizeQuizAudioTrace } from './picture_quiz_acceptance.mjs';

const student = 'http://localhost:3000';
const runtime = 'http://localhost:3100';
const textbookId = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,79}$/;
const sha256Hex = /^[a-f0-9]{64}$/;
const publishedDirectoryPolicyVersion = 2;
const previewBindingSchema = 'mira.courseware.preview-binding.v1';
const verifiedPreviewSchema = 'mira.courseware.verified-preview-playback.v1';
const verifiedLoopbackPreviewSchema = 'mira.courseware.verified-loopback-preview-projection.v1';
const fixture = fileURLToPath(new URL(
  '../../.local_backups/student-learning-demo-v1/courseware-acceptance.storage.json', import.meta.url));
const publishedAudioSchema = 'mira.courseware.published-original-audio.v1';

export function validatePublishedAudioBinding(binding, contentKey, classroomId) {
  assert.ok(binding?.schemaVersion === publishedAudioSchema && binding.contentKey === contentKey
    && binding.classroomId === classroomId && sha256Hex.test(binding.releaseSha256)
    && Array.isArray(binding.actions) && binding.actions.length > 0, 'Invalid published audio binding');
  const actions = new Map();
  for (const action of binding.actions) {
    assert.ok([action.sceneId, action.actionId].every(value => typeof value === 'string' && textbookId.test(value))
      && sha256Hex.test(action.sha256) && action.path === `/api/classroom-media/${classroomId}/audio/${action.sha256}.wav`
      && Number.isSafeInteger(action.byteSize) && action.byteSize > 44, 'Invalid original recording entry');
    const key = action.sceneId + '\n' + action.path;
    const matches = actions.get(key) ?? [];
    matches.push(action);
    actions.set(key, matches);
  }
  return actions;
}

function wavDuration(raw) {
  if (raw.length < 44 || raw.toString('ascii', 0, 4) !== 'RIFF' || raw.toString('ascii', 8, 12) !== 'WAVE')
    return null;
  const riffSize = raw.readUInt32LE(4);
  if (riffSize !== raw.length - 8) {
    // Same exact provider streaming header admitted by authored_action_excerpt.pcm_metadata.
    // Hash the original bytes as served, then count the actual complete PCM frames at EOF.
    const bytes = raw.length - 44;
    return riffSize === 0x7fffffbf && raw.toString('ascii', 12, 16) === 'fmt '
      && raw.readUInt32LE(16) === 16 && raw.readUInt16LE(20) === 1 && raw.readUInt16LE(22) === 1
      && raw.readUInt32LE(24) === 24000 && raw.readUInt32LE(28) === 48000
      && raw.readUInt16LE(32) === 2 && raw.readUInt16LE(34) === 16
      && raw.toString('ascii', 36, 40) === 'data' && raw.readUInt32LE(40) === 0x7fffff9b
      && bytes > 0 && bytes % 2 === 0 ? bytes / 48000 : null;
  }
  let format, dataSize;
  for (let i = 12; i + 8 <= raw.length;) {
    const key = raw.toString('ascii', i, i + 4), size = raw.readUInt32LE(i + 4), offset = i + 8;
    if (offset + size > raw.length) return null;
    if (key === 'fmt ' && size >= 16 && !format) format = [raw.readUInt16LE(offset),
      raw.readUInt32LE(offset + 4), raw.readUInt32LE(offset + 8), raw.readUInt16LE(offset + 12)];
    else if (key === 'data' && dataSize === undefined) dataSize = size;
    i = offset + size + size % 2;
  }
  if (!format || format[0] !== 1 || !format[1] || !format[2] || !format[3]
    || format[2] !== format[1] * format[3] || !dataSize || dataSize % format[3]) return null;
  return dataSize / format[2];
}

const sourceKinds = new Set(['empty', 'mapped-blob', 'classroom-http', 'unmapped-blob', 'runtime-audio', 'inline-data', 'other']);
const mediaEvents = new Set(['playing', 'ended', 'pause', 'seeking', 'seeked', 'error', 'abort', 'emptied', 'ratechange', 'volumechange']);

function inspectPublishedClip(clip, documentKey, actions, responses) {
  if (typeof clip.source !== 'string') return { reason: 'source-unmapped' };
  const { playing, ended, passed, prematurePauses } = summarizeQuizAudioTrace(clip, clip.source);
  if (!playing) return { reason: 'no-trusted-playing' };
  const slots = actions.get(playing.sceneId + '\n' + clip.source);
  const identified = slots?.length === 1 ? slots[0] : null;
  const failures = [
    ['document-changed', clip.documentKey !== documentKey || !clip.clipId
      || clip.events.some(event => event.documentKey !== documentKey)],
    ['source-changed', clip.events.some(event => !event.sameSrc)],
    ['seek-observed', clip.events.some(event => ['seeking', 'seeked'].includes(event.type))],
    ['media-interruption', prematurePauses.length || clip.events.some(event => ['abort', 'emptied', 'error'].includes(event.type))],
    ['active-scene-unobserved', !playing.sceneId],
    ['no-trusted-ended', !ended || !ended.ended],
    ['active-scene-changed', ended && clip.events.some(event => event.ms >= playing.ms
      && event.ms <= ended.ms && event.sceneId !== playing.sceneId)],
    ['natural-end-or-rate-invalid', !passed],
    ['scene-action-unmatched', !slots],
    ['scene-action-ambiguous', slots?.length > 1],
  ];
  const failure = failures.find(([, found]) => found);
  if (failure) return { action: identified, reason: failure[0] };
  const action = identified;
  const raw = responses.get(clip.source);
  if (!raw) return { action, reason: 'matching-resource-missing' };
  if (raw.length !== action.byteSize || createHash('sha256').update(raw).digest('hex') !== action.sha256)
    return { action, reason: 'matching-resource-sha-or-size-changed' };
  const duration = wavDuration(raw);
  if (duration === null || Math.abs(duration - playing.duration) > .002 || Math.abs(duration - ended.duration) > .002)
    return { action, reason: 'pcm-duration-mismatch' };
  return { action, proof: {
    schemaVersion: publishedAudioSchema, sceneId: action.sceneId, actionId: action.actionId,
      audioPath: action.path, audioSha256: action.sha256, audioBytes: action.byteSize,
      clipId: clip.clipId, documentKey: clip.documentKey, durationMs: Math.round(duration * 1000),
      startedMs: playing.ms, endedMs: ended.ms, playbackRate: 1, naturalEnd: true,
  } };
}

export function bindPublishedOriginalAudio(state, actions, responses) {
  if (!state?.documentKey || !state.clips) return null;
  for (const clip of state.clips) {
    const { proof } = inspectPublishedClip(clip, state.documentKey, actions, responses);
    if (proof) return proof;
  }
  return null;
}

export function publishedAudioFailureDiagnostic(state, actions, responses, networkCounts = {}) {
  const registered = [...actions.values()].flat();
  const scenes = new Set(registered.map(action => action.sceneId));
  const paths = new Map(registered.map(action => [action.path, action.sha256]));
  const reasons = {};
  const number = value => Number.isFinite(value) ? Math.round(value * 1000) / 1000 : null;
  const inspected = (state?.clips ?? []).slice(0, 128).map(clip => {
    const { reason, action } = inspectPublishedClip(clip, state.documentKey, actions, responses);
    const result = reason ?? 'accepted';
    reasons[result] = (reasons[result] ?? 0) + 1;
    return { result, sourceKind: sourceKinds.has(clip.sourceKind) ? clip.sourceKind : 'other',
      ...(paths.has(clip.source) ? { audioSha256Expected: paths.get(clip.source) } : {}),
      ...(action ? { actionId: action.actionId, sceneId: action.sceneId } : {}),
      events: clip.events.slice(0, 32).filter(event => mediaEvents.has(event.type)).map(event => ({
        type: event.type, trusted: event.trusted === true, sceneId: scenes.has(event.sceneId) ? event.sceneId : null,
        visibleSceneMarkers: number(event.markerCount), documentMatches: event.documentKey === state.documentKey,
        sameSrc: event.sameSrc === true, ended: event.ended === true, muted: event.muted === true,
        ms: number(event.ms), positionSeconds: number(event.time), durationSeconds: number(event.duration), rate: number(event.rate),
      })) };
  });
  return { schemaVersion: 'mira.courseware.published-original-audio-diagnostic.v1',
    observerPresent: !!state, requestedDocument: state?.requestedDocument === true,
    audioPlayCalls: number(state?.audioPlayCalls), reasons, clipCount: inspected.length, clips: inspected.slice(0, 24),
    resources: [...responses].filter(([path]) => paths.has(path)).slice(0, 128).map(([path, raw]) => ({
      expectedSha256: paths.get(path), observedSha256: createHash('sha256').update(raw).digest('hex'), byteSize: raw.length })),
    networkCounts: Object.fromEntries(['registered200', 'registeredOtherStatus', 'registeredWrongOrigin',
      'registeredBodyReadFailed', 'runtimeAudio', 'unregisteredClassroomAudio']
      .map(key => [key, number(networkCounts[key]) ?? 0])) };
}

function pathOf(url) {
  return new URL(url).pathname;
}

function textbookCoursePath(contentKey, entry) {
  const path = '/learning/textbooks/courses/' + contentKey;
  return entry === undefined ? path : path + '?' + new URLSearchParams({ entry });
}

function directoryId(query, name) {
  const values = query.getAll(name);
  assert.ok(values.length === 1 && textbookId.test(values[0]), 'Invalid directory ' + name);
  return values[0];
}

export async function observeDirectoryCourse(page, directoryQuery, nodeId, contentKey, directoryAccessPolicyVersion = 1) {
  assert.ok([1, publishedDirectoryPolicyVersion].includes(directoryAccessPolicyVersion), 'Invalid directory access policy version');
  const query = new URLSearchParams(directoryQuery);
  const editionId = directoryId(query, 'editionId');
  const revisionId = directoryId(query, 'revisionId');
  const unitId = directoryId(query, 'unitId');
  assert.ok(typeof nodeId === 'string' && textbookId.test(nodeId), 'Invalid directory nodeId');
  const contentsPath = '/api/learning/textbooks/' + encodeURIComponent(editionId) + '/contents';
  const response = await page.waitForResponse(response => {
    const url = new URL(response.url());
    return response.request().method() === 'GET' && url.origin === student && url.pathname === contentsPath
      && url.searchParams.size === 1 && url.searchParams.get('alignmentRevisionId') === revisionId;
  }, { timeout: 30000 });
  assert.equal(response.status(), 200, 'Textbook directory request failed');
  const detail = await response.json();
  assert.ok(detail?.ok === true && detail.schemaVersion === 'mira.learning.textbooks.v1'
    && detail.book?.editionId === editionId && detail.book.revisionId === revisionId,
  'Textbook directory does not match the requested edition and revision');
  const units = Array.isArray(detail.units) ? detail.units.filter(unit => unit.unitId === unitId) : [];
  assert.equal(units.length, 1, 'Textbook directory does not identify the requested unit');
  const lessons = Array.isArray(units[0].lessons) ? units[0].lessons.filter(lesson => lesson.nodeId === nodeId) : [];
  assert.equal(lessons.length, 1, 'Textbook unit does not identify the requested lesson');
  const { status, course } = lessons[0];
  assert.ok(status === 'ready' && course?.delivery === 'fixed_textbook' && course.contentKey === contentKey,
    'Textbook lesson does not offer the requested classroom');
  const directoryIdentity = { editionId, revisionId, nodeId };
  if (Object.hasOwn(detail, 'selected')) {
    assert.equal(typeof detail.selected, 'boolean', 'Textbook selection is not a boolean');
    directoryIdentity.selected = detail.selected;
  }
  const entry = course.entry;
  assert.ok(entry === undefined || (typeof entry === 'string' && textbookId.test(entry)),
    'Invalid textbook lesson entry');
  if (directoryAccessPolicyVersion === publishedDirectoryPolicyVersion) {
    assert.ok(detail.selected === false && detail.accessMode === 'published',
      'Textbook directory did not report unselected published access');
    assert.ok(entry === undefined || entry === nodeId, 'Published textbook entry does not match the requested lesson');
    Object.assign(directoryIdentity, { unitId, contentKey, accessMode: detail.accessMode,
      ...(entry === undefined ? {} : { entry }) });
  }
  return { directoryIdentity, unitId, entry, href: textbookCoursePath(contentKey, entry) };
}

export function validateDirectoryLaunch(launch, directory, contentKey, directoryAccessPolicyVersion = 1) {
  const { directoryIdentity: { editionId, revisionId }, unitId, entry } = directory;
  const entryMatches = directoryAccessPolicyVersion === publishedDirectoryPolicyVersion
    ? launch?.entry === entry : entry === undefined || launch?.entry === entry;
  assert.ok(launch?.ok === true && launch.editionId === editionId && launch.revisionId === revisionId
    && launch.unitId === unitId && launch.contentKey === contentKey
    && entryMatches, 'Student launch does not match the verified directory lesson');
}

/** Read the private binding produced when staging this direct preview alias. */
export async function readPreviewBinding(path, stage) {
  let binding;
  try {
    const info = await stat(path);
    if (!info.isFile() || (info.mode & 0o077)) throw new Error();
    binding = JSON.parse(await readFile(path, 'utf8'));
  } catch {
    throw new Error('Could not read a private preview binding');
  }
  assert.ok(binding?.schemaVersion === previewBindingSchema && binding.classroomId === stage
    && [binding.bodyFileSha256, binding.bodySha256].every(hash => typeof hash === 'string' && sha256Hex.test(hash))
    && binding.projection?.stage?.id === stage && Array.isArray(binding.projection.scenes),
  'Invalid preview binding');
  return binding;
}

function previewRuntimeOrigin(origin) {
  assert.ok(origin === runtime || (typeof origin === 'string'
    && /^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/.test(origin) && URL.canParse(origin)
    && new URL(origin).origin === origin), 'Invalid private preview runtime origin');
  return origin;
}

/** Arm before navigating the direct preview page. The proof identifies its loaded version. */
export async function observePreviewClassroom(page, binding, { runtimeOrigin = runtime } = {}) {
  const origin = previewRuntimeOrigin(runtimeOrigin);
  const response = await page.waitForResponse(candidate => {
    const url = new URL(candidate.url());
    return candidate.request().method() === 'GET' && url.origin === origin && url.pathname === '/api/classroom'
      && !url.username && !url.password && !url.hash
      && url.searchParams.size === 1 && url.searchParams.get('id') === binding.classroomId
      && candidate.frame() === page.mainFrame();
  }, { timeout: 30000 }).catch(() => assert.fail('Verified preview classroom response missing'));
  assert.ok(response.status() === 200, 'Verified preview classroom request failed');
  const detail = await response.json().catch(() => assert.fail('Invalid verified preview response'));
  const classroom = detail?.classroom;
  assert.ok(detail?.success === true && classroom?.id === binding.classroomId,
    'Invalid verified preview response');
  // The direct runtime adds an outer id and creation time, but returns the
  // same stage and scenes that the player hydrates. Compare every nested field.
  const projection = { stage: classroom.stage, scenes: classroom.scenes };
  assert.ok(isDeepStrictEqual(projection, binding.projection), 'Verified preview classroom content mismatch');
  const canonical = JSON.stringify(projection, (_key, value) => value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]])) : value);
  return { schemaVersion: origin === runtime ? verifiedPreviewSchema : verifiedLoopbackPreviewSchema,
    ...(origin === runtime ? {} : { runtimeOrigin: origin }), classroomId: classroom.id,
    bodyFileSha256: binding.bodyFileSha256, bodySha256: binding.bodySha256,
    runtimeProjectionSha256: createHash('sha256').update(canonical).digest('hex') };
}

export async function installPrivatePreviewProgress(context, { runtimeOrigin = runtime } = {}) {
  const origin = previewRuntimeOrigin(runtimeOrigin);
  // Unpublished rooms have no student session. Supply fresh progress only
  // to the local browser preview, without writing any learning events.
  let lastSequence = 0;
  await context.route(origin + '/mira/runtime-events', async route => {
    if (route.request().method() === 'GET') {
      return route.fulfill({ json: { ok: true,
        schemaVersion: 'mira.openmaic.student-runtime-event-receipt.v1', runtimeSessionId: 'private-courseware-preview',
        lastSequence, nextSequence: lastSequence + 1, completed: false, completionReady: false,
        answeredQuestionIds: [] } });
    }
    const event = route.request().postDataJSON();
    lastSequence = event.sequence;
    return route.fulfill({ json: { ok: true, sequence: lastSequence,
      receiptSha256: createHash('sha256').update(JSON.stringify(event)).digest('hex') } });
  });
}

async function readStudentFixture() {
  assert.equal((await stat(fixture)).mode & 0o077, 0, 'Fixture must be private');
  return JSON.parse(await readFile(fixture, 'utf8'));
}

export async function observePlayback({ contentKey, classroomId, previewStage, directoryQuery, nodeId, previewBindingPath,
  directoryAccessPolicyVersion = 1, publishedAudioBindingPath }, { launchBrowser = options => chromium.launch(options), readFixture = readStudentFixture } = {}) {
  assert.ok(previewStage ? /^[\w-]+$/.test(previewStage)
    : /^[a-f0-9]{64}$/.test(contentKey) && classroomId === 'tbpub_' + contentKey.slice(0, 24),
  'Invalid classroom identity');
  assert.ok(nodeId === undefined || (!previewStage && directoryQuery), 'A lesson node requires a directory query');
  assert.ok([1, publishedDirectoryPolicyVersion].includes(directoryAccessPolicyVersion), 'Invalid directory access policy version');
  const publishedDirectory = directoryAccessPolicyVersion === publishedDirectoryPolicyVersion;
  assert.ok(!publishedDirectory || (!previewStage && directoryQuery && nodeId),
    'Published directory policy requires a real textbook lesson and directory');
  assert.ok(previewBindingPath === undefined || (previewStage && !/^(?:tbpub_|tbprev_|omclass_)/.test(previewStage)),
    'A preview binding requires a direct preview');
  const previewBinding = previewBindingPath === undefined ? null : await readPreviewBinding(previewBindingPath, previewStage);
  assert.ok(!publishedAudioBindingPath || !previewStage, 'Published audio requires a released classroom');
  const publishedBinding = publishedAudioBindingPath ? JSON.parse(await readFile(publishedAudioBindingPath, 'utf8')) : null;
  const originalActions = publishedBinding && validatePublishedAudioBinding(publishedBinding, contentKey, classroomId);
  const storageState = previewStage ? undefined : await readFixture();
  const browser = await launchBrowser({ channel: 'chrome' });
  let phase = 'opening classroom';
  try {
    const context = await browser.newContext({ storageState,
      viewport: originalActions ? { width: 640, height: 360 } : { width: 1280, height: 800 } });
    if (previewStage) await installPrivatePreviewProgress(context);
    if (originalActions) {
      const { installTeachingCapture } = await import('./prepublish_gateway_preview.mjs');
      await context.addInitScript(installTeachingCapture, { publishedClassroomId: classroomId });
    } else await context.addInitScript(() => {
      window.__miraRecordedPlayback = [];
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function (...args) {
        const audio = this;
        const playback = play.apply(audio, args);
        playback.then(() => {
          window.__miraRecordedPlayback.push({ duration: audio.duration, scheme: audio.currentSrc.split(':')[0] });
        }, () => {});
        return playback;
      };
    });
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', error => pageErrors.push(error.message.includes('Minified React error #418')
      ? 'React hydration #418' : error.name));
    const coursePath = textbookCoursePath(contentKey);
    const entry = previewStage ? runtime + '/classroom/' + previewStage + '?mira=1&textbook=1'
      : student + (directoryQuery ? '/learning/textbooks?' + directoryQuery : coursePath);
    const room = previewStage || classroomId;
    const resources = new Map(), mediaPaths = new Set(publishedBinding?.actions.map(action => action.path));
    const networkCounts = {};
    const count = key => { networkCounts[key] = (networkCounts[key] ?? 0) + 1; };
    if (originalActions) page.on('response', response => {
      const url = new URL(response.url());
      if (response.request().method() !== 'GET') return;
      if (!mediaPaths.has(url.pathname)) {
        if (url.pathname.startsWith('/mira/runtime-audio/')) count('runtimeAudio');
        else if (url.pathname.startsWith('/api/classroom-media/' + room + '/')
          && /\.(?:wav|mp3|ogg|m4a)$/i.test(url.pathname)) count('unregisteredClassroomAudio');
        return;
      }
      if (!['http://localhost:3100', 'http://localhost:3101'].includes(url.origin)) {
        count('registeredWrongOrigin');
        return;
      }
      if (response.status() !== 200) {
        count('registeredOtherStatus');
        return;
      }
      count('registered200');
      response.body().then(raw => resources.set(url.pathname, raw), () => count('registeredBodyReadFailed'));
    });
    const audioResponse = originalActions ? null : page.waitForResponse(response =>
      pathOf(response.url()).startsWith('/api/classroom-media/' + room + '/')
      && /\.(wav|mp3|ogg|m4a)$/.test(pathOf(response.url())) && response.status() === 200, { timeout: 60000 });
    // A failed route may leave the independent audio wait pending until the browser closes.
    audioResponse?.catch(() => {});
    const launchResponse = previewStage ? null : page.waitForResponse(response =>
      response.request().method() === 'POST'
      && (nodeId === undefined || new URL(response.url()).origin === student)
      && pathOf(response.url()) === '/api' + coursePath + '/launch', { timeout: 45000 });
    launchResponse?.catch(() => {});
    const directoryResponse = nodeId === undefined ? null : observeDirectoryCourse(page, directoryQuery, nodeId, contentKey,
      directoryAccessPolicyVersion);
    directoryResponse?.catch(() => {});
    const classroomResponse = previewBinding ? observePreviewClassroom(page, previewBinding) : null;
    classroomResponse?.catch(() => {});
    assert.equal((await page.goto(entry, { waitUntil: 'domcontentloaded', timeout: 30000 }))?.status(), 200);
    if (classroomResponse) phase = 'verifying the preview classroom';
    const verifiedPreview = classroomResponse ? await classroomResponse : null;
    let classroom = page;
    let directory;
    let directoryHref;
    let launchBinding;
    let classroomPath;
    if (launchResponse) {
      if (directoryQuery) {
        if (directoryResponse) {
          phase = 'verifying the textbook directory response';
          directory = await directoryResponse;
          if (!publishedDirectory) assert.equal(directory.directoryIdentity.selected, true, 'This textbook is not selected for the student');
        }
        phase = 'opening lesson from the directory';
        // The picture view only renders one screen of cards. The full
        // directory exposes every lesson link in the selected unit.
        const fullDirectory = page.getByRole('button', { name: '完整目录', exact: true });
        if (await fullDirectory.count() || await fullDirectory.waitFor({ state: 'visible', timeout: 12000 }).then(() => true, () => false)) {
          await fullDirectory.click({ timeout: 5000 });
        }
        const courseLink = directory
          ? page.getByRole('region', { name: '完整目录', exact: true }).locator(`a[href="${directory.href}"]`).first()
          : page.locator(`a[href="${coursePath}"], a[href^="${coursePath}?"]`).first();
        if (publishedDirectory) {
          directoryHref = await courseLink.getAttribute('href', { timeout: 30000 });
          assert.equal(directoryHref, directory.href, 'Published textbook link does not match the verified directory lesson');
        }
        await courseLink.click({ timeout: 30000 });
      }
      phase = 'student launch';
      const launch = await launchResponse;
      assert.equal(launch.status(), 200, 'Student launch failed');
      if (directory) {
        const payload = await launch.json();
        validateDirectoryLaunch(payload, directory, contentKey, directoryAccessPolicyVersion);
        if (publishedDirectory) {
          const { editionId, revisionId, unitId, contentKey, entry } = payload;
          launchBinding = { editionId, revisionId, unitId, contentKey, ...(entry === undefined ? {} : { entry }),
            path: pathOf(launch.url()), method: launch.request().method(), httpStatus: launch.status() };
        }
      }
      phase = 'classroom frame';
      const iframe = page.locator(`iframe.textbook-classroom-frame[src*="/classroom/${room}"]`);
      await iframe.waitFor({ state: 'attached', timeout: 30000 });
      if (publishedDirectory) {
        classroomPath = new URL(await iframe.getAttribute('src'), student).pathname;
        assert.equal(classroomPath, '/classroom/' + room,
          'Published textbook classroom frame does not match the launch');
      }
      classroom = iframe.contentFrame();
    }
    phase = 'starting narration';
    const start = classroom.getByRole('button', { name: '开始上课', exact: true });
    await start.click({ timeout: 30000 });
    phase = 'loading audio bytes';
    let exactAudio, audioPath, sha256, byteSize;
    if (originalActions) {
      phase = 'validating actual original recording';
      const body = classroom.locator('body');
      const until = Date.now() + 60000;
      let trace;
      while (Date.now() < until && !exactAudio) {
        trace = await body.evaluate(el => el.ownerDocument.defaultView.__miraPublishedLectureTrace ?? null);
        exactAudio = bindPublishedOriginalAudio(trace, originalActions, resources);
        if (!exactAudio) await new Promise(resolve => setTimeout(resolve, 100));
      }
      if (!exactAudio) {
        const error = new assert.AssertionError({
          message: 'No exact original recording played naturally to its end in the active scene',
        });
        error.publishedAudioDiagnostic = publishedAudioFailureDiagnostic(trace, originalActions, resources, networkCounts);
        throw error;
      }
      ({ audioPath, audioSha256: sha256, audioBytes: byteSize } = exactAudio);
    } else {
      const response = await audioResponse;
      audioPath = pathOf(response.url());
      const raw = await response.body();
      sha256 = createHash('sha256').update(raw).digest('hex');
      byteSize = raw.length;
      assert.ok(audioPath.includes(sha256) && raw.length > 0, 'Student audio hash did not match');
      const body = classroom.locator('body');
      phase = 'playing recorded audio';
      await body.evaluate(el => new Promise((resolve, reject) => {
        const deadline = Date.now() + 20000;
        function check() {
          if (el.ownerDocument.defaultView.__miraRecordedPlayback.some(item =>
            Number.isFinite(item.duration) && item.duration > 0)) return resolve();
          if (Date.now() >= deadline) return reject(new Error('Recorded audio did not play'));
          setTimeout(check, 100);
        }
        check();
      }));
    }
    assert.ok(pageErrors.every(error => error === 'React hydration #418'), 'Classroom browser error: ' + pageErrors.join(', '));
    return { ok: true, classroomId: room, mode: previewStage ? 'student-chrome-preview' : 'student-launch',
      openedFromDirectory: Boolean(directoryQuery), recordedAudioPlayed: true,
      ...(directory ? { directoryIdentity: directory.directoryIdentity } : {}),
      ...(publishedDirectory ? { directoryAccessPolicyVersion, directoryHref, launchBinding, classroomPath } : {}),
      ...(verifiedPreview ? { verifiedPreview } : {}),
      ...(exactAudio ? { publishedOriginalAudio: { ...exactAudio, releaseSha256: publishedBinding.releaseSha256 } } : {}),
      audioPath, audioSha256: sha256, audioBytes: byteSize, pageErrors };
  } catch (error) {
    const failure = new Error(`${phase}: ${error instanceof assert.AssertionError ? error.message : error.name}`);
    if (error.publishedAudioDiagnostic) failure.publishedAudioDiagnostic = error.publishedAudioDiagnostic;
    throw failure;
  } finally {
    await browser.close();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const cli = process.argv.slice(2);
  const audioFlag = cli.indexOf('--published-audio-binding');
  const publishedAudioBindingPath = audioFlag >= 0 ? cli[audioFlag + 1] : undefined;
  const [key, id, directoryQuery, nodeId, policyFlag, policyVersion] = audioFlag >= 0 ? cli.slice(0, audioFlag) : cli;
  try {
    if (audioFlag >= 0) assert.ok(publishedAudioBindingPath && audioFlag === cli.length - 2 && key !== '--preview',
      'Invalid original audio binding option');
    if (key === '--preview' && directoryQuery !== undefined) {
      assert.ok(directoryQuery === '--binding' && nodeId && process.argv.length === 6,
        'Use --preview <stage> [--binding <private binding file>]');
    }
    if (policyFlag !== undefined) {
      assert.ok(key !== '--preview' && policyFlag === '--directory-access-policy-version'
        && ['1', '2'].includes(policyVersion) && (audioFlag >= 0 ? audioFlag : cli.length) === 6,
        'Invalid directory access policy option');
    }
    console.log(JSON.stringify(await observePlayback(key === '--preview'
      ? { previewStage: id, previewBindingPath: nodeId } : { contentKey: key, classroomId: id, directoryQuery, nodeId,
        directoryAccessPolicyVersion: policyVersion === undefined ? 1 : Number(policyVersion), publishedAudioBindingPath })));
  } catch (error) {
    // Playwright diagnostics can contain authenticated URLs. Keep the receipt private
    // and report only a simple classification for browser transport exceptions.
    if (error.publishedAudioDiagnostic)
      console.log(JSON.stringify({ ok: false, error: error.message, publishedAudioDiagnostic: error.publishedAudioDiagnostic }));
    else console.error('Student playback failed: ' + error.message);
    process.exitCode = 1;
  }
}
