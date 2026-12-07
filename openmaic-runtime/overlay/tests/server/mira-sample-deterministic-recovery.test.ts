import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const generateRecoveryArtifact = vi.fn();

vi.mock('@/lib/server/mira-sample-deterministic-classroom', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/server/mira-sample-deterministic-classroom')>()),
  generateMiraSampleDeterministicClassroom: generateRecoveryArtifact,
}));

const ORIGINAL_CWD = process.cwd();
let testDir = '';

async function sourceJobBytes(): Promise<Buffer> {
  const payload = {
    id: 'uKQl3vMr4d',
    status: 'failed',
    step: 'failed',
    progress: 54,
    message: 'Classroom generation failed',
    createdAt: '2026-08-18T10:22:55.804Z',
    updatedAt: '2026-08-18T10:36:50.864Z',
    inputSummary: {
      requirementPreview: 'MIRA_OPENMAIC_SAMPLE_STRUCTURAL_POLICY_V1\n固定一年级数学样板课堂合同',
      hasPdf: false,
      pdfTextLength: 0,
      pdfImageCount: 0,
    },
    scenesGenerated: 4,
    startedAt: '2026-08-18T10:22:55.806Z',
    totalScenes: 10,
    completedAt: '2026-08-18T10:36:50.864Z',
    error: 'structured_output_exhausted',
  };
  return Buffer.from(JSON.stringify(payload, null, 2));
}

const expectedSource = {
  status: 'failed' as const,
  error: 'structured_output_exhausted' as const,
  scenesGenerated: 4 as const,
  totalScenes: 10 as const,
};

describe('Mira deterministic recovery append-only store', () => {
  beforeEach(async () => {
    generateRecoveryArtifact.mockReset();
    testDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mira-deterministic-recovery-'));
    process.chdir(testDir);
    await fs.mkdir(path.join(testDir, 'data', 'classroom-jobs'), { recursive: true });
    await fs.writeFile(
      path.join(testDir, 'data', 'classroom-jobs', 'uKQl3vMr4d.json'),
      await sourceJobBytes(),
    );
    vi.resetModules();
  });

  afterEach(async () => {
    vi.useRealTimers();
    process.chdir(ORIGINAL_CWD);
    await fs.rm(testDir, { recursive: true, force: true });
  });

  it('claims once, preserves the failed source bytes, and hashes the frozen canonical snapshot', async () => {
    const sourcePath = path.join(testDir, 'data', 'classroom-jobs', 'uKQl3vMr4d.json');
    const originalBytes = await fs.readFile(sourcePath);
    const { canonicalMiraSampleRecoverySourceSnapshot, claimMiraSampleDeterministicRecovery } =
      await import('@/lib/server/mira-sample-deterministic-recovery');
    const first = await claimMiraSampleDeterministicRecovery({
      sourceJobId: 'uKQl3vMr4d',
      recoveryRequestId: 'stage2-number-sense-deterministic-recovery-v1',
      expectedSource,
      patchSha256: 'a'.repeat(64),
    });
    const same = await claimMiraSampleDeterministicRecovery({
      sourceJobId: 'uKQl3vMr4d',
      recoveryRequestId: 'stage2-number-sense-deterministic-recovery-v1',
      expectedSource,
      patchSha256: 'a'.repeat(64),
    });

    expect(first.created).toBe(true);
    expect(same.created).toBe(false);
    expect(same.record.recoveryId).toBe(first.record.recoveryId);
    expect(first.record.status).toBe('queued');
    expect(first.record.calls).toEqual({
      llm: 0,
      webSearch: 0,
      imageGeneration: 0,
      videoGeneration: 0,
      tts: { expected: 10, attempted: 0, completed: 0 },
    });
    expect(first.record.source.jobSnapshotHashBasis).toBe('canonical_json_v1');
    const canonical = canonicalMiraSampleRecoverySourceSnapshot({
      id: 'uKQl3vMr4d',
      completedAt: '2026-08-18T10:36:50.864Z',
    });
    expect(canonical).toBe(
      '{"completedAt":"2026-08-18T10:36:50.864Z","error":"structured_output_exhausted","id":"uKQl3vMr4d","requirementMarker":"MIRA_OPENMAIC_SAMPLE_STRUCTURAL_POLICY_V1","scenesGenerated":4,"status":"failed","totalScenes":10}',
    );
    expect(first.record.source.jobSnapshotSha256).toMatch(/^[a-f0-9]{64}$/);
    expect(await fs.readFile(sourcePath)).toEqual(originalBytes);
    await expect(
      claimMiraSampleDeterministicRecovery({
        sourceJobId: 'uKQl3vMr4d',
        recoveryRequestId: 'another-idempotency-key',
        expectedSource,
        patchSha256: 'a'.repeat(64),
      }),
    ).rejects.toMatchObject({ code: 'recovery_already_claimed' });
  });

  it('records the exact partial TTS count and never replays a failed recovery', async () => {
    const {
      claimMiraSampleDeterministicRecovery,
      readMiraSampleDeterministicRecovery,
      runMiraSampleDeterministicRecovery,
    } = await import('@/lib/server/mira-sample-deterministic-recovery');
    await claimMiraSampleDeterministicRecovery({
      sourceJobId: 'uKQl3vMr4d',
      recoveryRequestId: 'stage2-number-sense-deterministic-recovery-v1',
      expectedSource,
      patchSha256: 'b'.repeat(64),
    });
    generateRecoveryArtifact.mockImplementationOnce(async (_plan, options) => {
      await options.onTtsAttempted(1);
      await options.onTtsProgress(1);
      await options.onTtsAttempted(2);
      await options.onTtsProgress(2);
      await options.onTtsAttempted(3);
      await options.onTtsProgress(3);
      await options.onTtsAttempted(4);
      throw new Error('provider raw error https://secret.invalid?key=must-not-leak');
    });

    await runMiraSampleDeterministicRecovery('uKQl3vMr4d');
    const failed = await readMiraSampleDeterministicRecovery('uKQl3vMr4d');
    expect(failed?.status).toBe('failed');
    expect(failed?.calls.tts).toEqual({ expected: 10, attempted: 4, completed: 3 });
    expect(failed?.error).toEqual({
      code: 'deterministic_recovery_failed',
      message: 'Deterministic recovery execution failed; inspect the server log',
    });
    expect(JSON.stringify(failed)).not.toContain('secret.invalid');

    await runMiraSampleDeterministicRecovery('uKQl3vMr4d');
    expect(generateRecoveryArtifact).toHaveBeenCalledTimes(1);
  });

  it('terminally fails an expired queued claim and never schedules its generator', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-08-18T11:00:00.000Z'));
    const {
      MIRA_SAMPLE_DETERMINISTIC_RECOVERY_STALE_TIMEOUT_MS,
      claimMiraSampleDeterministicRecovery,
      readMiraSampleDeterministicRecovery,
      runMiraSampleDeterministicRecovery,
    } = await import('@/lib/server/mira-sample-deterministic-recovery');
    await claimMiraSampleDeterministicRecovery({
      sourceJobId: 'uKQl3vMr4d',
      recoveryRequestId: 'stage2-number-sense-deterministic-recovery-v1',
      expectedSource,
      patchSha256: 'c'.repeat(64),
    });

    vi.setSystemTime(
      new Date(Date.now() + MIRA_SAMPLE_DETERMINISTIC_RECOVERY_STALE_TIMEOUT_MS + 1),
    );
    const expired = await readMiraSampleDeterministicRecovery('uKQl3vMr4d');
    expect(expired).toMatchObject({
      status: 'failed',
      step: 'failed',
      calls: { tts: { expected: 10, attempted: 0, completed: 0 } },
      error: {
        code: 'deterministic_recovery_failed',
        message:
          'Deterministic recovery expired after 15 minutes without persisted progress; it will not be replayed',
      },
    });

    const repeated = await claimMiraSampleDeterministicRecovery({
      sourceJobId: 'uKQl3vMr4d',
      recoveryRequestId: 'stage2-number-sense-deterministic-recovery-v1',
      expectedSource,
      patchSha256: 'c'.repeat(64),
    });
    expect(repeated.created).toBe(false);
    expect(repeated.record.status).toBe('failed');
    await runMiraSampleDeterministicRecovery('uKQl3vMr4d');
    expect(generateRecoveryArtifact).not.toHaveBeenCalled();
  });

  it('stale-fails a running recovery and rejects its late success CAS', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-08-18T12:00:00.000Z'));
    let releaseArtifact!: (value: unknown) => void;
    let markGeneratorStarted!: () => void;
    const generatorStarted = new Promise<void>((resolve) => {
      markGeneratorStarted = resolve;
    });
    const pendingArtifact = new Promise<unknown>((resolve) => {
      releaseArtifact = resolve;
    });
    generateRecoveryArtifact.mockImplementationOnce(async () => {
      markGeneratorStarted();
      return pendingArtifact;
    });
    const {
      MIRA_SAMPLE_DETERMINISTIC_RECOVERY_STALE_TIMEOUT_MS,
      claimMiraSampleDeterministicRecovery,
      readMiraSampleDeterministicRecovery,
      runMiraSampleDeterministicRecovery,
    } = await import('@/lib/server/mira-sample-deterministic-recovery');
    await claimMiraSampleDeterministicRecovery({
      sourceJobId: 'uKQl3vMr4d',
      recoveryRequestId: 'stage2-number-sense-deterministic-recovery-v1',
      expectedSource,
      patchSha256: 'd'.repeat(64),
    });
    const run = runMiraSampleDeterministicRecovery('uKQl3vMr4d');
    await generatorStarted;
    expect((await readMiraSampleDeterministicRecovery('uKQl3vMr4d'))?.status).toBe('running');

    vi.setSystemTime(
      new Date(Date.now() + MIRA_SAMPLE_DETERMINISTIC_RECOVERY_STALE_TIMEOUT_MS + 1),
    );
    const expired = await readMiraSampleDeterministicRecovery('uKQl3vMr4d');
    expect(expired?.status).toBe('failed');
    const expiredCompletedAt = expired?.completedAt;
    releaseArtifact({
      id: 'late-orphan-classroom',
      url: '/classroom/late-orphan-classroom',
      deterministicReceipt: {
        contentSha256: 'e'.repeat(64),
        artifactSha256: 'f'.repeat(64),
        tts: {
          providerId: 'qwen-tts',
          modelId: 'qwen3-tts-flash',
          voiceId: 'Serena',
          speechCount: 10,
          fallbackUsed: false,
        },
      },
    });
    await run;

    const terminal = await readMiraSampleDeterministicRecovery('uKQl3vMr4d');
    expect(terminal?.status).toBe('failed');
    expect(terminal?.completedAt).toBe(expiredCompletedAt);
    expect(terminal?.artifact).toBeUndefined();
    expect(terminal?.calls.tts).toEqual({ expected: 10, attempted: 0, completed: 0 });
    await runMiraSampleDeterministicRecovery('uKQl3vMr4d');
    expect(generateRecoveryArtifact).toHaveBeenCalledTimes(1);
  });
});
