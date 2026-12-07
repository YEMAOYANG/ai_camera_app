import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import test from 'node:test';
import {validateDemoHandoffSequence} from '../prevoice_native_preview.mjs';

const hash=value=>createHash('sha256').update(value).digest('hex');
function fixture(){
  const identity={documentToken:'12345678-1234-1234-1234-123456789abc',timeOrigin:1000000};
  const authored={sceneId:'scene-fixture',sourceContentSha256:'a'.repeat(64),throughHandoffActionsSha256:'b'.repeat(64)};
  for(const [kind,state]of Object.entries({prepare:{demo:true,level:1,pause:true},run:{pause:false},handoff:{demo:false,level:1}})){
    authored[kind]={actionId:kind,state,stateSha256:hash(JSON.stringify(state)),actionSha256:hash(kind)};
  }
  const state=(ms,auto,progress,paused=false,between=false)=>{
    const worldJson=JSON.stringify({items:progress?[{view:'top'}]:[]});
    return {frameIdentity:identity,gameIdentityStable:true,epochMs:1000000+ms,
      status:{auto,level:1,state:between?'between':'play',misses:0},progress,score:0,paused,
      errors:[],log:between?['demo:action:1']:[],worldJson,worldSha256:hash(worldJson)};
  };
  const capture=(phase,ms,progress)=>({phase,ok:true,profile:{passed:true},renderChain:true,
    state:{status:{auto:true,level:1,state:phase==='first-result'?'between':'play'},progress},sequenceFrame:{phase,execution:'autopilot',
      sceneId:authored.sceneId,sourceContentSha256:authored.sourceContentSha256,frameIdentity:identity,
      gameIdentityStable:true,startEpochMs:1000000+ms,endEpochMs:1000010+ms}});
  const sequence={schemaVersion:'mira.courseware.authored-demo-handoff-sequence.v1',authored,frameIdentity:identity,
    commands:[
      {kind:'prepare',source:authored.prepare,before:state(20,false,0),after:state(21,true,0,true)},
      {kind:'run',source:authored.run,before:state(50,true,0,true),after:state(51,true,0)},
      {kind:'handoff',source:authored.handoff,before:state(100,true,1,false,true),after:state(101,false,0)}],
    prepareRendered:{...state(25,true,0,true),observedAnimationFrames:2},
    firstResultRendered:{...state(60,true,1,false,true),observedAnimationFrames:2},
    handoffRendered:{...state(110,false,0),observedAnimationFrames:2},
    initial:capture('initial',30,0),firstResult:capture('first-result',70,1)};
  return {sequence,authored};
}

test('original first demo and actual clean-world handoff preserve one frame and ordered epochs',()=>{
  const {sequence,authored}=fixture();
  assert.equal(validateDemoHandoffSequence(sequence,authored),true);
});

test('counter zero alone cannot disguise the old result still in the actual world',()=>{
  const {sequence,authored}=fixture();
  const after=sequence.commands[2].after;
  after.worldJson=sequence.commands[2].before.worldJson;
  after.worldSha256=hash(after.worldJson);
  assert.equal(after.progress,0);assert.equal(after.score,0);
  assert.throws(()=>validateDemoHandoffSequence(sequence,authored),/did not reset/);
});

test('wrong original source, scene, order, frame and relabelled result fail',()=>{
  const changes=[
    (s,a)=>a.handoff.actionId='invented-reset',
    s=>s.commands.reverse(),
    s=>s.firstResult.sequenceFrame.startEpochMs=1000001,
    s=>s.firstResult.sequenceFrame.sceneId='another-scene',
    s=>s.firstResult.phase='player-result',
    s=>s.firstResult.sequenceFrame.execution='trusted-operator',
    s=>s.handoffRendered.observedAnimationFrames=0,
    s=>s.commands[2].after.gameIdentityStable=false,
    s=>s.commands[2].after.frameIdentity={...s.frameIdentity,documentToken:'another-document'},
  ];
  for(const change of changes){
    const {sequence,authored}=fixture();const expected=structuredClone(authored);
    change(sequence,expected);assert.throws(()=>validateDemoHandoffSequence(sequence,expected));
  }
});

test('an opted-in trusted Start compares the complete live learner world, preserving the teacher world',()=>{
  const {sequence,authored}=fixture();
  const world=JSON.stringify({targets:[3,8,4],velocity:0,time:0,used:[]});
  const baseline={...structuredClone(sequence.handoffRendered),epochMs:1000014,
    worldJson:world,worldSha256:hash(world)};
  delete baseline.observedAnimationFrames;
  baseline.status.levelMisses=0;
  const mode='trusted-public-start';
  sequence.freshLearnerStart={mode,click:{trusted:true,ms:13},state:baseline,
    rendered:{...structuredClone(baseline),epochMs:1000018,observedAnimationFrames:2},
    window:{sceneId:authored.sceneId,sourceContentSha256:authored.sourceContentSha256,
      frameIdentity:sequence.frameIdentity,gameIdentityStable:true,startEpochMs:1000014,endEpochMs:1000018},
    target:{visible:{width:44,height:44},samplePointsHit:true},
    playfield:{visible:{width:240,height:135},samplePointsHit:true}};
  const after=sequence.commands[2].after;
  Object.assign(after,{worldJson:world,worldSha256:hash(world)});
  after.status.levelMisses=0;
  const down={type:'pointerdown',trusted:true,pointerType:'touch',ms:10};
  const up={type:'pointerup',trusted:true,pointerType:'touch',ms:12};
  const setup={down,up,events:[down,up],before:{status:{state:'ready'}}};
  assert.notEqual(sequence.commands[0].after.worldSha256,after.worldSha256);
  assert.equal(validateDemoHandoffSequence(sequence,authored,mode,setup),true);
  assert.throws(()=>validateDemoHandoffSequence(sequence,authored));
  for(const edit of [
    s=>s.freshLearnerStart.click.trusted=false,
    s=>s.freshLearnerStart.click.ms=9,
    s=>s.freshLearnerStart.window.sourceContentSha256='c'.repeat(64),
    s=>s.freshLearnerStart.state.frameIdentity={...s.frameIdentity,documentToken:'other'},
    s=>delete s.freshLearnerStart,
    ...[{targets:[8,3,4]},{velocity:1},{time:1}].map(change=>s=>{
      const handoff=s.commands[2].after;
      handoff.worldJson=JSON.stringify({...JSON.parse(world),...change});
      handoff.worldSha256=hash(handoff.worldJson);
    }),
  ]){
    const broken=structuredClone(sequence);
    edit(broken);assert.throws(()=>validateDemoHandoffSequence(broken,authored,mode,setup));
  }
});
