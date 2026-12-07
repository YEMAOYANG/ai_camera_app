import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
function load(page,exports){
  const context=vm.createContext({K:{ready(){},gameTemplates:{orchardCatch:config=>config,fallingTiles:config=>config},game(){}},console});
  vm.runInContext(fs.readFileSync(path.join(root,'pages',page+'.js'),'utf8')+`;globalThis.result={${exports}}`,context);
  return context.result;
}
const split=load('split-five','splitFiveLevels,splitPublicState,splitBasketSvg,splitRow');
const parts=load('match-parts','partLevels,partPublicState,partResultSvg');
const plain=value=>JSON.parse(JSON.stringify(value));

test('every orchard level partitions this same five in one of the four nonempty ways',()=>{
  assert.deepEqual(plain(split.splitFiveLevels.map(l=>l.capacity)),[[1,4],[2,3],[3,2],[4,1]]);
  for(const l of split.splitFiveLevels){
    assert.equal(l.batches.reduce((n,b)=>n+b[0],0),5);
    assert.ok(l.batches.some(b=>b[0]===l.capacity[0]));
    assert.ok(l.batches.some(b=>b[0]===l.capacity[1]));
  }
});
test('basket presentation reports true partial, mistaken, completed and fresh-reset state',()=>{
  const level=split.splitFiveLevels[0];
  const publicState=w=>plain(split.splitPublicState({data:{level,w}}));
  assert.deepEqual(publicState({fill:[1,0],side:0,index:1}),{capacity:[1,4],fill:[1,0],side:0,quantity:4,completed:false});
  assert.deepEqual(publicState({fill:[0,1],side:1,index:1}).fill,[0,1]);
  assert.equal(publicState({fill:[1,4],side:1,index:2}).quantity,null);
  assert.deepEqual(publicState({fill:[0,0],side:0,index:0}).fill,[0,0]);
  assert.equal((split.splitRow(1,4).match(/<circle /g)||[]).length,5);
});
test('tile levels cover nonempty four, three and two and all pieces have available original partners',()=>{
  assert.deepEqual(plain(parts.partLevels.map(l=>l.total)),[4,4,3,2]);
  for(const l of parts.partLevels){
    const available=l.bottom.filter(n=>n!==null);
    for(const n of l.pieces){const i=available.indexOf(l.total-n);assert.ok(i>=0);available.splice(i,1);}
    assert.equal(available.length,0);
  }
});
test('a result needs an actual board removal and matching successful transition; reset clears it',()=>{
  const level=parts.partLevels[0],w={board:Array.from({length:7},(_,y)=>y===6?level.bottom.slice():Array(6).fill(null)),i:0,delay:0};
  const game={data:{level,w,progress:0},state:'play'};
  let v=parts.partPublicState(game,null);assert.equal(v.result,null);
  game.data.progress=1;w.i=1;w.delay=.18;
  // A caller cannot invent a result merely by incrementing counters.
  assert.equal(parts.partPublicState(game,v.history).result,null);
  w.board[6][3]=null;
  v=parts.partPublicState(game,v.history);
  assert.deepEqual(plain(v.result),{incoming:2,base:2});
  assert.equal((parts.partResultSvg(v.result,4).match(/<circle /g)||[]).length,8);
  game.data.w={board:Array.from({length:7},(_,y)=>y===6?level.bottom.slice():Array(6).fill(null)),i:0,delay:0};game.data.progress=0;
  assert.equal(parts.partPublicState(game,v.history).result,null);
});
test('all teacher demo starts have held preparation and the next round mutation waits for real first success',()=>{
  const lesson=JSON.parse(fs.readFileSync(path.join(root,'lesson.json')));
  for(const scene of lesson.scenes.filter(s=>s.type==='interactive')){
    const start=scene.script.findIndex(b=>b.setState?.demo===true);
    assert.equal(scene.script[start].setState.pause,true);
    const next=scene.script.slice(start+1).find(b=>b.setState&&['demo','pause','level','restart'].some(k=>k in b.setState));
    assert.equal(next.waitForDemoResult,true);assert.deepEqual(next.setState,{pause:false});
    const handoff=scene.script.find(b=>b.setState?.demo===false);
    assert.deepEqual(handoff.setState,{demo:false,level:1,pause:false});
  }
});

function foreground(page,fn,extra){
  const nodes=new Map(),body={append(node){node.parentElement=this;}};
  for(const id of page==='split-five'?['basket-plan','ordered-splits','falling-bunch']:['whole-plan','incoming-part','bottom-parts','matched-parts']){
    nodes.set(id,{id,style:{},hidden:false,parentElement:null,children:Array.from({length:4},()=>({})),classList:{contains:()=>false}});
  }
  const gone={classList:{contains:()=>true}};
  const context=vm.createContext({innerWidth:448,document:{body,getElementById:id=>nodes.get(id)},K:{ready(){},gameTemplates:{orchardCatch:c=>c,fallingTiles:c=>c},game(){},$:id=>nodes.get(id.slice(1))||gone,$$:()=>[]},console});
  vm.runInContext(fs.readFileSync(path.join(root,'pages',page+'.js'),'utf8')+`;globalThis.run=${fn};`,context);
  const data=page==='split-five'?{level:{capacity:[1,4],batches:[[1,0],[4,2]]},w:{fill:[0,0],side:0,index:0}}:
    {level:{total:4,pieces:[2,3]},w:{board:Array.from({length:7},(_,y)=>y===6?[null,1,null,2,null,null]:Array(6).fill(null)),i:0,delay:0},progress:0};
  const game={data,state:'play',canvas:{getBoundingClientRect:()=>({left:118,top:36,width:212,height:119,right:330})}};
  context.run(game,extra);
  return {nodes,game,context};
}
const intersects=(a,b)=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;
const box=node=>({x:parseFloat(node.style.left),y:parseFloat(node.style.top),w:parseFloat(node.style.width),h:parseFloat(node.style.height)});
const actualControls=[{x:6,y:44,w:48,h:48},{x:6,y:100,w:48,h:48},{x:338,y:72,w:48,h:48},{x:394,y:72,w:48,h:48},{x:394,y:16,w:48,h:48},{x:338,y:128,w:48,h:48}];
test('minimum figures avoid the observed controls in preparation and player states',()=>{
  for(const examples of [true,false]){
    const {nodes}=foreground('split-five','splitForeground',examples);
    for(const node of nodes.values())if(!node.hidden)assert.ok(actualControls.every(c=>!intersects(box(node),c)),`${node.id} is covered by a real control`);
  }
  const {nodes,game,context}=foreground('match-parts','partForeground');
  game.data.w.board[6][3]=null;game.data.w.i=1;game.data.w.delay=.18;game.data.progress=1;
  context.run(game);
  for(const node of nodes.values())if(!node.hidden)assert.ok(actualControls.every(c=>!intersects(box(node),c)),`${node.id} is covered by a real control`);
});
