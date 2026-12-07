import { createHash, randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import type { AgentMessage } from '@earendil-works/pi-agent-core';
import type { Scene } from '@/lib/types/stage';
import { formalPlayfulSceneInstructions, type MiraFormalPlayfulContext } from './mira-formal-playful-policy';
import {
  createNativeSkillReadTool,
  readSkillFileText,
  type LoadedSkill,
} from './agent-runtime/skills';
import { buildSkillPreload, type SkillPreload } from './agent-runtime/skill-preload';
import {
  MIRA_ADAPTIVE_SKILL_ORCHESTRATION_POLICY,
  assertMiraFormalSelectionInput,
  formalCanonicalSha256,
  selectMiraFormalSkills,
  type MiraFormalGradeBoundary,
  type MiraFormalSelectionInput,
  type MiraFormalSkillSelectionPlan,
} from './mira-formal-skill-selection';

export const MIRA_FORMAL_SKILL_ORCHESTRATION_POLICY = {
  schemaVersion: 'mira.openmaic.skill-orchestration.v1',
  profileId: 'mira-primary-integrated.v1',
  skillIds: [
    'mira-primary-courseware',
    'stage-design',
    'k12-core-literacy-planning',
    'deep-interactive',
    'slide-craft',
    'learning-to-learn',
  ],
  sceneContextRequired: true,
} as const;

export const MIRA_FORMAL_SKILL_SESSION_ORIGIN = 'mira-formal-professional-integrated-skills-v1';
export const MIRA_FORMAL_SKILL_CONTEXT_EVENT = 'mira_formal_skill_scene_context';
const CONTEXT_SCHEMA = 'mira.openmaic.skill-scene-context.v1';
const PROMPT_MARKER = 'MIRA_FORMAL_SKILL_PROFILE: ';
const ADAPTIVE_PROMPT_MARKER = 'MIRA_FORMAL_ADAPTIVE_SKILL_PROFILE: ';
type Subject = 'math' | 'chinese' | 'english';
type SceneType = 'slide' | 'quiz' | 'interactive' | 'pbl';
type Phase = 'content' | 'actions';

function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, item]) => [key, canonical(item)]),
    );
  }
  return value;
}

function digest(value: unknown): string {
  return sha256(JSON.stringify(canonical(value)));
}

export function formalSkillReferencePaths(subject: Subject): string[] {
  return [
    'k12-core-literacy-planning/references/core-literacy.md',
    `k12-core-literacy-planning/references/subjects/${subject === 'math' ? 'mathematics' : 'languages'}.md`,
  ];
}

export function formalSkillPromptSuffix(subject: Subject): string {
  return (
    '\n\n' +
    PROMPT_MARKER +
    JSON.stringify({
      profileId: MIRA_FORMAL_SKILL_ORCHESTRATION_POLICY.profileId,
      subject,
    }) +
    '\n' +
    [
      'The server preloads all six approved Skills and the subject references. Apply them together.',
      'Formal authority wins over generic Skill defaults: the approved brief needs no ask_user or sign-off;',
      'locked assessments, age boundary, roster, adaptive page count and server-managed audio stay unchanged.',
      'Deep-interactive supplies meaningful controls and feedback, not a 60% page ratio, forced widget alternation, or extra pages.',
      'Integrate only 1-2 learning-to-learn actions (prediction, recall, self-explanation or checking) into the subject task.',
      'Page briefs must state the learner action, observable evidence, likely misconception and correction, source attribution,',
      'and transition to the next page. Static text must not expose planning labels or spoken role dialogue.',
      'Use slide-craft for visual quality and read back each page. Generate every page with generate_scene so its',
      'content and narration receive the approved context; no duplicate_scene shortcut. Do not activate personal Skills,',
      'series planners, lecture/workshop styles, or a separate research course. Research remains the existing 1-4-call gate.',
    ].join('\n')
  );
}

export function formalSkillSubjectFromPrompt(prompt: string): Subject {
  const lines = prompt.split('\n').filter((line) => line.startsWith(PROMPT_MARKER));
  if (lines.length !== 1) throw new Error('FORMAL_SKILL_PROFILE_PROMPT_INVALID');
  const value = JSON.parse(lines[0]!.slice(PROMPT_MARKER.length));
  if (
    value.profileId !== MIRA_FORMAL_SKILL_ORCHESTRATION_POLICY.profileId ||
    !['math', 'chinese', 'english'].includes(value.subject)
  ) {
    throw new Error('FORMAL_SKILL_PROFILE_PROMPT_INVALID');
  }
  return value.subject;
}

interface SkillResource {
  resourcePath: string;
  filePath: string;
  skillId?: string;
  text: string;
  sourceHash: string;
}

export interface MiraFormalSkillBundle {
  subject: Subject;
  skills: LoadedSkill[];
  resources: SkillResource[];
  /** Present only for new adaptive jobs. Historical bundle bytes stay unchanged. */
  selectionPlan?: MiraFormalSkillSelectionPlan;
  gradeBoundary?: MiraFormalGradeBoundary;
  teachingBrief?: Record<string, unknown>;
  /** Only parsed from a new job's frozen playful marker. */
  playfulLearning?: MiraFormalPlayfulContext;
}

export function formalAdaptiveSkillPromptSuffix(input: MiraFormalSelectionInput): string {
  const selection = selectMiraFormalSkills(input);
  return (
    '\n\n' +
    ADAPTIVE_PROMPT_MARKER +
    JSON.stringify(input) +
    '\n' +
    [
      `Use server-selected Skill profile ${MIRA_ADAPTIVE_SKILL_ORCHESTRATION_POLICY.profileId}.`,
      `Selection plan: ${JSON.stringify(selection)}`,
      'Every selected Skill is actually preloaded in full. Use the chosen main method and supporting rules together; do not activate another main method.',
      'The locked grade boundary is authoritative: stay inside allowedContent, exclude excludedContent, and use only stated prerequisites.',
      'UbD provides the bounded understanding, evidence and learning sequence. Feynman, when selected, starts with the learner explaining before standard explanations, then checks one gap, retries and transfers.',
      'Workshop, when selected, uses short task briefs and immediate practice. No fixed interactive ratio, widget rotation, extra questions or required project page.',
      'Learning-to-learn and any selected SEL add only 1-2 observable actions serving the same subject task, without an extra course strand.',
      'Deep research, when selected, follows the existing 1-4 search-call budget and factual citation gate. Otherwise that formal source gate still applies.',
      'Apply pro-editing/stage-dsl/slide-dsl only when reviewing or repairing already persisted pages; read the relevant manual before changing unfamiliar fields.',
      'No source deck, teacher recording, personal history, vocational procedure or series is authorized by this single-course job. Do not import, clone, create personal Skills or create another stage.',
      'Formal authority overrides generic Skill page ratios, long lectures, roster changes, ask_user and sign-off. Preserve locked assessments and server-managed audio.',
      'Generate every page with generate_scene, passing a brief with the learner action, misconception, correction, evidence and transition. Read back and repair each page before final quality review.',
      'After all pages and actions are persisted, call review_course_quality. Repair its concrete issues, then call it again on the corrected snapshot; at most three distinct review snapshots are allowed. Never announce success without a passed review. The server separately checks the final promoted snapshot before publication.',
    ].join('\n')
  );
}

export function formalAdaptiveSelectionInputFromPrompt(prompt: string): MiraFormalSelectionInput {
  const lines = prompt.split('\n').filter((line) => line.startsWith(ADAPTIVE_PROMPT_MARKER));
  if (lines.length !== 1) throw new Error('FORMAL_ADAPTIVE_SKILL_PROMPT_INVALID');
  const input = JSON.parse(
    lines[0]!.slice(ADAPTIVE_PROMPT_MARKER.length),
  ) as MiraFormalSelectionInput;
  assertMiraFormalSelectionInput(input);
  return input;
}

export async function prepareMiraFormalAdaptiveSkillBundle(
  installed: readonly LoadedSkill[],
  input: MiraFormalSelectionInput,
  playfulLearning?: MiraFormalPlayfulContext,
): Promise<MiraFormalSkillBundle> {
  const gradeBoundary = assertMiraFormalSelectionInput(input);
  const selectionPlan = selectMiraFormalSkills(input);
  const base = await prepareMiraFormalSkillBundle(installed, gradeBoundary.subject);
  const additional: SkillResource[] = [];
  const skills = selectionPlan.selectedSkillIds.map((id) => {
    const skill = installed.find((entry) => entry.id === id && entry.source === 'builtin');
    if (!skill) throw new Error(`FORMAL_SKILL_MISSING:${id}`);
    return skill;
  });
  for (const skill of skills.filter((entry) => !base.skills.some((item) => item.id === entry.id))) {
    const text = await readSkillFileText(skill);
    additional.push({
      skillId: skill.id,
      resourcePath: `${skill.id}/SKILL.md`,
      filePath: resolve(skill.filePath),
      text,
      sourceHash: sha256(text),
    });
  }
  return {
    subject: base.subject,
    skills,
    gradeBoundary,
    selectionPlan,
    teachingBrief: structuredClone(input.teachingBrief) as Record<string, unknown>,
    ...(playfulLearning ? { playfulLearning: structuredClone(playfulLearning) } : {}),
    resources: [
      ...base.resources.filter((entry) => entry.skillId),
      ...additional,
      ...base.resources.filter((entry) => !entry.skillId),
    ],
  };
}

/** Read the exact registered builtins. User skills never define a formal profile. */
export async function prepareMiraFormalSkillBundle(
  installed: readonly LoadedSkill[],
  subject: Subject,
): Promise<MiraFormalSkillBundle> {
  const skills = MIRA_FORMAL_SKILL_ORCHESTRATION_POLICY.skillIds.map((id) => {
    const skill = installed.find((entry) => entry.id === id && entry.source === 'builtin');
    if (!skill) throw new Error(`FORMAL_SKILL_MISSING:${id}`);
    return skill;
  });
  const resources: SkillResource[] = [];
  for (const skill of skills) {
    const text = await readSkillFileText(skill);
    resources.push({
      skillId: skill.id,
      resourcePath: `${skill.id}/SKILL.md`,
      filePath: resolve(skill.filePath),
      text,
      sourceHash: sha256(text),
    });
  }
  const skillRoot = dirname(
    dirname(skills.find((entry) => entry.id === 'k12-core-literacy-planning')!.filePath),
  );
  for (const resourcePath of formalSkillReferencePaths(subject)) {
    const filePath = resolve(join(skillRoot, resourcePath));
    const text = await readFile(filePath, 'utf8');
    resources.push({ resourcePath, filePath, text, sourceHash: sha256(text) });
  }
  return { subject, skills, resources };
}

function provesResourceRead(message: AgentMessage, resource: SkillResource): boolean {
  if (message.role !== 'toolResult') return false;
  const value = message as unknown as {
    toolName?: string;
    isError?: boolean;
    details?: Record<string, unknown>;
    content?: Array<{ type: string; text?: string }>;
  };
  const details = value.details;
  if (
    value.toolName !== 'read' ||
    value.isError ||
    !details ||
    details.path !== resource.filePath ||
    details.offset !== 1 ||
    typeof details.lines !== 'number' ||
    typeof details.totalLines !== 'number' ||
    details.lines < details.totalLines ||
    details.sourceHash !== resource.sourceHash.slice(0, 16)
  )
    return false;
  const body = value.content
    ?.filter((part) => part.type === 'text')
    .map((part) => part.text ?? '')
    .join('\n');
  return (
    body !== undefined &&
    sha256(body) === resource.sourceHash &&
    details.totalLines === body.split(/\r?\n/).length
  );
}

export function collectMiraFormalSkillReads(
  messages: readonly AgentMessage[],
  bundle: MiraFormalSkillBundle,
) {
  for (const resource of bundle.resources) {
    if (!messages.some((message) => provesResourceRead(message, resource))) {
      throw new Error(`FORMAL_SKILL_READ_MISSING:${resource.resourcePath}`);
    }
  }
  return {
    skillReads: bundle.resources
      .filter((resource) => resource.skillId)
      .map((resource) => ({
        skillId: resource.skillId!,
        sourceHash: resource.sourceHash,
      })),
    referenceReads: bundle.resources
      .filter((resource) => !resource.skillId)
      .map((resource) => ({
        resourcePath: resource.resourcePath,
        sourceHash: resource.sourceHash,
      })),
  };
}

/** Same native read transcript protocol, with a formal-only six-Skill limit. */
export async function buildMiraFormalSkillPreload(
  input: Parameters<typeof buildSkillPreload>[0],
  bundle: MiraFormalSkillBundle,
): Promise<SkillPreload> {
  const preload = await buildSkillPreload({
    ...input,
    forced: bundle.skills,
    maxCount: bundle.selectionPlan ? bundle.skills.length : 6,
    ...(bundle.selectionPlan ? { maxBytes: 200_000 } : {}),
  });
  const read = createNativeSkillReadTool(bundle.skills, () => undefined);
  for (const resource of bundle.resources.filter((entry) => !entry.skillId)) {
    if (
      [...input.transcript, ...preload.messages].some((message) =>
        provesResourceRead(message, resource),
      )
    )
      continue;
    const id = `call_mira_skill_${randomBytes(12).toString('hex')}`;
    const args = { path: resource.filePath, limit: resource.text.split(/\r?\n/).length };
    const result = await read.execute(id, args);
    const timestamp = Date.now();
    preload.messages.push(
      {
        role: 'assistant',
        content: [{ type: 'toolCall', id, name: 'read', arguments: args }],
        api: input.model.api,
        provider: input.model.provider,
        usage: {
          input: 0,
          output: 0,
          cacheRead: 0,
          cacheWrite: 0,
          totalTokens: 0,
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
        },
        model: input.model.id,
        stopReason: 'toolUse',
        timestamp,
      } as unknown as AgentMessage,
      {
        role: 'toolResult',
        toolName: 'read',
        toolCallId: id,
        content: result.content,
        details: result.details,
        isError: false,
        timestamp,
      } as AgentMessage,
    );
  }
  collectMiraFormalSkillReads([...input.transcript, ...preload.messages], bundle);
  return preload;
}

function section(text: string, heading: string): string {
  const start = text.indexOf(`\n## ${heading}\n`);
  if (start < 0) throw new Error(`FORMAL_SKILL_SECTION_MISSING:${heading}`);
  const end = text.indexOf('\n## ', start + 1);
  return text.slice(start + 1, end < 0 ? undefined : end).trim();
}

export interface MiraFormalSceneSkillInput {
  stageId: string;
  sceneId: string;
  sceneType: string;
  phase: Phase;
}

export interface MiraFormalSceneSkillContext {
  text: string;
  contextSha256: string;
  playfulLearning?: MiraFormalPlayfulContext;
}

/** The page model gets applicable source sections, not the Agent's hidden memory. */
export function composeMiraFormalSceneSkillContext(
  bundle: MiraFormalSkillBundle,
  input: Pick<MiraFormalSceneSkillInput, 'sceneType' | 'phase'>,
): MiraFormalSceneSkillContext {
  if (bundle.selectionPlan) return composeMiraAdaptiveSceneSkillContext(bundle, input);
  const source = (id: string) => bundle.resources.find((entry) => entry.skillId === id)!.text;
  const blocks = [
    'MIRA SERVER-OWNED INTEGRATED PAGE RULES v1',
    `Profile: ${MIRA_FORMAL_SKILL_ORCHESTRATION_POLICY.profileId}; subject: ${bundle.subject}; phase: ${input.phase}; page: ${input.sceneType}.`,
    'Produce only this requested page/output. The formal brief is approved. Keep its grade, locked questions, roster, source facts and answer-blind boundary.',
    'Stage-design applies as one durable page per call and a complete learning sequence. Do not emit planning or tool instructions into learner content.',
    ...bundle.resources.map(
      (entry) => `Read source: ${entry.resourcePath} sha256=${entry.sourceHash}`,
    ),
    section(
      source('mira-primary-courseware'),
      input.phase === 'actions' ? 'Narration and focus' : 'Page craft',
    ),
    section(source('k12-core-literacy-planning'), 'Settle the learning contract'),
    section(source('k12-core-literacy-planning'), 'Universal non-negotiables'),
    ...bundle.resources.filter((entry) => !entry.skillId).map((entry) => entry.text),
    section(source('learning-to-learn'), '两条内容红线'),
    section(source('learning-to-learn'), '四个嵌入点'),
    'Choose only 1-2 suitable learning actions across the lesson; weave them into the existing concept task, never add a separate learning-strategy course or mandatory extra pages.',
  ];
  if (input.sceneType === 'slide' && input.phase === 'content') {
    blocks.push(source('slide-craft').replace(/^---[\s\S]*?---\s*/, ''));
  }
  if (input.sceneType === 'interactive') {
    blocks.push(
      section(source('deep-interactive'), 'Choosing a widget type'),
      section(source('deep-interactive'), 'keyPoints'),
    );
  }
  blocks.push(
    input.phase === 'actions'
      ? 'Narration uses short age-appropriate instructions tied to visible content. Preserve valid spotlight/speech sequences, exact element IDs and real widget selectors. Spoken role dialogue belongs only in actions.'
      : 'Keep learner-facing text concise and visually legible. Use meaningful manipulation/feedback when interactive, concrete evidence and misconceptions when assessing. Internal planning labels and role speeches never belong in static text.',
  );
  blocks.push(
    'FORMAL PRIORITY: no ask_user, no extra scene plan, no fixed page count, no 60% interactive quota or forced widget rotation. Do not change locked assessment wording/options or invent answers. Server promotion owns audio; output this page and its requested data only.',
  );
  const text = blocks.join('\n\n');
  return { text, contextSha256: sha256(text) };
}

/** Full selected bodies are read by the driver; only applicable source sections
 * enter a page request. Rule exclusions are explicit instead of contradictory. */
function composeMiraAdaptiveSceneSkillContext(
  bundle: MiraFormalSkillBundle,
  input: Pick<MiraFormalSceneSkillInput, 'sceneType' | 'phase'>,
): MiraFormalSceneSkillContext {
  if (!bundle.gradeBoundary || !bundle.selectionPlan)
    throw new Error('FORMAL_ADAPTIVE_SKILL_BUNDLE_INVALID');
  const legacy = composeMiraFormalSceneSkillContext(
    {
      subject: bundle.subject,
      skills: bundle.skills,
      resources: bundle.resources,
    },
    input,
  );
  const source = (id: string) => bundle.resources.find((entry) => entry.skillId === id)?.text;
  const sections: string[] = [
    legacy.text
      .replace(
        'MIRA SERVER-OWNED INTEGRATED PAGE RULES v1',
        'MIRA SERVER-OWNED ADAPTIVE PAGE RULES v2',
      )
      .replace(
        `Profile: ${MIRA_FORMAL_SKILL_ORCHESTRATION_POLICY.profileId};`,
        `Profile: ${MIRA_ADAPTIVE_SKILL_ORCHESTRATION_POLICY.profileId};`,
      ),
    `SERVER GRADE BOUNDARY (all content, examples, symbols, quantities and narration must respect this exact boundary):\n${JSON.stringify(bundle.gradeBoundary)}`,
    `Grade band: ${bundle.selectionPlan.gradeBand}. Adapt reading burden, vocabulary, abstraction and response mode to the stated grade. A young learner can explain orally or choose and justify; never require an advanced written essay. Do not invent unlisted prerequisites.`,
    `Selection plan sha256=${bundle.selectionPlan.planSha256}; primary method=${bundle.selectionPlan.primaryMethod ?? 'bounded concept lesson'}.`,
    section(source('understanding-by-design')!, '阶段一：确定预期结果'),
    section(source('understanding-by-design')!, '阶段二：先确定评估证据'),
    section(source('understanding-by-design')!, '阶段三：用 WHERETO 设计学习经历'),
  ];
  if (source('feynman-learning'))
    sections.push(
      section(source('feynman-learning')!, '核心原则'),
      section(source('feynman-learning')!, '页面内容红线'),
      section(source('feynman-learning')!, '费曼循环与页面映射'),
      section(source('feynman-learning')!, '能力边界'),
      'Feynman page mapping describes the whole lesson, not extra pages for this request. Follow this page brief only. Preserve locked quiz content. Oral/self-check explanation is allowed; never claim pre-generated HTML diagnoses each learner utterance.',
    );
  if (source('workshop-style'))
    sections.push(
      section(
        source('workshop-style')!,
        input.phase === 'actions' ? 'Narration is facilitation' : 'Slides are task briefs',
      ),
      ...(input.sceneType === 'interactive'
        ? [section(source('workshop-style')!, 'widgetOutline')]
        : []),
      'Use a task-to-attempt-to-feedback rhythm within the approved plan. The locked four questions and five-agent roster take priority; do not add workshop quizzes or require alternating widget types.',
    );
  if (source('social-emotional-learning'))
    sections.push(
      section(source('social-emotional-learning')!, '先声明平行目标'),
      section(source('social-emotional-learning')!, '四个 SEL 嵌入点'),
      section(source('social-emotional-learning')!, '质量与安全关口'),
    );
  if (source('deep-research'))
    sections.push(
      section(source('deep-research')!, 'Step 7 — Know when research is done'),
      section(source('deep-research')!, 'Step 9 — Ground every page'),
      'The formal 1-4-call research gate overrides the generic Skill budget. No new research calls or invented citations in the page generator.',
    );
  sections.push(
    'FINAL AUTHORITY: exact gradeBoundary, locked assessments and approved page brief win. UbD planning/GRASPS labels stay private; no automatic PBL or extra page. Selected methods do not change the grade, subject, roster, scoring or source authority. Output only this page/phase.',
  );
  if (bundle.playfulLearning) sections.push(formalPlayfulSceneInstructions(bundle.playfulLearning, input));
  const text = sections.join('\n\n');
  return { text, contextSha256: sha256(text),
    ...(bundle.playfulLearning ? { playfulLearning: bundle.playfulLearning } : {}) };
}

export interface MiraFormalSkillContextTrace extends MiraFormalSceneSkillInput {
  schemaVersion: typeof CONTEXT_SCHEMA | 'mira.openmaic.skill-scene-context.v2';
  profileId:
    | typeof MIRA_FORMAL_SKILL_ORCHESTRATION_POLICY.profileId
    | typeof MIRA_ADAPTIVE_SKILL_ORCHESTRATION_POLICY.profileId;
  sessionId: string;
  contextSha256: string;
}

export function formalSkillContextTrace(
  sessionId: string,
  input: MiraFormalSceneSkillInput,
  context: MiraFormalSceneSkillContext,
  bundle?: MiraFormalSkillBundle,
): MiraFormalSkillContextTrace {
  return {
    schemaVersion: bundle?.selectionPlan ? 'mira.openmaic.skill-scene-context.v2' : CONTEXT_SCHEMA,
    profileId: bundle?.selectionPlan
      ? MIRA_ADAPTIVE_SKILL_ORCHESTRATION_POLICY.profileId
      : MIRA_FORMAL_SKILL_ORCHESTRATION_POLICY.profileId,
    sessionId,
    ...input,
    contextSha256: context.contextSha256,
  };
}

export interface MiraFormalSkillReceipt {
  schemaVersion:
    | 'mira.openmaic.skill-orchestration-receipt.v1'
    | 'mira.openmaic.skill-orchestration-receipt.v2';
  profileId:
    | typeof MIRA_FORMAL_SKILL_ORCHESTRATION_POLICY.profileId
    | typeof MIRA_ADAPTIVE_SKILL_ORCHESTRATION_POLICY.profileId;
  selectionPlan?: MiraFormalSkillSelectionPlan;
  status: 'succeeded';
  skillReads: Array<{ skillId: string; sourceHash: string }>;
  referenceReads: Array<{ resourcePath: string; sourceHash: string }>;
  sceneContexts: Array<{
    sceneId: string;
    sceneType: SceneType;
    contentContextSha256: string;
    actionsContextSha256: string;
  }>;
  receiptSha256: string;
}

export function buildMiraFormalSkillReceipt(input: {
  sessionId: string;
  stageId: string;
  bundle: MiraFormalSkillBundle;
  messages: readonly AgentMessage[];
  scenes: readonly Scene[];
  events: ReadonlyArray<{ type: string; data: unknown }>;
}): MiraFormalSkillReceipt {
  const reads = collectMiraFormalSkillReads(input.messages, input.bundle);
  const adaptive = Boolean(input.bundle.selectionPlan);
  const profileId = adaptive
    ? MIRA_ADAPTIVE_SKILL_ORCHESTRATION_POLICY.profileId
    : MIRA_FORMAL_SKILL_ORCHESTRATION_POLICY.profileId;
  const sceneContexts = input.scenes.map((scene) => {
    if (scene.stageId !== input.stageId) throw new Error('FORMAL_SKILL_SCENE_STAGE_MISMATCH');
    const hashes = (['content', 'actions'] as const).map((phase) => {
      const expected = composeMiraFormalSceneSkillContext(input.bundle, {
        phase,
        sceneType: scene.type,
      });
      const match = input.events.some((event) => {
        if (event.type !== MIRA_FORMAL_SKILL_CONTEXT_EVENT) return false;
        const trace = event.data as MiraFormalSkillContextTrace | null;
        return (
          trace?.schemaVersion ===
            (adaptive ? 'mira.openmaic.skill-scene-context.v2' : CONTEXT_SCHEMA) &&
          trace.profileId === profileId &&
          trace.sessionId === input.sessionId &&
          trace.stageId === input.stageId &&
          trace.sceneId === scene.id &&
          trace.sceneType === scene.type &&
          trace.phase === phase &&
          trace.contextSha256 === expected.contextSha256
        );
      });
      if (!match) throw new Error(`FORMAL_SKILL_SCENE_CONTEXT_MISSING:${scene.id}:${phase}`);
      return expected.contextSha256;
    });
    return {
      sceneId: scene.id,
      sceneType: scene.type as SceneType,
      contentContextSha256: hashes[0]!,
      actionsContextSha256: hashes[1]!,
    };
  });
  const unsigned = {
    schemaVersion: adaptive
      ? ('mira.openmaic.skill-orchestration-receipt.v2' as const)
      : ('mira.openmaic.skill-orchestration-receipt.v1' as const),
    profileId,
    status: 'succeeded' as const,
    ...(input.bundle.selectionPlan ? { selectionPlan: input.bundle.selectionPlan } : {}),
    ...reads,
    sceneContexts,
  };
  return {
    ...unsigned,
    receiptSha256: adaptive ? formalCanonicalSha256(unsigned) : digest(unsigned),
  };
}
