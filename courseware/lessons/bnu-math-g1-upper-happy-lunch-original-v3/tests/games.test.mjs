import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';

const read = file => readFileSync(new URL(file, import.meta.url), 'utf8');
const bot = (...keys) => ({press: key => keys.includes(key), held: key => keys.includes(key)});
const choice = value => Number(value.split('-').at(-1));

function load(template, name) {
  let output;
  const context = vm.createContext({
    Image: class { naturalWidth = 420; },
    K: {gameTemplates: {}, ready() {}, game(game) { output = game; }},
    Classic: {
      bot, clamp: (v, lo, hi) => Math.min(hi, Math.max(lo, v)),
      ease: (_, value) => value, validToken: value => typeof value === 'string',
      match: (left, right, level) => level.pairs.some(pair => pair[0] === left && pair[1] === right),
      create: (config, rules) => ({config, rules, draw() {}})
    }
  });
  vm.runInContext(read('../../../kit/game_templates/' + template + '.js'), context);
  vm.runInContext(read('../pages/' + name + '.js'), context);
  return output;
}

function pilotBothWays({config, rules}) {
  assert.equal(config.levels.length, 3);
  for (const _round of [1, 2]) {
    for (const level of config.levels) {
      rules.validate(level);
      const world = rules.reset(level);
      let awards = 0;
      const feedback = {move() {}, drop() {}, fx() {}, award() { awards++; },
                        lost() { assert.fail('pilot missed'); }};
      for (let frame = 0; frame < 3600 && awards < rules.goal(level); frame++) {
        rules.update(world, level, rules.pilot(world, level), 1 / 60, feedback);
      }
      assert.equal(awards, rules.goal(level));
    }
  }
}

test('a falling group matches only one equally sized guest card', () => {
  const game = load('fallingTiles', 'lunch-tiles');
  for (const level of game.config.levels) {
    assert.equal(new Set(level.bottom.filter(Boolean)).size, level.pieces.length);
    for (const piece of level.pieces) {
      const paired = level.pairs.filter(pair => pair[0] === piece);
      assert.equal(paired.length, 1);
      assert.equal(choice(paired[0][0]), choice(paired[0][1]));
    }
  }
  pilotBothWays(game);
});

test('the moving options use one authored relation per spoken cue', () => {
  const game = load('wordBubbles', 'lunch-bubbles');
  const pair = {eq: 'find-equal', few: 'find-few', more: 'find-more'};
  for (const [level, content] of game.config.levels.entries()) {
    for (const [index, round] of content.rounds.entries()) {
      assert.equal(round.cards.filter(card => card === round.target).length, 1);
      assert.equal(game.config.cues[level].steps[index], pair[round.target.split('-')[0]]);
    }
  }
  pilotBothWays(game);
});
