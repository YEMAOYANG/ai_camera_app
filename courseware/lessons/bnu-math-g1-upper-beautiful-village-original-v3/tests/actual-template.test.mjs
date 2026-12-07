import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
test('stock first dart matches 3 and the neutral projection tracks board state', () => {
  const context = vm.createContext({ K: {ready() {}, game() {}} });
  const run = code => vm.runInContext(code, context);
  const kit = '../../../kit/game_templates/';
  run(read(kit + 'classic.js'));
  run('Classic.create = (config, mechanics) => ({config, mechanics, draw() {}})');
  run(read(kit + 'magnetMarbles.js'));
  run(read('../pages/pair-quantity.js'));
  const result = JSON.parse(run(`JSON.stringify((() => {
    const {mechanics, config} = activity;
    config.levels.forEach(mechanics.validate);
    const first = config.levels[0];
    const world = mechanics.reset(first);
    const initial = readingRows(world, first);
    let awards = 0, misses = 0;
    const feedback = {fx(){}, jump(){}, award(){awards++;}, lost(){misses++;}};
    for (let step=0; step<52; step++) {
      mechanics.update(world, first, {held:()=>false, press:key=>step===0 && key==='action'}, 1/60, feedback);
    }
    return {controls: mechanics.controls, initial, after: readingRows(world,first),
      hits: awards, misses, count: world.i, confirmed: world.locked?.value};
  })())`));
  assert.deepEqual(result.controls, ['left', 'right', ['action', '↟', '发射弹珠']]);
  assert.deepEqual(result.initial[0].map(x => x.id), ['digit-4', 'digit-3', 'digit-5']);
  assert.deepEqual(result.initial[1].map(x => x.src), ['__IMG:count-3__']);
  assert.equal(result.hits, 1);
  assert.equal(result.misses, 0);
  assert.equal(result.confirmed, 'digit-3');
  assert.equal(result.count, 1);
  assert.deepEqual(result.after[0].map(x => x.id), ['digit-4', 'digit-5']);
  assert.deepEqual(result.after[1], []);
});
