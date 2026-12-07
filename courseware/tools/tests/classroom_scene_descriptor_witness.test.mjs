import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { observeClassroomSceneDescriptor } from '../classroom_scene_descriptor_witness.mjs';

const origin = 'http://127.0.0.1:12345';
const classroomId = 'tbpub_cafebabe0123456789abcdef';
const sceneId = 'scene-game';
const path = `/api/classroom?id=${classroomId}&scene=${sceneId}`;
const href = origin + path;
const contentType = 'application/json; charset=utf-8';
const expected = { schemaVersion: 'mira.textbook.student-activity-controls.v1',
  releaseSha256: 'e'.repeat(64), contentSha256: 'f'.repeat(64), template: 'wordBubbles', version: 1 };

function fixture() {
  const server = new EventEmitter();
  const page = new EventEmitter();
  const observed = observeClassroomSceneDescriptor(server, page, { origin, classroomId, sceneId });
  const completeGateway = (body, { url = path, status = 200, finish = true, type = contentType } = {}) => {
    const response = Object.assign(new EventEmitter(), {
      statusCode: status,
      getHeader: () => type,
      end(sent) {
        assert.equal(sent, body, 'the observer must forward the original response argument');
        if (finish) response.emit('finish');
      },
    });
    server.emit('request', { method: 'GET', url }, response);
    response.end(body);
  };
  const completeBrowser = ({ url = href, status = 200, method = 'GET', type = contentType } = {}) => {
    page.emit('requestfinished', { url: () => url, method: () => method,
      response: async () => ({ status: () => status, headers: () => ({ 'content-type': type }) }) });
  };
  return { completeGateway, completeBrowser, prove: (browserReads = []) => observed.prove(expected, browserReads) };
}

const body = ({ descriptor = expected, id = sceneId, stageId = classroomId, html = '<p>game</p>' } = {}) =>
  JSON.stringify({ success: true, scene: { id, stageId, type: 'interactive', content: { type: 'interactive', html },
    miraStudentActivityControls: descriptor } });

test('binds a real-sized original Gateway body to its completed browser GET', async () => {
  const f = fixture();
  const raw = body({ html: 'a'.repeat(19 * 1024 * 1024) });
  assert.ok(Buffer.byteLength(raw) > 18 * 1024 * 1024);
  f.completeGateway(raw);
  f.completeBrowser();
  const result = await f.prove([{ href, status: 200, jsonError: 'Protocol error: result body was evicted' }]);
  assert.deepEqual(result.descriptor, expected);
  assert.equal(result.responseSha256, createHash('sha256').update(raw).digest('hex'));
  assert.deepEqual(result.browserJsonReads, [{ status: 200, jsonError: 'Protocol error: result body was evicted' }]);
  assert.equal(result.equivalentCompletedGets, 1);
  assert.ok(!JSON.stringify(result).includes(raw));
});

test('rejects missing, wrong-origin and failed browser completions or unfinished Gateway bodies', async () => {
  for (const options of [null, { url: href.replace('12345', '12346') }, { method: 'POST' }, { status: 404 },
    { type: 'text/plain' }]) {
    const f = fixture();
    f.completeGateway(body());
    if (options) f.completeBrowser(options);
    await assert.rejects(f.prove(), /same completed browser scene GET/);
  }
  const f = fixture();
  f.completeGateway(body(), { finish: false });
  f.completeBrowser();
  await assert.rejects(f.prove(), /no finished Gateway scene response/);
});

test('reports the actual and expected descriptor fields and refuses a wrong release, content, or scene', async () => {
  for (const delta of [{ releaseSha256: 'a'.repeat(64) }, { contentSha256: 'b'.repeat(64) },
    { template: 'listenDelivery' }, { version: 2 }, { schemaVersion: 'changed' }]) {
    const f = fixture();
    const actual = { ...expected, ...delta };
    f.completeGateway(body({ descriptor: actual }));
    f.completeBrowser();
    await assert.rejects(f.prove(), error => {
      assert.match(error.message, /fields did not match/);
      assert.deepEqual(error.descriptorWitness.actual, actual);
      assert.deepEqual(error.descriptorWitness.expected, expected);
      return true;
    });
  }
  for (const input of [{ id: 'different' }, { stageId: 'different' }]) {
    const f = fixture();
    f.completeGateway(body(input));
    f.completeBrowser();
    await assert.rejects(f.prove(), /unexpected scene or classroom/);
  }
});

test('fails on an unreadable body or malformed JSON', async () => {
  const invalid = fixture();
  invalid.completeGateway('{');
  invalid.completeBrowser();
  await assert.rejects(invalid.prove(), /JSON cannot be parsed/);
  const oversized = fixture();
  oversized.completeGateway(body({ html: 'a'.repeat(32 * 1024 * 1024) }));
  oversized.completeBrowser();
  await assert.rejects(oversized.prove(), /unreadable or unbounded/);
});

test('allows identical repeated finished GETs and rejects repeated mismatched responses', async () => {
  const a = fixture();
  for (const raw of [body(), body()]) {
    a.completeGateway(raw);
    a.completeBrowser();
  }
  assert.equal((await a.prove()).equivalentCompletedGets, 2);
  const b = fixture();
  for (const raw of [body(), body({ html: '<p>unexpected</p>' })]) {
    b.completeGateway(raw);
    b.completeBrowser();
  }
  await assert.rejects(b.prove(), /do not have identical bytes/);
});
