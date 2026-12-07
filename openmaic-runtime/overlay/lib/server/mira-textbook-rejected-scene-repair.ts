/** Local operator repair only: no HTTP route, model, audio, or publication side effects. */
import { createHash } from 'node:crypto';
import { constants, promises as fs } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { SVGPathData } from 'svg-pathdata';
import { parse, parseFragment, type DefaultTreeAdapterMap } from 'parse5';
import { validateScene } from '@openmaic/dsl';
import { PgDocumentStore, type Queryable } from '@openmaic/storage/document/pg';
import { validateAppStage } from '@/lib/document-store/validators';
import { createOwnerBoundDocumentStore, type TransactionSource } from '@/lib/persistence/owner-bound-document-store';
import { resolveRequestOwner } from './identity/resolve';
import type { Scene } from '@/lib/types/stage';
import type { CourseDocument, CourseStore } from './agent-runtime/course-tools';
import { assertTextbookContract, createTextbookAuthoringGuard, textbookCanonical, textbookDigest, textbookContractSnapshotFromFrozenFile, textbookContractFromPrompt, type MissingLockedQuizAssets } from './mira-textbook-scene-contract';
import { deriveRejectedSpeechManifest, restoreDerivedSpeech } from './mira-textbook-derived-speech-repair';
import { inspectQuizLockedQuestionReview } from './mira-textbook-quiz-locked-question-review';

type Json = Record<string, any>;
const digestBytes = (v: string | Buffer) => createHash('sha256').update(v).digest('hex');
const fail = (code: string): never => { throw new Error(`TEXTBOOK_REPAIR_${code}`); };
const check = (ok: unknown, code: string): void => { if (!ok) fail(code); };
const seal = (body: Json): Json => ({ ...body, sha256: textbookDigest(body) });
function unseal(value: Json): Json {
  const { sha256, ...body } = value;
  check(sha256 === textbookDigest(body), 'SEAL_INVALID');
  return body;
}
async function privateRead(file: string): Promise<Buffer> {
  const absolute = path.resolve(file);
  check(!(await fs.lstat(absolute)).isSymbolicLink(), 'SYMLINK_REFUSED');
  const handle = await fs.open(absolute, constants.O_RDONLY | constants.O_NOFOLLOW);
  try { check((await handle.stat()).isFile(), 'FILE_INVALID'); return await handle.readFile(); }
  finally { await handle.close(); }
}
async function immutable(file: string, value: Json): Promise<void> {
  const directory = path.dirname(file);
  let current = path.parse(directory).root;
  for (const component of directory.slice(current.length).split(path.sep)) {
    current = path.join(current, component);
    try { await fs.mkdir(current, { mode: 0o700 }); } catch (e: any) { if (e.code !== 'EEXIST') throw e; }
    const stat = await fs.lstat(current);
    check(stat.isDirectory() && !stat.isSymbolicLink(), 'PRIVATE_PATH_INVALID');
  }
  const bytes = textbookCanonical(value) + '\n';
  try {
    const handle = await fs.open(file, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
    try { await handle.writeFile(bytes); await handle.sync(); } finally { await handle.close(); }
  } catch (e: any) {
    if (e.code !== 'EEXIST') throw e;
    check((await privateRead(file)).toString() === bytes, 'IMMUTABLE_COLLISION');
  }
}
export interface RepairInput {
  jobDir: string;
  archivePath: string;
  archiveSha256: string;
  revisedHtmlPath: string;
  revisedHtmlSha256: string;
}
/** Explicit append-only recovery against a reviewed current snapshot. Archives stay immutable. */
export interface FrozenSpeechRepairInput extends RepairInput {
  expectedCurrentDocumentSha256: string;
  expectedCurrentCandidateSha256: string;
}
/** One explicitly reviewed unplanned sentence only; no automatic filtering of archive actions. */
export interface ReviewedFrozenSpeechRepairInput extends FrozenSpeechRepairInput {
  removeUnplannedSpeech: { actionId: string; expectedTextSha256: string };
}
/** Same explicit current-snapshot fences, with text derived only from the immutable rejection. */
export type DerivedSpeechRepairInput = FrozenSpeechRepairInput;
/** Current-snapshot HTML repair retaining the archive's exact cue manifest and actions. */
export type CurrentHtmlPreserveSpeechRepairInput = FrozenSpeechRepairInput;
/** One exact empty image source fill against the current saved snapshot. */
export interface CurrentHtmlRepairInput extends FrozenSpeechRepairInput {
  expectedOriginalHtmlSha256: string;
  expectedOriginalActionsSha256: string;
  imageId: string;
  replacementSrc: string;
}
/** Add only cue-derived speech, then revise one exact non-speech annotation leaf. */
export interface DerivedActionContentRepairInput {
  jobDir: string;
  archivePath: string;
  archiveSha256: string;
  expectedCurrentDocumentSha256: string;
  expectedCurrentCandidateSha256: string;
  expectedOriginalHtmlSha256: string;
  expectedOriginalActionsSha256: string;
  actionId: string;
  expectedOriginalContent: string;
  replacementContent: string;
}
export interface QuizFrozenSpeechRepairInput {
  jobDir: string;
  archivePath: string;
  archiveSha256: string;
  expectedCurrentDocumentSha256: string;
  expectedCurrentCandidateSha256: string;
}
/** Review only one exact locked-question speech leaf and an optional leaking reference image. */
export interface QuizLockedQuestionReviewInput extends QuizFrozenSpeechRepairInput {
  revisedScenePath: string;
  revisedSceneSha256: string;
}
export interface RepairEnvironment {
  pool: TransactionSource;
  /** Existing Native data directory, never an arbitrary public media directory. */
  dataDir: string;
}
/** Missing rejected quiz only: keys are question IDs, values are complete optionVisuals maps. */
export interface QuizRepairInput {
  jobDir: string;
  archivePath: string;
  archiveSha256: string;
  revisedOptionVisualsPath: string;
  revisedOptionVisualsSha256: string;
}
/** Missing rejected quiz only: restore one frozen question's target and option pictures. */
export interface QuizPicturesRepairInput {
  jobDir: string;
  archivePath: string;
  archiveSha256: string;
  questionId: string;
  picturesPath: string;
  picturesSha256: string;
}
/** Missing rejected slide only: append pure shapes/images and optional speech-bound spotlights. */
export interface SlideRepairInput {
  jobDir: string;
  archivePath: string;
  archiveSha256: string;
  appendElementsPath: string;
  appendElementsSha256: string;
}
/** Missing rejected slide, appended against an explicit current document/candidate pair. */
export interface CurrentSlideRepairInput extends SlideRepairInput {
  expectedCurrentDocumentSha256: string;
  expectedCurrentCandidateSha256: string;
}
type RejectedRepairInput = RepairInput | FrozenSpeechRepairInput | ReviewedFrozenSpeechRepairInput | CurrentHtmlRepairInput | DerivedActionContentRepairInput | QuizFrozenSpeechRepairInput | QuizLockedQuestionReviewInput | QuizRepairInput | QuizPicturesRepairInput | SlideRepairInput | CurrentSlideRepairInput;
type RejectedRepairMode = 'html' | 'html-current' | 'html-current-preserve-speech' | 'html-derived-speech' | 'derived-action-content' | 'html-frozen-speech' | 'html-reviewed-frozen-speech' | 'quiz-frozen-speech' | 'quiz-locked-question-review' | 'quiz' | 'quiz-pictures' | 'slide' | 'slide-current';
const rejectedContract = (mode: RejectedRepairMode) => mode === 'html'
  ? { plan: 'mira.textbook.rejected-scene-repair-plan.v1', receipt: 'mira.textbook.rejected-scene-repair-receipt.v1', directory: 'textbook-rejected-scene-repairs' }
  : mode === 'html-current'
    ? { plan: 'mira.textbook.rejected-current-html-repair-plan.v1', receipt: 'mira.textbook.rejected-current-html-repair-receipt.v1', directory: 'textbook-rejected-current-html-repairs' }
  : mode === 'html-current-preserve-speech'
    ? { plan: 'mira.textbook.rejected-current-html-preserve-speech-repair-plan.v1', receipt: 'mira.textbook.rejected-current-html-preserve-speech-repair-receipt.v1', directory: 'textbook-rejected-current-html-preserve-speech-repairs' }
  : mode === 'html-derived-speech'
    ? { plan: 'mira.textbook.rejected-derived-speech-repair-plan.v1', receipt: 'mira.textbook.rejected-derived-speech-repair-receipt.v1', directory: 'textbook-rejected-derived-speech-repairs' }
  : mode === 'derived-action-content'
    ? { plan: 'mira.textbook.rejected-derived-action-content-repair-plan.v1', receipt: 'mira.textbook.rejected-derived-action-content-repair-receipt.v1', directory: 'textbook-rejected-derived-action-content-repairs' }
  : mode === 'html-reviewed-frozen-speech'
    ? { plan: 'mira.textbook.rejected-reviewed-frozen-speech-repair-plan.v1', receipt: 'mira.textbook.rejected-reviewed-frozen-speech-repair-receipt.v1', directory: 'textbook-rejected-reviewed-frozen-speech-repairs' }
  : mode === 'html-frozen-speech'
    ? { plan: 'mira.textbook.rejected-frozen-speech-repair-plan.v1', receipt: 'mira.textbook.rejected-frozen-speech-repair-receipt.v1', directory: 'textbook-rejected-frozen-speech-repairs' }
  : mode === 'quiz-frozen-speech'
    ? { plan: 'mira.textbook.rejected-quiz-frozen-speech-repair-plan.v1', receipt: 'mira.textbook.rejected-quiz-frozen-speech-repair-receipt.v1', directory: 'textbook-rejected-quiz-frozen-speech-repairs' }
  : mode === 'quiz-locked-question-review'
    ? { plan: 'mira.textbook.rejected-quiz-locked-question-review-plan.v1', receipt: 'mira.textbook.rejected-quiz-locked-question-review-receipt.v1', directory: 'textbook-rejected-quiz-locked-question-reviews' }
  : mode === 'quiz'
    ? { plan: 'mira.textbook.rejected-quiz-visual-repair-plan.v1', receipt: 'mira.textbook.rejected-quiz-visual-repair-receipt.v1', directory: 'textbook-rejected-quiz-visual-repairs' }
    : mode === 'quiz-pictures'
      ? { plan: 'mira.textbook.rejected-quiz-pictures-repair-plan.v1', receipt: 'mira.textbook.rejected-quiz-pictures-repair-receipt.v1', directory: 'textbook-rejected-quiz-pictures-repairs' }
    : mode === 'slide-current'
      ? { plan: 'mira.textbook.rejected-current-slide-additions-repair-plan.v1', receipt: 'mira.textbook.rejected-current-slide-additions-repair-receipt.v1', directory: 'textbook-rejected-current-slide-additions-repairs' }
    : { plan: 'mira.textbook.rejected-slide-additions-repair-plan.v1', receipt: 'mira.textbook.rejected-slide-additions-repair-receipt.v1', directory: 'textbook-rejected-slide-additions-repairs' };
const jsonObject = (value: unknown): value is Json => !!value && typeof value === 'object' && !Array.isArray(value);
const solidColor = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const safeId = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(v);
async function revisedSlide(scene: Json, input: SlideRepairInput) {
  check(scene.type === 'slide' && scene.content?.type === 'slide' && jsonObject(scene.content.canvas) && Array.isArray(scene.content.canvas.elements), 'SLIDE_ONLY');
  const canvas = scene.content.canvas;
  const width = canvas.viewportSize, height = width * canvas.viewportRatio;
  check(Number.isFinite(width) && width > 0 && Number.isFinite(height) && height > 0, 'SLIDE_CANVAS');
  const bytes = await privateRead(input.appendElementsPath);
  check(digestBytes(bytes) === input.appendElementsSha256 && bytes.length > 0 && bytes.length <= 1024 * 1024, 'SLIDE_ADDITIONS_SHA');
  let parsed: unknown;
  try { parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); }
  catch { fail('SLIDE_ADDITIONS_JSON'); }
  check(jsonObject(parsed) && Object.keys(parsed).every(k => ['elements', 'spotlightBeforeSpeech'].includes(k)), 'SLIDE_ADDITIONS_SHAPE');
  const additions = parsed as Json;
  check(Array.isArray(additions.elements) && additions.elements.length > 0 && additions.elements.length <= 128, 'SLIDE_ELEMENTS');
  const ids = new Set(canvas.elements.map((e: Json) => e.id));
  check(ids.size === canvas.elements.length, 'SLIDE_ELEMENT_IDS');
  const shapes = new Map<string, Json>();
  for (const e of additions.elements) {
    check(jsonObject(e) && ['shape', 'image'].includes(e.type), 'SLIDE_ELEMENT_TYPE');
    const allowed = e.type === 'shape'
      ? ['id', 'type', 'left', 'top', 'width', 'height', 'rotate', 'fixedRatio', 'viewBox', 'path', 'fill', 'outline']
      : ['id', 'type', 'left', 'top', 'width', 'height', 'rotate', 'fixedRatio', 'src'];
    check(Object.keys(e).every(k => allowed.includes(k)), 'SLIDE_ELEMENT_FIELDS');
    check(safeId(e.id) && !ids.has(e.id), 'SLIDE_ELEMENT_IDS'); ids.add(e.id);
    check(['left', 'top', 'width', 'height', 'rotate'].every(k => Number.isFinite(e[k])) && e.rotate === 0 && e.left >= 0 && e.top >= 0 && e.width > 0 && e.height > 0 && e.left + e.width <= width && e.top + e.height <= height, 'SLIDE_ELEMENT_BOUNDS');
    if (e.type === 'image') {
      // Only exact local PNG references; the unchanged guard proves the binding and physical bytes.
      check(typeof e.src === 'string' && e.src.startsWith(`/api/classroom-media/${scene.stageId}/media/`) && /^\/api\/classroom-media\/[A-Za-z0-9_-]+\/media\/[A-Za-z0-9_.-]+\.png$/.test(e.src), 'SLIDE_IMAGE_SOURCE');
    } else {
      check(Array.isArray(e.viewBox) && e.viewBox.length === 2 && e.viewBox.every((v: unknown) => typeof v === 'number' && Number.isFinite(v) && v > 0), 'SLIDE_SHAPE_VIEWBOX');
      check(typeof e.path === 'string' && e.path.length > 0 && e.path.length <= 100000 && /^[MmLlHhVvCcSsQqTtAaZz0-9eE+.,\s-]+$/.test(e.path), 'SLIDE_SHAPE_PATH');
      let bounds;
      try { bounds = new SVGPathData(e.path).getBounds(); } catch { fail('SLIDE_SHAPE_PATH'); }
      check(bounds && [bounds.minX, bounds.minY, bounds.maxX, bounds.maxY].every(Number.isFinite) && bounds.minX >= 0 && bounds.minY >= 0 && bounds.maxX <= e.viewBox[0] && bounds.maxY <= e.viewBox[1] && (bounds.maxX > bounds.minX || bounds.maxY > bounds.minY), 'SLIDE_SHAPE_BOUNDS');
      check(e.fill === 'none' || solidColor(e.fill), 'SLIDE_SHAPE_COLOR');
      if (e.outline !== undefined) check(jsonObject(e.outline) && Object.keys(e.outline).every(k => ['width', 'color', 'style'].includes(k)) && typeof e.outline.width === 'number' && Number.isFinite(e.outline.width) && e.outline.width > 0 && solidColor(e.outline.color) && (e.outline.style === undefined || e.outline.style === 'solid'), 'SLIDE_SHAPE_OUTLINE');
      check(e.fill !== 'none' || e.outline !== undefined, 'SLIDE_SHAPE_INVISIBLE');
      shapes.set(e.id, e);
    }
  }
  const bindings = additions.spotlightBeforeSpeech ?? [];
  check(Array.isArray(bindings) && bindings.length <= additions.elements.length, 'SLIDE_SPOTLIGHT_BINDINGS');
  const actions = scene.actions ?? [], actionIds = new Set(actions.map((a: Json) => a.id));
  check(Array.isArray(actions) && actionIds.size === actions.length, 'SLIDE_ACTION_IDS');
  const before = new Map<string, Json>();
  for (const b of bindings) {
    check(jsonObject(b) && Object.keys(b).sort().join(',') === 'elementId,speechId' && safeId(b.speechId) && safeId(b.elementId) && !before.has(b.speechId), 'SLIDE_SPOTLIGHT_BINDING');
    check(actions.some((a: Json) => a.id === b.speechId && a.type === 'speech'), 'SLIDE_SPOTLIGHT_SPEECH');
    const target = shapes.get(b.elementId);
    check(target && target.width >= 48 && target.height >= 48, 'SLIDE_SPOTLIGHT_TARGET');
    const id = `slide-repair-spotlight-${textbookDigest({ sceneId: scene.id, speechId: b.speechId, elementId: b.elementId }).slice(0, 32)}`;
    check(!actionIds.has(id), 'SLIDE_ACTION_IDS'); actionIds.add(id);
    before.set(b.speechId, { id, type: 'spotlight', elementId: b.elementId });
  }
  const revised = structuredClone(scene);
  revised.content.canvas.elements.push(...structuredClone(additions.elements));
  if (before.size) revised.actions = actions.flatMap((a: Json) => before.has(a.id) ? [before.get(a.id), a] : [a]);
  return revised;
}
async function revisedQuiz(scene: Json, input: QuizRepairInput) {
  check(scene.type === 'quiz' && scene.content?.type === 'quiz' && Array.isArray(scene.content.questions) && scene.content.questions.length > 0, 'QUIZ_ONLY');
  const questions = scene.content.questions as Json[];
  check(questions.every(q => jsonObject(q) && typeof q.id === 'string' && q.id.length > 0) && new Set(questions.map(q => q.id)).size === questions.length, 'QUIZ_QUESTION_IDS');
  const bytes = await privateRead(input.revisedOptionVisualsPath);
  check(digestBytes(bytes) === input.revisedOptionVisualsSha256 && bytes.length > 0 && bytes.length <= 1024 * 1024, 'QUIZ_VISUALS_SHA');
  let replacements: unknown;
  try { replacements = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); }
  catch { fail('QUIZ_VISUALS_JSON'); }
  check(jsonObject(replacements) && Object.keys(replacements).length > 0, 'QUIZ_VISUALS_SHAPE');
  const map = replacements as Json;
  const revised = structuredClone(scene);
  for (const [id, visuals] of Object.entries(map)) {
    const question = revised.content.questions.find((q: Json) => q.id === id);
    check(question && jsonObject(visuals), 'QUIZ_VISUALS_QUESTION');
    check(Array.isArray(question.options) && Object.keys(visuals).sort().join('\0') === question.options.map((o: Json) => o.value).sort().join('\0'), 'QUIZ_VISUALS_OPTIONS');
    for (const visual of Object.values(visuals)) {
      check(jsonObject(visual) && Object.keys(visual).sort().join(',') === 'alt,kind,src' && visual.kind === 'image' && typeof visual.src === 'string' && visual.src.length > 0 && typeof visual.alt === 'string' && visual.alt.trim().length > 0, 'QUIZ_VISUALS_IMAGE');
    }
    // Never accept a whole question/scene override. The archived identities,
    // answers, speech, timestamps and every other leaf are retained verbatim.
    question.optionVisuals = structuredClone(visuals);
  }
  check(textbookDigest(revised) !== textbookDigest(scene), 'NO_CHANGE');
  return revised;
}
async function revisedQuizPictures(scene: Json, input: QuizPicturesRepairInput) {
  check(scene.type === 'quiz' && scene.content?.type === 'quiz' && Array.isArray(scene.content.questions) && scene.content.questions.length > 0, 'QUIZ_ONLY');
  const questions = scene.content.questions as Json[];
  check(questions.every(q => jsonObject(q) && typeof q.id === 'string' && q.id.length > 0) && new Set(questions.map(q => q.id)).size === questions.length, 'QUIZ_QUESTION_IDS');
  check(typeof input.questionId === 'string' && questions.some(q => q.id === input.questionId), 'QUIZ_PICTURES_QUESTION');
  const bytes = await privateRead(input.picturesPath);
  check(digestBytes(bytes) === input.picturesSha256 && bytes.length > 0 && bytes.length <= 1024 * 1024, 'QUIZ_PICTURES_SHA');
  let parsed: unknown;
  try { parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); }
  catch { fail('QUIZ_PICTURES_JSON'); }
  check(jsonObject(parsed) && Object.keys(parsed).sort().join(',') === 'optionVisuals,visual', 'QUIZ_PICTURES_SHAPE');
  const pictures = parsed as Json, question = questions.find(q => q.id === input.questionId)!;
  check(jsonObject(pictures.optionVisuals) && Array.isArray(question.options) && question.options.length > 0 && Object.keys(pictures.optionVisuals).sort().join('\0') === question.options.map((o: Json) => o.value).sort().join('\0'), 'QUIZ_PICTURES_OPTIONS');
  for (const visual of [pictures.visual, ...Object.values(pictures.optionVisuals)]) {
    check(jsonObject(visual) && Object.keys(visual).sort().join(',') === 'alt,kind,src' && visual.kind === 'image' && typeof visual.src === 'string' && typeof visual.alt === 'string' && visual.alt.trim().length > 0, 'QUIZ_PICTURES_IMAGE');
    check(visual.src.startsWith(`/api/classroom-media/${scene.stageId}/media/`) && /^\/api\/classroom-media\/[A-Za-z0-9_-]+\/media\/[A-Za-z0-9_.-]+\.png$/.test(visual.src), 'QUIZ_PICTURES_SOURCE');
  }
  const revised = structuredClone(scene), target = revised.content.questions.find((q: Json) => q.id === input.questionId);
  // Only these two leaves change; the original question, answers, actions and
  // every other question stay exact. The real guard proves frozen asset keys
  // and physical file hashes again in both prepare and transactional run.
  target.visual = structuredClone(pictures.visual);
  target.optionVisuals = structuredClone(pictures.optionVisuals);
  check(textbookDigest(revised) !== textbookDigest(scene), 'NO_CHANGE');
  return revised;
}
/** Add only absent frozen sentences. Every original action remains an exact ordered subsequence. */
function restoreMissingFrozenSpeech(scene: Json, revised: Json, frozenFile: Json): void {
  const page = textbookContractSnapshotFromFrozenFile(frozenFile).contract?.pagePlan?.[scene.order - 1];
  check(page?.page === scene.order && ['interactive', 'quiz'].includes(page.type) && page.type === scene.type && page.title === scene.title, 'FROZEN_SPEECH_PAGE');
  const plan: Json[] = page.speechPlan, cues: Json[] = page.cueSpeechMap;
  check(Array.isArray(plan) && plan.length > 0 && plan.length <= 256 &&
    plan.every(p => jsonObject(p) && safeId(p.actionId) && typeof p.text === 'string' && p.text.trim().length > 0) &&
    new Set(plan.map(p => p.actionId)).size === plan.length && new Set(plan.map(p => p.text)).size === plan.length, 'FROZEN_SPEECH_PLAN');
  if (page.type === 'interactive') {
    check(Array.isArray(cues) && cues.length === plan.length && cues.every(c => jsonObject(c) && safeId(c.cueId)) &&
      new Set(cues.map(c => c.cueId)).size === cues.length &&
      cues.every(c => plan.some(p => p.actionId === c.actionId && p.text === c.text)) &&
      new Set(cues.map(c => c.actionId)).size === cues.length, 'FROZEN_SPEECH_CUES');
  } else {
    const locks = textbookContractSnapshotFromFrozenFile(frozenFile).contract?.lockedAssessments;
    const ids = page.questionIds, guidance = page.narrationGuidance ?? [];
    check(Array.isArray(ids) && ids.length > 0 && Array.isArray(locks) && Array.isArray(guidance), 'FROZEN_QUIZ_SPEECH_PLAN');
    const questions: Json[] = ids.map((id: string) => locks.find((q: Json) => q.id === id && q.page === scene.order));
    check(questions.every(q => q && typeof q.question === 'string') &&
      questions.every(q => plan.filter(p => p.text === q.question).length === 1) &&
      plan.every(p => questions.some(q => q.question === p.text) || guidance.includes(p.text)) &&
      plan.every(p => !questions.some(q => q.analysis === p.text)), 'FROZEN_QUIZ_SPEECH_PLAN');
  }
  const actions: Json[] = scene.actions;
  check(Array.isArray(actions) && actions.every(a => jsonObject(a) && safeId(a.id)) &&
    new Set(actions.map(a => a.id)).size === actions.length, 'FROZEN_SPEECH_ACTIONS');
  check(actions.every(a => !['audioId', 'audioUrl', 'audioMetadata'].some(k => k in a)), 'FROZEN_SPEECH_AUDIO_PRESENT');
  const indexes = actions.filter(a => a.type === 'speech').map(a => plan.findIndex(p => p.text === a.text));
  check(indexes.length > 0 && indexes.every((n, i) => n >= 0 && (i === 0 || n > indexes[i - 1])), 'FROZEN_SPEECH_NOT_ORDERED_SUBSET');
  const existing = new Set(actions.map(a => a.id)), present = new Set(indexes);
  check(plan.every((p, i) => present.has(i) || !existing.has(p.actionId)), 'FROZEN_SPEECH_ID_COLLISION');
  const completed: Json[] = [];
  let cursor = 0;
  const add = (i: number) => completed.push({ id: plan[i].actionId, type: 'speech', text: plan[i].text });
  for (const action of actions) {
    if (action.type === 'speech') {
      const i = plan.findIndex(p => p.text === action.text);
      while (cursor < i) add(cursor++);
      cursor = i + 1;
    }
    completed.push(structuredClone(action));
  }
  while (cursor < plan.length) add(cursor++);
  revised.actions = completed;
}


/** Remove exactly one declared non-frozen speech; all other original actions remain unchanged. */
function restoreReviewedFrozenSpeech(scene: Json, revised: Json, frozenFile: Json, input: ReviewedFrozenSpeechRepairInput): Json {
  const page = textbookContractSnapshotFromFrozenFile(frozenFile).contract?.pagePlan?.[scene.order - 1];
  check(page?.page === scene.order && page.type === 'interactive' && scene.type === page.type && page.title === scene.title && Array.isArray(page.speechPlan), 'FROZEN_SPEECH_PAGE');
  const actions: Json[] = scene.actions;
  check(Array.isArray(actions) && actions.every(a => jsonObject(a) && safeId(a.id)) && new Set(actions.map(a => a.id)).size === actions.length, 'FROZEN_SPEECH_ACTIONS');
  // Inspect the unmodified archive, so removal cannot hide any existing audio binding.
  check(actions.every(a => !['audioId', 'audioUrl', 'audioMetadata'].some(k => k in a)), 'FROZEN_SPEECH_AUDIO_PRESENT');
  const removal = input.removeUnplannedSpeech;
  check(jsonObject(removal) && Object.keys(removal).sort().join(',') === 'actionId,expectedTextSha256' && safeId(removal.actionId) && typeof removal.expectedTextSha256 === 'string' && /^[a-f0-9]{64}$/.test(removal.expectedTextSha256), 'REVIEWED_SPEECH_REMOVAL_INPUT');
  const index = actions.findIndex(a => a.id === removal.actionId);
  check(index >= 0, 'REVIEWED_SPEECH_REMOVAL_ACTION');
  const removed = actions[index];
  check(removed.type === 'speech' && Object.keys(removed).sort().join(',') === 'id,text,type' && typeof removed.text === 'string' && removed.text.trim().length > 0, 'REVIEWED_SPEECH_REMOVAL_ACTION');
  check(digestBytes(removed.text) === removal.expectedTextSha256, 'REVIEWED_SPEECH_REMOVAL_TEXT_SHA');
  check(page.speechPlan.every((p: Json) => jsonObject(p) && safeId(p.actionId) && typeof p.text === 'string'), 'FROZEN_SPEECH_PLAN');
  check(!page.speechPlan.some((p: Json) => p.actionId === removed.id), 'REVIEWED_SPEECH_REMOVAL_FROZEN_ID');
  const frozenTexts = new Set(page.speechPlan.map((p: Json) => p.text));
  check(!frozenTexts.has(removed.text), 'REVIEWED_SPEECH_REMOVAL_FROZEN');
  const unplanned = actions.filter(a => a.type === 'speech' && !frozenTexts.has(a.text));
  check(unplanned.length === 1 && unplanned[0].id === removal.actionId, 'REVIEWED_SPEECH_REMOVAL_COUNT');
  const retained = { ...scene, actions: actions.filter((_, i) => i !== index) };
  restoreMissingFrozenSpeech(retained, revised, frozenFile);
  return { actionId: removed.id, originalIndex: index, text: removed.text, textSha256: digestBytes(removed.text), actionSha256: textbookDigest(removed), originalActionsSha256: textbookDigest(actions), retainedActionsSha256: textbookDigest(retained.actions) };
}

type HtmlWitness = {
  cueManifestSha256: string;
  cueTextSetSha256: string;
  scriptBodiesSha256: string;
  mediaUrlSetSha256: string;
};
function htmlWitness(html: string): HtmlWitness {
  const scripts: Json[] = [], cuePayloads: Json[] = [];
  const visit = (node: DefaultTreeAdapterMap['node']) => {
    if ('tagName' in node) {
      const attrs = Object.fromEntries(node.attrs.map(a => [a.name, a.value]));
      if (node.tagName === 'script') {
        const body = node.childNodes.map(child => 'value' in child ? child.value : '').join('');
        scripts.push({ attrs, body });
        if (attrs.id === 'mira-narration-cues') {
          let payload: unknown;
          try { payload = JSON.parse(body); } catch { fail('HTML_CUE_JSON'); }
          check(jsonObject(payload) && payload.schemaVersion === 'mira.interactive.narration-cues.v1' && Array.isArray(payload.cues), 'HTML_CUE_SCHEMA');
          cuePayloads.push(payload as Json);
        }
      }
    }
    if ('childNodes' in node) for (const child of node.childNodes) visit(child);
  };
  visit(parse(html));
  check(cuePayloads.length === 1, 'HTML_CUE_CONTAINER');
  const cues = cuePayloads[0].cues;
  check(cues.every((cue: unknown) => jsonObject(cue) && safeId(cue.id) && typeof cue.text === 'string' && cue.text === cue.text.trim() && cue.text.length > 0), 'HTML_CUE_ITEMS');
  const mediaUrls = [...new Set(html.match(/\/api\/classroom-media\/[A-Za-z0-9_-]+\/media\/[A-Za-z0-9_.-]+\.png/g) ?? [])].sort();
  return {
    cueManifestSha256: digestBytes(textbookCanonical(cuePayloads[0])),
    cueTextSetSha256: digestBytes(textbookCanonical([...new Set(cues.map((cue: Json) => cue.text))].sort())),
    scriptBodiesSha256: digestBytes(textbookCanonical(scripts)),
    mediaUrlSetSha256: digestBytes(textbookCanonical(mediaUrls)),
  };
}

function staticCueBlock(html: string) {
  const document = parse(html, { sourceCodeLocationInfo: true }) as any, blocks: any[] = [];
  const visit = (node: any) => {
    if (node.tagName === 'script') {
      const attrs = Object.fromEntries((node.attrs ?? []).map((attr: any) => [attr.name, attr.value]));
      if (attrs.id === 'mira-narration-cues') blocks.push({ node, attrs });
    }
    for (const child of node.childNodes ?? []) visit(child);
  };
  visit(document);
  check(blocks.length === 1 && blocks[0].attrs.type === 'application/json' && !blocks[0].attrs.src, 'ACTION_CONTENT_CUE_CONTAINER');
  const node = blocks[0].node, startOffset = node.sourceCodeLocation?.startTag?.endOffset, endOffset = node.sourceCodeLocation?.endTag?.startOffset;
  check(Number.isInteger(startOffset) && Number.isInteger(endOffset) && endOffset >= startOffset, 'ACTION_CONTENT_CUE_LOCATION');
  let payload: unknown;
  try { payload = JSON.parse(html.slice(startOffset, endOffset)); } catch { fail('ACTION_CONTENT_CUE_JSON'); }
  check(jsonObject(payload) && Object.keys(payload).sort().join(',') === 'cues,schemaVersion' && payload.schemaVersion === 'mira.interactive.narration-cues.v1' && Array.isArray(payload.cues), 'ACTION_CONTENT_CUE_SCHEMA');
  const parsed = payload as Json, cues = parsed.cues as Json[];
  check(cues.length > 0 && cues.every(cue => jsonObject(cue) && Object.keys(cue).sort().join(',') === 'id,text' && safeId(cue.id) && typeof cue.text === 'string' && cue.text === cue.text.trim() && cue.text.length > 0) && new Set(cues.map(cue => cue.id)).size === cues.length, 'ACTION_CONTENT_CUE_ITEMS');
  return { payload: parsed, cues, startOffset, endOffset };
}

function preservedHtmlSpeech(scene: Json, revised: Json) {
  const originalCues = staticCueBlock(scene.content.html), revisedCues = staticCueBlock(revised.content.html);
  check(textbookCanonical(originalCues.payload) === textbookCanonical(revisedCues.payload), 'PRESERVED_HTML_CUES_CHANGED');
  check(Array.isArray(scene.actions) && textbookCanonical(scene.actions) === textbookCanonical(revised.actions), 'PRESERVED_HTML_ACTIONS_CHANGED');
  // The only caller-authored value is HTML; every other scene/content leaf comes from the archive.
  const restored = { ...revised, content: { ...revised.content, html: scene.content.html } };
  check(textbookCanonical(restored) === textbookCanonical(scene), 'PRESERVED_HTML_SCENE_CHANGED');
  return { originalActionsSha256: digestBytes(textbookCanonical(scene.actions)), cueManifestSha256: digestBytes(textbookCanonical(originalCues.payload)), cueCount: originalCues.cues.length, beforeHtmlSha256: digestBytes(scene.content.html), afterHtmlSha256: digestBytes(revised.content.html) };
}

function derivedCueUnionHtml(scene: Json, manifest: ReturnType<typeof deriveRejectedSpeechManifest>) {
  const html = scene.content.html as string, block = staticCueBlock(html), expected = manifest.expectedCues;
  check(expected.length > block.cues.length && textbookCanonical(expected.slice(0, block.cues.length)) === textbookCanonical(block.cues), 'ACTION_CONTENT_CUE_PREFIX');
  const appendedCues = expected.slice(block.cues.length);
  check(appendedCues.every(cue => manifest.textOrigins.some(origin => origin.text === cue.text && origin.cueIds.length === 0 && origin.actionIds.length > 0)), 'ACTION_CONTENT_CUE_APPEND');
  const payload = textbookCanonical({ schemaVersion: 'mira.interactive.narration-cues.v1', cues: expected });
  check(!/<\/script/i.test(payload), 'ACTION_CONTENT_CUE_TEXT');
  const revisedHtml = html.slice(0, block.startOffset) + payload + html.slice(block.endOffset);
  const beforeWitness = htmlWitness(html), afterWitness = htmlWitness(revisedHtml);
  check(beforeWitness.mediaUrlSetSha256 === afterWitness.mediaUrlSetSha256, 'ACTION_CONTENT_MEDIA_CHANGED');
  return { revisedHtml, htmlCueUnion: { sourceStartOffset: block.startOffset, sourceEndOffset: block.endOffset, beforeHtmlSha256: digestBytes(html), afterHtmlSha256: digestBytes(revisedHtml), originalCueCount: block.cues.length, unionCueCount: expected.length, originalCueManifestSha256: beforeWitness.cueManifestSha256, unionCueManifestSha256: afterWitness.cueManifestSha256, originalCueTextSetSha256: beforeWitness.cueTextSetSha256, unionCueTextSetSha256: afterWitness.cueTextSetSha256, surroundingHtmlSha256: digestBytes(html.slice(0, block.startOffset) + '\0' + html.slice(block.endOffset)), mediaUrlSetSha256: beforeWitness.mediaUrlSetSha256, appendedCues } };
}

async function revisedCurrentHtml(scene: Json, input: CurrentHtmlRepairInput) {
  const originalHtml = scene.content.html as string, originalActions: Json[] = scene.actions;
  check(digestBytes(originalHtml) === input.expectedOriginalHtmlSha256, 'ORIGINAL_HTML_SHA');
  check(Array.isArray(originalActions) && digestBytes(textbookCanonical(originalActions)) === input.expectedOriginalActionsSha256, 'ORIGINAL_ACTIONS_SHA');
  check(safeId(input.imageId), 'CURRENT_HTML_IMAGE_ID');
  check(typeof input.replacementSrc === 'string' && input.replacementSrc.startsWith(`/api/classroom-media/${scene.stageId}/media/`) && /^\/api\/classroom-media\/[A-Za-z0-9_-]+\/media\/[A-Za-z0-9_.-]+\.png$/.test(input.replacementSrc), 'CURRENT_HTML_IMAGE_SOURCE');
  // The operator can expose an already frozen/bound image at one empty image
  // slot. It cannot introduce a new URL or edit any script, cue, or behavior.
  check(originalHtml.includes(input.replacementSrc), 'CURRENT_HTML_IMAGE_SOURCE');
  const document = parse(originalHtml, { sourceCodeLocationInfo: true }) as any;
  const targets: any[] = [];
  const visit = (node: any) => {
    if (node.tagName === 'img' && node.attrs?.some((attr: any) => attr.name === 'id' && attr.value === input.imageId)) targets.push(node);
    for (const child of node.childNodes ?? []) visit(child);
  };
  visit(document);
  check(targets.length === 1, 'CURRENT_HTML_IMAGE_TARGET');
  const target = targets[0], src = target.attrs.find((attr: any) => attr.name === 'src');
  const location = target.sourceCodeLocation?.attrs?.src;
  check(src?.value === '' && Number.isInteger(location?.startOffset) && Number.isInteger(location?.endOffset), 'CURRENT_HTML_EMPTY_SOURCE');
  const originalAttribute = originalHtml.slice(location.startOffset, location.endOffset);
  const match = /^src=(['"])\1$/.exec(originalAttribute);
  check(match, 'CURRENT_HTML_EMPTY_SOURCE');
  const revisedBytes = await privateRead(input.revisedHtmlPath);
  check(digestBytes(revisedBytes) === input.revisedHtmlSha256 && revisedBytes.length > 0 && revisedBytes.length <= 4 * 1024 * 1024, 'HTML_SHA');
  const revisedHtml = new TextDecoder('utf-8', { fatal: true }).decode(revisedBytes);
  const replacementAttribute = `src=${match![1]}${input.replacementSrc}${match![1]}`;
  const expectedHtml = originalHtml.slice(0, location.startOffset) + replacementAttribute + originalHtml.slice(location.endOffset);
  check(revisedHtml === expectedHtml, 'CURRENT_HTML_EXACT_DIFF');
  const beforeWitness = htmlWitness(originalHtml), afterWitness = htmlWitness(revisedHtml);
  check(beforeWitness.cueManifestSha256 === afterWitness.cueManifestSha256 && beforeWitness.cueTextSetSha256 === afterWitness.cueTextSetSha256 && beforeWitness.scriptBodiesSha256 === afterWitness.scriptBodiesSha256 && beforeWitness.mediaUrlSetSha256 === afterWitness.mediaUrlSetSha256, 'CURRENT_HTML_WITNESS');
  const revised = structuredClone(scene);
  revised.content.html = revisedHtml;
  check(digestBytes(textbookCanonical(revised.actions)) === input.expectedOriginalActionsSha256, 'ORIGINAL_ACTIONS_SHA');
  return { revised, htmlRepair: { imageId: input.imageId, replacementSrc: input.replacementSrc, sourceStartOffset: location.startOffset, sourceEndOffset: location.endOffset, beforeHtmlSha256: input.expectedOriginalHtmlSha256, afterHtmlSha256: input.revisedHtmlSha256, originalActionsSha256: input.expectedOriginalActionsSha256, ...beforeWitness } };
}

function revisedDerivedActionContent(scene: Json, input: DerivedActionContentRepairInput, frozenFile: Json, sceneSha256: string) {
  check(digestBytes(scene.content.html) === input.expectedOriginalHtmlSha256, 'ORIGINAL_HTML_SHA');
  check(Array.isArray(scene.actions) && digestBytes(textbookCanonical(scene.actions)) === input.expectedOriginalActionsSha256, 'ORIGINAL_ACTIONS_SHA');
  check(safeId(input.actionId) && typeof input.expectedOriginalContent === 'string' && typeof input.replacementContent === 'string' && input.replacementContent === input.replacementContent.trim() && input.replacementContent.length > 0 && Array.from(input.replacementContent).length <= 1000 && input.replacementContent !== input.expectedOriginalContent, 'ACTION_CONTENT_INPUT');
  const page = textbookContractSnapshotFromFrozenFile(frozenFile).contract?.pagePlan?.[scene.order - 1];
  check(page?.page === scene.order && page.type === 'interactive' && page.title === scene.title && page.speechPlan === undefined && page.cueSpeechMap === undefined, 'DERIVED_ACTION_FROZEN_PAGE');
  const manifest = deriveRejectedSpeechManifest(scene, sceneSha256);
  check(!manifest.mergedSpeech?.length && manifest.addedSpeech.length > 0 && manifest.addedSpeech.every(action => manifest.textOrigins.some(origin => origin.text === action.text && origin.cueIds.length > 0 && origin.actionIds.length === 0)), 'DERIVED_ACTION_SPEECH');
  const union = derivedCueUnionHtml(scene, manifest), revised = structuredClone(scene);
  revised.content.html = union.revisedHtml;
  const restored = restoreDerivedSpeech(scene, revised, frozenFile, sceneSha256);
  check(textbookCanonical(restored) === textbookCanonical(manifest), 'DERIVED_ACTION_SPEECH');
  const originalIndex = scene.actions.findIndex((action: Json) => action.id === input.actionId);
  check(originalIndex >= 0, 'ACTION_CONTENT_ID');
  const original = scene.actions[originalIndex];
  check(['widget_highlight', 'widget_annotation'].includes(original.type) && typeof original.target === 'string' && original.target.length > 0 && original.content === input.expectedOriginalContent, 'ACTION_CONTENT_SOURCE');
  revised.actions[originalIndex].content = input.replacementContent;
  check(revised.actions.length === scene.actions.length + manifest.addedSpeech.length && revised.actions.slice(scene.actions.length).every((action: Json, i: number) => textbookCanonical(action) === textbookCanonical(manifest.addedSpeech[i])), 'DERIVED_ACTION_SPEECH');
  const originalSpeech = scene.actions.filter((action: Json) => action.type === 'speech');
  check(textbookCanonical(revised.actions.slice(0, scene.actions.length).filter((action: Json) => action.type === 'speech')) === textbookCanonical(originalSpeech), 'ACTION_CONTENT_SPEECH_CHANGED');
  for (const [index, action] of scene.actions.entries()) {
    if (index === originalIndex) {
      const expected = { ...action, content: input.replacementContent };
      check(textbookCanonical(revised.actions[index]) === textbookCanonical(expected), 'ACTION_CONTENT_EXACT_DIFF');
    } else check(textbookCanonical(revised.actions[index]) === textbookCanonical(action), 'ACTION_CONTENT_EXACT_DIFF');
  }
  return { revised, derivedSpeech: manifest, htmlCueUnion: union.htmlCueUnion, actionContentPatch: { actionId: original.id, type: original.type, target: original.target, originalIndex, originalContent: input.expectedOriginalContent, replacementContent: input.replacementContent, originalActionSha256: digestBytes(textbookCanonical(original)), revisedActionSha256: digestBytes(textbookCanonical(revised.actions[originalIndex])), originalActionsSha256: input.expectedOriginalActionsSha256, originalSpeechSha256: digestBytes(textbookCanonical(originalSpeech)), originalHtmlSha256: input.expectedOriginalHtmlSha256, revisedHtmlSha256: union.htmlCueUnion.afterHtmlSha256 } };
}
async function inputs(input: RejectedRepairInput, env: RepairEnvironment, mode: RejectedRepairMode = 'html') {
  const fields = mode === 'html-reviewed-frozen-speech' ? 'archivePath,archiveSha256,expectedCurrentCandidateSha256,expectedCurrentDocumentSha256,jobDir,removeUnplannedSpeech,revisedHtmlPath,revisedHtmlSha256'
    : mode === 'quiz-locked-question-review' ? 'archivePath,archiveSha256,expectedCurrentCandidateSha256,expectedCurrentDocumentSha256,jobDir,revisedScenePath,revisedSceneSha256'
    : mode === 'quiz-frozen-speech' ? 'archivePath,archiveSha256,expectedCurrentCandidateSha256,expectedCurrentDocumentSha256,jobDir'
    : mode === 'html-current' ? 'archivePath,archiveSha256,expectedCurrentCandidateSha256,expectedCurrentDocumentSha256,expectedOriginalActionsSha256,expectedOriginalHtmlSha256,imageId,jobDir,replacementSrc,revisedHtmlPath,revisedHtmlSha256'
    : mode === 'derived-action-content' ? 'actionId,archivePath,archiveSha256,expectedCurrentCandidateSha256,expectedCurrentDocumentSha256,expectedOriginalActionsSha256,expectedOriginalContent,expectedOriginalHtmlSha256,jobDir,replacementContent'
    : mode === 'html-frozen-speech' || mode === 'html-derived-speech' || mode === 'html-current-preserve-speech' ? 'archivePath,archiveSha256,expectedCurrentCandidateSha256,expectedCurrentDocumentSha256,jobDir,revisedHtmlPath,revisedHtmlSha256'
    : mode === 'html' ? 'archivePath,archiveSha256,jobDir,revisedHtmlPath,revisedHtmlSha256'
    : mode === 'quiz' ? 'archivePath,archiveSha256,jobDir,revisedOptionVisualsPath,revisedOptionVisualsSha256'
    : mode === 'quiz-pictures' ? 'archivePath,archiveSha256,jobDir,picturesPath,picturesSha256,questionId'
    : mode === 'slide-current' ? 'appendElementsPath,appendElementsSha256,archivePath,archiveSha256,expectedCurrentCandidateSha256,expectedCurrentDocumentSha256,jobDir'
    : 'appendElementsPath,appendElementsSha256,archivePath,archiveSha256,jobDir';
  check(Object.keys(input).sort().join(',') === fields, 'INPUT_SHAPE');
  const dataDir = await fs.realpath(env.dataDir);
  const archiveBytes = await privateRead(input.archivePath);
  check(digestBytes(archiveBytes) === input.archiveSha256, 'ARCHIVE_SHA');
  const archive = JSON.parse(archiveBytes.toString());
  check(archive.schemaVersion === 'mira.textbook.rejected-scene.v1' && archive.status === 'rejected' && archive.verification === 'rejected_not_saved_not_reviewed', 'ARCHIVE_SCHEMA');
  check(/^[A-Za-z0-9_-]{1,160}$/.test(archive.stageId) && typeof archive.sessionId === 'string', 'ARCHIVE_ID');
  check(path.resolve(input.archivePath) === path.join(dataDir, 'textbook-rejected-scenes', digestBytes(archive.sessionId), archive.stageId, `${input.archiveSha256}.json`), 'ARCHIVE_LOCATION');
  const scene = JSON.parse(archive.sceneCanonicalJson);
  check(textbookCanonical(scene) === archive.sceneCanonicalJson && textbookDigest(scene) === archive.sceneSha256 && scene.stageId === archive.stageId, 'ARCHIVE_SCENE_SHA');
  let revised: Json, removedUnplannedSpeech: Json | undefined, htmlRepair: Json | undefined, htmlCueUnion: Json | undefined, actionContentPatch: Json | undefined, preservedSpeech: Json | undefined;
  let lockedQuestionReview: ReturnType<typeof inspectQuizLockedQuestionReview> | undefined;
  if (mode === 'quiz-locked-question-review') {
    const review = input as QuizLockedQuestionReviewInput;
    const bytes = await privateRead(review.revisedScenePath);
    check(digestBytes(bytes) === review.revisedSceneSha256 && bytes.length > 0 && bytes.length <= 4 * 1024 * 1024, 'QUIZ_LOCKED_SCENE_SHA');
    try { revised = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); }
    catch { return fail('QUIZ_LOCKED_SCENE_JSON'); }
  } else if (mode === 'quiz-frozen-speech') {
    check(scene.type === 'quiz' && scene.content?.type === 'quiz', 'QUIZ_ONLY');
    revised = structuredClone(scene);
  } else if (mode === 'quiz-pictures') {
    revised = await revisedQuizPictures(scene, input as QuizPicturesRepairInput);
  } else if (mode === 'slide' || mode === 'slide-current') {
    revised = await revisedSlide(scene, input as SlideRepairInput);
  } else if (mode === 'quiz') {
    revised = await revisedQuiz(scene, input as QuizRepairInput);
  } else if (mode === 'derived-action-content') {
    check(scene.type === 'interactive' && scene.content?.type === 'interactive' && typeof scene.content.html === 'string', 'HTML_ONLY');
    check(scene.content.widgetConfig?.html === undefined && (scene.content.url === undefined || scene.content.url === ''), 'DUPLICATE_HTML_UNSUPPORTED');
    revised = structuredClone(scene);
  } else {
    const htmlInput = input as RepairInput;
    check(scene.type === 'interactive' && scene.content?.type === 'interactive' && typeof scene.content.html === 'string', 'HTML_ONLY');
    // This version replaces only the sole HTML body; legacy duplicate bodies need an explicit future contract.
    check(scene.content.widgetConfig?.html === undefined && (scene.content.url === undefined || scene.content.url === ''), 'DUPLICATE_HTML_UNSUPPORTED');
    if (mode === 'html-current') {
      const result = await revisedCurrentHtml(scene, input as CurrentHtmlRepairInput);
      revised = result.revised; htmlRepair = result.htmlRepair;
    } else {
      const html = await privateRead(htmlInput.revisedHtmlPath);
      check(digestBytes(html) === htmlInput.revisedHtmlSha256 && html.length > 0 && html.length <= 4 * 1024 * 1024, 'HTML_SHA');
      revised = structuredClone(scene);
      revised.content.html = new TextDecoder('utf-8', { fatal: true }).decode(html);
      if (mode !== 'html-frozen-speech' && mode !== 'html-reviewed-frozen-speech' && mode !== 'html-derived-speech') check(revised.content.html !== scene.content.html, 'NO_CHANGE');
    }
  }
  const job = path.resolve(input.jobDir);
  const cookies = (await privateRead(path.join(job, 'owner.cookies'))).toString();
  const owners = cookies.split(/\r?\n/).map(line => line.replace(/^#HttpOnly_/, '')).filter(line => line && !line.startsWith('#')).map(line => line.split('\t')).filter(parts => parts.length === 7 && parts[5] === 'anonymous_id').map(parts => parts[6]);
  check(owners.length === 1 && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(owners[0]), 'OWNER_COOKIE');
  const ownerOutcome = await resolveRequestOwner({ headers: new Headers({ cookie: `anonymous_id=${owners[0]}` }) });
  if (!ownerOutcome.ok || ownerOutcome.principal.assurance === 'minted') {
    throw new Error('TEXTBOOK_REPAIR_OWNER_COOKIE');
  }
  const ownerId = ownerOutcome.principal.ownerId;
  const ownerFingerprint = digestBytes(owners[0]);
  const jobState = JSON.parse((await privateRead(path.join(job, 'state.json'))).toString());
  check(jobState.sessionId === archive.sessionId, 'JOB_SESSION');
  const dispatch = JSON.parse((await privateRead(path.join(job, 'dispatch.json'))).toString());
  const frozenFile = JSON.parse((await privateRead(path.join(job, 'frozen.json'))).toString());
  const jobContract = textbookContractSnapshotFromFrozenFile(frozenFile);
  check(dispatch.ownerFingerprint === ownerFingerprint && jobContract.sha256 === archive.contractSha256, 'JOB_BINDING');
  if (mode === 'quiz-locked-question-review') {
    assertTextbookContract(jobContract);
    lockedQuestionReview = inspectQuizLockedQuestionReview(scene, revised, jobContract, archive.sceneSha256);
  }
  let derivedSpeech: ReturnType<typeof restoreDerivedSpeech> | undefined;
  if (mode === 'html-frozen-speech' || mode === 'html-reviewed-frozen-speech' || mode === 'quiz-frozen-speech' || mode === 'quiz-locked-question-review' || mode === 'html-derived-speech' || mode === 'html-current' || mode === 'derived-action-content' || mode === 'slide-current' || mode === 'html-current-preserve-speech') {
    const recovery = input as FrozenSpeechRepairInput | QuizFrozenSpeechRepairInput | DerivedActionContentRepairInput | CurrentSlideRepairInput;
    check([recovery.expectedCurrentDocumentSha256, recovery.expectedCurrentCandidateSha256].every(v => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v)), 'CURRENT_SNAPSHOT_SHA');
    if (mode === 'html-current-preserve-speech') preservedSpeech = preservedHtmlSpeech(scene, revised);
    else if (mode === 'html-derived-speech') derivedSpeech = restoreDerivedSpeech(scene, revised, frozenFile, archive.sceneSha256);
    else if (mode === 'derived-action-content') {
      const result = revisedDerivedActionContent(scene, input as DerivedActionContentRepairInput, frozenFile, archive.sceneSha256);
      revised = result.revised; derivedSpeech = result.derivedSpeech; htmlCueUnion = result.htmlCueUnion; actionContentPatch = result.actionContentPatch;
    }
    else if (mode === 'html-reviewed-frozen-speech') removedUnplannedSpeech = restoreReviewedFrozenSpeech(scene, revised, frozenFile, input as ReviewedFrozenSpeechRepairInput);
    else if (mode === 'html-frozen-speech' || mode === 'quiz-frozen-speech') restoreMissingFrozenSpeech(scene, revised, frozenFile);
    check(textbookDigest(revised) !== textbookDigest(scene), 'NO_CHANGE');
  }
  const validation = validateScene(revised);
  check(validation.valid, 'STRICT_DSL');
  if (mode === 'quiz-pictures') {
    const locks = jobContract.contract.lockedAssessments;
    const lock = Array.isArray(locks) ? locks.find((q: Json) => q.id === (input as QuizPicturesRepairInput).questionId && q.page === scene.order) : undefined;
    // This mode restores a required frozen target picture, never introduces one
    // merely because the general quiz DSL permits an optional visual.
    check(lock && typeof lock.visualAsset === 'string' && lock.visualAsset.trim().length > 0, 'QUIZ_PICTURES_FROZEN_TARGET');
  }
  const ledgerPath = path.join(dataDir, 'classrooms', archive.stageId, 'textbook-authoring-candidate.json');
  const ledger = JSON.parse((await privateRead(ledgerPath)).toString());
  unseal(ledger);
  return { archive, scene, revised: revised as Scene, ownerId, ownerFingerprint, frozenFile, ledger, ledgerPath, dataDir, derivedSpeech, removedUnplannedSpeech, htmlRepair, htmlCueUnion, actionContentPatch, preservedSpeech, lockedQuestionReview };
}

/** Reuse the real owner-bound store inside one outer transaction. Its nested transactions are SAVEPOINTs. */
async function transaction<T>(env: RepairEnvironment, readOnly: boolean, fn: (q: Queryable, pool: TransactionSource) => Promise<T>): Promise<T> {
  const client = await env.pool.connect();
  const q: Queryable = { query: async <R extends Record<string, unknown>>(sql: string, args?: unknown[]) => {
    if (readOnly) {
      check(/^\s*SELECT\b/i.test(sql), 'READ_ONLY_QUERY');
      // PgDocumentStore requests a share row lock for reads; the consistent
      // read-only snapshot needs no lock, and PostgreSQL forbids it here.
      sql = sql.replace(/\s+FOR SHARE\s*$/i, '');
    }
    return { rows: (await client.query(sql, args)).rows as R[] };
  } };
  let serial = 0;
  const nested: TransactionSource = { connect: async () => {
    let savepoint: string | undefined;
    return { release() {}, query: async (sql, args) => {
      if (sql.startsWith('BEGIN')) { check(!savepoint, 'NESTED_TRANSACTION'); savepoint = `repair_${++serial}`; return client.query(`SAVEPOINT ${savepoint}`); }
      if (sql === 'COMMIT' || sql === 'ROLLBACK') {
        check(savepoint, 'NESTED_TRANSACTION');
        if (sql === 'ROLLBACK') await client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);
        const result = await client.query(`RELEASE SAVEPOINT ${savepoint}`); savepoint = undefined; return result;
      }
      return client.query(sql, args);
    } };
  } };
  try {
    await client.query(readOnly ? 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY' : 'BEGIN');
    const result = await fn(q, nested);
    await client.query('COMMIT');
    return result;
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}
async function authority(q: Queryable, state: Awaited<ReturnType<typeof inputs>>, lock: boolean) {
  const a = state.archive;
  const session = (await q.query('SELECT owner_id, prompt, status, deleted_at, lease_worker_id FROM agent_sessions WHERE id=$1' + (lock ? ' FOR UPDATE' : ''), [a.sessionId])).rows[0];
  check(session && session.owner_id === state.ownerId && session.deleted_at === null && ['succeeded', 'failed', 'cancelled'].includes(String(session.status)) && session.lease_worker_id === null, 'SESSION_NOT_TERMINAL_OWNED');
  const meta = (await q.query('SELECT owner_id, deleted_at FROM stage_meta WHERE stage_id=$1' + (lock ? ' FOR UPDATE' : ''), [a.stageId])).rows[0];
  check(meta && meta.owner_id === state.ownerId && meta.deleted_at === null, 'STAGE_NOT_OWNED');
  const frozen = textbookContractFromPrompt(String(session.prompt));
  check(frozen && frozen.sha256 === a.contractSha256 && textbookDigest(frozen) === textbookDigest(textbookContractSnapshotFromFrozenFile(state.frozenFile)), 'SESSION_FROZEN_MISMATCH');
  const document = await new PgDocumentStore(q, { withTransaction: async body => body(q) }).loadDocument(a.stageId) as CourseDocument | null;
  check(document && (document.outline as Json)?.producerRef === a.sessionId, 'DOCUMENT_SESSION_MISMATCH');
  return { frozen: frozen!, document: document! };
}
function describe(input: RejectedRepairInput, state: Awaited<ReturnType<typeof inputs>>, document: CourseDocument, frozen: NonNullable<ReturnType<typeof textbookContractFromPrompt>>, mode: RejectedRepairMode = 'html') {
  const a = state.archive;
  check(!document.scenes.some(s => s.id === state.scene.id || s.order === state.scene.order), 'PAGE_EXISTS');
  const recovery = ['html-frozen-speech', 'html-reviewed-frozen-speech', 'quiz-frozen-speech', 'quiz-locked-question-review', 'html-derived-speech', 'html-current', 'derived-action-content', 'slide-current', 'html-current-preserve-speech'].includes(mode) ? input as FrozenSpeechRepairInput | QuizFrozenSpeechRepairInput | DerivedActionContentRepairInput | CurrentSlideRepairInput : undefined;
  const beforeDocumentSha256 = recovery?.expectedCurrentDocumentSha256 ?? a.beforeDocumentSha256;
  const beforeCandidateSha256 = recovery?.expectedCurrentCandidateSha256 ?? a.beforeCandidateSha256;
  check(textbookDigest(document) === beforeDocumentSha256 && state.ledger.sha256 === beforeCandidateSha256, 'STALE_BEFORE');
  check(state.ledger.sessionId === a.sessionId && state.ledger.stageId === a.stageId && textbookDigest(state.ledger.frozenContract) === textbookDigest(frozen), 'LEDGER_BINDING');
  check(state.ledger.scenes.length === document.scenes.length && document.scenes.every(s => state.ledger.scenes.some((e: Json) => e.sceneId === s.id && e.sha256 === textbookDigest(s))), 'LEDGER_DOCUMENT');
  const after = { ...document, scenes: [...document.scenes, state.revised].sort((a, b) => a.order - b.order) };
  const ledgerBody = unseal(state.ledger);
  const afterLedger = { ...ledgerBody, scenes: after.scenes.map(s => ({ sceneId: s.id, order: s.order, sha256: textbookDigest(s), canonicalJson: textbookCanonical(s), contractSha256: frozen.sha256 })) };
  const slideAdditions = mode === 'slide' || mode === 'slide-current' ? {
    elements: (state.revised.content as any).canvas.elements.slice(state.scene.content.canvas.elements.length),
    spotlightBeforeSpeech: (state.revised.actions ?? []).flatMap((action, i, all) =>
      !state.scene.actions.some((prior: Json) => prior.id === action.id)
        ? [{ actionId: action.id, speechId: all[i + 1].id, elementId: (action as any).elementId }]
        : []),
  } : undefined;
  const repairEvidence = mode === 'quiz-locked-question-review' ? { lockedQuestionReview: state.lockedQuestionReview }
    : mode === 'html-derived-speech' ? { derivedSpeech: state.derivedSpeech }
    : mode === 'html-current-preserve-speech' ? { preservedSpeech: state.preservedSpeech }
    : mode === 'derived-action-content' ? { derivedSpeech: state.derivedSpeech, htmlCueUnion: state.htmlCueUnion, actionContentPatch: state.actionContentPatch }
    : mode === 'html-current' ? { htmlRepair: state.htmlRepair }
    : mode === 'html-reviewed-frozen-speech' ? { removedUnplannedSpeech: state.removedUnplannedSpeech, addedFrozenSpeech: state.revised.actions!.filter((action: any) => !state.scene.actions.some((prior: Json) => prior.id === action.id)) }
    : mode === 'html-frozen-speech' || mode === 'quiz-frozen-speech' ? { addedFrozenSpeech: state.revised.actions!.filter((action: any) => !state.scene.actions.some((prior: Json) => prior.id === action.id)) }
    : {};
  return seal({ schemaVersion: rejectedContract(mode).plan, verification: 'static_only_not_play_audio_or_publication', input, sessionId: a.sessionId, stageId: a.stageId, sceneId: state.scene.id, order: state.scene.order, ownerFingerprint: state.ownerFingerprint, contractSha256: a.contractSha256, archiveSceneSha256: a.sceneSha256, revisedSceneSha256: textbookDigest(state.revised), beforeDocumentSha256, afterDocumentSha256: textbookDigest(after), beforeCandidateSha256, afterCandidateSha256: textbookDigest(afterLedger), originalError: a.error.code, ...(slideAdditions ? { slideAdditions } : {}), ...(recovery ? { archiveBeforeDocumentSha256: a.beforeDocumentSha256, archiveBeforeCandidateSha256: a.beforeCandidateSha256 } : {}), ...repairEvidence });
}
async function dryGuard(state: Awaited<ReturnType<typeof inputs>>, frozen: NonNullable<ReturnType<typeof textbookContractFromPrompt>>, document: CourseDocument) {
  const validated = new Error('REPAIR_DRY_RUN_VALIDATED');
  const guard = createTextbookAuthoringGuard(frozen, state.archive.sessionId, { classroomsDir: path.join(state.dataDir, 'classrooms'), ownsStage: async () => false });
  const store = { loadDocument: async () => document, putScene: async () => { throw validated; } } as unknown as CourseStore;
  try { await guard.wrapStore(store).putScene(state.archive.stageId, state.revised); }
  catch (e) { if (e === validated) return; throw e; }
  fail('DRY_RUN_UNEXPECTED');
}
/** Read-only: no intent, candidate ledger, archive, DB write, model, or status transition. */
async function prepareRejectedRepair(input: RejectedRepairInput, env: RepairEnvironment, mode: RejectedRepairMode): Promise<Json> {
  const state = await inputs(input, env, mode);
  return transaction(env, true, async q => {
    const { frozen, document } = await authority(q, state, false);
    const plan = describe(input, state, document, frozen, mode);
    await dryGuard(state, frozen, document);
    return plan;
  });
}

/** Explicit approved-plan execution. Exact intent recovery is safe even across DB/file commit interruption. */
async function runRejectedRepair(plan: Json, approvedPlanSha256: string, env: RepairEnvironment, mode: RejectedRepairMode): Promise<Json> {
  unseal(plan);
  check(plan.schemaVersion === rejectedContract(mode).plan && plan.sha256 === approvedPlanSha256, 'PLAN_APPROVAL_SHA');
  const state = await inputs(plan.input, env, mode);
  const directory = path.join(state.dataDir, rejectedContract(mode).directory, digestBytes(state.archive.sessionId), state.archive.stageId, plan.sha256);
  const intentPath = path.join(directory, 'intent.json');
  const receiptPath = path.join(directory, 'receipt.json');
  let priorIntent: Json | undefined;
  try { priorIntent = JSON.parse((await privateRead(intentPath)).toString()); } catch (e: any) { if (e.code !== 'ENOENT') throw e; }
  if (priorIntent) check(textbookCanonical(priorIntent) === textbookCanonical(plan), 'INTENT_COLLISION');
  const result = await transaction(env, false, async (q, pool) => {
    const { frozen, document } = await authority(q, state, true);
    // Lock the owning session/stage before taking the full candidate ledger fence.
    state.ledger = JSON.parse((await privateRead(state.ledgerPath)).toString());
    unseal(state.ledger);
    const ledgerSha256 = state.ledger.sha256;
    const ledgerUnchanged = async () => {
      const current = JSON.parse((await privateRead(state.ledgerPath)).toString());
      unseal(current); check(current.sha256 === ledgerSha256, 'ATOMIC_LEDGER_FENCE');
    };
    let before = document;
    let beforeLedger = state.ledger;
    const actualSha = textbookDigest(document);
    if (priorIntent && actualSha === plan.afterDocumentSha256) {
      check(document.scenes.some(s => s.id === state.scene.id && textbookDigest(s) === plan.revisedSceneSha256), 'RECOVERY_SCENE');
      before = { ...document, scenes: document.scenes.filter(s => s.id !== state.scene.id) };
    }
    if (priorIntent && state.ledger.sha256 === plan.afterCandidateSha256) {
      const body = unseal(state.ledger);
      beforeLedger = seal({ ...body, scenes: body.scenes.filter((s: Json) => s.sceneId !== state.scene.id) });
    }
    check(textbookCanonical(describe(plan.input, { ...state, ledger: beforeLedger }, before, frozen, mode)) === textbookCanonical(plan), 'PLAN_STALE');
    check(actualSha === plan.beforeDocumentSha256 || (priorIntent && actualSha === plan.afterDocumentSha256), 'DOCUMENT_CHANGED');
    await dryGuard(state, frozen, before);
    await ledgerUnchanged();
    await immutable(intentPath, plan);
    // All owner-store transactions share this connection. The outer session and
    // stage locks remain held through the guard's filesystem ledger update.
    let fenceCalls = 0;
    const ownerStore = createOwnerBoundDocumentStore({ pool, ownerId: state.ownerId, validateScene, validateStage: validateAppStage,
      mutationFence: async tx => {
        const current = await authority(tx, state, true);
        check(textbookDigest(current.document) === (fenceCalls++ === 0 ? plan.beforeDocumentSha256 : plan.afterDocumentSha256), 'ATOMIC_DOCUMENT_FENCE');
        await ledgerUnchanged();
      },
    });
    const store = ownerStore as unknown as CourseStore;
    const target = actualSha === plan.afterDocumentSha256
      ? new Proxy(store, { get(t, key) { if (key === 'putScene') return async () => {}; const value = Reflect.get(t, key); return typeof value === 'function' ? value.bind(t) : value; } })
      : store;
    await createTextbookAuthoringGuard(frozen, state.archive.sessionId, { classroomsDir: path.join(state.dataDir, 'classrooms'), ownsStage: async () => false }).wrapStore(target).putScene(state.archive.stageId, state.revised);
    const final = await authority(q, state, true);
    check(textbookDigest(final.document) === plan.afterDocumentSha256, 'AFTER_DOCUMENT');
    const ledger = JSON.parse((await privateRead(state.ledgerPath)).toString());
    unseal(ledger); check(ledger.sha256 === plan.afterCandidateSha256, 'AFTER_LEDGER');
    return seal({ schemaVersion: rejectedContract(mode).receipt, status: 'static_candidate_accepted', verification: 'static_only_not_play_audio_or_publication', planSha256: plan.sha256, archiveSha256: plan.input.archiveSha256, sessionId: plan.sessionId, stageId: plan.stageId, sceneId: plan.sceneId, sceneSha256: plan.revisedSceneSha256, documentSha256: plan.afterDocumentSha256, candidateSha256: plan.afterCandidateSha256, providerCalls: 0, ...(mode === 'quiz-locked-question-review' ? { lockedQuestionReviewSha256: state.lockedQuestionReview!.sha256 } : {}) });
  });
  await immutable(receiptPath, result);
  return result;
}


// Explicit entry points prevent a quiz plan from widening either legacy HTML mode.
export const prepareRejectedQuizLockedQuestionReview = (input: QuizLockedQuestionReviewInput, env: RepairEnvironment) => prepareRejectedRepair(input, env, 'quiz-locked-question-review');
export const runRejectedQuizLockedQuestionReview = (plan: Json, approvedPlanSha256: string, env: RepairEnvironment) => runRejectedRepair(plan, approvedPlanSha256, env, 'quiz-locked-question-review');
export const prepareRejectedDerivedSpeechRepair = (input: DerivedSpeechRepairInput, env: RepairEnvironment) => prepareRejectedRepair(input, env, 'html-derived-speech');
export const runRejectedDerivedSpeechRepair = (plan: Json, approvedPlanSha256: string, env: RepairEnvironment) => runRejectedRepair(plan, approvedPlanSha256, env, 'html-derived-speech');
export const prepareRejectedCurrentHtmlRepair = (input: CurrentHtmlRepairInput, env: RepairEnvironment) => prepareRejectedRepair(input, env, 'html-current');
export const runRejectedCurrentHtmlRepair = (plan: Json, approvedPlanSha256: string, env: RepairEnvironment) => runRejectedRepair(plan, approvedPlanSha256, env, 'html-current');
export const prepareRejectedDerivedActionContentRepair = (input: DerivedActionContentRepairInput, env: RepairEnvironment) => prepareRejectedRepair(input, env, 'derived-action-content');
export const runRejectedDerivedActionContentRepair = (plan: Json, approvedPlanSha256: string, env: RepairEnvironment) => runRejectedRepair(plan, approvedPlanSha256, env, 'derived-action-content');
export const prepareRejectedQuizFrozenSpeechRepair = (input: QuizFrozenSpeechRepairInput, env: RepairEnvironment) => prepareRejectedRepair(input, env, 'quiz-frozen-speech');
export const runRejectedQuizFrozenSpeechRepair = (plan: Json, approvedPlanSha256: string, env: RepairEnvironment) => runRejectedRepair(plan, approvedPlanSha256, env, 'quiz-frozen-speech');
export const prepareRejectedReviewedFrozenSpeechRepair = (input: ReviewedFrozenSpeechRepairInput, env: RepairEnvironment) => prepareRejectedRepair(input, env, 'html-reviewed-frozen-speech');
export const runRejectedReviewedFrozenSpeechRepair = (plan: Json, approvedPlanSha256: string, env: RepairEnvironment) => runRejectedRepair(plan, approvedPlanSha256, env, 'html-reviewed-frozen-speech');
export const prepareRejectedFrozenSpeechRepair = (input: FrozenSpeechRepairInput, env: RepairEnvironment) => prepareRejectedRepair(input, env, 'html-frozen-speech');
export const runRejectedFrozenSpeechRepair = (plan: Json, approvedPlanSha256: string, env: RepairEnvironment) => runRejectedRepair(plan, approvedPlanSha256, env, 'html-frozen-speech');
export const prepareRejectedSceneRepair = (input: RepairInput, env: RepairEnvironment) => prepareRejectedRepair(input, env, 'html');
export const runRejectedSceneRepair = (plan: Json, approvedPlanSha256: string, env: RepairEnvironment) => runRejectedRepair(plan, approvedPlanSha256, env, 'html');
export const prepareRejectedQuizRepair = (input: QuizRepairInput, env: RepairEnvironment) => prepareRejectedRepair(input, env, 'quiz');
export const runRejectedQuizRepair = (plan: Json, approvedPlanSha256: string, env: RepairEnvironment) => runRejectedRepair(plan, approvedPlanSha256, env, 'quiz');
export const prepareRejectedQuizPicturesRepair = (input: QuizPicturesRepairInput, env: RepairEnvironment) => prepareRejectedRepair(input, env, 'quiz-pictures');
export const runRejectedQuizPicturesRepair = (plan: Json, approvedPlanSha256: string, env: RepairEnvironment) => runRejectedRepair(plan, approvedPlanSha256, env, 'quiz-pictures');
export const prepareRejectedSlideRepair = (input: SlideRepairInput, env: RepairEnvironment) => prepareRejectedRepair(input, env, 'slide');
export const runRejectedSlideRepair = (plan: Json, approvedPlanSha256: string, env: RepairEnvironment) => runRejectedRepair(plan, approvedPlanSha256, env, 'slide');
export const prepareRejectedCurrentSlideRepair = (input: CurrentSlideRepairInput, env: RepairEnvironment) => prepareRejectedRepair(input, env, 'slide-current');
export const runRejectedCurrentSlideRepair = (plan: Json, approvedPlanSha256: string, env: RepairEnvironment) => runRejectedRepair(plan, approvedPlanSha256, env, 'slide-current');
export const prepareRejectedCurrentHtmlPreserveSpeechRepair = (input: CurrentHtmlPreserveSpeechRepairInput, env: RepairEnvironment) => prepareRejectedRepair(input, env, 'html-current-preserve-speech');
export const runRejectedCurrentHtmlPreserveSpeechRepair = (plan: Json, approvedPlanSha256: string, env: RepairEnvironment) => runRejectedRepair(plan, approvedPlanSha256, env, 'html-current-preserve-speech');


/** Separate saved-scene contract. No rejected archive is synthesized or consumed. */
export interface SavedSceneRepairInput {
  jobDir: string;
  stageId: string;
  sceneId: string;
  originalScenePath: string;
  originalSceneFileSha256: string;
  originalSceneSha256: string;
  revisedHtmlPath: string;
  revisedHtmlSha256: string;
}
/** Existing saved slide only. Bindings contain no caller-supplied action payload. */
export interface SavedSlideSpotlightRepairInput {
  jobDir: string;
  stageId: string;
  sceneId: string;
  originalScenePath: string;
  originalSceneFileSha256: string;
  originalSceneSha256: string;
  spotlightBindingsPath: string;
  spotlightBindingsSha256: string;
}
/** Narrow static edits to one saved slide; caller markup/actions are never accepted. */
export interface SavedSlideStaticRepairInput {
  jobDir: string;
  stageId: string;
  sceneId: string;
  originalScenePath: string;
  originalSceneFileSha256: string;
  originalSceneSha256: string;
  staticEditsPath: string;
  staticEditsSha256: string;
}
type SavedRepairInput = SavedSceneRepairInput | SavedSlideSpotlightRepairInput | SavedSlideStaticRepairInput;
type SavedRepairMode = 'html' | 'slide-spotlight' | 'slide-static';
const savedContract = (mode: SavedRepairMode) => mode === 'html'
  ? { plan: 'mira.textbook.saved-scene-html-repair-plan.v1', receipt: 'mira.textbook.saved-scene-html-repair-receipt.v1', directory: 'textbook-saved-scene-repairs' }
  : mode === 'slide-static'
    ? { plan: 'mira.textbook.saved-slide-static-repair-plan.v1', receipt: 'mira.textbook.saved-slide-static-repair-receipt.v1', directory: 'textbook-saved-slide-static-repairs' }
  : { plan: 'mira.textbook.saved-slide-spotlight-repair-plan.v1', receipt: 'mira.textbook.saved-slide-spotlight-repair-receipt.v1', directory: 'textbook-saved-slide-spotlight-repairs' };
async function revisedSavedSlideSpotlights(scene: Json, input: SavedSlideSpotlightRepairInput) {
  check(scene.type === 'slide' && scene.content?.type === 'slide' && jsonObject(scene.content.canvas) && Array.isArray(scene.content.canvas.elements), 'SAVED_SLIDE_ONLY');
  const canvas = scene.content.canvas, elements = canvas.elements as Json[];
  const width = canvas.viewportSize, height = width * canvas.viewportRatio;
  check(Number.isFinite(width) && width > 0 && Number.isFinite(height) && height > 0 && (!canvas.animations || (Array.isArray(canvas.animations) && canvas.animations.length === 0)), 'SAVED_SLIDE_CANVAS');
  check(elements.every(e => jsonObject(e) && safeId(e.id)) && new Set(elements.map(e => e.id)).size === elements.length, 'SAVED_SLIDE_ELEMENT_IDS');
  const bytes = await privateRead(input.spotlightBindingsPath);
  check(digestBytes(bytes) === input.spotlightBindingsSha256 && bytes.length > 0 && bytes.length <= 1024 * 1024, 'SAVED_SPOTLIGHT_BINDINGS_SHA');
  let parsed: unknown;
  try { parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); }
  catch { fail('SAVED_SPOTLIGHT_BINDINGS_JSON'); }
  check(Array.isArray(parsed) && parsed.length > 0 && parsed.length <= 128, 'SAVED_SPOTLIGHT_BINDINGS');
  const bindings = parsed as Json[], actions = scene.actions;
  check(Array.isArray(actions) && actions.every(a => jsonObject(a) && safeId(a.id)) && new Set(actions.map(a => a.id)).size === actions.length, 'SAVED_SLIDE_ACTION_IDS');
  const actionIds = new Set(actions.map((a: Json) => a.id)), before = new Map<string, Json>(), targets = new Set<string>();
  for (const b of bindings) {
    check(jsonObject(b) && Object.keys(b).sort().join(',') === 'elementId,speechId' && safeId(b.speechId) && safeId(b.elementId) && !before.has(b.speechId) && !targets.has(b.elementId), 'SAVED_SPOTLIGHT_BINDING');
    check(actions.some((a: Json) => a.id === b.speechId && a.type === 'speech'), 'SAVED_SPOTLIGHT_SPEECH');
    const index = elements.findIndex(e => e.id === b.elementId), target = elements[index];
    check(target?.type === 'image', 'SAVED_SPOTLIGHT_IMAGE');
    // Limit this mode to plain, visible existing PNGs. No new render attributes,
    // clipping, filters, overlays or animated visibility are introduced/accepted.
    check(Object.keys(target).every(k => ['id', 'type', 'left', 'top', 'width', 'height', 'rotate', 'fixedRatio', 'src', 'name', 'lock', 'imageType'].includes(k)), 'SAVED_SPOTLIGHT_IMAGE_FIELDS');
    check(['left', 'top', 'width', 'height', 'rotate'].every(k => Number.isFinite(target[k])) && target.rotate === 0 && target.left >= 0 && target.top >= 0 && target.width >= 48 && target.height >= 48 && target.left + target.width <= width && target.top + target.height <= height, 'SAVED_SPOTLIGHT_BOUNDS');
    check(typeof target.src === 'string' && target.src.startsWith(`/api/classroom-media/${scene.stageId}/media/`) && /^\/api\/classroom-media\/[A-Za-z0-9_-]+\/media\/[A-Za-z0-9_.-]+\.png$/.test(target.src), 'SAVED_SPOTLIGHT_IMAGE_SOURCE');
    // Later canvas elements paint above this image. Conservatively reject any
    // intersection; this narrow repair does not attempt to interpret text/CSS.
    check(elements.slice(index + 1).every(e => ['left', 'top', 'width', 'height', 'rotate'].every(k => Number.isFinite(e[k])) && e.rotate === 0 && (e.left + e.width <= target.left || e.left >= target.left + target.width || e.top + e.height <= target.top || e.top >= target.top + target.height)), 'SAVED_SPOTLIGHT_OCCLUDED');
    check(!actions.some((a: Json) => a.type === 'spotlight' && a.elementId === b.elementId), 'SAVED_SPOTLIGHT_ALREADY_PRESENT');
    const id = `saved-slide-spotlight-${textbookDigest({ sceneId: scene.id, speechId: b.speechId, elementId: b.elementId }).slice(0, 32)}`;
    check(!actionIds.has(id), 'SAVED_SLIDE_ACTION_IDS'); actionIds.add(id); targets.add(b.elementId);
    before.set(b.speechId, { id, type: 'spotlight', elementId: b.elementId });
  }
  const revised = structuredClone(scene);
  revised.actions = actions.flatMap((a: Json) => before.has(a.id) ? [before.get(a.id), a] : [a]);
  return revised;
}
const staticKeys = (v: unknown, keys: string[]) => jsonObject(v) && Object.keys(v).sort().join(',') === [...keys].sort().join(',');
const staticEscape = (v: string) => v.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const staticPlain = (v: unknown, max = 2048): v is string => typeof v === 'string' && v.trim().length > 0 && v.length <= max && !/[<>\u0000-\u0008\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(v);
const staticRect = (e: Json, width: number, height: number) => ['left', 'top', 'width', 'height'].every(k => typeof e[k] === 'number' && Number.isFinite(e[k])) && e.left >= 0 && e.top >= 0 && e.width >= 48 && e.height >= 48 && e.left + e.width <= width && e.top + e.height <= height;
const staticOverlap = (a: Json, b: Json) => !(b.left + b.width <= a.left || b.left >= a.left + a.width || b.top + b.height <= a.top || b.top >= a.top + a.height);
const staticImageFields = ['id', 'type', 'left', 'top', 'width', 'height', 'rotate', 'fixedRatio', 'src', 'name', 'lock', 'imageType'];
const staticTextFields = ['id', 'type', 'left', 'top', 'width', 'height', 'rotate', 'content', 'defaultColor', 'defaultFontName', 'name', 'lock'];
function staticTextTree(element: Json, sourceNote = false) {
  check(element.type === 'text' && Object.keys(element).every(k => staticTextFields.includes(k)) && element.rotate === 0 && solidColor(element.defaultColor) && typeof element.defaultFontName === 'string' && /^[A-Za-z0-9\u4e00-\u9fff ,_-]{1,100}$/.test(element.defaultFontName) && typeof element.content === 'string' && element.content.length <= 50000, 'STATIC_TEXT_FIELDS');
  const fragment = parseFragment(element.content), tags: string[] = [];
  const walk = (node: any): void => {
    if (node.nodeName === '#text') return;
    if (node.nodeName === '#document-fragment') { node.childNodes.forEach(walk); return; }
    check(typeof node.tagName === 'string' && ['p', 'span', 'strong', 'b', 'em', 'i', 'br', ...(sourceNote ? ['details', 'summary'] : [])].includes(node.tagName) && node.namespaceURI === 'http://www.w3.org/1999/xhtml', 'STATIC_TEXT_MARKUP');
    tags.push(node.tagName);
    for (const attr of node.attrs) {
      check(attr.name === 'style', 'STATIC_TEXT_ATTRIBUTE');
      for (const declaration of attr.value.split(';').map((v: string) => v.trim()).filter(Boolean)) {
        const parts = declaration.split(':').map((v: string) => v.trim());
        check(parts.length === 2, 'STATIC_TEXT_STYLE');
        const [key, value] = parts;
        const ok = key === 'font-size' ? /^(?:1[2-9]|[2-8][0-9]|9[0-6])px$/.test(value)
          : key === 'font-weight' ? /^(?:normal|bold|[4-9]00)$/.test(value)
          : key === 'text-align' ? /^(?:left|center|right)$/.test(value)
          : key === 'color' ? solidColor(value)
          : key === 'line-height' ? /^(?:1(?:\.[0-9]{1,2})?|2)$/.test(value)
          : sourceNote && key === 'pointer-events' && value === 'auto';
        check(ok, 'STATIC_TEXT_STYLE');
      }
    }
    node.childNodes.forEach(walk);
  };
  walk(fragment);
  if (sourceNote) check(tags.filter(t => t === 'details').length === 1 && tags.filter(t => t === 'summary').length === 1, 'STATIC_SOURCE_ORIGINAL');
  else check(tags.length > 0 && element.content.replace(/<[^>]*>/g, '').trim().length > 0, 'STATIC_TEXT_EMPTY');
  return fragment;
}
async function staticImageSize(element: Json, scene: Json, dataDir: string) {
  check(element.type === 'image' && Object.keys(element).every(k => staticImageFields.includes(k)) && element.rotate === 0, 'STATIC_IMAGE_FIELDS');
  check(typeof element.src === 'string' && element.src.startsWith(`/api/classroom-media/${scene.stageId}/media/`) && /^\/api\/classroom-media\/[A-Za-z0-9_-]+\/media\/[A-Za-z0-9_.-]+\.png$/.test(element.src), 'STATIC_IMAGE_SOURCE');
  const bytes = await privateRead(path.join(dataDir, 'classrooms', scene.stageId, 'media', path.basename(element.src)));
  check(bytes.length >= 24 && bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])) && bytes.toString('ascii', 12, 16) === 'IHDR', 'STATIC_IMAGE_PNG');
  const width = bytes.readUInt32BE(16), height = bytes.readUInt32BE(20);
  check(width > 0 && height > 0, 'STATIC_IMAGE_PNG');
  // The unchanged save guard also checks this file against the current media ledger.
  return { width, height };
}
function staticSourceContent(note: Json) {
  check(staticPlain(note.summary, 100) && Array.isArray(note.paragraphs) && note.paragraphs.length > 0 && note.paragraphs.length <= 16 && note.paragraphs.every((v: unknown) => staticPlain(v, 4000)) && Array.isArray(note.sources) && note.sources.length > 0 && note.sources.length <= 16, 'STATIC_SOURCE_CONTENT');
  const sources = note.sources.map((source: unknown) => {
    check(staticKeys(source, ['url', 'readAt']), 'STATIC_SOURCE_ENTRY');
    const value = source as Json;
    check(staticPlain(value.url, 2048) && !/\s/.test(value.url) && typeof value.readAt === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/.test(value.readAt) && Number.isFinite(Date.parse(value.readAt)), 'STATIC_SOURCE_ENTRY');
    let url: URL; try { url = new URL(value.url); } catch { fail('STATIC_SOURCE_URL'); }
    check(['http:', 'https:'].includes(url!.protocol) && !url!.username && !url!.password && url!.hostname, 'STATIC_SOURCE_URL');
    return `<p>${staticEscape(value.url)}</p><p>本地材料核对时间：${staticEscape(value.readAt)}</p>`;
  });
  // Fixed collapsed note: the adult-only reading panel opens upward within the slide.
  // URLs are visible text, never links; callers cannot supply markup, CSS or events.
  return `<details style="pointer-events:auto;position:relative;color:#333"><summary style="pointer-events:auto;box-sizing:border-box;min-height:140px;padding:40px 16px;font-size:40px;line-height:54px;cursor:pointer">${staticEscape(note.summary)}</summary><div tabindex="0" style="pointer-events:auto;position:absolute;bottom:140px;left:0;width:100%;height:360px;overflow:auto;box-sizing:border-box;background-color:#fff;border:2px solid #c9b990;padding:20px;font-size:40px;line-height:1.35;overflow-wrap:anywhere;word-break:break-all;z-index:10">${note.paragraphs.map((v: string) => `<p>${staticEscape(v)}</p>`).join('')}${sources.join('')}</div></details>`;
}
async function revisedSavedSlideStatic(scene: Json, input: SavedSlideStaticRepairInput, dataDir: string) {
  check(scene.type === 'slide' && scene.content?.type === 'slide' && jsonObject(scene.content.canvas) && Array.isArray(scene.content.canvas.elements), 'SAVED_SLIDE_ONLY');
  const canvas = scene.content.canvas, width = canvas.viewportSize, height = width * canvas.viewportRatio;
  check(Number.isFinite(width) && width > 0 && Number.isFinite(height) && height > 0 && (!canvas.animations || (Array.isArray(canvas.animations) && canvas.animations.length === 0)), 'SAVED_SLIDE_CANVAS');
  const original = canvas.elements as Json[], actions = scene.actions;
  check(original.every(e => jsonObject(e) && safeId(e.id)) && new Set(original.map(e => e.id)).size === original.length && Array.isArray(actions) && actions.every(a => jsonObject(a) && safeId(a.id)) && new Set(actions.map((a: Json) => a.id)).size === actions.length, 'SAVED_SLIDE_ELEMENT_IDS');
  const bytes = await privateRead(input.staticEditsPath);
  check(digestBytes(bytes) === input.staticEditsSha256 && bytes.length > 0 && bytes.length <= 1024 * 1024, 'STATIC_EDITS_SHA');
  let edits: Json; try { edits = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); } catch { fail('STATIC_EDITS_JSON'); }
  const names = ['sourceNotes', 'geometryEdits', 'plainTextReplacements', 'appendPlainTexts', 'spotlightBindings'];
  check(jsonObject(edits!) && Object.keys(edits!).length > 0 && Object.keys(edits!).every(k => names.includes(k)) && Object.values(edits!).every(v => Array.isArray(v) && v.length <= 128) && Object.values(edits!).some(v => v.length > 0), 'STATIC_EDITS_SHAPE');
  const revised = structuredClone(scene), elements = revised.content.canvas.elements as Json[], fields = new Set<string>(), notes = new Set<string>(), appended = new Map<string, string>();
  const existing = (edit: Json, changed: string[]) => {
    check(safeId(edit.elementId), 'STATIC_ELEMENT_ID');
    const index = original.findIndex(e => e.id === edit.elementId), old = original[index];
    check(old && edit.beforeElementSha256 === textbookDigest(old), 'STATIC_ELEMENT_SHA');
    for (const field of changed) { const key = edit.elementId + ':' + field; check(!fields.has(key), 'STATIC_DUPLICATE_EDIT'); fields.add(key); }
    return { old, target: elements[index] };
  };
  for (const edit of edits!.geometryEdits ?? []) {
    check(staticKeys(edit, ['elementId', 'beforeElementSha256', 'left', 'top', 'width', 'height']), 'STATIC_GEOMETRY_SHAPE');
    const { old, target } = existing(edit, ['geometry']);
    if (old.type === 'image') { const size = await staticImageSize(old, scene, dataDir); check(Math.abs(edit.width * size.height - edit.height * size.width) <= 0.000001 * size.width * size.height, 'STATIC_IMAGE_RATIO'); }
    else staticTextTree(old);
    check(staticRect(edit, width, height), 'STATIC_BOUNDS');
    for (const key of ['left', 'top', 'width', 'height']) target[key] = edit[key];
  }
  for (const edit of edits!.plainTextReplacements ?? []) {
    check(staticKeys(edit, ['elementId', 'beforeElementSha256', 'text']), 'STATIC_REPLACEMENT_SHAPE');
    const { old, target } = existing(edit, ['content']), tree = staticTextTree(old);
    check(staticPlain(edit.text, 300) && actions.some((a: Json) => a.type === 'speech' && typeof a.text === 'string' && a.text.includes(edit.text)), 'STATIC_TEXT_NOT_IN_SPEECH');
    const first = (tree as any).childNodes.find((n: any) => n.tagName === 'p');
    const style = first?.attrs.find((a: any) => a.name === 'style')?.value;
    target.content = `<p${style ? ` style="${staticEscape(style)}"` : ''}>${staticEscape(edit.text)}</p>`;
  }
  for (const edit of edits!.sourceNotes ?? []) {
    check(staticKeys(edit, ['elementId', 'beforeElementSha256', 'left', 'top', 'width', 'height', 'summary', 'paragraphs', 'sources']), 'STATIC_SOURCE_SHAPE');
    const { old, target } = existing(edit, ['content', 'geometry']); staticTextTree(old, true);
    check(staticRect(edit, width, height) && edit.top >= 360 && edit.height >= 160 && edit.width >= 300 && staticPlain(edit.summary, 100) && edit.width >= Array.from(edit.summary).length * 40 + 52, 'STATIC_SOURCE_BOUNDS');
    for (const key of ['left', 'top', 'width', 'height']) target[key] = edit[key];
    target.content = staticSourceContent(edit); notes.add(target.id);
  }
  for (const edit of edits!.appendPlainTexts ?? []) {
    check(staticKeys(edit, ['id', 'left', 'top', 'width', 'height', 'text', 'fontSize']) && safeId(edit.id) && !elements.some(e => e.id === edit.id), 'STATIC_APPEND_SHAPE');
    check(staticPlain(edit.text, 32) && [32,40,48,56,64,72,76,80,96].includes(edit.fontSize) && staticRect(edit, width, height) && edit.height >= edit.fontSize * 1.35 + 20 && edit.width >= Array.from(edit.text).length * edit.fontSize + 20, 'STATIC_APPEND_BOUNDS');
    elements.push({ id: edit.id, type: 'text', left: edit.left, top: edit.top, width: edit.width, height: edit.height, rotate: 0, content: `<p style="font-size:${edit.fontSize}px;text-align:center;line-height:1.35">${staticEscape(edit.text)}</p>`, defaultColor: '#333333', defaultFontName: 'Microsoft YaHei' });
    appended.set(edit.id, edit.text);
  }
  const before = new Map<string, Json>(), targetIds = new Set<string>(), actionIds = new Set(actions.map((a: Json) => a.id));
  for (const b of edits!.spotlightBindings ?? []) {
    check(staticKeys(b, ['speechId', 'elementId']) && safeId(b.speechId) && safeId(b.elementId) && !before.has(b.speechId) && !targetIds.has(b.elementId), 'STATIC_SPOTLIGHT_BINDING');
    const speech = actions.find((a: Json) => a.id === b.speechId && a.type === 'speech'), index = elements.findIndex(e => e.id === b.elementId), target = elements[index];
    check(speech && target && !notes.has(target.id), 'STATIC_SPOTLIGHT_TARGET');
    if (target.type === 'image') await staticImageSize(target, scene, dataDir); else staticTextTree(target);
    check(target.rotate === 0 && staticRect(target, width, height), 'STATIC_SPOTLIGHT_BOUNDS');
    check(elements.slice(index + 1).every(e => ['left', 'top', 'width', 'height', 'rotate'].every(k => Number.isFinite(e[k])) && e.rotate === 0 && !staticOverlap(target, e)), 'STATIC_SPOTLIGHT_OCCLUDED');
    check(!actions.some((a: Json) => a.type === 'spotlight' && a.elementId === target.id), 'STATIC_SPOTLIGHT_ALREADY_PRESENT');
    if (appended.has(target.id)) check(typeof speech.text === 'string' && speech.text.includes(appended.get(target.id)!), 'STATIC_TEXT_NOT_IN_SPEECH');
    const id = `saved-slide-static-spotlight-${textbookDigest({ sceneId: scene.id, speechId: b.speechId, elementId: b.elementId }).slice(0, 32)}`;
    check(!actionIds.has(id), 'SAVED_SLIDE_ACTION_IDS'); actionIds.add(id); targetIds.add(target.id);
    before.set(b.speechId, { id, type: 'spotlight', elementId: target.id });
  }
  check([...appended.keys()].every(id => targetIds.has(id)), 'STATIC_APPEND_WITHOUT_SPEECH');
  revised.actions = actions.flatMap((a: Json) => before.has(a.id) ? [before.get(a.id), a] : [a]);
  check(textbookDigest(revised) !== textbookDigest(scene), 'NO_CHANGE');
  return revised;
}
async function savedInputs(input: SavedRepairInput, env: RepairEnvironment, mode: SavedRepairMode = 'html') {
  const fields = mode === 'html'
    ? 'jobDir,originalSceneFileSha256,originalScenePath,originalSceneSha256,revisedHtmlPath,revisedHtmlSha256,sceneId,stageId'
    : mode === 'slide-static'
      ? 'jobDir,originalSceneFileSha256,originalScenePath,originalSceneSha256,sceneId,stageId,staticEditsPath,staticEditsSha256'
    : 'jobDir,originalSceneFileSha256,originalScenePath,originalSceneSha256,sceneId,spotlightBindingsPath,spotlightBindingsSha256,stageId';
  check(Object.keys(input).sort().join(',') === fields, 'SAVED_INPUT_SHAPE');
  check(/^[A-Za-z0-9_-]{1,160}$/.test(input.stageId) && typeof input.sceneId === 'string' && input.sceneId.length > 0 && input.sceneId.length <= 160, 'SAVED_ID');
  const dataDir = await fs.realpath(env.dataDir);
  const originalBytes = await privateRead(input.originalScenePath);
  check(digestBytes(originalBytes) === input.originalSceneFileSha256, 'SAVED_SOURCE_FILE_SHA');
  const scene = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(originalBytes));
  check(textbookDigest(scene) === input.originalSceneSha256 && scene.id === input.sceneId && scene.stageId === input.stageId, 'SAVED_SOURCE_SCENE_SHA');
  let revised: Json;
  if (mode === 'slide-static') {
    revised = await revisedSavedSlideStatic(scene, input as SavedSlideStaticRepairInput, dataDir);
  } else if (mode === 'slide-spotlight') {
    revised = await revisedSavedSlideSpotlights(scene, input as SavedSlideSpotlightRepairInput);
  } else {
    const htmlInput = input as SavedSceneRepairInput;
    check(scene.type === 'interactive' && scene.content?.type === 'interactive' && typeof scene.content.html === 'string', 'HTML_ONLY');
    check(scene.content.widgetConfig?.html === undefined && (scene.content.url === undefined || scene.content.url === ''), 'DUPLICATE_HTML_UNSUPPORTED');
    const html = await privateRead(htmlInput.revisedHtmlPath);
    check(digestBytes(html) === htmlInput.revisedHtmlSha256 && html.length > 0 && html.length <= 4 * 1024 * 1024, 'HTML_SHA');
    revised = structuredClone(scene);
    revised.content.html = new TextDecoder('utf-8', { fatal: true }).decode(html);
    check(revised.content.html !== scene.content.html, 'NO_CHANGE');
  }
  check(validateScene(scene).valid && validateScene(revised).valid, 'STRICT_DSL');
  const job = path.resolve(input.jobDir);
  const cookies = (await privateRead(path.join(job, 'owner.cookies'))).toString();
  const owners = cookies.split(/\r?\n/).map(line => line.replace(/^#HttpOnly_/, '')).filter(line => line && !line.startsWith('#')).map(line => line.split('\t')).filter(parts => parts.length === 7 && parts[5] === 'anonymous_id').map(parts => parts[6]);
  check(owners.length === 1 && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(owners[0]), 'OWNER_COOKIE');
  const ownerOutcome = await resolveRequestOwner({ headers: new Headers({ cookie: `anonymous_id=${owners[0]}` }) });
  if (!ownerOutcome.ok || ownerOutcome.principal.assurance === 'minted') {
    throw new Error('TEXTBOOK_REPAIR_OWNER_COOKIE');
  }
  const ownerId = ownerOutcome.principal.ownerId;
  const ownerFingerprint = digestBytes(owners[0]);
  const jobState = JSON.parse((await privateRead(path.join(job, 'state.json'))).toString());
  check(typeof jobState.sessionId === 'string' && jobState.sessionId.length > 0, 'JOB_SESSION');
  const dispatch = JSON.parse((await privateRead(path.join(job, 'dispatch.json'))).toString());
  const frozenFile = JSON.parse((await privateRead(path.join(job, 'frozen.json'))).toString());
  check(dispatch.ownerFingerprint === ownerFingerprint && textbookContractSnapshotFromFrozenFile(frozenFile).sha256, 'JOB_BINDING');
  const ledgerPath = path.join(dataDir, 'classrooms', input.stageId, 'textbook-authoring-candidate.json');
  return { sessionId: jobState.sessionId as string, stageId: input.stageId, scene, revised: revised as Scene, ownerId, ownerFingerprint, frozenFile, ledgerPath, dataDir };
}
type SavedState = Awaited<ReturnType<typeof savedInputs>>;
async function savedLedger(state: SavedState): Promise<Json> {
  const value = JSON.parse((await privateRead(state.ledgerPath)).toString());
  unseal(value);
  return value;
}
async function savedAuthority(q: Queryable, state: SavedState, lock: boolean) {
  const session = (await q.query('SELECT owner_id, prompt, status, deleted_at, lease_worker_id FROM agent_sessions WHERE id=$1' + (lock ? ' FOR UPDATE' : ''), [state.sessionId])).rows[0];
  check(session && session.owner_id === state.ownerId && session.deleted_at === null && ['succeeded', 'failed', 'cancelled'].includes(String(session.status)) && session.lease_worker_id === null, 'SESSION_NOT_TERMINAL_OWNED');
  const meta = (await q.query('SELECT owner_id, deleted_at FROM stage_meta WHERE stage_id=$1' + (lock ? ' FOR UPDATE' : ''), [state.stageId])).rows[0];
  check(meta && meta.owner_id === state.ownerId && meta.deleted_at === null, 'STAGE_NOT_OWNED');
  const frozen = textbookContractFromPrompt(String(session.prompt));
  check(frozen && textbookDigest(frozen) === textbookDigest(textbookContractSnapshotFromFrozenFile(state.frozenFile)), 'SESSION_FROZEN_MISMATCH');
  const document = await new PgDocumentStore(q, { withTransaction: async body => body(q) }).loadDocument(state.stageId) as CourseDocument | null;
  check(document && (document.outline as Json)?.producerRef === state.sessionId, 'DOCUMENT_SESSION_MISMATCH');
  return { frozen: frozen!, document: document! };
}
function savedDescribe(input: SavedRepairInput, state: SavedState, document: CourseDocument, ledger: Json, frozen: NonNullable<ReturnType<typeof textbookContractFromPrompt>>, mode: SavedRepairMode = 'html') {
  const matches = document.scenes.filter(s => s.id === state.scene.id || s.order === state.scene.order);
  check(matches.length === 1 && matches[0].id === state.scene.id && textbookDigest(matches[0]) === input.originalSceneSha256, 'SAVED_SCENE_CHANGED_OR_MISSING');
  check(ledger.sessionId === state.sessionId && ledger.stageId === state.stageId && textbookDigest(ledger.frozenContract) === textbookDigest(frozen), 'LEDGER_BINDING');
  check(Array.isArray(ledger.scenes) && ledger.scenes.length === document.scenes.length && document.scenes.every(s => ledger.scenes.some((e: Json) => e.sceneId === s.id && e.order === s.order && e.sha256 === textbookDigest(s) && e.canonicalJson === textbookCanonical(s) && e.contractSha256 === frozen.sha256)), 'LEDGER_DOCUMENT');
  const after = { ...document, scenes: document.scenes.map(s => s.id === state.scene.id ? state.revised : s).sort((a, b) => a.order - b.order) };
  const afterLedger = { ...unseal(ledger), scenes: after.scenes.map(s => ({ sceneId: s.id, order: s.order, sha256: textbookDigest(s), canonicalJson: textbookCanonical(s), contractSha256: frozen.sha256 })) };
  return seal({ schemaVersion: savedContract(mode).plan, verification: 'static_only_not_play_audio_or_publication', input, sessionId: state.sessionId, stageId: state.stageId, sceneId: state.scene.id, order: state.scene.order, ownerFingerprint: state.ownerFingerprint, contractSha256: frozen.sha256, originalSceneSha256: textbookDigest(state.scene), revisedSceneSha256: textbookDigest(state.revised), beforeDocumentSha256: textbookDigest(document), afterDocumentSha256: textbookDigest(after), beforeCandidateSha256: ledger.sha256, afterCandidateSha256: textbookDigest(afterLedger) });
}
async function savedDryGuard(state: SavedState, frozen: NonNullable<ReturnType<typeof textbookContractFromPrompt>>, document: CourseDocument) {
  const validated = new Error('SAVED_REPAIR_DRY_RUN_VALIDATED');
  const guard = createTextbookAuthoringGuard(frozen, state.sessionId, { classroomsDir: path.join(state.dataDir, 'classrooms'), ownsStage: async () => false });
  const target = { loadDocument: async () => document, putScene: async () => { throw validated; } } as unknown as CourseStore;
  try { await guard.wrapStore(target).putScene(state.stageId, state.revised); }
  catch (error) { if (error === validated) return; throw error; }
  fail('DRY_RUN_UNEXPECTED');
}
/** Read-only plan for one existing scene. Its original is evidence, not a rejected generation. */
async function prepareSavedRepair(input: SavedRepairInput, env: RepairEnvironment, mode: SavedRepairMode): Promise<Json> {
  const state = await savedInputs(input, env, mode);
  return transaction(env, true, async q => {
    const { frozen, document } = await savedAuthority(q, state, false);
    const ledger = await savedLedger(state);
    const plan = savedDescribe(input, state, document, ledger, frozen, mode);
    await savedDryGuard(state, frozen, document);
    check((await savedLedger(state)).sha256 === ledger.sha256, 'ATOMIC_LEDGER_FENCE');
    return plan;
  });
}
/** Explicit mode-bound replacement. No paid call or automatic retry. */
async function runSavedRepair(plan: Json, approvedPlanSha256: string, env: RepairEnvironment, mode: SavedRepairMode): Promise<Json> {
  unseal(plan);
  check(plan.schemaVersion === savedContract(mode).plan && plan.sha256 === approvedPlanSha256, 'PLAN_APPROVAL_SHA');
  const state = await savedInputs(plan.input, env, mode);
  const directory = path.join(state.dataDir, savedContract(mode).directory, digestBytes(state.sessionId), state.stageId, plan.sha256);
  const intentPath = path.join(directory, 'intent.json');
  const originalPath = path.join(directory, 'original-scene.json');
  const receiptPath = path.join(directory, 'receipt.json');
  let priorIntent: Json | undefined;
  try { priorIntent = JSON.parse((await privateRead(intentPath)).toString()); } catch (error: any) { if (error.code !== 'ENOENT') throw error; }
  if (priorIntent) {
    check(textbookCanonical(priorIntent) === textbookCanonical(plan), 'INTENT_COLLISION');
    check((await privateRead(originalPath)).toString() === textbookCanonical(state.scene) + '\n', 'SAVED_SNAPSHOT_COLLISION');
  }
  const result = await transaction(env, false, async (q, pool) => {
    const { frozen, document } = await savedAuthority(q, state, true);
    // Read the full sealed ledger only after acquiring session and stage locks.
    const ledger = await savedLedger(state);
    let before = document;
    let beforeLedger = ledger;
    const actualSha = textbookDigest(document);
    if (priorIntent && actualSha === plan.afterDocumentSha256) {
      check(document.scenes.filter(s => s.id === state.scene.id).length === 1 && document.scenes.some(s => s.id === state.scene.id && textbookDigest(s) === plan.revisedSceneSha256), 'RECOVERY_SCENE');
      // Unlike rejected-scene insertion recovery, restore the original saved page.
      before = { ...document, scenes: document.scenes.map(s => s.id === state.scene.id ? state.scene : s) };
    }
    if (priorIntent && ledger.sha256 === plan.afterCandidateSha256) {
      const body = unseal(ledger);
      check(body.scenes.filter((s: Json) => s.sceneId === state.scene.id).length === 1, 'RECOVERY_LEDGER');
      beforeLedger = seal({ ...body, scenes: body.scenes.map((s: Json) => s.sceneId === state.scene.id ? { sceneId: state.scene.id, order: state.scene.order, sha256: textbookDigest(state.scene), canonicalJson: textbookCanonical(state.scene), contractSha256: frozen.sha256 } : s) });
    }
    check(textbookCanonical(savedDescribe(plan.input, state, before, beforeLedger, frozen, mode)) === textbookCanonical(plan), 'PLAN_STALE');
    check(actualSha === plan.beforeDocumentSha256 || (priorIntent && actualSha === plan.afterDocumentSha256), 'DOCUMENT_CHANGED');
    await savedDryGuard(state, frozen, before);
    check((await savedLedger(state)).sha256 === ledger.sha256, 'ATOMIC_LEDGER_FENCE');
    await immutable(originalPath, state.scene);
    await immutable(intentPath, plan);
    let fenceCalls = 0;
    const ownerStore = createOwnerBoundDocumentStore({ pool, ownerId: state.ownerId, validateScene, validateStage: validateAppStage,
      mutationFence: async tx => {
        const current = await savedAuthority(tx, state, true);
        check(textbookDigest(current.document) === (fenceCalls++ === 0 ? plan.beforeDocumentSha256 : plan.afterDocumentSha256), 'ATOMIC_DOCUMENT_FENCE');
        check((await savedLedger(state)).sha256 === ledger.sha256, 'ATOMIC_LEDGER_FENCE');
      },
    });
    const store = ownerStore as unknown as CourseStore;
    const target = actualSha === plan.afterDocumentSha256
      ? new Proxy(store, { get(t, key) { if (key === 'putScene') return async () => {}; const value = Reflect.get(t, key); return typeof value === 'function' ? value.bind(t) : value; } })
      : store;
    await createTextbookAuthoringGuard(frozen, state.sessionId, { classroomsDir: path.join(state.dataDir, 'classrooms'), ownsStage: async () => false }).wrapStore(target).putScene(state.stageId, state.revised);
    const final = await savedAuthority(q, state, true);
    check(textbookDigest(final.document) === plan.afterDocumentSha256, 'AFTER_DOCUMENT');
    check((await savedLedger(state)).sha256 === plan.afterCandidateSha256, 'AFTER_LEDGER');
    return seal({ schemaVersion: savedContract(mode).receipt, status: 'static_candidate_accepted', verification: 'static_only_not_play_audio_or_publication', planSha256: plan.sha256, originalSceneFileSha256: plan.input.originalSceneFileSha256, originalSceneSha256: plan.originalSceneSha256, sessionId: plan.sessionId, stageId: plan.stageId, sceneId: plan.sceneId, sceneSha256: plan.revisedSceneSha256, documentSha256: plan.afterDocumentSha256, candidateSha256: plan.afterCandidateSha256, providerCalls: 0 });
  });
  await immutable(receiptPath, result);
  return result;
}

export const prepareSavedSceneRepair = (input: SavedSceneRepairInput, env: RepairEnvironment) => prepareSavedRepair(input, env, 'html');
export const runSavedSceneRepair = (plan: Json, approvedPlanSha256: string, env: RepairEnvironment) => runSavedRepair(plan, approvedPlanSha256, env, 'html');
export const prepareSavedSlideSpotlightRepair = (input: SavedSlideSpotlightRepairInput, env: RepairEnvironment) => prepareSavedRepair(input, env, 'slide-spotlight');
export const runSavedSlideSpotlightRepair = (plan: Json, approvedPlanSha256: string, env: RepairEnvironment) => runSavedRepair(plan, approvedPlanSha256, env, 'slide-spotlight');

export const prepareSavedSlideStaticRepair = (input: SavedSlideStaticRepairInput, env: RepairEnvironment) => prepareSavedRepair(input, env, 'slide-static');
export const runSavedSlideStaticRepair = (plan: Json, approvedPlanSha256: string, env: RepairEnvironment) => runSavedRepair(plan, approvedPlanSha256, env, 'slide-static');

/** No rejected scene is invented: reconstruct only a genuinely absent frozen quiz. */
export interface MissingLockedQuizInput {
  jobDir: string;
  stageId: string;
  page: number;
  expectedCurrentDocumentSha256: string;
  expectedCurrentCandidateSha256: string;
  /** Exact stage-owned PNGs, created locally before this read-only review. */
  assets: MissingLockedQuizAssets['assets'];
}
const missingQuizSchema = 'mira.textbook.missing-locked-quiz-plan.v1';
async function missingQuizInputs(input: MissingLockedQuizInput, env: RepairEnvironment) {
  check(Object.keys(input).sort().join(',') === 'assets,expectedCurrentCandidateSha256,expectedCurrentDocumentSha256,jobDir,page,stageId', 'INPUT_SHAPE');
  check(safeId(input.stageId) && Number.isInteger(input.page) && input.page > 0 &&
    [input.expectedCurrentDocumentSha256, input.expectedCurrentCandidateSha256].every(s => /^[a-f0-9]{64}$/.test(s)), 'CURRENT_SNAPSHOT_SHA');
  check(Array.isArray(input.assets) && input.assets.length <= 32 && new Set(input.assets.map(a => a.assetKey)).size === input.assets.length, 'MISSING_QUIZ_ASSETS');
  const dataDir = await fs.realpath(env.dataDir), job = path.resolve(input.jobDir);
  const cookies = (await privateRead(path.join(job, 'owner.cookies'))).toString();
  const owners = cookies.split(/\r?\n/).map(line => line.replace(/^#HttpOnly_/, '')).filter(line => line && !line.startsWith('#')).map(line => line.split('\t')).filter(p => p.length === 7 && p[5] === 'anonymous_id').map(p => p[6]);
  check(owners.length === 1 && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(owners[0]), 'OWNER_COOKIE');
  const ownerOutcome = await resolveRequestOwner({ headers: new Headers({ cookie: `anonymous_id=${owners[0]}` }) });
  if (!ownerOutcome.ok || ownerOutcome.principal.assurance === 'minted') {
    throw new Error('TEXTBOOK_REPAIR_OWNER_COOKIE');
  }
  const ownerId = ownerOutcome.principal.ownerId;
  const ownerFingerprint = digestBytes(owners[0]);
  const state = JSON.parse((await privateRead(path.join(job, 'state.json'))).toString());
  const dispatch = JSON.parse((await privateRead(path.join(job, 'dispatch.json'))).toString());
  const frozenFile = JSON.parse((await privateRead(path.join(job, 'frozen.json'))).toString());
  check(typeof state.sessionId === 'string' && state.sessionId && dispatch.ownerFingerprint === ownerFingerprint && textbookContractSnapshotFromFrozenFile(frozenFile), 'JOB_BINDING');
  const ledgerPath = path.join(dataDir, 'classrooms', input.stageId, 'textbook-authoring-candidate.json');
  const ledger = JSON.parse((await privateRead(ledgerPath)).toString()); unseal(ledger);
  const assetBytes = new Map<string, Buffer>();
  for (const asset of input.assets) {
    check(jsonObject(asset) && Object.keys(asset).sort().join(',') === 'assetKey,height,sha256,src,width' &&
      safeId(asset.assetKey) && /^[a-f0-9]{64}$/.test(asset.sha256) && Number.isInteger(asset.width) && Number.isInteger(asset.height) && asset.width > 0 && asset.height > 0, 'MISSING_QUIZ_ASSETS');
    const prefix = `/api/classroom-media/${input.stageId}/media/`;
    check(asset.src.startsWith(prefix) && /^[A-Za-z0-9_.-]+\.png$/.test(asset.src.slice(prefix.length)), 'MISSING_QUIZ_ASSET_PATH');
    const file = path.join(dataDir, 'classrooms', input.stageId, 'media', asset.src.slice(prefix.length));
    check(await fs.realpath(file) === file, 'SYMLINK_REFUSED');
    const raw = await privateRead(file);
    check(raw.length > 0 && raw.length <= 32 * 1024 * 1024 && digestBytes(raw) === asset.sha256, 'MISSING_QUIZ_PNG_SHA');
    const image = sharp(raw, { limitInputPixels: 40_000_000 }), meta = await image.metadata();
    check(meta.format === 'png' && meta.width === asset.width && meta.height === asset.height, 'MISSING_QUIZ_PNG_FORMAT');
    await image.raw().toBuffer(); // Decode all pixels, not just an apparently valid header.
    assetBytes.set(asset.assetKey, raw);
  }
  return { input, sessionId: state.sessionId as string, ownerId, ownerFingerprint, frozenFile, ledger, ledgerPath, dataDir, assetBytes };
}
type MissingQuizState = Awaited<ReturnType<typeof missingQuizInputs>>;
async function missingQuizAuthority(q: Queryable, state: MissingQuizState, lock: boolean) {
  const session = (await q.query('SELECT owner_id, prompt, status, deleted_at, lease_worker_id FROM agent_sessions WHERE id=$1' + (lock ? ' FOR UPDATE' : ''), [state.sessionId])).rows[0];
  check(session && session.owner_id === state.ownerId && session.deleted_at === null && ['succeeded', 'failed', 'cancelled'].includes(String(session.status)) && session.lease_worker_id === null, 'SESSION_NOT_TERMINAL_OWNED');
  const meta = (await q.query('SELECT owner_id, deleted_at FROM stage_meta WHERE stage_id=$1' + (lock ? ' FOR UPDATE' : ''), [state.input.stageId])).rows[0];
  check(meta && meta.owner_id === state.ownerId && meta.deleted_at === null, 'STAGE_NOT_OWNED');
  const frozen = textbookContractFromPrompt(String(session.prompt));
  check(frozen && textbookDigest(frozen) === textbookDigest(textbookContractSnapshotFromFrozenFile(state.frozenFile)), 'SESSION_FROZEN_MISMATCH');
  const document = await new PgDocumentStore(q, { withTransaction: async body => body(q) }).loadDocument(state.input.stageId) as CourseDocument | null;
  check(document && (document.outline as Json)?.producerRef === state.sessionId, 'DOCUMENT_SESSION_MISMATCH');
  return { frozen: frozen!, document: document! };
}
function describeMissingQuiz(state: MissingQuizState, document: CourseDocument, frozen: NonNullable<ReturnType<typeof textbookContractFromPrompt>>) {
  const { input, ledger } = state;
  check(textbookDigest(document) === input.expectedCurrentDocumentSha256 && ledger.sha256 === input.expectedCurrentCandidateSha256, 'STALE_BEFORE');
  check(ledger.stageId === input.stageId && ledger.sessionId === state.sessionId && textbookDigest(ledger.frozenContract) === textbookDigest(frozen), 'LEDGER_BINDING');
  check(ledger.scenes.length === document.scenes.length && document.scenes.every(s => ledger.scenes.some((e: Json) => e.sceneId === s.id && e.sha256 === textbookDigest(s))), 'LEDGER_DOCUMENT');
  const page = frozen.contract.pagePlan.find(p => p.page === input.page);
  check(page && page.type === 'quiz' && Array.isArray(page.questionIds) && page.questionIds.length > 0, 'MISSING_QUIZ_FROZEN_PAGE');
  const locks = frozen.contract.lockedAssessments.filter(q => q.page === input.page);
  check(locks.length === page!.questionIds!.length && new Set(page!.questionIds).size === locks.length && page!.questionIds!.every((id: string) => locks.some(q => q.id === id)), 'MISSING_QUIZ_LOCKS');
  check(!document.scenes.some(s => s.order === input.page), 'PAGE_EXISTS');
  const keys = new Set(locks.flatMap(q => [q.visualAsset, ...q.choices.map((c: Json) => c.asset)]).filter(Boolean));
  const missing = [...keys].filter(key => !ledger.assetBindings.some((b: Json) => b.assetKey === key));
  check(input.assets.length === missing.length && input.assets.every(a => missing.includes(a.assetKey)), 'MISSING_QUIZ_ASSET_SCOPE');
  const bindings = [...ledger.assetBindings, ...input.assets.map(a => ({ ...a, bindingVersion: 1, status: 'author_candidate' }))];
  const byKey = new Map(bindings.map((b: Json) => [b.assetKey, b]));
  const questions: Json[] = page!.questionIds!.map((id: string) => {
    const q = locks.find(q => q.id === id)!;
    check(q.type === 'single' && q.choices.every((c: Json) => byKey.has(c.asset)) && (!q.visualAsset || byKey.has(q.visualAsset)), 'MISSING_QUIZ_ASSET_SCOPE');
    const visual = (key: string, alt: string) => ({ kind: 'image', src: byKey.get(key)!.src, alt });
    return { id: q.id, type: q.type, question: q.question, points: q.points, hasAnswer: true,
      options: q.choices.map((c: Json) => ({ value: c.value, label: c.label })), answer: Array.isArray(q.answer) ? q.answer : [q.answer], analysis: q.analysis,
      optionVisuals: Object.fromEntries(q.choices.map((c: Json) => [c.value, visual(c.asset, c.label)])),
      ...(q.visualAsset ? { visual: visual(q.visualAsset, q.question) } : {}) };
  });
  const scene: Scene = { id: 'missing-quiz-' + textbookDigest({ sessionId: state.sessionId, stageId: input.stageId, page: input.page }).slice(0, 32),
    stageId: input.stageId, order: input.page, title: page!.title, type: 'quiz', content: { type: 'quiz', questions },
    actions: questions.map(q => ({ id: 'locked-speech-' + digestBytes(q.id).slice(0, 32), type: 'speech', text: q.question })) } as Scene;
  check(validateScene(scene).valid && !document.scenes.some(s => s.id === scene.id), 'STRICT_DSL');
  const after = { ...document, scenes: [...document.scenes, scene].sort((a, b) => a.order - b.order) };
  const nextLedger = { ...unseal(ledger), assetBindings: bindings, scenes: after.scenes.map(s => ({ sceneId: s.id, order: s.order, sha256: textbookDigest(s), canonicalJson: textbookCanonical(s), contractSha256: frozen.sha256 })) };
  return { scene, after, nextLedger, plan: seal({ schemaVersion: missingQuizSchema, verification: 'static_only_not_play_audio_or_publication', input,
    sessionId: state.sessionId, stageId: input.stageId, sceneId: scene.id, contractSha256: frozen.sha256, ownerFingerprint: state.ownerFingerprint,
    beforeDocumentSha256: textbookDigest(document), beforeCandidateSha256: ledger.sha256,
    afterDocumentSha256: textbookDigest(after), afterCandidateSha256: textbookDigest(nextLedger), sceneSha256: textbookDigest(scene),
    assetProvenance: 'operator_deterministic_png', speechSource: 'lockedAssessments.question', questionIds: page!.questionIds }) };
}
function missingQuizGuard(state: MissingQuizState, frozen: NonNullable<ReturnType<typeof textbookContractFromPrompt>>, useNewAssets: boolean) {
  return createTextbookAuthoringGuard(frozen, state.sessionId, { classroomsDir: path.join(state.dataDir, 'classrooms'), ownsStage: async () => false,
    ...(useNewAssets ? { missingLockedQuizAssets: { page: state.input.page, expectedCandidateSha256: state.input.expectedCurrentCandidateSha256, assets: state.input.assets } } : {}) });
}
async function missingQuizDry(state: MissingQuizState, frozen: NonNullable<ReturnType<typeof textbookContractFromPrompt>>, document: CourseDocument, scene: Scene, useNewAssets = true) {
  const validated = new Error('MISSING_QUIZ_DRY_VALIDATED');
  const store = { loadDocument: async () => document, putScene: async () => { throw validated; } } as unknown as CourseStore;
  try { await missingQuizGuard(state, frozen, useNewAssets).wrapStore(store).putScene(state.input.stageId, scene); }
  catch (e) { if (e === validated) return; throw e; }
  fail('DRY_RUN_UNEXPECTED');
}
export async function prepareMissingLockedQuiz(input: MissingLockedQuizInput, env: RepairEnvironment): Promise<Json> {
  const state = await missingQuizInputs(input, env);
  return transaction(env, true, async q => {
    const { frozen, document } = await missingQuizAuthority(q, state, false), described = describeMissingQuiz(state, document, frozen);
    await missingQuizDry(state, frozen, document, described.scene);
    return described.plan;
  });
}
async function immutablePng(file: string, raw: Buffer) {
  const handle = await fs.open(file, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600).catch(async e => {
    if (e.code !== 'EEXIST') throw e;
    check((await privateRead(file)).equals(raw), 'IMMUTABLE_COLLISION');
    return null;
  });
  if (handle) { try { await handle.writeFile(raw); await handle.sync(); } finally { await handle.close(); } }
}
export async function runMissingLockedQuiz(plan: Json, approvedPlanSha256: string, env: RepairEnvironment): Promise<Json> {
  unseal(plan); check(plan.schemaVersion === missingQuizSchema && plan.sha256 === approvedPlanSha256, 'PLAN_APPROVAL_SHA');
  const state = await missingQuizInputs(plan.input, env);
  const directory = path.join(state.dataDir, 'textbook-missing-locked-quiz-repairs', digestBytes(state.sessionId), state.input.stageId, plan.sha256);
  let intent: Json | undefined;
  try { intent = JSON.parse((await privateRead(path.join(directory, 'intent.json'))).toString()); } catch (e: unknown) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e; }
  if (intent) check(textbookCanonical(intent) === textbookCanonical(plan), 'INTENT_COLLISION');
  const result = await transaction(env, false, async (q, pool) => {
    const { frozen, document } = await missingQuizAuthority(q, state, true);
    state.ledger = JSON.parse((await privateRead(state.ledgerPath)).toString()); unseal(state.ledger);
    const actualDocumentSha = textbookDigest(document), actualLedgerSha = state.ledger.sha256;
    check(actualDocumentSha === plan.beforeDocumentSha256 || (intent && actualDocumentSha === plan.afterDocumentSha256), 'DOCUMENT_CHANGED');
    check(actualLedgerSha === plan.beforeCandidateSha256 || (intent && actualLedgerSha === plan.afterCandidateSha256), 'CANDIDATE_CHANGED');
    const before = intent ? JSON.parse((await privateRead(path.join(directory, 'original-document.json'))).toString()) as CourseDocument : document;
    const beforeLedger = intent ? JSON.parse((await privateRead(path.join(directory, 'original-candidate.json'))).toString()) : state.ledger;
    unseal(beforeLedger);
    const described = describeMissingQuiz({ ...state, ledger: beforeLedger }, before, frozen);
    check(textbookCanonical(described.plan) === textbookCanonical(plan), 'PLAN_STALE');
    await missingQuizDry(state, frozen, before, described.scene, actualLedgerSha === plan.beforeCandidateSha256);
    const ledgerUnchanged = async () => {
      const current = JSON.parse((await privateRead(state.ledgerPath)).toString()); unseal(current);
      check(current.sha256 === actualLedgerSha, 'ATOMIC_LEDGER_FENCE');
    };
    await ledgerUnchanged();
    await immutable(path.join(directory, 'original-document.json'), before);
    await immutable(path.join(directory, 'original-candidate.json'), beforeLedger);
    for (const asset of state.input.assets) await immutablePng(path.join(directory, asset.sha256 + '.png'), state.assetBytes.get(asset.assetKey)!);
    await immutable(path.join(directory, 'intent.json'), plan);
    let fences = 0;
    const store = createOwnerBoundDocumentStore({ pool, ownerId: state.ownerId, validateScene, validateStage: validateAppStage,
      mutationFence: async tx => {
        const current = await missingQuizAuthority(tx, state, true);
        check(textbookDigest(current.document) === (fences++ === 0 ? plan.beforeDocumentSha256 : plan.afterDocumentSha256), 'ATOMIC_DOCUMENT_FENCE');
        await ledgerUnchanged();
      } }) as unknown as CourseStore;
    const target = actualDocumentSha === plan.afterDocumentSha256
      ? new Proxy(store, { get(t, key) { if (key === 'putScene') return async () => {}; const v = Reflect.get(t, key); return typeof v === 'function' ? v.bind(t) : v; } }) : store;
    await missingQuizGuard(state, frozen, actualLedgerSha === plan.beforeCandidateSha256).wrapStore(target).putScene(state.input.stageId, described.scene);
    const final = await missingQuizAuthority(q, state, true);
    check(textbookDigest(final.document) === plan.afterDocumentSha256, 'AFTER_DOCUMENT');
    const ledger = JSON.parse((await privateRead(state.ledgerPath)).toString()); unseal(ledger);
    check(ledger.sha256 === plan.afterCandidateSha256, 'AFTER_LEDGER');
    return seal({ schemaVersion: 'mira.textbook.missing-locked-quiz-receipt.v1', status: 'static_candidate_accepted', verification: 'static_only_not_play_audio_or_publication',
      planSha256: plan.sha256, sessionId: state.sessionId, stageId: state.input.stageId, sceneId: described.scene.id,
      sceneSha256: textbookDigest(described.scene), documentSha256: plan.afterDocumentSha256, candidateSha256: plan.afterCandidateSha256,
      assetProvenance: 'operator_deterministic_png', providerCalls: 0 });
  });
  await immutable(path.join(directory, 'receipt.json'), result);
  return result;
}
