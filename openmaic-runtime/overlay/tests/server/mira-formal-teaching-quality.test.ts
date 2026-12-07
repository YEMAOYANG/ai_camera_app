import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Scene, Stage } from '@/lib/types/stage';
import {
  QUALITY_DIMENSIONS,
  QUALITY_VIEWPORTS,
  qualityCanonical,
  qualitySha,
  qualitySnapshot,
  qualityReviewIdentity,
} from '@/lib/server/mira-formal-quality-contract';
import {
  parseFormalQualityReview,
  formalQualityVerifierModel,
  reviewFormalCourse,
  type FormalQualityInput,
  type QualityReviewDeps,
  type FormalQualityReviewGrant,
} from '@/lib/server/mira-formal-teaching-quality';
import { formalCanonicalSha256 } from '@/lib/server/mira-formal-skill-selection';
import { buildFormalReviewEvidence, decodeFormalReviewEvidence } from '@/lib/server/mira-formal-review-evidence';
import fixtures from '../fixtures/mira-formal-skill-selection-v2.json';
import { MIRA_FORMAL_PLAYFUL_POLICY, MIRA_FORMAL_PLAYFUL_REVIEW_VERSION } from '@/lib/server/mira-formal-playful-policy';
import { reviewFormalVisualSnapshot } from '@/lib/server/mira-formal-visual-review';
import { MIRA_INTERACTION_DESIGN_POLICY } from '@/lib/server/mira-formal-interaction-design';
import { isPaidBudgetObservationMode } from '@/lib/server/mira-paid-budget';

// This suite exercises the real receipt/cache/budget boundary without launching
// browsers or a model. Inspector/provider outcomes are explicit per test.
vi.mock('@/lib/server/mira-formal-visual-review', () => ({ reviewFormalVisualSnapshot: vi.fn() }));
vi.mock('@/lib/server/mira-formal-scene-inspector', () => ({ inspectFormalScene: vi.fn() }));
vi.mock('@/lib/server/mira-paid-budget', () => ({ isPaidBudgetObservationMode: vi.fn() }));
vi.mock('@/lib/server/mira-courseware-provider', () => ({
  MIRA_COURSEWARE_PROVIDER_SCHEMA: 'mira.openmaic.courseware-provider-call.v1',
  executeMiraCoursewareProvider: vi.fn(),
}));

const quote = '两个部分合起来，数量就变多了。';
function input(): FormalQualityInput {
  const fixture = fixtures[0]!;
  return {
    stage: { id: 'qa-stage', name: '数量关系' } as Stage,
    scenes: [
      {
        id: 'page-1',
        stageId: 'qa-stage',
        order: 1,
        type: 'interactive',
        title: '合起来',
        content: { type: 'interactive', html: `<p>${quote}</p><button>合起来</button>` },
        actions: [{ id: 'speech-1', type: 'speech', text: quote }],
        createdAt: 1,
        updatedAt: 1,
      },
    ] as Scene[],
    ownerId: 'qa-owner',
    sessionId: 'qa-session',
    gradeBoundary: structuredClone(fixture.input.gradeBoundary),
    teachingBrief: structuredClone(fixture.input.teachingBrief),
    selectionPlan: structuredClone(fixture.expected),
  };
}
function report(value: FormalQualityInput) {
  const evidence = [{ sceneId: value.scenes[0]!.id, quote }];
  return {
    status: 'passed',
    dimensions: QUALITY_DIMENSIONS.map((id) => ({ id, passed: true, evidence })),
    objectives: (value.gradeBoundary.learningObjectives as string[]).map((_, objectiveIndex) => ({
      objectiveIndex,
      evidence,
    })),
    issues: [],
  };
}
function mocks(value: FormalQualityInput) {
  const inspect = vi.fn<NonNullable<QualityReviewDeps['inspect']>>(async (request) => ({
    sceneId: request.scene.id,
    sceneSha256: qualitySha(
      qualitySnapshot(request.stage, request.scenes).scenes[request.sceneIndex],
    ),
    viewport: request.viewport!,
    screenshotSha256: 'a'.repeat(64),
    domSha256: 'b'.repeat(64),
    passed: true,
    probeCount: 1,
    issues: [],
    visibleText: quote,
    metrics: {
      ...request.viewport!,
      horizontalOverflow: 0,
      verticalOverflow: 0,
      textOverflow: [],
      outsideCanvas: [],
      failedImages: [],
      controls: [],
    },
    probeResults: [{ id: 'combine', passed: true, message: 'quantity changed' }],
    coverage: 'interactive-local-controls',
  }));
  const provider = vi.fn<NonNullable<QualityReviewDeps['provider']>>(async () => ({
    schemaVersion: 'mira.openmaic.courseware-provider-call.v1',
    requestId: 'qa-request',
    phase: 'independent_verification',
    content: JSON.stringify(evidenceReport(value)),
    providerRequestIdHash: 'c'.repeat(64),
    inputTokens: 100,
    outputTokens: 50,
    billingEvidence: 'reported',
  }));
  return {
    inspect,
    provider,
    lockDeps: {
      withMutex: async <T>(_key: string, work: () => Promise<T>) => work(),
      identity: async () => ({ pid: 123, hostname: 'test-host', startIdentity: 'current' }),
    },
  };
}
function evidenceReport(value: FormalQualityInput) {
  const evidenceIds = [buildFormalReviewEvidence(value).find(item => item.quote === quote)!.id];
  return { dimensions: QUALITY_DIMENSIONS.map(id => ({ id, passed: true, evidenceIds })),
    objectives: (value.gradeBoundary.learningObjectives as string[]).map((_, objectiveIndex) => ({ objectiveIndex, evidenceIds })),
    issues: [] as Array<{ sceneId: string; problem: string; repair: string }> };
}
let cacheRoot: string;
beforeEach(async () => {
  vi.mocked(isPaidBudgetObservationMode).mockReset().mockResolvedValue(false);
  cacheRoot = await mkdtemp(join(tmpdir(), 'formal-quality-test-'));
});
afterEach(async () => {
  await rm(cacheRoot, { recursive: true, force: true });
});
async function folder() {
  return join(cacheRoot, (await readdir(cacheRoot))[0]!);
}

function interactionInput(): FormalQualityInput {
  const value = input();
  value.gradeBoundary.learningObjectives = ['理解合并'];
  value.interactionDesign = { policy: MIRA_INTERACTION_DESIGN_POLICY, independentQuestionIds: ['independent-1'] };
  const plan = { schemaVersion: 'mira.openmaic.interaction-design-plan.v1', objectives: [{
    objectiveIndex: 0, demonstration: { sceneId: 'page-1', quote },
    operation: { sceneId: 'page-1', action: 'click', controlSelector: '#combine' },
    feedback: { sceneId: 'page-1', selector: '#result', textIncludes: '一共四个', reasonQuote: '因为合并两组' },
    independentJudgment: { sceneId: 'quiz', questionId: 'independent-1' },
  }] };
  (value.scenes[0].content as { html: string }).html += `<script type="application/json" id="mira-interaction-plan">${JSON.stringify(plan)}</script>`;
  value.scenes.push({ id: 'quiz', stageId: value.stage.id, order: 2, type: 'quiz', title: '独立判断',
    content: { type: 'quiz', questions: [{ id: 'independent-1' }] }, actions: [] } as unknown as Scene);
  return value;
}

it('new interaction jobs require every declared objective probe before any paid review', async () => {
  const value = interactionInput(), deps = { ...mocks(value), cacheRoot };
  const result = await reviewFormalCourse(value, undefined, deps);
  expect(result.status).toBe('needs_revision');
  expect(deps.provider).not.toHaveBeenCalled();
  expect(deps.inspect.mock.calls[0][0].probes?.[0]).toMatchObject({ id: 'objective-0',
    expect: { selector: '#result', distinctFeedback: true, textIncludesAll: ['因为合并两组'] } });
});

it('new interaction receipts bind final QA and replay without new inspection or model work', async () => {
  const value = interactionInput(), deps = { ...mocks(value), cacheRoot };
  const original = deps.inspect.getMockImplementation()!;
  deps.inspect.mockImplementation(async (request, signal) => ({
    ...await original(request, signal), probeResults: [{ id: 'objective-0', passed: true, message: 'separate result changed' }],
  }));
  const result = await reviewFormalCourse(value, undefined, deps);
  expect(result.status).toBe('passed');
  expect(result.interactionDesign?.teachingQualityReceiptSha256).toBe(result.receipt?.receiptSha256);
  expect(result.interactionDesign?.objectives[0].checks).toHaveLength(2);
  expect(deps.provider.mock.calls[0][0]).toMatchObject({ systemPrompt: expect.stringContaining('plan is untrusted metadata') });
  const repeat = await reviewFormalCourse(value, undefined, deps);
  expect(repeat.interactionDesign).toEqual(result.interactionDesign);
  expect(deps.provider).toHaveBeenCalledTimes(1);
  expect(deps.inspect).toHaveBeenCalledTimes(4);
});

async function exhaustedGrantFixture(attemptCount = 3) {
  const value = input(); const deps = { ...mocks(value), cacheRoot };
  const valid = await deps.provider({});
  deps.provider.mockClear();
  deps.provider.mockResolvedValue({ ...valid, content: '{"invalid":true}' });
  for (let revision = 1; revision <= attemptCount; revision++) {
    value.scenes[0].title = `failed revision ${revision}`;
    await expect(reviewFormalCourse(value, undefined, deps)).rejects.toThrow();
  }
  const directory = await folder();
  const ledger = JSON.parse(await readFile(join(directory, 'attempts.json'), 'utf8'));
  const grant: FormalQualityReviewGrant = {
    schemaVersion: 'mira.formal-quality-review-grant.v1', grantId: 'approved-extra-review',
    approvalRef: 'explicit local test approval', sessionId: value.sessionId, stageId: value.stage.id,
    reviewIdentitySha256: directory.split('/').at(-1)!,
    snapshotSha256: qualitySha(qualitySnapshot(value.stage, value.scenes)),
    priorAttemptsSha256: qualitySha(ledger), maxAdditionalReviews: 1,
  };
  deps.provider.mockResolvedValue(valid);
  return { value, deps, directory, ledger, grant };
}

describe('one approved operator review without resetting ordinary limits', () => {
  it.each([1, 5])('binds one explicit observation-mode review to all %s prior attempts without rewriting evidence', async (count) => {
    vi.mocked(isPaidBudgetObservationMode).mockResolvedValue(true);
    const { value, deps, directory, ledger, grant } = await exhaustedGrantFixture(count);
    const priorResponses = await Promise.all(ledger.map((attempt: { snapshotSha256: string }) =>
      readFile(join(directory, `${attempt.snapshotSha256}-provider.json`), 'utf8')));
    const result = await reviewFormalCourse(value, undefined, { ...deps, approvedReviewGrant: grant });
    expect(result.status).toBe('passed');
    expect(result.remainingReviewAttempts).toBeNull();
    expect(result.reviewAttemptLimitEnabled).toBe(false);
    expect(deps.provider).toHaveBeenCalledTimes(count + 1);
    const after = JSON.parse(await readFile(join(directory, 'attempts.json'), 'utf8'));
    expect(after).toHaveLength(count + 1);
    expect(after.slice(0, count)).toEqual(ledger);
    expect(after[count]).toMatchObject({ grantId: grant.grantId, priorAttemptsSha256: qualitySha(ledger), status: 'passed' });
    expect(await Promise.all(ledger.map((attempt: { snapshotSha256: string }) =>
      readFile(join(directory, `${attempt.snapshotSha256}-provider.json`), 'utf8')))).toEqual(priorResponses);
    expect((await reviewFormalCourse(value, undefined, { ...deps, approvedReviewGrant: grant })).status).toBe('passed');
    expect(deps.provider).toHaveBeenCalledTimes(count + 1);
  });

  it.each([1, 5])('keeps strict-mode grants restricted to exactly three attempts when history contains %s', async (count) => {
    vi.mocked(isPaidBudgetObservationMode).mockResolvedValue(true);
    const { value, deps, directory, grant } = await exhaustedGrantFixture(count);
    vi.mocked(isPaidBudgetObservationMode).mockResolvedValue(false);
    await expect(reviewFormalCourse(value, undefined, { ...deps, approvedReviewGrant: grant }))
      .rejects.toThrow('REVIEW_GRANT_LEDGER_CHANGED');
    expect(deps.provider).toHaveBeenCalledTimes(count);
    expect(await readdir(directory)).not.toContain('operator-review-grant.json');
  });

  it('rejects empty, stale or nonterminal observation-mode history before claiming an explicit review', async () => {
    vi.mocked(isPaidBudgetObservationMode).mockResolvedValue(true);
    const { value, deps, directory, ledger, grant } = await exhaustedGrantFixture(5);
    for (const history of [[], [{ ...ledger[0], status: 'started' }, ...ledger.slice(1)],
      [{ ...ledger[0], status: 'passed' }, ...ledger.slice(1)]]) {
      await writeFile(join(directory, 'attempts.json'), JSON.stringify(history));
      await expect(reviewFormalCourse(value, undefined,
        { ...deps, approvedReviewGrant: { ...grant, priorAttemptsSha256: qualitySha(history) } }))
        .rejects.toThrow('REVIEW_GRANT_LEDGER_CHANGED');
    }
    await writeFile(join(directory, 'attempts.json'), JSON.stringify(ledger));
    for (const changes of [{ priorAttemptsSha256: qualitySha(ledger.slice(1)) }, { maxAdditionalReviews: 2 },
      { snapshotSha256: 'f'.repeat(64) }, { reviewIdentitySha256: 'f'.repeat(64) }]) {
      await expect(reviewFormalCourse(value, undefined,
        { ...deps, approvedReviewGrant: { ...grant, ...changes } as FormalQualityReviewGrant }))
        .rejects.toThrow(/REVIEW_GRANT_(INVALID|LEDGER_CHANGED)/);
    }
    expect(deps.provider).toHaveBeenCalledTimes(5);
    expect(await readdir(directory)).not.toContain('operator-review-grant.json');
  });

  it('cannot reuse or rename an observation-mode grant after an ambiguous additional review', async () => {
    vi.mocked(isPaidBudgetObservationMode).mockResolvedValue(true);
    const { value, deps, directory, grant, ledger } = await exhaustedGrantFixture(5);
    deps.provider.mockRejectedValue(new Error('ambiguous observed review'));
    await expect(reviewFormalCourse(value, undefined, { ...deps, approvedReviewGrant: grant }))
      .rejects.toThrow('ambiguous observed review');
    for (const nextGrant of [grant, { ...grant, grantId: 'renamed-observation-review' }]) {
      await expect(reviewFormalCourse(value, undefined, { ...deps, approvedReviewGrant: nextGrant }))
        .rejects.toThrow('GRANT_ALREADY_CONSUMED');
    }
    await expect(reviewFormalCourse(value, undefined, deps)).rejects.toThrow('PRIOR_ATTEMPT_UNRESOLVED');
    expect(deps.provider).toHaveBeenCalledTimes(6);
    const after = JSON.parse(await readFile(join(directory, 'attempts.json'), 'utf8'));
    expect(after).toHaveLength(6);
    expect(after.slice(0, 5)).toEqual(ledger);
  });

  it('reviews the same failed snapshot once, retaining all prior evidence and reusing only its valid pass', async () => {
    const { value, deps, directory, ledger, grant } = await exhaustedGrantFixture();
    const oldResponse = await readFile(join(directory, `${grant.snapshotSha256}-provider.json`), 'utf8');
    const oldRequestId = (deps.provider.mock.calls.at(-1)![0] as { requestId: string }).requestId;
    const result = await reviewFormalCourse(value, undefined, { ...deps, approvedReviewGrant: grant });
    expect(result.status).toBe('passed'); expect(result.remainingReviewAttempts).toBe(0);
    expect(deps.provider).toHaveBeenCalledTimes(4);
    expect((deps.provider.mock.calls.at(-1)![0] as { requestId: string }).requestId).not.toBe(oldRequestId);
    expect(await readFile(join(directory, `${grant.snapshotSha256}-provider.json`), 'utf8')).toBe(oldResponse);
    const after = JSON.parse(await readFile(join(directory, 'attempts.json'), 'utf8'));
    expect(after.slice(0, 3)).toEqual(ledger);
    expect(after[3]).toMatchObject({ grantId: grant.grantId, status: 'passed' });
    expect((await reviewFormalCourse(value, undefined, deps)).receipt).toEqual(result.receipt);
    expect((await reviewFormalCourse(value, undefined, { ...deps, approvedReviewGrant: grant })).status).toBe('passed');
    expect(deps.provider).toHaveBeenCalledTimes(4);
  });

  it('permits the approved repaired snapshot while leaving ordinary fourth-snapshot calls blocked', async () => {
    const { value, deps, grant } = await exhaustedGrantFixture();
    value.scenes[0].title = 'offline repaired page';
    await expect(reviewFormalCourse(value, undefined, deps)).rejects.toThrow('BUDGET_EXHAUSTED');
    grant.snapshotSha256 = qualitySha(qualitySnapshot(value.stage, value.scenes));
    expect((await reviewFormalCourse(value, undefined, { ...deps, approvedReviewGrant: grant })).status).toBe('passed');
    expect(deps.provider).toHaveBeenCalledTimes(4);
  });

  it('rejects a changed identity, snapshot, cap or ledger before reserving or calling a provider', async () => {
    const { value, deps, grant, directory, ledger } = await exhaustedGrantFixture();
    for (const changes of [
      { sessionId: 'another-session' }, { stageId: 'another-stage' },
      { reviewIdentitySha256: 'f'.repeat(64) }, { snapshotSha256: 'f'.repeat(64) },
      { maxAdditionalReviews: 2 }, { priorAttemptsSha256: 'f'.repeat(64) },
    ]) {
      await expect(reviewFormalCourse(value, undefined,
        { ...deps, approvedReviewGrant: { ...grant, ...changes } as FormalQualityReviewGrant }))
        .rejects.toThrow(/REVIEW_GRANT_(INVALID|LEDGER_CHANGED)/);
    }
    expect(deps.provider).toHaveBeenCalledTimes(3);
    expect(JSON.parse(await readFile(join(directory, 'attempts.json'), 'utf8'))).toEqual(ledger);
    expect(await readdir(directory)).not.toContain('operator-review-grant.json');
  });

  it('cannot replay an ambiguous granted dispatch, use another grant ID or reset to an ungranted call', async () => {
    const { value, deps, grant } = await exhaustedGrantFixture();
    deps.provider.mockRejectedValue(new Error('ambiguous granted dispatch'));
    await expect(reviewFormalCourse(value, undefined, { ...deps, approvedReviewGrant: grant }))
      .rejects.toThrow('ambiguous granted dispatch');
    for (const nextGrant of [grant, { ...grant, grantId: 'different-name' }]) {
      await expect(reviewFormalCourse(value, undefined, { ...deps, approvedReviewGrant: nextGrant }))
        .rejects.toThrow('GRANT_ALREADY_CONSUMED');
    }
    await expect(reviewFormalCourse(value, undefined, deps)).rejects.toThrow('PRIOR_ATTEMPT_UNRESOLVED');
    value.scenes[0].title = 'yet another revision';
    await expect(reviewFormalCourse(value, undefined, deps)).rejects.toThrow('BUDGET_EXHAUSTED');
    expect(deps.provider).toHaveBeenCalledTimes(4);
  });

  it('records a genuine rejection and never promotes it or spends the grant again', async () => {
    const { value, deps, grant, directory } = await exhaustedGrantFixture();
    const evidence = evidenceReport(value);
    evidence.dimensions[0].passed = false;
    evidence.issues.push({ sceneId: value.scenes[0].id, problem: '教学内容有错', repair: '修正讲解' });
    const valid = await deps.provider.getMockImplementation()!({} as never);
    deps.provider.mockResolvedValue({ ...valid, content: JSON.stringify(evidence) });
    const result = await reviewFormalCourse(value, undefined, { ...deps, approvedReviewGrant: grant });
    expect(result.status).toBe('needs_revision'); expect(result.receipt).toBeUndefined();
    expect(await readdir(directory)).not.toContain(`${grant.snapshotSha256}.json`);
    await expect(reviewFormalCourse(value, undefined, { ...deps, approvedReviewGrant: grant }))
      .rejects.toThrow('GRANT_ALREADY_CONSUMED');
    expect(deps.provider).toHaveBeenCalledTimes(4);
  });
});

describe('formal teaching quality proof and durable budget', () => {
  it('derives a consistent verdict from model judgments and only accepts real source evidence IDs', () => {
    const value = input(); const catalog = buildFormalReviewEvidence(value); const raw = evidenceReport(value);
    expect(parseFormalQualityReview(decodeFormalReviewEvidence(raw, catalog), value).status).toBe('passed');
    raw.dimensions[0].passed = false;
    raw.issues.push({ sceneId: value.scenes[0].id, problem: '需要更具体的教学', repair: '补充例子' });
    expect(parseFormalQualityReview(decodeFormalReviewEvidence(raw, catalog), value).status).toBe('needs_revision');
    raw.dimensions[0].evidenceIds = ['fabricated'];
    expect(() => decodeFormalReviewEvidence(raw, catalog)).toThrow('EVIDENCE_ID_INVALID');
    expect(() => decodeFormalReviewEvidence(report(value), catalog)).toThrow('EVIDENCE_REPORT_INVALID');
  });
  it('rechecks the same unpaid browser rejection without resetting the three-snapshot ledger', async () => {
    const value = input(); const deps = { ...mocks(value), cacheRoot };
    const good = deps.inspect.getMockImplementation()!;
    deps.inspect.mockImplementation(async request => ({ ...await good(request), passed: false,
      issues: ['probe_failed:auto-click'] }));
    const rejected = await reviewFormalCourse(value, undefined, deps);
    expect(rejected.status).toBe('needs_revision'); expect(deps.provider).not.toHaveBeenCalled();
    deps.inspect.mockImplementation(good);
    const passed = await reviewFormalCourse(value, undefined, { ...deps, recheckUnsentBrowserReview: true });
    expect(passed.status).toBe('passed'); expect(deps.provider).toHaveBeenCalledOnce();
    const directory = await folder();
    expect(JSON.parse(await readFile(join(directory, 'attempts.json'), 'utf8'))).toHaveLength(1);
    expect((await readdir(directory)).some(name => name.includes('-browser-rejection-'))).toBe(true);
  });

  it('does not re-dispatch a paid invalid response even in operator browser-recheck mode', async () => {
    const value = input(); const deps = { ...mocks(value), cacheRoot };
    deps.provider.mockResolvedValue({ ...await deps.provider({}), content: '{"status":"needs_revision"}' });
    deps.provider.mockClear();
    await expect(reviewFormalCourse(value, undefined, deps)).rejects.toThrow();
    await expect(reviewFormalCourse(value, undefined, { ...deps, recheckUnsentBrowserReview: true }))
      .rejects.toThrow('FORMAL_QUALITY_PRIOR_ATTEMPT_UNRESOLVED');
    expect(deps.provider).toHaveBeenCalledOnce();
  });
  it('renders all viewports, binds the actual independent request, and reuses only an identical snapshot', async () => {
    const value = input();
    const deps = { ...mocks(value), cacheRoot };
    const result = await reviewFormalCourse(value, undefined, deps);
    expect(result.status).toBe('passed');
    expect(deps.inspect).toHaveBeenCalledTimes(QUALITY_VIEWPORTS.length);
    expect(deps.provider).toHaveBeenCalledOnce();
    const request = deps.provider.mock.calls[0]![0] as { phase: string; userPrompt: string };
    expect(request.phase).toBe('independent_verification');
    const sent = JSON.parse(String(request.userPrompt));
    expect(sent.gradeBoundary).toEqual(value.gradeBoundary);
    expect(sent.selectionPlan).toEqual(value.selectionPlan);
    expect(sent.teachingBrief).toEqual(value.teachingBrief);
    expect(sent.snapshot).toEqual(qualitySnapshot(value.stage, value.scenes));
    const receipt = result.receipt!;
    const { receiptSha256, ...unsigned } = receipt;
    expect(receiptSha256).toBe(qualitySha(unsigned));
    expect(receipt.review.inputSha256).toBe(
      qualityReviewIdentity({
        snapshotSha256: receipt.snapshotSha256,
        gradeBoundarySha256: receipt.gradeBoundarySha256,
        selectionPlanSha256: receipt.selectionPlanSha256,
        teachingBriefSha256: receipt.teachingBriefSha256,
        renderChecks: receipt.renderChecks,
      }),
    );
    const resumed = await reviewFormalCourse(structuredClone(value), undefined, deps);
    expect(resumed).toEqual(result);
    expect(deps.provider).toHaveBeenCalledOnce();
    expect(deps.inspect).toHaveBeenCalledTimes(2);
    expect(
      await readFile(join(await folder(), `${result.snapshotSha256}-provider.json`), 'utf8'),
    ).toContain('providerRequestIdHash');
  });

  it('invalidates teaching, HTML, non-speech action, title or sequence edits while ignoring server speech-audio promotion', () => {
    const value = input();
    const initial = qualitySha(qualitySnapshot(value.stage, value.scenes));
    const audio = structuredClone(value);
    Object.assign(audio.scenes[0]!.actions![0]!, {
      audioUrl: '/audio.wav',
      audioDuration: 12,
      ttsProvider: 'qwen',
      duration: 12,
    });
    expect(qualitySha(qualitySnapshot(audio.stage, audio.scenes))).toBe(initial);
    for (const mutate of [
      (copy: FormalQualityInput) => {
        copy.scenes[0]!.title = '不同标题';
      },
      (copy: FormalQualityInput) => {
        Object.assign(copy.scenes[0]!.content, { html: '<p>别的概念</p>' });
      },
      (copy: FormalQualityInput) => {
        Object.assign(copy.scenes[0]!.actions![0]!, { text: '不同讲解' });
      },
      (copy: FormalQualityInput) => {
        copy.scenes[0]!.actions!.push({ id: 'focus', type: 'spotlight', elementId: 'control' });
      },
    ]) {
      const copy = structuredClone(value);
      mutate(copy);
      expect(qualitySha(qualitySnapshot(copy.stage, copy.scenes))).not.toBe(initial);
    }
  });

  it('fails browser or interaction checks before any verifier call and caches the repair issues', async () => {
    const value = input();
    const deps = { ...mocks(value), cacheRoot };
    const good = await deps.inspect({
      scene: value.scenes[0]!,
      scenes: value.scenes,
      stage: value.stage,
      sceneIndex: 0,
      ownerId: value.ownerId,
      sessionId: value.sessionId,
      snapshotSha256: 'd'.repeat(64),
      viewport: QUALITY_VIEWPORTS[0],
    });
    deps.inspect.mockImplementation(async (request) => ({
      ...good,
      viewport: request.viewport!,
      probeCount: 0,
      passed: false,
      issues: ['the local control does not change feedback'],
    }));
    const result = await reviewFormalCourse(value, undefined, deps);
    expect(result.status).toBe('needs_revision');
    expect(result.issues).toHaveLength(2);
    expect(result.receipt).toBeUndefined();
    expect(deps.provider).not.toHaveBeenCalled();
    expect(await reviewFormalCourse(value, undefined, deps)).toEqual(result);
  });

  it('rejects an inspector response bound to another scene or viewport', async () => {
    const value = input();
    const deps = { ...mocks(value), cacheRoot };
    deps.inspect.mockResolvedValue({ sceneId: 'another-page' } as Awaited<
      ReturnType<NonNullable<QualityReviewDeps['inspect']>>
    >);
    await expect(reviewFormalCourse(value, undefined, deps)).rejects.toThrow(
      'RENDER_IDENTITY_MISMATCH',
    );
    expect(deps.provider).not.toHaveBeenCalled();
  });

  it('keeps malformed actual provider responses and never upgrades unsupported quotes into a pass', async () => {
    const value = input();
    const deps = { ...mocks(value), cacheRoot };
    const bad = evidenceReport(value);
    bad.dimensions[0]!.evidenceIds = ['页面中没有的证据'];
    deps.provider.mockResolvedValue({ content: JSON.stringify(bad) } as Awaited<
      ReturnType<NonNullable<QualityReviewDeps['provider']>>
    >);
    await expect(reviewFormalCourse(value, undefined, deps)).rejects.toThrow('EVIDENCE_ID_INVALID');
    const paths = await readdir(await folder());
    expect(paths.some((path) => path.endsWith('-provider.json'))).toBe(true);
    const ledger = JSON.parse(await readFile(join(await folder(), 'attempts.json'), 'utf8'));
    expect(ledger).toMatchObject([{ status: 'failed' }]);
  });

  it('requires all seven dimensions, exact objective coverage and true source quotes', () => {
    const value = input();
    expect(parseFormalQualityReview(report(value), value).status).toBe('passed');
    for (const mutate of [
      (copy: ReturnType<typeof report>) => {
        copy.dimensions.pop();
      },
      (copy: ReturnType<typeof report>) => {
        copy.dimensions[0]!.passed = false;
      },
      (copy: ReturnType<typeof report>) => {
        copy.objectives.pop();
      },
      (copy: ReturnType<typeof report>) => {
        copy.dimensions[0]!.evidence[0]!.sceneId = 'missing';
      },
    ]) {
      const copy = structuredClone(report(value));
      mutate(copy);
      expect(() => parseFormalQualityReview(copy, value)).toThrow(/FORMAL_QUALITY_/);
    }
  });

  it('reserves attempts durably before dispatch and refuses a fourth repaired snapshot', async () => {
    const value = input();
    const deps = { ...mocks(value), cacheRoot };
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      value.scenes[0]!.title = `revision ${attempt}`;
      const original = deps.provider.getMockImplementation()!;
      deps.provider.mockImplementationOnce(async (...args) => {
        const ledger = JSON.parse(await readFile(join(await folder(), 'attempts.json'), 'utf8'));
        expect(ledger).toHaveLength(attempt);
        expect(ledger.at(-1).status).toBe('started');
        return original(...args);
      });
      const result = await reviewFormalCourse(value, undefined, deps);
      expect(result.remainingReviewAttempts).toBe(3 - attempt);
      expect(result.reviewAttemptLimitEnabled).toBe(true);
    }
    value.scenes[0]!.title = 'revision 4';
    await expect(reviewFormalCourse(value, undefined, deps)).rejects.toThrow('BUDGET_EXHAUSTED');
    expect(deps.provider).toHaveBeenCalledTimes(3);
    expect(
      deps.provider.mock.calls.map(([request]) => (request as { phase: string }).phase),
    ).toEqual([
      'independent_verification',
      'verification_after_repair',
      'verification_after_repair',
    ]);
  });

  it('uses trusted observation mode for further changed snapshots without resetting the attempt ledger', async () => {
    vi.mocked(isPaidBudgetObservationMode).mockResolvedValue(true);
    const value = input();
    const deps = { ...mocks(value), cacheRoot };
    let firstThree: unknown;
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      value.scenes[0]!.title = `observed revision ${attempt}`;
      const result = await reviewFormalCourse(value, undefined, deps);
      expect(result.remainingReviewAttempts).toBeNull();
      expect(result.reviewAttemptLimitEnabled).toBe(false);
      const ledger = JSON.parse(await readFile(join(await folder(), 'attempts.json'), 'utf8'));
      expect(ledger).toHaveLength(attempt);
      if (attempt === 3) firstThree = structuredClone(ledger);
      if (attempt === 4) expect(ledger.slice(0, 3)).toEqual(firstThree);
    }
    const cached = await reviewFormalCourse(value, undefined, deps);
    expect(cached.remainingReviewAttempts).toBeNull();
    expect(cached.reviewAttemptLimitEnabled).toBe(false);
    expect(deps.provider).toHaveBeenCalledTimes(4);
    // The flag is read from the current trusted context, never persisted into
    // the quality receipt or inferred from the length of an existing ledger.
    vi.mocked(isPaidBudgetObservationMode).mockResolvedValue(false);
    const limited = await reviewFormalCourse(value, undefined, deps);
    expect(limited.remainingReviewAttempts).toBe(0);
    expect(limited.reviewAttemptLimitEnabled).toBe(true);
    expect(deps.provider).toHaveBeenCalledTimes(4);
  });

  it('retains real browser rejection in observation mode without reporting exhausted attempts', async () => {
    vi.mocked(isPaidBudgetObservationMode).mockResolvedValue(true);
    const value = input();
    const deps = { ...mocks(value), cacheRoot };
    const inspect = deps.inspect.getMockImplementation()!;
    deps.inspect.mockImplementation(async (...args) => ({
      ...await inspect(...args), passed: false, issues: ['text overflow'],
    }));
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      value.scenes[0]!.title = `overflow revision ${attempt}`;
      const result = await reviewFormalCourse(value, undefined, deps);
      expect(result.status).toBe('needs_revision');
      expect(result.issues[0]!.problem).toContain('text overflow');
      expect(result.receipt).toBeUndefined();
      expect(result.remainingReviewAttempts).toBeNull();
      expect(result.remainingReviewAttempts === 0).toBe(false);
    }
    expect(deps.provider).not.toHaveBeenCalled();
    expect(JSON.parse(await readFile(join(await folder(), 'attempts.json'), 'utf8'))).toHaveLength(4);
  });

  it('does not infer observation mode when the trusted accounting context is unavailable', async () => {
    vi.mocked(isPaidBudgetObservationMode).mockRejectedValue(new Error('MIRA_PAID_BUDGET_CONTEXT_REJECTED'));
    const value = input();
    const deps = { ...mocks(value), cacheRoot };
    await expect(reviewFormalCourse(value, undefined, deps)).rejects.toThrow('MIRA_PAID_BUDGET_CONTEXT_REJECTED');
    expect(deps.inspect).not.toHaveBeenCalled();
    expect(deps.provider).not.toHaveBeenCalled();
    expect(await readdir(cacheRoot)).toEqual([]);
  });

  it('rejects an older reviewer cache without resetting the budget or redispatching', async () => {
    const value = input();
    const deps = { ...mocks(value), cacheRoot };
    const result = await reviewFormalCourse(value, undefined, deps);
    const resultPath = join(await folder(), `${result.snapshotSha256}.json`);
    const ledgerPath = join(await folder(), 'attempts.json');
    const ledger = await readFile(ledgerPath, 'utf8');
    const cached = JSON.parse(await readFile(resultPath, 'utf8'));
    cached.reviewPromptVersion = 'mira.formal-course-review.v1';
    await writeFile(resultPath, JSON.stringify(cached));
    await expect(reviewFormalCourse(value, undefined, deps)).rejects.toThrow('REVIEW_VERSION_CHANGED');
    expect(deps.provider).toHaveBeenCalledOnce();
    expect(deps.inspect).toHaveBeenCalledTimes(2);
    expect(await readFile(ledgerPath, 'utf8')).toBe(ledger);
  });

  it('fails a damaged passed receipt without spending another review call', async () => {
    const value = input();
    const deps = { ...mocks(value), cacheRoot };
    const result = await reviewFormalCourse(value, undefined, deps);
    result.receipt!.review.dimensions[0]!.passed = false;
    await writeFile(join(await folder(), `${result.snapshotSha256}.json`), JSON.stringify(result));
    await expect(reviewFormalCourse(value, undefined, deps)).rejects.toThrow('CACHE_CORRUPT');
    expect(deps.provider).toHaveBeenCalledOnce();
  });

  it('fails an existing result with the wrong outer snapshot rather than dispatching again', async () => {
    const value = input();
    const deps = { ...mocks(value), cacheRoot };
    const result = await reviewFormalCourse(value, undefined, deps);
    await writeFile(
      join(await folder(), `${result.snapshotSha256}.json`),
      JSON.stringify({
        ...result,
        snapshotSha256: 'f'.repeat(64),
      }),
    );
    await expect(reviewFormalCourse(value, undefined, deps)).rejects.toThrow('CACHE_CORRUPT');
    expect(deps.provider).toHaveBeenCalledOnce();
  });

  it.each([false, true])('does not repeat an ambiguous failed provider attempt after resume of the same snapshot (observation=%s)', async (observation) => {
    vi.mocked(isPaidBudgetObservationMode).mockResolvedValue(observation);
    const value = input();
    const deps = { ...mocks(value), cacheRoot };
    deps.provider.mockRejectedValue(new Error('connection ended after dispatch'));
    await expect(reviewFormalCourse(value, undefined, deps)).rejects.toThrow('connection ended');
    await expect(reviewFormalCourse(structuredClone(value), undefined, deps)).rejects.toThrow(
      'PRIOR_ATTEMPT_UNRESOLVED',
    );
    expect(deps.provider).toHaveBeenCalledOnce();
  });

  it('recovers a dead file lock but retains the unresolved dispatch protection for that snapshot', async () => {
    const value = input();
    const deps = { ...mocks(value), cacheRoot };
    deps.provider.mockRejectedValue(new Error('ambiguous provider outcome'));
    await expect(reviewFormalCourse(value, undefined, deps)).rejects.toThrow('ambiguous provider');
    const ledgerPath = join(await folder(), 'attempts.json');
    const before = await readFile(ledgerPath, 'utf8');
    await writeFile(
      join(await folder(), 'review.lock'),
      JSON.stringify({
        schemaVersion: 1,
        pid: 999999,
        hostname: 'test-host',
        startIdentity: 'dead-instance',
        token: 'a'.repeat(64),
      }),
    );
    const lockDeps = { ...deps.lockDeps, probe: async () => ({ state: 'exited' as const }) };
    await expect(reviewFormalCourse(value, undefined, { ...deps, lockDeps })).rejects.toThrow(
      'PRIOR_ATTEMPT_UNRESOLVED',
    );
    expect(deps.provider).toHaveBeenCalledOnce();
    expect(await readFile(ledgerPath, 'utf8')).toBe(before);
    expect(await readdir(await folder())).not.toContain('review.lock');
  });

  it('rejects cancellation without issuing an inspector or provider call', async () => {
    const value = input();
    const deps = { ...mocks(value), cacheRoot };
    const controller = new AbortController();
    controller.abort();
    await expect(reviewFormalCourse(value, controller.signal, deps)).rejects.toThrow('ABORTED');
    expect(deps.inspect).not.toHaveBeenCalled();
    expect(deps.provider).not.toHaveBeenCalled();
  });

  it('shares lexical canonical hash ordering with the adaptive selection contract', () => {
    const value = { Z: 2, a: '中文', A: [1, { _key: true, B: false }], _key: null };
    expect(Object.keys(qualityCanonical(value) as object)).toEqual(['A', 'Z', '_key', 'a']);
    expect(qualitySha(value)).toBe(formalCanonicalSha256(value));
  });
});


it('cached-only completion shares frozen difficulty identity and never starts browser or paid review', async () => {
  const value = input();
  const unsigned = { schemaVersion: 'mira.learning.difficulty-policy.v1', difficultyCode: 'standard' };
  const difficulty = { ...unsigned, policySha256: qualitySha(unsigned) };
  value.teachingBrief.difficultyPolicy = difficulty;
  const deps = { ...mocks(value), cacheRoot };
  await expect(reviewFormalCourse(value, undefined, { ...deps, cachedOnly: true }))
    .rejects.toThrow('FORMAL_AUDIO_TAIL_NEW_REVIEW_FORBIDDEN');
  expect(deps.inspect).not.toHaveBeenCalled();
  expect(deps.provider).not.toHaveBeenCalled();
  expect(reviewFormalVisualSnapshot).not.toHaveBeenCalled();
  const first = await reviewFormalCourse(value, undefined, deps);
  expect(first.status).toBe('passed');
  const browserCalls = deps.inspect.mock.calls.length;
  const completion = await reviewFormalCourse({ ...value, difficultyPolicy: difficulty }, undefined,
    { ...deps, cachedOnly: true });
  expect(completion.receipt).toEqual(first.receipt);
  expect(deps.inspect).toHaveBeenCalledTimes(browserCalls);
  expect(deps.provider).toHaveBeenCalledTimes(1);
  expect(reviewFormalVisualSnapshot).not.toHaveBeenCalled();
  await expect(reviewFormalCourse({ ...value, difficultyPolicy: { ...difficulty, difficultyCode: 'basic' } }, undefined,
    { ...deps, cachedOnly: true })).rejects.toThrow('FORMAL_QUALITY_DIFFICULTY_INVALID');
  expect(deps.provider).toHaveBeenCalledTimes(1);
});

function playfulInput(): FormalQualityInput {
  const value = input();
  value.playfulLearning = { policy: MIRA_FORMAL_PLAYFUL_POLICY, subject: 'math',
    guidedQuestionIds: ['guided-1', 'guided-2'], independentQuestionIds: ['independent-1', 'independent-2'] };
  Object.assign(value.scenes[0].content, { widgetType: 'game', widgetConfig: {
    type: 'game', gameType: 'puzzle', scoring: { correctPoints: 0 }, description: '学习数量关系',
  } });
  for (const [index, ids] of [value.playfulLearning.guidedQuestionIds, value.playfulLearning.independentQuestionIds].entries())
    value.scenes.push({ id: `quiz-${index}`, stageId: value.stage.id, order: index + 2, type: 'quiz', title: '已锁定的判断',
      content: { type: 'quiz', questions: ids.map(id => ({ id, type: 'short_answer', question: `已锁定 ${id}`, hasAnswer: false, answer: [] })) },
      actions: [] } as Scene);
  return value;
}

it('sends frozen playful requirements to independent review and binds cached-only completion to the same context', async () => {
  const value = playfulInput(), deps = { ...mocks(value), cacheRoot };
  const first = await reviewFormalCourse(value, undefined, deps);
  expect(first.status).toBe('passed');
  const request = deps.provider.mock.calls[0][0] as { systemPrompt: string; userPrompt: string };
  expect(JSON.parse(request.userPrompt)).toMatchObject({
    promptVersion: MIRA_FORMAL_PLAYFUL_REVIEW_VERSION, playfulLearning: value.playfulLearning,
  });
  expect(request.systemPrompt).toContain('ADDITIONAL SERVER PLAYFUL REVIEW v1');
  expect(request.systemPrompt).toContain('child-readable goal');
  expect(request.systemPrompt).toContain('actual manipulable 3D');
  expect(request.systemPrompt).toContain('recoverable unsuccessful attempt');
  expect(first.receipt!.review.inputSha256).toBe(qualityReviewIdentity({
    snapshotSha256: first.snapshotSha256, gradeBoundarySha256: qualitySha(value.gradeBoundary),
    selectionPlanSha256: value.selectionPlan.planSha256, teachingBriefSha256: qualitySha(value.teachingBrief),
    renderChecks: first.receipt!.renderChecks, ...{ playfulContextSha256: qualitySha(value.playfulLearning) },
  }));
  const repeat = await reviewFormalCourse(structuredClone(value), undefined, { ...deps, cachedOnly: true });
  expect(repeat.receipt).toEqual(first.receipt);
  expect(deps.provider).toHaveBeenCalledTimes(1);
  const file = join(await folder(), `${first.snapshotSha256}.json`);
  const cached = JSON.parse(await readFile(file, 'utf8'));
  delete cached.playfulContextSha256;
  await writeFile(file, JSON.stringify(cached));
  await expect(reviewFormalCourse(value, undefined, { ...deps, cachedOnly: true })).rejects.toThrow('CACHE_CORRUPT');
  expect(deps.provider).toHaveBeenCalledTimes(1);
});

it('never reuses a pre-playful review or resets its paid ledger by choosing the new context cache', async () => {
  const value = playfulInput(), prior = { ...value };
  delete prior.playfulLearning;
  const deps = { ...mocks(prior), cacheRoot };
  const old = await reviewFormalCourse(prior, undefined, deps);
  expect(old.status).toBe('passed');
  const request = deps.provider.mock.calls[0][0] as { systemPrompt: string };
  expect(request.systemPrompt).not.toContain('ADDITIONAL SERVER PLAYFUL REVIEW');
  const oldFolder = await folder(), ledger = await readFile(join(oldFolder, 'attempts.json'), 'utf8');
  await expect(reviewFormalCourse(value, undefined, { ...deps, cachedOnly: true }))
    .rejects.toThrow('FORMAL_PLAYFUL_REVIEW_CONTEXT_MIGRATION_REQUIRED');
  expect(await readFile(join(oldFolder, 'attempts.json'), 'utf8')).toBe(ledger);
  expect(deps.provider).toHaveBeenCalledTimes(1);
  expect((await reviewFormalCourse(prior, undefined, { ...deps, cachedOnly: true })).receipt).toEqual(old.receipt);

});

  it('binds current Flash review to the explicit candidate input identity', async () => {
    const previous = process.env.MIRA_OPENMAIC_STRUCTURED_SCENE_POLICY;
    process.env.MIRA_OPENMAIC_STRUCTURED_SCENE_POLICY = 'deepseek-v4.1-flash-candidate-v1';
    try {
      const value = { ...input(), modelPolicyId: 'deepseek-v4.1-flash-candidate-v1' as const };
      expect(formalQualityVerifierModel(value)).toBe('deepseek-flash');
      const deps = { ...mocks(value), cacheRoot };
      const result = await reviewFormalCourse(value, undefined, deps);
      expect(result.receipt?.review.modelId).toBe('deepseek-flash');
      expect(deps.provider).toHaveBeenCalledTimes(1);
      const repeated = await reviewFormalCourse(value, undefined, deps);
      expect(repeated.receipt).toEqual(result.receipt);
      expect(deps.provider).toHaveBeenCalledTimes(1);
    } finally {
      if (previous === undefined) delete process.env.MIRA_OPENMAIC_STRUCTURED_SCENE_POLICY;
      else process.env.MIRA_OPENMAIC_STRUCTURED_SCENE_POLICY = previous;
    }
  });
  it('rejects a model policy mismatch before rendering or dispatching a reviewer', async () => {
    const previous = process.env.MIRA_OPENMAIC_STRUCTURED_SCENE_POLICY;
    process.env.MIRA_OPENMAIC_STRUCTURED_SCENE_POLICY = 'deepseek-v4.1-flash-candidate-v1';
    try {
      const value = input(), deps = { ...mocks(value), cacheRoot };
      await expect(reviewFormalCourse(value, undefined, deps)).rejects.toThrow('FORMAL_QUALITY_MODEL_POLICY_MISMATCH');
      expect(deps.provider).not.toHaveBeenCalled();
      expect(deps.inspect).not.toHaveBeenCalled();
    } finally {
      if (previous === undefined) delete process.env.MIRA_OPENMAIC_STRUCTURED_SCENE_POLICY;
      else process.env.MIRA_OPENMAIC_STRUCTURED_SCENE_POLICY = previous;
    }
  });


it('rejects candidate quality without the server selector before any spend', async () => {
  const previous = process.env.MIRA_OPENMAIC_STRUCTURED_SCENE_POLICY;
  delete process.env.MIRA_OPENMAIC_STRUCTURED_SCENE_POLICY;
  try {
    expect(formalQualityVerifierModel({})).toBe('deepseek-v4-flash');
    const value = { ...input(), modelPolicyId: 'deepseek-v4.1-flash-candidate-v1' as const }, deps = { ...mocks(value), cacheRoot };
    await expect(reviewFormalCourse(value, undefined, deps)).rejects.toThrow('FORMAL_QUALITY_MODEL_POLICY_MISMATCH');
    expect(deps.provider).not.toHaveBeenCalled();
    expect(deps.inspect).not.toHaveBeenCalled();
  } finally {
    if (previous === undefined) delete process.env.MIRA_OPENMAIC_STRUCTURED_SCENE_POLICY;
    else process.env.MIRA_OPENMAIC_STRUCTURED_SCENE_POLICY = previous;
  }
});
