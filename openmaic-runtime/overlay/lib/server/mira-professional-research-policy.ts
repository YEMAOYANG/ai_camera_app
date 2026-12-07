import { MIRA_FORMAL_SKILL_SESSION_ORIGIN } from './mira-formal-skill-policy';
import { MIRA_ADAPTIVE_SKILL_SESSION_ORIGIN } from './mira-formal-skill-selection';

export const MIRA_PROFESSIONAL_RESEARCH_POLICY = {
  schemaVersion: 'mira.openmaic.professional-research.v1',
  professionalWorkbench: {
    upstreamVersion: '1.0.0',
    primarySkillId: 'mira-primary-courseware',
    proModeAvailableToOperators: true,
    availableToStudentRuntime: false,
  },
  webSearch: {
    defaultEnabled: true,
    operatorOnly: false,
    formalGenerationEnabled: true,
    studentRuntimeEnabled: false,
    maxCallsPerCourse: 4,
    citationsRequired: true,
    primarySourcesPreferred: true,
  },
} as const;

export function getMiraProfessionalResearchPolicy() {
  return MIRA_PROFESSIONAL_RESEARCH_POLICY;
}

/**
 * Internal identity boundary for the parent-app-triggered formal courseware
 * workflow. Public Pro sessions never receive these deterministic ids, so
 * runner-only policy (no ask_user and durable research receipts) cannot be
 * activated by selecting the same Skill in the regular workbench.
 */
export const MIRA_FORMAL_PROFESSIONAL_OWNER_ID_PREFIX = 'mira-formal-professional:';
export const MIRA_FORMAL_PROFESSIONAL_SESSION_ID_PREFIX = 'miraformal_';
export const MIRA_FORMAL_PROFESSIONAL_PRIMARY_SKILL_ID = 'mira-primary-courseware';
// The persisted origin, rather than a global provider toggle or editable prompt,
// distinguishes new image-capable jobs from historical formal jobs on resume.
export const MIRA_FORMAL_IMAGE_SESSION_ORIGIN = 'mira-formal-professional-qwen-image-v1';
export const MIRA_FORMAL_VIDEO_SESSION_ORIGIN = 'mira-formal-professional-happyhorse-video-v1';
export const MIRA_FORMAL_IMAGE_V2_SESSION_ORIGIN = 'mira-formal-professional-qwen-image-v2';
export const MIRA_FORMAL_VIDEO_V2_SESSION_ORIGIN =
  'mira-formal-professional-happyhorse-video-qwen-image-v2';
export const MIRA_FORMAL_RESEARCH_SEARCH_EVENT_TYPE = 'mira_formal_research_search';
export const MIRA_FORMAL_RESEARCH_SEARCH_TRACE_SCHEMA_VERSION =
  'mira.openmaic.research-search-trace.v1';

const SHA256_HEX_PATTERN = '[0-9a-f]{64}';
const MIRA_FORMAL_PROFESSIONAL_OWNER_ID_RE = new RegExp(
  `^${MIRA_FORMAL_PROFESSIONAL_OWNER_ID_PREFIX}${SHA256_HEX_PATTERN}$`,
);
const MIRA_FORMAL_PROFESSIONAL_SESSION_ID_RE = new RegExp(
  `^${MIRA_FORMAL_PROFESSIONAL_SESSION_ID_PREFIX}${SHA256_HEX_PATTERN}$`,
);

export function isMiraFormalProfessionalOwnerId(ownerId: string): boolean {
  return MIRA_FORMAL_PROFESSIONAL_OWNER_ID_RE.test(ownerId);
}

export function isMiraFormalProfessionalSessionIdentity(input: {
  ownerId: string;
  sessionId: string;
  skillId?: string | null;
}): boolean {
  return (
    isMiraFormalProfessionalOwnerId(input.ownerId) &&
    MIRA_FORMAL_PROFESSIONAL_SESSION_ID_RE.test(input.sessionId) &&
    input.skillId === MIRA_FORMAL_PROFESSIONAL_PRIMARY_SKILL_ID
  );
}

export function isMiraFormalImageSession(input: {
  ownerId: string;
  sessionId: string;
  skillId?: string | null;
  origin?: string | null;
}): boolean {
  return (
    isMiraFormalProfessionalSessionIdentity(input) &&
    (input.origin === MIRA_FORMAL_IMAGE_SESSION_ORIGIN ||
      input.origin === MIRA_FORMAL_IMAGE_V2_SESSION_ORIGIN ||
      input.origin === MIRA_FORMAL_SKILL_SESSION_ORIGIN ||
      input.origin === MIRA_ADAPTIVE_SKILL_SESSION_ORIGIN ||
      input.origin === MIRA_FORMAL_VIDEO_SESSION_ORIGIN ||
      input.origin === MIRA_FORMAL_VIDEO_V2_SESSION_ORIGIN)
  );
}

export function isMiraFormalIntegratedSkillSession(input: {
  ownerId: string;
  sessionId: string;
  skillId?: string | null;
  origin?: string | null;
}): boolean {
  return (
    isMiraFormalProfessionalSessionIdentity(input) &&
    (input.origin === MIRA_FORMAL_SKILL_SESSION_ORIGIN ||
      input.origin === MIRA_ADAPTIVE_SKILL_SESSION_ORIGIN ||
      input.origin === MIRA_FORMAL_VIDEO_SESSION_ORIGIN ||
      input.origin === MIRA_FORMAL_VIDEO_V2_SESSION_ORIGIN)
  );
}

export function isMiraFormalAdaptiveSkillSession(input: {
  ownerId: string;
  sessionId: string;
  skillId?: string | null;
  origin?: string | null;
}): boolean {
  return (
    isMiraFormalProfessionalSessionIdentity(input) &&
    (input.origin === MIRA_ADAPTIVE_SKILL_SESSION_ORIGIN ||
      input.origin === MIRA_FORMAL_VIDEO_SESSION_ORIGIN ||
      input.origin === MIRA_FORMAL_VIDEO_V2_SESSION_ORIGIN)
  );
}

export function isMiraFormalVideoSession(
  input: Parameters<typeof isMiraFormalImageSession>[0],
): boolean {
  return (
    isMiraFormalProfessionalSessionIdentity(input) &&
    (input.origin === MIRA_FORMAL_VIDEO_SESSION_ORIGIN ||
      input.origin === MIRA_FORMAL_VIDEO_V2_SESSION_ORIGIN)
  );
}

export function isMiraFormalCurrentImageSession(
  input: Parameters<typeof isMiraFormalImageSession>[0],
): boolean {
  return (
    isMiraFormalProfessionalSessionIdentity(input) &&
    (input.origin === MIRA_FORMAL_IMAGE_V2_SESSION_ORIGIN ||
      input.origin === MIRA_FORMAL_VIDEO_V2_SESSION_ORIGIN)
  );
}

export function filterMiraFormalMediaTools<T extends { name: string }>(
  tools: T[],
  input: { ownerId: string; sessionId: string; skillId?: string | null; origin?: string | null },
): T[] {
  if (!isMiraFormalProfessionalSessionIdentity(input)) return tools;
  const imagesEnabled = isMiraFormalImageSession(input);
  const videosEnabled = isMiraFormalVideoSession(input);
  return tools.filter(
    (tool) =>
      (tool.name !== 'generate_video' || videosEnabled) &&
      (tool.name !== 'generate_image' || imagesEnabled),
  );
}

export interface MiraFormalResearchSearchTrace {
  kind: typeof MIRA_FORMAL_RESEARCH_SEARCH_EVENT_TYPE;
  schemaVersion: typeof MIRA_FORMAL_RESEARCH_SEARCH_TRACE_SCHEMA_VERSION;
  query: string;
  providerId: string;
  searchedAt: string;
  responseTimeSeconds: number;
  resultCount: number;
  sources: Array<{
    title: string;
    url: string;
    score: number;
  }>;
}
