import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as paidBudget from '@/lib/server/mira-paid-budget';
import { qualitySha } from '@/lib/server/mira-formal-quality-contract';
import { prepareMiraEnglishTtsPronunciation, MIRA_FORMAL_ENGLISH_TTS_PRONUNCIATION_POLICY }
  from '@/lib/server/mira-formal-english-pronunciation';
import { prepareMiraMathTtsPronunciation, MIRA_FORMAL_MATH_TTS_PRONUNCIATION_POLICY }
  from '@/lib/server/mira-formal-math-pronunciation';
import {
  MIRA_FORMAL_AUDIO_POLICY,
  MiraFormalAudioError,
  assertMiraFormalTtsRequest,
  executeMiraFormalAsr,
  executeMiraFormalTts,
  getMiraFormalAudioRuntimePolicy,
  readMiraFormalAsrJob,
  readMiraFormalTtsJob,
  type MiraFormalTtsRequest,
} from '@/lib/server/mira-formal-audio';

const ttsKey = 'tts-secret-never-persist';
const asrKey = 'asr-secret-never-persist';

vi.mock('@/lib/server/provider-config', () => ({
  getServerProviders: () => ({}),
  getServerWebSearchProviders: () => ({}),
  getServerImageProviders: () => ({}),
  getServerVideoProviders: () => ({}),
  getServerTTSProviders: () => ({ 'qwen-tts': { disabled: false } }),
  getServerASRProviders: () => ({ 'qwen-asr': {} }),
  resolveTTSApiKey: () => ttsKey,
  resolveTTSBaseUrl: () => 'https://dashscope.aliyuncs.com/api/v1',
  resolveASRApiKey: () => asrKey,
  resolveASRBaseUrl: () => 'https://dashscope.aliyuncs.com/api/v1',
}));

vi.mock('dns/promises', () => ({
  lookup: async () => [{ address: '8.8.8.8', family: 4 }],
}));

function sha256Text(value: string): string {
  return require('crypto').createHash('sha256').update(value).digest('hex');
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

function streamingWavBytes(): Buffer {
  const bytes = wavBytes();
  bytes.writeUInt32LE(0x7fffffbf, 4);
  bytes.writeUInt32LE(0x7fffff9b, 40);
  return bytes;
}

function responseBody(bytes: Buffer): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

const narration = '十可以分成一个十和零个一。';
const mathTtsRequest: MiraFormalTtsRequest = {
  requestId: 'formal-tts-math-001',
  classroomId: 'omclass_math_001',
  classroomContentSha256: '1'.repeat(64),
  subject: 'math',
  teacherProfileId: 'mira_math_clear',
  teacherProfileVersion: 2,
  teacherProfileSha256: '4f5a986a765f69798c8546d7f9091fe297f2a98c5353fdd01cd1aa06884c98fb',
  teacherGender: 'male',
  sceneId: 'scene_math_00',
  sceneOrder: 0,
  actionId: 'action_math_00_speech',
  narrationSegmentId: 'segment_math_00',
  text: narration,
  textSha256: sha256Text(narration),
};

const englishNarration = '大写字母 H 和小写字母 h 是同一个字母。';
const englishTtsRequest: MiraFormalTtsRequest = {
  requestId: 'formal-tts-english-001',
  classroomId: '-omclass_english_001',
  classroomContentSha256: '2'.repeat(64),
  subject: 'english',
  teacherProfileId: 'mira_english_standard',
  teacherProfileVersion: 2,
  teacherProfileSha256: '4725f27c5438c0f68fe8923ac977fa1dd01452b990ac58912b880320750ee040',
  teacherGender: 'female',
  sceneId: 'scene_english_00',
  sceneOrder: 0,
  actionId: 'action_english_00_speech',
  narrationSegmentId: 'segment_english_00',
  text: englishNarration,
  textSha256: sha256Text(englishNarration),
};

describe('Mira formal subject Qwen audio runtime', () => {
  let tempRoot: string;

  beforeEach(async () => {
    tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'mira-formal-audio-'));
    process.env.MIRA_FORMAL_AUDIO_DATA_DIR = tempRoot;
    process.env.MIRA_INTERNAL_API_TOKEN = 'internal-secret-never-persist';
  });

  afterEach(async () => {
    delete process.env.MIRA_FORMAL_AUDIO_DATA_DIR;
    delete process.env.MIRA_INTERNAL_API_TOKEN;
    await fs.rm(tempRoot, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  it('freezes the three subject teachers and never mutates the sample Serena policy', () => {
    expect(getMiraFormalAudioRuntimePolicy()).toEqual(MIRA_FORMAL_AUDIO_POLICY);
    expect(MIRA_FORMAL_AUDIO_POLICY).toMatchObject({
      schemaVersion: 'mira.openmaic.formal-audio.v1',
      segmentCount: { mode: 'per_speech_action', min: 1, max: 240 },
      tts: { providerId: 'qwen-tts', modelId: 'qwen3-tts-flash', fallbackAllowed: false },
      asr: { providerId: 'qwen-asr', modelId: 'qwen3-asr-flash', fallbackAllowed: false },
      subjects: {
        chinese: {
          teacherName: '小语老师',
          teacherGender: 'female',
          voiceGender: 'female',
          voiceId: 'Serena',
          languageCode: 'zh-CN',
        },
        math: {
          teacherName: '小数老师',
          teacherGender: 'male',
          voiceGender: 'male',
          voiceId: 'Ethan',
          languageCode: 'zh-CN',
        },
        english: {
          teacherName: 'Mia 老师',
          teacherGender: 'female',
          voiceGender: 'female',
          voiceId: 'Jennifer',
          languageCode: 'en-US',
          instructionLanguageCode: 'zh-CN',
          qwenLanguageType: 'Chinese',
          qwenAsrLanguage: 'zh',
        },
      },
    });
  });

  it('accepts global speech ordinal 239 and rejects 240', () => {
    expect(assertMiraFormalTtsRequest({ ...mathTtsRequest, sceneOrder: 239 }).sceneOrder).toBe(239);
    expect(() => assertMiraFormalTtsRequest({ ...mathTtsRequest, sceneOrder: 240 })).toThrow(
      MiraFormalAudioError,
    );
  });

  it('persists the TTS attempt before fetch and replays without a second provider call', async () => {
    const audio = wavBytes();
    let observedAttempt = false;
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/multimodal-generation/generation')) {
        const persisted = await readMiraFormalTtsJob(mathTtsRequest.requestId);
        observedAttempt = Boolean(persisted?.providerAttemptedAt && persisted.state === 'running');
        const requestBody = JSON.parse(String(init?.body));
        expect(requestBody).toMatchObject({
          model: 'qwen3-tts-flash',
          input: { text: narration, voice: 'Ethan', language_type: 'Chinese' },
        });
        return new Response(
          JSON.stringify({
            output: { audio: { url: 'https://mira-test.oss-cn-beijing.aliyuncs.com/result.wav' } },
          }),
          {
            status: 200,
            headers: { 'content-type': 'application/json' },
          },
        );
      }
      return new Response(responseBody(audio), {
        status: 200,
        headers: { 'content-type': 'audio/wav', 'content-length': String(audio.byteLength) },
      });
    });

    const first = await executeMiraFormalTts(mathTtsRequest, {
      fetchImpl: fetchMock as typeof fetch,
      resolveAddresses: async () => ['8.8.8.8'],
    });
    const replay = await executeMiraFormalTts(mathTtsRequest, {
      fetchImpl: fetchMock as typeof fetch,
      resolveAddresses: async () => ['8.8.8.8'],
    });

    expect(observedAttempt).toBe(true);
    expect(first.created).toBe(true);
    expect(first.record.state).toBe('succeeded');
    expect(first.record.voiceId).toBe('Ethan');
    expect(replay.created).toBe(false);
    expect(replay.record).toEqual(first.record);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const serialized = JSON.stringify(await readMiraFormalTtsJob(mathTtsRequest.requestId));
    expect(serialized).not.toContain(ttsKey);
    expect(serialized).not.toContain('oss-cn-beijing');
  });

  it('binds and meters the actual mathematical pronunciation while retaining logical identity', async () => {
    const text = '所以1/4 = 0.25 = 25%，百分号%表示每一百。';
    const input = { ...mathTtsRequest, text, textSha256: sha256Text(text) };
    const spoken = prepareMiraMathTtsPronunciation(text);
    const operation = vi.spyOn(paidBudget, 'budgetedOperation').mockImplementation(
      async (_provider, _model, _request, _measurement, work) => work());
    const audio = wavBytes();
    const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      if (String(url).includes('/multimodal-generation/generation')) {
        const sent = JSON.parse(String(init?.body));
        expect(sent.input.text).toBe(spoken);
        const stored = await readMiraFormalTtsJob(input.requestId);
        expect(stored?.textSha256).toBe(input.textSha256);
        expect(stored?.providerPronunciation).toMatchObject({
          policyVersion: MIRA_FORMAL_MATH_TTS_PRONUNCIATION_POLICY,
          sourceTextSha256: input.textSha256, textSha256: sha256Text(spoken),
          characters: Array.from(spoken).length,
        });
        return new Response(JSON.stringify({ output: { audio: {
          url: 'https://mira-test.oss-cn-beijing.aliyuncs.com/result.wav',
        } } }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      return new Response(responseBody(audio), { status: 200,
        headers: { 'content-type': 'audio/wav', 'content-length': String(audio.byteLength) } });
    });
    const first = await executeMiraFormalTts(input, { fetchImpl: fetchMock as typeof fetch,
      resolveAddresses: async () => ['8.8.8.8'] });
    expect(first.record.state).toBe('succeeded');
    expect(operation).toHaveBeenCalledTimes(1);
    const reservation = operation.mock.calls[0];
    expect(reservation[2]).toMatchObject({ logicalRequest: input,
      providerPronunciation: first.record.providerPronunciation, providerRequest: { input: { text: spoken } } });
    expect(reservation[3]).toEqual({ calls: 1, characters: Array.from(spoken).length });
    expect(Array.from(spoken).length).not.toBe(Array.from(text).length);
    const replay = await executeMiraFormalTts(input, { fetchImpl: fetchMock as typeof fetch });
    expect(replay.created).toBe(false);
    expect(replay.record).toEqual(first.record);
    expect(operation).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it.each(['比如 walk,走。昨天走了,就是 walked。w-a-l-k-e-d。', '哪些动词加 -ed,哪些是换了个新模样?'])
  ('audits and meters only physical English pronunciation, retaining logical identity: %s', async text => {
    const input = Object.freeze({...englishTtsRequest, text, textSha256: sha256Text(text)});
    const spoken = prepareMiraEnglishTtsPronunciation(text);
    const operation = vi.spyOn(paidBudget, 'budgetedOperation').mockImplementation(
      async (_provider, _model, _request, _measurement, work) => work());
    const audio = wavBytes();
    const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      if (String(url).includes('/multimodal-generation/generation')) {
        const body = JSON.parse(String(init?.body));
        expect(body.input).toEqual({text: spoken, voice: 'Jennifer', language_type: 'Chinese'});
        const stored = await readMiraFormalTtsJob(input.requestId);
        expect(stored?.requestSha256).toBe(qualitySha(input));
        expect(stored?.textSha256).toBe(input.textSha256);
        expect(stored?.providerPronunciation).toEqual({
          policyVersion: MIRA_FORMAL_ENGLISH_TTS_PRONUNCIATION_POLICY,
          sourceTextSha256: input.textSha256, textSha256: sha256Text(spoken),
          characters: Array.from(spoken).length, providerBodySha256: qualitySha(body),
        });
        return new Response(JSON.stringify({output:{audio:{url:'https://mira-test.oss-cn-beijing.aliyuncs.com/result.wav'}}}),
          {status:200,headers:{'content-type':'application/json'}});
      }
      return new Response(responseBody(audio), {status:200,
        headers:{'content-type':'audio/wav','content-length':String(audio.byteLength)}});
    });
    const first = await executeMiraFormalTts(input, {fetchImpl:fetchMock as typeof fetch,
      resolveAddresses:async()=>['8.8.8.8']});
    expect(first.record.state).toBe('succeeded');
    expect(operation.mock.calls[0][2]).toMatchObject({logicalRequest:input,
      providerPronunciation:first.record.providerPronunciation,providerRequest:{input:{text:spoken}}});
    expect(operation.mock.calls[0][3]).toEqual({calls:1,characters:Array.from(spoken).length});
    const replay = await executeMiraFormalTts(input,{fetchImpl:fetchMock as typeof fetch});
    expect(replay).toEqual({created:false,record:first.record});
    expect(operation).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(input.text).toBe(text);
    // An older successful logical job may have no pronunciation metadata.
    // Keep its WAV/record unchanged instead of retroactively charging again.
    const {providerPronunciation: _proof, ...legacy} = first.record;
    await fs.writeFile(path.join(tempRoot,'jobs/tts',sha256Text(input.requestId)+'.json'),JSON.stringify(legacy));
    const cached = await executeMiraFormalTts(input,{fetchImpl:fetchMock as typeof fetch});
    expect(cached).toEqual({created:false,record:legacy});
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(operation).toHaveBeenCalledTimes(1);
    expect(await fs.readFile(path.join(tempRoot,'assets',legacy.assetFileName!))).toEqual(audio);
  });

  it('preserves the ordinary English provider text and logical paid request key', async () => {
    const operation = vi.spyOn(paidBudget,'budgetedOperation').mockImplementation(
      async (_provider,_model,_request,_measurement,work)=>work());
    const audio = wavBytes();
    const fetchMock = vi.fn(async (url:string | URL | Request,init?:RequestInit)=>{
      if(String(url).includes('/multimodal-generation/generation')) {
        expect(JSON.parse(String(init?.body)).input.text).toBe(englishNarration);
        return new Response(JSON.stringify({output:{audio:{url:'https://mira-test.oss-cn-beijing.aliyuncs.com/result.wav'}}}),
          {status:200,headers:{'content-type':'application/json'}});
      }
      return new Response(responseBody(audio),{status:200,headers:{'content-type':'audio/wav'}});
    });
    const result=await executeMiraFormalTts(englishTtsRequest,{fetchImpl:fetchMock as typeof fetch,
      resolveAddresses:async()=>['8.8.8.8']});
    expect(result.record.state).toBe('succeeded');
    expect(result.record.providerPronunciation).toBeUndefined();
    expect(operation.mock.calls[0][2]).toEqual(englishTtsRequest);
    expect(operation.mock.calls[0][3]).toEqual({calls:1,characters:Array.from(englishNarration).length});
  });

  it('upgrades an allowlisted DashScope OSS audio URL to HTTPS before download', async () => {
    const audio = streamingWavBytes();
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('/multimodal-generation/generation')) {
        return new Response(
          JSON.stringify({
            output: {
              audio: {
                url: 'http://dashscope-result-bj.oss-cn-beijing.aliyuncs.com/result.wav?Expires=1&Signature=test',
              },
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      expect(url).toBe(
        'https://dashscope-result-bj.oss-cn-beijing.aliyuncs.com/result.wav?Expires=1&Signature=test',
      );
      return new Response(responseBody(audio), {
        status: 200,
        headers: { 'content-type': 'audio/x-wav', 'content-length': String(audio.byteLength) },
      });
    });

    const result = await executeMiraFormalTts(
      { ...mathTtsRequest, requestId: 'formal-tts-http-upgrade-001' },
      {
        fetchImpl: fetchMock as typeof fetch,
        resolveAddresses: async (hostname) => {
          expect(hostname).toBe('dashscope-result-bj.oss-cn-beijing.aliyuncs.com');
          return ['8.8.8.8'];
        },
      },
    );

    expect(result.record.state).toBe('succeeded');
    expect(result.record.audioSha256).toBe(
      require('crypto').createHash('sha256').update(wavBytes()).digest('hex'),
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('rejects caller provider overrides and changed idempotent bodies', async () => {
    const forbidden = [
      'provider',
      'model',
      'voice',
      'apiKey',
      'baseUrl',
      'fallback',
      'audioUrl',
      'base64',
    ];
    for (const key of forbidden) {
      await expect(
        executeMiraFormalTts({ ...mathTtsRequest, [key]: 'attacker' } as never, {
          fetchImpl: vi.fn() as never,
          resolveAddresses: async () => ['8.8.8.8'],
        }),
      ).rejects.toMatchObject({ code: 'invalid_request' });
    }

    const never = vi.fn();
    const hanging = new Promise<Response>(() => undefined);
    void executeMiraFormalTts(mathTtsRequest, {
      fetchImpl: never.mockReturnValue(hanging) as never,
      resolveAddresses: async () => ['8.8.8.8'],
    });
    await vi.waitFor(async () => {
      expect(
        (await readMiraFormalTtsJob(mathTtsRequest.requestId))?.providerAttemptedAt,
      ).toBeTruthy();
    });
    await expect(
      executeMiraFormalTts(
        { ...mathTtsRequest, text: 'changed', textSha256: sha256Text('changed') },
        {
          fetchImpl: vi.fn() as never,
          resolveAddresses: async () => ['8.8.8.8'],
        },
      ),
    ).rejects.toBeInstanceOf(MiraFormalAudioError);
    await expect(
      executeMiraFormalTts(
        { ...mathTtsRequest, text: 'changed', textSha256: sha256Text('changed') },
        {
          fetchImpl: vi.fn() as never,
          resolveAddresses: async () => ['8.8.8.8'],
        },
      ),
    ).rejects.toMatchObject({ code: 'request_conflict' });
  });

  it('terminalizes explicit failures and ambiguous outcomes without retrying', async () => {
    const providerRejected = vi.fn(
      async () =>
        new Response('{}', {
          status: 500,
          headers: { 'content-type': 'application/json' },
        }),
    );
    const rejectedRequest = { ...mathTtsRequest, requestId: 'formal-tts-rejected-001' };
    const rejected = await executeMiraFormalTts(rejectedRequest, {
      fetchImpl: providerRejected as typeof fetch,
      resolveAddresses: async () => ['8.8.8.8'],
    });
    expect(rejected.record).toMatchObject({
      state: 'failed',
      safeErrorCode: 'provider_rejected',
    });
    await executeMiraFormalTts(rejectedRequest, {
      fetchImpl: providerRejected as typeof fetch,
      resolveAddresses: async () => ['8.8.8.8'],
    });
    expect(providerRejected).toHaveBeenCalledTimes(1);

    const timeout = vi.fn(async () => {
      throw new DOMException('secret timeout detail', 'TimeoutError');
    });
    const timeoutRequest = { ...mathTtsRequest, requestId: 'formal-tts-timeout-001' };
    const ambiguous = await executeMiraFormalTts(timeoutRequest, {
      fetchImpl: timeout as typeof fetch,
      resolveAddresses: async () => ['8.8.8.8'],
    });
    expect(ambiguous.record).toMatchObject({
      state: 'ambiguous',
      safeErrorCode: 'provider_outcome_unknown',
    });
    await executeMiraFormalTts(timeoutRequest, {
      fetchImpl: timeout as typeof fetch,
      resolveAddresses: async () => ['8.8.8.8'],
    });
    expect(timeout).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(ambiguous.record)).not.toContain('secret timeout detail');
  });

  it('turns a stale attempted job ambiguous and never dispatches it again', async () => {
    const hanging = vi.fn(() => new Promise<Response>(() => undefined));
    const request = { ...mathTtsRequest, requestId: 'formal-tts-stale-001' };
    void executeMiraFormalTts(request, {
      fetchImpl: hanging as typeof fetch,
      resolveAddresses: async () => ['8.8.8.8'],
      now: () => new Date('2026-08-25T00:00:00.000Z'),
    });
    await vi.waitFor(async () => {
      expect(
        (await readMiraFormalTtsJob(request.requestId, new Date('2026-08-25T00:00:01.000Z')))
          ?.providerAttemptedAt,
      ).toBeTruthy();
    });
    const future = new Date('2026-08-25T00:06:00.000Z');
    const stale = await readMiraFormalTtsJob(request.requestId, future);
    expect(stale).toMatchObject({
      state: 'ambiguous',
      safeErrorCode: 'stale_provider_outcome_unknown',
    });
    const replayFetch = vi.fn();
    const replay = await executeMiraFormalTts(request, {
      fetchImpl: replayFetch as typeof fetch,
      resolveAddresses: async () => ['8.8.8.8'],
      now: () => future,
    });
    expect(replay.created).toBe(false);
    expect(replay.record.state).toBe('ambiguous');
    expect(replayFetch).not.toHaveBeenCalled();
    expect(hanging).toHaveBeenCalledTimes(1);
  });

  it('rejects a mismatched formal teacher gender and profile hash before fetch', async () => {
    for (const mutation of [
      { teacherGender: 'female' },
      { teacherProfileSha256: 'f'.repeat(64) },
      { teacherProfileId: 'mira_chinese_gentle' },
    ]) {
      const fetchMock = vi.fn();
      await expect(
        executeMiraFormalTts({ ...mathTtsRequest, ...mutation } as never, {
          fetchImpl: fetchMock as never,
          resolveAddresses: async () => ['8.8.8.8'],
        }),
      ).rejects.toMatchObject({ code: 'invalid_request' });
      expect(fetchMock).not.toHaveBeenCalled();
    }
  });

  it('rejects redirect escape, private resolution, wrong MIME, and oversize media', async () => {
    const synthesis = () =>
      new Response(
        JSON.stringify({
          output: {
            audio: {
              url: 'https://mira-test.oss-cn-beijing.aliyuncs.com/result.wav',
            },
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );

    const redirectFetch = vi
      .fn()
      .mockResolvedValueOnce(synthesis())
      .mockResolvedValueOnce(
        new Response(null, {
          status: 302,
          headers: { location: 'https://127.0.0.1/private.wav' },
        }),
      );
    const redirect = await executeMiraFormalTts(
      { ...mathTtsRequest, requestId: 'formal-tts-redirect-001' },
      {
        fetchImpl: redirectFetch as typeof fetch,
        resolveAddresses: async () => ['8.8.8.8'],
      },
    );
    expect(redirect.record).toMatchObject({ state: 'failed', safeErrorCode: 'media_url_rejected' });

    const privateFetch = vi.fn().mockResolvedValueOnce(synthesis());
    const privateMedia = await executeMiraFormalTts(
      { ...mathTtsRequest, requestId: 'formal-tts-private-001' },
      {
        fetchImpl: privateFetch as typeof fetch,
        resolveAddresses: async () => ['127.0.0.1'],
      },
    );
    expect(privateMedia.record).toMatchObject({
      state: 'failed',
      safeErrorCode: 'media_host_rejected',
    });
    expect(privateFetch).toHaveBeenCalledTimes(1);

    const mimeFetch = vi
      .fn()
      .mockResolvedValueOnce(synthesis())
      .mockResolvedValueOnce(
        new Response(responseBody(wavBytes()), {
          status: 200,
          headers: { 'content-type': 'audio/mpeg' },
        }),
      );
    const wrongMime = await executeMiraFormalTts(
      { ...mathTtsRequest, requestId: 'formal-tts-mime-001' },
      { fetchImpl: mimeFetch as typeof fetch, resolveAddresses: async () => ['8.8.8.8'] },
    );
    expect(wrongMime.record).toMatchObject({
      state: 'failed',
      safeErrorCode: 'media_mime_invalid',
    });

    const oversizeFetch = vi
      .fn()
      .mockResolvedValueOnce(synthesis())
      .mockResolvedValueOnce(
        new Response(responseBody(wavBytes()), {
          status: 200,
          headers: { 'content-type': 'audio/wav', 'content-length': String(16 * 1024 * 1024 + 1) },
        }),
      );
    const oversize = await executeMiraFormalTts(
      { ...mathTtsRequest, requestId: 'formal-tts-oversize-001' },
      { fetchImpl: oversizeFetch as typeof fetch, resolveAddresses: async () => ['8.8.8.8'] },
    );
    expect(oversize.record).toMatchObject({
      state: 'failed',
      safeErrorCode: 'response_size_invalid',
    });
  });

  it('uses only the matching local TTS WAV for ASR and never persists the transcript', async () => {
    const audio = wavBytes();
    const ttsFetch = vi.fn(async (input: string | URL | Request) =>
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
    );
    const tts = await executeMiraFormalTts(mathTtsRequest, {
      fetchImpl: ttsFetch as typeof fetch,
      resolveAddresses: async () => ['8.8.8.8'],
    });
    const asrRequest = {
      requestId: 'formal-asr-math-001',
      ttsRequestId: mathTtsRequest.requestId,
      classroomId: mathTtsRequest.classroomId,
      classroomContentSha256: mathTtsRequest.classroomContentSha256,
      subject: mathTtsRequest.subject,
      teacherProfileId: mathTtsRequest.teacherProfileId,
      teacherProfileVersion: mathTtsRequest.teacherProfileVersion,
      teacherProfileSha256: mathTtsRequest.teacherProfileSha256,
      teacherGender: mathTtsRequest.teacherGender,
      sceneId: mathTtsRequest.sceneId,
      sceneOrder: mathTtsRequest.sceneOrder,
      actionId: mathTtsRequest.actionId,
      narrationSegmentId: mathTtsRequest.narrationSegmentId,
      audioSha256: tts.record.audioSha256!,
    } as const;
    const transcript = '十可以分成一个十和零个一。';
    const asrFetch = vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      expect(body.model).toBe('qwen3-asr-flash');
      expect(body.parameters.asr_options.language).toBe('zh');
      expect(body.input.messages[0].content[0].audio).toMatch(/^data:audio\/wav;base64,/);
      const persisted = await readMiraFormalAsrJob(asrRequest.requestId);
      expect(persisted?.providerAttemptedAt).toBeTruthy();
      return new Response(
        JSON.stringify({ output: { choices: [{ message: { content: [{ text: transcript }] } }] } }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });

    const normalizedTranscriptSha256 = sha256Text('normalized-transcript');
    const result = await executeMiraFormalAsr(asrRequest, {
      fetchImpl: asrFetch as typeof fetch,
      transcriptEvidence: () => ({ normalizedTranscriptSha256, similarityBps: 9_750 }),
    });
    expect(result.transcript).toBe(transcript);
    expect(result.record.transcriptSha256).toBe(sha256Text(transcript));
    expect(result.record).toMatchObject({ normalizedTranscriptSha256, similarityBps: 9_750 });
    expect(await readMiraFormalAsrJob(asrRequest.requestId)).toMatchObject({
      normalizedTranscriptSha256,
      similarityBps: 9_750,
    });
    const serialized = JSON.stringify(await readMiraFormalAsrJob(asrRequest.requestId));
    expect(serialized).not.toContain(transcript);
    expect(serialized).not.toContain(asrKey);
    expect(serialized).not.toContain('base64');
  });

  it('keeps English as the subject language while teaching it in Chinese', async () => {
    const audio = wavBytes();
    const ttsFetch = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      if (String(input).includes('/multimodal-generation/generation')) {
        const body = JSON.parse(String(init?.body));
        expect(body).toMatchObject({
          model: 'qwen3-tts-flash',
          input: {
            text: englishNarration,
            voice: 'Jennifer',
            language_type: 'Chinese',
          },
        });
        return new Response(
          JSON.stringify({
            output: {
              audio: { url: 'https://mira-test.oss-cn-beijing.aliyuncs.com/english.wav' },
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response(responseBody(audio), {
        status: 200,
        headers: { 'content-type': 'audio/wav' },
      });
    });
    const tts = await executeMiraFormalTts(englishTtsRequest, {
      fetchImpl: ttsFetch as typeof fetch,
      resolveAddresses: async () => ['8.8.8.8'],
    });
    expect(tts.record).toMatchObject({
      state: 'succeeded',
      subject: 'english',
      languageCode: 'en-US',
      voiceId: 'Jennifer',
    });

    const asrRequest = {
      requestId: 'formal-asr-english-001',
      ttsRequestId: englishTtsRequest.requestId,
      classroomId: englishTtsRequest.classroomId,
      classroomContentSha256: englishTtsRequest.classroomContentSha256,
      subject: englishTtsRequest.subject,
      teacherProfileId: englishTtsRequest.teacherProfileId,
      teacherProfileVersion: englishTtsRequest.teacherProfileVersion,
      teacherProfileSha256: englishTtsRequest.teacherProfileSha256,
      teacherGender: englishTtsRequest.teacherGender,
      sceneId: englishTtsRequest.sceneId,
      sceneOrder: englishTtsRequest.sceneOrder,
      actionId: englishTtsRequest.actionId,
      narrationSegmentId: englishTtsRequest.narrationSegmentId,
      audioSha256: tts.record.audioSha256!,
    } as const;
    const asrFetch = vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      expect(body.parameters.asr_options.language).toBe('zh');
      return new Response(
        JSON.stringify({
          output: {
            choices: [{ message: { content: [{ text: englishNarration }] } }],
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });
    const asr = await executeMiraFormalAsr(asrRequest, {
      fetchImpl: asrFetch as typeof fetch,
    });
    expect(asr.transcript).toBe(englishNarration);
    expect(asr.record.transcriptSha256).toBe(sha256Text(englishNarration));
  });

  it('protects the private routes and exposes a scoped credential-free health policy', async () => {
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
    const audio = wavBytes();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
        if (String(input).includes('/multimodal-generation/generation')) {
          const providerBody = JSON.parse(String(init?.body));
          if (providerBody.model === 'qwen3-asr-flash') {
            return new Response(
              JSON.stringify({
                output: {
                  choices: [{ message: { content: [{ text: narration }] } }],
                },
              }),
              { status: 200, headers: { 'content-type': 'application/json' } },
            );
          }
          return new Response(
            JSON.stringify({
              output: {
                audio: {
                  url: 'https://mira-test.oss-cn-beijing.aliyuncs.com/result.wav',
                },
              },
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          );
        }
        return new Response(responseBody(audio), {
          status: 200,
          headers: { 'content-type': 'audio/wav' },
        });
      }),
    );
    const ttsRoute = await import('@/app/api/mira/formal-audio/tts/route');
    const denied = await ttsRoute.POST(
      new NextRequest('http://127.0.0.1:3100/api/mira/formal-audio/tts', {
        method: 'POST',
        headers: { ...headers, 'x-mira-internal-token': 'wrong' },
        body: JSON.stringify(mathTtsRequest),
      }),
    );
    expect(denied.status).toBe(403);
    expect(JSON.stringify(await denied.json())).not.toContain('wrong');

    const created = await ttsRoute.POST(
      new NextRequest('http://127.0.0.1:3100/api/mira/formal-audio/tts', {
        method: 'POST',
        headers,
        body: JSON.stringify(mathTtsRequest),
      }),
    );
    const createdBody = await created.json();
    expect(created.status).toBe(200);
    expect(createdBody).toMatchObject({
      success: true,
      kind: 'tts',
      requestId: mathTtsRequest.requestId,
      state: 'succeeded',
      voiceId: 'Ethan',
      done: true,
    });
    expect(createdBody.downloadUrl).toContain('download=1');
    expect(JSON.stringify(createdBody)).not.toContain('assetFileName');

    const downloaded = await ttsRoute.GET(
      new NextRequest(
        `http://127.0.0.1:3100/api/mira/formal-audio/tts?requestId=${mathTtsRequest.requestId}&download=1`,
        { headers },
      ),
    );
    expect(downloaded.status).toBe(200);
    expect(downloaded.headers.get('content-type')).toBe('audio/wav');
    expect(new Uint8Array(await downloaded.arrayBuffer())).toEqual(new Uint8Array(audio));

    const asrRoute = await import('@/app/api/mira/formal-audio/asr/route');
    const asrPayload = {
      requestId: 'formal-asr-route-001',
      ttsRequestId: mathTtsRequest.requestId,
      classroomId: mathTtsRequest.classroomId,
      classroomContentSha256: mathTtsRequest.classroomContentSha256,
      subject: mathTtsRequest.subject,
      teacherProfileId: mathTtsRequest.teacherProfileId,
      teacherProfileVersion: mathTtsRequest.teacherProfileVersion,
      teacherProfileSha256: mathTtsRequest.teacherProfileSha256,
      teacherGender: mathTtsRequest.teacherGender,
      sceneId: mathTtsRequest.sceneId,
      sceneOrder: mathTtsRequest.sceneOrder,
      actionId: mathTtsRequest.actionId,
      narrationSegmentId: mathTtsRequest.narrationSegmentId,
      audioSha256: createdBody.audioSha256,
    };
    const asrCreated = await asrRoute.POST(
      new NextRequest('http://127.0.0.1:3100/api/mira/formal-audio/asr', {
        method: 'POST',
        headers,
        body: JSON.stringify(asrPayload),
      }),
    );
    const asrBody = await asrCreated.json();
    expect(asrCreated.status).toBe(200);
    expect(asrBody).toMatchObject({
      state: 'succeeded',
      transcript: narration,
      transcriptSha256: sha256Text(narration),
      done: true,
    });
    const asrReplay = await asrRoute.POST(
      new NextRequest('http://127.0.0.1:3100/api/mira/formal-audio/asr', {
        method: 'POST',
        headers,
        body: JSON.stringify(asrPayload),
      }),
    );
    const asrReplayBody = await asrReplay.json();
    expect(asrReplayBody.state).toBe('succeeded');
    expect(asrReplayBody.transcript).toBeUndefined();

    const health = await import('@/app/api/health/route');
    const healthy = await health.GET(
      new NextRequest('http://127.0.0.1:3100/api/health?scope=formal-audio', {
        headers,
      }),
    );
    const healthBody = await healthy.json();
    expect(healthy.status).toBe(200);
    expect(healthBody.capabilities).toEqual({ formalAudio: true, tts: true, asr: true });
    expect(healthBody.runtimePolicy.formalAudio.subjects.math.voiceId).toBe('Ethan');
    const serialized = JSON.stringify(healthBody);
    expect(serialized).not.toContain(ttsKey);
    expect(serialized).not.toContain(asrKey);
    expect(serialized).not.toContain('baseUrl');
  });
});
