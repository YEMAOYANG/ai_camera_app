import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { generateTTS } from '@/lib/audio/tts-providers';

const transport = vi.hoisted(() => ({
  fetch: vi.fn(),
}));

vi.mock('@/lib/server/audio-provider-fetch', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/server/audio-provider-fetch')>();
  return {
    ...actual,
    audioProviderFetch: (url: string | URL, init?: RequestInit) => transport.fetch(url, init),
  };
});

vi.mock('@/lib/server/ssrf-guard', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/server/ssrf-guard')>();
  return {
    ...actual,
    validateUrlForSSRFWithPolicy: async () => null,
  };
});

const config = {
  providerId: 'qwen-tts' as const,
  modelId: 'qwen3-tts-flash',
  apiKey: 'offline-test-key',
  baseUrl: 'https://dashscope.invalid/api/v1',
  voice: 'Serena',
};

const synthesisResponse = () => ({
  ok: true,
  json: async () => ({ output: { audio: { url: 'https://dashscope.invalid/qwen.wav' } } }),
});

describe('Qwen TTS bounded network contract', () => {
  beforeEach(() => {
    vi.stubEnv('TTS_REQUEST_TIMEOUT_MS', '');
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('bounds synthesis and the separate audio download with no retry', async () => {
    const synthesisSignal = new AbortController().signal;
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(synthesisSignal);
    const downloadTimeout = vi.spyOn(globalThis, 'setTimeout');
    const audio = Uint8Array.from([82, 73, 70, 70]);
    const fetchMock = transport.fetch
      .mockReset()
      .mockResolvedValueOnce(synthesisResponse())
      .mockResolvedValueOnce(new Response(audio, { headers: { 'content-type': 'audio/wav' } }));

    const result = await generateTTS(config, '我们来认识二十以内的数。');

    expect(result.audio).toEqual(audio);
    expect(timeout.mock.calls).toEqual([[30_000]]);
    expect(downloadTimeout.mock.calls.some(([, delay]) => delay === 30_000)).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ signal: synthesisSignal });
    expect(fetchMock.mock.calls[1][1]).toEqual({ signal: expect.any(AbortSignal), redirect: 'error' });
    expect(fetchMock.mock.calls[1][1].signal).not.toBe(synthesisSignal);
  });

  it('propagates a synthesis timeout after one attempt and never starts the download', async () => {
    const controller = new AbortController();
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(controller.signal);
    const timeoutError = new DOMException('offline timeout', 'TimeoutError');
    controller.abort(timeoutError);
    const fetchMock = transport.fetch.mockReset().mockRejectedValueOnce(timeoutError);

    await expect(generateTTS(config, '第一段语音')).rejects.toMatchObject({
      name: 'TTSRequestTimeoutError', provider: 'qwen-tts',
    });
    expect(timeout.mock.calls).toEqual([[30_000]]);
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it('propagates the audio download deadline after exactly one synthesis and one download', async () => {
    vi.useFakeTimers();
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(new AbortController().signal);
    const fetchMock = transport.fetch
      .mockReset()
      .mockResolvedValueOnce(synthesisResponse())
      .mockImplementationOnce((_url, options: RequestInit) => new Promise((_resolve, reject) => {
        options.signal!.addEventListener('abort', () => reject(options.signal!.reason), { once: true });
      }));

    const pending = expect(generateTTS(config, '第四段语音')).rejects.toMatchObject({
      name: 'QwenTTSError', httpStatus: 504,
    });
    await vi.advanceTimersByTimeAsync(30_000);
    await pending;
    expect(timeout.mock.calls).toEqual([[30_000]]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
