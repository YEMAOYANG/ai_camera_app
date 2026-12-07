const assert=require('node:assert/strict');
const test=require('node:test');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const p=require('../pages/presentation.js');
const root=path.join(__dirname,'..');
function config(name,template){let result;const context=vm.createContext({K:{ready(){},stage:()=>({append(){}}),$(){},gameTemplates:{[template]:c=>(result=c,{})},game(){}},module:{exports:{}}});vm.runInContext(fs.readFileSync(path.join(root,'pages',name+'.js'),'utf8'),context);return JSON.parse(JSON.stringify(result));}
const sort=config('sort-the-stage','sortingDepot'),hop=config('jump-through-story','platformHop');
const controls=[{x:6,y:44,w:48,h:48},{x:6,y:100,w:48,h:48},...[16,72,128].flatMap(y=>[{x:338,y,w:48,h:48},{x:394,y,w:48,h:48}])];
test('every current candidate has the same clear picture box and avoids real button paint',()=>{
 for(const [kind,c] of [['sort',sort],['hop',hop]])for(const level of c.levels){
  const count=kind==='sort'?level.items.length:level.platforms.length-1;
  const r=p.layout(448,192,controls,count,kind==='sort'?level.docks.length:0);
  assert.equal(r.top.length,count);assert.ok(r.top.every(x=>x.w>=44&&x.h>=44));assert.equal(new Set(r.top.map(x=>x.w)).size,1);
  for(const box of [...r.top,...r.bottom,r.player,r.record,r.goal])for(const b of controls)assert.equal(p.intersects(box,b,4),false);
 }
});
test('a small lane fails instead of drawing over a real control',()=>{assert.throws(()=>p.layout(360,192,[...controls,{x:280,y:0,w:48,h:192}],5,0),/lane|overlap/);});
test('sort results derive only from negative destination cells and reset erases earned figures',()=>{
 const l=sort.levels[0],cols=l.map[0].length;
 const initial={p:2*cols+2,items:l.items.map(x=>x.y*cols+x.x)};
 const w={state:initial,old:initial,ox:264,oy:107,s:94,slideStart:-Infinity};
 const before=p.model('sort',w,l,0);assert.equal(before.earned.length,0);assert.deepEqual(before.candidates.map(x=>x.key),['swallow','woodpecker']);
 const pos=l.docks[0].y*cols+l.docks[0].x;w.state={p:initial.p+1,items:[-1-pos,initial.items[1]]};
 const after=p.model('sort',w,l,1);assert.deepEqual(after.earned.map(x=>x.key),['swallow']);assert.equal(after.docks[0].earned,true);assert.equal(after.docks[1].earned,false);
 w.state=initial;assert.equal(p.model('sort',w,l,2).earned.length,0);
});
test('sort mirror follows the same eased painted position rather than jumping ahead',()=>{
 const l=sort.levels[0],w={ox:264,oy:107,s:94,old:{p:18,items:[19,27]},state:{p:19,items:[20,27]},slideStart:3};
 const a=p.model('sort',w,l,3),b=p.model('sort',w,l,3.15);assert.equal(a.player.x+a.player.w/2,264+2.5*94);assert.equal(b.player.x+b.player.w/2,264+3.5*94);
});
test('hop includes distractors unchanged, earned route prefix and actual actor position',()=>{
 for(const l of hop.levels){const w={x:123,y:321,i:0};const m=p.model('hop',w,l,0);assert.deepEqual(m.candidates.map(x=>x.key),l.platforms.filter(x=>x[3]!=='start').map(x=>x[3]));assert.equal(m.earned.length,0);assert.equal(m.player.x+m.player.w/2,123);
  w.i=1;assert.deepEqual(p.model('hop',w,l,1).earned.map(x=>x.key),l.route.slice(0,1));w.i=0;assert.equal(p.model('hop',w,l,2).earned.length,0);
 }
});
test('presentation is the exact inlined local code and rules and all speech remain unchanged',()=>{
 const prefix=fs.readFileSync(path.join(root,'pages/presentation.js'),'utf8');
 for(const [name,template] of [['sort-the-stage','sortingDepot'],['jump-through-story','platformHop']]){
  assert.ok(fs.readFileSync(path.join(root,'pages',name+'.js'),'utf8').startsWith(prefix+'\n'));
  const old=path.join(root,'..','pep-54-chinese-g1-lower-cotton-girl-adapt-v1');let previous;
  const ctx=vm.createContext({K:{ready(){},stage:()=>({append(){}}),$(){},gameTemplates:{[template]:c=>(previous=c,{})},game(){}}});vm.runInContext(fs.readFileSync(path.join(old,'pages',name+'.js'),'utf8'),ctx);
  assert.deepEqual(config(name,template),JSON.parse(JSON.stringify(previous)));
 }
 const current=require('../lesson.json'),old=require('../../pep-54-chinese-g1-lower-cotton-girl-adapt-v1/lesson.json');
 assert.deepEqual(current.scenes.map(x=>x.script),old.scenes.map(x=>x.script));assert.deepEqual(current.scenes.map(x=>x.gameAudio),old.scenes.map(x=>x.gameAudio));
});
