import assert from 'node:assert/strict';
import test from 'node:test';
import { observeTeachingTargetVisibility, planTeachingTargetVisibility,
  summarizeTeachingTargetVisibility } from '../teaching_target_visibility.mjs';

function scene() {
  return { id: 'scene-example', actions: [
    { id: 'prepare', type: 'widget_setState', state: { demo: true, level: 1, pause: true } },
    { id: 'point-first', type: 'widget_highlight', target: '#first' },
    { id: 'explain-first', type: 'speech', text: 'Look at this object.' },
    { id: 'release', type: 'widget_setState', state: { pause: false }, waitForDemoResult: true },
    { id: 'point-result', type: 'widget_highlight', target: '#result' },
    { id: 'explain-result', type: 'speech', text: 'This is the result.' },
    { id: 'handoff', type: 'widget_setState', state: { demo: false, level: 1, pause: false } },
    { id: 'point-child', type: 'widget_highlight', target: '#child' },
  ] };
}
const initial = () => ({ timeOriginMs: 100, level: 0, state: 'play', auto: true,
  autoLoop: true, paused: true, progress: 0, score: 0, stars: [] });
const geometry = () => ({ bounds: { left: 20, top: 30, width: 25, height: 16 },
  visible: { left: 20, top: 30, width: 25, height: 16 } });
function witness() { return { iframeTitle: 'Interactive Scene scene-example', before: initial(), after: initial(),
  targetCount: 1, highlightPresent: true, geometry: geometry() }; }

test('authored phases follow the original three states rather than assuming every target exists initially', () => {
  const plan = planTeachingTargetVisibility(scene());
  assert.deepEqual(plan.checks.map(c => [c.actionId, c.phase]),
    [['point-first', 'initial'], ['point-result', 'first-result'], ['point-child', 'handoff']]);
  assert.ok(plan.checks.every(c => c.status === 'ready' && /^[a-f0-9]{64}$/.test(c.actionSha256)));
});
test('unknown source states, missing waits and non-unique IDs stay pending', () => {
  for (const mutate of [s => { delete s.actions[3].waitForDemoResult; },
    s => s.actions.splice(2, 0, { id: 'unknown', type: 'widget_setState', state: { level: 2 } }),
    s => { s.actions[1].id = 'prepare'; }]) {
    const s = scene(); mutate(s);
    const p = planTeachingTargetVisibility(s);
    assert.ok(p.checks.some(c => c.status === 'pending'));
  }
});
test('reveals/annotations cannot be guessed from a prepared screenshot', () => {
  const s = scene(); s.actions[1].type = 'widget_reveal';
  assert.equal(planTeachingTargetVisibility(s).checks[0].status, 'pending');
});
test('a transparent entity anchor with visible geometry is valid without a made-up 44px teacher threshold', () => {
  const check = planTeachingTargetVisibility(scene()).checks[0];
  const observed = summarizeTeachingTargetVisibility(check, witness());
  assert.equal(observed.passed, true);
  assert.equal(observed.formalVoicedG6, false);
  assert.equal(observed.actualStudentAcceptance, false);
});
for (const [name, mutate, status] of [
  ['missing target', w => { w.targetCount = 0; }, 'failed'],
  ['duplicate target', w => { w.targetCount = 2; }, 'failed'],
  ['hidden target', w => { w.measurementError = 'visual_target_not_visible'; }, 'failed'],
  ['zero-sized target', w => { w.geometry.visible.width = 0; }, 'failed'],
  ['ancestor clipping', w => { w.geometry.visible.width = 12; }, 'failed'],
  ['old scene', w => { w.iframeTitle = 'Interactive Scene other'; }, 'failed'],
  ['a reloaded document', w => { w.after.timeOriginMs++; }, 'failed'],
  ['unapplied original highlight', w => { w.highlightPresent = false; }, 'pending'],
  ['a result target measured during preparation', w => { w.before.paused = false; }, 'pending'],
]) {
  test(name + ' does not pass', () => {
    const check = planTeachingTargetVisibility(scene()).checks[0], w = witness(); mutate(w);
    const result = summarizeTeachingTargetVisibility(check, w);
    assert.equal(result.passed, false); assert.equal(result.status, status);
  });
}
test('a result and a genuine reset have distinct legal phases', () => {
  const checks = planTeachingTargetVisibility(scene()).checks, w = witness();
  w.before = w.after = { ...initial(), state: 'between', paused: false, progress: 1, firstDemoObserved: true };
  assert.equal(summarizeTeachingTargetVisibility(checks[1], w).passed, true);
  assert.equal(summarizeTeachingTargetVisibility(checks[2], w).passed, false);
  w.before = w.after = { ...initial(), auto: false, paused: false };
  assert.equal(summarizeTeachingTargetVisibility(checks[2], w).passed, true);
});
test('read-only measurement reuses the actual ancestor projection and never reads hidden world answers', async () => {
  const check = planTeachingTargetVisibility(scene()).checks[0];
  const node = { async count() { return 1; }, async evaluate(fn) {
    return fn.name === 'readVisibleRect' ? geometry() : true;
  } };
  const frame = { async frameElement() { return { getAttribute: async () => 'Interactive Scene scene-example', dispose: async () => {} }; },
    locator() { return node; }, async evaluate() { return initial(); } };
  const result = await observeTeachingTargetVisibility(frame, check, { frames: [
    { childViewport: [100, 100], contentBox: { left: 0, top: 0, width: 100, height: 100 },
      visibleContentBox: { left: 0, top: 0, width: 30, height: 100 } },
  ] });
  assert.equal(result.passed, false);
  assert.equal(result.reason, 'target_clipped_by_viewport_or_ancestor');
});
