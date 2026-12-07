// Collector protocol regressions, not a Native or student acceptance receipt.
import assert from 'node:assert/strict';
import test from 'node:test';
import { planTeachingTargetVisibility } from '../teaching_target_visibility.mjs';
import { crossedTeacherHighlightOff, excerptSha256, requestedSpeechCapture,
  validateRequestedSpeechCaptures } from '../authored_action_excerpt.mjs';

function fixture() {
  const scene = { id: 'scene-example', actions: [
    { id: 'prepare', type: 'widget_setState', state: { demo: true, level: 1, pause: true } },
    { id: 'point', type: 'widget_highlight', target: '#entity' },
    { id: 'explain', type: 'speech', text: 'Look at this entity.' },
    { id: 'run', type: 'widget_setState', state: { pause: false }, waitForDemoResult: true },
    { id: 'point-result', type: 'widget_highlight', target: '#result' },
    { id: 'explain-result', type: 'speech', text: 'This is the result.' },
    { id: 'handoff', type: 'widget_setState', state: { demo: false, level: 1 } },
  ] };
  const recordings = [2, 5].map((index, i) => ({ actionId: scene.actions[index].id,
    actionSha256: excerptSha256(scene.actions[index]), kind: 'speech',
    wave: { sha256: String(i + 1).repeat(64) }, pcm: { durationMs: 100 } }));
  const rows = recordings.map((recording, i) => ({ kind: 'audio', clipId: 'clip-' + i,
    fromChild: false, sceneId: scene.id, documentKey: 'native-document', timeOriginMs: 1000,
    epochMs: 1010 + i * 200, initialTime: 0,
    event: { type: 'playing', trusted: true, ms: 10 + i * 200, time: 0,
      duration: .1, muted: false, rate: 1 } }));
  const item = { sceneId: scene.id, originalScene: scene, throughOrdinal: 6,
    speechCaptureSpecs: [
      { speechActionId: 'explain', triggerActionId: 'point', phase: 'authored-highlight', teacherPhase: 'initial' },
      { speechActionId: 'explain-result', triggerActionId: 'point-result', phase: 'authored-highlight', teacherPhase: 'first-result' },
    ] };
  return { scene, recordings, rows, item };
}

for (const explicit of [false, true]) test('a genuine ordered reset accepts ' +
  (explicit ? 'explicit false' : 'omitted pause') + ' without rewriting its state', () => {
  const f = fixture(); if (explicit) f.scene.actions.at(-1).state.pause = false;
  const before = JSON.stringify(f.scene);
  const checks = planTeachingTargetVisibility(f.scene).checks;
  assert.deepEqual(checks.map(c => [c.actionId, c.phase, c.status]),
    [['point', 'initial', 'ready'], ['point-result', 'first-result', 'ready']]);
  for (let i = 0; i < f.rows.length; i++) {
    const spec = requestedSpeechCapture(f.item, f.rows[i], f.rows.slice(0, i + 1), f.recordings, 'native-document');
    assert.equal(spec.speechId, f.recordings[i].actionId);
    assert.equal(spec.teacherPhase, i ? 'first-result' : 'initial');
  }
  assert.equal(JSON.stringify(f.scene), before);
});

for (const [name, mutate] of [
  ['paused handoff', s => { s.actions.at(-1).state.pause = true; }],
  ['null pause', s => { s.actions.at(-1).state.pause = null; }],
  ['numeric pause', s => { s.actions.at(-1).state.pause = 0; }],
  ['string pause', s => { s.actions.at(-1).state.pause = 'false'; }],
  ['wrong level', s => { s.actions.at(-1).state.level = 2; }],
  ['wrong demo', s => { s.actions.at(-1).state.demo = true; }],
  ['extra injected state', s => { s.actions.at(-1).state.world = {}; }],
  ['handoff before release', s => { const h = s.actions.pop(); s.actions.splice(3, 0, h); }],
  ['release before prepare', s => { const r = s.actions.splice(3, 1)[0]; s.actions.unshift(r); }],
  ['duplicate handoff', s => { s.actions.push({ ...s.actions.at(-1), id: 'other-handoff' }); }],
]) test(name + ' cannot become a known first-demo sequence', () => {
  const f = fixture(); mutate(f.scene);
  assert.ok(planTeachingTargetVisibility(f.scene).checks.every(c => c.status === 'pending'));
  assert.throws(() => requestedSpeechCapture(f.item, f.rows[0], f.rows.slice(0, 1),
    f.recordings, 'native-document'));
});

test('omitted pause never relaxes the actual Native document or trusted playing witness', () => {
  for (const mutate of [r => { r.documentKey = 'old-document'; },
    r => { r.fromChild = true; }, r => { r.event.trusted = false; }]) {
    const f = fixture(); mutate(f.rows[0]);
    assert.throws(() => requestedSpeechCapture(f.item, f.rows[0], f.rows.slice(0, 1),
      f.recordings, 'native-document'));
  }
});

test('the original collection error precedes a missing-picture symptom without changing its strings', () => {
  const errors = ['Selected speech has no original teacher highlight', 'Original target was clipped'];
  const before = JSON.stringify(errors), frames = new Map();
  assert.throws(() => validateRequestedSpeechCaptures([{ speechActionId: 'explain' }], frames,
    [], 'document', errors), { message: errors.join('; ') });
  assert.equal(JSON.stringify(errors), before);
  assert.throws(() => validateRequestedSpeechCaptures([{ speechActionId: 'explain' }], frames,
    [], 'document', []), /No picture was captured during requested original speech: explain/);
  assert.equal(validateRequestedSpeechCaptures(undefined, frames, [], 'document', []), true);
});

function offFixture() {
  const f = fixture(), action = f.scene.actions[1], check = planTeachingTargetVisibility(f.scene).checks[0];
  const message = (action, epochMs) => ({ kind: 'native-message', documentKey: 'game-document',
    fromChild: true, sourceIsParent: true, epochMs, message: action.type === 'widget_highlight'
      ? { type: 'HIGHLIGHT_ELEMENT', target: action.target }
      : { type: 'SET_WIDGET_STATE', state: structuredClone(action.state), waitForDemoResult: true } });
  f.item.messages = new Map([['point', message(action, 1100)], ['run', message(f.scene.actions[3], 1300)]]);
  f.item.documentKeys = new Set(['game-document']);
  const raw = { kind: 'highlight-change', target: action.target, highlightClassPresent: false,
    fromChild: true, documentKey: 'game-document', epochMs: 1401,
    state: { documentKey: 'game-document', epochMs: 1400, level: 0, state: 'play',
      auto: true, autoLoop: true, paused: false, progress: 0, score: 0 } };
  return { ...f, action, check, raw };
}

test('a known initial highlight natural off after the exact first-demo release records its phase crossing only', () => {
  const f = offFixture(), before = JSON.stringify(f.raw);
  const decision = crossedTeacherHighlightOff(f.item, f.action, f.raw, f.check);
  assert.equal(decision.observedPhase, 'teacher-running');
  assert.equal(decision.sourceActionId, 'point'); assert.equal(decision.releaseActionId, 'run');
  assert.equal(JSON.stringify(f.raw), before, 'The natural off remains unchanged in the original trace');
  f.raw.state.sceneId = f.item.sceneId; f.raw.state.actionId = f.action.id;
  assert.equal(crossedTeacherHighlightOff(f.item, f.action, f.raw, f.check).observedPhase, 'teacher-running');
  f.raw.state = { ...f.raw.state, state: 'between', progress: 1 };
  assert.equal(crossedTeacherHighlightOff(f.item, f.action, f.raw, f.check).observedPhase, 'teacher-first-result');
});

for (const [name, mutate] of [
  ['highlight-on', f => { f.raw.highlightClassPresent = true; }],
  ['a requested speech event', f => { f.raw.kind = 'audio'; }],
  ['natural off still inside its prepared phase', f => { f.raw.state.paused = true; }],
  ['no observed original release', f => { f.item.messages.delete('run'); }],
  ['release from a non-parent sender', f => { f.item.messages.get('run').sourceIsParent = false; }],
  ['release with a changed state', f => { f.item.messages.get('run').message.state.pause = true; }],
  ['release without the original result wait', f => { delete f.item.messages.get('run').message.waitForDemoResult; }],
  ['release without its state', f => { delete f.item.messages.get('run').message.state; }],
  ['changed action identity', f => { f.item.messages.get('run').actionId = 'other'; }],
  ['changed target', f => { f.raw.target = '#other'; }],
  ['off before release', f => { f.item.messages.get('run').epochMs = 1500; }],
  ['another document', f => { f.raw.documentKey = 'old'; }],
  ['reloaded game state', f => { f.raw.state.documentKey = 'old'; }],
  ['explicit conflicting scene in state', f => { f.raw.state.sceneId = 'scene-other'; }],
  ['explicit conflicting action in state', f => { f.raw.state.actionId = 'other-run'; }],
  ['ambiguous game document', f => { f.item.documentKeys.add('old'); }],
  ['student handoff', f => { f.raw.state.auto = false; f.raw.state.autoLoop = false; }],
  ['another level', f => { f.raw.state.level = 1; }],
  ['unknown/ready phase', f => { f.raw.state.state = 'ready'; }],
  ['unclassified source phase', f => { f.check.status = 'pending'; }],
  ['off for a result highlight', f => { f.check.phase = 'first-result'; }],
]) test(name + ' is not exempted from its existing capture/profile checks', () => {
  const f = offFixture(); mutate(f);
  assert.equal(crossedTeacherHighlightOff(f.item, f.action, f.raw, f.check), null);
});
