import { describe, expect, it } from 'vitest';
import type {
  GeneratedInteractiveContent,
  GeneratedQuizContent,
  GeneratedSceneContent,
  GeneratedSlideContent,
  SceneOutline,
} from '@openmaic/generation';
import type { Action } from '@/lib/types/action';
import type { Scene, Stage } from '@/lib/types/stage';
import {
  assertMiraSampleClassroomStructure,
  ensureMiraSampleSceneActions,
  isMiraSampleStructuralRequirement,
  MIRA_SAMPLE_STRUCTURAL_POLICY_MARKER,
  resolveMiraSampleStructuralPlan,
} from '@/lib/server/mira-sample-structural-policy';

function generatedContent(outline: SceneOutline): GeneratedSceneContent {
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
    } as GeneratedSlideContent;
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
          answer: ['a'],
        },
      ],
    } as GeneratedQuizContent;
  }
  return {
    html: `<div><button id="control-${outline.order}">操作</button></div>`,
    widgetType: outline.widgetType,
    widgetConfig: { type: outline.widgetType },
  } as GeneratedInteractiveContent;
}

function toScene(outline: SceneOutline, content: GeneratedSceneContent, actions: Action[]): Scene {
  const core = {
    id: `scene-${outline.order}`,
    outlineId: outline.id,
    stageId: 'stage-sample',
    type: outline.type,
    title: outline.title,
    order: outline.order,
    actions,
    createdAt: 1,
    updatedAt: 1,
  };
  if (outline.type === 'slide' && 'elements' in content) {
    return {
      ...core,
      type: 'slide',
      content: {
        type: 'slide',
        canvas: {
          id: `canvas-${outline.order}`,
          viewportSize: 1000,
          viewportRatio: 0.5625,
          elements: content.elements,
        },
      },
    } as Scene;
  }
  if (outline.type === 'quiz' && 'questions' in content) {
    return {
      ...core,
      type: 'quiz',
      content: { type: 'quiz', questions: content.questions },
    } as Scene;
  }
  if (outline.type === 'interactive' && 'html' in content) {
    return {
      ...core,
      type: 'interactive',
      content: {
        type: 'interactive',
        url: '',
        html: content.html,
        widgetType: content.widgetType,
        widgetConfig: content.widgetConfig,
      },
    } as Scene;
  }
  throw new Error(`Unexpected outline type: ${outline.type}`);
}

function completeClassroom(): { stage: Stage; scenes: Scene[] } {
  const plan = resolveMiraSampleStructuralPlan(MIRA_SAMPLE_STRUCTURAL_POLICY_MARKER);
  if (!plan) throw new Error('sample plan missing');
  const stage: Stage = {
    id: 'stage-sample',
    name: plan.courseTitle,
    languageDirective: plan.languageDirective,
    createdAt: 1,
    updatedAt: 1,
    generatedAgentConfigs: plan.agents.map((agent, index) => ({
      id: agent.id,
      name: agent.name,
      role: agent.role,
      persona: agent.persona || '',
      avatar: agent.role === 'teacher' ? '/avatars/teacher-2.png' : `/avatar-${index}.png`,
      color: '#123456',
      priority: agent.role === 'teacher' ? 10 : 5,
    })),
  };
  const scenes = plan.outlines.map((outline) => {
    const content = generatedContent(outline);
    const actions = ensureMiraSampleSceneActions(outline, content, []);
    return toScene(outline, content, actions);
  });
  return { stage, scenes };
}

describe('Mira sample structural policy', () => {
  it('rejects a sample teacher whose visual identity does not match the fixed teacher contract', () => {
    const { stage, scenes } = completeClassroom();
    const teacher = stage.generatedAgentConfigs?.find((agent) => agent.role === 'teacher');
    if (!teacher) throw new Error('sample teacher missing');
    teacher.avatar = '/avatars/teacher.png';

    expect(() => assertMiraSampleClassroomStructure(stage, scenes)).toThrow(
      'mira_sample_structural_policy_failed:teacher_avatar',
    );
  });

  it('matches only an exact, case-sensitive full line', () => {
    expect(isMiraSampleStructuralRequirement(MIRA_SAMPLE_STRUCTURAL_POLICY_MARKER)).toBe(true);
    expect(
      isMiraSampleStructuralRequirement(`合同\n${MIRA_SAMPLE_STRUCTURAL_POLICY_MARKER}\n结束`),
    ).toBe(true);
    expect(
      isMiraSampleStructuralRequirement(`prefix-${MIRA_SAMPLE_STRUCTURAL_POLICY_MARKER}`),
    ).toBe(false);
    expect(isMiraSampleStructuralRequirement(`${MIRA_SAMPLE_STRUCTURAL_POLICY_MARKER} `)).toBe(
      false,
    );
    expect(
      isMiraSampleStructuralRequirement(MIRA_SAMPLE_STRUCTURAL_POLICY_MARKER.toLowerCase()),
    ).toBe(false);
  });

  it('returns an exact 10-scene, 10-minute grade-one number-sense blueprint', () => {
    const plan = resolveMiraSampleStructuralPlan(MIRA_SAMPLE_STRUCTURAL_POLICY_MARKER);
    expect(plan).not.toBeNull();
    expect(plan?.outlines).toHaveLength(10);
    expect(plan?.outlines.map((outline) => outline.order)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(plan?.outlines.filter((outline) => outline.type === 'slide')).toHaveLength(5);
    expect(plan?.outlines.filter((outline) => outline.type === 'quiz')).toHaveLength(2);
    expect(
      plan?.outlines
        .filter((outline) => outline.type === 'interactive')
        .map((outline) => outline.widgetType),
    ).toEqual(['simulation', 'game', 'visualization3d']);
    expect(plan?.outlines.reduce((sum, outline) => sum + (outline.estimatedDuration || 0), 0)).toBe(
      600,
    );

    const simulation = plan?.outlines.find((outline) => outline.widgetType === 'simulation');
    const game = plan?.outlines.find((outline) => outline.widgetType === 'game');
    const visualization = plan?.outlines.find(
      (outline) => outline.widgetType === 'visualization3d',
    );
    expect(simulation?.widgetOutline).toMatchObject({
      concept: expect.any(String),
      keyVariables: [expect.any(String)],
    });
    expect(game?.widgetOutline).toMatchObject({
      gameType: 'puzzle',
      challenge: expect.any(String),
      playerControls: expect.arrayContaining([expect.any(String)]),
    });
    expect(visualization?.widgetOutline).toMatchObject({
      visualizationType: 'geometry',
      objects: expect.arrayContaining([expect.any(String)]),
      interactions: expect.arrayContaining([expect.any(String)]),
    });
    expect(plan?.agents.filter((agent) => agent.role === 'teacher')).toHaveLength(1);
    expect(plan?.agents.filter((agent) => agent.role === 'student')).toHaveLength(4);
  });

  it('keeps meaningful speech and adds fallback only when narration is absent', () => {
    const plan = resolveMiraSampleStructuralPlan(MIRA_SAMPLE_STRUCTURAL_POLICY_MARKER)!;
    const outline = plan.outlines[2];
    const content = generatedContent(outline);
    const authored: Action = { id: 'authored', type: 'speech', text: '这是模型写的有效讲稿。' };
    const kept = ensureMiraSampleSceneActions(outline, content, [authored]);
    expect(kept.find((action) => action.id === 'authored')).toBe(authored);
    expect(kept.filter((action) => action.type === 'speech')).toHaveLength(1);

    const repaired = ensureMiraSampleSceneActions(outline, content, [
      { id: 'blank', type: 'speech', text: '   ' },
      { id: 'discussion', type: 'discussion', topic: '', agentId: 'invalid-agent' },
    ]);
    const speeches = repaired.filter((action) => action.type === 'speech');
    expect(speeches).toHaveLength(1);
    expect((speeches[0] as Extract<Action, { type: 'speech' }>).text).toContain('数量控件');
    expect(repaired.at(-1)).toMatchObject({
      type: 'discussion',
      agentId: 'mira-sample-peer-duoduo',
      topic: expect.any(String),
    });
  });

  it('binds a missing first-slide spotlight to a real generated element', () => {
    const plan = resolveMiraSampleStructuralPlan(MIRA_SAMPLE_STRUCTURAL_POLICY_MARKER)!;
    const outline = plan.outlines[0];
    const content = generatedContent(outline);
    const actions = ensureMiraSampleSceneActions(outline, content, []);
    expect(actions[0]).toMatchObject({
      type: 'spotlight',
      elementId: 'element-1',
    });
  });

  it('accepts the complete repaired classroom and rejects structural regressions', () => {
    const complete = completeClassroom();
    expect(() => assertMiraSampleClassroomStructure(complete.stage, complete.scenes)).not.toThrow();

    const missingScene = completeClassroom();
    missingScene.scenes.pop();
    expect(() =>
      assertMiraSampleClassroomStructure(missingScene.stage, missingScene.scenes),
    ).toThrow(/scene_count/);

    const missingSpeech = completeClassroom();
    missingSpeech.scenes[4].actions = (missingSpeech.scenes[4].actions || []).filter(
      (action) => action.type !== 'speech',
    );
    expect(() =>
      assertMiraSampleClassroomStructure(missingSpeech.stage, missingSpeech.scenes),
    ).toThrow(/speech_missing_5/);

    const wrongWidget = completeClassroom();
    const interactive = wrongWidget.scenes[2];
    if (interactive.type === 'interactive') interactive.content.widgetType = 'game';
    expect(() => assertMiraSampleClassroomStructure(wrongWidget.stage, wrongWidget.scenes)).toThrow(
      /widget_type_3/,
    );

    const duplicateDiscussionPeer = completeClassroom();
    const discussions = duplicateDiscussionPeer.scenes.flatMap((scene) =>
      (scene.actions || []).filter(
        (action): action is Extract<Action, { type: 'discussion' }> => action.type === 'discussion',
      ),
    );
    discussions[1].agentId = discussions[0].agentId;
    expect(() =>
      assertMiraSampleClassroomStructure(
        duplicateDiscussionPeer.stage,
        duplicateDiscussionPeer.scenes,
      ),
    ).toThrow(/distinct_discussion_peers/);

    const badRoster = completeClassroom();
    badRoster.stage.generatedAgentConfigs = badRoster.stage.generatedAgentConfigs?.slice(0, 4);
    expect(() => assertMiraSampleClassroomStructure(badRoster.stage, badRoster.scenes)).toThrow(
      /roster_count/,
    );
  });
});
