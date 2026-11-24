import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import vm from 'node:vm';

const directory=path.dirname(fileURLToPath(import.meta.url));
const repository=path.resolve(directory,'../../..');
const plain=value=>JSON.parse(JSON.stringify(value));
const input=(...keys)=>({press:key=>keys.includes(key),held:key=>keys.includes(key)});

function load(page,template,{decodeError=false}={}){
  let model,config,updateCalls=0,options;
  const buttons=['left','right','up','down','action'].map((key,i)=>({dataset:{arcInput:key},bounds:{x:600+i*110,y:610,w:94,h:94}}));
  const sandbox={console,Image:class{
    complete=true;naturalWidth=680;naturalHeight=420;
    decode(){return decodeError?Promise.reject(new Error('decode refused')):Promise.resolve();}
  },K:{gameTemplates:{},hud(){},owl(){},ready(){},
    $(selector){return buttons.find(b=>selector.includes('"'+b.dataset.arcInput+'"'))??null;},
    $$(){return buttons;},pos(button){return button.bounds;},
    game(value){options=value;},draw:{},},
    Classic:{box(){},text(){},sprite(){},token(){},
      ease:(from,to)=>to,clamp:(n,a,b)=>Math.max(a,Math.min(b,n)),
      center:(x,y,w,h)=>({x:x-w/2,y:y-h/2,w,h}),bot:(...keys)=>input(...keys),
      create(c,m){config=c;model=m;c.levels.forEach(m.validate);return {
        setup(){},draw(){},update(){updateCalls++;},
      };}}};
  const context=vm.createContext(sandbox);
  vm.runInContext(readFileSync(path.join(repository,'courseware/kit/game_templates',template+'.js'),'utf8'),context);
  vm.runInContext(readFileSync(path.join(directory,'pages',page+'.js'),'utf8')+
    '\nglobalThis.exposed='+(template==='bubbleMaze'?'CampusRouteV9':'CampusPhotoV9')+';',context);
  return {model,config,options,surface:context.exposed,buttons,updates:()=>updateCalls};
}
function feedback(){
  const record={awards:0,misses:0,observations:[]};
  return {record,fx(){},move(){},jump(){},drop(){},
    award(){record.awards++;},lost(){record.misses++;},
    observe(trial,views){record.observations.push({trial,views:plain(views)});}};
}
const cameraImages=icons=>({icons:new Map(Object.keys(icons).map(key=>[key,{complete:true,naturalWidth:680}]))});
function photoAt(surface,model,world,level,state,fb,images){
  let found=false;
  for(let t=0;t<20;t+=.03){
    const next=surface.subject({t:t+.01},level);
    if(next.state!==state)continue;
    world.t=t;world.x=next.x;world.y=next.y;world.delay=0;
    model.update(world,level,input('action'),.01,fb,images);found=true;break;
  }
  assert.equal(found,true,'the chosen state must actually occur');
}

test('all three new map levels finish through the approved mechanic and its own pilot',()=>{
  const {model,config}=load('follow-the-route','bubbleMaze');
  for(const level of config.levels){
    const world=model.reset(level),fb=feedback();
    for(let n=0;n<20000&&fb.record.awards<level.route.length+1;n++){
      model.update(world,level,model.pilot(world,level),.02,fb);
    }
    assert.equal(fb.record.awards,level.route.length+1);
    assert.equal(fb.record.misses,0);
  }
});

test('a later landmark reached out of order is a real miss and leaves no receipt',()=>{
  const {model,config,surface}=load('follow-the-route','bubbleMaze');
  const level=config.levels[0],world=model.reset(level),fb=feedback();
  world.x=2;world.y=1;world.vx=2;world.vy=1;
  model.update(world,level,input('right'),.3,fb);
  assert.equal(fb.record.misses,1);assert.equal(fb.record.awards,0);
  assert.deepEqual(plain(surface.visited(world,level)),[]);
  assert.equal(world.map[1][3],'B');
});

test('paper barrier needs the actual action input, then first arrival alone supplies the receipt',()=>{
  const {model,config,surface}=load('follow-the-route','bubbleMaze');
  const level=config.levels[0],world=model.reset(level),fb=feedback();
  model.update(world,level,input('right'),.3,fb);
  assert.equal(world.x,1);assert.equal(world.map[3][2],'+');
  model.update(world,level,input('action'),.07,fb);
  assert.equal(world.map[3][2],'.');assert.equal(fb.record.awards,0);
  model.update(world,level,input('right'),.3,fb);model.update(world,level,input('right'),.3,fb);
  assert.equal(fb.record.awards,1);assert.deepEqual(plain(surface.visited(world,level)),['A']);
  assert.deepEqual(plain(surface.visited(model.reset(level),level)),[]);
});

test('spoken cardinal turns agree with the first two maps and retain a fixed north',()=>{
  const {config,surface}=load('follow-the-route','bubbleMaze');
  const [one,two]=config.levels;
  const s=surface.position(one,'S'),a=surface.position(one,'A'),b=surface.position(one,'B');
  assert.equal(a.y,s.y);assert.ok(a.x>s.x);assert.equal(b.x,a.x);assert.ok(b.y<a.y);
  const start=surface.position(two,'S'),plant=surface.position(two,'C'),bench=surface.position(two,'D');
  assert.equal(plant.x,start.x);assert.ok(plant.y<start.y);assert.equal(bench.y,plant.y);assert.ok(bench.x>plant.x);
});

test('wrong camera angle is a miss with no photograph or observation',()=>{
  const {surface,model,config}=load('check-the-place','shutterScout');
  const level=config.levels[0],world=model.reset(),fb=feedback();
  photoAt(surface,model,world,level,0,fb,cameraImages(surface.icons));
  assert.equal(fb.record.misses,1);assert.equal(world.photos.length,0);
  assert.deepEqual(fb.record.observations,[]);
});

test('one genuine photo is not a pair; the second required angle produces the exact actual pair',()=>{
  const {surface,model,config}=load('check-the-place','shutterScout');
  const level=config.levels[0],world=model.reset(),fb=feedback(),images=cameraImages(surface.icons);
  photoAt(surface,model,world,level,1,fb,images);
  assert.deepEqual(plain(surface.views(world)),['reading-top']);
  assert.deepEqual(fb.record.observations,[]);
  photoAt(surface,model,world,level,0,fb,images);
  assert.equal(fb.record.awards,2);
  assert.deepEqual(fb.record.observations,[{trial:'paired',views:{top:'reading-top',side:'reading-front'}}]);
});

test('every place records its own two registered views and a new world clears all photos',()=>{
  const {surface,model,config}=load('check-the-place','shutterScout');
  for(const level of config.levels){
    const world=model.reset(),fb=feedback(),images=cameraImages(surface.icons);
    photoAt(surface,model,world,level,1,fb,images);photoAt(surface,model,world,level,0,fb,images);
    assert.deepEqual(plain(surface.views(world)),[level.photoViews.top,level.photoViews.side]);
    assert.deepEqual(fb.record.observations[0].views,plain(level.photoViews));
    assert.deepEqual(plain(surface.views(model.reset())),[]);
  }
});

test('a not-yet-loaded real view cannot be awarded or exported',()=>{
  const {surface,model,config}=load('check-the-place','shutterScout');
  const level=config.levels[0],world=model.reset(),fb=feedback(),images=cameraImages(surface.icons);
  images.icons.get('reading-top').complete=false;
  photoAt(surface,model,world,level,1,fb,images);
  assert.equal(fb.record.awards,0);assert.equal(world.photos.length,0);assert.deepEqual(fb.record.observations,[]);
});

test('both lesson presentations hold updates until decoded and propagate a decode failure',async()=>{
  for(const [page,template]of [['follow-the-route','bubbleMaze'],['check-the-place','shutterScout']]){
    const good=load(page,template);good.options.update({},.02);assert.equal(good.updates(),0);
    await new Promise(resolve=>setImmediate(resolve));
    good.options.update({},.02);assert.equal(good.updates(),1);
    const bad=load(page,template,{decodeError:true});await new Promise(resolve=>setImmediate(resolve));
    assert.throws(()=>bad.options.update({},.02),/decode refused/);assert.equal(bad.updates(),0);
  }
});

test('teacher control anchors measure the actual template buttons rather than invented button coordinates',()=>{
  for(const [page,template]of [['follow-the-route','bubbleMaze'],['check-the-place','shutterScout']]){
    const loaded=load(page,template),followers=new Map();
    const g={data:{},follow:(id,fn)=>followers.set(id,fn)};loaded.options.setup(g);
    const target=template==='bubbleMaze'?'#route-east-control':'#photo-shutter-control';
    const key=template==='bubbleMaze'?'right':'action';
    const button=loaded.buttons.find(b=>b.dataset.arcInput===key);
    assert.deepEqual(followers.get(target)(),button.bounds);
    button.bounds={x:50,y:60,w:48,h:48};assert.deepEqual(followers.get(target)(),button.bounds);
  }
});

test('photograph gallery paints only actual photos, even when the next target is a different angle',async()=>{
  const loaded=load('check-the-place','shutterScout');await new Promise(resolve=>setImmediate(resolve));
  const level=loaded.config.levels[0],world=loaded.model.reset();world.photos=[{view:'reading-top',state:1}];
  const painted=[],context={fillRect(){},drawImage(image){painted.push(image.src);}};
  loaded.options.draw({data:{w:world,level}},context);
  assert.equal(painted.length,2); // One expected target, one actual collected view.
  assert.match(painted[0],/checkpoint-front-reading/);assert.match(painted[1],/checkpoint-top-reading/);
});

test('the narrow public route keeps every interior cell inside its actual free rectangle',()=>{
  const {surface,config}=load('follow-the-route','bubbleMaze');
  for(const level of config.levels){
    const box=surface.publicLayout(272,184,level);
    assert.ok(box.cell>=28,'the third level must retain a usable map cell');
    assert.ok(box.left>=4&&box.top>=62);
    assert.ok(box.left+box.columns*box.cell<=268);
    assert.ok(box.top+box.rows*box.cell<=180);
  }
  assert.ok(surface.publicLayout(272,184,config.levels[0]).cell>=37);
});

test('camera projection keeps the genuine target and complete controllable frame visible even at input limits',()=>{
  const {surface,config}=load('check-the-place','shutterScout');
  for(const level of config.levels)for(const x of [143,640,1137])for(const y of [167,342,523])for(const help of [false,true]){
    const world={x,y,t:1.3,help};const p=surface.publicProjection(world,level,272,184);
    assert.ok(p.scale>0);
    const rectangles=[
      [x-p.tol,y-p.tol*.71,p.tol*2,p.tol*1.42],
      [p.subject.x-90,p.subject.y-77,180,154],
    ];
    for(const [left,top,width,height]of rectangles){
      const bounds={left:p.x+left*p.scale,top:p.y+top*p.scale,right:p.x+(left+width)*p.scale,bottom:p.y+(top+height)*p.scale};
      assert.ok(bounds.left>=5.9&&bounds.right<=266.1);
      assert.ok(bounds.top>=65.9&&bounds.bottom<=178.1);
    }
  }
});

test('initial public camera target is large while projection leaves the actual model unchanged',()=>{
  const {surface,model,config}=load('check-the-place','shutterScout');
  const world=model.reset(),before=plain(world);
  const p=surface.publicProjection(world,config.levels[0],272,184);
  assert.ok(180*p.scale>=94&&154*p.scale>=80);
  assert.deepEqual(plain(world),before);
});


test('compact route records begin empty and add only genuinely accepted visits',()=>{
  const {surface,model,config}=load('follow-the-route','bubbleMaze');
  const level=config.levels[0],world=model.reset(level),fb=feedback();
  const before=surface.publicHeader(world,level,272,true);
  assert.equal(before.goal,'A');assert.deepEqual(plain(before.records),[]);
  model.update(world,level,input('action'),.07,fb);
  model.update(world,level,input('right'),.3,fb);model.update(world,level,input('right'),.3,fb);
  const after=surface.publicHeader(world,level,272,true);
  assert.equal(after.goal,'A','teacher first-goal pointing remains stable through the result');
  assert.deepEqual(plain(after.records.map(r=>r.key)),['A']);
  assert.ok(after.records[0].x>=166&&after.records[0].w>=48);
  assert.equal(surface.publicHeader(world,level,272,false).goal,'B');
  assert.deepEqual(plain(surface.publicHeader(model.reset(level),level,272,false).records),[]);
});

test('paused compact route shows the accepted arrival rather than unfinished easing',()=>{
  const {surface}=load('follow-the-route','bubbleMaze');
  const world={x:3,y:3,vx:2.28,vy:3,i:1};
  const before=plain(world);
  assert.deepEqual(plain(surface.publicPlayer(world)),{x:3,y:3});
  assert.deepEqual(plain(world),before);
});
