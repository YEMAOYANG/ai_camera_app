import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MIRA_FORMAL_AGENT_BUDGET,
  MIRA_FORMAL_FLASH_AGENT_BUDGET,
  miraFormalAgentBudget,
  upgradeMiraFormalCandidateAgentBudget,
  miraFormalAgentOutputOptions,
  reserveMiraFormalAgentDispatch,
} from '@/lib/server/mira-formal-agent-budget';
import { withPaidBudget } from '@/lib/server/mira-paid-budget';
let root: string;
const sessionId = `miraformal_${'a'.repeat(64)}`;
const modelPolicyId = 'deepseek-v4.1-flash-candidate-v1' as const;
const byteSha = (raw: string) => createHash('sha256').update(raw, 'utf8').digest('hex');
const lockDeps = {
  withMutex: async <T>(_key: string, work: () => Promise<T>) => work(),
  identity: async () => ({ pid: 123, hostname: 'test-host', startIdentity: 'current' }),
};
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'formal-agent-budget-'));
});
afterEach(async () => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  await rm(root, { recursive: true, force: true });
});
describe('formal Agent provider dispatch allowance', () => {
  it('keeps the legacy quota exact and selects only the frozen candidate v2', () => {
    expect(MIRA_FORMAL_AGENT_BUDGET).toEqual({policyId:'mira-formal-agent-budget.v1',maxDispatches:48,
      maxCumulativeInputCharacters:8_000_000,maxOutputTokensPerDispatch:16_384,maxRetries:0});
    expect(MIRA_FORMAL_FLASH_AGENT_BUDGET).toEqual({policyId:'mira-formal-agent-budget.v2',maxDispatches:48,
      maxCumulativeInputCharacters:50_331_648,maxOutputTokensPerDispatch:16_384,maxRetries:0});
    expect(miraFormalAgentBudget()).toBe(MIRA_FORMAL_AGENT_BUDGET);
    expect(miraFormalAgentBudget('deepseek-v4-pro-flash-v1')).toBe(MIRA_FORMAL_AGENT_BUDGET);
    expect(miraFormalAgentBudget(modelPolicyId)).toBe(MIRA_FORMAL_FLASH_AGENT_BUDGET);
    for (const unknown of ['',null,'deepseek-flash','unknown'])
      expect(() => miraFormalAgentBudget(unknown)).toThrow('MODEL_POLICY_INVALID');
  });
  it('candidate continues past the old cumulative 8M without losing any reservation on restart', async () => {
    for (let turn=0;turn<9;turn++) await reserveMiraFormalAgentDispatch(
      {sessionId,inputCharacters:1_000_000,modelPolicyId},{root,lockDeps,priorCalls:async()=>2});
    const recorded=JSON.parse(await readFile(join(root,sessionId,'dispatches.json'),'utf8'));
    expect(recorded.policyId).toBe('mira-formal-agent-budget.v2');
    expect(recorded.modelPolicyId).toBe(modelPolicyId);
    expect(recorded.priorCalls).toBe(2);
    expect(recorded.dispatches).toHaveLength(9);
    expect(recorded.cumulativeInputCharacters).toBe(9_000_000);
    await expect(reserveMiraFormalAgentDispatch({sessionId,inputCharacters:1}, {root,lockDeps}))
      .rejects.toThrow('MODEL_POLICY_MISMATCH');
  });
  it('candidate keeps both 48 dispatch and its exact cumulative allowance', async () => {
    await reserveMiraFormalAgentDispatch({sessionId,inputCharacters:1,modelPolicyId},
      {root,lockDeps,priorCalls:async()=>47});
    await expect(reserveMiraFormalAgentDispatch({sessionId,inputCharacters:1,modelPolicyId},{root,lockDeps}))
      .rejects.toThrow('DISPATCH_BUDGET_EXHAUSTED');
    const other=`miraformal_${'b'.repeat(64)}`;
    await reserveMiraFormalAgentDispatch({sessionId:other,inputCharacters:50_331_648,modelPolicyId},
      {root,lockDeps,priorCalls:async()=>0});
    await expect(reserveMiraFormalAgentDispatch({sessionId:other,inputCharacters:1,modelPolicyId},{root,lockDeps}))
      .rejects.toThrow('CONTEXT_BUDGET_EXHAUSTED');
    await expect(reserveMiraFormalAgentDispatch({sessionId:other,inputCharacters:1,modelPolicyId:'unknown'},{root,lockDeps}))
      .rejects.toThrow('MODEL_POLICY_INVALID');
  });
  it('an existing candidate v1 ledger requires an explicit upgrade, with original bytes unchanged', async () => {
    await mkdir(join(root,sessionId));
    const file=join(root,sessionId,'dispatches.json');
    const original=JSON.stringify({policyId:MIRA_FORMAL_AGENT_BUDGET.policyId,priorCalls:3,
      dispatches:[{inputCharacters:7_950_000,reservedAt:'2026-10-08T00:00:00.000Z'}]},null,2)+'\n';
    await writeFile(file,original);
    const priorCalls=vi.fn(async()=>0);
    await expect(reserveMiraFormalAgentDispatch({sessionId,inputCharacters:400_000,modelPolicyId},{root,lockDeps,priorCalls}))
      .rejects.toThrow('UPGRADE_REQUIRED');
    expect(priorCalls).not.toHaveBeenCalled();
    expect(await readFile(file,'utf8')).toBe(original);
    const upgraded=upgradeMiraFormalCandidateAgentBudget({sessionId,modelPolicyId,sourceLedgerJson:original,
      expectedSourceSha256:byteSha(original),trustedOperatorApproved:true});
    expect(upgraded.archive.sourceLedgerJson).toBe(original);
    expect(upgraded.archive.sha256).toBe(byteSha(original));
    expect(upgraded.ledger.priorCalls).toBe(3);
    expect(upgraded.ledger.dispatches).toEqual(JSON.parse(original).dispatches);
    expect(upgraded.ledger.cumulativeInputCharacters).toBe(7_950_000);
    await writeFile(join(root,sessionId,upgraded.archive.fileName),upgraded.archive.sourceLedgerJson);
    await writeFile(file,JSON.stringify(upgraded.ledger));
    await reserveMiraFormalAgentDispatch({sessionId,inputCharacters:400_000,modelPolicyId},{root,lockDeps,priorCalls});
    const saved=JSON.parse(await readFile(file,'utf8'));
    expect(saved.dispatches).toHaveLength(2);
    expect(saved.priorCalls).toBe(3);
    expect(saved.dispatches[0]).toEqual(JSON.parse(original).dispatches[0]);
    expect(saved.cumulativeInputCharacters).toBe(8_350_000);
    expect(saved.upgrade).toEqual(upgraded.receipt);
    expect(await readFile(join(root,sessionId,upgraded.archive.fileName),'utf8')).toBe(original);
  });
  it('pure upgrades reject stale bytes, untrusted selectors and reset/double-upgrade inputs', () => {
    const raw=JSON.stringify({policyId:MIRA_FORMAL_AGENT_BUDGET.policyId,priorCalls:25,
      dispatches:[{inputCharacters:7_900_000,reservedAt:'2026-10-08T00:00:00Z'}]});
    const input={sessionId,modelPolicyId,sourceLedgerJson:raw,expectedSourceSha256:byteSha(raw),trustedOperatorApproved:true};
    for (const change of [{trustedOperatorApproved:false},{modelPolicyId:'unknown'},
      {expectedSourceSha256:'a'.repeat(64)},{sourceLedgerJson:raw+' '}])
      expect(()=>upgradeMiraFormalCandidateAgentBudget({...input,...change})).toThrow();
    const upgraded=upgradeMiraFormalCandidateAgentBudget(input);
    const next=JSON.stringify(upgraded.ledger);
    expect(()=>upgradeMiraFormalCandidateAgentBudget({...input,sourceLedgerJson:next,expectedSourceSha256:byteSha(next)}))
      .toThrow('UPGRADE_SOURCE_INVALID');
    for (const change of [{priorCalls:-1},{dispatches:[{inputCharacters:-1}]},{cumulativeInputCharacters:0}]) {
      const altered=JSON.stringify({...JSON.parse(raw),...change});
      expect(()=>upgradeMiraFormalCandidateAgentBudget({...input,sourceLedgerJson:altered,expectedSourceSha256:byteSha(altered)}))
        .toThrow();
    }
  });
  it('requires the byte archive and unchanged prior history for an upgraded candidate', async () => {
    const raw=JSON.stringify({policyId:MIRA_FORMAL_AGENT_BUDGET.policyId,priorCalls:25,
      dispatches:[{inputCharacters:7_900_000,reservedAt:'2026-10-08T00:00:00Z'}]});
    const upgraded=upgradeMiraFormalCandidateAgentBudget({sessionId,modelPolicyId,sourceLedgerJson:raw,
      expectedSourceSha256:byteSha(raw),trustedOperatorApproved:true});
    await mkdir(join(root,sessionId));
    const file=join(root,sessionId,'dispatches.json');
    const reserve=()=>reserveMiraFormalAgentDispatch({sessionId,inputCharacters:400_000,modelPolicyId},{root,lockDeps});
    await writeFile(file,JSON.stringify(upgraded.ledger));
    await expect(reserve()).rejects.toThrow('UPGRADE_ARCHIVE_MISSING');
    await writeFile(join(root,sessionId,upgraded.archive.fileName),raw+' ');
    await expect(reserve()).rejects.toThrow('UPGRADE_SOURCE_CHANGED');
    await writeFile(join(root,sessionId,upgraded.archive.fileName),raw);
    const altered=structuredClone(upgraded.ledger);
    altered.priorCalls=0;
    await writeFile(file,JSON.stringify(altered));
    await expect(reserve()).rejects.toThrow('UPGRADE_RECEIPT_INVALID');
    await writeFile(file,JSON.stringify({...upgraded.ledger,cumulativeInputCharacters:0}));
    await expect(reserve()).rejects.toThrow('LEDGER_INVALID');
    await writeFile(file,JSON.stringify({...upgraded.ledger,dispatches:[],cumulativeInputCharacters:0}));
    await expect(reserve()).rejects.toThrow('UPGRADE_RECEIPT_INVALID');
  });
  it('upgrading the context allowance cannot reopen an exhausted dispatch allowance', async () => {
    const raw=JSON.stringify({policyId:MIRA_FORMAL_AGENT_BUDGET.policyId,priorCalls:47,
      dispatches:[{inputCharacters:7_900_000,reservedAt:'2026-10-08T00:00:00Z'}]});
    const upgraded=upgradeMiraFormalCandidateAgentBudget({sessionId,modelPolicyId,sourceLedgerJson:raw,
      expectedSourceSha256:byteSha(raw),trustedOperatorApproved:true});
    await mkdir(join(root,sessionId));
    await writeFile(join(root,sessionId,upgraded.archive.fileName),raw);
    const file=join(root,sessionId,'dispatches.json');
    await writeFile(file,JSON.stringify(upgraded.ledger));
    await expect(reserveMiraFormalAgentDispatch({sessionId,inputCharacters:400_000,modelPolicyId},{root,lockDeps}))
      .rejects.toThrow('DISPATCH_BUDGET_EXHAUSTED');
    expect(JSON.parse(await readFile(file,'utf8'))).toEqual(upgraded.ledger);
  });
  it('retains ordinary model windows and the default formal allowance', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    for (const window of [8_192, 393_216, undefined]) {
      expect(await miraFormalAgentOutputOptions(false, window)).toEqual({
        maxOutputTokens: window,
        omitMaxOutputTokens: window === undefined,
      });
      expect(await miraFormalAgentOutputOptions(true, window)).toEqual({
        maxOutputTokens: Math.min(window ?? Infinity, 16_384),
        omitMaxOutputTokens: false,
      });
      expect(await miraFormalAgentOutputOptions(true, window, modelPolicyId)).toEqual({
        maxOutputTokens: Math.min(window ?? Infinity, 16_384),
        omitMaxOutputTokens: false,
      });
    }
    expect(fetch).not.toHaveBeenCalled();
  });
  it('includes legacy paid turns and retains a reservation across restarts', async () => {
    await reserveMiraFormalAgentDispatch(
      { sessionId, inputCharacters: 100 },
      { root, lockDeps, priorCalls: async () => 47 },
    );
    await expect(
      reserveMiraFormalAgentDispatch(
        { sessionId, inputCharacters: 100 },
        { root, lockDeps, priorCalls: async () => 0 },
      ),
    ).rejects.toThrow('FORMAL_AGENT_DISPATCH_BUDGET_EXHAUSTED');
    const data = JSON.parse(await readFile(join(root, sessionId, 'dispatches.json'), 'utf8'));
    expect(data.priorCalls).toBe(47);
    expect(data.dispatches).toHaveLength(1);
  });
  it('rejects long cumulative contexts before another paid dispatch', async () => {
    await reserveMiraFormalAgentDispatch(
      { sessionId, inputCharacters: MIRA_FORMAL_AGENT_BUDGET.maxCumulativeInputCharacters },
      { root, lockDeps, priorCalls: async () => 0 },
    );
    await expect(
      reserveMiraFormalAgentDispatch({ sessionId, inputCharacters: 1 }, { root, lockDeps }),
    ).rejects.toThrow('FORMAL_AGENT_CONTEXT_BUDGET_EXHAUSTED');
  });
  it('loads trusted observation on the first dispatch and preserves the complete over-limit ledger', async () => {
    vi.stubEnv('MIRA_BACKEND_INTERNAL_URL', 'http://fake-backend.invalid');
    vi.stubEnv('MIRA_INTERNAL_API_TOKEN', 'fake-internal');
    const context = vi.fn(async () =>
      Response.json({ ok: true, budget: { aggregateLimitsEnabled: false, prices: {} } }),
    );
    vi.stubGlobal('fetch', context);
    const original = {
      policyId: MIRA_FORMAL_AGENT_BUDGET.policyId,
      priorCalls: 48,
      dispatches: [{ inputCharacters: 8_000_000, reservedAt: '2026-09-10T00:00:00.000Z' }],
    };
    await mkdir(join(root, sessionId));
    const file = join(root, sessionId, 'dispatches.json');
    await writeFile(file, JSON.stringify(original));
    await withPaidBudget(
      {
        schemaVersion: 'mira.learning.paid-budget-binding.v1',
        authorizationId: 'a'.repeat(64),
        required: true,
      },
      'test-observation',
      async () => {
        await reserveMiraFormalAgentDispatch(
          { sessionId, inputCharacters: 120 },
          { root, lockDeps },
        );
        await reserveMiraFormalAgentDispatch(
          { sessionId, inputCharacters: 240 },
          { root, lockDeps },
        );
        await expect(
          reserveMiraFormalAgentDispatch({ sessionId, inputCharacters: -1 }, { root, lockDeps }),
        ).rejects.toThrow('FORMAL_AGENT_BUDGET_IDENTITY_INVALID');
      },
    );
    const recorded = JSON.parse(await readFile(file, 'utf8'));
    expect(recorded.priorCalls).toBe(original.priorCalls);
    expect(recorded.policyId).toBe(original.policyId);
    expect(recorded.dispatches[0]).toEqual(original.dispatches[0]);
    expect(
      recorded.dispatches.map((row: { inputCharacters: number }) => row.inputCharacters),
    ).toEqual([8_000_000, 120, 240]);
    expect(context).toHaveBeenCalledOnce();
    expect(MIRA_FORMAL_AGENT_BUDGET.maxOutputTokensPerDispatch).toBe(16_384);
    expect(MIRA_FORMAL_AGENT_BUDGET.maxRetries).toBe(0);
  });
  it('never treats a rejected cached authority as observation or silently retries it', async () => {
    vi.stubEnv('MIRA_BACKEND_INTERNAL_URL', 'http://fake-backend.invalid');
    vi.stubEnv('MIRA_INTERNAL_API_TOKEN', 'fake-internal');
    const context = vi.fn(async () => Response.json({ ok: false }, { status: 503 }));
    vi.stubGlobal('fetch', context);
    await withPaidBudget(
      {
        schemaVersion: 'mira.learning.paid-budget-binding.v1',
        authorizationId: 'a'.repeat(64),
        required: true,
      },
      'failed-context',
      async () => {
        const call = () =>
          reserveMiraFormalAgentDispatch(
            { sessionId, inputCharacters: 1 },
            { root, lockDeps, priorCalls: async () => 0 },
          );
        await expect(call()).rejects.toThrow('MIRA_PAID_BUDGET_CONTEXT_REJECTED');
        context.mockResolvedValue(
          Response.json({ ok: true, budget: { aggregateLimitsEnabled: false, prices: {} } }),
        );
        await expect(call()).rejects.toThrow('MIRA_PAID_BUDGET_CONTEXT_REJECTED');
        await expect(miraFormalAgentOutputOptions(true, 393_216)).rejects.toThrow(
          'MIRA_PAID_BUDGET_CONTEXT_REJECTED',
        );
      },
    );
    expect(context).toHaveBeenCalledOnce();
    await expect(readFile(join(root, sessionId, 'dispatches.json'))).rejects.toMatchObject({
      code: 'ENOENT',
    });
  });
});
