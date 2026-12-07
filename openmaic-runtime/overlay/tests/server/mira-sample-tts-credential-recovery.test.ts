import { createHash } from 'crypto';
import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const generateChildArtifact = vi.fn();

vi.mock('@/lib/server/mira-sample-deterministic-classroom', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/server/mira-sample-deterministic-classroom')>()),
  generateMiraSampleDeterministicClassroom: generateChildArtifact,
}));
vi.mock('@/lib/persistence/server-provider', () => ({
  getServerPersistenceProvider: async () => ({
    pool: { query: async () => ({ rows: [] }) },
  }),
}));

const ORIGINAL_CWD = process.cwd();
const SOURCE_JOB_ID = 'uKQl3vMr4d';
const PARENT_RECOVERY_ID = 'omrec_383729f8f7f637dc1cdc65d4';
const REQUEST_ID = 'stage2-qwen-credential-child-v1';
let testDir = '';
let sourceBytes = Buffer.alloc(0);
let parentBytes = Buffer.alloc(0);

function sha256(value: string | Uint8Array): string {
  return createHash('sha256').update(value).digest('hex');
}

function wavBytes(index: number): Buffer {
  const bytes = Buffer.alloc(64, index);
  bytes.write('RIFF', 0, 'ascii');
  bytes.writeUInt32LE(bytes.length - 8, 4);
  bytes.write('WAVE', 8, 'ascii');
  bytes.write('fmt ', 12, 'ascii');
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20);
  bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(24_000, 24);
  bytes.writeUInt32LE(48_000, 28);
  bytes.writeUInt16LE(2, 32);
  bytes.writeUInt16LE(16, 34);
  bytes.write('data', 36, 'ascii');
  bytes.writeUInt32LE(bytes.length - 44, 40);
  bytes[44] = index;
  return bytes;
}

async function writeFrozenFixtures() {
  sourceBytes = Buffer.from(
    JSON.stringify(
      {
        id: SOURCE_JOB_ID,
        status: 'failed',
        error: 'structured_output_exhausted',
        scenesGenerated: 4,
        totalScenes: 10,
      },
      null,
      2,
    ),
  );
  parentBytes = Buffer.from(
    JSON.stringify(
      {
        schemaVersion: 'mira.openmaic.deterministic-recovery.v1',
        kind: 'mira_sample_deterministic_no_llm_v1',
        recoveryId: PARENT_RECOVERY_ID,
        mode: 'deterministic_no_llm',
        requestIdSha256: 'parent-request-hash',
        source: {
          jobId: SOURCE_JOB_ID,
          rawJobFileSha256: sha256(sourceBytes),
        },
        policy: {
          marker: 'MIRA_OPENMAIC_SAMPLE_STRUCTURAL_POLICY_V1',
          version: 'mira-sample-deterministic-classroom.v1',
          canonicalSpecSha256:
            '879040700d374f045058b09cbf6ed6e956ebf97d8c8d9008477063458c5ef7b6',
          patchSha256:
            '92cd17617965a54d2a1f8a2dee166d62fd52b2a17855c3b5b3d9624ba163b781',
        },
        calls: {
          llm: 0,
          webSearch: 0,
          imageGeneration: 0,
          videoGeneration: 0,
          tts: { expected: 10, attempted: 1, completed: 0 },
        },
        status: 'failed',
        error: {
          code: 'deterministic_recovery_failed',
          message: 'safe parent failure',
        },
      },
      null,
      2,
    ),
  );
  await fs.mkdir(path.join(testDir, 'data', 'classroom-jobs'), { recursive: true });
  await fs.mkdir(path.join(testDir, 'data', 'classroom-recoveries'), { recursive: true });
  await fs.writeFile(
    path.join(testDir, 'data', 'classroom-jobs', `${SOURCE_JOB_ID}.json`),
    sourceBytes,
  );
  await fs.writeFile(
    path.join(testDir, 'data', 'classroom-recoveries', `${SOURCE_JOB_ID}.json`),
    parentBytes,
  );
}

async function claimFixture() {
  const { claimMiraSampleTtsCredentialRecovery } =
    await import('@/lib/server/mira-sample-tts-credential-recovery');
  return claimMiraSampleTtsCredentialRecovery({
    sourceJobId: SOURCE_JOB_ID,
    parentRecoveryId: PARENT_RECOVERY_ID,
    recoveryRequestId: REQUEST_ID,
    patchSha256: '8'.repeat(64),
    expectedParentRawSha256: sha256(parentBytes),
    expectedSourceRawSha256: sha256(sourceBytes),
  });
}

async function installSuccessfulMaterializer(options: { createRaceTarget?: boolean } = {}) {
  const classroomModule = await import('@/lib/server/mira-sample-deterministic-classroom');
  generateChildArtifact.mockImplementationOnce(async (plan, generateOptions) => {
    expect(generateOptions.baseUrl).toBe('');
    expect(generateOptions.classroomId).toMatch(/^omclass_[a-f0-9]{24}$/);
    expect(generateOptions.storageDirectory).toContain('classroom-recovery-staging');
    const { stage, scenes } = classroomModule.buildMiraSampleDeterministicDraft(
      plan,
      generateOptions.classroomId,
    );
    await generateOptions.onProgress?.({
      step: 'generating_scenes',
      progress: 88,
      message: 'safe scene progress',
      scenesGenerated: 10,
      totalScenes: 10,
    });
    const audio: Array<{
      actionId: string;
      relativePath: string;
      bytes: number;
      sha256: string;
    }> = [];
    await fs.mkdir(path.join(generateOptions.storageDirectory, 'audio'), { recursive: true });
    let index = 0;
    for (const scene of scenes) {
      for (const action of scene.actions || []) {
        if (action.type !== 'speech') continue;
        index += 1;
        await generateOptions.onTtsAttempted?.(index);
        const filename = `tts_s${scene.order}_${action.id}.wav`;
        const bytes = wavBytes(index);
        await fs.writeFile(path.join(generateOptions.storageDirectory, 'audio', filename), bytes);
        Object.assign(action, {
          audioId: `tts_s${scene.order}_${action.id}`,
          audioUrl: `/api/classroom-media/${stage.id}/audio/${filename}`,
          audioMetadata: {
            schemaVersion: 'mira.openmaic.speech-audio.v1',
            providerId: 'qwen-tts',
            modelId: 'qwen3-tts-flash',
            voiceId: 'Serena',
            fallbackUsed: false,
          },
        });
        audio.push({
          actionId: action.id,
          relativePath: `audio/${filename}`,
          bytes: bytes.length,
          sha256: sha256(bytes),
        });
        await generateOptions.onTtsProgress?.(index);
      }
    }
    const persisted = {
      id: stage.id,
      stage,
      scenes,
      createdAt: '2026-08-20T00:00:00.000Z',
      url: `/classroom/${stage.id}`,
    };
    await fs.writeFile(
      path.join(generateOptions.storageDirectory, 'classroom.json'),
      JSON.stringify(persisted, null, 2),
    );
    const contentSha256 = sha256(JSON.stringify({ stage, scenes }));
    const artifactSha256 = sha256(JSON.stringify({ contentSha256, audio }));
    if (options.createRaceTarget) {
      const target = path.join(testDir, 'data', 'classrooms', stage.id);
      await fs.mkdir(target, { recursive: true });
      await fs.writeFile(path.join(target, 'owner-sentinel'), 'must-survive');
    }
    return {
      id: stage.id,
      url: `/classroom/${stage.id}`,
      stage,
      scenes,
      scenesCount: 10,
      createdAt: persisted.createdAt,
      deterministicReceipt: {
        schemaVersion: 'mira.openmaic.deterministic-classroom-receipt.v1',
        kind: 'mira_sample_deterministic_no_llm_v1',
        mode: 'deterministic_no_llm',
        policyVersion: 'mira-sample-deterministic-classroom.v1',
        canonicalSpecSha256:
          '879040700d374f045058b09cbf6ed6e956ebf97d8c8d9008477063458c5ef7b6',
        calls: {
          llm: 0,
          webSearch: 0,
          imageGeneration: 0,
          videoGeneration: 0,
          tts: 10,
        },
        contentSha256,
        artifactSha256,
        audio,
        tts: {
          providerId: 'qwen-tts',
          modelId: 'qwen3-tts-flash',
          voiceId: 'Serena',
          speechCount: 10,
          fallbackUsed: false,
        },
      },
    };
  });
}

describe('Mira sample append-only TTS credential child recovery', () => {
  beforeEach(async () => {
    generateChildArtifact.mockReset();
    testDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mira-tts-credential-child-'));
    process.chdir(testDir);
    process.env.MIRA_OPENMAIC_REQUIRE_QWEN_TTS = '1';
    process.env.MIRA_OPENMAIC_QWEN_TTS_MODEL = 'qwen3-tts-flash';
    process.env.MIRA_OPENMAIC_QWEN_TTS_VOICE = 'Serena';
    await writeFrozenFixtures();
    vi.resetModules();
  });

  afterEach(async () => {
    vi.useRealTimers();
    delete process.env.MIRA_OPENMAIC_REQUIRE_QWEN_TTS;
    delete process.env.MIRA_OPENMAIC_QWEN_TTS_MODEL;
    delete process.env.MIRA_OPENMAIC_QWEN_TTS_VOICE;
    process.chdir(ORIGINAL_CWD);
    await fs.rm(testDir, { recursive: true, force: true });
  });

  it('claims one child before work, preserves parent/source bytes, and freezes cross-language IDs', async () => {
    const {
      canonicalMiraSampleTtsCredentialParentSnapshot,
      claimMiraSampleTtsCredentialRecovery,
      deriveMiraSampleTtsCredentialClassroomId,
      deriveMiraSampleTtsCredentialRecoveryId,
    } = await import('@/lib/server/mira-sample-tts-credential-recovery');
    const first = await claimFixture();
    const same = await claimFixture();

    expect(first.created).toBe(true);
    expect(same.created).toBe(false);
    expect(first.record.recoveryId).toBe(
      deriveMiraSampleTtsCredentialRecoveryId(SOURCE_JOB_ID, PARENT_RECOVERY_ID, REQUEST_ID),
    );
    expect(first.record.recoveryId).toBe('omtts_c7af8d9674def5168b43e8c8');
    expect(first.record.classroomId).toBe(
      deriveMiraSampleTtsCredentialClassroomId(first.record.recoveryId),
    );
    expect(first.record.classroomId).toBe('omclass_3741522de821a05cfb932e6e');
    expect(first.record.recoveryId).toMatch(/^omtts_[a-f0-9]{24}$/);
    expect(first.record.classroomId).toMatch(/^omclass_[a-f0-9]{24}$/);
    expect(canonicalMiraSampleTtsCredentialParentSnapshot()).toBe(
      '{"artifactAbsent":true,"calls":{"tts":{"attempted":1,"completed":0,"expected":10}},"error":{"code":"deterministic_recovery_failed"},"recoveryId":"omrec_383729f8f7f637dc1cdc65d4","status":"failed"}',
    );
    expect(first.record.parent.parentSnapshotSha256).toBe(
      '745f05912348ea17ae9f28fdcff68a21a3485b9c0d2687c85a69d1720e972764',
    );
    expect(first.record.calls.tts).toEqual({ expected: 10, attempted: 0, completed: 0 });
    expect(await fs.readFile(path.join(testDir, 'data', 'classroom-jobs', `${SOURCE_JOB_ID}.json`))).toEqual(
      sourceBytes,
    );
    expect(
      await fs.readFile(path.join(testDir, 'data', 'classroom-recoveries', `${SOURCE_JOB_ID}.json`)),
    ).toEqual(parentBytes);
    await expect(
      claimMiraSampleTtsCredentialRecovery({
        sourceJobId: SOURCE_JOB_ID,
        parentRecoveryId: PARENT_RECOVERY_ID,
        recoveryRequestId: 'different-child-request-v1',
        patchSha256: '8'.repeat(64),
        expectedParentRawSha256: sha256(parentBytes),
        expectedSourceRawSha256: sha256(sourceBytes),
      }),
    ).rejects.toMatchObject({ code: 'recovery_already_claimed' });
  });

  it('publishes exactly ten isolated WAVs with one atomic directory rename and never reruns', async () => {
    const claimed = await claimFixture();
    await installSuccessfulMaterializer();
    const { readMiraSampleTtsCredentialRecovery, runMiraSampleTtsCredentialRecovery } =
      await import('@/lib/server/mira-sample-tts-credential-recovery');

    await runMiraSampleTtsCredentialRecovery(SOURCE_JOB_ID, PARENT_RECOVERY_ID);
    const succeeded = await readMiraSampleTtsCredentialRecovery(SOURCE_JOB_ID, PARENT_RECOVERY_ID);
    expect(succeeded).toMatchObject({
      status: 'succeeded',
      progress: 100,
      scenesGenerated: 10,
      calls: {
        llm: 0,
        webSearch: 0,
        imageGeneration: 0,
        videoGeneration: 0,
        tts: { expected: 10, attempted: 10, completed: 10 },
      },
      artifact: {
        classroomId: claimed.record.classroomId,
        sceneCount: 10,
        audioCount: 10,
        tts: {
          providerId: 'qwen-tts',
          modelId: 'qwen3-tts-flash',
          voiceId: 'Serena',
          speechCount: 10,
          fallbackUsed: false,
        },
      },
    });
    const finalArtifact = path.join(
      testDir,
      'data',
      'classrooms',
      claimed.record.classroomId,
      'artifact',
    );
    const publishedAudio = await fs.readdir(path.join(finalArtifact, 'audio'));
    expect(publishedAudio).toHaveLength(10);
    expect(JSON.parse(await fs.readFile(path.join(finalArtifact, 'classroom.json'), 'utf8')).id).toBe(
      claimed.record.classroomId,
    );
    await fs.writeFile(
      path.join(testDir, 'data', 'classrooms', `${claimed.record.classroomId}.json`),
      JSON.stringify({ id: 'flat-shadow-must-not-win' }),
    );
    await fs.writeFile(
      path.join(testDir, 'data', 'classrooms', claimed.record.classroomId, 'classroom.json'),
      JSON.stringify({ id: 'legacy-shadow-must-not-win' }),
    );
    const { readClassroom } = await import('@/lib/server/classroom-storage');
    expect((await readClassroom(claimed.record.classroomId))?.id).toBe(
      claimed.record.classroomId,
    );
    const { GET: getMedia } =
      await import('@/app/api/classroom-media/[classroomId]/[...path]/route');
    const mediaResponse = await getMedia(new NextRequest('http://localhost/unused'), {
      params: Promise.resolve({
        classroomId: claimed.record.classroomId,
        path: ['audio', publishedAudio[0]],
      }),
    });
    expect(mediaResponse.status).toBe(200);
    expect(Buffer.from(await mediaResponse.arrayBuffer()).subarray(0, 4).toString('ascii')).toBe(
      'RIFF',
    );
    await expect(
      fs.lstat(
        path.join(testDir, 'data', 'classroom-recovery-staging', claimed.record.recoveryId),
      ),
    ).rejects.toMatchObject({ code: 'ENOENT' });
    expect(await fs.readFile(path.join(testDir, 'data', 'classroom-jobs', `${SOURCE_JOB_ID}.json`))).toEqual(
      sourceBytes,
    );
    expect(
      await fs.readFile(path.join(testDir, 'data', 'classroom-recoveries', `${SOURCE_JOB_ID}.json`)),
    ).toEqual(parentBytes);

    await runMiraSampleTtsCredentialRecovery(SOURCE_JOB_ID, PARENT_RECOVERY_ID);
    expect(generateChildArtifact).toHaveBeenCalledTimes(1);
  });

  it('records partial counts, leaves staging unreachable, and terminally refuses replay', async () => {
    const claimed = await claimFixture();
    generateChildArtifact.mockImplementationOnce(async (_plan, options) => {
      await options.onTtsAttempted?.(1);
      await options.onTtsProgress?.(1);
      await options.onTtsAttempted?.(2);
      await options.onTtsProgress?.(2);
      await options.onTtsAttempted?.(3);
      await options.onTtsProgress?.(3);
      await options.onTtsAttempted?.(4);
      throw new Error('provider detail must never enter record');
    });
    const { readMiraSampleTtsCredentialRecovery, runMiraSampleTtsCredentialRecovery } =
      await import('@/lib/server/mira-sample-tts-credential-recovery');
    await runMiraSampleTtsCredentialRecovery(SOURCE_JOB_ID, PARENT_RECOVERY_ID);
    const failed = await readMiraSampleTtsCredentialRecovery(SOURCE_JOB_ID, PARENT_RECOVERY_ID);
    expect(failed).toMatchObject({
      status: 'failed',
      progress: 100,
      calls: { tts: { expected: 10, attempted: 4, completed: 3 } },
      error: {
        code: 'tts_credential_recovery_failed',
        message: 'TTS credential recovery execution failed; inspect the server log',
      },
    });
    expect(JSON.stringify(failed)).not.toContain('provider detail');
    await expect(
      fs.lstat(path.join(testDir, 'data', 'classrooms', claimed.record.classroomId)),
    ).rejects.toMatchObject({ code: 'ENOENT' });
    expect(
      await fs.lstat(
        path.join(testDir, 'data', 'classroom-recovery-staging', claimed.record.recoveryId),
      ),
    ).toBeTruthy();

    const { GET: getMedia } =
      await import('@/app/api/classroom-media/[classroomId]/[...path]/route');
    const mediaResponse = await getMedia(new NextRequest('http://localhost/unused'), {
      params: Promise.resolve({
        classroomId: claimed.record.classroomId,
        path: ['audio', 'partial.wav'],
      }),
    });
    expect(mediaResponse.status).toBe(404);
    await runMiraSampleTtsCredentialRecovery(SOURCE_JOB_ID, PARENT_RECOVERY_ID);
    expect(generateChildArtifact).toHaveBeenCalledTimes(1);
  });

  it('does not overwrite a destination that appears after claim', async () => {
    const claimed = await claimFixture();
    await installSuccessfulMaterializer({ createRaceTarget: true });
    const { readMiraSampleTtsCredentialRecovery, runMiraSampleTtsCredentialRecovery } =
      await import('@/lib/server/mira-sample-tts-credential-recovery');
    await runMiraSampleTtsCredentialRecovery(SOURCE_JOB_ID, PARENT_RECOVERY_ID);
    const failed = await readMiraSampleTtsCredentialRecovery(SOURCE_JOB_ID, PARENT_RECOVERY_ID);
    expect(failed?.status).toBe('failed');
    const finalDirectory = path.join(testDir, 'data', 'classrooms', claimed.record.classroomId);
    expect(await fs.readFile(path.join(finalDirectory, 'owner-sentinel'), 'utf8')).toBe(
      'must-survive',
    );
    await expect(fs.lstat(path.join(finalDirectory, 'artifact'))).rejects.toMatchObject({
      code: 'ENOENT',
    });
  });

  it('stale-fails a queued child without scheduling its generator', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-08-20T00:00:00.000Z'));
    await claimFixture();
    const {
      MIRA_SAMPLE_TTS_CREDENTIAL_RECOVERY_STALE_TIMEOUT_MS,
      readMiraSampleTtsCredentialRecovery,
      runMiraSampleTtsCredentialRecovery,
    } = await import('@/lib/server/mira-sample-tts-credential-recovery');
    vi.setSystemTime(
      new Date(Date.now() + MIRA_SAMPLE_TTS_CREDENTIAL_RECOVERY_STALE_TIMEOUT_MS + 1),
    );
    const queuedExpired = await readMiraSampleTtsCredentialRecovery(
      SOURCE_JOB_ID,
      PARENT_RECOVERY_ID,
    );
    expect(queuedExpired).toMatchObject({ status: 'failed', progress: 100 });
    await runMiraSampleTtsCredentialRecovery(SOURCE_JOB_ID, PARENT_RECOVERY_ID);
    expect(generateChildArtifact).not.toHaveBeenCalled();
  });

  it('stale-fails a running child and rejects its late generator result without publication', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-08-20T01:00:00.000Z'));
    const claimed = await claimFixture();
    let markStarted!: () => void;
    let release!: (value: unknown) => void;
    const started = new Promise<void>((resolve) => {
      markStarted = resolve;
    });
    const pending = new Promise<unknown>((resolve) => {
      release = resolve;
    });
    generateChildArtifact.mockImplementationOnce(async () => {
      markStarted();
      return pending;
    });
    const {
      MIRA_SAMPLE_TTS_CREDENTIAL_RECOVERY_STALE_TIMEOUT_MS,
      readMiraSampleTtsCredentialRecovery,
      runMiraSampleTtsCredentialRecovery,
    } = await import('@/lib/server/mira-sample-tts-credential-recovery');
    const run = runMiraSampleTtsCredentialRecovery(SOURCE_JOB_ID, PARENT_RECOVERY_ID);
    await started;
    expect(
      (await readMiraSampleTtsCredentialRecovery(SOURCE_JOB_ID, PARENT_RECOVERY_ID))?.status,
    ).toBe('running');
    vi.setSystemTime(
      new Date(Date.now() + MIRA_SAMPLE_TTS_CREDENTIAL_RECOVERY_STALE_TIMEOUT_MS + 1),
    );
    const expired = await readMiraSampleTtsCredentialRecovery(SOURCE_JOB_ID, PARENT_RECOVERY_ID);
    expect(expired).toMatchObject({ status: 'failed', progress: 100 });
    const completedAt = expired?.completedAt;
    release({ deterministicReceipt: {} });
    await run;

    const terminal = await readMiraSampleTtsCredentialRecovery(SOURCE_JOB_ID, PARENT_RECOVERY_ID);
    expect(terminal?.status).toBe('failed');
    expect(terminal?.completedAt).toBe(completedAt);
    expect(terminal?.artifact).toBeUndefined();
    await expect(
      fs.lstat(path.join(testDir, 'data', 'classrooms', claimed.record.classroomId)),
    ).rejects.toMatchObject({ code: 'ENOENT' });
    await runMiraSampleTtsCredentialRecovery(SOURCE_JOB_ID, PARENT_RECOVERY_ID);
    expect(generateChildArtifact).toHaveBeenCalledTimes(1);
  });
});
