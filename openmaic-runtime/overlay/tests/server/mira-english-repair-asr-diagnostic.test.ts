import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as paidBudget from '@/lib/server/mira-paid-budget';
import { qualitySha } from '@/lib/server/mira-formal-quality-contract';
import { MIRA_FORMAL_AUDIO_POLICY, MIRA_ENGLISH_REPAIR_ASR_DIAGNOSTIC_POLICY,
  executeMiraFormalAsr, executeMiraEnglishRepairAsrDiagnostic, executeMiraEnglishSpellingAsrDiagnostic,
  MIRA_ENGLISH_SPELLING_ASR_DIAGNOSTIC_POLICY,
  readMiraFormalAsrJob, readMiraFormalTtsJob, type MiraFormalTtsJob, type MiraFormalAsrJob } from '@/lib/server/mira-formal-audio';
import { readMiraEnglishPronunciationRepairEvidence, readMiraEnglishRepairAsrDiagnosticSource,
  diagnoseMiraEnglishRepairAsr, readMiraEnglishRepairAsrDiagnostic, repairMiraFormalAudioSegment } from '@/lib/server/mira-formal-audio-repair';
import { prepareMiraEnglishTtsPronunciation, MIRA_FORMAL_ENGLISH_TTS_PRONUNCIATION_POLICY } from '@/lib/server/mira-formal-english-pronunciation';
import { prepareMiraFormalAsrComparisonText, normalizeMiraFormalAsrText, miraFormalAsrSimilarityBps } from '@/lib/server/mira-formal-audio-lifecycle';

vi.mock('@/lib/server/provider-config', () => ({
  getServerTTSProviders: () => ({'qwen-tts': {}}), getServerASRProviders: () => ({'qwen-asr': {}}),
  resolveTTSApiKey: () => 'local-test-key', resolveASRApiKey: () => 'local-test-key',
  resolveTTSBaseUrl: () => 'https://dashscope.aliyuncs.com/api/v1',
  resolveASRBaseUrl: () => 'https://dashscope.aliyuncs.com/api/v1',
}));
vi.mock('@/lib/server/mira-formal-quality-lock', () => ({acquireFormalQualityLock: async () => ({release: async () => {}})}));
const sha = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex');
const id = 'a'.repeat(48), ttsId = `formal_tts_${id}`, asrId = `formal_asr_${id}`;
const text = '我们一起观察动词的变化，先观察现在的动作，再观察昨天发生的动作，仔细听老师的提示。把动词换成 eat 和 sing,yesterday 和 tomorrow。哪些动词加 -ed,哪些是换了个新模样?';
const good = prepareMiraEnglishTtsPronunciation(text);
const failed = good.replace('eat 和 sing', 'it a thing');
const oldBad = text.replace('sing', 'see').replace('-ed', '减ed');
const policy = MIRA_FORMAL_AUDIO_POLICY.subjects.english;
const identity = {classroomId: 'stage-english', classroomContentSha256: '1'.repeat(64), subject: 'english' as const,
  teacherProfileId: policy.teacherProfileId, teacherProfileVersion: policy.teacherProfileVersion,
  teacherProfileSha256: policy.teacherProfileSha256, teacherGender: policy.teacherGender,
  sceneId: 'p3', sceneOrder: 17, actionId: 'speech17', narrationSegmentId: 'segment17'};
const input = {asrRequestId: asrId, classroomId: identity.classroomId, text, expectedOriginalAudioSha256: ''};
const wav = Buffer.alloc(32044);
wav.write('RIFF'); wav.writeUInt32LE(32036, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16);
wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(16000, 24); wav.writeUInt32LE(32000, 28);
wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(32000, 40);
const oldWav = Buffer.from(wav); oldWav[44] = 1;
let root: string, originalTts: MiraFormalTtsJob, originalAsr: MiraFormalAsrJob, repairTts: MiraFormalTtsJob, repairAsr: MiraFormalAsrJob;
let fetchMock: ReturnType<typeof vi.fn>, operation: ReturnType<typeof vi.spyOn>;
const job = (kind: string, requestId: string) => path.join(root, 'jobs', kind, `${sha(requestId)}.json`);
const diagnosticFolder = () => path.join(root, 'repairs', sha(asrId), 'english-asr-diagnostic1');
async function writeJob(record: MiraFormalTtsJob | MiraFormalAsrJob) { await fs.writeFile(job(record.kind, record.requestId), JSON.stringify(record)); }
async function archive(record: MiraFormalAsrJob, transcript: string) {
  await fs.writeFile(path.join(root, 'transcripts', `${sha(record.requestId)}.json`), JSON.stringify({requestId: record.requestId,
    audioSha256: record.audioSha256, transcript, transcriptSha256: sha(transcript)}));
}
function asrFor(tts: MiraFormalTtsJob, requestId: string, transcript: string): MiraFormalAsrJob {
  const actual = prepareMiraFormalAsrComparisonText(transcript, 'english');
  const request = {...identity, requestId, ttsRequestId: tts.requestId, audioSha256: tts.audioSha256!};
  return {...tts, ...request, kind: 'asr', requestSha256: qualitySha(request), providerId: 'qwen-asr', modelId: 'qwen3-asr-flash',
    transcriptSha256: sha(transcript), normalizedTranscriptSha256: sha(normalizeMiraFormalAsrText(actual)),
    similarityBps: miraFormalAsrSimilarityBps(prepareMiraFormalAsrComparisonText(text, 'english'), actual)} as MiraFormalAsrJob;
}
async function prepareSource() {
  const evidence = await readMiraEnglishPronunciationRepairEvidence({asrRequestId: asrId, tts: originalTts, asr: originalAsr, text});
  await fs.writeFile(path.join(root, 'repairs', sha(asrId), 'source.json'), JSON.stringify({asr: originalAsr, asrRequestId: asrId,
    tts: originalTts, policy: 'mira-english-pronunciation-repair.v1', englishPronunciationRepair: evidence, createdAt: '2026-09-15T00:00:00Z'}));
}
beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'mira-english-diagnostic-'));
  vi.stubEnv('MIRA_FORMAL_AUDIO_DATA_DIR', root);
  for (const folder of ['assets', 'jobs/tts', 'jobs/asr', 'transcripts', `repairs/${sha(asrId)}`]) await fs.mkdir(path.join(root, folder), {recursive: true});
  const request = {...identity, requestId: ttsId, text, textSha256: sha(text)};
  originalTts = {...request, kind: 'tts', schemaVersion: 'mira.openmaic.formal-audio-job.v1', requestSha256: qualitySha(request),
    state: 'succeeded', providerId: 'qwen-tts', modelId: 'qwen3-tts-flash', fallbackUsed: false, voiceId: 'Jennifer', voiceGender: 'female',
    languageCode: 'en-US', audioSha256: sha(oldWav), assetFileName: 'original.wav', sizeBytes: oldWav.length,
    createdAt: '2026-09-15T00:00:00Z', updatedAt: '2026-09-15T00:00:00Z', providerAttemptedAt: '2026-09-15T00:00:00Z'};
  originalAsr = asrFor(originalTts, asrId, oldBad);
  const repairRequest = {...request, requestId: `${ttsId}.repair1`};
  repairTts = {...originalTts, ...repairRequest, requestSha256: qualitySha(repairRequest), audioSha256: sha(wav), assetFileName: 'repair.wav',
    providerPronunciation: {policyVersion: MIRA_FORMAL_ENGLISH_TTS_PRONUNCIATION_POLICY, sourceTextSha256: sha(text), textSha256: sha(good),
      characters: Array.from(good).length, providerBodySha256: qualitySha({model: 'qwen3-tts-flash', input: {text: good,
        voice: 'Jennifer', language_type: 'Chinese'}, parameters: {rate: 0}})}};
  repairAsr = asrFor(repairTts, `${asrId}.repair1`, failed);
  for (const record of [originalTts, originalAsr, repairTts, repairAsr]) await writeJob(record);
  await fs.writeFile(path.join(root, 'assets/original.wav'), oldWav); await fs.writeFile(path.join(root, 'assets/repair.wav'), wav);
  await archive(originalAsr, oldBad); await archive(repairAsr, failed); input.expectedOriginalAudioSha256 = sha(oldWav);
  await prepareSource();
  operation = vi.spyOn(paidBudget, 'budgetedOperation').mockImplementation(async (_provider, _model, _request, _limits, work) => work());
  fetchMock = vi.fn(async () => Response.json({output: {choices: [{message: {content: [{text: good}]}}]}}));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(async () => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); await fs.rm(root, {recursive: true, force: true}); });

describe('English repair auto-language ASR diagnostic', () => {
  it('prepares without writes/calls, meters the same WAV without hints, and adopts only the explicit receipt with zero extra calls', async () => {
    const evidence = await readMiraEnglishRepairAsrDiagnosticSource(input);
    await expect(fs.stat(diagnosticFolder())).rejects.toThrow(); expect(fetchMock).not.toHaveBeenCalled();
    expect(repairAsr.similarityBps).toBeGreaterThanOrEqual(8500);
    fetchMock.mockImplementation(async (_url, init) => {
      const body = JSON.parse(init.body);
      expect(body).toEqual({model: 'qwen3-asr-flash', input: {messages: [{role: 'user', content: [{audio: `data:audio/wav;base64,${wav.toString('base64')}`}]}]}, parameters: {asr_options: {}}});
      const running = await readMiraFormalAsrJob(`${asrId}.repair1.diagnostic1`);
      expect(running?.providerDiagnostic).toEqual({policyVersion: MIRA_ENGLISH_REPAIR_ASR_DIAGNOSTIC_POLICY,
        sourceEvidenceSha256: qualitySha(evidence), providerBodySha256: qualitySha(body)});
      return Response.json({output: {choices: [{message: {content: [{text: good}]}}]}});
    });
    const result = await paidBudget.withPaidBudget({schemaVersion: 'mira.learning.paid-budget-binding.v1', authorizationId: 'b'.repeat(64), required: true}, 'test-diagnostic', () => diagnoseMiraEnglishRepairAsr(input));
    expect(operation).toHaveBeenCalledTimes(1); expect(operation.mock.calls[0][3]).toEqual({calls: 1, audio_ms: 1000});
    expect(operation.mock.calls[0][2]).toMatchObject({diagnosticProfile: {sourceEvidenceSha256: qualitySha(evidence)}});
    const priorBytes = await fs.readFile(job('asr', repairAsr.requestId));
    await expect(repairMiraFormalAudioSegment(input)).rejects.toThrow('RESULT_NOT_VERIFIED');
    await repairMiraFormalAudioSegment({...input, englishRepairAsrDiagnostic: {receiptSha256: result.receiptSha256}});
    expect(fetchMock).toHaveBeenCalledTimes(1); expect(operation).toHaveBeenCalledTimes(1);
    expect(await fs.readFile(job('asr', repairAsr.requestId))).toEqual(priorBytes);
    const canonical = await readMiraFormalAsrJob(asrId);
    expect(canonical).toMatchObject({requestId: asrId, ttsRequestId: ttsId, similarityBps: 10000,
      operatorRepair: {physicalAsrRequestId: `${asrId}.repair1.diagnostic1`, englishRepairAsrDiagnosticReceiptSha256: result.receiptSha256}});
    const retained = JSON.parse(await fs.readFile(path.join(root, 'repairs', sha(asrId), 'source.json'), 'utf8'));
    expect(retained.asr).toEqual(originalAsr); expect(await readMiraFormalTtsJob(ttsId)).toMatchObject({audioSha256: sha(wav)});
    await readMiraEnglishRepairAsrDiagnostic({...input, receiptSha256: result.receiptSha256});
    expect(await diagnoseMiraEnglishRepairAsr(input)).toEqual(result); expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it.each(['failed', 'ambiguous'])('retains cached %s diagnostic without any retry or promotion', async outcome => {
    fetchMock.mockImplementation(async () => { if (outcome === 'ambiguous') throw new Error('connection lost'); return new Response('', {status: 503}); });
    await expect(diagnoseMiraEnglishRepairAsr(input)).rejects.toThrow();
    await expect(diagnoseMiraEnglishRepairAsr(input)).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(1); expect(operation).toHaveBeenCalledTimes(1);
    expect(await readMiraFormalAsrJob(`${asrId}.repair1.diagnostic1`)).toMatchObject({state: outcome});
    expect(await readMiraFormalAsrJob(asrId)).toEqual(originalAsr);
  });
  it.each([good.replace('sing', 'see'), good.replace('sing', 'sing see'), good.replace('E, D', '减ed')])('rejects wrong diagnostic words despite high numeric score: %s', async transcript => {
    fetchMock.mockResolvedValue(Response.json({output: {choices: [{message: {content: [{text: transcript}]}}]}}));
    await expect(diagnoseMiraEnglishRepairAsr(input)).rejects.toThrow('RESULT_NOT_VERIFIED');
    const receipt = JSON.parse(await fs.readFile(path.join(diagnosticFolder(), 'receipt.json'), 'utf8'));
    expect(receipt.asr.similarityBps).toBeGreaterThanOrEqual(8500);
    await expect(repairMiraFormalAudioSegment({...input, englishRepairAsrDiagnostic: {receiptSha256: qualitySha(receipt)}})).rejects.toThrow('RESULT_NOT_VERIFIED');
    expect(await readMiraFormalAsrJob(asrId)).toEqual(originalAsr); expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it.each(['low-original', 'low-repair', 'correct-terms', 'changed-wav', 'changed-transcript', 'wrong-proof'])('rejects ineligible or altered %s before any call', async which => {
    if (which === 'low-original') { originalAsr.similarityBps = 8000; await prepareSource(); }
    if (which === 'low-repair') { repairAsr.similarityBps = 8000; await writeJob(repairAsr); }
    if (which === 'correct-terms') { repairAsr = asrFor(repairTts, repairAsr.requestId, good); await writeJob(repairAsr); await archive(repairAsr, good); }
    if (which === 'changed-wav') await fs.writeFile(path.join(root, 'assets/repair.wav'), oldWav);
    if (which === 'changed-transcript') await archive(repairAsr, good);
    if (which === 'wrong-proof') { repairTts.providerPronunciation!.sourceTextSha256 = 'f'.repeat(64); await writeJob(repairTts); }
    await expect(diagnoseMiraEnglishRepairAsr(input)).rejects.toThrow(); expect(fetchMock).not.toHaveBeenCalled();
  });
  it('rejects changed profile/evidence and arbitrary diagnostic identity without another call', async () => {
    const result = await diagnoseMiraEnglishRepairAsr(input);
    const record = (await readMiraFormalAsrJob(result.diagnosticAsrRequestId))!;
    const request = {...identity, requestId: record.requestId, ttsRequestId: repairTts.requestId, audioSha256: repairTts.audioSha256!};
    await expect(executeMiraEnglishRepairAsrDiagnostic(request, 'f'.repeat(64))).rejects.toThrow('conflict');
    await expect(executeMiraEnglishRepairAsrDiagnostic({...request, requestId: `${asrId}.repair1.diagnostic2`}, 'f'.repeat(64))).rejects.toThrow('identity');
    record.providerDiagnostic!.providerBodySha256 = 'e'.repeat(64); await writeJob(record);
    await expect(readMiraEnglishRepairAsrDiagnostic({...input, receiptSha256: result.receiptSha256})).rejects.toThrow('NOT_PROVEN');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it('keeps ordinary English ASR language and paid identity unchanged', async () => {
    const request = {...identity, requestId: `${asrId}.normal`, ttsRequestId: repairTts.requestId, audioSha256: repairTts.audioSha256!};
    await executeMiraFormalAsr(request);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).parameters).toEqual({asr_options: {language: 'zh'}});
    expect(operation.mock.calls[0][2]).toEqual(request);
    expect(await readMiraFormalAsrJob(request.requestId)).not.toHaveProperty('providerDiagnostic');
    const math = MIRA_FORMAL_AUDIO_POLICY.subjects.math;
    await expect(executeMiraEnglishRepairAsrDiagnostic({...request, requestId: `${asrId}.repair1.diagnostic1`, subject: 'math',
      teacherProfileId: math.teacherProfileId, teacherProfileVersion: math.teacherProfileVersion,
      teacherProfileSha256: math.teacherProfileSha256, teacherGender: math.teacherGender}, 'f'.repeat(64))).rejects.toThrow('identity');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});


describe('separate original spelling WAV diagnostic dispatch', () => {
  it('uses the original WAV once with an independent profile and no language or text hints', async () => {
    const request = {...identity, requestId: `${asrId}.diagnostic1`, ttsRequestId: ttsId, audioSha256: originalTts.audioSha256!};
    const result = await executeMiraEnglishSpellingAsrDiagnostic(request, 'c'.repeat(64));
    expect(result.record.state).toBe('succeeded');
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body).toEqual({model: 'qwen3-asr-flash', input: {messages: [{role: 'user', content: [
      {audio: `data:audio/wav;base64,${oldWav.toString('base64')}`},
    ]}]}, parameters: {asr_options: {}}});
    expect(result.record.providerDiagnostic).toEqual({policyVersion: MIRA_ENGLISH_SPELLING_ASR_DIAGNOSTIC_POLICY,
      sourceEvidenceSha256: 'c'.repeat(64), providerBodySha256: qualitySha(body)});
    expect((await executeMiraEnglishSpellingAsrDiagnostic(request, 'c'.repeat(64))).created).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await expect(executeMiraEnglishRepairAsrDiagnostic(request, 'c'.repeat(64))).rejects.toThrow('identity');
    await expect(executeMiraEnglishSpellingAsrDiagnostic({...request, requestId: `${asrId}.diagnostic2`}, 'c'.repeat(64))).rejects.toThrow('identity');
    expect(await readMiraFormalAsrJob(asrId)).toEqual(originalAsr);
  });
  it('retains an unknown diagnostic outcome and never dispatches again', async () => {
    fetchMock.mockRejectedValue(new Error('uncertain outcome'));
    const request = {...identity, requestId: `${asrId}.diagnostic1`, ttsRequestId: ttsId, audioSha256: originalTts.audioSha256!};
    expect((await executeMiraEnglishSpellingAsrDiagnostic(request, 'c'.repeat(64))).record.state).toBe('ambiguous');
    expect((await executeMiraEnglishSpellingAsrDiagnostic(request, 'c'.repeat(64))).created).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
