import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  resolveModel: vi.fn(),
  callLLM: vi.fn(),
  defaultSettingsMiddleware: vi.fn((options) => options),
  wrapLanguageModel: vi.fn(({ model, middleware }) => ({ model, middleware, wrapped: true })),
}));

vi.mock('@/lib/server/resolve-model', () => ({
  resolveModel: mocks.resolveModel,
}));

vi.mock('@/lib/ai/llm', () => ({
  callLLM: mocks.callLLM,
}));

vi.mock('@/lib/ai/providers', () => ({
  isProviderKeyRequired: () => true,
}));

vi.mock('ai', () => ({
  defaultSettingsMiddleware: mocks.defaultSettingsMiddleware,
  wrapLanguageModel: mocks.wrapLanguageModel,
}));

// Provider routing tests use a mocked SDK result; keep their synthetic response
// archives out of the real runtime data directory. Repair audit persistence is
// exercised separately with real files in isolated temporary directories.
vi.mock('node:fs/promises', () => ({
  mkdir: vi.fn(async () => undefined),
  open: vi.fn(async () => ({ writeFile: vi.fn(async () => undefined),
    sync: vi.fn(async () => undefined), close: vi.fn(async () => undefined) })),
}));

function request(phase = 'outline') {
  return {
    schemaVersion: 'mira.openmaic.courseware-provider-call.v1',
    requestId: 'primary_1-math-course-1-outline-attempt-1',
    phase,
    systemPrompt: '只生成课程结构。',
    userPrompt: '为一年级数学生成课件。',
    responseJsonSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['phaseStatus'],
      properties: { phaseStatus: { type: 'string' } },
    },
  };
}

describe('Mira OpenMAIC courseware Provider boundary', () => {
  beforeEach(() => {
    delete process.env.MIRA_OPENMAIC_STRUCTURED_SCENE_POLICY;
    mocks.resolveModel.mockReset();
    mocks.callLLM.mockReset();
    mocks.defaultSettingsMiddleware.mockClear();
    mocks.wrapLanguageModel.mockClear();
    mocks.resolveModel.mockResolvedValue({
      providerId: 'deepseek',
      modelId: 'deepseek-v4-pro',
      model: { provider: 'deepseek', modelId: 'deepseek-v4-pro' },
      modelInfo: { outputWindow: 16_000 },
      apiKey: 'runtime-owned-key',
    });
    mocks.callLLM.mockResolvedValue({
      text: '{"phaseStatus":"accepted"}',
      totalUsage: { inputTokens: 10, outputTokens: 5 },
      response: { id: 'provider-response-1' },
    });
  });

  afterEach(() => {
    delete process.env.MIRA_INTERNAL_API_TOKEN;
    delete process.env.MIRA_OPENMAIC_STRUCTURED_SCENE_POLICY;
  });

  it('owns the DeepSeek Pro creator call and applies the Sidecar JSON schema', async () => {
    const { executeMiraCoursewareProvider } = await import('@/lib/server/mira-courseware-provider');
    const result = await executeMiraCoursewareProvider(request());

    expect(mocks.resolveModel).toHaveBeenCalledTimes(1);
    expect(mocks.resolveModel).toHaveBeenCalledWith({ stage: 'mira-courseware-creator', scope: 'courseware-authoring' });
    expect(mocks.wrapLanguageModel).toHaveBeenCalledTimes(1);
    expect(mocks.defaultSettingsMiddleware).toHaveBeenCalledWith({
      settings: {
        responseFormat: {
          type: 'json',
          schema: request().responseJsonSchema,
          name: 'mira_courseware_outline',
        },
      },
    });
    expect(mocks.callLLM).toHaveBeenCalledTimes(1);
    expect(mocks.callLLM).toHaveBeenCalledWith(
      expect.objectContaining({
        temperature: 0.6,
        maxOutputTokens: 8_000,
        maxRetries: 0,
      }),
      'mira-courseware-provider',
      undefined,
      { mode: 'disabled', enabled: false },
    );
    expect(result).toMatchObject({
      requestId: request().requestId,
      phase: 'outline',
      content: '{"phaseStatus":"accepted"}',
      inputTokens: 10,
      outputTokens: 5,
      billingEvidence: 'reported',
    });
    expect(result.providerRequestIdHash).toMatch(/^[a-f0-9]{64}$/);
  });

  it.each(['independent_verification', 'verification_after_repair'])(
    'isolates %s on DeepSeek Flash with deterministic settings',
    async (phase) => {
      mocks.resolveModel.mockResolvedValue({
        providerId: 'deepseek',
        modelId: 'deepseek-v4-flash',
        model: { provider: 'deepseek', modelId: 'deepseek-v4-flash' },
        modelInfo: { outputWindow: 16_000 },
        apiKey: 'runtime-owned-key',
      });
      const { executeMiraCoursewareProvider } =
        await import('@/lib/server/mira-courseware-provider');

      await executeMiraCoursewareProvider(request(phase));

      expect(mocks.resolveModel).toHaveBeenCalledWith({ stage: 'mira-courseware-verifier', scope: 'courseware-authoring' });
      expect(mocks.callLLM).toHaveBeenCalledWith(
        expect.objectContaining({ temperature: 0.1, maxRetries: 0 }),
        'mira-courseware-provider',
        undefined,
        { mode: 'disabled', enabled: false },
      );
    },
  );

  it('rejects any non-pinned Provider before a paid call', async () => {
    mocks.resolveModel.mockResolvedValue({
      providerId: 'openai',
      modelId: 'gpt-5',
      model: { provider: 'openai', modelId: 'gpt-5' },
      modelInfo: { outputWindow: 8_000 },
      apiKey: 'other-key',
    });
    const { executeMiraCoursewareProvider } = await import('@/lib/server/mira-courseware-provider');
    await expect(executeMiraCoursewareProvider(request())).rejects.toMatchObject({
      code: 'provider_unavailable',
    });
    expect(mocks.callLLM).not.toHaveBeenCalled();
  });

  it('routes learner action repair explicitly to Flash without disguising it as verification', async () => {
    mocks.resolveModel.mockResolvedValue({ providerId: 'deepseek', modelId: 'deepseek-v4-flash',
      model: { provider: 'deepseek', modelId: 'deepseek-v4-flash' }, modelInfo: { outputWindow: 16000 }, apiKey: 'runtime-owned-key' });
    const { executeMiraCoursewareProvider } = await import('@/lib/server/mira-courseware-provider');
    const result = await executeMiraCoursewareProvider(request('learner_discussion_repair'));
    expect(mocks.resolveModel).toHaveBeenCalledWith({ stage: 'mira-courseware-verifier', scope: 'courseware-authoring' });
    expect(result.phase).toBe('learner_discussion_repair');
    expect(mocks.callLLM).toHaveBeenCalledTimes(1);
  });

  it('never retries a learner discussion repair, including an explicit 429', async () => {
    mocks.resolveModel.mockResolvedValue({ providerId: 'deepseek', modelId: 'deepseek-v4-flash',
      model: { provider: 'deepseek', modelId: 'deepseek-v4-flash' }, modelInfo: { outputWindow: 16000 }, apiKey: 'runtime-owned-key' });
    mocks.callLLM.mockRejectedValue(Object.assign(new Error('rate limited'), { statusCode: 429, responseHeaders: { 'retry-after': '0' } }));
    const { executeMiraCoursewareProvider } = await import('@/lib/server/mira-courseware-provider');
    await expect(executeMiraCoursewareProvider(request('learner_discussion_repair'))).rejects.toMatchObject({ code: 'provider_rejected' });
    expect(mocks.callLLM).toHaveBeenCalledTimes(1);
  });

  it('retries one explicit provider 429 under the same timeout authority', async () => {
    mocks.callLLM
      .mockRejectedValueOnce(
        Object.assign(new Error('rate limited'), {
          statusCode: 429,
          responseHeaders: { 'retry-after': '0' },
        }),
      )
      .mockResolvedValueOnce({
        text: '{"phaseStatus":"accepted"}',
        totalUsage: { inputTokens: 10, outputTokens: 5 },
        response: { id: 'provider-response-after-429' },
      });
    const { executeMiraCoursewareProvider } = await import('@/lib/server/mira-courseware-provider');

    await expect(executeMiraCoursewareProvider(request())).resolves.toMatchObject({
      content: '{"phaseStatus":"accepted"}',
    });
    expect(mocks.callLLM).toHaveBeenCalledTimes(2);
    const firstSignal = mocks.callLLM.mock.calls[0][0].abortSignal;
    expect(mocks.callLLM.mock.calls[1][0].abortSignal).toBe(firstSignal);
  });

  it('keeps a repeated provider 429 terminal after the single safe retry', async () => {
    mocks.callLLM.mockRejectedValue(
      Object.assign(new Error('rate limited'), {
        statusCode: 429,
        responseHeaders: { 'retry-after': '0' },
      }),
    );
    const { executeMiraCoursewareProvider } = await import('@/lib/server/mira-courseware-provider');

    await expect(executeMiraCoursewareProvider(request())).rejects.toMatchObject({
      code: 'provider_rejected',
    });
    expect(mocks.callLLM).toHaveBeenCalledTimes(2);
  });

  it('keeps non-rate-limit provider 4xx definitive and does not retry', async () => {
    mocks.callLLM.mockRejectedValueOnce(
      Object.assign(new Error('provider rejected request'), { statusCode: 422 }),
    );
    const { executeMiraCoursewareProvider } = await import('@/lib/server/mira-courseware-provider');

    await expect(executeMiraCoursewareProvider(request())).rejects.toMatchObject({
      code: 'provider_rejected',
    });
    expect(mocks.callLLM).toHaveBeenCalledTimes(1);
  });

  it('keeps timeouts and provider 5xx failures ambiguous', async () => {
    const { executeMiraCoursewareProvider } = await import('@/lib/server/mira-courseware-provider');
    for (const failure of [
      Object.assign(new Error('request timeout'), { statusCode: 408 }),
      Object.assign(new Error('provider unavailable'), { statusCode: 503 }),
    ]) {
      mocks.callLLM.mockRejectedValueOnce(failure);
      await expect(executeMiraCoursewareProvider(request())).rejects.toMatchObject({
        code: 'provider_failed',
      });
    }
    expect(mocks.callLLM).toHaveBeenCalledTimes(2);
  });

  it('requires the private OpenMAIC token', async () => {
    process.env.MIRA_INTERNAL_API_TOKEN = 'private-token';
    const { NextRequest } = await import('next/server');
    const { authorizeMiraCoursewareProviderRequest } =
      await import('@/lib/server/mira-courseware-provider');
    const allowed = new NextRequest('http://127.0.0.1/api/mira/courseware-provider-call', {
      headers: { 'x-mira-internal-token': 'private-token' },
    });
    expect(() => authorizeMiraCoursewareProviderRequest(allowed)).not.toThrow();
    const rejected = new NextRequest('http://127.0.0.1/api/mira/courseware-provider-call');
    expect(() => authorizeMiraCoursewareProviderRequest(rejected)).toThrow(
      'Courseware Provider access is private',
    );
  });
  it.each(['outline', 'independent_verification', 'learner_discussion_repair'])
    ('uses current Flash for candidate phase %s and retains each separate audit phase', async phase => {
      process.env.MIRA_OPENMAIC_STRUCTURED_SCENE_POLICY = 'deepseek-v4.1-flash-candidate-v1';
      mocks.resolveModel.mockResolvedValue({ providerId: 'deepseek', modelId: 'deepseek-flash',
        model: { provider: 'deepseek', modelId: 'deepseek-flash' }, modelInfo: { outputWindow: 393216 }, apiKey: 'test-key' });
      const { executeMiraCoursewareProvider } = await import('@/lib/server/mira-courseware-provider');
      const result = await executeMiraCoursewareProvider(request(phase));
      expect(result.phase).toBe(phase);
      expect(mocks.callLLM).toHaveBeenCalledTimes(1);
      expect(mocks.callLLM).toHaveBeenCalledWith(expect.objectContaining({ maxRetries: 0 }),
        'mira-courseware-provider', undefined, { mode: 'disabled', enabled: false });
    });
  it('rejects a legacy creator resolved in a Flash candidate instance before dispatch', async () => {
    process.env.MIRA_OPENMAIC_STRUCTURED_SCENE_POLICY = 'deepseek-v4.1-flash-candidate-v1';
    const { executeMiraCoursewareProvider } = await import('@/lib/server/mira-courseware-provider');
    await expect(executeMiraCoursewareProvider(request())).rejects.toMatchObject({ code: 'provider_unavailable' });
    expect(mocks.callLLM).not.toHaveBeenCalled();
  });

  it.each(['outline', 'independent_verification', 'verification_after_repair', 'learner_discussion_repair'])
    ('keeps creator Pro and upgrades only verifier phase %s', async phase => {
      process.env.MIRA_OPENMAIC_STRUCTURED_SCENE_POLICY = 'deepseek-v4-pro-current-flash-v1';
      const modelId=phase==='outline'?'deepseek-v4-pro':'deepseek-flash';
      mocks.resolveModel.mockResolvedValue({providerId:'deepseek',modelId,model:{provider:'deepseek',modelId},
        modelInfo:{outputWindow:16000},apiKey:'test-key'});
      const {executeMiraCoursewareProvider}=await import('@/lib/server/mira-courseware-provider');
      const result=await executeMiraCoursewareProvider(request(phase));
      expect(result.phase).toBe(phase);expect(mocks.callLLM).toHaveBeenCalledOnce();
      expect(mocks.wrapLanguageModel).toHaveBeenCalledWith(expect.objectContaining({model:expect.objectContaining({modelId})}));
      expect(mocks.resolveModel).toHaveBeenCalledWith({stage:phase==='outline'?'mira-courseware-creator':'mira-courseware-verifier',scope:'courseware-authoring'});
    });
  it('rejects the legacy verifier in the new verifier policy before dispatch',async()=>{
    process.env.MIRA_OPENMAIC_STRUCTURED_SCENE_POLICY='deepseek-v4-pro-current-flash-v1';
    mocks.resolveModel.mockResolvedValue({providerId:'deepseek',modelId:'deepseek-v4-flash',apiKey:'test-key'});
    const {executeMiraCoursewareProvider}=await import('@/lib/server/mira-courseware-provider');
    await expect(executeMiraCoursewareProvider(request('independent_verification'))).rejects.toMatchObject({code:'provider_unavailable'});
    expect(mocks.callLLM).not.toHaveBeenCalled();
  });

});
