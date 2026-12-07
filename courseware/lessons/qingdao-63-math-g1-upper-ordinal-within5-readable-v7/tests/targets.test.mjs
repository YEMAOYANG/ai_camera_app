import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const lesson=JSON.parse(await readFile(path.join(root,'lesson.json'),'utf8'));
const board={left:118,top:36.375,width:212,height:119.25};
const actionBox={left:338,top:128,width:48,height:48};
const utilityBoxes=[{left:6,top:44,width:48,height:48},{left:6,top:100,width:48,height:48}];
const inputBoxes=[{left:338,top:16,width:48,height:48},{left:394,top:16,width:48,height:48},{left:338,top:72,width:48,height:48},{left:394,top:72,width:48,height:48},actionBox];
const overlaps=(a,b)=>a.left<b.left+b.width&&a.left+a.width>b.left&&a.top<b.top+b.height&&a.top+a.height>b.top;
function image(){return {naturalWidth:320,naturalHeight:320,src:'',decode:async()=>{},getAttribute(k){return this[k]??null;}};}
function node(rect){
 const value={dataset:{},hidden:false,children:[],img:image(),parentElement:null,classList:{add(){},remove(){}},style:{removeProperty(k){delete this[k];}},
  set innerHTML(text){this.markup=text;if(text.includes('museum-window'))this.children=Array.from({length:5},()=>({dataset:{},img:image()}));},
  querySelector(){return this.img;},querySelectorAll(){return this.children.map(n=>n.img);},setAttribute(k,v){this[k]=v;},
  getBoundingClientRect(){return this.style.position==='fixed'?Object.fromEntries(['left','top','width','height'].map(k=>[k,parseFloat(this.style[k])])):rect;}};
 return value;
}
async function boot(name){
 const nodes=new Map();for(const id of ['museum-windows','maze-direction','maze-bubble','maze-exit-flag','delivery-cargo','delivery-origin','ticket-row','recipient-row'])nodes.set('#'+id,node());
 const stage={appendChild(n){n.parentElement=this;},getBoundingClientRect:()=>board};
 const body={appendChild(n){n.parentElement=this;}};
 const button=node(actionBox);button.dataset.arcInput='action';button.ariaLabel=name==='maze'?'喷泡泡':'拿取或交付';
 const originalHandlers={pointerdown:()=>{},pointerup:()=>{}};button.handlers=originalHandlers;
 let activity,config;
 const context={innerWidth:448,innerHeight:192,document:{body,querySelectorAll(s){return (s.startsWith('.arc-music')?utilityBoxes:inputBoxes).map(rect=>node(rect));}},Image:class{constructor(){return image();}},K:{
  ready(){},stage:()=>stage,$:(s,parent)=>parent?parent.img:s==='.arc-key[data-arc-input="action"]'?button:nodes.get(s),draw:{rr(){}},errs:[],say(){},
  gameTemplates:{[name==='maze'?'bubbleMaze':'listenDelivery'](c){config=c;return{draw(){}};}},game(a){activity=a;return{data:{},follow(){}};}}};
 runInNewContext(await readFile(path.join(root,'pages',name+'.js'),'utf8'),context);await new Promise(setImmediate);
 assert.ok(activity&&config);assert.deepEqual(context.K.errs,[]);
 return {activity,config,nodes,button,originalHandlers,exitDisplay:context.ordinalExitDisplay};
}
const canvas={save(){},restore(){},fill(){},drawImage(){},set fillStyle(v){}};
test('each corrected teacher target is the original live 48px action control in play and between',async()=>{
 for(const name of ['maze','delivery']){
  const f=await boot(name),scene=lesson.scenes.find(s=>s.key===name),highlight=scene.script[name==='maze'?9:8].highlight;
  for(const state of ['play','between']){
   const w=name==='maze'?{map:f.config.levels[0].map.map(row=>[...row]),i:state==='between'?1:0,ox:204.5,oy:146.5}:{carried:state==='between'?'B':null,order:0,goods:new Map(f.config.levels[0].pickup),recipients:new Map(f.config.levels[0].drop)};
   f.activity.draw({state,level:0,data:{w,level:f.config.levels[0],progress:state==='between'?1:0}},canvas);
   assert.equal(highlight,'#'+f.button.id);assert.equal(f.button.dataset.arcInput,'action');
   assert.deepEqual(f.button.getBoundingClientRect(),actionBox);assert.equal(overlaps(f.button.getBoundingClientRect(),board),false);
   assert.equal(f.button.handlers,f.originalHandlers);assert.equal(f.button.ariaLabel,name==='maze'?'喷泡泡':'拿取或交付');
  }
  if(name==='delivery')assert.match(f.button.markup,/<svg[^>]*viewBox="0 0 48 48"/);
 }
});
test('the visible exit marker follows the actual E cell in play and between without covering rails',async()=>{
 const f=await boot('maze'),flag=f.nodes.get('#maze-exit-flag');
 for(const [state,level]of [['play',0],['between',2]]){
  const w={map:f.config.levels[level].map.map(row=>[...row]),i:state==='between'?6:0,ox:204.5,oy:146.5};
  f.activity.draw({state,level,data:{w,level:f.config.levels[level]}},canvas);
  const box=flag.getBoundingClientRect(),scale=board.width/1280;
  assert.equal(flag.hidden,false);assert.equal(flag.dataset.column,'11');assert.equal(flag.dataset.row,'1');
  assert.ok(Math.abs(box.left+box.width/2-(board.left+(w.ox+11.5*67)*scale))<1e-8);
  assert.ok(Math.abs(box.top+box.height/2-(board.top+(w.oy+1.5*67)*scale))<1e-8);
  assert.ok(box.width>=24&&box.height>=24);assert.ok(box.left>=board.left&&box.top>=board.top&&box.left+box.width<=board.left+board.width&&box.top+box.height<=board.top+board.height);
  for(const rail of [...inputBoxes,...utilityBoxes])assert.equal(overlaps(box,rail),false);
 }
 const moved=f.config.levels[0].map.map(row=>[...row]);moved[1][11]='.';moved[4][9]='E';
 const changed=f.exitDisplay({map:moved,ox:204.5,oy:146.5},board);assert.equal(changed.column,9);assert.equal(changed.row,4);
 assert.equal(f.exitDisplay({map:moved.map(row=>row.map(v=>v==='E'?'.':v)),ox:204.5,oy:146.5},board),null);
 f.activity.draw({state:'ready',level:0,data:{w:null,level:f.config.levels[0]}},canvas);assert.equal(flag.hidden,true);
});
