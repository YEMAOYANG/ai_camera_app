import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = new URL('../', import.meta.url);
const kit = new URL('../../kit/game_templates/', source);
const load = path => readFileSync(path, 'utf8');
const lesson = JSON.parse(load(new URL('lesson.json', source)));

function readKnownGame(page, template) {
  let config, rules;
  const K = { gameTemplates: {}, ready() {}, game() {} };
  const vmContext = vm.createContext({
    K, Image: class {},
    observe(options, implementation) { config = options; rules = implementation; },
  });
  vm.runInContext(load(new URL('classic.js', kit)), vmContext);
  vm.runInContext(`const originalCreate = Classic.create;
    Classic.create = (options, impl) => {
      observe(options, impl);
      return originalCreate(options, impl);
    };`, vmContext);
  vm.runInContext(load(new URL(template + '.js', kit)), vmContext);
  vm.runInContext(load(new URL('pages/' + page + '.js', source)), vmContext);
  const scene = lesson.scenes.find(item => item.key === page);
  assert.equal(config.levels.length, 3);
  assert.equal(scene.gameAudioVersion, 2);
  for (const cue of config.cues.flatMap(item => [item.goal, item.hint, item.hint2, item.praise, ...(item.steps ?? [])])) {
    const id = scene.gameAudio[cue];
    assert.ok(id?.startsWith(page + '-'), cue);
    assert.ok(scene.script[Number(id.slice(page.length + 1)) - 1].say, cue);
  }
  return { config, rules };
}

function runStockPilot({ config, rules }, checkWorld) {
  for (let trial = 0; trial < 2; trial++) {
    for (const level of config.levels) {
      const world = rules.reset(level);
      let progress = 0;
      let errors = 0;
      const feedback = {
        award() { progress++; }, lost() { errors++; },
        fx() {}, drop() {}, jump() {}, move() {}, resetCheckpoint() { progress = 0; },
      };
      const goal = rules.goal(level);
      for (let frame = 0; frame < 5000 && progress < goal; frame++) {
        rules.update(world, level, rules.pilot(world, level, .02), .02, feedback);
      }
      assert.equal(errors, 0);
      assert.equal(progress, goal);
      checkWorld(world, level);
    }
  }
}

test('公共接取模板规则两遍按顺序凑足十枚蛋', () => {
  const stock = readKnownGame('catch-ten', 'orchardCatch');
  runStockPilot(stock, (world, level) => {
    assert.deepEqual(Array.from(world.fill), Array.from(level.capacity));
    assert.equal(world.fill[0] + world.fill[1], 10);
  });
});

test('公共迷宫模板规则两遍按口令顺数和倒数过关', () => {
  const stock = readKnownGame('follow-the-number-path', 'bubbleMaze');
  const digits = { A: 8, B: 9, C: 10, D: 7 };
  for (const [i, level] of stock.config.levels.entries()) {
    const values = Array.from(level.route, char => digits[char]);
    assert.ok(values.slice(1).every((n, index) => n - values[index] === (i === 0 ? 1 : -1)));
  }
  runStockPilot(stock, (world, level) => assert.equal(world.i, level.route.length + 1));
});
