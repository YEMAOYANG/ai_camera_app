import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const MIRA_ENV_KEYS = [
  'MIRA_OPENMAIC_NATIVE_BUILD',
  'DEEPSEEK_API_KEY',
  'DEEPSEEK_BASE_URL',
  'DEEPSEEK_MODELS',
  'DEFAULT_MODEL',
  'TTS_QWEN_API_KEY',
  'TTS_QWEN_BASE_URL',
  'TTS_QWEN_MODELS',
  'ASR_QWEN_API_KEY',
  'ASR_QWEN_BASE_URL',
  'ASR_QWEN_MODELS',
  'IMAGE_QWEN_IMAGE_API_KEY',
  'IMAGE_QWEN_IMAGE_BASE_URL',
  'IMAGE_QWEN_IMAGE_MODELS',
  'VIDEO_HAPPYHORSE_API_KEY',
  'VIDEO_HAPPYHORSE_BASE_URL',
  'VIDEO_HAPPYHORSE_MODELS',
  'BAIDU_API_KEY',
  'BAIDU_BASE_URL',
] as const;

describe('Mira native env provider bridge (v1.6.1)', () => {
  const saved: Record<string, string | undefined> = {};

  beforeEach(() => {
    for (const key of MIRA_ENV_KEYS) {
      saved[key] = process.env[key];
      delete process.env[key];
    }
    delete (globalThis as Record<symbol, unknown>)[Symbol.for('openmaic.model-config.deployment')];
    vi.resetModules();
  });

  afterEach(() => {
    for (const key of MIRA_ENV_KEYS) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
    delete (globalThis as Record<symbol, unknown>)[Symbol.for('openmaic.model-config.deployment')];
  });

  it('loads Mira native-runtime env providers and deployment layer when MIRA_OPENMAIC_NATIVE_BUILD=1', async () => {
    process.env.MIRA_OPENMAIC_NATIVE_BUILD = '1';
    process.env.DEEPSEEK_API_KEY = 'sk-test-deepseek';
    process.env.DEEPSEEK_BASE_URL = 'https://api.deepseek.com/v1';
    process.env.DEEPSEEK_MODELS = 'deepseek-v4-pro,deepseek-v4-flash';
    process.env.DEFAULT_MODEL = 'deepseek:deepseek-v4-pro';
    process.env.TTS_QWEN_API_KEY = 'sk-test-tts';
    process.env.TTS_QWEN_BASE_URL = 'https://dashscope.aliyuncs.com';
    process.env.TTS_QWEN_MODELS = 'qwen3-tts-flash';
    process.env.ASR_QWEN_API_KEY = 'sk-test-asr';
    process.env.ASR_QWEN_BASE_URL = 'https://dashscope.aliyuncs.com';
    process.env.ASR_QWEN_MODELS = 'qwen3-asr-flash';
    process.env.IMAGE_QWEN_IMAGE_API_KEY = 'sk-test-img';
    process.env.IMAGE_QWEN_IMAGE_BASE_URL = 'https://dashscope.aliyuncs.com';
    process.env.IMAGE_QWEN_IMAGE_MODELS = 'qwen-image-3.0';
    process.env.VIDEO_HAPPYHORSE_API_KEY = 'sk-test-vid';
    process.env.VIDEO_HAPPYHORSE_BASE_URL = 'https://dashscope.aliyuncs.com';
    process.env.VIDEO_HAPPYHORSE_MODELS = 'happyhorse-1.0-t2v';
    process.env.BAIDU_API_KEY = 'sk-test-baidu';
    process.env.BAIDU_BASE_URL = 'https://qianfan.baidubce.com';

    const providerConfig = await import('@/lib/server/provider-config');
    const { loadDeploymentLayer } = await import('@/lib/server/model-config/deployment-layer');

    expect(providerConfig.getServerProviders()).toEqual({
      deepseek: { models: ['deepseek-v4-pro', 'deepseek-v4-flash'] },
    });
    expect(providerConfig.getServerTTSProviders()).toEqual({ 'qwen-tts': {} });
    expect(providerConfig.getServerASRProviders()).toEqual({ 'qwen-asr': {} });
    expect(providerConfig.getServerImageProviders()).toEqual({
      'qwen-image': { models: ['qwen-image-3.0'] },
    });
    expect(providerConfig.getServerVideoProviders()).toEqual({
      happyhorse: { models: ['happyhorse-1.0-t2v'] },
    });
    expect(providerConfig.getServerWebSearchProviders()).toEqual({ baidu: {} });
    expect(providerConfig.resolveTTSApiKey('qwen-tts')).toBe('sk-test-tts');
    expect(providerConfig.resolveASRApiKey('qwen-asr')).toBe('sk-test-asr');

    const layer = loadDeploymentLayer();
    expect(layer.legacy).toBe(true);
    expect(layer.layer?.config.providers).toBeDefined();
    expect(layer.layer?.config.slots?.llm).toBe('deepseek:deepseek-v4-pro');
  });

  it('preserves upstream v1.6.1 behavior when MIRA_OPENMAIC_NATIVE_BUILD is not set', async () => {
    process.env.TTS_QWEN_API_KEY = 'sk-test-tts';
    process.env.ASR_QWEN_API_KEY = 'sk-test-asr';

    const providerConfig = await import('@/lib/server/provider-config');
    expect(providerConfig.getServerTTSProviders()).toEqual({});
    expect(providerConfig.getServerASRProviders()).toEqual({});
  });
});
