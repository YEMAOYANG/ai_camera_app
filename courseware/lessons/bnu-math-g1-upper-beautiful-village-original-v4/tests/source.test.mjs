import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = (file) => readFileSync(new URL('../' + file, import.meta.url), 'utf8');

test('each level presents an approved one-to-one magnitude pairing', () => {
  let game;
  vm.runInNewContext(source('pages/pair-quantity.js'), { K: {
    ready() {}, game(value) { game = value; },
    gameTemplates: { magnetMarbles(config) { return config; } },
  } });
  assert.equal(game.levels.length, 3);
  for (const level of game.levels) {
    assert.ok(new Set(level.queue).size === level.queue.length);
    for (const item of level.queue) {
      const matches = level.pairs.filter(([left]) => left === item);
      assert.equal(matches.length, 1);
      const target = matches[0][1];
      assert.equal(item.replace('count-', 'digit-'), target);
      assert.ok(level.targets.some(({value}) => value === target));
      assert.ok(game.art.icons[item] && game.art.icons[target]);
    }
  }
});

test('same row distinguishes its third item from its full count', () => {
  const lesson = JSON.parse(source('lesson.json'));
  const questions = lesson.scenes.find(({type}) => type === 'quiz').questions;
  const position = questions.find(({id}) => id === 'ordinal-left');
  const total = questions.find(({id}) => id === 'total-not-position');
  assert.equal(position.visual.image, total.visual.image);
  assert.equal(position.options[position.answer[0]].label, '3');
  assert.equal(total.options[total.answer[0]].label, '6');
});
