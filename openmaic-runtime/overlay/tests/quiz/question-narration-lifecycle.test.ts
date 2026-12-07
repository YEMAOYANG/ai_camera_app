// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QuestionNarration } from '@/components/audio/question-narration';
import { ACTIVITY_AUDIO_EVENT, beginQuestionNarrationScene, releaseQuestionNarrationScene, setLectureSpeaking, subscribeQuestionNarration, notifyQuestionNarration } from '@/lib/mira/lecture-audio';
import { PlaybackEngine } from '@/lib/playback/engine';
import { fixedQuizManagedSpeechIds, fixedQuizQuestionNarrationText } from '@/lib/mira/fixed-quiz-narration';
import type { Scene } from '@/lib/types/stage';
import type { ActionEngine } from '@/lib/action/engine';
import type { AudioPlayer } from '@/lib/utils/audio-player';
import { getPageNarration, pausePageNarration, releasePageNarrationPause, setPageAudioPreferences, togglePageNarration } from '@/lib/mira/page-narration';
import { computePlaybackView, type PlaybackRawState } from '@/lib/playback/derived-state';

vi.mock('@/lib/store/settings', () => ({ useSettingsStore: { getState: () => ({ ttsProvidersConfig: {} }) } }));

const players: FakeAudio[] = [];
class FakeAudio extends EventTarget {
  src = '';
  preload = '';
  paused = true;
  currentTime = 0;
  muted = false;
  volume = 1;
  playbackRate = 1;
  ended = false;
  play = vi.fn(async () => { this.paused = false; });
  pause = vi.fn(() => { this.paused = true; this.dispatchEvent(new Event('pause')); });
  removeAttribute(name: string) { if (name === 'src') this.src = ''; }
  constructor() { super(); players.push(this); }
}
let root: Root | undefined;
let host: HTMLDivElement;
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
beforeEach(() => {
  vi.useFakeTimers();
  releasePageNarrationPause();
  setPageAudioPreferences({ muted: false, volume: 1, rate: 1 });
  vi.stubGlobal('Audio', FakeAudio);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  setLectureSpeaking(false);
  beginQuestionNarrationScene(null);
  players.splice(0);
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
const src = '/api/classroom-media/lesson/audio/question.wav';
async function render(autoPlay: boolean, source = src, sceneId?: string, questionId?: string) {
  await act(async () => root!.render(createElement(QuestionNarration, { src: source, number: 1, autoPlay, sceneId, questionId })));
}
async function tick() { await act(async () => { await vi.advanceTimersByTimeAsync(150); }); }

describe('recorded question audio lifecycle', () => {
  it('waits for the lecture, reads once, and pauses if the lecture resumes', async () => {
    setLectureSpeaking(true);
    await render(true);
    await tick();
    expect(players[0].play).not.toHaveBeenCalled();
    act(() => setLectureSpeaking(false));
    await tick();
    expect(players[0].play).toHaveBeenCalledTimes(1);
    act(() => setLectureSpeaking(true));
    expect(players[0].paused).toBe(true);
    act(() => setLectureSpeaking(false));
    await tick();
    expect(players[0].play).toHaveBeenCalledTimes(1);
  });

  it('keeps reopened results quiet and requests the sound channel only on replay', async () => {
    await render(false);
    await tick();
    expect(players[0].play).not.toHaveBeenCalled();
    const activity = vi.fn(() => setLectureSpeaking(false));
    window.addEventListener(ACTIVITY_AUDIO_EVENT, activity);
    setLectureSpeaking(true);
    await act(async () => host.querySelector('button')!.click());
    expect(activity).toHaveBeenCalledTimes(1);
    expect(players[0].play).toHaveBeenCalledTimes(1);
    window.removeEventListener(ACTIVITY_AUDIO_EVENT, activity);
  });

  it('cancels a waiting question on a scene change and releases its media', async () => {
    setLectureSpeaking(true);
    await render(true);
    const previous = players[0];
    await render(true, '/api/classroom-media/lesson/audio/next.wav');
    expect(previous.src).toBe('');
    act(() => root!.unmount());
    root = undefined;
    setLectureSpeaking(false);
    await tick();
    expect(players.every(player => player.paused && player.src === '')).toBe(true);
    expect(players.every(player => player.play.mock.calls.length === 0)).toBe(true);
  });
});

function fixedQuiz(count = 5): Scene {
  const questions = Array.from({ length: count }, (_, index) => ({
    id: `q${index + 1}`, type: 'single', points: 1,
    question: `请你数一数，找到有${['六', '七', '八', '九', '十'][index]}个圆点的卡片。`,
    questionAudioUrl: `/api/classroom-media/lesson/audio/q${index + 1}.wav`,
    options: [{ value: 'A', label: '第一张图' }, { value: 'B', label: '第二张图' }],
  }));
  const actions = [{ id: 'opening', type: 'speech', text: '我们一起数一数，找到正确的卡片。',
    audioId: 'opening', audioUrl: '/api/classroom-media/lesson/audio/opening.wav' },
  ...questions.map(q => ({ id: `speech-${q.id}`, type: 'speech', text: q.question,
    audioId: q.id, audioUrl: `http://127.0.0.1:3100${q.questionAudioUrl}` }))];
  return { id: 'fixed-quiz', type: 'quiz', stageId: 'lesson', order: 4,
    content: { type: 'quiz', questions }, actions } as Scene;
}

function lecture(scene: Scene) {
  let ended = () => {};
  const audio = { play: vi.fn(async () => true), pause: vi.fn(), stop: vi.fn(),
    onEnded: vi.fn((callback: () => void) => { ended = callback; }), hasActiveAudio: () => false, isPlaying: () => true };
  const transcript = vi.fn();
  const managed = fixedQuizManagedSpeechIds(scene, true);
  const engine = new PlaybackEngine([scene], {
    clearEffects: vi.fn(), resetPlaybackVisualState: vi.fn(), execute: vi.fn(),
  } as unknown as ActionEngine, audio as unknown as AudioPlayer, {
    isSpeechManagedByPage: id => managed.has(id), onSpeechStart: transcript,
    onModeChange: mode => {
      setLectureSpeaking(mode === 'playing');
      if (mode === 'idle' && engine.isExhausted()) releaseQuestionNarrationScene(scene.id);
    },
  });
  return { engine, audio, transcript, finishOpening: () => ended() };
}

describe('fixed quiz lecture-to-current-question handoff', () => {
  it.each([2, 3, 5])('plays only the opening then the visible question from a %i-question authored speech sequence', async count => {
    const scene = fixedQuiz(count);
    const saved = JSON.stringify(scene);
    const playback = lecture(scene);
    beginQuestionNarrationScene(scene.id);
    await render(true, '/api/classroom-media/lesson/audio/q1.wav', scene.id);
    // Slow progress/cursor initialization is silent; a timer is not readiness.
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    expect(players[0].play).not.toHaveBeenCalled();
    act(() => playback.engine.start());
    await tick();
    expect(players[0].play).not.toHaveBeenCalled();
    act(() => playback.finishOpening());
    await tick();
    expect(playback.audio.play).toHaveBeenCalledTimes(1);
    expect(playback.transcript.mock.calls).toEqual([['我们一起数一数，找到正确的卡片。']]);
    expect(players[0].play).toHaveBeenCalledTimes(1);
    expect(players[0].src).toContain('/q1.wav');
    await tick();
    expect(players).toHaveLength(1); // No future question was scheduled.
    await render(true, '/api/classroom-media/lesson/audio/q2.wav', scene.id);
    await tick();
    expect(players[0].src).toBe('');
    expect(players[1].src).toContain('/q2.wav');
    expect(players[1].play).toHaveBeenCalledTimes(1);
    expect(playback.audio.play).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(scene)).toBe(saved); // Original audio identities/actions are untouched.
    playback.engine.stop();
  });

  it('restores an old middle action cursor without reading that future question', async () => {
    const scene = fixedQuiz();
    const playback = lecture(scene);
    beginQuestionNarrationScene(scene.id);
    await render(true, '/api/classroom-media/lesson/audio/q1.wav', scene.id);
    await playback.engine.jumpToAction(4, { autoplay: false });
    act(() => playback.engine.continuePlayback());
    await tick();
    expect(playback.audio.play).not.toHaveBeenCalled();
    expect(playback.transcript).not.toHaveBeenCalled();
    expect(players[0].src).toContain('/q1.wav');
    expect(players[0].play).toHaveBeenCalledTimes(1);
    playback.engine.stop();
  });

  it('manual current-question replay pauses the opening and never restarts it', async () => {
    const scene = fixedQuiz();
    const playback = lecture(scene);
    beginQuestionNarrationScene(scene.id);
    const handoff = () => { playback.engine.pause(); releaseQuestionNarrationScene(scene.id); };
    window.addEventListener(ACTIVITY_AUDIO_EVENT, handoff);
    try {
      act(() => playback.engine.start());
      await render(true, '/api/classroom-media/lesson/audio/q1.wav', scene.id);
      await act(async () => host.querySelector('button')!.click());
      expect(playback.audio.pause).toHaveBeenCalledTimes(1);
      expect(players[0].play).toHaveBeenCalledTimes(1);
      act(() => playback.finishOpening());
      await tick();
      expect(playback.audio.play).toHaveBeenCalledTimes(1);
      expect(players[0].play).toHaveBeenCalledTimes(1);
      await render(true, '/api/classroom-media/lesson/audio/q2.wav', scene.id);
      await tick();
      expect(players[1].play).toHaveBeenCalledTimes(1);
    } finally {
      window.removeEventListener(ACTIVITY_AUDIO_EVENT, handoff);
      playback.engine.stop();
    }
  });

  it('does not change ordinary lecture ownership and rejects stale scene handoff', async () => {
    expect(fixedQuizManagedSpeechIds(fixedQuiz(), false).size).toBe(0);
    beginQuestionNarrationScene('new-scene');
    await render(true, src, 'new-scene');
    releaseQuestionNarrationScene('old-scene');
    await tick();
    expect(players[0].play).not.toHaveBeenCalled();
  });
});


describe('native question teacher bubble', () => {
  const raw = (): PlaybackRawState => ({
    engineMode: 'paused', lectureSpeech: '答对了！这是家里的书架。', liveSpeech: '旧聊天内容',
    speakingAgentId: null, thinkingState: null, isCueUser: false, isTopicPending: false,
    chatIsStreaming: false, discussionTrigger: null, playbackCompleted: false,
    idleText: '一起找一找在哪里读书。', speakingStudent: false, sessionType: null,
  });

  it('announces selected feedback only after its recorded clip starts, using saved scene speech', async () => {
    const scene = fixedQuiz(2);
    const feedbackSrc = '/api/classroom-media/lesson/audio/feedback-A.mp3';
    const feedbackText = '这里有五个圆点，再逐个数一遍。';
    scene.actions!.splice(2, 0, { id: 'feedback-q1-A', type: 'speech', text: feedbackText,
      audioId: 'feedback-A', audioUrl: `http://127.0.0.1:3100${feedbackSrc}` });
    const spoken: string[] = [];
    const unsubscribe = subscribeQuestionNarration((sceneId, questionId, source) => {
      const text = fixedQuizQuestionNarrationText(scene, true, sceneId, questionId, source);
      if (text !== null) spoken.push(text);
    });
    try {
      beginQuestionNarrationScene(scene.id);
      releaseQuestionNarrationScene(scene.id);
      await render(false, feedbackSrc, scene.id, 'q1:feedback:A');
      expect(spoken).toEqual([]); // Reopening results must stay quiet.
      act(() => host.querySelector('button')!.click());
      await tick();
      expect(spoken).toEqual([feedbackText]);
      expect(fixedQuizQuestionNarrationText(scene, true, scene.id, 'q1:feedback:A')).toBeNull();
      expect(fixedQuizQuestionNarrationText(scene, true, 'other', 'q1:feedback:A', feedbackSrc)).toBeNull();
      expect(fixedQuizQuestionNarrationText(scene, true, scene.id, 'q1:feedback:unknown', feedbackSrc)).toBeNull();
      expect(fixedQuizQuestionNarrationText(scene, true, scene.id, 'q2:feedback:A', feedbackSrc)).toBeNull();
      expect(fixedQuizQuestionNarrationText(scene, true, scene.id, 'q1:feedback:A', '/api/classroom-media/lesson/audio/q1.wav')).toBeNull();
      expect(fixedQuizQuestionNarrationText(scene, true, scene.id, 'q1:feedback:A', `https://untrusted.example${feedbackSrc}`)).toBeNull();
      window.dispatchEvent(new MessageEvent('message', { data: {
        sceneId: scene.id, questionId: 'q1:feedback:A', text: 'arbitrary iframe text', audioSource: feedbackSrc,
      } }));
      expect(spoken).toEqual([feedbackText]);
    } finally { unsubscribe(); }
  });

  it('updates from the current question identity only after its audio starts', async () => {
    const scene = fixedQuiz();
    const bubble = raw();
    const spoken: string[] = [];
    const unsubscribe = subscribeQuestionNarration((sceneId, questionId) => {
      const text = fixedQuizQuestionNarrationText(scene, true, sceneId, questionId);
      if (text === null) return;
      bubble.lectureSpeech = text; bubble.liveSpeech = null; bubble.suppressIdleSpeech = true;
      spoken.push(computePlaybackView(bubble).sourceText);
    });
    try {
      beginQuestionNarrationScene(scene.id);
      await render(true, '/api/classroom-media/lesson/audio/q1.wav', scene.id, 'q1');
      await tick();
      expect(spoken).toEqual([]); // Opening has not handed off yet.
      act(() => releaseQuestionNarrationScene(scene.id));
      await tick();
      expect(spoken).toEqual(['请你数一数，找到有六个圆点的卡片。']);
      await render(true, '/api/classroom-media/lesson/audio/q2.wav', scene.id, 'q2');
      await tick();
      expect(spoken).toEqual(['请你数一数，找到有六个圆点的卡片。', '请你数一数，找到有七个圆点的卡片。']);
      expect(computePlaybackView(bubble).sourceText).not.toContain('书架');
      notifyQuestionNarration('old-scene', 'q1');
      notifyQuestionNarration(scene.id, 'missing-question');
      window.dispatchEvent(new MessageEvent('message', { data: { sceneId: scene.id, questionId: 'q5', text: 'iframe text' } }));
      expect(spoken).toHaveLength(2);
      expect(fixedQuizQuestionNarrationText(scene, false, scene.id, 'q1')).toBeNull();
    } finally { unsubscribe(); }
  });

  it('does not announce failed audio or a pending old question after a page change', async () => {
    const spoken = vi.fn();
    const unsubscribe = subscribeQuestionNarration(spoken);
    try {
      beginQuestionNarrationScene('fixed-quiz');
      releaseQuestionNarrationScene('fixed-quiz');
      await render(true, src, 'fixed-quiz', 'q1');
      players[0].play.mockRejectedValueOnce(new Error('blocked'));
      await tick();
      expect(spoken).not.toHaveBeenCalled();
      let finish!: () => void;
      players[0].play.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; }));
      act(() => host.querySelector('button')!.click());
      await render(false, '/api/classroom-media/lesson/audio/q2.wav', 'fixed-quiz', 'q2');
      await act(async () => finish());
      expect(spoken).not.toHaveBeenCalled();
    } finally { unsubscribe(); }
  });

  it('keeps an activity handoff blank despite an available old opening, then permits a new scene or live reply', () => {
    const bubble = raw();
    expect(computePlaybackView(bubble).sourceText).toBe('旧聊天内容');
    // PlaybackChromeRoot clears both speech sources when the activity takes ownership.
    bubble.liveSpeech = null; bubble.lectureSpeech = null; bubble.suppressIdleSpeech = true;
    expect(computePlaybackView(bubble)).toMatchObject({ sourceText: '', bubbleRole: null, activeRole: null });
    bubble.liveSpeech = '新的老师回答'; bubble.sessionType = 'qa';
    expect(computePlaybackView(bubble).sourceText).toBe('新的老师回答');
    bubble.liveSpeech = null; bubble.sessionType = null; bubble.suppressIdleSpeech = false;
    expect(computePlaybackView(bubble).sourceText).toBe('一起找一找在哪里读书。');
  });
});


describe('classroom controls own the current question audio', () => {
  it('pauses and resumes the question at its position without restarting the opening', async () => {
    const scene = fixedQuiz();
    const playback = lecture(scene);
    beginQuestionNarrationScene(scene.id);
    await render(true, src, scene.id, 'q1');
    act(() => playback.engine.start());
    act(() => playback.finishOpening());
    await tick();
    players[0].currentTime = 3.5;
    expect(getPageNarration().phase).toBe('playing');
    act(() => { expect(togglePageNarration()).toBe(true); });
    expect(players[0].paused).toBe(true);
    expect(getPageNarration().phase).toBe('paused');
    await tick();
    expect(players[0].play).toHaveBeenCalledTimes(1);
    await act(async () => { expect(togglePageNarration()).toBe(true); });
    expect(players[0].currentTime).toBe(3.5);
    expect(getPageNarration().phase).toBe('playing');
    expect(playback.audio.play).toHaveBeenCalledTimes(1);
    playback.engine.stop();
  });

  it('applies effective classroom mute, volume and speed to active and later questions', async () => {
    await render(true);
    await tick();
    act(() => setPageAudioPreferences({ muted: true, volume: 0.3, rate: 1.5 }));
    expect(players[0]).toMatchObject({ muted: true, volume: 0.3, playbackRate: 1.5 });
    expect(players[0].play).toHaveBeenCalledTimes(1);
    await render(true, '/api/classroom-media/lesson/audio/q2.wav');
    await tick();
    expect(players[1]).toMatchObject({ muted: true, volume: 0.3, playbackRate: 1.5 });
    act(() => setPageAudioPreferences({ muted: false, volume: 0.6, rate: 0.75 }));
    expect(players[1]).toMatchObject({ muted: false, volume: 0.6, playbackRate: 0.75 });
  });

  it('does not resume after pause arrives while play is pending, and releases ownership on unmount', async () => {
    await render(true);
    let finish!: () => void;
    players[0].play.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; }));
    await tick();
    expect(getPageNarration().phase).toBe('pending');
    act(() => pausePageNarration());
    await act(async () => { players[0].paused = false; finish(); });
    expect(players[0].paused).toBe(true);
    expect(getPageNarration().phase).toBe('paused');
    await render(true, '/api/classroom-media/lesson/audio/q2.wav');
    await tick();
    expect(players[1].play).not.toHaveBeenCalled();
    act(() => root!.unmount()); root = undefined;
    expect(getPageNarration().registered).toBe(false);
    expect(togglePageNarration()).toBe(false);
  });

  it('pauses when hidden and never lets a late play completion speak in the background', async () => {
    await render(true);
    let finish!: () => void;
    players[0].play.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; }));
    await tick();
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    act(() => document.dispatchEvent(new Event('visibilitychange')));
    await act(async () => { players[0].paused = false; finish(); });
    expect(players[0].paused).toBe(true);
    hidden.mockReturnValue(false);
    act(() => document.dispatchEvent(new Event('visibilitychange')));
    await tick();
    expect(players[0].play).toHaveBeenCalledTimes(1);
    hidden.mockRestore();
  });
});


describe('pending recorded-question playback and the listen button', () => {
  function deferPlay(player: FakeAudio, pausedWhilePending = false) {
    let resolve!: () => void;
    let reject!: (error: Error) => void;
    let pending = false;
    player.play.mockImplementationOnce(() => {
      pending = true;
      player.paused = pausedWhilePending;
      return new Promise<void>((yes, no) => {
        resolve = () => { pending = false; player.paused = false; yes(); };
        reject = error => { pending = false; player.paused = true; no(error); };
      });
    });
    player.pause.mockImplementation(() => {
      player.paused = true;
      player.dispatchEvent(new Event('pause'));
      if (pending) reject(new DOMException('play interrupted by pause', 'AbortError'));
    });
    return { resolve: () => resolve(), reject: (error: Error) => reject(error) };
  }

  it.each([false, true])('keeps the same pending automatic request when listen is tapped (paused=%s)', async paused => {
    await render(true);
    const player = players[0];
    const delayed = deferPlay(player, paused);
    await act(async () => { await vi.advanceTimersByTimeAsync(120); });
    expect(getPageNarration().phase).toBe('pending');
    expect(host.querySelector('button')!.getAttribute('aria-label')).toBe('听第 1 题');
    const pauses = player.pause.mock.calls.length;
    await act(async () => host.querySelector('button')!.click());
    await tick();
    expect(player.play).toHaveBeenCalledTimes(1);
    expect(player.pause).toHaveBeenCalledTimes(pauses);
    expect(player.src).toBe(src);
    expect(getPageNarration().phase).toBe('pending');
    expect(host.querySelector('[role=status]')).toBeNull();
    await act(async () => delayed.resolve());
    expect(getPageNarration().phase).toBe('playing');
    expect(host.querySelector('button')!.getAttribute('aria-label')).toBe('暂停第 1 题');
  });

  it('starts once when listen is tapped immediately before automatic playback', async () => {
    await render(true);
    const player = players[0];
    const delayed = deferPlay(player);
    await act(async () => { await vi.advanceTimersByTimeAsync(119); });
    await act(async () => host.querySelector('button')!.click());
    await tick();
    expect(player.play).toHaveBeenCalledTimes(1);
    expect(getPageNarration().phase).toBe('pending');
    await act(async () => delayed.resolve());
    expect(host.querySelector('button')!.getAttribute('aria-label')).toBe('暂停第 1 题');
    await act(async () => host.querySelector('button')!.click());
    expect(player.paused).toBe(true);
    expect(getPageNarration().phase).toBe('paused');
    expect(host.querySelector('button')!.getAttribute('aria-label')).toBe('听第 1 题');
    await act(async () => host.querySelector('button')!.click());
    expect(player.play).toHaveBeenCalledTimes(2);
    expect(getPageNarration().phase).toBe('playing');
  });

  it('keeps a failed pending request visible and allows an explicit retry', async () => {
    await render(true);
    const player = players[0];
    const delayed = deferPlay(player);
    await tick();
    await act(async () => delayed.reject(new DOMException('media unavailable', 'NotSupportedError')));
    expect(host.querySelector('[role=status]')?.textContent).toContain('声音暂时没放出来');
    expect(getPageNarration().phase).toBe('paused');
    await act(async () => host.querySelector('button')!.click());
    expect(player.play).toHaveBeenCalledTimes(2);
    expect(getPageNarration().phase).toBe('playing');
    expect(host.querySelector('[role=status]')).toBeNull();
  });

  it('still allows classroom pause to cancel pending playback and resume explicitly', async () => {
    await render(true);
    const player = players[0];
    deferPlay(player);
    await tick();
    act(() => pausePageNarration());
    await act(async () => {});
    expect(player.paused).toBe(true);
    expect(getPageNarration().phase).toBe('paused');
    await act(async () => host.querySelector('button')!.click());
    expect(player.play).toHaveBeenCalledTimes(2);
    expect(getPageNarration().phase).toBe('playing');
  });

  it('cancels pending audio on question replacement without blocking the new question', async () => {
    await render(true);
    const previous = players[0];
    deferPlay(previous);
    await tick();
    await render(true, '/api/classroom-media/lesson/audio/next.wav');
    expect(previous.paused).toBe(true);
    expect(previous.src).toBe('');
    await tick();
    expect(players[1].play).toHaveBeenCalledTimes(1);
    expect(getPageNarration().phase).toBe('playing');
    expect(host.querySelector('[role=status]')).toBeNull();
  });
});
