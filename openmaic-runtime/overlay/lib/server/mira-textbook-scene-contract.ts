import { createHash, randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { parse, type DefaultTreeAdapterTypes as Tree } from 'parse5';
import type { Scene } from '@/lib/types/stage';
import type { PictureDomContract } from '@openmaic/generation';
import type { CourseStore, CourseDocument } from './agent-runtime/course-tools';
import { CLASSROOMS_DIR } from './classroom-storage';
import { assertLearningInteractiveSyntax } from './mira-formal-learning-contract';
import { archiveRejectedTextbookScene, TextbookSceneValidationError } from './mira-textbook-rejected-scene';
import { formalSceneImageReferences } from './mira-formal-media';

const START = '\nMIRA_TEXTBOOK_SCENE_AUTHORING_CONTRACT:\n';
const END = '\nEND_MIRA_TEXTBOOK_SCENE_AUTHORING_CONTRACT\n';
const AUTHOR_START = '\nMIRA_TEXTBOOK_AUTHOR_DISPATCH_CONTRACT:\n';
const AUTHOR_END = '\nEND_MIRA_TEXTBOOK_AUTHOR_DISPATCH_CONTRACT\n';
const HEX = /^[a-f0-9]{64}$/;
const CATALOG_ID = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}$/;
const STAGE_ID = /^[A-Za-z0-9_-]{1,160}$/;
const CUE_ID = /^[A-Za-z0-9_-]{1,128}$/;
type Json = Record<string, any>;
const nonempty = (v: unknown): v is string => typeof v === 'string' && !!v.trim();
const object = (v: unknown): v is Json => !!v && typeof v === 'object' && !Array.isArray(v);
function fail(code: string, diagnostics: Json = {}): never {
  throw new TextbookSceneValidationError(code, diagnostics);
}
function compareCodePoints(a: string, b: string): number {
  const left = Array.from(a, (c) => c.codePointAt(0)!);
  const right = Array.from(b, (c) => c.codePointAt(0)!);
  for (let i = 0; i < Math.min(left.length, right.length); i++)
    if (left[i] !== right[i]) return left[i] - right[i];
  return left.length - right.length;
}
/** Match Python sort_keys even for numeric-looking and non-BMP object keys. */
export function textbookCanonical(v: any): string {
  if (Array.isArray(v))
    return '[' + v.map((item) => textbookCanonical(item ?? null)).join(',') + ']';
  if (object(v))
    return (
      '{' +
      Object.keys(v)
        .filter((k) => v[k] !== undefined)
        .sort(compareCodePoints)
        .map((k) => JSON.stringify(k) + ':' + textbookCanonical(v[k]))
        .join(',') +
      '}'
    );
  return JSON.stringify(v);
}
export const textbookDigest = (v: unknown): string =>
  createHash('sha256').update(textbookCanonical(v)).digest('hex');
function safeContractJson(v: unknown): void {
  if (typeof v === 'number' && !Number.isSafeInteger(v)) fail('CONTRACT_NUMBER_UNSUPPORTED');
  if (Array.isArray(v)) for (const item of v) safeContractJson(item);
  else if (object(v)) for (const item of Object.values(v)) safeContractJson(item);
}

export interface FrozenTextbookContract {
  schemaVersion: 'mira.frozen-textbook-scene-authoring.v1';
  contract: {
    schemaVersion: 'mira.textbook.scene-authoring-contract.v1';
    binding: Json;
    catalogEvidence: Json;
    teacherContract: Json;
    interactionPolicy: Json;
    qualityRules: string[];
    scopeReview: Json;
    pagePlan: Json[];
    lockedAssessments: Json[];
  };
  sha256: string;
}
export interface FrozenTextbookAuthorDispatch {
  schemaVersion: 'mira.frozen-textbook-author-dispatch.v1';
  contract: {
    schemaVersion: 'mira.textbook.author-dispatch-contract.v1';
    sourceSceneContractSha256: string;
    binding: Json;
    catalogEvidence: Json;
    teacherContract: Json;
    policyRef: Json;
    authoringRules: { id: string; requirement: string }[];
    qualityRules: string[];
    courseScope: Json;
    officialResourceSummary: Json;
    pagePlan: Json[];
    lockedAssessments: Json[];
  };
  sha256: string;
}
export type TextbookAuthoringContract = FrozenTextbookContract | FrozenTextbookAuthorDispatch;
export interface TextbookPageInput {
  stageId: string;
  order: number;
  type: string;
  title: string;
  widgetType?: string;
  widgetOutline?: Json;
  media?: { src: string; assetKey?: string; description?: string }[];
}
export interface TextbookPageContext {
  text: string;
  brief: string;
  /** The immutable opening-envelope generation profile; missing means legacy v1. */
  textbookPromptProfile?: 'frozen-textbook-v1' | 'frozen-textbook-v2';
  pictureDomContract?: PictureDomContract;
  /** Present only when this server-frozen page declared an authoritative plan. */
  speechPlan?: unknown;
  widgetOutline?: Json;
  /** Derived only from this verified frozen page's locked assessments. */
  quizConfig?: {
    questionCount: number;
    difficulty: 'medium';
    questionTypes: 'single'[];
  };
}
interface AssetBinding {
  assetKey: string;
  src: string;
  sha256: string;
  width: number;
  height: number;
  bindingVersion: number;
  status: 'author_candidate';
}
export interface MissingLockedQuizAssets {
  page: number;
  expectedCandidateSha256: string;
  assets: { assetKey: string; src: string; sha256: string; width: number; height: number }[];
}
interface Candidate extends Json {
  schemaVersion: 'mira.textbook.authoring-candidate.v1';
  sessionId: string;
  stageId: string;
  frozenContract: TextbookAuthoringContract;
  assetBindings: AssetBinding[];
  bindingHistory: { assetKey: string; from: AssetBinding; to: AssetBinding }[];
  scenes: {
    sceneId: string;
    order: number;
    sha256: string;
    canonicalJson: string;
    contractSha256: string;
  }[];
}

function assertLegacyTextbookContract(raw: unknown): asserts raw is FrozenTextbookContract {
  safeContractJson(raw);
  if (
    !object(raw) ||
    Object.keys(raw).sort().join(',') !== 'contract,schemaVersion,sha256' ||
    raw.schemaVersion !== 'mira.frozen-textbook-scene-authoring.v1' ||
    !object(raw.contract) ||
    raw.sha256 !== textbookDigest(raw.contract)
  )
    fail('CONTRACT_INTEGRITY');
  const c = raw.contract;
  if (
    Object.keys(c).sort().join(',') !==
      'binding,catalogEvidence,interactionPolicy,lockedAssessments,pagePlan,qualityRules,schemaVersion,scopeReview,teacherContract' ||
    c.schemaVersion !== 'mira.textbook.scene-authoring-contract.v1' ||
    !object(c.binding) ||
    !/^primary_[1-6]$/.test(c.binding.gradeCode) ||
    !['chinese', 'math', 'english', 'science'].includes(c.binding.subject) ||
    ['editionId', 'revisionId', 'nodeId', 'unitId'].some((k) => !CATALOG_ID.test(c.binding[k])) ||
    !['upper', 'lower', 'full'].includes(c.binding.volume) ||
    !['six_year', 'five_four'].includes(c.binding.schoolSystem) ||
    (c.binding.schoolSystem === 'five_four' && c.binding.gradeCode === 'primary_6') ||
    !nonempty(c.binding.unitTitle) ||
    !nonempty(c.binding.lessonTitle) ||
    !object(c.catalogEvidence) ||
    !HEX.test(c.catalogEvidence.manifestSha256) ||
    !HEX.test(c.catalogEvidence.lessonScopeSha256) ||
    !object(c.teacherContract) ||
    c.teacherContract.subject !== c.binding.subject ||
    ['teacherProfileId', 'teacherProfileHash', 'teacherName', 'voiceId', 'languageCode'].some(
      (k) => !nonempty(c.teacherContract[k]),
    ) ||
    !Number.isSafeInteger(c.teacherContract.teacherProfileVersion) ||
    c.teacherContract.teacherProfileVersion < 1 ||
    !object(c.scopeReview) ||
    !Object.keys(c.scopeReview).length ||
    !Array.isArray(c.qualityRules) ||
    !c.qualityRules.length ||
    c.qualityRules.some((x: unknown) => typeof x !== 'string' || !x.trim()) ||
    !object(c.interactionPolicy) ||
    c.interactionPolicy.schemaVersion !== 'mira.frozen-interaction-policy.v1' ||
    !object(c.interactionPolicy.policy) ||
    c.interactionPolicy.sha256 !== textbookDigest(c.interactionPolicy.policy) ||
    !Array.isArray(c.pagePlan) ||
    !c.pagePlan.length ||
    !Array.isArray(c.lockedAssessments)
  )
    fail('CONTRACT_INVALID');
  const seen = new Set<string>();
  for (const [index, p] of c.pagePlan.entries()) {
    if (
      !object(p) ||
      p.page !== index + 1 ||
      !['slide', 'interactive', 'quiz'].includes(p.type) ||
      typeof p.title !== 'string' ||
      !p.title.trim() ||
      !nonempty(p.move)
    )
      fail('PAGE_PLAN_INVALID');
    if (
      p.narrationGuidance !== undefined &&
      (!Array.isArray(p.narrationGuidance) ||
        (p.narrationGuidance.length && p.type !== 'quiz') ||
        p.narrationGuidance.some((x: unknown) => typeof x !== 'string' || !x.trim()) ||
        new Set(p.narrationGuidance).size !== p.narrationGuidance.length)
    )
      fail('QUIZ_GUIDANCE_INVALID');
    const ids = p.questionIds ?? [];
    if (
      !Array.isArray(ids) ||
      ids.some((id) => !CATALOG_ID.test(id)) ||
      new Set(ids).size !== ids.length ||
      (p.type === 'quiz' &&
        (!ids.length ||
          (['primary_1', 'primary_2'].includes(c.binding.gradeCode) && ids.length !== 1))) ||
      (p.type !== 'quiz' && ids.length)
    )
      fail('LOCKED_QUESTION_SCOPE');
  }
  for (const q of c.lockedAssessments) {
    if (
      !object(q) ||
      !CATALOG_ID.test(q.id) ||
      seen.has(q.id) ||
      typeof q.question !== 'string' ||
      !q.question.trim() ||
      q.type !== 'single' ||
      !Number.isSafeInteger(q.page) ||
      !Number.isInteger(q.points) ||
      q.points <= 0 ||
      !nonempty(q.analysis) ||
      (q.visualAsset !== undefined && !CATALOG_ID.test(q.visualAsset)) ||
      !Array.isArray(q.choices) ||
      q.choices.length < 2 ||
      q.choices.length > 6 ||
      q.choices.some(
        (o: Json) =>
          !object(o) ||
          !nonempty(o.value) ||
          !nonempty(o.label) ||
          (['primary_1', 'primary_2'].includes(c.binding.gradeCode) && !CATALOG_ID.test(o.asset)) ||
          (o.asset !== undefined && !CATALOG_ID.test(o.asset)),
      ) ||
      new Set(q.choices.map((o: Json) => o.value)).size !== q.choices.length
    )
      fail('LOCKED_QUESTION_INVALID');
    const page = c.pagePlan[q.page - 1];
    if (!page || page.type !== 'quiz' || !page.questionIds.includes(q.id))
      fail('LOCKED_QUESTION_SCOPE');
    const answers = Array.isArray(q.answer) ? q.answer : [q.answer];
    if (
      typeof q.answer !== 'string' ||
      !answers.length ||
      answers.some((a: string) => !q.choices.some((o: Json) => o.value === a))
    )
      fail('LOCKED_ANSWER_INVALID');
    if (
      (page.narrationGuidance ?? []).some(
        (line: string) => line === q.question || line === q.analysis,
      )
    )
      fail('QUIZ_GUIDANCE_INVALID');
    seen.add(q.id);
  }
  const planned = c.pagePlan.flatMap((p: Json) => (p.type === 'quiz' ? p.questionIds : []));
  if (
    planned.length !== seen.size ||
    new Set(planned).size !== seen.size ||
    planned.some((id: string) => !seen.has(id))
  )
    fail('LOCKED_QUESTION_SCOPE');
}

function assertAuthorDispatchContract(raw: unknown): asserts raw is FrozenTextbookAuthorDispatch {
  safeContractJson(raw);
  if (
    !object(raw) ||
    Object.keys(raw).sort().join(',') !== 'contract,schemaVersion,sha256' ||
    raw.schemaVersion !== 'mira.frozen-textbook-author-dispatch.v1' ||
    !object(raw.contract) ||
    raw.sha256 !== textbookDigest(raw.contract)
  )
    fail('CONTRACT_INTEGRITY');
  const c = raw.contract;
  if (
    Object.keys(c).sort().join(',') !==
      'authoringRules,binding,catalogEvidence,courseScope,lockedAssessments,officialResourceSummary,pagePlan,policyRef,qualityRules,schemaVersion,sourceSceneContractSha256,teacherContract' ||
    c.schemaVersion !== 'mira.textbook.author-dispatch-contract.v1' ||
    !HEX.test(c.sourceSceneContractSha256) ||
    !object(c.policyRef) ||
    Object.keys(c.policyRef).sort().join(',') !== 'policyId,schemaVersion,sha256,version' ||
    c.policyRef.schemaVersion !== 'mira.frozen-interaction-policy.v1' ||
    !nonempty(c.policyRef.policyId) ||
    !Number.isSafeInteger(c.policyRef.version) ||
    c.policyRef.version < 1 ||
    !HEX.test(c.policyRef.sha256) ||
    !Array.isArray(c.authoringRules) ||
    !c.authoringRules.length ||
    c.authoringRules.some(
      (rule: unknown) =>
        !object(rule) ||
        Object.keys(rule).sort().join(',') !== 'id,requirement' ||
        !nonempty(rule.id) ||
        !nonempty(rule.requirement) ||
        ['official_source_review_before_authoring', 'review_actual_play'].includes(rule.id),
    ) ||
    new Set(c.authoringRules.map((rule: Json) => rule.id)).size !== c.authoringRules.length ||
    !object(c.courseScope) ||
    Object.hasOwn(c.courseScope, 'officialResourceReview') ||
    !object(c.officialResourceSummary)
  )
    fail('CONTRACT_INVALID');
  const official = c.officialResourceSummary;
  if (
    Object.keys(official).sort().join(',') !==
      'adaptation,classHours,officialTextbook,schemaVersion,sha256' ||
    !nonempty(official.schemaVersion) ||
    !HEX.test(official.sha256) ||
    !object(official.officialTextbook) ||
    !Array.isArray(official.classHours) ||
    !official.classHours.length ||
    !object(official.adaptation) ||
    official.classHours.some((hour: unknown) => {
      if (
        !object(hour) ||
        Object.keys(hour).sort().join(',') !==
          'classHourId,learningObjectives,resources,title' ||
        !nonempty(hour.classHourId) ||
        !nonempty(hour.title) ||
        !Array.isArray(hour.learningObjectives) ||
        !hour.learningObjectives.length ||
        hour.learningObjectives.some((goal: unknown) => !nonempty(goal)) ||
        !object(hour.resources) ||
        !Object.keys(hour.resources).length
      )
        return true;
      return Object.values(hour.resources).some(
        (resource: unknown) =>
          !object(resource) ||
          Object.keys(resource).sort().join(',') !== 'findings,locations,status' ||
          !nonempty(resource.status) ||
          !Array.isArray(resource.locations) ||
          !Array.isArray(resource.findings),
      );
    })
  )
    fail('CONTRACT_INVALID');

  // Reuse the established binding, teacher, page and locked-assessment guard.
  // The compact projection intentionally carries only a policy reference and
  // author-facing rules; neither is expanded back into the opening prompt.
  const policyIdentity = {
    schemaVersion: c.policyRef.schemaVersion,
    policyId: c.policyRef.policyId,
    version: c.policyRef.version,
  };
  const legacyContract = {
    schemaVersion: 'mira.textbook.scene-authoring-contract.v1' as const,
    binding: c.binding,
    catalogEvidence: c.catalogEvidence,
    teacherContract: c.teacherContract,
    interactionPolicy: {
      schemaVersion: 'mira.frozen-interaction-policy.v1',
      policy: policyIdentity,
      sha256: textbookDigest(policyIdentity),
    },
    qualityRules: c.qualityRules,
    scopeReview: Object.keys(c.courseScope).length
      ? c.courseScope
      : { authorDispatchSourceSha256: c.sourceSceneContractSha256 },
    pagePlan: c.pagePlan,
    lockedAssessments: c.lockedAssessments,
  };
  assertLegacyTextbookContract({
    schemaVersion: 'mira.frozen-textbook-scene-authoring.v1',
    contract: legacyContract,
    sha256: textbookDigest(legacyContract),
  });
}

export function assertTextbookContract(raw: unknown): asserts raw is TextbookAuthoringContract {
  if (object(raw) && raw.schemaVersion === 'mira.frozen-textbook-author-dispatch.v1') {
    assertAuthorDispatchContract(raw);
    return;
  }
  assertLegacyTextbookContract(raw);
}

/** Only the immutable opening request is authority; follow-ups/tool booleans cannot downgrade it. */
export function textbookContractFromPrompt(prompt: string): TextbookAuthoringContract | undefined {
  const hasLegacy = prompt.includes('MIRA_TEXTBOOK_SCENE_AUTHORING_CONTRACT');
  const hasAuthorDispatch = prompt.includes('MIRA_TEXTBOOK_AUTHOR_DISPATCH_CONTRACT');
  if (!hasLegacy && !hasAuthorDispatch) return undefined;
  if (hasLegacy && hasAuthorDispatch) fail('CONTRACT_ENVELOPE_INVALID');
  const start = hasAuthorDispatch ? AUTHOR_START : START;
  const end = hasAuthorDispatch ? AUTHOR_END : END;
  const parts = prompt.split(start);
  if (parts.length !== 2 || parts[1].split(end).length !== 2) fail('CONTRACT_ENVELOPE_INVALID');
  let raw: unknown;
  try {
    raw = JSON.parse(parts[1].split(end)[0]);
  } catch {
    fail('CONTRACT_ENVELOPE_INVALID');
  }
  assertTextbookContract(raw);
  return raw;
}

/**
 * Select the job field without broadening a repair consumer's validation.
 * Historical repair helpers intentionally accept a smaller frozen fixture and
 * validate only the leaves they use. Formal session/candidate entry points call
 * textbookContractFromFrozenFile below for the complete schema check.
 */
export function textbookContractSnapshotFromFrozenFile(raw: unknown): Json {
  if (!object(raw)) fail('CONTRACT_INTEGRITY');
  const compact = raw.schemaVersion === 'mira.operator.workbench-authoring.v4';
  const contract = compact ? raw.authorDispatchContract : raw.sceneContract;
  if (!object(contract)) fail('CONTRACT_INTEGRITY');
  return contract;
}

/** Select and fully validate the same immutable contract used by the opening prompt. */
export function textbookContractFromFrozenFile(raw: unknown): TextbookAuthoringContract {
  if (object(raw) && raw.schemaVersion === 'mira.operator.workbench-authoring.v4') {
    const compact = raw.authorDispatchContract;
    const source = raw.sceneContract;
    assertAuthorDispatchContract(compact);
    assertLegacyTextbookContract(source);
    if (compact.contract.sourceSceneContractSha256 !== source.sha256)
      fail('CONTRACT_SOURCE_MISMATCH');
    return compact;
  }
  const contract = textbookContractSnapshotFromFrozenFile(raw);
  assertTextbookContract(contract);
  return contract;
}

function pageFor(
  frozen: TextbookAuthoringContract,
  input: Pick<TextbookPageInput, 'order' | 'type' | 'title' | 'widgetType' | 'widgetOutline'>,
): Json {
  const p = frozen.contract.pagePlan[input.order - 1];
  if (
    !p ||
    p.page !== input.order ||
    p.type !== input.type ||
    p.title !== input.title ||
    (p.widgetType && p.widgetType !== input.widgetType)
  )
    fail('PAGE_SCOPE_MISMATCH');
  if (
    p.widgetOutline &&
    input.widgetOutline &&
    textbookDigest(p.widgetOutline) !== textbookDigest(input.widgetOutline)
  )
    fail('PAGE_SCOPE_MISMATCH');
  return p;
}
function htmlDetails(html: string): {
  cues: Json[];
  images: string[];
  marker: boolean;
  markerCount: number;
} {
  const document = parse(html);
  let markerCount = 0;
  const blocks: string[] = [];
  const images: string[] = [];
  const visit = (node: Tree.Node, parent?: string) => {
    if ('tagName' in node) {
      const attrs = Object.fromEntries(node.attrs.map((a) => [a.name, a.value]));
      if (
        node.tagName === 'meta' &&
        attrs.name === 'mira-responsive-activity' &&
        parent === 'head'
      ) {
        if (attrs.content !== 'low-reading-v1') fail('RESPONSIVE_MARKER_INVALID', { requiredContent: 'low-reading-v1' });
        markerCount++;
      }
      if (node.tagName === 'script') {
        if (attrs.src || attrs.type === 'module') fail('EXTERNAL_RESOURCE', { category: 'script-source-or-module', tag: node.tagName });
        if (attrs.id === 'mira-narration-cues') {
          if (attrs.type !== 'application/json') fail('CUES_INVALID', { category: 'cue-container-type', expected: 'application/json' });
          blocks.push(node.childNodes.map((n) => ('value' in n ? n.value : '')).join(''));
        }
      }
      if (
        ['iframe', 'object', 'embed', 'audio', 'video', 'source'].includes(node.tagName) ||
        (node.tagName === 'link' && attrs.href)
      )
        fail('EXTERNAL_RESOURCE', { category: 'unsupported-element', tag: node.tagName });
      if (node.tagName === 'img') {
        if (!attrs.src || attrs.srcset) fail('IMAGE_BINDING_MISSING', { category: !attrs.src ? 'img-src-missing' : 'img-srcset-unsupported' });
        images.push(attrs.src);
      }
      // Templates are inert and cannot provide the required marker/cues/pictures.
      if (node.tagName === 'template') return;
    }
    if ('childNodes' in node)
      for (const child of node.childNodes) visit(child, 'tagName' in node ? node.tagName : parent);
  };
  visit(document);
  // Keep the same forbidden language and whole-document scan, but identify the
  // actual match so an operator can repair the saved rejection without guessing.
  const forbidden: [string, RegExp][] = [
    ['browser-speech', /speechSynthesis|SpeechSynthesisUtterance/],
    ['audio-constructor', /\bnew\s+Audio\s*\(/],
    ['browser-storage', /\b(?:localStorage|sessionStorage|indexedDB)\b/],
    ['cookie-access', /document\s*\.\s*cookie/],
    ['network-api', /\b(?:fetch|XMLHttpRequest|WebSocket|EventSource)\b/],
    ['narration-helper-override', /(?:window\s*\.\s*miraNarrate\s*=(?!=)|function\s+miraNarrate\b)/],
  ];
  for (const [category, pattern] of forbidden) {
    const match = pattern.exec(html);
    if (match) fail('UNSAFE_AUDIO_OR_STORAGE', {
      category, token: match[0], offset: match.index,
      line: html.slice(0, match.index).split('\n').length,
      scan: 'complete-html-including-comments',
    });
  }
  const external = /@import\b|url\(\s*["']?(?:https?:|\/\/|data:)/i.exec(html);
  if (external) fail('EXTERNAL_RESOURCE', { category: 'css-import-or-url', token: external[0], offset: external.index });
  assertLearningInteractiveSyntax(html);
  let cues: Json[] = [];
  if (blocks.length) {
    if (blocks.length !== 1) fail('CUES_INVALID', { category: 'cue-container-count', actual: blocks.length, expected: 1 });
    let payload: Json;
    try {
      payload = JSON.parse(blocks[0]);
    } catch {
      fail('CUES_INVALID', { category: 'cue-json-invalid' });
    }
    if (
      payload!.schemaVersion !== 'mira.interactive.narration-cues.v1' ||
      !Array.isArray(payload!.cues)
    )
      fail('CUES_INVALID', { category: 'cue-schema-invalid', expected: 'mira.interactive.narration-cues.v1' });
    cues = payload!.cues;
    if (
      !cues.length ||
      cues.length > 120 ||
      cues.some(
        (c) =>
          !object(c) ||
          !CUE_ID.test(c.id) ||
          typeof c.text !== 'string' ||
          !c.text.trim() ||
          c.text !== c.text.trim() ||
          Array.from(c.text).length > 1000,
      ) ||
      new Set(cues.map((c) => c.id)).size !== cues.length
    )
      fail('CUES_INVALID', { category: 'cue-items-invalid', count: cues.length });
  }
  return { cues, images, marker: markerCount === 1, markerCount };
}

function sceneImages(scene: Scene): string[] {
  const refs = new Set(formalSceneImageReferences(scene));
  const add = (v: any) => {
    if (v?.kind === 'image' && typeof v.src === 'string') refs.add(v.src);
    if (v?.kind === 'people')
      for (const member of v.members ?? [])
        if (typeof member.src === 'string') refs.add(member.src);
    if (v?.kind === 'relationship')
      for (const actor of v.actors ?? [])
        if (typeof actor.src === 'string') refs.add(actor.src);
  };
  if (scene.content.type === 'quiz')
    for (const q of scene.content.questions) {
      add(q.visual);
      for (const v of Object.values(q.optionVisuals ?? {})) add(v);
      for (const feedback of Object.values(q.optionFeedback ?? {})) add(feedback?.visual);
    }
  return [...refs];
}

/** Static contract checks, never a claim that a game or pictured meaning was play-tested. */
export function assertTextbookScene(
  scene: Scene,
  frozen: TextbookAuthoringContract,
  bindings: AssetBinding[],
): void {
  if (scene.content.type !== scene.type) fail('PAGE_SCOPE_MISMATCH');
  const p = pageFor(frozen, {
    order: scene.order,
    type: scene.type,
    title: scene.title,
    widgetType: (scene.content as any).widgetType,
  });
  const low = ['primary_1', 'primary_2'].includes(frozen.contract.binding.gradeCode);
  const speech = (scene.actions ?? []).filter((a) => a.type === 'speech') as {
    id: string;
    text: string;
  }[];
  if (
    !speech.length ||
    speech.some((a) => !a.id || !a.text?.trim()) ||
    new Set(speech.map((a) => a.id)).size !== speech.length
  )
    fail('SPEECH_MISSING');
  const byKey = new Map(bindings.map((b) => [b.assetKey, b]));
  if (scene.content.type === 'interactive') {
    if (typeof scene.content.html !== 'string') fail('INLINE_HTML_REQUIRED');
    const h = htmlDetails(scene.content.html);
    if (low && (!h.marker || !h.images.length || !h.cues.length))
      fail('LOW_READING_INTERACTIVE_INCOMPLETE', {
        missing: [!h.marker && 'one-head-responsive-meta', !h.images.length && 'real-img', !h.cues.length && 'static-narration-cues'].filter(Boolean),
        counts: { headResponsiveMarkers: h.markerCount, images: h.images.length, cues: h.cues.length },
      });
    if (
      h.cues.length &&
      (h.cues.length !== speech.length ||
        new Set(h.cues.map((c) => c.text)).size !== h.cues.length ||
        h.cues.some((c) => speech.filter((a) => a.text === c.text).length !== 1))
    )
      fail('CUE_SPEECH_MISMATCH', {
        cueCount: h.cues.length, speechCount: speech.length,
        unmatchedCueIds: h.cues.filter((c) => speech.filter((a) => a.text === c.text).length !== 1).map((c) => c.id),
        unmatchedSpeechIds: speech.filter((a) => h.cues.filter((c) => c.text === a.text).length !== 1).map((a) => a.id),
      });
  }
  if (scene.content.type === 'quiz') {
    const qs = scene.content.questions;
    if (textbookDigest(qs.map((q) => q.id)) !== textbookDigest(p.questionIds))
      fail('LOCKED_QUESTION_SCOPE');
    // Only the selected-option renderer releases these exact lines after an
    // answer. They are not a general extension of the frozen narration scope.
    const feedbackLines = qs.flatMap((q) =>
      object(q.optionFeedback)
        ? Object.values(q.optionFeedback).flatMap((feedback) =>
            object(feedback) && nonempty(feedback.text) ? [{ question: q, text: feedback.text }] : [],
          )
        : [],
    );
    const isExactSelectedFeedback = (action: { id: string; text: string }) => {
      const matches = feedbackLines.filter((line) => line.text === action.text);
      if (matches.length !== 1 || qs.some((q) => q.question === action.text)
          || (p.narrationGuidance ?? []).includes(action.text)) return false;
      const stemIndex = speech.findIndex((a) => a.text === matches[0].question.question);
      return stemIndex >= 0 && speech.indexOf(action) > stemIndex;
    };
    for (const q of qs) {
      const lock = frozen.contract.lockedAssessments.find((a) => a.id === q.id)!;
      const expected = {
        id: lock.id,
        type: lock.type,
        question: lock.question,
        points: lock.points,
        options: lock.choices.map((c: Json) => ({
          value: c.value,
          label: c.label,
        })),
        answer: Array.isArray(lock.answer) ? lock.answer : [lock.answer],
        analysis: lock.analysis,
      };
      const actual = Object.fromEntries(Object.keys(expected).map((k) => [k, (q as any)[k]]));
      if (q.hasAnswer === false || textbookDigest(expected) !== textbookDigest(actual))
        fail('LOCKED_QUESTION_CHANGED');
      if (
        speech.filter((a) => a.text === q.question).length !== 1 ||
        speech.some(
          (a) =>
            !qs.some((t) => t.question === a.text) && !(p.narrationGuidance ?? []).includes(a.text)
            && !isExactSelectedFeedback(a),
        ) ||
        new Set(speech.map((a) => a.text)).size !== speech.length
      )
        fail('QUIZ_SPEECH_MISMATCH');
      if (lock.visualAsset) {
        const expectedVisual = byKey.get(lock.visualAsset);
        if (!expectedVisual || q.visual?.kind !== 'image' || q.visual.src !== expectedVisual.src)
          fail('QUIZ_ASSET_BINDING_MISSING');
      } else if (
        q.visual !== undefined &&
        (!object(q.visual) ||
          q.visual.kind !== 'image' ||
          !bindings.some((b) => b.src === (q.visual as { src: string }).src))
      )
        fail('QUIZ_ASSET_BINDING_MISSING');
      if (low || lock.choices.some((choice: Json) => choice.asset)) {
        if (
          !object(q.optionVisuals) ||
          Object.keys(q.optionVisuals).sort().join('\0') !==
            lock.choices
              .map((c: Json) => c.value)
              .sort()
              .join('\0')
        )
          fail('QUIZ_PICTURES_MISSING');
        const hashes = lock.choices.map((choice: Json) => {
          const b = byKey.get(choice.asset);
          const visual = q.optionVisuals![choice.value];
          if (
            !b ||
            !visual ||
            visual.kind !== 'image' ||
            visual.src !== b.src ||
            !visual.alt?.trim()
          )
            fail('QUIZ_ASSET_BINDING_MISSING');
          return b.sha256;
        });
        if (low && new Set(hashes).size !== hashes.length) fail('QUIZ_PICTURES_NOT_DISTINCT');
      }
      if (q.optionFeedback !== undefined) {
        const values = lock.choices.map((choice: Json) => choice.value).sort();
        if (!object(q.optionFeedback) || Object.keys(q.optionFeedback).sort().join('\0') !== values.join('\0'))
          fail('QUIZ_OPTION_FEEDBACK_INCOMPLETE');
        for (const value of values) {
          const feedback = q.optionFeedback[value];
          if (!object(feedback) || typeof feedback.text !== 'string' || !feedback.text.trim())
            fail('QUIZ_OPTION_FEEDBACK_INVALID');
          const visual = feedback.visual;
          if (!object(visual) || (visual.kind !== 'image' && visual.kind !== 'relationship')
              || !nonempty(visual.alt))
            fail('QUIZ_OPTION_FEEDBACK_INVALID');
          if (visual.kind === 'image') {
            const src = visual.src;
            if (typeof src !== 'string'
                || !bindings.some((binding) => binding.src === src))
              fail('QUIZ_OPTION_FEEDBACK_INVALID');
          } else if (visual.kind === 'relationship') {
            const actors = visual.actors;
            const links = visual.links;
            const allowed = new Set(['speaks-to', 'voice-match', 'mismatch', 'corrects-name', 'farewell']);
            if (!Array.isArray(actors) || actors.length < 1 || actors.length > 3
                || actors.some((actor: Json) => !object(actor) || !CATALOG_ID.test(actor.id)
                  || !nonempty(actor.src) || !nonempty(actor.alt)
                  || !['speaking', 'listening', 'observer'].includes(actor.cue)
                  || !bindings.some((binding) => binding.src === actor.src))
                || new Set(actors.map((actor: Json) => actor.id)).size !== actors.length
                || !Array.isArray(links) || links.length < 1 || links.length > 3
                || links.some((link: Json) => !object(link) || !allowed.has(link.kind)
                  || !actors.some((actor: Json) => actor.id === link.fromId)
                  || !actors.some((actor: Json) => actor.id === link.toId)))
              fail('QUIZ_OPTION_FEEDBACK_INVALID');
          } else fail('QUIZ_OPTION_FEEDBACK_INVALID');
          if (feedback.audioUrl !== undefined && (typeof feedback.audioUrl !== 'string' || !feedback.audioUrl.trim()))
            fail('QUIZ_OPTION_FEEDBACK_AUDIO_INVALID');
        }
      }
    }
  }
  const refs = sceneImages(scene);
  if (low && !refs.length) fail('TEACHING_IMAGE_MISSING');
  if (refs.some((src) => !bindings.some((b) => b.src === src))) fail('IMAGE_BINDING_MISSING');
}

export function createTextbookAuthoringGuard(
  frozenInput: unknown,
  sessionId: string,
  options: {
    classroomsDir?: string;
    rejectedScenesDir?: string;
    ownsStage?: (stageId: string) => Promise<boolean>;
    onCandidate?: (candidate: Json) => Promise<void>;
    /** Local terminal-session operator only; never rebind a saved question. */
    missingLockedQuizAssets?: MissingLockedQuizAssets;
  } = {},
) {
  assertTextbookContract(frozenInput);
  const frozen = frozenInput;
  const root = path.resolve(options.classroomsDir ?? CLASSROOMS_DIR);
  const rejectedRoot = options.rejectedScenesDir ?? (options.classroomsDir
    ? path.join(root, '.private-rejected-scenes')
    : path.join(path.dirname(root), 'textbook-rejected-scenes'));
  const inMemory = new Map<string, Candidate>();
  const writes = new Map<string, Promise<unknown>>();
  const serial = <T>(id: string, task: () => Promise<T>): Promise<T> => {
    const running = (writes.get(id) ?? Promise.resolve()).catch(() => undefined).then(task);
    writes.set(id, running);
    void running
      .finally(() => {
        if (writes.get(id) === running) writes.delete(id);
      })
      .catch(() => undefined);
    return running;
  };
  let ownerStore: CourseStore | undefined;
  const fileFor = (id: string) => {
    if (!STAGE_ID.test(id)) fail('STAGE_INVALID');
    return path.join(root, id, 'textbook-authoring-candidate.json');
  };
  async function read(id: string): Promise<Candidate> {
    if (inMemory.has(id)) return inMemory.get(id)!;
    let candidate: Candidate;
    try {
      const { sha256, ...saved } = JSON.parse(await fs.readFile(fileFor(id), 'utf8'));
      if (
        sha256 !== textbookDigest(saved) ||
        saved.schemaVersion !== 'mira.textbook.authoring-candidate.v1' ||
        saved.sessionId !== sessionId ||
        saved.stageId !== id ||
        !object(saved.frozenContract) ||
        textbookDigest(saved.frozenContract) !== textbookDigest(frozen) ||
        saved.status !== 'author_candidate' ||
        saved.verification !== 'static_contract_only_not_play_or_semantic_review' ||
        !Array.isArray(saved.assetBindings) ||
        !Array.isArray(saved.bindingHistory) ||
        !Array.isArray(saved.scenes)
      )
        fail('CANDIDATE_INTEGRITY');
      candidate = saved as Candidate;
    } catch (e: any) {
      if (e.code !== 'ENOENT') throw e;
      candidate = {
        schemaVersion: 'mira.textbook.authoring-candidate.v1',
        sessionId,
        stageId: id,
        frozenContract: frozen,
        status: 'author_candidate',
        verification: 'static_contract_only_not_play_or_semantic_review',
        assetBindings: [],
        bindingHistory: [],
        scenes: [],
      };
    }
    const recovery = options.missingLockedQuizAssets;
    if (recovery) {
      const page = frozen.contract.pagePlan.find(p => p.page === recovery.page);
      const locks = frozen.contract.lockedAssessments.filter(q => q.page === recovery.page);
      if (textbookDigest(candidate) !== recovery.expectedCandidateSha256 || !page || page.type !== 'quiz' ||
          !locks.length || candidate.scenes.some(s => s.order === recovery.page)) fail('MISSING_QUIZ_ASSET_FENCE');
      const keys = new Set(locks.flatMap(q => [q.visualAsset, ...q.choices.map((c: Json) => c.asset)]).filter(Boolean));
      const missing = [...keys].filter(key => !candidate.assetBindings.some(b => b.assetKey === key));
      if (recovery.assets.length !== missing.length || new Set(recovery.assets.map(a => a.assetKey)).size !== missing.length ||
          recovery.assets.some(a => !missing.includes(a.assetKey))) fail('MISSING_QUIZ_ASSET_SCOPE');
      for (const asset of recovery.assets) {
        if (!CATALOG_ID.test(asset.assetKey) || !asset.src.endsWith('.png')) fail('MISSING_QUIZ_ASSET_SCOPE');
        const actual = await image(asset.src, id);
        if (actual.sha256 !== asset.sha256 || actual.width !== asset.width || actual.height !== asset.height)
          fail('IMAGE_BYTES_CHANGED');
        candidate.assetBindings.push({ ...actual, assetKey: asset.assetKey, bindingVersion: 1,
          status: 'author_candidate' });
      }
    }
    inMemory.set(id, candidate);
    return candidate;
  }
  async function image(src: string, stageId: string) {
    const prefix = `/api/classroom-media/${stageId}/media/`;
    if (
      !src.startsWith(prefix) ||
      !/^[A-Za-z0-9_.-]+\.(?:png|jpg|jpeg|webp)$/.test(src.slice(prefix.length))
    )
      fail('IMAGE_NOT_STAGE_OWNED');
    const file = path.join(await fs.realpath(root), stageId, 'media', src.slice(prefix.length));
    let bytes: Buffer;
    try {
      if ((await fs.realpath(file)) !== file || (await fs.stat(file)).size > 32 * 1024 * 1024)
        fail('IMAGE_BYTES_INVALID');
      bytes = await fs.readFile(file);
    } catch (e: any) {
      if (e.message?.startsWith('TEXTBOOK_SCENE_')) throw e;
      fail('IMAGE_FILE_MISSING');
    }
    let meta;
    try {
      meta = await sharp(bytes!, { limitInputPixels: 40_000_000 }).metadata();
    } catch {
      fail('IMAGE_BYTES_INVALID');
    }
    if (!['png', 'jpeg', 'webp'].includes(meta!.format ?? '') || !meta!.width || !meta!.height)
      fail('IMAGE_BYTES_INVALID');
    return {
      src,
      sha256: createHash('sha256').update(bytes!).digest('hex'),
      width: meta!.width!,
      height: meta!.height!,
    };
  }
  async function persist(candidate: Candidate) {
    const file = fileFor(candidate.stageId);
    const pending = file + '.' + randomUUID() + '.tmp';
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(
      pending,
      JSON.stringify({ ...candidate, sha256: textbookDigest(candidate) }),
      { mode: 0o600 },
    );
    await fs.rename(pending, file);
  }
  async function verifyBytes(candidate: Candidate, scenes: Scene[]) {
    const refs = new Set(scenes.flatMap(sceneImages));
    for (const src of refs) {
      const actual = await image(src, candidate.stageId);
      if (!candidate.assetBindings.some((b) => b.src === src && b.sha256 === actual.sha256))
        fail('IMAGE_BYTES_CHANGED');
    }
  }
  return {
    context(input: TextbookPageInput): Promise<TextbookPageContext> {
      return serial(input.stageId, async () => {
        const page = pageFor(frozen, input);
        const document = await ownerStore?.loadDocument(input.stageId);
        if ((document?.outline as any)?.producerRef !== sessionId) fail('STAGE_SESSION_MISMATCH');
        const candidate = await read(input.stageId);
        if (
          document!.scenes.length !== candidate.scenes.length ||
          document!.scenes.some(
            (scene) =>
              !candidate.scenes.some(
                (saved) => saved.sceneId === scene.id && saved.sha256 === textbookDigest(scene),
              ),
          )
        ) {
          fail('SAVED_CANDIDATE_REVIEW_REQUIRED');
        }
        const next = structuredClone(candidate);
        const seen = new Set<string>();
        for (const media of input.media ?? []) {
          // Unlabelled non-assessment images still get a stable byte-derived key.
          const actual = await image(media.src, input.stageId);
          const key = media.assetKey ?? `image-${actual.sha256}`;
          if (!CATALOG_ID.test(key) || seen.has(key)) fail('ASSET_KEY_INVALID');
          seen.add(key);
          const previous = next.assetBindings.find((b) => b.assetKey === key);
          if (!previous || previous.src !== actual.src || previous.sha256 !== actual.sha256) {
            const binding: AssetBinding = {
              ...actual,
              assetKey: key,
              bindingVersion: (previous?.bindingVersion ?? 0) + 1,
              status: 'author_candidate',
            };
            if (previous)
              next.bindingHistory.push({
                assetKey: key,
                from: previous,
                to: binding,
              });
            next.assetBindings = [...next.assetBindings.filter((b) => b.assetKey !== key), binding];
          }
        }
        // Reused bindings are evidence only while their original bytes still exist.
        // Check before any provider call, including when this call supplies no media.
        for (const binding of next.assetBindings) {
          const actual = await image(binding.src, input.stageId);
          if (
            actual.sha256 !== binding.sha256 ||
            actual.width !== binding.width ||
            actual.height !== binding.height
          )
            fail('IMAGE_BYTES_CHANGED');
        }
        const locked = frozen.contract.lockedAssessments.filter((q) => q.page === input.order);
        if (
          locked.some(
            (q) => q.visualAsset && !next.assetBindings.some((b) => b.assetKey === q.visualAsset),
          )
        )
          fail('QUIZ_ASSET_BINDING_MISSING');
        if (['primary_1', 'primary_2'].includes(frozen.contract.binding.gradeCode)) {
          if (!next.assetBindings.length) fail('TEACHING_IMAGE_MISSING');
          if (
            locked.some((q) =>
              q.choices.some(
                (c: Json) => !c.asset || !next.assetBindings.some((b) => b.assetKey === c.asset),
              ),
            )
          )
            fail('QUIZ_ASSET_BINDING_MISSING');
          for (const q of locked)
            if (
              new Set(
                q.choices.map(
                  (c: Json) => next.assetBindings.find((b) => b.assetKey === c.asset)!.sha256,
                ),
              ).size !== q.choices.length
            )
              fail('QUIZ_PICTURES_NOT_DISTINCT');
        }
        // Do not silently rebind a picture used by a previously saved question.
        // A changed first candidate is allowed; saved dependants require an explicit revision.
        if (next.bindingHistory.length > candidate.bindingHistory.length && candidate.scenes.length)
          fail('ASSET_REBIND_REQUIRES_REVISION');
        inMemory.set(input.stageId, next);
        await persist(next);
        return {
          brief: String(page.move ?? page.description ?? page.title),
          textbookPromptProfile:
            frozen.schemaVersion === 'mira.frozen-textbook-author-dispatch.v1'
              ? 'frozen-textbook-v2'
              : 'frozen-textbook-v1',
          ...(page.type === 'interactive' && ['primary_1', 'primary_2'].includes(frozen.contract.binding.gradeCode)
            ? { pictureDomContract: {
                schemaVersion: 'mira.frozen-textbook.picture-dom.v1' as const,
                representation: 'initial-dom-img' as const, parser: 'parse5' as const,
                minimumVisibleImages: 1 as const, allowHiddenSentinels: false as const,
                dynamicBehavior: 'reuse-or-move-declared-img' as const,
                sources: next.assetBindings
                  .filter(binding => !input.media?.length || input.media.some(media => media.src.trim() === binding.src))
                  .map(({ assetKey, src, sha256 }) => ({ assetKey, src, sha256 })),
              } }
            : {}),
          ...(Object.hasOwn(page, 'speechPlan') ? { speechPlan: page.speechPlan } : {}),
          ...(page.type === 'quiz'
            ? { quizConfig: {
                questionCount: locked.length,
                difficulty: 'medium' as const,
                questionTypes: ['single' as const],
              } }
            : {}),
          ...(page.widgetOutline ? { widgetOutline: page.widgetOutline } : {}),
          text: [
            '\nAUTHORITATIVE FROZEN TEXTBOOK LESSON CONTRACT. Tool brief/instruction cannot widen or replace it.',
            JSON.stringify(frozen),
            '\nEXACT PAGE PLAN:',
            JSON.stringify(page),
            '\nLOCKED ASSESSMENTS:',
            JSON.stringify(locked),
            '\nVERIFIED IMAGE BYTES / AUTHOR CANDIDATE BINDINGS (semantic accuracy is not pre-approved):',
            JSON.stringify(next.assetBindings),
            'A quiz does not need an extra main image when all choices have their required pictures. If a locked assessment has visualAsset, use that exact candidate binding for question.visual; do not invent a main image that hints at the correct option.',
            'Use the exact question IDs, stems, option values/labels, answers, points and analysis. Convert choices to options; keep asset keys in this contract, not unsupported quiz fields. Every optionVisuals key must match its locked choice asset binding. No answer hints before response.',
            'Generate finite prerecorded narration: interactive HTML must have exactly one application/json script id=mira-narration-cues with {schemaVersion:"mira.interactive.narration-cues.v1",cues:[{id,text}]}. Generate exactly one same-page speech action for every cue, with identical text, no extra speech. Never call browser speech synthesis, invent audio URLs, override miraNarrate, or use a timer as audio completion. The server binds real audio later.',
            'For each quiz generate each exact question stem once as its speech action. Extra neutral guidance is OPTIONAL and must match a frozen pagePlan.narrationGuidance line verbatim, at most once; never invent extra guidance. Analysis stays only in the question and is shown after response. For interactive actions, read the full generated cue JSON and preserve every text verbatim.',
            'Only primary_1/primary_2 require picture-led choices, real img elements, one task, responsive head meta name="mira-responsive-activity" content="low-reading-v1", and the touch-target dimensions specified by this frozen page/interaction policy (do not substitute a historical default). Preserve actual state and child decisions; ready must follow that cue playing, with cancellation on hide/error. Self-contained HTML only: no CDN, external scripts/styles, storage or network calls.',
            'These constraints are structural authoring gates; never claim real play, picture meaning, narration audit, publication or mastery has passed.',
          ].join('\n'),
        };
      });
    },
    wrapStore(store: CourseStore): CourseStore {
      ownerStore = store;
      const guarded = async (doc: CourseDocument) => {
        const producer = (doc.outline as any)?.producerRef;
        if (producer !== sessionId) fail('STAGE_SESSION_MISMATCH');
        const candidate = await read(doc.stage.id);
        if (new Set(doc.scenes.map((s) => s.order)).size !== doc.scenes.length)
          fail('PAGE_SCOPE_MISMATCH');
        for (const scene of doc.scenes) {
          if (scene.stageId !== doc.stage.id) fail('STAGE_SESSION_MISMATCH');
          assertTextbookScene(scene, frozen, candidate.assetBindings);
        }
        await verifyBytes(candidate, doc.scenes);
        return {
          ...candidate,
          scenes: [...doc.scenes]
            .sort((a, b) => a.order - b.order)
            .map((s) => ({
              sceneId: s.id,
              order: s.order,
              sha256: textbookDigest(s),
              canonicalJson: textbookCanonical(s),
              contractSha256: frozen.sha256,
            })),
        };
      };
      const record = async (candidate: Candidate) => {
        inMemory.set(candidate.stageId, candidate);
        await persist(candidate);
        await options.onCandidate?.({
          schemaVersion: candidate.schemaVersion,
          stageId: candidate.stageId,
          sessionId,
          contractSha256: frozen.sha256,
          candidateSha256: textbookDigest(candidate),
          scenes: candidate.scenes.map(({ canonicalJson: _canonicalJson, ...summary }) => summary),
          verification: 'static_contract_only_not_play_or_semantic_review',
        });
      };
      return new Proxy(store, {
        get(target, property) {
          if (property === 'putScene')
            return (id: string, scene: Scene) =>
              serial(id, async () => {
                const doc = await target.loadDocument(id);
                if (!doc) fail('STAGE_MISSING');
                const next = {
                  ...doc!,
                  scenes: [...doc!.scenes.filter((s) => s.id !== scene.id), scene],
                };
                // Establish ownership and prior ledger integrity before retaining
                // anything. A foreign stage never gets a private archive here.
                if (doc!.stage.id !== id || (doc!.outline as any)?.producerRef !== sessionId || scene.stageId !== id)
                  fail('STAGE_SESSION_MISMATCH');
                const prior = await read(id);
                let candidate: Candidate;
                try {
                  candidate = await guarded(next);
                } catch (error) {
                  const rejection = error instanceof TextbookSceneValidationError ? error
                    : new TextbookSceneValidationError('VALIDATION_FAILED', { category: 'scene-validation' }, error instanceof Error ? error.message : String(error));
                  const sceneCanonicalJson = textbookCanonical(scene);
                  try {
                    // loadDocument is capability-readable; producerRef alone is
                    // not ownership. Recheck the live, server-owned owner probe.
                    if (!options.ownsStage || !(await options.ownsStage(id)))
                      throw new Error('REJECTED_SCENE_OWNER_UNVERIFIED');
                    rejection.rejection = await archiveRejectedTextbookScene({
                      root: rejectedRoot, sessionId, stageId: id, sceneCanonicalJson,
                      contractSha256: frozen.sha256, beforeDocumentSha256: textbookDigest(doc),
                      beforeCandidateSha256: textbookDigest(prior), code: rejection.message,
                      diagnostics: rejection.diagnostics,
                    });
                  } catch {
                    // An archival failure cannot imply success or authorize a
                    // repeat paid call. Preserve the original rejection code.
                    rejection.rejection = { status: 'rejected', archivalStatus: 'failed',
                      sceneSha256: textbookDigest(scene) };
                  }
                  throw rejection;
                }
                const result = await target.putScene(id, scene);
                await record(candidate);
                return result;
              });
          if (property === 'saveDocument')
            return (doc: CourseDocument) =>
              serial(doc.stage.id, async () => {
                const candidate = await guarded(doc);
                const result = await target.saveDocument(doc);
                await record(candidate);
                return result;
              });
          if (property === 'deleteDocument')
            return async () => {
              fail('DOCUMENT_REMOVAL_REQUIRES_REVIEW');
            };
          if (property === 'deleteScene')
            return (id: string, sceneId: string) =>
              serial(id, async () => {
                const doc = await target.loadDocument(id);
                if (!doc) fail('STAGE_MISSING');
                const candidate = await guarded({
                  ...doc!,
                  scenes: doc!.scenes.filter((s) => s.id !== sceneId),
                });
                const result = await target.deleteScene(id, sceneId);
                await record(candidate);
                return result;
              });
          const value = Reflect.get(target, property);
          return typeof value === 'function' ? value.bind(target) : value;
        },
      });
    },
  };
}
