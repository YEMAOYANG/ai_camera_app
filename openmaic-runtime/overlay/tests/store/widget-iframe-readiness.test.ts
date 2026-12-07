import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { useInteractiveIframePool } from '@/lib/store/interactive-iframe-pool';
import {
  createWidgetIframePlayback, supportsRecordedWidgetReadiness, usesRecordedWidgetPlayback, useWidgetIframeStore, type ReadyWidgetIframe,
} from '@/lib/store/widget-iframe';
import type { Scene } from '@/lib/types/stage';

const room = 'classroom';
const scene = 'scene-game';
const otherScene = 'scene-other';
const firstWidget = { state: { demo: true, level: 1, pause: true } };
const pool = () => useInteractiveIframePool.getState();
const store = () => useWidgetIframeStore.getState();

function mount(classroomId = room, sceneId = scene, srcDoc = '<script>/* game */</script>') {
  pool().configureClassroom(classroomId, []);
  pool().mount(sceneId, { srcDoc });
  const postMessage = vi.fn();
  const target = { postMessage } as unknown as Window;
  const frame = { isConnected: true, contentWindow: target } as HTMLIFrameElement;
  const lease: ReadyWidgetIframe = {
    classroomId, sceneId, documentGeneration: pool().entries[sceneId].documentGeneration!, frame, target,
  };
  return { lease, postMessage };
}

const gates: ReturnType<typeof createWidgetIframePlayback>[] = [];
function playback(isCurrent = () => true) {
  const onWaiting = vi.fn();
  const onUnavailable = vi.fn();
  const gate = createWidgetIframePlayback({ classroomId: room, sceneId: scene, isCurrent, onWaiting, onUnavailable });
  gates.push(gate);
  const start = vi.fn(() => gate.send('SET_WIDGET_STATE', firstWidget));
  return { gate, start, onWaiting, onUnavailable };
}

beforeEach(() => {
  vi.useFakeTimers();
  pool().reset();
  useWidgetIframeStore.setState({ readyByScene: {}, sendMessageByScene: {}, activeSceneId: null });
});

afterEach(() => {
  for (const gate of gates.splice(0)) gate.dispose();
  vi.useRealTimers();
});

describe('student widget playback readiness', () => {
  test('cold start waits for the selected loaded visible iframe before the first action', () => {
    const { gate, start, onWaiting } = playback();
    gate.run(start, () => true);
    const wrong = mount(room, otherScene);
    store().registerReadyIframe(wrong.lease, true);
    const actual = mount();
    store().registerIframe(scene, vi.fn());
    vi.advanceTimersByTime(640);
    store().registerReadyIframe(actual.lease, false);
    expect(start).not.toHaveBeenCalled();
    store().setReadyIframeVisible(actual.lease, true);
    expect(start).toHaveBeenCalledTimes(1);
    expect(actual.postMessage).toHaveBeenCalledWith({ type: 'SET_WIDGET_STATE', ...firstWidget }, '*');
    expect(wrong.postMessage).not.toHaveBeenCalled();
    expect(onWaiting.mock.calls).toEqual([[true], [false]]);
    expect(vi.getTimerCount()).toBe(0);
  });

  test('a warm iframe starts in the initiating event and a layout change does not replace it', () => {
    const { lease, postMessage } = mount();
    store().registerReadyIframe(lease, true);
    const { gate, start, onWaiting, onUnavailable } = playback();
    gate.run(start, () => true);
    expect(start).toHaveBeenCalledTimes(1);
    expect(onWaiting).not.toHaveBeenCalled();
    store().setReadyIframeVisible(lease, false);
    pool().setRect(scene, { left: 0, top: 0, width: 640, height: 360 });
    store().setReadyIframeVisible(lease, true);
    gate.send('SET_WIDGET_STATE', { state: { demo: false } });
    expect(postMessage).toHaveBeenCalledTimes(2);
    expect(onUnavailable).not.toHaveBeenCalled();
  });

  test('cancelling or superseding a wait discards late readiness', () => {
    const { lease, postMessage } = mount();
    let requested = true;
    const { gate, start, onUnavailable } = playback();
    gate.run(start, () => requested);
    expect(gate.cancel()).toBe(true);
    gate.run(start, () => requested);
    requested = false;
    store().registerReadyIframe(lease, true);
    vi.advanceTimersByTime(10_001);
    expect(start).not.toHaveBeenCalled();
    expect(postMessage).not.toHaveBeenCalled();
    expect(onUnavailable).not.toHaveBeenCalled();
  });

  test('repeated play while the same page is loading keeps the original pending start', () => {
    const { lease, postMessage } = mount();
    const { gate, start, onWaiting } = playback();
    const duplicate = vi.fn();
    gate.run(start, () => true);
    gate.run(duplicate, () => true);
    store().registerReadyIframe(lease, true);
    expect(start).toHaveBeenCalledTimes(1);
    expect(duplicate).not.toHaveBeenCalled();
    expect(postMessage).toHaveBeenCalledTimes(1);
    expect(onWaiting.mock.calls).toEqual([[true], [false]]);
  });

  test('an already selected loading document cannot start its replacement', () => {
    const old = mount();
    const { gate, start, onUnavailable } = playback();
    gate.run(start, () => true);
    const replacement = mount(room, scene, '<script>/* new game */</script>');
    store().registerReadyIframe(replacement.lease, true);
    store().registerReadyIframe(old.lease, true);
    store().unregisterReadyIframe(old.lease);
    expect(onUnavailable).toHaveBeenCalledWith('replaced');
    expect(start).not.toHaveBeenCalled();
    gate.run(start, () => true);
    expect(replacement.postMessage).toHaveBeenCalledTimes(1);
    expect(old.postMessage).not.toHaveBeenCalled();
  });

  test('an active lecture loses its target as soon as its document is replaced', () => {
    const old = mount();
    store().registerReadyIframe(old.lease, true);
    const { gate, start, onUnavailable } = playback();
    gate.run(start, () => true);
    const replacement = mount(room, scene, '<script>/* new game */</script>');
    store().registerReadyIframe(replacement.lease, true);
    gate.send('SET_WIDGET_STATE', { state: { demo: false } });
    expect(onUnavailable).toHaveBeenCalledExactlyOnceWith('replaced');
    expect(old.postMessage).toHaveBeenCalledTimes(1);
    expect(replacement.postMessage).not.toHaveBeenCalled();
  });

  test('a matching scene and generation cannot send through a disconnected iframe', () => {
    const { lease, postMessage } = mount();
    store().registerReadyIframe(lease, true);
    const { gate, start } = playback();
    gate.run(start, () => true);
    Object.defineProperty(lease.frame, 'isConnected', { value: false });
    gate.send('SET_WIDGET_STATE', { state: { demo: false } });
    expect(postMessage).toHaveBeenCalledTimes(1);
  });

  test('switching classrooms with the same scene id cannot resume the old engine', () => {
    let current = true;
    const old = mount();
    const { gate, start, onUnavailable } = playback(() => current);
    gate.run(start, () => true);
    current = false;
    const other = mount('another-classroom');
    store().registerReadyIframe(other.lease, true);
    store().registerReadyIframe(old.lease, true);
    expect(start).not.toHaveBeenCalled();
    expect(onUnavailable).not.toHaveBeenCalled();
    expect(other.postMessage).not.toHaveBeenCalled();
  });

  test('timeout releases the wait and a later explicit retry can start', () => {
    const { lease } = mount();
    const { gate, start, onWaiting, onUnavailable } = playback();
    gate.run(start, () => true);
    vi.advanceTimersByTime(10_000);
    expect(onUnavailable).toHaveBeenCalledExactlyOnceWith('timeout');
    expect(onWaiting.mock.calls).toEqual([[true], [false]]);
    store().registerReadyIframe(lease, true);
    expect(start).not.toHaveBeenCalled();
    gate.run(start, () => true);
    expect(start).toHaveBeenCalledTimes(1);
  });

  test('legacy and checkpoint widgets keep their existing playback paths', () => {
    expect(supportsRecordedWidgetReadiness(undefined)).toBe(false);
    expect(supportsRecordedWidgetReadiness('<script>/* legacy */</script>')).toBe(false);
    expect(supportsRecordedWidgetReadiness('<script data-courseware-reused-audio></script>')).toBe(true);
    expect(supportsRecordedWidgetReadiness('<meta name="mira-activity-checkpoint" content="v1"><script data-courseware-reused-audio></script>')).toBe(false);
  });

  test('uses an authenticated recorded demonstration with a snapshot identity but without a checkpoint document', () => {
    const stage = { id: 'tbpub_' + 'a'.repeat(24), fixedTextbook: true };
    const releaseSha256 = 'b'.repeat(64);
    const contentSha256 = 'c'.repeat(64);
    const game: Scene = {
      id: 'first-game', stageId: stage.id, order: 1, type: 'interactive', title: 'Game',
      content: { type: 'interactive', html: '<script>/* mira:widget-demo-result */</script>' },
      actions: [{ id: 'demo', type: 'widget_setState', state: { pause: false }, waitForDemoResult: true }],
      miraActivityPersistence: { schemaVersion: 'mira.textbook.activity-state.v1', releaseSha256, contentSha256 },
      miraStudentActivityControls: {
        schemaVersion: 'mira.textbook.student-activity-controls.v1', template: 'listenDelivery',
        version: 1, releaseSha256, contentSha256,
      },
    };
    expect(usesRecordedWidgetPlayback(true, stage, game)).toBe(true);
    expect(usesRecordedWidgetPlayback(false, stage, game)).toBe(false);
    expect(usesRecordedWidgetPlayback(true, { id: stage.id }, game)).toBe(false);
    expect(usesRecordedWidgetPlayback(true, { ...stage, id: 'other' }, game)).toBe(false);
    expect(usesRecordedWidgetPlayback(true, stage, { ...game, miraStudentActivityControls: undefined })).toBe(false);
    expect(usesRecordedWidgetPlayback(true, stage, {
      ...game, miraActivityPersistence: { ...game.miraActivityPersistence!, contentSha256: 'd'.repeat(64) },
    })).toBe(false);
    expect(usesRecordedWidgetPlayback(true, stage, {
      ...game, actions: [{ id: 'prepare', type: 'widget_setState', state: { pause: true } }],
    })).toBe(false);

    // This page has the real authored restoration capability. The iframe
    // patcher injects its checkpoint declaration before the host subscribes.
    expect(usesRecordedWidgetPlayback(true, stage, {
      ...game, content: { type: 'interactive', html: '<script>/* mira:widget-demo-result */ window.miraActivityCheckpoint = { version: 1 };</script>' },
    })).toBe(false);
  });
});
