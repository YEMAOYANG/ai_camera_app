import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const lesson=JSON.parse(await readFile(path.join(root,'lesson.json'),'utf8'));
function frozen(value){if(value&&typeof value==='object'){for(const x of Object.values(value))frozen(x);Object.freeze(value);}return value;}
async function page(name){
 const source=await readFile(path.join(root,'pages',name+'.js'),'utf8');
 const nodes=new Map();
 function image(){return{naturalWidth:320,naturalHeight:320,src:'',decode:async()=>{},getAttribute(k){return this[k]??null;}};}
 function node(){return{dataset:{},hidden:false,children:[],img:image(),set innerHTML(value){this.value=value;if(value.includes('museum-window'))this.children=Array.from({length:5},()=>({dataset:{},img:image()}));},querySelector(){return this.img;},querySelectorAll(){return this.children.map(n=>n.img);},setAttribute(k,v){this[k]=v;}};}
 for(const id of ['museum-windows','maze-direction','maze-bubble','delivery-cargo','delivery-origin','ticket-row'])nodes.set('#'+id,node());
 let config,activity;
 const context={Image:class{constructor(){return image();}},K:{ready(){},stage:()=>({appendChild(){}}),$:(s,parent)=>parent?parent.img:nodes.get(s),draw:{rr(){}},errs:[],say(){},gameTemplates:{[name==='maze'?'bubbleMaze':'listenDelivery'](c){config=c;return{draw(){}};}},game(a){activity=a;return{data:{},follow(){}};}}};
 runInNewContext(source,context);
 await new Promise(setImmediate);
 assert.ok(config&&activity,'The real course-owned boot reached the approved template');
 return {config,activity,nodes};
}
const canvas={save(){},restore(){},fill(){},drawImage(){},set fillStyle(v){}};

test('maze spoken positions resolve to the actual fixed five-window route',async()=>{
 const {config}=await page('maze');
 const ids=['A','B','C','D','F'];
 const spoken=[[2,4,1,5,3],[2,4,1,5,3],[3,5,2,4,1]];
 for(let i=0;i<3;i++){
  const level=config.levels[i],expected=spoken[i].map(n=>ids[i===1?5-n:n-1]);
  assert.deepEqual(Array.from(level.route),expected);
  assert.equal(level.map[3],'#.A.B.C.D.F.#');
  for(const id of ids)assert.equal(level.map.join('').split(id).length-1,1);
  assert.equal(config.cues[i].steps.length,6);
 }
 assert.equal(config.voiceLead,true);assert.equal(config.stepVoiceLead,true);
});
test('maze accepted windows come only from its actual world and clear on handoff',async()=>{
 const {config,activity,nodes}=await page('maze');
 for(const i of [0,1,0]){
  const g=frozen({state:'play',level:0,data:{w:{i,ox:204.5,oy:146.5},level:config.levels[0]}});
  activity.draw(g,canvas);
  const strip=nodes.get('#museum-windows');
  assert.equal(strip.dataset.accepted,String(i));
  assert.equal(strip.children.filter(x=>x.dataset.lit==='true').length,i);
  if(i===1)assert.equal(strip.children[1].dataset.lit,'true');
  assert.equal(strip.children.length,5,'Empty or lit positions never renumber the row');
 }
});
test('maze enlarged windows preserve the actual two-error target and clear it on handoff',async()=>{
 const {config,activity,nodes}=await page('maze');
 for(const [help,i,wanted]of [[false,1,-1],[true,1,3],[false,0,-1]]){
  activity.draw(frozen({state:'play',level:0,data:{w:{help,i,ox:204.5,oy:146.5},level:config.levels[0]}}),canvas);
  const windows=nodes.get('#museum-windows').children;
  assert.equal(windows.findIndex(n=>n.dataset.target==='true'),wanted);
  assert.equal(windows.filter(n=>n.dataset.target==='true').length,wanted<0?0:1);
  assert.equal(windows.filter(n=>n.dataset.lit==='true').length,i);
 }
});
test('delivery ordinal commands match every actual pickup and recipient',async()=>{
 const {config}=await page('delivery');
 const positions=[[[2,false],[2,true]],[[1,true],[3,false],[3,false],[4,true]],[[3,true],[4,false],[1,false],[3,true]]];
 for(let i=0;i<3;i++){
  const l=config.levels[i];
  for(let j=0;j<l.orders.length;j++){
   const [good,recipient]=l.orders[j];
   for(const [offset,stations,wanted]of [[0,l.pickup,good],[1,l.drop,recipient]]){
    const [rank,reverse]=positions[i][j*2+offset];
    assert.equal(stations[reverse?stations.length-rank:rank-1][0],wanted);
   }
  }
  assert.equal(config.cues[i].steps.length,l.orders.length*2);
 }
});
test('delivery foreground is tied to carried PCM task state, never a timer or prior result',async()=>{
 const {config,activity,nodes}=await page('delivery');
 for(const carried of [null,'B',null]){
  const w=frozen({carried,order:0,goods:new Map(config.levels[0].pickup),recipients:new Map(config.levels[0].drop)});
  const g=frozen({state:'play',level:0,data:{w,level:config.levels[0],progress:carried?1:0}});
  activity.draw(g,canvas);
  const cargo=nodes.get('#delivery-cargo');
  assert.equal(cargo.hidden,carried===null);assert.equal(cargo.dataset.carried,carried||'');
  if(carried)assert.equal(cargo.img.src,'__IMG:trumpet__');
 }
});
test('delivery enlarged stations retain the real two-error pickup or recipient hint',async()=>{
 const {config,activity}=await page('delivery');
 for(const [help,carried,wanted]of [[false,null,-1],[true,null,1],[true,'B',6],[false,null,-1]]){
  const colors=[],c={...canvas,set fillStyle(v){colors.push(v);}};
  const w=frozen({help,carried,order:0,goods:new Map(config.levels[0].pickup),recipients:new Map(config.levels[0].drop)});
  activity.draw(frozen({state:'play',level:0,data:{w,level:config.levels[0],progress:carried?1:0}}),c);
  assert.equal(colors.findIndex(v=>v==='#ffcf66'),wanted);
  assert.equal(colors.filter(v=>v==='#ffcf66').length,wanted<0?0:1);
 }
});
test('all same-scene v2 cue bindings preserve the frozen speech and unique quiz answers',()=>{
 for(const s of lesson.scenes.filter(s=>s.gameAudio)){
  assert.equal(s.gameAudioVersion,2);
  for(const actionId of Object.values(s.gameAudio)){
   const index=Number(actionId.slice(s.key.length+1))-1;
   assert.ok(s.script[index].say);
  }
 }
 const questions=lesson.scenes.find(s=>s.type==='quiz').questions;
 assert.deepEqual(questions.map(q=>q.answer[0]),['B','C','A','B','A','C']);
 assert.ok(questions.every(q=>Object.values(q.options).every(o=>o.visual.kind==='asset')));
});
