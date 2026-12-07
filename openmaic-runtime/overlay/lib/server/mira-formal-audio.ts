import { readCourseStorageFile, assertCourseStorageFileWritable, readCourseStorageJson,
  writeCourseStorageJsonIfRegistered, inheritCourseStorageVersion } from './course-storage-registry';
import { pcmWavDurationMs } from '@/lib/mira-paid-budget-bridge';
import { budgetedOperation, paidBudgetContext } from './mira-paid-budget';
import { createHash } from 'crypto';
import { lookup } from 'dns/promises';
import { promises as fs } from 'fs';
import { isIP } from 'net';
import path from 'path';
import type { NextRequest } from 'next/server';
import { MIRA_FORMAL_MATH_TTS_PRONUNCIATION_POLICY, prepareMiraMathTtsPronunciation }
  from './mira-formal-math-pronunciation';
import { MIRA_FORMAL_ENGLISH_TTS_PRONUNCIATION_POLICY, prepareMiraEnglishTtsPronunciation }
  from './mira-formal-english-pronunciation';
import { textbookAudioLanguageProfile, type MiraTextbookAudioLanguageProfile }
  from './mira-textbook-audio-language';
import {
  assertMiraTextbookPinyinProfile, isMiraTextbookPinyinProviderPronunciation,
  MIRA_TEXTBOOK_PINYIN_PRONUNCIATION_POLICY, prepareMiraTextbookPinyinPronunciation,
  textbookPinyinNamespace, type MiraTextbookPinyinPrepared,
  type MiraTextbookPinyinPronunciationProfile, type MiraTextbookPinyinProviderPronunciation,
} from './mira-textbook-pinyin-pronunciation';

import {
  authorizeMiraInternalLoopbackRequest,
  MiraInternalLoopbackAuthError,
} from '@/lib/server/mira-internal-loopback-auth';
import {
  getServerASRProviders,
  getServerTTSProviders,
  resolveASRApiKey,
  resolveASRBaseUrl,
  resolveTTSApiKey,
  resolveTTSBaseUrl,
} from '@/lib/server/provider-config';

export const MIRA_FORMAL_AUDIO_CONTRACT_VERSION = 'mira.openmaic.formal-audio.v1' as const;
export const MIRA_FORMAL_AUDIO_JOB_VERSION = 'mira.openmaic.formal-audio-job.v1' as const;
export const MIRA_FORMAL_AUDIO_PROVIDER_TIMEOUT_MS = 120_000;
export const MIRA_FORMAL_AUDIO_MAX_BYTES = 16 * 1024 * 1024;

const SUBJECT_POLICIES = {
  chinese: {
    teacherProfileId: 'mira_chinese_gentle',
    teacherProfileVersion: 2,
    teacherProfileSha256: 'a5fd163af249705bda4bb0be5448f65d275eb423285557727f9c50ea442f01f8',
    teacherName: '小语老师',
    teacherGender: 'female',
    voiceGender: 'female',
    voiceId: 'Serena',
    languageCode: 'zh-CN',
    instructionLanguageCode: 'zh-CN',
    qwenLanguageType: 'Chinese',
    qwenAsrLanguage: 'zh',
  },
  math: {
    teacherProfileId: 'mira_math_clear',
    teacherProfileVersion: 2,
    teacherProfileSha256: '4f5a986a765f69798c8546d7f9091fe297f2a98c5353fdd01cd1aa06884c98fb',
    teacherName: '小数老师',
    teacherGender: 'male',
    voiceGender: 'male',
    voiceId: 'Ethan',
    languageCode: 'zh-CN',
    instructionLanguageCode: 'zh-CN',
    qwenLanguageType: 'Chinese',
    qwenAsrLanguage: 'zh',
  },
  english: {
    teacherProfileId: 'mira_english_standard',
    teacherProfileVersion: 2,
    teacherProfileSha256: '4725f27c5438c0f68fe8923ac977fa1dd01452b990ac58912b880320750ee040',
    teacherName: 'Mia 老师',
    teacherGender: 'female',
    voiceGender: 'female',
    voiceId: 'Jennifer',
    languageCode: 'en-US',
    instructionLanguageCode: 'zh-CN',
    qwenLanguageType: 'Chinese',
    qwenAsrLanguage: 'zh',
  },
  // Additive science identity; the existing three subject policies stay frozen.
  science: {
    teacherProfileId: 'mira_science_inquiry',
    teacherProfileVersion: 1,
    teacherProfileSha256: '6bdd6746ed1a6a538751f23ff663a9153e7d1db767f7d9d3b6e5dc00d97d5c6b',
    teacherName: '小科老师',
    teacherGender: 'female',
    voiceGender: 'female',
    voiceId: 'Serena',
    languageCode: 'zh-CN',
    instructionLanguageCode: 'zh-CN',
    qwenLanguageType: 'Chinese',
    qwenAsrLanguage: 'zh',
  },
} as const;

export const MIRA_FORMAL_AUDIO_POLICY = {
  enforced: true,
  schemaVersion: MIRA_FORMAL_AUDIO_CONTRACT_VERSION,
  segmentCount: { mode: 'per_speech_action', min: 1, max: 240 },
  requestIdempotency: 'requestId+canonicalBodySha256',
  providerAttemptRecordedBeforeFetch: true,
  staleRunningOutcome: 'ambiguous',
  retryAllowed: false,
  providerTimeoutMs: MIRA_FORMAL_AUDIO_PROVIDER_TIMEOUT_MS,
  maxAudioBytes: MIRA_FORMAL_AUDIO_MAX_BYTES,
  audioMimeType: 'audio/wav',
  tts: {
    providerId: 'qwen-tts',
    modelId: 'qwen3-tts-flash',
    fallbackAllowed: false,
  },
  asr: {
    providerId: 'qwen-asr',
    modelId: 'qwen3-asr-flash',
    fallbackAllowed: false,
    inputAuthority: 'matching-local-tts-wav',
    transcriptPersisted: false,
  },
  subjects: SUBJECT_POLICIES,
} as const;

export type MiraFormalAudioSubject = keyof typeof SUBJECT_POLICIES;
type Subject = MiraFormalAudioSubject;
type Gender = 'female' | 'male';
type JobState = 'running' | 'succeeded' | 'failed' | 'ambiguous';

export interface MiraFormalTtsRequest {
  requestId: string;
  classroomId: string;
  classroomContentSha256: string;
  subject: Subject;
  teacherProfileId: string;
  teacherProfileVersion: number;
  teacherProfileSha256: string;
  teacherGender: Gender;
  sceneId: string;
  sceneOrder: number;
  actionId: string;
  narrationSegmentId: string;
  text: string;
  textSha256: string;
  /** Accepted only in the additive tbptts1 namespace; never on legacy requests. */
  pronunciationProfile?: MiraTextbookPinyinPronunciationProfile;
}

export interface MiraFormalAsrRequest {
  requestId: string;
  ttsRequestId: string;
  classroomId: string;
  classroomContentSha256: string;
  subject: Subject;
  teacherProfileId: string;
  teacherProfileVersion: number;
  teacherProfileSha256: string;
  teacherGender: Gender;
  sceneId: string;
  sceneOrder: number;
  actionId: string;
  narrationSegmentId: string;
  audioSha256: string;
}

interface FormalAudioIdentity {
  classroomId: string;
  classroomContentSha256: string;
  subject: Subject;
  teacherProfileId: string;
  teacherProfileVersion: number;
  teacherProfileSha256: string;
  teacherGender: Gender;
  sceneId: string;
  sceneOrder: number;
  actionId: string;
  narrationSegmentId: string;
}

interface BaseJobRecord extends FormalAudioIdentity {
  schemaVersion: typeof MIRA_FORMAL_AUDIO_JOB_VERSION;
  requestId: string;
  requestSha256: string;
  state: JobState;
  providerId: 'qwen-tts' | 'qwen-asr' | 'aliyun-cosyvoice';
  modelId: 'qwen3-tts-flash' | 'qwen3-asr-flash' | 'cosyvoice-v3-flash';
  fallbackUsed: false;
  providerAttemptedAt: string;
  providerCompletedAt?: string;
  safeErrorCode?: string;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
}

export interface MiraFormalTtsJob extends BaseJobRecord {
  kind: 'tts';
  textSha256: string;
  voiceId: 'Serena' | 'Ethan' | 'Jennifer' | 'longanwen_v3';
  voiceGender: Gender;
  languageCode: 'zh-CN' | 'en-US';
  downloadAttemptedAt?: string;
  assetId?: string;
  assetFileName?: string;
  mimeType?: 'audio/wav';
  sizeBytes?: number;
  audioSha256?: string;
  providerAudioSha256?: string;
  pcmSha256?: string;
  audioNormalization?: MiraPinyinWavNormalization;
  providerRequestId?: string;
  providerUsage?: { characters: number };
  budgetMeasurement?: { kind: 'ssml-codepoint-upper-bound'; characters: number; estimated: true };
  providerLanguageRepair?: MiraEnglishRepairAsrDiagnosticProfile & { providerBodySha256: string };
  providerLanguagePolicy?: MiraTextbookAudioLanguageProfile & { providerBodySha256: string };
  providerPronunciation?: (MiraTextbookPinyinProviderPronunciation & { textSha256?: never; characters?: never }) | {
    policyVersion: typeof MIRA_FORMAL_MATH_TTS_PRONUNCIATION_POLICY |
      typeof MIRA_FORMAL_ENGLISH_TTS_PRONUNCIATION_POLICY;
    sourceTextSha256: string;
    textSha256: string;
    characters: number;
    providerBodySha256: string;
  };
}

export interface MiraFormalAsrJob extends BaseJobRecord {
  kind: 'asr';
  ttsRequestId: string;
  audioSha256: string;
  languageCode: 'zh-CN' | 'en-US';
  transcriptSha256?: string;
  normalizedTranscriptSha256?: string;
  similarityBps?: number;
  providerDiagnostic?: MiraEnglishRepairAsrDiagnosticProfile & { providerBodySha256: string };
  providerLanguagePolicy?: MiraTextbookAudioLanguageProfile & { providerBodySha256: string };
  /** The exact matched TTS pronunciation identity, not an ASR pronunciation verdict. */
  providerPronunciation?: MiraTextbookPinyinProviderPronunciation;
  providerAsrBodySha256?: string;
}

export interface MiraPinyinWavNormalization {
  policyVersion: 'mira.wav.streaming-pcm-lengths.v1';
  applied: boolean;
  providerRiffSize: number;
  providerDataSize: number;
  riffSize: number;
  dataSize: number;
  pcmByteLength: number;
  sampleRate: 24000;
  channels: 1;
  bitsPerSample: 16;
}

export const MIRA_ENGLISH_REPAIR_ASR_DIAGNOSTIC_POLICY = 'mira.english.repair-asr-auto-language.v1' as const;
export const MIRA_ENGLISH_SPELLING_ASR_DIAGNOSTIC_POLICY = 'mira.english.spelling-asr-auto-language.v1' as const;
export const MIRA_ENGLISH_MIXED_LANGUAGE_REPAIR_POLICY = 'mira.english.mixed-tts-auto-language-repair.v1' as const;
export interface MiraEnglishRepairAsrDiagnosticProfile {
  policyVersion: typeof MIRA_ENGLISH_REPAIR_ASR_DIAGNOSTIC_POLICY | typeof MIRA_ENGLISH_SPELLING_ASR_DIAGNOSTIC_POLICY |
    typeof MIRA_ENGLISH_MIXED_LANGUAGE_REPAIR_POLICY;
  sourceEvidenceSha256: string;
}

export interface MiraFormalAsrTranscriptEvidence {
  normalizedTranscriptSha256: string;
  similarityBps: number;
}

export type MiraFormalAudioErrorCode =
  | 'invalid_request'
  | 'request_conflict'
  | 'not_found'
  | 'unauthorized'
  | 'provider_unavailable'
  | 'asset_unavailable';

export class MiraFormalAudioError extends Error {
  constructor(
    public readonly code: MiraFormalAudioErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'MiraFormalAudioError';
  }
}

interface RuntimeDependencies {
  fetchImpl?: typeof fetch;
  resolveAddresses?: (hostname: string) => Promise<string[]>;
  now?: () => Date;
  transcriptEvidence?: (transcript: string) => MiraFormalAsrTranscriptEvidence;
}

class OperationalFailure extends Error {
  constructor(
    public readonly outcome: 'failed' | 'ambiguous',
    public readonly safeCode: string,
  ) {
    super(safeCode);
  }
}

const IDENTIFIER = /^[A-Za-z0-9_-][A-Za-z0-9._:-]{0,127}$/;
const SHA256 = /^[a-f0-9]{64}$/;
const TTS_KEYS = [
  'actionId',
  'classroomContentSha256',
  'classroomId',
  'narrationSegmentId',
  'requestId',
  'sceneId',
  'sceneOrder',
  'subject',
  'teacherGender',
  'teacherProfileId',
  'teacherProfileSha256',
  'teacherProfileVersion',
  'text',
  'textSha256',
] as const;
const ASR_KEYS = [
  'actionId',
  'audioSha256',
  'classroomContentSha256',
  'classroomId',
  'narrationSegmentId',
  'requestId',
  'sceneId',
  'sceneOrder',
  'subject',
  'teacherGender',
  'teacherProfileId',
  'teacherProfileSha256',
  'teacherProfileVersion',
  'ttsRequestId',
] as const;
const STALE_RUNNING_MS = 5 * 60 * 1000;
const MAX_PROVIDER_JSON_BYTES = 1024 * 1024;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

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

function requestDigest(value: object): string {
  return sha256(JSON.stringify(canonical(value)));
}

function assertExactObject(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new MiraFormalAudioError('invalid_request', 'Invalid formal audio request');
  }
  if (Object.keys(value).sort().join(',') !== [...keys].sort().join(',')) {
    throw new MiraFormalAudioError('invalid_request', 'Invalid formal audio request');
  }
  return value as Record<string, unknown>;
}

function assertIdentity(
  input: Record<string, unknown>,
): asserts input is Record<keyof FormalAudioIdentity, unknown> {
  if (
    !IDENTIFIER.test(String(input.classroomId || '')) ||
    !SHA256.test(String(input.classroomContentSha256 || '')) ||
    !IDENTIFIER.test(String(input.sceneId || '')) ||
    !Number.isInteger(input.sceneOrder) ||
    Number(input.sceneOrder) < 0 ||
    Number(input.sceneOrder) > 239 ||
    !IDENTIFIER.test(String(input.actionId || '')) ||
    !IDENTIFIER.test(String(input.narrationSegmentId || ''))
  ) {
    throw new MiraFormalAudioError('invalid_request', 'Invalid formal audio identity');
  }
  const subject = input.subject as Subject;
  const policy = SUBJECT_POLICIES[subject];
  if (
    !policy ||
    input.teacherProfileId !== policy.teacherProfileId ||
    input.teacherProfileVersion !== policy.teacherProfileVersion ||
    input.teacherProfileSha256 !== policy.teacherProfileSha256 ||
    input.teacherGender !== policy.teacherGender
  ) {
    throw new MiraFormalAudioError('invalid_request', 'Invalid formal teacher identity');
  }
}

export function assertMiraFormalTtsRequest(value: unknown): MiraFormalTtsRequest {
  let pinyin = false;
  try {
    if (value && typeof value === 'object' && !Array.isArray(value))
      pinyin = textbookPinyinNamespace(value as Record<string, unknown>, 'tts');
  } catch { throw new MiraFormalAudioError('invalid_request', 'Invalid textbook pinyin namespace'); }
  const input = assertExactObject(value, pinyin ? [...TTS_KEYS, 'pronunciationProfile'] : TTS_KEYS);
  assertIdentity(input);
  const text = input.text;
  if (
    !IDENTIFIER.test(String(input.requestId || '')) ||
    typeof text !== 'string' ||
    text.length < 1 ||
    text.length > 8_000 ||
    text !== text.trim() ||
    /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(text) ||
    !SHA256.test(String(input.textSha256 || '')) ||
    sha256(text) !== input.textSha256
  ) {
    throw new MiraFormalAudioError('invalid_request', 'Invalid formal TTS request');
  }
  const request = input as unknown as MiraFormalTtsRequest;
  assertTextbookLanguageNamespace(request, 'tts');
  if (pinyin) preparePinyinRequest(request);
  return request;
}

export function assertMiraFormalAsrRequest(value: unknown): MiraFormalAsrRequest {
  const input = assertExactObject(value, ASR_KEYS);
  assertIdentity(input);
  if (
    !IDENTIFIER.test(String(input.requestId || '')) ||
    !IDENTIFIER.test(String(input.ttsRequestId || '')) ||
    !SHA256.test(String(input.audioSha256 || ''))
  ) {
    throw new MiraFormalAudioError('invalid_request', 'Invalid formal ASR request');
  }
  const request = input as unknown as MiraFormalAsrRequest;
  assertTextbookLanguageNamespace(request, 'asr');
  assertPinyinNamespace(request, 'asr');
  return request;
}

function assertPinyinNamespace(input: MiraFormalTtsRequest | MiraFormalAsrRequest, operation: 'tts' | 'asr') {
  try { return textbookPinyinNamespace(input, operation); }
  catch { throw new MiraFormalAudioError('invalid_request', 'Invalid textbook pinyin namespace'); }
}

function preparePinyinRequest(input: MiraFormalTtsRequest): MiraTextbookPinyinPrepared {
  try {
    // Formal requests must select a registered recipe explicitly. The helper's
    // legacy AOE default is only for existing internal callers, never this API.
    const version = input.pronunciationProfile?.policyVersion;
    if (typeof version !== 'string') throw new Error('Missing pinyin policy version');
    const prepared = prepareMiraTextbookPinyinPronunciation(input.text, version);
    assertMiraTextbookPinyinProfile(input.pronunciationProfile, prepared.profile);
    return prepared;
  } catch { throw new MiraFormalAudioError('invalid_request', 'Invalid textbook pinyin pronunciation profile'); }
}

function assertTextbookLanguageNamespace(input: MiraFormalTtsRequest | MiraFormalAsrRequest, operation: 'tts' | 'asr') {
  try { return textbookAudioLanguageProfile(input, operation); }
  catch { throw new MiraFormalAudioError('invalid_request', 'Invalid textbook audio language namespace'); }
}

function dataRoot(): string {
  return process.env.MIRA_FORMAL_AUDIO_DATA_DIR || path.join(process.cwd(), 'data', 'formal-audio');
}

function jobsDir(kind: 'tts' | 'asr'): string {
  return path.join(dataRoot(), 'jobs', kind);
}

function jobPath(kind: 'tts' | 'asr', requestId: string): string {
  return path.join(jobsDir(kind), `${sha256(requestId)}.json`);
}

function assetsDir(): string {
  return path.join(dataRoot(), 'assets');
}

async function writeExclusiveAtomic(filePath: string, value: unknown): Promise<boolean> {
  await assertCourseStorageFileWritable(filePath);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.${process.pid}.${Date.now()}.${Math.random()
    .toString(16)
    .slice(2)}.tmp`;
  const handle = await fs.open(tempPath, 'wx', 0o600);
  try {
    await handle.writeFile(JSON.stringify(value, null, 2), 'utf8');
    await handle.sync();
  } finally {
    await handle.close();
  }
  try {
    await fs.link(tempPath, filePath);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') return false;
    throw error;
  } finally {
    await fs.unlink(tempPath).catch(() => undefined);
  }
}

async function writeAtomic(filePath: string, value: unknown): Promise<void> {
  if (await writeCourseStorageJsonIfRegistered(filePath, value)) return;
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.${process.pid}.${Date.now()}.${Math.random()
    .toString(16)
    .slice(2)}.tmp`;
  const handle = await fs.open(tempPath, 'wx', 0o600);
  try {
    await handle.writeFile(JSON.stringify(value, null, 2), 'utf8');
    await handle.sync();
  } finally {
    await handle.close();
  }
  await fs.rename(tempPath, filePath);
}

async function readJob<T>(kind: 'tts' | 'asr', requestId: string): Promise<T | null> {
  if (!IDENTIFIER.test(requestId)) {
    throw new MiraFormalAudioError('invalid_request', 'Invalid formal audio request id');
  }
  try {
    return await readCourseStorageJson<T>(jobPath(kind, requestId));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

function isStale(record: BaseJobRecord, now: Date): boolean {
  return (
    record.state === 'running' &&
    now.getTime() - new Date(record.providerAttemptedAt).getTime() > STALE_RUNNING_MS
  );
}

async function observeJob<T extends BaseJobRecord>(
  kind: 'tts' | 'asr',
  record: T,
  now: Date,
): Promise<T> {
  if (!isStale(record, now)) return record;
  const observed = {
    ...record,
    state: 'ambiguous' as const,
    safeErrorCode: 'stale_provider_outcome_unknown',
    updatedAt: now.toISOString(),
    completedAt: now.toISOString(),
  };
  inheritCourseStorageVersion(observed, record);
  await writeAtomic(jobPath(kind, record.requestId), observed);
  return observed;
}

export async function readMiraFormalTtsJob(
  requestId: string,
  now = new Date(),
): Promise<MiraFormalTtsJob | null> {
  const record = await readJob<MiraFormalTtsJob>('tts', requestId);
  return record ? observeJob('tts', record, now) : null;
}

export async function readMiraFormalAsrJob(
  requestId: string,
  now = new Date(),
): Promise<MiraFormalAsrJob | null> {
  const record = await readJob<MiraFormalAsrJob>('asr', requestId);
  return record ? observeJob('asr', record, now) : null;
}

function identityOf(input: FormalAudioIdentity): FormalAudioIdentity {
  return {
    classroomId: input.classroomId,
    classroomContentSha256: input.classroomContentSha256,
    subject: input.subject,
    teacherProfileId: input.teacherProfileId,
    teacherProfileVersion: input.teacherProfileVersion,
    teacherProfileSha256: input.teacherProfileSha256,
    teacherGender: input.teacherGender,
    sceneId: input.sceneId,
    sceneOrder: input.sceneOrder,
    actionId: input.actionId,
    narrationSegmentId: input.narrationSegmentId,
  };
}

async function claimTts(
  input: MiraFormalTtsRequest,
  now: Date,
  languageRepairProfile?: MiraEnglishRepairAsrDiagnosticProfile,
  batchLanguageProfile?: MiraTextbookAudioLanguageProfile,
  pinyin?: MiraTextbookPinyinPrepared,
): Promise<{ record: MiraFormalTtsJob; created: boolean }> {
  const digest = requestDigest(pinyin ? {logicalRequest: input, providerPronunciation: pinyin.providerPronunciation}
    : languageRepairProfile ? {logicalRequest: input, languageRepairProfile}
    : batchLanguageProfile ? {logicalRequest: input, batchLanguageProfile} : input);
  const existing = await readMiraFormalTtsJob(input.requestId, now);
  if (existing) {
    if (existing.requestSha256 !== digest) {
      throw new MiraFormalAudioError('request_conflict', 'Formal TTS request conflict');
    }
    return { record: existing, created: false };
  }
  const policy = SUBJECT_POLICIES[input.subject];
  const timestamp = now.toISOString();
  const record: MiraFormalTtsJob = {
    schemaVersion: MIRA_FORMAL_AUDIO_JOB_VERSION,
    kind: 'tts',
    requestId: input.requestId,
    requestSha256: digest,
    ...identityOf(input),
    textSha256: input.textSha256,
    state: 'running',
    providerId: pinyin ? 'aliyun-cosyvoice' : 'qwen-tts',
    modelId: pinyin ? 'cosyvoice-v3-flash' : 'qwen3-tts-flash',
    voiceId: pinyin ? 'longanwen_v3' : policy.voiceId,
    voiceGender: policy.voiceGender,
    languageCode: policy.languageCode,
    fallbackUsed: false,
    providerAttemptedAt: timestamp,
    createdAt: timestamp,
    updatedAt: timestamp,
    ...(pinyin ? {
      providerPronunciation: pinyin.providerPronunciation,
      budgetMeasurement: { kind: 'ssml-codepoint-upper-bound' as const,
        characters: Array.from(pinyin.ssml).length, estimated: true as const },
    } : {}),
  };
  if (await writeExclusiveAtomic(jobPath('tts', input.requestId), record)) {
    return { record, created: true };
  }
  const winner = await readMiraFormalTtsJob(input.requestId, now);
  if (!winner || winner.requestSha256 !== digest) {
    throw new MiraFormalAudioError('request_conflict', 'Formal TTS request conflict');
  }
  return { record: winner, created: false };
}

function sameIdentity(left: FormalAudioIdentity, right: FormalAudioIdentity): boolean {
  return requestDigest(identityOf(left)) === requestDigest(identityOf(right));
}

async function claimAsr(
  input: MiraFormalAsrRequest,
  tts: MiraFormalTtsJob,
  now: Date,
  diagnosticProfile?: MiraEnglishRepairAsrDiagnosticProfile,
  batchLanguageProfile?: MiraTextbookAudioLanguageProfile,
  pinyin = false,
): Promise<{ record: MiraFormalAsrJob; created: boolean }> {
  if (
    tts.state !== 'succeeded' ||
    tts.requestId !== input.ttsRequestId ||
    tts.audioSha256 !== input.audioSha256 ||
    !sameIdentity(tts, input)
  ) {
    throw new MiraFormalAudioError('asset_unavailable', 'Matching formal TTS WAV is unavailable');
  }
  if (batchLanguageProfile && (
    tts.providerLanguagePolicy?.policyVersion !== batchLanguageProfile.policyVersion ||
    tts.providerLanguagePolicy?.policySha256 !== batchLanguageProfile.policySha256 ||
    !SHA256.test(tts.providerLanguagePolicy?.providerBodySha256 || '')
  )) {
    throw new MiraFormalAudioError('asset_unavailable', 'Matching textbook TTS language policy is unavailable');
  }
  if (pinyin && (!isMiraTextbookPinyinProviderPronunciation(tts.providerPronunciation, tts.textSha256)
      || tts.providerId !== 'aliyun-cosyvoice' || tts.modelId !== 'cosyvoice-v3-flash' || tts.voiceId !== 'longanwen_v3')) {
    throw new MiraFormalAudioError('asset_unavailable', 'Matching textbook pinyin TTS policy is unavailable');
  }
  const providerPronunciation = pinyin ? tts.providerPronunciation as MiraTextbookPinyinProviderPronunciation : undefined;
  const digest = requestDigest(pinyin ? {logicalRequest: input, providerPronunciation}
    : diagnosticProfile ? {logicalRequest: input, diagnosticProfile}
    : batchLanguageProfile ? {logicalRequest: input, batchLanguageProfile} : input);
  const existing = await readMiraFormalAsrJob(input.requestId, now);
  if (existing) {
    if (existing.requestSha256 !== digest) {
      throw new MiraFormalAudioError('request_conflict', 'Formal ASR request conflict');
    }
    return { record: existing, created: false };
  }
  const policy = SUBJECT_POLICIES[input.subject];
  const timestamp = now.toISOString();
  const record: MiraFormalAsrJob = {
    schemaVersion: MIRA_FORMAL_AUDIO_JOB_VERSION,
    kind: 'asr',
    requestId: input.requestId,
    requestSha256: digest,
    ...identityOf(input),
    ttsRequestId: input.ttsRequestId,
    audioSha256: input.audioSha256,
    languageCode: policy.languageCode,
    state: 'running',
    providerId: 'qwen-asr',
    modelId: 'qwen3-asr-flash',
    fallbackUsed: false,
    providerAttemptedAt: timestamp,
    createdAt: timestamp,
    updatedAt: timestamp,
    ...(providerPronunciation ? { providerPronunciation } : {}),
  };
  if (await writeExclusiveAtomic(jobPath('asr', input.requestId), record)) {
    return { record, created: true };
  }
  const winner = await readMiraFormalAsrJob(input.requestId, now);
  if (!winner || winner.requestSha256 !== digest) {
    throw new MiraFormalAudioError('request_conflict', 'Formal ASR request conflict');
  }
  return { record: winner, created: false };
}

function providerEndpoint(baseUrl: string | undefined, pinyin = false): string {
  const effectiveBaseUrl = baseUrl || 'https://dashscope.aliyuncs.com/api/v1';
  let parsed: URL;
  try {
    parsed = new URL(effectiveBaseUrl);
  } catch {
    throw new MiraFormalAudioError('provider_unavailable', 'Formal audio provider is unavailable');
  }
  if (
    parsed.protocol !== 'https:' ||
    parsed.username ||
    parsed.password ||
    parsed.search ||
    parsed.hash ||
    (parsed.port && parsed.port !== '443')
  ) {
    throw new MiraFormalAudioError('provider_unavailable', 'Formal audio provider is unavailable');
  }
  return `${parsed.toString().replace(/\/$/u, '')}${pinyin ? MIRA_TEXTBOOK_PINYIN_PRONUNCIATION_POLICY.endpointPath
    : '/services/aigc/multimodal-generation/generation'}`;
}

function timeoutSignal(): AbortSignal {
  return AbortSignal.timeout(MIRA_FORMAL_AUDIO_PROVIDER_TIMEOUT_MS);
}

async function fetchProvider(
  fetchImpl: typeof fetch,
  url: string,
  init: RequestInit,
): Promise<Response> {
  try {
    return await fetchImpl(url, { ...init, signal: timeoutSignal() });
  } catch {
    throw new OperationalFailure('ambiguous', 'provider_outcome_unknown');
  }
}

async function readBoundedBytes(response: Response, maximum: number): Promise<Uint8Array> {
  const declared = response.headers.get('content-length');
  if (declared !== null) {
    const length = Number(declared);
    if (!Number.isSafeInteger(length) || length < 0 || length > maximum) {
      throw new OperationalFailure('failed', 'response_size_invalid');
    }
  }
  if (!response.body) {
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength > maximum) throw new OperationalFailure('failed', 'response_too_large');
    return bytes;
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    let next: ReadableStreamReadResult<Uint8Array>;
    try {
      next = await reader.read();
    } catch {
      throw new OperationalFailure('ambiguous', 'response_stream_outcome_unknown');
    }
    if (next.done) break;
    total += next.value.byteLength;
    if (total > maximum) {
      await reader.cancel().catch(() => undefined);
      throw new OperationalFailure('failed', 'response_too_large');
    }
    chunks.push(next.value);
  }
  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return combined;
}

async function readProviderJson(response: Response): Promise<Record<string, unknown>> {
  const mimeType = response.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase();
  if (mimeType !== 'application/json') {
    throw new OperationalFailure('failed', 'provider_content_type_invalid');
  }
  const bytes = await readBoundedBytes(response, MAX_PROVIDER_JSON_BYTES);
  try {
    const value = JSON.parse(Buffer.from(bytes).toString('utf8'));
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('invalid');
    return value as Record<string, unknown>;
  } catch {
    throw new OperationalFailure('failed', 'provider_response_invalid');
  }
}

function isAllowedMediaHostname(hostname: string): boolean {
  const normalized = hostname.toLowerCase().replace(/\.$/u, '');
  return (
    normalized === 'dashscope.aliyuncs.com' ||
    /^[a-z0-9-]+\.oss(?:-[a-z0-9-]+)?\.aliyuncs\.com$/u.test(normalized)
  );
}

function isPrivateAddress(address: string): boolean {
  if (isIP(address) === 4) {
    const parts = address.split('.').map(Number);
    return (
      parts[0] === 0 ||
      parts[0] === 10 ||
      parts[0] === 127 ||
      (parts[0] === 169 && parts[1] === 254) ||
      (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) ||
      (parts[0] === 192 && parts[1] === 168) ||
      parts[0] >= 224
    );
  }
  if (isIP(address) === 6) {
    const normalized = address.toLowerCase();
    return (
      normalized === '::' ||
      normalized === '::1' ||
      normalized.startsWith('fc') ||
      normalized.startsWith('fd') ||
      /^fe[89ab]/u.test(normalized) ||
      normalized.startsWith('ff') ||
      normalized.startsWith('::ffff:')
    );
  }
  return true;
}

async function defaultResolveAddresses(hostname: string): Promise<string[]> {
  return (await lookup(hostname, { all: true, verbatim: true })).map((item) => item.address);
}

async function validateMediaUrl(
  rawUrl: string,
  resolveAddresses: (hostname: string) => Promise<string[]>,
  pinyin = false,
): Promise<URL> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new OperationalFailure('failed', 'media_url_invalid');
  }
  if (pinyin && (url.hostname !== 'dashscope-result-bj.oss-cn-beijing.aliyuncs.com'
      || !/^\/prod\/cosyvoice-v3-flash\/\d{8}\/\d+\/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.wav$/.test(url.pathname))) {
    throw new OperationalFailure('failed', 'media_url_rejected');
  }
  const allowedHostname = isAllowedMediaHostname(url.hostname);
  // DashScope currently returns a time-limited OSS URL with an http scheme.
  // Never follow it in plaintext: upgrade only the already allowlisted OSS
  // host to https before DNS validation and the actual download request.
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
    throw new OperationalFailure('failed', 'media_url_rejected');
  }
  let addresses: string[];
  try {
    addresses = await resolveAddresses(url.hostname);
  } catch {
    throw new OperationalFailure('failed', 'media_host_unresolved');
  }
  if (!addresses.length || addresses.some(isPrivateAddress)) {
    throw new OperationalFailure('failed', 'media_host_rejected');
  }
  return url;
}

async function downloadWav(
  initialUrl: string,
  fetchImpl: typeof fetch,
  resolveAddresses: (hostname: string) => Promise<string[]>,
  pinyin = false,
): Promise<{ bytes: Uint8Array; provenance?: {
  providerAudioSha256: string; pcmSha256: string; audioNormalization: MiraPinyinWavNormalization;
} }> {
  const signal = timeoutSignal();
  let current = await validateMediaUrl(initialUrl, resolveAddresses, pinyin);
  for (let redirectCount = 0; redirectCount <= 2; redirectCount += 1) {
    let response: Response;
    try {
      response = await fetchImpl(current, { method: 'GET', redirect: 'manual', signal });
    } catch {
      throw new OperationalFailure('ambiguous', 'media_download_outcome_unknown');
    }
    if (REDIRECT_STATUSES.has(response.status)) {
      const location = response.headers.get('location');
      if (!location || redirectCount === 2) {
        throw new OperationalFailure('failed', 'media_redirect_rejected');
      }
      current = await validateMediaUrl(new URL(location, current).toString(), resolveAddresses, pinyin);
      continue;
    }
    if (!response.ok) throw new OperationalFailure('failed', 'media_download_failed');
    const mimeType = response.headers.get('content-type')?.trim().toLowerCase();
    if (mimeType !== 'audio/wav' && mimeType !== 'audio/x-wav') {
      throw new OperationalFailure('failed', 'media_mime_invalid');
    }
    let bytes = await readBoundedBytes(response, MIRA_FORMAL_AUDIO_MAX_BYTES);
    if (
      bytes.byteLength < 44 ||
      Buffer.from(bytes.subarray(0, 4)).toString('ascii') !== 'RIFF' ||
      Buffer.from(bytes.subarray(8, 12)).toString('ascii') !== 'WAVE'
    ) {
      throw new OperationalFailure('failed', 'media_wav_invalid');
    }
    const header = Buffer.from(bytes);
    const actualRiffSize = bytes.byteLength - 8;
    const fixedPcmHeader =
      header.subarray(12, 16).toString('ascii') === 'fmt ' &&
      header.readUInt32LE(16) === 16 &&
      header.subarray(36, 40).toString('ascii') === 'data';
    const actualDataSize = fixedPcmHeader ? bytes.byteLength - 44 : -1;
    const declaredRiffSize = header.readUInt32LE(4);
    const declaredDataSize = fixedPcmHeader ? header.readUInt32LE(40) : -1;
    if (pinyin && (!fixedPcmHeader || header.readUInt16LE(20) !== 1
        || header.readUInt16LE(22) !== 1 || header.readUInt32LE(24) !== 24000
        || header.readUInt32LE(28) !== 48000 || header.readUInt16LE(32) !== 2
        || header.readUInt16LE(34) !== 16 || actualDataSize <= 0 || actualDataSize % 2 !== 0
        || ((declaredRiffSize !== actualRiffSize || declaredDataSize !== actualDataSize)
          && !(declaredRiffSize === 0x7fffffbf && declaredDataSize === 0x7fffff9b)))) {
      throw new OperationalFailure('failed', 'media_wav_pcm_invalid');
    }
    if (
      fixedPcmHeader &&
      declaredRiffSize >= 0x7fff0000 &&
      declaredDataSize >= 0x7fff0000 &&
      declaredRiffSize - declaredDataSize === 36
    ) {
      const normalized = Buffer.from(bytes);
      normalized.writeUInt32LE(actualRiffSize, 4);
      normalized.writeUInt32LE(actualDataSize, 40);
      bytes = new Uint8Array(normalized);
    } else if (
      declaredRiffSize !== actualRiffSize ||
      (fixedPcmHeader && declaredDataSize !== actualDataSize)
    ) {
      throw new OperationalFailure('failed', 'media_wav_size_invalid');
    }
    return { bytes, ...(pinyin ? { provenance: {
      providerAudioSha256: sha256(header), pcmSha256: sha256(header.subarray(44)),
      audioNormalization: {
        policyVersion: 'mira.wav.streaming-pcm-lengths.v1' as const,
        applied: declaredRiffSize !== actualRiffSize || declaredDataSize !== actualDataSize,
        providerRiffSize: declaredRiffSize, providerDataSize: declaredDataSize,
        riffSize: actualRiffSize, dataSize: actualDataSize, pcmByteLength: actualDataSize,
        sampleRate: 24000 as const, channels: 1 as const, bitsPerSample: 16 as const,
      },
    } } : {}) };
  }
  throw new OperationalFailure('failed', 'media_redirect_rejected');
}

async function writeAssetExclusive(assetId: string, bytes: Uint8Array): Promise<string> {
  const fileName = `${assetId}.wav`;
  const filePath = path.join(assetsDir(), fileName);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  const handle = await fs.open(tempPath, 'wx', 0o600);
  try {
    await handle.writeFile(bytes);
    await handle.sync();
  } finally {
    await handle.close();
  }
  try {
    await fs.link(tempPath, filePath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
      throw new OperationalFailure('ambiguous', 'local_asset_already_exists');
    }
    throw new OperationalFailure('failed', 'local_asset_write_failed');
  } finally {
    await fs.unlink(tempPath).catch(() => undefined);
  }
  return fileName;
}

async function updateTts(record: MiraFormalTtsJob): Promise<void> {
  await writeAtomic(jobPath('tts', record.requestId), record);
}

async function updateAsr(record: MiraFormalAsrJob): Promise<void> {
  await writeAtomic(jobPath('asr', record.requestId), record);
}

async function terminalizeTts(
  record: MiraFormalTtsJob,
  failure: OperationalFailure | MiraFormalAudioError,
  now: Date,
): Promise<MiraFormalTtsJob> {
  const terminal: MiraFormalTtsJob = {
    ...record,
    state: failure instanceof OperationalFailure ? failure.outcome : 'failed',
    safeErrorCode: failure instanceof OperationalFailure ? failure.safeCode : failure.code,
    updatedAt: now.toISOString(),
    completedAt: now.toISOString(),
  };
  inheritCourseStorageVersion(terminal, record);
  await updateTts(terminal);
  return terminal;
}

async function terminalizeAsr(
  record: MiraFormalAsrJob,
  failure: OperationalFailure | MiraFormalAudioError,
  now: Date,
): Promise<MiraFormalAsrJob> {
  const terminal: MiraFormalAsrJob = {
    ...record,
    state: failure instanceof OperationalFailure ? failure.outcome : 'failed',
    safeErrorCode: failure instanceof OperationalFailure ? failure.safeCode : failure.code,
    updatedAt: now.toISOString(),
    completedAt: now.toISOString(),
  };
  inheritCourseStorageVersion(terminal, record);
  await updateAsr(terminal);
  return terminal;
}

export async function executeMiraFormalTts(
  value: unknown,
  dependencies: RuntimeDependencies = {},
): Promise<{ record: MiraFormalTtsJob; created: boolean }> {
  return executeFormalTts(value, dependencies);
}

/** Audited operator lane: same text and voice, explicit mixed-language synthesis. */
export async function executeMiraEnglishMixedLanguageTts(value: unknown, sourceEvidenceSha256: string) {
  const input = assertMiraFormalTtsRequest(value);
  if (input.subject !== 'english' || !SHA256.test(sourceEvidenceSha256) ||
      !/^formal_tts_[a-f0-9]{48}\.language1$/.test(input.requestId))
    throw new MiraFormalAudioError('invalid_request', 'Invalid English language repair identity');
  return executeFormalTts(input, {}, {policyVersion: MIRA_ENGLISH_MIXED_LANGUAGE_REPAIR_POLICY, sourceEvidenceSha256});
}

async function executeFormalTts(
  value: unknown, dependencies: RuntimeDependencies = {}, languageRepairProfile?: MiraEnglishRepairAsrDiagnosticProfile,
): Promise<{ record: MiraFormalTtsJob; created: boolean }> {
  const input = assertMiraFormalTtsRequest(value);
  const now = dependencies.now?.() || new Date();
  const batchLanguageProfile = assertTextbookLanguageNamespace(input, 'tts');
  const pinyin = assertPinyinNamespace(input, 'tts') ? preparePinyinRequest(input) : undefined;
  const claim = await claimTts(input, now, languageRepairProfile, batchLanguageProfile, pinyin);
  if (!claim.created) return claim;
  let record = claim.record;
  const fetchImpl = dependencies.fetchImpl || fetch;
  const resolveAddresses = dependencies.resolveAddresses || defaultResolveAddresses;
  try {
    const apiKey = resolveTTSApiKey('qwen-tts');
    if (!apiKey)
      throw new MiraFormalAudioError('provider_unavailable', 'Formal TTS is unavailable');
    const endpoint = providerEndpoint(resolveTTSBaseUrl('qwen-tts'), Boolean(pinyin));
    const policy = SUBJECT_POLICIES[input.subject];
    const providerText = pinyin ? pinyin.ssml : input.subject === 'math' ? prepareMiraMathTtsPronunciation(input.text)
      : input.subject === 'english' ? prepareMiraEnglishTtsPronunciation(input.text) : input.text;
    const pronunciationPolicy = input.subject === 'math' ? MIRA_FORMAL_MATH_TTS_PRONUNCIATION_POLICY
      : input.subject === 'english' && providerText !== input.text ? MIRA_FORMAL_ENGLISH_TTS_PRONUNCIATION_POLICY : undefined;
    const providerRequest = pinyin ? pinyin.providerRequest : {
      model: 'qwen3-tts-flash',
      input: { text: providerText, voice: policy.voiceId, language_type: languageRepairProfile || batchLanguageProfile ? 'Auto' : policy.qwenLanguageType },
      parameters: { rate: 0 },
    };
    const characters = Array.from(providerText).length;
    if (pronunciationPolicy) {
      record = { ...record, providerPronunciation: {
        policyVersion: pronunciationPolicy,
        sourceTextSha256: input.textSha256, textSha256: sha256(providerText), characters,
        providerBodySha256: requestDigest(providerRequest),
      } };
      // Persist the physical input identity before reserving or dispatching.
      // Existing logical requests return above and retain their original WAV.
      await updateTts(record);
    }
    if (languageRepairProfile) {
      record = {...record, providerLanguageRepair: {...languageRepairProfile, providerBodySha256: requestDigest(providerRequest)}};
      await updateTts(record);
    }
    if (batchLanguageProfile) {
      record = {...record, providerLanguagePolicy: {...batchLanguageProfile, providerBodySha256: requestDigest(providerRequest)}};
      await updateTts(record);
    }
    const paidRequest = batchLanguageProfile ? {logicalRequest: input, batchLanguageProfile, providerRequest}
      : languageRepairProfile ? {logicalRequest: input, languageRepairProfile, providerRequest} : record.providerPronunciation ? {
      logicalRequest: input, providerPronunciation: record.providerPronunciation, providerRequest,
    } : input;
    const providerBody = await budgetedOperation(pinyin ? 'aliyun-cosyvoice' : 'qwen-tts',
      pinyin ? 'cosyvoice-v3-flash' : 'qwen3-tts-flash', paidRequest,
      { calls: 1, characters }, async () => {
    const response = await fetchProvider(fetchImpl, endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json; charset=utf-8',
      },
      body: pinyin ? pinyin.providerBody : JSON.stringify(providerRequest),
    });
    if (!response.ok) throw new OperationalFailure('failed', 'provider_rejected');
    return readProviderJson(response);
    });
    if (pinyin) {
      const usage = providerBody.usage as Record<string, unknown> | undefined;
      if (typeof providerBody.request_id !== 'string' || !IDENTIFIER.test(providerBody.request_id)
          || !usage || !Number.isSafeInteger(usage.characters) || Number(usage.characters) < 0) {
        throw new OperationalFailure('failed', 'provider_usage_identity_invalid');
      }
      record = { ...record, providerRequestId: providerBody.request_id,
        providerUsage: { characters: Number(usage.characters) } };
      await updateTts(record);
    }
    const output = providerBody.output as Record<string, unknown> | undefined;
    const audio = output?.audio as Record<string, unknown> | undefined;
    if (!audio || typeof audio.url !== 'string') {
      throw new OperationalFailure('failed', 'provider_response_invalid');
    }
    const providerCompletedAt = (dependencies.now?.() || new Date()).toISOString();
    record = {
      ...record,
      providerCompletedAt,
      downloadAttemptedAt: providerCompletedAt,
      updatedAt: providerCompletedAt,
    };
    await updateTts(record);
    const { bytes, provenance } = await downloadWav(audio.url, fetchImpl, resolveAddresses, Boolean(pinyin));
    if (provenance) {
      record = { ...record, ...provenance };
      await updateTts(record);
    }
    const audioSha256 = sha256(bytes);
    const assetId = `mirawav_${sha256(input.requestId).slice(0, 24)}`;
    const assetFileName = await writeAssetExclusive(assetId, bytes);
    const readback = new Uint8Array(await readCourseStorageFile(path.join(assetsDir(), assetFileName)));
    if (readback.byteLength !== bytes.byteLength || sha256(readback) !== audioSha256) {
      throw new OperationalFailure('failed', 'local_asset_readback_mismatch');
    }
    const completedAt = (dependencies.now?.() || new Date()).toISOString();
    record = {
      ...record,
      state: 'succeeded',
      assetId,
      assetFileName,
      mimeType: 'audio/wav',
      sizeBytes: bytes.byteLength,
      audioSha256,
      updatedAt: completedAt,
      completedAt,
    };
    await updateTts(record);
    return { record, created: true };
  } catch (error) {
    const failure =
      error instanceof OperationalFailure || error instanceof MiraFormalAudioError
        ? error
        : new OperationalFailure('failed', 'formal_tts_internal_failure');
    return {
      record: await terminalizeTts(record, failure, dependencies.now?.() || new Date()),
      created: true,
    };
  }
}

export async function readMiraFormalTtsAsset(
  requestId: string,
): Promise<{ record: MiraFormalTtsJob; bytes: Uint8Array }> {
  const record = await readMiraFormalTtsJob(requestId);
  if (
    !record ||
    record.state !== 'succeeded' ||
    !record.assetFileName ||
    !record.audioSha256 ||
    !record.sizeBytes
  ) {
    throw new MiraFormalAudioError('asset_unavailable', 'Formal TTS WAV is unavailable');
  }
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await readCourseStorageFile(path.join(assetsDir(), record.assetFileName)));
  } catch {
    throw new MiraFormalAudioError('asset_unavailable', 'Formal TTS WAV is unavailable');
  }
  if (
    bytes.byteLength !== record.sizeBytes ||
    bytes.byteLength > MIRA_FORMAL_AUDIO_MAX_BYTES ||
    sha256(bytes) !== record.audioSha256
  ) {
    throw new MiraFormalAudioError('asset_unavailable', 'Formal TTS WAV is unavailable');
  }
  return { record, bytes };
}

export async function executeMiraFormalAsr(
  value: unknown,
  dependencies: RuntimeDependencies = {},
): Promise<{ record: MiraFormalAsrJob; created: boolean; transcript?: string }> {
  return executeFormalAsr(value, dependencies);
}

export async function executeMiraEnglishMixedLanguageAsr(value: unknown, sourceEvidenceSha256: string,
  dependencies: RuntimeDependencies = {}) {
  const input = assertMiraFormalAsrRequest(value);
  if (input.subject !== 'english' || !SHA256.test(sourceEvidenceSha256) ||
      !/^formal_asr_[a-f0-9]{48}\.language1$/.test(input.requestId) ||
      input.ttsRequestId !== input.requestId.replace(/^formal_asr_/, 'formal_tts_'))
    throw new MiraFormalAudioError('invalid_request', 'Invalid English language repair ASR identity');
  return executeFormalAsr(input, dependencies,
    {policyVersion: MIRA_ENGLISH_MIXED_LANGUAGE_REPAIR_POLICY, sourceEvidenceSha256});
}

/** Operator-only profile; the ordinary ASR request/API contract stays exact.
 * Eligibility and source proof are checked by the English repair orchestrator.
 * Mixed-language audio omits language, per the official DashScope reference:
 * https://help.aliyun.com/en/model-studio/qwen-asr-api-reference */
export async function executeMiraEnglishRepairAsrDiagnostic(
  value: unknown,
  sourceEvidenceSha256: string,
  dependencies: RuntimeDependencies = {},
): Promise<{ record: MiraFormalAsrJob; created: boolean; transcript?: string }> {
  const input = assertMiraFormalAsrRequest(value);
  if (input.subject !== 'english' || !SHA256.test(sourceEvidenceSha256) ||
      !/^formal_asr_[a-f0-9]{48}\.repair1\.diagnostic1$/.test(input.requestId) ||
      input.ttsRequestId !== input.requestId.replace(/^formal_asr_/, 'formal_tts_').replace(/\.diagnostic1$/, ''))
    throw new MiraFormalAudioError('invalid_request', 'Invalid English repair diagnostic identity');
  return executeFormalAsr(input, dependencies,
    {policyVersion: MIRA_ENGLISH_REPAIR_ASR_DIAGNOSTIC_POLICY, sourceEvidenceSha256});
}

/** Separate operator lane for an original WAV with audited English spelling.
 * No repair child is synthesized and the repair1 diagnostic contract is unchanged. */
export async function executeMiraEnglishSpellingAsrDiagnostic(
  value: unknown,
  sourceEvidenceSha256: string,
  dependencies: RuntimeDependencies = {},
): Promise<{ record: MiraFormalAsrJob; created: boolean; transcript?: string }> {
  const input = assertMiraFormalAsrRequest(value);
  if (input.subject !== 'english' || !SHA256.test(sourceEvidenceSha256) ||
      !/^formal_asr_[a-f0-9]{48}\.diagnostic1$/.test(input.requestId) ||
      input.ttsRequestId !== input.requestId.replace(/^formal_asr_/, 'formal_tts_').replace(/\.diagnostic1$/, ''))
    throw new MiraFormalAudioError('invalid_request', 'Invalid English spelling diagnostic identity');
  return executeFormalAsr(input, dependencies,
    {policyVersion: MIRA_ENGLISH_SPELLING_ASR_DIAGNOSTIC_POLICY, sourceEvidenceSha256});
}

async function executeFormalAsr(
  value: unknown,
  dependencies: RuntimeDependencies,
  diagnosticProfile?: MiraEnglishRepairAsrDiagnosticProfile,
): Promise<{ record: MiraFormalAsrJob; created: boolean; transcript?: string }> {
  const input = assertMiraFormalAsrRequest(value);
  const tts = await readMiraFormalTtsJob(input.ttsRequestId);
  if (!tts)
    throw new MiraFormalAudioError('asset_unavailable', 'Matching formal TTS WAV is unavailable');
  const now = dependencies.now?.() || new Date();
  const batchLanguageProfile = assertTextbookLanguageNamespace(input, 'asr');
  const pinyin = assertPinyinNamespace(input, 'asr');
  const claim = await claimAsr(input, tts, now, diagnosticProfile, batchLanguageProfile, pinyin);
  if (!claim.created) return claim;
  let record = claim.record;
  const fetchImpl = dependencies.fetchImpl || fetch;
  try {
    const { bytes } = await readMiraFormalTtsAsset(input.ttsRequestId);
    const apiKey = resolveASRApiKey('qwen-asr');
    if (!apiKey)
      throw new MiraFormalAudioError('provider_unavailable', 'Formal ASR is unavailable');
    const endpoint = providerEndpoint(resolveASRBaseUrl('qwen-asr'));
    const policy = SUBJECT_POLICIES[input.subject];
    const audioMs = paidBudgetContext.getStore() ? pcmWavDurationMs(bytes) : 0;
    const providerRequest = {
      model: 'qwen3-asr-flash',
      input: { messages: [{ role: 'user', content: [
        { audio: `data:audio/wav;base64,${Buffer.from(bytes).toString('base64')}` },
      ] }] },
      parameters: { asr_options: diagnosticProfile || batchLanguageProfile ? {} : { language: policy.qwenAsrLanguage } },
    };
    if (pinyin) {
      record = { ...record, providerAsrBodySha256: sha256(JSON.stringify(providerRequest)) };
      await updateAsr(record);
    }
    if (diagnosticProfile) {
      record = {...record, providerDiagnostic: {...diagnosticProfile, providerBodySha256: requestDigest(providerRequest)}};
      await updateAsr(record);
    }
    if (batchLanguageProfile) {
      record = {...record, providerLanguagePolicy: {...batchLanguageProfile, providerBodySha256: requestDigest(providerRequest)}};
      await updateAsr(record);
    }
    const budgetInput = pinyin ? {logicalRequest: input, providerPronunciation: record.providerPronunciation, providerRequest}
      : batchLanguageProfile ? {logicalRequest: input, batchLanguageProfile, providerRequest}
      : diagnosticProfile ? {logicalRequest: input, diagnosticProfile, providerRequest} : input;
    const providerBody = await budgetedOperation('qwen-asr', 'qwen3-asr-flash', budgetInput,
      { calls: 1, audio_ms: audioMs }, async () => {
    const response = await fetchProvider(fetchImpl, endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json; charset=utf-8',
        'X-DashScope-Audio-Format': 'wav',
      },
      body: JSON.stringify(providerRequest),
    });
    if (!response.ok) throw new OperationalFailure('failed', 'provider_rejected');
    return readProviderJson(response);
    });
    const output = providerBody.output as Record<string, unknown> | undefined;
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
    if (typeof transcript !== 'string' || transcript.length > 64_000) {
      throw new OperationalFailure('failed', 'provider_response_invalid');
    }
    const transcriptEvidence = dependencies.transcriptEvidence?.(transcript);
    // Keep the actual generated-course transcript privately; a digest alone
    // cannot diagnose a failed pronunciation round trip without another charge.
    await writeExclusiveAtomic(path.join(dataRoot(), 'transcripts', `${sha256(input.requestId)}.json`),
      { requestId: input.requestId, audioSha256: input.audioSha256, transcript,
        transcriptSha256: sha256(transcript) });
    if (
      transcriptEvidence &&
      (!SHA256.test(transcriptEvidence.normalizedTranscriptSha256) ||
        !Number.isSafeInteger(transcriptEvidence.similarityBps) ||
        transcriptEvidence.similarityBps < 0 ||
        transcriptEvidence.similarityBps > 10_000)
    ) {
      throw new OperationalFailure('failed', 'asr_evidence_invalid');
    }
    const completedAt = (dependencies.now?.() || new Date()).toISOString();
    record = {
      ...record,
      state: 'succeeded',
      providerCompletedAt: completedAt,
      transcriptSha256: sha256(transcript),
      ...(transcriptEvidence || {}),
      updatedAt: completedAt,
      completedAt,
    };
    await updateAsr(record);
    return { record, created: true, transcript };
  } catch (error) {
    const failure =
      error instanceof OperationalFailure || error instanceof MiraFormalAudioError
        ? error
        : new OperationalFailure('failed', 'formal_asr_internal_failure');
    return {
      record: await terminalizeAsr(record, failure, dependencies.now?.() || new Date()),
      created: true,
    };
  }
}

export function getMiraFormalAudioRuntimePolicy() {
  return MIRA_FORMAL_AUDIO_POLICY;
}

export function assertMiraFormalAudioProviderReady(): void {
  const tts = getServerTTSProviders()['qwen-tts'];
  const asr = getServerASRProviders()['qwen-asr'];
  if (tts?.disabled !== false && tts?.disabled !== undefined) {
    throw new Error('Formal Qwen TTS provider is not ready.');
  }
  if (!tts || !asr || !resolveTTSApiKey('qwen-tts') || !resolveASRApiKey('qwen-asr')) {
    throw new Error('Formal Qwen audio providers are not ready.');
  }
  providerEndpoint(resolveTTSBaseUrl('qwen-tts'));
  providerEndpoint(resolveASRBaseUrl('qwen-asr'));
}

export function authorizeMiraFormalAudioRequest(req: NextRequest): void {
  try {
    authorizeMiraInternalLoopbackRequest(req);
  } catch (error) {
    if (error instanceof MiraInternalLoopbackAuthError) {
      throw new MiraFormalAudioError('unauthorized', error.message);
    }
    throw error;
  }
}
