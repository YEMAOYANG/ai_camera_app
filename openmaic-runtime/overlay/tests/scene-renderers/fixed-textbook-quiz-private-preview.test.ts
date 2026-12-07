// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { QuizQuestion } from '@/lib/types/stage';

const complete = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('@/lib/contexts/mira-student-runtime-context', () => ({ useMiraStudentRuntimeEvents: () => ({ completeWhenReady: complete }) }));
vi.mock('@/lib/store', () => {
  const state = { stage: { id: 'tbprev_' + 'a'.repeat(24), miraTextbookPreviewQuiz: true }, currentSceneId: 'quiz-scene', scenes: [{ id: 'last', order: 3 }] };
  return { useStageStore: Object.assign((select: (value: typeof state) => unknown) => select(state), { getState: () => state }) };
});
vi.mock('@/lib/hooks/use-i18n', () => ({ useI18n: () => ({ t: (key: string) => key, locale: 'zh-CN' }) }));
vi.mock('@/components/audio/question-narration', () => ({
  questionNarrationSource: (q: QuizQuestion) => q.questionAudioUrl,
  classroomNarrationSource: (value: unknown) => typeof value === 'string' ? value : null,
  QuestionNarration: ({ autoPlay, questionId, src }: { autoPlay?: boolean; questionId?: string; src?: string }) => createElement('span', {
    'data-autoplay': String(autoPlay), 'data-question': questionId, 'data-src': src,
  }),
}));
import { FixedTextbookQuiz } from '@/components/scene-renderers/fixed-textbook-quiz';

let root: Root | undefined;
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => { act(() => root?.unmount()); root = undefined; document.body.replaceChildren(); complete.mockClear(); vi.unstubAllGlobals(); });
const question: QuizQuestion = { id: 'q1', type: 'single', question: '听一听。', points: 1,
  options: [{ value: 'A', label: '挥手离开' }, { value: 'B', label: '挥手见面' }],
  optionVisuals: { A: { kind: 'image', src: '/api/classroom-media/source/media/leave.png', alt: '离开' },
    B: { kind: 'image', src: '/api/classroom-media/source/media/meet.png', alt: '见面' } },
  questionAudioUrl: '/api/classroom-media/source/audio/question.wav' };
const wrong = { questionId: 'q1', response: 'A', correct: false, correctAnswer: 'B', explanation: '看动作。',
  feedback: { text: '他们正在离开。', audioUrl: '/api/classroom-media/source/audio/wrong.wav' } };
async function mount() {
  const host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  // Native shared documents can omit private options; the verified server snapshot supplies them.
  await act(async () => root!.render(createElement(FixedTextbookQuiz, { questions: [{ ...question, options: [] }] })));
  return host;
}
async function clickText(host: HTMLElement, text: string) {
  const button = [...host.querySelectorAll('button')].find(item => item.textContent?.includes(text));
  expect(button).toBeTruthy(); await act(async () => button!.click());
}
describe('private frozen quiz in the native renderer', () => {
  it('loads literal picture choices, renders selected feedback, retries, and never writes student completion', async () => {
    let saved = false;
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'POST') saved = !JSON.parse(String(init.body)).reset;
      return { ok: true, json: async () => ({ ok: true, questions: [question], ...(saved ? { result: { results: [wrong] } } : { partial: { results: [] } }) }) };
    });
    vi.stubGlobal('fetch', fetchMock);
    const host = await mount();
    expect(host.querySelectorAll('[role=radio]')).toHaveLength(2);
    expect(host.querySelectorAll('[role=radio] img')).toHaveLength(2);
    await act(async () => (host.querySelector('[aria-label="挥手离开"]') as HTMLButtonElement).click());
    await clickText(host, '完成练习');
    expect(host.querySelector('[data-quiz-selected-feedback="A"]')?.textContent).toContain('他们正在离开。');
    expect(host.querySelector('[data-question="q1:feedback:A"]')?.getAttribute('data-autoplay')).toBe('true');
    expect(complete).not.toHaveBeenCalled();
    await clickText(host, '重新试一次');
    expect(host.querySelector('[data-quiz-selected-feedback]')).toBeNull();
    expect(host.querySelector('[data-question="q1"]')?.getAttribute('data-autoplay')).toBe('true');
    expect(host.querySelector('[role=radio]')).toHaveProperty('disabled', false);
    expect(fetchMock.mock.calls.every(([url]) => url === `/api/textbook-preview-quiz/tbprev_${'a'.repeat(24)}?sceneId=quiz-scene`)).toBe(true);
    expect(complete).not.toHaveBeenCalled();
  });
  it('shows source verification failure without falling back to unverified choices or the student endpoint', async () => {
    const fetchMock = vi.fn(async () => ({ ok: false, json: async () => ({ ok: false, message: '预览与原冻结课件不同，请重新冻结当前版本' }) }));
    vi.stubGlobal('fetch', fetchMock);
    const host = await mount();
    expect(host.querySelector('[role=alert]')?.textContent).toContain('预览与原冻结课件不同');
    expect(host.querySelectorAll('[role=radio]')).toHaveLength(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(complete).not.toHaveBeenCalled();
  });
});
