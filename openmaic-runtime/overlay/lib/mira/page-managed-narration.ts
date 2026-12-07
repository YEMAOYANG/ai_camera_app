import type { Scene } from '@/lib/types/stage';
import { fixedQuizManagedSpeechIds } from './fixed-quiz-narration';

/** Private operator playback shares cue ownership, never student grading. */
export function usesTextbookPageNarration(stage: unknown): boolean {
  if (!stage || typeof stage !== 'object') return false;
  const value = stage as { fixedTextbook?: unknown; miraTextbookPreviewNarration?: unknown };
  return value.fixedTextbook === true || value.miraTextbookPreviewNarration === true;
}

/** Skipping page-owned speech emits no lecture audio. Do not briefly hide the
 * active game's narration merely because the cursor traverses those actions. */
export function lectureModeOwnsAudio(mode: string, scene: Scene, managed: ReadonlySet<string>): boolean {
  if (mode === 'live') return true;
  if (mode !== 'playing') return false;
  const actions = scene.actions ?? [];
  return !(actions.length > 0 && actions.every(action => action.type === 'speech' && managed.has(action.id)));
}

function recordedPath(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value, 'http://classroom.local');
    return !url.search && !url.hash && /^\/api\/classroom-media\/[\w-]+\/audio\/[\w-]+\.(?:wav|mp3)$/.test(url.pathname)
      ? url.pathname : null;
  } catch { return null; }
}

/** Read inert, authored manifests only. Never run an activity's JavaScript. */
function script(html: string, id: string, type?: string): string | null {
  const matches = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)].filter(match => {
    const attributes = [...match[1].matchAll(/([\w-]+)\s*=\s*(["'])(.*?)\2/g)];
    return attributes.filter(a => a[1].toLowerCase() === 'id').length === 1
      && attributes.some(a => a[1].toLowerCase() === 'id' && a[3] === id)
      && (!type || attributes.some(a => a[1].toLowerCase() === 'type' && a[3] === type));
  });
  return matches.length === 1 ? matches[0][2] : null;
}

function exactKeys(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

/** The authenticated gateway derives this before replacing media with data/blob
 * URLs. Recheck every action binding; never infer ownership by evaluating HTML.
 */
function gatewayManagedSpeechIds(scene: Scene): Set<string> {
  const none = new Set<string>();
  const value: unknown = scene.miraPageNarration;
  if (!exactKeys(value, ['schemaVersion', 'classroomId', 'sceneId', 'bindings'])
      || value.schemaVersion !== 'mira.textbook.page-narration.v1'
      || typeof value.classroomId !== 'string' || !/^tbpub_[a-f0-9]{24}$/.test(value.classroomId)
      || value.classroomId !== scene.stageId || value.sceneId !== scene.id
      || !Array.isArray(value.bindings) || value.bindings.length < 1 || value.bindings.length > 120) return none;
  if (!Array.isArray(scene.actions) || scene.actions.some(action => !action || typeof action.id !== 'string')) return none;
  const actions = new Map(scene.actions.map(action => [action.id, action]));
  if (actions.size !== scene.actions.length) return none;
  const ids = new Set<string>();
  const cueIds = new Set<string>();
  for (const binding of value.bindings) {
    if (!exactKeys(binding, ['speechId', 'cueId', 'text', 'audioPath'])
        || typeof binding.speechId !== 'string' || !/^[\w-]{1,128}$/.test(binding.speechId)
        || typeof binding.cueId !== 'string' || !/^[\w-]{1,128}$/.test(binding.cueId) || cueIds.has(binding.cueId)
        || typeof binding.text !== 'string' || !binding.text.trim() || binding.text.length > 1000
        || typeof binding.audioPath !== 'string'
        || recordedPath(binding.audioPath) !== binding.audioPath
        || !binding.audioPath.startsWith(`/api/classroom-media/${value.classroomId}/audio/`)) return none;
    const action = actions.get(binding.speechId);
    if (!action || action.type !== 'speech' || action.text !== binding.text
        || recordedPath(action.audioUrl) !== binding.audioPath) return none;
    // Several authenticated cue IDs may share one exact original sentence.
    // The action/text/path checks above still apply to every alias, and each
    // cue ID remains unique. Skip the lecture action once; retain every cue
    // binding for captions and conditional page-audio controls.
    ids.add(binding.speechId);
    cueIds.add(binding.cueId);
  }
  return ids;
}

/** The activity owns its recorded instructions and conditional feedback.
 * Only exact text AND recorded-media matches transfer out of the lecture queue.
 * Other opening lines, legacy activities and non-textbook classrooms keep their
 * original playback; action indices and saved cursors never change.
 */
export function fixedPageManagedSpeechIds(scene: Scene, fixedTextbook: boolean): Set<string> {
  if (scene.type === 'quiz') return fixedQuizManagedSpeechIds(scene, fixedTextbook);
  const managed = new Set<string>();
  if (!fixedTextbook || scene.type !== 'interactive' || scene.content.type !== 'interactive'
      || typeof scene.content.html !== 'string') return managed;
  // Invalid delivery metadata fails closed instead of falling back to a possibly
  // rewritten manifest. Legacy author previews still use the original path below.
  if (scene.miraPageNarration !== undefined) return gatewayManagedSpeechIds(scene);
  try {
    const manifest = script(scene.content.html, 'mira-narration-cues', 'application/json');
    const helper = script(scene.content.html, 'mira-pre-recorded-audio');
    if (!manifest || !helper) return managed;
    const payload = JSON.parse(manifest);
    const clipsSource = helper.match(/\bconst clips=(\{[^\n]*?\});let active=null;/);
    if (!clipsSource || payload?.schemaVersion !== 'mira.interactive.narration-cues.v1'
        || !Array.isArray(payload.cues) || payload.cues.length < 1 || payload.cues.length > 120) return managed;
    const clips = JSON.parse(clipsSource[1]);
    const ids = new Set<string>();
    const bindings = new Map<string, Set<string>>();
    for (const cue of payload.cues) {
      if (!cue || typeof cue.id !== 'string' || !/^[\w-]{1,128}$/.test(cue.id) || ids.has(cue.id)
          || typeof cue.text !== 'string' || !cue.text.trim() || cue.text.trim().length > 1000) return managed;
      ids.add(cue.id);
      const path = recordedPath(clips?.[cue.id]);
      if (!path) return managed;
      const texts = bindings.get(path) ?? new Set<string>();
      texts.add(cue.text.trim()); bindings.set(path, texts);
    }
    if (!clips || typeof clips !== 'object' || Array.isArray(clips) || Object.keys(clips).length !== ids.size) return managed;
    for (const action of scene.actions ?? []) {
      if (action.type !== 'speech') continue;
      const path = recordedPath(action.audioUrl);
      if (path && bindings.get(path)?.has(action.text.trim())) managed.add(action.id);
    }
  } catch { return new Set<string>(); }
  return managed;
}

/** Resolve a caption from the same exact audio/text binding used for ownership.
 * A playing event is only a cue identity, never an authority for teacher text. */
export function fixedInteractiveNarrationText(scene: Scene | null | undefined, fixedTextbook: boolean,
  sceneId: string, cueId: string): string | null {
  if (!scene || scene.id !== sceneId || scene.type !== 'interactive' || scene.content.type !== 'interactive'
      || !/^[\w-]{1,128}$/.test(cueId)) return null;
  const managed = fixedPageManagedSpeechIds(scene, fixedTextbook);
  if (!managed.size) return null;
  if (scene.miraPageNarration !== undefined) {
    const binding = scene.miraPageNarration.bindings.find(item => item.cueId === cueId && managed.has(item.speechId));
    return binding?.text ?? null;
  }
  try {
    const html = scene.content.html ?? '';
    const cues = JSON.parse(script(html, 'mira-narration-cues', 'application/json') ?? 'null');
    const helper = script(html, 'mira-pre-recorded-audio');
    const clips = JSON.parse(helper?.match(/\bconst clips=(\{[^\n]*?\});let active=null;/)?.[1] ?? 'null');
    const cue = cues.cues.find((item: { id: string }) => item.id === cueId);
    const audioPath = recordedPath(clips?.[cueId]);
    if (!cue || !audioPath) return null;
    const action = scene.actions?.find(action => action.type === 'speech' && managed.has(action.id)
      && action.text.trim() === cue.text.trim() && recordedPath(action.audioUrl) === audioPath);
    return action?.type === 'speech' ? action.text : null;
  } catch { return null; }
}

/** A gesture takes the sound channel, not the already visible teacher sentence. */
export function speechAfterActivityGesture(scene: Scene | null | undefined, previous: string | null, pageManagedQuiz = false): string | null {
  if (pageManagedQuiz && scene?.type === 'quiz' && scene.content.type === 'quiz') {
    const speeches = (scene.actions ?? []).filter(action => action.type === 'speech');
    if (previous && (speeches.some(action => action.text === previous)
        || scene.content.questions.some(question => question.question === previous))) return previous;
    return speeches[0]?.text ?? scene.content.questions[0]?.question ?? null;
  }
  if (scene?.type !== 'interactive') return null;
  return previous ?? scene.actions?.find(action => action.type === 'speech')?.text ?? null;
}
