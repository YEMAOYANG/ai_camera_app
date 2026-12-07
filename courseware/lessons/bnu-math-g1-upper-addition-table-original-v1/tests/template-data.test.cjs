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
const route = loadGame('bubbleMaze', 'p05');

test('sorting assigns each expression by its total, with a distinct other total per round', () => {
  for (const level of depot.config.levels) {
    assert.notEqual(level.docks[0].group, level.docks[1].group);
    for (const item of level.items) {
      const [a,b] = item.token.split('-').slice(1).map(Number);
      const group = 'sum-' + (a+b);
      assert.equal(item.group, group);
      assert.ok(level.docks.some(d => d.group === group && d.sample === 'number-' + (a+b)));
    }
  }
});

test('each maze route holds the total while the addends change in opposite steps', () => {
  for (const level of route.config.levels) {
    const pairs = Array.from(level.route, token => {
      assert.notEqual(token, 'E');
      return route.config.art.icons[token].match(/add-(\d+)-(\d+)/).slice(1).map(Number);
    });
    for (let i = 1; i < pairs.length; i++) {
      assert.equal(pairs[i][0], pairs[i-1][0]-1);
      assert.equal(pairs[i][1], pairs[i-1][1]+1);
    }
  }
});

test('both approved pilots clear all rounds twice from a fresh state', () => {
  const ignore = () => {};
  for (const { config, mechanic } of [depot, route]) {
    for (const level of config.levels) {
      for (let attempt = 0; attempt < 2; attempt++) {
        const world = mechanic.reset(level);
        let wins = 0;
        const feedback = { fx: ignore, move: ignore, drop: ignore, jump: ignore,
          award: () => { wins++; }, lost: () => assert.fail('pilot missed') };
        for (let i = 0; i < 9000 && wins < mechanic.goal(level); i++) {
          const dt = 1/60;
          mechanic.update(world, level, mechanic.pilot(world, level, dt), dt, feedback);
        }
        assert.equal(wins, mechanic.goal(level));
      }
    }
  }
});

test('triangle contains all 66 ordered facts and the three pictured directions preserve proper values', () => {
  const diagrams = require('../asset-source/math-diagram-plan.json');
  const full = diagrams['full-addition-facts'];
  const covered = new Set();
  full.rows.forEach((row, y) => row.forEach((pair, x) => {
    if (pair === null) {
      assert.ok(full.columnsDescending[x] < y);
      return;
    }
    assert.equal(pair[1], y);
    assert.equal(pair[0] + pair[1], full.columnsDescending[x]);
    assert.ok(!covered.has(pair.join('+')));
    covered.add(pair.join('+'));
  }));
  assert.equal(covered.size, 66);
  const directions = diagrams['table-three-directions'];
  for (const [name, delta] of [['vertical',[-1,1]],['right',[-1,0]],['downLeft',[0,1]]]) {
    directions[name].slice(1).forEach((next, index) => {
      const before = directions[name][index];
      assert.deepEqual(next.map((n,i) => n - before[i]), delta);
    });
  }
  assert.deepEqual(diagrams['same-column-six'].orderedPairs,
    Array.from({length:7}, (_, n) => [6-n,n]));
});
