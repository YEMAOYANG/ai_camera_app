import { describe, expect, it } from 'vitest';
import { runInNewContext } from 'node:vm';
import { ACTIVITY_CHECKPOINT_SHIM } from '@/lib/mira/activity-checkpoint-bridge';

function fixture(restore: { state: unknown; observationOnly?: boolean } = { state: null }) {
  const handlers: Record<string, ((event: any) => void)[]> = {};
  const sent: any[] = [];
  let state: unknown = { position: 0 };
  const received: unknown[] = [];
  let fails = false;
  let tick = () => {};
  const parent = {};
  const port = { postMessage: (data: unknown) => sent.push(data), close() {}, onmessage: null as any };
  const window = {
    parent,
    addEventListener: (name: string, fn: (event: any) => void) => (handlers[name] ??= []).push(fn),
    miraActivityCheckpoint: { version: 1, capture() { if (fails) throw Error('broken'); return state; }, restore(value: unknown) { state = value; return true; } },
  };
  const document = { readyState: 'complete', body: { appendChild() {} }, addEventListener() {},
    createElement: () => ({ setAttribute() {}, style: {} }) };
  runInNewContext(ACTIVITY_CHECKPOINT_SHIM.replace(/^<script[^>]*>/, '').replace(/<\/script>$/, ''), {
    window, document, queueMicrotask: (fn: () => void) => fn(), setInterval: (fn: () => void) => { tick = fn; },
  });
  handlers.message.forEach(fn => fn({ source: parent, data: { type: 'mira:activity-checkpoint-connect' }, ports: [port], stopImmediatePropagation() {} }));
  port.onmessage({ data: { type: 'mira:checkpoint-restore', active: true, ...restore } });
  const dispatchTeacherState = (data: object, result?: { postMessage(value: unknown): void }) => {
    let blocked = false;
    for (const listen of handlers.message) {
      listen({ source: parent, data: { type: 'SET_WIDGET_STATE', ...data }, ports: result ? [result] : [],
        stopImmediatePropagation() { blocked = true; } });
      if (blocked) return;
    }
    received.push(data);
    if (result) result.postMessage({ type: 'mira:widget-demo-result', status: 'frame-rendered', level: 1 });
  };
  sent.length = 0;
  return { sent, received, dispatchTeacherState, capture: window.miraActivityCheckpoint.capture, tick: () => tick(), state: (value: unknown) => { state = value; }, fail: () => { fails = true; },
    acknowledge: () => port.onmessage({ data: { type: 'mira:checkpoint-captured', snapshotId: sent.at(-1).snapshotId, accepted: true } }) };
}

describe('teacher demonstration following checkpoint recovery', () => {
  const observation = { schemaVersion: 'mira.game.observation.v1', kind: 'simulation', sceneId: 'scene-game',
    levels: Array.from({ length: 3 }, (_, level) => ({ level: level + 1,
      trials: [{ top: 'top-' + level, side: 'side-' + level }] })) };
  const opening = { state: { demo: true, level: 1, pause: true } };
  const waiting = { state: { pause: false }, waitForDemoResult: true };

  it('keeps all six saved views while delivering both teacher commands and the scoped result port', () => {
    const f = fixture({ state: observation, observationOnly: true });
    const replies: unknown[] = [];
    f.dispatchTeacherState(opening);
    f.dispatchTeacherState(waiting, { postMessage: value => replies.push(value) });
    expect(f.received).toEqual([opening, waiting]);
    expect(replies).toEqual([{ type: 'mira:widget-demo-result', status: 'frame-rendered', level: 1 }]);
    expect(f.capture()).toEqual(observation);
    f.tick();
    expect(f.sent).toEqual([]);
  });

  it('keeps the teacher commands fenced on ordinary restore even if a widget message claims observation-only', () => {
    const draft = { position: 7 };
    const f = fixture({ state: draft });
    f.dispatchTeacherState({ ...opening, observationOnly: true });
    f.dispatchTeacherState(waiting, { postMessage() { throw Error('result port escaped fence'); } });
    expect(f.received).toEqual([]);
    expect(f.capture()).toEqual(draft);
    f.tick();
    expect(f.sent).toEqual([]);
  });
});

describe('transient authored checkpoint capture', () => {
  it('retains the last valid state while busy, then captures the settled world once', () => {
    const f = fixture();
    f.state(null); f.tick(); f.tick();
    expect(f.sent).toEqual([]);
    f.state({ position: 1 }); f.tick();
    expect(f.sent).toEqual([{ type: 'mira:checkpoint-state', snapshotId: 1, state: { position: 1 } }]);
    f.acknowledge();
    f.state(null); f.tick();
    f.state({ position: 1 }); f.tick();
    expect(f.sent).toHaveLength(1);
    f.state({ position: 2 }); f.tick();
    expect(f.sent.at(-1).state).toEqual({ position: 2 });
  });

  it('still rejects actual capture failures', () => {
    const f = fixture(); f.fail(); f.tick();
    expect(f.sent).toEqual([{ type: 'mira:checkpoint-rejected' }]);
  });
});
