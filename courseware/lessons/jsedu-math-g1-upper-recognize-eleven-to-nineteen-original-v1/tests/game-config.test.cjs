const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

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
