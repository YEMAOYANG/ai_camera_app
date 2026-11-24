// Optional diagnostic collector. Existing courseware preview/release paths do not import it.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { lstat, open, readFile, realpath } from 'node:fs/promises';
import path from 'node:path';

const screenshotCategory = 'disabled-by-default-devtools.screenshot';
const maximumStreamBytes = 128 * 1024 ** 2;
const digest = bytes => createHash('sha256').update(bytes).digest('hex');

function deadline(promise, milliseconds, label) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(label)), milliseconds);
    promise.then(value => { clearTimeout(timer); resolve(value); }, error => { clearTimeout(timer); reject(error); });
  });
}

async function privateDirectory(directory) {
  assert.ok(typeof directory === 'string' && path.isAbsolute(directory), 'Use an absolute private task directory');
  const resolved = await realpath(directory), info = await lstat(resolved);
  assert.ok(info.isDirectory() && info.uid === process.getuid() && !(info.mode & 0o077), 'Use an owned private task directory');
  return resolved;
}

/** Keep the original stream, including an explicitly incomplete prefix on failure. */
export async function saveTraceStream(session, handle, directory, { limit = maximumStreamBytes } = {}) {
  assert.ok(Number.isSafeInteger(limit) && limit > 0 && limit <= maximumStreamBytes, 'Invalid trace stream limit');
  const file = path.join(await privateDirectory(directory), 'natural-compositor-trace.json');
  const output = await open(file, 'wx', 0o600), hash = createHash('sha256');
  const artifact = { file, bytes: 0, chunks: 0, complete: false };
  try {
    for (;;) {
      const part = await deadline(session.send('IO.read', { handle, size: 262144 }), 10000, 'Trace stream read timed out');
      assert.equal(typeof part.data, 'string', 'Invalid trace stream chunk');
      const bytes = Buffer.from(part.data, part.base64Encoded ? 'base64' : 'utf8');
      const retained = bytes.subarray(0, Math.max(0, limit - artifact.bytes));
      artifact.chunks++;
      if (retained.length) {
        await output.writeFile(retained); hash.update(retained); artifact.bytes += retained.length;
      }
      assert.equal(retained.length, bytes.length, 'Trace stream limit reached; original prefix retained');
      if (part.eof) { artifact.complete = true; break; }
    }
    return artifact;
  } catch (error) {
    error.traceArtifact = artifact;
    throw error;
  } finally {
    artifact.sha256 = hash.digest('hex');
    await output.close();
    await session.send('IO.close', { handle }).catch(() => {});
  }
}

/** Extract original screenshot bytes. This does not establish image meaning or a release pass. */
export function traceScreenshotFrames(events, epochOffsetMs, { limit = 450 } = {}) {
  assert.ok(Array.isArray(events) && Number.isFinite(epochOffsetMs), 'Trace events and a measured clock are required');
  assert.ok(Number.isSafeInteger(limit) && limit > 0 && limit <= 450, 'Invalid screenshot limit');
  const frames = [];
  for (const event of events) {
    if (event.name !== 'Screenshot' || !String(event.cat ?? '').split(',').includes(screenshotCategory)) continue;
    assert.ok(Number.isFinite(event.ts) && event.ts > 0, 'Screenshot has no original trace timestamp');
    const encoded = event.args?.snapshot;
    assert.ok(typeof encoded === 'string' && encoded.length <= 8 * 1024 ** 2
      && /^[A-Za-z0-9+/]+={0,2}$/.test(encoded), 'Invalid original screenshot bytes');
    const bytes = Buffer.from(encoded, 'base64');
    assert.equal(bytes.toString('base64'), encoded, 'Screenshot base64 must be canonical');
    const png = bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    const jpeg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
    assert.ok(png || jpeg, 'Trace screenshot must contain original PNG or JPEG bytes');
    const ms = event.ts / 1000 + epochOffsetMs;
    assert.ok(!frames.length || ms > frames.at(-1).ms, 'Screenshot timestamps must increase');
    assert.ok(frames.length < limit, 'Screenshot count exceeds the requested budget');
    frames.push({ ms, data: encoded, sha256: digest(bytes), format: png ? 'png' : 'jpeg',
      traceTimestampUs: event.ts, pid: event.pid, tid: event.tid, traceId: event.id ?? null });
  }
  return frames;
}

/**
 * Subscribe to Chrome's natural compositor screenshots. No Page.captureScreenshot,
 * beginFrame, animation, DOM mutation, playback command, or CLI import is used.
 * The caller owns the private browser and must close it in its existing finally.
 */
export async function beginNaturalTraceCapture(page, { workspace, screenshotMaxSize = 640,
  screenshotMaxCount = 450 } = {}) {
  const directory = await privateDirectory(workspace), context = page.context(), browser = context.browser();
  assert.ok(browser && browser.contexts().length === 1 && context.pages().length === 1, 'Use a private browser with one page');
  const url = new URL(page.url());
  assert.ok(url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname), 'Use a loopback diagnostic page');
  assert.ok(Number.isSafeInteger(screenshotMaxSize) && screenshotMaxSize >= 64 && screenshotMaxSize <= 800, 'Invalid screenshot size');
  assert.ok(Number.isSafeInteger(screenshotMaxCount) && screenshotMaxCount > 0 && screenshotMaxCount <= 450, 'Invalid screenshot count');
  const source = await page.evaluate(() => ({ url: location.href, timeOrigin: performance.timeOrigin,
    viewport: [innerWidth, innerHeight] }));
  assert.ok(source.viewport.every(n => n > 0 && n <= 800), 'Diagnostic viewport must fit the small-screen limit');
  // ScreenshotRecorder is attached to the page target. A browser-wide tracing
  // session can collect cc/viz events while producing no page screenshots.
  const session = await context.newCDPSession(page), clockSession = await context.newCDPSession(page);
  const diagnostics = { diagnosticOnly: true, source, timestampSource: 'original Tracing Screenshot event microseconds',
    frameSemanticsRequireReview: true, dataLossOccurred: null, complete: false };
  let active = false, closing, complete;
  const finished = new Promise(resolve => { complete = resolve; });
  session.on('Tracing.tracingComplete', complete);
  try {
    await clockSession.send('Performance.enable');
    const before = Date.now(), { metrics } = await clockSession.send('Performance.getMetrics'), after = Date.now();
    const values = new Map(metrics.map(metric => [metric.name, metric.value]));
    assert.ok(Number.isFinite(values.get('NavigationStart')) && Number.isFinite(values.get('Timestamp')), 'Trace clock unavailable');
    diagnostics.epochOffsetMs = source.timeOrigin - values.get('NavigationStart') * 1000;
    diagnostics.clock = { requestEpochMs: before, responseEpochMs: after,
      measuredEpochMs: values.get('Timestamp') * 1000 + diagnostics.epochOffsetMs };
    await session.send('Tracing.start', { transferMode: 'ReturnAsStream', streamFormat: 'json', streamCompression: 'none',
      screenshotMaxSize, screenshotMaxCount,
      traceConfig: { recordMode: 'recordContinuously', traceBufferSizeInKb: 16384,
        enableSampling: false, enableSystrace: false, excludedCategories: ['*'],
        includedCategories: [screenshotCategory] } });
    active = true;
  } catch (error) {
    await Promise.all([session.detach(), clockSession.detach()].map(p => p.catch(() => {})));
    throw error;
  }
  return { diagnostics, close() {
    if (closing) return closing;
    closing = (async () => {
      let sourceError;
      try {
        const current = await page.evaluate(() => ({ url: location.href, timeOrigin: performance.timeOrigin }));
        assert.equal(current.url, source.url, 'Diagnostic page changed');
        assert.equal(current.timeOrigin, source.timeOrigin, 'Diagnostic document changed');
        assert.equal(context.pages().length, 1, 'Diagnostic page binding changed');
      } catch (error) { sourceError = error; }
      try {
        if (active) { await deadline(session.send('Tracing.end'), 10000, 'Trace stop timed out'); active = false; }
        const end = await deadline(finished, 15000, 'Trace completion timed out');
        diagnostics.dataLossOccurred = end.dataLossOccurred;
        assert.ok(end.stream, 'Original trace stream missing');
        diagnostics.raw = await saveTraceStream(session, end.stream, directory);
        const document = JSON.parse(await readFile(diagnostics.raw.file, 'utf8'));
        const frames = traceScreenshotFrames(document.traceEvents, diagnostics.epochOffsetMs, { limit: screenshotMaxCount });
        diagnostics.complete = true;
        if (sourceError) throw sourceError;
        return { frames, diagnostics };
      } finally {
        if (active) await session.send('Tracing.end').catch(() => {});
        await Promise.all([session.detach(), clockSession.detach()].map(p => p.catch(() => {})));
      }
    })();
    return closing;
  } };
}
