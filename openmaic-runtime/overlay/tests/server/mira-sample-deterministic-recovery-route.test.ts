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
vi.mock('@/lib/server/mira-sample-deterministic-recovery', () => ({
  claimMiraSampleDeterministicRecovery: mocks.claim,
  readMiraSampleDeterministicRecovery: mocks.read,
  runMiraSampleDeterministicRecovery: mocks.run,
  MiraSampleDeterministicRecoveryError: class extends Error {
    constructor(
      public code: string,
      message: string,
    ) {
      super(message);
    }
  },
}));

function record(status: 'queued' | 'running' | 'succeeded' | 'failed' = 'queued') {
  return {
    schemaVersion: 'mira.openmaic.deterministic-recovery.v1',
    kind: 'mira_sample_deterministic_no_llm_v1',
    recoveryId: 'omrec_1234567890abcdefghijklmn',
    mode: 'deterministic_no_llm',
    requestIdSha256: 'do-not-expose',
    source: {
      jobId: 'uKQl3vMr4d',
      status: 'failed',
      error: 'structured_output_exhausted',
      scenesGenerated: 4,
      totalScenes: 10,
      completedAt: '2026-08-18T10:36:50.864Z',
      jobSnapshotSha256: 'a'.repeat(64),
      jobSnapshotHashBasis: 'canonical_json_v1',
      rawJobFileSha256: 'raw-do-not-expose',
    },
    policy: {
      marker: 'MIRA_OPENMAIC_SAMPLE_STRUCTURAL_POLICY_V1',
      version: 'mira-sample-deterministic-classroom.v1',
      canonicalSpecSha256: 'b'.repeat(64),
      patchSha256: 'c'.repeat(64),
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
    step: status === 'queued' ? 'queued' : status,
    progress: status === 'succeeded' ? 100 : 0,
    message: 'safe status',
    scenesGenerated: status === 'succeeded' ? 10 : 0,
    totalScenes: 10,
    createdAt: '2026-08-18T11:00:00.000Z',
    updatedAt: '2026-08-18T11:00:00.000Z',
    ...(status === 'succeeded'
      ? {
          completedAt: '2026-08-18T11:02:00.000Z',
          artifact: {
            classroomId: 'classroom-1',
            url: '/classroom/classroom-1',
            sceneCount: 10,
            contentSha256: 'd'.repeat(64),
            artifactSha256: 'e'.repeat(64),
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

function request(
  body: object,
  url = 'http://127.0.0.1:3100/api/generate-classroom/uKQl3vMr4d/deterministic-recovery',
) {
  return new NextRequest(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      host: '127.0.0.1:3100',
      'x-forwarded-host': '127.0.0.1:3100',
      'x-forwarded-for': '127.0.0.1',
      'x-forwarded-proto': 'http',
      'x-forwarded-port': '3100',
      'x-mira-internal-token': 'internal-test-token',
    },
    body: JSON.stringify(body),
  });
}

function directGetRequest() {
  return new NextRequest(
    'http://127.0.0.1:3100/api/generate-classroom/uKQl3vMr4d/deterministic-recovery',
    {
      headers: {
        host: '127.0.0.1:3100',
        'x-forwarded-host': '127.0.0.1:3100',
        'x-forwarded-for': '127.0.0.1',
        'x-forwarded-proto': 'http',
        'x-forwarded-port': '3100',
        'x-mira-internal-token': 'internal-test-token',
      },
    },
  );
}

const exactBody = {
  recoveryRequestId: 'stage2-number-sense-deterministic-recovery-v1',
  expectedSource: {
    status: 'failed',
    error: 'structured_output_exhausted',
    scenesGenerated: 4,
    totalScenes: 10,
  },
};

describe('deterministic recovery route', () => {
  beforeEach(() => {
    for (const mock of Object.values(mocks)) mock.mockReset();
    process.env.MIRA_OPENMAIC_DETERMINISTIC_RECOVERY_ENABLED = '1';
    process.env.MIRA_OPENMAIC_DETERMINISTIC_RECOVERY_SOURCE_JOB_ID = 'uKQl3vMr4d';
    process.env.MIRA_OPENMAIC_DETERMINISTIC_RECOVERY_PATCH_SHA256 = 'c'.repeat(64);
    process.env.MIRA_INTERNAL_API_TOKEN = 'internal-test-token';
  });

  afterEach(() => {
    delete process.env.MIRA_OPENMAIC_DETERMINISTIC_RECOVERY_ENABLED;
    delete process.env.MIRA_OPENMAIC_DETERMINISTIC_RECOVERY_SOURCE_JOB_ID;
    delete process.env.MIRA_OPENMAIC_DETERMINISTIC_RECOVERY_PATCH_SHA256;
    delete process.env.MIRA_INTERNAL_API_TOKEN;
  });

  it('claims before scheduling after(), returns a flattened allowlisted receipt, and schedules once', async () => {
    mocks.claim.mockResolvedValueOnce({ record: record('queued'), created: true });
    const { POST, maxDuration } =
      await import('@/app/api/generate-classroom/[jobId]/deterministic-recovery/route');
    const response = await POST(request(exactBody), {
      params: Promise.resolve({ jobId: 'uKQl3vMr4d' }),
    });
    const payload = await response.json();

    expect(maxDuration).toBe(3600);
    expect(response.status).toBe(202);
    expect(payload.success).toBe(true);
    expect(payload.schemaVersion).toBe('mira.openmaic.deterministic-recovery.v1');
    expect(payload.requestIdSha256).toBeUndefined();
    expect(payload.source.rawJobFileSha256).toBeUndefined();
    expect(mocks.after).toHaveBeenCalledTimes(1);
    const callback = mocks.after.mock.calls[0][0];
    await callback();
    expect(mocks.run).toHaveBeenCalledWith('uKQl3vMr4d');

    mocks.claim.mockResolvedValueOnce({ record: record('running'), created: false });
    const repeated = await POST(request(exactBody), {
      params: Promise.resolve({ jobId: 'uKQl3vMr4d' }),
    });
    expect(repeated.status).toBe(202);
    expect(mocks.after).toHaveBeenCalledTimes(1);
  });

  it('rejects contract drift, forwarded/public requests, and invalid credentials before claim', async () => {
    const { POST } =
      await import('@/app/api/generate-classroom/[jobId]/deterministic-recovery/route');
    const extra = await POST(request({ ...exactBody, extra: true }), {
      params: Promise.resolve({ jobId: 'uKQl3vMr4d' }),
    });
    expect(extra.status).toBe(400);

    const publicRequest = request(
      exactBody,
      'http://192.168.1.50:3100/api/generate-classroom/uKQl3vMr4d/deterministic-recovery',
    );
    const publicResponse = await POST(publicRequest, {
      params: Promise.resolve({ jobId: 'uKQl3vMr4d' }),
    });
    expect(publicResponse.status).toBe(403);

    const badToken = request(exactBody);
    badToken.headers.set('x-mira-internal-token', 'wrong-token');
    const denied = await POST(badToken, {
      params: Promise.resolve({ jobId: 'uKQl3vMr4d' }),
    });
    expect(denied.status).toBe(403);
    expect(mocks.claim).not.toHaveBeenCalled();
  });

  it('accepts only the exact Next 16 direct-loopback header topology', async () => {
    mocks.claim.mockResolvedValue({ record: record('queued'), created: false });
    const { POST } =
      await import('@/app/api/generate-classroom/[jobId]/deterministic-recovery/route');
    const exact = await POST(request(exactBody), {
      params: Promise.resolve({ jobId: 'uKQl3vMr4d' }),
    });
    expect(exact.status).toBe(202);
    expect(mocks.claim).toHaveBeenCalledOnce();

    const adversarialCases: Array<[string, (req: NextRequest) => void]> = [
      ['public forwarded-for', (req) => req.headers.set('x-forwarded-for', '203.0.113.8')],
      [
        'mixed forwarded-for chain',
        (req) => req.headers.set('x-forwarded-for', '127.0.0.1, 203.0.113.8'),
      ],
      ['missing forwarded-for', (req) => req.headers.delete('x-forwarded-for')],
      ['missing host', (req) => req.headers.delete('host')],
      ['missing forwarded-host', (req) => req.headers.delete('x-forwarded-host')],
      ['missing forwarded-proto', (req) => req.headers.delete('x-forwarded-proto')],
      ['missing forwarded-port', (req) => req.headers.delete('x-forwarded-port')],
      ['forwarded-for with port', (req) => req.headers.set('x-forwarded-for', '127.0.0.1:3100')],
      [
        'IPv4-mapped forwarded-for',
        (req) => req.headers.set('x-forwarded-for', '::ffff:127.0.0.1'),
      ],
      ['zone-id forwarded-for', (req) => req.headers.set('x-forwarded-for', 'fe80::1%lo0')],
      ['public host', (req) => req.headers.set('host', '192.168.1.50:3100')],
      ['multi host', (req) => req.headers.set('host', '127.0.0.1:3100, localhost:3100')],
      ['host userinfo', (req) => req.headers.set('host', 'user@127.0.0.1:3100')],
      ['host trailing dot', (req) => req.headers.set('host', 'localhost.:3100')],
      ['IPv4-mapped host', (req) => req.headers.set('host', '[::ffff:127.0.0.1]:3100')],
      ['public forwarded-host', (req) => req.headers.set('x-forwarded-host', 'example.com:3100')],
      [
        'multi forwarded-host',
        (req) => req.headers.set('x-forwarded-host', '127.0.0.1:3100, localhost:3100'),
      ],
      [
        'IPv4-mapped forwarded-host',
        (req) => req.headers.set('x-forwarded-host', '[::ffff:127.0.0.1]:3100'),
      ],
      ['wrong forwarded port', (req) => req.headers.set('x-forwarded-port', '3101')],
      ['wrong forwarded proto', (req) => req.headers.set('x-forwarded-proto', 'https')],
      ['RFC Forwarded', (req) => req.headers.set('forwarded', 'for=127.0.0.1;host=localhost:3100')],
      ['x-real-ip', (req) => req.headers.set('x-real-ip', '127.0.0.1')],
      ['via', (req) => req.headers.set('via', '1.1 localhost')],
    ];
    mocks.claim.mockClear();
    for (const [label, mutate] of adversarialCases) {
      const req = request(exactBody);
      mutate(req);
      const response = await POST(req, {
        params: Promise.resolve({ jobId: 'uKQl3vMr4d' }),
      });
      expect(response.status, label).toBe(403);
    }
    expect(mocks.claim).not.toHaveBeenCalled();
  });

  it('returns a terminal receipt with explicit non-fallback Qwen TTS identity', async () => {
    mocks.read.mockResolvedValue(record('succeeded'));
    const { GET } =
      await import('@/app/api/generate-classroom/[jobId]/deterministic-recovery/route');
    const req = directGetRequest();
    const response = await GET(req, { params: Promise.resolve({ jobId: 'uKQl3vMr4d' }) });
    const payload = await response.json();
    expect(response.status).toBe(200);
    expect(payload.done).toBe(true);
    expect(payload.artifact.tts).toEqual({
      providerId: 'qwen-tts',
      modelId: 'qwen3-tts-flash',
      voiceId: 'Serena',
      speechCount: 10,
      fallbackUsed: false,
    });
  });
});
