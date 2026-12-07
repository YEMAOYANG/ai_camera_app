import { qualitySceneText, qualitySnapshot, QUALITY_DIMENSIONS, MAX_QUALITY_EVIDENCE_PER_ROW } from './mira-formal-quality-contract';
import type { FormalQualityInput } from './mira-formal-teaching-quality';

export interface ReviewEvidence { id: string; sceneId: string; quote: string }
/** Supply exact source excerpts once; the reviewer selects IDs instead of
 * inventing quotes from rendered HTML or evaluated JavaScript templates. */
export function buildFormalReviewEvidence(input: FormalQualityInput): ReviewEvidence[] {
  const result: ReviewEvidence[] = [];
  for (const scene of qualitySnapshot(input.stage, input.scenes).scenes) {
    const source = qualitySceneText(scene), excerpts = new Set<string>();
    const add = (raw: string) => {
      const quote = raw.trim();
      if (quote.length >= 3 && quote.length <= 500 && source.includes(quote) && excerpts.size < 80)
        excerpts.add(quote);
    };
    const visit = (value: unknown) => {
      if (typeof value === 'string') {
        if (value.length <= 500 && !/<[a-z]/i.test(value)) add(value);
        else {
          value.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
            .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
            .split(/<[^>]+>/).forEach(add);
          for (const match of value.matchAll(/['"`]([^'"`\n]{3,200})['"`]/g))
            if (/[\u4e00-\u9fff]/.test(match[1]) && !match[1].includes('${')) add(match[1]);
        }
      } else if (Array.isArray(value)) value.forEach(visit);
      else if (value && typeof value === 'object') Object.values(value).forEach(visit);
    };
    visit(scene.actions); visit(scene.content);
    for (const [index, quote] of [...excerpts].entries())
      result.push({ id: `${scene.id}:e${index + 1}`, sceneId: scene.id, quote });
  }
  if (!result.length) throw new Error('FORMAL_QUALITY_EVIDENCE_CATALOG_EMPTY');
  return result;
}

export function formalReviewEvidenceSchema(evidence: ReviewEvidence[]) {
  const ids = { type: 'array', minItems: 1, maxItems: Math.min(MAX_QUALITY_EVIDENCE_PER_ROW, new Set(evidence.map(item => item.id)).size), uniqueItems: true,
    items: { type: 'string', enum: evidence.map(item => item.id) } };
  return { type: 'object', additionalProperties: false, required: ['dimensions', 'objectives', 'issues'],
    properties: {
      dimensions: { type: 'array', minItems: 7, maxItems: 7, items: { type: 'object',
        additionalProperties: false, required: ['id', 'passed', 'evidenceIds'], properties: {
          id: { type: 'string', enum: [...QUALITY_DIMENSIONS] }, passed: { type: 'boolean' }, evidenceIds: ids } } },
      objectives: { type: 'array', items: { type: 'object', additionalProperties: false,
        required: ['objectiveIndex', 'evidenceIds'], properties: {
          objectiveIndex: { type: 'integer', minimum: 0 }, evidenceIds: ids } } },
      issues: { type: 'array', items: { type: 'object', additionalProperties: false,
        required: ['sceneId', 'problem', 'repair'], properties: {
          sceneId: { type: 'string' }, problem: { type: 'string' }, repair: { type: 'string' } } } },
    } };
}

export function decodeFormalReviewEvidence(raw: unknown, catalog: ReviewEvidence[]) {
  if (!raw || typeof raw !== 'object' || Object.keys(raw).sort().join(',') !== 'dimensions,issues,objectives')
    throw new Error('FORMAL_QUALITY_EVIDENCE_REPORT_INVALID');
  const report = raw as Record<string, unknown>;
  if (!Array.isArray(report.dimensions) || !Array.isArray(report.objectives) || !Array.isArray(report.issues))
    throw new Error('FORMAL_QUALITY_EVIDENCE_REPORT_INVALID');
  const byId = new Map(catalog.map(item => [item.id, item]));
  const decode = (row: unknown, keys: string) => {
    if (!row || typeof row !== 'object' || Object.keys(row).sort().join(',') !== keys)
      throw new Error('FORMAL_QUALITY_EVIDENCE_ROW_INVALID');
    const { evidenceIds, ...fields } = row as Record<string, unknown>;
    if (!Array.isArray(evidenceIds) || !evidenceIds.length || evidenceIds.length > Math.min(MAX_QUALITY_EVIDENCE_PER_ROW, byId.size)
        || new Set(evidenceIds).size !== evidenceIds.length
        || evidenceIds.some(id => typeof id !== 'string' || !byId.has(id)))
      throw new Error('FORMAL_QUALITY_EVIDENCE_ID_INVALID');
    return { ...fields, evidence: evidenceIds.map(id => {
      const { sceneId, quote } = byId.get(id)!; return { sceneId, quote };
    }) };
  };
  const dimensions = report.dimensions.map(row => decode(row, 'evidenceIds,id,passed'));
  const objectives = report.objectives.map(row => decode(row, 'evidenceIds,objectiveIndex'));
  // The model owns each judgment; the host computes the redundant roll-up.
  // No issue or failing dimension can be overwritten by a positive summary.
  const passed = dimensions.length === 7 && dimensions.every(row => 'passed' in row && row.passed === true)
    && report.issues.length === 0;
  return { status: passed ? 'passed' : 'needs_revision', dimensions, objectives, issues: report.issues };
}
