import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { chromium } from '../../../student-web/node_modules/playwright/index.mjs';
import { checkRenderChain, createSilentGuard, nativeProfile, provePrevoiceGameDescriptor, silentBrowserPolicy } from '../prevoice_native_preview.mjs';
import { observeClassroomSceneDescriptor } from '../classroom_scene_descriptor_witness.mjs';
import { measureStudentTarget } from '../student_viewport_measurement.mjs';
import { proveSilentQuizImage } from '../picture_quiz_acceptance.mjs';
import { browserFixtureOptions, launchBrowserFixture, requireBrowserFixtureResources } from './browser_test_support.mjs';

test('silent guard blocks all paid-capable requests before forwarding, including GET and unknown POST', async () => {
  const origin = 'http://127.0.0.1:4001', id = 'tbpub_' + 'a'.repeat(24);
  const guard = createSilentGuard([origin], id);
  assert.equal(guard.decide(origin + '/_next/static/a.js', 'GET'), true);
  assert.equal(guard.decide(origin + '/api/access-code/status', 'GET'), true);
  assert.equal(guard.decide(origin + '/mira/runtime-events', 'POST'), true);
  assert.equal(guard.decide(origin + '/api/generate/tts', 'POST'), false);
  assert.equal(guard.decide(origin + '/api/generate/image', 'GET'), false);
  assert.equal(guard.decide(origin + '/unknown-provider-endpoint', 'POST'), false);
  assert.equal(guard.decide('https://external.invalid/api/generate/tts', 'POST'), false);
  assert.equal(guard.decide(origin + '/api/classroom-media/' + id + '/audio/existing.wav', 'GET'), false);
  assert.equal(guard.counts.paidRequestsSent, 0);
  assert.equal(guard.counts.paidAttemptsBlocked, 4);
  assert.equal(guard.counts.audioRequestsBlocked, 1);
  let forwarded = 0, blocked = 0;
  await guard.route({ request: () => ({ url: () => origin + '/api/generate/tts', method: () => 'POST' }),
    continue: async () => { forwarded++; }, fulfill: async () => { blocked++; } });
  assert.equal(forwarded, 0);
  assert.equal(blocked, 1);
});

test('first-quiz preview allows only the private quiz GET and matches actual image source bytes', () => {
  const origin = 'http://127.0.0.1:4101', shell = 'http://127.0.0.1:4102', id = 'tbpub_' + 'a'.repeat(24);
  const path = '/mira/textbook-quiz';
  const guard = createSilentGuard([origin, shell], id, { quizOrigin: origin });
  assert.equal(guard.decide(origin + path, 'GET'), true);
  for (const [url, method] of [[origin + path, 'POST'], [origin + path, 'HEAD'], [shell + path, 'GET'],
    [origin + path + '?reset=1', 'GET']]) assert.equal(guard.decide(url, method), false);
  assert.equal(createSilentGuard([origin], id).decide(origin + path, 'GET'), false);
  const visual = { kind: 'image', alt: '图', src: '/api/classroom-media/' + id + '/media/a.png' };
  const media = { path: visual.src, sha256: 'a'.repeat(64), byteSize: 90, mimeType: 'image/png' };
  const observed = { status: 200, sha256: media.sha256, byteSize: 90, href: origin + visual.src };
  const image = { alt: '图', currentSrc: observed.href };
  assert.equal(proveSilentQuizImage(visual, image, observed, [media], origin).sha256, media.sha256);
  assert.throws(() => proveSilentQuizImage(visual, { ...image, currentSrc: origin + '/other.png' },
    observed, [media], origin), /silent_quiz_dom_image_source_changed/);
  assert.throws(() => proveSilentQuizImage(visual, image, { ...observed, sha256: 'b'.repeat(64) },
    [media], origin), /silent_quiz_actual_image_bytes_changed/);
  assert.throws(() => proveSilentQuizImage(visual, image, observed, [], origin), /silent_quiz_asset_not_pinned/);
});

test('controls alone cannot certify the full Native inject and iframe-patch chain', () => {
  const expected = { sceneId: 'scene-fixture', fixtureSha: 'a', contentSha: 'b',
    descriptor: { releaseSha256: 'a', contentSha256: 'b' } };
  const markers = { iframeTitle: 'Interactive Scene scene-fixture', iframePatch: true, storageShim: true, rails: 1 };
  assert.equal(checkRenderChain(markers, expected), true);
  for (const correction of [{ iframePatch: false }, { storageShim: false }, { rails: 0 }, { iframeTitle: 'bare source' }]) {
    assert.equal(checkRenderChain({ ...markers, ...correction }, expected), false);
  }
  assert.equal(checkRenderChain(markers, { ...expected, descriptor: { releaseSha256: 'old', contentSha256: 'b' } }), false);
});

test('private Chrome guard sends no paid request and rejects bare/wrong Native minimum', browserFixtureOptions({ timeout: 15000 }), async () => {
  await requireBrowserFixtureResources();
  let paidReceived = 0;
  const server = createServer((request, response) => {
    if (request.url.startsWith('/api/generate/')) paidReceived++;
    response.writeHead(200, { 'content-type': 'text/html' });
    response.end('<html><body>fixture</body></html>');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  let browser;
  try {
    browser = await launchBrowserFixture(chromium, { channel: 'chrome', headless: true });
    const context = await browser.newContext({ viewport: { width: 640, height: 360 } });
    await context.addInitScript(silentBrowserPolicy);
    const guard = createSilentGuard([origin], 'tbpub_' + 'a'.repeat(24));
    await context.route('**/*', guard.route);
    const page = await context.newPage();
    await page.goto(origin);
    assert.equal(await page.evaluate(async () => (await fetch('/api/generate/tts', { method: 'POST', body: '{}' })).status), 403);
    assert.equal(paidReceived, 0);
    assert.equal(guard.counts.paidAttemptsBlocked, 1);
    await assert.rejects(nativeProfile(page, page.mainFrame()));
    await page.setContent('<style>body{margin:0}header{height:60px}iframe{display:block;width:640px;height:300px;border:0}</style>' +
      '<header></header><iframe class="textbook-classroom-frame"></iframe>');
    const native = await (await page.locator('iframe').elementHandle()).contentFrame();
    const profile = await nativeProfile(page, native);
    assert.equal(profile.passed, true);
    await native.setContent('<button disabled style="width:48px;height:48px">locked</button>');
    const button = native.locator('button');
    const geometry = await measureStudentTarget(page, native, button, profile.frames, undefined, { hitLeaf: false });
    assert.equal(geometry.samplePointsHit, true);
    assert.equal(await button.isEnabled(), false);
    await page.locator('iframe').evaluate(node => { node.style.height = '360px'; });
    await assert.rejects(nativeProfile(page, native));
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.setContent('<iframe sandbox="allow-scripts" srcdoc="<script>window.ready=true</script>"></iframe>');
    const opaque = await (await page.locator('iframe').elementHandle()).contentFrame();
    await opaque.waitForFunction(() => window.ready);
    assert.deepEqual(errors, []);
    assert.equal(await opaque.evaluate(() => window.__prevoiceSilent), true);
    await page.goto(origin);
    assert.equal(await page.evaluate(async () => {
      try { await navigator.serviceWorker.register('/worker.js'); return false; } catch { return true; }
    }), true);
    assert.deepEqual(await page.evaluate(() => window.__prevoiceBlockedTransports), ['service-worker']);
  } finally {
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
  }
});

test('silent prevoice binds large original HTTP scene bytes and rejects a mismatched descriptor', async () => {
  const classroomId = 'tbpub_' + '1'.repeat(24), sceneId = 'scene-example';
  const release = { sha256: 'a'.repeat(64), studentActivityControls: {
    schemaVersion: 'mira.textbook.student-activity-controls.v1',
  } };
  const expected = { contentSha256: 'b'.repeat(64), template: 'wordBubbles', version: 1 };
  const raw = JSON.stringify({ success: true, scene: { id: sceneId, stageId: classroomId,
    type: 'interactive', content: { type: 'interactive', html: 'x'.repeat(19 * 1024 ** 2) },
    miraStudentActivityControls: { ...expected, releaseSha256: release.sha256,
      schemaVersion: release.studentActivityControls.schemaVersion } } });
  assert.ok(Buffer.byteLength(raw) > 18 * 1024 ** 2);
  let gatewayFinished;
  const finished = new Promise(resolve => { gatewayFinished = resolve; });
  const server = createServer((request, response) => {
    response.once('finish', gatewayFinished);
    response.setHeader('content-type', 'application/json; charset=utf-8');
    response.end(raw);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const page = new EventEmitter();
    const origin = 'http://127.0.0.1:' + server.address().port;
    const href = origin + '/api/classroom?id=' + classroomId + '&scene=' + sceneId;
    const witness = observeClassroomSceneDescriptor(server, page, { origin, classroomId, sceneId });
    const response = await fetch(href);
    const bytes = Buffer.from(await response.arrayBuffer());
    await finished;
    page.emit('requestfinished', { method: () => 'GET', url: () => href,
      response: async () => ({ status: () => response.status, headers: () => Object.fromEntries(response.headers) }) });
    const reads = [{ read: Promise.resolve(), row: { href, status: response.status,
      jsonError: 'Fixture: browser JSON body unavailable' } }];
    const actual = await provePrevoiceGameDescriptor(witness, release, expected, reads);
    assert.equal(actual.responseSha256, createHash('sha256').update(bytes).digest('hex'));
    assert.equal(actual.descriptor.contentSha256, expected.contentSha256);
    assert.equal(actual.browserJsonReads[0].jsonError, reads[0].row.jsonError);
    await assert.rejects(provePrevoiceGameDescriptor(witness, release,
      { ...expected, contentSha256: 'c'.repeat(64) }, reads), error =>
      error.descriptorWitness?.actual?.contentSha256 === expected.contentSha256
      && error.descriptorWitness.expected.contentSha256 === 'c'.repeat(64));
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});
