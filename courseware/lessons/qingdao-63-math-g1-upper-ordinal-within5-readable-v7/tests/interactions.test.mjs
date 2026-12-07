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
 for(const id of ['museum-windows','maze-direction','maze-bubble','delivery-cargo','delivery-origin','ticket-row','recipient-row'])nodes.set('#'+id,node());
 let config,activity;
 const context={Image:class{constructor(){return image();}},K:{ready(){},stage:()=>({appendChild(){}}),$:(s,parent)=>parent?parent.img:nodes.get(s),draw:{rr(){}},errs:[],say(){},gameTemplates:{[name==='maze'?'bubbleMaze':'listenDelivery'](c){config=c;return{draw(){}};}},game(a){activity=a;return{data:{},follow(){}};}}};
 runInNewContext(source,context);
 await new Promise(setImmediate);
 assert.ok(config&&activity,'The real course-owned boot reached the approved template');
 return {config,activity,nodes,nativeLayout:context.ordinalNativeLayout};
}
const canvas={save(){},restore(){},fill(){},drawImage(){},set fillStyle(v){}};

const nativePictureIds={
 'scene-maze':['A','B','C','D','F'].map(id=>'museum-picture-'+id),
 'scene-delivery':[['A','B','C','D'].map(id=>'ticket-picture-'+id),['rabbit','fox','panda','frog'].map(id=>'recipient-picture-'+id)].flat()
};
function assertNativePicturesUnclipped(receipt,draftSha){
 assert.equal(receipt.schemaVersion,'mira.courseware.prevoice-native-demo-actions.v1');
 assert.equal(receipt.sourceBinding.draft.sha256,draftSha);
 assert.equal(receipt.ok,true);assert.equal(receipt.sourceUnchanged,true);
 assert.deepEqual(receipt.observations.map(x=>x.sceneId).sort(),Object.keys(nativePictureIds).sort());
 for(const scene of receipt.observations){
  const frames=[scene.demoBeforeHandoff.initial,scene.demoBeforeHandoff.firstResult,...scene.captures];
  assert.deepEqual(frames.map(x=>x.phase),['initial','first-result','player-initial','player-result','after-two-errors']);
  for(const frame of frames)for(const id of nativePictureIds[scene.sceneId]){
   const matches=frame.targets.filter(x=>x.id===id);assert.equal(matches.length,1,id+' target missing or duplicated');
   const target=matches[0];assert.equal(target.visible,true,id+' is not visible');
   const {bounds,visible}=target.geometry;assert.ok(bounds.width>=20&&bounds.height>=16,id+' is too small');
   assert.ok(Math.abs(bounds.width-visible.width)<=.5&&Math.abs(bounds.height-visible.height)<=.5,id+' is clipped by its own parent or an outer frame');
  }
 }
}
function pictureReceiptFixture(){
 const frame=phase=>({phase,targets:[]});
 return {schemaVersion:'mira.courseware.prevoice-native-demo-actions.v1',sourceBinding:{draft:{sha256:'fixture-draft'}},ok:true,sourceUnchanged:true,
  observations:Object.entries(nativePictureIds).map(([sceneId,ids])=>{
   const frames=['initial','first-result','player-initial','player-result','after-two-errors'].map(phase=>({...frame(phase),targets:ids.map(id=>({id,visible:true,geometry:{bounds:{width:48,height:24},visible:{width:48,height:24}}}))}));
   return {sceneId,demoBeforeHandoff:{initial:frames[0],firstResult:frames[1]},captures:frames.slice(2)};
  })};
}
test('picture admission rejects a visible outer row whose inner image is clipped',()=>{
 const good=pictureReceiptFixture();assertNativePicturesUnclipped(good,'fixture-draft');
 const clipped=structuredClone(good);clipped.observations[1].captures[1].targets[4].geometry.bounds.height=124;
 assert.throws(()=>assertNativePicturesUnclipped(clipped,'fixture-draft'),/is clipped/);
});
test('picture admission binds the current draft and requires every original state',()=>{
 const stale=pictureReceiptFixture();assert.throws(()=>assertNativePicturesUnclipped(stale,'another-draft'));
 const missing=pictureReceiptFixture();missing.observations[0].captures.pop();assert.throws(()=>assertNativePicturesUnclipped(missing,'fixture-draft'));
});
test('current private Native pictures remain complete in all five source phases',{
 skip:!process.env.MIRA_ORDINAL_NATIVE_REPORT
},async()=>{
 assert.ok(process.env.MIRA_ORDINAL_DRAFT_SHA256,'Supply the exact current frozen draft hash');
 const receipt=JSON.parse(await readFile(process.env.MIRA_ORDINAL_NATIVE_REPORT,'utf8'));
 assertNativePicturesUnclipped(receipt,process.env.MIRA_ORDINAL_DRAFT_SHA256);
});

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
  if(carried)assert.equal(cargo.img.src,'__IMG:trumpet-detail__');
 }
});
test('the real between demonstration state keeps the result visible, then the handoff clears it',async()=>{
 const maze=await page('maze');
 for(const [state,i]of [['between',1],['play',0]]){
  maze.activity.draw(frozen({state,level:0,data:{w:{i,help:false,ox:204.5,oy:146.5},level:maze.config.levels[0]}}),canvas);
  const strip=maze.nodes.get('#museum-windows');assert.equal(strip.hidden,false);assert.equal(strip.dataset.accepted,String(i));
 }
 const delivery=await page('delivery');
 for(const [state,carried]of [['between','B'],['play',null]]){
  const w=frozen({carried,order:0,help:false,goods:new Map(delivery.config.levels[0].pickup),recipients:new Map(delivery.config.levels[0].drop)});
  delivery.activity.draw(frozen({state,level:0,data:{w,level:delivery.config.levels[0],progress:carried?1:0}}),canvas);
  assert.equal(delivery.nodes.get('#delivery-cargo').hidden,carried===null);
  assert.equal(delivery.nodes.get('#delivery-cargo').dataset.carried,carried||'');
 }
});
test('compact picture rows fit the observed Native slot without covering its board or 48px rails',async()=>{
 const utilities=[{left:6,top:44,width:48,height:48},{left:6,top:100,width:48,height:48}];
 const inputs=[{left:338,top:16,width:48,height:48},{left:394,top:16,width:48,height:48},{left:338,top:72,width:48,height:48},{left:394,top:72,width:48,height:48},{left:338,top:128,width:48,height:48}];
 const board={left:118,top:36.375,width:212,height:119.25};
 const overlaps=(a,b)=>a.left<b.left+b.width&&a.left+a.width>b.left&&a.top<b.top+b.height&&a.top+a.height>b.top;
 for(const name of ['maze','delivery']){
  const {nativeLayout}=await page(name);const plan=nativeLayout(448,192,board,utilities,inputs);assert.ok(plan);
  assert.ok(plan.top.width/5>=44);assert.ok(plan.top.height>=28);
  for(const box of Object.values(plan)){
   assert.ok(box&&box.left>=0&&box.top>=0&&box.left+box.width<=448&&box.top+box.height<=192);
   assert.equal(overlaps(box,board),false);
   for(const rail of [...utilities,...inputs])assert.equal(overlaps(box,rail),false);
  }
  assert.equal(nativeLayout(1280,720,{left:0,top:0,width:1280,height:720},utilities,inputs),null);
  assert.equal(nativeLayout(448,120,{...board,top:0,height:120},utilities,inputs),null);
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
