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
    K: {ready() {}, game() {}}
  });
  vm.runInContext(stock("classic.js") + String.fromCharCode(10) + "Classic.create = (config, mechanic) => { globalThis.stockGame = {config, mechanic}; return mechanic; };", context);
  vm.runInContext(stock(template + '.js'), context);
  vm.runInContext(read('../pages/' + page + '.js'), context);
  return context.stockGame;
}

for (const [page, template] of [['snake','compareSnake'], ['marbles','magnetMarbles']]) {
  test(page + ' uses stock simulation to complete all configured levels twice', () => {
    const {config, mechanic} = lessonGame(page, template);
    assert.equal(config.levels.length, 3);
    for (let repeat = 0; repeat < 2; repeat++) {
      for (const [index, level] of config.levels.entries()) {
        mechanic.validate(level, index);
        const world = mechanic.reset(level);
        let progress = 0;
        let losses = 0;
        const feedback = {
          award() { progress++; },
          lost() { losses++; mechanic.adapt(world, losses); },
          fx() {}, jump() {},
          move() {}
        };
        for (let frame = 0; frame < 8000 && progress < mechanic.goal(level); frame++) {
          const input = mechanic.pilot(world, level, 1 / 60);
          mechanic.update(world, level, input, 1 / 60, feedback);
        }
        assert.equal(progress, mechanic.goal(level), 'all real rule objectives on level ' + (index + 1));
        assert.equal(losses, 0, 'autopilot completes without misses on level ' + (index + 1));
      }
    }
  });
}
