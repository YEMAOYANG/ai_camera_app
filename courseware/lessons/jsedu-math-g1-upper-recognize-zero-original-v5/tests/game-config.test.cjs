const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const noOp = () => {};
const controls = (...keys) => ({
  held: key => keys.includes(key),
  press: key => keys.includes(key),
});
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

function load(template, page) {
  const workspace = path.resolve(__dirname, '..');
  const kit = path.resolve(workspace, '../../kit/game_templates');
  let game;
  const K = { gameTemplates: {}, ready: noOp, game(value) { game = value; } };
  const Classic = {
    bot: controls,
    clamp,
    validToken: value => typeof value === 'string' || Number.isFinite(value),
    match: (left, right, level) => level.pairs.some(([a, b]) => a === left && b === right),
    create(config, mechanic) { return { config, mechanic }; },
  };
  const state = vm.createContext({ K, Classic });
  for (const file of [path.join(kit, template + '.js'), path.join(workspace, 'pages', page + '.js')]) {
    vm.runInContext(fs.readFileSync(file, 'utf8'), state);
  }
  return game;
}

function runLevels(game) {
  for (let pass = 0; pass < 2; pass++) {
    for (const level of game.config.levels) {
      const mechanic = game.mechanic;
      mechanic.validate(level);
      const world = mechanic.reset(level);
      const target = mechanic.goal(level);
      assert.equal(world.i, 0);
      let awards = 0;
      const feedback = {
        move: noOp, fx: noOp, jump: noOp, drop: noOp,
        lost: () => assert.fail('stock pilot made a miss'),
        award: () => awards++,
      };
      for (let t = 0; t < 2400 && world.i < target; t++) {
        mechanic.update(world, level, mechanic.pilot(world, level), 1 / 60, feedback);
      }
      assert.equal(world.i, target);
      assert.equal(awards, target);
    }
  }
}

test('magnetMarbles stock rules match an empty plate as a valid zero target in both passes', () => {
  const game = load('magnetMarbles', 'match');
  assert.equal(game.config.levels.length, 3);
  assert.ok(game.config.levels.some(level => level.queue.includes('N0') &&
    level.targets.some(t => t.value === 'Q0')));
  runLevels(game);
});

test('platformHop stock rules reset and follow the actual rightward route twice', () => {
  const game = load('platformHop', 'order');
  for (const level of game.config.levels) {
    assert.equal(level.startLabel, '0');
    assert.equal(level.route[0], 1);
    assert.equal(level.route.includes(0), false);
  }
  runLevels(game);
});
