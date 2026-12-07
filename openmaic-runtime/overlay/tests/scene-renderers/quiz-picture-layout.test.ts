import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { parseHTML } from 'linkedom';
import { SingleChoiceQuestion } from '@/components/scene-renderers/quiz-view';
import type { QuizQuestion } from '@/lib/types/stage';

vi.mock('@/lib/hooks/use-i18n', () => ({ useI18n: () => ({ t: (key: string) => key, locale: 'zh-CN' }) }));
const question: QuizQuestion = {
  id: 'picture-choice', type: 'single', question: '听一听，找到见面的图。', answer: ['B'], points: 10,
  options: [{ value: 'A', label: '第一幅' }, { value: 'B', label: '第二幅' }, { value: 'C', label: '第三幅' }],
  optionVisuals: Object.fromEntries(['A', 'B', 'C'].map(value => [value, { kind: 'image', src: `/media/${value}.png`, alt: value }])),
};
const render = (q: QuizQuestion, extra = {}) => renderToStaticMarkup(createElement(SingleChoiceQuestion, {
  question: q, index: 0, onChange: () => {}, ...extra,
}));

describe('narrow image-choice presentation', () => {
  it('keeps neutral enlargement controls outside answer buttons, including disabled review', () => {
    const { document } = parseHTML(render(question, { disabled: true }));
    const choices = [...document.querySelectorAll('[data-quiz-option]')];
    expect(choices).toHaveLength(3);
    for (const [index, choice] of choices.entries()) {
      expect(choice.querySelector('button')).toBeNull();
      const viewer = choice.parentElement!.querySelector('[data-quiz-option-picture]')!;
      expect(viewer.getAttribute('aria-label')).toBe(`放大第${index + 1}幅选项图`);
      expect(viewer.getAttribute('type')).toBe('button');
      expect(viewer.hasAttribute('disabled')).toBe(false);
      expect(viewer.closest('[data-quiz-option]')).toBeNull();
    }
    for (const optionVisuals of [undefined, Object.fromEntries(['A', 'B', 'C'].map(value => [value, { kind: 'quantity' as const, count: 3 }]))]) {
      expect(render({ ...question, optionVisuals })).not.toContain('data-quiz-option-picture');
    }
  });

  it('uses the scoped container only for three actual image options', () => {
    const html = render(question);
    expect(html).toMatch(/class="[^"]*container/);
    expect(html).toMatch(/class="[^"]*options/);
    for (const value of ['A', 'B', 'C']) {
      expect(html).toContain(`data-quiz-option="${value}"`);
      expect(html).toContain(`src="/media/${value}.png"`);
    }
    expect(html.match(/border-gray-200/g)).toHaveLength(3);
    expect(html).not.toContain('border-emerald-400');
  });

  it('preserves text and quantity-choice layout and answer values', () => {
    const text = render({ ...question, optionVisuals: undefined });
    const quantities = render({ ...question, optionVisuals: Object.fromEntries(['A', 'B', 'C'].map((value, i) => [value, { kind: 'quantity', count: i + 1 }])) });
    expect(text).not.toMatch(/class="[^"]*container/);
    expect(quantities).not.toMatch(/class="[^"]*container/);
    expect(quantities).toContain('grid-cols-3');
    expect(text).toContain('data-quiz-option="B"');
  });

  it('keeps selection, disabled controls, and post-submission review styling', () => {
    const selected = render(question, { value: 'C' });
    expect(selected.match(/border-violet-400/g)).toHaveLength(1);
    const review = render(question, { value: 'C', disabled: true, result: { questionId: question.id, correct: false, status: 'incorrect', earned: 0 } });
    expect(review.match(/disabled=""/g)).toHaveLength(3);
    expect(review.match(/border-emerald-400/g)).toHaveLength(1);
    expect(review.match(/border-red-300/g)).toHaveLength(1);
    expect(question.answer).toEqual(['B']);
  });
});
