// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ACTIVITY_AUDIO_EVENT, setLectureSpeaking, subscribeInteractiveNarration } from '@/lib/mira/lecture-audio';
import { lectureModeOwnsAudio } from '@/lib/mira/page-managed-narration';
import { PlaybackEngine } from '@/lib/playback/engine';
import type { Scene } from '@/lib/types/stage';
import type { ActionEngine } from '@/lib/action/engine';
import type { AudioPlayer } from '@/lib/utils/audio-player';
import { pausePageNarration, releasePageNarrationPause } from '@/lib/mira/page-narration';
import { InteractiveIframeHost } from '@/components/scene-renderers/InteractiveIframeHost';
import { useInteractiveIframePool } from '@/lib/store/interactive-iframe-pool';
import { useStageStore } from '@/lib/store/stage';
import { patchHtmlForIframe } from '@/lib/utils/iframe';

const studentRuntime = vi.hoisted(() => ({ enabled: false }));
vi.mock('@/lib/contexts/mira-student-runtime-context', () => ({
  useMiraStudentRuntime: () => studentRuntime.enabled,
  useMiraStudentRuntimeEvents: () => null,
}));
vi.mock('@/lib/mira/student-interaction-bridge', () => ({
  studentInteractionObjectives: () => [],
  connectStudentInteractionFrame: vi.fn(),
  STUDENT_INTERACTION_OBSERVER: '',
}));
vi.mock('@/lib/hooks/use-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));

const rect = { left: 10, top: 20, width: 800, height: 450 };
let root: Root | undefined;
let messages: WeakMap<HTMLIFrameElement, ReturnType<typeof vi.fn>>;
let windows: WeakMap<HTMLIFrameElement, Window>;

function frame(sceneId = 'one') {
  return document.querySelector(
    `iframe[title="Interactive Scene ${sceneId}"]`,
  ) as HTMLIFrameElement;
}
function visibility(frameElement: HTMLIFrameElement) {
  return messages
    .get(frameElement)!
    .mock.calls.filter(([message]) => message.type === 'MIRA_NARRATION_VISIBILITY');
}
function prepare(sceneId: string, measured = true) {
  const pool = useInteractiveIframePool.getState();
  pool.mount(sceneId, { srcDoc: '<html><body>legacy or narrated activity</body></html>' });
  pool.claim(sceneId, `owner-${sceneId}`);
  if (measured) pool.setRect(sceneId, rect);
}
async function mountHost() {
  const container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root!.render(createElement(InteractiveIframeHost)));
}

describe('keep-alive iframe narration visibility', () => {
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    useInteractiveIframePool.getState().reset();
    releasePageNarrationPause();
    messages = new WeakMap(); windows = new WeakMap();
    vi.spyOn(HTMLIFrameElement.prototype, 'contentWindow', 'get').mockImplementation(function (
      this: HTMLIFrameElement,
    ) {
      let post = messages.get(this);
      if (!post) {
        post = vi.fn();
        messages.set(this, post);
      }
      if (!windows.has(this)) windows.set(this, { postMessage: post } as unknown as Window);
      return windows.get(this)!;
    });
  });
  afterEach(async () => {
    await act(async () => root?.unmount());
    root = undefined;
    document.body.replaceChildren();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('stops the outgoing scene and enables the incoming one while preserving both documents', async () => {
    prepare('one');
    prepare('two');
    useInteractiveIframePool.getState().setActive('one');
    await mountHost();
    const first = frame('one');
    const second = frame('two');
    expect(visibility(first).at(-1)).toEqual([
      { type: 'MIRA_NARRATION_VISIBILITY', visible: true },
      '*',
    ]);
    expect(visibility(second).at(-1)).toEqual([
      { type: 'MIRA_NARRATION_VISIBILITY', visible: false },
      '*',
    ]);
    await act(async () => useInteractiveIframePool.getState().setActive('two'));
    expect(visibility(first).at(-1)![0].visible).toBe(false);
    expect(visibility(second).at(-1)![0].visible).toBe(true);
    expect(frame('one')).toBe(first);
    expect(frame('two')).toBe(second);
    expect(first.getAttribute('sandbox')).toBe('allow-scripts allow-forms allow-popups');
    expect(first.getAttribute('allow')).toBe('autoplay *');
    expect(second.getAttribute('allow')).toBe('autoplay *');
    expect(first.srcdoc).toContain('legacy or narrated activity');
  });

  it('re-sends the latest hidden state when a background iframe finishes loading', async () => {
    prepare('one');
    useInteractiveIframePool.getState().setActive('one');
    await mountHost();
    const first = frame();
    await act(async () => useInteractiveIframePool.getState().release('one', 'owner-one'));
    messages.get(first)!.mockClear();
    await act(async () => first.dispatchEvent(new Event('load')));
    expect(visibility(first)).toEqual([
      [{ type: 'MIRA_NARRATION_VISIBILITY', visible: false }, '*'],
    ]);
    expect(first.parentElement!.style.visibility).toBe('hidden');
    await act(async () => useInteractiveIframePool.getState().claim('one', 'owner-new'));
    await act(async () => first.dispatchEvent(new Event('load')));
    expect(visibility(first).at(-1)![0].visible).toBe(true);
    expect(frame()).toBe(first);
  });

  it('keeps an active unmeasured or fully clipped iframe silent, including its initial load', async () => {
    prepare('one', false);
    useInteractiveIframePool.getState().setActive('one');
    await mountHost();
    const first = frame();
    await act(async () => first.dispatchEvent(new Event('load')));
    expect(visibility(first).every(([message]) => message.visible === false)).toBe(true);
    await act(async () => useInteractiveIframePool.getState().setRect('one', rect));
    expect(visibility(first).at(-1)![0].visible).toBe(true);
    await act(async () =>
      useInteractiveIframePool.getState().setRect('one', rect, { ...rect, width: 0, height: 0 }),
    );
    expect(visibility(first).at(-1)![0].visible).toBe(false);
    expect(first.parentElement!.style.visibility).toBe('hidden');
  });
});


describe('interactive takeover and immediate classroom pause', () => {
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    useInteractiveIframePool.getState().reset(); releasePageNarrationPause();
    messages = new WeakMap(); windows = new WeakMap();
    vi.spyOn(HTMLIFrameElement.prototype, 'contentWindow', 'get').mockImplementation(function (this: HTMLIFrameElement) {
      if (!messages.has(this)) messages.set(this, vi.fn());
      if (!windows.has(this)) windows.set(this, { postMessage: messages.get(this)! } as unknown as Window);
      return windows.get(this)!;
    });
  });
  afterEach(async () => {
    studentRuntime.enabled = false;
    await act(async () => root?.unmount()); root = undefined;
    document.body.replaceChildren(); vi.restoreAllMocks(); vi.unstubAllGlobals(); releasePageNarrationPause();
  });
  it('keeps recorded teacher speech running on frame focus and pauses on actual activity intent', async () => {
    studentRuntime.enabled = true;
    prepare('one');
    const pool = useInteractiveIframePool.getState();
    pool.mount('one', { srcDoc: patchHtmlForIframe('<html><body><div data-courseware-reused-audio></div></body></html>') });
    pool.setActive('one');
    await mountHost();
    const owner = frame();
    const source = owner.contentWindow!;
    vi.spyOn(document, 'activeElement', 'get').mockReturnValue(owner);
    vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    const scene = { id: 'one', stageId: 'room', order: 1, type: 'interactive',
      content: { type: 'interactive', html: '<main>game</main>' },
      actions: [
        { id: 'intro', type: 'speech', text: '先看。', audioId: 'intro', audioUrl: '/audio/intro.wav' },
        { id: 'prepare', type: 'widget_setState', state: { demo: true, level: 1, pause: true } },
        { id: 'next', type: 'speech', text: '看老师怎么做。', audioId: 'next', audioUrl: '/audio/next.wav' },
      ] } as Scene;
    let ended: (() => void) | undefined;
    const audio = { play: vi.fn(async (_id: string, _url?: string) => true), stop: vi.fn(), pause: vi.fn(), isPlaying: vi.fn(() => true),
      onEnded: vi.fn((callback: () => void) => { ended = callback; }) };
    const dispatch = vi.fn(async () => {});
    const engine = new PlaybackEngine([scene],
      { clearEffects: vi.fn(), execute: dispatch } as unknown as ActionEngine, audio as unknown as AudioPlayer,
      { onModeChange: mode => setLectureSpeaking(mode === 'playing') });
    const pause = vi.fn(() => engine.pause());
    window.addEventListener(ACTIVITY_AUDIO_EVENT, pause);
    try {
      await act(async () => engine.start());
      await act(async () => {
        window.dispatchEvent(new Event('blur'));
        await new Promise(resolve => setTimeout(resolve, 0));
        ended?.();
      });
      expect(pause).not.toHaveBeenCalled();
      expect(engine.getMode()).toBe('playing');
      expect(dispatch).toHaveBeenCalledWith(scene.actions![1]);
      expect(audio.play.mock.calls.map(([id]) => id)).toEqual(['intro', 'next']);
      await act(async () => window.dispatchEvent(new MessageEvent('message',
        { source, data: { type: 'MIRA_ACTIVITY_INTERACTION' } })));
      expect(pause).toHaveBeenCalledTimes(1);
      expect(engine.getMode()).toBe('paused');
    } finally {
      window.removeEventListener(ACTIVITY_AUDIO_EVENT, pause);
      await act(async () => engine.stop());
    }
  });
  it('takes over on every current-frame gesture but rejects other windows, hidden frames and text payloads', async () => {
    prepare('one'); prepare('two'); useInteractiveIframePool.getState().setActive('one');
    await mountHost();
    const activity = vi.fn(); window.addEventListener(ACTIVITY_AUDIO_EVENT, activity);
    const send = (source: Window, data = { type: 'MIRA_ACTIVITY_INTERACTION' }) =>
      window.dispatchEvent(new MessageEvent('message', { source, data }));
    act(() => { send(frame().contentWindow!); send(frame().contentWindow!); });
    expect(activity).toHaveBeenCalledTimes(2);
    act(() => { send(window); send(frame('two').contentWindow!); send(frame().contentWindow!, { type: 'MIRA_ACTIVITY_INTERACTION', text: 'fake teacher' } as { type: string }); });
    expect(activity).toHaveBeenCalledTimes(2);
    vi.spyOn(document, 'activeElement', 'get').mockReturnValue(frame());
    vi.spyOn(document, 'hasFocus').mockReturnValue(false);
    await act(async () => {
      pausePageNarration();
      window.dispatchEvent(new Event('blur'));
      await new Promise(resolve => setTimeout(resolve, 0));
    });
    expect(activity).toHaveBeenCalledTimes(2); // Parent rest/focus loss cannot reclaim the sound channel.
    window.removeEventListener(ACTIVITY_AUDIO_EVENT, activity);
    expect(visibility(frame()).at(-1)![0].visible).toBe(false);
    act(() => releasePageNarrationPause());
    expect(visibility(frame()).at(-1)![0].visible).toBe(true);
  });
  it('global Play traversing only page-owned cues never hides or cancels the active game', async () => {
    prepare('one'); useInteractiveIframePool.getState().setActive('one');
    await mountHost();
    const first = frame(); messages.get(first)!.mockClear();
    const scene = { id: 'one', stageId: 'room', order: 1, type: 'interactive', content: { type: 'interactive', html: '<main>game</main>' },
      actions: [{ id: 'intro', type: 'speech', text: '请三位伙伴站进队圈。' }, { id: 'result', type: 'speech', text: '正好三位。' }] } as Scene;
    const managed = new Set(['intro', 'result']);
    const audio = { play: vi.fn(), stop: vi.fn(), pause: vi.fn(), onEnded: vi.fn() };
    const engine = new PlaybackEngine([scene], { clearEffects: vi.fn(), resetPlaybackVisualState: vi.fn() } as unknown as ActionEngine,
      audio as unknown as AudioPlayer, { isSpeechManagedByPage: id => managed.has(id),
        onModeChange: mode => setLectureSpeaking(lectureModeOwnsAudio(mode, scene, managed)) });
    await act(async () => { engine.start(); for (let i = 0; i < 8; i++) await Promise.resolve(); });
    expect(engine.isExhausted()).toBe(true);
    expect(audio.play).not.toHaveBeenCalled();
    expect(visibility(first).some(([message]) => message.visible === false)).toBe(false);
    expect(first.parentElement!.style.visibility).toBe('visible'); expect(frame()).toBe(first);
    engine.stop();
  });
});


describe('interactive narration caption boundary', () => {
  it('accepts only current visible bound playing cues and ignores end/error noise and foreign frames', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    releasePageNarrationPause(); setLectureSpeaking(false);
    messages = new WeakMap(); windows = new WeakMap();
    vi.spyOn(HTMLIFrameElement.prototype, 'contentWindow', 'get').mockImplementation(function (this: HTMLIFrameElement) {
      if (!messages.has(this)) messages.set(this, vi.fn());
      if (!windows.has(this)) windows.set(this, { postMessage: messages.get(this)! } as unknown as Window);
      return windows.get(this)!;
    });
    const scene = (id: string) => ({ id, stageId: 'lesson-caption', title: 'practice', order: 1, type: 'interactive',
      actions: [{ id: 'speech-task', type: 'speech', text: '把三位伙伴放进队圈。', audioUrl: '/api/classroom-media/lesson-caption/audio/task.wav' },
        { id: 'speech-retry', type: 'speech', text: '再数数，多了一位。', audioUrl: '/api/classroom-media/lesson-caption/audio/retry.wav' }],
      content: { type: 'interactive', html: `<script id="mira-narration-cues" type="application/json">{"schemaVersion":"mira.interactive.narration-cues.v1","cues":[{"id":"task","text":"把三位伙伴放进队圈。"},{"id":"retry","text":"再数数，多了一位。"}]}</script><script id="mira-pre-recorded-audio">const clips={"task":"/api/classroom-media/lesson-caption/audio/task.wav","retry":"/api/classroom-media/lesson-caption/audio/retry.wav"};let active=null;</script>` },
    } as Scene);
    useStageStore.setState({ stage: { id: 'lesson-caption', fixedTextbook: true } as never,
      scenes: [scene('one'), scene('two')], currentSceneId: 'one' });
    useInteractiveIframePool.getState().configureClassroom('lesson-caption', []);
    prepare('one'); prepare('two'); useInteractiveIframePool.getState().setActive('one');
    const heard = vi.fn(); const unsubscribe = subscribeInteractiveNarration(heard);
    try {
      await mountHost();
      const emit = (source: Window, data: unknown) => act(() => {
        window.dispatchEvent(new MessageEvent('message', { source, data }));
      });
      const cue = (cueId = 'task', status = 'playing') => ({ type: 'MIRA_ACTIVITY_NARRATION', cueId, status });
      emit(frame().contentWindow!, cue());
      expect(heard.mock.calls).toEqual([['one', 'task']]);
      emit(window, cue()); emit(frame('two').contentWindow!, cue());
      emit(frame().contentWindow!, { ...cue(), text: 'forged teacher text' });
      emit(frame().contentWindow!, cue('unknown')); emit(frame().contentWindow!, cue('task', 'queued'));
      expect(heard).toHaveBeenCalledTimes(1);
      emit(frame().contentWindow!, cue('retry'));
      for (const status of ['ready', 'error', 'missing', 'hidden']) emit(frame().contentWindow!, cue('task', status));
      expect(heard.mock.calls).toEqual([['one', 'task'], ['one', 'retry']]);
      act(() => pausePageNarration()); emit(frame().contentWindow!, cue());
      act(() => releasePageNarrationPause()); act(() => setLectureSpeaking(true)); emit(frame().contentWindow!, cue());
      act(() => setLectureSpeaking(false));
      expect(heard).toHaveBeenCalledTimes(2);
      await act(async () => { useStageStore.setState({ currentSceneId: 'two' }); useInteractiveIframePool.getState().setActive('two'); });
      emit(frame().contentWindow!, cue('retry')); emit(frame('two').contentWindow!, cue());
      expect(heard.mock.calls.at(-1)).toEqual(['two', 'task']); expect(heard).toHaveBeenCalledTimes(3);
    } finally {
      unsubscribe(); await act(async () => root?.unmount()); root = undefined;
      useStageStore.setState({ stage: null, scenes: [], currentSceneId: null });
      useInteractiveIframePool.getState().reset(); document.body.replaceChildren();
      vi.restoreAllMocks(); vi.unstubAllGlobals(); releasePageNarrationPause(); setLectureSpeaking(false);
    }
  });
});
