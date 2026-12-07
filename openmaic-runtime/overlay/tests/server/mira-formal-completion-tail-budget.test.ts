import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { qualitySha } from '@/lib/server/mira-formal-quality-contract';
import { paidBudgetContext, withPaidBudget } from '@/lib/server/mira-paid-budget';
import {
  assertCompletionTailExecution, assertCompletionTailRenewal, completionTailArgument, completionTailPaidBudget,
  validateCompletionTailBudget, type CompletionTailSidecar,
} from '@/lib/server/mira-formal-completion-tail-budget';

const NOW = 1_800_000_000_000;
const models = {
  'deepseek-flash-peak': { provider: 'deepseek', model: 'deepseek-v4-flash' },
  'deepseek-vision-peak': { provider: 'deepseek', model: 'deepseek-v4-flash-vision-exp' },
  'qwen-tts-beijing': { provider: 'qwen-tts', model: 'qwen3-tts-flash' },
  'qwen-asr-beijing': { provider: 'qwen-asr', model: 'qwen3-asr-flash' },
};
function fixture() {
  const identity = {
    parentAuthorizationId: '1'.repeat(64), buildItemId: 'catalog_build_item_frozen',
    runtimeId: 'omfc_original', runtimeRequestId: 'frozen-attempt-1', jobId: 'omformal_original',
    sourceJobSha256: '2'.repeat(64), sourceSnapshotSha256: '3'.repeat(64),
    repairSnapshotSha256: '4'.repeat(64), formalInputSha256: '5'.repeat(64),
    sessionId: 'miraformal_' + '6'.repeat(64), ownerId: 'mira-formal-professional:' + '6'.repeat(64),
    stageId: 'stage-frozen', speechActionCount: 36,
    sceneIds: ['p1', 'p2', 'p4', 'p3', 'p5', 'p6', 'p7', 'p8'], lockedQuestionIds: ['q2', 'q3', 'q4', 'q5'],
  };
  const authorizationId = qualitySha({ schema: 'mira.learning.saved-stage-tail-authorization.v1', identity });
  const scope = { purpose: 'production', gradeCode: 'primary_6', subject: 'math',
    courseId: 'catalog-item:catalog_build_item_frozen', courseVersion: 'frozen-policy', userId: null,
    sessionId: null, productionJobId: identity.buildItemId, approvalReference: 'original-approval' };
  const sidecar: CompletionTailSidecar = {
    schemaVersion: 'mira.learning.saved-stage-tail-grant.v1', planSha256: '7'.repeat(64), authorizationId,
    paidBudget: { schemaVersion: 'mira.learning.paid-budget-binding.v1', required: true, authorizationId },
    identity, parentAuthorizationSha256: '8'.repeat(64), scopeSha256: qualitySha(scope), scope,
    startsAt: NOW - 1000, expiresAt: NOW + 60_000, priceKeys: Object.keys(models).sort(),
    limits: { calls: 74 }, transportTerminalPlanSha256: '9'.repeat(64),
  };
  const { runtimeId: _, ...expected } = identity;
  return { sidecar, expected };
}
function mockAuthority(sidecar: CompletionTailSidecar, change?: (authority: Record<string, any>) => void) {
  const authority = { authorizationId: sidecar.authorizationId, purpose: 'production',
    completionTailGrant: structuredClone(sidecar), prices: structuredClone(models) };
  change?.(authority);
  const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true, budget: authority }) });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}
beforeEach(() => {
  vi.spyOn(Date, 'now').mockReturnValue(NOW);
  vi.stubEnv('MIRA_INTERNAL_API_TOKEN', 'test-only-internal-token');
  vi.stubEnv('MIRA_BACKEND_INTERNAL_URL', 'http://127.0.0.1:8000');
  vi.stubGlobal('fetch', vi.fn(() => { throw new Error('Unexpected network attempt'); }));
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('saved-stage completion-only sidecar authority', () => {
  it('uses an independently verified binding in completion and restores the original context', async () => {
    const { sidecar, expected } = fixture(); const fetchMock = mockAuthority(sidecar);
    const before = JSON.stringify(sidecar);
    const token = await validateCompletionTailBudget(sidecar, expected);
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ authorizationId: sidecar.authorizationId });
    expect(fetchMock.mock.calls[0][0].pathname).toBe('/internal/learning/budget/context');
    const original = { ...sidecar.paidBudget, authorizationId: expected.parentAuthorizationId };
    const { jobId: _, sourceJobSha256: __, ...execution } = expected;
    await withPaidBudget(original, 'original-session', async () => {
      const binding = assertCompletionTailExecution(token, execution);
      await withPaidBudget(binding, expected.sessionId + ':completion', async () => {
        expect(paidBudgetContext.getStore()?.binding.authorizationId).toBe(sidecar.authorizationId);
      });
      expect(paidBudgetContext.getStore()?.binding.authorizationId).toBe(original.authorizationId);
    });
    expect(paidBudgetContext.getStore()).toBeUndefined();
    expect(JSON.stringify(sidecar)).toBe(before);
    expect(token.receiptSha256).toBe(qualitySha(sidecar));
    sidecar.paidBudget.authorizationId = 'f'.repeat(64);
    expect(completionTailPaidBudget(token).authorizationId).not.toBe(sidecar.paidBudget.authorizationId);
  });
  it.each(['prepare', 'inspect', 'complete-browser-recheck', 'repair-audio', 'diagnose-audio',
    'revalidate-audio-comparison', 'complete-audio-tail', 'complete-audio-comparison-tail'])('rejects %s with the sidecar before work', mode => {
    expect(() => completionTailArgument(mode, {}, ['--completion-paid-budget', 'sidecar.json'])).toThrow('COMPLETE_ONLY');
  });
  it.each(['reviewGrantPath', 'browserRecheck', 'asrSourceRequestId', 'ttsSourceRequestId',
    'audioRepair', 'pronunciationRepair', 'asrComparisonRevalidation'])('rejects mixing %s', key => {
    expect(() => completionTailArgument('complete', { [key]: null }, ['--completion-paid-budget', 'sidecar.json'])).toThrow('CANNOT_MIX_RECOVERIES');
  });
  it('keeps old invocations unchanged and rejects unrecognized or repeated extra flags', () => {
    expect(completionTailArgument('complete', { reviewGrantPath: 'old.json' }, [])).toBeUndefined();
    expect(completionTailArgument('complete', {}, ['--completion-paid-budget', 'sidecar.json'])).toBe('sidecar.json');
    for (const args of [['--other', 'sidecar.json'], ['--completion-paid-budget'],
      ['--completion-paid-budget', 'one', '--completion-paid-budget', 'two']])
      expect(() => completionTailArgument('complete', {}, args)).toThrow('ARGUMENT_INVALID');
  });
  it.each(['complete-learner-discussion-repair', 'complete-learner-discussion-response-recovery', 'complete-learner-discussion-review', 'complete-learner-discussion-audio-tail', 'inspect-learner-discussion-audio-tail'])('requires the same verified sidecar for %s', mode => {
    expect(() => completionTailArgument(mode, {}, [])).toThrow('SIDECAR_REQUIRED');
    expect(completionTailArgument(mode, {}, ['--completion-paid-budget', 'same.json'])).toBe('same.json');
    expect(() => completionTailArgument(mode, { reviewGrantPath: 'other' }, ['--completion-paid-budget', 'same.json'])).toThrow('CANNOT_MIX_RECOVERIES');
  });
  it.each(['parentAuthorizationId', 'buildItemId', 'runtimeRequestId', 'jobId', 'sourceJobSha256',
    'sourceSnapshotSha256', 'repairSnapshotSha256', 'formalInputSha256', 'sessionId', 'ownerId', 'stageId',
    'speechActionCount', 'sceneIds', 'lockedQuestionIds'])('rejects changed frozen %s without contacting authority', async key => {
    const { sidecar, expected } = fixture();
    (sidecar.identity as any)[key] = key === 'speechActionCount' ? 35
      : key === 'sceneIds' || key === 'lockedQuestionIds' ? ['changed'] : 'changed';
    await expect(validateCompletionTailBudget(sidecar, expected)).rejects.toThrow('IDENTITY_MISMATCH');
    expect(fetch).not.toHaveBeenCalled();
  });
  it.each(['missing', 'mismatch', 'scope', 'extra price', 'wrong model', 'wrong purpose'])('rejects %s backend authority', async kind => {
    const { sidecar, expected } = fixture();
    mockAuthority(sidecar, authority => {
      if (kind === 'missing') delete authority.completionTailGrant;
      if (kind === 'mismatch') authority.completionTailGrant.planSha256 = 'a'.repeat(64);
      if (kind === 'scope') authority.completionTailGrant.scope.approvalReference = 'different';
      if (kind === 'extra price') authority.prices['deepseek-pro-peak'] = { provider: 'deepseek', model: 'deepseek-v4-pro' };
      if (kind === 'wrong model') authority.prices['qwen-tts-beijing'].model = 'other-model';
      if (kind === 'wrong purpose') authority.purpose = 'required_teaching';
    });
    await expect(validateCompletionTailBudget(sidecar, expected)).rejects.toThrow('AUTHORITY_MISMATCH');
  });
  it('rejects a locally rehashed different authority and a stale or future window', async () => {
    for (const change of [(s: CompletionTailSidecar) => s.authorizationId = 'a'.repeat(64),
      (s: CompletionTailSidecar) => s.expiresAt = NOW,
      (s: CompletionTailSidecar) => s.startsAt = NOW + 1]) {
      const { sidecar, expected } = fixture(); change(sidecar);
      await expect(validateCompletionTailBudget(sidecar, expected)).rejects.toThrow('SAVED_STAGE_COMPLETION_BUDGET_');
    }
    expect(fetch).not.toHaveBeenCalled();
  });
  it('rejects an expired backend authority even when the file claims future expiry', async () => {
    const { sidecar, expected } = fixture();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false,
      json: async () => ({ ok: false, error: 'learning_budget_authorization_expired' }) }));
    await expect(validateCompletionTailBudget(sidecar, expected)).rejects.toThrow('AUTHORITY_REJECTED');
  });
  it('does not accept a serialized token, changed execution snapshot, or expiry after validation', async () => {
    const { sidecar, expected } = fixture(); mockAuthority(sidecar);
    const token = await validateCompletionTailBudget(sidecar, expected);
    expect(() => completionTailPaidBudget(JSON.parse(JSON.stringify(token)))).toThrow('VALIDATED_CONTEXT_REQUIRED');
    const { jobId: _, sourceJobSha256: __, ...execution } = expected;
    expect(() => assertCompletionTailExecution(token, { ...execution, repairSnapshotSha256: 'f'.repeat(64) })).toThrow('EXECUTION_MISMATCH');
    vi.spyOn(Date, 'now').mockReturnValue(sidecar.expiresAt);
    expect(() => completionTailPaidBudget(token)).toThrow('WINDOW_CLOSED');
  });
});

it('accepts only an authority-verified expiry renewal without changing the original claim scope', async () => {
  const {sidecar, expected} = fixture(); const original = structuredClone(sidecar);
  sidecar.expiresAt += 60_000; mockAuthority(sidecar);
  const token = await validateCompletionTailBudget(sidecar, expected);
  expect(assertCompletionTailRenewal(token, original).authorizationId).toBe(original.authorizationId);
  expect(qualitySha(original)).not.toBe(token.receiptSha256);
  for (const key of ['planSha256', 'startsAt', 'limits', 'scope', 'identity']) {
    const changed = {...original, [key]: 'changed'};
    expect(() => assertCompletionTailRenewal(token, changed)).toThrow('RENEWAL_SCOPE_CHANGED');
  }
});

const candidateModels = {
  'deepseek-v4.1-flash-peak': { provider: 'deepseek', model: 'deepseek-flash' },
  'qwen-tts-beijing': models['qwen-tts-beijing'],
  'qwen-asr-beijing': models['qwen-asr-beijing'],
};
it('accepts the exact current Flash completion scope without an obsolete vision model price', async () => {
  const { sidecar, expected } = fixture(); sidecar.priceKeys = Object.keys(candidateModels).sort();
  mockAuthority(sidecar, authority => { authority.prices = structuredClone(candidateModels); });
  const token = await validateCompletionTailBudget(sidecar, expected);
  expect(completionTailPaidBudget(token)).toEqual(sidecar.paidBudget);
});
it.each(['legacy-vision', 'wrong-flash'])('rejects a candidate completion %s price scope', async scenario => {
  const { sidecar, expected } = fixture(); sidecar.priceKeys = Object.keys(candidateModels).sort();
  if (scenario === 'legacy-vision') sidecar.priceKeys.push('deepseek-vision-peak');
  mockAuthority(sidecar, authority => {
    authority.prices = structuredClone(candidateModels);
    if (scenario === 'wrong-flash') authority.prices['deepseek-v4.1-flash-peak'].model = 'deepseek-v4-flash';
  });
  await expect(validateCompletionTailBudget(sidecar, expected)).rejects.toThrow('SAVED_STAGE_COMPLETION_BUDGET_');
});
