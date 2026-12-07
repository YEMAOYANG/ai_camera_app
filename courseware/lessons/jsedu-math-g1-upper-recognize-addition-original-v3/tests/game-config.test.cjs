const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const read = file => fs.readFileSync(path.resolve(__dirname, file), 'utf8');
const stock = file => read('../../../kit/game_templates/' + file);

function lessonGame(page, template) {
  const context = vm.createContext({
    document: {querySelector: () => ({style: {}}), body: {append() {}}},
    K: {ready() {}, game() {}, onState() {}}
  });
  vm.runInContext(stock('classic.js'), context);
  vm.runInContext('Classic.create = (config, mechanic) => { globalThis.stockGame = {config, mechanic}; return mechanic; };', context);
  vm.runInContext(stock(template + '.js'), context);
  vm.runInContext(read('../pages/' + page + '.js'), context);
  return {...context.stockGame, setState: context.K.onState};
}

function play(mechanic, level, want) {
  const world = mechanic.reset(level);
  let gains = 0;
  let misses = 0;
  const feedback = {
    award() { gains++; },
    lost() { misses++; mechanic.adapt(world, misses); },
    fx() {},
    jump() {},
    drop() {},
    move() {},
    toggle() {}
  };
  for (let frame = 0; frame < 8000 && gains < want; frame++) {
    const input = mechanic.pilot(world, level, 1 / 60);
    mechanic.update(world, level, input, 1 / 60, feedback);
  }
  assert.equal(gains, want);
  assert.equal(misses, 0);
  return world;
}

for (const [page, template] of [['tile','fallingTiles'], ['harvest','orchardCatch']]) {
  test(page + ' has a different worked example and clears all three practice levels twice', () => {
    const {config, mechanic, setState} = lessonGame(page, template);
    const practice = config.levels[0];
    setState({demo:true,level:1});
    const demonstration = config.levels[0];
    assert.notDeepEqual(demonstration, practice);
    mechanic.validate(demonstration, 0);
    const first = play(mechanic, demonstration, 1);
    if (page === 'harvest') assert.deepEqual([...first.fill], [3,0]);
    else assert.equal(first.board.at(-1).includes(2), false);

    setState({demo:false,level:1});
    assert.equal(config.levels[0], practice);
    assert.equal(config.levels.length, 3);
    for (let replay = 0; replay < 2; replay++) {
      for (const [index, level] of config.levels.entries()) {
        mechanic.validate(level,index);
        play(mechanic, level, mechanic.goal(level));
      }
    }
  });
}
