// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { QuizQuestion } from '@/lib/types/stage';

const complete = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('@/lib/contexts/mira-student-runtime-context', () => ({
  useMiraStudentRuntimeEvents: () => ({ completeWhenReady: complete }),
}));
vi.mock('@/lib/store', () => {
  const state = { stage: { fixedTextbook: true }, currentSceneId: 'quiz-scene', scenes: [{ id: 'last', order: 3 }] };
  return { useStageStore: Object.assign((select: (value: typeof state) => unknown) => select(state), { getState: () => state }) };
});
vi.mock('@/lib/hooks/use-i18n', () => ({ useI18n: () => ({ t: (key: string) => key, locale: 'zh-CN' }) }));
vi.mock('@/components/audio/question-narration', () => ({
  questionNarrationSource: (q: QuizQuestion) => q.questionAudioUrl,
  classroomNarrationSource: (value: unknown) => typeof value === 'string' ? value : null,
  QuestionNarration: ({ autoPlay, sceneId, questionId, label, src }: { autoPlay?: boolean; sceneId?: string; questionId?: string; label?: string; src?: string }) => createElement('span', {
    'data-narration-autoplay': String(autoPlay), 'data-narration-scene': sceneId,
    'data-narration-question': questionId, 'data-narration-label': label, 'data-narration-src': src,
  }),
}));
import { FixedTextbookQuiz } from '@/components/scene-renderers/fixed-textbook-quiz';
import { QuizView, SingleChoiceQuestion } from '@/components/scene-renderers/quiz-view';

let root: Root | undefined;
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  complete.mockClear();
  vi.unstubAllGlobals();
});
const question = (id: string): QuizQuestion => ({ id, type: 'single', question: `请听第${id}题。`,
  options: [{ value: 'A', label: '苹果' }, { value: 'B', label: '梨子' }, { value: 'C', label: '桃子' }],
  optionVisuals: Object.fromEntries(['A', 'B', 'C'].map((value, index) => [value, { kind: 'quantity', count: index + 1 }])),
  questionAudioUrl: '/api/classroom-media/lesson/audio/question.wav', points: 1,
});
const questions = [question('q1'), question('q2')];
const graded = (id: string) => ({ questionId: id, response: 'B', correct: true, explanation: '选对了。', correctAnswer: 'B' });
async function mount(pageQuestions: QuizQuestion[] = questions) {
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(createElement(FixedTextbookQuiz, { questions: pageQuestions })));
  return host;
}
async function click(host: HTMLElement, selector: string) {
  await act(async () => (host.querySelector(selector) as HTMLButtonElement).click());
}

describe('one task per fixed textbook question', () => {
  it('keeps page answers while navigating and submits them together exactly once', async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => ({ ok: true, json: async () => init?.method === 'POST'
      ? { ok: true, result: { results: questions.map(q => graded(q.id)) } } : { ok: true } }));
    vi.stubGlobal('fetch', fetchMock);
    const host = await mount();
    expect(host.querySelectorAll('[data-fixed-question]')).toHaveLength(1);
    expect(host.querySelector('[data-fixed-question]')!.getAttribute('data-fixed-question')).toBe('q1');
    expect(host.querySelector('[data-narration-question]')!.getAttribute('data-narration-question')).toBe('q1');
    expect(host.querySelector('[data-narration-scene]')!.getAttribute('data-narration-scene')).toBe('quiz-scene');
    expect(host.querySelectorAll('[role=radio]')).toHaveLength(3);
    expect(host.querySelector('[role=radiogroup]')!.className).toContain('grid-cols-3');
    expect(host.querySelector('[aria-label="下一题"]')).toHaveProperty('disabled', true);
    expect(host.querySelector('[data-narration-autoplay]')!.getAttribute('data-narration-autoplay')).toBe('true');
    await click(host, '[role=radio][aria-label="梨子"]');
    await click(host, '[aria-label="下一题"]');
    expect(host.querySelector('[data-fixed-question]')!.getAttribute('data-fixed-question')).toBe('q2');
    expect(host.querySelector('[data-narration-question]')!.getAttribute('data-narration-question')).toBe('q2');
    await click(host, '[role=radio][aria-label="苹果"]');
    await click(host, '[aria-label="上一题"]');
    expect(host.querySelector('[role=radio][aria-label="梨子"]')!.getAttribute('aria-checked')).toBe('true');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await click(host, '[aria-label="下一题"]');
    const submit = [...host.querySelectorAll('button')].find(button => button.textContent?.includes('完成练习'))!;
    await act(async () => { submit.click(); submit.click(); });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(fetchMock.mock.calls[1][1]!.body as string)).toEqual({ answers: { q1: 'B', q2: 'A' } });
    expect(complete).toHaveBeenCalledTimes(1);
    expect(host.querySelector('[data-narration-autoplay]')!.getAttribute('data-narration-autoplay')).toBe('false');
  });

  it('reopens server results without auto-reading or announcing completion', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ ok: true, partial: { results: questions.map(q => graded(q.id)) } }) })));
    const host = await mount();
    expect(host.querySelector('[data-narration-autoplay]')!.getAttribute('data-narration-autoplay')).toBe('false');
    expect(complete).not.toHaveBeenCalled();
    await click(host, '[aria-label="下一题"]');
    expect(host.querySelectorAll('[data-fixed-question]')).toHaveLength(1);
    expect(host.querySelector('[data-narration-autoplay]')!.getAttribute('data-narration-autoplay')).toBe('false');
  });

  it('renders only the selected option feedback and keeps reopened feedback quiet', async () => {
    const q: QuizQuestion = { ...question('feedback'), optionFeedback: {
      A: { text: 'A 的具体反馈', visual: { kind: 'image', src: '/api/classroom-media/lesson/media/feedback-a.png', alt: 'A 的结果' } },
      B: { text: 'B 的具体反馈', visual: { kind: 'image', src: '/api/classroom-media/lesson/media/feedback-b.png', alt: 'B 的结果' }, audioUrl: '/api/classroom-media/lesson/audio/feedback-b.wav' },
      C: { text: 'C 的具体反馈', visual: { kind: 'image', src: '/api/classroom-media/lesson/media/feedback-c.png', alt: 'C 的结果' } },
    }};
    const selected = { ...graded(q.id), response: 'B', feedback: q.optionFeedback!.B };
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => ({ ok: true, json: async () => init?.method === 'POST'
      ? { ok: true, result: { results: [selected] } } : { ok: true } })));
    const host = await mount([q]);
    await click(host, '[role=radio][aria-label="梨子"]');
    await act(async () => ([...host.querySelectorAll('button')].find(button => button.textContent?.includes('完成练习')) as HTMLButtonElement).click());
    const panel = host.querySelector('[data-quiz-selected-feedback="B"]')!;
    expect(panel.textContent).toContain('B 的具体反馈');
    expect(panel.textContent).not.toContain('A 的具体反馈');
    expect(panel.querySelector('img')?.getAttribute('src')).toBe('/api/classroom-media/lesson/media/feedback-b.png');
    expect(panel.querySelector('[data-narration-label="这次反馈"]')?.getAttribute('data-narration-autoplay')).toBe('true');
    act(() => root?.unmount()); root = undefined; document.body.replaceChildren();
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ ok: true, partial: { results: [selected] } }) })));
    const reopened = await mount([q]);
    expect(reopened.querySelector('[data-narration-label="这次反馈"]')?.getAttribute('data-narration-autoplay')).toBe('false');
  });

  it('starts a different quiz from its own first question and only submits that page', async () => {
    const first = Array.from({ length: 5 }, (_, index) => question(`first-${index}`));
    const second = Array.from({ length: 3 }, (_, index) => question(`second-${index}`));
    let saved: { results: ReturnType<typeof graded>[] } | undefined;
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'POST') saved = { results: [...first, ...second].map(q => graded(q.id)) };
      return { ok: true, json: async () => ({ ok: true, partial: saved }) };
    });
    vi.stubGlobal('fetch', fetchMock);
    const host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    const render = async (page: QuizQuestion[], sceneId = 'same-scene') => {
      await act(async () => root!.render(createElement(QuizView, { questions: page, sceneId, stageId: 'stage' })));
    };
    await render(first);
    for (let index = 0; index < first.length; index++) {
      await click(host, '[role=radio][aria-label="苹果"]');
      if (index < first.length - 1) await click(host, '[aria-label="下一题"]');
    }
    expect(host.querySelector('[data-fixed-question]')!.getAttribute('data-fixed-question')).toBe('first-4');
    await render(second);
    expect(host.querySelector('[data-fixed-question]')!.getAttribute('data-fixed-question')).toBe('second-0');
    expect(host.querySelectorAll('[aria-checked=true]')).toHaveLength(0);
    expect(host.querySelector('[aria-label="下一题"]')).toHaveProperty('disabled', true);
    for (let index = 0; index < second.length; index++) {
      await click(host, '[role=radio][aria-label="梨子"]');
      if (index < second.length - 1) await click(host, '[aria-label="下一题"]');
    }
    const submit = [...host.querySelectorAll('button')].find(button => button.textContent?.includes('完成练习'))!;
    await act(async () => submit.click());
    const posts = fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST');
    expect(posts).toHaveLength(1);
    expect(JSON.parse(posts[0][1]!.body as string)).toEqual({ answers: { 'second-0': 'B', 'second-1': 'B', 'second-2': 'B' } });
    await render(first);
    await render(second);
    expect(host.querySelector('[data-fixed-question]')!.getAttribute('data-fixed-question')).toBe('second-0');
    expect(host.querySelector('[role=radio][aria-label="梨子"]')!.getAttribute('aria-checked')).toBe('true');
    expect(host.querySelector('[data-narration-autoplay]')!.getAttribute('data-narration-autoplay')).toBe('false');
    expect(host.textContent).toContain('答对 3 / 3 题');
    expect(complete).not.toHaveBeenCalled();
  });

  it('uses three columns for three picture options while text options keep their layout', () => {
    const markup = renderToStaticMarkup(createElement(SingleChoiceQuestion, { question: questions[0], index: 0, onChange: () => {} }));
    expect(markup).toContain('grid-cols-3');
    expect(markup.match(/data-quiz-option=/g)).toHaveLength(3);
    expect(markup).toContain('min-h-14 min-w-14');
    const text = renderToStaticMarkup(createElement(SingleChoiceQuestion, { question: { ...questions[0], optionVisuals: undefined }, index: 0, onChange: () => {} }));
    expect(text).toContain('grid-cols-1 sm:grid-cols-2');
    expect(text).not.toContain('grid-cols-3');
  });
});


describe('fixed three-image compact presentation preserves task semantics', () => {
  const pictured = (count = 3): QuizQuestion => ({ ...question('pictures'),
    options: Array.from({ length: count }, (_, i) => ({ value: String.fromCharCode(65 + i), label: `图${i + 1}` })),
    optionVisuals: Object.fromEntries(Array.from({ length: count }, (_, i) => [String.fromCharCode(65 + i),
      { kind: 'image', src: `/api/classroom-media/lesson/media/${i}.png`, alt: `图${i + 1}` }])),
    visual: { kind: 'image', src: '/api/classroom-media/lesson/media/stem.png', alt: '情境图' },
  });

  it.each([2, 3])('keeps the stem, %i equal initial choices, original narration and exact answer submission', async count => {
    const q = pictured(count);
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => ({ ok: true, json: async () => init?.method === 'POST'
      ? { ok: true, result: { results: [graded(q.id)] } } : { ok: true } }));
    vi.stubGlobal('fetch', fetchMock);
    const host = await mount([q]);
    expect(host.querySelector(`[data-picture-layout="${count === 3 ? 'three' : 'two'}-images"]`)).not.toBeNull();
    expect([...host.querySelectorAll('img')].map(img => img.getAttribute('src'))).toEqual([
      '/api/classroom-media/lesson/media/stem.png',
      ...Array.from({ length: count }, (_, index) => `/api/classroom-media/lesson/media/${index}.png`),
    ]);
    const buttons = [...host.querySelectorAll<HTMLButtonElement>('[role=radio]')];
    expect(new Set(buttons.map(button => button.className)).size).toBe(1);
    expect(buttons.map(button => button.getAttribute('aria-checked'))).toEqual(Array(count).fill('false'));
    expect(host.querySelector('[data-narration-question]')!.getAttribute('data-narration-question')).toBe(q.id);
    expect(host.querySelector('[data-narration-autoplay]')!.getAttribute('data-narration-autoplay')).toBe('true');
    await click(host, '[role=radio][aria-label="图1"]');
    await click(host, '[role=radio][aria-label="图2"]');
    const submit = [...host.querySelectorAll('footer button')].find(button => button.textContent?.includes('完成练习')) as HTMLButtonElement;
    expect(submit.disabled).toBe(false);
    await act(async () => { submit.click(); submit.click(); });
    const posts = fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST');
    expect(posts).toHaveLength(1);
    expect(JSON.parse(posts[0][1]!.body as string)).toEqual({ answers: { pictures: 'B' } });
    expect(host.querySelector('[data-narration-autoplay]')!.getAttribute('data-narration-autoplay')).toBe('false');
  });

  it.each(['four-images', 'text', 'quantity'] as const)('does not opt %s into the compact picture branch', async kind => {
    const q = kind === 'four-images' ? pictured(4) : kind === 'text' ? { ...question('text'), optionVisuals: undefined } : question('quantity');
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ ok: true }) })));
    const host = await mount([q]);
    expect(host.querySelector('[data-picture-layout]')).toBeNull();
    expect(host.querySelectorAll('[role=radio]')).toHaveLength(q.options!.length);
    expect(host.querySelector('[role=radiogroup]')!.getAttribute('aria-label')).toBe(q.question);
  });
});
