import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { embedTextbookSceneMedia } from '../../../openmaic-runtime/gateway/src/server.mjs';
import { observeGuidedSceneResponses, proveGuidedSceneMedia, requireGuidedTouchTarget } from '../guided_media_transport.mjs';

const origin = 'http://127.0.0.1:12345';
const classroomId = 'classroom';
const sceneId = 'guided';
const url = '/api/classroom?id=classroom&scene=guided';
const mimeType = 'audio/wav';
const path = '/package/media.wav';
const digest = bytes => createHash('sha256').update(bytes).digest('hex');

async function fixture({ size = 2 * 1024 * 1024, deliveredScene = sceneId, runtimeHash, finish = true, browser = true, validBody = true } = {}) {
  const server = new EventEmitter();
  const page = new EventEmitter();
  const options = { origin, classroomId, sceneId };
  const observed = observeGuidedSceneResponses(server, page, options);
  const bytes = Buffer.alloc(size, 42);
  const sha256 = digest(bytes);
  const html = embedTextbookSceneMedia(`<audio src="${path}"></audio>`, [{ path, mimeType, base64: bytes.toString('base64') }]);
  const body = JSON.stringify({ success: true, scene: { id: deliveredScene, content: { html } } });
  const response = Object.assign(new EventEmitter(), {
    statusCode: 200,
    getHeader: () => 'application/json',
    end() { if (finish) response.emit('finish'); },
  });
  server.emit('request', { method: 'GET', url }, response);
  response.end(validBody ? body : undefined);
  if (browser) page.emit('requestfinished', {
    url: () => origin + url,
    method: () => 'GET',
    response: async () => ({ status: () => 200, headers: () => ({ 'content-type': 'application/json' }) }),
  });
  return { body, prove: () => proveGuidedSceneMedia(observed, { sceneId,
    sources: { original: { path, sha: sha256 } },
    runtimeMedia: { original: { bytes: size, sha256: runtimeHash ?? sha256 } } }) };
}

test('replays the actual large Gateway JSON without borrowing the browser response buffer', async () => {
  const f = await fixture({ size: 14_246_146 });
  assert.ok(Buffer.byteLength(f.body) > 18 * 1024 * 1024);
  const result = await f.prove();
  assert.equal(result.responseSha256, digest(f.body));
  assert.equal(result.media.original.byteSize, 14_246_146);
});
test('fails closed on wrong scene, wrong media, missing finish or unreadable body', async () => {
  await assert.rejects((await fixture({ deliveredScene: 'different' })).prove(), /Unexpected scene/);
  await assert.rejects((await fixture({ runtimeHash: 'wrong' })).prove(), /byte mismatch/);
  await assert.rejects((await fixture({ finish: false })).prove(), /diagnostics":\[\]/);
  await assert.rejects((await fixture({ browser: false })).prove(), /No matching completed browser/);
  await assert.rejects((await fixture({ validBody: false })).prove(), /bounded JSON body/);
});

test('the guided touch gate independently rejects small, clipped and partial-chain hits', () => {
  const pass = { visible: { width: 44, height: 44 }, samplePoints: Array(9).fill({ x: 1, y: 1 }), samplePointsHit: true };
  assert.equal(requireGuidedTouchTarget(pass), pass);
  for (const failure of [{ ...pass, visible: { width: 43.9, height: 44 } },
    { ...pass, visible: { width: 44, height: 30 } }, { ...pass, samplePoints: pass.samplePoints.slice(1) },
    { ...pass, samplePointsHit: false }]) assert.throws(() => requireGuidedTouchTarget(failure), /44px or blocked/);
});
