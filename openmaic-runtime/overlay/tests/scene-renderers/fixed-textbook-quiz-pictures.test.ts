import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FixedTextbookOptionFace, FixedTextbookResultMark, fixedTextbookOptionResult, gradedOnThisPage } from '@/components/scene-renderers/fixed-textbook-quiz';

describe('server-graded picture results', () => {
  it('shows no result before grading, whatever value the child selects', () => {
    expect(['A', 'B', 'C'].map(value => fixedTextbookOptionResult(value))).toEqual([undefined, undefined, undefined]);
  });

  it('distinguishes the wrong response from the server correct answer without changing either', () => {
    const feedback = { questionId: 'q', response: 'A', correct: false, explanation: '原反馈', correctAnswer: 'B' };
    const before = JSON.stringify(feedback);
    expect(['A', 'B', 'C'].map(value => fixedTextbookOptionResult(value, feedback))).toEqual(['incorrect', 'correct', undefined]);
    expect(JSON.stringify(feedback)).toBe(before);
    expect(fixedTextbookOptionResult('B', { ...feedback, response: 'B', correct: true })).toBe('correct');
  });

  it('renders distinct check and cross shapes with accessible results', () => {
    const correct = renderToStaticMarkup(createElement(FixedTextbookResultMark, { result: 'correct' }));
    const incorrect = renderToStaticMarkup(createElement(FixedTextbookResultMark, { result: 'incorrect' }));
    expect(correct).toContain('data-quiz-result-symbol="correct"');
    expect(correct).toContain('lucide-check');
    expect(correct).toContain('aria-label="正确"');
    expect(incorrect).toContain('data-quiz-result-symbol="incorrect"');
    expect(incorrect).toContain('lucide-x');
    expect(incorrect).toContain('aria-label="不正确"');
  });
});

describe('published textbook quiz options', () => {
  it('shows the reviewed picture and keeps the label for assistive technology only', () => {
    const markup = renderToStaticMarkup(
      createElement(FixedTextbookOptionFace, { visual: { kind: 'quantity', count: 3, alt: '3个' }, label: '三个' }),
    );
    expect(markup).toContain('data-quiz-visual="quantity"');
    expect(markup).toContain('data-quantity="3"');
    expect(markup).toContain('<span class="sr-only">三个</span>');
  });

  it('keeps a text answer unchanged when a question has no pictures', () => {
    expect(renderToStaticMarkup(createElement(FixedTextbookOptionFace, { label: '天' }))).toBe('天');
  });

  it('renders a selected feedback relationship on the actual people', () => {
    const markup = renderToStaticMarkup(createElement(FixedTextbookOptionFace, {
      label: 'Alex 问候 Lily',
      visual: {
        kind: 'relationship',
        alt: 'Alex 的问候线落到 Lily 身上',
        actors: [
          { id: 'alex', src: '/api/classroom-media/lesson/media/alex.png', alt: 'Alex 正在说话', cue: 'speaking' },
          { id: 'lily', src: '/api/classroom-media/lesson/media/lily.png', alt: 'Lily 正在听', cue: 'listening' },
        ],
        links: [{ fromId: 'alex', toId: 'lily', kind: 'speaks-to' }],
      },
    }));
    expect(markup).toContain('data-quiz-visual="relationship"');
    expect(markup).toContain('data-relationship-kind="speaks-to"');
    expect(markup).toContain('data-person-id="alex"');
    expect(markup).toContain('data-person-id="lily"');
    expect(markup).toContain('<span class="sr-only">Alex 问候 Lily</span>');
  });
});

describe('in-class checks spread over several pages', () => {
  const graded = (questionId: string, correct: boolean) =>
    ({ questionId, response: 'A', correct, explanation: '', correctAnswer: 'A' });

  it('shows a page only its own graded questions, in page order', () => {
    const partial = { results: [graded('q3', true), graded('q1', false)] };
    expect(gradedOnThisPage({ result: null, partial }, ['q1', 'q2']).map(item => item.questionId)).toEqual(['q1']);
    expect(gradedOnThisPage({ result: null, partial }, ['q4'])).toEqual([]);
  });

  it('prefers the finished lesson result over partial answers', () => {
    const result = { score: 1, maxScore: 2, correctCount: 1, totalQuestions: 2, results: [graded('q1', true), graded('q2', false)] };
    expect(gradedOnThisPage({ result, partial: null }, ['q2', 'q1']).map(item => item.correct)).toEqual([false, true]);
    expect(gradedOnThisPage({}, ['q1'])).toEqual([]);
  });
});
