import { createHash } from 'node:crypto';
import type { Action } from '@/lib/types/action';
import type { Scene, Stage } from '@/lib/types/stage';
import type { AsrComparisonReferences, AsrComparisonRevalidation } from './mira-formal-asr-revalidation';
import { qualitySha } from './mira-formal-quality-contract';
import {
  assertMiraFormalAudioProviderReady,
  executeMiraFormalAsr,
  executeMiraFormalTts,
  getMiraFormalAudioRuntimePolicy,
  readMiraFormalAsrJob,
  readMiraFormalTtsAsset,
  readMiraFormalTtsJob,
  type MiraFormalAsrJob,
  type MiraFormalAsrRequest,
  type MiraFormalAsrTranscriptEvidence,
  type MiraFormalAudioSubject,
  type MiraFormalTtsJob,
  type MiraFormalTtsRequest,
} from '@/lib/server/mira-formal-audio';

export const MIRA_FORMAL_AUDIO_LIFECYCLE_VERSION =
  'mira.openmaic.formal-audio-lifecycle.v2' as const;
export const MIRA_FORMAL_SPEECH_TEXT_POLICY_VERSION =
  'mira.learning.formal-speech-text.v2' as const;
export const MIRA_FORMAL_ASR_COMPARISON_POLICY_VERSION =
  'mira.learning.formal-asr-comparison.v3-math-notation' as const;

const MINIMUM_SCENE_COUNT = 1;
const MAXIMUM_SCENE_COUNT = 60;
const MINIMUM_SPEECH_PER_SCENE = 1;
const MAXIMUM_SPEECH_PER_SCENE = 20;
const MINIMUM_SEGMENT_COUNT = 1;
const MAXIMUM_SEGMENT_COUNT = 240;
const MINIMUM_ASR_SIMILARITY_BPS = 8_500;
const IDENTIFIER = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const SHA256 = /^[a-f0-9]{64}$/;
const CHINESE_LATIN_TOKEN_PATTERN = /(?<![A-Za-z])([A-Za-z]+)(?![A-Za-z])/gu;
const CHINESE_NUMBER_PATTERN = /\d+/gu;
const CHINESE_DIGITS = '零一二三四五六七八九';
const CHINESE_PINYIN_SPOKEN_TOKENS: Readonly<Record<string, string>> = {
  a: '啊',
  o: '喔',
  e: '鹅',
  i: '衣',
  u: '乌',
  b: '波',
  p: '坡',
  m: '摸',
  f: '佛',
  d: '得',
  t: '特',
  n: '讷',
  l: '勒',
  g: '哥',
  k: '科',
  h: '喝',
  j: '鸡',
  q: '七',
  x: '西',
  zh: '知',
  ch: '吃',
  sh: '诗',
  r: '日',
  z: '资',
  c: '次',
  s: '思',
  y: '衣',
  w: '乌',
  ba: '八',
  che: '车',
};

interface FormalAudioLifecycleInput {
  buildItemId: string;
  subject: MiraFormalAudioSubject;
  stage: Stage;
  scenes: Scene[];
}

interface FormalAudioLifecycleTtsReceipt {
  requestId: string;
  requestSha256: string;
  state: 'succeeded';
  audioSha256: string;
  mimeType: 'audio/wav';
  sizeBytes: number;
  providerId: 'qwen-tts';
  modelId: 'qwen3-tts-flash';
  voiceId: 'Serena' | 'Ethan' | 'Jennifer';
  fallbackUsed: false;
}

interface FormalAudioLifecycleAsrReceipt {
  requestId: string;
  requestSha256: string;
  state: 'succeeded';
  transcriptSha256: string;
  normalizedTranscriptSha256: string;
  similarityBps: number;
  providerId: 'qwen-asr';
  modelId: 'qwen3-asr-flash';
  fallbackUsed: false;
  comparisonRevalidation?: AsrComparisonRevalidation;
}

export interface MiraFormalAudioLifecycleSegmentReceipt {
  sceneOrder: number;
  sceneId: string;
  actionId: string;
  narrationSegmentId: string;
  sourceTextSha256: string;
  textSha256: string;
  tts: FormalAudioLifecycleTtsReceipt;
  asr: FormalAudioLifecycleAsrReceipt;
}

export interface MiraFormalAudioLifecycleReceipt {
  schemaVersion: typeof MIRA_FORMAL_AUDIO_LIFECYCLE_VERSION;
  status: 'succeeded';
  buildItemId: string;
  classroomId: string;
  classroomContentSha256: string;
  subject: MiraFormalAudioSubject;
  speechTextPolicyVersion: typeof MIRA_FORMAL_SPEECH_TEXT_POLICY_VERSION;
  teacherProfile: {
    id: string;
    version: number;
    sha256: string;
    gender: 'female' | 'male';
  };
  expectedSegmentCount: number;
  ttsSucceededCount: number;
  asrPassedCount: number;
  segments: MiraFormalAudioLifecycleSegmentReceipt[];
  receiptSha256: string;
}

interface LifecycleSegment {
  sceneOrder: number;
  sceneId: string;
  actionId: string;
  narrationSegmentId: string;
  sourceTextSha256: string;
  text: string;
  textSha256: string;
  ttsRequestId: string;
  asrRequestId: string;
}

export interface MiraFormalAudioLifecycleDependencies {
  assertProviderReady: () => void;
  readTtsJob: typeof readMiraFormalTtsJob;
  executeTts: (request: MiraFormalTtsRequest) => ReturnType<typeof executeMiraFormalTts>;
  readTtsAsset: typeof readMiraFormalTtsAsset;
  readAsrJob: typeof readMiraFormalAsrJob;
  executeAsr: (
    request: MiraFormalAsrRequest,
    transcriptEvidence: (transcript: string) => MiraFormalAsrTranscriptEvidence,
  ) => ReturnType<typeof executeMiraFormalAsr>;
}

export interface MiraFormalAudioLifecycleOptions {
  asrComparisonRevalidation?: AsrComparisonReferences;
  onProgress?: (progress: {
    phase: 'tts' | 'asr';
    completed: number;
    total: number;
  }) => Promise<void> | void;
}

const defaultDependencies: MiraFormalAudioLifecycleDependencies = {
  assertProviderReady: assertMiraFormalAudioProviderReady,
  readTtsJob: readMiraFormalTtsJob,
  executeTts: (request) => executeMiraFormalTts(request),
  readTtsAsset: readMiraFormalTtsAsset,
  readAsrJob: readMiraFormalAsrJob,
  executeAsr: (request, transcriptEvidence) =>
    executeMiraFormalAsr(request, { transcriptEvidence }),
};

function sha256(value: string | Uint8Array): string {
  return createHash('sha256').update(value).digest('hex');
}

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, nested]) => [key, canonical(nested)]),
    );
  }
  return value;
}

function canonicalSha256(value: unknown): string {
  return sha256(JSON.stringify(canonical(value)));
}

export function miraFormalAudioClassroomContentSha256(stage: Stage, scenes: Scene[]): string {
  return canonicalSha256({ stage, scenes });
}

function speechActions(scene: Scene): Array<Action & { type: 'speech'; text: string }> {
  const actions = Array.isArray(scene.actions) ? scene.actions : [];
  const rawSpeech = actions.filter((action) => action.type === 'speech');
  const speech = rawSpeech.filter(
    (action): action is Action & { type: 'speech'; text: string } =>
      action.type === 'speech' && typeof action.text === 'string' && !!action.text.trim(),
  );
  if (
    rawSpeech.length !== speech.length ||
    speech.length < MINIMUM_SPEECH_PER_SCENE ||
    speech.length > MAXIMUM_SPEECH_PER_SCENE
  ) {
    throw new Error(`FORMAL_AUDIO_SPEECH_COUNT_INVALID:${scene.order}`);
  }
  return speech;
}

export function prepareMiraFormalSpeechText(
  value: string,
  subject: MiraFormalAudioSubject,
): string {
  const text = value.trim();
  if (subject !== 'chinese' || !text) return text;
  return text.replace(CHINESE_LATIN_TOKEN_PATTERN, (token) => {
    return CHINESE_PINYIN_SPOKEN_TOKENS[token.toLowerCase()] || token;
  });
}

function smallIntegerToSpokenChinese(value: string): string {
  const normalized = value.normalize('NFKC');
  if (normalized.length > 1 && normalized.startsWith('0')) {
    return [...normalized].map((digit) => CHINESE_DIGITS[Number(digit)]).join('');
  }
  const number = Number(normalized);
  if (number > 9_999) {
    return [...normalized].map((digit) => CHINESE_DIGITS[Number(digit)]).join('');
  }
  if (number < 10) return CHINESE_DIGITS[number];
  const units = [
    [1_000, '千'],
    [100, '百'],
    [10, '十'],
  ] as const;
  let remaining = number;
  const parts: string[] = [];
  let pendingZero = false;
  for (const [unit, label] of units) {
    const digit = Math.floor(remaining / unit);
    remaining %= unit;
    if (digit) {
      if (pendingZero) {
        parts.push('零');
        pendingZero = false;
      }
      if (!(unit === 10 && digit === 1 && parts.length === 0)) {
        parts.push(CHINESE_DIGITS[digit]);
      }
      parts.push(label);
    } else if (parts.length && remaining) {
      pendingZero = true;
    }
  }
  if (remaining) {
    if (pendingZero) parts.push('零');
    parts.push(CHINESE_DIGITS[remaining]);
  }
  return parts.join('');
}

export function prepareMiraFormalAsrComparisonText(
  value: string,
  subject: MiraFormalAudioSubject,
): string {
  let text = prepareMiraFormalSpeechText(value.normalize('NFKC'), subject);
  if (subject !== 'chinese' && subject !== 'math') return text;
  if (subject === 'math') {
    // A written fraction is read denominator-first. Do this before replacing
    // individual numbers or the slash would incorrectly become "除以".
    text = text.replace(/(?<![\d.])(\d+)\s*\/\s*(\d+)(?![\d.])/gu,
      (_match, numerator: string, denominator: string) => `${denominator}分之${numerator}`);
    text = text.replace(/(\d+(?:\.\d+)?)\s*%/gu, '百分之$1');
    // Decimal digits are read separately: .25 is 点二五, never 点二十五.
    text = text.replace(/(\d+)\.(\d+)/gu, (_match, whole: string, fraction: string) =>
      `${whole}点${[...fraction].map(digit => CHINESE_DIGITS[Number(digit)]).join('')}`);
    text = text.replace(/点(\d+)/gu, (_match, fraction: string) =>
      `点${[...fraction].map(digit => CHINESE_DIGITS[Number(digit)]).join('')}`);
  }
  text = text.replace(CHINESE_NUMBER_PATTERN, (number) => smallIntegerToSpokenChinese(number));
  if (subject === 'math') {
    // Denominator 100 has these two equivalent spoken forms; retain all other
    // fraction signatures so a changed denominator still fails validation.
    text = text.replaceAll('一百分之', '百分之');
    // Trailing decimal zeroes change the spelling, not the stated value.
    text = text.replace(/([零一二三四五六七八九十百千]+)点([零一二三四五六七八九]+)/gu,
      (_match, whole: string, fraction: string) => {
        const digits = fraction.replace(/零+$/u, '');
        return digits ? `${whole}点${digits}` : whole;
      });
  }
  text = text.replaceAll('+', '加').replaceAll('=', '等于');
  text = text.replaceAll('×', '乘').replaceAll('*', '乘');
  text = text.replaceAll('÷', '除以');
  const numberCharacters = `${CHINESE_DIGITS}十百千`;
  text = text.replace(
    new RegExp(`(?<=[${numberCharacters}])-(?=[${numberCharacters}])`, 'gu'),
    '减',
  );
  return text.replace(
    new RegExp(`(?<=[${numberCharacters}])/(?=[${numberCharacters}])`, 'gu'),
    '除以',
  );
}

export function normalizeMiraFormalAsrText(value: string): string {
  return [...value.normalize('NFKC').toLowerCase()]
    .filter((character) => /[\p{L}\p{N}]/u.test(character))
    .join('');
}

export function miraFormalAsrSimilarityBps(expected: string, actual: string): number {
  // Long otherwise identical sentences must not conceal a wrong fraction,
  // decimal or percentage behind the edit-distance threshold. Preserve order,
  // numerator/denominator and every significant digit; do not erase numbers.
  // Extract before removing punctuation: "一百，五分之三" contains a
  // fraction with denominator five, never the invented "一百五分之三".
  const mathValues = (text: string) => text.normalize('NFKC').match(
    /百分之[零一二两三四五六七八九十百千万亿]+(?:点[零一二三四五六七八九]+)?|[零一二两三四五六七八九十百千万亿]+分之[零一二两三四五六七八九十百千万亿]+|[零一二两三四五六七八九十百千万亿]+点[零一二三四五六七八九]+/gu,
  )?.map(token => token.replaceAll('两', '二')) ?? [];
  if (JSON.stringify(mathValues(expected)) !== JSON.stringify(mathValues(actual))) return 0;
  let left = normalizeMiraFormalAsrText(expected);
  let right = normalizeMiraFormalAsrText(actual);
  if (!left || !right) return 0;
  if (left.length < right.length) [left, right] = [right, left];
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let leftIndex = 1; leftIndex <= left.length; leftIndex += 1) {
    const current = [leftIndex];
    for (let rightIndex = 1; rightIndex <= right.length; rightIndex += 1) {
      current.push(
        Math.min(
          current[current.length - 1] + 1,
          previous[rightIndex] + 1,
          previous[rightIndex - 1] + (left[leftIndex - 1] === right[rightIndex - 1] ? 0 : 1),
        ),
      );
    }
    previous = current;
  }
  const distance = previous[previous.length - 1];
  const denominator = Math.max(left.length, right.length);
  return Math.max(0, Math.floor(((denominator - distance) * 10_000) / denominator));
}

export function buildLifecycleSegments(input: FormalAudioLifecycleInput): {
  classroomContentSha256: string;
  segments: LifecycleSegment[];
} {
  if (!IDENTIFIER.test(input.buildItemId)) {
    throw new Error('FORMAL_AUDIO_BUILD_ITEM_INVALID');
  }
  if (
    !IDENTIFIER.test(input.stage.id) ||
    input.scenes.length < MINIMUM_SCENE_COUNT ||
    input.scenes.length > MAXIMUM_SCENE_COUNT
  ) {
    throw new Error('FORMAL_AUDIO_CLASSROOM_INVALID');
  }
  const seenSceneIds = new Set<string>();
  const seenActionIds = new Set<string>();
  const segments: LifecycleSegment[] = [];
  for (const [sceneIndex, scene] of input.scenes.entries()) {
    if (scene.order !== sceneIndex || !IDENTIFIER.test(scene.id) || seenSceneIds.has(scene.id)) {
      throw new Error(`FORMAL_AUDIO_SCENE_INVALID:${sceneIndex}`);
    }
    seenSceneIds.add(scene.id);
    for (const action of speechActions(scene)) {
      const segmentOrdinal = segments.length;
      if (!IDENTIFIER.test(action.id) || seenActionIds.has(action.id)) {
        throw new Error(`FORMAL_AUDIO_ACTION_INVALID:${segmentOrdinal}`);
      }
      seenActionIds.add(action.id);
      const sourceText = action.text.trim();
      const text = prepareMiraFormalSpeechText(sourceText, input.subject);
      if (!sourceText || !text) throw new Error(`FORMAL_AUDIO_TEXT_INVALID:${segmentOrdinal}`);
      const textSha256 = sha256(text);
      const identity = `${input.buildItemId}:${segmentOrdinal}:${scene.id}:${action.id}:${MIRA_FORMAL_SPEECH_TEXT_POLICY_VERSION}:${textSha256}`;
      const identityDigest = sha256(identity);
      segments.push({
        // In formal runtime v3 this legacy field is the global speech segment
        // ordinal. Multiple consecutive entries may therefore share sceneId.
        sceneOrder: segmentOrdinal,
        sceneId: scene.id,
        actionId: action.id,
        narrationSegmentId: `formal_narration_${identityDigest.slice(0, 48)}`,
        sourceTextSha256: sha256(sourceText),
        text,
        textSha256,
        ttsRequestId: `formal_tts_${identityDigest.slice(0, 48)}`,
        asrRequestId: `formal_asr_${identityDigest.slice(0, 48)}`,
      });
    }
  }
  if (segments.length < MINIMUM_SEGMENT_COUNT || segments.length > MAXIMUM_SEGMENT_COUNT) {
    throw new Error('FORMAL_AUDIO_SEGMENT_COUNT_INVALID');
  }
  return {
    classroomContentSha256: miraFormalAudioClassroomContentSha256(input.stage, input.scenes),
    segments,
  };
}

function assertTtsRecord(
  record: MiraFormalTtsJob,
  request: MiraFormalTtsRequest,
  expectedVoiceId: 'Serena' | 'Ethan' | 'Jennifer',
): asserts record is MiraFormalTtsJob & {
  state: 'succeeded';
  audioSha256: string;
  mimeType: 'audio/wav';
  sizeBytes: number;
  // These are checked below. The legacy lifecycle cannot adopt an operator-only
  // CosyVoice record merely because the shared durable job type supports it.
  providerId: 'qwen-tts';
  modelId: 'qwen3-tts-flash';
  voiceId: FormalAudioLifecycleTtsReceipt['voiceId'];
} {
  if (
    record.requestSha256 !== canonicalSha256(request) ||
    record.requestId !== request.requestId ||
    record.classroomId !== request.classroomId ||
    record.classroomContentSha256 !== request.classroomContentSha256 ||
    record.subject !== request.subject ||
    record.teacherProfileId !== request.teacherProfileId ||
    record.teacherProfileVersion !== request.teacherProfileVersion ||
    record.teacherProfileSha256 !== request.teacherProfileSha256 ||
    record.teacherGender !== request.teacherGender ||
    record.sceneId !== request.sceneId ||
    record.sceneOrder !== request.sceneOrder ||
    record.actionId !== request.actionId ||
    record.narrationSegmentId !== request.narrationSegmentId ||
    record.textSha256 !== request.textSha256 ||
    record.state !== 'succeeded' ||
    !record.audioSha256 ||
    !SHA256.test(record.audioSha256) ||
    record.mimeType !== 'audio/wav' ||
    !Number.isSafeInteger(record.sizeBytes) ||
    !record.sizeBytes ||
    record.providerId !== 'qwen-tts' ||
    record.modelId !== 'qwen3-tts-flash' ||
    record.voiceId !== expectedVoiceId ||
    record.fallbackUsed !== false
  ) {
    throw new Error(`FORMAL_AUDIO_TTS_INCOMPLETE:${request.sceneOrder}:${record.state}`);
  }
}

function assertAsrRecord(
  record: MiraFormalAsrJob,
  request: MiraFormalAsrRequest,
): asserts record is MiraFormalAsrJob & {
  state: 'succeeded';
  transcriptSha256: string;
  normalizedTranscriptSha256: string;
  similarityBps: number;
} {
  const similarityBps = record.similarityBps;
  if (
    record.requestSha256 !== canonicalSha256(request) ||
    record.requestId !== request.requestId ||
    record.ttsRequestId !== request.ttsRequestId ||
    record.classroomId !== request.classroomId ||
    record.classroomContentSha256 !== request.classroomContentSha256 ||
    record.subject !== request.subject ||
    record.teacherProfileId !== request.teacherProfileId ||
    record.teacherProfileVersion !== request.teacherProfileVersion ||
    record.teacherProfileSha256 !== request.teacherProfileSha256 ||
    record.teacherGender !== request.teacherGender ||
    record.sceneId !== request.sceneId ||
    record.sceneOrder !== request.sceneOrder ||
    record.actionId !== request.actionId ||
    record.narrationSegmentId !== request.narrationSegmentId ||
    record.audioSha256 !== request.audioSha256 ||
    record.state !== 'succeeded' ||
    !record.transcriptSha256 ||
    !SHA256.test(record.transcriptSha256) ||
    !record.normalizedTranscriptSha256 ||
    !SHA256.test(record.normalizedTranscriptSha256) ||
    !Number.isSafeInteger(similarityBps) ||
    similarityBps === undefined ||
    similarityBps < MINIMUM_ASR_SIMILARITY_BPS ||
    similarityBps > 10_000 ||
    record.providerId !== 'qwen-asr' ||
    record.modelId !== 'qwen3-asr-flash' ||
    record.fallbackUsed !== false
  ) {
    throw new Error(`FORMAL_AUDIO_ASR_INCOMPLETE:${request.sceneOrder}:${record.state}`);
  }
}

export async function completeMiraFormalAudioLifecycle(
  input: FormalAudioLifecycleInput,
  dependencies: MiraFormalAudioLifecycleDependencies = defaultDependencies,
  options: MiraFormalAudioLifecycleOptions = {},
): Promise<MiraFormalAudioLifecycleReceipt> {
  const policy = getMiraFormalAudioRuntimePolicy();
  const subjectPolicy = policy.subjects[input.subject];
  if (!subjectPolicy) throw new Error('FORMAL_AUDIO_SUBJECT_INVALID');
  const teachers = (input.stage.generatedAgentConfigs || []).filter(
    (agent) => agent.role === 'teacher',
  );
  const teacher = teachers[0];
  const teacherVoiceConfig = teacher?.voiceConfig as
    | (NonNullable<typeof teacher.voiceConfig> & { modelId?: string })
    | undefined;
  if (
    teachers.length !== 1 ||
    teacher.name !== subjectPolicy.teacherName ||
    teacherVoiceConfig?.providerId !== policy.tts.providerId ||
    teacherVoiceConfig?.modelId !== policy.tts.modelId ||
    teacherVoiceConfig?.voiceId !== subjectPolicy.voiceId
  ) {
    throw new Error('FORMAL_AUDIO_TEACHER_CONTRACT_INVALID');
  }
  const { classroomContentSha256, segments } = buildLifecycleSegments(input);
  const expectedSegmentCount = segments.length;
  const savedComparisons = new Map<string, AsrComparisonRevalidation>();
  if (options.asrComparisonRevalidation) {
    const { readValidatedAsrComparison, normalizeAsrComparisonReferences } = await import('./mira-formal-asr-revalidation');
    const references = normalizeAsrComparisonReferences(options.asrComparisonRevalidation);
    if (references.some(reference => !segments.some(segment => segment.asrRequestId === reference.asrRequestId)))
      throw new Error('SAVED_ASR_COMPARISON_SEGMENT_MISSING');
    // Validate the whole set before the first missing segment can call a provider.
    for (const reference of references) savedComparisons.set(reference.asrRequestId,
      await readValidatedAsrComparison({ reference, stage: input.stage, scenes: input.scenes }));
  }
  let providerReady = false;
  const ensureProviderReady = () => {
    if (providerReady) return;
    dependencies.assertProviderReady();
    providerReady = true;
  };

  const completedSegments: MiraFormalAudioLifecycleSegmentReceipt[] = [];
  for (const segment of segments) {
    const identity = {
      classroomId: input.stage.id,
      classroomContentSha256,
      subject: input.subject,
      teacherProfileId: subjectPolicy.teacherProfileId,
      teacherProfileVersion: subjectPolicy.teacherProfileVersion,
      teacherProfileSha256: subjectPolicy.teacherProfileSha256,
      teacherGender: subjectPolicy.teacherGender,
      sceneId: segment.sceneId,
      sceneOrder: segment.sceneOrder,
      actionId: segment.actionId,
      narrationSegmentId: segment.narrationSegmentId,
    } as const;
    const ttsRequest: MiraFormalTtsRequest = {
      requestId: segment.ttsRequestId,
      ...identity,
      text: segment.text,
      textSha256: segment.textSha256,
    };
    let ttsRecord = await dependencies.readTtsJob(ttsRequest.requestId);
    if (!ttsRecord) {
      ensureProviderReady();
      ttsRecord = (await dependencies.executeTts(ttsRequest)).record;
    }
    assertTtsRecord(ttsRecord, ttsRequest, subjectPolicy.voiceId);
    const asset = await dependencies.readTtsAsset(ttsRequest.requestId);
    if (
      asset.record.requestSha256 !== ttsRecord.requestSha256 ||
      asset.bytes.byteLength !== ttsRecord.sizeBytes ||
      sha256(asset.bytes) !== ttsRecord.audioSha256
    ) {
      throw new Error(`FORMAL_AUDIO_TTS_ASSET_INVALID:${segment.sceneOrder}`);
    }
    await options.onProgress?.({
      phase: 'tts',
      completed: segment.sceneOrder + 1,
      total: expectedSegmentCount,
    });

    const asrRequest: MiraFormalAsrRequest = {
      requestId: segment.asrRequestId,
      ttsRequestId: ttsRequest.requestId,
      ...identity,
      audioSha256: ttsRecord.audioSha256,
    };
    const transcriptEvidence = (transcript: string): MiraFormalAsrTranscriptEvidence => {
      const expected = prepareMiraFormalAsrComparisonText(segment.text, input.subject);
      const actual = prepareMiraFormalAsrComparisonText(transcript, input.subject);
      return {
        normalizedTranscriptSha256: sha256(normalizeMiraFormalAsrText(actual)),
        similarityBps: miraFormalAsrSimilarityBps(expected, actual),
      };
    };
    let asrRecord = await dependencies.readAsrJob(asrRequest.requestId);
    if (!asrRecord) {
      ensureProviderReady();
      asrRecord = (await dependencies.executeAsr(asrRequest, transcriptEvidence)).record;
    }
    const comparisonRevalidation = savedComparisons.get(asrRecord.requestId);
    if (comparisonRevalidation) {
      if (qualitySha(asrRecord) !== comparisonRevalidation.source.asrRecordSha256)
        throw new Error('SAVED_ASR_COMPARISON_SOURCE_CHANGED');
      // This is a derived acceptance view only. The original ASR job and its
      // rejected score remain unchanged and are included in the final audit.
      asrRecord = {...asrRecord,
        normalizedTranscriptSha256:comparisonRevalidation.comparison.normalizedTranscriptSha256,
        similarityBps:comparisonRevalidation.comparison.similarityBps};
    }
    assertAsrRecord(asrRecord, asrRequest);
    await options.onProgress?.({
      phase: 'asr',
      completed: segment.sceneOrder + 1,
      total: expectedSegmentCount,
    });
    completedSegments.push({
      sceneOrder: segment.sceneOrder,
      sceneId: segment.sceneId,
      actionId: segment.actionId,
      narrationSegmentId: segment.narrationSegmentId,
      sourceTextSha256: segment.sourceTextSha256,
      textSha256: segment.textSha256,
      tts: {
        requestId: ttsRecord.requestId,
        requestSha256: ttsRecord.requestSha256,
        state: 'succeeded',
        audioSha256: ttsRecord.audioSha256,
        mimeType: 'audio/wav',
        sizeBytes: ttsRecord.sizeBytes,
        providerId: 'qwen-tts',
        modelId: 'qwen3-tts-flash',
        voiceId: ttsRecord.voiceId,
        fallbackUsed: false,
      },
      asr: {
        requestId: asrRecord.requestId,
        requestSha256: asrRecord.requestSha256,
        state: 'succeeded',
        transcriptSha256: asrRecord.transcriptSha256,
        normalizedTranscriptSha256: asrRecord.normalizedTranscriptSha256,
        similarityBps: asrRecord.similarityBps,
        providerId: 'qwen-asr',
        modelId: 'qwen3-asr-flash',
        fallbackUsed: false,
        ...(comparisonRevalidation ? {comparisonRevalidation} : {}),
      },
    });
  }

  if (completedSegments.length !== expectedSegmentCount) {
    throw new Error('FORMAL_AUDIO_SEGMENT_COUNT_INVALID');
  }
  const receiptWithoutHash = {
    schemaVersion: MIRA_FORMAL_AUDIO_LIFECYCLE_VERSION,
    status: 'succeeded' as const,
    buildItemId: input.buildItemId,
    classroomId: input.stage.id,
    classroomContentSha256,
    subject: input.subject,
    speechTextPolicyVersion: MIRA_FORMAL_SPEECH_TEXT_POLICY_VERSION,
    teacherProfile: {
      id: subjectPolicy.teacherProfileId,
      version: subjectPolicy.teacherProfileVersion,
      sha256: subjectPolicy.teacherProfileSha256,
      gender: subjectPolicy.teacherGender,
    },
    expectedSegmentCount,
    ttsSucceededCount: completedSegments.length,
    asrPassedCount: completedSegments.length,
    segments: completedSegments,
  };
  return {
    ...receiptWithoutHash,
    receiptSha256: canonicalSha256(receiptWithoutHash),
  };
}
