import type { Scene } from '@/lib/types/stage';
import type { FormalCoursewareSpec } from './mira-formal-compiled-classroom';

/** Opt-in authority for NEW requests. Never add this field to a persisted policy. */
export const MIRA_FORMAL_PLAYFUL_POLICY = {
  schemaVersion: 'mira.openmaic.playful-learning.v1',
  policyId: 'mira-primary-playful-exploration.v1',
  aiDesigned: true,
  maxQuizScenes: 2,
  lockedAssessmentPreserved: true,
  minimumReplayableGames: 1,
  threeDUsage: 'teaching_need',
} as const;

/** Explicit per-job opt-in; the v1 policy and its saved prompts remain unchanged. */
export const MIRA_FORMAL_PLAYFUL_3D_POLICY = {
  ...MIRA_FORMAL_PLAYFUL_POLICY,
  schemaVersion: 'mira.openmaic.playful-learning.v2',
  policyId: 'mira-primary-playful-3d.v2',
  threeDUsage: 'required',
  minimumThreeDScenes: 1,
} as const;
export type MiraFormalPlayfulPolicy = typeof MIRA_FORMAL_PLAYFUL_POLICY | typeof MIRA_FORMAL_PLAYFUL_3D_POLICY;

export interface MiraFormalPlayfulContext {
  policy: MiraFormalPlayfulPolicy;
  subject: FormalCoursewareSpec['course']['subject'];
  guidedQuestionIds: string[];
  independentQuestionIds: string[];
  assessmentMode?: 'objective' | 'observed';
  manualConfirmationRequired?: boolean;
  progressiveLesson?: Record<string, unknown>;
}

const START = '\nMIRA_FORMAL_PLAYFUL_CONTEXT:\n';
const END = '\nEND_MIRA_FORMAL_PLAYFUL_CONTEXT\n';
const HISTORICAL_QUIZ_RULE = '- Use between one and four quiz scenes. Distribute the four locked assessment questions across them in original order so every locked question appears exactly once.';
const PLAYFUL_QUIZ_RULE = '- Use exactly two quiz scenes: the first contains the two locked guided questions together, and the second contains the two locked independent questions together after exploration. Preserve their original order and include each exactly once.';
const object = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const canonical = (value: unknown): string => JSON.stringify(value, (_, item) =>
  object(item) ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b))) : item);
function fail(reason: string): never { throw new Error(`FORMAL_PLAYFUL_${reason}`); }

/** Missing means historical; a malformed opt-in must never silently downgrade. */
export function isMiraFormalPlayfulPolicy(value: unknown): value is MiraFormalPlayfulPolicy {
  return [MIRA_FORMAL_PLAYFUL_POLICY, MIRA_FORMAL_PLAYFUL_3D_POLICY]
    .some(policy => canonical(value) === canonical(policy));
}

export function formalPlayfulContext(
  creationPolicy: unknown,
  spec: Pick<FormalCoursewareSpec, 'course' | 'guided' | 'independent' | 'assessmentMode' | 'progressiveLesson'>,
): MiraFormalPlayfulContext | undefined {
  if (!object(creationPolicy) || !Object.hasOwn(creationPolicy, 'playfulLearningPolicy'))
    return undefined;
  if (!isMiraFormalPlayfulPolicy(creationPolicy.playfulLearningPolicy)) fail('POLICY_INVALID');
  const context = {
    policy: creationPolicy.playfulLearningPolicy,
    subject: spec.course.subject,
    guidedQuestionIds: spec.guided.map(question => question.id),
    independentQuestionIds: spec.independent.map(question => question.id),
    ...(spec.progressiveLesson ? { progressiveLesson: spec.progressiveLesson,
      assessmentMode: spec.assessmentMode, manualConfirmationRequired: spec.assessmentMode === 'observed' } : {}),
  };
  assertContext(context);
  return context;
}

function assertContext(value: unknown): asserts value is MiraFormalPlayfulContext {
  const progressive = object(value) && object(value.progressiveLesson);
  if (!object(value) || Object.keys(value).sort().join(',') !== (progressive
    ? 'assessmentMode,guidedQuestionIds,independentQuestionIds,manualConfirmationRequired,policy,progressiveLesson,subject'
    : 'guidedQuestionIds,independentQuestionIds,policy,subject')
    || !isMiraFormalPlayfulPolicy(value.policy) || !['math', 'chinese', 'english'].includes(String(value.subject)))
    fail('CONTEXT_INVALID');
  const groups = [value.guidedQuestionIds, value.independentQuestionIds];
  if (groups.some(group => !Array.isArray(group) || (!progressive && group.length !== 2)
    || group.some(id => typeof id !== 'string' || !id.trim() || id.length > 128))
    || new Set(groups.flat()).size !== groups.flat().length) fail('LOCKED_QUESTION_GROUPS_INVALID');
  if (progressive && ((value.progressiveLesson as Record<string, unknown>).schemaVersion !== 'mira.learning.progressive-binding.v1'
    || !['objective', 'observed'].includes(String(value.assessmentMode))
    || value.manualConfirmationRequired !== (value.assessmentMode === 'observed')
    || (value.assessmentMode === 'observed' ? groups.flat().length !== 0
      : (groups[0] as unknown[]).length < 1 || (groups[0] as unknown[]).length > 4
        || (groups[1] as unknown[]).length < 5 || (groups[1] as unknown[]).length > 10))) fail('LOCKED_QUESTION_GROUPS_INVALID');
}

function progressiveInstructions(text: string, context: MiraFormalPlayfulContext): string {
  if (!context.progressiveLesson) return text;
  // Prompts contain frozen one-line JSON payloads. Rewrite instruction prose only.
  const payloads: string[] = [];
  text = text.replace(/^[ \t]*[\[{].*$/gm, line => {
    try { JSON.parse(line); } catch { return line; }
    return `MIRA_FROZEN_PROGRESSIVE_PAYLOAD_${payloads.push(line) - 1}`;
  });
  if (context.assessmentMode === 'observed') {
    text = text
      .replaceAll(HISTORICAL_QUIZ_RULE, '- This is an observed performance lesson: create no quiz scenes or scored questions.')
      .replaceAll(PLAYFUL_QUIZ_RULE, '- This is an observed performance lesson: create no quiz scenes or scored questions.')
      .replace(/Preserve all FOUR locked assessment questions[\s\S]*?sole scoring\/progress authority\./u,
        'Create demonstrated practice followed by an independent performance using the exact observation criteria. A parent or teacher confirms actual ability separately. No quiz, automatic score, or mastery claim is permitted. The game supplies practice feedback only, with scoring:{correctPoints:0}, no game.questions, rewards or completion events.')
      .replaceAll('one slide, one quiz and one interactive scene', 'one slide and one interactive scene')
      .replace(/Keep the four locked question IDs[^\n]*/u,
        'This observed lesson has no questions or quiz scenes. Present its exact independent performance criteria after practice. Do not emit automatic scores or mastery.')
      .replace('the guided pair together after exploration and independent pair together later, with all four locked questions unchanged',
        'guided performance after exploration and an independent attempt at the exact registered observation criteria later, with no quiz or automatic score')
      .replaceAll('Preserve all four locked questions, grouped quizzes and all original quality/audio gates.',
        'Preserve the exact observation criteria and all original quality/audio gates; this observed lesson has no quiz or automatic score.');
  } else {
    text = text.replaceAll('all FOUR locked assessment questions', 'all locked assessment questions')
      .replaceAll('four locked', 'registered locked')
      .replaceAll('the two locked guided questions', 'all locked guided questions')
      .replaceAll('the two locked independent questions', 'all locked independent questions')
      .replaceAll('guided pair', 'guided group').replaceAll('independent pair', 'independent group')
      .replaceAll('assigned pair', 'assigned group').replaceAll('four-question backend contract', 'registered lesson backend contract');
  }
  return text.replace(/^MIRA_FROZEN_PROGRESSIVE_PAYLOAD_(\d+)$/gm,
    (_, index: string) => payloads[Number(index)]);
}

/** Exact old bytes are returned unless the new request explicitly opted in. */
export function withMiraFormalPlayfulInstructions(
  originalPrompt: string,
  context: MiraFormalPlayfulContext | undefined,
): string {
  if (!context) return originalPrompt;
  assertContext(context);
  if (originalPrompt.includes(START) || originalPrompt.split(HISTORICAL_QUIZ_RULE).length !== 2)
    fail('PROMPT_CONFLICT');
  const text = originalPrompt.replace(HISTORICAL_QUIZ_RULE, PLAYFUL_QUIZ_RULE)
    + START + JSON.stringify(context) + END + `
AI-DESIGNED PLAYFUL LEARNING v1 — this job's experience requirements:
Design this course's own exploration game from its exact gradeBoundary, learning objectives,
allowed content and difficulty. You, the Pro Agent, choose the setting, rules, manipulable objects,
meaningful states and feedback. No fixed lesson template, predefined level array, copied game,
mandatory space theme, widget rotation or extra course strand is supplied or required.

Make learning primarily a short demonstration -> learner attempt -> visible consequence ->
brief explanation -> retry loop. Exploration and hands-on play lead the lesson; a long slide
lecture followed by an exam does not meet this brief. Plan the smallest complete sequence,
respect the existing scene/time limits, and never use a percentage quota or add filler pages.
Show one short instruction at a time, a large teaching model and compact controls. Let the
teacher narrate the explanation; avoid paragraphs of duplicated on-screen narration.

Create at least one interactive scene with widgetType="game" and matching widgetConfig.type.
Choose puzzle, strategy or card for gameType; never quiz. Its self-contained HTML/JS must have
a visible child-readable goal, concise rules, meaningful learner operations, a result computed
from the manipulated teaching model, explanatory feedback, and a working restart/replay control.
The goal must require the target knowledge: unrelated clicking, a timer, a counter, a reward
animation, a choice that reveals a canned answer, or decorative 3D is not a learning game.
Allow mistakes, explain the observed consequence gently, and let the learner try again.
Use the existing multistate interaction plan and real pointer/touch probes to prove distinct
model states and reset. Include a path toward the goal and a recoverable unsuccessful attempt
in the generated verification states. Goal/rules are learner-visible, not just metadata.
Pass these concrete game requirements in generate_scene briefs for BOTH content and actions,
then read back and repair the actual HTML, controls and narration before quality review.

Preserve all FOUR locked assessment questions, wording, IDs, types and options exactly.
Group guidedQuestionIds in one guided quiz scene after the learner has tried the model;
group independentQuestionIds in one later independent quiz scene to close the learning check.
Do not spread them over four quiz pages, merge the two groups, duplicate them inside the game,
remove guided questions, or describe this as fewer scored questions. Game exploration adds no
new assessment items: omit game.questions and never disguise extra quizzes as a game.
Game feedback is local practice feedback only; it must not award official points, mastery,
rewards, completion or runtime events. If game widgetConfig requires scoring, use
scoring:{correctPoints:0}, omit bonuses/achievements, and show task feedback rather than points.
The existing four-question backend contract remains the sole scoring/progress authority.

For a mathematics brief whose actual allowed content and learning objectives teach quantities,
grouping, fractions, ratios or percentages, create at least one real manipulable 3D teaching
model inside the game or a supporting visualization3d scene. Even a scalar ratio can be made
observable through selectable/grouped objects: provide meaningful rotate, select and
split/regroup operations tied to that objective. The Agent chooses the representation and
rules from the brief, not from a fixed course title or a prewritten game/level list.
Use real geometry, camera/projection and state-linked quantities with learner controls.
Do not introduce volume formulas, advanced solids or other unlisted prerequisites just
because the representation has depth. The taught concept stays within the exact boundary.
For other mathematics, use 3D when depth, construction or decomposition improves the specific
objective; do not force it onto every mathematical topic.
A CSS tilted card, static rendered planet, spinning decoration or camera-only orbit is not
meaningful 3D. Use available supported rendering dependencies and a readable recovery state;
do not invent CDN URLs or require network assets that the course cannot load.
For language and concepts better served by 2D arrangements, use a clear 2D game; no compulsory
3D for Chinese/English. State the teaching reason for the representation in the private brief.
Keep the existing independently verified numeric diagram when that mechanism requires it:
3D supplements it and never replaces its exact geometry, quantities or assessment evidence.

AUTHORITY: this policy narrows quiz page count and requires a genuine game; the remaining
widget choices stay adaptive. Generic Skill defaults must not turn it back into a quiz game,
force a widget roster or add questions. Grade, difficulty, locked question groups, research,
roster, audio, interaction/visual quality and all existing publication gates remain unchanged.
The game label alone proves nothing: the actual model, goal, controls, feedback, replay and
teaching chain must pass the existing independent semantic and rendered interaction reviews.
`;
  return requiredThreeDInstructions(text, context);
}

function requiredThreeDInstructions(text: string, context: MiraFormalPlayfulContext): string {
  if (context.policy.threeDUsage !== 'required') return progressiveInstructions(text, context);
  const result = text
    .replace('For language and concepts better served by 2D arrangements, use a clear 2D game; no compulsory\n3D for Chinese/English. State the teaching reason for the representation in the private brief.',
      'This explicit v2 job requires educational 3D for its language or mathematics objective.')
    .replace('Other math and language choose 2D/3D for teaching need; language does not require 3D.',
      'This explicit v2 job requires educational 3D for every subject.')
    .replace('Language does not require 3D.', 'This explicit v2 job requires educational 3D for language too.')
    + `\nEXPLICIT 3D AND GAME REQUIREMENTS v2:\nThis job must contain BOTH a separate interactive visualization3d page and a separate interactive game page. Neither may be omitted or replaced by the other. Use real geometry, camera/projection and learner operations that change the teaching state; a tilted card, decorative spinning object or orbit-only view fails. For language, manipulate characters, actions, objects or events in a concrete scene and synchronise the visible situation, time cue and correct English/Chinese expression with the state. Explain why each change expresses the locked objective without adding grammar outside the frozen boundary. The AI chooses the setting and mechanics. In the 3D page pass widgetType=visualization3d and matching widgetConfig.type; in the game page pass widgetType=game with the existing no-scoring rules. Both pages need visible controls and reset; the game additionally needs a knowledge-dependent goal, computed success/failure, explanation, retry and replay. Verify at least three meaningful states using pointer and touch. Independent review must reject absent or merely decorative 3D, absent game or unplayable controls using actual rendered evidence. Preserve all four locked questions, grouped quizzes and all original quality/audio gates.\n`;
  return progressiveInstructions(result, context);
}

/** Only the frozen new prompt activates new checks in the read-only review path. */
export function formalPlayfulContextFromPrompt(prompt: string): MiraFormalPlayfulContext | undefined {
  const parts = prompt.split(START);
  if (parts.length === 1) return undefined;
  if (parts.length !== 2 || parts[1].split(END).length !== 2) return fail('CONTEXT_INVALID');
  let value: unknown;
  try { value = JSON.parse(parts[1].split(END)[0]); } catch { return fail('CONTEXT_INVALID'); }
  assertContext(value);
  return value;
}

/** Versioned projection for isolated page calls; the v1 job prompt above stays frozen. */
export function formalPlayfulSceneInstructions(context: MiraFormalPlayfulContext,
  input: { sceneType: string; phase: 'content' | 'actions' }): string {
  assertContext(context);
  const text = `MIRA SERVER-OWNED PLAYFUL PAGE RULES v1\n${JSON.stringify(context)}\n` +
    `This is only the requested ${input.sceneType} page's ${input.phase} phase. Never generate extra pages or change the approved plan.\n` +
    `The server's playful policy overrides generic game/Skill defaults, including a user-template gameType=quiz or scoring=10/speedBonus=5.\n` +
    `For a game page, the AI designs a puzzle, strategy or card task from the locked learning objective. Never make a quiz game. Show a concise goal and rules, manipulable teaching objects, state-computed consequences, explanatory feedback, recoverable mistakes and working restart/replay. Keep game.questions absent; widget-config scoring is {"correctPoints":0}, with no bonuses or achievements. Local feedback must never emit official score, mastery, reward or completion events.\n` +
    `For a quantitative/grouping/fraction/ratio/percentage mathematics brief, the lesson includes real interactive 3D linked to the objective: actual geometry/projection with meaningful rotate, select and split/regroup operations. If this is its 3D/game page, implement that model rather than decorative rotation or CSS perspective. Stay within allowed content; do not introduce volume formulas or advanced solids. Preserve any independently required numeric SVG model as evidence. Other math and language choose 2D/3D for teaching need; language does not require 3D.\n` +
    `Use short visible instructions and a large model. A short demonstration leads to learner operation, observable consequence and a brief reason. In actions, narrate the actual controls and feedback in short steps; do not dictate an independent answer or describe nonexistent interaction. In content, implement the controls and computed feedback, not a static promise of a game.\n` +
    `Keep the four locked question IDs, text and options unchanged: the guided pair share one earlier quiz page, the independent pair share one later quiz page after exploration. If this is a quiz, generate only its assigned pair, hasAnswer=false and answer=[]. Never duplicate assessments in the game or add scored questions.\n` +
    `Honor the page brief's model, misconception, feedback and transition, existing multistate probes/reset, exact grade/difficulty, source attribution and all original quality rules. Planning language stays private; output only this page/phase.`;
  return requiredThreeDInstructions(text, context);
}

export const MIRA_FORMAL_PLAYFUL_REVIEW_VERSION = 'mira.formal-course-review.v5-playful-context' as const;
export function formalPlayfulReviewInstructions(context: MiraFormalPlayfulContext): string {
  assertContext(context);
  const text = `\nADDITIONAL SERVER PLAYFUL REVIEW v1:\n` +
    `Audit playfulLearning against actual persisted HTML/JS, narration, visible text and browser observations, not its self-description or game label. The AI must have designed a knowledge-dependent game with a child-readable goal and concise rules, meaningful model manipulation, state-computed result, explanatory feedback, a recoverable unsuccessful attempt and a working restart/replay. Reject disguised quizzes, click counters, canned answer reveals, extra assessment items or local rewards presented as official learning credit.\n` +
    `For math briefs teaching quantities/grouping/fractions/ratios/percentages, require an actual manipulable 3D teaching model with real geometry/projection and meaningful rotate, select and split/regroup operations linked to the locked objective. A 2D game, tilted card, decorative 3D or camera-only orbit cannot satisfy that requirement. Reject unsupported claims of 3D, missing operations and advanced volume/solid concepts outside the grade boundary. Preserve the registered numeric SVG evidence; 3D never replaces its independent quantitative check. Language does not require 3D.\n` +
    `Verify a short demonstration -> learner operation -> visible consequence -> brief explanation -> retry teaching rhythm, concise reading, the guided pair together after exploration and independent pair together later, with all four locked questions unchanged. Mark meaningful_interaction, teaching_sequence, grade_fit, language_load or assessment_alignment false as applicable when a playful requirement fails; cite actual scene evidence and a concrete repair. Never treat the metadata or this prompt as evidence of successful play.\n`;
  return requiredThreeDInstructions(text, context);
}

/** A structural guard, not a semantic or browser pass. Existing quality gates still run. */
export function assertMiraFormalPlayfulScenes(
  scenes: readonly Scene[],
  context: MiraFormalPlayfulContext | undefined,
): void {
  if (!context) return;
  assertContext(context);
  const ordered = [...scenes].sort((a, b) => a.order - b.order);
  const quizzes = ordered.filter(scene => scene.type === 'quiz');
  if (quizzes.length !== (context.assessmentMode === 'observed' ? 0 : 2)) fail('QUIZ_SCENE_COUNT');
  for (const [index, ids] of (context.assessmentMode === 'observed' ? [] : [context.guidedQuestionIds, context.independentQuestionIds]).entries()) {
    const content = quizzes[index].content;
    if (content.type !== 'quiz' || canonical(content.questions.map(question => question.id)) !== canonical(ids))
      fail('LOCKED_QUESTION_PLACEMENT');
  }
  const games = ordered.filter(scene => scene.content.type === 'interactive' && scene.content.widgetType === 'game');
  if (!games.length) fail('GAME_MISSING');
  if (context.policy.threeDUsage === 'required' && !ordered.some(scene =>
    scene.type === 'interactive' && scene.content.type === 'interactive'
    && scene.content.widgetType === 'visualization3d'
    && scene.content.widgetConfig?.type === 'visualization3d')) fail('THREE_D_MISSING');
  if (context.assessmentMode !== 'observed' && !games.some(scene => scene.order < quizzes[0].order))
    fail('EXPLORE_BEFORE_GUIDED');
  for (const scene of games) {
    if (scene.content.type !== 'interactive') continue;
    const config = scene.content.widgetConfig;
    if (!object(config) || config.type !== 'game' || !['puzzle', 'strategy', 'card'].includes(String(config.gameType))
      || (config.questions !== undefined && (!Array.isArray(config.questions) || config.questions.length > 0)))
      fail('QUIZ_DISGUISED_AS_GAME');
    const scoring = config.scoring;
    if (!object(scoring) || scoring.correctPoints !== 0 || scoring.speedBonus || scoring.comboMultiplier
      || scoring.penalty || (config.achievements !== undefined
        && (!Array.isArray(config.achievements) || config.achievements.length > 0))) fail('GAME_SCORE_AUTHORITY');
  }
}
