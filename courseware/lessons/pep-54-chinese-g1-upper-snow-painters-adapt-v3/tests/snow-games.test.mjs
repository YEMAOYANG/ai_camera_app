import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';

const lessonRoot=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const repoRoot=path.resolve(lessonRoot,'../../..');
function load(name,template,drawEvents=[]){
 const source=fs.readFileSync(path.join(lessonRoot,'pages',name+'.js'),'utf8');
 let captured;
 const context=vm.createContext({
  K:{ready(){},errs:[],gameTemplates:{},draw:{circle(){}}},
  Classic:{
   box(c,x,y,w,h){drawEvents.push({kind:'factory-box',x,y,w,h});},text(){},center:(x,y,w,h)=>({x:x-w/2,y:y-h/2,w,h}),bot(){},
   sprite(){return true;},
   clamp:(n,a,b)=>Math.max(a,Math.min(b,n)),
   validToken:v=>typeof v==='string'&&v.trim().length>0&&[...v].length<=18||Number.isFinite(v),
   match:(a,b,l)=>l.pairs.some(([x,y])=>x===a&&y===b),
   token(c,imgs,value,x,y,w,h){drawEvents.push({kind:'factory-token',value,x,y,w,h});},
   create(config,model){config.levels.forEach(model.validate);captured={config,model};return captured;}
  }
 });
 vm.runInContext(fs.readFileSync(path.join(repoRoot,'courseware/kit/game_templates',template+'.js'),'utf8'),context);
 const invocation=source.lastIndexOf('\ninstallSnowView(activity,');
 assert.ok(invocation>0);
 vm.runInContext(source.slice(0,invocation),context);
 return {context,activity:captured,...captured,evaluate:expression=>vm.runInContext(expression,context)};
}

// Run the actual lesson wrapper and approved factory draw in a DOM-free VM.
// This checks drawing order and world bindings, not rendered Native pixels.
async function drawing(page,template,kind){
 const events=[],loaded=load(page,template,events),{context,activity,model,evaluate}=loaded;
 const panel={style:{},dataset:{},setAttribute(){},replaceChildren(image){this.image=image;}};
 const body={appendChild(node){node.parentElement=body;}};panel.parentElement=body;
 const buttons=new Map();
 context.Image=class {constructor(){this.complete=true;this.naturalWidth=320;this.naturalHeight=320;}async decode(){}};
 context.document={body,querySelectorAll(){return [];}};
 context.innerWidth=448;context.innerHeight=192;
 context.K.$=selector=>selector==='#snow-goal'?panel:(buttons.get(selector)||buttons.set(selector,{}).get(selector));
 context.K.stage=()=>({getBoundingClientRect:()=>({left:118,top:36,width:212,height:119})});
 context.K.game=value=>assert.equal(value,activity);
 activity.setup=()=>{};
 activity.draw=(g,c)=>model.draw(g.data.w,g.data.level,c,{frames:[{}]},g);
 await evaluate("installSnowView(activity,'"+kind+"')");
 const anchors=new Map(),g={state:'play',autoLoop:false,follow:(selector,fn)=>anchors.set(selector,fn),data:{}};
 activity.setup(g);
 let shape=null,segments=[];
 const canvas={
  beginPath(){shape=null;segments=[];},roundRect(x,y,w,h){shape={x,y,w,h};},
  fill(){if(shape)events.push({kind:'fill',...shape});},stroke(){if(this.strokeStyle==='#225440'&&segments.length)events.push({kind:'aim',width:this.lineWidth,segments});},
  drawImage(image,x,y,w,h){events.push({kind:'image',src:image.src,x,y,w,h});},
  arc(){},save(){},restore(){},translate(){},rotate(){},setLineDash(){},moveTo(x,y){segments.push([x,y]);},lineTo(x,y){segments.push([x,y]);}
 };
 return {...loaded,events,panel,g,anchors,draw(){events.length=0;activity.draw(g,canvas);}};
}

test('both approved unmodified factories accept all three authored levels',()=>{
 for(const [page,template]of[['snow-marbles','magnetMarbles'],['snow-swing','fireflySwing']]){
  const {config,model}=load(page,template);
  assert.equal(config.levels.length,3);
  for(const level of config.levels)assert.doesNotThrow(()=>model.validate(level));
  assert.equal(config.voiceLead,true);assert.equal(config.stepVoiceLead,true);
 }
});

test('bounded authored references retain exact current source bytes without claiming observation',()=>{
 const hash=s=>createHash('sha256').update(s).digest('hex');
 for(const [page,template]of[['snow-marbles','magnetMarbles'],['snow-swing','fireflySwing']]){
  const {config}=load(page,template);assert.equal(config.authoringReferences.length,4);
  for(const ref of config.authoringReferences){
   const base=ref.sourcePath.startsWith('courseware/')?repoRoot:lessonRoot;
   const source=fs.readFileSync(path.join(base,ref.sourcePath));
   assert.ok(source.toString().includes(ref.excerpt));
   assert.equal(hash(ref.excerpt),ref.excerptSha256);
   if(ref.sourceSha256)assert.equal(hash(source),ref.sourceSha256);
   assert.equal(ref.evidenceKind,'authored_not_observed');
   assert.equal(ref.establishesActualAudioPlayback,false);
  }
 }
});

test('every marble projectile needs its authored animal/footprint pair',()=>{
 const {config,model}=load('snow-marbles','magnetMarbles');
 for(const l of config.levels){
  assert.equal(l.queue.length,2);
  for(const animal of l.queue){
   const matches=l.targets.filter(t=>l.pairs.some(([a,b])=>a===animal&&b===t.value));
   assert.equal(matches.length,1);
  }
 }
 const bad=structuredClone(config.levels[0]);bad.targets[1].value='track-horse';
 assert.throws(()=>model.validate(bad),/matching targets/);
});

test('held first result keeps the demonstrated goal; handoff clears its pair',()=>{
 const {evaluate}=load('snow-marbles','magnetMarbles');
 assert.equal(evaluate("currentSnowGoal('marbles',{autoLoop:true,state:'between',data:{w:{i:1},level:{queue:['chick','dog']}}})"),'chick');
 assert.equal(evaluate("currentSnowGoal('marbles',{autoLoop:false,state:'play',data:{w:{i:0},level:{queue:['chick','dog']}}})"),'chick');
 const accepted=evaluate("lastSnowPair('marbles',{data:{w:{i:1,targets:[{value:'track-dog',used:false},{value:'track-chick',used:true}]},level:{queue:['chick','dog'],pairs:[['chick','track-chick'],['dog','track-dog']]}}})");
 assert.deepEqual(Array.from(accepted),['chick','track-chick']);
 assert.equal(evaluate("lastSnowPair('marbles',{data:{w:{i:0,targets:[{value:'track-chick',used:false}]},level:{queue:['chick'],pairs:[['chick','track-chick']]}}})"),null);
});

test('progress alone cannot invent a displayed accepted pair',()=>{
 const {evaluate}=load('snow-marbles','magnetMarbles');
 assert.equal(evaluate("lastSnowPair('marbles',{data:{w:{i:1,targets:[{value:'track-chick',used:false}]},level:{queue:['chick'],pairs:[['chick','track-chick']]}}})"),null);
 const swing=load('snow-swing','fireflySwing');
 assert.equal(swing.evaluate("lastSnowPair('swing',{data:{w:{i:1,collected:[{value:'maple-leaf'}]},level:{legs:[{goal:'crescent'}]}}})"),null);
});

test('swing task displays a footprint while its target remains the nature image',()=>{
 const {evaluate,config}=load('snow-swing','fireflySwing');
 assert.equal(evaluate("currentSnowGoal('swing',{autoLoop:false,state:'play',data:{w:{i:0},level:{legs:[{goal:'crescent'}]}}})"),'track-horse');
 assert.equal(config.art.icons.crescent,'__IMG:crescent__');
 const result=evaluate("lastSnowPair('swing',{data:{w:{i:1,collected:[{value:'crescent'}]},level:{legs:[{goal:'crescent'}]}}})");
 assert.deepEqual(Array.from(result),['track-horse','crescent']);
 const expected={'bamboo-leaf':'track-chick','plum-blossom':'track-dog','maple-leaf':'track-duck',crescent:'track-horse'};
 assert.deepEqual({...config.taskPictures},expected);
 for(const [goal,print]of Object.entries(expected)){
  const expression="currentSnowGoal('swing',{autoLoop:false,state:'play',data:{w:{i:0},level:{legs:[{goal:"+JSON.stringify(goal)+"}]}}})";
  assert.equal(evaluate(expression),print);
 }
});

test('actual swing draw covers the nature answer badge with the footprint task',async()=>{
 const view=await drawing('snow-swing','fireflySwing','swing');
 const level=view.config.levels[0];view.g.data={w:view.model.reset(level),level};
 view.draw();
 const badge=view.events.findIndex(e=>e.kind==='factory-token'&&e.x===640&&e.y===124);
 assert.equal(view.events[badge].value,'crescent');
 const cover=view.events.findIndex((e,i)=>i>badge&&e.kind==='fill'&&e.x===563&&e.y===77&&e.w===154&&e.h===94);
 const footprint=view.events.findIndex((e,i)=>i>cover&&e.kind==='image'&&e.src==='__IMG:track-horse__'&&e.y<124);
 assert.ok(badge>=0&&cover>badge&&footprint>cover);
 assert.equal(view.panel.dataset.goal,'track-horse');
});

test('held swing result renders and anchors the real accepted leg without advancing its view',async()=>{
 const view=await drawing('snow-swing','fireflySwing','swing');
 const level=view.config.levels[0],w=view.model.reset(level),hit=level.legs[0].targets[0];
 Object.assign(w,{i:1,anchor:hit,collected:[hit]});
 view.g.autoLoop=true;view.g.state='between';view.g.data={w,level,progress:1};
 view.draw();
 assert.equal(w.i,1);assert.equal(w.collected.length,1);assert.equal(view.g.data.progress,1);
 assert.deepEqual({...view.anchors.get('#game-target')()},{x:274,y:98,w:270,h:224});
 assert.deepEqual({...view.anchors.get('#snow-other')()},{x:274,y:378,w:270,h:224});
 assert.ok(!view.events.some(e=>e.kind==='factory-token'&&e.x===678));
 assert.equal(view.panel.dataset.acceptedPair,'track-horse|crescent');
 assert.ok(view.events.some(e=>e.kind==='fill'&&e.w===700&&e.h===250));
 view.g.autoLoop=false;view.g.state='play';view.g.data={w:view.model.reset(level),level,progress:0};
 view.draw();
 assert.equal(view.panel.dataset.acceptedPair,'');
 assert.ok(!view.events.some(e=>e.kind==='fill'&&e.w===700&&e.h===250));
});

test('marble teaching anchors distinguish the discussed distractor from the accepted target',async()=>{
 const view=await drawing('snow-marbles','magnetMarbles','marbles');
 const level=view.config.levels[0],w=view.model.reset(level);
 view.g.data={w,level};view.draw();
 assert.equal(view.anchors.get('#game-target')().x,675);
 assert.equal(view.anchors.get('#snow-other')().x,255);
 w.targets[1].used=true;w.i=1;view.g.autoLoop=true;view.g.state='between';
 view.draw();
 assert.equal(view.anchors.get('#game-target')().x,675);
 assert.equal(view.panel.dataset.goal,'chick');
 assert.equal(view.panel.dataset.acceptedPair,'chick|track-chick');
});

test('marble projectile visibly remains a snowball with its animal marker inside',async()=>{
 const view=await drawing('snow-marbles','magnetMarbles','marbles');
 const level=view.config.levels[0],w=view.model.reset(level);view.g.data={w,level};view.draw();
 const ball=view.events.findIndex(e=>e.kind==='image'&&e.src==='__IMG:snowball__'&&e.w===220);
 assert.ok(ball>=0,'the enlarged animal must not erase the named snowball');
 const marker=view.events.findIndex((e,i)=>i>ball&&e.kind==='image'&&e.src==='__IMG:chick__'&&e.y>400);
 assert.ok(marker>ball);
 const b=view.events[ball],m=view.events[marker];
 assert.ok(m.x>b.x&&m.y>b.y&&m.x+m.w<b.x+b.w&&m.y+m.h<b.y+b.h);
 assert.deepEqual({...view.anchors.get('#game-player')()},{x:530,y:424,w:220,h:220});
});

test('player anchor follows the displayed orbit and rotated flying sprite',async()=>{
 const view=await drawing('snow-swing','fireflySwing','swing');
 const level=view.config.levels[0],w=view.model.reset(level);view.g.data={w,level};
 Object.assign(w,{angle:0,dir:1});
 let box=view.anchors.get('#game-player')();
 assert.ok(Math.abs(box.x+box.w/2-(w.anchor.x+69))<1e-8);
 assert.ok(Math.abs(box.y+box.h/2-w.anchor.y)<1e-8);
 assert.ok(Math.abs(box.w-106)<1e-8&&Math.abs(box.h-126)<1e-8);
 Object.assign(w,{air:true,x:370,y:250,vx:100,vy:0});
 box=view.anchors.get('#game-player')();
 assert.deepEqual({...box},{x:307,y:197,w:126,h:106});
 assert.equal(w.x,370);assert.equal(w.y,250);
});

test('small-view task box fits the utility/board gap without overlapping either',()=>{
 const {context,evaluate}=load('snow-marbles','magnetMarbles');
 for(const f of [
  {viewport:{width:448,height:192},board:{left:118,top:36,width:212,height:119},utilities:[{right:50}]},
  {viewport:{width:623,height:267},board:{left:118,top:40,width:387,height:218},utilities:[{right:50}]}
 ]){
  context.fixture=f;
  const b=evaluate('snowGoalBox(fixture.viewport,fixture.board,fixture.utilities)');
  assert.ok(b.width>=44);
  assert.ok(b.left>=56);
  assert.ok(b.left+b.width<=f.board.left-6);
  assert.ok(b.top>=4&&b.top+b.height<=f.viewport.height-4);
 }
});

test('source-image recipe exercises two misses without injecting game state',()=>{
 const plan=JSON.parse(fs.readFileSync(path.join(lessonRoot,'tests/fixtures/source-image-interaction-plan.v1.json'),'utf8'));
 for(const [page,template,sid]of[['snow-marbles','magnetMarbles','scene-p08'],['snow-swing','fireflySwing','scene-p09']]){
  const {config,model}=load(page,template),level=config.levels[0],recipe=plan.scenes.find(s=>s.sceneId===sid);
  for(const initialDelay of [0,.2,.6,.7,1,1.2,1.5]){
   const w=model.reset(level);let misses=0,awards=0;
   const feedback={move(){},fx(){},jump(){},drop(){},award(){awards++;},lost(){misses++;model.adapt?.(w,misses);}};
   function interval(seconds,key=null){
    let left=seconds,first=true;
    while(left>1e-8){const dt=Math.min(1/120,left);model.update(w,level,{held:k=>k===key,press:k=>first&&k===key},dt,feedback);first=false;left-=dt;}
   }
   interval(initialDelay);
   for(const step of recipe.steps){interval(step.holdMs/1000,step.input);interval(step.settleMs/1000);}
   const expectedAwards=page==='snow-marbles'?1:0;
   assert.equal(awards,expectedAwards,page+' delay '+initialDelay);
   assert.equal(misses,2,page+' delay '+initialDelay);
   assert.equal(w.i,expectedAwards);assert.equal(w.help,true);
   if(page==='snow-swing')assert.equal(w.dir,1);
  }
 }
});

test('lecture actions hold the demo, then release and clean the same first level',()=>{
 const lesson=JSON.parse(fs.readFileSync(path.join(lessonRoot,'lesson.json'),'utf8'));
 for(const s of lesson.scenes.filter(s=>s.type==='interactive')){
  assert.deepEqual(s.script[0].setState,{demo:true,pause:true,level:1});
  const release=s.script.find(b=>b.waitForDemoResult===true);
  assert.deepEqual(release.setState,{pause:false});
  assert.ok(s.script.some(b=>b.setState?.demo===false&&b.setState.level===1&&b.setState.pause===false));
  for(const id of Object.values(s.gameAudio)){
   const n=Number(id.split('-').at(-1));assert.ok(s.script[n-1].say);
  }
  const other=s.script.findIndex(b=>b.highlight==='#snow-other');
  const target=s.script.findIndex(b=>b.highlight==='#game-target');
  assert.equal(s.script[other+1].say!==undefined,true);
  assert.equal(target,other+2);
  assert.equal(s.script[target+1].say!==undefined,true);
 }
});

test('lesson aim overlays track the real template directions and vanish in flight',async()=>{
 const marble=await drawing('snow-marbles','magnetMarbles','marbles');
 const marbleLevel=marble.config.levels[0],marbleWorld=marble.model.reset(marbleLevel);
 marble.g.data={w:marbleWorld,level:marbleLevel};
 marble.draw();
 let guide=marble.events.find(e=>e.kind==='aim');
 assert.equal(guide.width,12);
 assert.equal(guide.segments[0][0],guide.segments[1][0]);
 marbleWorld.angle=.55;marble.draw();
 guide=marble.events.find(e=>e.kind==='aim');
 assert.ok(guide.segments[1][0]>guide.segments[0][0]);
 marbleWorld.air=true;marble.draw();
 assert.ok(!marble.events.some(e=>e.kind==='aim'));

 const swing=await drawing('snow-swing','fireflySwing','swing');
 const swingLevel=swing.config.levels[0],swingWorld=swing.model.reset(swingLevel);
 swing.g.data={w:swingWorld,level:swingLevel};
 swingWorld.angle=0;
 for(const dir of [-1,1]){
  swingWorld.dir=dir;swing.draw();
  guide=swing.events.find(e=>e.kind==='aim');
  assert.equal(guide.width,12);
  assert.equal(guide.segments[0][0],guide.segments[1][0]);
  assert.equal(Math.sign(guide.segments[1][1]-guide.segments[0][1]),dir);
 }
 swingWorld.air=true;swing.draw();
 assert.ok(!swing.events.some(e=>e.kind==='aim'));
});
