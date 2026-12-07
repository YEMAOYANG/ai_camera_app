import { createHash } from 'node:crypto';

export const MIRA_FORMAL_SKILL_REGISTRY_ID = 'openmaic-builtin-skills.v1-23' as const;
export const MIRA_FORMAL_BASE_SKILL_IDS = [
  'mira-primary-courseware',
  'stage-design',
  'k12-core-literacy-planning',
  'deep-interactive',
  'slide-craft',
  'learning-to-learn',
] as const;
/** Order is part of the cross-language selection/receipt contract. */
export const MIRA_FORMAL_BUILTIN_SKILL_IDS = [
  ...MIRA_FORMAL_BASE_SKILL_IDS,
  'understanding-by-design',
  'feynman-learning',
  'workshop-style',
  'social-emotional-learning',
  'deep-research',
  'lecture-style',
  'pro-editing',
  'stage-dsl',
  'slide-dsl',
  'pptx-import',
  'style-clone',
  'page-clone',
  'teacher-style-clone',
  'curriculum-planner',
  'spiral-curriculum',
  'build-personal-skill',
  'vocational',
] as const;
export type MiraFormalBuiltinSkillId = (typeof MIRA_FORMAL_BUILTIN_SKILL_IDS)[number];
export const MIRA_ADAPTIVE_SKILL_ORCHESTRATION_POLICY = {
  schemaVersion: 'mira.openmaic.skill-orchestration.v2',
  profileId: 'mira-primary-adaptive.v2',
  registryId: MIRA_FORMAL_SKILL_REGISTRY_ID,
  baseSkillIds: MIRA_FORMAL_BASE_SKILL_IDS,
  selectionMode: 'server_rules',
  mainMethodMax: 1,
  decisionCoverageRequired: true,
  sceneContextRequired: true,
  gradeBoundaryRequired: true,
} as const;
export const MIRA_ADAPTIVE_SKILL_SESSION_ORIGIN = 'mira-formal-professional-adaptive-skills-v2';

export function formalCanonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(formalCanonical);
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([key, item]) => [key, formalCanonical(item)]),
    );
  return value;
}
export function formalCanonicalSha256(value: unknown): string {
  return createHash('sha256')
    .update(JSON.stringify(formalCanonical(value)), 'utf8')
    .digest('hex');
}
export interface MiraFormalGradeBoundary {
  gradeCode: string;
  subject: 'math' | 'chinese' | 'english';
  curriculumVersion: string;
  boundaryVersion: string;
  skillId: string;
  skillTitle: string;
  learningObjectives: string[];
  allowedContent: string[];
  excludedContent: string[];
  prerequisiteSkills: string[];
  language: 'zh-CN';
  estimatedMinutes: number;
  /** Present only in the candidate's exact registered progressive boundary. */
  constraints?: Record<string, unknown>;
}
export interface MiraFormalSelectionInput {
  teachingBrief: unknown;
  gradeBoundary: unknown;
  gradeBoundarySha256: string;
  /** Omitted for historical adaptive requests. */
  modelPolicyId?: 'deepseek-v4.1-flash-candidate-v1';
}
export interface MiraFormalSkillDecision {
  skillId: MiraFormalBuiltinSkillId;
  status: 'selected' | 'not_applicable' | 'deferred';
  reasonCode: string;
  evidencePaths: string[];
}
export interface MiraFormalSkillSelectionPlan {
  schemaVersion: 'mira.openmaic.skill-selection.v1';
  registryId: typeof MIRA_FORMAL_SKILL_REGISTRY_ID;
  inputSha256: string;
  gradeBoundarySha256: string;
  gradeBand: 'lower_primary' | 'middle_primary' | 'upper_primary';
  primaryMethod: 'feynman-learning' | 'workshop-style' | null;
  selectedSkillIds: MiraFormalBuiltinSkillId[];
  decisions: MiraFormalSkillDecision[];
  planSha256: string;
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('FORMAL_SKILL_SELECTION_INPUT_INVALID');
  return value as Record<string, unknown>;
}
function text(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= 16_000;
}
function textList(value: unknown, required = false): value is string[] {
  return (
    Array.isArray(value) &&
    (!required || value.length > 0) &&
    value.length <= 50 &&
    value.every(text)
  );
}

/** Cross-check the structured boundary against the existing frozen lesson authority.
 * The Backend separately recomputes both values from its actual curriculum registry.
 * Human-readable allowedContent is never parsed as authority here. */
export function assertMiraFormalProgressiveConstraints(
  boundary: Record<string, unknown>, brief: Record<string, unknown>,
): Record<string, unknown> {
  const fail = (): never => { throw new Error('FORMAL_SKILL_REGISTERED_CONSTRAINTS_INVALID'); };
  const constraints = record(boundary.constraints);
  const binding = record(brief.progressiveLesson);
  const difficulty = record(brief.difficultyPolicy);
  const scope = record(difficulty.lessonScope);
  const { policySha256, ...unsignedDifficulty } = difficulty;
  const fields = [
    'allowedGrammarCodes', 'allowedLetters', 'allowedOperations', 'allowedPinyin',
    'assessmentEvidenceKinds', 'assessmentEvidenceScope', 'audioInstructionsAllowed',
    'challengeMayOnlyCombineDeclaredKnowledge', 'excludedGrammarCodes', 'introducedGrammarCodes',
    'introducedOperations', 'introducedTokens', 'maxCoreNewTargets', 'maximumNumber', 'minimumNumber',
    'neutralDistractorTokens', 'newVocabularyMustBeIntroducedBeforeUse',
    'noUnintroducedKnowledgeInInstructions', 'teachBeforeAssessment', 'tokenKind',
    'writtenNumberRecognitionRequired',
  ].sort();
  const listFields = ['allowedGrammarCodes', 'allowedLetters', 'allowedOperations', 'allowedPinyin',
    'assessmentEvidenceKinds', 'excludedGrammarCodes', 'introducedGrammarCodes', 'introducedOperations',
    'introducedTokens', 'neutralDistractorTokens'];
  const trueFields = ['audioInstructionsAllowed', 'challengeMayOnlyCombineDeclaredKnowledge',
    'newVocabularyMustBeIntroducedBeforeUse', 'noUnintroducedKnowledgeInInstructions', 'teachBeforeAssessment'];
  const minimum = constraints.minimumNumber, maximum = constraints.maximumNumber;
  const numericScope = minimum === null && maximum === null
    || typeof minimum === 'number' && Number.isFinite(minimum)
      && typeof maximum === 'number' && Number.isFinite(maximum) && minimum <= maximum;
  if (brief.schemaVersion !== 'mira.learning.formal-runtime-teaching-brief.progressive.v1'
    || boundary.curriculumVersion !== 'mira.primary.progressive.v1'
    || JSON.stringify(Object.keys(constraints).sort()) !== JSON.stringify(fields)
    || !listFields.every(key => textList(constraints[key]))
    || !trueFields.every(key => constraints[key] === true)
    || typeof constraints.writtenNumberRecognitionRequired !== 'boolean'
    || !text(constraints.tokenKind) || !text(constraints.assessmentEvidenceScope)
    || !Number.isInteger(constraints.maxCoreNewTargets) || Number(constraints.maxCoreNewTargets) < 1
    || !numericScope
    || binding.schemaVersion !== 'mira.learning.progressive-binding.v1'
    || binding.curriculumVersion !== boundary.curriculumVersion || binding.lessonId !== boundary.skillId
    || !/^[a-f0-9]{64}$/.test(String(binding.lessonSha256))
    || !/^[a-f0-9]{64}$/.test(String(binding.identitySha256))
    || boundary.boundaryVersion !== `${String(boundary.curriculumVersion)}:${String(binding.lessonSha256).slice(0, 24)}`
    || difficulty.schemaVersion !== 'mira.learning.difficulty-policy.v1'
    || difficulty.policyVersion !== 'mira.learning.progressive-difficulty-policy.v1'
    || !['gradeCode', 'subject', 'skillId', 'curriculumVersion'].every(key => difficulty[key] === boundary[key])
    || difficulty.lessonSha256 !== binding.lessonSha256
    || difficulty.curriculumIdentitySha256 !== binding.identitySha256
    || difficulty.difficultyCode !== binding.difficultyCode
    || formalCanonicalSha256(unsignedDifficulty) !== policySha256
    || formalCanonicalSha256(scope.constraints) !== formalCanonicalSha256(constraints)) fail();
  return structuredClone(constraints);
}

export function assertMiraFormalSelectionInput(
  input: MiraFormalSelectionInput,
): MiraFormalGradeBoundary {
  const boundary = record(input.gradeBoundary);
  if (input.modelPolicyId !== undefined && input.modelPolicyId !== 'deepseek-v4.1-flash-candidate-v1')
    throw new Error('FORMAL_SKILL_MODEL_POLICY_INVALID');
  const candidate = input.modelPolicyId === 'deepseek-v4.1-flash-candidate-v1';
  const expected = [
    'gradeCode',
    'subject',
    'curriculumVersion',
    'boundaryVersion',
    'skillId',
    'skillTitle',
    'learningObjectives',
    'allowedContent',
    'excludedContent',
    'prerequisiteSkills',
    'language',
    'estimatedMinutes',
    ...(candidate ? ['constraints'] : []),
  ].sort();
  if (
    JSON.stringify(Object.keys(boundary).sort()) !== JSON.stringify(expected) ||
    !/^primary_[1-6]$/.test(String(boundary.gradeCode)) ||
    !['math', 'chinese', 'english'].includes(String(boundary.subject)) ||
    !['curriculumVersion', 'boundaryVersion', 'skillId', 'skillTitle'].every((key) =>
      text(boundary[key]),
    ) ||
    !textList(boundary.learningObjectives, true) ||
    !textList(boundary.allowedContent, true) ||
    !textList(boundary.excludedContent) ||
    !textList(boundary.prerequisiteSkills) ||
    boundary.language !== 'zh-CN' ||
    !Number.isInteger(boundary.estimatedMinutes) ||
    Number(boundary.estimatedMinutes) < 5 ||
    Number(boundary.estimatedMinutes) > 30 ||
    !/^[a-f0-9]{64}$/.test(input.gradeBoundarySha256) ||
    formalCanonicalSha256(boundary) !== input.gradeBoundarySha256
  )
    throw new Error('FORMAL_SKILL_GRADE_BOUNDARY_INVALID');
  const brief = record(input.teachingBrief);
  const course = record(brief.course);
  const lesson = record(brief.lesson);
  const flow = record(lesson.teachingFlow);
  const teach = record(flow.teach);
  const progressive = brief.schemaVersion === 'mira.learning.formal-runtime-teaching-brief.progressive.v1';
  if (candidate) assertMiraFormalProgressiveConstraints(boundary, brief);
  if (
    (!progressive && brief.schemaVersion !== 'mira.learning.formal-runtime-teaching-brief.v1') ||
    !['gradeCode', 'subject', 'skillId'].every((key) => course[key] === boundary[key]) ||
    !text(course.objective) ||
    !text(teach.sayText) ||
    !textList(teach.keyPoints, true) ||
    !Array.isArray(lesson.questions) ||
    (progressive ? (lesson.assessmentMode === 'observed' ? lesson.questions.length !== 0
      : lesson.questions.length < 6 || lesson.questions.length > 14) : lesson.questions.length !== 5) ||
    !lesson.questions.every((question) => text(record(question).prompt))
  )
    throw new Error('FORMAL_SKILL_BRIEF_BOUNDARY_MISMATCH');
  return structuredClone(boundary) as unknown as MiraFormalGradeBoundary;
}

type Evidence = { path: string; text: string };
/** Versioned signals operate on goal + permitted content + real teaching tasks,
 * never on a title, method name, arbitrary metadata, roster or excluded text. */
export const MIRA_FORMAL_SKILL_SIGNALS = {
  explanationGoal:
    '解释|说明.{0,12}(原因|理由)|因果|为什么|原理|规律|关系|理解|explain|reason|cause|concept',
  explanationAllowed:
    '概念|理解|关系|规律|组成|数量|比较|原理|原因|意义|句意|表达|concept|relationship',
  explanationTeaching:
    '因为|所以|原因|为什么|说明|表示|关系|相同|不同|变化|规律|意义|组成|because|therefore|why|means|relationship',
  practiceGoal:
    '操作|摆|拼|画|测量|制作|书写|朗读|拼读|表达|造句|排序|计算|练习|掌握|识读|运用|完成|辨认|识别|比较|计数|认读|write|read|practice|build|operate|measure',
  practiceTask:
    '操作|摆|拼|画|测量|制作|书写|朗读|拼读|造句|排序|计算|练习|选|填|数一数|圈|连线|比较|读|写|write|read|choose|fill|count|practice|build',
  social:
    '合作|协作|同理|换位|倾听|轮流|同伴反馈|不同观点|分工|体谅|帮助他人|collaborat|empathy|take turns',
  external:
    '最新|近期|现行|新闻|调查数据|统计数据|研究发现|政策|版本|当年|实时|latest|current data|version|policy',
} as const;
function matches(nodes: Evidence[], expression: string): string[] {
  const pattern = new RegExp(expression, 'i');
  return nodes
    .filter(
      (node) =>
        pattern.test(node.text) &&
        // Explicitly negated requirements are not positive evidence.
        !new RegExp(
          `(?:不要求|不涉及|不使用|不讲解|不讨论|无需|禁止|排除|避免).{0,12}(?:${expression})`,
          'i',
        ).test(node.text),
    )
    .map((node) => node.path);
}

export function selectMiraFormalSkills(
  input: MiraFormalSelectionInput,
): MiraFormalSkillSelectionPlan {
  const boundary = assertMiraFormalSelectionInput(input);
  const brief = record(input.teachingBrief);
  const course = record(brief.course);
  const lesson = record(brief.lesson);
  const teach = record(record(lesson.teachingFlow).teach);
  const goals: Evidence[] = [
    { path: '/teachingBrief/course/objective', text: String(course.objective) },
    ...boundary.learningObjectives.map((text, index) => ({
      path: `/gradeBoundary/learningObjectives/${index}`,
      text,
    })),
  ];
  const allowed = boundary.allowedContent.map((text, index) => ({
    path: `/gradeBoundary/allowedContent/${index}`,
    text,
  }));
  const tasks: Evidence[] = [
    { path: '/teachingBrief/lesson/teachingFlow/teach/sayText', text: String(teach.sayText) },
    ...(teach.keyPoints as string[]).map((text, index) => ({
      path: `/teachingBrief/lesson/teachingFlow/teach/keyPoints/${index}`,
      text,
    })),
    ...(lesson.questions as unknown[]).map((question, index) => ({
      path: `/teachingBrief/lesson/questions/${index}/prompt`,
      text: String(record(question).prompt),
    })),
  ];
  const signal = MIRA_FORMAL_SKILL_SIGNALS;
  const explanation = [
    matches(goals, signal.explanationGoal),
    matches(allowed, signal.explanationAllowed),
    matches(tasks, signal.explanationTeaching),
  ];
  const practice = [
    matches([...goals, ...allowed], signal.practiceGoal),
    matches(tasks, signal.practiceTask),
  ];
  const social = [matches([...goals, ...allowed], signal.social), matches(tasks, signal.social)];
  const research = [
    matches([...goals, ...allowed], signal.external),
    matches(tasks, signal.external),
  ];
  const explanationFits = explanation.every((group) => group.length > 0);
  const practiceFits = practice[0]!.length > 0 && practice[1]!.length >= 2;
  const primaryMethod: MiraFormalSkillSelectionPlan['primaryMethod'] = explanationFits
    ? 'feynman-learning'
    : practiceFits
      ? 'workshop-style'
      : null;
  const decisions: MiraFormalSkillDecision[] = MIRA_FORMAL_BUILTIN_SKILL_IDS.map((skillId) => {
    const decision = (
      status: MiraFormalSkillDecision['status'],
      reasonCode: string,
      evidencePaths: string[] = [],
    ): MiraFormalSkillDecision => ({ skillId, status, reasonCode, evidencePaths });
    if ((MIRA_FORMAL_BASE_SKILL_IDS as readonly string[]).includes(skillId))
      return decision('selected', 'formal_primary_baseline', [
        '/gradeBoundary/gradeCode',
        '/gradeBoundary/subject',
      ]);
    switch (skillId) {
      case 'understanding-by-design':
        return decision('selected', 'bounded_goal_and_assessment_backward_design', [
          '/teachingBrief/course/objective',
          '/teachingBrief/lesson/questions',
        ]);
      case 'feynman-learning':
        return explanationFits
          ? decision('selected', 'explanation_goal_allowed_and_taught', explanation.flat())
          : decision('not_applicable', 'no_supported_explanation_cycle');
      case 'workshop-style':
        return primaryMethod === 'workshop-style'
          ? decision('selected', 'practice_goal_and_repeated_tasks', practice.flat())
          : decision(
              'not_applicable',
              explanationFits ? 'primary_method_feynman_wins' : 'no_supported_practice_sequence',
            );
      case 'social-emotional-learning':
        return social.every((group) => group.length > 0)
          ? decision('selected', 'social_goal_and_concrete_learning_situation', social.flat())
          : decision('not_applicable', 'no_explicit_social_learning_situation');
      case 'deep-research':
        return research.every((group) => group.length > 0)
          ? decision('selected', 'external_fact_goal_and_teaching_evidence', research.flat())
          : decision('not_applicable', 'stable_subject_formal_source_gate_suffices');
      case 'lecture-style':
        return decision('not_applicable', 'dense_masterclass_conflicts_with_primary_contract', [
          '/gradeBoundary/gradeCode',
        ]);
      case 'pro-editing':
      case 'stage-dsl':
      case 'slide-dsl':
        return decision('deferred', 'only_after_persisted_page_requires_repair');
      case 'pptx-import':
      case 'style-clone':
      case 'page-clone':
        return decision('not_applicable', 'no_authorized_layout_source_in_generated_single_course');
      case 'teacher-style-clone':
        return decision('not_applicable', 'no_authorized_teacher_material');
      case 'curriculum-planner':
      case 'spiral-curriculum':
        return decision('not_applicable', 'single_course_not_series_or_cross_course_memory');
      case 'build-personal-skill':
        return decision('not_applicable', 'no_personal_history_or_skill_creation_request');
      case 'vocational':
        return decision('not_applicable', 'primary_subject_not_occupational_procedure', [
          '/gradeBoundary/subject',
        ]);
    }
    throw new Error(`FORMAL_SKILL_UNCLASSIFIED:${skillId}`);
  });
  const grade = Number(boundary.gradeCode.slice(-1));
  const unsigned = {
    schemaVersion: 'mira.openmaic.skill-selection.v1' as const,
    registryId: MIRA_FORMAL_SKILL_REGISTRY_ID,
    inputSha256: formalCanonicalSha256({
      teachingBrief: input.teachingBrief,
      gradeBoundary: boundary,
    }),
    gradeBoundarySha256: input.gradeBoundarySha256,
    gradeBand:
      grade <= 2
        ? ('lower_primary' as const)
        : grade <= 4
          ? ('middle_primary' as const)
          : ('upper_primary' as const),
    primaryMethod,
    selectedSkillIds: decisions
      .filter((decision) => decision.status === 'selected')
      .map((decision) => decision.skillId),
    decisions,
  };
  return { ...unsigned, planSha256: formalCanonicalSha256(unsigned) };
}
