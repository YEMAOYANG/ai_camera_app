import {
  isPaidBudgetObservationMode,
  parsePaidBudget,
  persistSessionPaidBudget,
  withPaidBudget,
} from './mira-paid-budget';
import { assertCompletionTailExecution, completionTailPaidBudget,
  type ValidatedCompletionTailBudget } from './mira-formal-completion-tail-budget';
import { repairLearnerAudioTail, type ValidatedLearnerAudioTail } from './mira-formal-learner-audio-tail';
import { repairFormalLearnerDiscussions, type LearnerDiscussionResponseRecovery } from './mira-formal-learner-discussion-repair';
import { createHash } from 'node:crypto';
import { normalizeAsrComparisonReferences, type AsrComparisonReferences } from './mira-formal-asr-revalidation';
import { access } from 'node:fs/promises';
import { constants as fsConstants } from 'node:fs';

import type { PersistedAgentSessionEvent } from '@openmaic/storage';

import { HOST_AGENT_LIFECYCLE } from '@/lib/agent-runtime/lifecycle';
import { isAgentRuntimeConfigured } from '@/lib/config/feature-flags';
import type {
  ClassroomGenerationProgress,
  GenerateClassroomInput,
  GenerateClassroomResult,
} from '@/lib/server/classroom-generation';
import { persistClassroom } from '@/lib/server/classroom-storage';
import {
  completeMiraFormalAudioLifecycle,
  type MiraFormalAudioLifecycleReceipt,
} from '@/lib/server/mira-formal-audio-lifecycle';
import {
  parseFormalCoursewareSpec,
  type FormalCoursewareSpec,
  type FormalQuestion,
} from '@/lib/server/mira-formal-compiled-classroom';
import {
  MIRA_FORMAL_RUNTIME_CLASSROOM_CONTRACT,
  MIRA_PROFESSIONAL_CREATION_POLICY,
  MIRA_FORMAL_IMAGE_POLICY,
  MIRA_FORMAL_VIDEO_POLICY,
  getMiraFormalImagePolicy,
  isMiraVideoCreationPolicy,
  isMiraImageCreationPolicy,
  isMiraIntegratedSkillCreationPolicy,
  isMiraAdaptiveSkillCreationPolicy,
  isMiraInteractionCreationPolicy,
  type MiraFormalImagePolicy,
} from '@/lib/server/mira-formal-generation-policy';
import {
  buildMiraFormalSkillReceipt,
  formalSkillPromptSuffix,
  MIRA_FORMAL_SKILL_SESSION_ORIGIN,
  prepareMiraFormalSkillBundle,
  prepareMiraFormalAdaptiveSkillBundle,
  formalAdaptiveSkillPromptSuffix,
  type MiraFormalSkillBundle,
  type MiraFormalSkillReceipt,
} from './mira-formal-skill-policy';
import {
  MIRA_ADAPTIVE_SKILL_SESSION_ORIGIN,
  type MiraFormalSelectionInput,
} from './mira-formal-skill-selection';
import { listSkills } from './agent-runtime/skills';
import { reviewFormalCourse, type FormalQualityInput, type FormalQualityReviewGrant } from './mira-formal-teaching-quality';
import { qualitySha, type MiraTeachingQualityReceipt } from './mira-formal-quality-contract';
import {
  interactionDesignPrompt, interactionDesignContextFromPrompt,
  type InteractionDesignReceipt, type InteractionDesignContext,
} from './mira-formal-interaction-design';
import {
  assertMiraFormalPlayfulScenes,
  formalPlayfulContext,
  formalPlayfulContextFromPrompt,
  withMiraFormalPlayfulInstructions,
} from './mira-formal-playful-policy';
import { formalInspectionConfiguration } from './mira-formal-scene-inspector';
import { assertFormalLearningScenes, formalLearningContract, formalLearningContractFromPrompt,
  withFormalLearningContract } from './mira-formal-learning-contract';
import type { MiraProfessionalModelPolicyId } from './model-routes';
import { MIRA_FORMAL_SCENE_LEARNING_POLICY } from './mira-formal-learning-contract';
import { formalQuestionNarrationContextFromPrompt, materializeFormalNarration,
  prepareFormalQuestionNarration, withFormalQuestionNarrationContext } from './mira-formal-question-narration';
import type { AgentMessage } from '@earendil-works/pi-agent-core';
import {
  isMiraFormalProfessionalSessionIdentity,
  isMiraFormalAdaptiveSkillSession,
  MIRA_FORMAL_PROFESSIONAL_OWNER_ID_PREFIX,
  MIRA_FORMAL_PROFESSIONAL_PRIMARY_SKILL_ID,
  MIRA_FORMAL_PROFESSIONAL_SESSION_ID_PREFIX,
  MIRA_FORMAL_IMAGE_SESSION_ORIGIN,
  MIRA_FORMAL_IMAGE_V2_SESSION_ORIGIN,
  MIRA_FORMAL_VIDEO_SESSION_ORIGIN,
  MIRA_FORMAL_VIDEO_V2_SESSION_ORIGIN,
  MIRA_FORMAL_RESEARCH_SEARCH_EVENT_TYPE,
  MIRA_FORMAL_RESEARCH_SEARCH_TRACE_SCHEMA_VERSION,
  type MiraFormalResearchSearchTrace,
} from '@/lib/server/mira-professional-research-policy';
import {
  listSessionMaterials,
  resolveSessionMaterialText,
} from '@/lib/server/agent-runtime/session-materials';
import { getOwnerScopedDocumentStore } from '@/lib/server/agent-runtime/owner-scoped-documents';
import { getAgentSessionStore } from '@/lib/server/agent-runtime/store';
import { readMiraFormalSessionEvents } from './mira-formal-session-events';
import { resolveWebSearchCapability } from '@/lib/server/agent-runtime/web-search';
import type { QuizQuestion, Scene, Stage } from '@/lib/types/stage';
import {
  assertMiraFormalImageProviderReady,
  buildMiraFormalMediaReceipt,
  MIRA_FORMAL_IMAGE_EVENT,
} from '@/lib/server/mira-formal-media';
import {
  assertMiraFormalVideoProviderReady,
  buildMiraFormalVideoReceipt,
  MIRA_FORMAL_VIDEO_EVENT,
} from '@/lib/server/mira-formal-video';

const FORMAL_SESSION_TIMEOUT_MS = 60 * 60 * 1_000;
const FORMAL_SESSION_POLL_MS = 2_000;
const PROFESSIONAL_CREATION_RECEIPT_VERSION =
  'mira.openmaic.professional-creation-receipt.v1' as const;
const RESEARCH_RECEIPT_VERSION = 'mira.openmaic.professional-research-receipt.v1' as const;
const PROFESSIONAL_SESSION_ORIGIN = 'mira-formal-professional';

interface FormalIdentity {
  digest: string;
  sessionId: string;
  ownerId: string;
}

export interface MiraFormalFetchedResearchSource {
  title: string;
  url: string;
  textSha256: string;
}

interface ResearchEvidence {
  traces: MiraFormalResearchSearchTrace[];
  providerId: string;
  fetched: MiraFormalFetchedResearchSource[];
}

export interface MiraFormalCitationRepairAudit {
  sessionId: string;
  stageId: string;
  sourceUrls: string[];
  beforeScenesSha256: string;
  afterScenesSha256: string;
  repairedSceneIds: string[];
}

export interface MiraFormalProfessionalRecoveryCompletion {
  result: GenerateClassroomResult;
  repair: MiraFormalCitationRepairAudit;
  learnerDiscussionRepair?: Awaited<ReturnType<typeof repairFormalLearnerDiscussions>>['receipt'];
  learnerDiscussionAudioTail?: Awaited<ReturnType<typeof repairLearnerAudioTail>>;
}

export interface MiraFormalProfessionalCreationReceipt {
  schemaVersion: typeof PROFESSIONAL_CREATION_RECEIPT_VERSION;
  status: 'succeeded';
  runtimeRequestId: string;
  buildItemId: string;
  classroomId: string;
  teachingBriefSha256: string;
  sessionId: string;
  workflowVersion: typeof MIRA_PROFESSIONAL_CREATION_POLICY.workflowVersion;
  skillId: typeof MIRA_PROFESSIONAL_CREATION_POLICY.skillId;
  supportingSkillIds: string[];
  userPromptRequired: false;
  studentToolsEnabled: false;
  webSearchEnabled: true;
  imageGenerationEnabled?: true;
  imagePolicyId?: MiraFormalImagePolicy['policyId'];
  videoGenerationEnabled?: true;
  videoPolicyId?: typeof MIRA_FORMAL_VIDEO_POLICY.policyId;
  skillOrchestration?: MiraFormalSkillReceipt;
  teachingQuality?: MiraTeachingQualityReceipt;
  interactionDesign?: InteractionDesignReceipt;
  modelPolicyId?: MiraProfessionalModelPolicyId;
  sceneLearningPolicy?: typeof MIRA_FORMAL_SCENE_LEARNING_POLICY;
  receiptSha256: string;
}

export interface MiraFormalResearchReceipt {
  schemaVersion: typeof RESEARCH_RECEIPT_VERSION;
  status: 'succeeded';
  runtimeRequestId: string;
  buildItemId: string;
  classroomId: string;
  sessionId: string;
  providerId: string;
  searchCount: number;
  resultCount: number;
  fetchedSourceCount: number;
  citationCount: number;
  searches: Array<{ query: string; searchedAt: string; resultCount: number }>;
  sources: MiraFormalFetchedResearchSource[];
  citations: Array<{ url: string; sceneIds: string[] }>;
  receiptSha256: string;
}

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([, item]) => item !== undefined)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, item]) => [key, canonical(item)]),
    );
  }
  return value;
}

function canonicalJson(value: unknown): string {
  return JSON.stringify(canonical(value));
}

function sha256(value: string | Uint8Array): string {
  return createHash('sha256').update(value).digest('hex');
}

function canonicalSha256(value: unknown): string {
  return sha256(canonicalJson(value));
}

function plainObject(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

const SOURCE_FOOTER_SEMANTICS = /(?:来源|参考|出处)\s*[:：]/u;
const DOMAIN_TOKEN_PATTERN = /(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}/giu;
const TITLE_TOKEN_SEPARATOR = /[\s_|·•:：\-–—－/\\()[\]（）【】《》,，。;；]+/u;

function normalizedCitationText(value: string): string {
  return value.normalize('NFKC').toLowerCase();
}

function sourceMatchTokens(source: MiraFormalFetchedResearchSource): {
  domains: string[];
  titles: string[];
} {
  const normalizedTitle = normalizedCitationText(source.title);
  const domains = new Set<string>([new URL(source.url).hostname.toLowerCase()]);
  for (const match of normalizedTitle.matchAll(DOMAIN_TOKEN_PATTERN)) {
    domains.add(match[0].toLowerCase());
  }
  const titles = new Set(
    normalizedTitle
      .replace(/<[^>]+>/gu, ' ')
      .split(TITLE_TOKEN_SEPARATOR)
      .map((token) => token.trim())
      .filter((token) => {
        if (!token || domains.has(token)) return false;
        const length = Array.from(token).length;
        return /[\u3400-\u9fff]/u.test(token) ? length >= 4 : length >= 8;
      }),
  );
  return {
    domains: [...domains].sort((left, right) => right.length - left.length),
    titles: [...titles].sort((left, right) => right.length - left.length),
  };
}

function matchesFetchedSource(content: string, source: MiraFormalFetchedResearchSource): boolean {
  const normalized = normalizedCitationText(content);
  const exactUrl = normalizedCitationText(source.url);
  if (normalized.includes(exactUrl)) return true;
  const tokens = sourceMatchTokens(source);
  return (
    tokens.domains.some((token) => normalized.includes(token)) ||
    tokens.titles.some((token) => normalized.includes(token))
  );
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}

function appendExactSourceUrl(content: string, sourceUrl: string): string {
  const closingTag = /(<\/(?:p|div|span)>\s*)$/iu;
  if (closingTag.test(content)) {
    return content.replace(closingTag, ` · ${sourceUrl}$1`);
  }
  return `${content} · ${sourceUrl}`;
}

/**
 * Canonicalize only a source note that the Agent already rendered. This is
 * intentionally not a citation synthesizer: a slide without an existing text
 * footer, a generic footer, or a footer that matches more than one fetched
 * material remains untouched and will still fail the downstream citation gate.
 */
export function canonicalizeMiraFormalResearchFooters(
  scenes: Scene[],
  fetched: MiraFormalFetchedResearchSource[],
): {
  scenes: Scene[];
  sourceUrls: string[];
  beforeScenesSha256: string;
  afterScenesSha256: string;
  repairedSceneIds: string[];
} {
  const beforeScenesSha256 = canonicalSha256(scenes);
  const repairedSceneIds = new Set<string>();
  const repairedSourceUrls = new Set<string>();
  const canonicalized = scenes.map((scene) => {
    if (scene.type !== 'slide' || scene.content.type !== 'slide') return scene;
    const canvas = plainObject(scene.content.canvas);
    const elements = Array.isArray(canvas?.elements) ? canvas.elements : null;
    if (!canvas || !elements) return scene;
    let sceneChanged = false;
    const nextElements = elements.map((element) => {
      const candidate = plainObject(element);
      if (
        candidate?.type !== 'text' ||
        typeof candidate.content !== 'string' ||
        !SOURCE_FOOTER_SEMANTICS.test(candidate.content)
      ) {
        return element;
      }
      const matches = fetched.filter((source) =>
        matchesFetchedSource(candidate.content as string, source),
      );
      if (matches.length !== 1) return element;
      const source = matches[0]!;
      const normalizedContent = normalizedCitationText(candidate.content);
      if (normalizedContent.includes(normalizedCitationText(source.url))) return element;

      const tokens = sourceMatchTokens(source);
      const matchingDomains = tokens.domains.filter((token) => normalizedContent.includes(token));
      let content: string;
      if (matchingDomains.length === 1) {
        content = candidate.content.replace(
          new RegExp(escapeRegExp(matchingDomains[0]!), 'giu'),
          source.url,
        );
      } else {
        content = appendExactSourceUrl(candidate.content, source.url);
      }
      if (content === candidate.content) return element;
      sceneChanged = true;
      repairedSourceUrls.add(source.url);
      return { ...candidate, content };
    });
    if (!sceneChanged) return scene;
    repairedSceneIds.add(scene.id);
    return {
      ...scene,
      content: {
        ...scene.content,
        canvas: { ...canvas, elements: nextElements },
      },
    } as Scene;
  });
  return {
    scenes: canonicalized,
    sourceUrls: [...repairedSourceUrls].sort(),
    beforeScenesSha256,
    afterScenesSha256: canonicalSha256(canonicalized),
    repairedSceneIds: scenes
      .filter((scene) => repairedSceneIds.has(scene.id))
      .map((scene) => scene.id),
  };
}

function professionalIdentity(input: GenerateClassroomInput): FormalIdentity {
  const digest = sha256(`${input.runtimeRequestId}\n${canonicalJson(input)}`);
  return {
    digest,
    sessionId: `${MIRA_FORMAL_PROFESSIONAL_SESSION_ID_PREFIX}${digest}`,
    ownerId: `${MIRA_FORMAL_PROFESSIONAL_OWNER_ID_PREFIX}${digest}`,
  };
}

function formalContractPayload(input: GenerateClassroomInput): Record<string, unknown> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(input.requirement);
  } catch {
    throw new Error('FORMAL_PROFESSIONAL_BRIEF_INVALID');
  }
  const contract = plainObject(parsed);
  if (!contract) throw new Error('FORMAL_PROFESSIONAL_BRIEF_INVALID');
  return contract;
}

export function formalAdaptiveSkillSelectionInput(
  input: GenerateClassroomInput,
): MiraFormalSelectionInput {
  const contract = formalContractPayload(input);
  return {
    teachingBrief: contract.teachingBrief,
    gradeBoundary: contract.gradeBoundary,
    gradeBoundarySha256: String(contract.gradeBoundarySha256 ?? ''),
    ...(plainObject(input.professionalCreationPolicy)?.modelPolicyId === 'deepseek-v4.1-flash-candidate-v1'
      ? { modelPolicyId: 'deepseek-v4.1-flash-candidate-v1' as const } : {}),
  };
}

function formalDifficultyPolicy(input: GenerateClassroomInput): Record<string, unknown> | undefined {
  const contract = formalContractPayload(input);
  const brief = plainObject(contract.teachingBrief), policy = plainObject(contract.difficultyPolicy);
  if (!policy && !brief?.difficultyPolicy) {
    if ((plainObject(input.professionalCreationPolicy)?.interactionDesignPolicy as {schemaVersion?:string})?.schemaVersion === 'mira.openmaic.interaction-design.v2'
      && /^primary_[2-6]$/.test(String(plainObject(contract.gradeBoundary)?.gradeCode))) throw new Error('FORMAL_DIFFICULTY_AUTHORITY_MISSING');
    return undefined; // Old job bytes remain valid.
  }
  const boundary = plainObject(contract.gradeBoundary), course = plainObject(contract.course), briefCourse = plainObject(brief?.course);
  if (!policy || !brief || canonicalJson(policy) !== canonicalJson(brief.difficultyPolicy)
    || policy.schemaVersion !== 'mira.learning.difficulty-policy.v1' || !['basic','standard','challenge'].includes(String(policy.difficultyCode))
    || policy.gradeCode !== boundary?.gradeCode || policy.subject !== boundary?.subject || policy.skillId !== boundary?.skillId
    || course?.difficultyCode !== policy.difficultyCode || briefCourse?.difficultyCode !== policy.difficultyCode
    || policy.policySha256 !== canonicalSha256(Object.fromEntries(Object.entries(policy).filter(([k])=>k!=='policySha256'))))
    throw new Error('FORMAL_DIFFICULTY_AUTHORITY_INVALID');
  return policy;
}

export function professionalPrompt(input: GenerateClassroomInput, spec: FormalCoursewareSpec): string {
  const contract = formalContractPayload(input);
  const lockedAssessment = [...spec.guided, ...spec.independent].map(lockedRuntimeQuestion);
  const originalPrompt = [
    'MIRA SERVER-AUTHORED FORMAL PROFESSIONAL COURSEWARE JOB',
    '',
    'This is an unattended, server-approved job triggered after a parent saved the child grade.',
    'Do not ask the user any question. Approval of the plan is already granted. Complete the',
    'course in this run and create exactly one stage. Do not create a folder or a second stage.',
    '',
    `Use the forced /${MIRA_FORMAL_PROFESSIONAL_PRIMARY_SKILL_ID} Skill together with`,
    `/${MIRA_PROFESSIONAL_CREATION_POLICY.supportingSkillIds[0]} and`,
    `/${MIRA_PROFESSIONAL_CREATION_POLICY.supportingSkillIds[1]}.`,
    '',
    'Research gate (mandatory before page generation):',
    '- Call web_search between 1 and 4 times with precise queries appropriate to this grade and subject.',
    '- Prefer official curriculum, government, museum, university, or other primary educational sources.',
    '- Use fetch_url on at least one URL returned by web_search and read that fetched material.',
    '- Use facts only when supported by the fetched source. Add a small visible source footer containing',
    '  the source title or domain on every page that uses a researched fact.',
    '- If search, fetch, or citation cannot be completed, fail the job; never silently continue offline.',
    '',
    'Adaptive classroom contract:',
    '- Before create_stage, form the complete page plan internally under the official stage-design, K12 planning, and active Skill rules.',
    '- Choose the smallest complete page count from the actual teaching moves required by the brief, grade and bounded skill; there is no fixed page count or fixed type order.',
    '- Treat lesson duration only as an upper time budget, never as a page-count formula. Do not default to one page per minute and do not default to 10 pages. Never create more than 60 scenes.',
    '- Use only slide, quiz, interactive and pbl scenes. Include at least one slide, one quiz and one interactive scene; use pbl only when the learning task genuinely warrants it.',
    '- Use between one and four quiz scenes. Distribute the four locked assessment questions across them in original order so every locked question appears exactly once.',
    '- Copy every locked question id, question, type, and option exactly. Keep hasAnswer=false and answer=[]; never add an answer or scoring rule.',
    '- Choose each interactive widget type from simulation, diagram, code, game or visualization3d according to the page content; do not force a predetermined widget roster.',
    '- Each interactive page must contain self-contained runnable HTML/JS, real learner controls, observable state change, and a matching non-empty widgetConfig.',
    '- Every scene has 1-20 non-empty speech actions and the whole classroom has 1-240 speech actions.',
    '- Every slide must contain at least one spotlight, and every spotlight must target a real renderable element. Include at least one focus/explanation sequence where one or more consecutive spotlights are immediately followed by a non-empty speech. Opening, transition and closing speech may appear without a spotlight; use additional focus sequences when explaining distinct visual regions.',
    '- Interactive, quiz and PBL scenes require speech but do not require spotlight actions.',
    '- At least one interactive page has a widget_highlight action targeting a real control.',
    '- At least two discussion actions use two different peer agent ids.',
    '- Create exactly five roster agents: the locked teacher plus four student/assistant peers.',
    '- Use age-appropriate Simplified Chinese, one learning action per page, strong visual hierarchy, generous spacing, and purposeful focus/highlight actions.',
    '- Do not expose provider keys, answer contracts, private student data, or open-ended internet tools to the student runtime.',
    '',
    'Locked teacher (copy id, name and avatar exactly; omit voice/voiceConfig):',
    'The server binds the approved Qwen teacher voice after the Pro Agent has finished,',
    'so do not call list_voices, register_voice or generate_tts for this formal job.',
    canonicalJson({
      id: 'mira-formal-teacher',
      name: spec.teacher.name,
      role: 'teacher',
      avatar: spec.teacher.avatar,
    }),
    '',
    'Locked assessment questions:',
    canonicalJson(lockedAssessment),
    '',
    'Answer-blind teaching brief (authoritative):',
    canonicalJson(contract.teachingBrief),
    '',
    'Before finishing, read the created stage back and repair it until every locked requirement is true.',
  ].join('\n');
  const withImages = withMiraFormalImageInstructions(
    originalPrompt,
    input.professionalCreationPolicy,
  );
  const prompt = withMiraFormalSkillInstructions(
    withMiraFormalVideoInstructions(withImages, input.professionalCreationPolicy),
    input.professionalCreationPolicy,
    spec.course.subject,
    isMiraAdaptiveSkillCreationPolicy(input.professionalCreationPolicy)
      ? formalAdaptiveSkillSelectionInput(input)
      : undefined,
  );
  const difficulty = formalDifficultyPolicy(input);
  const difficultyPrompt = difficulty ? `\nLocked difficultyPolicy: ${canonicalJson(difficulty)}\nTeach its reasoning steps and evidence complexity; variantOrdinal is not a difficulty label. Never simplify a standard/challenge goal to basic recall.\n` : '';
  const interactionPrompt = isMiraInteractionCreationPolicy(input.professionalCreationPolicy)
    ? prompt + difficultyPrompt + interactionDesignPrompt({ policy: (input.professionalCreationPolicy as {interactionDesignPolicy: InteractionDesignContext['policy']}).interactionDesignPolicy,
        independentQuestionIds: spec.independent.map(question => question.id),
        ...(spec.assessmentMode === 'observed' ? { observedAssessment: {
          schemaVersion: 'mira.learning.observed-assessment.v1', criteria: spec.observations || [],
        } } : {}) })
    : prompt;
  const selectedModelPolicyId = plainObject(input.professionalCreationPolicy)?.modelPolicyId;
  const sceneLearningContract = formalLearningContract(input.professionalCreationPolicy, spec, contract);
  const finalPrompt = withFormalQuestionNarrationContext(withFormalLearningContract(withMiraFormalPlayfulInstructions(
    interactionPrompt,
    formalPlayfulContext(input.professionalCreationPolicy, spec),
  ), sceneLearningContract)
    + (selectedModelPolicyId ? `\nMIRA_FORMAL_MODEL_POLICY_ID:${String(selectedModelPolicyId)}\n` : ''),
    sceneLearningContract ? { buildItemId: spec.buildItemId, subject: spec.course.subject } : undefined);
  if (!spec.progressiveLesson) return finalPrompt;
  return finalPrompt.replace(
    '- Use between one and four quiz scenes. Distribute the four locked assessment questions across them in original order so every locked question appears exactly once.',
    spec.assessmentMode === 'observed'
      ? '- This lesson has zero scored questions. Present the registered independent observation criteria; actual mastery requires separate parent or teacher confirmation.'
      : `- Preserve all ${spec.guided.length + spec.independent.length} registered assessment questions in order, with guided practice before independent assessment.`,
  ).replace(
    '- Use only slide, quiz, interactive and pbl scenes. Include at least one slide, one quiz and one interactive scene; use pbl only when the learning task genuinely warrants it.',
    spec.assessmentMode === 'observed' ? '- Use slide, interactive and optional pbl scenes, with at least one slide and one interactive scene. This observed lesson has no quiz scenes.'
      : '- Use only slide, quiz, interactive and pbl scenes. Include at least one slide, one quiz and one interactive scene; use pbl only when the learning task genuinely warrants it.',
  );
}

export function withMiraFormalSkillInstructions(
  originalPrompt: string,
  creationPolicy: unknown,
  subject: FormalCoursewareSpec['course']['subject'],
  selectionInput?: MiraFormalSelectionInput,
): string {
  if (isMiraAdaptiveSkillCreationPolicy(creationPolicy)) {
    if (!selectionInput) throw new Error('FORMAL_ADAPTIVE_SKILL_SELECTION_MISSING');
    return originalPrompt + formalAdaptiveSkillPromptSuffix(selectionInput);
  }
  return isMiraIntegratedSkillCreationPolicy(creationPolicy)
    ? originalPrompt + formalSkillPromptSuffix(subject)
    : originalPrompt;
}

export function withMiraFormalImageInstructions(
  originalPrompt: string,
  creationPolicy: unknown,
): string {
  // Never rewrite an old job's prompt: its exact bytes are durable authority.
  const imagePolicy = getMiraFormalImagePolicy(creationPolicy);
  if (!imagePolicy) return originalPrompt;
  return (
    `${originalPrompt}\n\nFormal image policy (${imagePolicy.policyId}):\n` +
    'Qwen image generation is available when a concrete picture improves the teaching. ' +
    'Do not generate decorative images or force an image into every lesson. ' +
    'Use generate_image for the current stage only, obtain the real src first, then place it ' +
    'in generate_scene.media or an image element via patch_stage. Every successfully generated ' +
    'image must be used in the final scenes. Do not use external image URLs, inline image bytes, ' +
    'invented src values, or images from another stage. Generated pictures support explanations ' +
    'and contextual illustrations; they are not verified answer evidence. Render precise quantities, ' +
    'text, formulas, geometric relationships, and answer evidence with verifiable slide elements ' +
    'or HTML. Never use a generated image as the only basis for answering an assessment. ' +
    'If an image you need fails to generate, ' +
    'do not substitute a broken placeholder. ' +
    (isMiraVideoCreationPolicy(creationPolicy)
      ? 'The following formal video policy applies.'
      : 'Video generation is unavailable for this job.')
  );
}

export function withMiraFormalVideoInstructions(
  originalPrompt: string,
  creationPolicy: unknown,
): string {
  if (!isMiraVideoCreationPolicy(creationPolicy)) return originalPrompt;
  return (
    originalPrompt +
    `\n\nFormal video policy (${MIRA_FORMAL_VIDEO_POLICY.policyId}):\n` +
    'Use video only when motion or a concrete situation helps this lesson; zero videos is valid when it adds no teaching value. ' +
    'At most ONE generate_video attempt is available in this entire course, including failures and restarts. ' +
    'Use the existing current stage, a concrete visual/motion prompt, durationSec=5, resolution="720p", aspectRatio="16:9". ' +
    'The server uses HappyHorse happyhorse-1.0-t2v. Never retry a failed or uncertain generation or create another stage for a video. ' +
    'Obtain the persisted src before adding a video element with patch_stage or using it in self-contained interactive HTML. ' +
    'Every generated video must be referenced in the final course. Use only the returned same-stage src; no external, inline, invented or cross-stage video URLs. ' +
    'Provide a learner-controlled playback control and an age-appropriate observation prompt. ' +
    'Video is context, not verified answer evidence: precise quantities, text, formulas, geometry and assessment evidence must remain in verifiable slide elements or HTML. ' +
    'Never rely on generated video to prove how many objects there are. If video was requested but fails, report failure rather than silently dropping it.\n'
  );
}

function professionalSessionOrigin(input: GenerateClassroomInput): string {
  const imagePolicy = getMiraFormalImagePolicy(input.professionalCreationPolicy);
  const currentImagePolicy = imagePolicy?.policyId === MIRA_FORMAL_IMAGE_POLICY.policyId;
  if (isMiraVideoCreationPolicy(input.professionalCreationPolicy))
    return currentImagePolicy ? MIRA_FORMAL_VIDEO_V2_SESSION_ORIGIN : MIRA_FORMAL_VIDEO_SESSION_ORIGIN;
  if (isMiraAdaptiveSkillCreationPolicy(input.professionalCreationPolicy))
    return MIRA_ADAPTIVE_SKILL_SESSION_ORIGIN;
  if (isMiraIntegratedSkillCreationPolicy(input.professionalCreationPolicy))
    return MIRA_FORMAL_SKILL_SESSION_ORIGIN;
  return isMiraImageCreationPolicy(input.professionalCreationPolicy)
    ? currentImagePolicy ? MIRA_FORMAL_IMAGE_V2_SESSION_ORIGIN : MIRA_FORMAL_IMAGE_SESSION_ORIGIN
    : PROFESSIONAL_SESSION_ORIGIN;
}

async function createOrReuseProfessionalSession(
  input: GenerateClassroomInput,
  spec: FormalCoursewareSpec,
  existingOnly = false,
): Promise<{ identity: FormalIdentity; prompt: string }> {
  if (!isAgentRuntimeConfigured()) {
    throw new Error('FORMAL_PROFESSIONAL_AGENT_RUNTIME_NOT_CONFIGURED');
  }
  if (!(await resolveWebSearchCapability(null))) {
    throw new Error('FORMAL_PROFESSIONAL_WEB_SEARCH_NOT_CONFIGURED');
  }
  if (isMiraImageCreationPolicy(input.professionalCreationPolicy)) {
    const imagePolicy = getMiraFormalImagePolicy(input.professionalCreationPolicy);
    if (!imagePolicy) throw new Error('FORMAL_IMAGE_POLICY_INVALID');
    assertMiraFormalImageProviderReady(imagePolicy);
  }
  if (isMiraVideoCreationPolicy(input.professionalCreationPolicy))
    assertMiraFormalVideoProviderReady();
  if (isMiraAdaptiveSkillCreationPolicy(input.professionalCreationPolicy)) {
    await access(formalInspectionConfiguration().executablePath, fsConstants.X_OK);
  }
  const identity = professionalIdentity(input);
  await persistSessionPaidBudget(identity.sessionId, input.paidBudget);
  const prompt = professionalPrompt(input, spec);
  const store = await getAgentSessionStore();
  let session = await store.getSession(identity.sessionId);
  if (!session) {
    if (existingOnly) throw new Error('FORMAL_PROFESSIONAL_SESSION_MISSING');
    try {
      session = await store.createSession({
        id: identity.sessionId,
        ownerId: identity.ownerId,
        prompt,
        skillId: MIRA_FORMAL_PROFESSIONAL_PRIMARY_SKILL_ID,
        origin: professionalSessionOrigin(input),
        existingCourse: false,
        status: 'queued',
      });
    } catch (error) {
      session = await store.getSession(identity.sessionId);
      if (!session) throw error;
    }
  }
  if (
    !isMiraFormalProfessionalSessionIdentity({
      ownerId: session.ownerId,
      sessionId: session.id,
      skillId: session.skillId,
    }) ||
    session.ownerId !== identity.ownerId ||
    session.prompt !== prompt ||
    session.origin !== professionalSessionOrigin(input) ||
    session.existingCourse
  ) {
    throw new Error('FORMAL_PROFESSIONAL_SESSION_CONFLICT');
  }
  return { identity, prompt };
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function waitForMiraFormalProfessionalSession(
  identity: Pick<FormalIdentity, 'sessionId' | 'ownerId'>,
  onProgress?: (progress: ClassroomGenerationProgress) => Promise<void> | void,
): Promise<void> {
  const store = await getAgentSessionStore();
  const deadline = Date.now() + FORMAL_SESSION_TIMEOUT_MS;
  let lastReportedAt = 0;
  const readSession = async () => {
    const session = await store.getSession(identity.sessionId);
    if (!session) throw new Error('FORMAL_PROFESSIONAL_SESSION_MISSING');
    if (
      session.id !== identity.sessionId ||
      session.ownerId !== identity.ownerId ||
      !isMiraFormalProfessionalSessionIdentity({
        sessionId: session.id,
        ownerId: session.ownerId,
        skillId: session.skillId,
      })
    ) {
      throw new Error('FORMAL_PROFESSIONAL_SESSION_CONFLICT');
    }
    return session;
  };
  for (;;) {
    const session = await readSession();
    if (session.status === 'succeeded') return;
    if (session.status === 'failed' || session.status === 'cancelled') {
      throw new Error(
        `FORMAL_PROFESSIONAL_SESSION_${session.status.toUpperCase()}:${session.error || 'no error detail'}`,
      );
    }
    if (Date.now() >= deadline) {
      const timeoutError = new Error('FORMAL_PROFESSIONAL_SESSION_TIMEOUT');
      try {
        // Recheck before cancelling: the Agent may have settled since the poll.
        const latest = await readSession();
        if (latest.status === 'succeeded') return;
        if (latest.status === 'queued' || latest.status === 'running') {
          // Reuse the durable control plane used by the cancel route. Its
          // transaction wakes the exact session's lease holder on any worker;
          // the runner also polls the marker if a NOTIFY is lost.
          await store.requestCancel(identity.sessionId);
          // Cancellation does not overwrite a terminal status. A successful
          // settlement racing the request must still be allowed to complete.
          if ((await readSession()).status === 'succeeded') return;
        }
      } catch (cause) {
        // Preserve the historical job error even if cancellation cannot be
        // persisted. Retain its cause without claiming that the Agent stopped.
        timeoutError.cause = cause;
      }
      throw timeoutError;
    }
    if (Date.now() - lastReportedAt >= 10_000) {
      lastReportedAt = Date.now();
      await onProgress?.({
        step: 'generating_scenes',
        progress: session.status === 'running' ? 35 : 18,
        message:
          session.status === 'running'
            ? 'OpenMAIC Agent is researching and creating the classroom'
            : 'OpenMAIC Agent session is queued',
        scenesGenerated: 0,
        totalScenes: 0,
      });
    }
    await delay(FORMAL_SESSION_POLL_MS);
  }
}

async function readAllSessionEvents(sessionId: string): Promise<PersistedAgentSessionEvent[]> {
  return readMiraFormalSessionEvents(await getAgentSessionStore(), sessionId);
}

export function resolveMiraFormalStageId(
  events: ReadonlyArray<Pick<PersistedAgentSessionEvent, 'type' | 'data'>>,
): string {
  const ids = new Set<string>();
  for (const event of events) {
    if (event.type !== HOST_AGENT_LIFECYCLE.stageLink && event.type !== 'course_link') continue;
    const data = plainObject(event.data);
    const stageId = typeof data?.stageId === 'string' ? data.stageId.trim() : '';
    if (stageId) ids.add(stageId);
  }
  if (ids.size === 0) {
    // A required search can fail before create_stage. Report that durable
    // dependency failure rather than suggesting a broken classroom link.
    const searchWasRateLimited = events.some((event) => {
      const data = plainObject(event.data);
      if (event.type !== 'tool_execution_end' || data?.toolName !== 'web_search' || data.isError !== true) return false;
      const result = plainObject(data.result);
      return Array.isArray(result?.content) && result.content.some((block) => {
        const content = plainObject(block);
        return content?.type === 'text' && typeof content.text === 'string' &&
          /(?:\berror\s*\(429\)|\bHTTP(?:\s+status)?\s+429\b)/i.test(content.text.slice(0, 1024));
      });
    });
    if (searchWasRateLimited) throw new Error('FORMAL_PROFESSIONAL_WEB_SEARCH_RATE_LIMITED');
  }
  if (ids.size !== 1) throw new Error('FORMAL_PROFESSIONAL_STAGE_LINK_INVALID');
  return [...ids][0]!;
}

function expectedRuntimeQuestion(question: FormalQuestion): Record<string, unknown> {
  return {
    id: question.id,
    type:
      question.type === 'single_choice'
        ? 'single'
        : question.type === 'sequence' || question.type === 'tap_objects'
          ? 'multiple'
          : 'short_answer',
    question: question.prompt,
    ...(question.type === 'tap_objects' ? { sourceType: 'tap_objects', objects: question.objects,
      options: (question.objects || []).map(item => ({ value: item.id,
        label: item.shape === 'square' ? '■' : item.shape === 'triangle' ? '▲' : '●' })) } : {}),
    ...(question.choices
      ? {
          options: question.choices.map((choice) => ({
            value: choice.id,
            label: choice.label,
          })),
        }
      : {}),
  };
}

function lockedRuntimeQuestion(question: FormalQuestion): QuizQuestion {
  return {
    ...(expectedRuntimeQuestion(question) as Omit<QuizQuestion, 'answer' | 'hasAnswer' | 'points'>),
    answer: [],
    hasAnswer: false,
    points: 1,
  } as QuizQuestion;
}

/**
 * Pro authoring uses the workbench's 1-based page order and bindable voice
 * catalog. The published Mira classroom intentionally uses a 0-based formal
 * contract and a server-owned Qwen voice that is not exposed to Agent tools.
 * Promote the durable Pro document across that boundary without trusting the
 * model with either answer authority or provider identity.
 */
function promoteProfessionalDocument(
  stage: Stage,
  scenes: Scene[],
  spec: FormalCoursewareSpec,
  preserveQuestionPlacement = false,
  preservePictures = false,
): { stage: Stage; scenes: Scene[] } {
  const ordered = [...scenes].sort((left, right) => left.order - right.order);
  const planning = MIRA_FORMAL_RUNTIME_CLASSROOM_CONTRACT.scenePlanning;
  if (
    ordered.length === 0 ||
    ordered.length > planning.maxSceneCount ||
    ordered.some((scene, index) => scene.order !== index + 1)
  ) {
    throw new Error('FORMAL_PROFESSIONAL_SOURCE_SCENE_ORDER_INVALID');
  }

  const roster = Array.isArray(stage.generatedAgentConfigs) ? stage.generatedAgentConfigs : [];
  const promotedStage: Stage = {
    ...stage,
    generatedAgentConfigs: roster.map((agent) =>
      agent.role === 'teacher' ? { ...agent, voiceConfig: spec.teacher.voiceConfig } : agent,
    ),
  };
  const lockedQuestions = [...spec.guided, ...spec.independent].map(lockedRuntimeQuestion);
  return {
    stage: promotedStage,
    scenes: normalizeProfessionalScenes(ordered, lockedQuestions, preserveQuestionPlacement, spec.assessmentMode === 'observed', preservePictures),
  };
}

function normalizeProfessionalScenes(
  ordered: Scene[],
  lockedQuestions: QuizQuestion[],
  preserveQuestionPlacement: boolean,
  observedAssessment = false,
  preservePictures = false,
): Scene[] {
  const quizSceneCount = ordered.filter((scene) => scene.type === 'quiz').length;
  if (observedAssessment ? quizSceneCount !== 0 || lockedQuestions.length !== 0
    : quizSceneCount < 1 || quizSceneCount > lockedQuestions.length) {
    throw new Error('FORMAL_PROFESSIONAL_SOURCE_QUIZ_COUNT_INVALID');
  }
  const questionsByQuiz = Array.from({ length: quizSceneCount }, (_, quizIndex) => {
    const start = Math.floor((quizIndex * lockedQuestions.length) / quizSceneCount);
    const end = Math.floor(((quizIndex + 1) * lockedQuestions.length) / quizSceneCount);
    return lockedQuestions.slice(start, end);
  });
  let quizIndex = 0;
  let questionIndex = 0;
  const promotedScenes = ordered.map((scene, index) => {
    const content =
      scene.type === 'quiz' && scene.content.type === 'quiz'
        ? {
            ...scene.content,
            questions: preserveQuestionPlacement
              ? scene.content.questions.map((question) => {
                  const locked = lockedQuestions[questionIndex++];
                  // New jobs keep the teaching plan's assessment placement.
                  // A different question is a repairable error, never silently
                  // replaced after the semantic review has already passed.
                  const publicFields = (q: QuizQuestion) => ({
                    id: q.id,
                    type: q.type,
                    question: q.question,
                    ...(q.options ? { options: q.options } : {}),
                    ...((q as unknown as Record<string, unknown>).sourceType === 'tap_objects'
                      ? { sourceType: 'tap_objects', objects: (q as unknown as Record<string, unknown>).objects } : {}),
                  });
                  if (
                    !locked ||
                    canonicalJson(publicFields(question)) !== canonicalJson(publicFields(locked))
                  )
                    throw new Error('FORMAL_QUALITY_LOCKED_QUESTION_MISMATCH');
                  return preservePictures ? { ...locked,
                    ...(question.visual ? { visual: question.visual } : {}),
                    ...(question.optionVisuals ? { optionVisuals: question.optionVisuals } : {}),
                  } : locked;
                })
              : questionsByQuiz[quizIndex++],
          }
        : scene.content;
    return { ...scene, order: index, content } as Scene;
  });
  if (preserveQuestionPlacement && questionIndex !== lockedQuestions.length)
    throw new Error('FORMAL_QUALITY_LOCKED_QUESTION_COVERAGE');
  return promotedScenes;
}

/** The review tool and terminal promotion use identical question and citation
 * normalization. Review stays read-only and the original editor order is kept. */
export async function prepareMiraFormalQualitySnapshot(input: {
  stage: Stage;
  scenes: Scene[];
  ownerId: string;
  sessionId: string;
}): Promise<{ stage: Stage; scenes: Scene[]; interactionDesign?: InteractionDesignContext;
  playfulLearning?: ReturnType<typeof formalPlayfulContextFromPrompt> }> {
  const session = await (await getAgentSessionStore()).getSession(input.sessionId);
  if (
    !session ||
    session.ownerId !== input.ownerId ||
    !isMiraFormalAdaptiveSkillSession({
      ownerId: session.ownerId,
      sessionId: session.id,
      skillId: session.skillId,
      origin: session.origin,
    })
  )
    throw new Error('FORMAL_QUALITY_SESSION_MISMATCH');
  const questionMarker = '\nLocked assessment questions:\n';
  const briefMarker = '\n\nAnswer-blind teaching brief (authoritative):\n';
  const section = session.prompt.split(questionMarker);
  if (section.length !== 2) throw new Error('FORMAL_QUALITY_LOCKED_QUESTIONS_MISSING');
  const questions: unknown = JSON.parse(section[1].split(briefMarker)[0]);
  const savedBrief = JSON.parse(section[1].split(briefMarker)[1]?.split('\n')[0] || 'null');
  const progressive = savedBrief?.schemaVersion === 'mira.learning.formal-runtime-teaching-brief.progressive.v1';
  const observed = progressive && savedBrief?.lesson?.assessmentMode === 'observed';
  if (!Array.isArray(questions) || (progressive ? (observed ? questions.length !== 0
    : questions.length < 6 || questions.length > 14) : questions.length !== 4))
    throw new Error('FORMAL_QUALITY_LOCKED_QUESTIONS_INVALID');
  const events = await readAllSessionEvents(input.sessionId);
  const research = await loadResearchEvidence(events, input.sessionId);
  const ordered = [...input.scenes].sort((a, b) => a.order - b.order);
  if (ordered.some((scene, index) => scene.order !== index + 1))
    throw new Error('FORMAL_PROFESSIONAL_SOURCE_SCENE_ORDER_INVALID');
  const sourceNormalized = normalizeProfessionalScenes(ordered, questions as QuizQuestion[], true, observed,
    !!formalLearningContractFromPrompt(session.prompt));
  const normalized = prepareFormalQuestionNarration(input.stage, sourceNormalized,
    formalQuestionNarrationContextFromPrompt(session.prompt), formalLearningContractFromPrompt(session.prompt));
  const playfulLearning = formalPlayfulContextFromPrompt(session.prompt);
  assertMiraFormalPlayfulScenes(normalized, playfulLearning);
  assertFormalLearningScenes(normalized, formalLearningContractFromPrompt(session.prompt));
  return {
    stage: input.stage,
    scenes: canonicalizeMiraFormalResearchFooters(normalized, research.fetched).scenes,
    ...(playfulLearning ? { playfulLearning } : {}),
    ...(interactionDesignContextFromPrompt(session.prompt)
      ? { interactionDesign: interactionDesignContextFromPrompt(session.prompt) } : {}),
  };
}

export function hasMiraFormalSlideSpotlightSequence(scene: Scene): boolean {
  if (scene.type !== 'slide' || scene.content.type !== 'slide') return false;
  const canvas = plainObject(scene.content.canvas);
  const renderableElementIds = new Set(
    (Array.isArray(canvas?.elements) ? canvas.elements : []).flatMap((element) => {
      const candidate = plainObject(element);
      return candidate &&
        typeof candidate.id === 'string' &&
        candidate.id.trim() &&
        typeof candidate.type === 'string' &&
        candidate.type.trim() &&
        candidate.visible !== false
        ? [candidate.id]
        : [];
    }),
  );
  const actions = Array.isArray(scene.actions) ? scene.actions : [];
  const rawSpeechIndexes = actions.flatMap((action, index) =>
    action.type === 'speech' ? [index] : [],
  );
  const speechIndexes = rawSpeechIndexes.filter((index) => {
    const action = actions[index];
    return action?.type === 'speech' && typeof action.text === 'string' && !!action.text.trim();
  });
  const speechPolicy = MIRA_FORMAL_RUNTIME_CLASSROOM_CONTRACT.speechActions.perScene;
  if (
    rawSpeechIndexes.length !== speechIndexes.length ||
    speechIndexes.length < speechPolicy.min ||
    speechIndexes.length > speechPolicy.max
  ) {
    return false;
  }
  const spotlightIndexes = actions.flatMap((action, index) =>
    action.type === 'spotlight' ? [index] : [],
  );
  if (
    spotlightIndexes.length <
      MIRA_FORMAL_RUNTIME_CLASSROOM_CONTRACT.slideSpotlight.minimumPerSlide ||
    spotlightIndexes.some((index) => {
      const spotlight = actions[index];
      return (
        spotlight?.type !== 'spotlight' ||
        typeof spotlight.elementId !== 'string' ||
        !renderableElementIds.has(spotlight.elementId)
      );
    })
  ) {
    return false;
  }
  const speechIndexSet = new Set(speechIndexes);
  return spotlightIndexes.some((index) => speechIndexSet.has(index + 1));
}

function assertProfessionalClassroom(
  stage: Stage,
  scenes: Scene[],
  spec: FormalCoursewareSpec,
  sessionId: string,
  outline: unknown,
): number {
  const producerRef = plainObject(outline)?.producerRef;
  const planning = MIRA_FORMAL_RUNTIME_CLASSROOM_CONTRACT.scenePlanning;
  if (
    producerRef !== sessionId ||
    stage.id === '' ||
    scenes.length === 0 ||
    scenes.length > planning.maxSceneCount
  ) {
    throw new Error('FORMAL_PROFESSIONAL_CLASSROOM_IDENTITY_INVALID');
  }
  const allowedTypes = new Set<string>(planning.allowedSceneTypes);
  if (
    scenes.some(
      (scene, index) =>
        scene.stageId !== stage.id ||
        scene.order !== index ||
        !allowedTypes.has(scene.type) ||
        scene.content.type !== scene.type,
    )
  ) {
    throw new Error('FORMAL_PROFESSIONAL_SCENE_CONTRACT_INVALID');
  }
  const observedTypes = new Set(scenes.map((scene) => scene.type));
  if (planning.requiredSceneTypes.some((sceneType) => !(spec.assessmentMode === 'observed' && sceneType === 'quiz') && !observedTypes.has(sceneType))) {
    throw new Error('FORMAL_PROFESSIONAL_REQUIRED_SCENE_TYPE_MISSING');
  }
  const roster = Array.isArray(stage.generatedAgentConfigs) ? stage.generatedAgentConfigs : [];
  const teachers = roster.filter((agent) => agent.role === 'teacher');
  const peers = roster.filter((agent) => agent.role === 'student' || agent.role === 'assistant');
  const teacher = teachers[0];
  if (
    roster.length !== 5 ||
    teachers.length !== 1 ||
    peers.length !== 4 ||
    !teacher ||
    teacher.name !== spec.teacher.name ||
    teacher.avatar !== spec.teacher.avatar ||
    canonicalJson(teacher.voiceConfig) !== canonicalJson(spec.teacher.voiceConfig)
  ) {
    throw new Error('FORMAL_PROFESSIONAL_ROSTER_INVALID');
  }
  const peerIds = new Set(peers.map((agent) => agent.id));
  const discussionPeers = new Set<string>();
  let widgetHighlight = false;
  let speechActionCount = 0;
  const speechPolicy = MIRA_FORMAL_RUNTIME_CLASSROOM_CONTRACT.speechActions;
  for (const scene of scenes) {
    const actions = Array.isArray(scene.actions) ? scene.actions : [];
    const rawSpeech = actions.filter((action) => action.type === 'speech');
    const speech = rawSpeech.filter(
      (action) => action.type === 'speech' && typeof action.text === 'string' && action.text.trim(),
    );
    if (
      rawSpeech.length !== speech.length ||
      speech.length < speechPolicy.perScene.min ||
      speech.length > speechPolicy.perScene.max
    ) {
      throw new Error('FORMAL_PROFESSIONAL_SPEECH_INVALID');
    }
    speechActionCount += speech.length;
    if (scene.type === 'slide' && !hasMiraFormalSlideSpotlightSequence(scene)) {
      throw new Error('FORMAL_PROFESSIONAL_SLIDE_SPOTLIGHT_INVALID');
    }
    for (const action of actions) {
      if (
        action.type === 'discussion' &&
        typeof action.agentId === 'string' &&
        peerIds.has(action.agentId)
      ) {
        discussionPeers.add(action.agentId);
      }
      if (action.type === 'widget_highlight' && scene.type === 'interactive') {
        widgetHighlight = true;
      }
    }
  }
  if (speechActionCount < speechPolicy.total.min || speechActionCount > speechPolicy.total.max) {
    throw new Error('FORMAL_PROFESSIONAL_SPEECH_INVALID');
  }
  if (discussionPeers.size < 2 || !widgetHighlight) {
    throw new Error('FORMAL_PROFESSIONAL_TEACHING_ACTIONS_INVALID');
  }
  const expectedQuestions = [...spec.guided, ...spec.independent].map(expectedRuntimeQuestion);
  const quizScenes = scenes.filter((scene) => scene.type === 'quiz');
  if (spec.assessmentMode === 'observed' ? quizScenes.length !== 0
    : quizScenes.length < 1 || quizScenes.length > expectedQuestions.length) {
    throw new Error('FORMAL_PROFESSIONAL_ASSESSMENT_INVALID');
  }
  const actualQuestions = quizScenes.flatMap((scene) => {
    if (scene.content.type !== 'quiz') return [];
    return Array.isArray(scene.content.questions) ? scene.content.questions : [];
  });
  if (
    actualQuestions.length !== expectedQuestions.length ||
    actualQuestions.some((question, index) => {
      const actual = plainObject(question);
      if (!actual || actual.hasAnswer !== false || canonicalJson(actual.answer) !== '[]')
        return true;
      const comparable = {
        id: actual.id,
        type: actual.type,
        question: actual.question,
        ...(actual.options !== undefined ? { options: actual.options } : {}),
        ...(actual.sourceType === 'tap_objects' ? { sourceType: actual.sourceType, objects: actual.objects } : {}),
      };
      return canonicalJson(comparable) !== canonicalJson(expectedQuestions[index]);
    })
  ) {
    throw new Error('FORMAL_PROFESSIONAL_ASSESSMENT_INVALID');
  }
  const allowedWidgets = new Set<string>(
    MIRA_FORMAL_RUNTIME_CLASSROOM_CONTRACT.interactive.allowedWidgetTypes,
  );
  for (const scene of scenes.filter((candidate) => candidate.type === 'interactive')) {
    if (scene.content.type !== 'interactive') {
      throw new Error('FORMAL_PROFESSIONAL_WIDGET_INVALID');
    }
    const config = plainObject(scene.content.widgetConfig);
    const html = typeof scene.content.html === 'string' ? scene.content.html : '';
    const widgetType = scene.content.widgetType;
    if (
      !widgetType ||
      !allowedWidgets.has(widgetType) ||
      config?.type !== widgetType ||
      html.length < 200 ||
      !/<script[\s>]/iu.test(html) ||
      !/<(?:button|input|select|canvas)[\s>]/iu.test(html)
    ) {
      throw new Error('FORMAL_PROFESSIONAL_WIDGET_INVALID');
    }
  }
  return speechActionCount;
}

function isResearchTrace(value: unknown): value is MiraFormalResearchSearchTrace {
  const trace = plainObject(value);
  return Boolean(
    trace &&
    trace.kind === MIRA_FORMAL_RESEARCH_SEARCH_EVENT_TYPE &&
    trace.schemaVersion === MIRA_FORMAL_RESEARCH_SEARCH_TRACE_SCHEMA_VERSION &&
    typeof trace.query === 'string' &&
    trace.query.trim() &&
    typeof trace.providerId === 'string' &&
    trace.providerId.trim() &&
    typeof trace.searchedAt === 'string' &&
    Number.isFinite(trace.resultCount) &&
    Number(trace.resultCount) > 0 &&
    Array.isArray(trace.sources) &&
    trace.sources.length === Number(trace.resultCount),
  );
}

function normalizedUrl(value: string): string | null {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

export async function loadResearchEvidence(
  events: PersistedAgentSessionEvent[],
  sessionId: string,
): Promise<ResearchEvidence> {
  const traces = events
    .filter((event) => event.type === MIRA_FORMAL_RESEARCH_SEARCH_EVENT_TYPE)
    .map((event) => event.data)
    .filter(isResearchTrace);
  if (
    traces.length < 1 ||
    (traces.length > MIRA_PROFESSIONAL_CREATION_POLICY.webSearch.maxCalls &&
      !(await isPaidBudgetObservationMode()))
  ) {
    throw new Error('FORMAL_PROFESSIONAL_RESEARCH_SEARCH_COUNT_INVALID');
  }
  const providers = new Set(traces.map((trace) => trace.providerId));
  if (providers.size !== 1) throw new Error('FORMAL_PROFESSIONAL_RESEARCH_PROVIDER_INVALID');
  const observedUrls = new Set(
    traces.flatMap((trace) =>
      trace.sources
        .map((source) => normalizedUrl(source.url))
        .filter((url): url is string => !!url),
    ),
  );
  const materials = (await listSessionMaterials(sessionId, { limit: 200 })).filter(
    (material) => material.kind === 'web' && material.sourceUrl && material.textAssetId,
  );
  const fetched: MiraFormalFetchedResearchSource[] = [];
  for (const material of materials) {
    const url = normalizedUrl(material.sourceUrl!);
    if (!url || !observedUrls.has(url)) continue;
    const text = await resolveSessionMaterialText(sessionId, material.textAssetId!);
    if (!text || text.length === 0) continue;
    fetched.push({
      title: material.title?.trim() || new URL(url).hostname,
      url,
      textSha256: sha256(text),
    });
  }
  if (fetched.length < MIRA_PROFESSIONAL_CREATION_POLICY.webSearch.minimumFetchedSources) {
    throw new Error('FORMAL_PROFESSIONAL_RESEARCH_FETCH_MISSING');
  }
  return { traces, providerId: [...providers][0]!, fetched };
}

function buildResearchReceipt(
  evidence: ResearchEvidence,
  scenes: Scene[],
  spec: FormalCoursewareSpec,
  sessionId: string,
): MiraFormalResearchReceipt {
  const citations = evidence.fetched.flatMap((source) => {
    const hostname = new URL(source.url).hostname.toLowerCase();
    const title = source.title.toLowerCase();
    const sceneIds = scenes
      .filter((scene) => {
        const content = canonicalJson(scene).toLowerCase();
        return (
          content.includes(source.url.toLowerCase()) ||
          content.includes(hostname) ||
          (title.length >= 4 && content.includes(title))
        );
      })
      .map((scene) => scene.id);
    return sceneIds.length ? [{ url: source.url, sceneIds }] : [];
  });
  if (citations.length < 1) throw new Error('FORMAL_PROFESSIONAL_RESEARCH_CITATION_MISSING');
  const withoutHash = {
    schemaVersion: RESEARCH_RECEIPT_VERSION,
    status: 'succeeded' as const,
    runtimeRequestId: spec.runtimeRequestId,
    buildItemId: spec.buildItemId,
    classroomId: scenes[0]!.stageId,
    sessionId,
    providerId: evidence.providerId,
    searchCount: evidence.traces.length,
    resultCount: evidence.traces.reduce((total, trace) => total + trace.resultCount, 0),
    fetchedSourceCount: evidence.fetched.length,
    citationCount: citations.length,
    searches: evidence.traces.map((trace) => ({
      query: trace.query,
      searchedAt: trace.searchedAt,
      resultCount: trace.resultCount,
    })),
    sources: evidence.fetched,
    citations,
  };
  return { ...withoutHash, receiptSha256: canonicalSha256(withoutHash) };
}

function buildProfessionalCreationReceipt(
  input: GenerateClassroomInput,
  spec: FormalCoursewareSpec,
  classroomId: string,
  sessionId: string,
  skillOrchestration?: MiraFormalSkillReceipt,
  teachingQuality?: MiraTeachingQualityReceipt,
  interactionDesign?: InteractionDesignReceipt,
): MiraFormalProfessionalCreationReceipt {
  const contract = formalContractPayload(input);
  const teachingBrief = contract.teachingBrief;
  const teachingBriefSha256 = String(contract.teachingBriefSha256 || '');
  if (
    !/^[0-9a-f]{64}$/u.test(teachingBriefSha256) ||
    canonicalSha256(teachingBrief) !== teachingBriefSha256
  ) {
    throw new Error('FORMAL_PROFESSIONAL_TEACHING_BRIEF_HASH_INVALID');
  }
  const withoutHash = {
    schemaVersion: PROFESSIONAL_CREATION_RECEIPT_VERSION,
    status: 'succeeded' as const,
    runtimeRequestId: spec.runtimeRequestId,
    buildItemId: spec.buildItemId,
    classroomId,
    teachingBriefSha256,
    sessionId,
    workflowVersion: MIRA_PROFESSIONAL_CREATION_POLICY.workflowVersion,
    skillId: MIRA_PROFESSIONAL_CREATION_POLICY.skillId,
    supportingSkillIds: [...MIRA_PROFESSIONAL_CREATION_POLICY.supportingSkillIds],
    ...(plainObject(input.professionalCreationPolicy)?.modelPolicyId ? {
      modelPolicyId: plainObject(input.professionalCreationPolicy)!.modelPolicyId as MiraProfessionalModelPolicyId,
      ...(plainObject(input.professionalCreationPolicy)?.sceneLearningPolicy
        ? { sceneLearningPolicy: MIRA_FORMAL_SCENE_LEARNING_POLICY } : {}),
    } : {}),
    userPromptRequired: false as const,
    studentToolsEnabled: false as const,
    webSearchEnabled: true as const,
    ...(isMiraImageCreationPolicy(input.professionalCreationPolicy)
      ? {
          imageGenerationEnabled: true as const,
          imagePolicyId: getMiraFormalImagePolicy(input.professionalCreationPolicy)!.policyId,
        }
      : {}),
    ...(skillOrchestration ? { skillOrchestration } : {}),
    ...(isMiraVideoCreationPolicy(input.professionalCreationPolicy)
      ? { videoGenerationEnabled: true as const, videoPolicyId: MIRA_FORMAL_VIDEO_POLICY.policyId }
      : {}),
    ...(teachingQuality ? { teachingQuality } : {}),
    ...(interactionDesign ? { interactionDesign } : {}),
  };
  return { ...withoutHash, receiptSha256: canonicalSha256(withoutHash) };
}

async function requireSucceededProfessionalSession(
  input: GenerateClassroomInput,
  spec: FormalCoursewareSpec,
): Promise<FormalIdentity> {
  const identity = professionalIdentity(input);
  const expectedPrompt = professionalPrompt(input, spec);
  const store = await getAgentSessionStore();
  const session = await store.getSession(identity.sessionId);
  if (!session) throw new Error('FORMAL_PROFESSIONAL_SESSION_MISSING');
  if (
    session.status !== 'succeeded' ||
    !isMiraFormalProfessionalSessionIdentity({
      ownerId: session.ownerId,
      sessionId: session.id,
      skillId: session.skillId,
    }) ||
    session.ownerId !== identity.ownerId ||
    session.prompt !== expectedPrompt ||
    session.origin !== professionalSessionOrigin(input) ||
    session.existingCourse
  ) {
    throw new Error('FORMAL_PROFESSIONAL_SUCCEEDED_SESSION_INVALID');
  }
  return identity;
}

export async function resolveMiraFormalProfessionalSucceededSession(
  input: GenerateClassroomInput,
): Promise<{ sessionId: string; stageId: string }> {
  const spec = parseFormalCoursewareSpec(input);
  const identity = await requireSucceededProfessionalSession(input, spec);
  const events = await readAllSessionEvents(identity.sessionId);
  const stageId = resolveMiraFormalStageId(events);
  const ownerStore = await getOwnerScopedDocumentStore(identity.ownerId);
  if (!(await ownerStore.loadDocument(stageId))) {
    throw new Error('FORMAL_PROFESSIONAL_DOCUMENT_MISSING');
  }
  return { sessionId: identity.sessionId, stageId };
}

async function completeMiraFormalProfessionalClassroom(
  ...args: Parameters<typeof completeMiraFormalProfessionalClassroomInner>
): Promise<MiraFormalProfessionalRecoveryCompletion> {
  const tail = args[3].completionTailBudget;
  if (args[3].learnerDiscussionAudioTail && (!tail || !args[3].learnerDiscussionRepair?.responseRecovery))
    throw new Error('SAVED_STAGE_LEARNER_AUDIO_TAIL_CONTEXT_REQUIRED');
  if (args[3].learnerDiscussionRepair && !tail)
    throw new Error('SAVED_STAGE_LEARNER_REPAIR_COMPLETION_BUDGET_REQUIRED');
  if (tail && (!args[3].expectedStageId || !args[3].recoveredScenes || args[3].requireCitationRepair
      || args[3].approvedReviewGrant || args[3].cachedQualityOnly || args[3].asrComparisonRevalidation))
    throw new Error('SAVED_STAGE_COMPLETION_BUDGET_CANNOT_MIX_RECOVERIES');
  return withPaidBudget(tail ? completionTailPaidBudget(tail) : args[0].paidBudget, args[2].sessionId + ':completion',
    () => completeMiraFormalProfessionalClassroomInner(...args));
}

async function completeMiraFormalProfessionalClassroomInner(
  input: GenerateClassroomInput,
  spec: FormalCoursewareSpec,
  identity: FormalIdentity,
  options: {
    baseUrl: string;
    onProgress?: (progress: ClassroomGenerationProgress) => Promise<void> | void;
    expectedStageId?: string;
    requireCitationRepair?: boolean;
    recoveredScenes?: Scene[];
    recheckUnsentBrowserReview?: boolean;
    cachedQualityOnly?: boolean;
    asrComparisonRevalidation?: AsrComparisonReferences;
    approvedReviewGrant?: FormalQualityReviewGrant;
    completionTailBudget?: ValidatedCompletionTailBudget;
    learnerDiscussionAudioTail?: ValidatedLearnerAudioTail;
    learnerDiscussionRepair?: { sourceSnapshotSha256: string; priorCompletionClaimSha256: string; responseRecovery?: LearnerDiscussionResponseRecovery; reviewGrant?: FormalQualityReviewGrant };
  },
): Promise<MiraFormalProfessionalRecoveryCompletion> {
  const events = await readAllSessionEvents(identity.sessionId);
  const stageId = resolveMiraFormalStageId(events);
  if (options.expectedStageId && options.expectedStageId !== stageId) {
    throw new Error('FORMAL_PROFESSIONAL_RECOVERY_STAGE_MISMATCH');
  }
  const ownerStore = await getOwnerScopedDocumentStore(identity.ownerId);
  const document = await ownerStore.loadDocument(stageId);
  if (!document) throw new Error('FORMAL_PROFESSIONAL_DOCUMENT_MISSING');
  const promoted = promoteProfessionalDocument(
    document.stage as Stage,
    options.recoveredScenes ?? (document.scenes as Scene[]),
    spec,
    isMiraAdaptiveSkillCreationPolicy(input.professionalCreationPolicy),
    !!formalLearningContract(input.professionalCreationPolicy, spec, formalContractPayload(input)),
  );
  const sourceSpeechActionCount = assertProfessionalClassroom(
    promoted.stage,
    promoted.scenes,
    spec,
    identity.sessionId,
    document.outline,
  );
  assertMiraFormalPlayfulScenes(
    promoted.scenes,
    formalPlayfulContext(input.professionalCreationPolicy, spec),
  );
  assertFormalLearningScenes(promoted.scenes,
    formalLearningContract(input.professionalCreationPolicy, spec, formalContractPayload(input)));
  const evidence = await loadResearchEvidence(events, identity.sessionId);
  const canonicalized = canonicalizeMiraFormalResearchFooters(promoted.scenes, evidence.fetched);
  if (options.requireCitationRepair && canonicalized.repairedSceneIds.length === 0) {
    throw new Error('FORMAL_PROFESSIONAL_CITATION_RECOVERY_NO_REPAIR');
  }
  const stage = promoted.stage;
  const sceneLearningContract = formalLearningContract(input.professionalCreationPolicy, spec, formalContractPayload(input));
  let scenes = prepareFormalQuestionNarration(stage, canonicalized.scenes,
    sceneLearningContract ? { buildItemId: spec.buildItemId, subject: spec.course.subject } : undefined, sceneLearningContract);
  const speechActionCount = assertProfessionalClassroom(
    stage,
    scenes,
    spec,
    identity.sessionId,
    document.outline,
  );
  if (speechActionCount !== sourceSpeechActionCount) {
    throw new Error('FORMAL_PROFESSIONAL_CITATION_REPAIR_STRUCTURE_DRIFT');
  }
  const research = buildResearchReceipt(evidence, scenes, spec, identity.sessionId);
  let skillOrchestration: MiraFormalSkillReceipt | undefined;
  // Available for the final-snapshot quality gate after the same frozen selection
  // has been independently reconstructed from the server input.
  let skillBundle: MiraFormalSkillBundle | undefined;
  if (isMiraIntegratedSkillCreationPolicy(input.professionalCreationPolicy)) {
    const installed = await listSkills(identity.ownerId);
    skillBundle = isMiraAdaptiveSkillCreationPolicy(input.professionalCreationPolicy)
      ? await prepareMiraFormalAdaptiveSkillBundle(
          installed,
          formalAdaptiveSkillSelectionInput(input),
          formalPlayfulContext(input.professionalCreationPolicy, spec),
        )
      : await prepareMiraFormalSkillBundle(installed, spec.course.subject);
    const sessionStore = await getAgentSessionStore();
    // Opening/reading the terminal branch is read-only; this handle never appends.
    const tree = await sessionStore.openEntryTree(identity.sessionId, 'formal-skill-receipt', 0);
    const branch = await tree.getPathToRoot(await tree.getLeafId());
    const messages = branch.flatMap((entry) =>
      entry.type === 'message' ? [entry.message as AgentMessage] : [],
    );
    skillOrchestration = buildMiraFormalSkillReceipt({
      sessionId: identity.sessionId,
      stageId: stage.id,
      bundle: skillBundle,
      messages,
      scenes,
      events,
    });
  }
  const video = isMiraVideoCreationPolicy(input.professionalCreationPolicy)
    ? await buildMiraFormalVideoReceipt({
        runtimeRequestId: spec.runtimeRequestId,
        buildItemId: spec.buildItemId,
        classroomId: stage.id,
        sessionId: identity.sessionId,
        scenes,
        traces: events
          .filter((event) => event.type === MIRA_FORMAL_VIDEO_EVENT)
          .map((event) => event.data),
      })
    : undefined;
  let teachingQuality: MiraTeachingQualityReceipt | undefined;
  let interactionDesign: InteractionDesignReceipt | undefined;
  let learnerDiscussionRepair: MiraFormalProfessionalRecoveryCompletion['learnerDiscussionRepair'];
  if (isMiraAdaptiveSkillCreationPolicy(input.professionalCreationPolicy)) {
    if (!skillBundle?.selectionPlan || !skillBundle.gradeBoundary || !skillBundle.teachingBrief)
      throw new Error('FORMAL_QUALITY_CONTEXT_MISSING');
    const qualityInput: FormalQualityInput = {
      stage,
      scenes,
      ownerId: identity.ownerId,
      sessionId: identity.sessionId,
      gradeBoundary: { ...skillBundle.gradeBoundary },
      selectionPlan: { ...skillBundle.selectionPlan },
      teachingBrief: skillBundle.teachingBrief,
      ...(plainObject(input.professionalCreationPolicy)?.modelPolicyId ? {
        modelPolicyId: plainObject(input.professionalCreationPolicy)!.modelPolicyId as MiraProfessionalModelPolicyId,
      } : {}),
      ...(skillBundle.playfulLearning ? { playfulLearning: skillBundle.playfulLearning } : {}),
      ...(formalDifficultyPolicy(input) ? {difficultyPolicy: formalDifficultyPolicy(input)} : {}),
      ...(isMiraInteractionCreationPolicy(input.professionalCreationPolicy)
        ? { interactionDesign: { policy: (input.professionalCreationPolicy as {interactionDesignPolicy: InteractionDesignContext['policy']}).interactionDesignPolicy,
            independentQuestionIds: spec.independent.map(question => question.id),
            ...(spec.assessmentMode === 'observed' ? { observedAssessment: {
              schemaVersion: 'mira.learning.observed-assessment.v1', criteria: spec.observations || [],
            } } : {}) } } : {}),
    };
    let quality = await reviewFormalCourse(qualityInput, undefined, { recheckUnsentBrowserReview: options.recheckUnsentBrowserReview,
      approvedReviewGrant: options.approvedReviewGrant,
      ...(options.cachedQualityOnly || options.learnerDiscussionRepair ? { cachedOnly: true } : {}) });
    if (options.learnerDiscussionRepair) {
      if (quality.status !== 'needs_revision' || !options.completionTailBudget)
        throw new Error('SAVED_STAGE_LEARNER_REPAIR_SOURCE_NOT_REJECTED');
      const revised = await repairFormalLearnerDiscussions(qualityInput, quality, {
        sourceSnapshotSha256: options.learnerDiscussionRepair.sourceSnapshotSha256,
        authorizationId: completionTailPaidBudget(options.completionTailBudget).authorizationId,
        repairReference: options.learnerDiscussionRepair.priorCompletionClaimSha256,
      }, { cachedResponseOnly: options.learnerDiscussionRepair.responseRecovery });
      scenes = revised.scenes;
      learnerDiscussionRepair = revised.receipt;
      if (assertProfessionalClassroom(stage, scenes, spec, identity.sessionId, document.outline) !== speechActionCount)
        throw new Error('SAVED_STAGE_LEARNER_REPAIR_SPEECH_CHANGED');
      assertMiraFormalPlayfulScenes(scenes, formalPlayfulContext(input.professionalCreationPolicy, spec));
      // A derived snapshot gets the complete ordinary browser, visual and
      // pedagogical review. The rejected source report is never overwritten.
      quality = await reviewFormalCourse({ ...qualityInput, scenes }, undefined,
        options.learnerDiscussionAudioTail ? { cachedOnly: true }
          : { approvedReviewGrant: options.learnerDiscussionRepair.reviewGrant });
    }
    if (quality.status !== 'passed' || !quality.receipt)
      throw new Error(
        `FORMAL_QUALITY_FINAL_SNAPSHOT_REJECTED: ${JSON.stringify(quality.issues).slice(0, 6000)}`,
      );
    teachingQuality = quality.receipt;
    if (isMiraInteractionCreationPolicy(input.professionalCreationPolicy)) {
      if (!quality.interactionDesign) throw new Error('FORMAL_INTERACTION_FINAL_RECEIPT_MISSING');
      interactionDesign = quality.interactionDesign;
    }
  }
  const professionalCreation = buildProfessionalCreationReceipt(
    input,
    spec,
    stage.id,
    identity.sessionId,
    skillOrchestration,
    teachingQuality,
    interactionDesign,
  );
  const media = isMiraImageCreationPolicy(input.professionalCreationPolicy)
    ? await buildMiraFormalMediaReceipt({
        runtimeRequestId: spec.runtimeRequestId,
        buildItemId: spec.buildItemId,
        classroomId: stage.id,
        sessionId: identity.sessionId,
        scenes,
        traces: events
          .filter((event) => event.type === MIRA_FORMAL_IMAGE_EVENT)
          .map((event) => event.data),
      }, {
        imagePolicy: getMiraFormalImagePolicy(input.professionalCreationPolicy),
      })
    : undefined;
  await options.onProgress?.({
    step: 'generating_tts',
    progress: 50,
    message: 'Professional classroom passed research and structure gates; validating formal audio',
    scenesGenerated: scenes.length,
    totalScenes: scenes.length,
  });
  if (options.asrComparisonRevalidation && (!options.cachedQualityOnly ||
    normalizeAsrComparisonReferences(options.asrComparisonRevalidation).some(reference => reference.sessionId !== identity.sessionId)))
    throw new Error('SAVED_ASR_COMPARISON_CONTEXT_INVALID');
  const learnerDiscussionAudioTail = options.learnerDiscussionAudioTail
    ? await repairLearnerAudioTail(options.learnerDiscussionAudioTail,
      { buildItemId: spec.buildItemId, subject: spec.course.subject, stage, scenes },
      learnerDiscussionRepair, teachingQuality?.receiptSha256) : undefined;
  const formalAudio: MiraFormalAudioLifecycleReceipt = await completeMiraFormalAudioLifecycle(
    { buildItemId: spec.buildItemId, subject: spec.course.subject, stage, scenes },
    undefined,
    {
      asrComparisonRevalidation: options.asrComparisonRevalidation,
      onProgress: async ({ phase, completed, total }) => {
        const completedWork = (completed - 1) * 2 + (phase === 'tts' ? 1 : 2);
        await options.onProgress?.({
          step: 'generating_tts',
          progress: 50 + Math.floor((completedWork / (total * 2)) * 44),
          message:
            phase === 'tts'
              ? `Generated and verified formal audio ${completed}/${total}`
              : `Validated formal ASR round trip ${completed}/${total}`,
          scenesGenerated: scenes.length,
          totalScenes: scenes.length,
        });
      },
    },
  );
  if (
    formalAudio.expectedSegmentCount !== speechActionCount ||
    formalAudio.ttsSucceededCount !== speechActionCount ||
    formalAudio.asrPassedCount !== speechActionCount ||
    formalAudio.segments.length !== speechActionCount
  ) {
    throw new Error('FORMAL_PROFESSIONAL_AUDIO_COUNT_INVALID');
  }
  const narrationAssets = sceneLearningContract
    ? await materializeFormalNarration(stage, scenes, formalAudio) : undefined;
  await options.onProgress?.({
    step: 'persisting',
    progress: 98,
    message: 'Saving the validated classroom to the runtime',
    scenesGenerated: scenes.length,
    totalScenes: scenes.length,
  });
  const persisted = await persistClassroom({ id: stage.id, stage, scenes }, options.baseUrl);
  await options.onProgress?.({
    step: 'completed',
    progress: 100,
    message: 'OpenMAIC courseware workflow completed with web research and citations',
    scenesGenerated: scenes.length,
    totalScenes: scenes.length,
  });
  return {
    ...(learnerDiscussionRepair ? { learnerDiscussionRepair } : {}),
    ...(learnerDiscussionAudioTail ? { learnerDiscussionAudioTail } : {}),
    result: {
      id: persisted.id,
      url: persisted.url,
      stage,
      scenes,
      scenesCount: scenes.length,
      speechActionCount,
      createdAt: persisted.createdAt,
      formalAudio,
      ...(narrationAssets ? { narrationAssets } : {}),
      professionalCreation,
      research,
      ...(media ? { media } : {}),
      ...(video ? { video } : {}),
    },
    repair: {
      sessionId: identity.sessionId,
      stageId,
      sourceUrls: canonicalized.sourceUrls,
      beforeScenesSha256: canonicalized.beforeScenesSha256,
      afterScenesSha256: canonicalized.afterScenesSha256,
      repairedSceneIds: canonicalized.repairedSceneIds,
    },
  };
}

/**
 * Resume only the deterministic post-Agent half of formal generation. The
 * succeeded session, its events, fetched material, and persisted document are
 * read in place; this path never creates/runs an Agent session and never calls
 * web_search, fetch_url, an LLM, or a media-generation model.
 */
export async function recoverMiraFormalProfessionalClassroomFromSucceededSession(
  input: GenerateClassroomInput,
  options: {
    baseUrl: string;
    expectedSessionId: string;
    expectedStageId: string;
    onProgress?: (progress: ClassroomGenerationProgress) => Promise<void> | void;
  },
): Promise<MiraFormalProfessionalRecoveryCompletion> {
  const spec = parseFormalCoursewareSpec(input);
  const identity = await requireSucceededProfessionalSession(input, spec);
  if (identity.sessionId !== options.expectedSessionId) {
    throw new Error('FORMAL_PROFESSIONAL_RECOVERY_SESSION_MISMATCH');
  }
  return completeMiraFormalProfessionalClassroom(input, spec, identity, {
    ...options,
    requireCitationRepair: true,
  });
}

export interface MiraSavedStageRecoveryInput {
  expectedSessionId: string;
  expectedStageId: string;
  expectedSourceSnapshotSha256: string;
  scenes: Scene[];
}

/** Reorder teaching pages without changing scene identities or locked quizzes. */
export function validateMiraFormalSavedStageSceneRepair(
  sourceScenes: readonly Scene[],
  repairedScenes: readonly Scene[],
): Scene[] {
  const reject = () => { throw new Error('FORMAL_SAVED_STAGE_LOCKED_ASSESSMENT_CHANGED'); };
  const ordered = (scenes: readonly Scene[]) => {
    if (scenes.some((scene) => !scene || !Number.isFinite(scene.order))
        || new Set(scenes.map((scene) => scene.id)).size !== scenes.length
        || new Set(scenes.map((scene) => scene.order)).size !== scenes.length) reject();
    return [...scenes].sort((a, b) => a.order - b.order);
  };
  const source = ordered(sourceScenes);
  const repaired = ordered(repairedScenes);
  const sourceById = new Map(source.map((scene) => [scene.id, scene]));
  if (source.length !== repaired.length || repaired.some((target) => {
    const original = sourceById.get(target.id);
    return !original || original.type !== target.type || original.stageId !== target.stageId
      || (original.type === 'quiz' && qualitySha(original.content) !== qualitySha(target.content));
  })) reject();
  const sourceQuizzes = source.filter((scene) => scene.type === 'quiz');
  const repairedQuizzes = repaired.filter((scene) => scene.type === 'quiz');
  if (sourceQuizzes.some((scene, index) => scene.id !== repairedQuizzes[index]?.id)) reject();
  return repaired;
}

/** Operator-only recovery of a terminal, persisted course. No Agent is resumed.
 * Source events, research, immutable assessment and all release gates still apply.
 * The source document and terminal Agent remain intact for audit. */
export async function prepareMiraFormalSavedStageRecovery(
  input: GenerateClassroomInput,
  repair: MiraSavedStageRecoveryInput,
) {
  const { qualitySnapshot } = await import('./mira-formal-quality-contract');
  const spec = parseFormalCoursewareSpec(input);
  const identity = professionalIdentity(input);
  const session = await (await getAgentSessionStore()).getSession(identity.sessionId);
  if (!session || !['succeeded', 'failed', 'cancelled'].includes(session.status)
      || identity.sessionId !== repair.expectedSessionId
      || session.ownerId !== identity.ownerId || session.prompt !== professionalPrompt(input, spec)
      || session.origin !== professionalSessionOrigin(input) || session.existingCourse
      || !isMiraFormalProfessionalSessionIdentity({ ownerId: session.ownerId,
        sessionId: session.id, skillId: session.skillId }))
    throw new Error('FORMAL_SAVED_STAGE_SESSION_MISMATCH');
  const events = await readAllSessionEvents(identity.sessionId);
  const stageId = resolveMiraFormalStageId(events);
  const document = await (await getOwnerScopedDocumentStore(identity.ownerId)).loadDocument(stageId);
  if (!document || stageId !== repair.expectedStageId
      || qualitySha(qualitySnapshot(document.stage, document.scenes)) !== repair.expectedSourceSnapshotSha256)
    throw new Error('FORMAL_SAVED_STAGE_SOURCE_MISMATCH');
  const repairedScenes = validateMiraFormalSavedStageSceneRepair(document.scenes, repair.scenes);
  const promoted = promoteProfessionalDocument(document.stage as Stage, repairedScenes, spec,
    isMiraAdaptiveSkillCreationPolicy(input.professionalCreationPolicy),
    !!formalLearningContract(input.professionalCreationPolicy, spec, formalContractPayload(input)));
  assertProfessionalClassroom(promoted.stage, promoted.scenes, spec, identity.sessionId, document.outline);
  const evidence = await withPaidBudget(input.paidBudget, identity.sessionId + ':saved-stage-preparation',
    () => loadResearchEvidence(events, identity.sessionId));
  const canonicalized = canonicalizeMiraFormalResearchFooters(promoted.scenes, evidence.fetched);
  buildResearchReceipt(evidence, canonicalized.scenes, spec, identity.sessionId);
  return { ...identity, stage: promoted.stage, scenes: canonicalized.scenes,
    originalSessionStatus: session.status };
}

/** May spend only the remaining independent review and required TTS/ASR work;
 * unlike citation-only recovery this is explicitly NOT a zero-model path. */
export async function recoverMiraFormalSavedStage(
  input: GenerateClassroomInput,
  repair: MiraSavedStageRecoveryInput,
  options: { baseUrl: string; cachedQualityOnly?: boolean; approvedReviewGrant?: FormalQualityReviewGrant;
    asrComparisonRevalidation?: AsrComparisonReferences;
    completionTailBudget?: ValidatedCompletionTailBudget;
    learnerDiscussionAudioTail?: ValidatedLearnerAudioTail;
    learnerDiscussionRepairClaimSha256?: string;
    learnerDiscussionResponseRecovery?: LearnerDiscussionResponseRecovery;
    learnerDiscussionReviewGrant?: FormalQualityReviewGrant;
    onProgress?: (progress: ClassroomGenerationProgress) => Promise<void> | void },
) {
  const prepared = await prepareMiraFormalSavedStageRecovery(input, repair);
  const spec = parseFormalCoursewareSpec(input);
  const { learnerDiscussionRepairClaimSha256, learnerDiscussionResponseRecovery, learnerDiscussionReviewGrant, ...completionOptions } = options;
  if (learnerDiscussionReviewGrant && (!learnerDiscussionRepairClaimSha256 || !learnerDiscussionResponseRecovery))
    throw new Error('SAVED_STAGE_LEARNER_REVIEW_PRIOR_RECOVERY_REQUIRED');
  if (learnerDiscussionResponseRecovery && !learnerDiscussionRepairClaimSha256)
    throw new Error('SAVED_STAGE_LEARNER_RESPONSE_RECOVERY_CLAIM_REQUIRED');
  if (learnerDiscussionRepairClaimSha256 && (!/^[a-f0-9]{64}$/.test(learnerDiscussionRepairClaimSha256)
      || !options.completionTailBudget))
    throw new Error('SAVED_STAGE_LEARNER_REPAIR_CLAIM_INVALID');
  if (options.completionTailBudget) {
    const { qualitySha, qualitySnapshot } = await import('./mira-formal-quality-contract');
    assertCompletionTailExecution(options.completionTailBudget, {
      parentAuthorizationId: parsePaidBudget(input.paidBudget).authorizationId,
      buildItemId: spec.buildItemId, runtimeRequestId: spec.runtimeRequestId,
      formalInputSha256: qualitySha(input), sourceSnapshotSha256: repair.expectedSourceSnapshotSha256,
      repairSnapshotSha256: qualitySha(qualitySnapshot(prepared.stage, prepared.scenes)),
      sessionId: prepared.sessionId, ownerId: prepared.ownerId, stageId: prepared.stage.id,
      speechActionCount: prepared.scenes.flatMap(scene => scene.actions ?? []).filter(action => action.type === 'speech').length,
      sceneIds: prepared.scenes.map(scene => scene.id),
      lockedQuestionIds: [...spec.guided, ...spec.independent].map(question => question.id),
    });
  }
  return completeMiraFormalProfessionalClassroom(input, spec, prepared,
    { ...completionOptions, expectedStageId: repair.expectedStageId, recoveredScenes: repair.scenes,
      ...(learnerDiscussionRepairClaimSha256 ? { learnerDiscussionRepair: {
        sourceSnapshotSha256: repair.expectedSourceSnapshotSha256,
        priorCompletionClaimSha256: learnerDiscussionRepairClaimSha256,
        responseRecovery: learnerDiscussionResponseRecovery,
        reviewGrant: learnerDiscussionReviewGrant,
      } } : {}),
      recheckUnsentBrowserReview: true });
}

export async function generateMiraFormalProfessionalClassroom(
  input: GenerateClassroomInput,
  options: {
    baseUrl: string;
    onProgress?: (progress: ClassroomGenerationProgress) => Promise<void> | void;
  },
): Promise<GenerateClassroomResult> {
  const spec = parseFormalCoursewareSpec(input);
  await options.onProgress?.({
    step: 'researching',
    progress: 10,
    message: 'Starting the unattended OpenMAIC courseware workflow with required web research',
    scenesGenerated: 0,
    totalScenes: 0,
  });
  const { identity } = await createOrReuseProfessionalSession(input, spec);
  await waitForMiraFormalProfessionalSession(identity, options.onProgress);
  const completed = await completeMiraFormalProfessionalClassroom(input, spec, identity, options);
  return completed.result;
}

/** Reattach the persisted Agent; this path cannot enqueue another session. */
export async function resumeMiraFormalProfessionalClassroom(
  input: GenerateClassroomInput,
  options: {
    baseUrl: string;
    onProgress?: (progress: ClassroomGenerationProgress) => Promise<void> | void;
  },
): Promise<GenerateClassroomResult> {
  const spec = parseFormalCoursewareSpec(input);
  const { identity } = await createOrReuseProfessionalSession(input, spec, true);
  await waitForMiraFormalProfessionalSession(identity, options.onProgress);
  await requireSucceededProfessionalSession(input, spec);
  const completed = await completeMiraFormalProfessionalClassroom(input, spec, identity, options);
  return completed.result;
}
