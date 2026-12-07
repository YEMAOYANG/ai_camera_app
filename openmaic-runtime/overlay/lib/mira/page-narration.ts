/** Native page audio shares the classroom controls without moving the lecture cursor. */
export type PageNarrationPhase = 'idle' | 'pending' | 'playing' | 'paused' | 'ended';
export type PageAudioPreferences = { muted: boolean; volume: number; rate: number };
type Controller = { ready: () => boolean; play: (input?: {readonly isTrusted: boolean}) => void; pause: () => void };
type Snapshot = PageAudioPreferences & { phase: PageNarrationPhase; registered: boolean; paused: boolean; selectedIntroSceneId: string | null };
let snapshot: Snapshot = { muted: false, volume: 1, rate: 1, phase: 'idle', registered: false, paused: false, selectedIntroSceneId: null };
let controller: Controller | null = null;
const listeners = new Set<() => void>();
const publish = (patch: Partial<Snapshot>) => {
  if (Object.entries(patch).every(([key, value]) => snapshot[key as keyof Snapshot] === value)) return;
  snapshot = { ...snapshot, ...patch };
  listeners.forEach(listener => listener());
};
export const getPageNarration = () => snapshot;
export function subscribePageNarration(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function setPageAudioPreferences(preferences: PageAudioPreferences) {
  publish({ muted: preferences.muted, volume: Math.max(0, Math.min(1, preferences.volume)), rate: preferences.rate });
}
export function registerPageNarration(next: Controller) {
  controller?.pause();
  controller = next;
  publish({ registered: true, phase: 'idle' });
  return {
    phase: (phase: PageNarrationPhase) => { if (controller === next) publish({ phase }); },
    dispose: () => {
      if (controller !== next) return;
      controller = null;
      publish({ registered: false, phase: 'idle' });
    },
  };
}
export function pausePageNarration() {
  publish({ paused: true, selectedIntroSceneId: null });
  controller?.pause();
}
export function releasePageNarrationPause() { publish({ paused: false }); }

/** One explicit scene-selection intent; mounting or restoring a page cannot arm it. */
export function requestSelectedSceneIntro(sceneId: string | null) { publish({ selectedIntroSceneId: sceneId }); }
export function consumeSelectedSceneIntro(sceneId: string) {
  if (snapshot.selectedIntroSceneId === sceneId) publish({ selectedIntroSceneId: null });
}

/** True means the current page owns the click; do not restart the lecture opening. */
export function togglePageNarration(beforePlay?: () => void, input?: {readonly isTrusted: boolean}): boolean {
  if (!controller?.ready()) return false;
  if (snapshot.phase === 'playing' || snapshot.phase === 'pending') pausePageNarration();
  else {
    // Preserve the originating click for browser audio activation and the
    // student start gate, including when a page consumes the toolbar action.
    beforePlay?.();
    releasePageNarrationPause();
    controller.play(input);
  }
  return true;
}
