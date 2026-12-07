import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import vm from 'node:vm';

const source = new URL('../', import.meta.url);
const kit = new URL('../../../kit/game_templates/', import.meta.url);
const read = (root, path) => readFileSync(new URL(path, root), 'utf8');
const noop = () => {};
const lesson = JSON.parse(read(source, 'lesson.json'));

function load(page, template) {
  const world = vm.createContext({
    Image: class {},
    document: {querySelector: () => ({querySelector: () => ({}), querySelectorAll: () => [], getContext: () => ({})}),
      body: {append: noop}},
    K: {ready: noop, game(result) { world.game = result; }},
  });
  vm.runInContext(read(kit, 'classic.js'), world);
  vm.runInContext(read(kit, template + '.js'), world);
  const script = '{' + read(source, 'pages/' + page + '.js') + '\n}';
  vm.runInContext(script, world);
  assert.equal(world.game.levels, 3);
  vm.runInContext('Classic.create = (config, rules) => ({config, rules, draw(){}})', world);
  vm.runInContext(script, world);
  return world.game;
}

function play({rules}, level, index) {
  rules.validate(level, index);
  const world = rules.reset(level, index);
  let wins = 0;
  let misses = 0;
  const events = {move:noop, drop:noop, fx:noop, award() { wins++; }, lost() { misses++; }};
  for (let i = 0; i < 3600 && wins < rules.goal(level); i++) {
    rules.update(world, level, rules.pilot(world, level, 1/60), 1/60, events);
  }
  assert.equal(wins, rules.goal(level));
  assert.equal(misses, 0);
}

function press(key) {
  return {press: name => name === key, held: () => false};
}

test('both real stock game rules clear three levels twice and all voice cues resolve', () => {
  for (const [page, template] of [['tower-choice','wordBubbles'], ['height-route','compareSnake']]) {
    const game = load(page, template);
    for (let pass = 0; pass < 2; pass++) game.config.levels.forEach((level, i) => play(game, level, i));
    const scene = lesson.scenes.find(s => s.key === page);
    for (const group of game.config.cues) {
      for (const cue of Object.values(group).flat()) {
        const index = Number(scene.gameAudio[cue]?.slice(page.length + 1));
        assert.ok(scene.script[index - 1]?.say, cue);
      }
    }
  }
});

test('wrong material or lower tower produces lost without an award or advance', () => {
  const result = () => ({move:noop, drop:noop, fx:noop, errors:0, points:0,
    lost() { this.errors++; }, award() { this.points++; }});
  // Use closures since the stock callbacks are callable through their receivers.
  const bubble = load('tower-choice','wordBubbles');
  const level = bubble.config.levels[0];
  const boat = bubble.rules.reset(level, 0);
  const badShot = result();
  boat.x = 795; // The wrong picture in a non-drifting opening round.
  bubble.rules.update(boat, level, press('action'), .50, badShot);
  assert.equal(boat.round, 0);
  assert.equal(badShot.errors, 1);
  assert.equal(badShot.points, 0);

  const snake = load('height-route','compareSnake');
  const route = snake.config.levels[0];
  snake.rules.validate(route, 0);
  const player = snake.rules.reset(route, 0);
  const wrongTower = result();
  // The cell immediately left of the initial head is occupied. Turn right,
  // then use the row above it to reach the lower tower from the right.
  for (const direction of ['right','up','up','left','left','left','down']) {
    snake.rules.update(player, route, press(direction), 1, wrongTower);
  }
  assert.equal(player.round, 0);
  assert.equal(wrongTower.errors, 1);
  assert.equal(wrongTower.points, 0);
});
