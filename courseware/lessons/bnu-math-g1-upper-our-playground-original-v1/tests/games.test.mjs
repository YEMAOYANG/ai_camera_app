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
    K: {gameTemplates: {}, ready() {}, game(value) { activity = value; }},
    Classic: {bot, clamp: (value, lo, hi) => Math.min(hi, Math.max(lo, value)),
      validToken: (value) => typeof value === 'string' && value.length > 0 && value.length <= 18,
      create: (config, rules) => ({config, rules})}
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

test('live bubble aims at a unique illustration selected by the narrated comparison', () => {
  const activity = loadGame('wordBubbles', 'rope-bubbles');
  const scene = lesson.scenes.find(({key}) => key === 'p04');
  assert.equal(scene.gameAudioVersion, 2);
  activity.config.levels.forEach(({rounds}, level) => {
    rounds.forEach(({cards, target}, index) => {
      assert.equal(cards.filter((name) => name === target).length, 1);
      assert.ok(scene.gameAudio[activity.config.cues[level].steps[index]]);
    });
  });
  finishTwice(activity);
});

test('depot levels have both preparation states and a matching dock for every item', () => {
  const activity = loadGame('sortingDepot', 'fair-depot');
  activity.config.levels.forEach(({items, docks}) => {
    for (const group of ['ready', 'fix']) {
      const count = items.filter((item) => item.group === group).length;
      assert.ok(count > 0);
      assert.equal(docks.filter((dock) => dock.group === group).length, count);
    }
  });
  finishTwice(activity);
});
