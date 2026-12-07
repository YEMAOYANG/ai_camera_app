const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const root = path.resolve(__dirname, '../../../..');
const dt = 1 / 60;

function prepare() {
  let activity, config, rules;
  const Classic = {
    validToken: value => typeof value === 'string' && value.length > 0 || Number.isFinite(value),
    bot: (...keys) => ({press: key => keys.includes(key), held: key => keys.includes(key)}),
    create(data, mechanic) {
      config = data;
      rules = mechanic;
      return {
        reset(game, index) {
          const level = data.levels[index];
          game.data = {level, w: rules.reset(level), progress: 0};
        },
        update(game, delta) {
          const {level, w} = game.data;
          rules.update(w, level, rules.pilot(w, level, delta), delta, {
            award() { game.data.progress++; },
            lost() { throw Error('unexpected miss in stock autopilot'); },
            fx() {}, move() {},
          });
        },
        draw() {},
      };
    },
  };
  const canvas = {getContext: () => ({clearRect() {}})};
  const context = vm.createContext({
    K: {gameTemplates: {}, ready() {}, game(game) { activity = game; }},
    Classic, document: {querySelector: () => canvas, body: {append() {}}}, Image: class {},
    window: {innerWidth: 640, innerHeight: 300},
  });
  for (const script of [
    path.join(root, 'courseware/kit/game_templates/compareSnake.js'),
    path.resolve(__dirname, '../pages/harvest-samples.js'),
  ]) vm.runInContext(fs.readFileSync(script, 'utf8'), context);
  const rows = vm.runInContext('evidenceRows', context);
  const completed = () => vm.runInContext('completed', context);
  return {activity, config, rules, rows, completed};
}

test('current evidence uses the current reference and exact candidates', () => {
  const {activity, config, rules, rows} = prepare();
  for (const [index, level] of config.levels.entries()) {
    rules.validate(level, index);
    for (let repetition = 0; repetition < 2; repetition++) {
      const game = {};
      activity.reset(game, index);
      let roundsSeen = 0;
      for (let tick = 0; tick < 5400 && game.data.progress < rules.goal(level); tick++) {
        const {w} = game.data;
        if (w.round === roundsSeen) {
          const data = rows(w);
          const actual = new Map(level.rounds[roundsSeen].foods.map(([x, y, value]) => [x + 10 * y, value]));
          assert.equal(data.length, actual.size);
          for (const row of data) {
            assert.equal(row.candidate, actual.get(row.position));
            assert.equal(row.reference, w.ref);
            assert.equal(row.tilt, Math.sign(row.candidate - row.reference));
          }
          roundsSeen++;
        }
        activity.update(game, dt);
      }
      assert.equal(game.data.progress, rules.goal(level));
      assert.equal(roundsSeen, rules.goal(level));
    }
  }
});

test('the retained teacher result comes from the prior pair after the real bite', () => {
  const {activity, config, rules, completed} = prepare();
  const game = {};
  rules.validate(config.levels[0], 0);
  activity.reset(game, 0);
  assert.equal(completed(), null);
  for (let tick = 0; tick < 600 && game.data.progress === 0; tick++) activity.update(game, dt);
  assert.equal(game.data.progress, 1);
  const result = completed();
  assert.equal(result.reference, 2);
  assert.equal(result.candidate, game.data.w.ref);
  assert.equal(result.position, game.data.w.body[0]);
  assert.equal(result.tilt, 1);
  activity.reset(game, 0);
  assert.equal(completed(), null);
});
