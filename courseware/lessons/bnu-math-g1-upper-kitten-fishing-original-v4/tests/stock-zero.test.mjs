import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
test('both approved game models complete all three levels twice via stock physics and pilot', () => {
  for (const [template, page, expected] of [
    ['magnetMarbles', 'match-bowls', [2, 2, 3]],
    ['sortingDepot', 'sorting-zero', [2, 2, 3]],
  ]) {
    const context = vm.createContext({K: {ready() {}, game(game) { this.current = game; }}});
    const run = (code) => vm.runInContext(code, context);
    const kit = '../../../kit/game_templates/';
    run(read(kit + 'classic.js'));
    run('Classic.create = (config, mechanics) => ({config, mechanics, draw() {}})');
    run(read(kit + template + '.js'));
    run(read('../pages/' + page + '.js'));
    const result = JSON.parse(run(`JSON.stringify((() => {
      const {config, mechanics} = K.current;
      config.levels.forEach(mechanics.validate);
      return [0, 1].map(() => config.levels.map(level => {
        const world = mechanics.reset(level);
        let hits = 0, misses = 0;
        const feedback = {move(){}, jump(){}, fx(){}, drop(){}, resetCheckpoint(){},
          award(){hits++;}, lost(){misses++;}};
        for (let i=0; i<5000 && hits<mechanics.goal(level); i++) {
          mechanics.update(world, level, mechanics.pilot(world, level, 1/60), 1/60, feedback);
        }
        return {hits, misses};
      }));
    })())`));
    assert.deepEqual(result, [expected, expected].map(pass => pass.map(hits => ({hits, misses: 0}))));
  }
});

test('film-free lesson treats empty as zero, keeps ruler start independently testable', () => {
  const lesson = JSON.parse(read('../lesson.json'));
  const items = lesson.scenes.find(row => row.type === 'quiz').questions;
  const chosen = id => {
    const item = items.find(q => q.id === id);
    return item.options[item.answer[0]].label;
  };
  assert.equal(chosen('empty-count'), '0');
  assert.equal(chosen('one-fish'), '1');
  assert.equal(chosen('ruler-first'), '0');
  assert.equal(chosen('ruler-second'), '1');
  assert.notEqual(items.find(q => q.id === 'ruler-first').visual.image, 'ruler');
});

test('enlarged readouts preserve empty fish boxes as real board items', () => {
  const make = (template, page) => {
    const context = vm.createContext({K: {ready(){}, game(){},
      gameTemplates: {[template]: () => ({draw(){}})}}});
    vm.runInContext(read('../pages/' + page + '.js'), context);
    return code => JSON.parse(vm.runInContext('JSON.stringify(' + code + ')', context));
  };
  const readMarble = make('magnetMarbles','match-bowls');
  const zero = readMarble("readingRows({targets:[],i:1,time:0,delay:0,x:640,y:534},config.levels[0])");
  assert.equal(zero[1][0].src, '__IMG:bowl-0__');
  const readDepot = make('sortingDepot','sorting-zero');
  const [active, trays] = readDepot("readingRows({state:{items:[-36,29]},ox:320,oy:140,s:90},config.levels[0])");
  assert.deepEqual(active.map(({src}) => src), ['__IMG:bowl-0__']);
  assert.deepEqual(trays.map(({src}) => src), ['__IMG:tray-2__','__IMG:tray-0__']);
});
