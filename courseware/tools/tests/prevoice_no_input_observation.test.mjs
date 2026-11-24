import assert from 'node:assert/strict';
import test from 'node:test';
import {runInNewContext} from 'node:vm';
import {installNoInputObserver,summarizeNoInputObservation,observeNoInputInterval,summarizeNoInputPictures} from '../prevoice_native_preview.mjs';

function state(epochMs=1000){return {frameIdentity:{documentToken:'game-document',timeOrigin:100},gameIdentityStable:true,
  epochMs,status:{auto:false,level:1,state:'play',misses:0},paused:false,progress:0,score:0};}
function sample(){return {sceneId:'scene-example',requestedMs:1200,before:state(),after:state(2400),
  surfaces:['student-shell','native','game'].map(surface=>({surface,before:{token:surface,documentToken:surface,
    timeOrigin:100,epochMs:990,events:[],invalidations:[]},after:{token:surface,documentToken:surface,
    timeOrigin:100,epochMs:2410,events:[],invalidations:[]}}))};}
test('real interval and empty observed inputs are reported without a new capture phase',()=>{
  const input=sample(),before=JSON.stringify(input),report=summarizeNoInputObservation(input);
  assert.equal(report.passed,true);assert.equal(report.elapsedMs,1400);
  assert.equal(report.execution,'passive-observation');assert.equal(report.actualStudentAcceptance,false);
  assert.equal(JSON.stringify(input),before);assert.equal('worldJson'in report.before,false);
});
test('input, reset, document loss and short real time cannot be labelled as passive zero handoff',()=>{
  for(const change of [x=>{x.after.epochMs=2199;},x=>{x.after.frameIdentity.documentToken='new';},
    x=>{x.after.status.auto=true;},x=>{x.after.progress=1;},x=>{x.after.score=100;},
    x=>{x.after.status.misses=1;},x=>{x.after.paused=true;},x=>{x.surfaces[1].after.documentToken='new';},
    x=>{x.surfaces[2].after.events.push({type:'keydown',trusted:true,epochMs:1500});},
    x=>{x.surfaces[2].after.events.push({type:'keydown',trusted:false,epochMs:1500});},
    x=>{x.surfaces[0].after.invalidations.push({type:'pagehide',epochMs:1500});},
    x=>{x.surfaces[0].error='missing document';},x=>{x.requestedMs=5001;},
    x=>{delete x.before.frameIdentity.documentToken;delete x.after.frameIdentity.documentToken;},
    x=>{x.surfaces[0].before.documentToken='';x.surfaces[0].after.documentToken='';}]){
    const input=sample();change(input);assert.equal(summarizeNoInputObservation(input).passed,false);
  }
});
function observerFixture(){
  let clock=1;const listeners=new Map();
  const target={addEventListener(type,fn){listeners.set(type,fn);},removeEventListener(type,fn){if(listeners.get(type)===fn)listeners.delete(type);}};
  const context={...target,document:{...target,hidden:false},crypto:{randomUUID:()=> 'observer-document'},
    performance:{timeOrigin:100,now:()=>clock}};context.window=context;
  runInNewContext('('+installNoInputObserver.toString()+')',context);
  const start=runInNewContext('('+installNoInputObserver.toString()+')("owned-token")',context);
  return {context,start,listeners,clock(value){clock=value;}};
}
test('actual observer function records trusted and script input, then removes only its own listeners',()=>{
  const f=observerFixture();f.clock(20);
  f.listeners.get('keydown')({type:'keydown',isTrusted:true});
  f.listeners.get('pointerdown')({type:'pointerdown',isTrusted:false});
  const result=structuredClone(f.context.__prevoiceNoInputObserver.finish());
  assert.deepEqual(result.events.map(x=>[x.type,x.trusted]),[['keydown',true],['pointerdown',false]]);
  assert.equal(f.listeners.size,0);assert.equal(f.context.__prevoiceNoInputObserver,undefined);
});
test('interval waits using the document clock and captures zero exactly once while all surfaces remain observed',async()=>{
  let epoch=1000,captures=0;const active=new Set();
  const main={};const native={parentFrame:()=>main};const game={parentFrame:()=>native};
  for(const frame of [main,native,game])frame.evaluate=async(fn,arg)=>{
    if(fn===installNoInputObserver){active.add(frame);return {token:arg,documentToken:'surface',timeOrigin:100,epochMs:epoch,events:[],invalidations:[]};}
    if(fn.toString().includes('__prevoiceSequenceObserver.read'))return {...state(epoch),worldJson:'{}',errors:[],log:[]};
    assert.ok(active.delete(frame));return {token:arg,documentToken:'surface',timeOrigin:100,epochMs:epoch,events:[],invalidations:[]};
  };
  game.waitForFunction=async(fn,arg)=>{assert.equal(arg.ms,1200);assert.equal(arg.start,1000);epoch+=1200;};
  const result=await observeNoInputInterval({mainFrame:()=>main},native,game,{id:'scene-example'},1200,async()=>{
    assert.equal(active.size,3);assert.equal(epoch,2200);captures++;epoch+=80;
  });
  assert.equal(result.passed,true);assert.equal(result.elapsedMs,1280);assert.equal(captures,1);assert.equal(active.size,0);
});

function pictureSample(){
  const observation=summarizeNoInputObservation(sample());
  observation.surfaces[2].after.gameSamples=[{...state(990),worldIdentityStable:true},{...state(2410),worldIdentityStable:true}];
  const capture=(phase,start,end,execution)=>({phase,ok:true,profile:{passed:true},renderChain:true,trustedInputs:[],
    screenshot:{sha256:'a'.repeat(64)},state:{...state(),failures:0},sequenceFrame:{sceneId:'scene-example',
      sourceContentSha256:'b'.repeat(64),phase,execution,frameIdentity:state().frameIdentity,gameIdentityStable:true,
      startEpochMs:start,endEpochMs:end}});
  return {observation,startCapture:capture('no-input-start',1010,1050,'passive-observation'),
    endCapture:capture('player-initial',2300,2350,'trusted-operator')};
}
test('opt-in passive PNG pair encloses the wait without relabelling a teacher frame',()=>{
  const input=pictureSample(),result=summarizeNoInputPictures(input);
  assert.equal(result.passed,true);assert.equal(result.schemaVersion,'mira.courseware.prevoice-no-input-observation.v2');
  assert.equal(result.startCapture.phase,'no-input-start');assert.equal(result.endCapturePhase,'player-initial');
  for(const change of [x=>{delete x.startCapture;},x=>{x.startCapture.sequenceFrame.startEpochMs=999;},
    x=>{x.startCapture.sequenceFrame.endEpochMs=1200;},x=>{x.endCapture.trustedInputs=[{}];},
    x=>{x.startCapture.state.progress=1;},x=>{x.endCapture.sequenceFrame.frameIdentity={documentToken:'wrong',timeOrigin:100};},
    x=>{x.observation.surfaces[2].after.gameSamples[0].worldIdentityStable=false;}]){
    const changed=pictureSample();change(changed);assert.equal(summarizeNoInputPictures(changed).passed,false);
  }
});
test('passive observer sees an intervening reset and a hidden surface, without changing either',()=>{
  let clock=1,callback;const listeners=new Map(),world={};
  const target={addEventListener(type,fn){listeners.set(type,fn);},removeEventListener(type,fn){if(listeners.get(type)===fn)listeners.delete(type);}};
  const node={isConnected:true,checkVisibility:()=>true,getBoundingClientRect:()=>({width:640,height:300})};
  const g={data:{w:world}},context={...target,document:{...target,hidden:false,body:node},
    crypto:{randomUUID:()=> 'observer-document'},performance:{timeOrigin:100,now:()=>clock},
    requestAnimationFrame(fn){callback=fn;return 1;},cancelAnimationFrame(){},K:{game:{current:g}},
    __prevoiceSequenceObserver:{read:()=>state(100+clock)}};context.window=context;
  runInNewContext('('+installNoInputObserver.toString()+')({token:"owned",observeGame:true,observeVisibility:true})',context);
  clock=20;g.data.w={};node.checkVisibility=()=>false;callback();
  const result=structuredClone(context.__prevoiceNoInputObserver.finish());
  assert.ok(result.invalidations.some(r=>r.type==='handoff-state-changed'));
  assert.ok(result.invalidations.some(r=>r.type==='surface-hidden-or-detached'));
  assert.equal(listeners.size,0);assert.equal(g.data.w===world,false);
});
test('opt-in actual interval calls start before waiting and end while all three observers remain active',async()=>{
  let epoch=1000;const active=new Set(),order=[];
  const main={},native={parentFrame:()=>main},game={parentFrame:()=>native};
  for(const frame of [native,game])frame.frameElement=async()=>({dispose:async()=>{}});
  for(const frame of [main,native,game])frame.evaluate=async(fn,arg)=>{
    if(fn===installNoInputObserver){active.add(frame);return {token:arg.token,documentToken:'surface',timeOrigin:100,
      epochMs:epoch,events:[],invalidations:[]};}
    if(fn.toString().includes('__prevoiceSequenceObserver.read'))return {...state(epoch),worldJson:'{}',errors:[],log:[]};
    assert.ok(active.delete(frame));return {token:arg,documentToken:'surface',timeOrigin:100,epochMs:epoch,
      events:[],invalidations:[],...(frame===game?{gameSamples:[{...state(1000),worldIdentityStable:true},
        {...state(epoch),worldIdentityStable:true}]}:{})};
  };
  game.waitForFunction=async(fn,arg)=>{assert.equal(arg.start,1050);assert.equal(arg.ms,1200);order.push('wait');epoch=2250;};
  const captures=pictureSample();
  const result=await observeNoInputInterval({mainFrame:()=>main},native,game,{id:'scene-example'},1200,async()=>{
    assert.equal(active.size,3);order.push('end');const picture=captures.endCapture;
    picture.sequenceFrame.startEpochMs=epoch;epoch+=50;picture.sequenceFrame.endEpochMs=epoch;return picture;
  },async()=>{assert.equal(active.size,3);order.push('start');epoch=1050;return captures.startCapture;});
  assert.equal(result.passed,true,result.error);assert.deepEqual(order,['start','wait','end']);assert.equal(active.size,0);
});
