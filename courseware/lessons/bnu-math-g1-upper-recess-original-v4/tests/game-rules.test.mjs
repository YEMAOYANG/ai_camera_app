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

test('八个计数物能在三关准确分进原版模板的两个篮子', () => {
  const stock = readKnownGame('share-eight', 'orchardCatch');
  for (const level of stock.config.levels) {
    assert.equal(level.batches.reduce((sum, [count]) => sum + count, 0), 8);
    assert.equal(level.capacity[0] + level.capacity[1], 8);
  }
  runStockPilot(stock, (world, level) => {
    assert.deepEqual(Array.from(world.fill), Array.from(level.capacity));
  });
});

test('三关的每个发射数都有唯一未使用的凑九伙伴，原版规则能完成', () => {
  const stock = readKnownGame('pair-nine', 'magnetMarbles');
  for (const level of stock.config.levels) {
    for (const n of level.queue) assert.equal(level.targets.filter(({value}) => n + value === 9).length, 1);
  }
  runStockPilot(stock, (world, level) => {
    assert.equal(world.i, level.queue.length);
    assert.equal(world.targets.filter(target => target.used).length, level.queue.length);
  });
});
