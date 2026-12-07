import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  resolveModel: vi.fn(),
  callLLM: vi.fn(),
  generateSceneContent: vi.fn(),
  generateSceneActions: vi.fn(),
  generateTTSForClassroom: vi.fn(),
  persistClassroom: vi.fn(),
  readFile: vi.fn(),
}));

vi.mock('@/lib/server/resolve-model', () => ({ resolveModel: mocks.resolveModel }));
vi.mock('@/lib/ai/llm', () => ({ callLLM: mocks.callLLM }));
vi.mock('@openmaic/generation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@openmaic/generation')>()),
  generateSceneContent: mocks.generateSceneContent,
  generateSceneActions: mocks.generateSceneActions,
}));
vi.mock('@/lib/server/classroom-media-generation', () => ({
  generateTTSForClassroom: mocks.generateTTSForClassroom,
}));
vi.mock('@/lib/server/classroom-storage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/server/classroom-storage')>()),
  persistClassroom: mocks.persistClassroom,
  CLASSROOMS_DIR: '/deterministic-test/classrooms',
}));
vi.mock('fs', () => ({ promises: { readFile: mocks.readFile } }));

describe('Mira sample deterministic classroom', () => {
  beforeEach(() => {
    for (const mock of Object.values(mocks)) mock.mockReset();
    process.env.MIRA_OPENMAIC_REQUIRE_QWEN_TTS = '1';
    process.env.MIRA_OPENMAIC_QWEN_TTS_MODEL = 'qwen3-tts-flash';
    process.env.MIRA_OPENMAIC_QWEN_TTS_VOICE = 'Serena';
    mocks.readFile.mockImplementation(async (filePath: string) => {
      const bytes = Buffer.alloc(64, 0);
      bytes.write('RIFF', 0, 'ascii');
      bytes.write('WAVE', 8, 'ascii');
      bytes.write(String(filePath).slice(-40), 12, 48, 'utf8');
      return bytes;
    });
    mocks.persistClassroom.mockImplementation(async ({ id, stage, scenes }) => ({
      id,
      stage,
      scenes,
      createdAt: '2026-08-18T00:00:00.000Z',
      url: `/classroom/${id}`,
    }));
    mocks.generateTTSForClassroom.mockImplementation(
      async (scenes, classroomId, baseUrl, options) => {
        expect(baseUrl).toBe('');
        expect(options?.expectedSpeechCount).toBe(10);
        let completed = 0;
        for (const scene of scenes) {
          for (const action of scene.actions || []) {
            if (action.type !== 'speech') continue;
            completed += 1;
            await options?.onSpeechAttempted?.(completed);
            Object.assign(action, {
              audioId: `tts_s${scene.order}_${action.id}`,
              audioUrl: `/api/classroom-media/${classroomId}/audio/tts-${scene.order}.wav`,
              audioMetadata: {
                schemaVersion: 'mira.openmaic.speech-audio.v1',
                providerId: 'qwen-tts',
                modelId: 'qwen3-tts-flash',
                voiceId: 'Serena',
                fallbackUsed: false,
              },
            });
            await options?.onSpeechGenerated?.(completed);
          }
        }
        return {
          providerId: 'qwen-tts',
          modelId: 'qwen3-tts-flash',
          voiceId: 'Serena',
          speechCount: completed,
        };
      },
    );
  });

  it('builds the complete production lesson with zero course-LLM calls and strict Qwen TTS', async () => {
    const {
      assertMiraSampleDeterministicInteractiveContract,
      generateMiraSampleDeterministicClassroom,
    } = await import('@/lib/server/mira-sample-deterministic-classroom');
    const { MIRA_SAMPLE_STRUCTURAL_POLICY_MARKER, resolveMiraSampleStructuralPlan } =
      await import('@/lib/server/mira-sample-structural-policy');
    const plan = resolveMiraSampleStructuralPlan(MIRA_SAMPLE_STRUCTURAL_POLICY_MARKER);
    if (!plan) throw new Error('deterministic plan missing');
    const ttsAttempts: number[] = [];
    const ttsProgress: number[] = [];
    const result = await generateMiraSampleDeterministicClassroom(plan, {
      baseUrl: '',
      onTtsAttempted: (attempted) => {
        ttsAttempts.push(attempted);
      },
      onTtsProgress: (completed) => {
        ttsProgress.push(completed);
      },
    });

    expect(mocks.resolveModel).not.toHaveBeenCalled();
    expect(mocks.callLLM).not.toHaveBeenCalled();
    expect(mocks.generateSceneContent).not.toHaveBeenCalled();
    expect(mocks.generateSceneActions).not.toHaveBeenCalled();
    expect(result.scenes).toHaveLength(10);
    expect(result.scenes.filter((scene) => scene.type === 'slide')).toHaveLength(5);
    expect(result.scenes.filter((scene) => scene.type === 'quiz')).toHaveLength(2);
    expect(
      result.scenes
        .filter((scene) => scene.type === 'slide')
        .every((scene) => scene.type === 'slide' && scene.content.canvas.elements.length >= 5),
    ).toBe(true);
    expect(
      result.scenes
        .filter((scene) => scene.type === 'quiz')
        .every((scene) => scene.type === 'quiz' && scene.content.questions.length === 3),
    ).toBe(true);
    const numberLine = result.scenes.find((scene) => scene.order === 4);
    expect(
      numberLine?.type === 'slide' &&
        numberLine.content.canvas.elements.some(
          (element) => element.type === 'text' && element.content.includes('13 ─ 14 ─ 15'),
        ),
    ).toBe(true);
    assertMiraSampleDeterministicInteractiveContract(result.scenes);

    const interactives = result.scenes.filter((scene) => scene.type === 'interactive');
    expect(interactives.map((scene) => scene.content.widgetType)).toEqual([
      'simulation',
      'game',
      'visualization3d',
    ]);
    const game = interactives.find((scene) => scene.content.widgetType === 'game');
    expect(game?.content.html).toContain("slot.addEventListener('click'");
    expect(game?.content.html).toContain('function placeCard(slot,card)');
    const visualization = interactives.find(
      (scene) => scene.content.widgetType === 'visualization3d',
    );
    expect(visualization?.content.html).toContain('gl.enable(gl.DEPTH_TEST)');
    expect(visualization?.content.html).toContain('function perspective(');
    expect(visualization?.content.html).toContain('gl.drawArrays(gl.TRIANGLES,0,36)');

    const speeches = result.scenes.flatMap((scene) =>
      (scene.actions || []).filter((action) => action.type === 'speech'),
    );
    expect(speeches).toHaveLength(10);
    expect(
      speeches.every(
        (speech) =>
          speech.type === 'speech' &&
          speech.audioUrl?.startsWith('/api/classroom-media/') &&
          !speech.audioUrl.includes('://'),
      ),
    ).toBe(true);
    expect(ttsAttempts).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(ttsProgress).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(result.deterministicReceipt.calls).toEqual({
      llm: 0,
      webSearch: 0,
      imageGeneration: 0,
      videoGeneration: 0,
      tts: 10,
    });
    expect(result.deterministicReceipt.tts).toEqual({
      providerId: 'qwen-tts',
      modelId: 'qwen3-tts-flash',
      voiceId: 'Serena',
      speechCount: 10,
      fallbackUsed: false,
    });
    expect(result.stage.generatedAgentConfigs?.map((agent) => agent.role)).toEqual([
      'teacher',
      'student',
      'student',
      'student',
      'student',
    ]);
    expect(
      result.stage.generatedAgentConfigs?.find((agent) => agent.id === 'mira-sample-teacher'),
    ).toMatchObject({
      id: 'mira-sample-teacher',
      name: '小数老师',
      role: 'teacher',
      avatar: '/avatars/teacher-2.png',
      voiceConfig: {
        providerId: 'qwen-tts',
        modelId: 'qwen3-tts-flash',
        voiceId: 'Serena',
      },
    });
    const peerIds = new Set(
      result.scenes.flatMap((scene) =>
        (scene.actions || [])
          .filter((action) => action.type === 'discussion')
          .map((action) => action.agentId),
      ),
    );
    expect(peerIds).toEqual(new Set(['mira-sample-peer-duoduo', 'mira-sample-peer-lele']));
  });

  it('exports a fully validated draft boundary without any LLM, TTS, or persistence call', async () => {
    const { buildMiraSampleDeterministicDraft } =
      await import('@/lib/server/mira-sample-deterministic-classroom');
    const { MIRA_SAMPLE_STRUCTURAL_POLICY_MARKER, resolveMiraSampleStructuralPlan } =
      await import('@/lib/server/mira-sample-structural-policy');
    const plan = resolveMiraSampleStructuralPlan(MIRA_SAMPLE_STRUCTURAL_POLICY_MARKER)!;
    const draft = buildMiraSampleDeterministicDraft(plan);

    expect(draft.scenes).toHaveLength(10);
    expect(draft.stage.generatedAgentConfigs).toHaveLength(5);
    expect(mocks.resolveModel).not.toHaveBeenCalled();
    expect(mocks.callLLM).not.toHaveBeenCalled();
    expect(mocks.generateSceneContent).not.toHaveBeenCalled();
    expect(mocks.generateSceneActions).not.toHaveBeenCalled();
    expect(mocks.generateTTSForClassroom).not.toHaveBeenCalled();
    expect(mocks.persistClassroom).not.toHaveBeenCalled();
  });

  it('rejects any absolute artifact base URL', async () => {
    const { generateMiraSampleDeterministicClassroom } =
      await import('@/lib/server/mira-sample-deterministic-classroom');
    const { MIRA_SAMPLE_STRUCTURAL_POLICY_MARKER, resolveMiraSampleStructuralPlan } =
      await import('@/lib/server/mira-sample-structural-policy');
    const plan = resolveMiraSampleStructuralPlan(MIRA_SAMPLE_STRUCTURAL_POLICY_MARKER)!;
    await expect(
      generateMiraSampleDeterministicClassroom(plan, { baseUrl: 'http://127.0.0.1:3100' }),
    ).rejects.toThrow(/requires_relative_urls/);
    expect(mocks.generateTTSForClassroom).not.toHaveBeenCalled();
  });
});
