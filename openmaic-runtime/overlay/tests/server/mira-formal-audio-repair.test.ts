import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { qualitySha } from '@/lib/server/mira-formal-quality-contract';
const audio = vi.hoisted(() => ({ readMiraFormalAsrJob: vi.fn(), readMiraFormalTtsJob: vi.fn(),
  executeMiraFormalTts: vi.fn(), executeMiraFormalAsr: vi.fn(), readMiraFormalTtsAsset: vi.fn(),
  assertMiraFormalAudioProviderReady: vi.fn() }));
vi.mock('@/lib/server/mira-formal-audio', () => audio);
vi.mock('@/lib/server/mira-formal-quality-lock', () => ({ acquireFormalQualityLock: async () => ({ release: async () => {} }) }));
import { repairMiraFormalAudioSegment } from '@/lib/server/mira-formal-audio-repair';
import { MIRA_FORMAL_MATH_TTS_PRONUNCIATION_POLICY, prepareMiraMathTtsPronunciation } from '@/lib/server/mira-formal-math-pronunciation';
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const text = '张大嘴巴，跟着老师读。';
const original = { requestId: 'formal_tts_example', requestSha256: '1'.repeat(64), classroomId: 'stage-example',
  textSha256: sha(text), state: 'ambiguous', kind: 'tts', subject: 'chinese', createdAt: '2026-09-09T00:00:00Z' };
const input = { asrRequestId: 'formal_asr_example', ttsRequestId: original.requestId,
  expectedOriginalTtsRequestSha256: original.requestSha256, classroomId: original.classroomId,
  expectedOriginalAudioSha256: null, text };
let root: string;
const jobFile = (kind: string, id: string) => path.join(root, 'jobs', kind, sha(id) + '.json');
beforeEach(async () => {
  vi.clearAllMocks(); root = await fs.mkdtemp(path.join(os.tmpdir(), 'mira-audio-repair-'));
  vi.stubEnv('MIRA_FORMAL_AUDIO_DATA_DIR', root);
  await fs.mkdir(path.join(root, 'jobs/tts'), { recursive: true });
  await fs.mkdir(path.join(root, 'jobs/asr'), { recursive: true });
  await fs.writeFile(jobFile('tts', original.requestId), JSON.stringify(original));
  audio.readMiraFormalTtsJob.mockResolvedValue(original); audio.readMiraFormalAsrJob.mockResolvedValue(null);
  audio.executeMiraFormalTts.mockImplementation(async request => ({ record: { ...original, ...request,
    state: 'succeeded', requestSha256: qualitySha(request), audioSha256: '2'.repeat(64), assetId: 'replacement' } }));
  audio.executeMiraFormalAsr.mockImplementation(async request => ({ record: { ...request,
    state: 'succeeded', kind: 'asr', requestSha256: qualitySha(request), similarityBps: 9700 } }));
});
afterEach(async () => { vi.unstubAllEnvs(); await fs.rm(root, { recursive: true, force: true }); });
describe('single narration recovery audit', () => {
  it('preserves an ambiguous original and resumes a partially promoted pair', async () => {
    await repairMiraFormalAudioSegment(input);
    const promoted = JSON.parse(await fs.readFile(jobFile('tts', original.requestId), 'utf8'));
    expect(promoted.operatorRepair.physicalTtsRequestId).toBe('formal_tts_example.repair1');
    expect(promoted.requestSha256).toBe(original.requestSha256);
    const source = JSON.parse(await fs.readFile(path.join(root, 'repairs', sha(input.asrRequestId), 'source.json'), 'utf8'));
    expect(source.tts).toEqual(original);
    // Simulate interruption after just the TTS side of the journal was applied.
    await fs.unlink(jobFile('asr', input.asrRequestId));
    await repairMiraFormalAudioSegment(input);
    const asr = JSON.parse(await fs.readFile(jobFile('asr', input.asrRequestId), 'utf8'));
    expect(asr.similarityBps).toBe(9700); expect(asr.audioSha256).toBe(promoted.audioSha256);
    expect(asr.ttsRequestId).toBe(original.requestId);
  });
  it('leaves the original untouched when replacement ASR does not pass', async () => {
    audio.executeMiraFormalAsr.mockImplementation(async request => ({ record: { ...request,
      state: 'succeeded', requestSha256: qualitySha(request), similarityBps: 8000 } }));
    await expect(repairMiraFormalAudioSegment(input)).rejects.toThrow('AUDIO_REPAIR_ASR_NOT_VERIFIED');
    expect(JSON.parse(await fs.readFile(jobFile('tts', original.requestId), 'utf8'))).toEqual(original);
    await expect(fs.stat(jobFile('asr', input.asrRequestId))).rejects.toMatchObject({ code: 'ENOENT' });
  });
  it('rejects mismatched source text before any paid request', async () => {
    await expect(repairMiraFormalAudioSegment({ ...input, text: 'another narration' })).rejects.toThrow('AUDIO_REPAIR_SOURCE_NOT_PROVEN');
    expect(audio.executeMiraFormalTts).not.toHaveBeenCalled();
  });
  it('requires both retained failures before a fixed pronunciation1 dispatch and preserves repair1 evidence', async () => {
    const narration = '先看1/4 = 0.25 = 25%。';
    const transcript = '先看一四等于零点二五等于百分之二十五。';
    const tts = {...original, state: 'succeeded', subject: 'math', textSha256: sha(narration),
      audioSha256: '2'.repeat(64), providerId: 'qwen-tts', modelId: 'qwen3-tts-flash', fallbackUsed: false};
    const asr = {...tts, kind: 'asr', requestId: input.asrRequestId, ttsRequestId: tts.requestId,
      providerId: 'qwen-asr', modelId: 'qwen3-asr-flash', similarityBps: 0,
      transcriptSha256: sha(transcript), normalizedTranscriptSha256: '3'.repeat(64)};
    const failedTts = {...tts, requestId: `${tts.requestId}.repair1`};
    const failedAsr = {...asr, requestId: `${asr.requestId}.repair1`, ttsRequestId: failedTts.requestId};
    const failedSource = {tts, asr, asrRequestId: asr.requestId, policy: 'mira-single-narration-repair.v1', createdAt: '2026-09-10T00:00:00Z'};
    const folder = path.join(root, 'repairs', sha(asr.requestId));
    await fs.mkdir(folder, {recursive: true}); await fs.mkdir(path.join(root, 'transcripts'), {recursive: true});
    await fs.writeFile(path.join(folder, 'source.json'), JSON.stringify(failedSource));
    await fs.writeFile(jobFile('tts', tts.requestId), JSON.stringify(tts));
    await fs.writeFile(jobFile('asr', asr.requestId), JSON.stringify(asr));
    for (const record of [asr, failedAsr]) await fs.writeFile(path.join(root, 'transcripts', `${sha(record.requestId)}.json`),
      JSON.stringify({requestId: record.requestId, audioSha256: record.audioSha256, transcript, transcriptSha256: sha(transcript)}));
    audio.readMiraFormalTtsJob.mockImplementation(async id => id === tts.requestId ? tts : failedTts);
    audio.readMiraFormalAsrJob.mockImplementation(async id => id === asr.requestId ? asr : failedAsr);
    audio.readMiraFormalTtsAsset.mockResolvedValue({record: failedTts, bytes: new Uint8Array([1])});
    const expected = {failedRepairTtsSha256: qualitySha(failedTts), failedRepairAsrSha256: qualitySha(failedAsr)};
    const request = {asrRequestId: asr.requestId, classroomId: tts.classroomId, text: narration,
      expectedOriginalAudioSha256: tts.audioSha256, pronunciationRepair: expected};
    await expect(repairMiraFormalAudioSegment({...request,
      pronunciationRepair: {...expected, failedRepairAsrSha256: '4'.repeat(64)}})).rejects.toThrow('NOT_PROVEN');
    expect(audio.executeMiraFormalTts).not.toHaveBeenCalled();
    const spoken = prepareMiraMathTtsPronunciation(narration);
    audio.executeMiraFormalTts.mockImplementation(async request => ({record: {...tts, ...request,
      requestSha256: qualitySha(request), providerPronunciation: {policyVersion: MIRA_FORMAL_MATH_TTS_PRONUNCIATION_POLICY,
        sourceTextSha256: sha(narration), textSha256: sha(spoken), characters: [...spoken].length, providerBodySha256: '5'.repeat(64)}}}));
    audio.executeMiraFormalAsr.mockImplementation(async request => ({record: {...asr, ...request,
      requestSha256: qualitySha(request), similarityBps: 9700}}));
    await repairMiraFormalAudioSegment(request);
    expect(audio.executeMiraFormalTts).toHaveBeenCalledOnce();
    expect(audio.executeMiraFormalTts.mock.calls[0][0].requestId).toBe(`${tts.requestId}.pronunciation1`);
    expect(JSON.parse(await fs.readFile(path.join(folder, 'source.json'), 'utf8'))).toEqual(failedSource);
    const journal = JSON.parse(await fs.readFile(path.join(folder, 'pronunciation1/promotion.json'), 'utf8'));
    expect(journal.policy).toBe('mira-math-pronunciation-repair.v1');
    expect(journal.asr.operatorRepair.physicalAsrRequestId).toBe(`${asr.requestId}.pronunciation1`);
    expect(failedAsr.similarityBps).toBe(0);
    await expect(fs.stat(path.join(folder, 'promotion.json'))).rejects.toMatchObject({code: 'ENOENT'});
  });
});
