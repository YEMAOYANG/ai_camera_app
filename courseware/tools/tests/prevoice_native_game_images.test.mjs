import assert from 'node:assert/strict';
import test from 'node:test';
import { waitForVisibleGameImages } from '../prevoice_native_preview.mjs';
import { browserFixtureOptions, launchBrowserFixture } from './browser_test_support.mjs';

const turn = () => new Promise(resolve => setImmediate(resolve));
function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function image(options = {}) {
  const attributes = new Map([['src', options.src ?? '/hero.png']]);
  const node = {
    id: options.id ?? 'hero', isConnected: true, parentElement: null,
    complete: true, naturalWidth: 64, naturalHeight: 48, currentSrc: '',
    visible: true, decodeCalls: 0,
    bounds: { left: 8, top: 8, right: 72, bottom: 56, width: 64, height: 48 },
    getAttribute(name) { return attributes.get(name) ?? null; },
    setSource(src) { attributes.set('src', src); },
    get src() { return attributes.get('src') ? new URL(attributes.get('src'), 'https://fixture.invalid').href : ''; },
    checkVisibility() { return this.visible; },
    getBoundingClientRect() { return this.bounds; },
    decode() { this.decodeCalls++; return options.decode?.() ?? Promise.resolve(); },
  };
  Object.assign(node, options.properties);
  return node;
}
function fixture(start = [image()]) {
  let nodes = start;
  const frames = [], status = { state: 'play', level: 1, auto: true, misses: 0 };
  const game = { paused: true, data: { progress: 0, total: 0 } };
  const view = {
    innerWidth: 320, innerHeight: 180, setTimeout, clearTimeout,
    requestAnimationFrame(callback) { frames.push(callback); },
    getComputedStyle(node) { return { overflowX: node.overflowX ?? 'visible', overflowY: node.overflowY ?? 'visible' }; },
    K: { game: { current: game, status: () => status } },
  };
  const root = { querySelectorAll(selector) { assert.equal(selector, 'img'); return nodes; } };
  return { root, view, status, game, frames,
    replace(next) { for (const node of nodes) node.isConnected = false; nodes = next; },
    wait(options = {}) { return waitForVisibleGameImages({ root, view, ...options }); },
    async twoFrames() {
      for (let count = 0; count < 2; count++) {
        await turn(); assert.ok(frames.length, 'a natural animation frame was requested'); frames.shift()();
      }
    },
  };
}

test('a delayed real decode completes before two natural frames and readiness inspection', async () => {
  const pending = deferred(), hero = image({ decode: () => pending.promise,
    properties: { complete: false, naturalWidth: 0, naturalHeight: 0 } });
  const f = fixture([hero]); let settled = false;
  const waiting = f.wait().then(value => { settled = true; return value; });
  await turn(); assert.equal(settled, false); assert.equal(f.frames.length, 0);
  Object.assign(hero, { complete: true, naturalWidth: 64, naturalHeight: 48 }); pending.resolve();
  await f.twoFrames(); const ready = await waiting;
  assert.deepEqual(ready.verify().images, [{ id: 'hero', complete: true, naturalWidth: 64, naturalHeight: 48 }]);
  assert.equal(f.game.paused, true); assert.equal(f.game.data.progress, 0);
});

test('decode failure and a fulfilled decode with no actual image dimensions both fail', async () => {
  const failed = fixture([image({ decode: () => Promise.reject(new Error('broken PNG')) })]);
  await assert.rejects(failed.wait(), /image decode failed/);
  const empty = fixture([image({ properties: { complete: true, naturalWidth: 0, naturalHeight: 0 } })]);
  await assert.rejects(empty.wait(), /image is not loaded/);
});

test('hidden, source-less, offscreen and fully parent-clipped placeholders are excluded', async () => {
  const hero = image(), hidden = image({ properties: { visible: false } }), blank = image({ src: '' });
  const outside = image({ properties: { bounds: { left: -80, top: 0, right: -8, bottom: 40 } } });
  const clipped = image(); clipped.parentElement = { parentElement: null, overflowX: 'hidden',
    getBoundingClientRect: () => ({ left: 200, top: 0, right: 240, bottom: 90 }) };
  const f = fixture([hero, hidden, blank, outside, clipped]), waiting = f.wait();
  await f.twoFrames(); assert.equal((await waiting).verify().images.length, 1);
  assert.equal(hero.decodeCalls, 1);
  for (const node of [hidden, blank, outside, clipped]) assert.equal(node.decodeCalls, 0);
});

test('a same-source loaded replacement is inspected instead of failing on DOM identity', async () => {
  const pending = deferred(), old = image({ decode: () => pending.promise });
  const f = fixture([old]), waiting = f.wait(); await turn();
  const current = image(); f.replace([current]); pending.reject(new Error('old node detached'));
  await f.twoFrames(); const ready = await waiting;
  assert.equal(current.decodeCalls, 1); assert.equal(ready.verify().images[0].naturalWidth, 64);
  const later = image(); f.replace([later]);
  assert.equal(ready.verify().images[0].complete, true);
});

test('a same-source replacement still waits for its own pending load and decode', async () => {
  const oldDecode = deferred(), currentDecode = deferred();
  const old = image({ decode: () => oldDecode.promise }), f = fixture([old]); let settled = false;
  const waiting = f.wait().then(value => { settled = true; return value; }); await turn();
  const current = image({ decode: () => currentDecode.promise,
    properties: { complete: false, naturalWidth: 0, naturalHeight: 0 } });
  f.replace([current]); oldDecode.reject(new Error('detached')); await turn();
  assert.equal(settled, false); assert.equal(f.frames.length, 0); assert.equal(current.decodeCalls, 1);
  Object.assign(current, { complete: true, naturalWidth: 64, naturalHeight: 48 }); currentDecode.resolve();
  await f.twoFrames(); assert.equal((await waiting).verify().images[0].complete, true);
});

test('a same-source replacement that remains blank cannot pass as an already loaded image', async () => {
  const pending = deferred(), old = image({ decode: () => pending.promise }), f = fixture([old]);
  const waiting = f.wait(); await turn();
  f.replace([image({ properties: { complete: false, naturalWidth: 0, naturalHeight: 0 } })]);
  pending.reject(new Error('old node detached'));
  await assert.rejects(waiting, /image is not loaded/);
});

test('different-source replacements and actual source changes fail without altering the game', async () => {
  for (const replace of [false, true]) {
    const pending = deferred(), old = image({ decode: () => pending.promise }), f = fixture([old]);
    const waiting = f.wait(); await turn();
    if (replace) f.replace([image({ src: '/different.png' })]); else old.setSource('/different.png');
    pending.resolve(); await assert.rejects(waiting, /images changed/);
    assert.equal(f.game.paused, true); assert.equal(f.game.data.progress, 0);
  }
});

test('a phase, pause, game or result change during readiness fails and remains unchanged', async () => {
  const changes = [f => { f.status.state = 'between'; }, f => { f.status.auto = false; },
    f => { f.status.level = 2; }, f => { f.status.misses = 1; }, f => { f.game.paused = false; },
    f => { f.game.data.progress = 1; }, f => { f.game.data.total = 20; },
    f => { f.view.K.game.current = { ...f.game }; }];
  for (const change of changes) {
    const pending = deferred(), hero = image({ decode: () => pending.promise }), f = fixture([hero]);
    const waiting = f.wait(); await turn(); change(f); pending.resolve();
    await assert.rejects(waiting, /Game (phase )?changed/);
  }
});

test('the handle-local verifier rereads current load and phase after screenshot work', async () => {
  const hero = image(), f = fixture([hero]), waiting = f.wait();
  await f.twoFrames(); const ready = await waiting;
  hero.complete = false; assert.throws(() => ready.verify(), /image is not loaded/);
  hero.complete = true; f.game.data.progress = 1;
  assert.throws(() => ready.verify(), /phase changed/);
});

test('a real unresolved decode is bounded and never requests a substitute paint', async () => {
  const pending = deferred(), f = fixture([image({ decode: () => pending.promise })]);
  await assert.rejects(f.wait({ timeoutMs: 15 }), /readiness timed out/);
  assert.equal(f.frames.length, 0);
});

test('continuous blank replacements are bounded even when decode resolves in microtasks', async () => {
  const f = fixture([]);
  const blank = () => image({ properties: { complete: false, naturalWidth: 0, naturalHeight: 0 },
    decode: () => { f.replace([blank()]); return Promise.resolve(); } });
  f.replace([blank()]);
  await assert.rejects(f.wait({ timeoutMs: 15 }), /readiness timed out/);
  assert.equal(f.frames.length, 0);
});

test('an assigned hidden picture may naturally appear during the two-frame wait', async () => {
  const pending = deferred(), hero = image(), arriving = image({ id: 'carried', src: '/carried.png',
    decode: () => pending.promise, properties: { visible: false, complete: false, naturalWidth: 0, naturalHeight: 0 } });
  const f = fixture([hero, arriving]); let settled = false;
  const waiting = f.wait().then(value => { settled = true; return value; });
  await turn(); f.frames.shift()();
  arriving.visible = true;
  await turn(); f.frames.shift()();
  await turn(); assert.equal(settled, false); assert.equal(arriving.decodeCalls, 1);
  assert.equal(f.frames.length, 0, 'a newly visible picture must really decode before paint observation');
  Object.assign(arriving, { complete: true, naturalWidth: 72, naturalHeight: 50 }); pending.resolve();
  await f.twoFrames(); const ready = await waiting;
  assert.deepEqual(ready.verify().images.map(value => value.id), ['hero', 'carried']);
  assert.equal(f.game.paused, true); assert.equal(f.game.data.progress, 0);
  arriving.visible = false; assert.throws(() => ready.verify(), /images changed/);
});

test('a newly visible picture still rejects a changed source, bad decode or phase drift', async () => {
  for (const failure of ['source', 'decode', 'phase']) {
    const arriving = image({ id: 'arriving', src: '/assigned.png',
      decode: () => failure === 'decode' ? Promise.reject(new Error('broken PNG')) : Promise.resolve(),
      properties: { visible: false } });
    const f = fixture([image(), arriving]), waiting = f.wait();
    await turn(); f.frames.shift()();
    arriving.visible = true;
    if (failure === 'source') arriving.setSource('/unexpected.png');
    if (failure === 'phase') f.game.data.progress = 1;
    await turn(); f.frames.shift()();
    await assert.rejects(waiting, failure === 'source' ? /images changed/ : failure === 'decode'
      ? /image decode failed/ : /phase changed/);
  }
});

test('registered visible additions cannot hide the original picture or exceed their source count', async () => {
  for (const failure of ['removed', 'duplicate']) {
    const hero = image(), next = image({ src: '/next.png', properties: { visible: false } });
    const f = fixture([hero, next]), waiting = f.wait();
    await turn(); f.frames.shift()();
    next.visible = true;
    if (failure === 'removed') hero.visible = false;
    else f.replace([image(), next, image({ src: '/next.png' })]);
    await turn(); f.frames.shift()();
    await assert.rejects(waiting, /images changed/);
  }
});

test('swapping already assigned sources is rejected even when the source multiset is unchanged', async () => {
  const pending = deferred(), left = image({ src: '/left.png', decode: () => pending.promise });
  const right = image({ src: '/right.png' }), f = fixture([left, right]), waiting = f.wait();
  await turn(); left.setSource('/right.png'); right.setSource('/left.png'); pending.resolve();
  await assert.rejects(waiting, /images changed/);
});

test('a never-settling newly visible decode stays bounded', async () => {
  const pending = deferred(), next = image({ src: '/next.png', decode: () => pending.promise,
    properties: { visible: false, complete: false, naturalWidth: 0, naturalHeight: 0 } });
  const f = fixture([image(), next]), waiting = f.wait({ timeoutMs: 30 });
  await turn(); f.frames.shift()(); next.visible = true;
  await turn(); f.frames.shift()();
  await assert.rejects(waiting, /readiness timed out/);
  assert.equal(f.game.data.progress, 0);
});

test('real nested pixels wait for decode and accept a loaded same-source replacement', browserFixtureOptions({ timeout: 30000 }), async () => {
  const { stat, statfs } = await import('node:fs/promises');
  const { createServer } = await import('node:http');
  const { createRequire } = await import('node:module');
  const { chromium } = await import('../../../student-web/node_modules/playwright/index.mjs');
  assert.ok(process.env.MIRA_TASK_TMPDIR, 'Run the explicitly scheduled browser case through tools/task_tmp.py');
  assert.equal((await stat(process.env.MIRA_TASK_TMPDIR)).mode & 0o077, 0);
  const disk = await statfs(process.env.MIRA_TASK_TMPDIR);
  assert.ok(disk.bavail * disk.bsize >= 5 * 1024 ** 3, 'Browser hold: fresh disk below 5 GiB');
  const require = createRequire(new URL('../../../student-web/package.json', import.meta.url));
  const sharp = require('sharp');
  const bytes = await sharp({ create: { width: 16, height: 16, channels: 4,
    background: { r: 177, g: 41, b: 48, alpha: 1 } } }).png().toBuffer();
  const received = deferred(); let delayed;
  const server = createServer((request, response) => {
    if (request.url === '/delayed.png') { delayed = response; received.resolve(); return; }
    if (request.url === '/ok.png') { response.writeHead(200, { 'content-type': 'image/png' }); response.end(bytes); return; }
    response.writeHead(404, { 'content-type': 'text/plain' }); response.end('no image');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  let browser, page;
  try {
    browser = await launchBrowserFixture(chromium, { channel: 'chrome', headless: true });
    page = await browser.newPage({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 1 });
    await page.setContent('<style>body{margin:0}header{height:60px}iframe{display:block;border:0;width:640px;height:300px}</style><header></header><iframe></iframe>');
    const native = await (await page.locator('iframe').elementHandle()).contentFrame();
    await native.setContent('<style>body{margin:0}iframe{display:block;border:0;width:448px;height:192px}</style><iframe></iframe>');
    const game = await (await native.locator('iframe').elementHandle()).contentFrame();
    const markup = src => '<style>body{margin:0;background:white}img{position:absolute;left:8px;top:8px;width:64px;height:48px}</style>' +
      '<img id="hero" src="' + origin + src + '"><img hidden src="' + origin + '/missing-hidden.png">' +
      '<script>window.phaseStatus={state:"play",level:1,auto:true,misses:0};window.K={game:{current:{paused:true,data:{progress:0,total:0}},status:()=>window.phaseStatus}};</script>';
    await game.setContent(markup('/delayed.png'), { waitUntil: 'domcontentloaded' });
    await received.promise;
    let settled = false;
    const waiting = game.evaluateHandle(waitForVisibleGameImages).then(value => { settled = true; return value; });
    await game.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)));
    assert.equal(settled, false);
    delayed.writeHead(200, { 'content-type': 'image/png' }); delayed.end(bytes);
    const ready = await waiting;
    try { assert.equal((await ready.evaluate(value => value.verify())).images[0].naturalWidth, 16); }
    finally { await ready.dispose(); }
    const actual = await sharp(await page.screenshot({ scale: 'css' })).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const index = (76 * actual.info.width + 16) * 4;
    assert.deepEqual([...actual.data.subarray(index, index + 4)], [177, 41, 48, 255]);
    await game.setContent(markup('/ok.png'), { waitUntil: 'domcontentloaded' });
    await game.locator('#hero').evaluate(async node => {
      await node.decode(); const decode = node.decode.bind(node);
      node.decode = async () => { await decode(); const current = node.cloneNode(); await current.decode();
        node.replaceWith(current); throw new Error('old node detached'); };
    });
    const replacement = await game.evaluateHandle(waitForVisibleGameImages);
    try { assert.equal((await replacement.evaluate(value => value.verify())).images[0].naturalWidth, 16); }
    finally { await replacement.dispose(); }
    await game.setContent(markup('/broken.png'), { waitUntil: 'domcontentloaded' });
    await assert.rejects(game.evaluateHandle(waitForVisibleGameImages), /image decode failed/);
    await game.setContent(markup('/ok.png'), { waitUntil: 'domcontentloaded' });
    await game.locator('#hero').evaluate(async node => { await node.decode(); const decode = node.decode.bind(node);
      node.decode = async () => { await decode(); window.K.game.current.data.progress = 1; }; });
    await assert.rejects(game.evaluateHandle(waitForVisibleGameImages), /phase changed/);
  } catch (error) {
    await page?.screenshot({ path: process.env.MIRA_TASK_TMPDIR + '/game-image-fixture-error.png' }).catch(() => {});
    throw error;
  } finally {
    if (delayed && !delayed.writableEnded) delayed.end();
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
  }
});
