// Initialize the mocked server module during collection, outside generation deadlines.
import '@/lib/server/classroom-generation';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  resolveModel: vi.fn(),
  isProviderKeyRequired: vi.fn(),
  generateSceneOutlinesFromRequirements: vi.fn(),
  applyOutlineFallbacks: vi.fn(),
  generateSceneContent: vi.fn(),
  generateSceneActions: vi.fn(),
  createSceneWithActions: vi.fn(),
  persistClassroom: vi.fn(),
  completeMiraFormalAudioLifecycle: vi.fn(),
  generateMiraFormalProfessionalClassroom: vi.fn(),
  callLLM: vi.fn(),
  logInfo: vi.fn(),
  logWarn: vi.fn(),
  logError: vi.fn(),
  logDebug: vi.fn(),
}));
const PBLGenerationErrorMock = vi.hoisted(
  () =>
    class PBLGenerationError extends Error {
      readonly statusCode?: number;

      constructor(message: string, options?: { statusCode?: number }) {
        super(message);
        this.name = 'PBLGenerationError';
        this.statusCode = options?.statusCode;
      }
    },
);

vi.mock('@/lib/server/resolve-model', () => ({
  resolveModel: mocks.resolveModel,
}));

vi.mock('@/lib/ai/providers', async (importOriginal) => ({
  // The module graph now reaches the settings store (stage store -> settings),
  // whose init reads PROVIDERS - keep the real exports and stub only the probe.
  ...(await importOriginal<typeof import('@/lib/ai/providers')>()),
  isProviderKeyRequired: mocks.isProviderKeyRequired,
}));

vi.mock('@/lib/ai/llm', () => ({
  callLLM: mocks.callLLM,
}));

vi.mock('@openmaic/generation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@openmaic/generation')>()),
  generateSceneOutlinesFromRequirements: mocks.generateSceneOutlinesFromRequirements,
  applyOutlineFallbacks: mocks.applyOutlineFallbacks,
  generateSceneContent: mocks.generateSceneContent,
  generateSceneActions: mocks.generateSceneActions,
  PBLGenerationError: PBLGenerationErrorMock,
}));

vi.mock('@/lib/server/scene-generation', () => ({
  createSceneWithActions: mocks.createSceneWithActions,
}));

vi.mock('@/lib/server/classroom-storage', () => ({
  persistClassroom: mocks.persistClassroom,
}));

vi.mock('@/lib/server/mira-formal-audio-lifecycle', () => ({
  completeMiraFormalAudioLifecycle: mocks.completeMiraFormalAudioLifecycle,
}));

vi.mock('@/lib/server/mira-formal-professional-classroom', () => ({
  generateMiraFormalProfessionalClassroom: mocks.generateMiraFormalProfessionalClassroom,
}));

vi.mock('@/lib/logger', () => ({
  createLogger: () => ({
    info: mocks.logInfo,
    warn: mocks.logWarn,
    error: mocks.logError,
    debug: mocks.logDebug,
  }),
}));

const backendDir =
  process.env.MIRA_TEST_BACKEND_DIR || path.resolve(process.cwd(), '../../../backend');
const backendVenvPython = path.join(backendDir, '.venv', 'bin', 'python3');
const backendPython = existsSync(backendVenvPython) ? backendVenvPython : 'python3';
const hasBackendFixture = existsSync(
  path.join(backendDir, 'tests', 'test_formal_runtime_candidate_generation.py'),
);

let historicalProfessionalClassroomJson: string;
beforeAll(() => {
  if (!hasBackendFixture) return;
  const fixtureResult = spawnSync(
    backendPython,
    [
      '-c',
      `import json
from tests.test_formal_runtime_candidate_generation import _formal_classroom
print(json.dumps(_formal_classroom()))`,
    ],
    {
      cwd: backendDir,
      encoding: 'utf8',
      env: {
        ...process.env,
        PYTHONDONTWRITEBYTECODE: '1',
      },
    },
  );
  expect(fixtureResult.status, fixtureResult.stderr || fixtureResult.stdout).toBe(0);
  historicalProfessionalClassroomJson = fixtureResult.stdout;
});

const outline = {
  id: 'outline-1',
  type: 'slide',
  title: 'Retry Basics',
  description: 'Explain retries',
  keyPoints: ['Retry transient failures'],
  order: 1,
} as const;

const slideContent = {
  elements: [],
  remark: 'Retry transient failures',
};

async function generateWithProgress() {
  const progress: Array<{ message: string }> = [];
  const { generateClassroom } = await import('@/lib/server/classroom-generation');
  const result = await generateClassroom(
    { requirement: 'Teach retry basics' },
    {
      baseUrl: 'http://localhost',
      onProgress: (event) => {
        progress.push({ message: event.message });
      },
    },
  );
  return { result, progress };
}

describe('classroom scene generation retries', () => {
  beforeEach(() => {
    delete process.env.MIRA_OPENMAIC_STRUCTURED_SCENE_POLICY;
    for (const mock of Object.values(mocks)) {
      mock.mockReset();
    }
    mocks.resolveModel.mockResolvedValue({
      model: { id: 'language-model' },
      modelInfo: {},
      modelString: 'test:model',
      providerId: 'test',
      apiKey: '',
    });
    mocks.isProviderKeyRequired.mockReturnValue(false);
    mocks.callLLM.mockResolvedValue({ text: 'ok' });
    mocks.generateSceneOutlinesFromRequirements.mockResolvedValue({
      success: true,
      data: {
        languageDirective: 'Use English.',
        outlines: [outline],
      },
    });
    mocks.applyOutlineFallbacks.mockImplementation((value) => value);
    mocks.generateSceneActions.mockResolvedValue([]);
    mocks.createSceneWithActions.mockImplementation((sceneOutline, content, actions, api) => {
      const sceneResult = api.scene.create({
        type: sceneOutline.type,
        title: sceneOutline.title,
        order: sceneOutline.order,
        content: {
          type: 'slide',
          canvas: {
            id: 'slide-1',
            viewportSize: 1000,
            viewportRatio: 0.5625,
            elements: content.elements,
          },
        },
        actions,
      });
      return sceneResult.success ? (sceneResult.data ?? null) : null;
    });
    mocks.persistClassroom.mockImplementation(async ({ id, scenes }) => ({
      id,
      url: `http://localhost/classroom/${id}`,
      scenesCount: scenes.length,
      createdAt: '2026-06-22T00:00:00.000Z',
    }));
    mocks.completeMiraFormalAudioLifecycle.mockResolvedValue({
      schemaVersion: 'mira.openmaic.formal-audio-lifecycle.v2',
      status: 'succeeded',
      receiptSha256: 'f'.repeat(64),
    });
  });

  afterEach(() => {
    delete process.env.MIRA_OPENMAIC_STRUCTURED_SCENE_POLICY;
  });

  it('retries an empty scene content result before skipping the scene', async () => {
    mocks.generateSceneContent.mockResolvedValueOnce(null).mockResolvedValueOnce(slideContent);

    const { result, progress } = await generateWithProgress();

    expect(result.scenesCount).toBe(1);
    expect(mocks.generateSceneContent).toHaveBeenCalledTimes(2);
    expect(progress.some((event) => event.message.includes('Retrying scene 1/1 content'))).toBe(
      true,
    );
  });

  it('forwards classroom thinking config to scene retry LLM calls', async () => {
    const thinkingConfig = { enabled: true, effort: 'high' };
    mocks.resolveModel.mockResolvedValue({
      model: { id: 'language-model' },
      modelInfo: {},
      modelString: 'test:model',
      providerId: 'test',
      apiKey: '',
      thinkingConfig,
    });
    mocks.generateSceneContent.mockImplementation(async (_outline, aiCall) => {
      await aiCall('system', 'user');
      return slideContent;
    });

    await generateWithProgress();

    expect(mocks.callLLM).toHaveBeenCalledWith(
      expect.objectContaining({ maxRetries: 0 }),
      'generate-classroom-scene',
      undefined,
      thinkingConfig,
    );
  });

  it('uses the server-controlled DeepSeek thinking policy only for structured scene content', async () => {
    process.env.MIRA_OPENMAIC_STRUCTURED_SCENE_POLICY = 'deepseek-v4-pro-flash-v1';
    const defaultResolved = {
      model: { id: 'default-language-model' },
      modelInfo: { outputWindow: 8192 },
      modelString: 'deepseek:deepseek-v4-pro',
      providerId: 'deepseek',
      apiKey: 'server-owned',
    };
    mocks.resolveModel.mockImplementation(async ({ stage }: { stage?: string }) =>
      stage === 'scene-content:slide'
        ? {
            ...defaultResolved,
            model: { id: 'structured-scene-model' },
            thinkingConfig: { mode: 'disabled', enabled: false },
          }
        : defaultResolved,
    );
    mocks.generateSceneContent.mockImplementation(async (_sceneOutline, aiCall) => {
      await aiCall('private system prompt', 'private user prompt');
      return slideContent;
    });

    await generateWithProgress();

    expect(mocks.resolveModel).toHaveBeenCalledWith({ stage: 'scene-content:slide', scope: 'courseware-authoring' });
    expect(mocks.callLLM).toHaveBeenCalledWith(
      expect.objectContaining({
        model: { id: 'structured-scene-model' },
        maxOutputTokens: 8192,
        maxRetries: 0,
      }),
      'generate-classroom-scene',
      undefined,
      { mode: 'disabled', enabled: false },
    );
  });

  it('retries one exhausted structured scene call and keeps completed work', async () => {
    process.env.MIRA_OPENMAIC_STRUCTURED_SCENE_POLICY = 'deepseek-v4-pro-flash-v1';
    const defaultResolved = {
      model: { id: 'deepseek-v4-pro' },
      modelInfo: { outputWindow: 8192 },
      modelString: 'deepseek:deepseek-v4-pro',
      providerId: 'deepseek',
      apiKey: 'server-owned',
      thinkingConfig: { mode: 'disabled', enabled: false },
    };
    mocks.resolveModel.mockResolvedValue(defaultResolved);
    mocks.callLLM
      .mockResolvedValueOnce({
        text: 'PRIVATE_MODEL_RESPONSE',
        finishReason: 'length',
        rawFinishReason: 'length',
        usage: {
          outputTokens: 8192,
          outputTokenDetails: { textTokens: 1, reasoningTokens: 8191 },
        },
      })
      .mockResolvedValueOnce({
        text: '{"elements":[]}',
        finishReason: 'stop',
        usage: {
          outputTokens: 32,
          outputTokenDetails: { textTokens: 32, reasoningTokens: 0 },
        },
      });
    mocks.generateSceneContent.mockImplementation(async (_sceneOutline, aiCall) => {
      await aiCall('PRIVATE_SYSTEM_PROMPT', 'PRIVATE_USER_PROMPT');
      return mocks.generateSceneContent.mock.calls.length === 1 ? null : slideContent;
    });

    const { result, progress } = await generateWithProgress();

    expect(result.scenesCount).toBe(1);
    expect(mocks.generateSceneContent).toHaveBeenCalledTimes(2);
    expect(mocks.callLLM).toHaveBeenCalledTimes(2);
    expect(mocks.logWarn).toHaveBeenCalledWith(
      'structured_output_exhausted',
      expect.objectContaining({
        sceneIndex: 1,
        attempt: 1,
        outputTokens: 8192,
        reasoningTokens: 8191,
        textTokens: 1,
      }),
    );
    const progressText = JSON.stringify(mocks.logWarn.mock.calls.concat(mocks.logError.mock.calls));
    expect(progressText).not.toContain('PRIVATE_MODEL_RESPONSE');
    expect(progressText).not.toContain('PRIVATE_SYSTEM_PROMPT');
    expect(progressText).not.toContain('PRIVATE_USER_PROMPT');
    expect(progressText).not.toContain('server-owned');
    expect(progress.some((event) => event.message.includes('Retrying scene 1/1 content'))).toBe(
      true,
    );
  });

  it('caps structured output exhaustion at one retry', async () => {
    process.env.MIRA_OPENMAIC_STRUCTURED_SCENE_POLICY = 'deepseek-v4-pro-flash-v1';
    mocks.resolveModel.mockResolvedValue({
      model: { id: 'deepseek-v4-pro' },
      modelInfo: { outputWindow: 8192 },
      modelString: 'deepseek:deepseek-v4-pro',
      providerId: 'deepseek',
      apiKey: 'server-owned',
      thinkingConfig: { mode: 'disabled', enabled: false },
    });
    mocks.callLLM.mockResolvedValue({
      text: 'PRIVATE_MODEL_RESPONSE',
      finishReason: 'length',
      rawFinishReason: 'length',
      usage: {
        outputTokens: 8192,
        outputTokenDetails: { textTokens: 1, reasoningTokens: 8191 },
      },
    });
    mocks.generateSceneContent.mockImplementation(async (_sceneOutline, aiCall) => {
      await aiCall('PRIVATE_SYSTEM_PROMPT', 'PRIVATE_USER_PROMPT');
      return null;
    });

    await expect(generateWithProgress()).rejects.toMatchObject({
      code: 'structured_output_exhausted',
      isRetryable: false,
      diagnostic: { attempt: 2, reachedOutputWindow: true },
    });
    expect(mocks.generateSceneContent).toHaveBeenCalledTimes(2);
    expect(mocks.callLLM).toHaveBeenCalledTimes(2);
  });

  it.skipIf(!hasBackendFixture)(
    'routes a historical image-free formal job to Pro without invoking the generic generator',
    async () => {
    const {
      MIRA_COURSEWARE_AUTHORITY,
      MIRA_FORMAL_RUNTIME_CLASSROOM_CONTRACT,
      MIRA_LEGACY_PROFESSIONAL_CREATION_POLICY: MIRA_PROFESSIONAL_CREATION_POLICY,
    } = await import('@/lib/server/mira-formal-generation-policy');
    const questions = Array.from({ length: 5 }, (_, index) => ({
      id: `q${index + 1}`,
      type: 'numeric',
      prompt: `练习题 ${index + 1}`,
      skill: 'number_sense_20',
      hint: '先观察，再使用今天学到的方法。',
      explanation: '老师按步骤完成示范。',
    }));
    const teacher = {
      runtime: {
        name: '小数老师',
        role: 'teacher',
        avatar: '/avatars/mira-math.png',
        teacherGender: 'male',
        voiceGender: 'male',
        voiceConfig: {
          providerId: 'qwen-tts',
          modelId: 'qwen3-tts-flash',
          voiceId: 'Ethan',
        },
      },
    };
    const requirement = JSON.stringify({
      schemaVersion: MIRA_FORMAL_RUNTIME_CLASSROOM_CONTRACT.schemaVersion,
      authority: 'mira_backend_formal_candidate',
      buildItemId: 'formal-build-item-1',
      runtimeRequestId: 'formal-outline-repair-1',
      coursewareAuthority: MIRA_COURSEWARE_AUTHORITY,
      professionalCreationPolicy: MIRA_PROFESSIONAL_CREATION_POLICY,
      teachingBrief: {
        schemaVersion: 'mira.learning.formal-runtime-teaching-brief.v1',
        sourceCourseContentSha256: 'a'.repeat(64),
        course: {
          id: 'course-1',
          version: '1',
          gradeCode: 'primary_1',
          subject: 'math',
          skillId: 'number_sense_20',
          title: '20以内数感',
          objective: '从不会数到会观察、会练习、会检查。',
        },
        lesson: {
          intro: '今天学习20以内数感。',
          estimatedMinutes: 10,
          teachingFlow: {
            schemaVersion: 'mira.learning.teaching-flow.v1',
            teach: {
              title: '先观察数量',
              sayText: '先一个一个数，再检查有没有遗漏。',
              keyPoints: ['按顺序数', '最后检查'],
            },
            demoQuestionId: 'q1',
            guidedQuestionIds: ['q2', 'q3'],
            independentQuestionIds: ['q4', 'q5'],
            recap: { sayText: '先观察，再作答，最后检查。' },
          },
          questions,
        },
        authority: {
          source: 'locked_learning_course',
          answerContractProvided: false,
          scoringRulesProvided: false,
          providerSecretsProvided: false,
        },
      },
      teacher,
    });

    const professionalClassroom = JSON.parse(historicalProfessionalClassroomJson);
    Object.assign(professionalClassroom.stage.generatedAgentConfigs[0], teacher.runtime);
    for (const scene of professionalClassroom.scenes) {
      if (scene.type !== 'slide') continue;
      const speech = scene.actions.find((action: { type?: string }) => action.type === 'speech');
      const spotlights = scene.actions.filter(
        (action: { type?: string }) => action.type === 'spotlight',
      );
      const otherActions = scene.actions.filter(
        (action: { type?: string }) => action.type !== 'speech' && action.type !== 'spotlight',
      );
      expect(speech).toBeTruthy();
      scene.actions = [...otherActions, ...spotlights, speech];
    }
    const assessmentQuestions = questions.slice(1).map((question) => ({
      id: question.id,
      type: 'short_answer',
      question: question.prompt,
      hasAnswer: false,
      answer: [],
      points: 1,
    }));
    let assessmentIndex = 0;
    for (const scene of professionalClassroom.scenes) {
      if (scene.type !== 'quiz') continue;
      for (const question of scene.content.questions) {
        Object.assign(question, assessmentQuestions[assessmentIndex++]);
      }
    }
    expect(assessmentIndex).toBe(assessmentQuestions.length);
    const speechActionCount = professionalClassroom.scenes.reduce(
      (total: number, scene: { actions?: Array<{ type?: string }> }) =>
        total + (scene.actions || []).filter((action) => action.type === 'speech').length,
      0,
    );
    mocks.generateMiraFormalProfessionalClassroom.mockResolvedValue({
      id: professionalClassroom.stage.id,
      url: `http://localhost/classroom/${professionalClassroom.stage.id}`,
      stage: professionalClassroom.stage,
      scenes: professionalClassroom.scenes,
      scenesCount: professionalClassroom.scenes.length,
      speechActionCount,
      createdAt: '2026-06-22T00:00:00.000Z',
      formalAudio: {
        schemaVersion: 'mira.openmaic.formal-audio-lifecycle.v2',
        status: 'succeeded',
        receiptSha256: 'f'.repeat(64),
      },
    });

    const { generateClassroom } = await import('@/lib/server/classroom-generation');
    const result = await generateClassroom(
      {
        requirement,
        runtimeRequestId: 'formal-outline-repair-1',
        formalRuntimeContract: MIRA_FORMAL_RUNTIME_CLASSROOM_CONTRACT,
        coursewareAuthority: MIRA_COURSEWARE_AUTHORITY,
        professionalCreationPolicy: MIRA_PROFESSIONAL_CREATION_POLICY,
        enableWebSearch: true,
        enableImageGeneration: false,
        enableVideoGeneration: false,
        enableTTS: false,
        agentMode: 'generate',
      },
      { baseUrl: 'http://localhost' },
    );

    expect(mocks.resolveModel).not.toHaveBeenCalled();
    expect(mocks.callLLM).not.toHaveBeenCalled();
    expect(mocks.generateSceneOutlinesFromRequirements).not.toHaveBeenCalled();
    expect(mocks.generateSceneContent).not.toHaveBeenCalled();
    expect(result.scenesCount).toBe(professionalClassroom.scenes.length);
    expect(result.speechActionCount).toBe(speechActionCount);
    expect(mocks.generateMiraFormalProfessionalClassroom).toHaveBeenCalledTimes(1);
    expect(mocks.completeMiraFormalAudioLifecycle).not.toHaveBeenCalled();
    expect(result.formalAudio).toMatchObject({
      schemaVersion: 'mira.openmaic.formal-audio-lifecycle.v2',
      status: 'succeeded',
    });
    expect(new Set(result.scenes.map((scene) => scene.type))).toEqual(
      new Set(MIRA_FORMAL_RUNTIME_CLASSROOM_CONTRACT.scenePlanning.requiredSceneTypes),
    );
    const strictValidation = spawnSync(
      backendPython,
      [
        '-c',
        `import json,sys
from tests.test_formal_runtime_candidate_generation import _candidate_service
payload=json.load(sys.stdin)
receipt=_candidate_service()._validate_formal_classroom(payload["classroom"], teacher_contract=payload["teacher"], assessment_questions=payload["assessments"])
print(json.dumps({"ok":True,"sceneCount":len(payload["classroom"]["scenes"]),"receiptKeys":sorted(receipt.keys())}))`,
      ],
      {
        cwd: backendDir,
        input: JSON.stringify({
          classroom: { stage: result.stage, scenes: result.scenes },
          teacher,
          assessments: assessmentQuestions.map((question) => ({
            id: question.id,
            question: question.question,
            runtimeType: question.type,
            options: [],
          })),
        }),
        encoding: 'utf8',
        env: {
          ...process.env,
          PYTHONDONTWRITEBYTECODE: '1',
        },
      },
    );
    expect(strictValidation.status, strictValidation.stderr || strictValidation.stdout).toBe(0);
    expect(JSON.parse(strictValidation.stdout)).toMatchObject({
      ok: true,
      sceneCount: professionalClassroom.scenes.length,
    });
  });

  it('does not reject a successfully parsed scene merely because the call reached length', async () => {
    mocks.resolveModel.mockResolvedValue({
      model: { id: 'deepseek-v4-pro' },
      modelInfo: { outputWindow: 8192 },
      modelString: 'deepseek:deepseek-v4-pro',
      providerId: 'deepseek',
      apiKey: 'server-owned',
    });
    mocks.callLLM.mockResolvedValue({
      text: '{"elements":[]}',
      finishReason: 'length',
      usage: {
        outputTokens: 8192,
        outputTokenDetails: { textTokens: 190, reasoningTokens: 8002 },
      },
    });
    mocks.generateSceneContent.mockImplementation(async (_sceneOutline, aiCall) => {
      await aiCall('system', 'user');
      return slideContent;
    });

    const { result } = await generateWithProgress();

    expect(result.scenesCount).toBe(1);
    expect(mocks.generateSceneContent).toHaveBeenCalledTimes(1);
    expect(mocks.callLLM).toHaveBeenCalledTimes(1);
    expect(mocks.logWarn).not.toHaveBeenCalledWith(
      'structured_output_exhausted',
      expect.anything(),
    );
  });

  it('retries retryable action generation errors', async () => {
    mocks.generateSceneContent.mockResolvedValue(slideContent);
    mocks.generateSceneActions
      .mockRejectedValueOnce(Object.assign(new Error('rate limited'), { statusCode: 429 }))
      .mockResolvedValueOnce([]);

    const { result, progress } = await generateWithProgress();

    expect(result.scenesCount).toBe(1);
    expect(mocks.generateSceneActions).toHaveBeenCalledTimes(2);
    expect(progress.some((event) => event.message.includes('Retrying scene 1/1 actions'))).toBe(
      true,
    );
  });

  it('does not retry non-retryable action generation errors', async () => {
    const unauthorized = Object.assign(new Error('Unauthorized'), { statusCode: 401 });
    mocks.generateSceneContent.mockResolvedValue(slideContent);
    mocks.generateSceneActions.mockRejectedValue(unauthorized);

    await expect(generateWithProgress()).rejects.toBe(unauthorized);

    expect(mocks.generateSceneActions).toHaveBeenCalledTimes(1);
  });

  it('converts only PBLGenerationError to a null scene result', async () => {
    const { containPBLGenerationError } = await import('@/lib/server/classroom-generation');

    expect(
      containPBLGenerationError(
        new PBLGenerationErrorMock('both planners failed'),
        'Failed PBL scene',
      ),
    ).toBeNull();

    const unrelated = new Error('unrelated failure');
    expect(() => containPBLGenerationError(unrelated, 'Other scene')).toThrow(unrelated);
  });

  it('does not retry a status-less PBL failure and completes surrounding slides', async () => {
    const outlines = [
      { ...outline, id: 'outline-slide-1', title: 'Opening slide', order: 0 },
      {
        ...outline,
        id: 'outline-pbl',
        type: 'pbl' as const,
        title: 'Practice project',
        order: 1,
        pblConfig: {
          projectTopic: 'Retries',
          projectDescription: 'Practice resilient generation',
          targetSkills: ['Retry handling'],
        },
      },
      { ...outline, id: 'outline-slide-2', title: 'Closing slide', order: 2 },
    ];
    mocks.generateSceneOutlinesFromRequirements.mockResolvedValue({
      success: true,
      data: { languageDirective: 'Use English.', outlines },
    });
    mocks.generateSceneContent.mockImplementation(async (sceneOutline) => {
      if (sceneOutline.type === 'pbl') {
        throw new PBLGenerationErrorMock('both planners failed');
      }
      return slideContent;
    });

    const { result } = await generateWithProgress();
    const pblCalls = mocks.generateSceneContent.mock.calls.filter(
      ([sceneOutline]) => sceneOutline.type === 'pbl',
    );

    expect(result.scenesCount).toBe(2);
    expect(result.scenes.map((scene) => scene.title)).toEqual(['Opening slide', 'Closing slide']);
    expect(pblCalls).toHaveLength(1);
  });

  it('does not retry a 401 PBL failure and completes surrounding slides', async () => {
    const outlines = [
      { ...outline, id: 'outline-slide-1', title: 'Opening slide', order: 0 },
      {
        ...outline,
        id: 'outline-pbl',
        type: 'pbl' as const,
        title: 'Practice project',
        order: 1,
        pblConfig: {
          projectTopic: 'Retries',
          projectDescription: 'Practice resilient generation',
          targetSkills: ['Retry handling'],
        },
      },
      { ...outline, id: 'outline-slide-2', title: 'Closing slide', order: 2 },
    ];
    mocks.generateSceneOutlinesFromRequirements.mockResolvedValue({
      success: true,
      data: { languageDirective: 'Use English.', outlines },
    });
    mocks.generateSceneContent.mockImplementation(async (sceneOutline) => {
      if (sceneOutline.type === 'pbl') {
        throw new PBLGenerationErrorMock('provider key rejected', { statusCode: 401 });
      }
      return slideContent;
    });

    const { result } = await generateWithProgress();
    const pblCalls = mocks.generateSceneContent.mock.calls.filter(
      ([sceneOutline]) => sceneOutline.type === 'pbl',
    );

    expect(result.scenesCount).toBe(2);
    expect(result.scenes.map((scene) => scene.title)).toEqual(['Opening slide', 'Closing slide']);
    expect(pblCalls).toHaveLength(1);
  });

  it('retries a 429 PBL failure before skipping it and completing surrounding slides', async () => {
    vi.useFakeTimers();
    try {
      const outlines = [
        { ...outline, id: 'outline-slide-1', title: 'Opening slide', order: 0 },
        {
          ...outline,
          id: 'outline-pbl',
          type: 'pbl' as const,
          title: 'Practice project',
          order: 1,
          pblConfig: {
            projectTopic: 'Retries',
            projectDescription: 'Practice resilient generation',
            targetSkills: ['Retry handling'],
          },
        },
        { ...outline, id: 'outline-slide-2', title: 'Closing slide', order: 2 },
      ];
      mocks.generateSceneOutlinesFromRequirements.mockResolvedValue({
        success: true,
        data: { languageDirective: 'Use English.', outlines },
      });
      mocks.generateSceneContent.mockImplementation(async (sceneOutline) => {
        if (sceneOutline.type === 'pbl') {
          throw new PBLGenerationErrorMock('provider rate limited', { statusCode: 429 });
        }
        return slideContent;
      });

      const generation = generateWithProgress();
      await vi.runAllTimersAsync();
      const { result } = await generation;
      const pblCalls = mocks.generateSceneContent.mock.calls.filter(
        ([sceneOutline]) => sceneOutline.type === 'pbl',
      );

      expect(result.scenesCount).toBe(2);
      expect(result.scenes.map((scene) => scene.title)).toEqual(['Opening slide', 'Closing slide']);
      expect(pblCalls).toHaveLength(6);
    } finally {
      vi.useRealTimers();
    }
  });
});
