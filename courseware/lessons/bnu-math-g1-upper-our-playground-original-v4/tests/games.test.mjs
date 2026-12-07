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

test('bubble comparison cards follow the current round without using its target', () => {
  const {config, rules, draw} = loadGame('wordBubbles', 'rope-bubbles');
  const level = config.levels[1];
  const w = rules.reset(level);
  const seen = [];
  const canvas = {drawImage(image, ...geometry) { seen.push([image.src, ...geometry]); }};
  draw({data: {level, w}}, canvas);
  assert.deepEqual(seen.map(([src]) => src), [...level.rounds[0].cards].map(id => config.art.icons[id]));
  assert.equal(new Set(seen.map((row) => row.slice(3).join(','))).size, 1);
  const first = [...seen];
  [seen.length, w.round] = [0, 1];
  draw({data: {level, w}}, canvas);
  assert.deepEqual(seen.map(([src]) => src), [...level.rounds[1].cards].map(id => config.art.icons[id]));
  assert.notDeepEqual(seen, first);
});

test('depot previews only current loose cards and vacant preparation areas', () => {
  const {config, rules, draw} = loadGame('sortingDepot', 'fair-depot');
  const level = config.levels[0];
  rules.validate(level);
  const w = rules.reset(level);
  const seen = [];
  const canvas = {drawImage(image, ...geometry) { seen.push([image.src, ...geometry]); }};
  draw({data: {level, w}}, canvas);
  assert.equal(seen.length, 4);
  assert.equal(seen[0][0], config.art.icons['feet-aligned']);
  assert.equal(seen[1][0], config.art.icons['feet-shifted']);
  assert.ok(seen[0][1] + seen[0][3] < w.ox);
  assert.ok(seen[2][1] > w.ox + level.map[0].length * w.s);
  w.state = {...w.state, items: [-22, 27]};
  seen.length = 0;
  draw({data: {level, w}}, canvas);
  assert.equal(seen.length, 2);
  assert.ok(seen.every(([src]) => src === config.art.icons['feet-shifted']));
});
