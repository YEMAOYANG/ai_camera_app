import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import vm from 'node:vm';

const root = new URL('../', import.meta.url);
const kit = new URL('../../../kit/game_templates/', import.meta.url);
const read = (from, file) => readFileSync(new URL(file, from), 'utf8');
const lesson = () => JSON.parse(read(root, 'lesson.json'));
const noop = () => {};
const input = button => ({press: key => key === button, held: () => false});

function load(page, template) {
  const context = vm.createContext({
    Image: class {},
    document: {querySelector: () => ({getContext: () => ({})}), body: {append: noop}},
    K: {ready: noop, game(config) { context.game = config; }},
  });
  vm.runInContext(read(kit, 'classic.js'), context);
  vm.runInContext(read(kit, template + '.js'), context);
  const source = '{' + read(root, 'pages/' + page + '.js') + '\n}';
  vm.runInContext(source, context);
  assert.equal(context.game.levels, 3);
  vm.runInContext('Classic.create = (config, rules) => ({config, rules, draw(){}})', context);
  vm.runInContext(source, context);
  return context.game;
}

function counter() {
  const events = {points:0, misses:0, turns:0, move:noop, fx:noop, drop:noop,
    jump: () => events.turns++, award: () => events.points++, lost: () => events.misses++};
  return events;
}

test('the native stock judge clears all six authored levels twice', () => {
  for (const [page,template] of [['block-sorting','sortingDepot'],['fit-paper','shapeBridge']]) {
    const {rules,config} = load(page,template);
    for (let pass=0;pass<2;pass++) {
      config.levels.forEach((level,index) => {
        rules.validate(level,index);
        const events=counter();
        const world=rules.reset(level,index);
        for (let tick=0;tick<3900&&events.points<rules.goal(level);tick++) {
          rules.update(world,level,rules.pilot(world,level,1/60),1/60,events);
        }
        assert.equal(events.points,rules.goal(level));
        assert.equal(events.misses,0);
      });
    }
    const script = lesson().scenes.find(scene=>scene.key===page);
    for (const cue of Object.values(config.cues[0])){
      const offset=Number(script.gameAudio[cue].slice(page.length+1));
      assert.ok(script.script[offset-1].say);
    }
  }
});

test('a cart cannot park a rectangular block in the cylinder bay', () => {
  const {rules,config}=load('block-sorting','sortingDepot');
  const first=config.levels[0];
  rules.validate(first,0);
  const world=rules.reset(first,0);
  const events=counter();
  for (const arrow of ['right','up','right','down','left','down','right','right']) {
    rules.update(world,first,input(arrow),.5,events);
  }
  assert.equal(events.misses,1);
  assert.equal(events.points,0);
  assert.equal(world.wrongGroup,'rect');
  assert.equal(world.state.items[0],28);
});

test('rotation plus precise slot alignment admits the piece, mismatched drop does not', () => {
  const {rules,config}=load('fit-paper','shapeBridge');
  const first=config.levels[0];
  rules.validate(first,0);
  const world=rules.reset(first,0);
  const events=counter();
  rules.update(world,first,input('action'),.016,events);
  assert.deepEqual([events.misses,events.points,world.index],[1,0,0]);
  rules.update(world,first,input(),.56,events);
  for (const action of ['up','left','action']) rules.update(world,first,input(action),.016,events);
  assert.deepEqual([events.misses,events.turns,events.points,world.index],[1,1,1,1]);
  assert.equal(world.filled.has(0),true);
});
