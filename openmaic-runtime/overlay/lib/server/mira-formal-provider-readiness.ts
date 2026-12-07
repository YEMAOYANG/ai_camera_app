import { readCourseStorageFile, assertCourseStorageFileWritable } from './course-storage-registry';
import { adaptDeepSeekRequest } from '@/lib/ai/deepseek-service';
import { getMiraSelectedModelPolicyId, MIRA_PROFESSIONAL_MODEL_POLICY_ID, MIRA_FLASH_CANDIDATE_MODEL_POLICY_ID, MIRA_PRO_CURRENT_FLASH_MODEL_POLICY_ID } from './model-routes';
import { createHash } from 'crypto';
import { promises as fs } from 'fs';
import path from 'path';
import type { NextRequest } from 'next/server';
import {
  authorizeMiraFormalAudioRequest,
  MiraFormalAudioError,
  readMiraFormalTtsAsset,
} from '@/lib/server/mira-formal-audio';
import {
  getServerASRProviders,
  getServerProviders,
  getServerTTSProviders,
  resolveApiKey,
  resolveASRApiKey,
  resolveASRBaseUrl,
  resolveBaseUrl,
  resolveTTSApiKey,
  resolveTTSBaseUrl,
} from '@/lib/server/provider-config';

export const MIRA_FORMAL_PROVIDER_READINESS_VERSION =
  'mira.openmaic.formal-provider-readiness.v2' as const;
export const MIRA_FORMAL_PROVIDER_READINESS_JOB_VERSION =
  'mira.openmaic.formal-provider-readiness-job.v2' as const;
export const MIRA_FORMAL_PROVIDER_TIMEOUT_MS = 120_000;
export const MIRA_FORMAL_PROVIDER_QWEN_URL_RECOVERY_VERSION =
  'mira.openmaic.formal-provider-qwen-url-recovery.v1' as const;

const SUBJECT_TTS = {
  chinese: {
    providerId: 'qwen-tts',
    modelId: 'qwen3-tts-flash',
    voiceId: 'Serena',
    languageCode: 'zh-CN',
    qwenLanguageType: 'Chinese',
    validationText: '你好，这是语音就绪验证。',
  },
  math: {
    providerId: 'qwen-tts',
    modelId: 'qwen3-tts-flash',
    voiceId: 'Ethan',
    languageCode: 'zh-CN',
    qwenLanguageType: 'Chinese',
    validationText: '十可以分成一个十和零个一。',
  },
  english: {
    providerId: 'qwen-tts',
    modelId: 'qwen3-tts-flash',
    voiceId: 'Jennifer',
    languageCode: 'en-US',
    qwenLanguageType: 'English',
    validationText: 'Hello, this is the voice readiness check.',
  },
} as const;

type Subject = keyof typeof SUBJECT_TTS;
type JobState = 'running' | 'auto_validated' | 'failed' | 'ambiguous';
type CallState = 'attempted' | 'passed' | 'failed' | 'ambiguous';

export const MIRA_FORMAL_PROVIDER_READINESS_POLICY = {
  enforced: true,
  schemaVersion: MIRA_FORMAL_PROVIDER_READINESS_VERSION,
  requestIdempotency: 'requestId+canonicalBodySha256',
  providerAttemptRecordedBeforeFetch: true,
  expectedProviderCallCount: 5,
  retryAllowed: false,
  staleRunningOutcome: 'ambiguous',
  providerTimeoutMs: MIRA_FORMAL_PROVIDER_TIMEOUT_MS,
  routeSessionProof: {
    schemaVersion: 'mira.openmaic.conversation-proof.v1',
    providerCall: false,
    publicationAuthority: false,
  },
  providerProof: {
    schemaVersion: MIRA_FORMAL_PROVIDER_READINESS_VERSION,
    providerCall: true,
    publicationAuthority: true,
    rawResponsePersisted: false,
    transcriptPersisted: false,
    audioPersisted: false,
  },
  providers: {
    deepseek: { providerId: 'deepseek', modelId: 'deepseek-v4-pro', callCount: 1 },
    asr: {
      providerId: 'qwen-asr',
      modelId: 'qwen3-asr-flash',
      callCount: 1,
      inputAuthority: 'task14-local-validation-wav',
    },
    tts: {
      chinese: {
        providerId: 'qwen-tts',
        modelId: 'qwen3-tts-flash',
        voiceId: 'Serena',
        languageCode: 'zh-CN',
      },
      math: {
        providerId: 'qwen-tts',
        modelId: 'qwen3-tts-flash',
        voiceId: 'Ethan',
        languageCode: 'zh-CN',
      },
      english: {
        providerId: 'qwen-tts',
        modelId: 'qwen3-tts-flash',
        voiceId: 'Jennifer',
        languageCode: 'en-US',
      },
    },
  },
} as const;

export interface MiraFormalProviderReadinessRequest {
  modelPolicyId?: typeof MIRA_FLASH_CANDIDATE_MODEL_POLICY_ID | typeof MIRA_PRO_CURRENT_FLASH_MODEL_POLICY_ID;
  schemaVersion: typeof MIRA_FORMAL_PROVIDER_READINESS_VERSION;
  requestId: string;
  buildItemId: string;
  releaseId: string;
  gradeCode: string;
  targetFingerprint: string;
  runtimeClassroomId: string;
  runtimeRequestId: string;
  upstreamClassroomId: string;
  classroomContentSha256: string;
  audioJobTerminalReceiptSha256: string;
  validation: {
    subject: Subject;
    sceneOrder: number;
    ttsRequestId: string;
    audioSha256: string;
    machineReceiptSha256: string;
  };
  routeSession: {
    schemaVersion: 'mira.openmaic.conversation-proof.v1';
    conversationProbeId: string;
    receiptSha256: string;
    providerCall: false;
  };
}

export interface MiraFormalProviderCallReceipt {
  callOrdinal: number;
  kind: 'deepseek_text' | 'qwen_asr' | 'qwen_tts';
  subject?: Subject;
  providerId: 'deepseek' | 'qwen-asr' | 'qwen-tts';
  modelId: 'deepseek-v4-pro' | 'deepseek-flash' | 'qwen3-asr-flash' | 'qwen3-tts-flash';
  voiceId?: 'Serena' | 'Ethan' | 'Jennifer';
  languageCode?: 'zh-CN' | 'en-US';
  fallbackUsed: false;
  providerCall: true;
  requestSha256: string;
  state: CallState;
  attemptedAt: string;
  completedAt?: string;
  responseSha256?: string;
  safeErrorCode?: string;
}

export interface MiraFormalProviderProof {
  schemaVersion: typeof MIRA_FORMAL_PROVIDER_READINESS_VERSION;
  providerCall: boolean;
  expectedCallCount: 5;
  attemptedCallCount: number;
  passedCallCount: number;
  calls: MiraFormalProviderCallReceipt[];
  receiptSha256: string;
}

export interface MiraFormalProviderReadinessJob {
  modelPolicyId?: typeof MIRA_FLASH_CANDIDATE_MODEL_POLICY_ID | typeof MIRA_PRO_CURRENT_FLASH_MODEL_POLICY_ID;
  schemaVersion: typeof MIRA_FORMAL_PROVIDER_READINESS_JOB_VERSION;
  requestId: string;
  requestSha256: string;
  buildItemId: string;
  releaseId: string;
  gradeCode: string;
  targetFingerprint: string;
  runtimeClassroomId: string;
  runtimeRequestId: string;
  upstreamClassroomId: string;
  classroomContentSha256: string;
  audioJobTerminalReceiptSha256: string;
  validation: {
    subject: Subject;
    sceneOrder: number;
    ttsRequestId: string;
    audioSha256: string;
    machineReceiptSha256: string;
  };
  routeSessionProof: {
    schemaVersion: 'mira.openmaic.conversation-proof.v1';
    conversationProbeId: string;
    receiptSha256: string;
    providerCall: false;
  };
  state: JobState;
  providerAttemptedCount: number;
  providerPassedCount: number;
  calls: MiraFormalProviderCallReceipt[];
  providerProof?: MiraFormalProviderProof;
  safeErrorCode?: string;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
}

export type MiraFormalProviderReadinessErrorCode =
  | 'invalid_request'
  | 'request_conflict'
  | 'not_found'
  | 'unauthorized'
  | 'provider_unavailable'
  | 'asset_unavailable';

export class MiraFormalProviderReadinessError extends Error {
  constructor(
    public readonly code: MiraFormalProviderReadinessErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'MiraFormalProviderReadinessError';
  }
}

interface RuntimeDependencies {
  fetchImpl?: typeof fetch;
  now?: () => Date;
}

class OperationalFailure extends Error {
  constructor(
    public readonly outcome: 'failed' | 'ambiguous',
    public readonly safeCode: string,
  ) {
    super(safeCode);
  }
}

const IDENTIFIER = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,254}$/;
const GRADE_CODE = /^[a-z][a-z0-9_]{0,63}$/;
const SHA256 = /^[a-f0-9]{64}$/;
const REQUEST_KEYS = [
  'audioJobTerminalReceiptSha256',
  'buildItemId',
  'classroomContentSha256',
  'gradeCode',
  'releaseId',
  'requestId',
  'routeSession',
  'runtimeClassroomId',
  'runtimeRequestId',
  'schemaVersion',
  'targetFingerprint',
  'upstreamClassroomId',
  'validation',
] as const;
const VALIDATION_KEYS = [
  'audioSha256',
  'machineReceiptSha256',
  'sceneOrder',
  'subject',
  'ttsRequestId',
] as const;
const ROUTE_KEYS = [
  'conversationProbeId',
  'providerCall',
  'receiptSha256',
  'schemaVersion',
] as const;
const FORBIDDEN_KEYS = new Set([
  'provider',
  'model',
  'voice',
  'apikey',
  'key',
  'baseurl',
  'fallback',
  'audiourl',
  'base64',
  'providerproof',
]);
const MAX_PROVIDER_JSON_BYTES = 1024 * 1024;
const STALE_RUNNING_MS = 5 * 60 * 1000;

function sha256(value: string | Uint8Array): string {
  return createHash('sha256').update(value).digest('hex');
}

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

function digest(value: unknown): string {
  return sha256(JSON.stringify(canonical(value)));
}

function assertNoForbiddenKeys(value: unknown): void {
  if (!value || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    for (const item of value) assertNoForbiddenKeys(item);
    return;
  }
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    if (FORBIDDEN_KEYS.has(key.toLowerCase())) {
      throw new MiraFormalProviderReadinessError('invalid_request', 'Invalid readiness request');
    }
    assertNoForbiddenKeys(item);
  }
}

function exactObject(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new MiraFormalProviderReadinessError('invalid_request', 'Invalid readiness request');
  }
  if (Object.keys(value).sort().join(',') !== [...keys].sort().join(',')) {
    throw new MiraFormalProviderReadinessError('invalid_request', 'Invalid readiness request');
  }
  return value as Record<string, unknown>;
}

export function assertMiraFormalProviderReadinessRequest(
  value: unknown,
): MiraFormalProviderReadinessRequest {
  assertNoForbiddenKeys(value);
  const withPolicy = value && typeof value === 'object' && Object.hasOwn(value, 'modelPolicyId');
  const input = exactObject(value, withPolicy ? [...REQUEST_KEYS, 'modelPolicyId'] : REQUEST_KEYS);
  if (withPolicy && input.modelPolicyId !== MIRA_FLASH_CANDIDATE_MODEL_POLICY_ID && input.modelPolicyId !== MIRA_PRO_CURRENT_FLASH_MODEL_POLICY_ID)
    throw new MiraFormalProviderReadinessError('invalid_request', 'Invalid readiness model policy');
  const validation = exactObject(input.validation, VALIDATION_KEYS);
  const routeSession = exactObject(input.routeSession, ROUTE_KEYS);
  if (
    input.schemaVersion !== MIRA_FORMAL_PROVIDER_READINESS_VERSION ||
    !IDENTIFIER.test(String(input.requestId || '')) ||
    !IDENTIFIER.test(String(input.buildItemId || '')) ||
    !IDENTIFIER.test(String(input.releaseId || '')) ||
    !GRADE_CODE.test(String(input.gradeCode || '')) ||
    !SHA256.test(String(input.targetFingerprint || '')) ||
    !IDENTIFIER.test(String(input.runtimeClassroomId || '')) ||
    !IDENTIFIER.test(String(input.runtimeRequestId || '')) ||
    !IDENTIFIER.test(String(input.upstreamClassroomId || '')) ||
    !SHA256.test(String(input.classroomContentSha256 || '')) ||
    !SHA256.test(String(input.audioJobTerminalReceiptSha256 || '')) ||
    typeof validation.subject !== 'string' ||
    !(validation.subject in SUBJECT_TTS) ||
    !Number.isInteger(validation.sceneOrder) ||
    Number(validation.sceneOrder) < 0 ||
    Number(validation.sceneOrder) > 239 ||
    !IDENTIFIER.test(String(validation.ttsRequestId || '')) ||
    !SHA256.test(String(validation.audioSha256 || '')) ||
    !SHA256.test(String(validation.machineReceiptSha256 || '')) ||
    routeSession.schemaVersion !== 'mira.openmaic.conversation-proof.v1' ||
    !IDENTIFIER.test(String(routeSession.conversationProbeId || '')) ||
    !SHA256.test(String(routeSession.receiptSha256 || '')) ||
    routeSession.providerCall !== false
  ) {
    throw new MiraFormalProviderReadinessError('invalid_request', 'Invalid readiness request');
  }
  return input as unknown as MiraFormalProviderReadinessRequest;
}

function dataRoot(): string {
  return (
    process.env.MIRA_FORMAL_PROVIDER_READINESS_DATA_DIR ||
    path.join(process.cwd(), 'data', 'formal-provider-readiness')
  );
}

function jobPath(requestId: string): string {
  return path.join(dataRoot(), 'jobs', `${sha256(requestId)}.json`);
}

function recoveryAuditPath(requestId: string): string {
  return path.join(dataRoot(), 'recovery-audit', `${sha256(requestId)}.json`);
}

async function writeExclusiveAtomic(filePath: string, value: unknown): Promise<boolean> {
  await assertCourseStorageFileWritable(filePath);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const temp = `${filePath}.${process.pid}.${Date.now()}.${Math.random().toString(16).slice(2)}.tmp`;
  const handle = await fs.open(temp, 'wx', 0o600);
  try {
    await handle.writeFile(JSON.stringify(value, null, 2), 'utf8');
    await handle.sync();
  } finally {
    await handle.close();
  }
  try {
    await fs.link(temp, filePath);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') return false;
    throw error;
  } finally {
    await fs.unlink(temp).catch(() => undefined);
  }
}

async function writeAtomic(filePath: string, value: unknown): Promise<void> {
  await assertCourseStorageFileWritable(filePath);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const temp = `${filePath}.${process.pid}.${Date.now()}.${Math.random().toString(16).slice(2)}.tmp`;
  const handle = await fs.open(temp, 'wx', 0o600);
  try {
    await handle.writeFile(JSON.stringify(value, null, 2), 'utf8');
    await handle.sync();
  } finally {
    await handle.close();
  }
  await fs.rename(temp, filePath);
}

function proofFor(record: MiraFormalProviderReadinessJob): MiraFormalProviderProof {
  const safe = {
    schemaVersion: MIRA_FORMAL_PROVIDER_READINESS_VERSION,
    providerCall: record.calls.length > 0,
    expectedCallCount: 5 as const,
    attemptedCallCount: record.providerAttemptedCount,
    passedCallCount: record.providerPassedCount,
    calls: record.calls,
  };
  return { ...safe, receiptSha256: digest(safe) };
}

async function observeStale(
  record: MiraFormalProviderReadinessJob,
  now: Date,
): Promise<MiraFormalProviderReadinessJob> {
  if (
    record.state !== 'running' ||
    now.getTime() - new Date(record.updatedAt).getTime() <= STALE_RUNNING_MS
  ) {
    return record;
  }
  const timestamp = now.toISOString();
  const stale: MiraFormalProviderReadinessJob = {
    ...record,
    state: 'ambiguous',
    safeErrorCode: 'stale_provider_outcome_unknown',
    providerProof: proofFor(record),
    updatedAt: timestamp,
    completedAt: timestamp,
  };
  await writeAtomic(jobPath(record.requestId), stale);
  return stale;
}

export async function readMiraFormalProviderReadinessJob(
  requestId: string,
  now = new Date(),
): Promise<MiraFormalProviderReadinessJob | null> {
  if (!IDENTIFIER.test(requestId)) {
    throw new MiraFormalProviderReadinessError('invalid_request', 'Invalid readiness request id');
  }
  try {
    const record = JSON.parse(
      await readCourseStorageFile(jobPath(requestId), 'utf8'),
    ) as MiraFormalProviderReadinessJob;
    return observeStale(record, now);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

function identityFrom(input: MiraFormalProviderReadinessRequest) {
  return {
    ...(input.modelPolicyId ? { modelPolicyId: input.modelPolicyId } : {}),
    buildItemId: input.buildItemId,
    releaseId: input.releaseId,
    gradeCode: input.gradeCode,
    targetFingerprint: input.targetFingerprint,
    runtimeClassroomId: input.runtimeClassroomId,
    runtimeRequestId: input.runtimeRequestId,
    upstreamClassroomId: input.upstreamClassroomId,
    classroomContentSha256: input.classroomContentSha256,
    audioJobTerminalReceiptSha256: input.audioJobTerminalReceiptSha256,
    validation: { ...input.validation },
    routeSessionProof: { ...input.routeSession },
  };
}

async function claim(
  input: MiraFormalProviderReadinessRequest,
  now: Date,
): Promise<{ record: MiraFormalProviderReadinessJob; created: boolean }> {
  const requestSha256 = digest(input);
  const existing = await readMiraFormalProviderReadinessJob(input.requestId, now);
  if (existing) {
    if (existing.requestSha256 !== requestSha256) {
      throw new MiraFormalProviderReadinessError('request_conflict', 'Readiness request conflict');
    }
    return { record: existing, created: false };
  }
  const timestamp = now.toISOString();
  const record: MiraFormalProviderReadinessJob = {
    schemaVersion: MIRA_FORMAL_PROVIDER_READINESS_JOB_VERSION,
    requestId: input.requestId,
    requestSha256,
    ...identityFrom(input),
    state: 'running',
    providerAttemptedCount: 0,
    providerPassedCount: 0,
    calls: [],
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  if (await writeExclusiveAtomic(jobPath(input.requestId), record)) {
    return { record, created: true };
  }
  const winner = await readMiraFormalProviderReadinessJob(input.requestId, now);
  if (!winner || winner.requestSha256 !== requestSha256) {
    throw new MiraFormalProviderReadinessError('request_conflict', 'Readiness request conflict');
  }
  return { record: winner, created: false };
}

function qwenEndpoint(baseUrl: string | undefined): string {
  const parsed = safeHttpsBase(baseUrl || 'https://dashscope.aliyuncs.com/api/v1');
  return `${parsed}/services/aigc/multimodal-generation/generation`;
}

function deepseekEndpoint(baseUrl: string | undefined): string {
  return `${safeHttpsBase(baseUrl || 'https://api.deepseek.com/v1')}/chat/completions`;
}

function safeHttpsBase(value: string): string {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new MiraFormalProviderReadinessError(
      'provider_unavailable',
      'Formal readiness provider is unavailable',
    );
  }
  if (
    parsed.protocol !== 'https:' ||
    parsed.username ||
    parsed.password ||
    parsed.search ||
    parsed.hash ||
    (parsed.port && parsed.port !== '443')
  ) {
    throw new MiraFormalProviderReadinessError(
      'provider_unavailable',
      'Formal readiness provider is unavailable',
    );
  }
  return parsed.toString().replace(/\/$/u, '');
}

export function assertMiraFormalProviderReadinessProviderReady(): void {
  const deepseek = getServerProviders().deepseek;
  const tts = getServerTTSProviders()['qwen-tts'];
  const asr = getServerASRProviders()['qwen-asr'];
  if (
    !deepseek ||
    (deepseek.models !== undefined &&
      (getMiraSelectedModelPolicyId() === MIRA_FLASH_CANDIDATE_MODEL_POLICY_ID
        ? !deepseek.models.includes('deepseek-flash')
        : (!deepseek.models.includes('deepseek-v4-pro') || !deepseek.models.includes(getMiraSelectedModelPolicyId() === MIRA_PRO_CURRENT_FLASH_MODEL_POLICY_ID ? 'deepseek-flash' : 'deepseek-v4-flash')))) ||
    !resolveApiKey('deepseek') ||
    !tts ||
    tts.disabled === true ||
    !resolveTTSApiKey('qwen-tts') ||
    !asr ||
    !resolveASRApiKey('qwen-asr')
  ) {
    throw new MiraFormalProviderReadinessError(
      'provider_unavailable',
      'Formal readiness providers are unavailable',
    );
  }
  deepseekEndpoint(resolveBaseUrl('deepseek'));
  qwenEndpoint(resolveTTSBaseUrl('qwen-tts'));
  qwenEndpoint(resolveASRBaseUrl('qwen-asr'));
}

function callSpecs(subject: Subject, policyId: string = MIRA_PROFESSIONAL_MODEL_POLICY_ID) {
  return [
    {
      callOrdinal: 1,
      kind: 'deepseek_text' as const,
      providerId: 'deepseek' as const,
      modelId: policyId === MIRA_FLASH_CANDIDATE_MODEL_POLICY_ID ? 'deepseek-flash' as const : 'deepseek-v4-pro' as const,
    },
    {
      callOrdinal: 2,
      kind: 'qwen_asr' as const,
      subject,
      providerId: 'qwen-asr' as const,
      modelId: 'qwen3-asr-flash' as const,
      languageCode: SUBJECT_TTS[subject].languageCode,
    },
    ...(['chinese', 'math', 'english'] as const).map((ttsSubject, index) => ({
      callOrdinal: index + 3,
      kind: 'qwen_tts' as const,
      subject: ttsSubject,
      providerId: 'qwen-tts' as const,
      modelId: 'qwen3-tts-flash' as const,
      voiceId: SUBJECT_TTS[ttsSubject].voiceId,
      languageCode: SUBJECT_TTS[ttsSubject].languageCode,
    })),
  ];
}

type CallSpec = ReturnType<typeof callSpecs>[number];

function requestForCall(
  spec: CallSpec,
  input: MiraFormalProviderReadinessRequest,
  audio: Uint8Array,
): { endpoint: string; apiKey: string; body: Record<string, unknown> } {
  if (spec.kind === 'deepseek_text') {
    return {
      endpoint: deepseekEndpoint(resolveBaseUrl('deepseek')),
      apiKey: resolveApiKey('deepseek'),
      body: adaptDeepSeekRequest(deepseekEndpoint(resolveBaseUrl('deepseek')), {
        model: spec.modelId,
        messages: [
          {
            role: 'user',
            content: `Mira formal readiness ${digest(input)}. Reply READY.`,
          },
        ],
        temperature: 0.6,
        max_tokens: 16,
        thinking: { type: 'disabled' },
      }),
    };
  }
  if (spec.kind === 'qwen_asr') {
    return {
      endpoint: qwenEndpoint(resolveASRBaseUrl('qwen-asr')),
      apiKey: resolveASRApiKey('qwen-asr'),
      body: {
        model: 'qwen3-asr-flash',
        input: {
          messages: [
            {
              role: 'user',
              content: [
                { audio: `data:audio/wav;base64,${Buffer.from(audio).toString('base64')}` },
              ],
            },
          ],
        },
        parameters: {
          asr_options: { language: spec.languageCode === 'en-US' ? 'en' : 'zh' },
        },
      },
    };
  }
  const ttsPolicy = SUBJECT_TTS[spec.subject];
  return {
    endpoint: qwenEndpoint(resolveTTSBaseUrl('qwen-tts')),
    apiKey: resolveTTSApiKey('qwen-tts'),
    body: {
      model: 'qwen3-tts-flash',
      input: {
        text: ttsPolicy.validationText,
        voice: ttsPolicy.voiceId,
        language_type: ttsPolicy.qwenLanguageType,
      },
      parameters: { rate: 0 },
    },
  };
}

async function fetchJson(
  fetchImpl: typeof fetch,
  endpoint: string,
  apiKey: string,
  body: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  let response: Response;
  try {
    response = await fetchImpl(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json; charset=utf-8',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(MIRA_FORMAL_PROVIDER_TIMEOUT_MS),
    });
  } catch {
    throw new OperationalFailure('ambiguous', 'provider_outcome_unknown');
  }
  if (!response.ok) throw new OperationalFailure('failed', 'provider_rejected');
  const mime = response.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase();
  if (mime !== 'application/json') {
    throw new OperationalFailure('failed', 'provider_content_type_invalid');
  }
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await response.arrayBuffer());
  } catch {
    throw new OperationalFailure('ambiguous', 'provider_response_lost');
  }
  if (bytes.byteLength > MAX_PROVIDER_JSON_BYTES) {
    throw new OperationalFailure('failed', 'provider_response_too_large');
  }
  try {
    const parsed = JSON.parse(Buffer.from(bytes).toString('utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('invalid');
    return parsed as Record<string, unknown>;
  } catch {
    throw new OperationalFailure('failed', 'provider_response_invalid');
  }
}

function providerResultSha256(spec: CallSpec, payload: Record<string, unknown>): string {
  if (spec.kind === 'deepseek_text') {
    const choices = payload.choices;
    const first = Array.isArray(choices) ? choices[0] : undefined;
    const message =
      first && typeof first === 'object' ? (first as Record<string, unknown>).message : undefined;
    const content =
      message && typeof message === 'object'
        ? (message as Record<string, unknown>).content
        : undefined;
    if (typeof content !== 'string' || !content.trim() || content.length > 64_000) {
      throw new OperationalFailure('failed', 'provider_response_invalid');
    }
    return sha256(content);
  }
  if (spec.kind === 'qwen_asr') {
    const output = payload.output as Record<string, unknown> | undefined;
    const choices = output?.choices;
    const first = Array.isArray(choices) ? choices[0] : undefined;
    const message =
      first && typeof first === 'object' ? (first as Record<string, unknown>).message : undefined;
    const content =
      message && typeof message === 'object'
        ? (message as Record<string, unknown>).content
        : undefined;
    const item = Array.isArray(content) ? content[0] : undefined;
    const transcript =
      item && typeof item === 'object' ? (item as Record<string, unknown>).text : undefined;
    if (typeof transcript !== 'string' || !transcript.trim() || transcript.length > 64_000) {
      throw new OperationalFailure('failed', 'provider_response_invalid');
    }
    return sha256(transcript);
  }
  const output = payload.output as Record<string, unknown> | undefined;
  const audio = output?.audio as Record<string, unknown> | undefined;
  if (!audio || typeof audio.url !== 'string') {
    throw new OperationalFailure('failed', 'provider_response_invalid');
  }
  return sha256(normalizeQwenAudioUrl(audio.url));
}

function normalizeQwenAudioUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new OperationalFailure('failed', 'provider_response_invalid');
  }
  const hostname = url.hostname.toLowerCase().replace(/\.$/u, '');
  const allowedHostname =
    hostname === 'dashscope.aliyuncs.com' ||
    /^[a-z0-9-]+\.oss(?:-[a-z0-9-]+)?\.aliyuncs\.com$/u.test(hostname);
  if (
    url.protocol === 'http:' &&
    allowedHostname &&
    !url.username &&
    !url.password &&
    !url.hash &&
    !url.port
  ) {
    url.protocol = 'https:';
  }
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.hash ||
    (url.port && url.port !== '443') ||
    !allowedHostname
  ) {
    throw new OperationalFailure('failed', 'provider_response_invalid');
  }
  return url.toString();
}

async function recordAttempt(
  record: MiraFormalProviderReadinessJob,
  spec: CallSpec,
  requestSha256: string,
  now: Date,
): Promise<MiraFormalProviderReadinessJob> {
  const attemptedAt = now.toISOString();
  const call: MiraFormalProviderCallReceipt = {
    callOrdinal: spec.callOrdinal,
    kind: spec.kind,
    ...(spec.subject ? { subject: spec.subject } : {}),
    providerId: spec.providerId,
    modelId: spec.modelId,
    ...('voiceId' in spec && spec.voiceId ? { voiceId: spec.voiceId } : {}),
    ...(spec.languageCode ? { languageCode: spec.languageCode } : {}),
    fallbackUsed: false,
    providerCall: true,
    requestSha256,
    state: 'attempted',
    attemptedAt,
  };
  const updated: MiraFormalProviderReadinessJob = {
    ...record,
    calls: [...record.calls, call],
    providerAttemptedCount: record.providerAttemptedCount + 1,
    updatedAt: attemptedAt,
  };
  await writeAtomic(jobPath(record.requestId), updated);
  return updated;
}

async function completeCall(
  record: MiraFormalProviderReadinessJob,
  state: 'passed' | 'failed' | 'ambiguous',
  responseSha256: string,
  now: Date,
  safeErrorCode?: string,
): Promise<MiraFormalProviderReadinessJob> {
  const completedAt = now.toISOString();
  const calls = [...record.calls];
  calls[calls.length - 1] = {
    ...calls[calls.length - 1],
    state,
    responseSha256,
    completedAt,
    ...(safeErrorCode ? { safeErrorCode } : {}),
  };
  const updated: MiraFormalProviderReadinessJob = {
    ...record,
    calls,
    providerPassedCount: record.providerPassedCount + (state === 'passed' ? 1 : 0),
    updatedAt: completedAt,
  };
  await writeAtomic(jobPath(record.requestId), updated);
  return updated;
}

async function terminalizeFailure(
  record: MiraFormalProviderReadinessJob,
  failure: OperationalFailure,
  now: Date,
): Promise<MiraFormalProviderReadinessJob> {
  const responseSha256 = digest({ outcome: failure.outcome, safeCode: failure.safeCode });
  const withCall = await completeCall(
    record,
    failure.outcome,
    responseSha256,
    now,
    failure.safeCode,
  );
  const completedAt = now.toISOString();
  const proof = proofFor(withCall);
  const terminal: MiraFormalProviderReadinessJob = {
    ...withCall,
    state: failure.outcome,
    providerProof: proof,
    safeErrorCode: failure.safeCode,
    updatedAt: completedAt,
    completedAt,
  };
  await writeAtomic(jobPath(record.requestId), terminal);
  return terminal;
}

export async function executeMiraFormalProviderReadiness(
  value: unknown,
  dependencies: RuntimeDependencies = {},
): Promise<{ record: MiraFormalProviderReadinessJob; created: boolean }> {
  const input = assertMiraFormalProviderReadinessRequest(value);
  assertMiraFormalProviderReadinessProviderReady();
  if ((input.modelPolicyId ?? MIRA_PROFESSIONAL_MODEL_POLICY_ID)
    !== (getMiraSelectedModelPolicyId() ?? MIRA_PROFESSIONAL_MODEL_POLICY_ID))
    throw new MiraFormalProviderReadinessError('invalid_request', 'Readiness model policy does not match the isolated server');
  let asset;
  try {
    asset = await readMiraFormalTtsAsset(input.validation.ttsRequestId);
  } catch (error) {
    if (error instanceof MiraFormalAudioError) {
      throw new MiraFormalProviderReadinessError(
        'asset_unavailable',
        'Formal validation WAV is unavailable',
      );
    }
    throw error;
  }
  if (
    asset.record.state !== 'succeeded' ||
    asset.record.classroomId !== input.upstreamClassroomId ||
    asset.record.classroomContentSha256 !== input.classroomContentSha256 ||
    asset.record.subject !== input.validation.subject ||
    asset.record.sceneOrder !== input.validation.sceneOrder ||
    asset.record.audioSha256 !== input.validation.audioSha256 ||
    sha256(asset.bytes) !== input.validation.audioSha256
  ) {
    throw new MiraFormalProviderReadinessError(
      'asset_unavailable',
      'Formal validation WAV binding is invalid',
    );
  }

  const now = dependencies.now?.() || new Date();
  const claimed = await claim(input, now);
  if (!claimed.created) return claimed;
  let record = claimed.record;
  const fetchImpl = dependencies.fetchImpl || fetch;
  for (const spec of callSpecs(input.validation.subject, input.modelPolicyId)) {
    const providerRequest = requestForCall(spec, input, asset.bytes);
    record = await recordAttempt(
      record,
      spec,
      digest(providerRequest.body),
      dependencies.now?.() || new Date(),
    );
    let responseSha256: string;
    try {
      const response = await fetchJson(
        fetchImpl,
        providerRequest.endpoint,
        providerRequest.apiKey,
        providerRequest.body,
      );
      responseSha256 = providerResultSha256(spec, response);
    } catch (error) {
      const failure =
        error instanceof OperationalFailure
          ? error
          : new OperationalFailure('failed', 'provider_readiness_internal_failure');
      return {
        record: await terminalizeFailure(record, failure, dependencies.now?.() || new Date()),
        created: true,
      };
    }
    try {
      record = await completeCall(
        record,
        'passed',
        responseSha256,
        dependencies.now?.() || new Date(),
      );
    } catch {
      // The Provider has already returned successfully. A local completion
      // write failure makes the durable outcome unknown and can never be
      // represented as a safe failure or redispatched automatically.
      const failure = new OperationalFailure('ambiguous', 'provider_completion_persist_unknown');
      return {
        record: await terminalizeFailure(record, failure, dependencies.now?.() || new Date()),
        created: true,
      };
    }
  }
  const completedAt = (dependencies.now?.() || new Date()).toISOString();
  const proof = proofFor(record);
  const completed: MiraFormalProviderReadinessJob = {
    ...record,
    state: 'auto_validated',
    providerProof: proof,
    updatedAt: completedAt,
    completedAt,
  };
  await writeAtomic(jobPath(input.requestId), completed);
  return { record: completed, created: true };
}

function callIdentityMatches(call: MiraFormalProviderCallReceipt, spec: CallSpec): boolean {
  return (
    call.callOrdinal === spec.callOrdinal &&
    call.kind === spec.kind &&
    call.subject === ('subject' in spec ? spec.subject : undefined) &&
    call.providerId === spec.providerId &&
    call.modelId === spec.modelId &&
    call.voiceId === ('voiceId' in spec ? spec.voiceId : undefined) &&
    call.languageCode === ('languageCode' in spec ? spec.languageCode : undefined) &&
    call.fallbackUsed === false &&
    call.providerCall === true &&
    SHA256.test(call.requestSha256) &&
    SHA256.test(String(call.responseSha256 || ''))
  );
}

function requestFromJob(
  record: MiraFormalProviderReadinessJob,
): MiraFormalProviderReadinessRequest {
  return assertMiraFormalProviderReadinessRequest({
    schemaVersion: MIRA_FORMAL_PROVIDER_READINESS_VERSION,
    requestId: record.requestId,
    ...(record.modelPolicyId ? { modelPolicyId: record.modelPolicyId } : {}),
    buildItemId: record.buildItemId,
    releaseId: record.releaseId,
    gradeCode: record.gradeCode,
    targetFingerprint: record.targetFingerprint,
    runtimeClassroomId: record.runtimeClassroomId,
    runtimeRequestId: record.runtimeRequestId,
    upstreamClassroomId: record.upstreamClassroomId,
    classroomContentSha256: record.classroomContentSha256,
    audioJobTerminalReceiptSha256: record.audioJobTerminalReceiptSha256,
    validation: { ...record.validation },
    routeSession: { ...record.routeSessionProof },
  });
}

export async function recoverMiraFormalProviderReadinessQwenUrl(
  requestId: string,
  sourceProviderReceiptSha256: string,
  dependencies: RuntimeDependencies = {},
): Promise<{ record: MiraFormalProviderReadinessJob; recovered: true }> {
  if (!IDENTIFIER.test(requestId) || !SHA256.test(sourceProviderReceiptSha256)) {
    throw new MiraFormalProviderReadinessError('invalid_request', 'Invalid recovery request');
  }
  assertMiraFormalProviderReadinessProviderReady();
  const now = dependencies.now?.() || new Date();
  const source = await readMiraFormalProviderReadinessJob(requestId, now);
  if (!source) {
    throw new MiraFormalProviderReadinessError('not_found', 'Readiness request not found');
  }
  const specs = callSpecs(source.validation.subject, source.modelPolicyId);
  const sourceProof = source.providerProof;
  if (
    source.state !== 'failed' ||
    source.safeErrorCode !== 'provider_response_invalid' ||
    source.providerAttemptedCount !== 3 ||
    source.providerPassedCount !== 2 ||
    source.calls.length !== 3 ||
    !sourceProof ||
    sourceProof.receiptSha256 !== sourceProviderReceiptSha256 ||
    proofFor(source).receiptSha256 !== sourceProviderReceiptSha256 ||
    !callIdentityMatches(source.calls[0], specs[0]) ||
    source.calls[0].state !== 'passed' ||
    !callIdentityMatches(source.calls[1], specs[1]) ||
    source.calls[1].state !== 'passed' ||
    !callIdentityMatches(source.calls[2], specs[2]) ||
    source.calls[2].state !== 'failed' ||
    source.calls[2].safeErrorCode !== 'provider_response_invalid'
  ) {
    throw new MiraFormalProviderReadinessError(
      'request_conflict',
      'Readiness recovery source is not exact',
    );
  }

  const input = requestFromJob(source);
  if ((input.modelPolicyId ?? MIRA_PROFESSIONAL_MODEL_POLICY_ID)
    !== (getMiraSelectedModelPolicyId() ?? MIRA_PROFESSIONAL_MODEL_POLICY_ID))
    throw new MiraFormalProviderReadinessError('request_conflict', 'Recovery model policy does not match the isolated server');
  if (digest(input) !== source.requestSha256) {
    throw new MiraFormalProviderReadinessError(
      'request_conflict',
      'Readiness recovery identity drifted',
    );
  }
  const asset = await readMiraFormalTtsAsset(input.validation.ttsRequestId);
  if (
    asset.record.state !== 'succeeded' ||
    asset.record.classroomId !== input.upstreamClassroomId ||
    asset.record.classroomContentSha256 !== input.classroomContentSha256 ||
    asset.record.subject !== input.validation.subject ||
    asset.record.sceneOrder !== input.validation.sceneOrder ||
    asset.record.audioSha256 !== input.validation.audioSha256 ||
    sha256(asset.bytes) !== input.validation.audioSha256
  ) {
    throw new MiraFormalProviderReadinessError(
      'asset_unavailable',
      'Formal validation WAV binding is invalid',
    );
  }

  const timestamp = now.toISOString();
  const recoveryAudit = {
    schemaVersion: MIRA_FORMAL_PROVIDER_QWEN_URL_RECOVERY_VERSION,
    requestId,
    state: 'claimed',
    sourceProviderReceiptSha256,
    resumedFromCallOrdinal: 3,
    sourceRecord: source,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  if (!(await writeExclusiveAtomic(recoveryAuditPath(requestId), recoveryAudit))) {
    throw new MiraFormalProviderReadinessError(
      'request_conflict',
      'Readiness recovery was already claimed',
    );
  }

  let record: MiraFormalProviderReadinessJob = {
    ...source,
    state: 'running',
    providerAttemptedCount: 2,
    providerPassedCount: 2,
    calls: source.calls.slice(0, 2),
    providerProof: undefined,
    safeErrorCode: undefined,
    completedAt: undefined,
    updatedAt: timestamp,
  };
  await writeAtomic(jobPath(requestId), record);
  const fetchImpl = dependencies.fetchImpl || fetch;
  for (const spec of specs.slice(2)) {
    const providerRequest = requestForCall(spec, input, asset.bytes);
    record = await recordAttempt(
      record,
      spec,
      digest(providerRequest.body),
      dependencies.now?.() || new Date(),
    );
    let responseSha256: string;
    try {
      const response = await fetchJson(
        fetchImpl,
        providerRequest.endpoint,
        providerRequest.apiKey,
        providerRequest.body,
      );
      responseSha256 = providerResultSha256(spec, response);
    } catch (error) {
      const failure =
        error instanceof OperationalFailure
          ? error
          : new OperationalFailure('failed', 'provider_readiness_internal_failure');
      const terminal = await terminalizeFailure(
        record,
        failure,
        dependencies.now?.() || new Date(),
      );
      await writeAtomic(recoveryAuditPath(requestId), {
        ...recoveryAudit,
        state: terminal.state,
        resultProviderReceiptSha256: terminal.providerProof?.receiptSha256,
        updatedAt: terminal.updatedAt,
        completedAt: terminal.completedAt,
      });
      return { record: terminal, recovered: true };
    }
    record = await completeCall(
      record,
      'passed',
      responseSha256,
      dependencies.now?.() || new Date(),
    );
  }
  const completedAt = (dependencies.now?.() || new Date()).toISOString();
  const providerProof = proofFor(record);
  const completed: MiraFormalProviderReadinessJob = {
    ...record,
    state: 'auto_validated',
    providerProof,
    updatedAt: completedAt,
    completedAt,
  };
  await writeAtomic(jobPath(requestId), completed);
  await writeAtomic(recoveryAuditPath(requestId), {
    ...recoveryAudit,
    state: 'auto_validated',
    resultProviderReceiptSha256: providerProof.receiptSha256,
    updatedAt: completedAt,
    completedAt,
  });
  return { record: completed, recovered: true };
}

export function getMiraFormalProviderReadinessPolicy() {
  if (getMiraSelectedModelPolicyId() === MIRA_FLASH_CANDIDATE_MODEL_POLICY_ID) {
    return { ...MIRA_FORMAL_PROVIDER_READINESS_POLICY, modelPolicyId: MIRA_FLASH_CANDIDATE_MODEL_POLICY_ID,
      providers: { ...MIRA_FORMAL_PROVIDER_READINESS_POLICY.providers,
        deepseek: { providerId: 'deepseek' as const, modelId: 'deepseek-flash' as const, callCount: 1 } } };
  }
  if (getMiraSelectedModelPolicyId() === MIRA_PRO_CURRENT_FLASH_MODEL_POLICY_ID)
    return { ...MIRA_FORMAL_PROVIDER_READINESS_POLICY, modelPolicyId: MIRA_PRO_CURRENT_FLASH_MODEL_POLICY_ID };
  return MIRA_FORMAL_PROVIDER_READINESS_POLICY;
}

export function authorizeMiraFormalProviderReadinessRequest(req: NextRequest): void {
  try {
    authorizeMiraFormalAudioRequest(req);
  } catch (error) {
    if (error instanceof MiraFormalAudioError) {
      throw new MiraFormalProviderReadinessError(
        'unauthorized',
        'Invalid formal readiness credentials',
      );
    }
    throw error;
  }
}
