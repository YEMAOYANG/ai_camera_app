// Initialize the mocked server module during collection, outside generation deadlines.
import '@/lib/server/classroom-generation';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SceneOutline } from '@openmaic/generation';

const mocks = vi.hoisted(() => ({
  resolveModel: vi.fn(),
  isProviderKeyRequired: vi.fn(),
  callLLM: vi.fn(),
  generateSceneOutlinesFromRequirements: vi.fn(),
  applyOutlineFallbacks: vi.fn(),
  generateSceneContent: vi.fn(),
  generateSceneActions: vi.fn(),
  createSceneWithActions: vi.fn(),
  persistClassroom: vi.fn(),
}));

vi.mock('@/lib/server/resolve-model', () => ({ resolveModel: mocks.resolveModel }));
vi.mock('@/lib/ai/providers', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/ai/providers')>()),
  isProviderKeyRequired: mocks.isProviderKeyRequired,
}));
vi.mock('@/lib/ai/llm', () => ({ callLLM: mocks.callLLM }));
vi.mock('@openmaic/generation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@openmaic/generation')>()),
  generateSceneOutlinesFromRequirements: mocks.generateSceneOutlinesFromRequirements,
  applyOutlineFallbacks: mocks.applyOutlineFallbacks,
  generateSceneContent: mocks.generateSceneContent,
  generateSceneActions: mocks.generateSceneActions,
}));
vi.mock('@/lib/server/scene-generation', () => ({
  createSceneWithActions: mocks.createSceneWithActions,
}));
vi.mock('@/lib/server/classroom-storage', () => ({ persistClassroom: mocks.persistClassroom }));

function generatedContent(outline: SceneOutline) {
  if (outline.type === 'slide') {
    return {
      elements: [
        {
          id: `element-${outline.order}`,
          type: 'text',
          content: `<p>${outline.title}</p>`,
          left: 40,
          top: 40,
          width: 400,
          height: 80,
          rotate: 0,
        },
      ],
    };
  }
  if (outline.type === 'quiz') {
    return {
      questions: [
        {
          id: `question-${outline.order}`,
          type: 'single',
          question: '请选择一个答案',
          options: [
            { label: '选项一', value: 'a' },
            { label: '选项二', value: 'b' },
          ],
          answer: 'a',
        },
      ],
    };
  }
  return {
    html: `<div><button id="control-${outline.order}">操作</button><script>window.value=1</script></div>`,
    widgetType: outline.widgetType,
    widgetConfig: { type: outline.widgetType },
  };
}

describe('classroom generation Mira sample policy integration', () => {
  beforeEach(() => {
    for (const mock of Object.values(mocks)) mock.mockReset();
    delete process.env.MIRA_OPENMAIC_REQUIRE_QWEN_TTS;
    delete process.env.MIRA_OPENMAIC_STRUCTURED_SCENE_POLICY;
    mocks.resolveModel.mockResolvedValue({
      model: { id: 'test-model' },
      modelInfo: { outputWindow: 8192 },
      modelString: 'test:model',
      providerId: 'test',
      apiKey: '',
    });
    mocks.isProviderKeyRequired.mockReturnValue(false);
    mocks.callLLM.mockResolvedValue({ text: '[]' });
    mocks.applyOutlineFallbacks.mockImplementation((outline) => outline);
    mocks.generateSceneContent.mockImplementation(async (outline) => generatedContent(outline));
    mocks.generateSceneActions.mockResolvedValue([]);
    mocks.createSceneWithActions.mockImplementation((outline, content, actions, api) => {
      const result = api.scene.create({
        type: outline.type,
        title: outline.title,
        order: outline.order,
        outlineId: outline.id,
        content:
          outline.type === 'slide'
            ? {
                type: 'slide',
                canvas: {
                  id: `canvas-${outline.order}`,
                  viewportSize: 1000,
                  viewportRatio: 0.5625,
                  elements: content.elements,
                },
              }
            : outline.type === 'quiz'
              ? { type: 'quiz', questions: content.questions }
              : {
                  type: 'interactive',
                  url: '',
                  html: content.html,
                  widgetType: content.widgetType,
                  widgetConfig: content.widgetConfig,
                },
        actions,
      });
      return result.success ? (result.data ?? null) : null;
    });
    mocks.persistClassroom.mockImplementation(async ({ id, stage, scenes }) => ({
      id,
      stage,
      scenes,
      url: `http://localhost/classroom/${id}`,
      scenesCount: scenes.length,
      createdAt: '2026-08-18T00:00:00.000Z',
    }));
  });

  it('skips outline and agent-profile models and emits the fixed complete structure', async () => {
    const { generateClassroom } = await import('@/lib/server/classroom-generation');
    const { MIRA_SAMPLE_STRUCTURAL_POLICY_MARKER } =
      await import('@/lib/server/mira-sample-structural-policy');
    const result = await generateClassroom(
      {
        requirement: `服务端固定合同\n${MIRA_SAMPLE_STRUCTURAL_POLICY_MARKER}\n合同结束`,
        agentMode: 'generate',
        enableTTS: false,
        enableImageGeneration: false,
        enableVideoGeneration: false,
      },
      { baseUrl: 'http://localhost' },
    );

    expect(mocks.generateSceneOutlinesFromRequirements).not.toHaveBeenCalled();
    expect(mocks.resolveModel).not.toHaveBeenCalledWith({ stage: 'agent-profiles', scope: 'courseware-authoring' });
    expect(mocks.generateSceneContent).toHaveBeenCalledTimes(10);
    expect(mocks.generateSceneActions).toHaveBeenCalledTimes(10);
    expect(result.scenes).toHaveLength(10);
    expect(result.scenes.map((scene) => scene.type)).toEqual([
      'slide',
      'slide',
      'interactive',
      'slide',
      'interactive',
      'slide',
      'interactive',
      'quiz',
      'quiz',
      'slide',
    ]);
    expect(result.stage.generatedAgentConfigs?.map(({ role }) => role)).toEqual([
      'teacher',
      'student',
      'student',
      'student',
      'student',
    ]);
    expect(result.stage.agentIds).toBeUndefined();
    expect(
      result.scenes.every((scene) =>
        (scene.actions || []).some(
          (action) => action.type === 'speech' && action.text.trim().length > 0,
        ),
      ),
    ).toBe(true);
    const discussionPeers = new Set(
      result.scenes.flatMap((scene) =>
        (scene.actions || [])
          .filter((action) => action.type === 'discussion')
          .map((action) => action.agentId),
      ),
    );
    expect(discussionPeers).toEqual(new Set(['mira-sample-peer-duoduo', 'mira-sample-peer-lele']));
  });

  it('leaves a lookalike marker on the ordinary OpenMAIC outline path', async () => {
    const ordinaryOutline = {
      id: 'ordinary-outline',
      type: 'slide',
      title: 'Ordinary lesson',
      description: 'Ordinary lesson description',
      keyPoints: ['Ordinary point'],
      order: 1,
    } as const;
    mocks.generateSceneOutlinesFromRequirements.mockResolvedValue({
      success: true,
      data: {
        languageDirective: 'Use English.',
        courseTitle: 'Ordinary lesson',
        outlines: [ordinaryOutline],
      },
    });

    const { generateClassroom } = await import('@/lib/server/classroom-generation');
    const { MIRA_SAMPLE_STRUCTURAL_POLICY_MARKER } =
      await import('@/lib/server/mira-sample-structural-policy');
    const result = await generateClassroom(
      { requirement: `prefix-${MIRA_SAMPLE_STRUCTURAL_POLICY_MARKER}` },
      { baseUrl: 'http://localhost' },
    );

    expect(mocks.generateSceneOutlinesFromRequirements).toHaveBeenCalledTimes(1);
    expect(result.scenes).toHaveLength(1);
    expect(result.stage.agentIds).toBeDefined();
    expect(result.stage.generatedAgentConfigs).toBeUndefined();
  });
});
