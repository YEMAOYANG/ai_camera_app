// A preview can lose access to a large Chromium response body after navigation.
// Use the original private Gateway response only when Chromium completed the same GET.
import { createHash } from 'node:crypto';
import { observeGuidedSceneResponses } from './guided_media_transport.mjs';

const schemaVersion = 'mira.textbook.student-activity-controls.v1';
const sha256 = /^[a-f0-9]{64}$/;
const fields = ['schemaVersion', 'releaseSha256', 'contentSha256', 'template', 'version'];
const maxBodyBytes = 32 * 1024 * 1024;

function sceneUrl(href, { origin, classroomId, sceneId }) {
  try {
    const url = new URL(href);
    return url.origin === origin && url.pathname === '/api/classroom'
      && url.searchParams.size === 2 && url.searchParams.get('id') === classroomId
      && url.searchParams.get('scene') === sceneId;
  } catch {
    return false;
  }
}

function descriptorFields(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return Object.fromEntries(fields.map(key => {
    const item = value[key];
    if (typeof item === 'string') return [key, item.slice(0, 128)];
    return [key, Number.isInteger(item) ? item : null];
  }));
}

function noteBrowserRead(row) {
  const failure = row?.jsonError;
  return { status: Number.isInteger(row?.status) ? row.status : null,
    jsonError: typeof failure === 'string' ? failure.split('\n')[0].slice(0, 180) : null };
}

export function observeClassroomSceneDescriptor(server, page, options) {
  const observed = observeGuidedSceneResponses(server, page, options);
  return {
    prove: (expected, browserReads = []) => proveClassroomSceneDescriptor(
      observed, options, expected, browserReads),
  };
}

export async function proveClassroomSceneDescriptor(observed, options, expected, browserReads = []) {
  const expectedFields = descriptorFields(expected);
  const diagnostics = { sceneId: options.sceneId, expected: expectedFields, actual: null,
    browserJsonReads: browserReads.filter(row => sceneUrl(row?.href, options)).map(noteBrowserRead) };
  function fail(reason) {
    const error = new Error(`Gateway scene descriptor not proven: ${reason}`);
    error.descriptorWitness = { ...diagnostics, reason };
    throw error;
  }
  if (expectedFields?.schemaVersion !== schemaVersion || !sha256.test(expectedFields?.releaseSha256 ?? '')
      || !sha256.test(expectedFields?.contentSha256 ?? '') || typeof expectedFields?.template !== 'string'
      || !/^[A-Za-z][A-Za-z0-9]{0,63}$/.test(expectedFields.template)
      || expectedFields.version !== 1) fail('invalid expected descriptor');

  const requests = observed.responses.filter(response => sceneUrl(response.href, options));
  const browser = (await Promise.allSettled(observed.browserResponses))
    .filter(outcome => outcome.status === 'fulfilled').map(outcome => outcome.value)
    .filter(row => row?.method === 'GET' && sceneUrl(row.href, options));
  diagnostics.gateway = requests.map(({ status, contentType, bodyError }) => ({ status, contentType, bodyError }));
  diagnostics.completedBrowser = browser.map(({ status, contentType }) => ({ status, contentType }));
  if (!requests.length) fail('no finished Gateway scene response');

  const witness = requests[0];
  if (requests.length !== browser.length || browser.some(row => row.href !== witness.href
      || row.status !== witness.status || row.contentType !== witness.contentType)) {
    fail('no unambiguous same completed browser scene GET');
  }
  if (witness.status !== 200 || !/^application\/json(?:;|$)/i.test(witness.contentType)) {
    fail('unexpected Gateway scene status or content type');
  }
  if (requests.some(row => row.bodyError || typeof row.body !== 'string'
      || Buffer.byteLength(row.body) > maxBodyBytes)) fail('unreadable or unbounded Gateway response body');
  if (requests.some(row => row.href !== witness.href || row.status !== witness.status
      || row.contentType !== witness.contentType || row.body !== witness.body)) {
    fail('repeated scene responses do not have identical bytes');
  }

  let payload;
  try { payload = JSON.parse(witness.body); }
  catch { fail('Gateway response JSON cannot be parsed'); }
  const scene = payload?.scene;
  diagnostics.actual = descriptorFields(scene?.miraStudentActivityControls);
  if (payload?.success !== true || scene?.id !== options.sceneId || scene?.stageId !== options.classroomId
      || scene.type !== 'interactive' || scene.content?.type !== 'interactive') {
    fail('unexpected scene or classroom in Gateway response');
  }
  if (!fields.every(key => scene.miraStudentActivityControls?.[key] === expected[key])) {
    fail('Gateway descriptor fields did not match the exact expected release and content');
  }
  return { ...diagnostics, href: witness.href, status: witness.status, method: 'GET',
    responseSha256: createHash('sha256').update(witness.body).digest('hex'),
    descriptor: diagnostics.actual, equivalentCompletedGets: requests.length };
}
