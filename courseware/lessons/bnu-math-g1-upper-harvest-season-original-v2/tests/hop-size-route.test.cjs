const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

function preparation() {
  const course = path.resolve(__dirname, '..');
  let config, game;
  const bot = (...keys) => ({press: key => keys.includes(key), held: key => keys.includes(key)});
  const K = {ready() {}, gameTemplates: {}, game(mechanic) { game = mechanic; }};
  const Classic = {create(data, mechanic) { config = data; return mechanic; }, bot};
  const context = vm.createContext({K, Classic});
  for (const file of [
    path.resolve(course, '../../kit/game_templates/platformHop.js'),
    path.join(course, 'pages/harvest-hop.js'),
  ]) vm.runInContext(fs.readFileSync(file, 'utf8'), context);
  return {config, game, bot, markers: vm.runInContext('railEntries', context)};
}

test('size selects the landing when another platform is a physically reachable first jump', () => {
  const {config, game, bot} = preparation();
  const distractors = ['medium', 'small', 'medium'];
  for (const [index, level] of config.levels.entries()) {
    game.validate(level, index);
    assert.equal(level.prompt, null, 'exact next fruit must not be displayed as a separate answer');
    assert.ok(level.platforms.slice(1, -1).some((p, i) => p[0] > level.platforms[i + 2][0]), 'landings must not form a trivial straight route');
    for (let run = 0; run < 2; run++) {
      const world = game.reset(level);
      let earned = 0;
      const feedback = {award() { earned++; }, lost() {}, jump() {}, fx() {}, move() {}};
      for (let t = 0; t < 600 && earned < level.route.length; t++) {
        game.update(world, level, game.pilot(world, level, 1 / 60), 1 / 60, feedback);
      }
      assert.equal(earned, level.route.length);
    }
    const world = game.reset(level);
    const wrong = level.platforms.find(p => p[3] === distractors[index]);
    let landed;
    const feedback = {
      award() { landed = {key: world.platform[3], accepted: true}; },
      lost() { landed = {key: world.platform?.[3], accepted: false}; },
      jump() {}, fx() {}, move() {},
    };
    for (let t = 0; t < 120 && !landed; t++) {
      const dx = wrong[0] + wrong[2] / 2 - world.x;
      const action = t === 0 ? ['action'] : [];
      const direction = Math.abs(dx) > 5 ? [dx < 0 ? 'left' : 'right'] : [];
      game.update(world, level, bot(...action, ...direction), 1 / 60, feedback);
    }
    assert.deepEqual(landed, {key: distractors[index], accepted: false});
    assert.equal(world.i, 0);
  }
});


test('rail cards use only visible positions and accepted stock visits', () => {
  const {config, game, markers} = preparation();
  const level = config.levels[0];
  const world = game.reset(level);
  const before = markers(world, level);
  assert.equal(before.length, level.platforms.length - 1);
  assert.ok(before.every(entry => entry.visited === false));
  for (const entry of before) {
    const [left, top, width] = level.platforms.find(platform => platform[3] === entry.token);
    assert.equal(entry.x, left + width / 2);
    assert.equal(entry.y, top + 21);
  }
  let earned = 0;
  const feedback = {award() { earned++; }, lost() {}, jump() {}, fx() {}, move() {}};
  for (let tick = 0; tick < 600 && earned === 0; tick++) {
    game.update(world, level, game.pilot(world, level), 1 / 60, feedback);
  }
  assert.equal(earned, 1);
  assert.deepEqual(Array.from(markers(world, level).filter(e => e.visited), e => e.token), ['large']);
});
