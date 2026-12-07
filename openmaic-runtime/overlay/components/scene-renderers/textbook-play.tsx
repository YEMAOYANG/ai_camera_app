'use client';

import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import {
  Backpack,
  ArrowRight,
  Check,
  Hand,
  Lightbulb,
  Mic,
  RotateCcw,
  Star,
  Volume2,
} from 'lucide-react';
import { useStageStore } from '@/lib/store';
import { useMiraStudentRuntimeEvents } from '@/lib/contexts/mira-student-runtime-context';
import { useStudentClassroomPages } from '@/lib/mira/student-classroom-pages';
import styles from './textbook-play.module.css';
import {
  PictureChoice,
  PicturePrompt,
  type PictureScene,
  type PictureArt,
} from './textbook-picture-prompt';

type Section = 'games' | 'challenge';
type View = {
  phase:
    | 'diagnostic'
    | 'hunt'
    | 'roles'
    | 'quiz'
    | 'repair'
    | 'transfer'
    | 'probe'
    | 'locked'
    | 'break'
    | 'done';
  index: number;
  total?: number;
  done: boolean;
  replaying: boolean;
  prompt?: string;
  word?: string;
  speaker?: string;
  options?: { value: string; label: string; picture: string | PictureArt }[];
  visual?: PictureScene;
  selectedChoice?: string;
  audio?: string[];
  hintAudio?: string[];
  hintLevel?: number;
  context?: string;
  demonstration?: string[];
  hintUsed: boolean;
  adultHelp: boolean;
  hint?: string;
  feedback?: { correct: boolean; canNext: boolean; explanation: string; audio?: string[] };
};
type Snapshot = {
  ok: true;
  activityId: string;
  version: number;
  image: string;
  games: View;
  challenge: View;
  journey?: {
    status: string;
    parentNeeded: boolean;
    nextStep: string;
    independentBefore: number;
    verifiedCount: number;
    remainingSkills: string[];
    reviewDueAt: number | null;
    reviewDue: boolean;
    reviewLevel: number;
    diagnoses: string[];
    skippedCount: number;
  };
  evidence: {
    total?: number;
    answered: number;
    independent: number;
    hints: number;
    adultHelp: number;
    transferAnswered: number;
    transferIndependent: number;
    practiceSkills: string[];
  };
};
const zones = [
  { id: 'sky', name: '天空', x: 1, y: 1, w: 98, h: 23 },
  { id: 'earth', name: '地面', x: 1, y: 87, w: 98, h: 12 },
  { id: 'coral', name: '红衣女孩', x: 30, y: 29, w: 14, h: 57 },
  { id: 'teal', name: '蓝衣男孩', x: 47, y: 25, w: 14, h: 61 },
  { id: 'yellow', name: '黄衣男孩', x: 71, y: 35, w: 14, h: 47 },
];
const titles: Record<View['phase'], string> = {
  diagnostic: '先试一试，会的少学',
  locked: '先去字宝宝花园',
  probe: '拆开想一想',
  break: '先休息一下吧',
  hunt: '字宝宝，回家啦',
  roles: '换个人来说',
  quiz: '自己试一试',
  repair: '再认一认',
  transfer: '换个地方，自己试试',
  done: '这一关完成啦',
};

/** A real OpenMAIC scene. The Python classroom owns questions, grading and resume. */
export function TextbookPlay({ section, sceneId }: { section: Section; sceneId: string }) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [soundError, setSoundError] = useState('');
  const [playing, setPlaying] = useState(false);
  const [chosen, setChosen] = useState('');
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null);
  const picture = useRef<HTMLDivElement>(null);
  const surface = useRef<HTMLElement>(null);
  const nextAction = useRef<HTMLButtonElement>(null);
  const dragOrigin = useRef<{ x: number; y: number } | null>(null);
  const player = useRef<HTMLAudioElement | null>(null);
  const soundRun = useRef(0);
  const spokenQuestion = useRef('');
  const alive = useRef(true);
  const inFlight = useRef(false);
  const events = useMiraStudentRuntimeEvents();
  const classroomPages = useStudentClassroomPages();
  const view = snapshot?.[section];
  useEffect(() => {
    surface.current?.scrollTo({ top: 0, behavior: 'instant' });
  }, [view?.phase, view?.index]);
  useEffect(() => {
    if (view?.feedback?.canNext) nextAction.current?.scrollIntoView({ block: 'nearest' });
  }, [view?.phase, view?.index, view?.feedback?.canNext]);

  const silence = useCallback(() => {
    soundRun.current += 1;
    if (player.current) {
      player.current.pause();
      player.current.removeAttribute('src');
    }
    player.current = null;
    if (alive.current) setPlaying(false);
  }, []);

  const load = useCallback(async (signal?: AbortSignal) => {
    const response = await fetch('/mira/textbook-play', { cache: 'no-store', signal });
    const payload = await response.json();
    if (!response.ok || !payload.ok)
      throw new Error(payload.message || '互动还没有打开，请再试一次。');
    if (alive.current) setSnapshot(payload);
  }, []);

  useEffect(() => {
    alive.current = true;
    const controller = new AbortController();
    void load(controller.signal).catch((caught: unknown) => {
      if (!controller.signal.aborted)
        setError(caught instanceof Error ? caught.message : '请重新打开互动');
    });
    const hidden = () => {
      if (document.hidden) silence();
    };
    document.addEventListener('visibilitychange', hidden);
    return () => {
      alive.current = false;
      controller.abort();
      silence();
      document.removeEventListener('visibilitychange', hidden);
    };
  }, [load, silence]);

  const listen = useCallback(
    (urls: string[] = []) => {
      silence();
      setSoundError('');
      window.dispatchEvent(new Event('mira:textbook-play-audio'));
      const run = soundRun.current;
      const queue = [...urls];
      const next = () => {
        if (!alive.current || run !== soundRun.current) return;
        const src = queue.shift();
        if (!src) {
          setPlaying(false);
          return;
        }
        if (
          !/^\/api\/classroom-media\/[A-Za-z0-9_-]+\/audio\/[A-Za-z0-9_-]+\.(wav|mp3|ogg)$/.test(
            src,
          ) &&
          !/^\/mira\/textbook-audio\/[a-f0-9]{24}\.wav$/.test(src)
        )
          return;
        const audio = new Audio(src);
        player.current = audio;
        const fail = () => {
          if (alive.current && run === soundRun.current) {
            setPlaying(false);
            setSoundError('声音暂时没放出来，点喇叭再听一次。');
          }
        };
        audio.onended = next;
        audio.onerror = fail;
        setPlaying(true);
        void audio.play().catch(fail);
      };
      next();
    },
    [silence],
  );

  const questionKey = view
    ? `${section}:${view.phase}:${view.index}:${view.prompt || ''}:${view.speaker || ''}:${Boolean(snapshot?.journey?.reviewDue)}`
    : '';
  useEffect(() => {
    if (!view || !questionKey || questionKey === spokenQuestion.current) return;
    spokenQuestion.current = questionKey;
    // Loading a saved result is not a new achievement. The speaker remains available.
    if (view.done) return;
    listen(view.feedback?.audio ?? view.audio);
  }, [questionKey, view, listen]);

  async function act(action: string, choice?: string) {
    if (!snapshot || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    silence();
    try {
      const response = await fetch('/mira/textbook-play', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          section,
          version: snapshot.version,
          action,
          ...(choice ? { choice } : {}),
        }),
      });
      const payload = await response.json();
      if (!response.ok || !payload.ok) {
        if (response.status === 409) await load();
        throw new Error(payload.message || '这一步还没有保存，请重试。');
      }
      if (!alive.current) return;
      setSnapshot(payload);
      if (!['answer', 'hint', 'adult'].includes(action)) setChosen('');
      if (!snapshot[section].done && payload[section].done) listen(payload[section].audio);
      else if (action === 'hint') listen(payload[section].hintAudio);
      else if (action === 'answer' && payload[section].feedback?.audio)
        listen(payload[section].feedback.audio);

      if (payload.challenge.done && events) {
        const scenes = [...useStageStore.getState().scenes].sort((a, b) => a.order - b.order);
        const last = scenes.at(-1);
        if (last)
          await events.completeWhenReady({ sceneId: last.id, sceneIndex: scenes.length - 1 });
      }
    } catch (caught) {
      // A disconnected response can still have committed. Re-read; never blindly repeat a score.
      if (alive.current) {
        await load().catch(() => undefined);
        setError(caught instanceof Error ? caught.message : '连接断开了，恢复后点“重新连接”。');
      }
    } finally {
      inFlight.current = false;
      if (alive.current) setBusy(false);
    }
  }

  async function openScene(target: string) {
    try {
      const page = await classroomPages?.read(target);
      const store = useStageStore.getState();
      if (alive.current && store.currentSceneId === sceneId && classroomPages?.active !== false) {
        store.setCurrentSceneId(target, page);
      }
    } catch {
      if (alive.current) setError('课件页面暂时打不开，请再试一次。');
    }
  }

  function nextScene() {
    silence();
    const store = useStageStore.getState();
    const scenes = [...store.scenes].sort((a, b) => a.order - b.order);
    const index = scenes.findIndex((s) => s.id === sceneId);
    const target =
      section === 'games' && snapshot?.journey
        ? scenes.find((s) => s.miraActivity?.section === 'challenge')
        : scenes[index + 1];
    if (target) void openScene(target.id);
  }

  function drop(event: PointerEvent<HTMLButtonElement>) {
    const origin = dragOrigin.current;
    dragOrigin.current = null;
    setDrag(null);
    if (!origin || Math.hypot(event.clientX - origin.x, event.clientY - origin.y) < 8) return;
    const bounds = picture.current?.getBoundingClientRect();
    if (!bounds) return;
    const x = ((event.clientX - bounds.left) / bounds.width) * 100;
    const y = ((event.clientY - bounds.top) / bounds.height) * 100;
    const target = zones.find((z) => x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h);
    if (target) void act('answer', target.id);
  }

  const frozen = busy || Boolean(view?.feedback?.canNext);
  return (
    <section
      ref={surface}
      data-mira-student-page-ready={snapshot && view ? sceneId : undefined}
      className={styles.root}
      aria-label={section === 'games' ? '看图互动' : '自主练习'}
    >
      {!view || !snapshot ? (
        <div className={styles.loading} role="status">
          {error || '正在打开字宝宝花园…'}
          {error && (
            <button
              data-mira-control="primary"
              onClick={() => void load().catch(() => setError('请重新进入课堂'))}
            >
              重新连接
            </button>
          )}
        </div>
      ) : (
        <>
          <header className={styles.header}>
            {(view.done || view.phase === 'locked' || view.phase === 'break') && (
              <button
                data-mira-control="secondary"
                onClick={() => listen(view.audio)}
                data-mira-control-icon
                aria-label="听老师说下一步"
              >
                <Volume2  aria-hidden />
              </button>
            )}
            <div>
              <p>
                {section === 'games' ? '动手玩 · 认汉字' : '我会自己学'}
                {view.replaying ? ' · 再玩一次' : ''}
              </p>
              <h2>{titles[view.phase]}</h2>
            </div>
            {!view.done && view.total && (
              <div
                className={styles.progress}
                aria-label={`第 ${view.index + 1} 题，共 ${view.total} 题`}
              >
                {Array.from({ length: view.total || 0 }, (_, index) => (
                  <span
                    key={index}
                    data-done={index < view.index}
                    data-current={index === view.index}
                  />
                ))}
                <b>
                  {view.index + 1} / {view.total}
                </b>
              </div>
            )}
          </header>
          {view.phase === 'locked' || view.phase === 'break' ? (
            <div className={styles.done}>
              <h3>
                {view.phase === 'locked'
                  ? '先做几个小任务，再来挑战。'
                  : '已经认真试过啦，歇一歇再回来。'}
              </h3>
              <p>
                {view.phase === 'break'
                  ? '老师会记住卡住的地方，也会告诉家长该帮哪一步。'
                  : '会的字会自动缩短，没认熟的字一起练。'}
              </p>
              <button
                data-mira-control="primary"
                disabled={busy}
                onClick={() => {
                  if (view.phase === 'break') void act('resume');
                  else {
                    const store = useStageStore.getState();
                    const first = store.scenes.find((s) => s.miraActivity?.section === 'games');
                    if (first) void openScene(first.id);
                  }
                }}
              >
                {view.phase === 'break' ? '休息好了，再试一次' : '开始小任务'}
                <ArrowRight  aria-hidden />
              </button>
            </div>
          ) : view.done ? (
            <div className={styles.done}>
              <div className={styles.badge}>
                <Star size={44} aria-hidden />
              </div>
              <h3>
                {section === 'games'
                  ? `刚才独立完成的 ${snapshot.journey?.skippedCount ?? 0} 项，少练一点！`
                  : snapshot.journey?.status === 'retained'
                    ? '隔了几天，也记得！'
                    : '换了场景，你也会啦！'}
              </h3>
              {section === 'challenge' && (
                <>
                  <p>
                    前测自己答对{' '}
                    <strong>
                      {snapshot.evidence.independent} / {snapshot.evidence.total ?? 6}
                    </strong>{' '}
                    题
                  </p>
                  <p>
                    新情境，独立完成{' '}
                    <strong>
                      {snapshot.evidence.transferIndependent} / {snapshot.evidence.total ?? 6}
                    </strong>{' '}
                    题
                  </p>
                  <details className={styles.evidence}>
                    <summary data-mira-control="secondary">给家长的学习记录</summary>
                    <p>
                      选择题提示 {snapshot.evidence.hints} 题，大人帮助{' '}
                      {snapshot.evidence.adultHelp} 题。
                    </p>
                    <p>
                      {snapshot.evidence.practiceSkills.length
                        ? `课内已安排再练：${snapshot.evidence.practiceSkills.join('、')}。`
                        : '本次选择题均独立答对。'}
                    </p>
                    <p>
                      {snapshot.journey?.nextStep}
                      {snapshot.journey?.diagnoses.map((text) => (
                        <span key={text} className={styles.recordLine}>
                          {text}
                        </span>
                      ))}
                      <span className={styles.recordLine}>
                        这里记录图片支持下的情境理解，不等同于独立识字；未评价朗读和书写。
                      </span>
                    </p>
                  </details>
                </>
              )}
              {section === 'challenge' && snapshot.journey?.reviewDueAt && (
                <p>
                  下次短复习：
                  {new Date(snapshot.journey.reviewDueAt).toLocaleString('zh-CN', {
                    month: 'long',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                    timeZone: 'Asia/Shanghai',
                  })}
                </p>
              )}
              <div className={styles.actions}>
                {section === 'games' && (
                  <button
                    disabled={busy}
                    onClick={() => void act('replay')}
                    data-mira-control="secondary"
                  >
                    <RotateCcw  />
                    再玩一次
                  </button>
                )}
                {section === 'games' ? (
                  <button onClick={nextScene} data-mira-control="primary">
                    换个场景试试
                    <ArrowRight  />
                  </button>
                ) : snapshot.journey?.reviewDue ? (
                  <button
                    disabled={busy}
                    onClick={() => void act('review')}
                    data-mira-control="primary"
                  >
                    开始今天的短复习
                    <ArrowRight  />
                  </button>
                ) : (
                  <a
                    href="#"
                    data-mira-control="primary"
                    onClick={(event) => {
                      event.preventDefault();
                      if (window.parent !== window)
                        window.parent.postMessage({ type: 'mira.textbook.close' }, '*');
                      else window.history.back();
                    }}
                  >
                    <Backpack  aria-hidden />
                    今天先到这里
                  </a>
                )}
              </div>
            </div>
          ) : (
            <div className={styles.playArea}>
              <div
                ref={picture}
                className={styles.picture}
                hidden={Boolean(view.options)}
                data-success={view.feedback?.correct || undefined}
              >
                {/* Native authored lesson media is authorized by the classroom gateway. */}
                <img
                  src={snapshot.image}
                  alt="花园里，红衣女孩和蓝衣男孩面对面，黄衣男孩在旁边挥手。上方是天空，脚下是小路。"
                  draggable={false}
                />
                {!view.options &&
                  zones
                    .filter((z) => !view.speaker || !['sky', 'earth'].includes(z.id))
                    .map((zone) => (
                      <button
                        key={zone.id}
                        type="button"
                        className={styles.zone}
                        aria-label={`选择${zone.name}`}
                        data-demonstrate={view.demonstration?.includes(zone.id) || undefined}
                        disabled={frozen}
                        style={{
                          left: `${zone.x}%`,
                          top: `${zone.y}%`,
                          width: `${zone.w}%`,
                          height: `${zone.h}%`,
                        }}
                        onClick={() => void act('answer', zone.id)}
                      >
                        {view.speaker === zone.id && (
                          <span className={styles.speaker}>
                            <Mic size={18} aria-hidden />
                            我在说
                          </span>
                        )}
                      </button>
                    ))}
                {view.feedback?.correct && (
                  <div className={styles.found} aria-hidden>
                    <Check size={32} />
                    找到了
                  </div>
                )}
              </div>
              {view.options && view.visual && (
                <div className={styles.contextStage}>
                  <PicturePrompt scene={view.visual} label={view.prompt || '看图听题'} />
                  <span className={styles.contextName}>{view.context || '看图听一听'}</span>
                </div>
              )}
              <div className={styles.task}>
                {view.speaker && (
                  <p className={styles.context}>
                    {view.speaker === 'teal' ? '蓝衣男孩' : '红衣女孩'}在说话，和
                    {view.speaker === 'teal' ? '红衣女孩' : '蓝衣男孩'}聊天。
                  </p>
                )}
                {view.speaker && !view.options && (
                  <button
                    data-mira-control="secondary"
                    disabled={frozen}
                    onClick={() => void act('speaker', view.speaker === 'teal' ? 'coral' : 'teal')}
                  >
                    <Mic  />
                    换个人说话
                  </button>
                )}
                <h3>{view.options ? '听一听，点图片' : view.prompt}</h3>
                <button
                  data-mira-control="secondary"
                  disabled={busy}
                  onClick={() => (playing ? silence() : listen(view.audio))}
                  aria-label={playing ? '暂停声音' : '听一听题目'}
                >
                  <Volume2  aria-hidden />
                  {playing ? '暂停声音' : '听题'}
                </button>
                {view.options ? (
                  <div className={styles.options} role="group" aria-label="点一幅图回答">
                    {view.options.map((option) => (
                      <button
                        key={option.value}
                        aria-label={`${option.label}的图片`}
                        aria-pressed={(view.selectedChoice || chosen) === option.value}
                        data-demonstrate={view.demonstration?.includes(option.value) || undefined}
                        disabled={frozen}
                        onClick={() => {
                          setChosen(option.value);
                          void act('answer', option.value);
                        }}
                      >
                        <PictureChoice picture={option.picture} />
                        <span className={styles.optionCaption}>{option.label}</span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className={styles.wordTray}>
                    <button
                      className={styles.word}
                      aria-label={`拖动${view.word}字，也可以直接点图`}
                      disabled={frozen}
                      onPointerDown={(event) => {
                        dragOrigin.current = { x: event.clientX, y: event.clientY };
                        event.currentTarget.setPointerCapture(event.pointerId);
                      }}
                      onPointerMove={(event) => {
                        if (dragOrigin.current) setDrag({ x: event.clientX, y: event.clientY });
                      }}
                      onPointerUp={drop}
                      onPointerCancel={() => {
                        dragOrigin.current = null;
                        setDrag(null);
                      }}
                    >
                      {view.word}
                    </button>
                    <p>拖到图里，或直接点图</p>
                  </div>
                )}
                {view.options && (
                  <details className={styles.transcript}>
                    <summary>题目文字</summary>
                    <p>{view.prompt}</p>
                  </details>
                )}
                <div className={styles.help}>
                  <button
                    data-mira-control="secondary"
                    disabled={frozen || (view.hintLevel ?? 0) >= 3}
                    onClick={() => void act('hint')}
                  >
                    <Lightbulb  aria-hidden />
                    {(view.hintLevel ?? 0) === 0
                      ? '给我一点提示'
                      : view.hintLevel === 1
                        ? '举个例子'
                        : '带我做一次'}
                  </button>
                  <button data-mira-control="secondary" disabled={frozen || view.adultHelp} onClick={() => void act('adult')}>
                    <Hand  aria-hidden />
                    请大人帮了忙
                  </button>
                </div>
                {view.hint && (
                  <p className={styles.hint} role="status">
                    {view.hint}
                  </p>
                )}
                {view.adultHelp && <p className={styles.hint}>已记为一起完成，慢慢来。</p>}
                {view.feedback && (
                  <div
                    className={styles.feedback}
                    data-correct={view.feedback.correct}
                    role="status"
                  >
                    <strong>
                      {view.feedback.correct
                        ? '找到了！'
                        : view.feedback.canNext
                          ? '再听一遍讲解，我们继续试。'
                          : '再看看，换个地方试一试。'}
                    </strong>
                    <p>{view.feedback.explanation}</p>
                    {!!view.feedback.audio?.length && (
                      <button data-mira-control="secondary" onClick={() => listen(view.feedback?.audio)}>
                        <Volume2  />
                        听讲解
                      </button>
                    )}
                  </div>
                )}
                {view.feedback?.canNext ? (
                  <button
                    ref={nextAction}
                    data-mira-control="primary"
                    disabled={busy}
                    onClick={() => void act('next')}
                  >
                    下一步
                    <ArrowRight  aria-hidden />
                  </button>
                ) : null}
              </div>
            </div>
          )}
          {drag && (
            <div className={styles.dragWord} style={{ left: drag.x, top: drag.y }} aria-hidden>
              {view.word}
            </div>
          )}
          <footer className={styles.footer}>
            <p role="status">{busy ? '正在保存…' : '学到哪里，课堂都会记住'}</p>
            {soundError && (
              <button
                data-mira-control="secondary"
                onClick={() => listen(view.feedback?.audio ?? view.audio)}
                aria-label="重新播放老师声音"
              >
                <Volume2  aria-hidden />
                点这里听老师说
              </button>
            )}
            {error && (
              <p role="alert">
                {error}
                <button
                  data-mira-control="secondary"
                  onClick={() =>
                    void load()
                      .then(() => setError(''))
                      .catch(() => setError('连接还未恢复，请稍后重试'))
                  }
                >
                  重新连接
                </button>
              </p>
            )}
          </footer>
        </>
      )}
    </section>
  );
}
