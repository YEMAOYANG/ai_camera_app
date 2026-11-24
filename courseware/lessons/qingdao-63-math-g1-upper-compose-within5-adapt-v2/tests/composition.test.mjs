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
