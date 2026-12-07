import { afterEach, describe, expect, it, vi } from 'vitest';
import { getVisualCueRequest, registerVisualCueRenderer, settleVisualCue,
  VISUAL_CUE_TIMEOUT_MS, waitForVisualCueReady } from '@/lib/playback/visual-cue-ready';

const controllers: AbortController[] = [];
const disposers: Array<() => void> = [];
const cue = (sceneId = 'scene', actionId = 'focus', generation = 1) => ({ sceneId, actionId, targetId: 'target', generation });
function wait(sceneId = 'scene', actionId = 'focus', generation = 1) {
  const controller = new AbortController(); controllers.push(controller);
  const ready = waitForVisualCueReady(cue(sceneId, actionId, generation), controller.signal);
  void ready.catch(() => {});
  return { ready, request: getVisualCueRequest()!, controller };
}
function renderer(sceneId = 'scene') {
  const lease = registerVisualCueRenderer(sceneId); disposers.push(lease.dispose); return lease;
}
afterEach(() => {
  controllers.splice(0).forEach(controller => controller.abort());
  disposers.splice(0).forEach(dispose => dispose());
  vi.useRealTimers();
});

describe('visual cue renderer handoff', () => {
  it('requires the exact scene, action, target, generation and attempt identity', async () => {
    const host = renderer(); const run = wait();
    expect(run.request).toMatchObject(cue());
    expect(settleVisualCue(host.owner, { ...run.request, targetId: 'other' })).toBe(false);
    expect(settleVisualCue(host.owner, { ...run.request, generation: 2 })).toBe(false);
    expect(settleVisualCue(host.owner, run.request)).toBe(true);
    await run.ready;
    expect(getVisualCueRequest()).toBeNull();
  });

  it('waits for a renderer that mounts after the action instead of silently bypassing it', async () => {
    const run = wait(); const host = renderer();
    expect(settleVisualCue(host.owner, run.request)).toBe(true);
    await run.ready;
  });

  it('does not let an old scene or its callback release a new scene', async () => {
    const oldHost = renderer('old'); const old = wait('old');
    const nextHost = renderer('next'); const next = wait('next', 'new-focus', 2);
    await expect(old.ready).rejects.toMatchObject({ name: 'AbortError' });
    expect(settleVisualCue(oldHost.owner, old.request)).toBe(false);
    expect(settleVisualCue(oldHost.owner, next.request)).toBe(false);
    expect(settleVisualCue(nextHost.owner, next.request)).toBe(true);
    await next.ready;
  });

  it('ignores cancelled callbacks when retrying the same fully rendered target', async () => {
    const host = renderer(); const old = wait(); old.controller.abort();
    await expect(old.ready).rejects.toMatchObject({ name: 'AbortError' });
    const retry = wait('scene', 'focus', 2);
    expect(retry.request.nonce).not.toBe(old.request.nonce);
    expect(settleVisualCue(host.owner, old.request)).toBe(false);
    expect(settleVisualCue(host.owner, retry.request)).toBe(true);
    await retry.ready;
  });

  it('rejects renderer replacement and ignores a stale dispose or completion', async () => {
    const oldHost = renderer(); const old = wait(); const nextHost = renderer();
    await expect(old.ready).rejects.toThrow('renderer replaced');
    oldHost.dispose();
    const next = wait();
    expect(settleVisualCue(oldHost.owner, next.request)).toBe(false);
    expect(settleVisualCue(nextHost.owner, next.request)).toBe(true);
    await next.ready;
  });

  it('rejects a missing target and permits a fresh retry', async () => {
    const host = renderer(); const missing = wait();
    settleVisualCue(host.owner, missing.request, new Error('Target unavailable'));
    await expect(missing.ready).rejects.toThrow('Target unavailable');
    const retry = wait(); settleVisualCue(host.owner, retry.request); await retry.ready;
  });

  it('times out without inventing a ready state or leaving timers behind', async () => {
    vi.useFakeTimers(); const run = wait();
    await vi.advanceTimersByTimeAsync(VISUAL_CUE_TIMEOUT_MS - 1);
    expect(getVisualCueRequest()).toBe(run.request);
    await vi.advanceTimersByTimeAsync(1);
    await expect(run.ready).rejects.toThrow('timed out');
    expect(getVisualCueRequest()).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('clears a waiting renderer lease on unmount and never accepts that old owner again', async () => {
    const oldHost = renderer(); const old = wait(); oldHost.dispose();
    await expect(old.ready).rejects.toThrow('renderer unavailable');
    const nextHost = renderer(); const next = wait();
    expect(settleVisualCue(oldHost.owner, next.request)).toBe(false);
    settleVisualCue(nextHost.owner, next.request); await next.ready;
  });
});
