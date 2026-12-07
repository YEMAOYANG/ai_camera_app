import { parsePaidBudget } from './mira-paid-budget';
import { timingSafeEqual } from 'node:crypto';
import type { NextRequest } from 'next/server';
import type { GenerateClassroomInput } from '@/lib/server/classroom-generation';
import { MIRA_FORMAL_SKILL_ORCHESTRATION_POLICY } from './mira-formal-skill-policy';
import { MIRA_ADAPTIVE_SKILL_ORCHESTRATION_POLICY } from './mira-formal-skill-selection';
import { MIRA_TEACHING_QUALITY_POLICY } from './mira-formal-quality-contract';
import { MIRA_INTERACTION_DESIGN_POLICY, MIRA_MULTISTATE_INTERACTION_POLICY } from './mira-formal-interaction-design';
import { MIRA_FORMAL_PLAYFUL_POLICY, MIRA_FORMAL_PLAYFUL_3D_POLICY } from './mira-formal-playful-policy';
import { MIRA_FORMAL_SCENE_LEARNING_POLICY } from './mira-formal-learning-contract';
import { MIRA_FLASH_CANDIDATE_MODEL_POLICY_ID, MIRA_PRO_CURRENT_FLASH_MODEL_POLICY_ID, MIRA_PROFESSIONAL_MODEL_POLICY_ID, getMiraSelectedModelPolicyId } from './model-routes';

export const MIRA_FORMAL_RUNTIME_CONTRACT_VERSION =
  'mira.openmaic.formal-runtime.v4-deepseek-professional' as const;

export const MIRA_COURSEWARE_AUTHORITY_SCHEMA =
  'mira.openmaic.courseware-authority.v2-professional' as const;

export const MIRA_COURSEWARE_AUTHORITY = {
  schemaVersion: MIRA_COURSEWARE_AUTHORITY_SCHEMA,
  generationOwner: 'openmaic',
  providerInvocation: 'professional_agent',
  classroomCompilation: 'professional_skill_workflow',
  backendProviderCredentialsAccepted: false,
} as const;

// Persisted v4 jobs keep this exact object and their original input hash.
export const MIRA_LEGACY_PROFESSIONAL_CREATION_POLICY = {
  schemaVersion: 'mira.openmaic.professional-creation.v1',
  mode: 'professional_skill',
  workflowVersion: 'openmaic-pro-agent.v1',
  skillId: 'mira-primary-courseware',
  supportingSkillIds: ['k12-core-literacy-planning', 'deep-interactive'],
  userPromptRequired: false,
  webSearch: {
    enabled: true,
    providerManaged: true,
    maxCalls: 4,
    citationsRequired: true,
    primarySourcesPreferred: true,
    minimumFetchedSources: 1,
  },
  studentToolsEnabled: false,
} as const;

// Historical jobs, receipts and input hashes retain this exact provider/model
// identity. They may be validated and played, but must never be silently
// resumed through a different image model.
export const MIRA_LEGACY_FORMAL_IMAGE_POLICY = {
  schemaVersion: 'mira.openmaic.formal-image-policy.v1',
  policyId: 'mira-formal-qwen-image.v1',
  enabled: true,
  providerManaged: true,
  providerId: 'qwen-image',
  modelId: 'qwen-image-max',
  usage: 'teaching_need',
  assetValidationRequired: true,
} as const;

// New jobs use a new frozen identity for the operator-selected DashScope
// model. Changing a provider model always creates another policy identity.
export const MIRA_FORMAL_IMAGE_POLICY = {
  schemaVersion: 'mira.openmaic.formal-image-policy.v2',
  policyId: 'mira-formal-qwen-image.v2',
  enabled: true,
  providerManaged: true,
  providerId: 'qwen-image',
  modelId: 'qwen-image-3.0',
  usage: 'teaching_need',
  assetValidationRequired: true,
} as const;

export type MiraFormalImagePolicy =
  | typeof MIRA_LEGACY_FORMAL_IMAGE_POLICY
  | typeof MIRA_FORMAL_IMAGE_POLICY;

export const MIRA_IMAGE_PROFESSIONAL_CREATION_POLICY = {
  ...MIRA_LEGACY_PROFESSIONAL_CREATION_POLICY,
  image: MIRA_LEGACY_FORMAL_IMAGE_POLICY,
} as const;

export const MIRA_INTEGRATED_PROFESSIONAL_CREATION_POLICY = {
  ...MIRA_IMAGE_PROFESSIONAL_CREATION_POLICY,
  skillOrchestration: MIRA_FORMAL_SKILL_ORCHESTRATION_POLICY,
} as const;

export const MIRA_PROFESSIONAL_CREATION_POLICY = {
  ...MIRA_IMAGE_PROFESSIONAL_CREATION_POLICY,
  skillOrchestration: MIRA_ADAPTIVE_SKILL_ORCHESTRATION_POLICY,
  teachingQuality: MIRA_TEACHING_QUALITY_POLICY,
} as const;

// Keep the existing adaptive policy byte-for-byte for persisted v2 requests.
export const MIRA_FORMAL_VIDEO_POLICY = {
  schemaVersion: 'mira.openmaic.formal-video-policy.v1',
  policyId: 'mira-formal-happyhorse-video.v1',
  enabled: true,
  providerManaged: true,
  providerId: 'happyhorse',
  modelId: 'happyhorse-1.0-t2v',
  usage: 'teaching_need',
  maxCalls: 1,
  maxVideos: 1,
  durationSec: 5,
  resolution: '720p',
  aspectRatio: '16:9',
  assetValidationRequired: true,
} as const;

export const MIRA_VIDEO_PROFESSIONAL_CREATION_POLICY = {
  ...MIRA_PROFESSIONAL_CREATION_POLICY,
  video: MIRA_FORMAL_VIDEO_POLICY,
} as const;

// New jobs opt into this policy; never mutate the persisted video policy above.
export const MIRA_INTERACTION_PROFESSIONAL_CREATION_POLICY = {
  ...MIRA_VIDEO_PROFESSIONAL_CREATION_POLICY,
  interactionDesignPolicy: MIRA_INTERACTION_DESIGN_POLICY,
} as const;

export const MIRA_MULTISTATE_PROFESSIONAL_CREATION_POLICY = {
  ...MIRA_VIDEO_PROFESSIONAL_CREATION_POLICY, interactionDesignPolicy: MIRA_MULTISTATE_INTERACTION_POLICY,
} as const;

// A new identity opts into AI-designed play; previously stored policies stay frozen.
export const MIRA_PLAYFUL_PROFESSIONAL_CREATION_POLICY = {
  ...MIRA_MULTISTATE_PROFESSIONAL_CREATION_POLICY,
  playfulLearningPolicy: MIRA_FORMAL_PLAYFUL_POLICY,
} as const;

export const MIRA_PLAYFUL_3D_PROFESSIONAL_CREATION_POLICY = {
  ...MIRA_MULTISTATE_PROFESSIONAL_CREATION_POLICY,
  playfulLearningPolicy: MIRA_FORMAL_PLAYFUL_3D_POLICY,
} as const;

export const MIRA_FLASH_CANDIDATE_PROFESSIONAL_CREATION_POLICY = {
  ...MIRA_PLAYFUL_PROFESSIONAL_CREATION_POLICY,
  modelPolicyId: MIRA_FLASH_CANDIDATE_MODEL_POLICY_ID,
  sceneLearningPolicy: MIRA_FORMAL_SCENE_LEARNING_POLICY,
} as const;

export const MIRA_PRO_CURRENT_FLASH_PROFESSIONAL_CREATION_POLICY = {
  ...MIRA_PLAYFUL_PROFESSIONAL_CREATION_POLICY,
  modelPolicyId: MIRA_PRO_CURRENT_FLASH_MODEL_POLICY_ID,
} as const;
export const MIRA_PRO_CURRENT_FLASH_3D_PROFESSIONAL_CREATION_POLICY = {
  ...MIRA_PLAYFUL_3D_PROFESSIONAL_CREATION_POLICY,
  modelPolicyId: MIRA_PRO_CURRENT_FLASH_MODEL_POLICY_ID,
} as const;

// Current jobs receive Qwen Image 3.0 through new creation-policy identities.
// Every creation policy above remains byte-for-byte stable for persisted jobs.
export const MIRA_QWEN3_PLAYFUL_PROFESSIONAL_CREATION_POLICY = {
  ...MIRA_PLAYFUL_PROFESSIONAL_CREATION_POLICY,
  image: MIRA_FORMAL_IMAGE_POLICY,
} as const;
export const MIRA_QWEN3_PLAYFUL_3D_PROFESSIONAL_CREATION_POLICY = {
  ...MIRA_PLAYFUL_3D_PROFESSIONAL_CREATION_POLICY,
  image: MIRA_FORMAL_IMAGE_POLICY,
} as const;
export const MIRA_QWEN3_FLASH_CANDIDATE_PROFESSIONAL_CREATION_POLICY = {
  ...MIRA_FLASH_CANDIDATE_PROFESSIONAL_CREATION_POLICY,
  image: MIRA_FORMAL_IMAGE_POLICY,
} as const;
export const MIRA_QWEN3_PRO_CURRENT_FLASH_PROFESSIONAL_CREATION_POLICY = {
  ...MIRA_PRO_CURRENT_FLASH_PROFESSIONAL_CREATION_POLICY,
  image: MIRA_FORMAL_IMAGE_POLICY,
} as const;
export const MIRA_QWEN3_PRO_CURRENT_FLASH_3D_PROFESSIONAL_CREATION_POLICY = {
  ...MIRA_PRO_CURRENT_FLASH_3D_PROFESSIONAL_CREATION_POLICY,
  image: MIRA_FORMAL_IMAGE_POLICY,
} as const;

export const MIRA_SUPPORTED_PLAYFUL_PROFESSIONAL_POLICIES = [
  MIRA_PLAYFUL_PROFESSIONAL_CREATION_POLICY, MIRA_PLAYFUL_3D_PROFESSIONAL_CREATION_POLICY,
  MIRA_FLASH_CANDIDATE_PROFESSIONAL_CREATION_POLICY, MIRA_PRO_CURRENT_FLASH_PROFESSIONAL_CREATION_POLICY,
  MIRA_PRO_CURRENT_FLASH_3D_PROFESSIONAL_CREATION_POLICY,
  MIRA_QWEN3_PLAYFUL_PROFESSIONAL_CREATION_POLICY, MIRA_QWEN3_PLAYFUL_3D_PROFESSIONAL_CREATION_POLICY,
  MIRA_QWEN3_FLASH_CANDIDATE_PROFESSIONAL_CREATION_POLICY,
  MIRA_QWEN3_PRO_CURRENT_FLASH_PROFESSIONAL_CREATION_POLICY,
  MIRA_QWEN3_PRO_CURRENT_FLASH_3D_PROFESSIONAL_CREATION_POLICY,
] as const;

export type MiraProfessionalCreationPolicy =
  | typeof MIRA_LEGACY_PROFESSIONAL_CREATION_POLICY
  | typeof MIRA_IMAGE_PROFESSIONAL_CREATION_POLICY
  | typeof MIRA_INTEGRATED_PROFESSIONAL_CREATION_POLICY
  | typeof MIRA_PROFESSIONAL_CREATION_POLICY
  | typeof MIRA_VIDEO_PROFESSIONAL_CREATION_POLICY
  | typeof MIRA_INTERACTION_PROFESSIONAL_CREATION_POLICY
  | typeof MIRA_MULTISTATE_PROFESSIONAL_CREATION_POLICY
  | typeof MIRA_PLAYFUL_PROFESSIONAL_CREATION_POLICY
  | typeof MIRA_PLAYFUL_3D_PROFESSIONAL_CREATION_POLICY
  | typeof MIRA_FLASH_CANDIDATE_PROFESSIONAL_CREATION_POLICY
  | typeof MIRA_PRO_CURRENT_FLASH_PROFESSIONAL_CREATION_POLICY
  | typeof MIRA_PRO_CURRENT_FLASH_3D_PROFESSIONAL_CREATION_POLICY
  | typeof MIRA_QWEN3_PLAYFUL_PROFESSIONAL_CREATION_POLICY
  | typeof MIRA_QWEN3_PLAYFUL_3D_PROFESSIONAL_CREATION_POLICY
  | typeof MIRA_QWEN3_FLASH_CANDIDATE_PROFESSIONAL_CREATION_POLICY
  | typeof MIRA_QWEN3_PRO_CURRENT_FLASH_PROFESSIONAL_CREATION_POLICY
  | typeof MIRA_QWEN3_PRO_CURRENT_FLASH_3D_PROFESSIONAL_CREATION_POLICY;

export const MIRA_FORMAL_RUNTIME_CLASSROOM_CONTRACT = {
  schemaVersion: MIRA_FORMAL_RUNTIME_CONTRACT_VERSION,
  scenePlanning: {
    mode: 'adaptive',
    authority: 'openmaic_professional_agent',
    exactCountRequired: false,
    allowedSceneTypes: ['slide', 'quiz', 'interactive', 'pbl'],
    requiredSceneTypes: ['slide', 'quiz', 'interactive'],
    defaultDurationMinutes: { min: 15, max: 30 },
    scenesPerMinute: { min: 1, max: 2 },
    maxSceneCount: 60,
  },
  roster: { teacherCount: 1, peerCount: 4 },
  speechRequiredForEveryScene: true,
  speechActions: {
    perScene: { min: 1, max: 20 },
    total: { min: 1, max: 240 },
    interactiveSpotlightRequired: false,
  },
  distinctPeerDiscussions: 2,
  teacherEvidence: ['spotlight', 'widget_highlight'],
  slideSpotlight: {
    minimumPerSlide: 1,
    targetMustBeRenderable: true,
    focusExplanationSequenceRequired: true,
    consecutiveSpotlightsAllowed: true,
  },
  interactive: {
    allowedWidgetTypes: ['simulation', 'diagram', 'code', 'game', 'visualization3d'],
    widgetConfigRequired: true,
    productiveScriptRequired: true,
    noopRejected: true,
    fake3dRejected: true,
  },
  whiteboardRequired: false,
} as const;

export const MIRA_FORMAL_GENERATION_POLICY = {
  enforced: true,
  policyId: MIRA_FORMAL_RUNTIME_CONTRACT_VERSION,
  idempotencyKey: 'runtimeRequestId',
  queryByRuntimeRequestId: true,
  speechAudioGenerated: true,
  coursewareAuthority: MIRA_COURSEWARE_AUTHORITY,
  professionalCreation: MIRA_QWEN3_PLAYFUL_PROFESSIONAL_CREATION_POLICY,
  studentRuntimeEvents: {
    enforced: true,
    schemaVersion: 'mira.openmaic.student-runtime-events.v1',
    classroomAuthoritySchema: 'mira.openmaic.runtime-event-authority.v1',
    endpoint: '/mira/runtime-events',
    authority: 'mira-backend',
    clientIdentityAccepted: false,
    clientScoreAccepted: false,
  },
  contract: MIRA_FORMAL_RUNTIME_CLASSROOM_CONTRACT,
} as const;

const REQUEST_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, item]) => [key, canonical(item)]),
    );
  }
  return value;
}

export function isExactMiraFormalRuntimeContract(value: unknown): boolean {
  return (
    JSON.stringify(canonical(value)) ===
    JSON.stringify(canonical(MIRA_FORMAL_RUNTIME_CLASSROOM_CONTRACT))
  );
}

export function isExactMiraCoursewareAuthority(value: unknown): boolean {
  return JSON.stringify(canonical(value)) === JSON.stringify(canonical(MIRA_COURSEWARE_AUTHORITY));
}

export function isExactMiraProfessionalCreationPolicy(value: unknown): boolean {
  return (
    isMiraImageCreationPolicy(value) ||
    JSON.stringify(canonical(value)) ===
      JSON.stringify(canonical(MIRA_LEGACY_PROFESSIONAL_CREATION_POLICY))
  );
}

export function isMiraImageCreationPolicy(value: unknown): boolean {
  return (
    isMiraIntegratedSkillCreationPolicy(value) ||
    JSON.stringify(canonical(value)) ===
      JSON.stringify(canonical(MIRA_IMAGE_PROFESSIONAL_CREATION_POLICY))
  );
}

export function isMiraIntegratedSkillCreationPolicy(value: unknown): boolean {
  return (
    isMiraAdaptiveSkillCreationPolicy(value) ||
    JSON.stringify(canonical(value)) ===
      JSON.stringify(canonical(MIRA_INTEGRATED_PROFESSIONAL_CREATION_POLICY))
  );
}

export function isMiraAdaptiveSkillCreationPolicy(value: unknown): boolean {
  return (
    isMiraVideoCreationPolicy(value) ||
    JSON.stringify(canonical(value)) ===
      JSON.stringify(canonical(MIRA_PROFESSIONAL_CREATION_POLICY))
  );
}

export function isMiraVideoCreationPolicy(value: unknown): boolean {
  return (
    isMiraInteractionCreationPolicy(value) ||
    JSON.stringify(canonical(value)) ===
    JSON.stringify(canonical(MIRA_VIDEO_PROFESSIONAL_CREATION_POLICY))
  );
}

export function isMiraInteractionCreationPolicy(value: unknown): boolean {
  return [MIRA_INTERACTION_PROFESSIONAL_CREATION_POLICY, MIRA_MULTISTATE_PROFESSIONAL_CREATION_POLICY, ...MIRA_SUPPORTED_PLAYFUL_PROFESSIONAL_POLICIES].some(policy => JSON.stringify(canonical(value)) === JSON.stringify(canonical(policy)));
}

export function getMiraFormalImagePolicy(
  value: unknown,
): MiraFormalImagePolicy | undefined {
  if (!isMiraImageCreationPolicy(value) || !value || typeof value !== 'object') return undefined;
  const image = (value as { image?: unknown }).image;
  if (JSON.stringify(canonical(image)) === JSON.stringify(canonical(MIRA_FORMAL_IMAGE_POLICY)))
    return MIRA_FORMAL_IMAGE_POLICY;
  if (JSON.stringify(canonical(image)) === JSON.stringify(canonical(MIRA_LEGACY_FORMAL_IMAGE_POLICY)))
    return MIRA_LEGACY_FORMAL_IMAGE_POLICY;
  return undefined;
}

export function assertMiraFormalGenerationInput(
  input: GenerateClassroomInput,
): asserts input is GenerateClassroomInput & {
  runtimeRequestId: string;
  formalRuntimeContract: typeof MIRA_FORMAL_RUNTIME_CLASSROOM_CONTRACT;
  coursewareAuthority: typeof MIRA_COURSEWARE_AUTHORITY;
  professionalCreationPolicy: MiraProfessionalCreationPolicy;
} {
  if (input.paidBudget !== undefined || isMiraInteractionCreationPolicy(input.professionalCreationPolicy))
    parsePaidBudget(input.paidBudget);
  if (!REQUEST_ID.test(input.runtimeRequestId || '')) {
    throw new Error('FORMAL_RUNTIME_REQUEST_ID_INVALID');
  }
  if (!isExactMiraFormalRuntimeContract(input.formalRuntimeContract)) {
    throw new Error('FORMAL_RUNTIME_CONTRACT_INVALID');
  }
  if (!isExactMiraCoursewareAuthority(input.coursewareAuthority)) {
    throw new Error('FORMAL_COURSEWARE_AUTHORITY_INVALID');
  }
  if (!isExactMiraProfessionalCreationPolicy(input.professionalCreationPolicy)) {
    throw new Error('FORMAL_PROFESSIONAL_CREATION_POLICY_INVALID');
  }
  const creationModelPolicy = (input.professionalCreationPolicy as { modelPolicyId?: string }).modelPolicyId
    ?? MIRA_PROFESSIONAL_MODEL_POLICY_ID;
  if (creationModelPolicy !== (getMiraSelectedModelPolicyId() ?? MIRA_PROFESSIONAL_MODEL_POLICY_ID))
    throw new Error('FORMAL_PROFESSIONAL_MODEL_POLICY_MISMATCH');
  if (
    !input.requirement.trim() ||
    input.pdfContent !== undefined ||
    input.enableWebSearch !== true ||
    input.enableImageGeneration !== isMiraImageCreationPolicy(input.professionalCreationPolicy) ||
    input.enableVideoGeneration !== isMiraVideoCreationPolicy(input.professionalCreationPolicy) ||
    input.enableTTS !== false ||
    input.agentMode !== 'generate' ||
    input.webSearchProviderId !== undefined ||
    input.webSearchApiKey !== undefined ||
    input.webSearchModelId !== undefined ||
    input.baiduSubSources !== undefined
  ) {
    throw new Error('FORMAL_RUNTIME_INPUT_POLICY_INVALID');
  }
}

export function getMiraFormalGenerationRuntimePolicy() {
  if (getMiraSelectedModelPolicyId() === MIRA_FLASH_CANDIDATE_MODEL_POLICY_ID) {
    return { ...MIRA_FORMAL_GENERATION_POLICY,
      professionalCreation: MIRA_QWEN3_FLASH_CANDIDATE_PROFESSIONAL_CREATION_POLICY };
  }
  if (getMiraSelectedModelPolicyId() === MIRA_PRO_CURRENT_FLASH_MODEL_POLICY_ID) {
    return { ...MIRA_FORMAL_GENERATION_POLICY,
      professionalCreation: MIRA_QWEN3_PRO_CURRENT_FLASH_PROFESSIONAL_CREATION_POLICY };
  }
  return MIRA_FORMAL_GENERATION_POLICY;
}

export function authorizeMiraFormalGenerationRequest(req: NextRequest): boolean {
  const expected = process.env.MIRA_INTERNAL_API_TOKEN?.trim() || '';
  const supplied = req.headers.get('x-mira-internal-token')?.trim() || '';
  if (!expected || !supplied) return false;
  const expectedBytes = Buffer.from(expected);
  const suppliedBytes = Buffer.from(supplied);
  return (
    expectedBytes.length === suppliedBytes.length && timingSafeEqual(expectedBytes, suppliedBytes)
  );
}
