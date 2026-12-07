const assert=require('node:assert/strict');
const test=require('node:test');
const fs=require('node:fs');
const path=require('node:path');
const {boatViewModel,boatViewLayout,boatBodyLengthView,boatLengthFocus,boatSnakeTeachingTargets}=require('../pages/visuals.js');
const root=path.resolve(__dirname,'..');
const board={x:118,y:36.375,w:212,h:119.25},viewport={w:448,h:192};
const controls=[{x:6,y:44,w:48,h:48},{x:6,y:100,w:48,h:48},
  {x:338,y:16,w:48,h:48},{x:394,y:16,w:48,h:48},{x:338,y:72,w:48,h:48},
  {x:394,y:72,w:48,h:48},{x:338,y:128,w:48,h:48}];
function project(body,state='play'){
  const g={state,data:{w:{body,previous:body,round:state==='play'?0:1,ref:state==='play'?'shape-moon':'shape-boat',
    model:{rounds:[{foods:new Map([[36,'shape-boat'],[47,'shape-disc']])}]}},level:{}}};
  Object.defineProperty(g.data,'progress',{get(){throw Error('a counter is not body evidence');}});
  const model=boatViewModel('snake',g),layout=boatViewLayout(board,viewport,model.top.length+1,0,controls);
  return {g,model,layout,view:boatBodyLengthView('snake',g,board,viewport,controls),
    focus:boatLengthFocus('snake',g,board,viewport,controls)};
}
test('the comparison focus covers every displayed fixed-unit part in both actual poses',()=>{
  for(const [body,state]of [[[55,54],'play'],[[36,35,45],'between']]){
    const x=project(body,state),targets=boatSnakeTeachingTargets(x.model,x.layout,x.focus);
    const focus=targets['boat-body-length-view'];
    assert.equal(x.focus.mode,'fixed-unit-body-view');assert.equal(x.view.unit,32);
    assert.deepEqual(focus,{x:x.view.bounds.x,y:x.view.bounds.y,w:body.length*32,h:32});
    for(let i=0;i<body.length;i++)assert.ok(x.view.bounds.x+i*32>=focus.x&&x.view.bounds.x+(i+1)*32<=focus.x+focus.w);
    assert.notDeepEqual(focus,targets['boat-shape-player']);assert.notDeepEqual(focus,board);
    assert.equal(targets['boat-shape-player'].w,48);
  }
});
test('growth changes the occupied length by32px, then a real body reset restores the first box',()=>{
  const before=project([55,54]),after=project([36,35,45],'between'),reset=project([55,54]);
  assert.equal(after.focus.bounds.w-before.focus.bounds.w,32);
  assert.equal(after.focus.bounds.x,before.focus.bounds.x);
  assert.deepEqual(reset.focus.bounds,before.focus.bounds);
});
test('the moon sentence still points at the actual rightmost moon card and the boat sentence at the boat',()=>{
  const x=project([55,54]),targets=boatSnakeTeachingTargets(x.model,x.layout,x.focus);
  const visible=[...x.model.top,x.model.reference];
  assert.equal(visible.at(-1),'shape-moon');
  assert.deepEqual(targets['boat-shape-reference'],x.layout.top[visible.indexOf('shape-moon')]);
  assert.deepEqual(targets['boat-shape-first'],x.layout.top[visible.indexOf('shape-boat')]);
  assert.notDeepEqual(targets['boat-shape-reference'],targets['boat-shape-player']);
  const scene=JSON.parse(fs.readFileSync(path.join(root,'lesson.json'))).scenes.find(s=>s.key==='p06');
  assert.equal(scene.script[1].highlight,'#boat-shape-reference');assert.ok(scene.script[2].say.includes('右边这张弯月卡'));
  assert.equal(scene.script[7].waitForDemoResult,true);
  assert.equal(scene.script[8].highlight,'#boat-body-length-view');
  assert.ok(scene.script[9].say.includes('身体变长了'));
});
test('an obstructed compact length view fails closed instead of pointing at the48px mirror',()=>{
  const x=project([55,54]);
  assert.equal(boatLengthFocus('snake',x.g,board,viewport,[...controls,{x:118,y:158,w:64,h:32}]),null);
});
test('a large view focuses only the actual world body, never the whole canvas',()=>{
  const x=project([36,35,45],'between'),large={x:0,y:0,w:1000,h:562.5};
  const focus=boatLengthFocus('snake',x.g,large,{w:1280,h:720},[]);
  assert.equal(focus.mode,'actual-world-body');assert.notDeepEqual(focus.bounds,large);
  for(const cell of x.g.data.w.body){const px=(194+(cell%10+.5)*80)/1280*large.w,py=(96+(Math.floor(cell/10)+.5)*80)/720*large.h;
    assert.ok(px>=focus.bounds.x&&px<=focus.bounds.x+focus.bounds.w&&py>=focus.bounds.y&&py<=focus.bounds.y+focus.bounds.h);}
});
test('the approved template configurations remain unchanged',()=>{
  const baseline=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/approved-template-data.json')));
  for(const [page,name]of [['shape-snake','compareSnake'],['phrase-delivery','listenDelivery']]){
    const js=fs.readFileSync(path.join(root,'pages',page+'.js'),'utf8');
    const start=js.indexOf('K.gameTemplates.'+name+'(')+('K.gameTemplates.'+name+'(').length,text=js.slice(start),end=text.lastIndexOf('\n}');
    assert.deepEqual(JSON.parse(text.slice(0,end+2)),baseline[page].configuration);
  }
});
