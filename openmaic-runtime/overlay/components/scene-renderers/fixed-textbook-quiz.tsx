'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, X, ArrowLeft, ArrowRight, Loader2 } from 'lucide-react';
import type { QuizQuestion } from '@/lib/types/stage';
import type { QuizOptionFeedback, QuizVisual } from '@openmaic/dsl';
import { useStageStore } from '@/lib/store';
import { useMiraStudentRuntimeEvents } from '@/lib/contexts/mira-student-runtime-context';
import { classroomNarrationSource, QuestionNarration, questionNarrationSource } from '@/components/audio/question-narration';
import { QuizPicture } from './quiz-picture';
import { QuizReferencePicture } from './quiz-reference-picture';
import referencePictureStyles from './quiz-reference-picture.module.css';
import pictureOptionStyles from './quiz-picture-options.module.css';
import compactPictureStyles from './fixed-textbook-picture-layout.module.css';

type Graded = { questionId: string; response: string; correct: boolean; explanation: string; correctAnswer: string; feedback?: QuizOptionFeedback };
type Result = { score: number; maxScore: number; correctCount: number; totalQuestions: number; results: Graded[] };
type Saved = { result?: Result | null; partial?: { results: Graded[] } | null };
type OptionResult = 'correct' | 'incorrect';

/** Result marks exist only after the server grades this question. */
export function fixedTextbookOptionResult(value: string, feedback?: Graded): OptionResult | undefined {
  if (!feedback) return undefined;
  if (value === feedback.response) return feedback.correct ? 'correct' : 'incorrect';
  return value === feedback.correctAnswer ? 'correct' : undefined;
}

export function FixedTextbookResultMark({ result }: { result: OptionResult }) {
  const Icon = result === 'correct' ? Check : X;
  return <span role="img" aria-label={result === 'correct' ? '正确' : '不正确'} data-quiz-result-symbol={result}
    className={`inline-flex shrink-0 items-center justify-center ${result === 'correct' ? 'text-[#285d43]' : 'text-[#9b3f32]'}`}>
    <Icon size={28} strokeWidth={3} aria-hidden />
  </span>;
}

/** The questions of one in-class check that the server has already graded. */
export function gradedOnThisPage(saved: Saved, questionIds: string[]): Graded[] {
  const graded = (saved.result ?? saved.partial)?.results ?? [];
  return questionIds.flatMap(id => graded.filter(item => item.questionId === id));
}

/** A picture answer needs no reading; its label stays available to assistive technology. */
export function FixedTextbookOptionFace({ visual, label }: { visual?: QuizVisual; label: string }) {
  return visual ? <><QuizPicture visual={visual} /><span className="sr-only">{label}</span></> : <>{label}</>;
}

/**
 * Fixed releases have private server answers and student-scoped persistence.
 * A lesson may hold several of these pages; each hands in only its own
 * questions and the server adds them up to one lesson result.
 */
export function FixedTextbookQuiz({ questions: suppliedQuestions }: { questions: QuizQuestion[] }) {
  const sceneId = useStageStore(state => state.currentSceneId) ?? undefined;
  const stageId = useStageStore(state => state.stage?.id) ?? '';
  const privatePreview = /^tbprev_[a-f0-9]{24}$/.test(stageId);
  const endpoint = privatePreview
    ? `/api/textbook-preview-quiz/${stageId}?sceneId=${encodeURIComponent(sceneId ?? '')}`
    : '/mira/textbook-quiz';
  const [previewQuestions, setPreviewQuestions] = useState<QuizQuestion[]>([]);
  const questions = privatePreview ? previewQuestions : suppliedQuestions;
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [graded, setGraded] = useState<Graded[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [questionIndex, setQuestionIndex] = useState(0);
  const [freshFeedbackQuestionId, setFreshFeedbackQuestionId] = useState<string | null>(null);
  const submission = useRef<AbortController | null>(null);
  const events = useMiraStudentRuntimeEvents();

  const complete = useCallback(async () => {
    const scenes = [...useStageStore.getState().scenes].sort((a, b) => a.order - b.order);
    const last = scenes.at(-1);
    if (last && events) await events.completeWhenReady({ sceneId: last.id, sceneIndex: scenes.length - 1 });
  }, [events]);

  const read = useCallback(async (signal?: AbortSignal) => {
    const response = await fetch(endpoint, { cache: 'no-store', signal });
    const payload = await response.json();
    if (signal?.aborted) return;
    if (!response.ok || !payload.ok) throw new Error(payload.message || '练习暂时没有加载成功');
    const currentQuestions = privatePreview ? payload.questions : suppliedQuestions;
    if (!Array.isArray(currentQuestions) || !currentQuestions.length)
      throw new Error('预览原题没有加载成功');
    if (privatePreview) setPreviewQuestions(currentQuestions);
    const saved = gradedOnThisPage(payload, currentQuestions.map((q: QuizQuestion) => q.id));
    {
      setFreshFeedbackQuestionId(null);
      setGraded(saved);
      setAnswers(Object.fromEntries(saved.map(r => [r.questionId, r.response])));
      const firstUnanswered = currentQuestions.findIndex((q: QuizQuestion) => !saved.some(r => r.questionId === q.id));
      setQuestionIndex(Math.max(0, firstUnanswered));
    }
    setLoading(false);
    setError('');
  }, [endpoint, privatePreview, suppliedQuestions]);

  useEffect(() => {
    const controller = new AbortController();
    void read(controller.signal).catch((caught: unknown) => {
      if (!controller.signal.aborted) { setLoading(false); setError(caught instanceof Error ? caught.message : '请重新进入练习'); }
    });
    return () => { controller.abort(); submission.current?.abort(); };
  }, [read]);

  const done = questions.length > 0 && graded.length === questions.length;

  async function submit() {
    if (submission.current || done || questions.some(q => !answers[q.id])) return;
    const controller = new AbortController();
    submission.current = controller;
    setSending(true); setError('');
    try {
      const response = await fetch(endpoint, { method: 'POST', signal: controller.signal,
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ answers }) });
      const payload = await response.json();
      if (controller.signal.aborted) return;
      if (!response.ok || !payload.ok) throw new Error(payload.message || '回答暂时没有保存，请重试');
      setGraded(gradedOnThisPage(payload, questions.map(q => q.id)));
      setFreshFeedbackQuestionId(questions[questionIndex]?.id ?? null);
      if (payload.result && !privatePreview) await complete();
    } catch (caught) { if (!controller.signal.aborted) setError(caught instanceof Error ? caught.message : '回答暂时没有保存，请重试'); }
    finally { if (!controller.signal.aborted) setSending(false); submission.current = null; }
  }

  async function resetPreview() {
    if (!privatePreview || submission.current) return;
    const controller = new AbortController();
    submission.current = controller; setSending(true); setError('');
    try {
      const response = await fetch(endpoint, { method: 'POST', signal: controller.signal,
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reset: true }) });
      const payload = await response.json();
      if (!response.ok || !payload.ok) throw new Error(payload.message || '预览重试未保存');
      await read(controller.signal);
    } catch (caught) {
      if (!controller.signal.aborted) setError(caught instanceof Error ? caught.message : '请重新打开预览');
    } finally {
      if (!controller.signal.aborted) setSending(false);
      submission.current = null;
    }
  }

  const q = questions[questionIndex];
  const feedback = q && graded.find(r => r.questionId === q.id);
  const selectedFeedback = feedback?.feedback;
  const feedbackAudio = classroomNarrationSource(selectedFeedback?.audioUrl);
  const audio = q && questionNarrationSource(q);
  const compactImages = [2, 3].includes(q?.options?.length ?? 0) && !!q?.options && q.options.every(
    option => q.optionVisuals?.[option.value]?.kind === 'image',
  );
  return <section data-picture-layout={compactImages ? (q.options!.length === 3 ? 'three-images' : 'two-images') : undefined} className={`${compactImages ? compactPictureStyles.root : ''} h-full min-h-0 overflow-y-auto bg-[#fbf7ed] text-[#31473f]`} aria-label="课堂练习">
    <div className={`${compactImages ? compactPictureStyles.shell : ''} mx-auto flex min-h-full max-w-5xl flex-col p-3 sm:p-5`}>
      <header className={`${compactImages ? compactPictureStyles.header : ''} mb-3 flex shrink-0 items-center justify-between gap-3`}>
        <h2 className="text-lg font-semibold sm:text-2xl">{done ? `答对 ${graded.filter(r => r.correct).length} / ${graded.length} 题` : '听一听，选一选'}</h2>
        <span className="text-sm text-[#697a6c]" aria-label="题目进度">{questionIndex + 1} / {questions.length}</span>
      </header>
      {privatePreview && <p className="mb-2 text-sm text-[#697a6c]">教研预览 · 不记录学生进度</p>}
      {loading ? <p role="status">正在打开练习…</p> : q &&
        <fieldset key={q.id} data-fixed-question={q.id} className={`${compactImages ? compactPictureStyles.fieldset : ''} min-w-0 rounded-2xl border border-[#e9dfcd] bg-white/80 p-3 sm:p-4`}>
          <legend className="px-2 text-sm text-[#788275]">第 {questionIndex + 1} 题</legend>
          <div className={`${compactImages ? compactPictureStyles.task : ''} grid min-w-0 items-center gap-3 ${q.visual ? 'sm:grid-cols-[minmax(0,0.8fr)_minmax(0,1.5fr)]' : ''}`}>
            {q.visual && <div className={`${compactImages ? compactPictureStyles.scenePicture : ''} min-w-0 [&_img]:max-h-24 sm:[&_img]:max-h-44 [&_svg]:max-h-24 sm:[&_svg]:max-h-44`} data-quiz-scene-picture><QuizPicture visual={q.visual} scene /></div>}
            <div className={`${compactImages ? compactPictureStyles.question : ''} min-w-0 ${compactImages ? pictureOptionStyles.container : ''}`}>
            <p className="mb-2 text-base leading-relaxed sm:text-lg">{q.question}</p>
            {audio ? <QuestionNarration key={q.id} src={audio} number={questionIndex + 1} sceneId={sceneId} questionId={q.id} autoPlay={!done && !feedback && !sending}
              controlSlot={q.visual?.kind === 'image' ? <QuizReferencePicture visual={q.visual} /> : undefined} />
              : q.visual?.kind === 'image' && <div className={referencePictureStyles.controls} data-question-narration-controls=""><QuizReferencePicture visual={q.visual} /></div>}
            <div className={`grid min-w-0 gap-2 ${(q.options?.length ?? 0) === 3 ? 'grid-cols-3' : 'grid-cols-2'} ${compactImages ? pictureOptionStyles.options + ' ' + compactPictureStyles.options : ''}`} role="radiogroup" aria-label={q.question} data-quiz-graded={feedback ? 'true' : undefined}>
              {(q.options || []).map((option, optionIndex) => {
                const visual = q.optionVisuals?.[option.value];
                const result = fixedTextbookOptionResult(option.value, feedback);
                const choice = <button type="button" role="radio" aria-checked={answers[q.id] === option.value}
                aria-label={option.label} key={option.value} disabled={done || sending} onClick={() => setAnswers(previous => ({ ...previous, [q.id]: option.value }))}
                data-quiz-option-result={result}
                className={`min-h-14 min-w-14 rounded-xl border p-1 text-2xl transition-colors [&_img]:h-24 [&_svg]:max-h-24 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#467060] ${result === 'incorrect' ? 'border-[#b75c48] bg-[#fff0e9] text-[#9b3f32]' : result === 'correct' || answers[q.id] === option.value ? 'border-[#467060] bg-[#e1eee3] text-[#214b36]' : 'border-[#e5dfd3] bg-[#faf8f1] hover:bg-[#f2eddf]'}`}>
                <FixedTextbookOptionFace visual={q.optionVisuals?.[option.value]} label={option.label} />
                {visual?.kind !== 'image' && result && <FixedTextbookResultMark result={result} />}
              </button>;
                return visual?.kind === 'image' ? <div key={option.value} className={pictureOptionStyles.option} data-quiz-picture-option>
                  {choice}
                  {feedback && <span className={compactPictureStyles.optionStatus} data-quiz-option-status={result ?? 'unmarked'}>
                    {result && <FixedTextbookResultMark result={result} />}
                  </span>}
                  <div className={pictureOptionStyles.optionControl}>
                    <QuizReferencePicture visual={visual} optionLabel={`放大第${optionIndex + 1}幅选项图`} />
                  </div>
                </div> : choice;
              })}
            </div>
            {feedback && <div className={`mt-3 rounded-2xl border p-3 ${feedback.correct ? 'border-[#b9d8c5] bg-[#edf7f0] text-[#285d43]' : 'border-[#ead0a9] bg-[#fff8e8] text-[#805328]'}`}
              data-quiz-selected-feedback={feedback.response} role="status">
              {selectedFeedback?.visual && <div className="mb-2 [&_img]:max-h-40 [&_svg]:max-h-40" data-quiz-feedback-picture><QuizPicture visual={selectedFeedback.visual} scene /></div>}
              <p className="flex items-start gap-2 text-base"><FixedTextbookResultMark result={feedback.correct ? 'correct' : 'incorrect'} />{selectedFeedback?.text ?? feedback.explanation}</p>
              {feedbackAudio && <QuestionNarration src={feedbackAudio} number={questionIndex + 1} sceneId={sceneId}
                questionId={`${q.id}:feedback:${feedback.response}`} autoPlay={freshFeedbackQuestionId === q.id} label="这次反馈" />}
            </div>}
            </div>
          </div>
        </fieldset>}
      {error && <p role="alert" className="mt-5 text-[#9b503b]">{error}</p>}
      <footer className={`${compactImages ? compactPictureStyles.footer : ''} mt-auto flex shrink-0 items-center justify-between gap-3 pt-3`}>
        {!loading && q && <button type="button" aria-label="上一题" onClick={() => setQuestionIndex(index => index - 1)} disabled={sending || questionIndex === 0}
          data-mira-control="secondary" data-mira-control-icon className="inline-flex"><ArrowLeft  aria-hidden /></button>}
        {!loading && q && questionIndex < questions.length - 1 && <button type="button" aria-label="下一题"
          disabled={sending || (!done && !answers[q.id])} onClick={() => setQuestionIndex(index => index + 1)}
          data-mira-control="primary" className="inline-flex">下一题<ArrowRight  aria-hidden /></button>}
        {!done && !loading && questionIndex === questions.length - 1 && <button type="button" onClick={() => void submit()}
          disabled={sending || questions.some(q => !answers[q.id])}
          data-mira-control="primary" className="inline-flex">
          {sending ? <><Loader2 className="animate-spin"  aria-hidden />正在保存</> : <>完成练习<ArrowRight  aria-hidden /></>}
        </button>}
        {done && questionIndex === questions.length - 1 && <p className="text-sm text-[#68766b]">答案已保存，继续往下学吧。</p>}
        {privatePreview && done && <button type="button" disabled={sending} onClick={() => void resetPreview()}
          data-mira-control="secondary" className="inline-flex">重新试一次</button>}
      </footer>
    </div>
  </section>;
}
