/**
 * Whether the classroom lecture (or a discussion) is speaking. Interactive
 * pages carry their own recorded teacher lines; they stay quiet while the
 * lecture speaks, and a tap inside a page pauses the lecture so the child
 * hears the answer to what they did.
 */
export const LECTURE_AUDIO_EVENT = 'mira:lecture-audio';
/** Existing pause request shared with native textbook activities. */
export const ACTIVITY_AUDIO_EVENT = 'mira:textbook-play-audio';

let speaking = false;
let questionScene: { id: string; ready: boolean } | null = null;

/** The opening may still be initializing asynchronously while lecture is quiet. */
export function beginQuestionNarrationScene(sceneId: string | null): void {
  questionScene = sceneId ? { id: sceneId, ready: false } : null;
  window.dispatchEvent(new Event(LECTURE_AUDIO_EVENT));
}

export function releaseQuestionNarrationScene(sceneId: string): void {
  if (questionScene?.id !== sceneId || questionScene.ready) return;
  questionScene.ready = true;
  window.dispatchEvent(new Event(LECTURE_AUDIO_EVENT));
}

export function isQuestionNarrationReady(sceneId: string): boolean {
  return questionScene?.id === sceneId && questionScene.ready;
}

export function isLectureSpeaking(): boolean {
  return speaking;
}

export function setLectureSpeaking(value: boolean): void {
  if (speaking === value) return;
  speaking = value;
  window.dispatchEvent(new CustomEvent(LECTURE_AUDIO_EVENT, { detail: { speaking } }));
}

/** A page may speak only while it is on screen and the lecture is silent. */
export function pageNarrationAllowed(shown: boolean, lectureSpeaking: boolean): boolean {
  return shown && !lectureSpeaking;
}

// Native quiz identity only: iframe postMessage/CustomEvent payloads are not text sources.
type QuestionNarrationListener = (sceneId: string, questionId: string, audioSource?: string) => void;
const questionListeners = new Set<QuestionNarrationListener>();

export function subscribeQuestionNarration(listener: QuestionNarrationListener): () => void {
  questionListeners.add(listener);
  return () => { questionListeners.delete(listener); };
}

export function notifyQuestionNarration(sceneId: string, questionId: string, audioSource?: string): void {
  if (!isQuestionNarrationReady(sceneId)) return;
  questionListeners.forEach(listener => listener(sceneId, questionId, audioSource));
}

// Interactive captions use fixed cue identities; authored iframe text is never accepted.
type InteractiveNarrationListener = (sceneId: string, cueId: string) => void;
const interactiveListeners = new Set<InteractiveNarrationListener>();
export function subscribeInteractiveNarration(listener: InteractiveNarrationListener): () => void {
  interactiveListeners.add(listener);
  return () => { interactiveListeners.delete(listener); };
}
export function notifyInteractiveNarration(sceneId: string, cueId: string): void {
  interactiveListeners.forEach(listener => listener(sceneId, cueId));
}
