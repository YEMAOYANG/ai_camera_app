const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const lesson = path.resolve(__dirname, '..');
const templates = path.resolve(lesson, '../../kit/game_templates');
const read = file => fs.readFileSync(file, 'utf8');
const scenes = JSON.parse(read(path.join(lesson, 'lesson.json'))).scenes;
const dt = 1 / 60;

function game(template, page) {
  const context = vm.createContext({K: {ready() {}, game() {}}});
  vm.runInContext(read(path.join(templates, 'classic.js')), context);
  vm.runInContext('globalThis.capture = {...Classic, create(config, engine) {globalThis.game = {config, engine}; return {};}}', context);
  vm.runInContext(read(path.join(templates, template + '.js')).replace(/=\s*Classic;/, '=capture;'), context);
  vm.runInContext(read(path.join(lesson, 'pages', page + '.js')), context);
  return context.game;
}

function start(engine, level) {
  engine.validate(level);
  const result = {world: engine.reset(level), awarded: 0, misses: 0, resetCheckpoints: 0};
  const feedback = {
    fx() {}, move() {}, drop() {}, jump() {},
    award() { result.awarded++; },
    lost() { result.misses++; engine.adapt(result.world, result.misses); },
    resetCheckpoint() { result.resetCheckpoints++; },
  };
  return {result, tick: input => engine.update(result.world, level, input, dt, feedback)};
}

function input(...keys) {
  return {held: key => keys.includes(key), press: key => keys.includes(key)};
}

for (const [template, page] of [['sortingDepot', 'sort-shape-pieces'], ['fallingTiles', 'match-turned-shapes']]) {
  test(page + ' binds exact recorded cue targets and completes all three levels twice', () => {
    const {config, engine} = game(template, page);
    const scene = scenes.find(item => item.key === page);
    assert.equal(config.levels.length, 3);
    const cues = config.cues.flatMap(level => Object.values(level).flat());
    assert.deepEqual([...new Set(cues)].sort(), Object.keys(scene.gameAudio).sort());
    for (const action of Object.values(scene.gameAudio)) {
      const index = action.lastIndexOf('-');
      const line = scenes.find(item => item.key === action.slice(0, index)).script[Number(action.slice(index + 1)) - 1];
      assert.ok(line.say);
    }
    for (let replay = 0; replay < 2; replay++) {
      for (const level of config.levels) {
        const {result, tick} = start(engine, level);
        const target = engine.goal(level);
        for (let frame = 0; frame < 6000 && result.awarded < target; frame++) {
          tick(engine.pilot(result.world, level, dt));
        }
        assert.equal(result.awarded, target);
    
      }
    }
  });
}


test('falling matches depend on shape classes and exclude arithmetic totals', () => {
  const {config} = game('fallingTiles','match-turned-shapes');
  const kind = token => token.replace('-turned','');
  for (const level of config.levels) {
    assert.equal(level.total,undefined);
    for (const [falling,bottom] of level.pairs) assert.equal(kind(falling),kind(bottom));
    for (const token of level.pieces) assert.ok(level.pairs.some(([first])=>first===token));
  }
});
