'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pause, Volume2 } from 'lucide-react';
import { ACTIVITY_AUDIO_EVENT, isLectureSpeaking, isQuestionNarrationReady, LECTURE_AUDIO_EVENT, notifyQuestionNarration } from '@/lib/mira/lecture-audio';

import { getPageNarration, registerPageNarration, releasePageNarrationPause, subscribePageNarration } from '@/lib/mira/page-narration';
import referencePictureStyles from '@/components/scene-renderers/quiz-reference-picture.module.css';

/** Only already-authored, same-origin classroom audio; never calls a TTS API. */
export function classroomNarrationSource(value: unknown): string | null {
  return typeof value === 'string'
    && /^\/api\/classroom-media\/[A-Za-z0-9_-]+\/audio\/[A-Za-z0-9_-]+\.(?:wav|mp3|ogg)$/.test(value)
    ? value : null;
}

export function questionNarrationSource(question: unknown): string | null {
  return question && typeof question === 'object'
    ? classroomNarrationSource((question as Record<string, unknown>).questionAudioUrl) : null;
}

let activeAudio: HTMLAudioElement | null = null;

export function QuestionNarration({ src, number, autoPlay = false, sceneId, questionId, controlSlot, label }: { src: string; number: number; autoPlay?: boolean; sceneId?: string; questionId?: string; controlSlot?: ReactNode; label?: string }) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const play = useRef<(() => Promise<void>) | null>(null);
  const playbackPhase = useRef<'idle' | 'pending' | 'playing'>('idle');
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const player = new Audio();
    player.preload = 'none';
    player.src = src;
    audio.current = player;
    playbackPhase.current = 'idle';
    let disposed = false;
    let pendingAutomatic = autoPlay;
    let timer: ReturnType<typeof setTimeout> | undefined;
    setPlaying(false);
    setFailed(false);
    let request = 0;
    let playIntent = false;
    const blocked = () => getPageNarration().paused || document.hidden || isLectureSpeaking();
    const start = async (restart = true) => {
      if (disposed || blocked()) return;
      pendingAutomatic = false;
      activeAudio?.pause();
      activeAudio = player;
      if (restart || player.ended) player.currentTime = 0;
      setFailed(false);
      playIntent = true;
      const attempt = ++request;
      playbackPhase.current = 'pending';
      registration.phase('pending');
      try {
        await player.play();
        if (disposed || !playIntent || blocked()) { player.pause(); return; }
        if (attempt !== request) return;
        playbackPhase.current = player.paused ? 'idle' : 'playing';
        setPlaying(!player.paused);
        registration.phase(player.paused ? 'paused' : 'playing');
        if (!player.paused && sceneId && questionId) notifyQuestionNarration(sceneId, questionId, src);
      } catch {
        if (!disposed && attempt === request) {
          playbackPhase.current = 'idle';
          setPlaying(false); setFailed(true); registration.phase('paused');
        }
      }
    };
    const pause = () => {
      playIntent = false; ++request; pendingAutomatic = false;
      clearTimeout(timer); player.pause(); registration.phase('paused');
    };
    const registration = registerPageNarration({
      ready: () => !isLectureSpeaking() && (!sceneId || isQuestionNarrationReady(sceneId)),
      play: () => { void start(false); }, pause,
    });
    play.current = () => start(true);
    const stopped = () => { playbackPhase.current = 'idle'; setPlaying(false); registration.phase('paused'); };
    const ended = () => { playbackPhase.current = 'idle'; setPlaying(false); registration.phase('ended'); };
    const error = () => { playbackPhase.current = 'idle'; setPlaying(false); setFailed(true); registration.phase('paused'); };
    const schedule = () => {
      clearTimeout(timer);
      const settings = getPageNarration();
      player.muted = settings.muted; player.volume = settings.volume; player.playbackRate = settings.rate;
      if (blocked() || sceneId && !isQuestionNarrationReady(sceneId)) {
        playIntent = false; ++request; player.pause(); return;
      }
      if (pendingAutomatic) timer = setTimeout(() => {
        if (!disposed && pendingAutomatic && !blocked()
            && (!sceneId || isQuestionNarrationReady(sceneId))) void start();
      }, 120);
    };
    const unsubscribe = subscribePageNarration(schedule);
    const hidden = () => schedule();
    player.addEventListener('pause', stopped);
    player.addEventListener('ended', ended);
    player.addEventListener('error', error);
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener(LECTURE_AUDIO_EVENT, schedule);
    schedule();
    return () => {
      disposed = true;
      playbackPhase.current = 'idle';
      playIntent = false; ++request;
      unsubscribe(); registration.dispose();
      clearTimeout(timer);
      player.pause();
      if (activeAudio === player) activeAudio = null;
      player.removeEventListener('pause', stopped);
      player.removeEventListener('ended', ended);
      player.removeEventListener('error', error);
      document.removeEventListener('visibilitychange', hidden);
      window.removeEventListener(LECTURE_AUDIO_EVENT, schedule);
      player.removeAttribute('src');
      audio.current = null;
      play.current = null;
    };
  }, [src, autoPlay, sceneId, questionId]);

  async function toggle() {
    const player = audio.current;
    if (!player) return;
    // A pending play() can already clear paused while the button still says listen.
    // Keep that exact request; only the playing pause action may interrupt it.
    if (playbackPhase.current === 'pending') return;
    if (playbackPhase.current === 'playing' && !player.paused) { player.pause(); return; }
    // An explicit replay takes the classroom sound channel from the lecture.
    window.dispatchEvent(new Event(ACTIVITY_AUDIO_EVENT));
    releasePageNarrationPause();
    await play.current?.();
  }

  return <div className={`mb-3${controlSlot ? ` ${referencePictureStyles.controls}` : ''}`}
    data-question-narration-controls={controlSlot ? '' : undefined}>
    <button type="button" data-mira-control="secondary" data-mira-control-icon={controlSlot ? true : undefined} onClick={toggle} aria-label={label ? `${playing ? '暂停' : '听'}${label}` : `${playing ? '暂停' : '听'}第 ${number} 题`}
      className="inline-flex">
      {playing ? <Pause  aria-hidden /> : <Volume2  aria-hidden />}
      {controlSlot ? <span className="sr-only">{playing ? '暂停' : label ? `听${label}` : '听题目'}</span> : playing ? '暂停' : label ? `听${label}` : '听题目'}
    </button>
    {controlSlot}
    {failed && <p role="status" className="mt-2 text-sm text-amber-800">声音暂时没放出来，请再试一次。</p>}
  </div>;
}
