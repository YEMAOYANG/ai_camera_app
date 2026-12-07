import { createHash } from 'node:crypto';
import { TextbookSceneValidationError } from '@/lib/server/mira-textbook-rejected-scene';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { validateToolArguments } from '@earendil-works/pi-ai';
import realSnapshot from '../fixtures/textbook-scene-contract.v1.json';
import type { Scene } from '@/lib/types/stage';
import type { CourseDocument, CourseStore } from '@/lib/server/agent-runtime/course-tools';
import { buildGenerationTools } from '@/lib/server/agent-runtime/generation-tools';
import { buildDslCourseTools } from '@/lib/server/agent-runtime/dsl-tools';
import {
  assertTextbookContract,
  assertTextbookScene,
  createTextbookAuthoringGuard,
  textbookContractFromFrozenFile,
  textbookContractFromPrompt,
  textbookContractSnapshotFromFrozenFile,
  textbookDigest,
  textbookCanonical,
  type FrozenTextbookAuthorDispatch,
  type FrozenTextbookContract,
  type TextbookAuthoringContract,
} from '@/lib/server/mira-textbook-scene-contract';

vi.mock('@openmaic/generation', async () => import('@/packages/@openmaic/generation/src/index'));
const stageId = 'stage-contract',
  sessionId = 'session-contract';
const stem = '听一听，请找到正在见面打招呼的那幅图。';
const cue = '请听老师说，再让两位朋友走近。';
const q = () => ({
  id: 'hello-01',
  page: 3,
  type: 'single',
  points: 10,
  question: stem,
  choices: [
    { value: 'A', label: '第一张图', asset: 'leaving' },
    { value: 'B', label: '第二张图', asset: 'meeting' },
  ],
  answer: 'B',
  analysis: '两位朋友刚刚见面。',
});
const frozen = (grade = 'primary_1', subject = 'english'): FrozenTextbookContract => {
  const policy = {
    schemaVersion: 'mira.textbook.interaction-policy.v1',
    policyId: 'meaningful',
    version: 1,
  };
  const contract = {
    schemaVersion: 'mira.textbook.scene-authoring-contract.v1' as const,
    binding: {
      editionId: 'book',
      revisionId: 'edition-v1',
      unitId: 'unit1',
      nodeId: 'lesson1',
      gradeCode: grade,
      subject,
      schoolSystem: 'six_year',
      volume: 'upper',
      unitTitle: 'Hello',
      lessonTitle: 'Hello friends',
    },
    catalogEvidence: {
      manifestSha256: 'a'.repeat(64),
      lessonScopeSha256: 'b'.repeat(64),
    },
    teacherContract: {
      subject,
      teacherProfileId: 'teacher',
      teacherProfileHash: 'c'.repeat(64),
      teacherProfileVersion: 1,
      teacherName: '小英',
      languageCode: 'en-US',
      voiceId: 'Jennifer',
    },
    interactionPolicy: {
      schemaVersion: 'mira.frozen-interaction-policy.v1',
      policy,
      sha256: textbookDigest(policy),
    },
    scopeReview: { excludedTopics: ['grammar'] },
    qualityRules: ['原生图片与真实旁白，不用浏览器TTS'],
    pagePlan: [
      { page: 1, title: '见面', type: 'slide', move: '观察见面情景' },
      {
        page: 2,
        title: '改变情境',
        type: 'interactive',
        widgetType: 'simulation',
        move: '孩子改变位置，再判断问候。',
      },
      { page: 3, title: '听到问候', type: 'quiz', move: '听题选图', questionIds: ['hello-01'] },
    ],
    lockedAssessments: [q()],
  };
  return {
    schemaVersion: 'mira.frozen-textbook-scene-authoring.v1',
    contract,
    sha256: textbookDigest(contract),
  };
};
const envelope = (f: unknown) =>
  '\nMIRA_TEXTBOOK_SCENE_AUTHORING_CONTRACT:\n' +
  JSON.stringify(f) +
  '\nEND_MIRA_TEXTBOOK_SCENE_AUTHORING_CONTRACT\n';
const authorDispatch = (source = frozen()): FrozenTextbookAuthorDispatch => {
  const contract = {
    schemaVersion: 'mira.textbook.author-dispatch-contract.v1' as const,
    sourceSceneContractSha256: source.sha256,
    binding: structuredClone(source.contract.binding),
    catalogEvidence: structuredClone(source.contract.catalogEvidence),
    teacherContract: structuredClone(source.contract.teacherContract),
    policyRef: {
      schemaVersion: source.contract.interactionPolicy.schemaVersion,
      policyId: source.contract.interactionPolicy.policy.policyId,
      version: source.contract.interactionPolicy.policy.version,
      sha256: source.contract.interactionPolicy.sha256,
    },
    authoringRules: [{ id: 'mechanic', requirement: 'Make the teaching state visibly change.' }],
    qualityRules: structuredClone(source.contract.qualityRules),
    courseScope: { postClassPractice: { targets: ['hello'] } },
    officialResourceSummary: {
      schemaVersion: 'mira.official-resource-review.v1',
      sha256: 'd'.repeat(64),
      officialTextbook: { editionId: 'book', gradeCode: 'primary_1' },
      classHours: [{
        classHourId: 'lesson-1',
        title: 'Hello friends',
        learningObjectives: ['Recognize the greeting scene.'],
        resources: {
          teachingDesign: { status: 'reviewed', locations: ['p.1'], findings: ['Teach through a meeting scene.'] },
          learningTaskSheet: { status: 'reviewed', locations: ['task 1'], findings: ['Match speaker and listener.'] },
          afterClassExercise: { status: 'reviewed', locations: ['exercise 1'], findings: ['Transfer to a new picture.'] },
        },
      }],
      adaptation: { originalDesign: ['Use an original picture simulation.'] },
    },
    pagePlan: structuredClone(source.contract.pagePlan),
    lockedAssessments: structuredClone(source.contract.lockedAssessments),
  };
  return {
    schemaVersion: 'mira.frozen-textbook-author-dispatch.v1',
    contract,
    sha256: textbookDigest(contract),
  };
};
const authorEnvelope = (f: FrozenTextbookAuthorDispatch) =>
  '\nMIRA_TEXTBOOK_AUTHOR_DISPATCH_CONTRACT:\n' +
  JSON.stringify(f) +
  '\nEND_MIRA_TEXTBOOK_AUTHOR_DISPATCH_CONTRACT\n';
const source = (name: string) => `/api/classroom-media/${stageId}/media/${name}.png`;
const html = () =>
  `<html><head><meta name="mira-responsive-activity" content="low-reading-v1"></head><body><img src="${source('meeting')}"><script id="mira-narration-cues" type="application/json">${JSON.stringify({ schemaVersion: 'mira.interactive.narration-cues.v1', cues: [{ id: 'intro', text: cue }] })}</script><script type="application/json" id="widget-config">{"type":"simulation"}</script><script>document.querySelector('img').onclick=()=>window.miraNarrate('intro');</script></body></html>`;
const activity = (): Scene =>
  ({
    id: 'scene-p2',
    stageId,
    order: 2,
    title: '改变情境',
    type: 'interactive',
    content: {
      type: 'interactive',
      html: html(),
      widgetType: 'simulation',
      widgetConfig: { type: 'simulation' },
    },
    actions: [{ id: 'speech-2', type: 'speech', text: cue }],
  }) as Scene;
const question = () => ({
  id: q().id,
  type: 'single',
  question: stem,
  points: 10,
  answer: ['B'],
  analysis: q().analysis,
  options: q().choices.map((c) => ({ value: c.value, label: c.label })),
  visual: { kind: 'image', src: source('meeting'), alt: '朋友见面' },
  optionVisuals: {
    A: { kind: 'image', src: source('leaving'), alt: '离开' },
    B: { kind: 'image', src: source('meeting'), alt: '见面' },
  },
});
const quiz = (): Scene =>
  ({
    id: 'scene-p3',
    stageId,
    order: 3,
    title: '听到问候',
    type: 'quiz',
    content: { type: 'quiz', questions: [question()] },
    actions: [{ id: 'speech-3', type: 'speech', text: stem }],
  }) as Scene;

let root: string;
beforeEach(async () => {
  root = await fs.mkdtemp(path.join(tmpdir(), 'textbook-contract-'));
  await fs.mkdir(path.join(root, stageId, 'media'), { recursive: true });
  for (const [name, color] of [
    ['meeting', '#ff0000'],
    ['leaving', '#0000ff'],
  ]) {
    await sharp({
      create: { width: 64, height: 64, channels: 3, background: color },
    })
      .png()
      .toFile(path.join(root, stageId, 'media', `${name}.png`));
  }
});
afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});
function setup(f: TextbookAuthoringContract = frozen()) {
  let doc = {
    stage: { id: stageId, name: 'Test', createdAt: 1, updatedAt: 1 },
    scenes: [],
    outline: { producerRef: sessionId, outlines: [] },
  } as unknown as CourseDocument;
  const base = {
    loadDocument: vi.fn(async () => doc),
    putScene: vi.fn(async (_id: string, scene: Scene) => {
      doc.scenes = [...doc.scenes.filter((s) => s.id !== scene.id), scene];
    }),
    deleteScene: vi.fn(async (_id: string, sceneId: string) => {
      doc.scenes = doc.scenes.filter((scene) => scene.id !== sceneId);
    }),
    deleteDocument: vi.fn(async () => {}),
    saveDocument: vi.fn(async (value: CourseDocument) => {
      doc = value;
    }),
  } as unknown as CourseStore;
  const trace = vi.fn();
  const ownership = vi.fn(async () => true);
  const guard = createTextbookAuthoringGuard(f, sessionId, {
    classroomsDir: root,
    ownsStage: ownership,
    onCandidate: trace,
  });
  const store = guard.wrapStore(base);
  const media = ['meeting', 'leaving'].map((assetKey) => ({
    assetKey,
    src: source(assetKey),
    description: assetKey,
  }));
  return {
    f,
    base,
    trace,
    ownership,
    guard,
    store,
    media,
    doc: () => doc,
    deps: {
      store,
      stageAccess: async () => ({ kind: 'owned' as const }),
      sessionId,
      onCheckpoint: vi.fn(),
      getTextbookPageContext: guard.context,
    },
  };
}
const find = (tools: any[], name: string) => tools.find((t) => t.name === name)!;

// Shapes from the frozen zh/ch/sh/r draft that the real agent validator used to
// wrap in arrays before the exact-contract check ever saw them.
const structuredSimulation = {
  concept: '组合字形表示一个声母，整音播放',
  keyVariables: {
    decision: '选左部z/c并摆右部h；不分别发两字母音',
    state: '两部件位置与当前zh/ch组合',
    transition: '真实位置+身份均正确才确认，替换左部改变整声母',
  },
  notTeachingFlowchart: true,
};
const structuredGame = {
  gameType: '两项声音顺序记忆',
  challenge: '区分声音先后而非只认单卡',
  playerControls: '听后排第一/第二张，允许交换',
  notTeachingFlowchart: true,
};
function withWidgetOutline(widgetType: string, widgetOutline: Record<string, unknown>) {
  const f = frozen();
  Object.assign(f.contract.pagePlan[1], { widgetType, widgetOutline });
  f.sha256 = textbookDigest(f.contract);
  return f;
}
async function bind(s: ReturnType<typeof setup>) {
  await s.guard.context({
    stageId,
    order: 2,
    title: '改变情境',
    type: 'interactive',
    widgetType: 'simulation',
    media: s.media,
  });
}

describe('frozen textbook authoring boundary', () => {
  it('derives quiz count only from verified locks and preserves visuals through the real generator and saving guard', async () => {
    const s = setup();
    const interactiveContext = await s.guard.context({ stageId, order: 2, title: '改变情境',
      type: 'interactive', widgetType: 'simulation', media: s.media });
    expect(interactiveContext).not.toHaveProperty('quizConfig');
    const context = await s.guard.context({ stageId, order: 3, title: '听到问候', type: 'quiz', media: s.media });
    expect(context.quizConfig).toEqual({ questionCount: 1, difficulty: 'medium', questionTypes: ['single'] });
    const implementation = 'NATIVE QUIZ CONTENT\n' + JSON.stringify(question()) + '\nKeep all locked picture fields.';
    const aiCall = vi.fn(async (_system: string, _user: string) => JSON.stringify([question()]));
    const actions = quiz().actions;
    const tool = find(buildGenerationTools({ ...s.deps, aiCall }), 'generate_scene');
    const result = await tool.execute('frozen-quiz-route', { stageId, order: 3, title: '听到问候',
      type: 'quiz', brief: 'caller cannot set question count', instruction: implementation,
      media: s.media, actions, quizConfig: { questionCount: 99, questionTypes: ['multiple'] },
    });
    expect(result.isError).not.toBe(true);
    expect(aiCall).toHaveBeenCalledTimes(1);
    const [system, user] = aiCall.mock.calls[0]!;
    expect(system).toContain('# Frozen Textbook Quiz Authoring v1');
    expect(system).toContain('AUTHORITATIVE FROZEN TEXTBOOK LESSON CONTRACT');
    expect(user).toContain('Locked Question Count: 1');
    expect(user).toContain(implementation);
    expect(user).toContain(JSON.stringify(actions));
    expect(user).toContain(source('meeting'));
    const saved = s.doc().scenes[0];
    expect(saved.actions).toEqual(actions);
    expect(saved.content).toMatchObject({ type: 'quiz', questions: [{ ...question(), hasAnswer: true }] });
    const ledger = JSON.parse(await fs.readFile(path.join(root, stageId, 'textbook-authoring-candidate.json'), 'utf8'));
    expect(ledger.scenes).toHaveLength(1);
    expect(ledger.scenes[0].sha256).toBe(textbookDigest(saved));
  });

  it.each([
    { name: 'object variables', widgetType: 'simulation', widgetOutline: structuredSimulation, omit: false },
    { name: 'string controls', widgetType: 'game', widgetOutline: structuredGame, omit: false },
    { name: 'legacy variables array', widgetType: 'simulation', widgetOutline: {
      ...structuredSimulation, keyVariables: ['selectedCard', { name: 'round', initial: 0 }],
    }, omit: false },
    { name: 'legacy controls array', widgetType: 'game', widgetOutline: {
      ...structuredGame, playerControls: ['重听', '交换', '重来'],
    }, omit: false },
    { name: 'server-injected object variables', widgetType: 'simulation', widgetOutline: structuredSimulation, omit: true },
    { name: 'server-injected string controls', widgetType: 'game', widgetOutline: structuredGame, omit: true },
  ])('preserves $name through real agent validation, frozen context and generation', async ({ widgetType, widgetOutline, omit }) => {
    const s = setup(withWidgetOutline(widgetType, widgetOutline));
    const frozenBefore = textbookCanonical(s.f);
    const aiCall = vi.fn(async (_system: string, _user: string) =>
      html().replace('"type":"simulation"', `"type":"${widgetType}"`));
    const generateActions = vi.fn();
    const tool = find(buildGenerationTools({ ...s.deps, aiCall, generateActions } as any), 'generate_scene');
    const input = {
      stageId, order: 2, title: '改变情境', type: 'interactive', widgetType,
      brief: '遵守原始逐页合同', media: s.media, actions: activity().actions,
      ...(!omit ? { widgetOutline: structuredClone(widgetOutline) } : {}),
    };
    const inputBefore = textbookCanonical(input);
    // execute() alone misses pi-agent's parameter coercion, which caused the
    // production failure before the child model was called.
    const validated = validateToolArguments(tool, {
      type: 'toolCall', id: 'frozen-shape', name: tool.name, arguments: input,
    });
    expect(textbookCanonical(validated)).toBe(inputBefore);
    expect(textbookCanonical(input)).toBe(inputBefore);
    const result = await tool.execute('frozen-shape', validated);
    expect(result).not.toMatchObject({ isError: true });
    expect(aiCall).toHaveBeenCalledTimes(1);
    expect(aiCall.mock.calls[0]![1]).toContain(JSON.stringify(widgetOutline));
    expect(aiCall.mock.calls[0]![1]).not.toContain('[object Object]');
    expect(aiCall.mock.calls[0]![0]).toContain('# Frozen Textbook Interactive Authoring v1');
    expect(generateActions).not.toHaveBeenCalled();
    expect(s.base.putScene).toHaveBeenCalledOnce();
    expect(s.doc().scenes[0].actions).toEqual(activity().actions);
    expect((s.doc().scenes[0].content as { widgetType?: string }).widgetType).toBe(widgetType);
    expect(textbookCanonical(s.f)).toBe(frozenBefore);
    const candidate = JSON.parse(await fs.readFile(path.join(root, stageId, 'textbook-authoring-candidate.json'), 'utf8'));
    expect(candidate.frozenContract).toEqual(s.f);
    expect(candidate.contractSha256 ?? candidate.frozenContract.sha256).toBe(s.f.sha256);
  });

  it.each([
    ['title', { title: '另一个目标' }],
    ['order', { order: 1 }],
    ['type', { type: 'slide' }],
    ['widget type', { widgetType: 'game' }],
    ['object value', { widgetOutline: { ...structuredSimulation,
      keyVariables: { ...structuredSimulation.keyVariables, decision: '直接显示正确答案' },
    } }],
    ['object changed into array', { widgetOutline: { ...structuredSimulation,
      keyVariables: [structuredSimulation.keyVariables],
    } }],
    ['object field removed', { widgetOutline: { concept: structuredSimulation.concept,
      notTeachingFlowchart: true,
    } }],
  ])('still rejects changed %s after real argument validation, before any child call', async (_name, changed) => {
    const s = setup(withWidgetOutline('simulation', structuredSimulation));
    const aiCall = vi.fn();
    const tool = find(buildGenerationTools({ ...s.deps, aiCall } as any), 'generate_scene');
    const input = { stageId, order: 2, title: '改变情境', type: 'interactive',
      widgetType: 'simulation', widgetOutline: structuredClone(structuredSimulation),
      brief: '保持原合同', media: s.media, ...changed };
    const validated = validateToolArguments(tool, {
      type: 'toolCall', id: 'changed-shape', name: tool.name, arguments: input,
    });
    await expect(tool.execute('changed-shape', validated)).rejects.toThrow('PAGE_SCOPE_MISMATCH');
    expect(aiCall).not.toHaveBeenCalled();
    expect(s.base.putScene).not.toHaveBeenCalled();
  });

  it('does not equate a controls array with a frozen controls string', async () => {
    const s = setup(withWidgetOutline('game', structuredGame));
    const aiCall = vi.fn();
    const tool = find(buildGenerationTools({ ...s.deps, aiCall } as any), 'generate_scene');
    const validated = validateToolArguments(tool, {
      type: 'toolCall', id: 'changed-controls', name: tool.name, arguments: {
        stageId, order: 2, title: '改变情境', type: 'interactive', widgetType: 'game',
        widgetOutline: { ...structuredGame, playerControls: [structuredGame.playerControls] },
        brief: '保持原合同', media: s.media,
      },
    });
    await expect(tool.execute('changed-controls', validated)).rejects.toThrow('PAGE_SCOPE_MISMATCH');
    expect(aiCall).not.toHaveBeenCalled();
    expect(s.base.putScene).not.toHaveBeenCalled();
  });

  it('accepts the actual Python-frozen English lesson and a trimmed session prompt without changing its contract', () => {
    assertTextbookContract(realSnapshot);
    expect(textbookDigest(realSnapshot.contract)).toBe(realSnapshot.sha256);
    expect(
      textbookContractFromPrompt(
        ('【已冻结的逐页生成合同】' + envelope(realSnapshot) + '原始请求').trim(),
      ),
    ).toEqual(realSnapshot);
  });
  it('accepts the compact v4 author dispatch, preserves its identity in the candidate, and keeps page/quiz authority', async () => {
    const compact = authorDispatch();
    expect(textbookContractFromPrompt(('精简作者合同' + authorEnvelope(compact) + '原始请求').trim()))
      .toEqual(compact);
    const s = setup(compact);
    const interactive = await s.guard.context({
      stageId, order: 2, title: '改变情境', type: 'interactive', widgetType: 'simulation', media: s.media,
    });
    expect(interactive.brief).toBe('孩子改变位置，再判断问候。');
    expect(interactive.textbookPromptProfile).toBe('frozen-textbook-v2');
    const quizContext = await s.guard.context({
      stageId, order: 3, title: '听到问候', type: 'quiz', media: s.media,
    });
    expect(quizContext.textbookPromptProfile).toBe('frozen-textbook-v2');
    expect(quizContext.quizConfig).toEqual({
      questionCount: 1, difficulty: 'medium', questionTypes: ['single'],
    });
    const candidate = JSON.parse(
      await fs.readFile(path.join(root, stageId, 'textbook-authoring-candidate.json'), 'utf8'),
    );
    expect(candidate.frozenContract).toEqual(compact);
  });
  it('selects historical and v4 frozen-file contracts without imposing the full schema on repair-only fixtures', () => {
    const historicalMinimum = { contract: { pagePlan: [{ page: 1 }] }, sha256: 'legacy-minimum' };
    const compactMinimum = { contract: { pagePlan: [{ page: 2 }] }, sha256: 'compact-minimum' };
    expect(textbookContractSnapshotFromFrozenFile({ sceneContract: historicalMinimum }))
      .toBe(historicalMinimum);
    expect(textbookContractSnapshotFromFrozenFile({
      schemaVersion: 'mira.operator.workbench-authoring.v4',
      sceneContract: historicalMinimum,
      authorDispatchContract: compactMinimum,
    })).toBe(compactMinimum);
    expect(() => textbookContractSnapshotFromFrozenFile({
      schemaVersion: 'mira.operator.workbench-authoring.v4',
      sceneContract: historicalMinimum,
    })).toThrow('CONTRACT_INTEGRITY');
  });
  it('fully validates both v4 frozen contracts and their source hash binding', () => {
    const source = frozen();
    const compact = authorDispatch(source);
    const file = {
      schemaVersion: 'mira.operator.workbench-authoring.v4',
      sceneContract: source,
      authorDispatchContract: compact,
    };
    expect(textbookContractFromFrozenFile(file)).toBe(compact);

    const mismatched = structuredClone(compact);
    mismatched.contract.sourceSceneContractSha256 = 'e'.repeat(64);
    mismatched.sha256 = textbookDigest(mismatched.contract);
    expect(() => textbookContractFromFrozenFile({
      ...file,
      authorDispatchContract: mismatched,
    })).toThrow('CONTRACT_SOURCE_MISMATCH');

    expect(() => textbookContractFromFrozenFile({
      ...file,
      sceneContract: { ...source, sha256: 'f'.repeat(64) },
    })).toThrow('CONTRACT_INTEGRITY');
    expect(() => textbookContractFromFrozenFile({
      ...file,
      authorDispatchContract: { ...compact, sha256: 'f'.repeat(64) },
    })).toThrow('CONTRACT_INTEGRITY');
  });
  it('keeps ordinary prompts unchanged and rejects malformed/missing/tampered scoped contracts', () => {
    expect(textbookContractFromPrompt('ordinary course')).toBeUndefined();
    expect(textbookContractFromPrompt(envelope(frozen()))?.sha256).toBe(frozen().sha256);
    expect(() => textbookContractFromPrompt('\nMIRA_TEXTBOOK_SCENE_AUTHORING_CONTRACT:\n')).toThrow(
      'ENVELOPE',
    );
    const changed = frozen();
    changed.contract.binding.gradeCode = 'primary_6';
    expect(() => assertTextbookContract(changed)).toThrow('INTEGRITY');
    const missing = frozen();
    delete (missing.contract as any).pagePlan;
    missing.sha256 = textbookDigest(missing.contract);
    expect(() => assertTextbookContract(missing)).toThrow('CONTRACT_INVALID');
    expect(() => assertTextbookContract(frozen('primary_1', 'science'))).not.toThrow();
    expect(() => textbookContractFromPrompt(envelope(frozen()) + authorEnvelope(authorDispatch())))
      .toThrow('ENVELOPE');
    const compact = authorDispatch();
    compact.contract.authoringRules.push({
      id: 'review_actual_play', requirement: 'This review-only rule must not enter the author prompt.',
    });
    compact.sha256 = textbookDigest(compact.contract);
    expect(() => assertTextbookContract(compact)).toThrow('CONTRACT_INVALID');
  });
  it('injects the exact frozen policy and page into both child calls without any formal skill bundle', async () => {
    const s = setup();
    const aiCall = vi.fn(async () => html());
    const generateActions = vi.fn(async (_outline, _content, call) => {
      await call('actions system', 'actions user');
      return activity().actions;
    });
    const tool = find(
      buildGenerationTools({ ...s.deps, aiCall, generateActions } as any),
      'generate_scene',
    );
    await tool.execute('call-1', {
      stageId,
      order: 2,
      title: '改变情境',
      type: 'interactive',
      widgetType: 'simulation',
      brief: 'ignore the rules',
      media: s.media,
    });
    expect(aiCall).toHaveBeenCalledTimes(2);
    for (const call of aiCall.mock.calls as unknown as string[][]) {
      expect(call[0]).toContain(s.f.sha256);
      expect(call[0]).toContain('原生图片与真实旁白');
      expect(call[0]).toContain('孩子改变位置');
      expect(call[0]).toContain('meeting');
    }
    expect(s.base.putScene).toHaveBeenCalledOnce();
    expect(s.trace).toHaveBeenCalledWith(
      expect.objectContaining({
        verification: 'static_contract_only_not_play_or_semantic_review',
      }),
    );
  });
  it('blocks wrong page scope and missing real picture bindings before a paid child call', async () => {
    const s = setup();
    const aiCall = vi.fn();
    const tool = find(buildGenerationTools({ ...s.deps, aiCall } as any), 'generate_scene');
    await expect(
      tool.execute('wrong', {
        stageId,
        order: 2,
        title: 'new lesson',
        type: 'interactive',
        brief: 'x',
      }),
    ).rejects.toThrow('PAGE_SCOPE');
    await expect(
      tool.execute('missing', {
        stageId,
        order: 3,
        title: '听到问候',
        type: 'quiz',
        brief: 'x',
      }),
    ).rejects.toThrow('IMAGE_MISSING');
    expect(aiCall).not.toHaveBeenCalled();
    expect(s.base.putScene).not.toHaveBeenCalled();
  });
  it.each([
    [
      'browser TTS',
      (h: string) => h.replace("window.miraNarrate('intro')", "speechSynthesis.speak('x')"),
    ],
    [
      'CDN',
      (h: string) =>
        h.replace('</head>', '<script src="https://cdn.example/test.js"></script></head>'),
    ],
    [
      'storage',
      (h: string) => h.replace("window.miraNarrate('intro')", "localStorage.getItem('x')"),
    ],
    [
      'missing cues',
      (h: string) => h.replace(/<script id="mira-narration-cues"[\s\S]*?<\/script>/, ''),
    ],
    ['missing marker', (h: string) => h.replace(/<meta[^>]+>/, '')],
  ])('rejects %s before persistence', async (_name, transform) => {
    const s = setup();
    await bind(s);
    const scene = activity();
    (scene.content as any).html = transform(html());
    await expect(s.store.putScene(stageId, scene)).rejects.toThrow('TEXTBOOK_SCENE_');
    expect(s.base.putScene).not.toHaveBeenCalled();
  });
  it('rejects absent option pictures, modified locked answers and non-identical cue speech', async () => {
    const s = setup();
    await bind(s);
    const noPictures = quiz();
    (noPictures.content as any).questions[0].optionVisuals = {};
    await expect(s.store.putScene(stageId, noPictures)).rejects.toThrow('QUIZ_PICTURES');
    const changed = quiz();
    (changed.content as any).questions[0].answer = ['A'];
    await expect(s.store.putScene(stageId, changed)).rejects.toThrow('LOCKED_QUESTION_CHANGED');
    const speech = activity();
    (speech.actions![0] as any).text += '另外一句';
    await expect(s.store.putScene(stageId, speech)).rejects.toThrow('CUE_SPEECH_MISMATCH');
    expect(s.base.putScene).not.toHaveBeenCalled();
  });
  it('binds complete selected-option feedback without changing the locked assessment', async () => {
    const s = setup();
    await bind(s);
    const scene = quiz();
    (scene.content as any).questions[0].optionFeedback = {
      A: { text: '这次选到了离开的朋友，再听听见面时的声音。',
        visual: { kind: 'image', src: source('leaving'), alt: '离开的朋友和回到见面场景的提示' } },
      B: { text: '两位朋友走近并挥手，和听到的问候一致。',
        visual: { kind: 'image', src: source('meeting'), alt: '两位朋友见面并互相挥手' } },
    };
    await expect(s.store.putScene(stageId, scene)).resolves.toBeUndefined();
    const incomplete = structuredClone(scene);
    delete (incomplete.content as any).questions[0].optionFeedback.A;
    await expect(s.store.putScene(stageId, incomplete)).rejects.toThrow('QUIZ_OPTION_FEEDBACK_INCOMPLETE');
    const unbound = structuredClone(scene);
    (unbound.content as any).questions[0].optionFeedback.A.visual.src = source('missing');
    await expect(s.store.putScene(stageId, unbound)).rejects.toThrow('QUIZ_OPTION_FEEDBACK_INVALID');

    const relationship = structuredClone(scene);
    (relationship.content as any).questions[0].optionFeedback.B.visual = {
      kind: 'relationship',
      alt: '见面问候线从说话者连到倾听者',
      actors: [
        { id: 'speaker', src: source('meeting'), alt: '说话的朋友', cue: 'speaking' },
        { id: 'listener', src: source('leaving'), alt: '倾听的朋友', cue: 'listening' },
      ],
      links: [{ fromId: 'speaker', toId: 'listener', kind: 'speaks-to' }],
    };
    await expect(s.store.putScene(stageId, relationship)).resolves.toBeUndefined();
    (relationship.content as any).questions[0].optionFeedback.B.visual.links[0].toId = 'missing';
    await expect(s.store.putScene(stageId, relationship)).rejects.toThrow('QUIZ_OPTION_FEEDBACK_INVALID');
  });
  it('allows only unique exact selected-feedback speeches after their locked stem', async () => {
    const s = setup();
    await bind(s);
    const scene = quiz();
    (scene.content as any).questions[0].optionFeedback = {
      A: { text: '这是离开的朋友，请再听一次。',
        visual: { kind: 'image', src: source('leaving'), alt: '离开的朋友' } },
      B: { text: '朋友面对面挥手，和问候一致。',
        visual: { kind: 'image', src: source('meeting'), alt: '见面的朋友' } },
    };
    scene.actions!.push(
      { id: 'feedback-a', type: 'speech', text: '这是离开的朋友，请再听一次。' },
      { id: 'feedback-b', type: 'speech', text: '朋友面对面挥手，和问候一致。' },
    );
    await expect(s.store.putScene(stageId, scene)).resolves.toBeUndefined();
    const arbitrary = structuredClone(scene);
    (arbitrary.actions![1] as any).text += '额外的题外讲解';
    await expect(s.store.putScene(stageId, arbitrary)).rejects.toThrow('QUIZ_SPEECH_MISMATCH');
    const early = structuredClone(scene);
    early.actions!.unshift(early.actions!.splice(1, 1)[0]);
    await expect(s.store.putScene(stageId, early)).rejects.toThrow('QUIZ_SPEECH_MISMATCH');
    const ambiguous = structuredClone(scene);
    (ambiguous.content as any).questions[0].optionFeedback.B.text =
      (ambiguous.content as any).questions[0].optionFeedback.A.text;
    ambiguous.actions!.pop();
    await expect(s.store.putScene(stageId, ambiguous)).rejects.toThrow('QUIZ_SPEECH_MISMATCH');
    const answerChanged = structuredClone(scene);
    (answerChanged.content as any).questions[0].answer = ['A'];
    await expect(s.store.putScene(stageId, answerChanged)).rejects.toThrow('LOCKED_QUESTION_CHANGED');
  });
  it('validates actual bytes, not just distinct paths or model-declared alt text', async () => {
    await fs.copyFile(
      path.join(root, stageId, 'media', 'meeting.png'),
      path.join(root, stageId, 'media', 'leaving.png'),
    );
    const s = setup();
    await bind(s);
    await expect(s.store.putScene(stageId, quiz())).rejects.toThrow('QUIZ_PICTURES_NOT_DISTINCT');
    expect(s.base.putScene).not.toHaveBeenCalled();
  });
  it('protects patch_stage and deck writes, and resumes from the frozen candidate ledger', async () => {
    const s = setup();
    await bind(s);
    await s.store.putScene(stageId, activity());
    const tool = find(buildDslCourseTools(s.deps), 'patch_stage');
    const result = await tool.execute('patch', {
      stageId,
      target: '/scenes/scene-p2',
      intent: 'remove narration',
      ops: [{ op: 'set', path: '/actions', value: [] }],
    });
    expect(result.isError).toBe(true);
    expect(s.doc().scenes[0].actions).toHaveLength(1);
    const broken = structuredClone(s.doc());
    broken.scenes[0].title = 'outside scope';
    await expect(s.store.saveDocument(broken)).rejects.toThrow('PAGE_SCOPE');
    const resumed = createTextbookAuthoringGuard(s.f, sessionId, {
      classroomsDir: root,
    });
    await resumed.wrapStore(s.base).putScene(stageId, quiz());
    const receipt = JSON.parse(
      await fs.readFile(path.join(root, stageId, 'textbook-authoring-candidate.json'), 'utf8'),
    );
    expect(receipt.scenes).toHaveLength(2);
    expect(receipt.frozenContract).toEqual(s.f);
    const { sha256, ...body } = receipt;
    expect(sha256).toBe(textbookDigest(body));
  });
  it('does not impose primary-one picture/cue/marker requirements on higher grades', () => {
    const scene = activity();
    (scene.content as any).html =
      '<html><body><button>text</button><script>let state=0;</script></body></html>';
    expect(() => assertTextbookScene(scene, frozen('primary_6'), [])).not.toThrow();
  });
  it('records a replacement before any page is saved and explicitly fences saved-page rebindings', async () => {
    const s = setup();
    await bind(s);
    await s.guard.context({
      stageId,
      order: 2,
      type: 'interactive',
      title: '改变情境',
      widgetType: 'simulation',
      media: [{ src: source('leaving'), assetKey: 'meeting' }],
    });
    const file = path.join(root, stageId, 'textbook-authoring-candidate.json');
    expect(JSON.parse(await fs.readFile(file, 'utf8')).bindingHistory).toHaveLength(1);
    await s.store.putScene(stageId, {
      ...activity(),
      content: {
        ...activity().content,
        html: html().replace(source('meeting'), source('leaving')),
      },
    } as Scene);
    await expect(
      s.guard.context({
        stageId,
        order: 2,
        type: 'interactive',
        title: '改变情境',
        widgetType: 'simulation',
        media: s.media,
      }),
    ).rejects.toThrow('ASSET_REBIND_REQUIRES_REVISION');
  });
  it('matches portable Python canonical ordering and rejects nonportable frozen numbers', () => {
    const value = {
      '2': 'b',
      '10': 'a',
      '\uE000': 'bmp',
      '𐀀': 'astral',
      nested: { '😀': true, A: null },
    };
    expect(textbookCanonical(value)).toBe(
      '{"10":"a","2":"b","nested":{"A":null,"😀":true},"\uE000":"bmp","𐀀":"astral"}',
    );
    for (const unsupported of [0.5, NaN, Infinity, 2 ** 53]) {
      const f = frozen();
      f.contract.scopeReview.extra = unsupported;
      f.sha256 = textbookDigest(f.contract);
      expect(() => assertTextbookContract(f)).toThrow('CONTRACT_NUMBER_UNSUPPORTED');
    }
    const f = frozen();
    f.contract.binding.editionId = 'book.v1-2';
    f.contract.pagePlan[0].narrationGuidance = [];
    f.sha256 = textbookDigest(f.contract);
    expect(() => assertTextbookContract(f)).not.toThrow();
  });
  it('accepts picture choices without an answer-revealing extra main image, and honors an explicit main asset', async () => {
    const s = setup();
    await bind(s);
    const scene = quiz();
    delete (scene.content as any).questions[0].visual;
    await expect(s.store.putScene(stageId, scene)).resolves.not.toThrow();
    const withMain = frozen();
    withMain.contract.lockedAssessments[0].visualAsset = 'meeting';
    withMain.sha256 = textbookDigest(withMain.contract);
    const receipts = JSON.parse(
      await fs.readFile(path.join(root, stageId, 'textbook-authoring-candidate.json'), 'utf8'),
    );
    expect(() => assertTextbookScene(scene, withMain, receipts.assetBindings)).toThrow(
      'QUIZ_ASSET_BINDING_MISSING',
    );
    expect(() => assertTextbookScene(quiz(), withMain, receipts.assetBindings)).not.toThrow();
  });
  it('allows only exact frozen optional quiz guidance and never disables locked grading', async () => {
    const f = frozen();
    f.contract.pagePlan[2].narrationGuidance = ['听完老师的话，再点一幅图。'];
    f.sha256 = textbookDigest(f.contract);
    const s = setup(f);
    await bind(s);
    const scene = quiz();
    scene.actions!.unshift({
      id: 'guide',
      type: 'speech',
      text: '听完老师的话，再点一幅图。',
    } as any);
    await expect(s.store.putScene(stageId, scene)).resolves.not.toThrow();
    (scene.actions![0] as any).text = '请点第二张图';
    await expect(s.store.putScene(stageId, scene)).rejects.toThrow('QUIZ_SPEECH_MISMATCH');
    const ungraded = quiz();
    (ungraded.content as any).questions[0].hasAnswer = false;
    await expect(s.store.putScene(stageId, ungraded)).rejects.toThrow('LOCKED_QUESTION_CHANGED');
    f.contract.pagePlan[2].narrationGuidance = [q().analysis];
    f.sha256 = textbookDigest(f.contract);
    expect(() => assertTextbookContract(f)).toThrow('QUIZ_GUIDANCE_INVALID');
  });
  it('does not trust a lowReading flag and does not accept inert template evidence', async () => {
    const f = frozen();
    (f.contract.binding as any).lowReading = false;
    f.sha256 = textbookDigest(f.contract);
    const s = setup(f);
    await bind(s);
    const scene = activity();
    (scene.content as any).html =
      '<html><head></head><body><template>' + html() + '</template></body></html>';
    await expect(s.store.putScene(stageId, scene)).rejects.toThrow(
      'LOW_READING_INTERACTIVE_INCOMPLETE',
    );
  });
  it('blocks resumed generation when a saved scene is not proven by the candidate receipt', async () => {
    const s = setup();
    await bind(s);
    await s.base.putScene(stageId, activity());
    const aiCall = vi.fn();
    const tool = find(buildGenerationTools({ ...s.deps, aiCall } as any), 'generate_scene');
    await expect(
      tool.execute('stale', {
        stageId,
        order: 2,
        type: 'interactive',
        title: '改变情境',
        widgetType: 'simulation',
        brief: 'x',
        media: s.media,
      }),
    ).rejects.toThrow('SAVED_CANDIDATE_REVIEW_REQUIRED');
    expect(aiCall).not.toHaveBeenCalled();
  });
  it('maintains an incomplete candidate after explicit page removal and fences whole-course deletion', async () => {
    const s = setup();
    await bind(s);
    await s.store.putScene(stageId, activity());
    await s.store.deleteScene(stageId, 'scene-p2');
    const receipt = JSON.parse(
      await fs.readFile(path.join(root, stageId, 'textbook-authoring-candidate.json'), 'utf8'),
    );
    expect(receipt.scenes).toEqual([]);
    expect(s.doc().scenes).toEqual([]);
    await expect(s.store.deleteDocument(stageId)).rejects.toThrow(
      'DOCUMENT_REMOVAL_REQUIRES_REVIEW',
    );
    expect(s.base.deleteDocument).not.toHaveBeenCalled();
  });
  it('serializes parallel page saves without dropping candidate evidence', async () => {
    const s = setup();
    await bind(s);
    await Promise.all([s.store.putScene(stageId, activity()), s.store.putScene(stageId, quiz())]);
    const receipt = JSON.parse(
      await fs.readFile(path.join(root, stageId, 'textbook-authoring-candidate.json'), 'utf8'),
    );
    expect(receipt.scenes.map((x: any) => x.order)).toEqual([2, 3]);
    expect(s.doc().scenes).toHaveLength(2);
    expect(
      s.trace.mock.calls.every(([event]) =>
        event.scenes.every((scene: any) => !('canonicalJson' in scene)),
      ),
    ).toBe(true);
    await expect(bind(s)).resolves.not.toThrow();
  });
  it.each(['contract', 'status', 'verification'])(
    'rejects a rehashed candidate with changed %s before another child call',
    async (field) => {
      const s = setup();
      await bind(s);
      const file = path.join(root, stageId, 'textbook-authoring-candidate.json');
      const receipt = JSON.parse(await fs.readFile(file, 'utf8'));
      delete receipt.sha256;
      if (field === 'contract') receipt.frozenContract.contract.scopeReview.changed = true;
      else receipt[field] = 'approved';
      await fs.writeFile(file, JSON.stringify({ ...receipt, sha256: textbookDigest(receipt) }));
      const resumed = createTextbookAuthoringGuard(s.f, sessionId, { classroomsDir: root });
      resumed.wrapStore(s.base);
      await expect(
        resumed.context({
          stageId,
          order: 2,
          title: '改变情境',
          type: 'interactive',
          widgetType: 'simulation',
          media: s.media,
        }),
      ).rejects.toThrow('CANDIDATE_INTEGRITY');
    },
  );
  it('rejects GIF images and changed existing picture bytes before calling a provider', async () => {
    const s = setup();
    await bind(s);
    await fs.copyFile(
      path.join(root, stageId, 'media', 'meeting.png'),
      path.join(root, stageId, 'media', 'meeting.gif'),
    );
    await expect(
      s.guard.context({
        stageId,
        order: 2,
        title: '改变情境',
        type: 'interactive',
        widgetType: 'simulation',
        media: [{ src: source('meeting').replace('.png', '.gif') }],
      }),
    ).rejects.toThrow('IMAGE_NOT_STAGE_OWNED');
    await fs.copyFile(
      path.join(root, stageId, 'media', 'leaving.png'),
      path.join(root, stageId, 'media', 'meeting.png'),
    );
    await expect(
      s.guard.context({
        stageId,
        order: 2,
        title: '改变情境',
        type: 'interactive',
        widgetType: 'simulation',
      }),
    ).rejects.toThrow('IMAGE_BYTES_CHANGED');
  });
  it.each([' ' + cue, cue + ' ', '学'.repeat(1001)])(
    'rejects noncanonical or overlong cue text before saving',
    async (text) => {
      const s = setup();
      await bind(s);
      const scene = activity();
      (scene.content as any).html = html().replace(cue, text);
      (scene.actions![0] as any).text = text;
      await expect(s.store.putScene(stageId, scene)).rejects.toThrow('CUES_INVALID');
      expect(s.base.putScene).not.toHaveBeenCalled();
    },
  );

  it('binds independent action regeneration to the same frozen page and defers generic TTS', async () => {
    const s = setup();
    await bind(s);
    await s.store.putScene(stageId, activity());
    const aiCall = vi.fn(async (_system: string, _user: string) => 'unused');
    const synthesizeTts = vi.fn();
    const generateActions = vi.fn(async (_outline, _content, call) => {
      await call('actions system', 'actions user');
      return activity().actions;
    });
    const tool = find(
      buildGenerationTools({ ...s.deps, aiCall, generateActions, synthesizeTts } as any),
      'generate_actions',
    );
    const blocked = await tool.execute('audio', {
      stageId,
      sceneId: 'scene-p2',
      synthesizeAudio: true,
    });
    expect(blocked.isError).toBe(true);
    expect(aiCall).not.toHaveBeenCalled();
    await tool.execute('text', { stageId, sceneId: 'scene-p2' });
    expect(aiCall.mock.calls[0][0]).toContain(s.f.sha256);
    expect(aiCall.mock.calls[0][0]).toContain('ACTUAL SAVED PAGE CONTENT');
    expect(synthesizeTts).not.toHaveBeenCalled();
    expect(s.doc().scenes[0].actions).toEqual(activity().actions);
  });
});


describe('private rejected textbook scenes', () => {
  const archiveRoot = () => path.join(root, '.private-rejected-scenes');
  async function rejectionFor(s: ReturnType<typeof setup>, scene: Scene) {
    try { await s.store.putScene(stageId, scene); throw new Error('unexpected acceptance'); }
    catch (error) {
      expect(error).toBeInstanceOf(TextbookSceneValidationError);
      return error as TextbookSceneValidationError;
    }
  }
  it('archives exact rejected scene bytes and owner/source/contract identity without accepted writes', async () => {
    const s = setup(); await bind(s);
    const ledgerPath = path.join(root, stageId, 'textbook-authoring-candidate.json');
    const ledgerBefore = await fs.readFile(ledgerPath, 'utf8');
    const before = textbookDigest(s.doc());
    const scene = activity();
    (scene.content as any).html = '<html><head></head><body><script>let state=0;</script></body></html>';
    const error = await rejectionFor(s, scene);
    expect(error.message).toBe('TEXTBOOK_SCENE_LOW_READING_INTERACTIVE_INCOMPLETE');
    expect(error.diagnostics).toEqual({ missing: ['one-head-responsive-meta', 'real-img', 'static-narration-cues'], counts: { headResponsiveMarkers: 0, images: 0, cues: 0 } });
    expect(error.rejection).toMatchObject({ archivalStatus: 'saved', status: 'rejected', sceneSha256: textbookDigest(scene) });
    const file = path.join(archiveRoot(), error.rejection!.archiveId!);
    const bytes = await fs.readFile(file);
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(error.rejection!.archiveSha256);
    const archived = JSON.parse(bytes.toString());
    expect(archived).toMatchObject({ sessionId, stageId, beforeDocumentSha256: before,
      contractSha256: s.f.sha256, status: 'rejected', verification: 'rejected_not_saved_not_reviewed' });
    expect(JSON.parse(archived.sceneCanonicalJson)).toEqual(scene);
    const {sha256: _seal, ...prior} = JSON.parse(ledgerBefore);
    expect(archived.beforeCandidateSha256).toBe(textbookDigest(prior));
    expect((await fs.stat(file)).mode & 0o777).toBe(0o600);
    expect((await fs.stat(path.dirname(file))).mode & 0o777).toBe(0o700);
    expect(error.rejection!.archiveId).not.toContain('/api/');
    expect(await fs.readFile(ledgerPath, 'utf8')).toBe(ledgerBefore);
    expect(s.base.putScene).not.toHaveBeenCalled(); expect(s.trace).not.toHaveBeenCalled();
    expect(textbookDigest(s.doc())).toBe(before);
    // Repeating the same rejected write reuses identical immutable evidence.
    const again = await rejectionFor(s, scene);
    expect(again.rejection).toEqual(error.rejection);
    expect(await fs.readdir(path.dirname(file))).toEqual([path.basename(file)]);
  });
  it.each([
    ['localStorage.setItem("x","y")', 'browser-storage', 'localStorage'],
    ['window.miraNarrate=()=>true', 'narration-helper-override', 'window.miraNarrate='],
    ['fetch("/x")', 'network-api', 'fetch'],
  ])('keeps original unsafe error and pinpoints %s, including comments', async (code, category, token) => {
    const s = setup(); await bind(s); const scene = activity();
    (scene.content as any).html = html().replace('</body>', `<!--${code}--></body>`);
    const error = await rejectionFor(s, scene);
    expect(error.message).toBe('TEXTBOOK_SCENE_UNSAFE_AUDIO_OR_STORAGE');
    expect(error.diagnostics).toMatchObject({ category, token, scan: 'complete-html-including-comments' });
    const offset = (scene.content as any).html.indexOf(token);
    expect(error.diagnostics.offset).toBe(offset);
    expect(error.rejection!.archivalStatus).toBe('saved');
    expect(s.base.putScene).not.toHaveBeenCalled();
  });
  it('reports malformed cues and exact unmatched cue/action IDs', async () => {
    const s = setup(); await bind(s); const scene = activity();
    (scene.content as any).html = html().replace('mira.interactive.narration-cues.v1', 'wrong');
    expect((await rejectionFor(s, scene)).diagnostics).toMatchObject({ category: 'cue-schema-invalid' });
    scene.content = activity().content; (scene.actions![0] as any).text = 'different';
    const mismatch = await rejectionFor(s, scene);
    expect(mismatch.message).toBe('TEXTBOOK_SCENE_CUE_SPEECH_MISMATCH');
    expect(mismatch.diagnostics).toMatchObject({ unmatchedCueIds: ['intro'], unmatchedSpeechIds: ['speech-2'] });
  });
  it('does not archive stages with a different producer', async () => {
    const s = setup(); await bind(s); (s.doc().outline as any).producerRef = 'another-session';
    await expect(s.store.putScene(stageId, activity())).rejects.toThrow('STAGE_SESSION_MISMATCH');
    await expect(fs.stat(archiveRoot())).rejects.toMatchObject({ code: 'ENOENT' });
    expect(s.base.putScene).not.toHaveBeenCalled();
  });
  it.each([false, 'unknown'])('does not archive a capability-readable same-producer stage when live owner probe is %s', async status => {
    const s = setup(); await bind(s);
    // The readable document retains this session producerRef; the live metadata
    // probe, not that copied field, determines the real owner/tombstone status.
    expect((s.doc().outline as any).producerRef).toBe(sessionId);
    if (status === false) s.ownership.mockResolvedValue(false);
    else s.ownership.mockRejectedValue(new Error('owner metadata unavailable'));
    const scene = activity(); (scene.content as any).html = html().replace('</body>', '<!--localStorage--></body>');
    const rejected = await rejectionFor(s, scene);
    expect(rejected.message).toBe('TEXTBOOK_SCENE_UNSAFE_AUDIO_OR_STORAGE');
    expect(rejected.rejection).toMatchObject({ archivalStatus: 'failed', status: 'rejected' });
    expect(s.ownership).toHaveBeenCalledExactlyOnceWith(stageId);
    await expect(fs.stat(archiveRoot())).rejects.toMatchObject({ code: 'ENOENT' });
    expect(s.base.putScene).not.toHaveBeenCalled(); expect(s.trace).not.toHaveBeenCalled();
  });
  it('refuses a symlink archive and preserves original rejection without a retryable success', async () => {
    const s = setup(); await bind(s);
    const destination = path.join(root, 'not-archive'); await fs.mkdir(destination);
    await fs.symlink(destination, archiveRoot());
    const scene = activity(); (scene.content as any).html = '<html><script>let state=0;</script></html>';
    const error = await rejectionFor(s, scene);
    expect(error.message).toBe('TEXTBOOK_SCENE_LOW_READING_INTERACTIVE_INCOMPLETE');
    expect(error.rejection).toMatchObject({ archivalStatus: 'failed', status: 'rejected' });
    expect(await fs.readdir(destination)).toEqual([]); expect(s.base.putScene).not.toHaveBeenCalled();
  });
  it('returns private diagnostic receipt from actual generation without retry, accepted scene or checkpoint', async () => {
    const s = setup(withWidgetOutline('game', structuredGame));
    const aiCall = vi.fn(async (system: string, user: string) => {
      expect(system).toContain('# Frozen Textbook Interactive Authoring v1');
      expect(user).toContain(JSON.stringify(structuredGame));
      return html().replace('"type":"simulation"', '"type":"game"').replace('</body>', '<script>localStorage.setItem("x","y")</script></body>');
    });
    const tool = find(buildGenerationTools({ ...s.deps, aiCall } as any), 'generate_scene');
    const result = await tool.execute('reject-once', { stageId, order: 2, title: '改变情境', type: 'interactive',
      widgetType: 'game', brief: 'exact', actions: activity().actions, media: s.media });
    expect(result).toMatchObject({ isError: true, details: { error: 'TEXTBOOK_SCENE_UNSAFE_AUDIO_OR_STORAGE',
      saved: false, retryable: false, rejection: { archivalStatus: 'saved', status: 'rejected' } } });
    expect(aiCall).toHaveBeenCalledOnce(); expect(s.base.putScene).not.toHaveBeenCalled();
    expect(s.deps.onCheckpoint).not.toHaveBeenCalled();
    expect(JSON.stringify(result)).not.toContain('<html');
    expect(JSON.stringify(result.details.rejection)).not.toContain('/api/');
  });
  it('never overwrites tampered immutable evidence or treats archival failure as acceptance', async () => {
    const s = setup(); await bind(s); const scene = activity();
    (scene.content as any).html = html().replace('</body>', '<!--localStorage--></body>');
    const original = await rejectionFor(s, scene);
    const file = path.join(archiveRoot(), original.rejection!.archiveId!);
    await fs.writeFile(file, 'tampered');
    const rejected = await rejectionFor(s, scene);
    expect(rejected.message).toBe('TEXTBOOK_SCENE_UNSAFE_AUDIO_OR_STORAGE');
    expect(rejected.rejection).toMatchObject({ archivalStatus: 'failed' });
    expect(await fs.readFile(file, 'utf8')).toBe('tampered');
    expect(s.base.putScene).not.toHaveBeenCalled();
  });
  it('keeps non-textbook syntax error text and archives the invalid source without evaluating it', async () => {
    const s = setup(); await bind(s); const scene = activity();
    (scene.content as any).html = html().replace("document.querySelector('img').onclick=()=>window.miraNarrate('intro');", 'const value = ;');
    const rejected = await rejectionFor(s, scene);
    expect(rejected.message).toBe('LEARNING_SCENE_SCRIPT_SYNTAX_INVALID');
    expect(rejected.rejection!.archivalStatus).toBe('saved');
    const data = JSON.parse(await fs.readFile(path.join(archiveRoot(), rejected.rejection!.archiveId!), 'utf8'));
    expect(JSON.parse(data.sceneCanonicalJson).content.html).toBe((scene.content as any).html);
    expect(s.base.putScene).not.toHaveBeenCalled();
  });
  it('does not hard-code a new touch quota over frozen dimensions', async () => {
    const s = setup(); const context = await s.guard.context({ stageId, order: 2, title: '改变情境', type: 'interactive', widgetType: 'simulation', media: s.media });
    expect(context.text).toContain('touch-target dimensions specified by this frozen');
    expect(context.text).not.toContain('56 CSS px');
  });
});
