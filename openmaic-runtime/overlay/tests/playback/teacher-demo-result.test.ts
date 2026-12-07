import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ActionEngine } from '@/lib/action/engine';
import { PlaybackEngine } from '@/lib/playback/engine';
import { useStageStore } from '@/lib/store/stage';
import { useInteractiveIframePool } from '@/lib/store/interactive-iframe-pool';
import { createWidgetIframePlayback, supportsWidgetDemoRecording, useWidgetIframeStore } from '@/lib/store/widget-iframe';
import type { Action, WidgetDemoRecording } from '@/lib/types/action';
import type { Scene } from '@/lib/types/stage';
import { AudioPlayer } from '@/lib/utils/audio-player';

type PortHandler = (event: { data: unknown }) => void;

class LocalPort {
  onmessage: PortHandler | null = null;
  peer?: LocalPort;
  closed = false;
  postMessage(data: unknown) {
    if (!this.closed && !this.peer?.closed) this.peer?.onmessage?.({ data });
  }
  close() { this.closed = true; }
}

class LocalChannel {
  port1 = new LocalPort();
  port2 = new LocalPort();
  constructor() {
    this.port1.peer = this.port2;
    this.port2.peer = this.port1;
  }
}

const classroomId = 'room';
const result = { type: 'mira:widget-demo-result', status: 'frame-rendered', level: 1 };
const cleanup: (() => void)[] = [];
const publishedClassroom = 'tbpub_' + 'a'.repeat(24);
const sha256 = 'a'.repeat(64);
const recording: WidgetDemoRecording = {
  sha256,
  audioUrl: '/api/classroom-media/' + publishedClassroom + '/audio/' + sha256 + '.wav',
};
const ready = { ...result, status: 'recording-ready' };

function lesson(
  waitForDemoResult = true,
  precedingSpeech = false,
  playDemoRecording?: (recording: WidgetDemoRecording, signal: AbortSignal) => Promise<void>,
) {
  const sceneId = 'game';
  const portMessages = vi.fn<(message: unknown, target: string, transfer?: LocalPort[]) => void>();
  const target = { postMessage: portMessages } as unknown as Window;
  const frame = { isConnected: true, inert: false, contentWindow: target } as HTMLIFrameElement;
  const pool = useInteractiveIframePool.getState();
  pool.configureClassroom(classroomId, []);
  pool.mount(sceneId, { srcDoc: '<script>/* fixture */</script>' });
  const documentGeneration = useInteractiveIframePool.getState().entries[sceneId].documentGeneration!;
  const lease = { classroomId, sceneId, documentGeneration, frame, target };
  useWidgetIframeStore.getState().registerReadyIframe(lease, true);

  const gate = createWidgetIframePlayback({
    classroomId, sceneId, isCurrent: () => true, onWaiting: vi.fn(), onUnavailable: vi.fn(), playDemoRecording,
  });
  const send = new ActionEngine(useStageStore, null, (type, payload, waiting) => {
    if (waiting) return gate.waitForDemoResult(payload, waiting.signal, waiting.recording);
    return gate.send(type, payload);
  });
  const actions: Action[] = [{
    id: 'release-demo', type: 'widget_setState', state: { pause: false },
    ...(waitForDemoResult ? { waitForDemoResult: true } : {}),
    ...(playDemoRecording && { demoRecording: recording }),
  }, { id: 'after-demo', type: 'speech', text: 'The first move succeeded.', audioId: 'after' }];
  if (precedingSpeech) {
    actions.unshift({ id: 'before-demo', type: 'speech', text: 'Watch the teacher.', audioId: 'before' });
  }
  const scene = { id: sceneId, stageId: classroomId, type: 'interactive', actions } as Scene;
  let ended: (() => void) | undefined;
  let activeAudio = false;
  const resumeAudio = vi.fn(async () => true);
  const audio = {
    play: vi.fn(async () => { activeAudio = true; return true; }),
    onEnded: vi.fn((callback: () => void) => { ended = callback; }),
    stop: vi.fn(() => { activeAudio = false; }),
    hasActiveAudio: vi.fn(() => activeAudio),
    resume: resumeAudio,
    isPlaying: vi.fn(() => false),
  } as unknown as AudioPlayer;
  const onSpeechStart = vi.fn();
  const onWidgetDemoPlaybackIssue = vi.fn();
  const playback = new PlaybackEngine([scene], send, audio, { onSpeechStart, onWidgetDemoPlaybackIssue });
  gate.run(() => playback.start(), () => true);
  cleanup.push(() => {
    playback.stop();
    gate.dispose();
  });
  return { playback, gate, frame, lease, portMessages, onSpeechStart, onWidgetDemoPlaybackIssue, resumeAudio,
    finishAudio: () => ended?.(),
    reply: (attempt: number, data = result) => portMessages.mock.calls[attempt]?.[2]?.[0].postMessage(data) };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('MessageChannel', LocalChannel);
  let frameId = 0;
  const frames = new Map<number, ReturnType<typeof setTimeout>>();
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    const id = ++frameId;
    frames.set(id, setTimeout(() => {
      frames.delete(id);
      callback(performance.now());
    }, 16));
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    clearTimeout(frames.get(id));
    frames.delete(id);
  });
  useInteractiveIframePool.getState().reset();
  useWidgetIframeStore.setState({ readyByScene: {}, sendMessageByScene: {}, activeSceneId: null });
});

afterEach(() => {
  cleanup.splice(0).forEach(dispose => dispose());
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('teacher demonstration result', () => {
  it('keeps the result line behind a delayed confirmation and two host frame callbacks', async () => {
    const run = lesson();
    setTimeout(() => run.reply(0), 700);
    run.reply(0, { ...result, level: 2 });
    run.reply(0, { ...result, status: 'painted' });
    expect(run.frame.inert).toBe(true);
    await vi.advanceTimersByTimeAsync(699);
    expect(run.playback.getSnapshot().actionIndex).toBe(0);
    expect(run.onSpeechStart).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(run.onSpeechStart).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(16);
    expect(run.onSpeechStart).not.toHaveBeenCalled();
    expect(run.frame.inert).toBe(true);
    await vi.advanceTimersByTimeAsync(16);
    expect(run.onSpeechStart).toHaveBeenCalledExactlyOnceWith('The first move succeeded.');
    expect(run.frame.inert).toBe(false);
    expect(run.onWidgetDemoPlaybackIssue).not.toHaveBeenCalled();
  });

  it('distinguishes a child decline from a deadline without releasing the next narration', async () => {
    const run = lesson(false);
    const declined = run.gate.waitForDemoResult({ state: { pause: false } });
    const declinedCheck = expect(declined).rejects.toThrow('iframe-declined');
    run.reply(1, { ...result, status: 'unavailable' });
    await declinedCheck;

    const expired = run.gate.waitForDemoResult({ state: { pause: false } });
    const expiredCheck = expect(expired).rejects.toThrow('deadline');
    await vi.advanceTimersByTimeAsync(10_000);
    await expiredCheck;
    expect(run.frame.inert).toBe(false);
  });

  it('times out at the original action and retries with a fresh port', async () => {
    const run = lesson();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(run.onWidgetDemoPlaybackIssue).toHaveBeenCalledTimes(1);
    expect(run.playback.getMode()).toBe('paused');
    expect(run.playback.getSnapshot().actionIndex).toBe(0);
    expect(run.onSpeechStart).not.toHaveBeenCalled();
    expect(run.frame.inert).toBe(false);
    run.playback.resume();
    expect(run.portMessages).toHaveBeenCalledTimes(2);
    run.reply(0);
    await vi.advanceTimersByTimeAsync(700);
    expect(run.onSpeechStart).not.toHaveBeenCalled();
    run.reply(1);
    await vi.advanceTimersByTimeAsync(32);
    expect(run.onSpeechStart).toHaveBeenCalledTimes(1);
  });

  it('cancels the host frame wait on pause and discards the old attempt on retry', async () => {
    const run = lesson();
    run.reply(0);
    await vi.advanceTimersByTimeAsync(16);
    run.playback.pause();
    expect(run.frame.inert).toBe(false);
    run.playback.resume();
    run.reply(0);
    await vi.advanceTimersByTimeAsync(700);
    expect(run.onSpeechStart).not.toHaveBeenCalled();
    expect(run.onWidgetDemoPlaybackIssue).not.toHaveBeenCalled();
    run.reply(1);
    await vi.advanceTimersByTimeAsync(32);
    expect(run.onSpeechStart).toHaveBeenCalledTimes(1);
  });

  it('retries the demo after a preceding narration has naturally ended', async () => {
    const run = lesson(true, true);
    run.finishAudio();
    run.playback.pause();
    run.playback.resume();
    expect(run.resumeAudio).not.toHaveBeenCalled();
    expect(run.portMessages).toHaveBeenCalledTimes(2);
    expect(run.onSpeechStart).toHaveBeenCalledExactlyOnceWith('Watch the teacher.');
    run.reply(1);
    await vi.advanceTimersByTimeAsync(32);
    expect(run.onSpeechStart).toHaveBeenLastCalledWith('The first move succeeded.');
  });

  it('drops the pending confirmation when changing to another classroom', async () => {
    const run = lesson();
    const oldPort = run.portMessages.mock.calls[0][2]?.[0];
    useInteractiveIframePool.getState().configureClassroom('replacement-room', []);
    run.playback.stop();
    run.gate.dispose();
    run.reply(0);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(oldPort?.closed).toBe(true);
    expect(run.frame.inert).toBe(false);
    expect(run.playback.getMode()).toBe('idle');
    expect(run.onSpeechStart).not.toHaveBeenCalled();
    expect(run.onWidgetDemoPlaybackIssue).not.toHaveBeenCalled();
  });

  it('cancels the host frame wait when the active document is hidden by a different scene', async () => {
    const run = lesson();
    run.reply(0);
    await vi.advanceTimersByTimeAsync(16);
    const store = useWidgetIframeStore.getState();
    store.setActiveScene('next-scene');
    store.setReadyIframeVisible(run.lease, false);
    run.reply(0);
    await vi.advanceTimersByTimeAsync(0);
    expect(run.frame.inert).toBe(false);
    expect(run.playback.getMode()).toBe('paused');
    expect(run.playback.getSnapshot().actionIndex).toBe(0);
    expect(run.onSpeechStart).not.toHaveBeenCalled();
  });

  it('retains the original deadline while the host is waiting for its next frame', async () => {
    const run = lesson();
    await vi.advanceTimersByTimeAsync(9_975);
    run.reply(0);
    await vi.advanceTimersByTimeAsync(40);
    expect(run.playback.getMode()).toBe('paused');
    expect(run.playback.getSnapshot().actionIndex).toBe(0);
    expect(run.onSpeechStart).not.toHaveBeenCalled();
    expect(run.onWidgetDemoPlaybackIssue).toHaveBeenCalledTimes(1);
  });

  it('starts only after the correct held acknowledgement and waits for the recording before releasing', async () => {
    let end!: () => void;
    const play = vi.fn(() => new Promise<void>(resolve => { end = resolve; }));
    const run = lesson(true, false, play);
    const [message, , ports] = run.portMessages.mock.calls[0];
    expect(message).toMatchObject({ waitForDemoResult: true, waitForRecording: true });
    expect(message).not.toHaveProperty('demoRecording');
    const game = vi.fn();
    ports![0].onmessage = game;
    run.reply(0, { ...ready, level: 2 });
    run.reply(0);
    expect(play).not.toHaveBeenCalled();
    run.reply(0, ready);
    run.reply(0, ready);
    run.reply(0);
    await vi.advanceTimersByTimeAsync(2_550);
    expect(play).toHaveBeenCalledExactlyOnceWith(recording, expect.any(AbortSignal));
    expect(game).not.toHaveBeenCalled();
    expect(run.playback.getSnapshot().actionIndex).toBe(0);
    end();
    await vi.advanceTimersByTimeAsync(0);
    expect(game).toHaveBeenCalledExactlyOnceWith({ data: { type: 'release' } });
    run.reply(0);
    await vi.advanceTimersByTimeAsync(32);
    expect(game).toHaveBeenLastCalledWith({ data: { type: 'accepted' } });
    expect(run.onSpeechStart).toHaveBeenCalledTimes(1);
  });

  it('stops the recording on pause and never sends release from a stale completion', async () => {
    const ends: Array<() => void> = [];
    const play = vi.fn((_cue: WidgetDemoRecording, _signal: AbortSignal) =>
      new Promise<void>(resolve => { ends.push(resolve); }));
    const run = lesson(true, false, play);
    const oldGame = vi.fn();
    run.portMessages.mock.calls[0][2]![0].onmessage = oldGame;
    run.reply(0, ready);
    run.playback.pause();
    expect(play.mock.calls[0][1].aborted).toBe(true);
    expect(oldGame).toHaveBeenCalledExactlyOnceWith({ data: { type: 'cancel' } });
    run.playback.resume();
    const newGame = vi.fn();
    run.portMessages.mock.calls[1][2]![0].onmessage = newGame;
    run.reply(1, ready);
    ends[0]();
    await vi.advanceTimersByTimeAsync(0);
    expect(newGame).not.toHaveBeenCalled();
    expect(run.onSpeechStart).not.toHaveBeenCalled();
    ends[1]();
    await vi.advanceTimersByTimeAsync(0);
    expect(newGame).toHaveBeenCalledExactlyOnceWith({ data: { type: 'release' } });
  });

  it('aborts a recording on the original deadline and keeps the demo action on the cursor', async () => {
    const play = vi.fn((_cue: WidgetDemoRecording, _signal: AbortSignal) => new Promise<void>(() => {}));
    const run = lesson(true, false, play);
    run.reply(0, ready);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(play.mock.calls[0][1].aborted).toBe(true);
    expect(run.playback.getMode()).toBe('paused');
    expect(run.playback.getSnapshot().actionIndex).toBe(0);
    expect(run.onSpeechStart).not.toHaveBeenCalled();
  });

  it('does not treat an older kit as able to hold for a recording', () => {
    expect(supportsWidgetDemoRecording('mira:widget-demo-result')).toBe(false);
    expect(supportsWidgetDemoRecording('mira:widget-demo-result recording-ready')).toBe(true);
  });

  it('refuses a foreign recording URL or SHA before creating an audio element', async () => {
    const construct = vi.fn();
    vi.stubGlobal('Audio', construct);
    const audio = new AudioPlayer();
    const signal = new AbortController().signal;
    await expect(audio.playDemoRecording({ ...recording, audioUrl: '/unknown.wav' }, publishedClassroom, signal))
      .rejects.toThrow('not a registered classroom asset');
    await expect(audio.playDemoRecording({ ...recording, sha256: 'b'.repeat(64) }, publishedClassroom, signal))
      .rejects.toThrow('not a registered classroom asset');
    await expect(audio.playDemoRecording(recording, 'tbpub_' + 'b'.repeat(24), signal))
      .rejects.toThrow('not a registered classroom asset');
    expect(construct).not.toHaveBeenCalled();
  });

  it('keeps the original delivery and 300 ms sequencing for lessons without the flag', async () => {
    const run = lesson(false);
    expect(run.portMessages).toHaveBeenCalledExactlyOnceWith(
      { type: 'SET_WIDGET_STATE', state: { pause: false }, content: undefined }, '*',
    );
    expect(run.frame.inert).toBe(false);
    await vi.advanceTimersByTimeAsync(299);
    expect(run.onSpeechStart).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(run.onSpeechStart).toHaveBeenCalledTimes(1);
  });
});
