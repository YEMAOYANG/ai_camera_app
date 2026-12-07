import { createHash } from 'crypto';
import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as paidBudget from '@/lib/server/mira-paid-budget';
import {
  assertMiraFormalAsrRequest, assertMiraFormalTtsRequest, executeMiraFormalAsr,
  executeMiraFormalTts, readMiraFormalTtsAsset, readMiraFormalTtsJob,
} from '@/lib/server/mira-formal-audio';
import { prepareMiraTextbookPinyinPronunciation } from '@/lib/server/mira-textbook-pinyin-pronunciation';

vi.mock('@/lib/server/provider-config', () => ({
  getServerProviders: () => ({}), getServerWebSearchProviders: () => ({}),
  getServerImageProviders: () => ({}), getServerVideoProviders: () => ({}),
  getServerTTSProviders: () => ({ 'qwen-tts': { disabled: false } }),
  getServerASRProviders: () => ({ 'qwen-asr': {} }),
  resolveTTSApiKey: () => 'secret-not-a-receipt',
  resolveTTSBaseUrl: () => 'https://dashscope.aliyuncs.com/api/v1',
  resolveASRApiKey: () => 'asr-secret-not-a-receipt',
  resolveASRBaseUrl: () => 'https://dashscope.aliyuncs.com/api/v1',
}));

const sha = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex');
const text = '听第二声，é。';
const ttsInput = (source = text, policyVersion?: string) => ({
  requestId: `tbptts1_${'a'.repeat(64)}`, classroomId: 'pinyin-classroom',
  classroomContentSha256: 'b'.repeat(64), subject: 'chinese',
  teacherProfileId: 'mira_chinese_gentle', teacherProfileVersion: 2,
  teacherProfileSha256: 'a5fd163af249705bda4bb0be5448f65d275eb423285557727f9c50ea442f01f8',
  teacherGender: 'female', sceneId: 'scene-p8', sceneOrder: 8,
  actionId: 'speech-e-second', narrationSegmentId: 'segment-e-second',
  text: source, textSha256: sha(source), pronunciationProfile: prepareMiraTextbookPinyinPronunciation(source, policyVersion).profile,
});
const asrInput = (audioSha256: string, input = ttsInput()) => {
  const { text: _text, textSha256: _textSha, pronunciationProfile: _profile, ...identity } = input;
  return { ...identity, requestId: `tbpasr1_${'c'.repeat(64)}`,
    ttsRequestId: identity.requestId, audioSha256 };
};

function wav(streaming = true) {
  const bytes = Buffer.alloc(48);
  bytes.write('RIFF', 0); bytes.writeUInt32LE(streaming ? 0x7fffffbf : 40, 4);
  bytes.write('WAVEfmt ', 8); bytes.writeUInt32LE(16, 16); bytes.writeUInt16LE(1, 20);
  bytes.writeUInt16LE(1, 22); bytes.writeUInt32LE(24_000, 24); bytes.writeUInt32LE(48_000, 28);
  bytes.writeUInt16LE(2, 32); bytes.writeUInt16LE(16, 34); bytes.write('data', 36);
  bytes.writeUInt32LE(streaming ? 0x7fffff9b : 4, 40);
  bytes.writeInt16LE(1234, 44); bytes.writeInt16LE(-2345, 46);
  return bytes;
}
const mediaUrl = 'http://dashscope-result-bj.oss-cn-beijing.aliyuncs.com/prod/cosyvoice-v3-flash/20261016/12345/9bd16738-3506-9b8d-939d-52280b8dde40.wav?signature=private';
const json = (value: unknown) => new Response(JSON.stringify({ request_id: 'provider-request-123',
  usage: { characters: 12 }, ...(value as object) }), { headers: { 'content-type': 'application/json' } });

describe('isolated formal textbook pinyin audio', () => {
  let tempRoot: string;
  beforeEach(async () => {
    tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'mira-pinyin-audio-'));
    process.env.MIRA_FORMAL_AUDIO_DATA_DIR = tempRoot;
  });
  afterEach(async () => {
    delete process.env.MIRA_FORMAL_AUDIO_DATA_DIR;
    await fs.rm(tempRoot, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  it('requires exact explicit profile only for the new namespace', () => {
    const input = ttsInput();
    expect(assertMiraFormalTtsRequest(input)).toEqual(input);
    const { pronunciationProfile: _profile, ...noProfile } = input;
    for (const bad of [noProfile, { ...input, requestId: 'old-tts' },
      { ...input, requestId: 'tbptts1_bad' }, { ...input, requestId: `tbpasr1_${'a'.repeat(64)}` },
      { ...input, pronunciationProfile: { ...input.pronunciationProfile, ssmlSha256: '0'.repeat(64) } },
      { ...input, pronunciationProfile: { ...input.pronunciationProfile, extra: true } },
      { ...input, text: 'hello', textSha256: sha('hello') },
      { ...input, subject: 'science', teacherProfileId: 'mira_science_inquiry', teacherProfileVersion: 1,
        teacherProfileSha256: '6bdd6746ed1a6a538751f23ff663a9153e7d1db767f7d9d3b6e5dc00d97d5c6b' },
    ]) expect(() => assertMiraFormalTtsRequest(bad)).toThrow();
    expect(assertMiraFormalTtsRequest({ ...noProfile, requestId: 'old-tts' })).toBeDefined();
    const asr = asrInput('d'.repeat(64));
    expect(assertMiraFormalAsrRequest(asr)).toEqual(asr);
    for (const bad of [{ ...asr, requestId: 'old-asr' }, { ...asr, ttsRequestId: 'old-tts' },
      { ...asr, ttsRequestId: `tbbtts2_${'a'.repeat(64)}` },
      { ...asr, pronunciationProfile: input.pronunciationProfile },
    ]) expect(() => assertMiraFormalAsrRequest(bad)).toThrow();
  });

  it('persists and meters actual provider/body, repairs only length bytes, and replays without POST', async () => {
    const source = wav(); const prepared = prepareMiraTextbookPinyinPronunciation(text);
    const budget = vi.spyOn(paidBudget, 'budgetedOperation').mockImplementation(
      async (_provider, _model, _request, _units, work) => work());
    const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      if (init?.method === 'POST') {
        expect(String(url)).toBe('https://dashscope.aliyuncs.com/api/v1/services/audio/tts/SpeechSynthesizer');
        expect(init.body).toBe(prepared.providerBody);
        const pending = await readMiraFormalTtsJob(ttsInput().requestId);
        expect(pending).toMatchObject({ state: 'running', providerId: 'aliyun-cosyvoice',
          modelId: 'cosyvoice-v3-flash', voiceId: 'longanwen_v3',
          providerPronunciation: prepared.providerPronunciation });
        return json({ output: { audio: { url: mediaUrl } } });
      }
      expect(String(url)).toBe(mediaUrl.replace('http:', 'https:'));
      expect(init?.headers).toBeUndefined();
      return new Response(source, { headers: { 'content-type': 'audio/wav' } });
    });
    const dependencies = { fetchImpl: fetchMock as typeof fetch, resolveAddresses: async () => ['8.8.8.8'] };
    const first = await executeMiraFormalTts(ttsInput(), dependencies);
    // Frozen 0168 logical+physical request identity; registering IUU must not
    // turn already-paid AOE requests into different jobs.
    expect(first.record.requestSha256).toBe('896984ba4c7d3a84378db408038a13736f22e9fb7585e56d95e7437e8de3b48a');
    expect(first.record).toMatchObject({ state: 'succeeded', providerAudioSha256: sha(source),
      providerRequestId: 'provider-request-123', providerUsage: { characters: 12 },
      budgetMeasurement: { kind: 'ssml-codepoint-upper-bound', characters: Array.from(prepared.ssml).length, estimated: true },
      pcmSha256: sha(source.subarray(44)), audioNormalization: {
        policyVersion: 'mira.wav.streaming-pcm-lengths.v1', applied: true,
        providerRiffSize: 0x7fffffbf, providerDataSize: 0x7fffff9b,
        riffSize: 40, dataSize: 4, pcmByteLength: 4, sampleRate: 24000, channels: 1, bitsPerSample: 16,
      } });
    const { bytes } = await readMiraFormalTtsAsset(ttsInput().requestId);
    expect(Buffer.from(bytes)).toEqual(wav(false));
    expect(first.record.audioSha256).toBe(sha(wav(false)));
    const replay = await executeMiraFormalTts(ttsInput(), dependencies);
    expect(replay).toEqual({ record: first.record, created: false });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(budget).toHaveBeenCalledWith('aliyun-cosyvoice', 'cosyvoice-v3-flash', expect.objectContaining({
      logicalRequest: ttsInput(), providerRequest: JSON.parse(prepared.providerBody),
    }), { calls: 1, characters: Array.from(prepared.ssml).length }, expect.any(Function));
    const receipt = JSON.stringify(first.record);
    expect(receipt).not.toContain('secret-not-a-receipt');
    expect(receipt).not.toContain('signature=private');
  });

  it('keeps unknown provider outcomes immutable without another POST', async () => {
    const fetchMock = vi.fn(async () => { throw new Error('network uncertainty'); });
    const first = await executeMiraFormalTts(ttsInput(), { fetchImpl: fetchMock });
    expect(first.record.state).toBe('ambiguous');
    expect((await executeMiraFormalTts(ttsInput(), { fetchImpl: fetchMock })).created).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    'http://other.oss-cn-beijing.aliyuncs.com/prod/cosyvoice-v3-flash/20261016/123/x.wav',
    mediaUrl.replace('/cosyvoice-v3-flash/', '/qwen3-tts-flash/'),
  ])('rejects unreviewed provider media destinations: %s', async url => {
    const fetchMock = vi.fn(async () => json({ output: { audio: { url } } }));
    const result = await executeMiraFormalTts(ttsInput(), { fetchImpl: fetchMock,
      resolveAddresses: async () => ['8.8.8.8'] });
    expect(result.record.state).toBe('failed');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each(['sample-rate', 'invented-sentinel', 'truncated-data'])('does not normalize an unverified WAV: %s', async defect => {
    const source = wav();
    if (defect === 'sample-rate') source.writeUInt32LE(16000, 24);
    if (defect === 'invented-sentinel') {
      source.writeUInt32LE(0xffffffff, 4); source.writeUInt32LE(0xffffffdb, 40);
    }
    const malformed = defect === 'truncated-data' ? source.subarray(0, 47) : source;
    const fetchMock = vi.fn(async (_url: unknown, init?: RequestInit) => init?.method === 'POST'
      ? json({ output: { audio: { url: mediaUrl } } })
      : new Response(malformed, { headers: { 'content-type': 'audio/wav' } }));
    const deps = { fetchImpl: fetchMock as typeof fetch, resolveAddresses: async () => ['8.8.8.8'] };
    const first = await executeMiraFormalTts(ttsInput(), deps);
    expect(first.record.state).toBe('failed');
    expect(first.record.safeErrorCode).toBe('media_wav_pcm_invalid');
    expect((await executeMiraFormalTts(ttsInput(), deps)).created).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('ASR binds the same TTS pronunciation receipt and exact audio instead of mixing lanes', async () => {
    const fetchTts = vi.fn(async (_url: unknown, init?: RequestInit) => init?.method === 'POST'
      ? json({ output: { audio: { url: mediaUrl } } })
      : new Response(wav(false), { headers: { 'content-type': 'audio/wav' } }));
    const tts = await executeMiraFormalTts(ttsInput(), { fetchImpl: fetchTts as typeof fetch,
      resolveAddresses: async () => ['8.8.8.8'] });
    const fetchAsr = vi.fn(async (_url: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      expect(body.model).toBe('qwen3-asr-flash');
      expect(body.parameters.asr_options).toEqual({ language: 'zh' });
      return json({ output: { choices: [{ message: { content: [{ text: '听第二声鹅' }] } }] } });
    });
    const result = await executeMiraFormalAsr(asrInput(tts.record.audioSha256!), { fetchImpl: fetchAsr as typeof fetch });
    expect(result.record).toMatchObject({ state: 'succeeded', providerId: 'qwen-asr', modelId: 'qwen3-asr-flash',
      providerPronunciation: tts.record.providerPronunciation, providerAsrBodySha256: expect.stringMatching(/^[a-f0-9]{64}$/) });
    expect((await executeMiraFormalAsr(asrInput(tts.record.audioSha256!), { fetchImpl: fetchAsr as typeof fetch })).created).toBe(false);
    expect(fetchAsr).toHaveBeenCalledTimes(1);
    await expect(executeMiraFormalAsr({ ...asrInput(tts.record.audioSha256!), actionId: 'wrong-action' },
      { fetchImpl: fetchAsr as typeof fetch })).rejects.toThrow();
    const recordPath = path.join(tempRoot, 'jobs', 'tts', `${sha(ttsInput().requestId)}.json`);
    const corrupted = JSON.parse(await fs.readFile(recordPath, 'utf8'));
    corrupted.providerPronunciation.policySha256 = '0'.repeat(64);
    await fs.writeFile(recordPath, JSON.stringify(corrupted));
    await expect(executeMiraFormalAsr(asrInput(tts.record.audioSha256!), { fetchImpl: fetchAsr as typeof fetch })).rejects.toThrow();
    expect(fetchAsr).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['mira.textbook.pinyin-iuu-ssml.v1', '听第二声，í ú ǘ。'],
    ['mira.textbook.pinyin-dtnl-ssml.v1', '请听nǚ和lǘ，再看看马路。'],
    ['mira.textbook.pinyin-garden2-ssml.v1', '听老师把两个音节连起来读，再联系图片：là bǐ，蜡笔。'],
    ['mira.textbook.pinyin-gkh-ssml.v1', '先听：g、u、ā。连起来听：guā。再看哥哥。'],
    ['mira.textbook.pinyin-jqx-ssml.v1', '先听：j、ü。再听完整音节：jū、qū、xū。再看下棋。'],
    ['mira.textbook.pinyin-zcs-ssml.v1', '请听完整音节：zi、cì、sī。再看句子。'],
    ['mira.textbook.pinyin-zcs-ssml.v2', '请听完整音节：zi、cì、sī。再看句子。'],
    ['mira.textbook.pinyin-zhchshr-ssml.v1', '先听声母：zh。再听整体认读音节：zhí、rì。桌子自然读。'],
  ])('sends exact registered %s SSML once and preserves its version through TTS replay and ASR', async (version, sourceText) => {
    const input = ttsInput(sourceText, version);
    const prepared = prepareMiraTextbookPinyinPronunciation(input.text, version);
    const budget = vi.spyOn(paidBudget, 'budgetedOperation').mockImplementation(
      async (_provider, _model, _request, _units, work) => work());
    const fetchTts = vi.fn(async (url: unknown, init?: RequestInit) => {
      if (init?.method === 'POST') {
        expect(String(url)).toBe('https://dashscope.aliyuncs.com/api/v1/services/audio/tts/SpeechSynthesizer');
        expect(init.body).toBe(prepared.providerBody);
        expect(await readMiraFormalTtsJob(input.requestId)).toMatchObject({
          state: 'running', providerPronunciation: prepared.providerPronunciation,
        });
        return json({ output: { audio: { url: mediaUrl } } });
      }
      return new Response(wav(false), { headers: { 'content-type': 'audio/wav' } });
    });
    const dependencies = { fetchImpl: fetchTts as typeof fetch, resolveAddresses: async () => ['8.8.8.8'] };
    const first = await executeMiraFormalTts(input, dependencies);
    expect(first.record).toMatchObject({ state: 'succeeded', providerId: 'aliyun-cosyvoice',
      modelId: 'cosyvoice-v3-flash', voiceId: 'longanwen_v3', providerPronunciation: prepared.providerPronunciation });
    expect(await executeMiraFormalTts(input, dependencies)).toEqual({ record: first.record, created: false });
    expect(fetchTts).toHaveBeenCalledTimes(2);
    expect(budget).toHaveBeenCalledTimes(1);
    expect(budget).toHaveBeenCalledWith('aliyun-cosyvoice', 'cosyvoice-v3-flash', expect.objectContaining({
      logicalRequest: input, providerRequest: prepared.providerRequest,
    }), { calls: 1, characters: Array.from(prepared.ssml).length }, expect.any(Function));
    const fetchAsr = vi.fn(async () => json({ output: { choices: [{ message: { content: [{ text: '听第二声衣乌迂' }] } }] } }));
    const asr = await executeMiraFormalAsr(asrInput(first.record.audioSha256!, input), { fetchImpl: fetchAsr as typeof fetch });
    expect(asr.record.providerPronunciation).toEqual(prepared.providerPronunciation);
    expect((await executeMiraFormalAsr(asrInput(first.record.audioSha256!, input),
      { fetchImpl: fetchAsr as typeof fetch })).created).toBe(false);
    expect(fetchAsr).toHaveBeenCalledTimes(1);
  });

  it('does not repurpose an existing ZCS v1 request or ASR receipt for v2', async () => {
    const source = '请听：zi。再看句子。';
    const original = ttsInput(source, 'mira.textbook.pinyin-zcs-ssml.v1');
    const revised = ttsInput(source, 'mira.textbook.pinyin-zcs-ssml.v2');
    const fetchTts = vi.fn(async (_url: unknown, init?: RequestInit) => init?.method === 'POST'
      ? json({ output: { audio: { url: mediaUrl } } })
      : new Response(wav(false), { headers: { 'content-type': 'audio/wav' } }));
    const dependencies = { fetchImpl: fetchTts as typeof fetch, resolveAddresses: async () => ['8.8.8.8'] };
    const tts = await executeMiraFormalTts(original, dependencies);
    await expect(executeMiraFormalTts(revised, dependencies)).rejects.toThrow();
    expect(fetchTts).toHaveBeenCalledTimes(2);
    expect((await readMiraFormalTtsJob(original.requestId))?.providerPronunciation?.policyVersion)
      .toBe('mira.textbook.pinyin-zcs-ssml.v1');
    const fetchAsr = vi.fn(async () => json({ output: { choices: [{ message: { content: [{ text: '请听资再看句子' }] } }] } }));
    const input = asrInput(tts.record.audioSha256!, original);
    const asr = await executeMiraFormalAsr(input, { fetchImpl: fetchAsr as typeof fetch });
    expect(asr.record.providerPronunciation).toEqual(tts.record.providerPronunciation);
    const recordPath = path.join(tempRoot, 'jobs', 'tts', `${sha(original.requestId)}.json`);
    const corrupted = JSON.parse(await fs.readFile(recordPath, 'utf8'));
    corrupted.providerPronunciation.policyVersion = 'mira.textbook.pinyin-zcs-ssml.v2';
    await fs.writeFile(recordPath, JSON.stringify(corrupted));
    await expect(executeMiraFormalAsr(input, { fetchImpl: fetchAsr as typeof fetch })).rejects.toThrow();
    expect(fetchAsr).toHaveBeenCalledTimes(1);
  });

  it.each(['mira.textbook.pinyin-iuu-ssml.v1', 'mira.textbook.pinyin-dtnl-ssml.v1', 'mira.textbook.pinyin-garden2-ssml.v1', 'mira.textbook.pinyin-gkh-ssml.v1', 'mira.textbook.pinyin-jqx-ssml.v1', 'mira.textbook.pinyin-zcs-ssml.v1', 'mira.textbook.pinyin-zcs-ssml.v2', 'mira.textbook.pinyin-zhchshr-ssml.v1'])(
    'rejects unknown, missing, swapped or caller-expanded %s profiles before any claim, budget or POST', async version => {
    const input = ttsInput('请听。', version);
    const fetchMock = vi.fn();
    const budget = vi.spyOn(paidBudget, 'budgetedOperation');
    const badProfiles = [undefined, {},
      { ...input.pronunciationProfile, policyVersion: 'unknown' },
      { ...input.pronunciationProfile, policyVersion: '__proto__' },
      { ...input.pronunciationProfile, policyVersion: 'mira.textbook.pinyin-aoe-ssml.v1' },
      { ...input.pronunciationProfile, policySha256: '0'.repeat(64) },
      { ...input.pronunciationProfile, ssmlSha256: '0'.repeat(64) },
      { ...input.pronunciationProfile, providerId: 'other-provider' },
    ];
    for (const pronunciationProfile of badProfiles) {
      await expect(executeMiraFormalTts({ ...input, pronunciationProfile }, { fetchImpl: fetchMock }))
        .rejects.toThrow();
    }
    expect(await readMiraFormalTtsJob(input.requestId)).toBeNull();
    expect(budget).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(['mira.textbook.pinyin-iuu-ssml.v1', 'mira.textbook.pinyin-dtnl-ssml.v1', 'mira.textbook.pinyin-garden2-ssml.v1', 'mira.textbook.pinyin-gkh-ssml.v1', 'mira.textbook.pinyin-jqx-ssml.v1', 'mira.textbook.pinyin-zhchshr-ssml.v1'])(
    'does not reuse or resend a %s request ID across policies even when ordinary provider bytes match', async version => {
    const input = ttsInput('请听。', version);
    const fetchMock = vi.fn(async () => { throw new Error('unknown provider outcome'); });
    const first = await executeMiraFormalTts(input, { fetchImpl: fetchMock });
    expect(first.record.state).toBe('ambiguous');
    await expect(executeMiraFormalTts(ttsInput(input.text), { fetchImpl: fetchMock })).rejects.toThrow('conflict');
    expect((await executeMiraFormalTts(input, { fetchImpl: fetchMock })).created).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(await readMiraFormalTtsJob(input.requestId)).toEqual(first.record);
  });
});
