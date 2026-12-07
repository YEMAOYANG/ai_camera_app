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
const clocks = require('../asset-source/clock-specs.json');

test('depot distinguishes accurate half-hour positions from the same clock left on the hour mark', () => {
  for (const level of depot.config.levels) {
    const [good, bad] = level.items;
    const [correct] = clocks[good.token];
    const [incorrect] = clocks[bad.token];
    assert.deepEqual(correct.slice(0, 3), incorrect.slice(0, 3));
    assert.equal(correct[1], 30);
    assert.equal(correct[3], false);
    assert.equal(incorrect[3], true);
    assert.equal(good.group, 'accurate');
    assert.equal(bad.group, 'revise');
    assert.deepEqual(Array.from(level.docks, dock => dock.sample), ['correct-dock', 'review-dock']);
  }
});

test('maze orders depicted parts of the day and the stock HUD does not expose each next picture', () => {
  for (const level of route.config.levels) {
    const markers = Array.from(level.route, token => {
      const key = route.config.art.icons[token].match(/__IMG:(.+)__/)[1];
      return clocks[key][0][2];
    });
    assert.deepEqual(markers, ['rise', 'high', 'night']);
    assert.equal(level.listenOnly, true);
  }
  const first = route.config.levels[0];
  const [morning, ,night] = Array.from(first.route, token =>
    clocks[route.config.art.icons[token].match(/__IMG:(.+)__/)[1]][0]);
  assert.deepEqual(morning.slice(0,2), night.slice(0,2));
});

test('both approved pilots traverse all six levels twice without invalid actions', () => {
  const ignore = () => {};
  for (const {config, mechanic} of [depot, route]) {
    for (const level of config.levels) {
      for (let repeat = 0; repeat < 2; repeat++) {
        const world = mechanic.reset(level);
        let awards = 0;
        const feedback = { fx: ignore, move: ignore, drop: ignore, jump: ignore,
          award: () => { awards += 1; }, lost: () => assert.fail('pilot made a wrong selection') };
        for (let i = 0; i < 9000 && awards < mechanic.goal(level); i++) {
          const dt = 1/60;
          mechanic.update(world, level, mechanic.pilot(world, level, dt), dt, feedback);
        }
        assert.equal(awards, mechanic.goal(level));
      }
    }
  }
});

test('a wrong dock or premature time card marks a real miss without granting progress', () => {
  const ignore = () => {};
  for (const [{config, mechanic}, moves] of [[depot, 3], [route, 2]]) {
    const level = config.levels[0];
    const world = mechanic.reset(level);
    let losses = 0;
    const feedback = {fx: ignore, move: ignore, drop: ignore, jump: ignore,
      award: () => assert.fail('wrong decision granted progress'), lost: () => { losses += 1; }};
    for (let i = 0; i < moves; i++) {
      mechanic.update(world, level, ClassicMoveRight, level.step + .01, feedback);
    }
    assert.equal(losses, 1);
  }
});

const ClassicMoveRight = {held: key => key === 'right', press: key => key === 'right'};

test('geometry places the short half-hour hand strictly between its two hour marks', () => {
  const file = path.join(__dirname, '../asset-source/clock-9-30.svg');
  const svg = fs.readFileSync(file, 'utf8');
  const [short, long] = Array.from(svg.matchAll(/<line x1="([^"]+)" y1="([^"]+)" x2="([^"]+)" y2="([^"]+)"/g),
    row => row.slice(1).map(Number));
  assert.ok(short[2] < short[0] && short[3] < short[1]);
  assert.ok(Math.abs(long[0] - long[2]) < 1e-9 && long[3] > long[1]);
  assert.ok(Math.hypot(short[0] - short[2], short[1] - short[3]) < Math.abs(long[3] - long[1]));
});
