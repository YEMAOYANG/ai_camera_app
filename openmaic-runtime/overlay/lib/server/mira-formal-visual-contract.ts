import { qualitySha } from './mira-formal-quality-contract';
import { FORMAL_VISION_MODEL } from './mira-vision-meter';
import { getMiraSelectedModelPolicyId, MIRA_PROFESSIONAL_MODEL_POLICY_ID, MIRA_FLASH_CANDIDATE_MODEL_POLICY_ID, MIRA_PRO_CURRENT_FLASH_MODEL_POLICY_ID, MIRA_DEEPSEEK_CURRENT_FLASH_MODEL_ID, type MiraProfessionalModelPolicyId } from './model-routes';

export const VISUAL_RUBRIC_VERSION = 'mira.primary-teaching-visual.v1' as const;
export const VISUAL_RUBRIC = {
  legibility: '实际截图正文清晰、字号适龄、无截断遮挡、对比足够。',
  layout: '信息层级明确、留白合理、主要任务突出，不挤成文字墙。',
  teachingGraphic: '教学图形足够大且准确，图示、数量、标注和文字一致，服务本页学习目标。',
  interactionAffordance: '操作入口清楚，触屏可点、结果反馈可辨；静态页不伪装交互。',
} as const;
export type VisualInput = {
  modelPolicyId?: MiraProfessionalModelPolicyId;
  snapshotSha256: string; teachingQualityContextSha256: string; gradeBoundary: Record<string, unknown>;
  scenes: readonly unknown[]; rubricVersion: typeof VISUAL_RUBRIC_VERSION;
  observations: Array<{ sceneId: string; sceneSha256: string; viewport: {width:number;height:number};
    screenshotSha256: string; screenshotPath: string; domSha256: string; title?: string; objective?: string }>;
};
export type VisualReviewReceipt = {
  modelPolicyId?: typeof MIRA_FLASH_CANDIDATE_MODEL_POLICY_ID | typeof MIRA_PRO_CURRENT_FLASH_MODEL_POLICY_ID;
  schemaVersion: 'mira.openmaic.visual-review.v1'; reviewerKind: 'vision_model';
  status: 'passed' | 'needs_revision'; rubricVersion: typeof VISUAL_RUBRIC_VERSION;
  snapshotSha256: string; teachingQualityContextSha256: string;
  sceneReviews: Array<{sceneId:string;sceneSha256:string;viewport:{width:number;height:number};screenshotSha256:string;
    legibility:'passed'|'needs_revision';layout:'passed'|'needs_revision';teachingGraphic:'passed'|'needs_revision';interactionAffordance:'passed'|'needs_revision';notes:string}>;
  providerId:string;modelId:string;providerResponseModelId?:string;providerRequestIdHash:string;receiptSha256:string;
};
/** Receipt identity is derived from frozen input, never reinterpreted from the
 * current server selector when observing a historical visual review. */
export function formalVisualModel(input: Pick<VisualInput, 'modelPolicyId'>): string {
  const policy = input.modelPolicyId ?? MIRA_PROFESSIONAL_MODEL_POLICY_ID;
  if (policy === MIRA_FLASH_CANDIDATE_MODEL_POLICY_ID || policy === MIRA_PRO_CURRENT_FLASH_MODEL_POLICY_ID) return MIRA_DEEPSEEK_CURRENT_FLASH_MODEL_ID;
  if (policy === MIRA_PROFESSIONAL_MODEL_POLICY_ID) return FORMAL_VISION_MODEL;
  throw new Error('FORMAL_VISUAL_MODEL_POLICY_MISMATCH');
}
/** A new dispatch additionally requires the matching server policy. */
export function selectedFormalVisualModel(input: Pick<VisualInput, 'modelPolicyId'>): string {
  const selected = getMiraSelectedModelPolicyId() ?? MIRA_PROFESSIONAL_MODEL_POLICY_ID;
  if (selected !== (input.modelPolicyId ?? MIRA_PROFESSIONAL_MODEL_POLICY_ID))
    throw new Error('FORMAL_VISUAL_MODEL_POLICY_MISMATCH');
  return formalVisualModel(input);
}
export function assertVisualReview(value: unknown, input: Pick<VisualInput,'snapshotSha256'|'teachingQualityContextSha256'|'observations'|'modelPolicyId'>): asserts value is VisualReviewReceipt {
  const r=value as VisualReviewReceipt;
  const sha=(v:unknown)=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
  if (!r || r.schemaVersion!=='mira.openmaic.visual-review.v1'||r.reviewerKind!=='vision_model'
    ||r.rubricVersion!==VISUAL_RUBRIC_VERSION||r.snapshotSha256!==input.snapshotSha256
    ||r.teachingQualityContextSha256!==input.teachingQualityContextSha256
    ||!['passed','needs_revision'].includes(r.status)||r.providerId!=='deepseek'||r.modelId!==formalVisualModel(input)||!sha(r.providerRequestIdHash)
    ||((input.modelPolicyId===MIRA_FLASH_CANDIDATE_MODEL_POLICY_ID || input.modelPolicyId===MIRA_PRO_CURRENT_FLASH_MODEL_POLICY_ID) ? r.modelPolicyId!==input.modelPolicyId : r.modelPolicyId!==undefined)
    ||(r.providerResponseModelId!==undefined&&(typeof r.providerResponseModelId!=='string'||!r.providerResponseModelId.trim()||r.providerResponseModelId.length>200))
    ||!Array.isArray(r.sceneReviews)||r.sceneReviews.length!==input.observations.length) throw new Error('FORMAL_VISUAL_RECEIPT_INVALID');
  const seen=new Set<string>();
  for(const s of r.sceneReviews){
    const key=qualitySha({sceneId:s.sceneId,viewport:s.viewport});
    if(seen.has(key)||!input.observations.some(o=>o.sceneId===s.sceneId&&qualitySha(o.viewport)===qualitySha(s.viewport)
      &&o.sceneSha256===s.sceneSha256&&o.screenshotSha256===s.screenshotSha256)
      ||Object.keys(VISUAL_RUBRIC).some(k=>!['passed','needs_revision'].includes(s[k as keyof typeof VISUAL_RUBRIC]))
      ||typeof s.notes!=='string'||!s.notes.trim()||s.notes.length>2000
      ||(r.status==='passed'&&Object.keys(VISUAL_RUBRIC).some(k=>s[k as keyof typeof VISUAL_RUBRIC]!=='passed')))
      throw new Error('FORMAL_VISUAL_SCENE_EVIDENCE_INVALID');
    seen.add(key);
  }
  const {receiptSha256,...unsigned}=r;
  if(!sha(receiptSha256)||qualitySha(unsigned)!==receiptSha256) throw new Error('FORMAL_VISUAL_RECEIPT_HASH_INVALID');
}
