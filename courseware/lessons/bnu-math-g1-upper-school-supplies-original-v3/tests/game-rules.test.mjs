import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import vm from 'node:vm';

const source = new URL('../', import.meta.url);
const kit = new URL('../../../kit/game_templates/', import.meta.url);
const loadText = (root, file) => readFileSync(new URL(file, root), 'utf8');
const lesson = JSON.parse(loadText(source, 'lesson.json'));
const noop = () => {};

function game(page, engine) {
  const panel = {};
  const context = vm.createContext({
    Image: class {},
    document: {body: {append: node => assert.equal(node, panel)}, querySelector: () => panel},
    K: {ready: noop, game(result) { context.result = result; }},
  });
  const script = '{' + loadText(source, 'pages/' + page + '.js') + '\n}';
  vm.runInContext(loadText(kit, 'classic.js'), context);
  vm.runInContext(loadText(kit, engine + '.js'), context);
  vm.runInContext(script, context);
  assert.equal(context.result.levels, 3);
  vm.runInContext('Classic.create = (config, rules) => ({config, rules, draw(){}})', context);
  vm.runInContext(script, context);
  return context.result;
}

function play(rules, level, index) {
  rules.validate(level, index);
  const world = rules.reset(level, index);
  let progress = 0;
  let misses = 0;
  const feedback = {move:noop, fx:noop, drop:noop, jump:noop,
    award() { progress++; }, lost() { misses++; }};
  for (let frame=0; frame<3600 && progress<rules.goal(level); frame++) {
    const input=rules.pilot(world,level,1/60);
    rules.update(world,level,input,1/60,feedback);
  }
  assert.equal(misses,0, JSON.stringify({index, level, progress}));
  assert.equal(progress,rules.goal(level));
}

test('both approved rules clear three levels twice', () => {
  for (const [page,engine] of [['supply-match','fallingTiles'],['number-hop','platformHop']]) {
    const {config,rules}=game(page,engine);
    for (let pass=0;pass<2;pass++) config.levels.forEach((level,index)=>play(rules,level,index));
    const scene=lesson.scenes.find(s=>s.key===page);
    for (const cue of Object.values(config.cues[0])) {
      const index=Number(scene.gameAudio[cue]?.slice(page.length+1));
      assert.ok(scene.script[index-1]?.say,cue);
    }
  }
});

test('one-to-one symbol matches and routes hold for all supplied levels', () => {
  const tiles=game('supply-match','fallingTiles');
  const numbers=game('number-hop','platformHop');
  for (const level of tiles.config.levels) {
    for (const [dots,n] of level.pairs) assert.equal(n,dots.slice(5));
  }
  for (const level of numbers.config.levels) {
    for (let i=1;i<level.route.length;i++) assert.equal(level.route[i]-level.route[i-1],1);
    assert.equal(level.route.at(-1),9);
    assert.equal(level.prompt,null);
  }
});
