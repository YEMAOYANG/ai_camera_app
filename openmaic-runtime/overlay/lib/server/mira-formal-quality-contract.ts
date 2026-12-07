import { createHash } from 'node:crypto';

export const MIRA_TEACHING_QUALITY_POLICY = {
  schemaVersion: 'mira.openmaic.teaching-quality-policy.v1',
  policyId: 'mira-primary-quality.v1',
  gradeBoundaryRequired: true,
  finalSnapshotRequired: true,
  independentReviewRequired: true,
  renderedScenesRequired: true,
  maxReviewAttempts: 3,
} as const;

// Shared wire-format bound; teaching judgments and source quote checks remain independent.
export const MAX_QUALITY_EVIDENCE_PER_ROW = 30;

export const QUALITY_DIMENSIONS = [
  'grade_fit', 'goal_coverage', 'teaching_sequence', 'misconception_repair',
  'meaningful_interaction', 'assessment_alignment', 'language_load',
] as const;
export const QUALITY_VIEWPORTS = [
  { width: 1280, height: 720 }, { width: 1024, height: 768 },
] as const;

type RecordValue = Record<string, unknown>;
const isRecord = (value: unknown): value is RecordValue =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

export function qualityCanonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(qualityCanonical);
  if (isRecord(value)) return Object.fromEntries(Object.keys(value).sort()
    .filter((key) => value[key] !== undefined)
    .map((key) => [key, qualityCanonical(value[key])]));
  return value;
}

export function qualitySha(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(qualityCanonical(value)), 'utf8').digest('hex');
}

export function qualityTextSha(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

// Audio promotion is checked by its own receipt; retain all teaching text and
// non-speech timings. Course edits, including HTML or question edits, invalidate QA.
const SPEECH_AUDIO_FIELDS = new Set([
  'audioUrl', 'audioSrc', 'audio', 'audioDuration', 'duration', 'ttsProvider', 'ttsModel',
]);

export function qualitySceneProjection(scene: unknown, index: number) {
  if (!isRecord(scene) || typeof scene.id !== 'string' || typeof scene.type !== 'string'
      || typeof scene.title !== 'string' || !Array.isArray(scene.actions) || !isRecord(scene.content)) {
    throw new Error('FORMAL_QUALITY_SCENE_INVALID');
  }
  return {
    id: scene.id, type: scene.type, title: scene.title, order: index,
    content: scene.content,
    actions: scene.actions.map((action) => isRecord(action) && action.type === 'speech'
      ? Object.fromEntries(Object.entries(action).filter(([key]) => !SPEECH_AUDIO_FIELDS.has(key)))
      : action),
  };
}

export function qualitySnapshot(stage: unknown, scenes: readonly unknown[]) {
  if (!isRecord(stage) || typeof stage.id !== 'string' || typeof stage.name !== 'string'
      || !scenes.length || scenes.length > 60) throw new Error('FORMAL_QUALITY_SNAPSHOT_INVALID');
  const ordered = [...scenes].sort((a, b) => {
    if (!isRecord(a) || !isRecord(b) || typeof a.order !== 'number' || typeof b.order !== 'number')
      throw new Error('FORMAL_QUALITY_ORDER_INVALID');
    return a.order - b.order;
  });
  const projected = ordered.map(qualitySceneProjection);
  if (new Set(projected.map((scene) => scene.id)).size !== projected.length)
    throw new Error('FORMAL_QUALITY_DUPLICATE_SCENE');
  return { stage: { id: stage.id, name: stage.name }, scenes: projected };
}

/** Recursively preserve source strings. Evidence quotes must occur in the actual
 * content/actions, not in a model-authored description of what the page does. */
export function qualitySceneText(scene: { content: unknown; actions: unknown }): string {
  const strings: string[] = [];
  const collect = (value: unknown) => {
    if (typeof value === 'string') strings.push(value);
    else if (Array.isArray(value)) value.forEach(collect);
    else if (isRecord(value)) Object.keys(value).sort().forEach((key) => collect(value[key]));
  };
  collect(scene.content);
  collect(scene.actions);
  return strings.join('\n');
}

export interface QualityEvidence { sceneId: string; quote: string }
export interface QualityDimension {
  id: typeof QUALITY_DIMENSIONS[number]; passed: boolean; evidence: QualityEvidence[];
}
export interface QualityObjective { objectiveIndex: number; evidence: QualityEvidence[] }
export interface QualityRenderCheck {
  sceneId: string; sceneSha256: string; viewport: { width: number; height: number };
  screenshotSha256: string; domSha256: string; passed: true; probeCount: number;
}
export interface MiraTeachingQualityReceipt {
  schemaVersion: 'mira.openmaic.teaching-quality-receipt.v1';
  policyId: typeof MIRA_TEACHING_QUALITY_POLICY.policyId;
  status: 'passed'; sessionId: string; stageId: string;
  gradeBoundarySha256: string; selectionPlanSha256: string; teachingBriefSha256: string;
  snapshotSha256: string; sceneHashes: Array<{ sceneId: string; sceneSha256: string }>;
  renderChecks: QualityRenderCheck[];
  review: {
    providerId: 'deepseek'; modelId: 'deepseek-v4-flash' | 'deepseek-flash'; requestIdHash: string;
    inputSha256: string; dimensions: QualityDimension[]; objectives: QualityObjective[];
  };
  receiptSha256: string;
}

export function qualityReviewIdentity(input: {
  snapshotSha256: string; gradeBoundarySha256: string; selectionPlanSha256: string;
  teachingBriefSha256: string; renderChecks: QualityRenderCheck[];
}) {
  return qualitySha(input);
}
