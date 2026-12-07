/** One cancellable handoff from a lecture action to its mounted slide renderer. */
export interface VisualCue {
  sceneId: string;
  actionId: string;
  targetId: string;
  generation: number;
}

export interface VisualCueRequest extends VisualCue {
  readonly nonce: number;
}

export interface VisualCueRenderer {
  readonly sceneId: string;
  readonly nonce: number;
}

export const VISUAL_CUE_TIMEOUT_MS = 10_000;
const listeners = new Set<() => void>();
const renderers = new Map<string, VisualCueRenderer>();
let sequence = 0;
let snapshot: VisualCueRequest | null = null;
let pending: {
  request: VisualCueRequest;
  owner?: VisualCueRenderer;
  finish: (error?: Error) => void;
} | undefined;

function changed() { listeners.forEach(listener => listener()); }
const cancelled = () => new DOMException('Visual cue cancelled', 'AbortError');

export function subscribeVisualCue(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export const getVisualCueRequest = (): VisualCueRequest | null => snapshot;
export const getVisualCueRenderer = (sceneId: string): VisualCueRenderer | null => renderers.get(sceneId) ?? null;

export function registerVisualCueRenderer(sceneId: string): {
  owner: VisualCueRenderer;
  dispose: () => void;
} {
  const owner = Object.freeze({ sceneId, nonce: ++sequence });
  const previous = renderers.get(sceneId);
  renderers.set(sceneId, owner);
  if (pending?.request.sceneId === sceneId) {
    if (pending.owner && pending.owner === previous) {
      pending.finish(new Error('Visual cue renderer replaced'));
    } else if (!pending.owner) {
      pending.owner = owner;
    }
  }
  changed();
  return { owner, dispose: () => {
    if (renderers.get(sceneId) !== owner) return;
    renderers.delete(sceneId);
    if (pending?.owner === owner) pending.finish(new Error('Visual cue renderer unavailable'));
    changed();
  } };
}

export function waitForVisualCueReady(cue: VisualCue, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.reject(cancelled());
  pending?.finish(cancelled());
  return new Promise<void>((resolve, reject) => {
    const request = Object.freeze({ ...cue, nonce: ++sequence });
    const finish = (error?: Error) => {
      if (pending?.request !== request) return;
      clearTimeout(timeout);
      signal.removeEventListener('abort', abort);
      pending = undefined;
      snapshot = null;
      changed();
      if (error) reject(error); else resolve();
    };
    const abort = () => finish(cancelled());
    const timeout = setTimeout(() => finish(new Error('Visual cue timed out')), VISUAL_CUE_TIMEOUT_MS);
    pending = { request, owner: renderers.get(cue.sceneId), finish };
    snapshot = request;
    signal.addEventListener('abort', abort, { once: true });
    changed();
  });
}

/** Old scenes, instances and attempts cannot complete the current action. */
export function settleVisualCue(
  owner: VisualCueRenderer,
  request: VisualCueRequest,
  error?: Error,
): boolean {
  if (pending?.request !== request || pending.owner !== owner
      || renderers.get(request.sceneId) !== owner || owner.sceneId !== request.sceneId) return false;
  pending.finish(error);
  return true;
}
