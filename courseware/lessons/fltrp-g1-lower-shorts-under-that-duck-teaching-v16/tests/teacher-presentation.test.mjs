import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

function load(name,version=null){
  const configs=[];
  const context=vm.createContext({K:{ready(){},game(){},onState(){},gameTemplates:{
    orchardCatch(config){configs.push(config);return {};},listenDelivery(config){configs.push(config);return {};}}}});
  const path=new URL(version?'../../fltrp-g1-lower-shorts-under-that-duck-teaching-'+version+'/pages/'+name+'.js':'../pages/'+name+'.js',import.meta.url);
  vm.runInContext(fs.readFileSync(path,'utf8'),context);
  return {context,config:JSON.parse(JSON.stringify(configs[0]))};
}
const catchPage=load('catch-the-shoes').context,delivery=load('deliver-to-owners').context;
const board={left:118,top:36.375,width:212,height:119.25};
const rect=(left,top,width=48,height=48)=>({left,top,width,height,right:left+width,bottom:top+height});
const controls=[rect(6,44),rect(6,100),rect(338,72),rect(394,72),rect(338,16),rect(338,128),rect(394,16)];

for(const name of ['catch-the-shoes','deliver-to-owners'])test(name+' keeps every approved rule, level, cue and voice-lead configuration',()=>{
  assert.deepEqual(load(name).config,load(name,'v13').config);
});

test('the minimum-screen landing mark keeps the real lane centre and span',()=>{
  for(const landing of [350,640,930]){
    const mark=catchPage.shoreLandingMark(board,landing);
    assert.equal(mark.width,108*212/1280);
    assert.equal(mark.height,6);
    assert.ok(Math.abs(mark.left+mark.width/2-(board.left+landing*212/1280))<1e-10);
    assert.ok(Math.abs(mark.top+mark.height/2-(board.top+494.5*119.25/720))<1e-10);
    for(const button of controls)assert.equal(delivery.shoreOverlaps(mark,button),false);
  }
  assert.equal(catchPage.shoreLandingMark(board,0),null);
  assert.equal(catchPage.shoreLandingMark({...board,width:0},350),null);
});

test('the original highlight points to both shoes and the actual landing line until its original successor',()=>{
  const entries=new Map(['#shore-catch-falling','#shore-catch-landing'].map(id=>{
    const values=new Set();return [id,{offsetWidth:1,classList:{add:v=>values.add(v),remove:v=>values.delete(v),contains:v=>values.has(v)}}];
  }));
  const kit={highlight(){},$$(selector){return entries.has(selector)?[entries.get(selector)]:[];},
    game:{current:{auto:true,autoLoop:true,level:0,state:'play',paused:true}}};
  const timers=[];const held=catchPage.shoreTeacherHighlightHold(kit,{setTimeout:fn=>timers.push(fn),clearTimeout(){}});
  held.highlight('#shore-catch-falling');
  assert.equal(timers.length,0,'the first teacher statement is bounded by original actions, not a guessed timeout');
  for(const entry of entries.values())assert.equal(entry.classList.contains('teach-hl'),true);
  held.highlight('#shore-catch-basket');
  for(const entry of entries.values())assert.equal(entry.classList.contains('teach-hl'),false);
});

test('the minimum-screen crop contains the complete occupied van and avoids all seven controls',()=>{
  const layout=delivery.shoreLayout('delivery',board,448,192,controls);
  assert.equal(layout.boxes[1].width,96);assert.equal(layout.boxes[1].height,86);
  const box=layout.boxes[1];
  for(const button of controls)assert.equal(delivery.shoreOverlaps(box,button),false);
  for(const name of ['under','beside','navy','socks'])for(const heading of ['left','right','up','down']){
    const plan=delivery.shoreCargoPlan(name,heading);
    assert.ok(plan.goods.left>plan.bay.left&&plan.goods.top>plan.bay.top);
    assert.ok(plan.goods.left+plan.goods.width<plan.bay.left+plan.bay.width);
    assert.ok(plan.goods.top+plan.goods.height<plan.bay.top+plan.bay.height);
    assert.ok(plan.bay.left>=plan.vehicle.left&&plan.bay.top>=plan.vehicle.top);
    assert.ok(plan.bay.left+plan.bay.width<=plan.vehicle.left+plan.vehicle.width);
    assert.ok(plan.bay.top+plan.bay.height<=plan.vehicle.top+plan.vehicle.height);
    assert.equal(plan.mirror,heading==='left');
    assert.ok(plan.vehicle.left+plan.vehicle.width<96&&plan.vehicle.top+plan.vehicle.height<86);
  }
  assert.equal(delivery.shoreCargoPlan(null,'left'),null);
  assert.equal(delivery.shoreCargoPlan('nina','left'),null);
});

test('wide cargo placement rejects clipping or any single control intersection',()=>{
  const wide={left:0,top:0,width:1000,height:562.5},viewport={width:1000,height:563};
  const clear=controls.map((r,i)=>rect(10+i*55,480));
  const box=delivery.shoreCargoPlacement(wide,viewport,clear);assert.ok(box);
  assert.equal(box.width,96);assert.equal(box.height,86);
  for(let i=0;i<7;i++){
    const changed=clear.map((r,j)=>i===j?rect(box.left+1,box.top+1):r);
    assert.equal(delivery.shoreCargoPlacement(wide,viewport,changed),null);
  }
  assert.equal(delivery.shoreCargoPlacement(wide,{width:box.left+95,height:563},clear),null);
  assert.equal(delivery.shoreCargoPlacement(wide,viewport,clear.slice(1)),null);
});

test('cargo paints the existing van before the actual garment and clips the garment to its bay',()=>{
  for(const carried of ['under','beside','navy','socks'])for(const heading of ['left','right']){
    const calls=[],context={save(){calls.push(['save']);},restore(){calls.push(['restore']);},
      translate(...args){calls.push(['translate',...args]);},scale(...args){calls.push(['scale',...args]);},
      beginPath(){},rect(...args){calls.push(['rect',...args]);},clip(){calls.push(['clip']);},
      drawImage(image,...args){calls.push(['image',image.name,...args]);},strokeRect(...args){calls.push(['outline',...args]);}};
    const images=Object.fromEntries(['van','shorts','navy','socks'].map(name=>[name,{name,complete:true,naturalWidth:384,naturalHeight:384}]));
    const plan=delivery.shoreCargoPlan(carried,heading);
    assert.equal(delivery.shorePaintCargo(context,images,plan),true);
    const draws=calls.filter(c=>c[0]==='image');assert.deepEqual(draws.map(c=>c[1]),['van',plan.name]);
    const goods=draws[1],bay=plan.bay;
    assert.ok(goods[6]>=bay.left&&goods[7]>=bay.top);
    assert.ok(goods[6]+goods[8]<=bay.left+bay.width&&goods[7]+goods[9]<=bay.top+bay.height);
    assert.ok(calls.findIndex(c=>c[0]==='clip')<calls.findIndex(c=>c===goods));
    images[plan.name].complete=false;
    assert.equal(delivery.shorePaintCargo(context,images,plan),false);
  }
});
