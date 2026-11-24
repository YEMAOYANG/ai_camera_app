const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {runInNewContext}=require('node:vm');
const test=require('node:test');
const root=join(__dirname,'..'),kit=join(root,'..','..','kit','game_templates');
function load(page,template){
  let value;
  const K={gameTemplates:{},highlight(){},ready(){},game(v){value=v;return {follow(){}};}};
  const ctx={K,Image:class{constructor(){this.complete=true;this.naturalWidth=400;this.naturalHeight=300;}},
    document:{querySelectorAll:()=>[]},Classic:{
      create:(config,logic)=>({config,logic}),bot:(...keys)=>({held:k=>keys.includes(k),press:k=>keys.includes(k)}),
      center:(x,y,w,h)=>({x:x-w/2,y:y-h/2,w,h}),ease:(_v,target)=>target,
      clamp:(v,min,max)=>Math.max(min,Math.min(max,v))}};
  runInNewContext(readFileSync(join(kit,template+'.js'),'utf8'),ctx);
  runInNewContext(readFileSync(join(root,'pages',page+'.js'),'utf8'),ctx);
  return {ctx,value};
}
const input=(...keys)=>({held:k=>keys.includes(k),press:k=>keys.includes(k)});
function feedback(){return {move(){},fx(){},drop(){},jump(){},lost(){},award(){},observe(){}};}

test('camera detail is earned from the actual rule result and a fresh handoff clears it',()=>{
  const {ctx,value}=load('photograph-paper-shapes','shutterScout'),l=value.config.levels[0];
  const w=value.logic.reset(l),g={auto:true,paused:true,state:'play',data:{w,level:l}};
  assert.equal(ctx.paperPhotoPresentation(g).earned,null);
  const imgs={icons:new Map(Object.keys(value.config.art.icons).map(k=>[k,{complete:true,naturalWidth:100}]))};
  value.logic.update(w,l,input(),1.45,feedback(),imgs);
  value.logic.update(w,l,input('action'),.016,feedback(),imgs);
  assert.equal(w.photos.length,0);
  assert.equal(ctx.paperPhotoPresentation(g).earned,null);
  for(let frame=0;frame<4000&&!w.photos.length;frame++)
    value.logic.update(w,l,value.logic.pilot(w,l),.016,feedback(),imgs);
  assert.equal(w.photos.length,1);
  const before=JSON.stringify(g);
  assert.equal(ctx.paperPhotoPresentation(g).earned,w.photos[0].view);
  assert.equal(ctx.paperPhotoPresentation(g).hero,'earned');
  assert.equal(JSON.stringify(g),before);
  g.data.w=value.logic.reset(l);g.auto=false;g.paused=false;
  assert.equal(ctx.paperPhotoPresentation(g).earned,null);
  assert.equal(ctx.paperPhotoPresentation(g).hero,null);
});

test('route detail follows actual awarded steps, never a wrong station',()=>{
  const {ctx,value}=load('rebuild-paper-route','bubbleMaze'),l=value.config.levels[0];
  const w=value.logic.reset(l),g={auto:true,paused:true,state:'play',data:{w,level:l}};
  value.logic.update(w,l,input('right'),.016,feedback());
  assert.equal(w.i,0);
  assert.equal(ctx.paperRoutePresentation(g).earned,null);
  for(let frame=0;frame<4000&&!w.i;frame++)
    value.logic.update(w,l,value.logic.pilot(w,l),.016,feedback());
  assert.equal(ctx.paperRoutePresentation(g).earned,'A');
  assert.equal(ctx.paperRoutePresentation(g).goal,'B');
  g.data.w=value.logic.reset(l);g.auto=false;g.paused=false;
  assert.equal(ctx.paperRoutePresentation(g).earned,null);
  assert.equal(ctx.paperRoutePresentation(g).hero,false);
});

test('camera detail avoids original in-board controls without shrinking for real outside rails',()=>{
  const {ctx}=load('photograph-paper-shapes','shutterScout');
  const button={left:686,top:609,right:836,bottom:703,width:150,height:94};
  ctx.document.querySelectorAll=()=>[{getBoundingClientRect:()=>button}];
  let rect=ctx.paperPhotoSafeRect({canvas:{getBoundingClientRect:()=>({left:0,top:0,right:1280,bottom:720,width:1280,height:720})}},
    {x:120,y:100,w:1040,h:600});
  assert.ok(rect.y+rect.h<609);
  const rail={left:8,top:160,right:52,bottom:204,width:44,height:44};
  ctx.document.querySelectorAll=()=>[{getBoundingClientRect:()=>rail}];
  rect=ctx.paperPhotoSafeRect({canvas:{getBoundingClientRect:()=>({left:126,top:150,right:338,bottom:269,width:212,height:119})}},
    {x:120,y:100,w:1040,h:600});
  assert.equal(rect.h,600);
});

test('live route picture panels stay outside every authored maze and change no world state',()=>{
  const {value}=load('rebuild-paper-route','bubbleMaze');
  for(const level of value.config.levels){
    const world=value.logic.reset(level);world.i=1;
    const g={auto:false,paused:false,state:'play',data:{w:world,level},follow(){}};
    value.setup(g);
    const rectangles=[],before=JSON.stringify(g);
    value.drawTop(g,{fillRect:(x,y,w,h)=>rectangles.push({x,y,w,h}),drawImage(){}});
    assert.equal(rectangles.length,2);
    for(const r of rectangles)assert.ok(r.x+r.w<=world.ox||r.x>=world.ox+world.map[0].length*67);
    assert.equal(JSON.stringify(g),before);
  }
});
