// Private picture-quiz rehearsal. No imports from a CLI or from the game/demo runner.
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { Server } from 'node:http';
import { realpath, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { measureStudentTarget, measureVisibleElement, studentMinimumHeaderHeight,
  studentMinimumViewport } from './student_viewport_measurement.mjs';
import { projectBrowserInput, readParentProjection } from './projected_browser_input.mjs';

const fixtures = new WeakMap();
const internal = '/internal/learning/textbooks/runtime/';
const digest = value => createHash('sha256').update(value).digest('hex');
const fail = message => { throw new Error(message); };
const loopback = value => {
  const url = new URL(value);
  assert.equal(url.protocol, 'http:', 'private_fixture_requires_loopback');
  assert.equal(url.hostname, '127.0.0.1', 'private_fixture_requires_loopback');
  return url.origin;
};
async function readJson(url, headers) {
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(10000) });
  assert.equal(response.status, 200, 'private_fixture_read_failed');
  return response.json();
}

/** Prove the existing preview factory's actual HTTP handler uses this Map.
 * The nonce uses GETs only, is removed in finally, and never reaches a database.
 * The front GET is deliberately made BEFORE installing our interceptor.
 */
export async function bindPrivateQuizFixture({ page, native, backend, backendOrigin,
  gatewayOrigin, runtimeToken, release }) {
  assert.ok(backend?.server instanceof Server && backend.server.listening
    && Object.getPrototypeOf(backend.graded) === Map.prototype, 'private_fixture_binding_missing');
  backend = Object.freeze({ server: backend.server, graded: backend.graded });
  release = structuredClone(release);
  const address = backend.server.address();
  backendOrigin = loopback(backendOrigin); gatewayOrigin = loopback(gatewayOrigin);
  assert.equal(backendOrigin, `http://127.0.0.1:${address.port}`, 'private_fixture_server_mismatch');
  assert.equal(address.address, '127.0.0.1', 'private_fixture_server_mismatch');
  assert.ok(typeof runtimeToken === 'string' && runtimeToken, 'private_fixture_token_missing');
  assert.match(release?.classroomId ?? '', /^tbpub_[a-f0-9]{24}$/);
  assert.match(release?.sha256 ?? '', /^[a-f0-9]{64}$/);
  const context = page.context();
  assert.ok(context.pages().length === 1 && context.pages()[0] === page
    && native.page() === page && native.parentFrame() === page.mainFrame(), 'private_fixture_page_mismatch');
  assert.equal(context.serviceWorkers().length, 0, 'private_fixture_service_worker');
  const frameUrl = new URL(native.url());
  assert.ok(frameUrl.origin === gatewayOrigin && frameUrl.pathname === `/classroom/${release.classroomId}`
    && frameUrl.searchParams.get('mira') === '1' && frameUrl.searchParams.get('textbook') === '1',
  'private_fixture_classroom_mismatch');
  const shellOrigin = loopback(page.url());
  const headers = { 'x-mira-textbook-token': runtimeToken };
  const events = await readJson(backendOrigin + internal + 'events', headers);
  assert.ok(events.runtimeSessionId === 'prepublish-preview'
    && events.learningSessionId === 'prepublish-preview-learning'
    && events.classroomId === release.classroomId && events.releaseId === release.sha256,
  'private_fixture_session_mismatch');
  const marker = 'quiz-fixture-proof-' + randomUUID();
  const probe = { questionId: marker, response: marker, correct: false, correctAnswer: marker, explanation: marker };
  try {
    backend.graded.set(marker, probe);
    const direct = await readJson(backendOrigin + internal + 'quiz', headers);
    const frontResponse = await context.request.get(gatewayOrigin + '/mira/textbook-quiz', { timeout: 10000 });
    assert.equal(frontResponse.status(), 200, 'private_fixture_front_mismatch');
    const front = await frontResponse.json();
    for (const value of [direct, front]) assert.ok(value.ok === true
      && value.partial?.results?.some(result => result.questionId === marker && result.response === marker),
    'private_fixture_grader_not_bound');
  } finally { backend.graded.delete(marker); }

  const questions = release.classroom.scenes.flatMap(scene => scene.content?.questions ?? []);
  const byId = new Map(questions.map(question => [question.id, question]));
  const counts = { forwardedQuizPosts: 0, forwardedEventPosts: 0, blocked: [] };
  const allowed = new Set([shellOrigin, gatewayOrigin]);
  // Route writes directly into the proven, owned memory handler. Even a later
  // page navigation cannot turn an allowed POST into a real student write.
  const guard = async route => {
    const request = route.request(), url = new URL(request.url()), method = request.method();
    if (allowed.has(url.origin) && ['GET', 'HEAD'].includes(method)) return route.continue();
    if (url.origin === gatewayOrigin && method === 'POST'
        && ['/mira/textbook-quiz', '/mira/runtime-events'].includes(url.pathname)) {
      try {
        assert.ok(backend.server.listening && backend.server.address()?.address === '127.0.0.1'
          && backendOrigin === `http://127.0.0.1:${backend.server.address()?.port}`);
        if (url.pathname.endsWith('quiz')) {
          const data = request.postDataJSON();
          assert.ok(data && Object.keys(data).length === 1 && data.answers
            && typeof data.answers === 'object' && !Array.isArray(data.answers));
          assert.ok(Object.entries(data.answers).length > 0 && Object.entries(data.answers).every(([id, value]) =>
            byId.get(id)?.options.some(option => option.value === value)));
        }
        const part = url.pathname.endsWith('quiz') ? 'quiz' : 'events';
        const response = await fetch(backendOrigin + internal + part, {
          method: 'POST', headers: { ...headers, 'content-type': 'application/json' },
          body: request.postData(), signal: AbortSignal.timeout(10000),
        });
        if (part === 'quiz') counts.forwardedQuizPosts++; else counts.forwardedEventPosts++;
        return route.fulfill({ status: response.status, contentType: 'application/json',
          body: Buffer.from(await response.arrayBuffer()) });
      } catch { /* Preserve the attempted mutation below. */ }
    }
    counts.blocked.push({ method, origin: url.origin, path: url.pathname });
    return route.abort('blockedbyclient');
  };
  await page.route('**/*', guard);
  const handle = Object.freeze({ mode: 'verified-private-memory-quiz' });
  fixtures.set(handle, { page, native, backend, gatewayOrigin, frameUrl: native.url(), release, counts });
  context.once('close', () => fixtures.delete(handle));
  return handle;
}

/** Read-only browser instrumentation; install before navigating to the quiz. */
export function installQuizMediaCapture() {
  if (window.__miraPrivateQuizMedia) return;
  const state = window.__miraPrivateQuizMedia = { requests: [] };
  const original = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function (...args) {
    let source;
    try { source = new URL(this.currentSrc || this.src); } catch { return original.apply(this, args); }
    if (!(this instanceof HTMLAudioElement) || source.origin !== location.origin
        || !source.pathname.startsWith('/api/classroom-media/')) return original.apply(this, args);
    const player = this;
    const entry = { source: source.pathname, questionId: document.querySelector('fieldset[data-fixed-question]')
      ?.getAttribute('data-fixed-question') ?? null, requestedMs: performance.now(), initialTime: player.currentTime,
    timeOriginMs: performance.timeOrigin, interrupted: false, events: [] };
    state.requests.push(entry);
    const listeners = [];
    for (const type of ['seeking', 'seeked', 'playing', 'timeupdate', 'ended', 'error', 'pause', 'ratechange', 'volumechange']) {
      const listener = event => {
        entry.events.push({ type, ms: performance.now(), time: player.currentTime, duration: player.duration,
          rate: player.playbackRate, muted: player.muted || player.volume === 0, trusted: event.isTrusted });
        if (event.isTrusted && ['seeking', 'pause'].includes(type)
            && !entry.events.some(item => item.type === 'ended' && item.trusted)) entry.interrupted = true;
      };
      player.addEventListener(type, listener); listeners.push([type, listener]);
    }
    player.addEventListener('ended', () => setTimeout(() => {
      listeners.forEach(([type, listener]) => player.removeEventListener(type, listener));
    }, 0), { once: true });
    return original.apply(this, args);
  };
}

/** Classify events, never clear or rewrite raw interrupted/seeking records. */
export function summarizeQuizAudioTrace(trace, expectedSource) {
  const events = trace?.events ?? [], trusted = events.filter(event => event.trusted);
  const playingIndex = trusted.findIndex(event => event.type === 'playing');
  const playing = trusted[playingIndex];
  const ended = trusted.find(event => event.type === 'ended');
  const seeks = trusted.filter(event => ['seeking', 'seeked'].includes(event.type));
  let initialSeeking = null, initialSeeked = false;
  const startupSeeks = [], unexpectedSeeks = [];
  for (const event of seeks) {
    const beforePlaying = trusted.indexOf(event) < playingIndex;
    const initial = playing && event.time <= .05 && event.ms <= playing.ms + 75;
    if (initial && beforePlaying && event.type === 'seeking' && initialSeeking === null && !initialSeeked) {
      initialSeeking = event; startupSeeks.push(event);
    } else if (initial && event.type === 'seeked' && initialSeeking && !initialSeeked) {
      initialSeeked = true; startupSeeks.push(event);
    } else unexpectedSeeks.push(event);
  }
  const prematurePauses = trusted.filter(event => event.type === 'pause' && playing
    && event.ms >= playing.ms && (!ended || event.ms < ended.ms)
    && event.time < event.duration - .02);
  const passed = trace?.source === expectedSource && trace.initialTime <= .05 && playing && ended
    && Number.isFinite(ended.duration) && ended.duration > 0 && ended.ms > playing.ms
    && ended.time >= ended.duration - .02 && ended.ms - playing.ms >= ended.duration * 1000 - 75
    && trusted.every(event => event.rate === 1 && !event.muted && event.type !== 'error')
    && unexpectedSeeks.length === 0 && prematurePauses.length === 0 && (!initialSeeking || initialSeeked);
  return { passed: !!passed, source: expectedSource, playing, ended, startupSeeks, unexpectedSeeks,
    prematurePauses, rawInterrupted: trace?.interrupted, raw: trace };
}

async function twoFrames(frame) {
  await frame.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
}
async function nativeLayer(page, native) {
  assert.deepEqual(await page.evaluate(() => [innerWidth, innerHeight]), studentMinimumViewport);
  const view = await native.evaluate(() => [innerWidth, innerHeight]);
  assert.deepEqual(view, [640, studentMinimumViewport[1] - studentMinimumHeaderHeight]);
  const owner = page.locator('iframe.textbook-classroom-frame');
  assert.equal(await owner.count(), 1, 'private_quiz_native_not_unique');
  const element = await owner.elementHandle();
  try { assert.equal(await element.contentFrame(), native); } finally { await element.dispose(); }
  const projection = await owner.evaluate(readParentProjection,
    { viewport: { width: view[0], height: view[1] }, measureOnly: true });
  assert.ok(projection, 'private_quiz_native_projection');
  const box = await owner.boundingBox(), content = projection.contentBox;
  for (const [key, value] of Object.entries({ left: 0, top: studentMinimumHeaderHeight, width: 640, height: 300 })) {
    assert.ok(Math.abs(content[key] - value) <= .5, 'private_quiz_native_projection');
  }
  const region = [(content.left - box.x) / box.width, (content.top - box.y) / box.height,
    content.width / box.width, content.height / box.height];
  const measured = await measureVisibleElement(owner, [], region);
  return { childViewport: view, contentBox: content, visibleContentBox: measured.visible, classroomIframe: true };
}

async function measurePictureQuizImage(locator, frames, scroll) {
  await locator.evaluate(node => node.decode());
  if (scroll) await scroll(locator);
  const geometry = await measureVisibleElement(locator, frames);
  assert.ok(geometry.visible.width >= geometry.bounds.width - .5
    && geometry.visible.height >= geometry.bounds.height - .5, 'quiz_image_clipped');
  const info = await locator.evaluate(node => {
    const box = node.getBoundingClientRect(), style = getComputedStyle(node);
    return { alt: node.alt, natural: [node.naturalWidth, node.naturalHeight], box: [box.width, box.height], fit: style.objectFit };
  });
  const [nw, nh] = info.natural, [cw, ch] = info.box;
  assert.ok(nw > 0 && nh > 0);
  if (!['contain', 'scale-down'].includes(info.fit)) assert.ok(Math.abs(cw / ch - nw / nh) < .02, 'quiz_image_distorted_or_cropped');
  const scale = Math.min(cw / nw, ch / nh, info.fit === 'scale-down' ? 1 : Infinity);
  return { ...info, paintedPixels: [nw * scale, nh * scale], geometry };
}

export function proveSilentQuizImage(visual, image, source, rows, origin) {
  assert.ok(visual?.kind === 'image' && visual.src.startsWith('/api/classroom-media/') && image.alt === visual.alt,
    'silent_quiz_authored_image_changed');
  assert.equal(image.currentSrc, new URL(visual.src, origin).href, 'silent_quiz_dom_image_source_changed');
  const assets = rows.filter(media => media.path === visual.src);
  assert.equal(assets.length, 1, 'silent_quiz_asset_not_pinned');
  const asset = assets[0];
  assert.ok(asset.mimeType.startsWith('image/') && source?.status === 200
    && source.href === image.currentSrc && source.sha256 === asset.sha256 && source.byteSize === asset.byteSize,
  'silent_quiz_actual_image_bytes_changed');
  return { path: visual.src, sha256: source.sha256, byteSize: source.byteSize };
}

/** Inspect the original first question in-place. Never select a radio, replay
 * a recording, or submit to the private grade endpoint. */
export async function observeSilentPictureQuiz({ page, native, scene, item, release, origin, mediaReads, picture }) {
  const question = scene.content.questions[0];
  assert.ok(scene.type === 'quiz' && item.questionId === question.id, 'silent_quiz_question_not_first');
  const region = native.getByRole('region', { name: '课堂练习', exact: true });
  await region.waitFor({ state: 'visible', timeout: 20000 });
  const field = region.locator(`fieldset[data-fixed-question=${JSON.stringify(question.id)}]`);
  await field.waitFor({ state: 'visible', timeout: 20000 });
  const frames = [await nativeLayer(page, native)];
  async function captureState() {
    assert.equal(await region.locator('[aria-label="题目进度"]').textContent(), `1 / ${scene.content.questions.length}`);
    assert.equal(await region.locator('fieldset[data-fixed-question]').count(), 1, 'silent_quiz_question_not_unique');
    const choices = field.getByRole('radio');
    assert.equal(await choices.count(), question.options.length, 'silent_quiz_choice_count_changed');
    const observe = async (locator, visual) => {
      assert.equal(await locator.count(), 1, 'quiz_image_not_unique');
      const info = await measurePictureQuizImage(locator, frames);
      const currentSrc = await locator.evaluate(node => node.currentSrc);
      const ref = proveSilentQuizImage(visual, { alt: info.alt, currentSrc }, await mediaReads.get(visual.src),
        release.media, origin);
      return { ...info, source: ref };
    };
    const options = [];
    for (const [index, option] of question.options.entries()) {
      const choice = choices.nth(index);
      assert.equal(await choice.getAttribute('aria-label'), option.label, 'silent_quiz_choice_order_changed');
      assert.equal(await choice.getAttribute('aria-checked'), 'false', 'silent_quiz_answer_was_selected');
      const geometry = await measureStudentTarget(page, native, choice, frames);
      assert.ok(geometry.visible.width >= 44 && geometry.visible.height >= 44 && geometry.samplePointsHit,
        'quiz_target_hit_or_clip');
      options.push({ value: option.value, geometry,
        image: await observe(choice.locator('img'), question.optionVisuals[option.value]) });
    }
    const stem = field.locator('[data-quiz-scene-picture]');
    assert.equal(await stem.count(), question.visual ? 1 : 0, 'silent_quiz_stem_changed');
    const reference = question.visual ? await observe(stem.locator('img'), question.visual) : null;
    return { options, reference };
  }
  await twoFrames(native);
  const before = await captureState();
  const screenshot = await picture();
  const after = await captureState();
  assert.deepEqual(after, before, 'silent_quiz_capture_changed');
  return { sceneId: scene.id, type: 'quiz', execution: 'static-native-quiz-render',
    questionId: question.id, authoredContentSha256: item.sourceContentSha256, viewport: studentMinimumViewport,
    frames, screenshot, ...after, selectionMade: false, gradingAttempted: false,
    imageSemantics: 'author inspection required', ok: true };
}

/** All selections are confined to the proven private fixture. The caller supplies
 * the existing openScene navigation callback; there is no reverse CLI import.
 * Automatic current-question narration is observed by its real media events.
 * replay=true requests one normal UI replay only after that natural end.
 */
export async function observePrivatePictureQuiz({ binding, scene, questions, workspace, navigate,
  responses = {}, replay = false, timeoutMs = 30000 }) {
  const fixture = fixtures.get(binding);
  assert.ok(fixture, 'private_fixture_binding_missing'); // Before any browser input.
  const { page, native, backend, release, counts } = fixture;
  const postsBefore = counts.forwardedQuizPosts;
  assert.equal(native.url(), fixture.frameUrl, 'private_fixture_classroom_changed');
  assert.equal(native.parentFrame(), page.mainFrame(), 'private_fixture_page_mismatch');
  assert.ok(scene?.type === 'quiz' && Array.isArray(questions) && questions.length > 0);
  const saved = release.classroom.scenes.find(item => item.id === scene.id);
  assert.deepEqual(questions, saved?.content?.questions, 'private_quiz_questions_not_bound');
  assert.deepEqual(scene.content.questions.map(q => q.id), questions.map(q => q.id));
  assert.ok(questions.every(question => !backend.graded.has(question.id)), 'private_quiz_has_existing_results');
  assert.ok(Object.keys(responses).every(id => questions.some(question => question.id === id)), 'private_quiz_response_id');
  assert.ok(process.env.MIRA_TASK_TMPDIR, 'private_quiz_workspace');
  const directory = await realpath(workspace);
  assert.equal(directory, await realpath(process.env.MIRA_TASK_TMPDIR), 'private_quiz_workspace');
  assert.equal((await stat(directory)).mode & 0o077, 0, 'private_quiz_workspace');
  const report = { sceneId: scene.id, passed: false, privateAcceptance: true, actualStudentAcceptance: false,
    classroomId: release.classroomId, releaseSha256: release.sha256, questionCount: questions.length,
    grading: 'verified in-memory fixture; wrong responses remain recorded', questions: [], feedback: [],
    manualImageSemanticsReviewRequired: true, mutationBoundary: counts };
  const operationId = randomUUID();
  const picture = async (id, phase) => {
    const file = join(directory, `quiz-${operationId}-${digest(scene.id + ':' + id).slice(0, 16)}-${phase}.png`);
    const bytes = await page.screenshot({ path: file, scale: 'css' });
    return { file, sha256: digest(bytes) };
  };
  try {
    await native.evaluate(installQuizMediaCapture);
    report.navigation = await navigate(native, scene);
    assert.equal(native.url(), fixture.frameUrl, 'private_fixture_classroom_changed');
    const region = native.getByRole('region', { name: '课堂练习', exact: true });
    await region.waitFor();
    const frames = [await nativeLayer(page, native)]; report.frames = frames;
    async function scroll(target, full = true) {
      await target.waitFor({ state: 'attached', timeout: timeoutMs });
      let wheels = 0;
      for (; wheels < 24; wheels++) {
        await twoFrames(native);
        const measured = await measureVisibleElement(target, frames);
        if (measured.visible.width >= measured.bounds.width - .5
            && measured.visible.height >= (full ? measured.bounds.height - .5 : Math.min(44, measured.bounds.height))) return wheels;
        const rect = await target.evaluate(node => {
          const box = node.getBoundingClientRect(), root = node.closest('section[aria-label="课堂练习"]').getBoundingClientRect();
          return { top: box.top, bottom: box.bottom, rootTop: Math.max(0, root.top), rootBottom: Math.min(innerHeight, root.bottom) };
        });
        const box = await region.boundingBox();
        await page.mouse.move(box.x + Math.min(28, box.width / 2), Math.max(65, box.y) + Math.min(70, box.height / 2));
        await page.mouse.wheel(0, rect.top < rect.rootTop + 2 ? -Math.min(140, rect.rootTop - rect.top + 20)
          : Math.min(140, rect.bottom - rect.rootBottom + 20));
      }
      fail('private_quiz_scroll_target_unreachable');
    }
    async function target(locator) {
      const wheels = await scroll(locator);
      const geometry = await measureStudentTarget(page, native, locator, frames);
      assert.ok(geometry.visible.width >= 44 && geometry.visible.height >= 44
        && geometry.samplePointsHit, 'quiz_target_hit_or_clip');
      return { ...geometry, wheels };
    }
    async function touch(locator) {
      const geometry = await target(locator), input = await projectBrowserInput(page, native, locator);
      await locator.evaluate(node => {
        window.__miraPrivateQuizTouch = null;
        node.addEventListener('pointerdown', event => {
          window.__miraPrivateQuizTouch = { trusted: event.isTrusted, type: event.pointerType };
        }, { once: true });
      });
      await page.touchscreen.tap(input.point.x, input.point.y);
      const pointer = await native.evaluate(() => window.__miraPrivateQuizTouch);
      assert.ok(pointer?.trusted && pointer.type === 'touch', 'quiz_untrusted_input');
      return { geometry, pointer };
    }
    const image = locator => measurePictureQuizImage(locator, frames, scroll);
    for (const [index, question] of questions.entries()) {
      assert.equal(native.url(), fixture.frameUrl, 'private_fixture_classroom_changed');
      const field = region.locator(`fieldset[data-fixed-question=${JSON.stringify(question.id)}]`);
      await field.waitFor({ state: 'visible' });
      const item = { questionId: question.id, options: [], references: [] }; report.questions.push(item);
      const choices = field.getByRole('radio');
      assert.equal(await choices.count(), question.options.length);
      for (const reference of await field.locator('[data-quiz-scene-picture] img').all()) item.references.push(await image(reference));
      for (const choice of await choices.all()) item.options.push({ target: await target(choice), image: await image(choice.locator('img')) });
      const boxes = await choices.evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().toJSON()));
      for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) assert.ok(
        Math.min(boxes[i].right, boxes[j].right) - Math.max(boxes[i].left, boxes[j].left) <= 1
        || Math.min(boxes[i].bottom, boxes[j].bottom) - Math.max(boxes[i].top, boxes[j].top) <= 1, 'quiz_options_overlap');
      item.picture = await picture(question.id, 'options');
      const publicQuestion = scene.content.questions[index], source = publicQuestion.questionAudioUrl;
      assert.ok(release.media.some(media => media.path === source && media.mimeType.startsWith('audio/')), 'quiz_audio_not_in_release');
      const audio = field.getByRole('button', { name: new RegExp(`^(?:听|暂停)第 ${index + 1} 题$`) });
      item.audioTarget = await target(audio); // Both legal labels identify the same stable control.
      await native.waitForFunction(({ id, source }) => window.__miraPrivateQuizMedia.requests.some(trace =>
        trace.questionId === id && trace.source === source && trace.events.some(event => event.type === 'ended' && event.trusted)),
      { id: question.id, source }, { timeout: timeoutMs });
      if (replay) {
        await native.waitForFunction(({ id, number }) => document.querySelector(`fieldset[data-fixed-question="${CSS.escape(id)}"] button[aria-label="听第 ${number} 题"]`),
          { id: question.id, number: index + 1 }, { timeout: timeoutMs });
        const before = await native.evaluate(({ id, source }) => window.__miraPrivateQuizMedia.requests.filter(trace =>
          trace.questionId === id && trace.source === source && trace.events.some(event => event.type === 'ended' && event.trusted)).length,
        { id: question.id, source });
        item.replayTouch = await touch(audio);
        await native.waitForFunction(({ id, source, before }) => window.__miraPrivateQuizMedia.requests.filter(trace =>
          trace.questionId === id && trace.source === source && trace.events.some(event => event.type === 'ended' && event.trusted)).length > before,
        { id: question.id, source, before }, { timeout: timeoutMs });
      }
      const traces = await native.evaluate(({ id, source }) => window.__miraPrivateQuizMedia.requests.filter(trace =>
        trace.questionId === id && trace.source === source), { id: question.id, source });
      item.audioAttempts = traces.map(trace => summarizeQuizAudioTrace(trace, source));
      item.audio = item.audioAttempts.at(-1);
      assert.ok(item.audio.passed, 'quiz_original_audio_full_duration_or_seek_violation');
      const response = responses[question.id] ?? question.answer[0];
      const selected = question.options.findIndex(option => option.value === response);
      assert.ok(selected >= 0, 'private_quiz_response_value');
      item.response = response; item.selection = await touch(choices.nth(selected));
      const advance = region.getByRole('button', { name: index < questions.length - 1 ? '下一题' : '完成练习', exact: true });
      if (index < questions.length - 1) item.advance = await touch(advance);
      else {
        const savedResponse = page.waitForResponse(response => new URL(response.url()).origin === fixture.gatewayOrigin
          && new URL(response.url()).pathname === '/mira/textbook-quiz' && response.request().method() === 'POST', { timeout: timeoutMs });
        item.advance = await touch(advance); item.submitStatus = (await savedResponse).status(); assert.equal(item.submitStatus, 200);
      }
    }
    for (let index = questions.length - 1; index >= 0; index--) {
      const question = questions[index], recorded = backend.graded.get(question.id), response = responses[question.id] ?? question.answer[0];
      assert.ok(recorded && recorded.response === response && recorded.correct === question.answer.includes(response), 'quiz_grade_not_bound');
      const field = region.locator(`fieldset[data-fixed-question=${JSON.stringify(question.id)}]`);
      await field.waitFor({ state: 'visible' });
      const feedback = field.locator('[data-quiz-selected-feedback]'); await feedback.waitFor();
      assert.equal(await feedback.getAttribute('data-quiz-selected-feedback'), response);
      await scroll(feedback, false);
      const geometry = await measureStudentTarget(page, native, feedback, frames, undefined, { hitLeaf: false });
      assert.ok(geometry.visible.width >= geometry.bounds.width - .5 && geometry.visible.height >= Math.min(44, geometry.bounds.height)
        && geometry.samplePointsHit, 'quiz_feedback_not_reachable');
      const text = await feedback.textContent();
      const expectedText = recorded.feedback?.text ?? recorded.explanation;
      assert.ok(typeof expectedText === 'string' && text.includes(expectedText), 'quiz_feedback_text_mismatch');
      const resultMark = feedback.locator('[data-quiz-result-symbol]');
      assert.equal(await resultMark.getAttribute('data-quiz-result-symbol'), recorded.correct ? 'correct' : 'incorrect',
        'quiz_feedback_mark_mismatch');
      const item = { questionId: question.id, recorded: { ...recorded }, geometry,
        text, picture: await picture(question.id, 'feedback') };
      report.feedback.push(item);
      if (index > 0) item.previous = await touch(region.getByRole('button', { name: '上一题', exact: true }));
    }
    assert.equal(counts.forwardedQuizPosts - postsBefore, 1, 'quiz_must_submit_once_after_all_choices');
    assert.equal(counts.blocked.length, 0, 'private_quiz_unexpected_request');
    report.passed = true;
  } catch (error) {
    report.error = error.message; report.stack = error.stack;
    report.failurePicture = await picture(scene.id, 'failure').catch(() => null);
  }
  report.mutationBoundary = structuredClone(counts);
  report.mediaRequests = await native.evaluate(() => window.__miraPrivateQuizMedia?.requests ?? []).catch(() => []);
  return report;
}
