import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  after: vi.fn(),
  claim: vi.fn(),
  read: vi.fn(),
  run: vi.fn(),
}));

vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/server')>()),
  after: mocks.after,
}));
vi.mock('@/lib/server/mira-sample-tts-credential-recovery', () => ({
  claimMiraSampleTtsCredentialRecovery: mocks.claim,
  readMiraSampleTtsCredentialRecovery: mocks.read,
  runMiraSampleTtsCredentialRecovery: mocks.run,
  MiraSampleTtsCredentialRecoveryError: class extends Error {
    constructor(
      public code: string,
      message: string,
    ) {
      super(message);
    }
  },
}));

const SOURCE_JOB_ID = 'uKQl3vMr4d';
const PARENT_RECOVERY_ID = 'omrec_383729f8f7f637dc1cdc65d4';
const ROUTE_PATH = `/api/generate-classroom/${SOURCE_JOB_ID}/deterministic-recovery/${PARENT_RECOVERY_ID}/tts-credential-recovery`;

function record(status: 'queued' | 'running' | 'succeeded' | 'failed' = 'queued') {
  return {
    schemaVersion: 'mira.openmaic.tts-credential-recovery.v1',
    kind: 'mira_sample_deterministic_tts_credential_recovery_v1',
    mode: 'deterministic_no_llm_qwen_tts_only',
    recoveryId: 'omtts_1234567890abcdefghijklmn',
    requestIdSha256: 'internal-request-hash-must-not-leak',
    source: {
      jobId: SOURCE_JOB_ID,
      rawJobFileSha256: 'raw-source-hash-must-not-leak',
    },
    parent: {
      recoveryId: PARENT_RECOVERY_ID,
      status: 'failed',
      error: { code: 'deterministic_recovery_failed' },
      calls: { tts: { expected: 10, attempted: 1, completed: 0 } },
      artifactAbsent: true,
      parentSnapshotSha256: 'a'.repeat(64),
      parentSnapshotHashBasis: 'canonical_json_v1',
      rawRecoveryFileSha256: 'raw-parent-hash-must-not-leak',
    },
    policy: {
      version: 'mira-sample-tts-credential-recovery.v1',
      classroomPolicyVersion: 'mira-sample-deterministic-classroom.v1',
      canonicalSpecSha256: 'b'.repeat(64),
      parentPatchSha256: 'c'.repeat(64),
      patchSha256: 'd'.repeat(64),
    },
    calls: {
      llm: 0,
      webSearch: 0,
      imageGeneration: 0,
      videoGeneration: 0,
      tts: {
        expected: 10,
        attempted: status === 'succeeded' ? 10 : 0,
        completed: status === 'succeeded' ? 10 : 0,
      },
    },
    status,
    step: status,
    progress: status === 'queued' ? 0 : status === 'running' ? 94 : 100,
    message: 'safe child status',
    scenesGenerated: status === 'queued' ? 0 : 10,
    totalScenes: 10,
    classroomId: 'omclass_1234567890abcdefghijk',
    createdAt: '2026-08-20T00:00:00.000Z',
    updatedAt: '2026-08-20T00:01:00.000Z',
    ...(status === 'succeeded'
      ? {
          completedAt: '2026-08-20T00:02:00.000Z',
          artifact: {
            classroomId: 'omclass_1234567890abcdefghijk',
            url: '/classroom/omclass_1234567890abcdefghijk',
            sceneCount: 10,
            audioCount: 10,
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
        }
      : {}),
  };
}

function request(body?: unknown, method = 'POST') {
  return new NextRequest(`http://127.0.0.1:3100${ROUTE_PATH}`, {
    method,
    headers: {
      'content-type': 'application/json',
      host: '127.0.0.1:3100',
      'x-forwarded-host': '127.0.0.1:3100',
      'x-forwarded-for': '127.0.0.1',
      'x-forwarded-proto': 'http',
      'x-forwarded-port': '3100',
      'x-mira-internal-token': 'internal-test-token',
    },
    ...(method === 'POST' ? { body: JSON.stringify(body) } : {}),
  });
}

const context = {
  params: Promise.resolve({ jobId: SOURCE_JOB_ID, recoveryId: PARENT_RECOVERY_ID }),
};

describe('TTS credential child recovery route', () => {
  beforeEach(() => {
    for (const mock of Object.values(mocks)) mock.mockReset();
    process.env.MIRA_OPENMAIC_TTS_CREDENTIAL_RECOVERY_ENABLED = '1';
    process.env.MIRA_OPENMAIC_TTS_CREDENTIAL_RECOVERY_SOURCE_JOB_ID = SOURCE_JOB_ID;
    process.env.MIRA_OPENMAIC_TTS_CREDENTIAL_RECOVERY_PARENT_RECOVERY_ID = PARENT_RECOVERY_ID;
    process.env.MIRA_OPENMAIC_TTS_CREDENTIAL_RECOVERY_PATCH_SHA256 = 'd'.repeat(64);
    process.env.MIRA_INTERNAL_API_TOKEN = 'internal-test-token';
  });

  afterEach(() => {
    delete process.env.MIRA_OPENMAIC_TTS_CREDENTIAL_RECOVERY_ENABLED;
    delete process.env.MIRA_OPENMAIC_TTS_CREDENTIAL_RECOVERY_SOURCE_JOB_ID;
    delete process.env.MIRA_OPENMAIC_TTS_CREDENTIAL_RECOVERY_PARENT_RECOVERY_ID;
    delete process.env.MIRA_OPENMAIC_TTS_CREDENTIAL_RECOVERY_PATCH_SHA256;
    delete process.env.MIRA_INTERNAL_API_TOKEN;
  });

  it('claims before after(), exposes only the frozen allowlist, and schedules exactly once', async () => {
    mocks.claim.mockResolvedValueOnce({ record: record('queued'), created: true });
    const { POST, maxDuration } =
      await import('@/app/api/generate-classroom/[jobId]/deterministic-recovery/[recoveryId]/tts-credential-recovery/route');
    const response = await POST(request({ recoveryRequestId: 'stage2-qwen-child-v1' }), context);
    const payload = await response.json();

    expect(maxDuration).toBe(3600);
    expect(response.status).toBe(202);
    expect(payload).toMatchObject({
      success: true,
      schemaVersion: 'mira.openmaic.tts-credential-recovery.v1',
      kind: 'mira_sample_deterministic_tts_credential_recovery_v1',
      mode: 'deterministic_no_llm_qwen_tts_only',
      recoveryId: 'omtts_1234567890abcdefghijklmn',
      pollUrl: ROUTE_PATH,
      done: false,
    });
    expect(payload.requestIdSha256).toBeUndefined();
    expect(payload.classroomId).toBeUndefined();
    expect(payload.source.rawJobFileSha256).toBeUndefined();
    expect(payload.parent.rawRecoveryFileSha256).toBeUndefined();
    expect(JSON.stringify(payload)).not.toContain('must-not-leak');
    expect(mocks.claim).toHaveBeenCalledWith({
      sourceJobId: SOURCE_JOB_ID,
      parentRecoveryId: PARENT_RECOVERY_ID,
      recoveryRequestId: 'stage2-qwen-child-v1',
      patchSha256: 'd'.repeat(64),
    });
    expect(mocks.after).toHaveBeenCalledTimes(1);
    await mocks.after.mock.calls[0][0]();
    expect(mocks.run).toHaveBeenCalledWith(SOURCE_JOB_ID, PARENT_RECOVERY_ID);

    mocks.claim.mockResolvedValueOnce({ record: record('running'), created: false });
    const repeated = await POST(request({ recoveryRequestId: 'stage2-qwen-child-v1' }), context);
    expect(repeated.status).toBe(202);
    expect(mocks.after).toHaveBeenCalledTimes(1);
  });

  it('rejects every old or expanded body before claim', async () => {
    const { POST } =
      await import('@/app/api/generate-classroom/[jobId]/deterministic-recovery/[recoveryId]/tts-credential-recovery/route');
    const invalidBodies = [
      null,
      [],
      {},
      { credentialRecoveryRequestId: 'old-name' },
      { recoveryRequestId: 'valid-child-id', mode: 'tts_credential_recovery' },
      { recoveryRequestId: 'valid-child-id', expectedParent: {} },
    ];
    for (const body of invalidBodies) {
      const response = await POST(request(body), context);
      expect(response.status).toBe(400);
    }
    expect(mocks.claim).not.toHaveBeenCalled();
  });

  it('rejects spoofed topology, wrong allowlists, and credentials before claim', async () => {
    const { POST } =
      await import('@/app/api/generate-classroom/[jobId]/deterministic-recovery/[recoveryId]/tts-credential-recovery/route');
    const body = { recoveryRequestId: 'stage2-qwen-child-v1' };
    const adversarial: Array<(req: NextRequest) => void> = [
      (req) => req.headers.set('x-forwarded-for', '203.0.113.10'),
      (req) => req.headers.set('x-forwarded-for', '127.0.0.1, 203.0.113.10'),
      (req) => req.headers.set('host', 'localhost.:3100'),
      (req) => req.headers.set('x-forwarded-host', 'example.com:3100'),
      (req) => req.headers.set('x-forwarded-proto', 'https'),
      (req) => req.headers.set('forwarded', 'for=127.0.0.1'),
      (req) => req.headers.set('x-real-ip', '127.0.0.1'),
      (req) => req.headers.set('via', '1.1 localhost'),
    ];
    for (const mutate of adversarial) {
      const req = request(body);
      mutate(req);
      expect((await POST(req, context)).status).toBe(403);
    }
    const wrongToken = request(body);
    wrongToken.headers.set('x-mira-internal-token', 'wrong');
    expect((await POST(wrongToken, context)).status).toBe(403);
    expect(mocks.claim).not.toHaveBeenCalled();
  });

  it('returns exact GET 404 and a terminal non-fallback 10/10 receipt', async () => {
    const { GET } =
      await import('@/app/api/generate-classroom/[jobId]/deterministic-recovery/[recoveryId]/tts-credential-recovery/route');
    mocks.read.mockResolvedValueOnce(null);
    const missing = await GET(request(undefined, 'GET'), context);
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({
      success: false,
      errorCode: 'INVALID_REQUEST',
      error: 'TTS credential recovery not found',
    });

    mocks.read.mockResolvedValueOnce(record('succeeded'));
    const response = await GET(request(undefined, 'GET'), context);
    const payload = await response.json();
    expect(response.status).toBe(200);
    expect(payload.done).toBe(true);
    expect(payload.calls.tts).toEqual({ expected: 10, attempted: 10, completed: 10 });
    expect(payload.artifact).toMatchObject({
      sceneCount: 10,
      audioCount: 10,
      tts: {
        providerId: 'qwen-tts',
        modelId: 'qwen3-tts-flash',
        voiceId: 'Serena',
        speechCount: 10,
        fallbackUsed: false,
      },
    });
  });
});
