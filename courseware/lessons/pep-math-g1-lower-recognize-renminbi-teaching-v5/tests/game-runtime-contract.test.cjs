const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = path.resolve(__dirname, '..');
const kit = path.resolve(source, '../../kit/game_templates');

function actualConfiguration(page, template) {
  const captured = {};
  const element = {dataset: {}, style: {}, setAttribute() {}, append() {}};
  const K = {
    gameTemplates: {}, ready() {}, $: () => element,
    stage: () => ({append() {}}),
    game: () => ({follow() {}}),
  };
  const context = vm.createContext({K});
  vm.runInContext(fs.readFileSync(path.join(kit, 'classic.js'), 'utf8'), context);
  // Keep the real token and matching rules; only omit the browser UI mount.
  const classic = vm.runInContext('Classic', context);
  classic.create = (config, mechanics) => {
    config.levels.forEach((level, index) => mechanics.validate(level, index));
    captured.config = config;
    captured.mechanics = mechanics;
    return {};
  };
  vm.runInContext(fs.readFileSync(path.join(kit, template + '.js'), 'utf8'), context);
  vm.runInContext(fs.readFileSync(path.join(source, 'pages', page + '.js'), 'utf8'), context);
  if (page === 'aim-at-the-exchange') captured.money = vm.runInContext('({orders, groups})', context);
  return captured;
}

test('every money target and order satisfies the approved engine token contract', () => {
  const {config} = actualConfiguration('aim-at-the-exchange', 'magnetMarbles');
  assert.equal(config.levels.length, 3);
});

test('the teacher first demonstration really needs a direction before firing', () => {
  const {config, mechanics} = actualConfiguration('aim-at-the-exchange', 'magnetMarbles');
  const first = config.levels[0];
  const state = mechanics.reset(first);
  const input = mechanics.pilot(state, first);
  assert.equal(input.press('action'), false);
  assert.ok(input.held('left') || input.held('right'));
});

test('the same approved steering and collision rules complete the teacher first action', () => {
  const {config, mechanics} = actualConfiguration('aim-at-the-exchange', 'magnetMarbles');
  const first = config.levels[0], state = mechanics.reset(first);
  let turns = 0, launches = 0, awards = 0, misses = 0;
  const feedback = {
    move() {}, jump() {}, fx() {}, drop() {},
    award() { awards++; }, lost() { misses++; },
  };
  for (let frame = 0; frame < 60 * 30 && awards === 0; frame++) {
    const input = mechanics.pilot(state, first);
    if (input.held('left') || input.held('right')) turns++;
    if (input.press('action')) launches++;
    mechanics.update(state, first, input, 1 / 60, feedback);
  }
  assert.ok(turns > 0);
  assert.ok(launches > 0);
  assert.equal(awards, 1);
  assert.equal(misses, 0);
  assert.equal(state.locked.value, 'bundle-six-yuan');
  assert.ok(state.time < 30);
});

test('the readable money labels agree with every individual denomination in the registered pictures', () => {
  const {money} = actualConfiguration('aim-at-the-exchange', 'magnetMarbles');
  const layouts = JSON.parse(fs.readFileSync(path.join(source, 'art-source/money-layouts.json')));
  for (const entry of [...Object.values(money.orders), ...Object.values(money.groups)]) {
    const image = /^__IMG:([^_]+)__$/.exec(entry.image)[1];
    const spec = layouts[image];
    assert.deepEqual(Array.from(entry.tokens || entry.amounts), spec.tokens || spec.amounts, image);
  }
});

test('teacher handoff waits for the first result before returning a clear first level to the child', () => {
  const lesson = JSON.parse(fs.readFileSync(path.join(source, 'lesson.json')));
  for (const scene of lesson.scenes.filter(scene => scene.type === 'interactive')) {
    const release = scene.script.find(beat => beat.setState?.pause === false && beat.setState.demo === undefined);
    assert.equal(release.waitForDemoResult, true, scene.key);
    const handoff = scene.script.find(beat => beat.setState?.demo === false);
    assert.deepEqual(handoff.setState, {demo:false, level:1, pause:false});
  }
});
