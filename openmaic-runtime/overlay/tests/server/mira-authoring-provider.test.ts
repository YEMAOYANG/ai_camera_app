import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { generateText } from 'ai';
import { existsSync, readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { NextRequest } from 'next/server';
import { resolveModel, resolveModelFromRequest } from '@/lib/server/resolve-model';
import { setDeploymentConfigForTests } from '@/lib/server/model-config/runtime';
import { getMiraAuthoringModelService } from '@/lib/server/mira-authoring-provider';
import { getModelTransportIdentity, copyModelTransportIdentity } from '@/lib/ai/model-transport-identity';
import { recordUsage, readUsageRecords } from '@/lib/server/usage-storage';
import { adaptDeepSeekRequest, isAutoRouterDeepSeekEndpoint } from '@/lib/ai/deepseek-service';

vi.mock('@/lib/server/provider-config', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/server/provider-config')>()),
  isServerConfiguredProvider: () => true,
  resolveApiKey: () => 'official-test-only',
  resolveBaseUrl: () => 'https://api.deepseek.com/v1',
  resolveProxy: () => undefined,
}));

beforeEach(() => {
  vi.stubEnv('MIRA_OPENMAIC_STRUCTURED_SCENE_POLICY', 'deepseek-v4-pro-current-flash-v1');
  vi.stubEnv('MIRA_OPENMAIC_AUTHORING_DEEPSEEK_SERVICE', 'autorouter');
  vi.stubEnv('AUTOROUTER_DEEPSEEK_API_KEY', 'autorouter-test-only');
  vi.stubEnv('AUTOROUTER_DEEPSEEK_BASE_URL', 'https://api.autorouter.top/v1');
  vi.stubEnv('DEFAULT_MODEL', 'deepseek:deepseek-v4-pro');
  setDeploymentConfigForTests({
    layer: {
      source: 'deployment',
      config: {
        providers: {
          deepseek: {
            preset: 'deepseek',
            apiKey: 'official-test-only',
            baseUrl: 'https://api.deepseek.com/v1',
          },
        },
        slots: { chat: 'deepseek:deepseek-v4-pro' },
      },
    },
    legacy: false,
    notices: [],
  });
});
afterEach(() => {
  setDeploymentConfigForTests();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('server-only authoring supply', () => {
  it('changes only an explicit internal scope, including when the stage name is identical', async () => {
    const author = await resolveModel({ stage: 'scene-content', scope: 'courseware-authoring' });
    const unscoped = await resolveModel({ stage: 'scene-content' });
    expect(author).toMatchObject({ providerId: 'deepseek', modelId: 'deepseek-v4-pro',
      apiKey: 'autorouter-test-only', baseUrl: 'https://api.autorouter.top/v1' });
    expect(unscoped).toMatchObject({ apiKey: 'official-test-only', baseUrl: 'https://api.deepseek.com/v1' });
    expect(getModelTransportIdentity(author.model)).toEqual({ providerService: 'autorouter',
      providerHost: 'api.autorouter.top', wireModelId: 'deepseek-v4-pro' });
  });
  it.each(['chat-adapter', 'pbl-chat', 'pbl-v2-runtime', 'quiz-grade'] as const)
    ('keeps student %s on the original connection despite forged scope fields', async stage => {
      const request = new NextRequest('http://localhost/api/student', { headers: {
        'x-model': 'deepseek:deepseek-v4-pro', 'x-mira-scope': 'courseware-authoring',
        'x-base-url': 'https://api.autorouter.top/v1', 'x-api-key': 'attacker',
      } });
      const model = await resolveModelFromRequest(
        request,
        { scope: 'courseware-authoring' },
        stage as Parameters<typeof resolveModelFromRequest>[2],
      );
      expect(model).toMatchObject({ apiKey: 'official-test-only', baseUrl: 'https://api.deepseek.com/v1' });
      expect(getModelTransportIdentity(model.model)?.providerHost).toBe('api.deepseek.com');
    });
  it.each(['', 'inherit'])('does not use the extra key without explicit opt-in: %s', async service => {
    vi.stubEnv('MIRA_OPENMAIC_AUTHORING_DEEPSEEK_SERVICE', service);
    expect(await resolveModel({ stage: 'maic-agent-driver', scope: 'courseware-authoring' }))
      .toMatchObject({ apiKey: 'official-test-only', baseUrl: 'https://api.deepseek.com/v1' });
    expect(getMiraAuthoringModelService().service).toBe('inherit');
  });
  it.each(['unknown-service', 'missing-key', 'wrong-endpoint', 'old-model'])('fails closed: %s', async scenario => {
    if (scenario === 'unknown-service') vi.stubEnv('MIRA_OPENMAIC_AUTHORING_DEEPSEEK_SERVICE', 'other');
    if (scenario === 'missing-key') vi.stubEnv('AUTOROUTER_DEEPSEEK_API_KEY', '');
    if (scenario === 'wrong-endpoint') vi.stubEnv('AUTOROUTER_DEEPSEEK_BASE_URL', 'https://api.autorouter.top.attacker.test/v1');
    const promise = resolveModel({ modelString: scenario === 'old-model' ? 'deepseek:deepseek-v4-flash' : 'deepseek:deepseek-flash', scope: 'courseware-authoring' });
    await expect(promise).rejects.toThrow(/MIRA_AUTHORING_/);
  });
  it('publishes only service/host/wire identity and leaves non-DeepSeek models alone', async () => {
    expect(getMiraAuthoringModelService()).toEqual({ scope: 'courseware-authoring', service: 'autorouter',
      host: 'api.autorouter.top', wireModels: { 'deepseek-v4-pro': 'deepseek-v4-pro', 'deepseek-flash': 'deepseek-v4.1-flash' }, automaticFallback: false });
    const other = await resolveModel({ modelString: 'openai:gpt-5.4', scope: 'courseware-authoring' });
    expect(other.apiKey).toBe('official-test-only');
    expect(getModelTransportIdentity(other.model)).toBeUndefined();
  });
  it.each(['deepseek-v4-pro', 'deepseek-flash'])(
    'uses the actual AI SDK request path for %s without network I/O',
    async (modelId) => {
      const calls: Array<{ url: string; key: string | null; body: any }> = [];
      vi.stubGlobal(
        'fetch',
        vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
          const body = JSON.parse(String(init?.body));
          calls.push({
            url: String(url),
            key: new Headers(init?.headers).get('authorization'),
            body,
          });
          return new Response(
            `data: ${JSON.stringify({
              id: 'test-response',
              object: 'chat.completion.chunk',
              created: 1,
              model: body.model,
              choices: [
                { index: 0, delta: { role: 'assistant', content: 'ok' }, finish_reason: 'stop' },
              ],
              usage: {
                prompt_tokens: 12,
                completion_tokens: 3,
                total_tokens: 15,
                prompt_tokens_details: { cached_tokens: 4 },
              },
            })}\n\ndata: [DONE]\n\n`,
            { headers: { 'Content-Type': 'text/event-stream' } },
          );
        }),
      );
      const connection = await resolveModel({
        modelString: `deepseek:${modelId}`,
        scope: 'courseware-authoring',
      });
      const result = await generateText({
        model: connection.model,
        prompt: 'fixture',
        maxRetries: 0,
      });
      expect(result.text).toBe('ok');
      expect(calls).toHaveLength(1);
      expect(calls[0]).toMatchObject({
        url: 'https://api.autorouter.top/v1/chat/completions',
        key: 'Bearer autorouter-test-only',
        body: {
          model: modelId === 'deepseek-flash' ? 'deepseek-v4.1-flash' : modelId,
          stream: true,
          stream_options: { include_usage: true },
        },
      });
      expect(result.response.modelId).toBe(calls[0].body.model);
    },
  );
  it('retains actual supply identity across wrappers and persistent usage rows', async () => {
    const connection = await resolveModel({ modelString: 'deepseek:deepseek-flash', scope: 'courseware-authoring' });
    const wrapper = {}; copyModelTransportIdentity(connection.model, wrapper);
    const identity = getModelTransportIdentity(wrapper)!;
    const folder = mkdtempSync(join(tmpdir(), 'authoring-usage-'));
    try {
      await recordUsage({ kind: 'llm', source: 'scene-actions', providerId: 'deepseek', modelId: 'deepseek-flash',
        modelString: 'deepseek:deepseek-flash', ...identity,
        usage: { inputTokens: 12, outputTokens: 3, cacheReadTokens: 4, cacheCreationTokens: 0, reasoningTokens: 1 } }, { baseDir: folder });
      expect(await readUsageRecords({ baseDir: folder })).toEqual([expect.objectContaining({
        ...identity, modelId: 'deepseek-flash', inputTokens: 12, outputTokens: 3, cacheReadTokens: 4 })]);
    } finally { rmSync(folder, { recursive: true, force: true }); }
  });
});

describe('AutoRouter DeepSeek wire boundary', () => {
  it('keeps tool calls, thinking and streaming usage with the exact current Flash wire name', () => {
    const body = { model: 'deepseek-flash', thinking: { type: 'enabled' }, stream: true,
      stream_options: { include_usage: true }, tools: [{ type: 'function', function: { name: 'generate_scene' } }],
      messages: [{ role: 'assistant', reasoning_content: 'prior', tool_calls: [{ id: 'tool-1' }] }] };
    expect(adaptDeepSeekRequest('https://api.autorouter.top/v1/chat/completions', body))
      .toEqual({ ...body, model: 'deepseek-v4.1-flash' });
    expect(body.model).toBe('deepseek-flash');
  });
  it('preserves JSON schema and disables verifier reasoning without changing the official request', () => {
    const body = { model: 'deepseek-flash', thinking: { type: 'disabled' }, reasoning_effort: 'high',
      stream_options: { include_usage: true }, messages: [{ role: 'user', content: 'review' }],
      response_format: { type: 'json_schema', json_schema: { schema: { type: 'object', required: ['status'] } } } };
    const result = adaptDeepSeekRequest('https://api.autorouter.top/v1/chat/completions', body);
    expect(result).toMatchObject({ model: 'deepseek-v4.1-flash', response_format: { type: 'json_object' } });
    expect(result).not.toHaveProperty('reasoning_effort'); expect(result).not.toHaveProperty('stream_options');
    expect(JSON.stringify(result.messages)).toContain('status');
    expect(adaptDeepSeekRequest('https://api.deepseek.com/v1/chat/completions', body).model).toBe('deepseek-flash');
  });
  it.each(['http://api.autorouter.top/v1', 'https://api.autorouter.top.attacker.test/v1',
    'https://user:pass@api.autorouter.top/v1', 'https://api.autorouter.top:444/v1',
    'https://api.autorouter.top/v1?key=private', 'https://api.autorouter.top/v1#private',
    'https://api.autorouter.top/other', 'https://api.autorouter.top/v1/responses'])('rejects %s', endpoint => {
      expect(isAutoRouterDeepSeekEndpoint(endpoint)).toBe(false);
      expect(() => adaptDeepSeekRequest(endpoint, { model: 'deepseek-flash' })).toThrow();
    });
  it.each(['deepseek-v4-flash', 'deepseek-v4-flash-0731', 'deepseek-v4.1-flash', 'other'])
    ('does not silently substitute or accept an unregistered logical model: %s', model => {
      expect(() => adaptDeepSeekRequest('https://api.autorouter.top/v1/chat/completions', { model })).toThrow(/not registered/);
    });
});

const launcherPath =
  process.env.MIRA_NATIVE_RUNTIME_SCRIPT || resolve('../../scripts/native-runtime.sh');
describe.skipIf(!existsSync(launcherPath))('managed launcher authoring configuration', () => {
  const source = existsSync(launcherPath) ? readFileSync(launcherPath, 'utf8') : '';
  const loader = source.match(/load_openmaic_authoring_model_env\(\) \{[\s\S]*?\n\}/)?.[0] ?? '';
  const expectedService = source.match(/expected_openmaic_authoring_service\(\) \{[\s\S]*?\n\}/)?.[0] ?? '';
  function launch(overrides: Record<string, string | undefined> = {}) {
    const script = `model_provider_env_file() { printf fixture; }
read_env_value() { case "$1" in
MIRA_OPENMAIC_AUTHORING_DEEPSEEK_SERVICE) printf '%s' "$FIXTURE_SERVICE";;
AUTOROUTER_DEEPSEEK_API_KEY) printf '%s' "$FIXTURE_KEY";;
AUTOROUTER_DEEPSEEK_BASE_URL) printf '%s' "$FIXTURE_URL";; esac; }
OPENMAIC_DEFAULT_MODEL=deepseek:deepseek-v4-pro
OPENMAIC_DEEPSEEK_API_KEY=original-test-only
OPENMAIC_TTS_QWEN_API_KEY=tts-test-only
${expectedService}
${loader}
load_openmaic_authoring_model_env || exit $?
printf '%s|%s|%s|%s' "$OPENMAIC_DEEPSEEK_API_KEY" "$OPENMAIC_TTS_QWEN_API_KEY" "$OPENMAIC_AUTHORING_DEEPSEEK_SERVICE" "$OPENMAIC_AUTHORING_DEEPSEEK_API_KEY"`;
    return spawnSync('bash', ['-c', script], { encoding: 'utf8', env: { NODE_ENV: 'test', PATH: process.env.PATH,
      FIXTURE_SERVICE: 'autorouter', FIXTURE_KEY: 'author-test-only', FIXTURE_URL: 'https://api.autorouter.top/v1',
      OPENMAIC_STRUCTURED_SCENE_POLICY_ID: 'deepseek-v4-pro-current-flash-v1', ...overrides } });
  }
  it('uses the separate pair without changing student or TTS credentials', () => {
    const result = launch(); expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toBe('original-test-only|tts-test-only|autorouter|author-test-only');
  });
  it.each([{ FIXTURE_KEY: '' }, { FIXTURE_URL: 'https://api.deepseek.com/v1' },
    { FIXTURE_SERVICE: 'other' }, { OPENMAIC_STRUCTURED_SCENE_POLICY_ID: 'deepseek-v4-pro-flash-v1' }])
    ('rejects an incomplete or inconsistent authoring configuration: %j', overrides => {
      const result = launch(overrides); expect(result.status).not.toBe(0);
      expect(result.stdout).toBe(''); expect(result.stderr).not.toContain('author-test-only');
    });
  it('leaves override empty when the operator has not selected it', () => {
    const result = launch({ FIXTURE_SERVICE: 'inherit', FIXTURE_KEY: '' });
    expect(result.status).toBe(0); expect(result.stdout).toBe('original-test-only|tts-test-only||');
  });
});
