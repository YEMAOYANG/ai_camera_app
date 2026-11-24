import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdtemp, readFile, statfs, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import test from 'node:test';
import { beginNaturalTraceCapture, saveTraceStream, traceScreenshotFrames } from '../trace_compositor.mjs';

const root = process.env.MIRA_TASK_TMPDIR;
assert.ok(root && path.isAbsolute(root), 'Run these diagnostics with tools/task_tmp.py');
const workspace = name => mkdtemp(path.join(root, name + '-'));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=', 'base64');
const event = (ts, extra = {}) => ({ name: 'Screenshot', cat: 'disabled-by-default-devtools.screenshot',
  ts, pid: 7, tid: 8, args: { snapshot: pixel.toString('base64') }, ...extra });

function streamSession(bytes) {
  let offset = 0, closed = false;
  return { get closed() { return closed; }, async send(method, params) {
    if (method === 'IO.close') { closed = true; return {}; }
    assert.equal(method, 'IO.read');
    const chunk = bytes.subarray(offset, offset + params.size); offset += chunk.length;
    const base64Encoded = offset % 524288 === 0;
    return { data: chunk.toString(base64Encoded ? 'base64' : 'utf8'), base64Encoded, eof: offset >= bytes.length };
  } };
}

test('a stream larger than 32MiB retains every original byte and its EOF', async () => {
  const source = Buffer.concat([Buffer.from('{"traceEvents":[],"padding":"'), Buffer.alloc(40 * 1024 ** 2, 120), Buffer.from('"}')]);
  const session = streamSession(source), result = await saveTraceStream(session, 'owned', await workspace('large-stream'));
  assert.equal(result.complete, true); assert.equal(result.bytes, source.length);
  assert.equal(result.sha256, hash(source)); assert.equal(hash(await readFile(result.file)), hash(source));
  assert.equal(session.closed, true);
});

test('limited streams retain an inspectable prefix instead of dropping collected evidence', async () => {
  const source = Buffer.alloc(2048, 120), session = streamSession(source), directory = await workspace('limited-stream');
  let failure;
  try { await saveTraceStream(session, 'owned', directory, { limit: 1024 }); } catch (error) { failure = error; }
  assert.match(failure.message, /prefix retained/);
  assert.deepEqual({ bytes: failure.traceArtifact.bytes, complete: failure.traceArtifact.complete }, { bytes: 1024, complete: false });
  assert.equal(failure.traceArtifact.sha256, hash(source.subarray(0, 1024)));
  assert.equal(hash(await readFile(failure.traceArtifact.file)), failure.traceArtifact.sha256);
  assert.equal(session.closed, true);
});

test('original screenshot timestamps and bytes are kept without synthesizing missing frames', () => {
  const frames = traceScreenshotFrames([event(100000), { name: 'unrelated' }, event(133333)], 1700000000000);
  assert.deepEqual(frames.map(frame => frame.ms), [1700000000100, 1700000000133.333]);
  assert.equal(frames.length, 2); assert.equal(frames[0].sha256, hash(pixel));
  assert.equal(frames[0].data, pixel.toString('base64')); assert.equal(frames[0].format, 'png');
});

test('invalid clocks, byte substitutes, reordered frames and an exceeded budget are rejected', () => {
  assert.throws(() => traceScreenshotFrames([event(1)], NaN), /measured clock/);
  assert.throws(() => traceScreenshotFrames([event(1, { args: { snapshot: 'https://example.invalid/image.png' } })], 0), /original screenshot/);
  assert.throws(() => traceScreenshotFrames([event(2), event(1)], 0), /increase/);
  assert.throws(() => traceScreenshotFrames([event(1), event(2)], 0, { limit: 1 }), /budget/);
  assert.throws(() => traceScreenshotFrames([event(1, { args: { snapshot: Buffer.from('not pixels').toString('base64') } })], 0), /PNG or JPEG/);
  assert.deepEqual(traceScreenshotFrames([event(1, { cat: 'cc' })], 0), []);
});

test('a browser with multiple pages is refused before any trace command', async () => {
  const context = { browser: () => ({ contexts: () => [context] }), pages: () => [{}, {}] };
  const directory = await workspace('binding');
  await assert.rejects(() => beginNaturalTraceCapture({ context: () => context }, { workspace: directory }), /one page/);
});

function cueWav() {
  const samples = 16000 / 2, bytes = Buffer.alloc(44 + samples * 2);
  bytes.write('RIFF'); bytes.writeUInt32LE(bytes.length - 8, 4); bytes.write('WAVEfmt ', 8);
  bytes.writeUInt32LE(16, 16); bytes.writeUInt16LE(1, 20); bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(16000, 24); bytes.writeUInt32LE(32000, 28); bytes.writeUInt16LE(2, 32); bytes.writeUInt16LE(16, 34);
  bytes.write('data', 36); bytes.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i++) bytes.writeInt16LE(Math.round(Math.sin(i / 16000 * 2 * Math.PI * 220) * 800), 44 + i * 2);
  return bytes;
}

test('natural screenshots bind real nested pixels to real playing within the existing frame window',
  { skip: process.env.MIRA_TRACE_BROWSER_TEST !== '1', timeout: 20000 }, async () => {
    const disk = await statfs(root); assert.ok(disk.bavail * disk.bsize >= 5 * 1024 ** 3, 'Browser floor below 5GiB');
    const { chromium } = await import('../../../student-web/node_modules/playwright/index.mjs');
    const require = createRequire(new URL('../../../student-web/package.json', import.meta.url)), sharp = require('sharp');
    const child = '<style>body{margin:0}canvas{display:block}</style><canvas width="640" height="300"></canvas><script>' +
      'const c=document.querySelector("canvas"),x=c.getContext("2d");let n=0;' +
      'function frame(){n++;x.fillStyle=n<30?"#b83030":"#2066cc";x.fillRect(0,0,640,300);' +
      'x.fillStyle="#ffffff";x.fillRect((n*4)%600,10,20,20);' +
      'if(n===30)parent.postMessage({result:true},"*");requestAnimationFrame(frame)}' +
      'addEventListener("message",e=>{if(e.data.start)frame()});</script>';
    const html = '<style>body{margin:0}header{height:60px}iframe{width:640px;height:300px;border:0;display:block}</style>' +
      '<header><button id="start">Start fixture</button></header><iframe src="/child"></iframe><script>' +
      'const audio=new Audio("/cue.wav");window.__fixture={};audio.addEventListener("playing",e=>{if(e.isTrusted)window.__fixture.playing=performance.timeOrigin+performance.now()});' +
      'audio.addEventListener("ended",e=>{if(e.isTrusted)window.__fixture.ended=true});' +
      'document.querySelector("button").onclick=()=>document.querySelector("iframe").contentWindow.postMessage({start:true},"*");' +
      'addEventListener("message",e=>{if(e.data.result)requestAnimationFrame(()=>requestAnimationFrame(()=>audio.play().catch(e=>window.__fixture.error=e.message)))});</script>';
    const server = createServer((request, response) => {
      if (request.url === '/cue.wav') { response.writeHead(200, { 'content-type': 'audio/wav' }); response.end(cueWav()); }
      else { response.writeHead(200, { 'content-type': 'text/html' }); response.end(request.url === '/child' ? child : html); }
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    let browser, capture;
    try {
      browser = await chromium.launch({ channel: 'chrome' });
      const context = await browser.newContext({ viewport: { width: 640, height: 360 }, hasTouch: true });
      const page = await context.newPage(); await page.goto('http://127.0.0.1:' + server.address().port);
      capture = await beginNaturalTraceCapture(page, { workspace: await workspace('browser'), screenshotMaxCount: 120 });
      await page.getByRole('button', { name: 'Start fixture', exact: true }).tap();
      await page.waitForFunction(() => window.__fixture.ended || window.__fixture.error, null, { timeout: 8000, polling: 50 });
      const cue = await page.evaluate(() => window.__fixture); assert.equal(cue.error, undefined);
      const result = await capture.close(); capture = undefined;
      assert.equal(result.diagnostics.complete, true); assert.ok(result.frames.length > 2, 'Natural screenshots missing');
      const before = result.frames.filter(frame => frame.ms < cue.playing).at(-1), after = result.frames.find(frame => frame.ms >= cue.playing);
      assert.ok(before && after, 'Original screenshots do not bracket playing');
      console.log(JSON.stringify({ diagnosticFixtureOnly: true, frames: result.frames.length,
        beforeMs: before.ms - cue.playing, afterMs: after.ms - cue.playing,
        windowMs: after.ms - before.ms, dataLoss: result.diagnostics.dataLossOccurred,
        rawSha256: result.diagnostics.raw.sha256 }));
      for (const [phase, frame] of [['before', before], ['after', after]]) {
        await writeFile(path.join(root, 'natural-' + phase + '.' + frame.format), Buffer.from(frame.data, 'base64'));
        const image = sharp(Buffer.from(frame.data, 'base64')), info = await image.metadata();
        assert.deepEqual([info.width, info.height], [640, 360]);
        const color = await image.extract({ left: 320, top: 220, width: 1, height: 1 }).removeAlpha().raw().toBuffer();
        assert.ok(color[2] > color[0] + 60, 'Actual result pixels must be blue before and after playing');
      }
      assert.ok(after.ms - before.ms <= 1000 / 30 + .6, 'Natural screenshots exceed the original compositor window');
    } finally {
      await capture?.close().catch(() => {}); await browser?.close();
      await new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });
    }
  });
