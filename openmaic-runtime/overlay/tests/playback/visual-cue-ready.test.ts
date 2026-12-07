import { afterEach, describe, expect, it, vi } from 'vitest';
import { PlaybackEngine } from '@/lib/playback/engine';
import type { PlaybackEngineCallbacks } from '@/lib/playback/types';
import type { ActionEngine } from '@/lib/action/engine';
import type { AudioPlayer } from '@/lib/utils/audio-player';
import type { Action } from '@/lib/types/action';
import type { Scene } from '@/lib/types/stage';
import type { VisualCue } from '@/lib/playback/visual-cue-ready';

const runs: PlaybackEngine[] = [];
const spotlight = (id: string, elementId = id): Action => ({ id, type: 'spotlight', elementId });
const speech = (id: string): Action => ({ id, type: 'speech', text: id, audioId: id });
function fixture(actions: Action[], onEffectFire?: PlaybackEngineCallbacks['onEffectFire']) {
  const pending: Array<{ signal: AbortSignal; resolve: () => void; reject: (error: Error) => void }> = [];
  const waiting = vi.fn((_cue: VisualCue, signal: AbortSignal) => new Promise<void>((resolve, reject) => {
    pending.push({ signal, resolve, reject });
    signal.addEventListener('abort', () => reject(new DOMException('Cancelled', 'AbortError')), { once: true });
  }));
  let ended: (() => void) | undefined;
  let active = false;
  const audio = {
    play: vi.fn(async () => { active = true; return true; }),
    onEnded: vi.fn((callback: () => void) => { ended = callback; }),
    stop: vi.fn(() => { active = false; }),
    pause: vi.fn(), resume: vi.fn(async () => true),
    hasActiveAudio: vi.fn(() => active), isPlaying: vi.fn(() => active),
  };
  const actionEngine = { execute: vi.fn(async () => {}), clearEffects: vi.fn(), resetPlaybackVisualState: vi.fn() };
  const issue = vi.fn();
  const callbacks = { waitForVisualCueReady: waiting, onWidgetDemoPlaybackIssue: issue, onEffectFire } as PlaybackEngineCallbacks;
  const scene = { id: 'scene', type: 'slide', stageId: 'room', actions } as Scene;
  const engine = new PlaybackEngine([scene], actionEngine as unknown as ActionEngine, audio as unknown as AudioPlayer, callbacks);
  runs.push(engine);
  return { engine, audio, actionEngine, waiting, pending, issue, ended: () => ended?.() };
}
async function flush() { for (let i = 0; i < 8; i++) await Promise.resolve(); }
afterEach(() => { runs.splice(0).forEach(engine => engine.stop()); });

describe('visual cue before recorded speech', () => {
  it('does not write a cancelled cue into the next shared lecture session after the action microtask', async () => {
    for (const cancel of [
      (engine: PlaybackEngine) => engine.pause(),
      (engine: PlaybackEngine) => engine.stop(),
      (engine: PlaybackEngine) => engine.handleUserInterrupt('Pause the lecture'),
    ]) {
      let session = 'old-session';
      let counter = 0;
      const chat: Array<{ session: string; index: number; target: string }> = [];
      const run = fixture([spotlight('old-target'), speech('old-speech')], effect => {
        chat.push({ session, index: counter++, target: effect.targetId });
      });
      // execute() completes synchronously, but its Promise continuation has not
      // run yet: this is the real spotlight action's cancellation boundary.
      run.engine.start();
      cancel(run.engine);
      session = 'new-session';
      await flush();
      expect(counter).toBe(0);
      expect(chat).toEqual([]);
      expect(run.audio.play).not.toHaveBeenCalled();
      expect(run.engine.getSnapshot().actionIndex).toBe(0);
      expect(run.issue).not.toHaveBeenCalled();
    }
  });

  it('holds a cached WAV while the previous target is still exiting, then waits again for a second target', async () => {
    const run = fixture([spotlight('focus-a'), speech('cached-a'), spotlight('focus-b'), speech('cached-b')]);
    run.engine.start();
    await flush();
    expect(run.audio.play).not.toHaveBeenCalled();
    expect(run.engine.getSnapshot().actionIndex).toBe(0);
    run.pending[0].resolve();
    await flush();
    expect(run.audio.play).toHaveBeenCalledExactlyOnceWith('cached-a', undefined);
    run.ended();
    await flush();
    expect(run.audio.play).toHaveBeenCalledTimes(1);
    expect(run.engine.getSnapshot().actionIndex).toBe(2);
    run.pending[1].resolve();
    await flush();
    expect(run.audio.play).toHaveBeenLastCalledWith('cached-b', undefined);
  });

  it('retries the same cue after pause and ignores its old confirmation', async () => {
    const run = fixture([spotlight('focus'), speech('cached')]);
    run.engine.start();
    run.engine.pause();
    run.engine.resume();
    await flush();
    expect(run.pending).toHaveLength(2);
    expect(run.pending[0].signal.aborted).toBe(true);
    run.pending[0].resolve();
    await flush();
    expect(run.audio.play).not.toHaveBeenCalled();
    run.pending[1].resolve();
    await flush();
    expect(run.audio.play).toHaveBeenCalledTimes(1);
    expect(run.issue).not.toHaveBeenCalled();
  });

  it('discards a late ready callback on stop and starts afresh on replay', async () => {
    const run = fixture([spotlight('focus'), speech('cached')]);
    run.engine.start();
    run.engine.stop();
    run.pending[0].resolve();
    await flush();
    expect(run.audio.play).not.toHaveBeenCalled();
    run.engine.start();
    run.pending[1].resolve();
    await flush();
    expect(run.audio.play).toHaveBeenCalledTimes(1);
    expect(run.issue).not.toHaveBeenCalled();
  });

  it('does not resume the previous ended WAV when pausing on the next cue', async () => {
    const run = fixture([speech('first'), spotlight('next'), speech('second')]);
    run.engine.start(); run.ended(); await flush();
    run.engine.pause(); run.engine.resume(); await flush();
    expect(run.audio.resume).not.toHaveBeenCalled();
    expect(run.pending).toHaveLength(2);
    run.pending[1].resolve(); await flush();
    expect(run.audio.play).toHaveBeenLastCalledWith('second', undefined);
    expect(run.issue).not.toHaveBeenCalled();
  });

  it('ignores the old cue when action navigation installs a new generation', async () => {
    const run = fixture([spotlight('old'), speech('first'), spotlight('next'), speech('second')]);
    run.engine.start(); await flush();
    expect(await run.engine.jumpToAction(3, { autoplay: true })).toBe(true);
    await flush();
    expect(run.audio.play).toHaveBeenCalledExactlyOnceWith('second', undefined);
    run.pending[0].resolve(); await flush();
    expect(run.audio.play).toHaveBeenCalledExactlyOnceWith('second', undefined);
  });

  it('holds the original cursor and uses the visible retry path for a missing target or timeout', async () => {
    const run = fixture([spotlight('missing'), speech('cached')]);
    run.engine.start();
    run.pending[0].reject(new Error('Target missing'));
    await flush();
    expect(run.engine.getMode()).toBe('paused');
    expect(run.engine.getSnapshot().actionIndex).toBe(0);
    expect(run.issue).toHaveBeenCalledTimes(1);
    expect(run.audio.play).not.toHaveBeenCalled();
    run.engine.resume();
    run.pending[1].resolve();
    await flush();
    expect(run.audio.play).toHaveBeenCalledTimes(1);
  });
});
