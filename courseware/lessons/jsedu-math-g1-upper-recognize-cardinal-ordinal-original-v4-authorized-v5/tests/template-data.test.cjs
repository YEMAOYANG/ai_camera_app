const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

function loadGame(template, page) {
  const source = path.resolve(__dirname, '..');
  const kit = path.resolve(source, '../../kit/game_templates');
  let game;
  const K = { gameTemplates: {}, ready() {}, game(config) { game = config; } };
  const Classic = {
    ease: (value, target, dt, rate = 14) => target + (value - target) * Math.exp(-dt * rate),
    validToken: value => typeof value === 'string' || Number.isInteger(value),
    bot: (...keys) => ({ held: key => keys.includes(key), press: key => keys.includes(key) }),
    create(config, mechanic) {
      config.levels.forEach(mechanic.validate);
      return { config, mechanic };
    },
  };
  vm.runInNewContext(fs.readFileSync(path.join(kit, template + '.js'), 'utf8') + '\n' +
    fs.readFileSync(path.join(source, 'pages', page + '.js'), 'utf8'), { K, Classic });
  return game;
}

const depot = loadGame('sortingDepot', 'p03');
const truck = loadGame('listenDelivery', 'p05');
const blank = () => {};
const feedback = (award, lost) => ({move: blank, fx: blank, drop: blank, jump: blank, award, lost});
const action = key => ({held: name => name === key, press: name => name === key});

test('depot colors do not encode total; each group is the drawn dot count', () => {
  for (const {items, docks} of depot.config.levels) {
    for (const item of items) assert.equal(item.token, 'dots-' + item.group);
    for (const dock of docks) assert.equal(dock.sample, 'dock-' + dock.group);
  }
  const level = depot.config.levels[0];
  const world = depot.mechanic.reset(level);
  let misses = 0;
  depot.mechanic.update(world, level, action('right'), .4,
                        feedback(() => assert.fail('different dots accepted'), () => misses++));
  assert.equal(misses, 1);
  assert.equal(world.state.items[0], 22);
});

test('delivery order is an actual ordinal among stations, counting from marked sides', () => {
  for (const level of truck.config.levels) {
    const selection = [level.pickup, level.drop].map((row, i) => {
      const ordered = level.starts[i] === 'left' ? row : row.slice().reverse();
      return ordered[level.rank[i] - 1][0];
    });
    assert.equal(selection.join('/'), level.orders[0].join('/'));
  }
  const level = truck.config.levels[0];
  const world = truck.mechanic.reset(level);
  let mistakes = 0;
  const fb = feedback(() => assert.fail('wrong delivery station scored'), () => mistakes++);
  truck.mechanic.update(world, level, action('left'), .4, fb);
  for (let i = 0; i < 2; i++) truck.mechanic.update(world, level, action('left'), .4, fb);
  truck.mechanic.update(world, level, action('action'), .4, fb);
  assert.equal(world.col, 1);
  assert.equal(world.carried, null);
  assert.equal(world.order, 0);
  assert.equal(mistakes, 1);
});

test('stock controls and physics clear all six levels twice', () => {
  for (const {config, mechanic} of [depot, truck]) {
    for (const level of config.levels) {
      for (let repeat = 0; repeat < 2; repeat++) {
        let awarded = 0;
        const world = mechanic.reset(level);
        const fb = feedback(() => awarded++, blank);
        const dt = 1 / 60;
        for (let tick = 0; tick < 9000 && awarded < mechanic.goal(level); tick++) {
          mechanic.update(world, level, mechanic.pilot(world, level, dt), dt, fb);
        }
        assert.equal(awarded, mechanic.goal(level));
      }
    }
  }
});

test('trusted 640 input recipe distinguishes two errors from first successful action', () => {
  const traces = [
    {game: depot, keys: 'right right up right down left down right right right', committed: world => world.state.items[0] === -35},
    {game: truck, keys: 'left left left action action right right right action', committed: world => world.carried === 'goods-2'},
  ];
  for (const {game, keys, committed} of traces) {
    const level = game.config.levels[0];
    const world = game.mechanic.reset(level);
    let errors = 0, successes = 0;
    const fb = feedback(() => successes++, () => {
      errors++;
      game.mechanic.adapt(world, errors);
    });
    for (const key of keys.split(' ')) {
      game.mechanic.update(world, level, action(key), 1 / 60, fb);
      for (let tick = 0; tick < 33; tick++) {
        game.mechanic.update(world, level, action(null), 1 / 60, fb);
      }
    }
    assert.equal(errors, 2);
    assert.equal(successes, 1);
    assert.ok(committed(world));
  }
});
