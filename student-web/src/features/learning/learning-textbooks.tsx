"use client";

import { ArrowLeft, ArrowRight, Backpack, BookOpen, Check, ChevronLeft, ChevronRight, Compass, LayoutGrid, List, Play, RefreshCw, Sparkles, Star, UsersRound } from "lucide-react";
import { motion } from "motion/react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { runDirectoryPageTurn, runGridStagger } from "@/lib/motion/gsap-studio";

import { SchoolbagShell } from "@/components/student/schoolbag-shell";
import { useSchoolbagMotion, useSchoolbagBook } from "@/components/schoolbag/schoolbag-motion";
import { Button } from "@/components/ui/button";
import { Disclosure } from "@/components/ui/disclosure";
import { SelectField } from "@/components/ui/select";
import { LearningClientError } from "@/features/learning/learning-client";
import { LearningCourseStartButton } from "@/features/learning/learning-course-start-button";
import { LearningTextbookIntroduction } from "@/features/learning/learning-textbook-introduction";
import { TextbookPicture } from "@/features/learning/textbook-picture";
import { textbookContentsPath, textbookCoursePath, textbookIntroductionPath, type TextbookLocation } from "@/features/learning/textbook-navigation";
import { loadTextbookContents } from "@/features/learning/textbook-contents-client";
import { useTextbookCatalog } from "@/features/learning/use-textbook-catalog";
import type { TextbookContents } from "@/lib/contracts/textbooks";
import type { Student } from "@/lib/contracts/student-session";
import { LearningListenButton, LessonPicture } from "./learning-picture-navigation";

type State<T> = { key: string; data?: T; error?: string };
const bookKey = (book: { editionId: string; revisionId: string }) => `${book.editionId}:${book.revisionId}`;
const subjectNames = { chinese: "语文", math: "数学", english: "英语", science: "科学" };
type TextbookUnit = TextbookContents["units"][number];
const PICTURE_PAGE_SIZE = 6;
const isPictureLesson = (lesson: TextbookUnit["lessons"][number]) => lesson.status === "ready" && lesson.course?.delivery === "fixed_textbook";

export function LearningTextbooks({ student, location }: { student: Student; location?: TextbookLocation }) {
  const router = useRouter();
  const { returnHome, busy } = useSchoolbagMotion();
  function goHome(event: React.MouseEvent<HTMLAnchorElement>) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault(); if (!busy) returnHome();
  }
  const { key: catalogKey, revalidationRevision, data, error, refresh } = useTextbookCatalog(student);
  const [contents, setContents] = useState<State<TextbookContents>>({ key: "" });
  const [contentsRevision, refreshContents] = useState(0);
  const [chosenUnit, setChosenUnit] = useState<{ book: string; unit: string }>();
  const [view, setView] = useState<"pictures" | "directory">("pictures");
  const [choosingUnit, setChoosingUnit] = useState(false);
  const books = data?.books.filter(item => (item.selected || item.accessMode === "published") && (!location?.subject || item.subject === location.subject)) ?? [];
  const requestedKey = location?.editionId && location?.revisionId ? `${location.editionId}:${location.revisionId}` : "";
  const book = requestedKey ? books.find(item => bookKey(item) === requestedKey) : books.length === 1 ? books[0] : undefined;
  // Keep exact edition/revision URLs; browsing an available directory does not
  // replace the parent's confirmed school book.
  const edition = location?.editionId ?? book?.editionId;
  const revision = location?.revisionId ?? book?.revisionId;
  const contentsKey = `${catalogKey}:${edition}:${revision}`;
  const detail = contents.key === contentsKey ? contents.data : undefined;
  const detailError = contents.key === contentsKey ? contents.error : undefined;
  const pictureFirst = ["primary_1", "primary_2"].includes(student.gradeCode ?? "");
  useSchoolbagBook(detail?.book.subject ?? location?.subject);
  const activeUnit = detail?.units.find(unit => unit.unitId === (chosenUnit?.book === `${edition}:${revision}` ? chosenUnit.unit : location?.unitId))
    ?? detail?.units.find(unit => unit.lessons.some(lesson => lesson.nodeId === detail.currentNodeId))
    ?? (pictureFirst ? detail?.units.find(unit => unit.guideCourse || unit.lessons.some(isPictureLesson)) : undefined)
    ?? detail?.units[0];
  const showPictures = pictureFirst && view === "pictures";
  function chooseUnit(unit: string) {
    setChosenUnit({ book: `${edition}:${revision}`, unit });
    setChoosingUnit(false);
  }
  function refreshAll() {
    refresh();
    refreshContents(value => value + 1);
  }

  useEffect(() => {
    if (!edition || !revision) return;
    const controller = new AbortController();
    void loadTextbookContents({ id: student.id, gradeCode: student.gradeCode }, { editionId: edition, revisionId: revision }, controller.signal).then(result => {
      if ((!result.selected && result.accessMode !== "published") || result.book.editionId !== edition || result.book.revisionId !== revision || result.book.gradeCode !== student.gradeCode) throw new Error("教材资料已更新，请刷新目录");
      if (!controller.signal.aborted) setContents({ key: contentsKey, data: result });
    }).catch((caught: unknown) => {
      if (controller.signal.aborted) return;
      if (caught instanceof LearningClientError && caught.status === 401) { router.replace("/unlock"); return; }
      setContents({ key: contentsKey, error: caught instanceof Error ? caught.message : "目录暂时没有加载成功" });
    });
    return () => controller.abort();
  }, [contentsKey, contentsRevision, edition, revision, revalidationRevision, router, student.gradeCode, student.id]);

  const introUnit = detail?.units.find(unit => unit.introduction?.introductionId === location?.introductionId);
  const introduction = location?.introductionId ? (detail?.introduction?.introductionId === location.introductionId ? detail.introduction : introUnit?.introduction) : null;
  if (detail && introduction) return <LearningTextbookIntroduction key={`${contentsKey}:${introduction.contentSha256}`} student={student} contents={detail} introduction={introduction} unitId={introUnit?.unitId} />;

  const activeSubject = detail?.book.subject ?? book?.subject ?? location?.subject ?? "chinese";
  return <SchoolbagShell student={student} className={`textbook-page storybook-directory textbook-browser textbook-subject--${activeSubject}`}
    navigation={<Link href="/learning" onClick={goHome}><Backpack size={32} aria-hidden="true" /><span>回到书包</span></Link>}>
    {!detail && <header className="textbook-empty-heading"><h1>{book ? `我的${subjectNames[book.subject]}课本` : location?.subject ? `${subjectNames[location.subject]}教材目录` : "我的课本"}</h1><Button variant="quiet" size="compact" onClick={refreshAll}><RefreshCw aria-hidden="true" />刷新教材</Button></header>}
    {error && !detail ? <div className="textbook-state" role="alert"><p>{error}</p><Button onClick={refreshAll}>再试一次</Button></div>
      : !data && !detail ? <TextbookLoading label="正在打开教材目录" />
      : !books.length && !edition ? <div className="textbook-state textbook-state--studio">
        <div className="studio-state-banner"><Image src="/images/studio/directory-book-hero.webp" alt="" width={640} height={360} /></div>
        <BookOpen size={32} aria-hidden="true" />
        <h2>请家长帮你放入课本</h2>
        <p>在家长 App 的“学校教材”中确认用书，再回到书包刷新。</p>
        <Button asChild><Link href="/learning">回到书包</Link></Button>
      </div>
      : !edition ? <section className="textbook-state textbook-state--studio" aria-label="可浏览的教材目录">
        <div className="studio-state-banner"><Image src="/images/studio/directory-book-hero.webp" alt="" width={640} height={360} /></div>
        <UsersRound size={48} role="img" aria-label="请家长一起看课本" />
        <LearningListenButton cue="selection" label="听老师说，请家长帮忙" />
        <p>请家长帮你认一认教材版本。这里可以浏览目录；学校用书仍由家长在 App 中确认。</p>
        <ul className="textbook-edition-list">{books.map(item => <li key={bookKey(item)}>
          <div><h2>{item.title}</h2><p>{item.publisher} · {item.editionLabel} · {item.volume === "upper" ? "上册" : item.volume === "lower" ? "下册" : "全册"}{item.selected ? " · 学校课本" : ""}</p></div>
          <Button asChild><Link prefetch={false} href={textbookContentsPath(item)} aria-label={`浏览${item.title}，${item.publisher}，${item.editionLabel}目录`}>浏览目录<ArrowRight aria-hidden="true" /></Link></Button>
        </li>)}</ul>
      </section>
      : <>
        {detailError && !detail ? <div className="textbook-state" role="alert"><p>{detailError}</p><Button onClick={refreshAll}>重试目录</Button><Button asChild variant="quiet"><Link href="/learning">回到书包</Link></Button></div>
          : !detail ? <TextbookLoading label="正在读取单元" />
          : location?.introductionId ? <div className="textbook-state" role="alert"><h2>这份导学还没有准备好</h2><Button asChild><Link href="/learning/textbooks">回到教材目录</Link></Button></div>
          : <>
            <section className="textbook-welcome textbook-studio-masthead" aria-label="走进这门学科">
              <div className="textbook-welcome-bar">
                <span className="textbook-welcome-cover" aria-hidden="true">
                  <Image src={`/images/studio/book-${detail.book.subject}.png`} alt="" width={46} height={56} />
                </span>
                <div className="textbook-masthead-title">
                  <div className="textbook-masthead-headline">
                    <h1>{detail.book.title.split(/\s+/).map((part, index) => <span key={`${index}-${part}`}>{index > 0 ? " " : ""}{part}</span>)}</h1>
                    <p className="textbook-bookline">{detail.selected ? "我的学校课本" : "教材目录"}</p>
                  </div>
                  <p className="textbook-masthead-meta">
                    {[detail.book.publisher, detail.book.editionLabel, detail.book.unitCount > 0 ? `${detail.book.unitCount} 个单元` : null].filter(Boolean).join(" · ")}
                  </p>
                </div>
              </div>
              <div className="textbook-masthead-controls">
                {detail.explorationCourse ? <Link prefetch={false} className="textbook-discover-link" href={`/learning/textbooks/courses/${detail.explorationCourse.contentKey}`}><Compass size={16} aria-hidden="true" />先认识{subjectNames[detail.book.subject]}<ArrowRight size={15} aria-hidden="true" /></Link>
                  : detail.introduction ? <Link className="textbook-discover-link" href={textbookIntroductionPath(detail.book, detail.introduction.introductionId)}><Compass size={16} aria-hidden="true" />先认识{subjectNames[detail.book.subject]}<ArrowRight size={15} aria-hidden="true" /></Link> : null}
                {books.filter(item => item.subject === detail.book.subject).length > 1 && <Disclosure className="textbook-edition-switcher" title="查看其他教材版本与册次">
                  <SelectField label="选择教材目录（请家长帮忙）" value={bookKey(detail.book)}
                    onValueChange={value => { const next = books.find(item => bookKey(item) === value); if (next) router.push(`/learning/textbooks?${new URLSearchParams({ editionId: next.editionId, revisionId: next.revisionId })}`); }}
                    options={books.filter(item => item.subject === detail.book.subject).map(item => ({ value: bookKey(item),
                      label: `${item.selected ? "学校课本 · " : ""}${item.publisher} · ${item.editionLabel} · ${item.volume === "upper" ? "上册" : item.volume === "lower" ? "下册" : "全册"}${item.schoolSystem === "five_four" ? " · 五四制" : ""}` }))} />
                </Disclosure>}
                {pictureFirst && <div className="textbook-view-switch" role="group" aria-label="课程显示方式">
                  <button type="button" aria-pressed={view === "pictures"} onClick={() => { setView("pictures"); setChoosingUnit(false); }}>
                    {view === "pictures" && <motion.span className="textbook-view-thumb" layoutId="textbook-view-thumb" transition={{ type: "spring", stiffness: 360, damping: 28 }} aria-hidden="true" />}
                    <span className="textbook-view-label"><LayoutGrid size={16} aria-hidden="true" />图片学习</span>
                  </button>
                  <button type="button" aria-pressed={view === "directory"} onClick={() => { setView("directory"); setChoosingUnit(false); }}>
                    {view === "directory" && <motion.span className="textbook-view-thumb" layoutId="textbook-view-thumb" transition={{ type: "spring", stiffness: 360, damping: 28 }} aria-hidden="true" />}
                    <span className="textbook-view-label"><List size={16} aria-hidden="true" />完整目录</span>
                  </button>
                </div>}
              </div>
            </section>
            {showPictures && activeUnit ? choosingUnit
              ? <PictureUnitPicker key={`${contentsKey}:${activeUnit.unitId}`} units={detail.units} activeUnit={activeUnit} onChoose={chooseUnit} onCancel={() => setChoosingUnit(false)} />
              : <PictureLessons key={`${contentsKey}:${activeUnit.unitId}`} detail={detail} unit={activeUnit} onChooseUnits={() => setChoosingUnit(true)} />
              : <>
            <section className="textbook-full-directory" aria-label="完整目录">
            {detail.book.coverage.status === "partial" ? <p className="textbook-notice">目前展示 {detail.book.unitCount} 个单元，其余目录正在补齐。</p> : null}
            {detail.book.coverage.status === "index_only" ? <p className="textbook-notice">教材版本已确认，目录待补齐。</p> : null}
            {activeUnit ? <div className="textbook-layout directory-book-spread" data-subject={detail.book.subject}>
              <aside className="textbook-unit-sidebar">
                <div className="directory-toc-header">
                  <span className="directory-toc-emblem" aria-hidden="true"><BookOpen size={18} /></span>
                  <div>
                    <h3>目录</h3>
                    <p>{detail.book.unitCount} 个板块 · {detail.book.lessonCount} 个课次</p>
                  </div>
                </div>
                <div className="textbook-mobile-choice"><span>选择单元</span><SelectField label="选择单元" value={activeUnit.unitId} onValueChange={chooseUnit} options={detail.units.map(unit => ({ value: unit.unitId, label: unit.title }))} /></div>
                <nav className="textbook-unit-nav" aria-label="教材单元">{detail.units.map((unit, unitIndex) => <button key={unit.unitId} type="button" aria-current={activeUnit.unitId === unit.unitId ? "true" : undefined} onClick={() => chooseUnit(unit.unitId)}>
                  <em className="directory-unit-index" aria-hidden="true">{String(unitIndex + 1).padStart(2, "0")}</em>
                  <span className="directory-unit-title">{unit.title}</span>
                  <small>{unit.lessons.length}</small>
                </button>)}</nav>
              </aside>
              <span className="directory-book-spine" aria-hidden="true" />
              <DirectoryUnitPage key={activeUnit.unitId} detail={detail} activeUnit={activeUnit} />
            </div> : null}
            </section>
            <Disclosure className="textbook-book-info" title="教材信息与学习说明">
              <p>{detail.book.publisher} · {detail.selected ? <span className="textbook-confirmed"><Check size={16} aria-hidden="true" />家长已确认</span> : "教材同步"}</p>
              <p>{detail.book.editionLabel}</p><p>{detail.book.coverage.note}</p><p>目录按教材编排，课件完成后开放。导学是原创的课前探索，学习进度单独记录。</p>
              <div className="textbook-info-actions"><a className="focus-ring textbook-source" href={detail.book.sourceUrl} target="_blank" rel="noopener noreferrer">查看官方教材信息<span className="sr-only">（在新窗口打开）</span></a><Button variant="quiet" size="compact" onClick={refreshAll}><RefreshCw aria-hidden="true" />刷新教材</Button></div>
            </Disclosure>
            </>}
          </>}
      </>}
  </SchoolbagShell>;
}

function DirectoryUnitPage({ detail, activeUnit }: { detail: TextbookContents; activeUnit: TextbookUnit }) {
  const pageRef = useRef<HTMLElement>(null);
  useEffect(() => runDirectoryPageTurn(pageRef.current), [activeUnit.unitId]);
  const readyCount = activeUnit.lessons.filter(lesson => lesson.status === "ready").length;
  return <section ref={pageRef} className="textbook-unit-content" aria-label={activeUnit.title}>
    <header className="textbook-unit-heading">
      <div className="directory-unit-heading-row">
        <h3>{activeUnit.title}</h3>
        <span className="picture-lesson-trail" aria-hidden="true" />
        <span className="directory-unit-count">{readyCount > 0 ? `可学 ${readyCount} / ${activeUnit.lessons.length} 课` : `共 ${activeUnit.lessons.length} 课`}</span>
      </div>
    </header>
    {activeUnit.guideCourse ? <div className="textbook-unit-introduction">
      <div className="textbook-unit-art"><LessonPicture title={activeUnit.guideCourse.title} subject={detail.book.subject} contentKey={activeUnit.guideCourse.contentKey} /></div>
      <div className="textbook-unit-invitation">
        <p className="directory-guide-pill"><Sparkles size={14} aria-hidden="true" />单元导学 · 互动探索</p>
        <h4>{activeUnit.guideCourse.title}</h4>
        <Button asChild><Link prefetch={false} href={`/learning/textbooks/courses/${activeUnit.guideCourse.contentKey}`}>开始探索<ArrowRight size={20} aria-hidden="true" /></Link></Button>
      </div>
    </div> : activeUnit.introduction ? <div className="textbook-unit-introduction">
      {activeUnit.introduction.presentation && <div className="textbook-unit-art"><TextbookPicture art={activeUnit.introduction.presentation.scenes[0].art} thumbnail /></div>}
      <div className="textbook-unit-invitation">
        <p className="directory-guide-pill"><Sparkles size={14} aria-hidden="true" />单元导学 · 约 {activeUnit.introduction.estimatedMinutes} 分钟</p>
        <h4>{activeUnit.introduction.title}</h4>
        <Button asChild><Link href={textbookIntroductionPath(detail.book, activeUnit.introduction.introductionId)}>开始探索<ArrowRight size={20} aria-hidden="true" /></Link></Button>
      </div>
    </div> : null}
    <h4 className="textbook-lessons-heading">课本里的课程</h4>
    <ol className="textbook-lessons">{activeUnit.lessons.map((lesson, lessonIndex) => {
      const isCurrent = detail.currentNodeId === lesson.nodeId;
      const isReady = lesson.status === "ready" && lesson.course && (detail.selected || detail.accessMode === "published");
      return <li key={lesson.nodeId} className={`textbook-lesson${isCurrent ? " is-current" : ""}${isReady ? " is-ready" : " is-muted"}`} aria-current={isCurrent ? "step" : undefined}>
        <span className="textbook-lesson-badge" aria-hidden="true">
          {isCurrent ? <Star size={16} fill="currentColor" /> : String(lessonIndex + 1).padStart(2, "0")}
        </span>
        <div className="textbook-lesson-body">
          {lesson.sectionTitle ? <p className="textbook-lesson-section">{lesson.sectionTitle}</p> : null}
          <h4>{lesson.title}</h4>
          <p className="textbook-lesson-meta">
            <span>{lesson.printedPage ? `课本第 ${lesson.printedPage} 页` : "对应课本课程"}</span>
            {isCurrent ? <span className="textbook-lesson-current-tag">学校当前进度</span> : null}
          </p>
        </div>
        <div className="textbook-lesson-action">
          {isReady && lesson.course ? lesson.course.delivery === "fixed_textbook"
            ? <Button asChild><Link prefetch={false} href={textbookCoursePath(lesson.course.contentKey, lesson.course.entry)}>开始上课<ArrowRight size={20} aria-hidden="true" /></Link></Button>
            : <LearningCourseStartButton courseId={lesson.course.courseId} version={lesson.course.courseVersion} />
            : <span className="textbook-lesson-status">{lesson.status === "locked" ? lesson.message || "请先完成前面的课程" : "课件待生成"}</span>}
        </div>
      </li>;
    })}</ol>
  </section>;
}

function PictureUnitPicker({ units, activeUnit, onChoose, onCancel }: { units: TextbookUnit[]; activeUnit: TextbookUnit; onChoose(unit: string): void; onCancel(): void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, []);
  const pageSize = 9;
  const [page, setPage] = useState(() => Math.floor(Math.max(0, units.findIndex(unit => unit.unitId === activeUnit.unitId)) / pageSize));
  const pages = Math.ceil(units.length / pageSize);
  useEffect(() => runGridStagger(gridRef.current, ".picture-unit-choice"), [page]);
  return <section className="picture-unit-picker" aria-label="图片单元">
    <header><div><h2 ref={heading} tabIndex={-1}>想去哪个单元？</h2><p>点一张图片，看看里面的课程。</p></div><Button variant="secondary" size="compact" type="button" onClick={onCancel}><ArrowLeft aria-hidden="true" />回到课程</Button></header>
    <div ref={gridRef} className="picture-unit-grid">
      {units.slice(page * pageSize, (page + 1) * pageSize).map(unit => <button key={unit.unitId} type="button" className="picture-unit-choice" aria-label={unit.title} aria-pressed={unit.unitId === activeUnit.unitId} onClick={() => onChoose(unit.unitId)}>
        <span className="picture-unit-art">{unit.introduction?.presentation ? <TextbookPicture art={unit.introduction.presentation.scenes[0].art} thumbnail /> : <BookOpen size={48} aria-hidden="true" />}
          {unit.unitId === activeUnit.unitId && <span className="picture-unit-selected"><Check size={20} aria-hidden="true" /><span>正在这里</span></span>}
        </span>
        <span className="picture-unit-label"><strong>{unit.title}</strong><ArrowRight size={20} aria-hidden="true" /></span>
      </button>)}
    </div>
    {pages > 1 && <DirectoryPagination page={page} pages={pages} count={units.length} label="单元翻页" onChange={setPage} />}
  </section>;
}

function PictureLessons({ detail, unit, onChooseUnits }: { detail: TextbookContents; unit: TextbookUnit; onChooseUnits(): void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, []);
  const lessons = unit.lessons.filter(isPictureLesson);
  const guide = unit.introduction?.presentation ? unit.introduction : undefined;
  const guideCount = unit.guideCourse || guide ? 1 : 0;
  const [chosenPage, setPage] = useState(() => Math.floor(Math.max(0, lessons.findIndex(lesson => lesson.nodeId === detail.currentNodeId) + guideCount) / PICTURE_PAGE_SIZE));
  const count = lessons.length + guideCount;
  const pages = Math.max(1, Math.ceil(count / PICTURE_PAGE_SIZE));
  const page = Math.min(chosenPage, pages - 1);
  const first = page * PICTURE_PAGE_SIZE;
  const last = first + PICTURE_PAGE_SIZE;
  const hasHero = (Boolean(unit.guideCourse) || Boolean(guide?.presentation)) && page === 0;
  useEffect(() => runGridStagger(gridRef.current, ".learning-picture-launch"), [unit.unitId, page]);
  return <section className="picture-lesson-directory" aria-label="图片选课">
    <header>
      <div className="picture-lesson-title-block">
        <h2 ref={heading} tabIndex={-1}>{unit.title}</h2>
        <span className="picture-lesson-trail" aria-hidden="true" />
        <p>点图片，开始玩</p>
      </div>
      <div className="picture-lesson-tools"><Button variant="secondary" size="compact" type="button" onClick={onChooseUnits}><LayoutGrid aria-hidden="true" />换个单元</Button><LearningListenButton cue={count ? "choose" : "unavailable"} /></div>
    </header>
    <div ref={gridRef} className="picture-lesson-choices" data-size={count <= 2 ? "small" : "large"} data-has-hero={hasHero ? "true" : "false"}>
      {unit.guideCourse && page === 0 ? <Link className="learning-picture-launch learning-picture-hero" prefetch={false} href={`/learning/textbooks/courses/${unit.guideCourse.contentKey}`} aria-label={unit.guideCourse.title}>
        <span className="picture-course-art"><LessonPicture title={unit.guideCourse.title} subject={detail.book.subject} contentKey={unit.guideCourse.contentKey} /><span className="learning-picture-play learning-picture-play-hero" aria-hidden="true"><svg className="hero-play-ring" viewBox="0 0 92 92"><circle cx="46" cy="46" r="41" fill="none" stroke="rgba(255,255,255,0.85)" strokeWidth="6" /><circle cx="46" cy="46" r="41" fill="none" stroke="#DF9E28" strokeWidth="6" strokeDasharray="190 260" strokeLinecap="round" transform="rotate(-90 46 46)" /></svg><Play size={30} fill="currentColor" aria-hidden="true" /></span></span>
        <span className="learning-picture-caption"><span>单元探索</span><strong>{unit.guideCourse.title}</strong></span>
      </Link> : guide?.presentation && page === 0 && <Link className="learning-picture-launch learning-picture-hero" href={textbookIntroductionPath(detail.book, guide.introductionId)} aria-label={guide.title}>
        <span className="picture-course-art"><TextbookPicture art={guide.presentation.scenes[0].art} thumbnail /><span className="learning-picture-play learning-picture-play-hero" aria-hidden="true"><svg className="hero-play-ring" viewBox="0 0 92 92"><circle cx="46" cy="46" r="41" fill="none" stroke="rgba(255,255,255,0.85)" strokeWidth="6" /><circle cx="46" cy="46" r="41" fill="none" stroke="#DF9E28" strokeWidth="6" strokeDasharray="190 260" strokeLinecap="round" transform="rotate(-90 46 46)" /></svg><Play size={30} fill="currentColor" aria-hidden="true" /></span></span>
        <span className="learning-picture-caption"><span>单元探索 · 约 {guide.estimatedMinutes} 分钟</span><strong>{guide.title}</strong></span>
      </Link>}
      {lessons.slice(Math.max(0, first - guideCount), last - guideCount).map(lesson => {
        const isCurrent = detail.currentNodeId === lesson.nodeId;
        return <Link className="learning-picture-launch" data-current={isCurrent ? "true" : undefined} prefetch={false} key={lesson.nodeId}
          href={textbookCoursePath(lesson.course!.contentKey, lesson.course!.entry)} aria-label={`开始上课，${lesson.title}`}>
          <span className="picture-course-art">
            <LessonPicture title={lesson.title} subject={detail.book.subject} contentKey={lesson.course!.contentKey} />
            {isCurrent ? <span className="learning-current-pill" aria-hidden="true">正在学 <Play size={12} fill="currentColor" /></span>
              : <span className="learning-picture-play" aria-hidden="true"><Play size={22} fill="currentColor" /></span>}
          </span>
          <span className="learning-picture-caption"><span>{isCurrent ? "学校当前进度" : "互动课堂"}</span><strong>{lesson.title}</strong></span>
        </Link>;
      })}
    </div>
    {pages > 1 && <DirectoryPagination page={page} pages={pages} count={count} label="图片课程翻页" onChange={setPage} />}
    {!lessons.length && <p className="textbook-notice">{unit.guideCourse
      ? "本单元导学已开放，后续课时正在准备。"
      : `本单元课件正在准备${guideCount ? "，可以先探索图片导学。" : "，可以切换单元看看。"}`}</p>}
  </section>;
}

function DirectoryPagination({ page, pages, count, label, onChange }: { page: number; pages: number; count: number; label: string; onChange(page: number): void }) {
  return <nav className="picture-lesson-pagination" aria-label={label}>
    <Button variant="secondary" size="icon" type="button" aria-label="上一组" disabled={page === 0} onClick={() => onChange(page - 1)}><ChevronLeft aria-hidden="true" /></Button>
    <span role="status" aria-live="polite">{page + 1} / {pages}<span>共 {count} 项</span></span>
    <Button variant="secondary" size="icon" type="button" aria-label="下一组" disabled={page === pages - 1} onClick={() => onChange(page + 1)}><ChevronRight aria-hidden="true" /></Button>
  </nav>;
}

function TextbookLoading({ label }: { label: string }) {
  return <div className="textbook-loading textbook-loading--studio" role="status">
    <div className="studio-state-banner"><Image src="/images/studio/directory-book-hero.webp" alt="" width={520} height={292} /></div>
    <span className="textbook-loading-label">{label}…</span>
    <div className="textbook-loading-bars" aria-hidden="true"><i /><i /><i /></div>
  </div>;
}
