"use client";

import Image from "next/image";
import Link from "next/link";
import { Backpack, Play, Volume2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { TextbookCatalog, TextbookSubject } from "@/lib/contracts/textbooks";
import { textbookCoursePath } from "./textbook-navigation";
import voice from "./navigation-audio.json";
import lessonPictures from "./lesson-pictures.json";

export type LearningCue = keyof typeof voice.cues;
const publishedPictures: Record<string, { src: string; alt: string; width: number; height: number }> = lessonPictures;

export function SubjectPicture({ subject }: { subject: TextbookSubject }) {
  const iconSrc = `/images/studio/icon-${subject}.webp`;
  return <span className="learning-subject-picture" aria-hidden="true"><Image
    src={iconSrc} alt="" width={256} height={256}
    sizes="(max-width: 760px) 40vw, 180px" className="studio-subject-icon-img" /></span>;
}

/** One original Qwen narration at a time; no browser/system speech fallback. */
export function useLearningVoice() {
  const player = useRef<HTMLAudioElement | null>(null);
  const [failed, setFailed] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const stop = useCallback(() => {
    player.current?.pause();
    player.current?.removeAttribute("src");
    player.current = null;
    setSpeaking(false);
  }, []);
  useEffect(() => {
    const hide = () => { if (document.hidden) stop(); };
    window.addEventListener("mira:learner-narration", stop);
    document.addEventListener("visibilitychange", hide);
    return () => {
      stop();
      window.removeEventListener("mira:learner-narration", stop);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [stop]);
  const say = useCallback((cue: LearningCue) => {
    window.dispatchEvent(new Event("mira:learner-narration"));
    setFailed(false);
    const audio = new Audio(voice.cues[cue].src);
    player.current = audio;
    const error = () => { if (player.current === audio) { setFailed(true); setSpeaking(false); } };
    audio.onerror = error;
    audio.onplaying = () => { if (player.current === audio) setSpeaking(true); };
    audio.onended = () => { if (player.current === audio) setSpeaking(false); };
    audio.onpause = () => { if (player.current === audio) setSpeaking(false); };
    void audio.play().catch(error);
  }, []);
  return { say, stop, failed, speaking };
}

export function LearningListenButton({ cue, label = "听老师说" }: { cue: LearningCue; label?: string }) {
  const { say, failed, speaking } = useLearningVoice();
  return <Button type="button" variant="secondary" size="compact" className={`learning-listen${speaking ? " is-speaking" : ""}`} onClick={() => say(cue)} aria-label={label}>
    <Volume2 aria-hidden="true" /><span>{failed ? "再听一次" : label}</span>
  </Button>;
}

/**
 * Floating golden Teacher Voice Medallion (Plate 8 & Plate 12):
 * displays the warm illustrated teacher portrait inside a sun-yellow orb with
 * concentric SVG soundwave arcs that animate only while actively speaking.
 */
export function LearningTeacherOrb({
  cue,
  label = "听老师说",
  portrait = "/images/studio/teacher-orb.webp",
  className = "",
}: {
  cue: LearningCue;
  label?: string;
  portrait?: string;
  className?: string;
}) {
  const { say, failed, speaking } = useLearningVoice();
  return (
    <button
      type="button"
      className={`teacher-voice-orb ${speaking ? "is-speaking" : ""} ${className}`}
      onClick={() => say(cue)}
      aria-label={label}
      data-speaking={speaking ? "true" : "false"}
    >
      <span className="teacher-voice-orb-ring" aria-hidden="true">
        <svg className="teacher-voice-waves" viewBox="0 0 132 108" fill="none" aria-hidden="true">
          <path className="voice-arc voice-arc--inner" d="M22 33a34 34 0 0 0 0 42" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
          <path className="voice-arc voice-arc--outer" d="M12 23a48 48 0 0 0 0 62" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          <path className="voice-arc voice-arc--inner" d="M110 33a34 34 0 0 1 0 42" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
          <path className="voice-arc voice-arc--outer" d="M120 23a48 48 0 0 1 0 62" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
        <span className="teacher-voice-avatar">
          <Image src={portrait} alt="" width={84} height={84} aria-hidden="true" />
        </span>
      </span>
      <span className="teacher-voice-label">{failed ? "再听一次" : label}</span>
    </button>
  );
}

export function LessonPicture({ title, subject = "chinese", contentKey }: { title: string; subject?: TextbookSubject; contentKey?: string }) {
  const [failedCover, setFailedCover] = useState<string>();
  const picture = contentKey ? publishedPictures[contentKey] : undefined;
  const cover = picture ?? (contentKey && /^[a-f0-9]{64}$/.test(contentKey)
    ? { src: `/textbooks/course-covers-v2/${contentKey}.webp`, alt: `《${title}》封面`, width: 960, height: 540 }
    : undefined);
  if (cover && failedCover !== cover.src) return <Image className="learning-lesson-picture" src={cover.src} alt={cover.alt}
    width={cover.width} height={cover.height} sizes="(max-width: 760px) 92vw, 620px"
    onError={() => setFailedCover(cover.src)} />;
  return title.includes("天地人") ? <Image className="learning-lesson-picture" src="/textbooks/navigation-v1/tiandiren-140b4fec01160057.webp"
    width={1600} height={800} alt="天空下，三个孩子在花园的小路上说话、挥手" sizes="(max-width: 760px) 92vw, 620px" />
    : <SubjectPicture subject={subject} />;
}

export function getLearningHomeState(catalog: TextbookCatalog) {
  const journey = catalog.learningJourneys?.find(item => item.reviewDue)
    ?? catalog.learningJourneys?.find(item => item.parentNeeded || ["learning", "checking", "reviewing"].includes(item.status));
  const start = catalog.startHere;
  const last = catalog.learningJourneys?.[0];
  const cue: LearningCue = journey ? journey.reviewDue ? "review" : "continue" : start ? "start" : last ? "welcome" : catalog.books.some(book => book.accessMode === "published") ? "choose" : catalog.books.some(book => book.selected) ? "unavailable" : "selection";
  return { journey, start, last, cue };
}

export function LearningNextPicture({ catalog }: { catalog: TextbookCatalog }) {
  const { journey, start, last, cue } = getLearningHomeState(catalog);
  const title = journey?.title ?? start?.title ?? last?.title;
  const contentKey = journey?.contentKey ?? start?.contentKey;
  const heading = cue === "review" ? "再来试一试" : cue === "continue" ? "接着玩" : cue === "start" ? "开始小任务" : cue === "welcome" ? "上次的学习已保存" : cue === "choose" ? "看看教材目录" : cue === "unavailable" ? "课件正在准备" : "等家长放入课本";
  return <section className="learning-next-picture desk-tray-card" aria-label={heading}>
    {contentKey && title ? <Link prefetch={false} href={textbookCoursePath(contentKey, journey ? undefined : start?.entry)} className="learning-picture-launch desk-continue-card" aria-label={`${heading}，${title}`}>
      <span className="desk-continue-thumb"><LessonPicture title={title} subject={start?.subject} contentKey={contentKey} /></span>
      <span className="learning-picture-caption"><strong>{heading}</strong><span>《{title}》</span></span>
      <span className="learning-picture-play"><Play size={26} fill="currentColor" aria-hidden="true" /></span>
    </Link> : <div className="learning-picture-rest"><span className="desk-rest-badge" aria-hidden="true"><Backpack size={28} /></span><div><strong>{heading}</strong>
      {last && <span>《{last.title}》</span>}
      {last?.reviewDueAt && <small>下次复习 {new Date(last.reviewDueAt).toLocaleDateString("zh-CN", { month: "long", day: "numeric", timeZone: "Asia/Shanghai" })}</small>}</div></div>}
  </section>;
}
