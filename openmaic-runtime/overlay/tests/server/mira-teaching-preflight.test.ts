import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import type { StatelessChatRequest } from '@/lib/types/chat';

const budget = vi.hoisted(() => ({ unsent: true, settled: true }));
vi.mock('@/lib/server/mira-paid-budget', () => ({
  paidBudgetContext: { getStore: () => undefined },
  hasRequiredTeachingBudget: async () => true,
  hasUnsentRequiredTeachingBudget: async () => budget.unsent,
  hasSettledRequiredTeachingBudget: async () => budget.settled,
}));
vi.mock('@/lib/persistence/server-provider', () => ({ getServerPersistenceProvider: vi.fn() }));
import { claimTeachingTurn, normalizeRequiredTeachingAgents, replayTeachingTurn, teachingConversationId,
  type TeachingConversation } from '@/lib/server/mira-teaching-conversation';
import { getActionsForRole } from '@/lib/orchestration/registry/types';

const roots: string[] = [];
afterEach(async () => { budget.unsent = true; budget.settled = true; await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true }))); });
const canonical = { messages: [], config: { agentIds: ['teacher'], agentConfigs: [{ id: 'teacher', role: 'teacher',
  persona: 'Frozen subject teacher', name: 'Teacher', avatar: '/teacher.png', color: '#425CBA', priority: 100 }] },
  storeState: {} } as unknown as StatelessChatRequest;
async function failedFixture() {
  const root = await mkdtemp(join(tmpdir(), 'mira-teaching-preflight-')); roots.push(root);
  const identity = { authorizationId: 'a'.repeat(64), learningSessionId: 'lesson', classroomId: 'stage',
    sceneId: 'scene-p2', actionId: 'discussion' };
  const context = { ...identity, conversationId: teachingConversationId(identity), expectedRevision: 2 };
  const record = { ...identity, id: context.conversationId, state: 'failed', revision: 2,
    canonicalRequest: structuredClone(canonical), messages: [], utterances: [], audioReceipts: [], replyIds: [],
    turns: [{ replyId: null, events: [] }], updatedAt: 123 } as TeachingConversation;
  await mkdir(join(root, record.id));
  await writeFile(join(root, record.id, 'conversation.json'), JSON.stringify(record));
  return { root, context, record, deps: { root, withLock: async <T>(_key: string, work: () => Promise<T>) => work() } };
}
describe('required teaching role-action preflight', () => {
  it('uses registered teacher actions and preserves the same conversation plus failed audit on a proven unsent retry', async () => {
    const f = await failedFixture();
    const normalized = normalizeRequiredTeachingAgents(canonical);
    expect(normalized.config.agentConfigs?.[0].allowedActions).toEqual(getActionsForRole('teacher'));
    expect(canonical.config.agentConfigs?.[0].allowedActions).toBeUndefined();
    expect(await replayTeachingTurn(f.context, f.deps)).toBeNull();
    const retry = await claimTeachingTurn(normalized, f.context, f.deps);
    expect(retry.record).toMatchObject({ id: f.record.id, authorizationId: f.record.authorizationId,
      state: 'running', revision: 3, preflightRecovery: { failedRevision: 2 } });
    expect(JSON.parse(await readFile(join(f.root, f.record.id, 'failed-role-actions-revision-2.json'), 'utf8'))).toEqual(f.record);
    await expect(replayTeachingTurn({ ...f.context, expectedRevision: 3 }, f.deps)).rejects.toThrow('MIRA_TEACHING_TURN_RUNNING');
  });
  it('does not retry the old failed claim when paid or unknown dispatch cannot be excluded', async () => {
    const f = await failedFixture(); budget.unsent = false;
    await expect(replayTeachingTurn(f.context, f.deps)).rejects.toThrow('MIRA_TEACHING_TURN_FAILED');
    await expect(claimTeachingTurn(normalizeRequiredTeachingAgents(canonical), f.context, f.deps)).rejects.toThrow('MIRA_TEACHING_TURN_FAILED');
    expect(JSON.parse(await readFile(join(f.root, f.record.id, 'conversation.json'), 'utf8'))).toEqual(f.record);
  });
});

async function emptySpeechFixture() {
  const f = await failedFixture();
  f.context.expectedRevision = 3;
  f.record.revision = 3;
  f.record.canonicalRequest = normalizeRequiredTeachingAgents(canonical);
  f.record.messages = [{ id: 'assistant-message', role: 'assistant', parts: [{ type: 'text', text: '' }] }];
  f.record.turns[0].events = [
    { type: 'agent_start', data: { messageId: 'assistant-message', agentId: 'teacher', agentName: 'Teacher' } },
    { type: 'action', data: { actionId: 'highlight', actionName: 'spotlight', params: { elementId: 'method' }, agentId: 'teacher' } },
    { type: 'cue_user', data: { fromAgentId: 'teacher', prompt: 'Explain your method.' } },
    { type: 'done', data: { totalActions: 1, totalAgents: 1, agentHadContent: true,
      cueUserReceived: true, sessionClosed: false } },
    { type: 'error', data: { message: 'MIRA_TEACHING_END_INCOMPLETE' } },
  ];
  await writeFile(join(f.root, f.record.id, 'conversation.json'), JSON.stringify(f.record));
  return f;
}
describe('required teaching empty speech retry', () => {
  it('archives the finished silent attempt and retries the same identity only after usage settlement', async () => {
    const f = await emptySpeechFixture();
    expect(await replayTeachingTurn(f.context, f.deps)).toBeNull();
    const retry = await claimTeachingTurn(f.record.canonicalRequest, f.context, f.deps);
    expect(retry.record).toMatchObject({ id: f.record.id, authorizationId: f.record.authorizationId,
      state: 'running', revision: 4, emptySpeechRecoveries: [{ failedRevision: 3 }] });
    expect(retry.record.messages).toEqual([]);
    expect(retry.record.turns).toEqual([{ replyId: null, events: [] }]);
    expect(JSON.parse(await readFile(join(f.root, f.record.id, 'failed-empty-speech-revision-3.json'), 'utf8'))).toEqual(f.record);
    await expect(claimTeachingTurn(f.record.canonicalRequest, f.context, f.deps)).rejects.toThrow('MIRA_TEACHING_TURN_RUNNING');
  });
  it('retains the failed record when a provider outcome is unresolved', async () => {
    const f = await emptySpeechFixture(); budget.settled = false;
    await expect(replayTeachingTurn(f.context, f.deps)).rejects.toThrow('MIRA_TEACHING_TURN_FAILED');
    await expect(claimTeachingTurn(f.record.canonicalRequest, f.context, f.deps)).rejects.toThrow('MIRA_TEACHING_TURN_FAILED');
    expect(JSON.parse(await readFile(join(f.root, f.record.id, 'conversation.json'), 'utf8'))).toEqual(f.record);
  });
  it('also permits a settled silent turn stopped before cueing the learner', async () => {
    const f = await emptySpeechFixture();
    f.record.turns[0].events = f.record.turns[0].events.filter(event => event.type !== 'cue_user');
    const done = f.record.turns[0].events.find(event => event.type === 'done');
    if (done?.type !== 'done') throw new Error('fixture_done_missing');
    done.data.cueUserReceived = false;
    done.data.agentHadContent = false;
    await writeFile(join(f.root, f.record.id, 'conversation.json'), JSON.stringify(f.record));
    expect(await replayTeachingTurn(f.context, f.deps)).toBeNull();
    expect((await claimTeachingTurn(f.record.canonicalRequest, f.context, f.deps)).record.revision).toBe(4);
  });
  it('does not erase already spoken teaching, accept a stale revision, or retry an uncertain transport failure', async () => {
    const f = await emptySpeechFixture();
    await expect(replayTeachingTurn({ ...f.context, expectedRevision: 2 }, f.deps)).rejects.toThrow('MIRA_TEACHING_TURN_FAILED');
    f.record.turns[0].events.splice(1, 0, { type: 'text_delta', data: { content: 'An actual explanation.' } });
    await writeFile(join(f.root, f.record.id, 'conversation.json'), JSON.stringify(f.record));
    await expect(replayTeachingTurn(f.context, f.deps)).rejects.toThrow('MIRA_TEACHING_TURN_FAILED');
    f.record.turns[0].events = [{ type: 'error', data: { message: 'Network interrupted' } }];
    await writeFile(join(f.root, f.record.id, 'conversation.json'), JSON.stringify(f.record));
    await expect(replayTeachingTurn(f.context, f.deps)).rejects.toThrow('MIRA_TEACHING_TURN_FAILED');
  });
});
