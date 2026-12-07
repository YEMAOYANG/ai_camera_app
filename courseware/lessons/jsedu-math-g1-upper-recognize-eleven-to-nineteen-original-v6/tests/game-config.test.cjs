const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const lesson = require('../lesson.json');

function loadGame(page, template) {
  const read = file => fs.readFileSync(path.resolve(__dirname, file), 'utf8');
  const context = vm.createContext({
    document: {querySelector: () => ({style:{}}), body: {append() {}}},
    K: {ready() {}, game() {}, onState() {}}
  });
  const kit = '../../../kit/game_templates/';
  vm.runInContext(read(kit+'classic.js') +
    '\nClassic.create=(config,mechanic)=>{globalThis.stockGame={config,mechanic};return mechanic;};',context);
  vm.runInContext(read(kit+template+'.js'),context);
  vm.runInContext(read('../pages/'+page+'.js'),context);
  return { ...context.stockGame, setState: context.K.onState };
}

for (const [page,template] of [['quantity','magnetMarbles'],['order','platformHop']]) {
  test(page+' completes all three real levels twice and its distinct demonstration',()=>{
    const {config,mechanic,setState}=loadGame(page,template);
    function playLevel(level,stopAt){
      mechanic.validate(level);
      const world=mechanic.reset(level);
      let progress=0;
      let misses=0;
      const feedback={
        award(){progress++;},lost(){misses++;mechanic.adapt(world,misses);},
        fx(){},move(){},jump(){},drop(){}
      };
      for(let frame=0;frame<8500&&progress<stopAt;frame++){
        const input=mechanic.pilot(world,level,1/60);
        mechanic.update(world,level,input,1/60,feedback);
      }
      assert.equal(progress,stopAt);
      assert.equal(misses,0);
      return world;
    }
    const learner=config.levels[0];
    assert.equal(config.levels.length,3);
    for(let run=0;run<2;run++){
      for(const level of config.levels)playLevel(level,mechanic.goal(level));
    }
    setState({demo:true,level:1,pause:true});
    const teacher=config.levels[0];
    assert.notEqual(teacher,learner);
    const world=playLevel(teacher,1);
    if(page==='quantity'){
      assert.equal(teacher.queue[0],13);
      assert.equal(world.targets.find(p=>p.value===13).used,true);
    }else{
      assert.equal(teacher.startLabel,'base-11');
      assert.equal(world.checkpoint[3],12);
      assert.equal(learner.startLabel,'base-14');
    }
    setState({demo:false,level:1,pause:false});
    assert.equal(config.levels[0],learner);
  });
}


test('every requested audible learner cue resolves to an enrolled speech in its game', () => {
  for (const [sceneId, page, template] of [['p12', 'quantity', 'magnetMarbles'], ['p13', 'order', 'platformHop']]) {
    const scene = lesson.scenes.find(({key}) => key === sceneId);
    const {config} = loadGame(page, template);
    assert.equal(scene.gameAudioVersion, 2);
    for (const [index, level] of config.levels.entries()) {
      const cues = config.cues[index];
      if (level.queue) {
        assert.deepEqual(Array.from(cues.steps), Array.from(level.queue, count => 'heard-' + count));
        assert.equal(cues.goal, cues.steps[0]);
      } else {
        assert.equal(cues.goal, level.startLabel);
      }
      for (const cue of new Set([cues.goal, ...Array.from(cues.steps || []), cues.hint, cues.hint2, cues.praise])) {
        const actionId = scene.gameAudio[cue];
        assert.ok(actionId, `${sceneId} level ${index + 1} cue ${cue} is missing`);
        const indexOfSpeech = Number(actionId.slice(sceneId.length + 1)) - 1;
        assert.equal(actionId, `${sceneId}-${indexOfSpeech + 1}`);
        assert.ok(scene.script[indexOfSpeech]?.say?.trim(), `${cue} must bind recorded speech`);
      }
    }
  }
  const quantity = lesson.scenes.find(({key}) => key === 'p12');
  assert.equal(quantity.gameAudio['heard-13'], 'p12-22');
  assert.equal(quantity.script[21].say, '请找表示十三的点卡。');
  assert.ok(!Object.values(quantity.gameAudio).includes('p12-3'));
  assert.equal(quantity.script[2].say, '先听我说十三。十三里面有一个十，还有三个一。');
});
