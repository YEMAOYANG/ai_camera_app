import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, realpath, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { collectAuthoredVisualBounds, demoRecordingPlan, gradePreviewAnswers, installTeachingCapture, isPublicPlayerPath, guidedStudentPlans, checkGuidedControlDeclaration, observeGame, observeQuiz, observeTeaching, openScene, quizPlan,
  saveResultAudioFrames, summarizeDemoRecording, summarizeTeachingPlayback, teachingPlan, validateObservationActivity,
  visualControlOverlaps, fingerprintPlayerDocument, verifyResultCapturePins, isolatePreviewBrowser,
  waitForStaticSlideLayout } from '../prepublish_gateway_preview.mjs';
import { chromium } from '../../../student-web/node_modules/playwright/index.mjs';
import { measureStudentMinimum, measureVisibleElement } from '../student_viewport_measurement.mjs';
import { browserFixtureOptions, launchBrowserFixture } from './browser_test_support.mjs';

const classroomId = 'tbpub_' + 'a'.repeat(24);
const previewModule = new URL('../prepublish_gateway_preview.mjs', import.meta.url);
const cliInput = {
  release: { classroomId, sha256: 'b'.repeat(64), media: [], classroom: { scenes: [] } },
  classroom: { stage: { id: classroomId, fixedTextbook: true }, scenes: [] },
  paths: {}, options: { sceneIds: [], teachingScenes: [], observationScenes: [], runtimePort: 3100 },
};

test('static slide waits for the active scene and three stable frames, without requiring an unclipped target', async () => {
  let samples = 0;
  const settledButClipped = [0, 60, 640, 300, -38, 190, 65, 22];
  const sequence = [
    null, [11, 60, 640, 300, -52, 190, 65, 22], settledButClipped,
    null, settledButClipped, settledButClipped, settledButClipped,
  ];
  await waitForStaticSlideLayout(async () => sequence[samples++]);
  assert.equal(samples, sequence.length);
});

test('static slide rejects an unsettled navigation or a stopped animation clock in bounded time', async () => {
  await assert.rejects(waitForStaticSlideLayout(
    () => new Promise(() => {}), { timeoutMs: 20 }), /critical_visual_slide_layout_not_ready/);
});

test('offline browser allows only its two fixture origins and rejects WebSockets', async () => {
  let requests, sockets, workerPolicy;
  const context = {
    route: async (pattern, handler) => { assert.equal(pattern, '**/*'); requests = handler; },
    routeWebSocket: async (pattern, handler) => { assert.equal(pattern, '**/*'); sockets = handler; },
    addInitScript: async handler => { workerPolicy = handler; },
  };
  const gateway = 'http://127.0.0.1:42001';
  const shell = 'http://127.0.0.1:42002';
  await assert.rejects(isolatePreviewBrowser(context, gateway, 'https://example.invalid'), /loopback/);
  await isolatePreviewBrowser(context, gateway, shell);
  for (const [url, allowed] of [
    [gateway + '/classroom/id', true],
    [shell + '/', true],
    ['http://127.0.0.1:3100/classroom/id', false],
    ['http://127.0.0.1:3116/classroom/id', false],
    ['http://localhost:42001/classroom/id', false],
    ['https://example.invalid/font', false],
  ]) {
    assert.equal(requests({
      request: () => ({ url: () => url }),
      continue: () => true,
      abort: reason => { assert.equal(reason, 'blockedbyclient'); return false; },
    }), allowed, url);
  }
  let closed = false;
  sockets({ close: () => { closed = true; } });
  assert.ok(closed);
  let originalRegistrations = 0;
  const ServiceWorkerContainer = function () {};
  ServiceWorkerContainer.prototype.register = () => { originalRegistrations++; };
  const navigator = { get serviceWorker() { throw new DOMException('Opaque iframe', 'SecurityError'); } };
  assert.doesNotThrow(() => runInNewContext(`(${workerPolicy.toString()})()`, { ServiceWorkerContainer, navigator }));
  await assert.rejects(ServiceWorkerContainer.prototype.register('/worker.js'), /disabled in offline preview/);
  assert.equal(originalRegistrations, 0);
});

test('offline fixture blocks registration without a page error in an opaque game frame', browserFixtureOptions(), async () => {
  const server = createServer((req, res) => {
    res.setHeader('content-type', 'text/html; charset=utf-8');
    if (req.url === '/opaque') {
      res.end('<body><script>ServiceWorkerContainer.prototype.register("/worker.js")'
        + '.catch(error => { document.body.textContent = error.message; });</script></body>');
    } else if (req.url === '/ordinary') {
      res.end('<body>Ordinary preview</body>');
    } else {
      res.end('<iframe sandbox="allow-scripts" src="/opaque"></iframe>');
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  let browser;
  try {
    browser = await launchBrowserFixture(chromium, { channel: 'chrome', headless: true });
    const offline = await browser.newContext();
    await isolatePreviewBrowser(offline, origin, origin);
    const page = await offline.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.name));
    await page.goto(origin);
    const opaque = page.frameLocator('iframe').locator('body');
    assert.equal(await opaque.textContent(), 'Service worker disabled in offline preview');
    assert.equal(await page.evaluate(() => navigator.serviceWorker.register('/worker.js')
      .catch(error => error.message)), 'Service worker disabled in offline preview');
    assert.deepEqual(errors, []);
    const ordinary = await browser.newContext();
    const ordinaryPage = await ordinary.newPage();
    await ordinaryPage.goto(origin + '/ordinary');
    assert.equal(await ordinaryPage.evaluate(() => ServiceWorkerContainer.prototype.register.toString()
      .includes('[native code]')), true);
  } finally {
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
  }
});

test('result capture binds the actual Native document and exact package before and after playback', () => {
  const html = Buffer.from('<script>window.__next_f.push([1,"{\\"b\\":\\"build-930\\"}"])</script>');
  const initial = fingerprintPlayerDocument(html);
  const identity = 'a'.repeat(64);
  assert.equal(initial.buildId, 'build-930');
  assert.equal(initial.htmlSha256, createHash('sha256').update(html).digest('hex'));
  assert.throws(() => fingerprintPlayerDocument(Buffer.from('<html>unidentified</html>')), /no observed build identity/);
  const gateway = fingerprintPlayerDocument(Buffer.concat([html, Buffer.from(' intentional layout injection')]));
  assert.notEqual(gateway.htmlSha256, initial.htmlSha256);
  const pins = { browserNavigationFingerprint: gateway, runtimeFingerprintAfter: gateway,
    nativeFingerprintBefore: initial, nativeFingerprintAfter: initial,
    packageIdentitySha256: identity, packageIdentitySha256After: identity };
  assert.doesNotThrow(() => verifyResultCapturePins(gateway, pins));
  for (const [changed, error] of [
    [{ nativeFingerprintBefore: null }, /Missing original Native HTML fingerprint/],
    [{ nativeFingerprintBefore: { ...initial, buildId: 'other-build' } }, /builds differ/],
    [{ browserNavigationFingerprint: initial }, /different Gateway HTML/],
    [{ runtimeFingerprintAfter: initial }, /Gateway HTML changed/],
    [{ nativeFingerprintAfter: gateway }, /Native HTML changed/],
    [{ packageIdentitySha256: null }, /Missing checked package identity/],
    [{ packageIdentitySha256After: 'b'.repeat(64) }, /package identity changed/],
  ]) assert.throws(() => verifyResultCapturePins(gateway, { ...pins, ...changed }), error);
});

test('floating details use real visible bounds without counting the main canvas or decoration', browserFixtureOptions(), async () => {
  const browser = await launchBrowserFixture(chromium, { channel: 'chrome' });
  try {
    const page = await browser.newPage({ viewport: { width: 623, height: 191 } });
    const pixel = 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"><rect width="2" height="2"/></svg>';
    await page.setContent(`<style>body{margin:0}canvas,img{position:absolute}img{left:30px;top:100px;width:48px;height:48px}</style>
      <div id="cv"><canvas width="623" height="191"></canvas></div>
      <canvas width="623" height="191"></canvas>
      <canvas id="detail" role="img" aria-label="current experiment" style="left:6px;top:30px;width:208px;height:150px"></canvas>
      <img id="safe" alt="current item" src='${pixel}' style="left:160px;top:10px;width:80px;height:50px">
      <img alt="" src='${pixel}'>
      <img alt="hidden" src='${pixel}' style="display:none">
      <img alt="invisible" src='${pixel}' style="visibility:hidden">
      <img alt="zero" src='${pixel}' style="width:0;height:0">
      <img alt="decorative" aria-hidden="true" src='${pixel}'>`);
    const controls = [{ label: 'music', bounds: { x: 30, y: 100, width: 48, height: 48 } },
      { label: 'right', bounds: { x: 489, y: 16, width: 48, height: 48 } }];
    const before = await page.evaluate(collectAuthoredVisualBounds);
    assert.deepEqual(before.map(item => item.id).sort(), ['detail', 'safe']);
    assert.equal(visualControlOverlaps(before, controls).length, 1);
    await page.locator('#detail').evaluate(element => {
      element.style.left = '145.7px'; element.style.width = '144px';
    });
    assert.deepEqual(visualControlOverlaps(await page.evaluate(collectAuthoredVisualBounds), controls), []);
  } finally { await browser.close(); }
});

test('one square CSS pixel of intersection fails, while adjacent rectangles pass', () => {
  const visual = [{ id: 'picture', bounds: { x: 0, y: 0, width: 10, height: 10 } }];
  assert.equal(visualControlOverlaps(visual,
    [{ label: 'button', bounds: { x: 9, y: 9, width: 48, height: 48 } }]).length, 1);
  assert.deepEqual(visualControlOverlaps(visual,
    [{ label: 'button', bounds: { x: 10, y: 0, width: 48, height: 48 } }]), []);
});

test('a standalone 640×360 player cannot claim the nested Student Web minimum profile', browserFixtureOptions(), async () => {
  const browser = await launchBrowserFixture(chromium, { channel: 'chrome' });
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
    await page.setContent('<div data-mira-short-game-chat></div><iframe title="Interactive Scene example" ' +
      'style="width:448px;height:192px;border:0"></iframe>');
    await page.locator('iframe').evaluate(element => {
      element.srcdoc = '<div class="arc-controls" data-mira-student-activity-rails>' +
        '<button style="width:48px;height:48px">Go</button></div><canvas id="gm"></canvas>' +
        '<script>window.K={log:["demo:action:1","auto:0"],errs:[],game:{status:()=>({state:"play"}),' +
        'current:{auto:false,data:{progress:0,total:0},stars:[]}}};</script>';
    });
    const result = await observeGame(page, { id: 'example', order: 1 }, new Map(), true,
      undefined, undefined, true, {}, { studentMinimum: true, outerPage: page });
    assert.equal(result.passed, false);
    assert.equal(result.layoutProfile.error, 'profile_missing_nested');
  } finally {
    await browser.close();
  }
});

test('Student Web minimum measures both iframe content boxes and the projected, clipped canvas', browserFixtureOptions(), async () => {
  const browser = await launchBrowserFixture(chromium, { channel: 'chrome' });
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
    await page.setContent('<style>body{margin:0}header{height:60px}iframe{display:block;width:640px;height:300px;border:0}</style>' +
      '<header></header><iframe class="textbook-classroom-frame"></iframe>');
    const classroom = await (await page.locator('iframe').elementHandle()).contentFrame();
    await classroom.setContent('<style>body{margin:0}#clip{position:absolute;left:26px;top:40px;width:224px;height:100px;overflow:hidden}' +
      'iframe{display:block;width:448px;height:192px;border:0;transform-origin:top left;transform:scale(.5)}</style>' +
      '<div data-mira-short-game-chat style="position:absolute;right:0;width:160px;height:192px"></div>' +
      '<div id="clip"><iframe title="Interactive Scene example"></iframe></div>');
    const game = await (await classroom.locator('iframe').elementHandle()).contentFrame();
    await game.setContent('<div id="cv"><canvas width="1280" height="720" id="gm" ' +
      'style="position:absolute;left:50px;top:40px;width:212px;height:120px;pointer-events:none"></canvas></div>' +
      '<div class="arc-controls" data-mira-student-activity-rails style="position:absolute;inset:0"><button aria-label="Go" ' +
      'style="position:absolute;left:110px;top:10px;width:96px;height:96px">Go</button></div>' +
      '<script>window.K={log:["demo:action:1","auto:0"],errs:[],game:{status:()=>({state:"play"}),' +
      'current:{auto:false,data:{progress:0,total:0},stars:[]}}};</script>');
    const observe = () => observeGame(classroom, { id: 'example', order: 1 }, new Map(), true,
      undefined, undefined, true, {}, { studentMinimum: true, outerPage: page });
    const result = await measureStudentMinimum(page, classroom, game);
    assert.equal(result.passed, true);
    assert.deepEqual(result.outerViewport, [640, 360]);
    assert.deepEqual(result.frames.map(layer => layer.childViewport), [[448, 192], [640, 300]]);
    assert.deepEqual(result.canvas, { bounds: { left: 51, top: 120, width: 106, height: 60 },
      visible: { left: 51, top: 120, width: 106, height: 60 }, backingPixels: [1280, 720] });
    const handoff = await observe();
    assert.equal(handoff.passed, true, JSON.stringify(handoff));
    await game.locator('button').evaluate(button => {
      button.disabled = true;
      setTimeout(() => { button.disabled = false; }, 100);
    });
    assert.equal((await observe()).passed, true, 'measure only after the recorded handoff unlocks the real controls');

    await classroom.locator('#clip').evaluate(element => { element.style.width = '98px'; });
    const clipped = await measureStudentMinimum(page, classroom, game);
    assert.deepEqual(clipped.canvas.visible, { left: 51, top: 120, width: 73, height: 60 });
    const critical = await measureVisibleElement(game.locator('#gm'), clipped.frames, [.5, 0, .5, 1]);
    assert.deepEqual(critical, { bounds: { left: 104, top: 120, width: 53, height: 60 },
      visible: { left: 104, top: 120, width: 20, height: 60 }, backingPixels: [1280, 720] });
    const clippedControl = await observe();
    assert.equal(clippedControl.controls[0].centerHits, true);
    assert.equal(clippedControl.passed, false, 'a clipped target cannot pass on a leaf-only center hit');
    assert.equal(clippedControl.controls[0].width, 43);

    await classroom.locator('#clip').evaluate(element => { element.style.width = '65px'; });
    const tenPixels = await observe();
    assert.equal(tenPixels.controls[0].centerHits, true);
    assert.equal(tenPixels.controls[0].width, 10);
    assert.equal(tenPixels.passed, false, 'a nominal 48px control with only 10px visible must fail');

    await classroom.locator('#clip').evaluate(element => {
      element.style.width = '224px'; element.style.transformOrigin = 'top left'; element.style.transform = 'scale(.5)';
    });
    const scaledAncestor = await observe();
    assert.equal(scaledAncestor.controls[0].width, 24);
    assert.equal(scaledAncestor.passed, false, 'all ancestor scales must contribute to physical touch size');
    await classroom.locator('#clip').evaluate(element => { element.style.transform = 'none'; });

    await classroom.locator('#clip').evaluate(element => { element.style.width = '224px'; });
    await page.evaluate(() => {
      const overlay = document.createElement('div');
      overlay.id = 'outer-overlay';
      overlay.setAttribute('style', 'position:absolute;left:126px;top:128px;width:3px;height:3px;z-index:1');
      document.body.append(overlay);
    });
    const interceptedControl = await observe();
    assert.equal(interceptedControl.controls[0].width, 48);
    assert.equal(interceptedControl.passed, false, 'an outer overlay on an edge sample must fail');
    assert.equal(interceptedControl.controls[0].profileTouch.samplePointsHit, false);

    await page.locator('#outer-overlay').evaluate(element => element.remove());
    assert.equal((await observe()).passed, true);
    await classroom.locator('[data-mira-short-game-chat]').evaluate(element => { element.hidden = true; });
    assert.equal((await measureStudentMinimum(page, classroom, game)).error, 'profile_chat_not_open');
    const hiddenChat = await observe();
    assert.equal(hiddenChat.layoutProfile.error, 'profile_chat_not_open');
    assert.equal(hiddenChat.passed, false);

    const chat = classroom.locator('[data-mira-short-game-chat]');
    for (const style of ['width:1px;height:1px', 'width:160px;height:192px;opacity:0',
      'width:160px;height:192px;left:700px', 'width:160px;height:192px;visibility:hidden']) {
      await chat.evaluate((element, style) => {
        element.hidden = false; element.setAttribute('style', 'position:absolute;right:0;' + style);
      }, style);
      assert.equal((await observe()).layoutProfile.error, 'profile_chat_not_open', style);
    }
    await chat.evaluate(element => {
      element.setAttribute('style', 'position:absolute;right:0;width:160px;height:192px');
      element.after(element.cloneNode());
    });
    assert.equal((await observe()).layoutProfile.error, 'profile_chat_not_open', 'duplicate chat markers');
    await chat.last().evaluate(element => element.remove());
    assert.equal((await observe()).passed, true);

    await page.evaluate(() => {
      const overlay = document.createElement('div'); overlay.id = 'board-overlay';
      overlay.setAttribute('style', 'position:absolute;left:51px;top:120px;width:20px;height:60px;background:black;z-index:1');
      document.body.append(overlay);
    });
    const coveredBoard = await observe();
    assert.equal(coveredBoard.controls[0].profileTouch.samplePointsHit, true);
    assert.equal(coveredBoard.layoutProfile.error, 'profile_board_obscured');
    assert.equal(coveredBoard.passed, false, 'an ancestor overlay covering only the board must fail');
    await page.locator('#board-overlay').evaluate(element => element.remove());

    await page.locator('iframe').evaluate(element => {
      element.style.transformOrigin = 'top left'; element.style.transform = 'scale(2)';
    });
    const scaledNative = await observe();
    assert.equal(scaledNative.layoutProfile.error, 'profile_native_viewport_mismatch');
    assert.equal(scaledNative.passed, false, 'a scaled native frame clipped back to 640×300 is not that profile');
  } finally {
    await browser.close();
  }
});

test('importing with an external CLI argv does not run the preview or change process state', () => {
  const result = spawnSync(process.execPath, ['--input-type=module', '--eval', `
    import assert from 'node:assert/strict';
    import { Server } from 'node:http';
    import { chromium } from ${JSON.stringify(new URL('../../../student-web/node_modules/playwright/index.mjs', import.meta.url).href)};
    process.argv = [process.execPath, ${JSON.stringify(fileURLToPath(previewModule))}, 'unused-package'];
    const attempts = [];
    Server.prototype.listen = function () { attempts.push('server'); throw new Error('Unexpected server'); };
    chromium.launch = async () => { attempts.push('browser'); throw new Error('Unexpected browser'); };
    process.exit = () => { attempts.push('exit'); throw new Error('Unexpected exit'); };
    const capture = await import(${JSON.stringify(previewModule.href)});
    assert.equal(typeof capture.installTeachingCapture, 'function');
    assert.equal(typeof capture.openScene, 'function');
    assert.deepEqual(attempts, []);
    assert.equal(process.exitCode, undefined);
  `], { input: JSON.stringify(cliInput), encoding: 'utf8', timeout: 10000 });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, '');
  assert.equal(result.stderr, '');
});

test('minimum game observation opens the real chat on the prior scene before trusted Next', browserFixtureOptions(), async () => {
  const browser = await launchBrowserFixture(chromium, { channel: 'chrome' });
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 360 }, hasTouch: true });
    await page.setContent('<style>body{margin:0}header{height:60px}iframe{display:block;width:640px;height:300px;border:0}</style>' +
      '<header></header><iframe class="textbook-classroom-frame"></iframe>');
    const classroom = await (await page.locator('iframe').elementHandle()).contentFrame();
    await classroom.setContent('<style>body{margin:0}button{position:relative;z-index:2}' +
      'iframe{position:absolute;left:0;top:40px;width:448px;height:192px;border:0}</style>' +
      '<button aria-label="Toggle chat" onclick="chat.hidden=false;window.chatTrusted=event.isTrusted">Chat</button>' +
      '<button aria-label="Next scene" onclick="window.chatAtNext=!chat.hidden;window.nextTrusted=event.isTrusted;' +
      'document.querySelector(\'main\').dataset.miraRenderedScene=\'example\';' +
      'document.querySelectorAll(\'[data-testid=scene-item]\').forEach((el,i)=>el.dataset.miraSceneActive=String(i===1));' +
      'chat.setAttribute(\'data-mira-short-game-chat\',\'\')">Next</button>' +
      '<aside><div data-testid="scene-item" data-mira-scene-active="true">Prior</div>' +
      '<div data-testid="scene-item">Game</div></aside><main data-mira-rendered-scene="prior">Visible scene</main>' +
      '<div id="chat" data-mira-chrome="chat" hidden style="position:absolute;right:0;top:0;width:160px;height:192px"></div>' +
      '<iframe title="Interactive Scene example"></iframe>');
    const game = await (await classroom.locator('iframe').elementHandle()).contentFrame();
    await game.setContent('<div id="cv"><canvas id="gm" style="position:absolute;left:100px;top:0;width:212px;height:119px"></canvas></div>' +
      '<div class="arc-controls" data-mira-student-activity-rails style="position:absolute;inset:0">' +
      '<button aria-label="Go" style="position:absolute;left:6px;top:50px;width:48px;height:48px">Go</button></div>' +
      '<script>window.K={log:["demo:action:1","auto:0"],errs:[],game:{status:()=>({state:"play"}),' +
      'current:{auto:false,data:{progress:0,total:0},stars:[]}}};</script>');
    const result = await observeGame(classroom, { id: 'example', order: 2, title: 'Game' }, new Map(), true,
      undefined, undefined, false, {}, { studentMinimum: true, outerPage: page });
    assert.equal(result.passed, true, JSON.stringify(result));
    assert.equal(result.navigation, 'next-scene');
    assert.equal(result.chatBeforeNavigation.visible, true);
    assert.equal(result.chatBeforeNavigation.toggled, true);
    assert.deepEqual(await classroom.evaluate(() => [window.chatTrusted, window.chatAtNext, window.nextTrusted]), [true, true, true]);
  } finally { await browser.close(); }
});

test('nested quiz observes its trusted submission through the owning browser page', browserFixtureOptions(), async () => {
  const browser = await launchBrowserFixture(chromium, { channel: 'chrome' });
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 360 }, hasTouch: true });
    const graded = new Map();
    await page.route('**/mira/textbook-quiz', async route => {
      graded.set('q', { correct: route.request().postData() === 'B' });
      await route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, body: '{}' });
    });
    await page.setContent('<iframe style="width:640px;height:300px;border:0"></iframe>');
    const frame = await (await page.locator('iframe').elementHandle()).contentFrame();
    const picture = 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12"><rect width="12" height="12" fill="green"/></svg>';
    await frame.setContent('<button aria-label="Next scene" onclick="document.querySelector(\'main\').dataset.miraRenderedScene=\'quiz\'">Next</button>' +
      '<aside><div data-testid="scene-item" data-mira-scene-active="true">Prior</div><div data-testid="scene-item">Quiz</div></aside>' +
      '<main data-mira-rendered-scene="prior">Visible scene</main><section role="region" aria-label="课堂练习">' +
      '<button onclick="window.__previewAudio.push(\'http://fixture.invalid/question.wav\')">听第 1 题</button>' +
      ['A', 'B'].map(value => `<button role="radio" style="width:56px;height:56px" onclick="window.picked='${value}';window.choiceTrusted=event.isTrusted"><img alt="${value}" src='${picture}'></button>`).join('') +
      '<button onclick="window.submitTrusted=event.isTrusted;fetch(\'http://fixture.invalid/mira/textbook-quiz\',{method:\'POST\',body:window.picked})">完成练习</button></section>' +
      '<script>window.__previewAudio=[];</script>');
    const question = { id: 'q', type: 'single', answer: ['B'], options: [{ value: 'A' }, { value: 'B' }] };
    const scene = { id: 'quiz', order: 2, title: 'Quiz', content: { questions: [{ id: 'q', questionAudioUrl: '/question.wav' }] } };
    const result = await observeQuiz(frame, scene, [question], graded, 1);
    assert.equal(result.passed, true); assert.equal(result.navigation, 'next-scene');
    assert.equal(result.questions[0].pictures, 2); assert.equal(graded.get('q').correct, true);
    assert.deepEqual(await frame.evaluate(() => [window.choiceTrusted, window.submitTrusted]), [true, true]);
  } finally { await browser.close(); }
});

test('direct preview CLI keeps its parameter validation and error exit', () => {
  const result = spawnSync(process.execPath, [fileURLToPath(previewModule), 'unused-package'], {
    input: JSON.stringify({ ...cliInput, release: { ...cliInput.release, classroomId: 'invalid' } }),
    encoding: 'utf8', timeout: 10000,
  });
  assert.ifError(result.error);
  assert.equal(result.status, 2);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /^Gateway rehearsal stopped: The input did not match the regular expression/);
});

test('repeated scene titles select the exact scene and consecutive checks advance with a real next tap', browserFixtureOptions(), async () => {
  const browser = await launchBrowserFixture(chromium, { channel: 'chrome' });
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 360 }, hasTouch: true });
    await page.setContent(`
      <button aria-label="Next scene" onclick="show('quiz-b',2,event)">Next</button>
      <aside>
        <div data-testid="scene-item" data-mira-scene-active="true" onclick="show('start',0,event)"><span data-testid="scene-title">Start</span></div>
        <div data-testid="scene-item" onclick="show('quiz-a',1,event)"><span data-testid="scene-title">Practice</span></div>
        <div data-testid="scene-item" onclick="show('quiz-b',2,event)"><span data-testid="scene-title">Practice</span></div>
      </aside>
      <main data-mira-rendered-scene="start">Start</main>
      <script>
        window.lastTrusted = false;
        function show(id,index,event) {
          window.lastTrusted = event?.isTrusted === true;
          document.querySelectorAll('[data-testid="scene-item"]').forEach((item,i) => {
            if (i === index) item.setAttribute('data-mira-scene-active','true');
            else item.removeAttribute('data-mira-scene-active');
          });
          document.querySelector('main').setAttribute('data-mira-rendered-scene',id);
        }
      </script>`);
    assert.equal(await openScene(page, { id: 'quiz-b', order: 3, title: 'Practice' }), 'sidebar');
    assert.equal(await page.locator('main').getAttribute('data-mira-rendered-scene'), 'quiz-b');
    assert.equal(await page.evaluate(() => window.lastTrusted), true);

    await openScene(page, { id: 'quiz-a', order: 2, title: 'Practice' });
    assert.equal(await openScene(page, { id: 'quiz-b', order: 3, title: 'Practice' }), 'next-scene');
    assert.equal(await page.locator('main').getAttribute('data-mira-rendered-scene'), 'quiz-b');
    assert.equal(await page.evaluate(() => window.lastTrusted), true);
  } finally {
    await browser.close();
  }
});

test('game report distinguishes a trusted adjacent Next from a sidebar entry that needed Play', browserFixtureOptions(), async () => {
  const browser = await launchBrowserFixture(chromium, { channel: 'chrome' });
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 360 }, hasTouch: true });
    const gameHtml = '<style>button { width: 48px; height: 48px; }</style>'
      + '<div class="arc-controls"><button aria-label="right">→</button></div>'
      + '<script>window.K = { log: [], errs: [], game: { status: () => ({ state: "play" }), '
      + 'current: { auto: false, stars: [], data: { progress: 0, total: 0 } } } };</script>';
    await page.setContent(`
      <button aria-label="Next scene" onclick="show('adjacent',1,event)">Next</button>
      <button aria-label="Play" hidden onclick="complete(event)">Play</button>
      <aside>
        <div data-testid="scene-item" data-mira-scene-active="true"><span data-testid="scene-title">First</span></div>
        <div data-testid="scene-item"><span data-testid="scene-title">Nearby</span></div>
        <div data-testid="scene-item" onclick="show('chosen',2,event)"><span data-testid="scene-title">Chosen</span></div>
      </aside>
      <main data-mira-rendered-scene="first">Game</main>
      <script>
        window.trustedInput = [];
        function show(id,index,event) {
          window.trustedInput.push([id,event.isTrusted]);
          document.querySelectorAll('[data-testid="scene-item"]').forEach((item,i) => {
            item.setAttribute('data-mira-scene-active',String(i===index));
          });
          document.querySelector('main').dataset.miraRenderedScene = id;
          const frame = document.createElement('iframe');
          frame.title = 'Interactive Scene ' + id;
          frame.srcdoc = ${JSON.stringify(gameHtml).replaceAll('<', '\\u003c')};
          document.querySelector('iframe')?.remove();
          document.body.append(frame);
          document.querySelector('[aria-label="Play"]').hidden = index === 1;
          if (index === 1) frame.addEventListener('load',() => {
            frame.contentWindow.K.log.push('demo:action:1','auto:0');
          }, { once:true });
        }
        function complete(event) {
          window.trustedInput.push(['play',event.isTrusted]);
          document.querySelector('iframe').contentWindow.K.log.push('demo:action:1','auto:0');
          event.target.hidden = true;
        }
      </script>`);
    const adjacent = await observeGame(page, { id: 'adjacent', order: 2, title: 'Nearby' }, new Map(), false);
    assert.equal(adjacent.passed, true);
    assert.equal(adjacent.navigation, 'next-scene');
    assert.equal(adjacent.playFallback, 'not-used');
    await page.locator('[data-testid="scene-item"]').first().evaluate((item) => {
      item.parentElement.children[1].setAttribute('data-mira-scene-active','false');
      item.setAttribute('data-mira-scene-active','true');
    });
    const sidebar = await observeGame(page, { id: 'chosen', order: 3, title: 'Chosen' }, new Map(), false);
    assert.equal(sidebar.passed, true);
    assert.equal(sidebar.navigation, 'sidebar');
    assert.equal(sidebar.playFallback, 'clicked');
    assert.deepEqual(await page.evaluate(() => window.trustedInput),
      [['adjacent', true], ['chosen', true], ['play', true]]);
  } finally { await browser.close(); }
});

test('native proxy only allows the exact classroom shell and known static resources', () => {
  for (const path of [
    `/classroom/${classroomId}?mira=1&textbook=1`, '/_next/static/chunks/player.js',
    '/avatars/teacher.png', '/api/server-providers',
  ]) assert.equal(isPublicPlayerPath(path, classroomId), true, path);
  for (const path of [
    `/classroom/${classroomId}?mira=1&mira=1&textbook=1`,
    '/classroom/other?mira=1&textbook=1', '/api/classroom', '/mira/runtime-events',
    '/avatars/../api/classroom', '//example.invalid/_next/static/chunks/player.js',
    'http://127.0.0.1:3100/_next/static/chunks/player.js',
  ]) assert.equal(isPublicPlayerPath(path, classroomId), false, path);
});

test('preview quiz grading uses the archived answer key and rejects unknown responses', () => {
  const question = { id: 'q', type: 'single', answer: ['B'], analysis: 'Two plus one makes three.',
    options: [{ value: 'A' }, { value: 'B' }] };
  assert.deepEqual(gradePreviewAnswers([question], { answers: { q: 'A' } }), [{
    questionId: 'q', response: 'A', correct: false, correctAnswer: 'B', explanation: question.analysis,
  }]);
  assert.equal(gradePreviewAnswers([question], { answers: { q: 'B' } })[0].correct, true);
  assert.throws(() => gradePreviewAnswers([question], { answers: { q: 'C' } }), /exact single-choice/);
  assert.throws(() => gradePreviewAnswers([question], { answers: { wrong: 'A' } }), /exact single-choice/);
  assert.throws(() => gradePreviewAnswers([question], { answers: ['B'] }), /Invalid quiz submission/);
});

test('observation bootstrap is scoped to an exact released card and empty state', () => {
  const html = '<script type="application/json" id="mira-observation-card">{}</script>';
  const scene = { id: 'scene-observe', order: 2, type: 'interactive', content: { type: 'interactive', html } };
  const ordinary = { id: 'scene-ordinary', order: 1, type: 'interactive',
    content: { type: 'interactive', html: '<main></main>' } };
  const release = { classroomId, sha256: 'b'.repeat(64), classroom: { scenes: [scene, ordinary] } };
  const descriptor = { sceneId: scene.id, sceneIndex: 1,
    contentSha256: createHash('sha256').update(html).digest('hex') };
  const fixture = { descriptors: [descriptor], receipt: { ok: true, schemaVersion: 'mira.textbook.activity-state.v1',
    classroomId, learningSessionId: 'prepublish-preview-learning', releaseSha256: release.sha256,
    activities: [{ ...descriptor, revision: 0, state: null, mutationId: null }] } };
  assert.deepEqual(validateObservationActivity(release, [scene.id], fixture), fixture);
  assert.equal(validateObservationActivity(release, [], undefined), undefined);
  assert.throws(() => validateObservationActivity(release, [], fixture));
  assert.throws(() => validateObservationActivity(release, [ordinary.id], fixture), /observation-card scenes/);
  assert.throws(() => validateObservationActivity({ ...release, sha256: 'c'.repeat(64) }, [scene.id], fixture));
  assert.throws(() => validateObservationActivity(release, [scene.id], {
    ...fixture, descriptors: [{ ...descriptor, sceneIndex: 0 }],
  }));
  assert.throws(() => validateObservationActivity(release, [scene.id], {
    ...fixture, receipt: { ...fixture.receipt, activities: [{ ...descriptor, revision: 1, state: {} }] },
  }));
});

const quizScene = (id, order, ids) => ({ id, order, type: 'quiz', content: { type: 'quiz', questions: ids.map(questionId => ({ id: questionId })) } });
const archivedQuiz = (id, order, ids) => ({ id, order, type: 'quiz', content: { questions: ids.map(questionId => ({ id: questionId, answer: ['A'] })) } });

test('quiz rehearsal covers every in-class check in lesson order and counts the answers handed in so far', () => {
  const release = { scenes: [archivedQuiz('check-b', 3, ['q4', 'q5']), { id: 'slide', order: 1, type: 'slide', content: {} },
    archivedQuiz('check-a', 2, ['q1', 'q2', 'q3'])] };
  const published = { scenes: [quizScene('check-b', 3, ['q4', 'q5']), { id: 'slide', order: 1, type: 'slide', content: {} },
    quizScene('check-a', 2, ['q1', 'q2', 'q3'])] };
  const plan = quizPlan(release, published);
  assert.deepEqual(plan.map(item => [item.scene.id, item.questions.map(question => question.id), item.answeredAfter]),
    [['check-a', ['q1', 'q2', 'q3'], 3], ['check-b', ['q4', 'q5'], 5]]);
  const single = quizPlan({ scenes: [archivedQuiz('only', 1, ['q1'])] }, { scenes: [quizScene('only', 1, ['q1'])] });
  assert.deepEqual(single.map(item => item.answeredAfter), [1]);
});

test('quiz rehearsal refuses a lesson without a check or with questions that differ from the archive', () => {
  assert.throws(() => quizPlan({ scenes: [] }, { scenes: [{ id: 's', order: 1, type: 'slide', content: {} }] }), /requires a quiz scene/);
  assert.throws(() => quizPlan({ scenes: [] }, { scenes: [quizScene('a', 1, ['q1'])] }), /no archived questions/);
  assert.throws(() => quizPlan({ scenes: [archivedQuiz('a', 1, ['q1'])] }, { scenes: [quizScene('a', 1, ['q2'])] }), /differ/);
  assert.throws(() => quizPlan({ scenes: [archivedQuiz('a', 1, ['q1', 'q2'])] }, { scenes: [quizScene('a', 1, ['q1'])] }), /differ/);
});

const firstAudio = `/api/classroom-media/${classroomId}/audio/example-1.wav`;
const nextAudio = `/api/classroom-media/${classroomId}/audio/example-2.wav`;
const teachingClips = [firstAudio, nextAudio].map((audioPath, index) => ({
  actionId: `line-${index + 1}`, audioPath, sha256: 'a'.repeat(64),
}));

test('teaching plans use the slide’s speech order and only media bound to the release', () => {
  const scene = { id: 'lesson', type: 'slide', order: 1, content: { type: 'slide', canvas: { elements: [
    { id: 'picture', type: 'image' }, { id: 'caption', type: 'text' },
  ] } }, actions: [
    { id: 'focus', type: 'spotlight' },
    ...teachingClips.map(clip => ({ id: clip.actionId, type: 'speech', audioUrl: clip.audioPath })),
  ] };
  const release = { media: teachingClips.map(clip => ({ mimeType: 'audio/wav', path: clip.audioPath, sha256: clip.sha256 })) };
  const classroom = { scenes: [scene, quizScene('quiz', 2, ['q1'])] };
  assert.deepEqual(teachingPlan(release, classroom, ['lesson']), [{ scene, clips: teachingClips, pictureIds: ['picture'] }]);
  assert.deepEqual(teachingPlan(release, classroom, []), []);
  assert.throws(() => teachingPlan(release, classroom, ['quiz']), /ordinary slide/);
  assert.throws(() => teachingPlan({ media: release.media.slice(1) }, classroom, ['lesson']), /outside the checked release/);
});

test('continuous narration requires the first clip and a natural end to every clip in order', () => {
  const first = { audioPath: firstAudio, startedMs: 20, endedMs: 222, durationMs: 200, playbackRate: 1 };
  const second = { audioPath: nextAudio, startedMs: 245, endedMs: 550, durationMs: 300, playbackRate: 1 };
  const complete = summarizeTeachingPlayback(teachingClips, [first, second]);
  assert.equal(complete.passed, true);
  assert.equal(complete.clips[1].gapMs, 23);
  for (const clips of [
    [second], [second, first, second], [first, { ...second, endedMs: null }],
    [{ ...first, error: 'NotSupportedError' }, second], [{ ...first, interrupted: true }, second],
    [first, { ...second, startedMs: 210 }], [first, second, second],
  ]) assert.equal(summarizeTeachingPlayback(teachingClips, clips).passed, false);
});

test('Chrome observes released Blob and direct audio finish with the picture geometry during speech', browserFixtureOptions(), async () => {
  const browser = await launchBrowserFixture(chromium, { channel: 'chrome' });
  try {
    const context = await browser.newContext({ viewport: { width: 640, height: 360 }, hasTouch: true });
    await context.addInitScript(installTeachingCapture);
    const page = await context.newPage();
    const wav = Buffer.alloc(44 + 3200);
    wav.write('RIFF', 0);
    wav.writeUInt32LE(wav.length - 8, 4);
    wav.write('WAVEfmt ', 8);
    wav.writeUInt32LE(16, 16);
    wav.writeUInt16LE(1, 20);
    wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(8000, 24);
    wav.writeUInt32LE(16000, 28);
    wav.writeUInt16LE(2, 32);
    wav.writeUInt16LE(16, 34);
    wav.write('data', 36);
    wav.writeUInt32LE(wav.length - 44, 40);
    await page.route('http://127.0.0.1:34999/**', route => {
      const pathname = new URL(route.request().url()).pathname;
      if ([firstAudio, nextAudio].includes(pathname)) return route.fulfill({ contentType: 'audio/wav', body: wav });
      return route.fulfill({ contentType: 'text/html', body: `
        <button type="button">Listen</button>
        <main data-mira-rendered-scene="lesson" style="width:320px;height:180px">
          <div id="screen-element-picture" style="overflow:hidden;width:80px">
            <img width="100" height="60" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7">
          </div>
        </main>
        <script>
          window.__previewTeaching = { sceneId: 'lesson', pictureIds: ['picture'], clips: [] };
          document.querySelector('button').onclick = async () => {
            const blob = await (await fetch(${JSON.stringify(firstAudio)})).blob();
            const url = URL.createObjectURL(blob);
            const first = new Audio(url);
            first.addEventListener('ended', () => {
              URL.revokeObjectURL(url);
              const next = new Audio(${JSON.stringify(nextAudio)});
              next.play();
            });
            await first.play();
          };
        </script>` });
    });
    await page.goto('http://127.0.0.1:34999/');
    await page.getByRole('button', { name: 'Listen' }).tap();
    await page.waitForFunction(() => Number.isFinite(window.__previewTeaching.clips[1]?.endedMs));
    const result = summarizeTeachingPlayback(teachingClips, await page.evaluate(() => window.__previewTeaching.clips));
    assert.equal(result.passed, true);
    assert.deepEqual(result.clips[0].screen, { canvasCssPixels: [320, 180], pictures: [
      { elementId: 'picture', loaded: true, intrinsicPixels: [1, 1], displayedCssPixels: [100, 60],
        cssVisible: true, clippedCssPixels: [80, 60] },
    ] });
  } finally {
    await browser.close();
  }
});

test('teaching startup retains only real same-scene expected audio after a stale Play timeout', browserFixtureOptions(), async t => {
  const browser = await launchBrowserFixture(chromium, { channel: 'chrome' });
  try {
    const context = await browser.newContext({ viewport: { width: 640, height: 360 } });
    await context.addInitScript(installTeachingCapture);
    const wav = Buffer.alloc(44 + 3200);
    wav.write('RIFF', 0); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
    wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(16000, 28);
    wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36);
    wav.writeUInt32LE(wav.length - 44, 40);
    const cases = [
      { name: 'cold paused narration uses one real Play', audio: firstAudio, passes: true, paused: true },
      { name: 'natural narration already playing never clicks Play', audio: firstAudio, passes: true, alreadyPlaying: true },
      { name: 'same scene has a trusted first WAV playing', audio: firstAudio, passes: true },
      { name: 'the same real first WAV already naturally ended', audio: firstAudio, ended: true, passes: true },
      { name: 'no audio has ever played', audio: null },
      { name: 'the current scene changed', audio: firstAudio, wrongScene: true },
      { name: 'the capture belongs to another scene', audio: firstAudio, wrongCapture: true },
      { name: 'a different WAV is playing', audio: nextAudio },
      { name: 'an unrelated click failure', audio: firstAudio, nonTimeout: true },
      { name: 'a non-timeout error merely named TimeoutError', audio: firstAudio, nonTimeout: true, namedTimeout: true },
    ];
    for (const scenario of cases) await t.test(scenario.name, async () => {
      const page = await context.newPage();
      try {
        await page.route('http://127.0.0.1:34999/**', route => {
          const pathname = new URL(route.request().url()).pathname;
          if ([firstAudio, nextAudio].includes(pathname)) {
            return route.fulfill({ contentType: 'audio/wav', body: wav });
          }
          return route.fulfill({ contentType: 'text/html', body: `
            <button aria-label="Play">Play</button><button aria-label="Auto start">Start</button>
            <main data-mira-rendered-scene="lesson" style="width:320px;height:180px"></main>
            <script>
              window.__previewTeaching = { sceneId: 'lesson', pictureIds: [], clips: [] };
              const play = document.querySelector('[aria-label="Play"]');
              window.playClicks = 0;
              function start() {
                play.setAttribute('aria-label', 'Pause');
                const source = ${JSON.stringify(scenario.audio)};
                if (source) new Audio(source).play();
              }
              document.querySelector('[aria-label="Auto start"]').onclick = start;
              play.onclick = event => { if (event.isTrusted) { window.playClicks++; start(); } };
            </script>` });
        });
        await page.goto('http://127.0.0.1:34999/');
        if (scenario.alreadyPlaying) {
          await page.getByRole('button', { name: 'Auto start', exact: true }).click();
          await page.waitForFunction(() => Number.isFinite(window.__previewTeaching.clips[0]?.startedMs));
        }
        const getByRole = page.getByRole.bind(page);
        page.getByRole = (role, options) => {
          const locator = getByRole(role, options);
          if (!scenario.paused && !scenario.alreadyPlaying && role === 'button' && options?.name === 'Play') {
            const click = locator.click.bind(locator);
            locator.click = async options => {
              // Reproduce the real check-to-click race using native Chrome audio,
              // rather than assigning a started flag or dispatching media events.
              await getByRole('button', { name: 'Auto start', exact: true }).click();
              if (scenario.audio) {
                await page.waitForFunction(() => Number.isFinite(window.__previewTeaching.clips[0]?.startedMs));
              }
              if (scenario.ended) {
                await page.waitForFunction(() => Number.isFinite(window.__previewTeaching.clips[0]?.endedMs));
              }
              if (scenario.wrongScene) await page.evaluate(() => {
                document.querySelector('main').dataset.miraRenderedScene = 'other';
              });
              if (scenario.wrongCapture) await page.evaluate(() => {
                window.__previewTeaching.sceneId = 'other';
              });
              if (scenario.nonTimeout) {
                const failure = new TypeError('unrelated click failure');
                if (scenario.namedTimeout) failure.name = 'TimeoutError';
                throw failure;
              }
              // A short native locator timeout keeps the deterministic regression fast.
              return click({ ...options, timeout: 100 });
            };
          }
          return locator;
        };
        const observation = observeTeaching(page, {
          scene: { id: 'lesson', order: 1 }, clips: [teachingClips[0]], pictureIds: [],
        }, true);
        if (scenario.passes) {
          const result = await observation;
          assert.equal(result.passed, true);
          assert.equal(result.clipCount, 1);
          assert.equal(result.clips[0].ended, true);
          if (scenario.paused || scenario.alreadyPlaying) {
            assert.equal(await page.evaluate(() => window.playClicks), scenario.paused ? 1 : 0);
            assert.equal(result.startup.action, scenario.paused ? 'clicked-play' : 'not-clicked');
          }
        } else {
          await assert.rejects(observation, error => scenario.nonTimeout
            ? error instanceof TypeError && error.message === 'unrelated click failure'
            : error.name === 'TimeoutError');
        }
      } finally { await page.close(); }
    });
  } finally { await browser.close(); }
});

test('recorded game demonstrations fail if the first success precedes the real WAV end', () => {
  const plan = { audioPath: '/recording.wav', followingPath: '/next.wav' };
  const cue = { audioPath: plan.audioPath, startedMs: 10, endedMs: 2_560, durationMs: 2_550 };
  const next = { audioPath: plan.followingPath, startedMs: 2_640, durationMs: 2_000 };
  const origin = 100_000;
  assert.equal(summarizeDemoRecording(plan, [cue, next], origin + 2_600, origin).passed, true);
  assert.equal(summarizeDemoRecording(plan, [cue, next], origin + 2_500, origin).passed, false);
  assert.equal(summarizeDemoRecording(plan, [{ ...cue, endedMs: null }, next], origin + 500, origin).passed, false);
  assert.equal(summarizeDemoRecording(plan, [cue, next], origin + 2_650, origin).passed, false);
  assert.equal(summarizeDemoRecording(plan, [{ ...cue, interrupted: true }, next], origin + 2_600, origin).passed, false);
});

test('minimum plain waits bind only an unambiguous paused demo between separate original WAVs', () => {
  const release = { media: [{ path: '/cue.wav', mimeType: 'audio/wav', sha256: 'a'.repeat(64) },
    { path: '/following.wav', mimeType: 'audio/wav', sha256: 'b'.repeat(64) }] };
  const scene = { actions: [{ id: 'prepare', type: 'widget_setState', state: { demo: true, pause: true } },
    { id: 'cue', type: 'speech', audioUrl: '/cue.wav' },
    { id: 'wait', type: 'widget_setState', state: { pause: false }, waitForDemoResult: true },
    { id: 'highlight', type: 'widget_highlight', target: '#real-result' },
    { id: 'following', type: 'speech', audioUrl: '/following.wav' }] };
  assert.equal(demoRecordingPlan(release, scene), undefined, 'legacy and default observation stay unchanged');
  assert.deepEqual(demoRecordingPlan(release, scene, { includePlainWait: true }), {
    mode: 'plain-wait', actionId: 'wait', audioPath: '/cue.wav', sha256: 'a'.repeat(64),
    followingPath: '/following.wav', followingSha256: 'b'.repeat(64),
  });
  for (const change of [actions => { actions[0].state.pause = false; },
    actions => { actions[1].audioUrl = '/unregistered.wav'; },
    actions => { actions[4].audioUrl = '/cue.wav'; },
    actions => { actions.push({ ...actions[2], id: 'second-wait' }); }]) {
    const invalid = structuredClone(scene); change(invalid.actions);
    assert.throws(() => demoRecordingPlan(release, invalid, { includePlainWait: true }));
  }
});

test('result audio frame artifacts bind exact private PNG bytes and require real evidence plus explicit image review', async () => {
  const directory = await mkdtemp(path.join(process.env.MIRA_TASK_TMPDIR ?? os.tmpdir(), 'result-frames-'));
  const previous = process.env.MIRA_TASK_TMPDIR;
  process.env.MIRA_TASK_TMPDIR = directory;
  try {
    const bytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==', 'base64');
    const frames = [{ ms: 990, receivedEpochMs: 991, data: bytes.toString('base64') },
      { ms: 1006, receivedEpochMs: 1007, data: bytes.toString('base64') }];
    const classroom = { waitForFunction: async () => {}, evaluate: async () => 1000 };
    const recording = { actionId: 'run', followingPath: '/result.wav', followingSha256: 'a'.repeat(64) };
    const evidence = {
      binding: { classroomId, sceneId: 'example', actionId: 'run', releaseSha256: 'b'.repeat(64),
        contentSha256: 'c'.repeat(64), packageIdentitySha256: 'd'.repeat(64), runtimeHtmlSha256: 'e'.repeat(64),
        sourceReceiptSha256: 'f'.repeat(64), runtimeBuildId: 'fixture-build' },
      audio: { path: '/result.wav', sha256: recording.followingSha256, startedEpochMs: 1000,
        trustedPlaying: true, muted: false, playbackRate: 1 },
      order: { precedingEndedEpochMs: 800, firstSuccessEpochMs: 900, followingStartedEpochMs: 1000 },
      frameIdentity: { basis: 'observed-current-iframe', sceneId: 'example', actionId: 'run',
        documentKey: 'current-document', current: true, parentMatches: true },
      retention: { basis: 'observed', sceneId: 'example', documentKey: 'current-document', visible: true,
        resultHeld: true, observedFromEpochMs: 900, observedThroughEpochMs: 1100, invalidations: [] },
    };
    let resultHeld = true;
    const result = await saveResultAudioFrames(classroom, { id: 'example' }, recording, { frames }, {
      readRetention: async () => ({ ...evidence.retention, resultHeld }),
      captureVisual: async () => { resultHeld = false; return { passed: true }; },
      readEvidence: async (onset, retention) => {
        assert.equal(onset, 1000);
        assert.equal(resultHeld, false, 'Later capture work has crossed the original held result');
        assert.equal(retention.resultHeld, true, 'The compositor pair keeps its original retention observation');
        return { ...evidence, retention };
      },
    });
    assert.equal(result.passed, false); assert.equal(result.captureComplete, true);
    assert.equal(result.captureCallbackSpanMs, 16); assert.equal(result.semanticReview, 'manual');
    for (const frame of result.frames) {
      assert.ok(frame.file.startsWith(await realpath(directory) + path.sep));
      assert.equal(frame.sha256, createHash('sha256').update(await readFile(frame.file)).digest('hex'));
    }
    await assert.rejects(saveResultAudioFrames(classroom, { id: 'missing' }, recording, { frames: [] }), /Missing compositor/);
    await assert.rejects(saveResultAudioFrames(classroom, { id: 'unproven' }, recording,
      { frames: [{ ...frames[0], ms: 960 }, { ...frames[1], ms: 1040 }] }), /evidence insufficient/);
    await assert.rejects(saveResultAudioFrames(classroom, { id: '../outside' }, recording, { frames }), /Invalid private/);
  } finally {
    if (previous === undefined) delete process.env.MIRA_TASK_TMPDIR;
    else process.env.MIRA_TASK_TMPDIR = previous;
    await rm(directory, { recursive: true, force: true });
  }
});

test('the real CLI plain-wait path can import the compositor during its unfinished top-level await', async () => {
  const directory = await mkdtemp(path.join(process.env.MIRA_TASK_TMPDIR ?? os.tmpdir(), 'cli-import-'));
  try {
    // Stop immediately after the actual observeGame -> compositor import. A
    // synthetic CDP avoids launching Chrome; the executable remains the real
    // CLI, whose pending top-level await caused the production deadlock.
    const bootstrap = `
      import { registerHooks } from 'node:module';
      import { readFileSync } from 'node:fs';
      const moduleUrl = ${JSON.stringify(previewModule.href)};
      const frame = {
        waitForFunction: async () => {}, evaluate: async () => {},
        locator: selector => {
          if (selector !== '[data-guided-media-activity]') throw new Error('Unexpected frame query');
          return { count: async () => 0 };
        }
      };
      const page = {
        locator: () => ({ elementHandle: async () => ({ contentFrame: async () => frame }) }),
        getByRole: () => { throw new Error('CLI_PLAIN_WAIT_COMPOSITOR_IMPORTED'); },
        waitForFunction: async () => { throw new Error('fixture has no real audio'); }
      };
      const cdp = { on() {}, async send() {} };
      globalThis.__previewCliImportFixture = { page,
        minimum: { studentMinimum: true, outerPage: { context: () => ({ newCDPSession: async () => cdp }) } },
        release: { media: [{ path: '/cue.wav', mimeType: 'audio/wav', sha256: 'a'.repeat(64) },
          { path: '/next.wav', mimeType: 'audio/wav', sha256: 'b'.repeat(64) }] },
        scene: { id: 'cli-game', actions: [
          { type: 'widget_setState', state: { demo: true, pause: true } },
          { type: 'speech', audioUrl: '/cue.wav' },
          { id: 'wait', type: 'widget_setState', state: { pause: false }, waitForDemoResult: true },
          { type: 'speech', audioUrl: '/next.wav' }] }
      };
      registerHooks({ load(url, options, next) {
        if (url !== moduleUrl) return next(url, options);
        const prefix = 'async function preview(packageDir, { release, classroom, paths, options, observationActivity, activityPlayback }) {';
        const source = readFileSync(new URL(url), 'utf8');
        if (!source.includes(prefix)) throw new Error('Preview fixture entry changed');
        return { format: 'module', shortCircuit: true, source: source.replace(prefix, prefix + '\\n'
          + 'const f = globalThis.__previewCliImportFixture; '
          + 'const recording = demoRecordingPlan(f.release, f.scene, {includePlainWait:true}); '
          + 'assert.equal(recording.mode, "plain-wait"); '
          + 'return observeGame(f.page, f.scene, new Map(), false, undefined, recording, true, {}, f.minimum);') };
      }});
    `;
    const loader = 'data:text/javascript;base64,' + Buffer.from(bootstrap).toString('base64');
    const result = spawnSync(process.execPath, ['--import', loader, fileURLToPath(previewModule), 'unused-package'], {
      input: '{}', encoding: 'utf8', timeout: 4000,
      env: { ...process.env, MIRA_TASK_TMPDIR: directory, MIRA_DEMO_SAVE_FRAMES: '1' },
    });
    assert.ifError(result.error);
    assert.equal(result.status, 2, result.stderr);
    assert.match(result.stderr, /CLI_PLAIN_WAIT_COMPOSITOR_IMPORTED/);
    assert.equal(result.stdout, '');
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('Student minimum discovers guided scenes from the package without a game descriptor or explicit selection', () => {
  const html = '<section data-guided-media-activity><button data-media-trigger>Play</button>' +
    '<div data-media-gesture></div></section>';
  const actions = [{ type: 'speech', id: 'intro', audioUrl: '/intro.wav' }, { type: 'widget_setState' }];
  const release = { media: [{ path: '/intro.wav', sha256: 'a'.repeat(64), mimeType: 'audio/wav' }] };
  const guided = { type: 'interactive', id: 'guided', order: 2, content: { html }, actions };
  const normal = { type: 'interactive', id: 'game', order: 1, content: {
    html: '<script>const demo = ' + JSON.stringify(html) + '</script><!--' + html + '--><div></div>',
  }, actions };
  const [plan, extra] = guidedStudentPlans(release, { scenes: [normal, guided] });
  assert.equal(extra, undefined);
  assert.equal(plan.scene, guided);
  assert.equal(plan.previous, normal);
  assert.deepEqual(plan.previousClip, { audioPath: '/intro.wav' });
  assert.equal(plan.gesture, true);
  assert.deepEqual(plan.clips, [{ actionId: 'intro', audioPath: '/intro.wav', sha256: 'a'.repeat(64) }]);
  assert.throws(() => guidedStudentPlans({ media: [] }, { scenes: [guided] }), /outside the checked release/);
  assert.throws(() => guidedStudentPlans(release, { scenes: [{ ...guided, actions: actions.slice(0, 1) }] }),
    /recorded narration and an authored handoff/);
  assert.throws(() => guidedStudentPlans(release, { scenes: [guided] }), /missing its preceding scene/);
  assert.throws(() => guidedStudentPlans(release, { scenes: [{ ...normal, actions: [] }, guided] }),
    /predecessor needs checked recorded narration/);
  assert.equal(guidedStudentPlans(release, { scenes: [{ ...guided, order: 1 }] })[0].previous, undefined);
});

test('Student minimum rejects missing, extra or duplicate guided DOM declarations', () => {
  assert.doesNotThrow(() => checkGuidedControlDeclaration(1, 0, false));
  assert.doesNotThrow(() => checkGuidedControlDeclaration(1, 1, true));
  for (const args of [[0, 0, false], [2, 0, false], [1, 0, true], [1, 1, false], [1, 2, true]]) {
    assert.throws(() => checkGuidedControlDeclaration(...args));
  }
});
