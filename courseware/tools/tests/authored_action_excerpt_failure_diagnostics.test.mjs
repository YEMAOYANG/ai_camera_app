// Pure diagnostic contract checks; these create no browser or student evidence.
import assert from 'node:assert/strict';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { readParentHitSamples, measureStudentTarget } from '../student_viewport_measurement.mjs';
import { captureFailureContext, bindFailureDiagnosticTrace, crossedQueuedTeacherHighlightOff,
  crossedTeacherHighlightOff, excerptSha256 } from '../authored_action_excerpt.mjs';
import { planTeachingTargetVisibility } from '../teaching_target_visibility.mjs';

const plain = value => JSON.parse(JSON.stringify(value));
function parentFixture(blocked = true) {
  const style = { display: 'block', visibility: 'visible', opacity: '1', pointerEvents: 'auto',
    position: 'absolute', zIndex: '3', overflowX: 'hidden', overflowY: 'hidden', transform: 'none' };
  Object.defineProperty(style, 'backgroundImage', { get() { throw new Error('URL must not be read'); } });
  const node = (tagName, id, className) => {
    const value = { tagName, id, className, getBoundingClientRect: () => ({ left: 20, top: 30, width: 100, height: 100 }) };
    for (const key of ['textContent', 'innerHTML', 'src', 'dataset', 'token']) {
      Object.defineProperty(value, key, { get() { throw new Error('Sensitive field read: ' + key); } });
    }
    value.getAttribute = () => { throw new Error('Arbitrary attributes must not be read'); };
    return value;
  };
  const owner = node('IFRAME', 'game-frame', 'frame normal');
  const overlay = node('DIV', 'token-secret', 'overlay https://private.invalid secret-token');
  let calls = 0, clock = 0;
  const context = { performance: { timeOrigin: 1000, now: () => ++clock },
    document: { elementFromPoint: () => blocked && ++calls === 1 ? overlay : owner },
    getComputedStyle: () => style };
  return { owner, context, evaluate: args => runInNewContext('(' + readParentHitSamples + ')(owner,args)',
    { ...context, owner, args }) };
}
const points = Array.from({ length: 9 }, (_, i) => ({ x: 30 + i, y: 40 + i }));

test('failed parent hit captures nine whitelisted objects and no text, URL or token', () => {
  const f = parentFixture(), result = plain(f.evaluate({ points, diagnostics: true }));
  assert.equal(result.samples.length, 9);
  assert.equal(result.samples[0].hit, false);
  assert.equal(result.samples[0].observed.tag, 'div');
  assert.equal(result.samples[0].observed.id, null);
  assert.deepEqual(result.samples[0].observed.classes, ['overlay']);
  assert.deepEqual(Object.keys(result.samples[0].observed).sort(), ['classes', 'id', 'rect', 'styles', 'tag']);
  assert.equal(result.startedEpochMs, 1001);
  assert.equal(result.endedEpochMs, 1002);
  assert.doesNotMatch(JSON.stringify(result), /private\.invalid|secret-token|textContent|innerHTML|backgroundImage/);
});

test('default hits and successful diagnostic mode retain their original boolean-array shape', () => {
  assert.deepEqual(plain(parentFixture().evaluate({ points })), [false, true, true, true, true, true, true, true, true]);
  assert.deepEqual(plain(parentFixture(false).evaluate({ points, diagnostics: true })), Array(9).fill(true));
});

test('an unavailable descriptive style never changes the failed hit result', () => {
  const f = parentFixture(); f.context.getComputedStyle = () => { throw new Error('detached style'); };
  const result = plain(f.evaluate({ points, diagnostics: true }));
  assert.equal(result.hits[0], false);
  assert.equal(result.samples[0].observed, null);
});

async function targetMeasurement(diagnostics, blocked) {
  const f = parentFixture(blocked), main = {}, page = { mainFrame: () => main };
  const owner = { evaluate: async (fn, args) => runInNewContext('(' + fn + ')(owner,args)',
    { ...f.context, owner: f.owner, args }), dispose: async () => {} };
  const frame = { frameElement: async () => owner, parentFrame: () => main };
  const locator = { count: async () => 1, evaluate: async () => ({
    bounds: { left: 0, top: 0, width: 100, height: 100 },
    visible: { left: 0, top: 0, width: 100, height: 100 } }) };
  const frames = [{ childViewport: [100, 100], contentBox: { left: 20, top: 30, width: 100, height: 100 },
    visibleContentBox: { left: 20, top: 30, width: 100, height: 100 } }];
  return measureStudentTarget(page, frame, locator, frames, undefined,
    { hitLeaf: false, captureParentHitDiagnostics: diagnostics });
}

test('successful measured target bytes remain equal with or without opt-in diagnostics', async () => {
  assert.equal(JSON.stringify(await targetMeasurement(false, false)), JSON.stringify(await targetMeasurement(true, false)));
});

test('a blocked parent still fails and only opt-in adds the failed-hit witness', async () => {
  const old = await targetMeasurement(false, true), diagnostic = await targetMeasurement(true, true);
  assert.equal(old.samplePointsHit, false);
  assert.equal(diagnostic.samplePointsHit, false);
  assert.equal(Object.hasOwn(old, 'parentHitDiagnostics'), false);
  assert.equal(diagnostic.parentHitDiagnostics[0].samples.length, 9);
  assert.equal(diagnostic.parentHitDiagnostics[0].parentLevel, 0);
});

function failureFixture() {
  const action = { id: 'look', type: 'widget_highlight', target: '#object' };
  const item = { sceneId: 'scene', originalScene: { id: 'scene', stageId: 'stage', actions: [action] } };
  const spec = { phase: 'authored-highlight', action, speechId: 'ordinary', check: { phase: 'initial' } };
  const context = captureFailureContext(item, spec);
  return { item, spec, diagnostic: { ...context, stateBefore: { documentKey: 'doc', state: 'play', paused: false },
    profileWindow: { startedEpochMs: 20, endedEpochMs: 30 }, screenshotWindow: { startedEpochMs: 31, endedEpochMs: 35 },
    observationBasis: 'sequential observations, not the same frame' }, trace: [{ kind: 'native-message',
    sourceActionId: action.id, sourceOrdinal: 1, sourceActionSha256: excerptSha256(action),
    bindingBasis: 'matched-frozen-contiguous-order', observed: { documentKey: 'doc', epochMs: 10,
      messageType: 'HIGHLIGHT_ELEMENT', text: 'must not leak', token: 'must not leak', url: 'https://private.invalid' } }] };
}

test('phase failure is associated with its exact original action and actual trace, without rewriting state', () => {
  const f = failureFixture(), d = bindFailureDiagnosticTrace(f.diagnostic, f.trace);
  assert.equal(d.triggerActionId, 'look');
  assert.equal(d.expectedTeacherPhase, 'initial');
  assert.equal(d.stateBefore.paused, false);
  assert.equal(d.actionTraceAssociation.status, 'bound-original-action-observed');
  assert.deepEqual(d.screenshotWindow, { startedEpochMs: 31, endedEpochMs: 35 });
  assert.doesNotMatch(JSON.stringify(d), /must not leak|private\.invalid/);
});

test('wrong frozen scene or action cannot manufacture a diagnostic binding', () => {
  const f = failureFixture();
  assert.throws(() => captureFailureContext({ ...f.item, sceneId: 'other' }, f.spec), /Diagnostic scene/);
  assert.throws(() => captureFailureContext(f.item, { ...f.spec, action: { ...f.spec.action, target: '#wrong' } }), /Diagnostic action/);
});

test('future actions and a conflicting document are never reported as actual action context', () => {
  const f = failureFixture(); f.trace[0].observed.epochMs = 40;
  assert.equal(bindFailureDiagnosticTrace(f.diagnostic, f.trace).actionTraceAssociation.actualTracePrefixLastActions.length, 0);
  f.trace[0].observed.epochMs = 10; f.trace[0].observed.documentKey = 'other-doc';
  const d = bindFailureDiagnosticTrace(f.diagnostic, f.trace);
  assert.equal(d.actionTraceAssociation.status, 'document-conflict');
  assert.deepEqual(d.actionTraceAssociation.actualTracePrefixLastActions, []);
});

function queuedOffFixture() {
  const scene = { id: 'scene', actions: [
    { id: 'prepare', type: 'widget_setState', state: { demo: true, pause: true, level: 1 } },
    { id: 'point', type: 'widget_highlight', target: '#object' },
    { id: 'ordinary', type: 'speech', text: 'A fixture explanation.' },
    { id: 'run', type: 'widget_setState', waitForDemoResult: true, state: { pause: false } },
    { id: 'result', type: 'speech', text: 'A fixture result.' },
    { id: 'hand', type: 'widget_setState', state: { demo: false, level: 1 } } ] };
  const check = planTeachingTargetVisibility(scene).checks[0], action = scene.actions[1];
  const state = epochMs => ({ documentKey: 'doc', timeOriginMs: 1000, epochMs, state: 'play',
    level: 0, auto: true, autoLoop: true, paused: true, progress: 0, score: 0 });
  const point = { documentKey: 'doc', sourceIsParent: true, epochMs: 1100,
    message: { type: 'HIGHLIGHT_ELEMENT', target: '#object' } };
  const run = { documentKey: 'doc', sourceIsParent: true, epochMs: 1400,
    message: { type: 'SET_WIDGET_STATE', state: { pause: false }, waitForDemoResult: true } };
  const raw = { kind: 'highlight-change', target: '#object', highlightClassPresent: false,
    fromChild: true, documentKey: 'doc', epochMs: 1200, state: state(1199) };
  const item = { sceneId: 'scene', originalScene: scene, documentKeys: new Set(['doc']), invalidations: [],
    messages: new Map([['point', point], ['run', run]]) };
  const spec = { phase: 'authored-highlight', action, speechId: 'ordinary', check, optionalNaturalHighlightOff: raw };
  const diagnostic = { ...captureFailureContext(item, spec), error: 'authored_phase_not_observed',
    stateBefore: state(1250), stateAfterFailure: { ...state(1500), paused: false },
    profileWindow: { startedEpochMs: 1300, endedEpochMs: 1350 },
    screenshotWindow: { startedEpochMs: 1450, endedEpochMs: 1490 }, screenshot: { sha256: 'a'.repeat(64) } };
  const trace = (a, ordinal, kind, epochMs, extra) => ({ sourceActionId: a.id, sourceOrdinal: ordinal,
    sourceActionSha256: excerptSha256(a), kind, observed: { documentKey: 'doc', epochMs, ...extra } });
  const bound = { playback: { passed: true }, actionTrace: [
    { sequence: 2, ...trace(action, 2, 'native-message', 1100, { messageType: 'HIGHLIGHT_ELEMENT' }) },
    { sequence: 4, ...trace(action, 2, 'highlight-change', 1200, { highlightClassPresent: false }) },
    { sequence: 6, ...trace(scene.actions[3], 4, 'native-message', 1400,
      { messageType: 'SET_WIDGET_STATE', state: { pause: false } }) } ] };
  return { item, spec, diagnostic, bound };
}

test('optional natural off that actually crosses the original bound release is not relabelled initial', () => {
  const f = queuedOffFixture();
  assert.equal(crossedTeacherHighlightOff(f.item, f.spec.action, f.spec.optionalNaturalHighlightOff, f.spec.check), null);
  const skip = crossedQueuedTeacherHighlightOff(f.item, f.spec, f.diagnostic, f.bound);
  assert.equal(skip.initialPhaseObserved, false);
  assert.equal(skip.originalOffEpochMs, 1200);
  assert.equal(skip.releaseEpochMs, 1400);
  assert.deepEqual(skip.traceSequences, { highlight: 2, off: 4, release: 6 });
  assert.equal(skip.originalOptionalCaptureError, 'authored_phase_not_observed');
});

const rejectedOff = [
  ['required speech window', f => { f.spec.speechWindow = {}; }],
  ['required highlight on', f => { f.spec.optionalNaturalHighlightOff.highlightClassPresent = true; }],
  ['required handoff role', f => { f.spec.phase = 'original-handoff'; }],
  ['unbound prefix playback', f => { f.bound.playback.passed = false; }],
  ['missing release trace', f => { f.bound.actionTrace.pop(); }],
  ['wrong exact release hash', f => { f.bound.actionTrace.at(-1).sourceActionSha256 = 'wrong'; }],
  ['wrong document', f => { f.diagnostic.stateAfterFailure.documentKey = 'other'; }],
  ['wrong scene', f => { f.spec.optionalNaturalHighlightOff.sceneId = 'other'; }],
  ['another internal level', f => { f.diagnostic.stateAfterFailure.level = 1; }],
  ['not the original waiting release', f => { f.item.messages.get('run').message.waitForDemoResult = false; }],
  ['no actual capture crossing', f => { f.diagnostic.screenshotWindow = { startedEpochMs: 1360, endedEpochMs: 1380 }; }],
  ['a reset or invalidation', f => { f.item.invalidations.push({ reason: 'reset' }); }],
  ['bad image/decode rather than obsolete phase', f => { f.diagnostic.error = 'Image decode failed'; }],
  ['wrong diagnostic action', f => { f.diagnostic.triggerActionId = 'other'; }],
];
for (const [label, mutate] of rejectedOff) test('queued off does not waive ' + label, () => {
  const f = queuedOffFixture(); mutate(f);
  assert.equal(crossedQueuedTeacherHighlightOff(f.item, f.spec, f.diagnostic, f.bound), null);
});
