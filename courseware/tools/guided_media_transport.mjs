// Observe the private prepublish gateway without buffering its large body in Chromium.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { measureStudentMinimum, measureStudentTarget } from './student_viewport_measurement.mjs';

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const maxBodyBytes = 32 * 1024 * 1024;

export function observeGuidedSceneResponses(server, page, { origin, classroomId, sceneId }) {
  const responses = [];
  const browserResponses = [];
  const matches = url => url.origin === origin && url.pathname === '/api/classroom'
    && url.searchParams.get('id') === classroomId
    && (url.searchParams.size === 1
      || (url.searchParams.size === 2 && url.searchParams.get('scene') === sceneId));
  server.prependListener('request', (request, response) => {
    const url = new URL(request.url, origin);
    if (request.method !== 'GET' || !matches(url)) return;
    const end = response.end;
    response.end = function (body, ...args) {
      response.once('finish', () => {
        const contentType = String(response.getHeader('content-type') ?? '');
        const result = { href: url.href, status: response.statusCode, contentType };
        if (typeof body !== 'string' || Buffer.byteLength(body) > maxBodyBytes) {
          responses.push({ ...result, bodyError: 'Gateway did not finish with a bounded JSON body' });
        } else {
          responses.push({ ...result, body });
        }
      });
      return end.call(this, body, ...args);
    };
  });
  page.on('requestfinished', request => {
    const url = new URL(request.url());
    if (request.method() !== 'GET' || !matches(url)) return;
    browserResponses.push(request.response().then(response => ({ href: url.href, method: request.method(),
      status: response?.status(), contentType: response?.headers()['content-type'] })));
  });
  return { responses, browserResponses };
}

export async function proveGuidedSceneMedia(observation, { sceneId, sources, runtimeMedia }) {
  const browser = await Promise.all(observation.browserResponses);
  const diagnostics = [];
  for (const witness of observation.responses) {
    const { href, status, contentType, body, bodyError } = witness;
    try {
      if (bodyError) throw new Error(bodyError);
      assert.equal(status, 200, 'Gateway scene status');
      assert.match(contentType, /^application\/json(?:;|$)/i, 'Gateway scene content type');
      assert.ok(browser.some(row => row.method === 'GET' && row.href === href && row.status === status
        && row.contentType === contentType), 'No matching completed browser scene GET');
      const json = JSON.parse(body);
      const scene = json.scene ?? json.classroom?.scenes?.find(item => item.id === sceneId);
      assert.ok(json.success === true && scene?.id === sceneId, 'Unexpected scene in Gateway response');
      const html = scene.content?.html ?? '';
      const start = html.indexOf('(function(){const assets=');
      const payloadStart = start + '(function(){const assets='.length;
      const end = html.indexOf(';let page=', payloadStart);
      assert.ok(start >= 0 && end > payloadStart, 'Gateway blob asset manifest absent');
      const assets = JSON.parse(html.slice(payloadStart, end));
      const media = Object.fromEntries(Object.entries(sources).map(([role, source]) => {
        const entries = assets.filter(asset => asset.path === source.path);
        assert.equal(entries.length, 1, 'Gateway asset path must be unique: ' + role);
        const bytes = Buffer.from(entries[0].base64, 'base64');
        const sha256 = digest(bytes);
        assert.ok(sha256 === source.sha && sha256 === runtimeMedia[role]?.sha256
          && bytes.length === runtimeMedia[role]?.bytes, 'Gateway/package/Native byte mismatch: ' + role);
        return [role, { sourcePath: source.path, mediaType: entries[0].mimeType, byteSize: bytes.length, bytesSha256: sha256 }];
      }));
      return { href, status, contentType, method: 'GET', sceneId, responseSha256: digest(body), media };
    } catch (error) {
      diagnostics.push({ href, status, message: error.message });
    }
  }
  throw new Error('No binding from completed Gateway scene GET to Native media: '
    + JSON.stringify({ browser, diagnostics }));
}

export function requireGuidedTouchTarget(geometry) {
  assert.ok(geometry.visible.width >= 44 && geometry.visible.height >= 44
    && geometry.samplePoints.length === 9 && geometry.samplePointsHit === true,
  'Guided control is smaller than 44px or blocked in its iframe chain');
  return geometry;
}

/** Measure real enabled controls in a guided activity on the standard Student Web minimum. */
export async function measureGuidedMediaStudentControls(page, classroom, guided, { requireGesture = false } = {}) {
  const boardSelector = '[data-guided-media-activity]';
  const root = guided.locator(boardSelector);
  const trigger = root.locator(':scope > button[data-media-trigger]');
  const rope = root.locator(':scope > [data-media-gesture]');
  assert.equal(await root.count(), 1);
  assert.equal(await trigger.count(), 1);
  assert.equal(await trigger.isEnabled(), true);
  const count = await rope.count();
  assert.ok(count <= 1 && (!requireGesture || count === 1));
  const profile = await measureStudentMinimum(page, classroom, guided, { boardSelector });
  assert.equal(profile.passed, true, profile.error);
  const measure = async locator => requireGuidedTouchTarget(
    await measureStudentTarget(page, guided, locator, profile.frames));
  return { profile, button: await measure(trigger), ...(count ? { rope: await measure(rope) } : {}) };
}
