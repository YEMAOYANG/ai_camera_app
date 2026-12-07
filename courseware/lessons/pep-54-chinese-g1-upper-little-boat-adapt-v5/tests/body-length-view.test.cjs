const assert=require('node:assert/strict');
const test=require('node:test');
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {boatBodyLengthView}=require('../pages/visuals.js');

const board={x:118,y:36.375,w:212,h:119.25};
const viewport={w:448,h:192};
const controls=[{x:6,y:44,w:48,h:48},{x:6,y:100,w:48,h:48},
  {x:338,y:16,w:48,h:48},{x:394,y:16,w:48,h:48},{x:338,y:72,w:48,h:48},
  {x:394,y:72,w:48,h:48},{x:338,y:128,w:48,h:48}];
const game=body=>({state:'play',data:{w:{body}}});
const view=g=>boatBodyLengthView('snake',g,board,viewport,controls);

test('the actual first growth adds a full fixed-size body part, without fitting both lengths to one box',()=>{
  const before=view(game([55,54]));
  const after=view(game([36,35,45]));
  assert.deepEqual(before.roles,['tail','head']);
  assert.deepEqual(after.roles,['tail','body','head']);
  assert.equal(before.unit,32);assert.equal(after.unit,before.unit);
  assert.equal(after.roles.length*after.unit-before.roles.length*before.unit,32);
  assert.deepEqual(after.bounds,before.bounds);
});

test('progress and previous poses cannot invent growth or change the actual body',()=>{
  const body=Object.freeze([55,54]);
  const w=Object.freeze({body,previous:[36,35,45]});
  const data={w};Object.defineProperty(data,'progress',{get(){throw Error('counter is not a body');}});
  const result=view(Object.freeze({state:'between',data:Object.freeze(data)}));
  assert.equal(result.length,2);assert.deepEqual(result.roles,['tail','head']);
  assert.equal(w.body,body);
});

test('a real reset removes the previously gained body parts',()=>{
  const g=game([36,35,45]);assert.equal(view(g).length,3);
  g.data.w.body=[55,54];assert.deepEqual(view(g).roles,['tail','head']);
});

test('all approved four-round body lengths fit without changing the physical unit',()=>{
  for(let length=2;length<=6;length++){
    const result=view(game(Array.from({length},(_,i)=>55-i)));
    assert.equal(result.unit,32);assert.equal(result.roles.length,length);
    assert.ok(length*result.unit<=result.bounds.w);
    assert.ok(result.bounds.y>=board.y+board.h+2);
  }
});

test('clipped or newly obstructed space is rejected instead of hiding the problem with a smaller snake',()=>{
  assert.equal(boatBodyLengthView('snake',game([1,2,3]),board,viewport,
    [...controls,{x:120,y:158,w:44,h:32}]),null);
  assert.equal(boatBodyLengthView('snake',game([1,2,3]),{...board,w:80},viewport,controls),null);
  assert.equal(boatBodyLengthView('snake',game([1,2]),{...board,h:150},viewport,controls),null);
  assert.equal(boatBodyLengthView('delivery',game([1,2]),board,viewport,controls),null);
});

test('the three original sprite files and delivery implementation remain byte-identical',()=>{
  const current=path.resolve(__dirname,'..');
  const prior=path.resolve(current,'../pep-54-chinese-g1-upper-little-boat-adapt-v4');
  for(const relative of ['assets/illustrations/snake-head.png','assets/illustrations/snake-body.png',
    'assets/illustrations/snake-tail.png','pages/phrase-delivery.js','lesson.json']){
    const hash=root=>crypto.createHash('sha256').update(fs.readFileSync(path.join(root,relative))).digest('hex');
    assert.equal(hash(current),hash(prior),relative);
  }
});
