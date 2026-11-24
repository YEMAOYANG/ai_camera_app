const assert=require('node:assert/strict');
const test=require('node:test');
const fs=require('node:fs');
const path=require('node:path');
const {boatViewModel,boatViewLayout,boatActorRegion}=require('../pages/visuals.js');
const source=path.resolve(__dirname,'..');

test('approved game data is identical to the preceding rule configuration',()=>{
  for(const [page,name]of[['shape-snake','compareSnake'],['phrase-delivery','listenDelivery']]){
    const read=folder=>{
      const js=fs.readFileSync(path.join(folder,'pages',page+'.js'),'utf8');
      const start=js.indexOf('K.gameTemplates.'+name+'(')+('K.gameTemplates.'+name+'(').length;
      const text=js.slice(start),end=text.lastIndexOf('\n}');
      return JSON.parse(text.slice(0,end+2));
    };
    const baseline=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/approved-template-data.json'),'utf8'));
    assert.deepEqual(read(source),baseline[page].configuration);
  }
});

test('snake gallery includes every current candidate rather than selecting the answer',()=>{
  const world={model:{rounds:[{foods:new Map([[36,'shape-boat'],[47,'shape-disc']])}]},round:0,ref:'shape-moon'};
  const game={state:'play',data:{w:world,level:{}}};
  const before=world.model.rounds[0].foods;
  const model=boatViewModel('snake',game);
  assert.deepEqual(model.top,['shape-boat','shape-disc']);
  assert.equal(model.reference,'shape-moon');assert.equal(world.model.rounds[0].foods,before);
  game.state='between';world.round=1;world.ref='shape-boat';
  assert.deepEqual(boatViewModel('snake',game).top,[]);
  assert.equal(boatViewModel('snake',game).reference,'shape-boat');
});

test('delivery shows all real stations and only the real carried object without reading orders',()=>{
  const level={};Object.defineProperty(level,'orders',{get(){throw Error('answer-oracle access');}});
  const w={goods:new Map([['blue',7],['red',1],['cap',4]]),recipients:new Map([['rabbit',7],['cat',1],['turtle',4]]),carried:null};
  const g={state:'play',data:{w,level}};
  assert.deepEqual(boatViewModel('delivery',g),{top:['cat','turtle','rabbit'],bottom:['red','cap','blue'],reference:null,held:null});
  w.carried='blue';assert.equal(boatViewModel('delivery',g).held,'blue');
  w.carried=null;assert.equal(boatViewModel('delivery',g).held,null);
});

const board={x:118,y:36.375,w:212,h:119.25};
const viewport={w:448,h:192};
const controls=[{x:6,y:44,w:48,h:48},{x:6,y:100,w:48,h:48},
  {x:338,y:16,w:48,h:48},{x:394,y:16,w:48,h:48},{x:338,y:72,w:48,h:48},
  {x:394,y:72,w:48,h:48},{x:338,y:128,w:48,h:48}];
test('measured minimum uses free bands and keeps all cards outside every control',()=>{
  const layout=boatViewLayout(board,viewport,4,3,controls);assert.ok(layout);
  assert.ok(layout.top.every(r=>r.w===32&&r.h===32));
  assert.equal(layout.actor.w,48);
  for(const r of [...layout.top,...layout.bottom,layout.actor,layout.held]){
    assert.ok(r.x>=0&&r.y>=0&&r.x+r.w<=448&&r.y+r.h<=192);
    assert.ok(controls.every(c=>r.x+r.w<=c.x||r.x>=c.x+c.w||r.y+r.h<=c.y||r.y>=c.y+c.h));
  }
});
test('a newly overlapping parent control prevents the magnified layout',()=>{
  assert.equal(boatViewLayout(board,viewport,4,3,[...controls,{x:118,y:0,w:212,h:34}]),null);
  assert.equal(boatViewLayout({...board,w:640},viewport,4,3,controls),null);
});
test('snake crop includes both actual and previous poses during interpolation',()=>{
  const g={data:{w:{body:[36,35,45],previous:[35,45]}}};
  const r=boatActorRegion('snake',g,board,null);
  for(const pos of [36,35,45]){
    const x=194+(pos%10+.5)*80,y=96+(Math.floor(pos/10)+.5)*80;
    assert.ok(x-48>=r.x&&x+48<=r.x+r.w&&y-48>=r.y&&y+48<=r.y+r.h);
  }
});
