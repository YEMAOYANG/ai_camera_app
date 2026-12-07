import { promises as fs } from 'fs';
import { createHash } from 'node:crypto';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { executeMiraFormalTts, type MiraFormalTtsRequest } from '@/lib/server/mira-formal-audio';
import {
  executeMiraFormalProviderReadiness,
  getMiraFormalProviderReadinessPolicy,
  readMiraFormalProviderReadinessJob,
  recoverMiraFormalProviderReadinessQwenUrl,
  type MiraFormalProviderReadinessRequest,
} from '@/lib/server/mira-formal-provider-readiness';

const deepseekKey = 'deepseek-secret-never-persist';
const ttsKey = 'tts-secret-never-persist';
const asrKey = 'asr-secret-never-persist';

vi.mock('@/lib/server/provider-config', () => ({
  getServerProviders: () => ({ deepseek: { models: ['deepseek-v4-pro', 'deepseek-v4-flash', 'deepseek-flash'] } }),
  getServerWebSearchProviders: () => ({}),
  getServerImageProviders: () => ({}),
  getServerVideoProviders: () => ({}),
  getServerTTSProviders: () => ({ 'qwen-tts': { disabled: false } }),
  getServerASRProviders: () => ({ 'qwen-asr': {} }),
  resolveApiKey: () => deepseekKey,
  resolveBaseUrl: () => 'https://api.deepseek.com/v1',
  resolveTTSApiKey: () => ttsKey,
  resolveTTSBaseUrl: () => 'https://dashscope.aliyuncs.com/api/v1',
  resolveASRApiKey: () => asrKey,
  resolveASRBaseUrl: () => 'https://dashscope.aliyuncs.com/api/v1',
}));

vi.mock('dns/promises', () => ({
  lookup: async () => [{ address: '8.8.8.8', family: 4 }],
}));

function sha256(value: string | Uint8Array): string {
  return createHash('sha256').update(value).digest('hex');
}

function wavBytes(): Buffer {
  const bytes = Buffer.alloc(48);
  bytes.write('RIFF', 0, 'ascii');
  bytes.writeUInt32LE(40, 4);
  bytes.write('WAVE', 8, 'ascii');
  bytes.write('fmt ', 12, 'ascii');
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20);
  bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(16_000, 24);
  bytes.writeUInt32LE(32_000, 28);
  bytes.writeUInt16LE(2, 32);
  bytes.writeUInt16LE(16, 34);
  bytes.write('data', 36, 'ascii');
  bytes.writeUInt32LE(4, 40);
  bytes.writeInt16LE(1_000, 44);
  bytes.writeInt16LE(-1_000, 46);
  return bytes;
}

function responseBody(bytes: Buffer): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

const narration = '十可以分成一个十和零个一。';
const validationTts: MiraFormalTtsRequest = {
  requestId: 'formal-readiness-source-001',
  classroomId: 'upstream-classroom-001',
  classroomContentSha256: '1'.repeat(64),
  subject: 'math',
  teacherProfileId: 'mira_math_clear',
  teacherProfileVersion: 2,
  teacherProfileSha256: '4f5a986a765f69798c8546d7f9091fe297f2a98c5353fdd01cd1aa06884c98fb',
  teacherGender: 'male',
  sceneId: 'scene-math-00',
  sceneOrder: 239,
  actionId: 'action-math-00-speech',
  narrationSegmentId: 'segment-math-00',
  text: narration,
  textSha256: sha256(narration),
};

const requestBase: Omit<MiraFormalProviderReadinessRequest, 'validation'> = {
  schemaVersion: 'mira.openmaic.formal-provider-readiness.v2',
  requestId: 'formal-provider-readiness-001',
  buildItemId: 'build-item-001',
  releaseId: 'release-001',
  gradeCode: 'primary_1',
  targetFingerprint: '2'.repeat(64),
  runtimeClassroomId: 'runtime-classroom-001',
  runtimeRequestId: 'runtime-request-001',
  upstreamClassroomId: validationTts.classroomId,
  classroomContentSha256: validationTts.classroomContentSha256,
  audioJobTerminalReceiptSha256: '3'.repeat(64),
  routeSession: {
    schemaVersion: 'mira.openmaic.conversation-proof.v1',
    conversationProbeId: 'conversation-probe-001',
    receiptSha256: '4'.repeat(64),
    providerCall: false,
  },
};

describe('Mira formal Provider readiness runtime', () => {
  let tempRoot: string;
  let audioSha256: string;

  beforeEach(async () => {
    tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'mira-provider-readiness-'));
    process.env.MIRA_FORMAL_AUDIO_DATA_DIR = path.join(tempRoot, 'formal-audio');
    process.env.MIRA_FORMAL_PROVIDER_READINESS_DATA_DIR = path.join(tempRoot, 'readiness');
    process.env.MIRA_INTERNAL_API_TOKEN = 'internal-secret-never-persist';
    process.env.MIRA_OPENMAIC_STRUCTURED_SCENE_POLICY = 'deepseek-v4-pro-flash-v1';
    process.env.MODEL_ROUTES = JSON.stringify({
      'maic-agent-driver': {
        model: 'deepseek:deepseek-v4-pro',
        api: 'openai-completions',
        thinking: { mode: 'enabled', enabled: true },
      },
      'mira-courseware-creator': {
        model: 'deepseek:deepseek-v4-pro',
        thinking: { mode: 'disabled', enabled: false },
      },
      'mira-courseware-verifier': {
        model: 'deepseek:deepseek-v4-flash',
        thinking: { mode: 'disabled', enabled: false },
      },
      'generate-classroom': {
        model: 'deepseek:deepseek-v4-pro',
        thinking: { mode: 'disabled', enabled: false },
      },
      'web-search-query-rewrite': {
        model: 'deepseek:deepseek-v4-pro',
        thinking: { mode: 'disabled', enabled: false },
      },
    });
    const audio = wavBytes();
    const prepared = await executeMiraFormalTts(validationTts, {
      resolveAddresses: async () => ['8.8.8.8'],
      fetchImpl: vi.fn(async (input: string | URL | Request) =>
        String(input).includes('/multimodal-generation/generation')
          ? new Response(
              JSON.stringify({
                output: {
                  audio: { url: 'https://mira-test.oss-cn-beijing.aliyuncs.com/result.wav' },
                },
              }),
              { status: 200, headers: { 'content-type': 'application/json' } },
            )
          : new Response(responseBody(audio), {
              status: 200,
              headers: { 'content-type': 'audio/wav' },
            }),
      ) as typeof fetch,
    });
    audioSha256 = prepared.record.audioSha256!;
  });

  afterEach(async () => {
    delete process.env.MIRA_FORMAL_AUDIO_DATA_DIR;
    delete process.env.MIRA_FORMAL_PROVIDER_READINESS_DATA_DIR;
    delete process.env.MIRA_INTERNAL_API_TOKEN;
    delete process.env.MIRA_OPENMAIC_STRUCTURED_SCENE_POLICY;
    delete process.env.MODEL_ROUTES;
    await fs.rm(tempRoot, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  function request(
    overrides: Partial<MiraFormalProviderReadinessRequest> = {},
  ): MiraFormalProviderReadinessRequest {
    return {
      ...requestBase,
      validation: {
        subject: 'math',
        sceneOrder: validationTts.sceneOrder,
        ttsRequestId: validationTts.requestId,
        audioSha256,
        machineReceiptSha256: '5'.repeat(64),
      },
      ...overrides,
    };
  }

  function successfulFetch(observedAttempts: number[], expectedModel = 'deepseek-v4-pro') {
    return vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const current = await readMiraFormalProviderReadinessJob(requestBase.requestId);
      observedAttempts.push(current?.providerAttemptedCount || 0);
      const body = JSON.parse(String(init?.body));
      if (String(input).includes('deepseek')) {
        expect(body).toMatchObject({
          model: expectedModel,
          temperature: 0.6,
          max_tokens: 16,
          thinking: { type: 'disabled' },
        });
        expect(body).not.toHaveProperty('max_completion_tokens');
        return new Response(JSON.stringify({ choices: [{ message: { content: 'READY' } }] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (body.model === 'qwen3-asr-flash') {
        expect(body.input.messages[0].content[0].audio).toMatch(/^data:audio\/wav;base64,/);
        return new Response(
          JSON.stringify({
            output: { choices: [{ message: { content: [{ text: narration }] } }] },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      expect(body.model).toBe('qwen3-tts-flash');
      return new Response(
        JSON.stringify({
          output: {
            audio: { url: 'http://mira-test.oss-cn-beijing.aliyuncs.com/readiness.wav' },
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });
  }

  it('keeps providerCall=false as route proof and requires five real Provider calls', async () => {
    expect(getMiraFormalProviderReadinessPolicy()).toMatchObject({
      expectedProviderCallCount: 5,
      routeSessionProof: { providerCall: false },
      providerProof: { providerCall: true },
      providers: {
        deepseek: { providerId: 'deepseek', modelId: 'deepseek-v4-pro' },
        asr: { providerId: 'qwen-asr', modelId: 'qwen3-asr-flash' },
        tts: {
          chinese: { voiceId: 'Serena' },
          math: { voiceId: 'Ethan' },
          english: { voiceId: 'Jennifer' },
        },
      },
    });
    const attempts: number[] = [];
    const fetchMock = successfulFetch(attempts);
    const result = await executeMiraFormalProviderReadiness(request(), {
      fetchImpl: fetchMock as typeof fetch,
    });
    expect(result.record.state).toBe('auto_validated');
    expect(result.record.routeSessionProof.providerCall).toBe(false);
    expect(result.record.providerProof).toMatchObject({
      providerCall: true,
      expectedCallCount: 5,
      attemptedCallCount: 5,
      passedCallCount: 5,
    });
    expect(fetchMock).toHaveBeenCalledTimes(5);
    expect(attempts).toEqual([1, 2, 3, 4, 5]);
    const replay = await executeMiraFormalProviderReadiness(request(), {
      fetchImpl: vi.fn() as never,
    });
    expect(replay.created).toBe(false);
    expect(replay.record).toEqual(result.record);
  });

  it('resumes only the three Qwen TTS calls after the reviewed URL-policy fix', async () => {
    const failingFetch = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      if (String(input).includes('deepseek')) {
        return new Response(JSON.stringify({ choices: [{ message: { content: 'READY' } }] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (body.model === 'qwen3-asr-flash') {
        return new Response(
          JSON.stringify({
            output: { choices: [{ message: { content: [{ text: narration }] } }] },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({ output: { audio: { url: 'http://not-allowed.invalid/result.wav' } } }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });
    const failed = await executeMiraFormalProviderReadiness(request(), {
      fetchImpl: failingFetch as typeof fetch,
    });
    expect(failed.record).toMatchObject({
      state: 'failed',
      safeErrorCode: 'provider_response_invalid',
      providerAttemptedCount: 3,
      providerPassedCount: 2,
    });
    expect(failingFetch).toHaveBeenCalledTimes(3);

    const recoveryFetch = successfulFetch([]);
    const recovered = await recoverMiraFormalProviderReadinessQwenUrl(
      requestBase.requestId,
      failed.record.providerProof!.receiptSha256,
      { fetchImpl: recoveryFetch as typeof fetch },
    );
    expect(recovered.record).toMatchObject({
      state: 'auto_validated',
      providerAttemptedCount: 5,
      providerPassedCount: 5,
    });
    expect(recoveryFetch).toHaveBeenCalledTimes(3);
    expect(recovered.record.calls.slice(0, 2)).toEqual(failed.record.calls.slice(0, 2));
    expect(recovered.record.calls.map((call) => call.callOrdinal)).toEqual([1, 2, 3, 4, 5]);
    await expect(
      recoverMiraFormalProviderReadinessQwenUrl(
        requestBase.requestId,
        failed.record.providerProof!.receiptSha256,
        { fetchImpl: vi.fn() as never },
      ),
    ).rejects.toMatchObject({ code: 'request_conflict' });
  });

  it('rejects caller proof/Provider overrides and changed idempotent bodies', async () => {
    for (const key of [
      'provider',
      'model',
      'voice',
      'apiKey',
      'baseUrl',
      'fallback',
      'audioUrl',
      'base64',
      'providerProof',
    ]) {
      const fetchMock = vi.fn();
      await expect(
        executeMiraFormalProviderReadiness({ ...request(), [key]: 'attacker' } as never, {
          fetchImpl: fetchMock as never,
        }),
      ).rejects.toMatchObject({ code: 'invalid_request' });
      expect(fetchMock).not.toHaveBeenCalled();
    }

    const outOfRange = request();
    outOfRange.validation = { ...outOfRange.validation, sceneOrder: 240 };
    await expect(
      executeMiraFormalProviderReadiness(outOfRange, { fetchImpl: vi.fn() as never }),
    ).rejects.toMatchObject({ code: 'invalid_request' });

    const fetchMock = successfulFetch([]);
    await executeMiraFormalProviderReadiness(request(), { fetchImpl: fetchMock as typeof fetch });
    await expect(
      executeMiraFormalProviderReadiness(request({ releaseId: 'release-changed' }), {
        fetchImpl: vi.fn() as never,
      }),
    ).rejects.toMatchObject({ code: 'request_conflict' });
  });

  it('terminalizes a lost Provider response as ambiguous and never retries', async () => {
    const timeout = vi.fn(async () => {
      throw new DOMException('secret timeout detail', 'TimeoutError');
    });
    const input = request({ requestId: 'formal-provider-readiness-timeout' });
    const first = await executeMiraFormalProviderReadiness(input, {
      fetchImpl: timeout as typeof fetch,
    });
    expect(first.record).toMatchObject({
      state: 'ambiguous',
      safeErrorCode: 'provider_outcome_unknown',
      providerAttemptedCount: 1,
      providerPassedCount: 0,
    });
    const replay = await executeMiraFormalProviderReadiness(input, {
      fetchImpl: timeout as typeof fetch,
    });
    expect(replay.created).toBe(false);
    expect(timeout).toHaveBeenCalledTimes(1);
    const serialized = JSON.stringify(await readMiraFormalProviderReadinessJob(input.requestId));
    for (const forbidden of [
      deepseekKey,
      ttsKey,
      asrKey,
      'secret timeout detail',
      'base64',
      narration,
    ]) {
      expect(serialized).not.toContain(forbidden);
    }
  });

  it('marks a post-Provider completion write failure ambiguous and never redispatches', async () => {
    const actualRename = fs.rename.bind(fs);
    vi.spyOn(fs, 'rename')
      .mockImplementationOnce(actualRename)
      .mockRejectedValueOnce(new Error('secret local persistence detail'))
      .mockImplementation(actualRename);
    const fetchMock = successfulFetch([]);
    const input = request({ requestId: 'formal-provider-readiness-persist-unknown' });
    const first = await executeMiraFormalProviderReadiness(input, {
      fetchImpl: fetchMock as typeof fetch,
    });
    expect(first.record).toMatchObject({
      state: 'ambiguous',
      safeErrorCode: 'provider_completion_persist_unknown',
      providerAttemptedCount: 1,
      providerPassedCount: 0,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const replayFetch = vi.fn();
    const replay = await executeMiraFormalProviderReadiness(input, {
      fetchImpl: replayFetch as typeof fetch,
    });
    expect(replay.created).toBe(false);
    expect(replay.record.state).toBe('ambiguous');
    expect(replayFetch).not.toHaveBeenCalled();
    expect(JSON.stringify(replay.record)).not.toContain('secret local persistence detail');
  });

  it('protects POST/GET/health with exact loopback authority and sanitized receipts', async () => {
    const { NextRequest } = await import('next/server');
    const headers = {
      host: '127.0.0.1:3100',
      'x-forwarded-host': '127.0.0.1:3100',
      'x-forwarded-for': '127.0.0.1',
      'x-forwarded-proto': 'http',
      'x-forwarded-port': '3100',
      'x-mira-internal-token': 'internal-secret-never-persist',
      'content-type': 'application/json',
    };
    vi.stubGlobal('fetch', successfulFetch([]));
    const route = await import('@/app/api/mira/formal-provider-readiness/route');
    const denied = await route.POST(
      new NextRequest('http://127.0.0.1:3100/api/mira/formal-provider-readiness', {
        method: 'POST',
        headers: { ...headers, 'x-mira-internal-token': 'wrong' },
        body: JSON.stringify(request({ requestId: 'route-readiness-denied' })),
      }),
    );
    expect(denied.status).toBe(403);

    const created = await route.POST(
      new NextRequest('http://127.0.0.1:3100/api/mira/formal-provider-readiness', {
        method: 'POST',
        headers,
        body: JSON.stringify(request({ requestId: 'route-readiness-001' })),
      }),
    );
    const body = await created.json();
    expect(created.status).toBe(200);
    expect(body).toMatchObject({
      success: true,
      state: 'auto_validated',
      routeSessionProof: { providerCall: false },
      providerProof: { providerCall: true, passedCallCount: 5 },
    });
    const serialized = JSON.stringify(body);
    for (const forbidden of [
      deepseekKey,
      ttsKey,
      asrKey,
      'baseUrl',
      'audioUrl',
      'base64',
      narration,
    ]) {
      expect(serialized).not.toContain(forbidden);
    }

    const health = await import('@/app/api/health/route');
    const healthy = await health.GET(
      new NextRequest('http://127.0.0.1:3100/api/health?scope=formal-provider-readiness', {
        headers,
      }),
    );
    expect(healthy.status).toBe(200);
    const healthBody = await healthy.json();
    expect(healthBody.capabilities).toEqual({ formalProviderReadiness: true });
    expect(healthBody.runtimePolicy.formalProviderReadiness.expectedProviderCallCount).toBe(5);
  });
  it('binds current Flash readiness to a distinct request hash without skipping Qwen gates', async () => {
    process.env.MIRA_OPENMAIC_STRUCTURED_SCENE_POLICY = 'deepseek-v4.1-flash-candidate-v1';
    const input = request({ modelPolicyId: 'deepseek-v4.1-flash-candidate-v1' });
    const attempts: number[] = [];
    const fetchImpl = successfulFetch(attempts, 'deepseek-flash');
    const result = await executeMiraFormalProviderReadiness(input, { fetchImpl: fetchImpl as typeof fetch });
    expect(result.record.state).toBe('auto_validated');
    expect(result.record.modelPolicyId).toBe(input.modelPolicyId);
    expect(result.record.calls[0].modelId).toBe('deepseek-flash');
    expect(result.record.providerPassedCount).toBe(5);
    expect(getMiraFormalProviderReadinessPolicy()).toMatchObject({ modelPolicyId: input.modelPolicyId,
      expectedProviderCallCount: 5, providers: { deepseek: { modelId: 'deepseek-flash' } } });
    const duplicate = await executeMiraFormalProviderReadiness(input, { fetchImpl: fetchImpl as typeof fetch });
    expect(duplicate.created).toBe(false);
    expect(fetchImpl).toHaveBeenCalledTimes(5);
  });
  it('rejects a legacy readiness dispatch in a Flash instance before any provider call', async () => {
    process.env.MIRA_OPENMAIC_STRUCTURED_SCENE_POLICY = 'deepseek-v4.1-flash-candidate-v1';
    const fetchImpl = vi.fn();
    await expect(executeMiraFormalProviderReadiness(request(), { fetchImpl: fetchImpl as typeof fetch }))
      .rejects.toMatchObject({ code: 'invalid_request' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

});
