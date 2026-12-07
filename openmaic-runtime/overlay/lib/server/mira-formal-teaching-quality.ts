import { assertCourseStorageFileWritable,
  readCourseStorageJson, writeCourseStorageJsonIfRegistered } from './course-storage-registry';
import { visualPredispatchRecovery } from './mira-formal-visual-predispatch';
import { reviewFormalVisualSnapshot } from './mira-formal-visual-review';
import { VISUAL_RUBRIC_VERSION, assertVisualReview, type VisualReviewReceipt } from './mira-formal-visual-contract';
import { mkdir, open, rename } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { Type } from 'typebox';
import type { AgentTool } from '@earendil-works/pi-agent-core';
import type { CourseStore } from './agent-runtime/course-tools';
import type { Scene, Stage } from '@/lib/types/stage';
import {
  MIRA_TEACHING_QUALITY_POLICY, QUALITY_DIMENSIONS, QUALITY_VIEWPORTS, MAX_QUALITY_EVIDENCE_PER_ROW,
  qualityCanonical, qualitySha, qualitySceneText, qualitySnapshot, qualityReviewIdentity,
  type MiraTeachingQualityReceipt, type QualityDimension, type QualityObjective,
  type QualityRenderCheck,
} from './mira-formal-quality-contract';
import { executeMiraCoursewareProvider, MIRA_COURSEWARE_PROVIDER_SCHEMA } from './mira-courseware-provider';
import { inspectFormalScene } from './mira-formal-scene-inspector';
import { prepareMiraFormalRepairSkillContext } from './mira-formal-repair-skills';
import { acquireFormalQualityLock, type QualityLockDeps } from './mira-formal-quality-lock';
import { buildFormalReviewEvidence, decodeFormalReviewEvidence, formalReviewEvidenceSchema } from './mira-formal-review-evidence';
import {
  FORMAL_QUALITY_REVIEW_SYSTEM, FORMAL_QUALITY_REVIEW_PROMPT_VERSION,
} from '@/lib/prompts/mira-formal-quality.v1';
import {
  readInteractionDesignPlan, interactionDesignProbes, buildInteractionDesignReceipt,
  assertInteractionDesignReceipt, INTERACTION_REVIEW_PROMPT_VERSION, INTERACTION_REVIEW_SYSTEM_SUFFIX,
  type InteractionDesignContext, type InteractionDesignReceipt,
} from './mira-formal-interaction-design';
import type { FormalInteractionProbe, FormalSceneInspectionResult } from '@/lib/types/formal-scene-inspection';
import { isPaidBudgetObservationMode } from './mira-paid-budget';
import { getMiraVerifierModelId, getMiraSelectedModelPolicyId, MIRA_PROFESSIONAL_MODEL_POLICY_ID, MIRA_FLASH_CANDIDATE_MODEL_POLICY_ID, MIRA_PRO_CURRENT_FLASH_MODEL_POLICY_ID, type MiraProfessionalModelPolicyId } from './model-routes';
import { assertMiraFormalPlayfulScenes, formalPlayfulReviewInstructions,
  MIRA_FORMAL_PLAYFUL_REVIEW_VERSION, type MiraFormalPlayfulContext } from './mira-formal-playful-policy';

type JsonRecord = Record<string, unknown>;
const object = (value: unknown): value is JsonRecord =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const SHA = /^[0-9a-f]{64}$/;
export interface FormalQualityContext {
  modelPolicyId?: MiraProfessionalModelPolicyId;
  gradeBoundary: JsonRecord;
  selectionPlan: { planSha256: string } & JsonRecord;
  teachingBrief: JsonRecord;
  interactionDesign?: InteractionDesignContext;
  difficultyPolicy?: JsonRecord;
  playfulLearning?: MiraFormalPlayfulContext;
}
export interface FormalQualityInput extends FormalQualityContext {
  stage: Stage; scenes: Scene[]; ownerId: string; sessionId: string;
}
export interface FormalQualityResult {
  status: 'passed' | 'needs_revision'; snapshotSha256: string;
  issues: Array<{ sceneId: string; problem: string; repair: string }>;
  receipt?: MiraTeachingQualityReceipt;
  interactionDesign?: InteractionDesignReceipt;
  /** null means the trusted accounting context disables the cumulative limit. */
  remainingReviewAttempts?: number | null;
  reviewAttemptLimitEnabled?: boolean;
}
interface ReviewReport {
  status: 'passed' | 'needs_revision'; dimensions: QualityDimension[];
  objectives: QualityObjective[]; issues: FormalQualityResult['issues'];
}

// Only these inspector-authored reasons may enter the author-facing tool reply.
// Raw Playwright errors can contain document HTML, URLs or other private data.
const SAFE_BROWSER_PROBE_REASONS = [
  'probe control is disabled',
  'probe control is outside the viewport or covered',
  'probe region is outside the viewport',
  'probe iframe transform is unsupported',
  'probe iframe geometry is unsupported',
  'probe iframe is outside the viewport or covered',
  'probe target absent',
  'probe feedback must be separate from the control',
  'probe action is not a local control',
  'range input required',
  'model element is not visible',
  'diagram must be separate from explanation',
  'teaching graphic too small',
  'numeric output must be a visible number',
  'independent fraction verifier requires SVG rects',
  'fraction mechanism output or SVG geometry is incorrect',
  'exploration states do not change model and explanation',
  'reset does not restore the original model and feedback',
] as const;

/** Diagnostic projection only; existing browser verdicts and receipts are unchanged. */
export function formatFormalBrowserFailure(
  observed: FormalSceneInspectionResult, probes: readonly FormalInteractionProbe[],
): string {
  const failures = observed.probeResults.filter(probe => !probe.passed).slice(0, 3).map(failed => {
    const id = /^[A-Za-z0-9_-]{1,80}$/.test(failed.id) ? failed.id : 'local-probe';
    const reason = SAFE_BROWSER_PROBE_REASONS.find(value => failed.message.includes(value))
      ?? (/\bTimeout\b[^\n]{0,80}\bexceeded\b/i.test(failed.message)
        ? 'probe timed out before the declared state was observed' : 'local probe failed (details withheld)');
    const probe = probes.find(value => value.id === failed.id);
    // These are related local controls/regions, not a claim that each caused the failure.
    const candidates = [probe?.selector, probe?.expect.selector, probe?.exploration?.diagramSelector,
      probe?.exploration?.feedbackSelector, probe?.exploration?.reset.selector,
      ...(probe?.exploration?.states.flatMap(state => state.operations.map(op => op.selector)) ?? [])];
    const selectors = [...new Set(candidates.filter((value): value is string =>
      typeof value === 'string' && /^#[A-Za-z][A-Za-z0-9_-]{0,98}$/.test(value)))].slice(0, 6);
    return `${id}: ${reason}${selectors.length ? `; related selectors: ${selectors.join(', ')}` : ''}`;
  });
  const existing = observed.issues.join('; ') || 'missing render or interaction evidence';
  return `Browser check ${observed.viewport.width}x${observed.viewport.height}: ${[...failures, existing].join('; ')}`.slice(0, 2000);
}

export function parseFormalQualityReview(raw: unknown, input: FormalQualityInput): ReviewReport {
  if (!object(raw) || Object.keys(raw).sort().join(',') !== 'dimensions,issues,objectives,status'
      || !['passed', 'needs_revision'].includes(String(raw.status)) || !Array.isArray(raw.dimensions)
      || !Array.isArray(raw.objectives) || !Array.isArray(raw.issues)) throw new Error('FORMAL_QUALITY_REVIEW_INVALID');
  const snapshot = qualitySnapshot(input.stage, input.scenes);
  const texts = new Map(snapshot.scenes.map((scene) => [scene.id, qualitySceneText(scene)]));
  const validEvidence = (value: unknown, required: boolean) => Array.isArray(value)
    && (!required || value.length > 0) && value.length <= MAX_QUALITY_EVIDENCE_PER_ROW && value.every((item) => object(item)
      && Object.keys(item).sort().join(',') === 'quote,sceneId' && typeof item.sceneId === 'string'
      && typeof item.quote === 'string' && item.quote.length >= 3 && item.quote.length <= 1000
      && texts.get(item.sceneId)?.includes(item.quote));
  const passing = raw.status === 'passed';
  if (raw.dimensions.length !== QUALITY_DIMENSIONS.length
      || new Set(raw.dimensions.map((item) => object(item) ? item.id : null)).size !== QUALITY_DIMENSIONS.length
      || raw.dimensions.some((item) => !object(item)
        || Object.keys(item).sort().join(',') !== 'evidence,id,passed'
        || !QUALITY_DIMENSIONS.includes(item.id as typeof QUALITY_DIMENSIONS[number])
        || typeof item.passed !== 'boolean' || (passing && !item.passed)
        || !validEvidence(item.evidence, passing || item.passed))) throw new Error('FORMAL_QUALITY_DIMENSIONS_INVALID');
  const objectives = input.gradeBoundary.learningObjectives;
  if (!Array.isArray(objectives) || !objectives.length || raw.objectives.length !== objectives.length
      || new Set(raw.objectives.map((item) => object(item) ? item.objectiveIndex : null)).size !== objectives.length
      || raw.objectives.some((item) => !object(item)
        || Object.keys(item).sort().join(',') !== 'evidence,objectiveIndex'
        || !Number.isInteger(item.objectiveIndex) || Number(item.objectiveIndex) < 0
        || Number(item.objectiveIndex) >= objectives.length || !validEvidence(item.evidence, passing)))
    throw new Error('FORMAL_QUALITY_OBJECTIVES_INVALID');
  if ((passing && raw.issues.length !== 0) || (!passing && raw.issues.length === 0)
      || raw.issues.length > 60 || raw.issues.some((item) => !object(item)
        || Object.keys(item).sort().join(',') !== 'problem,repair,sceneId'
        || typeof item.sceneId !== 'string' || (item.sceneId !== '' && !texts.has(item.sceneId))
        || typeof item.problem !== 'string' || !item.problem.trim() || item.problem.length > 2000
        || typeof item.repair !== 'string' || !item.repair.trim() || item.repair.length > 2000))
    throw new Error('FORMAL_QUALITY_ISSUES_INVALID');
  return raw as unknown as ReviewReport;
}

export function formalQualityVerifierModel(input: Pick<FormalQualityContext, 'modelPolicyId'>) {
  const policyId = input.modelPolicyId ?? MIRA_PROFESSIONAL_MODEL_POLICY_ID;
  if (![MIRA_PROFESSIONAL_MODEL_POLICY_ID, MIRA_FLASH_CANDIDATE_MODEL_POLICY_ID, MIRA_PRO_CURRENT_FLASH_MODEL_POLICY_ID].includes(policyId))
    throw new Error('FORMAL_QUALITY_MODEL_POLICY_MISMATCH');
  const selected = getMiraSelectedModelPolicyId() ?? MIRA_PROFESSIONAL_MODEL_POLICY_ID;
  if (selected !== policyId) throw new Error('FORMAL_QUALITY_MODEL_POLICY_MISMATCH');
  return getMiraVerifierModelId(policyId);
}

/** Same pure finalizer for a fresh Provider reply or its explicitly audited saved bytes. */
export function finalizeFormalQualityResponse(
  input: FormalQualityInput,
  response: Pick<Awaited<ReturnType<typeof executeMiraCoursewareProvider>>, 'content' | 'providerRequestIdHash'>,
  observations: FormalSceneInspectionResult[], visualReview?: VisualReviewReceipt,
): FormalQualityResult {
  const reviewModelId = formalQualityVerifierModel(input);
  const snapshot=qualitySnapshot(input.stage,input.scenes), snapshotSha256=qualitySha(snapshot);
  const gradeBoundarySha256=qualitySha(input.gradeBoundary),teachingBriefSha256=qualitySha(input.teachingBrief);
  const selectionPlanSha256=input.selectionPlan.planSha256;
  const playfulContextSha256=input.playfulLearning?qualitySha(input.playfulLearning):undefined;
  assertMiraFormalPlayfulScenes(input.scenes,input.playfulLearning);
  const plan=input.interactionDesign?readInteractionDesignPlan({...input,interactionDesign:input.interactionDesign}):undefined;
  const expected=new Set(snapshot.scenes.flatMap(scene=>QUALITY_VIEWPORTS.map(viewport=>`${scene.id}:${viewport.width}:${viewport.height}`)));
  const seen=new Set<string>();
  const renderChecks:QualityRenderCheck[]=observations.map(o=>{
    const key=`${o.sceneId}:${o.viewport.width}:${o.viewport.height}`;
    const scene=snapshot.scenes.find(scene=>scene.id===o.sceneId);
    if(!expected.has(key)||seen.has(key)||!scene||!o.passed||o.sceneSha256!==qualitySha(scene)
      ||!SHA.test(o.screenshotSha256)||!SHA.test(o.domSha256)||(scene.type==='interactive'&&o.probeCount<1)
      ||(plan&&interactionDesignProbes(plan,scene.id).some(probe=>!o.probeResults.some(r=>r.id===probe.id&&r.passed))))
      throw new Error('FORMAL_QUALITY_RENDER_IDENTITY_MISMATCH');
    seen.add(key);return {sceneId:o.sceneId,sceneSha256:o.sceneSha256,viewport:o.viewport,
      screenshotSha256:o.screenshotSha256,domSha256:o.domSha256,passed:true,probeCount:o.probeCount};
  });
  if(seen.size!==expected.size)throw new Error('FORMAL_QUALITY_RENDER_IDENTITY_MISMATCH');
  if(plan?.schemaVersion==='mira.openmaic.interaction-design-plan.v2') {
    assertVisualReview(visualReview,{snapshotSha256,
      ...(input.modelPolicyId ? { modelPolicyId: input.modelPolicyId } : {}),
      teachingQualityContextSha256:qualitySha({snapshotSha256,gradeBoundarySha256,selectionPlanSha256,teachingBriefSha256}),
      observations:observations.map(o=>({...o,screenshotPath:o.screenshotPath??''}))});
    if(visualReview.status!=='passed')throw new Error('FORMAL_VISUAL_RECEIPT_INVALID');
  }
  const report=parseFormalQualityReview(decodeFormalReviewEvidence(JSON.parse(response.content),buildFormalReviewEvidence(input)),input);
  if(report.status!=='passed')return {status:'needs_revision',snapshotSha256,issues:report.issues};
  if(!SHA.test(response.providerRequestIdHash))throw new Error('FORMAL_QUALITY_PROVIDER_RECEIPT_INVALID');
  const reviewIdentity={snapshotSha256,gradeBoundarySha256,selectionPlanSha256,teachingBriefSha256,renderChecks,
    ...(playfulContextSha256?{playfulContextSha256}:{})};
  const unsigned={schemaVersion:'mira.openmaic.teaching-quality-receipt.v1' as const,
    policyId:MIRA_TEACHING_QUALITY_POLICY.policyId,status:'passed' as const,sessionId:input.sessionId,stageId:input.stage.id,
    gradeBoundarySha256,selectionPlanSha256,teachingBriefSha256,snapshotSha256,
    sceneHashes:snapshot.scenes.map(scene=>({sceneId:scene.id,sceneSha256:qualitySha(scene)})),renderChecks,
    review:{providerId:'deepseek' as const,modelId:reviewModelId,requestIdHash:response.providerRequestIdHash,
      inputSha256:qualityReviewIdentity(reviewIdentity),dimensions:report.dimensions,objectives:report.objectives}};
  const result:FormalQualityResult={status:'passed',snapshotSha256,issues:[],receipt:{...unsigned,receiptSha256:qualitySha(unsigned)}};
  if(plan)result.interactionDesign=buildInteractionDesignReceipt({...input,plan,quality:result.receipt!,observations,...(visualReview?{visualReview}:{})});
  return result;
}

async function save(path: string, value: unknown) {
  if (await writeCourseStorageJsonIfRegistered(path, value)) return;
  const temporary = `${path}.${process.pid}.tmp`;
  const file = await open(temporary, 'w', 0o600);
  try { await file.writeFile(JSON.stringify(value, null, 2)); await file.sync(); }
  finally { await file.close(); }
  await rename(temporary, path);
}

async function readJson(path: string): Promise<unknown | undefined> {
  try { return await readCourseStorageJson(path); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined; throw error; }
}

export interface QualityReviewDeps {
  inspect?: typeof inspectFormalScene;
  provider?: typeof executeMiraCoursewareProvider;
  cacheRoot?: string;
  lockDeps?: QualityLockDeps;
  /** Audio completion may reuse a frozen pass, but must never initiate review work. */
  cachedOnly?: boolean;
  /** Explicit operator recovery of the SAME snapshot rejected before provider dispatch. */
  recheckUnsentBrowserReview?: boolean;
  /** Operator-only, explicitly approved additional review of one frozen snapshot. */
  approvedReviewGrant?: FormalQualityReviewGrant;
}

export interface FormalQualityReviewGrant {
  schemaVersion: 'mira.formal-quality-review-grant.v1';
  grantId: string;
  approvalRef: string;
  sessionId: string;
  stageId: string;
  reviewIdentitySha256: string;
  snapshotSha256: string;
  priorAttemptsSha256: string;
  maxAdditionalReviews: 1;
}

function assertGrantBinding(grant: FormalQualityReviewGrant, identity: JsonRecord, snapshotSha256: string) {
  if (!object(grant) || Object.keys(grant).sort().join(',') !==
      'approvalRef,grantId,maxAdditionalReviews,priorAttemptsSha256,reviewIdentitySha256,schemaVersion,sessionId,snapshotSha256,stageId'
      || grant.schemaVersion !== 'mira.formal-quality-review-grant.v1'
      || !/^[a-zA-Z0-9_-]{1,100}$/.test(grant.grantId)
      || typeof grant.approvalRef !== 'string' || !grant.approvalRef.trim() || grant.approvalRef.length > 500
      || grant.maxAdditionalReviews !== 1 || !SHA.test(grant.priorAttemptsSha256)
      || grant.reviewIdentitySha256 !== qualitySha(identity)
      || grant.sessionId !== identity.sessionId || grant.stageId !== identity.stageId
      || grant.snapshotSha256 !== snapshotSha256)
    throw new Error('FORMAL_QUALITY_REVIEW_GRANT_INVALID');
}

/** Keep every attempt; enforce the cumulative limit outside trusted observation
 * mode. An unchanged snapshot never silently spends another review call. */
export async function reviewFormalCourse(
  input: FormalQualityInput, signal?: AbortSignal, deps: QualityReviewDeps = {},
): Promise<FormalQualityResult> {
  if (signal?.aborted) throw new Error('FORMAL_QUALITY_ABORTED');
  formalQualityVerifierModel(input);
  assertMiraFormalPlayfulScenes(input.scenes, input.playfulLearning);
  const observationMode = await isPaidBudgetObservationMode();
  const remainingAttempts = (count: number) => observationMode ? null
    : Math.max(0, MIRA_TEACHING_QUALITY_POLICY.maxReviewAttempts - count);
  // Tool review and terminal promotion derive the same identity from the frozen brief.
  const frozenDifficulty = input.teachingBrief.difficultyPolicy;
  if (frozenDifficulty !== undefined) {
    if (!object(frozenDifficulty)) throw new Error('FORMAL_QUALITY_DIFFICULTY_INVALID');
    const { policySha256, ...unsigned } = frozenDifficulty;
    if (frozenDifficulty.schemaVersion !== 'mira.learning.difficulty-policy.v1'
      || policySha256 !== qualitySha(unsigned)
      || (input.difficultyPolicy !== undefined && qualitySha(input.difficultyPolicy) !== qualitySha(frozenDifficulty)))
      throw new Error('FORMAL_QUALITY_DIFFICULTY_INVALID');
    input = { ...input, difficultyPolicy: frozenDifficulty };
  } else if (input.difficultyPolicy !== undefined) throw new Error('FORMAL_QUALITY_DIFFICULTY_INVALID');
  const interactionPlan = input.interactionDesign ? readInteractionDesignPlan({
    ...input, interactionDesign: input.interactionDesign,
  }) : undefined;
  const multistate = interactionPlan?.schemaVersion === 'mira.openmaic.interaction-design-plan.v2';
  const reviewPromptVersion = input.playfulLearning ? MIRA_FORMAL_PLAYFUL_REVIEW_VERSION
    : multistate ? 'mira.formal-course-review.v4-multistate-visual' : interactionPlan ? INTERACTION_REVIEW_PROMPT_VERSION : FORMAL_QUALITY_REVIEW_PROMPT_VERSION;
  const playfulContextSha256 = input.playfulLearning ? qualitySha(input.playfulLearning) : undefined;
  const snapshot = qualitySnapshot(input.stage, input.scenes);
  const snapshotSha256 = qualitySha(snapshot);
  const gradeBoundarySha256 = qualitySha(input.gradeBoundary);
  const teachingBriefSha256 = qualitySha(input.teachingBrief);
  const selectionPlanSha256 = input.selectionPlan.planSha256;
  if (!SHA.test(selectionPlanSha256)) throw new Error('FORMAL_QUALITY_SELECTION_INVALID');
  const identity = { ownerId: input.ownerId, sessionId: input.sessionId, stageId: input.stage.id,
    ...(input.modelPolicyId ? { modelPolicyId: input.modelPolicyId } : {}),
    gradeBoundarySha256, teachingBriefSha256, selectionPlanSha256,
    ...(input.interactionDesign ? { interactionDesignContextSha256: qualitySha(input.interactionDesign) } : {}),
    ...(playfulContextSha256 ? { playfulContextSha256 } : {}),
    ...(input.difficultyPolicy ? { difficultyPolicySha256: qualitySha(input.difficultyPolicy) } : {}) };
  const predispatch = visualPredispatchRecovery(qualitySha(identity), snapshotSha256);
  const grant = deps.approvedReviewGrant;
  if (predispatch && (grant || deps.cachedOnly)) throw new Error('FORMAL_QUALITY_PREDISPATCH_MIXED_RECOVERY');
  if (grant) assertGrantBinding(grant, identity, snapshotSha256);
  const folder = join(resolve(deps.cacheRoot ?? 'data/formal-quality-reviews'), qualitySha(identity));
  if (playfulContextSha256) {
    const { playfulContextSha256: _playful, ...priorIdentity } = identity;
    // A pre-projection review must not be reused OR silently reset its paid ledger.
    const priorFolder = join(resolve(deps.cacheRoot ?? 'data/formal-quality-reviews'), qualitySha(priorIdentity));
    if (await readJson(join(priorFolder, 'attempts.json')) !== undefined)
      throw new Error('FORMAL_PLAYFUL_REVIEW_CONTEXT_MIGRATION_REQUIRED');
  }
  await mkdir(folder, { recursive: true, mode: 0o700 });
  const resultPath = join(folder, `${snapshotSha256}.json`);
  const cached = await readJson(resultPath);
  const recheckUnsent = !grant && deps.recheckUnsentBrowserReview === true && object(cached)
    && cached.status === 'needs_revision' && Array.isArray(cached.issues) && cached.issues.length > 0
    && cached.issues.every(issue => object(issue) && typeof issue.problem === 'string'
      && issue.problem.startsWith('Browser check '))
    && await readJson(join(folder, `${snapshotSha256}-provider.json`)) === undefined
    && await readJson(join(folder, `${snapshotSha256}-provider-dispatch.json`)) === undefined;
  if (cached !== undefined && (!object(cached) || cached.snapshotSha256 !== snapshotSha256
      || !Array.isArray(cached.issues))) throw new Error('FORMAL_QUALITY_CACHE_CORRUPT');
  if (object(cached) && playfulContextSha256 && cached.playfulContextSha256 !== playfulContextSha256)
    throw new Error('FORMAL_QUALITY_CACHE_CORRUPT');
  if (!recheckUnsent && object(cached) && cached.snapshotSha256 === snapshotSha256
      && (!grant || cached.status === 'passed')) {
    if (cached.status === 'passed') {
      if (!object(cached.receipt) || cached.receipt.snapshotSha256 !== snapshotSha256
          || cached.receipt.gradeBoundarySha256 !== gradeBoundarySha256
          || cached.receipt.selectionPlanSha256 !== selectionPlanSha256
          || cached.receipt.teachingBriefSha256 !== teachingBriefSha256
          || cached.receipt.sessionId !== input.sessionId || cached.receipt.stageId !== input.stage.id)
        throw new Error('FORMAL_QUALITY_CACHE_CORRUPT');
      const { receiptSha256, ...unsigned } = cached.receipt;
      if (qualitySha(unsigned) !== receiptSha256) throw new Error('FORMAL_QUALITY_CACHE_CORRUPT');
      if (interactionPlan) assertInteractionDesignReceipt(cached.interactionDesign, interactionPlan,
        cached.receipt as unknown as MiraTeachingQualityReceipt);
    }
    if (!['passed', 'needs_revision'].includes(String(cached.status))) throw new Error('FORMAL_QUALITY_CACHE_CORRUPT');
    // A changed reviewer must not silently accept an older pass or reset this
    // session's durable paid-attempt budget by choosing a new cache directory.
    if (cached.reviewPromptVersion !== reviewPromptVersion)
      throw new Error('FORMAL_QUALITY_REVIEW_VERSION_CHANGED');
    const { reviewPromptVersion: _version, playfulContextSha256: _playfulContext, ...result } = cached;
    const ledger = await readJson(join(folder, 'attempts.json'));
    if (!Array.isArray(ledger)) throw new Error('FORMAL_QUALITY_LEDGER_INVALID');
    return { ...result, remainingReviewAttempts: remainingAttempts(ledger.length),
      reviewAttemptLimitEnabled: !observationMode } as unknown as FormalQualityResult;
  }
  if (deps.cachedOnly) throw new Error('FORMAL_AUDIO_TAIL_NEW_REVIEW_FORBIDDEN');
  const lockPath = join(folder, 'review.lock');
  const lock = await acquireFormalQualityLock(lockPath, deps.lockDeps);
  try {
    const ledgerPath = join(folder, 'attempts.json');
    const previous = await readJson(ledgerPath);
    const attempts = previous === undefined ? [] : previous;
    if (!Array.isArray(attempts)) throw new Error('FORMAL_QUALITY_LEDGER_INVALID');
    if (grant) {
      // One additional operator review per session, regardless of grant ID. The
      // Entire prior history and every old provider response remain intact.
      if (await readJson(join(folder, 'operator-review-grant.json')) !== undefined)
        throw new Error('FORMAL_QUALITY_REVIEW_GRANT_ALREADY_CONSUMED');
      if ((observationMode ? attempts.length === 0
          : attempts.length !== MIRA_TEACHING_QUALITY_POLICY.maxReviewAttempts)
          || qualitySha(attempts) !== grant.priorAttemptsSha256
          || attempts.some(item => !object(item) || !['failed', 'needs_revision'].includes(String(item.status))))
        throw new Error('FORMAL_QUALITY_REVIEW_GRANT_LEDGER_CHANGED');
      await assertCourseStorageFileWritable(join(folder, 'operator-review-grant.json'));
      const claim = await open(join(folder, 'operator-review-grant.json'), 'wx', 0o600);
      try { await claim.writeFile(JSON.stringify({ ...grant, reservedAt: Date.now() })); await claim.sync(); }
      finally { await claim.close(); }
    }
    const existingAttempt = attempts.find(item => object(item) && item.snapshotSha256 === snapshotSha256);
    if (predispatch && (qualitySha(attempts) !== predispatch.priorAttemptsSha256
        || !object(existingAttempt) || existingAttempt.status !== 'failed' || cached !== undefined))
      throw new Error('FORMAL_QUALITY_PREDISPATCH_HISTORY_CHANGED');
    if (existingAttempt && !recheckUnsent && !grant && !predispatch)
      throw new Error('FORMAL_QUALITY_PRIOR_ATTEMPT_UNRESOLVED');
    if (!observationMode && !recheckUnsent && !grant && attempts.length >= MIRA_TEACHING_QUALITY_POLICY.maxReviewAttempts)
      throw new Error('FORMAL_QUALITY_REPAIR_BUDGET_EXHAUSTED');
    if (recheckUnsent) {
      const priorBrowser = await readJson(join(folder, `${snapshotSha256}-browser.json`));
      const current = await readJson(resultPath);
      if (!object(existingAttempt) || existingAttempt.status !== 'needs_revision'
          || qualitySha(current) !== qualitySha(cached) || !Array.isArray(priorBrowser)
          || !priorBrowser.some(check => object(check) && check.passed === false)
          || await readJson(join(folder, `${snapshotSha256}-provider.json`)) !== undefined
          || await readJson(join(folder, `${snapshotSha256}-provider-dispatch.json`)) !== undefined)
        throw new Error('FORMAL_QUALITY_UNSENT_RECHECK_NOT_PROVEN');
      await save(join(folder, `${snapshotSha256}-browser-rejection-${Date.now()}.json`),
        { result: cached, browser: priorBrowser, attempt: existingAttempt });
    }
    const artifactPrefix = predispatch ? `${snapshotSha256}-predispatch-${predispatch.evidenceSha256}`
      : grant ? `${snapshotSha256}-grant-${qualitySha(grant)}` : snapshotSha256;
    const attempt = (recheckUnsent ? existingAttempt :
      { snapshotSha256, status: 'started', startedAt: Date.now(),
        ...(predispatch ? { predispatchRecoverySha256: predispatch.evidenceSha256, artifactPrefix,
          priorAttemptsSha256: predispatch.priorAttemptsSha256 } : {}),
        ...(grant ? { grantId: grant.grantId, approvalRef: grant.approvalRef, artifactPrefix,
          priorAttemptsSha256: grant.priorAttemptsSha256 } : {}) }) as JsonRecord;
    if (recheckUnsent) attempt.browserRecheckedAt = Date.now();
    else attempts.push(attempt);
    await save(ledgerPath, attempts);
    if (grant && cached !== undefined) await save(join(folder, `${artifactPrefix}-previous-result.json`), cached);
    await save(join(folder, `${artifactPrefix}-input.json`), { ...identity, snapshot,
      gradeBoundary: input.gradeBoundary, selectionPlan: input.selectionPlan, teachingBrief: input.teachingBrief });
    try {
      const issues: FormalQualityResult['issues'] = [];
      const renderChecks: QualityRenderCheck[] = [];
      const observations: FormalSceneInspectionResult[] = [];
      const scenes = [...input.scenes].sort((a, b) => a.order - b.order);
      for (const [sceneIndex, scene] of scenes.entries()) {
        for (const viewport of QUALITY_VIEWPORTS) {
          if (signal?.aborted) throw new Error('FORMAL_QUALITY_ABORTED');
          const observed = await (deps.inspect ?? inspectFormalScene)({
            scene, scenes, sceneIndex, stage: input.stage, ownerId: input.ownerId,
            sessionId: input.sessionId, snapshotSha256, viewport,
            ...(multistate ? {multistate:true} : {}),
            ...(interactionPlan && interactionDesignProbes(interactionPlan, scene.id).length
              ? { probes: interactionDesignProbes(interactionPlan, scene.id) } : {}),
          }, signal);
          observations.push(observed);
          const sceneSha256 = qualitySha(snapshot.scenes[sceneIndex]);
          if (observed.sceneId !== scene.id || observed.sceneSha256 !== sceneSha256
              || observed.viewport.width !== viewport.width || observed.viewport.height !== viewport.height)
            throw new Error('FORMAL_QUALITY_RENDER_IDENTITY_MISMATCH');
          const interactionProbeMissing = interactionPlan && interactionDesignProbes(interactionPlan, scene.id)
            .some(probe => !observed.probeResults.some(result => result.id === probe.id && result.passed));
          if (!observed.passed || !SHA.test(observed.screenshotSha256) || !SHA.test(observed.domSha256)
              || (scene.type === 'interactive' && observed.probeCount < 1) || interactionProbeMissing) {
            issues.push({ sceneId: scene.id,
              problem: formatFormalBrowserFailure(observed,
                interactionPlan ? interactionDesignProbes(interactionPlan, scene.id) : []),
              repair: 'Repair the actual page content/control/feedback and rerun review_course_quality; preserve the locked assessments.' });
          } else renderChecks.push({ sceneId: scene.id, sceneSha256, viewport: { ...viewport },
            screenshotSha256: observed.screenshotSha256, domSha256: observed.domSha256,
            passed: true, probeCount: observed.probeCount });
        }
      }
      await save(join(folder, `${artifactPrefix}-browser.json`), observations);
      let visualReview: VisualReviewReceipt | undefined;
      if (!issues.length && multistate) {
        const visualInput = {snapshotSha256,
          ...(input.modelPolicyId ? { modelPolicyId: input.modelPolicyId } : {}), teachingQualityContextSha256:qualitySha({snapshotSha256,gradeBoundarySha256,selectionPlanSha256,teachingBriefSha256}),
          gradeBoundary:input.gradeBoundary, scenes:snapshot.scenes, rubricVersion:VISUAL_RUBRIC_VERSION,
          observations:observations.map(o=>({...o,screenshotPath:o.screenshotPath ?? '',title:scenes.find(s=>s.id===o.sceneId)?.title,objective:JSON.stringify(input.gradeBoundary.learningObjectives)}))};
        visualReview = await reviewFormalVisualSnapshot(visualInput, signal);
        assertVisualReview(visualReview,visualInput);
        await save(join(folder, `${artifactPrefix}-visual.json`), visualReview);
        if (visualReview.status !== 'passed') for (const scene of visualReview.sceneReviews) {
          if ([scene.legibility,scene.layout,scene.teachingGraphic,scene.interactionAffordance].some(v=>v!=='passed'))
            issues.push({sceneId:scene.sceneId,problem:`Visual check: ${scene.notes}`,repair:'Repair the actual final page, retain locked assessments, and request the next bounded review.'});
        }
      }
      let result: FormalQualityResult;
      if (issues.length) result = { status: 'needs_revision', snapshotSha256, issues };
      else {
        const evidenceCatalog = buildFormalReviewEvidence(input);
        const reviewIdentity = { snapshotSha256, gradeBoundarySha256, selectionPlanSha256,
          teachingBriefSha256, renderChecks, ...(playfulContextSha256 ? { playfulContextSha256 } : {}) };
        const userPrompt = JSON.stringify(qualityCanonical({
          promptVersion: reviewPromptVersion,
          gradeBoundary: input.gradeBoundary, teachingBrief: input.teachingBrief,
          ...(input.playfulLearning ? { playfulLearning: input.playfulLearning } : {}),
          ...(input.difficultyPolicy ? {difficultyPolicy: input.difficultyPolicy, difficultyInstruction: 'Audit actual reasoning and evidence complexity against this locked policy, never infer difficulty from variantOrdinal.'} : {}),
          selectionPlan: input.selectionPlan, snapshot, evidenceCatalog, browserChecks: renderChecks,
          ...(interactionPlan ? { interactionDesignPlan: interactionPlan,
            independentQuestionIds: input.interactionDesign!.independentQuestionIds,
            ...(input.interactionDesign!.observedAssessment
              ? { observedAssessment: input.interactionDesign!.observedAssessment } : {}) } : {}),
          browserObservations: observations.map((value) => object(value) ? {
            sceneId: value.sceneId, viewport: value.viewport, visibleText: value.visibleText,
            probeResults: value.probeResults, metrics: value.metrics,
          } : value),
        }));
        if (userPrompt.length > 200_000) throw new Error('FORMAL_QUALITY_REVIEW_INPUT_TOO_LARGE');
        await assertCourseStorageFileWritable(join(folder, `${artifactPrefix}-provider-dispatch.json`));
        const dispatch = await open(join(folder, `${artifactPrefix}-provider-dispatch.json`), 'wx', 0o600);
        try { await dispatch.writeFile(JSON.stringify({ snapshotSha256, startedAt: Date.now() })); await dispatch.sync(); }
        finally { await dispatch.close(); }
        const response = await (deps.provider ?? executeMiraCoursewareProvider)({
          schemaVersion: MIRA_COURSEWARE_PROVIDER_SCHEMA,
          requestId: `quality-${qualitySha({ ...identity, snapshotSha256,
            ...(grant ? { reviewGrantSha256: qualitySha(grant) } : {}) })}`,
          phase: attempts.length === 1 ? 'independent_verification' : 'verification_after_repair',
          systemPrompt: FORMAL_QUALITY_REVIEW_SYSTEM + (interactionPlan ? (input.interactionDesign?.observedAssessment
            ? INTERACTION_REVIEW_SYSTEM_SUFFIX.replace('the locked independent question',
              'the exact registered independent observation criterion, shown in a slide or interactive scene with no quiz or automatic score')
              + '\nThis observed lesson has zero scored questions. Verify the registered performance criterion and practice opportunity; only a parent or teacher can separately confirm actual mastery.\n'
            : INTERACTION_REVIEW_SYSTEM_SUFFIX) : '')
            + (input.playfulLearning ? formalPlayfulReviewInstructions(input.playfulLearning) : ''), userPrompt,
          responseJsonSchema: formalReviewEvidenceSchema(evidenceCatalog),
        }, signal);
        // Preserve the actual response and usage before parsing; an invalid report
        // is a failed attempt, never a fabricated pass or an invisible retry.
        await save(join(folder, `${artifactPrefix}-provider.json`), response);
        if (signal?.aborted) throw new Error('FORMAL_QUALITY_ABORTED');
        result = finalizeFormalQualityResponse(input, response, observations, visualReview);
      }
      attempt.status = result.status;
      const stored = { ...result, reviewPromptVersion, ...(playfulContextSha256 ? { playfulContextSha256 } : {}) };
      await save(join(folder, `${artifactPrefix}.json`), stored);
      // Only an actual valid pass can become the canonical cache used by the
      // remaining audio/publication tail. Failed old evidence is never relabeled.
      if ((grant || predispatch) && result.status === 'passed') await save(resultPath, stored);
      await save(ledgerPath, attempts);
      return { ...result, remainingReviewAttempts: remainingAttempts(attempts.length),
        reviewAttemptLimitEnabled: !observationMode };
    } catch (error) {
      attempt.status = 'failed';
      await save(ledgerPath, attempts);
      throw error;
    }
  } finally { await lock.release(); }
}

export function buildFormalQualityTools(deps: {
  store: CourseStore; stageAccess: (id: string) => Promise<{ kind: string }>;
  ownerId: string; sessionId: string; context: FormalQualityContext; abortSignal?: AbortSignal;
}): AgentTool<never, never>[] {
  const params = Type.Object({ stageId: Type.String() });
  return [{
    name: 'review_course_quality', label: 'Review teaching and page quality',
    executionMode: 'sequential',
    description: 'Required before finishing this formal course. Actually render every page at two viewports, exercise local interactions and independently review grade fit and teaching. Repair reported pages using Pro edit tools, then rerun. The trusted accounting policy controls the cumulative review limit; null remainingReviewAttempts means observation mode has no cumulative limit. Unchanged snapshots reuse their recorded result.',
    parameters: params,
    async execute(_id, input, signal) {
      if ((await deps.stageAccess(input.stageId)).kind !== 'owned') throw new Error('FORMAL_QUALITY_STAGE_NOT_OWNED');
      const doc = await deps.store.loadDocument(input.stageId);
      if (!doc || (doc.outline as { producerRef?: string } | undefined)?.producerRef !== deps.sessionId)
        throw new Error('FORMAL_QUALITY_PRODUCER_MISMATCH');
      const sourceSha256 = qualitySha(qualitySnapshot(doc.stage, doc.scenes));
      const { prepareMiraFormalQualitySnapshot } = await import('./mira-formal-professional-classroom');
      const normalized = await prepareMiraFormalQualitySnapshot({ stage: doc.stage as Stage,
        scenes: doc.scenes, ownerId: deps.ownerId, sessionId: deps.sessionId });
      const result = await reviewFormalCourse({ ...deps.context, ...normalized,
        ownerId: deps.ownerId, sessionId: deps.sessionId }, signal ?? deps.abortSignal);
      const latest = await deps.store.loadDocument(input.stageId);
      if (!latest || qualitySha(qualitySnapshot(latest.stage, latest.scenes)) !== sourceSha256)
        throw new Error('FORMAL_QUALITY_DOCUMENT_CHANGED_DURING_REVIEW');
      const exhausted = result.status === 'needs_revision' && result.remainingReviewAttempts === 0;
      return { content: [{ type: 'text' as const, text: JSON.stringify({ status: result.status,
        snapshotSha256: result.snapshotSha256, issues: result.issues,
        receiptSha256: result.receipt?.receiptSha256,
        remainingReviewAttempts: result.remainingReviewAttempts,
        reviewAttemptLimitEnabled: result.reviewAttemptLimitEnabled,
        ...(exhausted ? { errorCode: 'FORMAL_QUALITY_REPAIR_BUDGET_EXHAUSTED' } : {}),
        ...(result.status === 'needs_revision' && !exhausted ? {
          repairContext: await prepareMiraFormalRepairSkillContext(deps.ownerId, doc.scenes, result.issues),
        } : {}),
      }) }],
      details: { stageId: input.stageId, status: result.status },
      terminate: exhausted, isError: result.status !== 'passed' };
    },
  } as AgentTool<typeof params>] as unknown as AgentTool<never, never>[];
}
