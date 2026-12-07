import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { buildAsrComparisonRevalidation, normalizeAsrComparisonReferences,
  asrComparisonClaimSha256 } from '@/lib/server/mira-formal-asr-revalidation';
import { qualitySha } from '@/lib/server/mira-formal-quality-contract';
import { miraFormalAsrSimilarityBps, prepareMiraFormalAsrComparisonText } from '@/lib/server/mira-formal-audio-lifecycle';
import type { MiraFormalAsrJob, MiraFormalTtsJob } from '@/lib/server/mira-formal-audio';

const sha = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex');
function fixture() {
  const audio = new Uint8Array([82, 73, 70, 70, 8]);
  const timestamp = '2026-09-10T09:00:00.000Z';
  const spokenText = '要解决的问题就是3/5的阅读组有多少人。';
  const transcript = '要解决的问题就是五分之三的阅读组有多少人。';
  const common = {
    schemaVersion: 'mira.openmaic.formal-audio-job.v1' as const,
    classroomId: 'stage-test', classroomContentSha256: 'd'.repeat(64), subject: 'math' as const,
    teacherProfileId: 'mira_math_clear', teacherProfileVersion: 2, teacherProfileSha256: 'e'.repeat(64),
    teacherGender: 'male' as const, sceneId: 'scene-test', sceneOrder: 2,
    actionId: 'action-test', narrationSegmentId: 'narration-test',
    state: 'succeeded' as const, fallbackUsed: false as const, languageCode: 'zh-CN' as const,
    audioSha256: sha(audio), createdAt: timestamp, updatedAt: timestamp,
    completedAt: timestamp, providerAttemptedAt: timestamp, providerCompletedAt: timestamp,
  };
  const ttsRecord: MiraFormalTtsJob = {...common, kind: 'tts', requestId: 'formal_tts_test',
    requestSha256: 'f'.repeat(64), textSha256: sha(spokenText), providerId: 'qwen-tts',
    modelId: 'qwen3-tts-flash', voiceId: 'Ethan', voiceGender: 'male',
    assetId: 'mirawav_test', assetFileName: 'mirawav_test.wav', mimeType: 'audio/wav', sizeBytes: audio.length};
  const asrRecord: MiraFormalAsrJob = {...common, kind: 'asr', requestId: 'formal_asr_test',
    requestSha256: 'a'.repeat(64), ttsRequestId: ttsRecord.requestId, providerId: 'qwen-asr',
    modelId: 'qwen3-asr-flash', transcriptSha256: sha(transcript),
    normalizedTranscriptSha256: 'b'.repeat(64), similarityBps: 8000};
  return { binding: {sessionId: `miraformal_${'c'.repeat(64)}`, stageId: common.classroomId,
    snapshotSha256: '1'.repeat(64), sourceJobSha256: '2'.repeat(64), asrRequestId: asrRecord.requestId},
    original: {asrRecord, ttsRecord, spokenText, audio,
      transcriptArchive: {requestId: asrRecord.requestId, audioSha256: sha(audio), transcript, transcriptSha256: sha(transcript)}},
    timestamp };
}

describe('saved ASR comparator revalidation', () => {
  it('binds a multi-segment set independent of order and preserves the single-receipt claim', () => {
    const first = {...fixture().binding, receiptSha256: '4'.repeat(64)};
    const second = {...first, asrRequestId: 'formal_asr_second', receiptSha256: '5'.repeat(64)};
    expect(normalizeAsrComparisonReferences([first, second]).length).toBe(2);
    expect(asrComparisonClaimSha256([first, second])).toBe(asrComparisonClaimSha256([second, first]));
    expect(asrComparisonClaimSha256(first)).toBe(first.receiptSha256);
    expect(asrComparisonClaimSha256([first])).toBe(first.receiptSha256);
    expect(() => normalizeAsrComparisonReferences([first, first])).toThrow('SOURCE_INVALID');
    expect(() => normalizeAsrComparisonReferences([first, {...second, snapshotSha256: '6'.repeat(64)}])).toThrow('SOURCE_INVALID');
    expect(() => normalizeAsrComparisonReferences([first, {...second, sourceJobSha256: '7'.repeat(64)}])).toThrow('SOURCE_INVALID');
  });
  it('replays original evidence without provider calls or replacing the rejected record', () => {
    const network = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('no provider'));
    try {
      const {binding, original, timestamp} = fixture();
      const originalSha = qualitySha(original);
      const result = buildAsrComparisonRevalidation(binding, original, '3'.repeat(64), timestamp);
      expect(result.source.asrRecord.similarityBps).toBe(8000);
      expect(result.comparison.similarityBps).toBe(10000);
      expect(qualitySha(original)).toBe(originalSha);
      const {receiptSha256, ...unsigned} = result;
      expect(receiptSha256).toBe(qualitySha(unsigned));
      expect(result.source.asrRecordSha256).toBe(qualitySha(original.asrRecord));
      expect(network).not.toHaveBeenCalled();
    } finally { network.mockRestore(); }
  });
  it('rejects changed audio/archive and a numerically wrong transcript', () => {
    const {binding, original, timestamp} = fixture();
    const replay = (source: typeof original) => buildAsrComparisonRevalidation(binding, source, '3'.repeat(64), timestamp);
    expect(() => replay({...original, audio: new Uint8Array([1, 2])})).toThrow('SOURCE_INVALID');
    expect(() => replay({...original, transcriptArchive: {...original.transcriptArchive, transcript: '已被改写'}})).toThrow('SOURCE_INVALID');
    const transcript = original.transcriptArchive.transcript.replace('五分之三', '五分之四');
    expect(() => replay({...original,
      asrRecord: {...original.asrRecord, transcriptSha256: sha(transcript)},
      transcriptArchive: {...original.transcriptArchive, transcript, transcriptSha256: sha(transcript)}})).toThrow('STILL_REJECTED');
  });
  it('normalizes only the equivalent denominator 100 without weakening numeric checks', () => {
    const compare = (left: string, right: string) => miraFormalAsrSimilarityBps(
      prepareMiraFormalAsrComparisonText(left, 'math'), prepareMiraFormalAsrComparisonText(right, 'math'));
    for (const written of ['60/100', '一百分之六十', '60%']) {
      expect(compare(written, '百分之六十')).toBe(10000);
      expect(compare(written, '百分之六十一')).toBe(0);
      expect(compare(written, '一千分之六十')).toBe(0);
    }
    expect(prepareMiraFormalAsrComparisonText('一百分之六十', 'chinese')).toBe('一百分之六十');
  });
});
