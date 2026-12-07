import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';

const source = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const root = path.resolve(source, '../../..');
const data = JSON.parse(fs.readFileSync(path.join(source, 'game-data.json'), 'utf8')).games;

function mechanic(key) {
  const config = structuredClone(data[key]);
  let result;
  const context = vm.createContext({K: {gameTemplates: {}},
    captureMechanic(o, m) {
      o.levels.forEach(m.validate);
      result = {config: o, m};
      return {};
    }});
  vm.runInContext(fs.readFileSync(path.join(root, 'courseware/kit/game_templates/classic.js'), 'utf8'), context);
  // Keep the approved helpers and rule intact; replace only DOM lifecycle boot.
  vm.runInContext('Classic.create = captureMechanic;', context);
  vm.runInContext(fs.readFileSync(path.join(root, 'courseware/kit/game_templates', config.template + '.js'), 'utf8'), context);
  context.K.gameTemplates[config.template](config);
  return result;
}

function feedback() {
  const seen = {awards: 0, misses: 0, resets: 0};
  const api = {fx() {}, move() {}, drop() {}, lost() {seen.misses++;},
    award(_x, _y, n = 1) {seen.awards += n;}, resetCheckpoint() {seen.resets++;}};
  return {seen, api};
}

for (const key of Object.keys(data)) {
  test(`${key}: all current levels are reachable with the approved rule's real pilot`, () => {
    const {config, m} = mechanic(key);
    for (const level of config.levels) {
      const world = m.reset(level), {seen, api} = feedback();
      for (let frame = 0; frame < 20000 && seen.awards < m.goal(level); frame++) {
        m.update(world, level, m.pilot(world, level), 1 / 60, api);
      }
      assert.equal(seen.awards, m.goal(level));
      assert.equal(seen.misses, 0);
      assert.equal(seen.resets, 0);
    }
  });
}

test('first catch needs a real move from middle to left; idling is not a success', () => {
  const {config, m} = mechanic('catch-birds'), level = config.levels[0];
  const world = m.reset(level), {seen, api} = feedback();
  const idle = {held: () => false, press: () => false};
  for (let frame = 0; frame < 450; frame++) m.update(world, level, idle, 1 / 60, api);
  assert.equal(world.x, 640);
  assert.equal(world.index, 0);
  assert.equal(seen.awards, 0);
  assert.equal(seen.misses, 1);
});

test('filling the first one-slot basket preserves exactly one counted bird', () => {
  const {config, m} = mechanic('catch-birds'), level = config.levels[0];
  const world = m.reset(level), {seen, api} = feedback();
  for (let frame = 0; frame < 600 && !seen.awards; frame++) {
    m.update(world, level, m.pilot(world, level), 1 / 60, api);
  }
  assert.equal(seen.awards, 1);
  assert.deepEqual(Array.from(world.fill), [1, 0]);
  assert.equal(world.index, 1);
  // The next falling target is on the right. The first result stays in the left bank.
  assert.equal(level.batches[world.index][1], 2);
  const fresh = m.reset(level);
  assert.deepEqual(Array.from(fresh.fill), [0, 0]);
  assert.equal(fresh.index, 0);
});

test('overflow is a real miss/reset and cannot count an extra success', () => {
  const {config, m} = mechanic('catch-birds'), level = config.levels[0];
  const world = m.reset(level), {seen, api} = feedback();
  Object.assign(world, {x: 930, side: 0, index: 1, fill: [1, 0], fall: .999, delay: 0});
  m.update(world, level, {held: () => false, press: () => false}, .02, api);
  assert.equal(seen.awards, 0);
  assert.equal(seen.misses, 1);
  assert.equal(seen.resets, 1);
  assert.deepEqual(Array.from(world.fill), [0, 0]);
});

test('first shape result is the real round item parked in its round dock', () => {
  const {config, m} = mechanic('shape-sort'), level = config.levels[0];
  const world = m.reset(level), {seen, api} = feedback();
  for (let frame = 0; frame < 600 && !seen.awards; frame++) {
    m.update(world, level, m.pilot(world, level), 1 / 60, api);
  }
  assert.equal(seen.awards, 1);
  assert.equal(world.state.items[0], -1 - (2 * level.map[0].length + 5));
  assert.equal(world.state.items[1], 3 * level.map[0].length + 3);
  assert.equal(level.items[0].token, 'ball');
  assert.equal(level.docks[0].group, 'round');
  assert.ok(m.reset(level).state.items.every(p => p >= 0));
});

test('recognizing the ball or pushing toward any dock is insufficient: wrong outline refuses it', () => {
  const {config, m} = mechanic('shape-sort'), level = config.levels[0];
  const world = m.reset(level), {seen, api} = feedback(), cols = level.map[0].length;
  // Legal open-floor positions put the ball immediately before the long dock.
  world.state = {p: 3 * cols + 3, items: [3 * cols + 4, 2 * cols + 3]};
  const before = Array.from(world.state.items);
  m.update(world, level, {held: key => key === 'right', press: () => false}, .02, api);
  assert.equal(seen.awards, 0);
  assert.equal(seen.misses, 1);
  assert.deepEqual(Array.from(world.state.items), before);
  assert.equal(world.wrongGroup, 'round');
});
