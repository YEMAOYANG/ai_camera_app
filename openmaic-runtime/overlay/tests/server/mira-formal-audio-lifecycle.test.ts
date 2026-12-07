import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import {
  completeMiraFormalAudioLifecycle,
  miraFormalAsrSimilarityBps,
  normalizeMiraFormalAsrText,
  prepareMiraFormalAsrComparisonText,
  prepareMiraFormalSpeechText,
  type MiraFormalAudioLifecycleDependencies,
} from '@/lib/server/mira-formal-audio-lifecycle';
import type {
  MiraFormalAsrJob,
  MiraFormalAsrRequest,
  MiraFormalTtsJob,
  MiraFormalTtsRequest,
} from '@/lib/server/mira-formal-audio';
import type { Scene, Stage } from '@/lib/types/stage';
import * as comparisonAudit from '@/lib/server/mira-formal-asr-revalidation';
import { qualitySha, qualitySnapshot } from '@/lib/server/mira-formal-quality-contract';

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

function requestSha256(value: object): string {
  return sha256(JSON.stringify(canonical(value)));
}

function formalClassroom(sceneCount = 10, speechPerScene = 1): { stage: Stage; scenes: Scene[] } {
  const stage = {
    id: 'mfc_test_classroom',
    name: '20以内数感',
    description: '学习数感',
    style: 'interactive',
    interactiveMode: true,
    createdAt: Date.UTC(2026, 0, 1),
    updatedAt: Date.UTC(2026, 0, 1),
    generatedAgentConfigs: [
      {
        id: 'teacher-math',
        name: '小数老师',
        role: 'teacher',
        persona: '耐心讲解',
        avatar: '/avatars/math.png',
        color: '#123456',
        priority: 10,
        voiceConfig: {
          providerId: 'qwen-tts',
          modelId: 'qwen3-tts-flash',
          voiceId: 'Ethan',
        },
      },
    ],
  } as unknown as Stage;
  const scenes = Array.from({ length: sceneCount }, (_, sceneOrder) => {
    const actions = Array.from({ length: speechPerScene }, (_, actionOrder) => {
      const speechOrdinal = sceneOrder * speechPerScene + actionOrder;
      return {
        id: `speech_${sceneOrder}_${actionOrder}`,
        type: 'speech' as const,
        title: '课堂讲解',
        text: `第${speechOrdinal + 1}段讲解。`,
      };
    });
    return {
      id: `mfc_test_scene_${sceneOrder}`,
      outlineId: `outline_${sceneOrder}`,
      stageId: stage.id,
      type: 'quiz',
      title: `场景 ${sceneOrder}`,
      order: sceneOrder,
      content: { type: 'quiz', questions: [] },
      actions,
      createdAt: Date.UTC(2026, 0, 1),
      updatedAt: Date.UTC(2026, 0, 1),
    };
  }) as Scene[];
  return { stage, scenes };
}

function fakeDependencies(transcriptFor: (request: MiraFormalAsrRequest) => string): {
  dependencies: MiraFormalAudioLifecycleDependencies;
  executeTts: ReturnType<typeof vi.fn>;
  executeAsr: ReturnType<typeof vi.fn>;
  assertProviderReady: ReturnType<typeof vi.fn>;
} {
  const ttsJobs = new Map<string, MiraFormalTtsJob>();
  const asrJobs = new Map<string, MiraFormalAsrJob>();
  const assets = new Map<string, Uint8Array>();
  const assertProviderReady = vi.fn();
  const executeTts = vi.fn(async (request: MiraFormalTtsRequest) => {
    const bytes = new Uint8Array([82, 73, 70, 70, request.sceneOrder]);
    const audioSha256 = sha256(bytes);
    const timestamp = '2026-08-31T00:00:00.000Z';
    const record = {
      schemaVersion: 'mira.openmaic.formal-audio-job.v1',
      kind: 'tts',
      requestId: request.requestId,
      requestSha256: requestSha256(request),
      classroomId: request.classroomId,
      classroomContentSha256: request.classroomContentSha256,
      subject: request.subject,
      teacherProfileId: request.teacherProfileId,
      teacherProfileVersion: request.teacherProfileVersion,
      teacherProfileSha256: request.teacherProfileSha256,
      teacherGender: request.teacherGender,
      sceneId: request.sceneId,
      sceneOrder: request.sceneOrder,
      actionId: request.actionId,
      narrationSegmentId: request.narrationSegmentId,
      textSha256: request.textSha256,
      state: 'succeeded',
      providerId: 'qwen-tts',
      modelId: 'qwen3-tts-flash',
      voiceId: 'Ethan',
      voiceGender: 'male',
      languageCode: 'zh-CN',
      fallbackUsed: false,
      providerAttemptedAt: timestamp,
      providerCompletedAt: timestamp,
      assetId: `asset_${request.sceneOrder}`,
      assetFileName: `asset_${request.sceneOrder}.wav`,
      mimeType: 'audio/wav',
      sizeBytes: bytes.byteLength,
      audioSha256,
      createdAt: timestamp,
      updatedAt: timestamp,
      completedAt: timestamp,
    } satisfies MiraFormalTtsJob;
    ttsJobs.set(request.requestId, record);
    assets.set(request.requestId, bytes);
    return { record, created: true };
  });
  const executeAsr = vi.fn(
    async (
      request: MiraFormalAsrRequest,
      transcriptEvidence: (transcript: string) => {
        normalizedTranscriptSha256: string;
        similarityBps: number;
      },
    ) => {
      const transcript = transcriptFor(request);
      const evidence = transcriptEvidence(transcript);
      const timestamp = '2026-08-31T00:00:01.000Z';
      const record = {
        schemaVersion: 'mira.openmaic.formal-audio-job.v1',
        kind: 'asr',
        requestId: request.requestId,
        requestSha256: requestSha256(request),
        ttsRequestId: request.ttsRequestId,
        classroomId: request.classroomId,
        classroomContentSha256: request.classroomContentSha256,
        subject: request.subject,
        teacherProfileId: request.teacherProfileId,
        teacherProfileVersion: request.teacherProfileVersion,
        teacherProfileSha256: request.teacherProfileSha256,
        teacherGender: request.teacherGender,
        sceneId: request.sceneId,
        sceneOrder: request.sceneOrder,
        actionId: request.actionId,
        narrationSegmentId: request.narrationSegmentId,
        audioSha256: request.audioSha256,
        state: 'succeeded',
        providerId: 'qwen-asr',
        modelId: 'qwen3-asr-flash',
        languageCode: 'zh-CN',
        fallbackUsed: false,
        providerAttemptedAt: timestamp,
        providerCompletedAt: timestamp,
        transcriptSha256: sha256(transcript),
        ...evidence,
        createdAt: timestamp,
        updatedAt: timestamp,
        completedAt: timestamp,
      } satisfies MiraFormalAsrJob;
      asrJobs.set(request.requestId, record);
      return { record, created: true, transcript };
    },
  );
  return {
    assertProviderReady,
    executeTts,
    executeAsr,
    dependencies: {
      assertProviderReady,
      readTtsJob: async (requestId) => ttsJobs.get(requestId) || null,
      executeTts,
      readTtsAsset: async (requestId) => ({
        record: ttsJobs.get(requestId)!,
        bytes: assets.get(requestId)!,
      }),
      readAsrJob: async (requestId) => asrJobs.get(requestId) || null,
      executeAsr,
    },
  };
}

describe('Mira formal audio lifecycle v2', () => {
  it('rejects operator-only CosyVoice records without relabelling them as legacy Qwen audio', async () => {
    const classroom = formalClassroom(1, 1);
    const fake = fakeDependencies(() => '不会调用识别');
    const originalExecute = fake.dependencies.executeTts;
    fake.dependencies.executeTts = async request => {
      const result = await originalExecute(request);
      return { ...result, record: { ...result.record, providerId: 'aliyun-cosyvoice',
        modelId: 'cosyvoice-v3-flash', voiceId: 'longanwen_v3' } };
    };
    await expect(completeMiraFormalAudioLifecycle(
      { buildItemId: 'build-item-wrong-lane', subject: 'math', ...classroom }, fake.dependencies,
    )).rejects.toThrow('FORMAL_AUDIO_TTS_INCOMPLETE:0:succeeded');
    expect(fake.executeAsr).not.toHaveBeenCalled();
  });

  it('flattens speech by scene/action order for TTS, ASR, progress and the receipt', async () => {
    const classroom = formalClassroom(3, 2);
    const fake = fakeDependencies((request) => `第${request.sceneOrder + 1}段讲解。`);
    const onProgress = vi.fn();

    const receipt = await completeMiraFormalAudioLifecycle(
      { buildItemId: 'build-item-001', subject: 'math', ...classroom },
      fake.dependencies,
      { onProgress },
    );

    expect(fake.assertProviderReady).toHaveBeenCalledTimes(1);
    expect(fake.executeTts).toHaveBeenCalledTimes(6);
    expect(fake.executeAsr).toHaveBeenCalledTimes(6);
    expect(onProgress).toHaveBeenCalledTimes(12);
    expect(onProgress).toHaveBeenLastCalledWith({ phase: 'asr', completed: 6, total: 6 });
    expect(receipt).toMatchObject({
      schemaVersion: 'mira.openmaic.formal-audio-lifecycle.v2',
      status: 'succeeded',
      buildItemId: 'build-item-001',
      classroomId: classroom.stage.id,
      subject: 'math',
      expectedSegmentCount: 6,
      ttsSucceededCount: 6,
      asrPassedCount: 6,
      teacherProfile: { id: 'mira_math_clear', version: 2, gender: 'male' },
    });
    expect(receipt.segments.map((segment) => segment.sceneOrder)).toEqual(
      Array.from({ length: 6 }, (_, index) => index),
    );
    expect(receipt.segments.map((segment) => segment.sceneId)).toEqual([
      'mfc_test_scene_0',
      'mfc_test_scene_0',
      'mfc_test_scene_1',
      'mfc_test_scene_1',
      'mfc_test_scene_2',
      'mfc_test_scene_2',
    ]);
    expect(receipt.segments.map((segment) => segment.actionId)).toEqual([
      'speech_0_0',
      'speech_0_1',
      'speech_1_0',
      'speech_1_1',
      'speech_2_0',
      'speech_2_1',
    ]);
    expect(receipt.segments.every((segment) => segment.asr.similarityBps === 10_000)).toBe(true);
    const { receiptSha256, ...receiptWithoutHash } = receipt;
    expect(receiptSha256).toBe(requestSha256(receiptWithoutHash));
  });

  it('replays from durable primitive records without another provider execution', async () => {
    const classroom = formalClassroom();
    const fake = fakeDependencies((request) => `第${request.sceneOrder + 1}段讲解。`);
    const input = { buildItemId: 'build-item-002', subject: 'math' as const, ...classroom };

    const first = await completeMiraFormalAudioLifecycle(input, fake.dependencies);
    const replay = await completeMiraFormalAudioLifecycle(input, fake.dependencies);

    expect(replay).toEqual(first);
    expect(fake.executeTts).toHaveBeenCalledTimes(10);
    expect(fake.executeAsr).toHaveBeenCalledTimes(10);
    expect(fake.assertProviderReady).toHaveBeenCalledTimes(1);
  });

  it('reuses two separately audited ASR segments together without regenerating cached audio', async () => {
    const classroom = formalClassroom();
    const fake = fakeDependencies((request) => `第${request.sceneOrder + 1}段讲解。`);
    const input = { buildItemId: 'build-item-multi-asr', subject: 'math' as const, ...classroom };
    const first = await completeMiraFormalAudioLifecycle(input, fake.dependencies);
    const receipts: Array<ReturnType<typeof comparisonAudit.buildAsrComparisonRevalidation>> = [];
    for (const ordinal of [2, 9]) {
      const asrRecord = (await fake.dependencies.readAsrJob(first.segments[ordinal].asr.requestId))!;
      const ttsRecord = (await fake.dependencies.readTtsJob(asrRecord.ttsRequestId))!;
      asrRecord.similarityBps = ordinal === 2 ? 8000 : 0;
      const transcript = `第${ordinal + 1}段讲解。`;
      receipts.push(comparisonAudit.buildAsrComparisonRevalidation({
        sessionId: `miraformal_${'a'.repeat(64)}`, stageId: classroom.stage.id,
        snapshotSha256: qualitySha(qualitySnapshot(classroom.stage, classroom.scenes)),
        sourceJobSha256: 'b'.repeat(64), asrRequestId: asrRecord.requestId,
      }, {asrRecord, ttsRecord, spokenText: transcript,
        audio: (await fake.dependencies.readTtsAsset(ttsRecord.requestId)).bytes,
        transcriptArchive: {requestId: asrRecord.requestId, audioSha256: asrRecord.audioSha256,
          transcript, transcriptSha256: sha256(transcript)}}, 'c'.repeat(64), '2026-09-10T09:00:00.000Z'));
    }
    const readAudit = vi.spyOn(comparisonAudit, 'readValidatedAsrComparison').mockImplementation(async ({reference}) =>
      receipts.find(receipt => receipt.binding.asrRequestId === reference.asrRequestId)!);
    fake.executeTts.mockClear(); fake.executeAsr.mockClear(); fake.assertProviderReady.mockClear();
    try {
      const replay = await completeMiraFormalAudioLifecycle(input, fake.dependencies, {
        asrComparisonRevalidation: receipts.map(receipt => ({...receipt.binding, receiptSha256: receipt.receiptSha256})),
      });
      expect(readAudit).toHaveBeenCalledTimes(2);
      expect(replay.segments.filter(segment => segment.asr.comparisonRevalidation).length).toBe(2);
      expect(replay.segments[2].asr.comparisonRevalidation?.source.asrRecord.similarityBps).toBe(8000);
      expect(replay.segments[9].asr.comparisonRevalidation?.source.asrRecord.similarityBps).toBe(0);
      expect(replay.segments.every(segment => segment.asr.similarityBps >= 8500)).toBe(true);
      expect(fake.executeTts).not.toHaveBeenCalled(); expect(fake.executeAsr).not.toHaveBeenCalled();
      expect(fake.assertProviderReady).not.toHaveBeenCalled();
    } finally { readAudit.mockRestore(); }
  });

  it('fails the whole lifecycle when any ASR round trip is below 8500 bps', async () => {
    const classroom = formalClassroom();
    const fake = fakeDependencies(() => '完全不同的内容');

    await expect(
      completeMiraFormalAudioLifecycle(
        { buildItemId: 'build-item-003', subject: 'math', ...classroom },
        fake.dependencies,
      ),
    ).rejects.toThrow('FORMAL_AUDIO_ASR_INCOMPLETE:0:succeeded');
  });

  it('rejects zero or more than 20 speeches in a scene and more than 240 overall', async () => {
    const fake = fakeDependencies(() => '不会调用');
    await expect(
      completeMiraFormalAudioLifecycle(
        { buildItemId: 'build-item-empty', subject: 'math', ...formalClassroom(2, 0) },
        fake.dependencies,
      ),
    ).rejects.toThrow('FORMAL_AUDIO_SPEECH_COUNT_INVALID:0');
    await expect(
      completeMiraFormalAudioLifecycle(
        { buildItemId: 'build-item-scene-max', subject: 'math', ...formalClassroom(1, 21) },
        fake.dependencies,
      ),
    ).rejects.toThrow('FORMAL_AUDIO_SPEECH_COUNT_INVALID:0');
    await expect(
      completeMiraFormalAudioLifecycle(
        { buildItemId: 'build-item-total-max', subject: 'math', ...formalClassroom(13, 20) },
        fake.dependencies,
      ),
    ).rejects.toThrow('FORMAL_AUDIO_SEGMENT_COUNT_INVALID');
    expect(fake.executeTts).not.toHaveBeenCalled();
    expect(fake.executeAsr).not.toHaveBeenCalled();
  });

  it('keeps speech and ASR canonicalization aligned with backend policy v2', () => {
    expect(prepareMiraFormalSpeechText('声母 b 和韵母 a 拼成 ba。', 'chinese')).toBe(
      '声母 波 和韵母 啊 拼成 八。',
    );
    expect(prepareMiraFormalAsrComparisonText('14+7=21', 'math')).toBe('十四加七等于二十一');
    expect(normalizeMiraFormalAsrText(' 十四，加七！ ')).toBe('十四加七');
    expect(miraFormalAsrSimilarityBps('十四加七', '十四加七')).toBe(10_000);
  });

  it.each([
    ['3/5', '五分之三'],
    ['0.25', '零点二五'],
    ['0.250', '零点二五'],
    ['60%', '百分之六十'],
    ['37.5%', '百分之三十七点五'],
  ])('compares mathematical notation %s with its exact spoken form %s', (written, spoken) => {
    const expected = prepareMiraFormalAsrComparisonText(written, 'math');
    const actual = prepareMiraFormalAsrComparisonText(spoken, 'math');
    expect(expected).toBe(actual);
    expect(miraFormalAsrSimilarityBps(expected, actual)).toBe(10_000);
    expect(prepareMiraFormalSpeechText(written, 'math')).toBe(written);
  });

  it.each([
    ['3/5', '三分之五'],
    ['3/5', '五分之二'],
    ['0.25', '零点二六'],
    ['60%', '百分之六十一'],
  ])('rejects changed mathematical values %s versus %s even in a long sentence', (written, wrong) => {
    const prefix = '同学们请仔细观察当前图形，想想整体和部分之间的关系，再用自己的话解释这个结果：';
    const suffix = '。检查你的计算过程，看看分数条和显示的数字是否一致，然后继续学习。';
    expect(miraFormalAsrSimilarityBps(
      prepareMiraFormalAsrComparisonText(prefix + written + suffix, 'math'),
      prepareMiraFormalAsrComparisonText(prefix + wrong + suffix, 'math'),
    )).toBe(0);
  });

  it('replays the actual stored fraction narration without changing the speech text', () => {
    const source = '要解决的问题就是：3/5的阅读组有多少人？';
    const transcript = '要解决的问题就是五分之三的阅读组有多少人。';
    expect(prepareMiraFormalSpeechText(source, 'math')).toBe(source);
    expect(miraFormalAsrSimilarityBps(
      prepareMiraFormalAsrComparisonText(source, 'math'),
      prepareMiraFormalAsrComparisonText(transcript, 'math'),
    )).toBe(10_000);
  });

  it('keeps the actual tenth narration clause boundary when checking its fraction', () => {
    const source = '把分母变成100，五分之三就等于一百分之六十。为什么可以这样变？因为我们把每一份又平均分成了20小份，3份就变成了60小份。';
    const transcript = '把分母变成幺零零，五分之三就等于一百分之六十，为什么可以这样变？因为我们把每一份又平均分成了二十小份，三份就变成了六十小份。';
    const expected = prepareMiraFormalAsrComparisonText(source, 'math');
    expect(prepareMiraFormalSpeechText(source, 'math')).toBe(source);
    expect(miraFormalAsrSimilarityBps(expected,
      prepareMiraFormalAsrComparisonText(transcript, 'math'))).toBe(9464);
    expect(miraFormalAsrSimilarityBps(expected,
      prepareMiraFormalAsrComparisonText(transcript.replace('五分之三', '三分之五'), 'math'))).toBe(0);
    expect(miraFormalAsrSimilarityBps(expected,
      prepareMiraFormalAsrComparisonText(transcript.replace('一百分之六十', '一百分之六十一'), 'math'))).toBe(0);
  });
});
