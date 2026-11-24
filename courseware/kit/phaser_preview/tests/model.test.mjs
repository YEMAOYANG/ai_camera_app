import assert from 'node:assert/strict';
import test from 'node:test';
import { regroup, deliveryResult, makeProgress, awardLevel, answerQuestion, publicEvidence } from '../model.mjs';

test('moving between groups conserves the total, including rejected deliveries', () => {
  for (const left of [7, 8, 9]) for (const right of [3, 5, 9]) {
    const groups = regroup(left, right);
    for (let cargo = 0; cargo <= right; cargo++) {
      const result = deliveryResult(groups, cargo);
      assert.equal(result.frame + result.loose, groups.total);
      assert.equal(result.accepted, cargo === 10 - left);
    }
  }
  assert.throws(() => regroup(9, 0));
  assert.throws(() => regroup(9.5, 4));
});

test('demonstration and repeated completion never earn learner stars', () => {
  const progress = makeProgress([{}, {}, {}]);
  assert.equal(awardLevel(progress, { demo: true }), false);
  assert.equal(awardLevel(progress), true);
  assert.equal(awardLevel(progress), false);
  progress.level = 1;
  assert.equal(awardLevel(progress, { mistakes: 5 }), true);
  assert.deepEqual(progress.completed.map(row => row.stars), [3, 1]);
  assert.equal(publicEvidence([], {}, { demo: true }), null);
});

test('first wrong answer gives a retry cue and preserves first-try evidence', () => {
  const q = { options: [{ id: 'a' }, { id: 'b' }], answer: 'b', retry: '再看看两组。',
    hint: '先数空格。', analysis: '现在对了。' };
  const miss = answerQuestion(q, 'a');
  assert.equal(miss.feedback, q.retry);
  assert.equal(miss.correct, false);
  const corrected = answerQuestion(q, 'b', miss);
  assert.equal(corrected.firstTryCorrect, false);
  assert.equal(corrected.attempts, 2);
  assert.equal(answerQuestion(q, 'a', corrected), corrected);
  assert.throws(() => answerQuestion(q, 'invalid'));
});
