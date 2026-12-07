import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';

const lesson = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repository = path.resolve(lesson, '../../..');

function load(page, template) {
  let captured;
  const context = vm.createContext({
    Image: class {async decode() {}},
    K: {ready() {}, errs: [], gameTemplates: {}, draw: {circle() {}}, game() {}},
    Classic: {
      box() {}, text() {}, sprite() {}, token() {},
      center: (x, y, w, h) => ({x: x - w / 2, y: y - h / 2, w, h}),
      clamp: (value, low, high) => Math.max(low, Math.min(value, high)),
      bot() {},
      validToken: value => typeof value === 'string' && value.length > 0 && value.length <= 18,
      match: (left, right, level) => level.pairs.some(([a, b]) => left === a && right === b),
      create(config, model) {
        config.levels.forEach(model.validate);
        captured = {config, model};
        return {draw() {}, setup() {}};
      }
    }
  });
  const engine = fs.readFileSync(path.join(repository, 'courseware/kit/game_templates', template + '.js'), 'utf8');
  vm.runInContext(engine, context);
  const source = fs.readFileSync(path.join(lesson, 'pages', page + '.js'), 'utf8');
  vm.runInContext(source, context);
  return captured;
}

const passive = {press: () => false, held: () => false};

test('accepted count game always has one target for the pictured count', () => {
  const {config, model} = load('number-marbles', 'magnetMarbles');
  assert.equal(config.levels.length, 3);
  assert.equal(config.stepVoiceLead, true);
  for (const level of config.levels) {
    assert.doesNotThrow(() => model.validate(level));
    for (const pictures of level.queue) {
      const exact = level.targets.filter(target => level.pairs.some(([left, right]) =>
        left === pictures && right === target.value));
      assert.equal(exact.length, 1);
      assert.equal(exact[0].value.replace('number-', ''), pictures.replace('count-', ''));
    }
  }
});

test('accepted marbles stock collision accepts the matching glyph and rejects the other', () => {
  const {config, model} = load('number-marbles', 'magnetMarbles');
  const level = config.levels[0];
  for (const target of level.targets) {
    const world = model.reset(level);
    Object.assign(world, {x: target.x, y: 230, vx: 0, vy: -20, air: true});
    let points = 0;
    let misses = 0;
    const feedback = {award() {points++;}, lost() {misses++;}, drop() {}, fx() {}};
    model.update(world, level, passive, 0.1, feedback);
    const correct = target.value === 'number-two';
    assert.equal(points, correct ? 1 : 0);
    assert.equal(misses, correct ? 0 : 1);
    assert.equal(world.i, correct ? 1 : 0);
  }
});

test('a courier leg scores only at the requested layer relative to the current flag', () => {
  const {config, model} = load('relative-courier', 'windCourier');
  const heights = [213, 350, 487];
  assert.equal(config.levels.length, 3);
  for (const level of config.levels) {
    assert.doesNotThrow(() => model.validate(level));
    for (const [index, leg] of level.legs.entries()) {
      for (const [layer, height] of heights.entries()) {
        const world = model.reset();
        Object.assign(world, {x: 930, y: height, i: index});
        let points = 0;
        let misses = 0;
        const feedback = {award() {points++;}, lost() {misses++;}};
        model.update(world, level, passive, 0.01, feedback);
        const correct = layer === leg.ref + leg.shift;
        assert.equal(points, correct ? 1 : 0);
        assert.equal(misses, correct ? 0 : 1);
        assert.equal(world.i, correct ? index + 1 : index);
      }
    }
  }
});

test('both teacher demos show one result before handing a clean round to the child', () => {
  const {scenes} = JSON.parse(fs.readFileSync(path.join(lesson, 'lesson.json'), 'utf8'));
  for (const scene of scenes.filter(row => row.type === 'interactive')) {
    assert.deepEqual(scene.script[0].setState, {demo: true, pause: true, level: 1});
    const result = scene.script.findIndex(row => row.waitForDemoResult);
    const handoff = scene.script.findIndex(row => row.setState?.demo === false);
    assert.ok(result > 0 && handoff > result + 1);
    assert.equal(scene.script[result].setState.pause, false);
    assert.equal(scene.script[handoff].setState.level, 1);
    for (const id of Object.values(scene.gameAudio)) {
      const item = scene.script[Number(id.split('-').at(-1)) - 1];
      assert.ok(item?.say, id);
    }
  }
});
