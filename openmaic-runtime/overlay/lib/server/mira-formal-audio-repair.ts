import { readCourseStorageFile, accessCourseStorageFile } from './course-storage-registry';
import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { qualitySha } from './mira-formal-quality-contract';
import { acquireFormalQualityLock } from './mira-formal-quality-lock';
import { writeJsonFileAtomic } from './classroom-storage';
import { readMiraFormalAsrJob, readMiraFormalTtsJob, readMiraFormalTtsAsset, executeMiraFormalTts, executeMiraFormalAsr,
  executeMiraEnglishRepairAsrDiagnostic, MIRA_ENGLISH_REPAIR_ASR_DIAGNOSTIC_POLICY,
  executeMiraEnglishMixedLanguageTts, executeMiraEnglishMixedLanguageAsr, MIRA_ENGLISH_MIXED_LANGUAGE_REPAIR_POLICY,
  MIRA_FORMAL_AUDIO_POLICY, type MiraFormalTtsRequest, type MiraFormalAsrRequest, type MiraFormalTtsJob, type MiraFormalAsrJob } from './mira-formal-audio';
import { prepareMiraFormalAsrComparisonText, normalizeMiraFormalAsrText, miraFormalAsrSimilarityBps } from './mira-formal-audio-lifecycle';
import { MIRA_FORMAL_MATH_TTS_PRONUNCIATION_POLICY, prepareMiraMathTtsPronunciation } from './mira-formal-math-pronunciation';
import { MIRA_FORMAL_ENGLISH_TTS_PRONUNCIATION_POLICY, prepareMiraEnglishTtsPronunciation,
  miraEnglishPronunciationProblem, miraEnglishPronunciationTermsPreserved } from './mira-formal-english-pronunciation';

const sha = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex');
const identityKeys = ['classroomId', 'classroomContentSha256', 'subject', 'teacherProfileId',
  'teacherProfileVersion', 'teacherProfileSha256', 'teacherGender', 'sceneId', 'sceneOrder',
  'actionId', 'narrationSegmentId'] as const;

export type PronunciationRepairRequest = {failedRepairTtsSha256: string; failedRepairAsrSha256: string};

const ENGLISH_REPAIR_POLICY = 'mira-english-pronunciation-repair.v1' as const;

async function readBoundTranscript(asr: MiraFormalAsrJob) {
  const root = process.env.MIRA_FORMAL_AUDIO_DATA_DIR || path.join(process.cwd(), 'data/formal-audio');
  const archive = JSON.parse(await readCourseStorageFile(path.join(root, 'transcripts', `${sha(asr.requestId)}.json`), 'utf8'));
  if (archive.requestId !== asr.requestId || archive.audioSha256 !== asr.audioSha256 ||
      typeof archive.transcript !== 'string' || archive.transcript.length > 64000 ||
      sha(archive.transcript) !== asr.transcriptSha256 || archive.transcriptSha256 !== asr.transcriptSha256)
    throw new Error('AUDIO_ENGLISH_PRONUNCIATION_TRANSCRIPT_NOT_PROVEN');
  return archive as {requestId: string; audioSha256: string; transcript: string; transcriptSha256: string};
}

/** This is an operator-only exception for an archived, specific misreading.
 * Original ASR scores stay intact; ordinary high-score audio remains ineligible. */
export async function readMiraEnglishPronunciationRepairEvidence(input: {
  asrRequestId: string; tts: MiraFormalTtsJob; asr: MiraFormalAsrJob; text: string;
}) {
  const {tts, asr, text} = input;
  if (!tts || !asr || tts.subject !== 'english' || asr.subject !== 'english' ||
      tts.state !== 'succeeded' || asr.state !== 'succeeded' ||
      tts.kind !== 'tts' || asr.kind !== 'asr' ||
      tts.providerId !== 'qwen-tts' || tts.modelId !== 'qwen3-tts-flash' || tts.fallbackUsed !== false ||
      asr.providerId !== 'qwen-asr' || asr.modelId !== 'qwen3-asr-flash' || asr.fallbackUsed !== false ||
      !Number.isSafeInteger(asr.similarityBps) || (asr.similarityBps ?? -1) < 0 || (asr.similarityBps ?? 10001) > 10000 ||
      asr.requestId !== input.asrRequestId || asr.ttsRequestId !== tts.requestId ||
      !/^[a-f0-9]{64}$/.test(tts.audioSha256 ?? '') || asr.audioSha256 !== tts.audioSha256 ||
      tts.textSha256 !== sha(text) || identityKeys.some(key => asr[key] !== tts[key]) ||
      'operatorRepair' in tts || 'operatorRepair' in asr || prepareMiraEnglishTtsPronunciation(text) === text)
    throw new Error('AUDIO_ENGLISH_PRONUNCIATION_SOURCE_NOT_PROVEN');
  const archive = await readBoundTranscript(asr);
  const problem = miraEnglishPronunciationProblem(text, archive.transcript);
  if (!problem) throw new Error('AUDIO_ENGLISH_PRONUNCIATION_PROBLEM_NOT_PROVEN');
  // The original immutable asset is retained after promotion. Read it by its
  // bound safe filename, not by a logical handle now pointing to a replacement.
  if (!tts.assetFileName || !/^[A-Za-z0-9._-]+\.wav$/.test(tts.assetFileName) ||
      path.basename(tts.assetFileName) !== tts.assetFileName || !tts.sizeBytes)
    throw new Error('AUDIO_ENGLISH_PRONUNCIATION_SOURCE_WAV_NOT_PROVEN');
  const root = process.env.MIRA_FORMAL_AUDIO_DATA_DIR || path.join(process.cwd(), 'data/formal-audio');
  const bytes = await readCourseStorageFile(path.join(root, 'assets', tts.assetFileName));
  if (bytes.length !== tts.sizeBytes || bytes.length > 16 * 1024 * 1024 || sha(bytes) !== tts.audioSha256)
    throw new Error('AUDIO_ENGLISH_PRONUNCIATION_SOURCE_WAV_NOT_PROVEN');
  return {policyVersion: ENGLISH_REPAIR_POLICY, problem,
    originalTtsSha256: qualitySha(tts), originalAsrSha256: qualitySha(asr),
    originalAudioSha256: tts.audioSha256, sourceTextSha256: sha(text),
    transcriptSha256: asr.transcriptSha256!, transcriptArchiveSha256: qualitySha(archive)};
}

function assertEnglishProviderInput(tts: MiraFormalTtsJob, text: string) {
  const spoken = prepareMiraEnglishTtsPronunciation(text);
  if (tts.subject !== 'english' || spoken === text) return;
  const policy = MIRA_FORMAL_AUDIO_POLICY.subjects.english;
  const expectedProviderRequest = {model: MIRA_FORMAL_AUDIO_POLICY.tts.modelId,
    input: {text: spoken, voice: policy.voiceId, language_type: policy.qwenLanguageType}, parameters: {rate: 0}};
  const proof = tts.providerPronunciation;
  if (!proof || proof.policyVersion !== MIRA_FORMAL_ENGLISH_TTS_PRONUNCIATION_POLICY ||
      tts.textSha256 !== sha(text) || proof.sourceTextSha256 !== sha(text) || proof.textSha256 !== sha(spoken) ||
      proof.characters !== Array.from(spoken).length || proof.providerBodySha256 !== qualitySha(expectedProviderRequest))
    throw new Error('AUDIO_ENGLISH_PRONUNCIATION_PROVIDER_INPUT_NOT_PROVEN');
}

/** The unchanged numeric threshold alone cannot detect the original 92.15%
 * misreading. Re-read the actual replacement transcript before promotion/use. */
export async function assertMiraEnglishPronunciationRepairResult(input: {
  text: string; tts: MiraFormalTtsJob; asr: MiraFormalAsrJob;
}) {
  const {text, tts, asr} = input;
  if (tts.subject !== 'english' || prepareMiraEnglishTtsPronunciation(text) === text) return;
  assertEnglishProviderInput(tts, text);
  if (tts.state !== 'succeeded' || asr.state !== 'succeeded' || asr.ttsRequestId !== tts.requestId ||
      asr.audioSha256 !== tts.audioSha256 || identityKeys.some(key => asr[key] !== tts[key]) ||
      !Number.isSafeInteger(asr.similarityBps) || (asr.similarityBps ?? 0) < 8500 || (asr.similarityBps ?? 10001) > 10000)
    throw new Error('AUDIO_ENGLISH_PRONUNCIATION_RESULT_NOT_PROVEN');
  const archive = await readBoundTranscript(asr);
  if ((!text.includes('减') && archive.transcript.includes('减')) ||
      !miraEnglishPronunciationTermsPreserved(text, archive.transcript))
    throw new Error('AUDIO_ENGLISH_PRONUNCIATION_RESULT_NOT_VERIFIED');
}

type EnglishRepairDiagnosticInput = {
  asrRequestId: string; classroomId: string; text: string; expectedOriginalAudioSha256: string;
};

function englishDiagnosticFolder(asrRequestId: string) {
  const root = process.env.MIRA_FORMAL_AUDIO_DATA_DIR || path.join(process.cwd(), 'data/formal-audio');
  return path.join(root, 'repairs', sha(asrRequestId), 'english-asr-diagnostic1');
}

async function verifiedEnglishTranscript(asr: MiraFormalAsrJob, text: string) {
  const archive = await readBoundTranscript(asr);
  const actual = prepareMiraFormalAsrComparisonText(archive.transcript, 'english');
  if (asr.normalizedTranscriptSha256 !== sha(normalizeMiraFormalAsrText(actual)) ||
      asr.similarityBps !== miraFormalAsrSimilarityBps(prepareMiraFormalAsrComparisonText(text, 'english'), actual))
    throw new Error('AUDIO_ENGLISH_DIAGNOSTIC_TRANSCRIPT_SCORE_CHANGED');
  return archive;
}

async function englishDiagnosticContext(input: EnglishRepairDiagnosticInput) {
  if (!/^formal_asr_[a-f0-9]{48}$/.test(input.asrRequestId) || !/^[a-f0-9]{64}$/.test(input.expectedOriginalAudioSha256))
    throw new Error('AUDIO_ENGLISH_DIAGNOSTIC_IDENTITY_INVALID');
  const folder = path.dirname(englishDiagnosticFolder(input.asrRequestId));
  const source = JSON.parse(await readCourseStorageFile(path.join(folder, 'source.json'), 'utf8'));
  // A short mixed-language repair that is still below the unchanged threshold
  // may diagnose its existing WAV once. This never authorizes another TTS.
  const mixedLowScore = source.policy === 'mira-single-narration-repair.v1' &&
    !source.englishPronunciationRepair && input.text.length <= 160 &&
    /[A-Za-z]/.test(input.text) && /\p{Script=Han}/u.test(input.text) &&
    prepareMiraEnglishTtsPronunciation(input.text) === input.text &&
    Number.isSafeInteger(source.asr?.similarityBps) && source.asr.similarityBps >= 0 && source.asr.similarityBps < 8500;
  if ((!mixedLowScore && (source.policy !== ENGLISH_REPAIR_POLICY || !source.englishPronunciationRepair)) ||
      source.asrRequestId !== input.asrRequestId || source.tts?.classroomId !== input.classroomId ||
      source.tts?.requestId !== input.asrRequestId.replace(/^formal_asr_/, 'formal_tts_') ||
      source.asr?.audioSha256 !== input.expectedOriginalAudioSha256 ||
      !Number.isSafeInteger(source.asr?.similarityBps) || (!mixedLowScore && source.asr.similarityBps < 8500))
    throw new Error('AUDIO_ENGLISH_DIAGNOSTIC_ORIGINAL_NOT_PROVEN');
  let originalEvidence;
  if (mixedLowScore) {
    const tts = source.tts as MiraFormalTtsJob, asr = source.asr as MiraFormalAsrJob;
    const identity = Object.fromEntries(identityKeys.map(key => [key, tts[key]]));
    if (tts.kind !== 'tts' || asr.kind !== 'asr' || tts.subject !== 'english' || asr.subject !== 'english' ||
        tts.state !== 'succeeded' || asr.state !== 'succeeded' ||
        tts.providerId !== 'qwen-tts' || tts.modelId !== 'qwen3-tts-flash' || tts.fallbackUsed !== false ||
        asr.providerId !== 'qwen-asr' || asr.modelId !== 'qwen3-asr-flash' || asr.fallbackUsed !== false ||
        asr.requestId !== input.asrRequestId || asr.ttsRequestId !== tts.requestId ||
        tts.audioSha256 !== asr.audioSha256 || tts.textSha256 !== sha(input.text) ||
        'operatorRepair' in tts || 'operatorRepair' in asr || asr.providerDiagnostic ||
        identityKeys.some(key => asr[key] !== tts[key]) ||
        tts.requestSha256 !== qualitySha({...identity, requestId: tts.requestId, text: input.text, textSha256: sha(input.text)}) ||
        asr.requestSha256 !== qualitySha({...identity, requestId: asr.requestId, ttsRequestId: tts.requestId, audioSha256: tts.audioSha256}) ||
        !tts.assetFileName || !/^[A-Za-z0-9._-]+\.wav$/.test(tts.assetFileName))
      throw new Error('AUDIO_ENGLISH_MIXED_DIAGNOSTIC_ORIGINAL_NOT_PROVEN');
    const archive = await verifiedEnglishTranscript(asr, input.text);
    const root = process.env.MIRA_FORMAL_AUDIO_DATA_DIR || path.join(process.cwd(), 'data/formal-audio');
    const bytes = await readCourseStorageFile(path.join(root, 'assets', tts.assetFileName));
    if (bytes.length !== tts.sizeBytes || bytes.length > 16 * 1024 * 1024 || sha(bytes) !== tts.audioSha256)
      throw new Error('AUDIO_ENGLISH_MIXED_DIAGNOSTIC_ORIGINAL_WAV_CHANGED');
    originalEvidence = {policyVersion: 'mira.english.mixed-low-score-repair-source.v1',
      originalTtsSha256: qualitySha(tts), originalAsrSha256: qualitySha(asr),
      originalAudioSha256: tts.audioSha256, transcriptArchiveSha256: qualitySha(archive)};
  } else {
    originalEvidence = await readMiraEnglishPronunciationRepairEvidence({asrRequestId: input.asrRequestId,
      tts: source.tts, asr: source.asr, text: input.text});
  }
  if (!mixedLowScore && qualitySha(originalEvidence) !== qualitySha(source.englishPronunciationRepair))
    throw new Error('AUDIO_ENGLISH_DIAGNOSTIC_ORIGINAL_CHANGED');
  const tts = await readMiraFormalTtsJob(`${source.tts.requestId}.repair1`);
  const priorAsr = await readMiraFormalAsrJob(`${input.asrRequestId}.repair1`);
  if (!tts || !priorAsr || tts.requestId !== `${source.tts.requestId}.repair1` ||
      priorAsr.requestId !== `${input.asrRequestId}.repair1` ||
      tts.kind !== 'tts' || priorAsr.kind !== 'asr' || tts.state !== 'succeeded' || priorAsr.state !== 'succeeded' ||
      tts.providerId !== 'qwen-tts' || tts.modelId !== 'qwen3-tts-flash' || tts.fallbackUsed !== false ||
      priorAsr.providerId !== 'qwen-asr' || priorAsr.modelId !== 'qwen3-asr-flash' || priorAsr.fallbackUsed !== false ||
      priorAsr.ttsRequestId !== tts.requestId || priorAsr.audioSha256 !== tts.audioSha256 ||
      !Number.isSafeInteger(priorAsr.similarityBps) || (priorAsr.similarityBps ?? -1) < 0 ||
      (mixedLowScore ? priorAsr.similarityBps! >= 8500 : priorAsr.similarityBps! < 8500) ||
      (priorAsr.similarityBps ?? 10001) > 10000 || priorAsr.providerDiagnostic ||
      'operatorRepair' in tts || 'operatorRepair' in priorAsr ||
      identityKeys.some(key => tts[key] !== source.tts[key] || priorAsr[key] !== source.tts[key]))
    throw new Error('AUDIO_ENGLISH_DIAGNOSTIC_REPAIR_NOT_PROVEN');
  assertEnglishProviderInput(tts, input.text);
  const identity = Object.fromEntries(identityKeys.map(key => [key, tts[key]]));
  if (tts.requestSha256 !== qualitySha({...identity, requestId: tts.requestId, text: input.text, textSha256: sha(input.text)}) ||
      priorAsr.requestSha256 !== qualitySha({...identity, requestId: priorAsr.requestId, ttsRequestId: tts.requestId, audioSha256: tts.audioSha256}))
    throw new Error('AUDIO_ENGLISH_DIAGNOSTIC_REPAIR_REQUEST_CHANGED');
  const archive = await verifiedEnglishTranscript(priorAsr, input.text);
  if (miraEnglishPronunciationTermsPreserved(input.text, archive.transcript))
    throw new Error('AUDIO_ENGLISH_DIAGNOSTIC_STRICT_TERMS_DID_NOT_FAIL');
  const asset = await readMiraFormalTtsAsset(tts.requestId);
  if (qualitySha(asset.record) !== qualitySha(tts) || sha(asset.bytes) !== tts.audioSha256)
    throw new Error('AUDIO_ENGLISH_DIAGNOSTIC_REPAIR_WAV_CHANGED');
  const evidence = {policyVersion: MIRA_ENGLISH_REPAIR_ASR_DIAGNOSTIC_POLICY,
    ...(mixedLowScore ? {sourceKind: 'mixed_language_low_score_repair' as const} : {}),
    originalAsrRequestId: input.asrRequestId, sourceSha256: qualitySha(source),
    originalPronunciationEvidenceSha256: qualitySha(originalEvidence), sourceTextSha256: sha(input.text),
    repairTtsSha256: qualitySha(tts), repairAsrSha256: qualitySha(priorAsr),
    repairAudioSha256: tts.audioSha256!, repairTranscriptArchiveSha256: qualitySha(archive)};
  return {evidence, tts, priorAsr, bytes: asset.bytes};
}

/** Prepare is read-only and cannot create a diagnostic dispatch or promotion. */
export async function readMiraEnglishRepairAsrDiagnosticSource(input: EnglishRepairDiagnosticInput) {
  return (await englishDiagnosticContext(input)).evidence;
}

/** One distinct ASR job on the already paid repair WAV; no TTS or hints. */
export async function diagnoseMiraEnglishRepairAsr(input: EnglishRepairDiagnosticInput) {
  const context = await englishDiagnosticContext(input);
  const folder = englishDiagnosticFolder(input.asrRequestId);
  await fs.mkdir(folder, {recursive: true, mode: 0o700});
  const lock = await acquireFormalQualityLock(path.join(folder, 'diagnostic.lock'));
  try {
    const sourcePath = path.join(folder, 'source.json');
    try {
      if (qualitySha(JSON.parse(await readCourseStorageFile(sourcePath, 'utf8'))) !== qualitySha(context.evidence))
        throw new Error('AUDIO_ENGLISH_DIAGNOSTIC_SOURCE_CHANGED');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      await writeJsonFileAtomic(sourcePath, context.evidence);
    }
    const identity = Object.fromEntries(identityKeys.map(key => [key, context.tts[key]]));
    const request = {...identity, requestId: `${input.asrRequestId}.repair1.diagnostic1`,
      ttsRequestId: context.tts.requestId, audioSha256: context.tts.audioSha256!} as MiraFormalAsrRequest;
    const result = await executeMiraEnglishRepairAsrDiagnostic(request, qualitySha(context.evidence), {
      transcriptEvidence: transcript => {
        const actual = prepareMiraFormalAsrComparisonText(transcript, 'english');
        return {normalizedTranscriptSha256: sha(normalizeMiraFormalAsrText(actual)),
          similarityBps: miraFormalAsrSimilarityBps(prepareMiraFormalAsrComparisonText(input.text, 'english'), actual)};
      },
    });
    const receipt = {policyVersion: MIRA_ENGLISH_REPAIR_ASR_DIAGNOSTIC_POLICY, source: context.evidence, asr: result.record};
    // Retain failed/ambiguous results too. The fixed job ID never grants a retry.
    await writeJsonFileAtomic(path.join(folder, 'receipt.json'), receipt);
    await readMiraEnglishRepairAsrDiagnostic({...input, receiptSha256: qualitySha(receipt)});
    return {diagnosticAsrRequestId: result.record.requestId, receiptSha256: qualitySha(receipt),
      similarityBps: result.record.similarityBps};
  } finally { await lock.release(); }
}

/** Adoption and completion re-read all source/WAV/transcript/provider proofs. */
export async function readMiraEnglishRepairAsrDiagnostic(input: EnglishRepairDiagnosticInput & {receiptSha256: string}) {
  return readEnglishRepairAsrDiagnostic(input);
}

async function readEnglishRepairAsrDiagnostic(input: EnglishRepairDiagnosticInput & {receiptSha256: string}, rejectedMixed = false) {
  if (!/^[a-f0-9]{64}$/.test(input.receiptSha256)) throw new Error('AUDIO_ENGLISH_DIAGNOSTIC_RECEIPT_INVALID');
  const {evidence, tts, priorAsr, bytes} = await englishDiagnosticContext(input);
  const folder = englishDiagnosticFolder(input.asrRequestId);
  const receipt = JSON.parse(await readCourseStorageFile(path.join(folder, 'receipt.json'), 'utf8'));
  const savedSource = JSON.parse(await readCourseStorageFile(path.join(folder, 'source.json'), 'utf8'));
  const asr = await readMiraFormalAsrJob(`${input.asrRequestId}.repair1.diagnostic1`);
  if (qualitySha(receipt) !== input.receiptSha256 || receipt.policyVersion !== MIRA_ENGLISH_REPAIR_ASR_DIAGNOSTIC_POLICY ||
      qualitySha(receipt.source) !== qualitySha(evidence) || qualitySha(savedSource) !== qualitySha(evidence) ||
      !asr || qualitySha(receipt.asr) !== qualitySha(asr) || asr.requestId !== `${input.asrRequestId}.repair1.diagnostic1` ||
      asr.kind !== 'asr' || asr.providerId !== 'qwen-asr' || asr.modelId !== 'qwen3-asr-flash' || asr.fallbackUsed !== false ||
      'operatorRepair' in asr)
    throw new Error('AUDIO_ENGLISH_DIAGNOSTIC_RECEIPT_NOT_PROVEN');
  const identity = Object.fromEntries(identityKeys.map(key => [key, tts[key]]));
  const request = {...identity, requestId: asr.requestId, ttsRequestId: tts.requestId, audioSha256: tts.audioSha256};
  const diagnosticProfile = {policyVersion: MIRA_ENGLISH_REPAIR_ASR_DIAGNOSTIC_POLICY, sourceEvidenceSha256: qualitySha(evidence)};
  const providerRequest = {model: 'qwen3-asr-flash', input: {messages: [{role: 'user', content: [
    {audio: `data:audio/wav;base64,${Buffer.from(bytes).toString('base64')}`},
  ]}]}, parameters: {asr_options: {}}};
  if (asr.requestSha256 !== qualitySha({logicalRequest: request, diagnosticProfile}) ||
      qualitySha(asr.providerDiagnostic) !== qualitySha({...diagnosticProfile, providerBodySha256: qualitySha(providerRequest)}))
    throw new Error('AUDIO_ENGLISH_DIAGNOSTIC_PROVIDER_INPUT_NOT_PROVEN');
  if (asr.state !== 'succeeded') throw new Error('AUDIO_ENGLISH_DIAGNOSTIC_NOT_SUCCEEDED');
  const archive = await verifiedEnglishTranscript(asr, input.text);
  if (rejectedMixed) {
    if (evidence.sourceKind !== 'mixed_language_low_score_repair' || (asr.similarityBps ?? 10000) >= 8500)
      throw new Error('AUDIO_ENGLISH_LANGUAGE_REPAIR_DIAGNOSTIC_NOT_REJECTED');
    return {tts, asr, priorAsr, receipt};
  }
  if (evidence.sourceKind === 'mixed_language_low_score_repair') {
    const han = (text: string) => (text.match(/\p{Script=Han}/gu) ?? []).join('');
    if ((asr.similarityBps ?? 0) < 8500 || !miraEnglishPronunciationTermsPreserved(input.text, archive.transcript) ||
        han(input.text) !== han(archive.transcript))
      throw new Error('AUDIO_ENGLISH_MIXED_DIAGNOSTIC_RESULT_NOT_VERIFIED');
  }
  await assertMiraEnglishPronunciationRepairResult({text: input.text, tts, asr});
  return {tts, asr, priorAsr, receipt};
}

async function englishLanguageRepairSource(input: EnglishRepairDiagnosticInput) {
  const context = await englishDiagnosticContext(input);
  if (context.evidence.sourceKind !== 'mixed_language_low_score_repair')
    throw new Error('AUDIO_ENGLISH_LANGUAGE_REPAIR_SOURCE_INVALID');
  const diagnosticReceipt = JSON.parse(await readCourseStorageFile(path.join(englishDiagnosticFolder(input.asrRequestId), 'receipt.json'), 'utf8'));
  const failed = await readEnglishRepairAsrDiagnostic({...input, receiptSha256: qualitySha(diagnosticReceipt)}, true);
  const parent = path.dirname(englishDiagnosticFolder(input.asrRequestId));
  const original = JSON.parse(await readCourseStorageFile(path.join(parent, 'source.json'), 'utf8'));
  const evidence = {policyVersion: MIRA_ENGLISH_MIXED_LANGUAGE_REPAIR_POLICY,
    source: context.evidence, failedDiagnosticReceiptSha256: qualitySha(failed.receipt),
    originalTts: original.tts as MiraFormalTtsJob, originalAsr: original.asr as MiraFormalAsrJob,
    unchangedTextSha256: sha(input.text)};
  return {evidence, parent, folder: path.join(parent, 'language1')};
}

/** Read-only preflight for one new synthesis strategy after proven ASR failures. */
export async function readMiraEnglishLanguageRepairSource(input: EnglishRepairDiagnosticInput) {
  return (await englishLanguageRepairSource(input)).evidence;
}

async function englishLanguageRepairResult(input: EnglishRepairDiagnosticInput) {
  const context = await englishLanguageRepairSource(input);
  const saved = JSON.parse(await readCourseStorageFile(path.join(context.folder, 'source.json'), 'utf8'));
  if (qualitySha(saved) !== qualitySha(context.evidence)) throw new Error('AUDIO_ENGLISH_LANGUAGE_REPAIR_SOURCE_CHANGED');
  const tts = await readMiraFormalTtsJob(`${context.evidence.originalTts.requestId}.language1`);
  const asr = await readMiraFormalAsrJob(`${input.asrRequestId}.language1`);
  if (!tts || !asr || tts.state !== 'succeeded' || asr.state !== 'succeeded' ||
      tts.providerId !== 'qwen-tts' || tts.modelId !== 'qwen3-tts-flash' || tts.fallbackUsed !== false ||
      asr.providerId !== 'qwen-asr' || asr.modelId !== 'qwen3-asr-flash' || asr.fallbackUsed !== false ||
      tts.textSha256 !== sha(input.text) || asr.audioSha256 !== tts.audioSha256 || asr.ttsRequestId !== tts.requestId ||
      identityKeys.some(key => tts[key] !== context.evidence.originalTts[key] || asr[key] !== tts[key]))
    throw new Error('AUDIO_ENGLISH_LANGUAGE_REPAIR_RESULT_INVALID');
  const identity = Object.fromEntries(identityKeys.map(key => [key, tts[key]]));
  const profile = {policyVersion: MIRA_ENGLISH_MIXED_LANGUAGE_REPAIR_POLICY, sourceEvidenceSha256: qualitySha(context.evidence)};
  const ttsRequest = {...identity, requestId: tts.requestId, text: input.text, textSha256: sha(input.text)};
  const asrRequest = {...identity, requestId: asr.requestId, ttsRequestId: tts.requestId, audioSha256: tts.audioSha256};
  const ttsBody = {model: 'qwen3-tts-flash', input: {text: input.text, voice: 'Jennifer', language_type: 'Auto'}, parameters: {rate: 0}};
  const asset = await readMiraFormalTtsAsset(tts.requestId);
  const asrBody = {model:'qwen3-asr-flash',input:{messages:[{role:'user',content:[
    {audio:`data:audio/wav;base64,${Buffer.from(asset.bytes).toString('base64')}`},
  ]}]},parameters:{asr_options:{}}};
  if (tts.requestSha256 !== qualitySha({logicalRequest:ttsRequest,languageRepairProfile:profile}) ||
      asr.requestSha256 !== qualitySha({logicalRequest:asrRequest,diagnosticProfile:profile}) ||
      qualitySha(tts.providerLanguageRepair) !== qualitySha({...profile,providerBodySha256:qualitySha(ttsBody)}) ||
      qualitySha(asr.providerDiagnostic) !== qualitySha({...profile,providerBodySha256:qualitySha(asrBody)}) ||
      qualitySha(asset.record) !== qualitySha(tts))
    throw new Error('AUDIO_ENGLISH_LANGUAGE_REPAIR_PROVIDER_INPUT_CHANGED');
  const archive = await verifiedEnglishTranscript(asr,input.text);
  const han=(text:string)=>(text.match(/\p{Script=Han}/gu)??[]).join('');
  if ((asr.similarityBps??0)<8500 || !miraEnglishPronunciationTermsPreserved(input.text,archive.transcript) ||
      han(input.text)!==han(archive.transcript)) throw new Error('AUDIO_ENGLISH_LANGUAGE_REPAIR_NOT_VERIFIED');
  const audit = {policy:MIRA_ENGLISH_MIXED_LANGUAGE_REPAIR_POLICY,sourceEvidenceSha256:qualitySha(context.evidence),
    originalTtsSha256:qualitySha(context.evidence.originalTts),originalAsrSha256:qualitySha(context.evidence.originalAsr),
    originalAudioSha256:input.expectedOriginalAudioSha256,physicalTtsRequestId:tts.requestId,physicalAsrRequestId:asr.requestId};
  const promotedTts={...tts,requestId:context.evidence.originalTts.requestId,
    requestSha256:context.evidence.originalTts.requestSha256,createdAt:context.evidence.originalTts.createdAt,operatorRepair:audit};
  const promotedAsr={...asr,requestId:input.asrRequestId,ttsRequestId:context.evidence.originalTts.requestId,
    requestSha256:qualitySha({...asrRequest,requestId:input.asrRequestId,ttsRequestId:context.evidence.originalTts.requestId}),
    createdAt:context.evidence.originalAsr.createdAt,operatorRepair:audit};
  return {...context,journal:{...audit,tts:promotedTts,asr:promotedAsr},tts,asr};
}

export async function repairMiraEnglishMixedLanguageAudio(input: EnglishRepairDiagnosticInput) {
  const context=await englishLanguageRepairSource(input);
  await fs.mkdir(context.folder,{recursive:true,mode:0o700});
  const lock=await acquireFormalQualityLock(path.join(context.folder,'repair.lock'));
  try {
    const file=path.join(context.folder,'source.json');
    try { if(qualitySha(JSON.parse(await readCourseStorageFile(file,'utf8')))!==qualitySha(context.evidence))
      throw new Error('AUDIO_ENGLISH_LANGUAGE_REPAIR_SOURCE_CHANGED'); }
    catch(error) { if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;
      await writeJsonFileAtomic(file,context.evidence); }
    const identity=Object.fromEntries(identityKeys.map(key=>[key,context.evidence.originalTts[key]]));
    const ttsRequest={...identity,requestId:`${context.evidence.originalTts.requestId}.language1`,text:input.text,textSha256:sha(input.text)};
    const tts=(await executeMiraEnglishMixedLanguageTts(ttsRequest,qualitySha(context.evidence))).record;
    if(tts.state!=='succeeded'||!tts.audioSha256)throw new Error('AUDIO_ENGLISH_LANGUAGE_REPAIR_TTS_NOT_SUCCEEDED');
    await executeMiraEnglishMixedLanguageAsr({...identity,requestId:`${input.asrRequestId}.language1`,ttsRequestId:tts.requestId,
      audioSha256:tts.audioSha256},qualitySha(context.evidence),{transcriptEvidence:transcript=>{
        const actual=prepareMiraFormalAsrComparisonText(transcript,'english');
        return {normalizedTranscriptSha256:sha(normalizeMiraFormalAsrText(actual)),
          similarityBps:miraFormalAsrSimilarityBps(prepareMiraFormalAsrComparisonText(input.text,'english'),actual)};
      }});
    const result=await englishLanguageRepairResult(input);
    await writeJsonFileAtomic(path.join(context.folder,'promotion.json'),result.journal);
    const root=process.env.MIRA_FORMAL_AUDIO_DATA_DIR||path.join(process.cwd(),'data/formal-audio');
    for(const [kind,original,promoted] of [['tts',context.evidence.originalTts,result.journal.tts],['asr',context.evidence.originalAsr,result.journal.asr]] as const){
      const file=path.join(root,'jobs',kind,`${sha(promoted.requestId)}.json`);
      const current=JSON.parse(await readCourseStorageFile(file,'utf8'));
      if(qualitySha(current)!==qualitySha(original)&&qualitySha(current)!==qualitySha(promoted))
        throw new Error('AUDIO_ENGLISH_LANGUAGE_REPAIR_PROMOTION_CHANGED');
      await writeJsonFileAtomic(file,promoted);
    }
    return {asrRequestId:input.asrRequestId,receiptSha256:qualitySha(result.journal),
      audioSha256:result.tts.audioSha256,similarityBps:result.asr.similarityBps,repairKind:'language1'};
  } finally {await lock.release();}
}

export async function readMiraEnglishLanguageRepairPromotion(input: EnglishRepairDiagnosticInput & {receiptSha256:string}) {
  const result=await englishLanguageRepairResult(input);
  const saved=JSON.parse(await readCourseStorageFile(path.join(result.folder,'promotion.json'),'utf8'));
  if(qualitySha(saved)!==input.receiptSha256||qualitySha(result.journal)!==input.receiptSha256||
      qualitySha(await readMiraFormalTtsJob(result.journal.tts.requestId))!==qualitySha(result.journal.tts)||
      qualitySha(await readMiraFormalAsrJob(input.asrRequestId))!==qualitySha(result.journal.asr))
    throw new Error('AUDIO_ENGLISH_LANGUAGE_REPAIR_PROMOTION_CHANGED');
  return {sourceSha256:qualitySha(result.evidence)};
}

/** Only a proven old-input pronunciation failure gets the fixed new lane. */
export async function readMiraPronunciationRepairEvidence(input: {
  asrRequestId: string; tts: MiraFormalTtsJob; asr: MiraFormalAsrJob; text: string;
  expected: PronunciationRepairRequest;
}) {
  const {tts: originalTts, asr: originalAsr, expected} = input;
  const pronunciation = prepareMiraMathTtsPronunciation(input.text);
  if (!expected || Object.keys(expected).sort().join(',') !== 'failedRepairAsrSha256,failedRepairTtsSha256' ||
      ![expected.failedRepairTtsSha256, expected.failedRepairAsrSha256].every(value => /^[a-f0-9]{64}$/.test(value)) ||
      !originalTts || !originalAsr || originalTts.subject !== 'math' || originalAsr.subject !== 'math' ||
      originalTts.state !== 'succeeded' || originalAsr.state !== 'succeeded' ||
      !Number.isSafeInteger(originalAsr.similarityBps) || (originalAsr.similarityBps ?? -1) < 0 || (originalAsr.similarityBps ?? 10000) >= 8500 ||
      originalAsr.requestId !== input.asrRequestId || originalAsr.ttsRequestId !== originalTts.requestId ||
      originalAsr.audioSha256 !== originalTts.audioSha256 || originalTts.textSha256 !== sha(input.text) ||
      pronunciation === input.text || 'operatorRepair' in originalTts || 'operatorRepair' in originalAsr)
    throw new Error('AUDIO_PRONUNCIATION_REPAIR_SOURCE_INVALID');
  const root = process.env.MIRA_FORMAL_AUDIO_DATA_DIR || path.join(process.cwd(), 'data/formal-audio');
  const folder = path.join(root, 'repairs', sha(input.asrRequestId));
  const failedRepairSource = JSON.parse(await readCourseStorageFile(path.join(folder, 'source.json'), 'utf8'));
  const failedRepairTts = await readMiraFormalTtsJob(`${originalTts.requestId}.repair1`);
  const failedRepairAsr = await readMiraFormalAsrJob(`${input.asrRequestId}.repair1`);
  if (failedRepairSource.policy !== 'mira-single-narration-repair.v1' ||
      qualitySha(failedRepairSource.tts) !== qualitySha(originalTts) || qualitySha(failedRepairSource.asr) !== qualitySha(originalAsr) ||
      !failedRepairTts || !failedRepairAsr || qualitySha(failedRepairTts) !== expected.failedRepairTtsSha256 ||
      qualitySha(failedRepairAsr) !== expected.failedRepairAsrSha256 ||
      failedRepairTts.requestId !== `${originalTts.requestId}.repair1` || failedRepairAsr.requestId !== `${input.asrRequestId}.repair1` ||
      failedRepairTts.state !== 'succeeded' || failedRepairAsr.state !== 'succeeded' ||
      !Number.isSafeInteger(failedRepairAsr.similarityBps) || (failedRepairAsr.similarityBps ?? -1) < 0 || (failedRepairAsr.similarityBps ?? 10000) >= 8500 ||
      failedRepairTts.kind !== 'tts' || failedRepairAsr.kind !== 'asr' ||
      failedRepairTts.providerId !== 'qwen-tts' || failedRepairTts.modelId !== 'qwen3-tts-flash' || failedRepairTts.fallbackUsed !== false ||
      failedRepairAsr.providerId !== 'qwen-asr' || failedRepairAsr.modelId !== 'qwen3-asr-flash' || failedRepairAsr.fallbackUsed !== false ||
      failedRepairTts.textSha256 !== originalTts.textSha256 || failedRepairAsr.ttsRequestId !== failedRepairTts.requestId ||
      failedRepairAsr.audioSha256 !== failedRepairTts.audioSha256 ||
      identityKeys.some(key => failedRepairTts[key] !== originalTts[key] || failedRepairAsr[key] !== originalTts[key]) ||
      failedRepairTts.providerPronunciation?.textSha256 === sha(pronunciation))
    throw new Error('AUDIO_PRONUNCIATION_FAILED_REPAIR_NOT_PROVEN');
  try { await accessCourseStorageFile(path.join(folder, 'promotion.json')); throw new Error('AUDIO_PRONUNCIATION_REPAIR_ALREADY_PROMOTED'); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  const asset = await readMiraFormalTtsAsset(failedRepairTts.requestId);
  if (qualitySha(asset.record) !== qualitySha(failedRepairTts)) throw new Error('AUDIO_PRONUNCIATION_FAILED_ASSET_CHANGED');
  for (const asr of [originalAsr, failedRepairAsr]) {
    const archive = JSON.parse(await readCourseStorageFile(path.join(root, 'transcripts', `${sha(asr.requestId)}.json`), 'utf8'));
    if (archive.requestId !== asr.requestId || archive.audioSha256 !== asr.audioSha256 ||
        sha(archive.transcript) !== asr.transcriptSha256 || archive.transcriptSha256 !== asr.transcriptSha256 ||
        miraFormalAsrSimilarityBps(prepareMiraFormalAsrComparisonText(input.text, 'math'),
          prepareMiraFormalAsrComparisonText(archive.transcript, 'math')) >= 8500)
      throw new Error('AUDIO_PRONUNCIATION_FAILED_TRANSCRIPT_NOT_PROVEN');
  }
  return {...expected, policyVersion: MIRA_FORMAL_MATH_TTS_PRONUNCIATION_POLICY,
    failedRepairSourceSha256: qualitySha(failedRepairSource), failedRepairSource, failedRepairTts, failedRepairAsr};
}

/** One explicit operator repair of a known bad narration segment. Canonical job
 * IDs remain logical handles; physical replacement dispatches have .repair1 IDs.
 * Both original records and child records are retained, with a promotion journal.
 * Normal TTS/ASR APIs remain no-retry; failed/ambiguous repair children cannot be rerun. */
export async function repairMiraFormalAudioSegment(input: {
  asrRequestId: string; classroomId: string; text: string; expectedOriginalAudioSha256: string | null;
  ttsRequestId?: string; expectedOriginalTtsRequestSha256?: string;
  pronunciationRepair?: PronunciationRepairRequest;
  englishRepairAsrDiagnostic?: {receiptSha256: string};
}) {
  if (!/^[A-Za-z0-9._:-]{1,128}$/.test(input.asrRequestId)
      || (input.expectedOriginalAudioSha256 !== null && !/^[a-f0-9]{64}$/.test(input.expectedOriginalAudioSha256)))
    throw new Error('AUDIO_REPAIR_IDENTITY_INVALID');
  if (input.englishRepairAsrDiagnostic && (input.pronunciationRepair || input.ttsRequestId ||
      !input.expectedOriginalAudioSha256 ||
      Object.keys(input.englishRepairAsrDiagnostic).join(',') !== 'receiptSha256' ||
      !/^[a-f0-9]{64}$/.test(input.englishRepairAsrDiagnostic.receiptSha256)))
    throw new Error('AUDIO_ENGLISH_DIAGNOSTIC_ADOPTION_INVALID');
  const root = process.env.MIRA_FORMAL_AUDIO_DATA_DIR || path.join(process.cwd(), 'data/formal-audio');
  const kind = input.pronunciationRepair ? 'pronunciation1' : 'repair1';
  const parentFolder = path.join(root, 'repairs', sha(input.asrRequestId));
  const folder = kind === 'pronunciation1' ? path.join(parentFolder, kind) : parentFolder;
  await fs.mkdir(folder, { recursive: true, mode: 0o700 });
  const lock = await acquireFormalQualityLock(path.join(folder, 'repair.lock'));
  try {
    const sourcePath = path.join(folder, 'source.json');
    let source;
    try { source = JSON.parse(await readCourseStorageFile(sourcePath, 'utf8')); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      const asr = await readMiraFormalAsrJob(input.asrRequestId);
      const tts = await readMiraFormalTtsJob(asr?.ttsRequestId ?? input.ttsRequestId ?? '');
      const knownBadAudio = asr && tts && asr.state === 'succeeded' && tts.state === 'succeeded'
        && asr.similarityBps !== undefined && asr.similarityBps < 8500
        && asr.audioSha256 === input.expectedOriginalAudioSha256 && tts.audioSha256 === asr.audioSha256
        && asr.classroomId === input.classroomId;
      const failedTts = !asr && tts && ['failed', 'ambiguous'].includes(tts.state)
        && input.expectedOriginalAudioSha256 === null && !tts.audioSha256
        && tts.requestSha256 === input.expectedOriginalTtsRequestSha256
        && input.asrRequestId === tts.requestId.replace(/^formal_tts_/, 'formal_asr_');
      const englishPronunciationRepair = !input.pronunciationRepair && !knownBadAudio && asr && tts &&
        tts.subject === 'english' && prepareMiraEnglishTtsPronunciation(input.text) !== input.text &&
        asr.audioSha256 === input.expectedOriginalAudioSha256 && asr.classroomId === input.classroomId
        ? await readMiraEnglishPronunciationRepairEvidence({asrRequestId: input.asrRequestId, tts, asr, text: input.text}) : undefined;
      if (!tts || (!knownBadAudio && !failedTts && !englishPronunciationRepair) || tts.classroomId !== input.classroomId
          || tts.textSha256 !== sha(input.text)) throw new Error('AUDIO_REPAIR_SOURCE_NOT_PROVEN');
      const pronunciationRepair = input.pronunciationRepair
        ? await readMiraPronunciationRepairEvidence({asrRequestId: input.asrRequestId, tts,
            asr: asr!, text: input.text, expected: input.pronunciationRepair}) : undefined;
      source = { asr, asrRequestId: input.asrRequestId, tts,
        policy: pronunciationRepair ? 'mira-math-pronunciation-repair.v1'
          : englishPronunciationRepair ? ENGLISH_REPAIR_POLICY : 'mira-single-narration-repair.v1',
        ...(englishPronunciationRepair ? {englishPronunciationRepair} : {}),
        ...(pronunciationRepair ? {pronunciationRepair} : {}), createdAt: new Date().toISOString() };
      await writeJsonFileAtomic(sourcePath, source);
    }
    if ((source.asrRequestId ?? source.asr?.requestId) !== input.asrRequestId
        || (source.asr?.audioSha256 ?? null) !== input.expectedOriginalAudioSha256
        || source.tts.textSha256 !== sha(input.text) || source.tts.classroomId !== input.classroomId)
      throw new Error('AUDIO_REPAIR_SOURCE_CHANGED');
    if (input.pronunciationRepair) {
      const evidence = await readMiraPronunciationRepairEvidence({asrRequestId: input.asrRequestId,
        tts: source.tts, asr: source.asr, text: input.text, expected: input.pronunciationRepair});
      if (source.policy !== 'mira-math-pronunciation-repair.v1' || qualitySha(evidence) !== qualitySha(source.pronunciationRepair))
        throw new Error('AUDIO_PRONUNCIATION_REPAIR_EVIDENCE_CHANGED');
    }
    if (source.policy === ENGLISH_REPAIR_POLICY || source.englishPronunciationRepair) {
      const evidence = await readMiraEnglishPronunciationRepairEvidence({asrRequestId: input.asrRequestId,
        tts: source.tts, asr: source.asr, text: input.text});
      if (source.policy !== ENGLISH_REPAIR_POLICY || qualitySha(evidence) !== qualitySha(source.englishPronunciationRepair))
        throw new Error('AUDIO_ENGLISH_PRONUNCIATION_REPAIR_EVIDENCE_CHANGED');
    }
    const identity = Object.fromEntries(identityKeys.map(key => [key, source.tts[key]]));
    const diagnostic = input.englishRepairAsrDiagnostic
      ? await readMiraEnglishRepairAsrDiagnostic({asrRequestId: input.asrRequestId,
          classroomId: input.classroomId, text: input.text, expectedOriginalAudioSha256: input.expectedOriginalAudioSha256!,
          receiptSha256: input.englishRepairAsrDiagnostic.receiptSha256}) : undefined;
    const ttsRequest = { ...identity, requestId: `${source.tts.requestId}.${kind}`,
      text: input.text, textSha256: sha(input.text) } as MiraFormalTtsRequest;
    const tts = diagnostic?.tts ?? (await executeMiraFormalTts(ttsRequest)).record;
    if (tts.state !== 'succeeded' || !tts.audioSha256 || tts.requestSha256 !== qualitySha(ttsRequest))
      throw new Error('AUDIO_REPAIR_TTS_NOT_VERIFIED');
    assertEnglishProviderInput(tts, input.text);
    if (input.pronunciationRepair) {
      const spoken = prepareMiraMathTtsPronunciation(input.text);
      const proof = tts.providerPronunciation;
      if (!proof || proof.policyVersion !== MIRA_FORMAL_MATH_TTS_PRONUNCIATION_POLICY ||
          proof.sourceTextSha256 !== sha(input.text) || proof.textSha256 !== sha(spoken) ||
          proof.textSha256 === proof.sourceTextSha256 || proof.characters !== [...spoken].length ||
          !/^[a-f0-9]{64}$/.test(proof.providerBodySha256))
        throw new Error('AUDIO_PRONUNCIATION_PROVIDER_INPUT_NOT_PROVEN');
    }
    const asrRequest = { ...identity, requestId: diagnostic?.asr.requestId ?? `${input.asrRequestId}.${kind}`,
      ttsRequestId: tts.requestId, audioSha256: tts.audioSha256 } as MiraFormalAsrRequest;
    const asr = diagnostic?.asr ?? (await executeMiraFormalAsr(asrRequest, { transcriptEvidence: transcript => {
      const actual = prepareMiraFormalAsrComparisonText(transcript, tts.subject);
      return { normalizedTranscriptSha256: sha(normalizeMiraFormalAsrText(actual)),
        similarityBps: miraFormalAsrSimilarityBps(prepareMiraFormalAsrComparisonText(input.text, tts.subject), actual) };
    } })).record;
    if (asr.state !== 'succeeded' || asr.similarityBps === undefined || asr.similarityBps < 8500
        || (!diagnostic && asr.requestSha256 !== qualitySha(asrRequest)) || asr.audioSha256 !== tts.audioSha256)
      throw new Error('AUDIO_REPAIR_ASR_NOT_VERIFIED');
    await assertMiraEnglishPronunciationRepairResult({text: input.text, tts, asr});
    const audit = { policy: source.policy, originalTtsSha256: qualitySha(source.tts),
      originalAsrSha256: source.asr ? qualitySha(source.asr) : null, originalAudioSha256: source.asr?.audioSha256 ?? null,
      physicalTtsRequestId: tts.requestId, physicalAsrRequestId: asr.requestId,
      ...(diagnostic ? {englishRepairAsrDiagnosticReceiptSha256: input.englishRepairAsrDiagnostic!.receiptSha256} : {}),
      ...(source.englishPronunciationRepair ? {englishPronunciationRepairSourceSha256: qualitySha(source.englishPronunciationRepair)} : {}),
      ...(source.pronunciationRepair ? {pronunciationRepairSourceSha256: qualitySha(source.pronunciationRepair)} : {}) };
    const promotedTts = { ...tts, requestId: source.tts.requestId,
      requestSha256: source.tts.requestSha256, createdAt: source.tts.createdAt, operatorRepair: audit };
    const canonicalAsrRequest = { ...asrRequest, requestId: input.asrRequestId, ttsRequestId: source.tts.requestId };
    const promotedAsr = { ...asr, requestId: input.asrRequestId, ttsRequestId: source.tts.requestId,
      requestSha256: qualitySha(canonicalAsrRequest), createdAt: source.asr?.createdAt ?? asr.createdAt, operatorRepair: audit };
    const journal = { ...audit, tts: promotedTts, asr: promotedAsr };
    await writeJsonFileAtomic(path.join(folder, 'promotion.json'), journal);
    // If interrupted between these two writes, the next invocation verifies
    // each side against the source or the same journal, then finishes the pair.
    for (const [kind, previous, promoted] of [['tts', source.tts, promotedTts], ['asr', source.asr, promotedAsr]] as const) {
      const file = path.join(root, 'jobs', kind, `${sha(promoted.requestId)}.json`);
      let current = null;
      try { current = JSON.parse(await readCourseStorageFile(file, 'utf8')); }
      catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
      if (qualitySha(current) !== qualitySha(previous) && qualitySha(current) !== qualitySha(promoted))
        throw new Error('AUDIO_REPAIR_PROMOTION_SOURCE_CHANGED');
      await writeJsonFileAtomic(file, promoted);
    }
    return { ...audit, audioSha256: tts.audioSha256, similarityBps: asr.similarityBps,
      receiptSha256: qualitySha(journal) };
  } finally { await lock.release(); }
}
