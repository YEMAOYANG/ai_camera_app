import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = new URL('../', import.meta.url);
const kit = new URL('../../kit/game_templates/', source);
const lesson = JSON.parse(readFileSync(new URL('lesson.json', source), 'utf8'));

function load(page, template) {
  let config;
  let rules;
  const K = { gameTemplates: {}, ready() {}, game() {} };
  const vmContext = vm.createContext({ K, Image: class {}, observe: (data, methods) => { config = data; rules = methods; } });
  vm.runInContext(readFileSync(new URL('classic.js', kit), 'utf8'), vmContext);
  vm.runInContext('const createGame = Classic.create; Classic.create = (options, rules) => { observe(options, rules); return createGame(options, rules); };', vmContext);
  vm.runInContext(readFileSync(new URL(template + '.js', kit), 'utf8'), vmContext);
  vm.runInContext(readFileSync(new URL('pages/' + page + '.js', source), 'utf8'), vmContext);
  const scene = lesson.scenes.find(s => s.key === page);
  assert.equal(config.levels.length, 3);
  for (const cue of config.cues.flatMap(c => [c.goal, c.hint, c.hint2, c.praise, ...(c.steps ?? [])])) {
    const id = scene.gameAudio[cue];
    assert.ok(id?.startsWith(page + '-'));
    assert.ok(scene.script[Number(id.slice(page.length + 1)) - 1].say);
  }
  return { config, rules, project: (name, world, level) =>
    JSON.parse(JSON.stringify(vm.runInContext(name, vmContext)(world, level))) };
}

test('每关都有两组等量空位，首关三朵再补一朵', () => {
  const { config } = load('fill-the-flower-rings', 'orchardCatch');
  const first = config.levels[0];
  assert.deepEqual(Array.from(first.capacity), [4, 4]);
  assert.equal(first.batches[0][0] + first.batches[2][0], 4);
  for (const level of config.levels) {
    assert.equal(level.capacity[0], level.capacity[1]);
    const total = level.batches.reduce((sum, [size]) => sum + size, 0);
    assert.equal(total, level.capacity[0] + level.capacity[1]);
    assert.equal(level.batches[1][1] !== level.batches[0][1], true);
  }
});

test('三关运送口令仅取圆圆的物品，取货与交付语音分别绑定', () => {
  const { config } = load('deliver-the-round-goods', 'listenDelivery');
  const pickups = new Map([['ball', 'get-ball'], ['orange', 'get-orange']]);
  for (const [index, level] of config.levels.entries()) {
    const expected = level.orders.flatMap(([object, flag]) => {
      assert.ok(pickups.has(object));
      assert.ok(level.pickup.some(([id]) => id === 'box' || id === 'book'));
      return [pickups.get(object), flag.replace('flag-', 'send-')];
    });
    assert.deepEqual(Array.from(config.cues[index].steps), Array.from(expected));
  }
});

test('首关自动讲解后停在可讲的真实规则状态', () => {
  function modelFirst(page, template) {
    const { config, rules } = load(page, template);
    const level = config.levels[0];
    const world = rules.reset(level);
    let awards = 0;
    const feedback = {
      award() { awards++; }, fx() {}, move() {}, drop() {},
      lost() { assert.fail('首个讲解动作不应错过目标'); },
    };
    for (let step = 0; step < 350 && awards === 0; step++) {
      const controls = rules.pilot(world, level, .02);
      rules.update(world, level, controls, .02, feedback);
    }
    assert.equal(awards, 1);
    return world;
  }
  const flowers = modelFirst('fill-the-flower-rings', 'orchardCatch');
  assert.deepEqual(Array.from(flowers.fill), [3, 0]);
  const cargo = modelFirst('deliver-the-round-goods', 'listenDelivery');
  assert.equal(cargo.carried, 'ball');
  assert.equal(cargo.delivered.size, 0);
});

test('小屏图示只反映当前花朵数量、站点位置和已拿货物', () => {
  const flowers = load('fill-the-flower-rings', 'orchardCatch');
  const ringLevel = flowers.config.levels[0];
  assert.deepEqual(flowers.project('flowerRailState', {fill: [0, 0], index: 0}, ringLevel),
                   [[4, 0], [4, 0], [3, 3]]);
  assert.deepEqual(flowers.project('flowerRailState', {fill: [3, 0], index: 1}, ringLevel),
                   [[4, 3], [4, 0], [4, 4]]);
  assert.deepEqual(flowers.project('flowerRailState', {fill: [4, 4], index: 3}, ringLevel),
                   [[4, 4], [4, 4], [0, 0]]);

  const delivery = load('deliver-the-round-goods', 'listenDelivery');
  const level = delivery.config.levels[2];
  const projection = delivery.project('cargoRailState', {carried: 'ball'}, level);
  assert.deepEqual(projection.goods.map(({token}) => token), ['orange', 'box', 'ball', 'book']);
  assert.equal(level.orders[0][0], 'ball');
  assert.deepEqual(projection.flags.map(({token}) => token), ['flag-blue', 'flag-green', 'flag-yellow']);
  assert.equal(projection.carried, 'ball');
  assert.equal(delivery.project('cargoRailState', {carried: null}, level).carried, null);
});
