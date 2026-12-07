const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const lesson = require('../lesson.json');
const root = path.join(__dirname, '..');
const dt = 1/60;
const inputs = (...keys) => ({press: key => keys.includes(key), held: key => keys.includes(key)});

function load(template, source) {
  let activity;
  const K = {gameTemplates: {},ready(){},game(value){activity=value; return {follow(){}};}};
  const Classic = {
    bot:inputs,create:(config,rules)=>({config,rules}),ease:(_,next)=>next,
    validToken:value=>typeof value==='string'&&value.trim().length>0,
    clamp:(n,min,max)=>Math.min(max,Math.max(min,n)),
    match:(a,b,level)=>Boolean(level.matches(a,b)),
  };
  const context=vm.createContext({K,Classic});
  for(const file of [`../../kit/game_templates/${template}.js`,`pages/${source}.js`]) {
    vm.runInContext(fs.readFileSync(path.join(root,file),'utf8'),context);
  }
  const script=lesson.scenes.find(scene=>scene.key===source);
  function speech(cue) {
    const action=script.gameAudio[cue];
    assert.ok(action,cue);
    return script.script[Number(action.split('-').at(-1))-1].say;
  }
  return {...activity,speech};
}

function createRun(activity,index,override) {
  const rules=activity.rules;
  const level=override??activity.config.levels[index];
  rules.validate(level,index);
  const world=rules.reset(level);
  const outcome={wins:0,misses:0};
  function step(input=inputs(),delta=dt) {
    rules.update(world,level,input,delta,{
      award(){outcome.wins++;},
      lost(){outcome.misses++;rules.adapt(world,outcome.misses);},
      fx(){},move(){},drop(){},jump(){},resetCheckpoint(){},
    });
  }
  function finish() {
    for(let i=0;i<3600 && outcome.wins<rules.goal(level);i++) step(rules.pilot(world,level,dt));
    assert.equal(outcome.wins,rules.goal(level));
    assert.equal(outcome.misses,0);
  }
  return {world,level,outcome,step,finish};
}

test('classification really refuses the wrong-side push and only shows two parts once parked',()=>{
  const game=load('sortingDepot','riddle-depot');
  const {depot}=require('../pages/riddle-depot.js');
  const pair=[['禾','火','秋'],['亻','木','休'],['日','月','明']];
  for(const [idx,level] of game.config.levels.entries()) {
    assert.deepEqual([...level.items.map(item=>item.token),level.result],pair[idx]);
    assert.ok(level.docks[0].x<level.docks[1].x);
    const run=createRun(game,idx);
    assert.deepEqual(Array.from(depot(run.world,level),x=>x.placed),[false,false]);
    if(idx===0) {
      run.step(inputs('right'),.32);
      assert.deepEqual(Array.from(depot(run.world,level),x=>x.placed),[true,false]);
      assert.equal(run.outcome.wins,1);
    }
    run.finish();
    assert.deepEqual(Array.from(depot(run.world,level),x=>x.placed),[true,true]);
  }
  const wrong=createRun(game,0);
  const path=['up','right','right','right','down','down','left','left','left',
    'up','up','right','down','left','down','right','right','right'];
  for(const key of path) wrong.step(inputs(key),.32);
  assert.equal(wrong.outcome.misses,1);
  assert.equal(wrong.outcome.wins,0);
  assert.deepEqual(Array.from(depot(wrong.world,wrong.level),x=>x.placed),[false,false]);
  for(const key of ['right','down','right','up','left','left','up','up','right','right','right','down','left']) wrong.step(inputs(key),.32);
  assert.equal(wrong.outcome.misses,2);
  assert.equal(wrong.outcome.wins,1);
  assert.deepEqual(Array.from(depot(wrong.world,wrong.level),x=>x.placed),[true,false]);
});

test('collision distinguishes the two 青 clues and each completed pairing stays bound to actual world',()=>{
  const game=load('magnetMarbles','qing-marbles');
  const {marble}=require('../pages/qing-marbles.js');
  const first=createRun(game,0);
  assert.equal(marble(first.world,first.level),null);
  // Test a real engine collision with the wrong context card before the first goal.
  Object.assign(first.world,{air:true,x:815,y:230,vy:-400,vx:0});
  first.step();
  assert.deepEqual(first.outcome,{wins:0,misses:1});
  assert.equal(marble(first.world,first.level),null);
  const touch=createRun(game,0);
  for(let i=0;i<18;i++) touch.step(inputs('right'));
  for(let shot=0;shot<2;shot++) {
    touch.step(inputs('action'));
    for(let i=0;i<102;i++) touch.step();
  }
  assert.deepEqual(touch.outcome,{wins:0,misses:2});
  for(let i=0;i<18;i++) touch.step(inputs('left'));
  touch.step(inputs('action'));
  for(let i=0;i<102;i++) touch.step();
  assert.deepEqual(touch.outcome,{wins:1,misses:2});
  assert.equal(marble(touch.world,touch.level).result,'请');
  const actual=createRun(game,0);
  actual.step(inputs('action'));
  for(let i=0;i<90&&!actual.outcome.wins;i++) actual.step();
  assert.deepEqual(marble(actual.world,actual.level),{left:'讠',right:'青-request',result:'请'});
  for(const [idx,level] of game.config.levels.entries()) {
    assert.equal(game.config.cues[idx].steps.length,level.queue.length);
    game.config.cues[idx].steps.forEach(cue=>assert.ok(game.speech(cue).length>12));
    createRun(game,idx).finish();
  }
});

test('V1 measured narrow layout reserves both touch rails and readable game cards',()=>{
  const {railLayout,depotRail}=require('../pages/riddle-depot.js');
  const {marbleRail}=require('../pages/qing-marbles.js');
  const board={x:118,y:36.375,width:212,height:119.25};
  const buttons=[
    {x:6,y:44,w:48,h:48},{x:6,y:100,w:48,h:48},
    {x:338,y:16,w:48,h:48},{x:394,y:16,w:48,h:48},
    {x:338,y:72,w:48,h:48},{x:394,y:72,w:48,h:48},{x:338,y:128,w:48,h:48},
  ];
  const layout=railLayout(board,448,192,buttons,[true,true,false,false]);
  assert.ok(layout);
  for(const card of layout.cards.slice(0,2)){assert.equal(card.w,70);assert.equal(card.h,55);}
  assert.equal(layout.result.h,32);
  assert.ok(layout.result.x >= Math.max(...layout.cards.map(card=>card.x+card.w))+4);
  const narrowButtons=buttons.map(button=>button.x>300?{...button,x:button.x-100}:button);
  for(const photos of [[true,true,false,false],[false,true,true,false],[false,false,false,false]]) {
    const narrow=railLayout({x:118,y:62,width:112,height:63},348,192,narrowButtons,photos);
    assert.ok(narrow);
    assert.ok(narrow.result.w>=146);
    for(const box of [...narrow.cards,narrow.result]) {
      for(const hit of narrowButtons) assert.ok(box.x+box.w<=hit.x||hit.x+hit.w<=box.x||box.y+box.h<=hit.y||hit.y+hit.h<=box.y);
    }
  }
  for(const box of [...layout.cards,layout.result]) {
    for(const hit of buttons) assert.ok(box.x+box.w<=hit.x||hit.x+hit.w<=box.x||box.y+box.h<=hit.y||hit.y+hit.h<=box.y);
  }

  const sorting=load('sortingDepot','riddle-depot');
  const deposit=createRun(sorting,0);
  assert.equal(depotRail(deposit.world,deposit.level).status,'左 □　右 □');
  deposit.step(inputs('right'),.32);
  assert.equal(depotRail(deposit.world,deposit.level).status,'左 禾　右 □');
  deposit.finish();
  assert.equal(depotRail(deposit.world,deposit.level).status,'禾＋火→秋');

  const magnet=load('magnetMarbles','qing-marbles');
  const shot=createRun(magnet,0);
  const before=marbleRail(shot.world,shot.level);
  assert.equal(before.status,'弹珠 讠');
  assert.equal(before.cards.filter(card=>card.label==='青'&&card.image).length,2);
  shot.step(inputs('action'));
  for(let i=0;i<90&&!shot.outcome.wins;i++) shot.step();
  assert.equal(marbleRail(shot.world,shot.level).status,'讠＋青→请');
  assert.equal(marbleRail(createRun(magnet,0).world,shot.level).status,'弹珠 讠');
});
