import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const read = (file) => readFileSync(new URL(file, import.meta.url), 'utf8');
const lesson = JSON.parse(read('../lesson.json'));
const dt = 1 / 60;

function loadGame(template, page) {
  let activity;
  const bot = (...keys) => ({press: (key) => keys.includes(key), held: (key) => keys.includes(key)});
  const context = vm.createContext({
    Image: class { naturalWidth = 420; },
    K: {gameTemplates: {}, ready() {}, game(value) { activity = value; }},
    Classic: {bot, clamp: (value, lo, hi) => Math.min(hi, Math.max(lo, value)),
      validToken: (value) => typeof value === 'string' && value.length > 0 && value.length <= 18,
      create: (config, rules) => ({config, rules, draw() {}})}
  });
  vm.runInContext(read('../../../kit/game_templates/' + template + '.js'), context);
  vm.runInContext(read('../pages/' + page + '.js'), context);
  return activity;
}

function finishTwice(activity) {
  const {config, rules} = activity;
  config.levels.forEach(rules.validate);
  for (let pass = 0; pass < 2; pass++) {
    for (const level of config.levels) {
      const world = rules.reset(level);
      let wins = 0;
      let misses = 0;
      const feedback = {move() {}, drop() {}, fx() {}, resetCheckpoint() {},
        award() { wins++; }, lost() { misses++; }};
      for (let frame = 0; frame < 3600 && wins < rules.goal(level); frame++) {
        rules.update(world, level, rules.pilot(world, level, dt), dt, feedback);
      }
      assert.equal(wins, rules.goal(level));
      assert.equal(misses, 0);
    }
  }
}

test('each depot item and sample follow exactly one rule for the level', () => {
  const activity = loadGame('sortingDepot', 'shelf-depot');
  const rules = [key => key.split('-')[0] === 'red' ? 'language' : 'math',
                 key => key.endsWith('-pad') ? 'practice' : 'text',
                 key => key.endsWith('-eraser') ? 'cap' : 'plain'];
  for (const [index, level] of activity.config.levels.entries()) {
    for (const item of level.items) assert.equal(item.group, rules[index](item.token));
    for (const dock of level.docks) assert.equal(dock.group, rules[index](dock.sample));
  }
  finishTwice(activity);
});

test('each moving-card round selects a real result for its spoken rule', () => {
  const activity = loadGame('wordBubbles', 'shape-bubbles');
  const modes = {
    'two-shapes':'boat-shape', 'two-colors':'boat-color',
    'shapes-colors':'boat-color', 'shapes-shapes':'boat-all-three'
  };
  for (const [index, level] of activity.config.levels.entries()) {
    for (const [step, round] of level.rounds.entries()) {
      assert.equal(round.cards.filter(item => item === round.target).length, 1);
      assert.equal(activity.config.cues[index].steps[step],
        index === 0 && step === 1 ? 'boat-shape' : modes[round.target]);
    }
  }
  finishTwice(activity);
});


test('learner transfer uses an unrevealed item set and rule', () => {
  const {config} = loadGame('wordBubbles', 'shape-bubbles');
  const [practice, transfer] = config.levels[0].rounds;
  assert.equal(practice.target, 'two-colors');
  assert.equal(transfer.target, 'shapes-shapes');
  assert.ok(transfer.cards.every(key => !practice.cards.includes(key)));
  assert.deepEqual([...config.cues[0].steps], ['boat-color', 'boat-shape']);
});
