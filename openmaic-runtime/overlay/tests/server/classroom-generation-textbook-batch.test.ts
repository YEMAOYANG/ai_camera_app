import { beforeEach, describe, expect, it, vi } from 'vitest';
import { textbookInteractive, textbookRequirement } from '@/tests/fixtures/textbook-batch';

const mocks = vi.hoisted(() => ({
  outlines: vi.fn(),
  content: vi.fn(),
  actions: vi.fn(),
  callLLM: vi.fn(),
  persist: vi.fn(),
  media: vi.fn(),
  save: vi.fn(),
}));
vi.mock('@/lib/server/resolve-model', () => ({
  resolveModel: async () => ({
    model: { id: 'mock-model' },
    modelInfo: {},
    modelString: 'test:model',
    providerId: 'test',
    apiKey: '',
  }),
}));
vi.mock('@/lib/ai/providers', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/ai/providers')>()),
  isProviderKeyRequired: () => false,
}));
vi.mock('@/lib/ai/llm', () => ({ callLLM: mocks.callLLM }));
vi.mock('@openmaic/generation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@openmaic/generation')>()),
  generateSceneOutlinesFromRequirements: mocks.outlines,
  generateSceneContent: mocks.content,
  generateSceneActions: mocks.actions,
}));
vi.mock('@/lib/server/classroom-storage', () => ({ persistClassroom: mocks.persist }));
vi.mock('@/lib/server/classroom-media-generation', () => ({
  generateMediaForClassroom: mocks.media,
  replaceMediaPlaceholders: () => {},
  generateTTSForClassroom: vi.fn(),
}));
vi.mock('@/lib/server/mira-textbook-batch-generation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/server/mira-textbook-batch-generation')>()),
  createTextbookBatchRecorder: async (context: unknown) => (context ? { save: mocks.save } : null),
}));
vi.mock('@/lib/server/mira-formal-professional-classroom', () => ({
  generateMiraFormalProfessionalClassroom: vi.fn(),
}));

const outline = {
  id: 'scene-1',
  type: 'slide',
  title: '看一看球',
  description: '用真实图画认识球',
  keyPoints: ['观察'],
  order: 1,
};

describe('ordinary classroom pipeline with opt-in textbook context', () => {
  beforeEach(() => {
    for (const mock of Object.values(mocks)) mock.mockReset();
    mocks.save.mockResolvedValue(undefined);
    mocks.callLLM.mockResolvedValue({ text: '{raw-provider-result}', finishReason: 'stop' });
    mocks.outlines.mockImplementation(async (_requirements, _pdf, _image, call) => {
      await call('outlines-template', 'outline-user');
      return {
        success: true,
        data: { courseTitle: '观察球', languageDirective: '用简短中文', outlines: [outline] },
      };
    });
    mocks.content.mockImplementation(async (_outline, call) => {
      await call('content-template', 'content-user');
      return { elements: [], remark: '观察球' };
    });
    mocks.actions.mockImplementation(async (_outline, _content, call, options) => {
      await call('actions-template', 'actions-user');
      return [
        {
          id: 'speech-1',
          type: 'speech',
          text: '看这颗球，摸一摸。',
          agentId: options.agents.find((agent: { role: string }) => agent.role === 'teacher').id,
        },
      ];
    });
    mocks.persist.mockImplementation(async ({ id, stage, scenes }) => ({
      id,
      stage,
      scenes,
      createdAt: '2026-10-09T00:00:00Z',
      url: `http://localhost/classroom/${id}`,
    }));
    mocks.media.mockResolvedValue({});
  });

  it('passes the full frozen requirement to all three real pipeline AI boundaries and binds the exact teacher', async () => {
    const { generateClassroom } = await import('@/lib/server/classroom-generation');
    const requirement = textbookRequirement();
    const result = await generateClassroom(
      { requirement, agentMode: 'default', enableTTS: false },
      { baseUrl: 'http://localhost' },
    );
    expect(mocks.callLLM).toHaveBeenCalledTimes(3);
    for (const [request] of mocks.callLLM.mock.calls) {
      expect(request.messages[0].content).toContain(requirement);
      expect(request.messages[0].content).toContain('mira.interactive.narration-cues.v1');
    }
    const teacher = result.stage.generatedAgentConfigs!.find((agent) => agent.role === 'teacher')!;
    expect(teacher.name).toBe('小数老师');
    expect(teacher.avatar).toBe('/avatars/teacher-2.png');
    expect(teacher.voiceConfig).toEqual({
      providerId: 'qwen-tts',
      modelId: 'qwen3-tts-flash',
      voiceId: 'Ethan',
    });
    expect(teacher.id).toMatch(/^mira-textbook-/);
    expect(result.scenes[0].actions![0]).toMatchObject({ agentId: teacher.id });
    expect(mocks.save.mock.calls.filter(([phase]) => phase.endsWith('-raw'))).toHaveLength(3);
    expect(mocks.persist).toHaveBeenCalledTimes(1);
  });

  it('retains rejected raw scene content and stops before actions or persistence, without a paid repeat', async () => {
    mocks.content.mockImplementation(async (_outline, call) => {
      await call('content-template', 'content-user');
      return { elements: [{ content: '待审核说明与后续制作' }] };
    });
    const { generateClassroom } = await import('@/lib/server/classroom-generation');
    await expect(
      generateClassroom({ requirement: textbookRequirement() }, { baseUrl: 'http://localhost' }),
    ).rejects.toThrow('student_engineering_copy');
    expect(mocks.content).toHaveBeenCalledTimes(1);
    expect(mocks.actions).not.toHaveBeenCalled();
    expect(mocks.persist).not.toHaveBeenCalled();
    expect(
      mocks.save.mock.calls.some(
        ([phase, data]) =>
          phase === 'scene-1-content' && data.content.elements[0].content.includes('待审核'),
      ),
    ).toBe(true);
    expect(
      mocks.save.mock.calls.some(
        ([phase, data]) =>
          phase === 'scene-1-content-raw' && data.rawResponse === '{raw-provider-result}',
      ),
    ).toBe(true);
  });

  it.each(['game', 'visualization3d'])('selects the textbook %s profile only for a parsed textbook task', async (widgetType) => {
    mocks.outlines.mockResolvedValue({
      success: true,
      data: { courseTitle: '观察球', languageDirective: '用简短中文', outlines: [
        { ...outline, type: 'interactive', widgetType, widgetOutline: {} },
      ] },
    });
    mocks.content.mockImplementation(async (_outline, call) => {
      await call('content-template', 'content-user');
      return { ...textbookInteractive(), widgetType, widgetConfig: { type: widgetType } };
    });
    const { generateClassroom } = await import('@/lib/server/classroom-generation');
    await generateClassroom(
      { requirement: textbookRequirement(), enableTTS: false }, { baseUrl: 'http://localhost' },
    );
    expect(mocks.content.mock.calls[0][2]).toMatchObject({
      textbookPromptProfile: 'textbook-v1', interactiveIncludeKatex: false,
    });
    await generateClassroom(
      { requirement: '普通观察游戏', enableTTS: false }, { baseUrl: 'http://localhost' },
    );
    const ordinary = mocks.content.mock.calls[1][2];
    expect(ordinary).not.toHaveProperty('textbookPromptProfile');
    expect(ordinary).not.toHaveProperty('interactiveIncludeKatex');
  });

  it('does not silently drop a missing strict scene or save a classroom after media failure', async () => {
    const { generateClassroom } = await import('@/lib/server/classroom-generation');
    mocks.content.mockResolvedValueOnce(null);
    await expect(
      generateClassroom({ requirement: textbookRequirement() }, { baseUrl: 'http://localhost' }),
    ).rejects.toThrow('scene_content_failed');
    expect(mocks.content).toHaveBeenCalledTimes(1);
    expect(mocks.persist).not.toHaveBeenCalled();
    mocks.media.mockRejectedValueOnce(new Error('mock media failed'));
    await expect(
      generateClassroom(
        { requirement: textbookRequirement(), enableImageGeneration: true },
        { baseUrl: 'http://localhost' },
      ),
    ).rejects.toThrow('media_generation_failed');
    expect(mocks.persist).not.toHaveBeenCalled();
  });

  it('keeps old unmarked courses outside strict checking and the bound teacher roster', async () => {
    mocks.content.mockResolvedValue({
      elements: [
        {
          type: 'text',
          id: 'text-1',
          content: '<p>待审核说明</p>',
          left: 0,
          top: 0,
          width: 100,
          height: 30,
          rotate: 0,
          defaultFontName: '',
          defaultColor: '#000',
        },
      ],
    });
    const { generateClassroom } = await import('@/lib/server/classroom-generation');
    const result = await generateClassroom(
      { requirement: '普通旧课程' },
      { baseUrl: 'http://localhost' },
    );
    expect(result.stage.generatedAgentConfigs).toBeUndefined();
    expect(result.stage.agentIds).toContain('default-1');
    expect(mocks.save).not.toHaveBeenCalled();
    expect(mocks.persist).toHaveBeenCalledTimes(1);
    for (const [request] of mocks.callLLM.mock.calls)
      expect(request.messages[0].content).not.toContain('exact-frozen-textbook-requirement');
  });
});
