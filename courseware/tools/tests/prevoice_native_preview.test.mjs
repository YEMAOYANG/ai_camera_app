import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'node:http';
import { chromium } from '../../../student-web/node_modules/playwright/index.mjs';
import { checkRenderChain, createSilentGuard, nativeProfile, silentBrowserPolicy } from '../prevoice_native_preview.mjs';
import { measureStudentTarget } from '../student_viewport_measurement.mjs';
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
