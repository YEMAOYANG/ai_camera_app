import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';
import {test} from 'node:test';

const lesson = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const kit = path.resolve(lesson, '../../kit/game_templates');
const read = (root, file) => fs.readFileSync(path.join(root, file), 'utf8');
const plain = value => JSON.parse(JSON.stringify(value));

function load(template, page) {
  let captured;
  const scope = vm.createContext({K: {
    ready() {},
    onState() {},
    $(id) {
      return {id, attributes: {}, getAttribute(key) {return this.attributes[key];},
        setAttribute(key, value) {this.attributes[key] = value;}};
    },
    game(game) {
      captured = {...game, followers: new Map(), follow(selector, locate) {
        this.followers.set(typeof selector === 'string' ? selector : selector.id, locate);
      }};
      return captured;
    }
  }});
  vm.runInContext(read(kit, 'classic.js'), scope);
  // Exercise the real template validate/reset/update/pilot logic with no browser UI.
  vm.runInContext('Classic.create = (config, rules) => ({config, rules, input: Classic.bot})', scope);
  vm.runInContext(read(kit, template + '.js'), scope);
  vm.runInContext(read(lesson, 'pages/' + page + '.js'), scope);
  captured.config.levels.forEach(captured.rules.validate);
  captured.applyState = state => scope.K.onState(state);
  return captured;
}

function play(game, level, drive, target = game.rules.goal(level)) {
  const state = game.rules.reset(level);
  const awards = [];
  const misses = [];
  const nothing = () => {};
  const fb = {award: (x, y) => awards.push([x, y]), lost: (x, y) => misses.push([x, y]),
    fx: nothing, resetCheckpoint: nothing, move: nothing, jump: nothing, drop: nothing};
  let tick = 0;
  for (; tick < 2800 && awards.length < target; tick++) {
    game.rules.update(state, level, drive(state, tick), 1 / 60, fb);
  }
  return {awards, misses, state, tick};
}

test('the number routes use the declared step until the final change of unit', () => {
  const game=load('platformHop','hop-along-counting-patterns');
  assert.deepEqual(plain(game.config.levels.map(l=>[l.startLabel,...l.route])),
    [[62,63,64,65],[47,52,57,62],[69,79,89,99,100]]);
  for(const level of game.config.levels){
    for(let round=0;round<2;round++){
      const done=play(game,level,world=>game.rules.pilot(world,level));
      assert.equal(done.awards.length,level.route.length);
      assert.equal(done.misses.length,0);
    }
  }
});

test('the six operations map to their exact quantities, and a wrong shot has no award',()=>{
  const game=load('magnetMarbles','aim-at-the-correct-result');
  const answer=new Map([['add-tens',82],['subtract-ones',63],['carry-one',43],
    ['borrow-one',57],['carry-zero',70],['borrow-two',48]]);
  for(const level of game.config.levels){
    assert.deepEqual(plain(level.pairs),Array.from(level.queue,key=>[key,answer.get(key)]));
    for(let round=0;round<2;round++){
      const done=play(game,level,world=>game.rules.pilot(world,level));
      assert.equal(done.awards.length,level.queue.length);
      assert.equal(done.misses.length,0);
    }
  }
  const wrong=play(game,game.config.levels[0],(_w,tick)=>game.input(...(tick===0?['action']:[])));
  assert.equal(wrong.awards.length,0);
  assert.equal(wrong.misses.length,1);
});

test('teacher demonstration replaces its input before the child starts a different problem',()=>{
  const game=load('magnetMarbles','aim-at-the-correct-result');
  const original=game.config.levels[0];
  game.applyState({demo:true});
  const demo=game.config.levels[0];
  game.rules.validate(demo);
  assert.deepEqual(plain(demo.queue),['demo-add']);
  assert.deepEqual(plain(demo.pairs),[['demo-add',58]]);
  const shown=play(game,demo,world=>game.rules.pilot(world,demo),1);
  assert.equal(shown.awards.length,1);
  game.applyState({demo:false});
  assert.equal(game.config.levels[0],original);
  assert.deepEqual(plain(game.config.levels[0].queue),['add-tens','subtract-ones']);
  assert.deepEqual(plain(game.config.cues[0].steps),['marble-one','marble-two']);
  const fresh=game.rules.reset(original);
  assert.equal(fresh.i,0);
  assert.equal(fresh.locked,null);
  assert.ok(fresh.targets.every(target=>!target.used));
});

