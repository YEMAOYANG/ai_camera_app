import { createHash } from 'node:crypto';
import { measureVisibleElement } from './student_viewport_measurement.mjs';

const schemaVersion = 'mira.courseware.teaching-target-visibility.v1';
const canonical = value => Array.isArray(value) ? value.map(canonical)
  : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort()
    .map(key => [key, canonical(value[key])])) : value;
export const teachingActionSha256 = value => createHash('sha256')
  .update(JSON.stringify(canonical(value))).digest('hex');

/** Associate authored targets with an unambiguous source phase, never a guessed world. */
export function planTeachingTargetVisibility(scene) {
  const actions = Array.isArray(scene?.actions) ? scene.actions : [];
  const states = actions.map((action, index) => ({ action, index }))
    .filter(({ action }) => action.type === 'widget_setState');
  const select = predicate => states.filter(({ action }) => predicate(action));
  const prepares = select(a => a.state?.demo === true && a.state.pause === true && (a.state.level ?? 1) === 1);
  const releases = select(a => a.waitForDemoResult === true && a.state?.pause === false
    && a.state.demo === undefined && a.state.level === undefined && !a.state.restart);
  // The original plain release already unpauses the first demo. K.onState
  // retains that value when the following level-1 reset omits pause; only an
  // omitted value or explicit false has that legal meaning here.
  const handoffs = select(a => a.state?.demo === false && a.state.level === 1
    && (a.state.pause === undefined || a.state.pause === false)
    && Object.keys(a.state).every(key => ['demo', 'level', 'pause'].includes(key)));
  const sequence = prepares.length === 1 && releases.length === 1 && handoffs.length === 1
    && prepares[0].index < releases[0].index && releases[0].index < handoffs[0].index
    ? { prepare: prepares[0], release: releases[0], handoff: handoffs[0] } : null;
  const uniqueIds = actions.every(a => typeof a.id === 'string' && a.id)
    && new Set(actions.map(a => a.id)).size === actions.length;
  const checks = [];
  for (const [index, action] of actions.entries()) {
    if (!['widget_highlight', 'widget_annotation', 'widget_reveal'].includes(action.type)) continue;
    let phase = null, reason = null;
    if (!uniqueIds || typeof scene?.id !== 'string') reason = 'source_action_scope_not_unique';
    else if (!sequence) reason = 'authored_first_demo_sequence_not_unambiguous';
    else if (index <= sequence.prepare.index) reason = 'target_before_known_prepare';
    else if (states.some(s => s.index > sequence.prepare.index && s.index <= index
      && !Object.values(sequence).some(known => known.index === s.index))) reason = 'unclassified_source_state';
    else phase = index < sequence.release.index ? 'initial'
      : index < sequence.handoff.index ? 'first-result' : 'handoff';
    if (action.type !== 'widget_highlight') reason = 'operation_requires_its_own_execution_witness';
    if (typeof action.target !== 'string' || !action.target.trim()) reason = 'target_selector_missing';
    const following = actions.slice(index + 1).find(a => a.type === 'speech');
    checks.push({ sceneId: scene.id, sceneSha256: teachingActionSha256(scene), actionId: action.id,
      actionOrdinal: index + 1, actionSha256: teachingActionSha256(action), type: action.type,
      target: action.target ?? null, phase, status: reason ? 'pending' : 'ready', reason,
      followingSpeechId: following?.id ?? null,
      sourceStates: sequence ? Object.fromEntries(Object.entries(sequence).map(([key, item]) =>
        [key, { id: item.action.id, ordinal: item.index + 1, sha256: teachingActionSha256(item.action) }])) : null });
  }
  return { schemaVersion, sceneId: scene?.id ?? null, checks };
}

function observedPhase(state) {
  if (!state || state.level !== 0) return null;
  if (state.auto === true && state.autoLoop === true && state.state === 'play'
      && state.paused === true && state.progress === 0) return 'initial';
  if (state.auto === true && state.autoLoop === true && state.state === 'between'
      && state.progress > 0 && state.firstDemoObserved === true) return 'first-result';
  if (state.auto === false && state.state === 'play' && state.paused === false
      && state.progress === 0 && state.score === 0 && Array.isArray(state.stars) && state.stars.length === 0) return 'handoff';
  return null;
}

const rect = value => value && ['left', 'top', 'width', 'height'].every(key => Number.isFinite(value[key]));
export function summarizeTeachingTargetVisibility(check, witness = {}) {
  const base = { schemaVersion, sceneId: check.sceneId, actionId: check.actionId,
    actionOrdinal: check.actionOrdinal, actionSha256: check.actionSha256, target: check.target,
    phase: check.phase, mode: 'private-source-action-geometry-only', formalVoicedG6: false,
    actualStudentAcceptance: false, semanticReview: 'human interpretation of the actual entity/PNG still required' };
  const result = (status, reason) => ({ ...base, status, passed: status === 'observed', reason,
    witness: structuredClone(witness) });
  if (check.status !== 'ready') return result('pending', check.reason ?? 'source_phase_pending');
  if (witness.iframeTitle !== `Interactive Scene ${check.sceneId}`) return result('failed', 'current_scene_mismatch');
  if (!Number.isFinite(witness.before?.timeOriginMs) || !Number.isFinite(witness.after?.timeOriginMs))
    return result('pending', 'document_epoch_not_observed');
  if (witness.before.timeOriginMs !== witness.after.timeOriginMs) return result('failed', 'frame_document_changed');
  if (observedPhase(witness.before) !== check.phase || observedPhase(witness.after) !== check.phase)
    return result('pending', 'authored_phase_not_observed');
  if (witness.targetCount !== 1) return result('failed', witness.targetCount === 0 ? 'target_missing' : 'target_not_unique');
  if (witness.highlightPresent !== true) return result('pending', 'authored_highlight_not_observed');
  if (witness.measurementError) return result('failed', witness.measurementError);
  const { bounds, visible } = witness.geometry ?? {};
  if (!rect(bounds) || !rect(visible) || bounds.width <= 0 || bounds.height <= 0
      || visible.width <= 0 || visible.height <= 0) return result('failed', 'target_has_no_visible_geometry');
  // Same geometric tolerance as the existing student viewport profile. This is
  // not a minimum touch-size rule: a teacher anchor is not a button.
  if (['left', 'top', 'width', 'height'].some(key => Math.abs(bounds[key] - visible[key]) > .5))
    return result('failed', 'target_clipped_by_viewport_or_ancestor');
  return result('observed', null);
}

function readTeachingTargetStage() {
  const game = window.K?.game?.current;
  return { timeOriginMs: performance.timeOrigin, state: game?.state, level: game?.level,
    auto: game?.auto, autoLoop: game?.autoLoop, paused: game?.paused,
    progress: game?.data?.progress, score: game?.data?.total, stars: game?.stars?.slice(),
    firstDemoObserved: window.K?.log?.includes('demo:action:1') === true };
}

/** Read only. The private caller must execute the actual frozen highlight first. */
export async function observeTeachingTargetVisibility(frame, check, { frames } = {}) {
  if (check.status !== 'ready') return summarizeTeachingTargetVisibility(check);
  if (!Array.isArray(frames)) return { ...summarizeTeachingTargetVisibility({ ...check, status: 'pending',
    reason: 'ancestor_projection_not_available' }), frameProjection: 'not-observed' };
  const owner = await frame.frameElement();
  let iframeTitle;
  try { iframeTitle = await owner.getAttribute('title'); } finally { await owner.dispose(); }
  const before = await frame.evaluate(readTeachingTargetStage);
  const target = frame.locator(check.target), targetCount = await target.count();
  let geometry, measurementError, highlightPresent = false;
  if (targetCount === 1) {
    highlightPresent = await target.evaluate(node => node.classList.contains('teach-hl'));
    try { geometry = await measureVisibleElement(target, frames); }
    catch (error) { measurementError = error.message.split('\n')[0]; }
  }
  const after = await frame.evaluate(readTeachingTargetStage);
  return summarizeTeachingTargetVisibility(check,
    { iframeTitle, before, after, targetCount, highlightPresent, geometry, measurementError });
}
