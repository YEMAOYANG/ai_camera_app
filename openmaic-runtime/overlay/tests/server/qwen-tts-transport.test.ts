import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/generate/tts/route';
import { generateTTS } from '@/lib/audio/tts-providers';

const logs = vi.hoisted(() => ({ info: vi.fn(), error: vi.fn() }));
const transport = vi.hoisted(() => ({
  mockFetch: null as ((url: string | URL, init?: RequestInit) => unknown) | null,
}));
vi.mock('@/lib/logger', () => ({ createLogger: () => logs }));
vi.mock('@/lib/server/usage-storage', () => ({ recordGenerationUsage: vi.fn() }));
vi.mock('@/lib/server/audio-provider-fetch', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/server/audio-provider-fetch')>();
  return {
    ...actual,
    audioProviderFetch: (
      url: string | URL,
      init?: RequestInit,
      policy?: Parameters<typeof actual.audioProviderFetch>[2],
    ) =>
      transport.mockFetch
        ? transport.mockFetch(url, init)
        : actual.audioProviderFetch(url, init, policy),
  };
});
vi.mock('@/lib/server/ssrf-guard', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/server/ssrf-guard')>();
  return {
    ...actual,
    validateUrlForSSRFWithPolicy: async (
      url: string,
      policy: Parameters<typeof actual.validateUrlForSSRFWithPolicy>[1],
    ) => (transport.mockFetch ? null : actual.validateUrlForSSRFWithPolicy(url, policy)),
  };
});

const requestId = '31333715-d820-488c-a1ab-d93c05476449';
const audioHost = 'dashscope-result-sh.oss-cn-shanghai.aliyuncs.com';
const rawUrl = `https://${audioHost}/private-audio.wav?signature=never-log-this`;
const pcm = Uint8Array.from([82, 73, 70, 70, 12, 0, 0, 0, 87, 65, 86, 69]);

function request() {
  return new NextRequest('http://localhost/api/generate/tts', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      text: '示例旁白',
      audioId: 'line-1',
      ttsProviderId: 'qwen-tts',
      ttsVoice: 'Cherry',
      ttsApiKey: 'never-log-key',
    }),
  });
}
function synth(url = rawUrl, id = requestId) {
  return Response.json({ request_id: id, output: { audio: { url } } });
}
function offlineFetch() {
  const mock = vi.fn().mockRejectedValue(new Error('Unexpected network request'));
  transport.mockFetch = mock;
  return mock;
}

describe('catalog Qwen TTS transport receipt', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    transport.mockFetch = null;
    vi.stubEnv('TTS_REQUEST_TIMEOUT_MS', '999999');
  });
  afterEach(() => {
    transport.mockFetch = null;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it.each(['synthesis_post', 'response_parse'] as const)(
    'leaves timeout during %s unknown with no additional network request',
    async (phase) => {
      const controller = new AbortController();
      const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(controller.signal);
      const abort = () => {
        const error = new DOMException('never-log-this', 'TimeoutError');
        controller.abort(error);
        throw error;
      };
      const fetch = offlineFetch().mockImplementationOnce(async () => {
        if (phase === 'synthesis_post') return abort();
        return { ok: true, json: async () => abort() };
      });

      const response = await POST(request());
      expect(response.status).toBe(500);
      expect(await response.json()).toEqual({
        success: false,
        errorCode: 'GENERATION_FAILED',
        error: 'Qwen TTS synthesis timed out.',
        ttsTransport: { phase, synthesisConfirmed: false },
      });
      expect(timeout).toHaveBeenCalledWith(110_000);
      expect(fetch).toHaveBeenCalledExactlyOnceWith(
        expect.any(String),
        expect.objectContaining({
          method: 'POST',
          signal: controller.signal,
        }),
      );
      expect(JSON.stringify(logs.error.mock.calls)).not.toContain('never-log-this');
    },
  );

  it.each([307, 308])('never follows a real HTTP %d synthesis redirect', async (status) => {
    vi.stubEnv('ALLOW_LOCAL_NETWORKS', 'true');
    const requests: Array<[string | undefined, string | undefined]> = [];
    const server = createServer((incoming, response) => {
      requests.push([incoming.method, incoming.url]);
      incoming.resume();
      if (incoming.url === '/repeat?token=never-log-this') {
        response.writeHead(400).end();
        return;
      }
      response.writeHead(status, { Location: '/repeat?token=never-log-this' }).end();
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    try {
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('Missing loopback listener');
      await expect(
        generateTTS(
          {
            providerId: 'qwen-tts',
            apiKey: 'never-log-key',
            voice: 'Cherry',
            baseUrl: `http://127.0.0.1:${address.port}`,
          },
          '示例旁白',
        ),
      ).rejects.toMatchObject({
        message: 'Qwen TTS synthesis result could not be verified.',
        httpStatus: 500,
        ttsTransport: { phase: 'synthesis_post', synthesisConfirmed: false },
      });
      expect(requests).toEqual([['POST', '/services/aigc/multimodal-generation/generation']]);
      expect(JSON.stringify([logs.info.mock.calls, logs.error.mock.calls])).not.toMatch(
        /never-log|\/repeat/,
      );
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
    }
  });

  it('does not GET when buffered JSON resolves after the synthesis budget aborts', async () => {
    const controller = new AbortController();
    vi.spyOn(AbortSignal, 'timeout').mockReturnValue(controller.signal);
    const fetch = offlineFetch().mockResolvedValueOnce({
      ok: true,
      json: async () => {
        controller.abort(new DOMException('never-log-this', 'TimeoutError'));
        return { request_id: requestId, output: { audio: { url: rawUrl } } };
      },
    });
    const response = await POST(request());
    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({
      ttsTransport: { phase: 'response_parse', synthesisConfirmed: false },
    });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(logs.info).not.toHaveBeenCalledWith('Qwen synthesis confirmed', expect.anything());
  });

  it('repeats only the same trusted audio GET after a transient failure and preserves success', async () => {
    const fetch = offlineFetch()
      .mockResolvedValueOnce(synth())
      .mockResolvedValueOnce(new Response('never-log-this', { status: 503 }))
      .mockResolvedValueOnce(new Response(pcm));
    const response = await POST(request());

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      success: true,
      audioId: 'line-1',
      base64: Buffer.from(pcm).toString('base64'),
      format: 'wav',
    });
    expect(
      fetch.mock.calls.map(([url, options]) => [String(url), options.method ?? 'GET']),
    ).toEqual([
      [expect.stringContaining('/generation'), 'POST'],
      [rawUrl, 'GET'],
      [rawUrl, 'GET'],
    ]);
    expect(logs.info).toHaveBeenCalledWith(
      'Qwen synthesis confirmed',
      expect.objectContaining({
        providerRequestId: requestId,
        synthesisConfirmed: true,
      }),
    );
  });

  it('gives each GET its own 30s budget after the POST confirms synthesis', async () => {
    vi.useFakeTimers();
    try {
      const fetch = offlineFetch()
        .mockResolvedValueOnce(synth())
        .mockImplementation(
          (_url, options: RequestInit) =>
            new Promise((_resolve, reject) => {
              const signal = options.signal!;
              signal.addEventListener('abort', () => reject(signal.reason), { once: true });
            }),
        );
      const pending = POST(request());
      await vi.advanceTimersByTimeAsync(29_999);
      expect(fetch).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(30_000);
      expect(fetch).toHaveBeenCalledTimes(3);
      await vi.advanceTimersByTimeAsync(1);

      const response = await pending;
      expect(response.status).toBe(504);
      expect(await response.json()).toMatchObject({
        ttsTransport: { phase: 'audio_get', synthesisConfirmed: true, audioGetAttempts: 2 },
      });
      expect(fetch.mock.calls[1][1].signal).not.toBe(fetch.mock.calls[2][1].signal);
    } finally {
      vi.useRealTimers();
    }
  });

  it('retains the verified safe receipt after both GETs fail without exposing provider data', async () => {
    const fetch = offlineFetch()
      .mockResolvedValueOnce(synth())
      .mockResolvedValueOnce(new Response('never-log-this', { status: 503 }))
      .mockRejectedValueOnce(new Error(`secret detail ${rawUrl} never-log-key`));

    const response = await POST(request());
    expect(response.status).toBe(502);
    const body = await response.json();
    expect(body).toEqual({
      success: false,
      errorCode: 'QWEN_TTS_ERROR',
      error: 'The generated Qwen audio could not be downloaded.',
      ttsTransport: {
        phase: 'audio_get',
        synthesisConfirmed: true,
        providerRequestId: requestId,
        audioUrlSha256: createHash('sha256').update(rawUrl).digest('hex'),
        audioHost,
        audioGetAttempts: 2,
      },
    });
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(JSON.stringify([body, logs.info.mock.calls, logs.error.mock.calls])).not.toMatch(
      /never-log|private-audio/,
    );
  });

  it.each([403, 429])(
    'does not repeat a permanent HTTP %d GET or pass its rate limit as a POST rejection',
    async (status) => {
      const fetch = offlineFetch()
        .mockResolvedValueOnce(synth())
        .mockResolvedValueOnce(new Response(null, { status }));
      const response = await POST(request());
      expect(response.status).toBe(status === 429 ? 502 : status);
      expect(await response.json()).toMatchObject({
        ttsTransport: { phase: 'audio_get', synthesisConfirmed: true, audioGetAttempts: 1 },
      });
      expect(fetch).toHaveBeenCalledTimes(2);
    },
  );

  it('retries only the confirmed audio GET when the synthesis has no request ID', async () => {
    const fetch = offlineFetch()
      .mockResolvedValueOnce(synth(rawUrl, ''))
      .mockResolvedValueOnce(new Response(null, { status: 500 }))
      .mockResolvedValueOnce(new Response(pcm));
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      success: true,
      audioId: 'line-1',
      base64: Buffer.from(pcm).toString('base64'),
      format: 'wav',
    });
    expect(
      fetch.mock.calls.map(([url, options]) => [String(url), options.method ?? 'GET']),
    ).toEqual([
      [expect.stringContaining('/generation'), 'POST'],
      [rawUrl, 'GET'],
      [rawUrl, 'GET'],
    ]);
    expect(logs.info).toHaveBeenCalledWith(
      'Qwen synthesis confirmed',
      expect.objectContaining({ synthesisConfirmed: true, providerRequestId: undefined }),
    );
  });

  it('does not fetch audio from a provider JSON error even if it supplies an allowed URL', async () => {
    const fetch = offlineFetch().mockResolvedValueOnce(
      Response.json({
        code: 'UpstreamFailure',
        request_id: requestId,
        output: { audio: { url: rawUrl } },
      }),
    );
    const response = await POST(request());
    expect(response.status).toBe(502);
    expect(await response.json()).toMatchObject({
      ttsTransport: { phase: 'response_parse', synthesisConfirmed: false },
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('rejects an untrusted result and drops a nonconforming request id without starting any GET', async () => {
    const fetch = offlineFetch().mockResolvedValueOnce(
      synth(
        'https://untrusted.invalid/private.wav?secret=never-log-this',
        'https://untrusted.invalid/never-log-this',
      ),
    );
    const response = await POST(request());
    expect(response.status).toBe(502);
    expect(await response.json()).toMatchObject({
      ttsTransport: { phase: 'response_parse', synthesisConfirmed: false },
    });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(logs.error.mock.calls)).not.toMatch(/never-log|untrusted\.invalid/);
  });
});
