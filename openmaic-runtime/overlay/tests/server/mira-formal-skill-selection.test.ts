import { describe, expect, it } from 'vitest';
import fixtures from '../fixtures/mira-formal-skill-selection-v2.json';
import candidateFixtures from '../fixtures/mira-formal-candidate-lesson-boundaries-v1.json';
import {
  MIRA_ADAPTIVE_SKILL_ORCHESTRATION_POLICY,
  MIRA_ADAPTIVE_SKILL_SESSION_ORIGIN,
  MIRA_FORMAL_BUILTIN_SKILL_IDS,
  formalCanonicalSha256,
  selectMiraFormalSkills,
} from '@/lib/server/mira-formal-skill-selection';
import {
  buildMiraFormalSkillPreload,
  buildMiraFormalSkillReceipt,
  collectMiraFormalSkillReads,
  composeMiraFormalSceneSkillContext,
  formalAdaptiveSelectionInputFromPrompt,
  formalAdaptiveSkillPromptSuffix,
  formalSkillContextTrace,
  formalSkillPromptSuffix,
  MIRA_FORMAL_SKILL_CONTEXT_EVENT,
  prepareMiraFormalAdaptiveSkillBundle,
  prepareMiraFormalSkillBundle,
} from '@/lib/server/mira-formal-skill-policy';
import { listSkills } from '@/lib/server/agent-runtime/skills';
import {
  MIRA_LEGACY_PROFESSIONAL_CREATION_POLICY,
  MIRA_IMAGE_PROFESSIONAL_CREATION_POLICY,
  MIRA_INTEGRATED_PROFESSIONAL_CREATION_POLICY,
  MIRA_PROFESSIONAL_CREATION_POLICY,
  isExactMiraProfessionalCreationPolicy,
  isMiraAdaptiveSkillCreationPolicy,
} from '@/lib/server/mira-formal-generation-policy';
import { withMiraFormalSkillInstructions } from '@/lib/server/mira-formal-professional-classroom';
import {
  isMiraFormalAdaptiveSkillSession,
  isMiraFormalImageSession,
} from '@/lib/server/mira-professional-research-policy';
import type { Scene } from '@/lib/types/stage';

const model = { api: 'openai-completions', provider: 'test', id: 'test' } as const;
function input(index = 0) {
  return structuredClone(fixtures[index]!.input);
}
function rehash(value: ReturnType<typeof input>) {
  value.gradeBoundarySha256 = formalCanonicalSha256(value.gradeBoundary);
  return value;
}

describe('formal server-selected Skills v2', () => {
  it.each(candidateFixtures)('binds candidate $name to the exact structured lesson projection and cross-language plan', (fixture) => {
    const value = fixture.input as Parameters<typeof selectMiraFormalSkills>[0];
    expect(selectMiraFormalSkills(value)).toEqual(fixture.expectedPlan);
    expect(formalAdaptiveSelectionInputFromPrompt(formalAdaptiveSkillPromptSuffix(value))).toEqual(value);
  });
  it('candidate constraints cannot be missing, widened, nullified or detached from frozen difficulty', () => {
    const mutations = [
      (value:any) => delete value.gradeBoundary.constraints,
      (value:any) => value.gradeBoundary.constraints.maximumNumber = 6,
      (value:any) => value.gradeBoundary.constraints.maximumNumber = null,
      (value:any) => value.gradeBoundary.constraints.maximumNumber = true,
      (value:any) => value.gradeBoundary.constraints.unknown = 5,
      (value:any) => value.teachingBrief.progressiveLesson.lessonSha256 = 'b'.repeat(64),
      (value:any) => value.teachingBrief.difficultyPolicy.policySha256 = 'a'.repeat(64),
      (value:any) => value.teachingBrief.difficultyPolicy.lessonScope.constraints.maximumNumber = 6,
    ];
    for (const mutate of mutations) {
      const value = structuredClone(candidateFixtures[0].input) as Parameters<typeof selectMiraFormalSkills>[0];
      mutate(value);
      value.gradeBoundarySha256 = formalCanonicalSha256(value.gradeBoundary);
      expect(() => selectMiraFormalSkills(value)).toThrow();
    }
    const noOptIn = structuredClone(candidateFixtures[0].input) as Parameters<typeof selectMiraFormalSkills>[0];
    delete noOptIn.modelPolicyId;
    expect(() => selectMiraFormalSkills(noOptIn)).toThrow('GRADE_BOUNDARY_INVALID');
  });
  it.each(fixtures)('matches the cross-language golden $name', (fixture) => {
    const plan = selectMiraFormalSkills(fixture.input);
    expect(plan).toEqual(fixture.expected);
    expect(plan.decisions.map((decision) => decision.skillId)).toEqual(
      MIRA_FORMAL_BUILTIN_SKILL_IDS,
    );
    expect(plan.decisions).toHaveLength(23);
    expect(new Set(plan.decisions.map((decision) => decision.skillId)).size).toBe(23);
    const { planSha256, ...unsigned } = plan;
    expect(planSha256).toBe(formalCanonicalSha256(unsigned));
    expect(
      plan.selectedSkillIds.filter((id) =>
        ['feynman-learning', 'workshop-style', 'lecture-style'].includes(id),
      ).length,
    ).toBeLessThanOrEqual(1);
  });

  it('accounts for the complete installed builtin catalog and its actual preconditions', async () => {
    const installed = await listSkills();
    // Upstream v1.6.1 added two built-in skills outside the frozen v1-23 cross-language registry.
    const V161_UNREGISTERED_BUILTINS = ['fact-check', 'zone-of-proximal-development'] as const;
    expect(
      installed
        .filter((skill) => skill.source === 'builtin')
        .map((skill) => skill.id)
        .sort(),
    ).toEqual([...MIRA_FORMAL_BUILTIN_SKILL_IDS, ...V161_UNREGISTERED_BUILTINS].sort());
    const plan = selectMiraFormalSkills(input());
    expect(plan.primaryMethod).toBe('feynman-learning');
    expect(plan.decisions.find((entry) => entry.skillId === 'workshop-style')?.reasonCode).toBe(
      'primary_method_feynman_wins',
    );
    for (const id of ['pro-editing', 'stage-dsl', 'slide-dsl'])
      expect(plan.decisions.find((entry) => entry.skillId === id)?.status).toBe('deferred');
    for (const id of [
      'pptx-import',
      'style-clone',
      'page-clone',
      'teacher-style-clone',
      'curriculum-planner',
      'spiral-curriculum',
      'build-personal-skill',
      'vocational',
      'lecture-style',
    ])
      expect(plan.decisions.find((entry) => entry.skillId === id)?.status).toBe('not_applicable');
  });

  it('does not select methods from titles, excluded content, arbitrary tags or a lone teaching phrase', () => {
    const value = input(1);
    value.teachingBrief.course.title = '费曼 因果 合作 最新政策';
    value.gradeBoundary.skillTitle = '费曼 合作 最新';
    value.gradeBoundary.excludedContent.push('合作与同理、因果解释、最新统计数据');
    (value.teachingBrief as unknown as Record<string, unknown>).method = 'feynman-learning';
    value.teachingBrief.lesson.teachingFlow.teach.keyPoints.push('合作看最新政策');
    const plan = selectMiraFormalSkills(rehash(value));
    expect(plan.primaryMethod).toBe('workshop-style');
    expect(plan.selectedSkillIds).not.toContain('social-emotional-learning');
    expect(plan.selectedSkillIds).not.toContain('deep-research');
    expect(plan.selectedSkillIds).not.toContain('feynman-learning');
    expect(
      plan.decisions
        .flatMap((decision) => decision.evidencePaths)
        .some(
          (path) =>
            path.includes('excludedContent') ||
            path.endsWith('/title') ||
            path.endsWith('/skillTitle'),
        ),
    ).toBe(false);
  });

  it('needs supported explanation in goal, allowed content and teaching, not a topic keyword', () => {
    const value = input();
    value.gradeBoundary.learningObjectives = ['认读词语'];
    value.teachingBrief.course.objective = '认读词语';
    expect(selectMiraFormalSkills(rehash(value)).primaryMethod).not.toBe('feynman-learning');
    const noAllowed = input();
    noAllowed.gradeBoundary.allowedContent = ['按顺序操作'];
    expect(selectMiraFormalSkills(rehash(noAllowed)).primaryMethod).not.toBe('feynman-learning');
    const negated = input(1);
    negated.gradeBoundary.learningObjectives = ['不要求合作'];
    negated.gradeBoundary.allowedContent = ['不涉及同理'];
    negated.teachingBrief.lesson.teachingFlow.teach.keyPoints.push('合作讨论');
    expect(selectMiraFormalSkills(rehash(negated)).selectedSkillIds).not.toContain(
      'social-emotional-learning',
    );
  });

  it('requires the complete hashed registry boundary and matching locked course identity', () => {
    const changed = input();
    changed.gradeBoundary.allowedContent.push('未授权内容');
    expect(() => selectMiraFormalSkills(changed)).toThrow('GRADE_BOUNDARY_INVALID');
    const mismatch = input();
    mismatch.gradeBoundary.gradeCode = 'primary_2';
    expect(() => selectMiraFormalSkills(rehash(mismatch))).toThrow('BRIEF_BOUNDARY_MISMATCH');
    const missing = input();
    delete (missing.gradeBoundary as Partial<typeof missing.gradeBoundary>).excludedContent;
    expect(() => selectMiraFormalSkills(rehash(missing))).toThrow('GRADE_BOUNDARY_INVALID');
    for (const [grade, band] of [
      [1, 'lower_primary'],
      [3, 'middle_primary'],
      [6, 'upper_primary'],
    ] as const) {
      const value = input();
      value.gradeBoundary.gradeCode = value.teachingBrief.course.gradeCode = `primary_${grade}`;
      expect(selectMiraFormalSkills(rehash(value)).gradeBand).toBe(band);
    }
  });

  it('actually preloads every selected body and reference, refuses missing/tampered reads, and deduplicates resume', async () => {
    const installed = await listSkills();
    const bundle = await prepareMiraFormalAdaptiveSkillBundle(installed, input(2));
    const preload = await buildMiraFormalSkillPreload(
      { text: 'Build.', skills: installed, transcript: [], model },
      bundle,
    );
    const reads = collectMiraFormalSkillReads(preload.messages, bundle);
    expect(reads.skillReads.map((entry) => entry.skillId)).toEqual(
      bundle.selectionPlan?.selectedSkillIds,
    );
    expect(reads.skillReads).toHaveLength(10);
    expect(reads.referenceReads).toHaveLength(2);
    expect(preload.deferred).toEqual([]);
    expect(
      (
        await buildMiraFormalSkillPreload(
          { text: 'Continue.', skills: installed, transcript: preload.messages, model },
          bundle,
        )
      ).messages,
    ).toEqual([]);
    expect(() => collectMiraFormalSkillReads(preload.messages.slice(2), bundle)).toThrow(
      'FORMAL_SKILL_READ_MISSING',
    );
    const tampered = structuredClone(preload.messages);
    const result = tampered.find((message) => message.role === 'toolResult') as unknown as {
      content: unknown[];
    };
    result.content = [{ type: 'text', text: 'Only a claimed name, no actual instructions.' }];
    expect(() => collectMiraFormalSkillReads(tampered, bundle)).toThrow(
      'FORMAL_SKILL_READ_MISSING',
    );
    await expect(
      prepareMiraFormalAdaptiveSkillBundle(
        installed.filter((skill) => skill.id !== 'feynman-learning'),
        input(),
      ),
    ).rejects.toThrow('FORMAL_SKILL_MISSING:feynman-learning');
  });

  it('injects the exact grade boundary and source-derived selected rules into every content/actions request', async () => {
    const bundle = await prepareMiraFormalAdaptiveSkillBundle(await listSkills(), input());
    for (const sceneType of ['slide', 'quiz', 'interactive', 'pbl'])
      for (const phase of ['content', 'actions'] as const) {
        const context = composeMiraFormalSceneSkillContext(bundle, { sceneType, phase });
        expect(context.text).toContain(JSON.stringify(bundle.gradeBoundary));
        expect(context.text).toContain('mira-primary-adaptive.v2');
        expect(context.text).toContain('学习者先讲，AI 后介入');
        expect(context.text).toContain('持久理解（Enduring Understanding）');
        expect(context.text).toContain('生成式页面无法对学习者实时输入的每一句话动态诊断');
        expect(context.text).toContain('locked assessments');
        expect(context.contextSha256).toMatch(/^[a-f0-9]{64}$/);
      }
    const workshop = await prepareMiraFormalAdaptiveSkillBundle(await listSkills(), input(2));
    const actions = composeMiraFormalSceneSkillContext(workshop, {
      sceneType: 'interactive',
      phase: 'actions',
    });
    expect(actions.text).toContain('Lines are **short');
    expect(actions.text).toContain('情绪表达被接纳且不被评判');
    expect(actions.text).toContain('Ground every page');
    expect(actions.text).not.toContain('学习者先讲，AI 后介入');
  });

  it('binds the v2 receipt to actual reads, both phases, the selection and the current internal session', async () => {
    const bundle = await prepareMiraFormalAdaptiveSkillBundle(await listSkills(), input());
    const preload = await buildMiraFormalSkillPreload(
      { text: 'Build.', skills: bundle.skills, transcript: [], model },
      bundle,
    );
    const scene = { id: 'p1', stageId: 'stage-1', type: 'interactive' } as Scene;
    const events = (['content', 'actions'] as const).map((phase) => {
      const contextInput = { stageId: 'stage-1', sceneId: 'p1', sceneType: 'interactive', phase };
      return {
        type: MIRA_FORMAL_SKILL_CONTEXT_EVENT,
        data: formalSkillContextTrace(
          'session-1',
          contextInput,
          composeMiraFormalSceneSkillContext(bundle, contextInput),
          bundle,
        ),
      };
    });
    const options = {
      sessionId: 'session-1',
      stageId: 'stage-1',
      bundle,
      messages: preload.messages,
      scenes: [scene],
      events,
    };
    const receipt = buildMiraFormalSkillReceipt(options);
    expect(receipt.schemaVersion).toBe('mira.openmaic.skill-orchestration-receipt.v2');
    expect(receipt.selectionPlan).toEqual(fixtures[0]!.expected);
    const { receiptSha256, ...unsigned } = receipt;
    expect(receiptSha256).toBe(formalCanonicalSha256(unsigned));
    expect(() => buildMiraFormalSkillReceipt({ ...options, events: events.slice(0, 1) })).toThrow(
      'SCENE_CONTEXT_MISSING',
    );
    expect(() => buildMiraFormalSkillReceipt({ ...options, sessionId: 'other' })).toThrow(
      'SCENE_CONTEXT_MISSING',
    );
  });

  it('preserves all historical policies and v1 prompt/context bytes while fencing v2 from public Pro', async () => {
    const original = 'saved prompt\nwith exact spaces  \n';
    for (const policy of [
      MIRA_LEGACY_PROFESSIONAL_CREATION_POLICY,
      MIRA_IMAGE_PROFESSIONAL_CREATION_POLICY,
    ]) {
      expect(isExactMiraProfessionalCreationPolicy(policy)).toBe(true);
      expect(withMiraFormalSkillInstructions(original, policy, 'math')).toBe(original);
    }
    expect(
      isExactMiraProfessionalCreationPolicy(MIRA_INTEGRATED_PROFESSIONAL_CREATION_POLICY),
    ).toBe(true);
    expect(
      withMiraFormalSkillInstructions(
        original,
        MIRA_INTEGRATED_PROFESSIONAL_CREATION_POLICY,
        'math',
      ),
    ).toBe(original + formalSkillPromptSuffix('math'));
    const v1 = await prepareMiraFormalSkillBundle(await listSkills(), 'math');
    expect(
      composeMiraFormalSceneSkillContext(v1, { sceneType: 'interactive', phase: 'content' })
        .contextSha256,
    ).toBe('ce511ff36462925733f62e66cd6f20ecdf6fd02f953f3694d671d9e4b166768a');
    expect(isMiraAdaptiveSkillCreationPolicy(MIRA_PROFESSIONAL_CREATION_POLICY)).toBe(true);
    expect(MIRA_PROFESSIONAL_CREATION_POLICY.skillOrchestration).toEqual(
      MIRA_ADAPTIVE_SKILL_ORCHESTRATION_POLICY,
    );
    expect(
      formalAdaptiveSelectionInputFromPrompt(formalAdaptiveSkillPromptSuffix(input())),
    ).toEqual(input());
    expect(() =>
      withMiraFormalSkillInstructions(original, MIRA_PROFESSIONAL_CREATION_POLICY, 'math'),
    ).toThrow('SELECTION_MISSING');
    const session = {
      ownerId: `mira-formal-professional:${'a'.repeat(64)}`,
      sessionId: `miraformal_${'a'.repeat(64)}`,
      skillId: 'mira-primary-courseware',
      origin: MIRA_ADAPTIVE_SKILL_SESSION_ORIGIN,
    };
    expect(isMiraFormalAdaptiveSkillSession(session)).toBe(true);
    expect(isMiraFormalImageSession(session)).toBe(true);
    expect(isMiraFormalAdaptiveSkillSession({ ...session, ownerId: 'anonymous' })).toBe(false);
  });
});
