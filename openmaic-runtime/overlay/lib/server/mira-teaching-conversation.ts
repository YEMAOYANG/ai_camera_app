/** Durable, server-owned transcript for required teaching. No browser history is authoritative. */
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdir, open, readFile, readdir, rename } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { getServerPersistenceProvider } from '@/lib/persistence/server-provider';
import { paidBudgetContext, hasRequiredTeachingBudget, hasUnsentRequiredTeachingBudget, hasSettledRequiredTeachingBudget } from './mira-paid-budget';
import { getActionsForRole } from '@/lib/orchestration/registry/types';
import type { StatelessChatRequest, StatelessEvent, DirectorState } from '@/lib/types/chat';

export interface TeachingContext {
  conversationId: string;
  authorizationId: string;
  learningSessionId: string;
  classroomId: string;
  sceneId: string;
  actionId: string;
  expectedRevision: number;
  replyId?: string;
  replyTextSha256?: string;
}
export interface TeachingConversation {
  id: string;
  authorizationId: string;
  learningSessionId: string;
  classroomId: string;
  sceneId: string;
  actionId: string;
  state: 'running' | 'awaiting_user' | 'completed' | 'failed';
  revision: number;
  canonicalRequest: StatelessChatRequest;
  messages: StatelessChatRequest['messages'];
  directorState?: DirectorState;
  utterances: Array<{ id: string; text: string }>;
  audioReceipts: Array<{ id: string; utteranceId: string; textSha256: string; state: 'ready' }>;
  replyIds: string[];
  turns: Array<{ replyId: string | null; events: StatelessEvent[] }>;
  activeMessageId?: string;
  activeSegment?: string;
  updatedAt: number;
  preflightRecovery?: { schemaVersion: 'mira.openmaic.teaching-preflight-recovery.v1';
    reason: 'missing_teacher_role_actions'; failedRevision: number; failedRecordSha256: string };
  emptySpeechRecoveries?: Array<{ reason: 'no_visible_teaching_speech'; failedRevision: number;
    failedRecordSha256: string }>;
}
type Deps = { root?: string; withLock?: <T>(key: string, work: () => Promise<T>) => Promise<T> };
const sha = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const idPattern = /^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,159}$/;
const validId = (value: unknown) => typeof value === 'string' && idPattern.test(value);
const textSha = (value: string) => createHash('sha256').update(value).digest('hex');
const rootPath = (deps: Deps) => resolve(deps.root ?? 'data/required-teaching-conversations');
export class TeachingConversationError extends Error {
  constructor(
    public code: string,
    public status = 409,
  ) {
    super(code);
  }
}
function fail(code: string, status = 409): never {
  throw new TeachingConversationError(code, status);
}
export function hasTeachingInternalToken(headers: Headers): boolean {
  const expected = Buffer.from(process.env.MIRA_INTERNAL_API_TOKEN ?? '');
  const supplied = Buffer.from(headers.get('x-mira-internal-token') ?? '');
  return (
    expected.length > 0 &&
    expected.length === supplied.length &&
    timingSafeEqual(expected, supplied)
  );
}
export function teachingConversationId(
  context: Omit<TeachingContext, 'conversationId' | 'expectedRevision' | 'replyId'>,
): string {
  return (
    'mtc_' +
    sha([
      context.authorizationId,
      context.learningSessionId,
      context.classroomId,
      context.sceneId,
      context.actionId,
    ])
  );
}
function validateContext(value: unknown): TeachingContext {
  const c = value as TeachingContext;
  if (
    !c ||
    !/^[a-f0-9]{64}$/.test(c.authorizationId) ||
    ['learningSessionId', 'classroomId', 'sceneId', 'actionId'].some(
      (k) => !validId((c as any)[k]),
    ) ||
    !Number.isSafeInteger(c.expectedRevision) ||
    c.expectedRevision < 0 ||
    (c.replyId !== undefined &&
      (!validId(c.replyId) || !/^[a-f0-9]{64}$/.test(c.replyTextSha256 ?? ''))) ||
    c.conversationId !== teachingConversationId(c)
  )
    fail('MIRA_TEACHING_CONTEXT_INVALID', 403);
  return c;
}
async function mutex<T>(key: string, work: () => Promise<T>, deps: Deps): Promise<T> {
  if (deps.withLock) return deps.withLock(key, work);
  const url = process.env.DATABASE_URL;
  if (!url) fail('MIRA_TEACHING_STORE_UNAVAILABLE', 503);
  const { pool } = await getServerPersistenceProvider(url);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Held only for an atomic local record update, never a provider call.
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
      `mira-teaching:${key}`,
    ]);
    const value = await work();
    await client.query('COMMIT');
    return value;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
function directory(id: string, deps: Deps): string {
  if (!/^mtc_[a-f0-9]{64}$/.test(id)) fail('MIRA_TEACHING_ID_INVALID', 400);
  return join(rootPath(deps), id);
}
async function load(id: string, deps: Deps): Promise<TeachingConversation | null> {
  try {
    return JSON.parse(await readFile(join(directory(id, deps), 'conversation.json'), 'utf8'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}
async function atomicJson(path: string, data: unknown) {
  const temp = `${path}.${randomUUID()}.tmp`;
  const handle = await open(temp, 'wx', 0o600);
  try {
    await handle.writeFile(JSON.stringify(data));
    await handle.sync();
  } finally {
    await handle.close();
  }
  await rename(temp, path);
  const folder = await open(resolve(path, '..'), 'r');
  try {
    await folder.sync();
  } finally {
    await folder.close();
  }
}
async function save(record: TeachingConversation, deps: Deps) {
  const folder = directory(record.id, deps);
  await mkdir(folder, { recursive: true, mode: 0o700 });
  record.updatedAt = Date.now();
  await atomicJson(join(folder, 'conversation.json'), record);
}
function checkIdentity(record: TeachingConversation, c: TeachingContext) {
  for (const key of [
    'authorizationId',
    'learningSessionId',
    'classroomId',
    'sceneId',
    'actionId',
  ] as const)
    if (record[key] !== c[key]) fail('MIRA_TEACHING_SCOPE_MISMATCH', 403);
}
/** Call only after trustedTeachingContext; browser roles never acquire default permissions here. */
export function normalizeRequiredTeachingAgents(body: StatelessChatRequest): StatelessChatRequest {
  const agents = body.config?.agentConfigs;
  if (!Array.isArray(agents) || agents.length !== 1 || agents[0]?.role !== 'teacher'
      || !Array.isArray(body.config.agentIds) || body.config.agentIds.length !== 1 || body.config.agentIds[0] !== agents[0].id)
    fail('MIRA_TEACHING_AGENT_CONFIG_INVALID', 400);
  return { ...body, config: { ...body.config, agentConfigs: agents.map(agent => ({
    ...agent, allowedActions: [...getActionsForRole('teacher')],
  })) } };
}
function isUnsentRoleConfigFailure(record: TeachingConversation, c: TeachingContext): boolean {
  const agents = record.canonicalRequest.config?.agentConfigs;
  return c.replyId === undefined && c.expectedRevision === record.revision
    && record.state === 'failed' && record.revision === 2 && !record.preflightRecovery
    && record.turns.length === 1 && record.turns[0].replyId === null && record.turns[0].events.length === 0
    && record.messages.length === 0 && record.utterances.length === 0 && record.audioReceipts.length === 0
    && record.replyIds.length === 0 && !record.activeMessageId && !record.activeSegment && !record.directorState
    && Array.isArray(agents) && agents.length === 1 && agents[0].role === 'teacher'
    && agents[0].allowedActions === undefined;
}
async function archiveUnsentRoleConfigFailure(record: TeachingConversation, deps: Deps) {
  const content = JSON.stringify(record);
  const path = join(directory(record.id, deps), `failed-role-actions-revision-${record.revision}.json`);
  try {
    const handle = await open(path, 'wx', 0o600);
    try { await handle.writeFile(content); await handle.sync(); } finally { await handle.close(); }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST' || await readFile(path, 'utf8') !== content) throw error;
  }
  return { schemaVersion: 'mira.openmaic.teaching-preflight-recovery.v1' as const,
    reason: 'missing_teacher_role_actions' as const, failedRevision: record.revision,
    failedRecordSha256: textSha(content) };
}
function isFinishedEmptySpeechFailure(record: TeachingConversation, c: TeachingContext): boolean {
  const events = record.turns[0]?.events;
  const done = events?.findLast(event => event.type === 'done');
  return c.replyId === undefined && c.expectedRevision === record.revision
    && record.state === 'failed' && record.turns.length === 1 && record.turns[0].replyId === null
    && record.utterances.length === 0 && record.audioReceipts.length === 0 && record.replyIds.length === 0
    && record.messages.every(message => message.role === 'assistant'
      && message.parts.every(part => part.type === 'text' && !part.text.trim()))
    && !record.activeSegment?.trim()
    && !!done && done.type === 'done' && typeof done.data.cueUserReceived === 'boolean'
    && done.data.sessionClosed === false
    && events.every(event => event.type !== 'text_delta' || !event.data.content.trim())
    && events.at(-1)?.type === 'error'
    && events.filter(event => event.type === 'error').every(event =>
      event.type === 'error' && event.data.message === 'MIRA_TEACHING_END_INCOMPLETE');
}
async function archiveEmptySpeechFailure(record: TeachingConversation, deps: Deps) {
  const content = JSON.stringify(record);
  const path = join(directory(record.id, deps), `failed-empty-speech-revision-${record.revision}.json`);
  try {
    const handle = await open(path, 'wx', 0o600);
    try { await handle.writeFile(content); await handle.sync(); } finally { await handle.close(); }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST' || await readFile(path, 'utf8') !== content) throw error;
  }
  return { reason: 'no_visible_teaching_speech' as const, failedRevision: record.revision,
    failedRecordSha256: textSha(content) };
}
/** Only invoke after internal authentication plus required_teaching authorization. */
export async function claimTeachingTurn(
  canonical: StatelessChatRequest,
  value: unknown,
  deps: Deps = {},
) {
  const c = validateContext(value);
  return mutex(
    c.conversationId,
    async () => {
      let record = await load(c.conversationId, deps);
      if (record) {
        checkIdentity(record, c);
        if (isFinishedEmptySpeechFailure(record, c) && await hasSettledRequiredTeachingBudget()) {
          const recovery = await archiveEmptySpeechFailure(record, deps);
          // The provider finished, but delivered no spoken teaching. Keep the failed attempt
          // and paid history; a new revision retries this same initial classroom action.
          record = { ...record, state: 'running', revision: record.revision + 1,
            messages: [], turns: [{ replyId: null, events: [] }],
            activeMessageId: undefined, activeSegment: undefined, directorState: undefined,
            emptySpeechRecoveries: [...(record.emptySpeechRecoveries ?? []), recovery] };
          await save(record, deps);
          return { record, replay: undefined };
        }
        if (isUnsentRoleConfigFailure(record, c) && await hasUnsentRequiredTeachingBudget()) {
          // Preserve the complete failed record; retain conversation identity and all usage history.
          const preflightRecovery = await archiveUnsentRoleConfigFailure(record, deps);
          const normalized = normalizeRequiredTeachingAgents(record.canonicalRequest);
          record = { ...record, canonicalRequest: normalized, state: 'running',
            revision: record.revision + 1, preflightRecovery };
          await save(record, deps);
          return { record, replay: undefined };
        }
        const previous = record.turns.find((turn) => turn.replyId === (c.replyId ?? null));
        if (previous) {
          if (c.replyId) {
            const original = record.messages.find((m) => m.id === c.replyId && m.role === 'user');
            const originalText = original?.parts
              .filter((p) => p.type === 'text')
              .map((p) => (p as { text: string }).text)
              .join('');
            if (originalText === undefined || textSha(originalText) !== c.replyTextSha256)
              fail('MIRA_TEACHING_REPLY_ID_CONFLICT');
          }
          if (record.state === 'running' && previous === record.turns.at(-1))
            fail('MIRA_TEACHING_TURN_RUNNING');
          if (record.state === 'failed') fail('MIRA_TEACHING_TURN_FAILED');
          return { record, replay: previous.events };
        }
        if (
          !c.replyId ||
          record.state !== 'awaiting_user' ||
          c.expectedRevision !== record.revision
        )
          fail('MIRA_TEACHING_REVISION_CONFLICT');
        const last = canonical.messages.at(-1);
        const text = last?.parts
          ?.filter((part) => part.type === 'text')
          .map((part) => (part as { text: string }).text)
          .join('');
        if (
          last?.role !== 'user' ||
          last.id !== c.replyId ||
          !text?.trim() ||
          text.length > 4000 ||
          textSha(text) !== c.replyTextSha256
        )
          fail('MIRA_TEACHING_REPLY_INVALID', 400);
        // Rebuild again at the execution boundary: backend and browser history cannot race this store.
        record.messages.push({ id: c.replyId, role: 'user', parts: [{ type: 'text', text }] });
        record.replyIds.push(c.replyId);
        record.state = 'running';
        record.revision++;
        record.turns.push({ replyId: c.replyId, events: [] });
      } else {
        if (c.replyId || c.expectedRevision !== 0) fail('MIRA_TEACHING_CONVERSATION_MISSING');
        const stored = structuredClone(canonical);
        // Runtime resolves managed credentials. Never persist caller credentials or private context.
        for (const field of [
          'apiKey',
          'baseUrl',
          'webSearchApiKey',
          'miraTeachingContext',
        ] as const)
          delete (stored as any)[field];
        record = {
          id: c.conversationId,
          authorizationId: c.authorizationId,
          learningSessionId: c.learningSessionId,
          classroomId: c.classroomId,
          sceneId: c.sceneId,
          actionId: c.actionId,
          state: 'running',
          revision: 1,
          canonicalRequest: stored,
          messages: structuredClone(stored.messages),
          utterances: [],
          audioReceipts: [],
          replyIds: [],
          turns: [{ replyId: null, events: [] }],
          updatedAt: Date.now(),
        };
      }
      await save(record, deps);
      return { record, replay: undefined };
    },
    deps,
  );
}
export async function replayTeachingTurn(value: unknown, deps: Deps = {}) {
  const c = validateContext(value);
  const record = await load(c.conversationId, deps);
  if (!record) return null;
  checkIdentity(record, c);
  const previous = c.replyId
    ? record.turns.find((t) => t.replyId === c.replyId)
    : record.turns.at(-1);
  if (!previous) return null;
  if (c.replyId) {
    const original = record.messages.find((m) => m.id === c.replyId && m.role === 'user');
    const text = original?.parts
      .filter((p) => p.type === 'text')
      .map((p) => (p as { text: string }).text)
      .join('');
    if (text === undefined || textSha(text) !== c.replyTextSha256)
      fail('MIRA_TEACHING_REPLY_ID_CONFLICT');
  }
  if (record.state === 'running' && previous === record.turns.at(-1))
    fail('MIRA_TEACHING_TURN_RUNNING');
  if (record.state === 'failed') {
    if (isUnsentRoleConfigFailure(record, c) && await hasUnsentRequiredTeachingBudget()) return null;
    if (isFinishedEmptySpeechFailure(record, c) && await hasSettledRequiredTeachingBudget()) return null;
    fail('MIRA_TEACHING_TURN_FAILED');
  }
  return { record, events: previous.events };
}
export async function trustedTeachingContext(
  body: StatelessChatRequest,
): Promise<TeachingContext | undefined> {
  const value = body.miraTeachingContext;
  if (value === undefined) return undefined;
  const context = validateContext(value);
  if (paidBudgetContext.getStore()?.binding.authorizationId !== context.authorizationId)
    fail('MIRA_TEACHING_TRUST_REQUIRED', 403);
  return context;
}
function sealSegment(record: TeachingConversation) {
  const text = record.activeSegment;
  if (text?.trim() && !record.utterances.some((u) => u.text === text)) {
    const id = 'mtu_' + sha([record.activeMessageId, record.utterances.length, text]);
    record.utterances.push({ id, text });
  }
  record.activeSegment = '';
}
export async function appendTeachingEvent(id: string, event: StatelessEvent, deps: Deps = {}) {
  return mutex(
    id,
    async () => {
      const record = await load(id, deps);
      if (
        !record ||
        (record.state !== 'running' && !(record.state === 'failed' && event.type === 'error'))
      )
        fail('MIRA_TEACHING_NOT_RUNNING');
      if (event.type === 'agent_start') {
        sealSegment(record);
        record.activeMessageId = event.data.messageId;
        record.messages.push({
          id: event.data.messageId,
          role: 'assistant',
          parts: [],
          metadata: { agentId: event.data.agentId },
        });
      } else if (event.type === 'text_delta') {
        const messageId = event.data.messageId ?? record.activeMessageId;
        const message = record.messages.find((m) => m.id === messageId && m.role === 'assistant');
        if (!message || typeof event.data.content !== 'string')
          fail('MIRA_TEACHING_TRANSCRIPT_INVALID');
        if (record.activeMessageId !== messageId) {
          sealSegment(record);
          record.activeMessageId = messageId;
        }
        record.activeSegment = (record.activeSegment ?? '') + event.data.content;
        const last = message.parts.at(-1);
        if (last?.type === 'text') last.text += event.data.content;
        else message.parts.push({ type: 'text', text: event.data.content });
      } else if (event.type === 'action' || event.type === 'agent_end') {
        sealSegment(record);
        if (event.type === 'action') {
          const message = record.messages.find(
            (m) => m.id === (event.data.messageId ?? record.activeMessageId),
          );
          // Preserve teaching actions in the real event log and establish a text boundary in history.
          if (message) message.parts.push({ type: 'text', text: '' });
        }
      } else if (event.type === 'done') {
        sealSegment(record);
        record.directorState = event.data.directorState;
        const visible = record.turns
          .at(-1)!
          .events.some((e) => e.type === 'text_delta' && e.data.content.trim());
        record.state =
          visible && event.data.agentHadContent !== false && event.data.sessionClosed === true
            ? 'completed'
            : visible && event.data.cueUserReceived === true
              ? 'awaiting_user'
              : 'failed';
        record.revision++;
      } else if (event.type === 'error') {
        sealSegment(record);
        record.state = 'failed';
        record.revision++;
      }
      record.turns.at(-1)!.events.push(event);
      if (JSON.stringify(record).length > 8_000_000) fail('MIRA_TEACHING_TRANSCRIPT_LIMIT');
      await save(record, deps);
      return record;
    },
    deps,
  );
}
export async function failTeachingTurn(id: string, deps: Deps = {}) {
  await mutex(
    id,
    async () => {
      const record = await load(id, deps);
      if (record?.state === 'running') {
        sealSegment(record);
        record.state = 'failed';
        record.revision++;
        await save(record, deps);
      }
    },
    deps,
  );
}
export async function readTeachingConversation(
  input: { conversationId?: string; learningSessionId: string; classroomId: string },
  deps: Deps = {},
) {
  if (!validId(input.learningSessionId) || !validId(input.classroomId))
    fail('MIRA_TEACHING_SCOPE_INVALID', 400);
  if (input.conversationId) {
    const record = await load(input.conversationId, deps);
    if (
      record &&
      (record.learningSessionId !== input.learningSessionId ||
        record.classroomId !== input.classroomId)
    )
      fail('MIRA_TEACHING_SCOPE_MISMATCH', 403);
    return record;
  }
  let ids: string[];
  try {
    ids = await readdir(rootPath(deps));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
  const candidates = await Promise.all(
    ids.filter((id) => /^mtc_[a-f0-9]{64}$/.test(id)).map((id) => load(id, deps)),
  );
  return (
    candidates
      .filter(
        (r): r is TeachingConversation =>
          !!r &&
          r.learningSessionId === input.learningSessionId &&
          r.classroomId === input.classroomId,
      )
      .sort((a, b) => b.updatedAt - a.updatedAt)[0] ?? null
  );
}
export function publicTeachingContext(record: TeachingConversation): StatelessEvent {
  return {
    type: 'mira_teaching_context',
    data: { conversationId: record.id, revision: record.revision },
  };
}
/** Cache only exact server-established text under the trusted fixed voice/model. */
export async function cachedTeachingTts(
  body: any,
  work: () => Promise<Response>,
  deps: Deps = {},
): Promise<Response> {
  const c = validateContext(body.miraTeachingContext);
  if (paidBudgetContext.getStore()?.binding.authorizationId !== c.authorizationId)
    fail('MIRA_TEACHING_TRUST_REQUIRED', 403);
  const record = await readTeachingConversation(c, deps);
  if (!record) fail('MIRA_TEACHING_CONVERSATION_MISSING');
  checkIdentity(record, c);
  const utterance = record.utterances.find((u) => u.text === body.text);
  if (!utterance) fail('MIRA_TEACHING_TTS_TEXT_UNVERIFIED', 403);
  const key = sha([
    record.id,
    body.text,
    body.ttsProviderId,
    body.ttsModelId,
    body.ttsVoice,
    body.ttsSpeed ?? 1,
  ]);
  const path = join(directory(record.id, deps), `tts-${key}.json`);
  const cached = await mutex(
    `tts:${key}`,
    async () => {
      try {
        return JSON.parse(await readFile(path, 'utf8'));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      }
      if (!(await hasRequiredTeachingBudget())) fail('MIRA_TEACHING_ACTIVE_BUDGET_REQUIRED', 503);
      await atomicJson(path, { state: 'running' });
      return null;
    },
    deps,
  );
  const receipt = {
    id: 'mta_' + key,
    utteranceId: utterance.id,
    textSha256: textSha(body.text),
    state: 'ready' as const,
  };
  const registerReceipt = async () =>
    mutex(
      record.id,
      async () => {
        const current = await load(record.id, deps);
        if (!current) fail('MIRA_TEACHING_CONVERSATION_MISSING');
        current.audioReceipts ??= [];
        if (!current.audioReceipts.some((r) => r.id === receipt.id)) {
          current.audioReceipts.push(receipt);
          await save(current, deps);
        }
      },
      deps,
    );
  const publicAudio = {
    conversationId: record.id,
    sceneId: record.sceneId,
    actionId: record.actionId,
    utteranceId: utterance.id,
    audioReceiptId: receipt.id,
  };
  if (cached) {
    if (cached.state !== 'completed') fail('MIRA_TEACHING_TTS_ALREADY_DISPATCHED');
    await registerReceipt();
    return Response.json({ ...cached.data, audioId: body.audioId, miraTeachingAudio: publicAudio });
  }
  try {
    const response = await work();
    if (!response.ok) {
      await atomicJson(path, { state: 'failed' });
      return response;
    }
    const data = await response.clone().json();
    if (typeof data.base64 !== 'string' || !data.base64.length || data.base64.length > 16_000_000)
      fail('MIRA_TEACHING_TTS_RESULT_INVALID', 502);
    await atomicJson(path, { state: 'completed', data });
    await registerReceipt();
    return Response.json({ ...data, miraTeachingAudio: publicAudio });
  } catch (error) {
    await atomicJson(path, { state: 'failed' });
    throw error;
  }
}
