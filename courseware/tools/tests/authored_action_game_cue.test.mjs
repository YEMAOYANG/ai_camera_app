// Synthetic event/PCM protocol tests; these are not actual Native evidence.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { bindExcerptTrace, bindFirstGameGoal, bindOriginalHelpClip, excerptSha256, gameCueSignal, marbleRay, matchesLevelCueRole,
  validateGameCueObservation, validateGameClock, validateLevelAdvance, validateTaskReplay,
  waitForOriginalPlayerClips } from '../authored_action_excerpt.mjs';
import { classicNextLevelButton } from '../prevoice_native_preview.mjs';

test('compiled level cue roles bind the configured level and role, never a suffix',()=>{
  const source={levelCueRoles:[
    {goal:'entry-left',praise:'celebrate-alpha',steps:[]},
    {goal:'entry-right',praise:'celebrate-beta',steps:['entry-right','next-voice']},
  ]};
  assert.equal(matchesLevelCueRole(source,0,'completion',2,'celebrate-alpha'),true);
  assert.equal(matchesLevelCueRole(source,1,'completion',2,'celebrate-alpha'),false);
  assert.equal(matchesLevelCueRole(source,0,'completion',2,'x-praise'),false);
  assert.equal(matchesLevelCueRole(source,0,'completion',2,'entry-left'),false);
  assert.equal(matchesLevelCueRole(source,1,'entry',0,'entry-right'),true);
  assert.equal(matchesLevelCueRole(source,1,'step',1,'next-voice'),true);
  assert.equal(matchesLevelCueRole(source,1,'step',1,'entry-right'),false);
  assert.equal(matchesLevelCueRole(source,2,'completion',2,'celebrate-beta'),false);
  assert.equal(matchesLevelCueRole({},1,'completion',2,'praise'),true);
  assert.equal(matchesLevelCueRole({},1,'completion',2,'fake-praise'),false);
});

function levelAdvanceFixture() {
  const before={documentKey:'current-game',timeOriginMs:1000,epochMs:2000,level:0,levels:3,state:'between',
    auto:false,autoLoop:false,paused:false,roundIndex:2,roundCount:2,progress:2,score:225,stars:[3],levelWins:['win:1:3']};
  const after={...before,epochMs:2100,level:1,state:'play',roundIndex:0,progress:0,levelFailures:0};
  const praise={signal:{state:{level:0}},ended:{epochMs:1900},ready:{epochMs:1901}};
  const tape={documentKey:'current-game',before,after,point:{x:25,y:25},
    down:{type:'pointerdown',trusted:true,pointerType:'touch',ms:1020},
    up:{type:'pointerup',trusted:true,pointerType:'touch',ms:1060},
    advance:{selector:classicNextLevelButton,frameDepth:2,geometry:{samplePointsHit:true,
      samplePoints:Array.from({length:9},(_,i)=>({x:15+i,y:15+i})),visible:{left:0,top:0,width:50,height:50}}}};
  return {tape,praise};
}

test('typed next level requires the real result button, a completed prior round, natural praise, and one trusted advance',()=>{
  let {tape,praise}=levelAdvanceFixture();
  assert.equal(validateLevelAdvance(tape,0,praise),tape);
  for(const edit of [
    ({tape})=>{tape.before.levelWins=[];},
    ({tape})=>{tape.before.state='play';},
    ({tape})=>{tape.before.progress=1;},
    ({tape})=>{tape.after.level=2;},
    ({tape})=>{tape.after.score=0;},
    ({tape})=>{tape.after.progress=1;},
    ({tape})=>{tape.down.trusted=false;},
    ({tape})=>{tape.down.ms=990;},
    ({tape})=>{tape.advance.frameDepth=1;},
    ({tape})=>{tape.advance.selector='#fake';},
    ({tape})=>{tape.advance.geometry.samplePointsHit=false;},
    ({tape})=>{tape.point.x=51;},
    ({praise})=>{praise.ready.epochMs=2021;},
    ({praise})=>{praise.ready.epochMs=1899;},
  ]) {
    const value=levelAdvanceFixture();edit(value);
    assert.throws(()=>validateLevelAdvance(value.tape,0,value.praise));
  }
});

function fixture() {
  const bytes = Buffer.alloc(16044); bytes.write('RIFF'); bytes.writeUInt32LE(16036,4);
  bytes.write('WAVEfmt ',8); bytes.writeUInt32LE(16,16); bytes.writeUInt16LE(1,20);
  bytes.writeUInt16LE(1,22); bytes.writeUInt32LE(16000,24); bytes.writeUInt32LE(32000,28);
  bytes.writeUInt16LE(2,32); bytes.writeUInt16LE(16,34); bytes.write('data',36); bytes.writeUInt32LE(16000,40);
  const sha = createHash('sha256').update(bytes).digest('hex'), url='/api/classroom-media/fixture/audio/'+sha+'.wav';
  const spec={cueId:'hint-again',speechActionId:'hint',actionOrdinal:9,actionSha256:'a'.repeat(64)};
  const state=epochMs=>({documentKey:'game',timeOriginMs:1000,epochMs,state:'play',level:0,
    auto:false,autoLoop:false,paused:false,progress:1,score:100,failures:2,levelFailures:2,
    roundFailures:2,roundIndex:1,help:true,stars:[]});
  const events=[{type:'playing',ms:1000,time:0,duration:.5,rate:1,muted:false,trusted:true},
    {type:'ended',ms:1500,time:.5,duration:.5,rate:1,muted:false,trusted:true}];
  const row=i=>({kind:'audio',fromChild:true,documentKey:'game',timeOriginMs:1000,
    epochMs:1000+events[i].ms,clipId:'cue-clip',src:'http://127.0.0.1'+url,
    mappedSource:'http://127.0.0.1'+url,initialTime:0,interrupted:false,event:events[i],events:events.slice(0,i+1)});
  const cue=(status,epochMs)=>({kind:'game-cue',fromChild:true,documentKey:'game',timeOriginMs:1000,
    ms:epochMs-1000,epochMs,cueId:spec.cueId,status,state:state(epochMs)});
  const picture={captureId:'cue-picture',documentKey:'game',phase:'after-errors',speechActionId:'hint',
    recordingSha256:sha,captureWindow:{beforeEpochMs:2100,afterEpochMs:2200},
    gameCueState:{before:state(2100),after:state(2200)}};
  const value={sceneId:'scene-game',source:spec,captureId:picture.captureId,triggerStepIndex:1,
    playing:row(0),ended:row(1),playingState:state(2001),endedState:state(2510),
    cueEvents:[cue('playing',1999),cue('ready',2501)],invalidations:[],guardEvents:[]};
  const input={documentKey:'game',before:{epochMs:1900},after:{epochMs:2300},
    down:{type:'pointerdown',trusted:true,pointerType:'touch',ms:910},
    up:{type:'pointerup',trusted:true,pointerType:'touch',ms:1000}};
  return {value,spec,picture,recording:{actionId:'hint',actionSha256:spec.actionSha256,audioPath:'/original.wav',
    servedAudioPath:url,wave:{sha256:sha},pcm:{durationMs:500}},
    prefix:[{endedEpochMs:1800,sourceDocumentKey:'game',startedEpochMs:1300,
      events:[{type:'playing',trusted:true,ms:300}]}],interaction:{trustedInputs:[input]},resources:new Map([[url,bytes]])};
}
const validate=f=>validateGameCueObservation(f.value,f.spec,f.recording,f.prefix,f.interaction,f.picture,f.resources);

function firstGoalFixture() {
  const f=fixture(), {recording,resources}=f;
  const handAction={id:'hand',type:'widget_setState',state:{demo:false,pause:false,level:1}};
  const action={id:recording.actionId,type:'speech',text:'原始口令。'};
  const manifest={schemaVersion:'mira.interactive.narration-cues.v1',recordingPolicy:'scene-or-teaching-v2',
    cues:[{id:f.spec.cueId,speechId:action.id,text:action.text}]};
  const scene={id:'scene-game',actions:[handAction,action],content:{
    html:'<script type="application/json" id="mira-narration-cues" data-courseware-reused-audio>'+JSON.stringify(manifest)+'</script>'}};
  const spec={goalActionId:action.id,goalOrdinal:2,goalSha256:excerptSha256(action),goalCueId:f.spec.cueId,
    handoffOrdinal:1,handoffActionId:'hand',handoffSha256:excerptSha256(handAction)};
  Object.assign(recording,{sceneId:scene.id,actionSha256:spec.goalSha256});
  const hand={kind:'native-message',documentKey:'game',sourceIsParent:true,epochMs:1900,
    message:{type:'SET_WIDGET_STATE',state:{demo:false,level:1,pause:false}}};
  const cues=f.value.cueEvents.map(row=>({...row,state:{...row.state,progress:0,score:0,failures:0,documentVisible:true}}));
  cues[0].ms=1001;cues[0].epochMs=2001;
  return {scene,spec,recording,resources,cues,records:[hand,f.value.playing,f.value.ended]};
}
const bindFirst=f=>bindFirstGameGoal(f.scene,f.spec,f.records,f.cues,f.recording,'game','native',f.resources);

test('first learner cue is driven by the original in-frame narration and exact natural WAV',()=>{
  const f=firstGoalFixture(), result=bindFirst(f);
  assert.equal(result.passed,true);
  assert.equal(result.clip.sha256,f.recording.wave.sha256);
  assert.equal(result.clip.endedEpochMs,2500);
  assert.equal(result.source.goalCueId,f.cues[0].cueId);
  const hidden=structuredClone(f.cues[0]);
  hidden.status='hidden';hidden.epochMs=1950;hidden.ms=950;
  f.cues.unshift(hidden);
  assert.equal(bindFirst(f).passed,true);
});

test('first learner cue rejects an authored registration without real audio or a current level-one handoff',()=>{
  for(const mutate of [
    f=>{f.cues=[];},f=>{f.cues[0].cueId='another';},
    f=>{f.cues.unshift({...f.cues[0],cueId:'other',epochMs:1999,ms:999});},
    f=>{f.cues[0].sceneId='wrong-scene';},f=>{f.cues[0].state.level=1;},
    f=>{f.cues[0].state.auto=true;},f=>{f.cues[0].state.progress=1;},
    f=>{f.cues[0].documentKey='other-document';},f=>{f.cues[1].cueId=null;},
    f=>{f.records.shift();},f=>{f.records.pop();},f=>{f.records[2].event.type='pause';},
    f=>{f.records[2].event.trusted=false;},f=>{f.records[1].actionId='wrong-source';},
    f=>{f.spec.goalOrdinal=1;},f=>{f.recording.sceneId='another-scene';},
    f=>{f.resources.set(f.recording.servedAudioPath,Buffer.from('not frozen PCM'));},
    f=>{f.records.push(...f.records.slice(1).map(row=>({...row,clipId:'another-clip'})));},
  ]) { const f=firstGoalFixture();mutate(f);assert.throws(()=>bindFirst(f)); }
});

test('linear prefix excludes only the exact original same-scene registrations',()=>{
  const f=firstGoalFixture();
  const bind=excluded=>bindExcerptTrace(f.scene,2,[f.records[0]],[],'game',f.resources,null,excluded);
  assert.equal(bind([f.spec.goalActionId]).actionTrace[0].sourceOrdinal,1);
  assert.throws(()=>bind([]), /incomplete/);
  assert.throws(()=>bind(['hand']), /Only original game-only/);
  assert.throws(()=>bind(['hand',f.spec.goalActionId]), /Only original game-only/);
});

test('post-input game-only cue keeps actual PCM and its wholly concurrent help picture',()=>{
  const f=fixture(); const result=validate(f);
  assert.equal(result.passed,true); assert.equal(result.clip.sha256,f.recording.wave.sha256);
  assert.equal(result.clip.endedEpochMs,2500);
  f.value.cueEvents[0].state.roundFailures=1;f.value.cueEvents[0].state.help=false;
  assert.equal(validate(f).passed,true,'The original miss callback can precede its visible help update');
  f.value.cueEvents[0].epochMs=2002;f.value.cueEvents[0].ms=1002;f.value.cueEvents[0].state.epochMs=2002;
  assert.equal(validate(f).passed,true,'The stock helper announces playing after the real Audio.play resolves');
});

test('current Native audio document may differ from the game document, with its original clock',()=>{
  const f=fixture(); f.prefix.push({sourceDocumentKey:'native',startedEpochMs:1600,endedEpochMs:1800,
    events:[{type:'playing',trusted:true,ms:1100}]});
  for(const row of [f.value.playing,f.value.ended]) {
    row.documentKey='native';row.fromChild=false;row.timeOriginMs=500;row.event.ms+=500;
  }
  assert.equal(validate(f).passed,true);
});

test('a later cue cannot claim an already ended alias of the same PCM',()=>{
  const f=fixture(), old={...f.value.playing,clipId:'older',epochMs:1500};
  assert.equal(gameCueSignal(old,[],[],f.spec.cueId),undefined);
  const closed={...old,epochMs:1800,event:{type:'ended'}};
  assert.equal(gameCueSignal(old,[closed],f.value.cueEvents,f.spec.cueId),null);
  const signal={...f.value.cueEvents[0],epochMs:2002};
  assert.equal(gameCueSignal(f.value.playing,[],[signal],f.spec.cueId),signal);
  assert.equal(gameCueSignal(f.value.playing,[],[{...signal,cueId:'another-cue'}],f.spec.cueId),null);
});

test('cue identity, raw scope/clock/PCM, trusted input, two errors, end and same-window target fail closed',()=>{
  for(const mutate of [
    f=>{f.value.source={...f.spec,cueId:'wrong'};},f=>{f.value.playing.actionId=null;},
    f=>{f.value.playing.sceneId='wrong';},f=>{f.value.playing.fromChild=false;},f=>{f.value.playing.epochMs++;},
    f=>{f.value.ended.documentKey='other';},f=>{f.value.playing.event.trusted=false;},
    f=>{f.resources.set(f.recording.servedAudioPath,Buffer.from('wrong'));},
    f=>{f.interaction.trustedInputs[0].down.trusted=false;},
    f=>{f.value.playingState.failures=1;},f=>{f.picture.gameCueState.before.help=false;},
    f=>{f.value.playingState.sceneId='wrong';},f=>{f.value.endedState.actionId='wrong';},
    f=>{f.value.cueEvents[0].state.sceneId='wrong';},
    f=>{f.value.playingState.epochMs=2201;},f=>{f.value.cueEvents[0].state.epochMs=2001;},
    f=>{f.value.guardEvents.push({kind:'state',fromChild:true,documentKey:'game',epochMs:2150,
      state:{...f.value.playingState,epochMs:2150,roundIndex:2}});},
    f=>{f.value.ended.event.time=0;},f=>{f.value.ended.event.type='pause';},
    f=>{f.picture.captureWindow.beforeEpochMs=1999;},f=>{f.picture.captureWindow.afterEpochMs=2501;},
    f=>{f.picture.captureWindow.afterEpochMs=2099;f.picture.gameCueState.after.epochMs=2099;},
    f=>{f.value.endedState.roundIndex=2;},f=>{f.value.endedState.progress=2;},
    f=>{f.value.cueEvents[0].cueId='wrong';},f=>{f.value.invalidations.push({reason:'hidden'});},
    f=>{f.value.guardEvents.push({kind:'native-message'});},
  ]){const f=fixture();mutate(f);assert.throws(()=>validate(f));}
});

function successFixture() {
  const f=fixture(); Object.assign(f.spec,{role:'after-round-success',cueId:'praise',speechActionId:'praise'});
  f.recording.actionId='praise'; f.picture.speechActionId='praise';f.picture.phase='after-round-success';
  f.picture.interactionAvailability='not-asserted-in-completed-round-role';
  for(const state of [f.value.playingState,f.value.endedState,...Object.values(f.picture.gameCueState),
    ...f.value.cueEvents.map(r=>r.state)]) Object.assign(state,{progress:2,score:225,roundIndex:2,
      roundCount:2,completionPending:true,controlsDisabled:true,controlsCount:3,documentVisible:true});
  f.value.cueEvents.forEach(r=>r.cueId='praise');
  f.interaction.trustedInputs[0].before.progress=1;f.interaction.trustedInputs[0].before.score=100;
  f.interaction.trustedInputs[0].after.progress=2;f.interaction.trustedInputs[0].after.score=225;
  f.value.endedState.state='between';
  return f;
}

test('completed-round praise has its own actual natural clip and no usable-control claim',()=>{
  const f=successFixture(), result=validate(f);
  assert.equal(result.passed,true);assert.equal(result.source.role,'after-round-success');
  assert.equal(f.picture.phase,'after-round-success');
  for(const mutate of [
    f=>{f.value.playingState.progress=1;},f=>{f.value.playingState.roundCount=3;},
    f=>{f.value.playingState.score=0;},f=>{f.picture.phase='after-errors';},
    f=>{f.picture.gameCueState.before.controlsDisabled=false;},
    f=>{f.value.playingState.completionPending=false;},f=>{f.value.playingState.documentVisible=false;},
    f=>{f.value.ended.documentKey='old';},f=>{f.value.ended.event.time=0;},
    f=>{f.interaction.trustedInputs[0].before.progress=2;},
    f=>{f.interaction.trustedInputs[0].after.score=100;},
    f=>{f.picture.captureWindow.afterEpochMs=2501;},f=>{f.value.playingState.sceneId='wrong';},
    f=>{f.value.source.role='after-errors';},f=>{f.picture.interactionAvailability='enabled';},
  ]){const f=successFixture();mutate(f);assert.throws(()=>validate(f));}
});

test('goal-free Orchard praise requires the exact completed harvest and original natural PCM', () => {
  const orchard = () => {
    const f = successFixture();
    f.spec.completionBasis = 'orchardCatch-full-baskets.v1';
    for (const state of [f.value.playingState, f.value.endedState, ...Object.values(f.picture.gameCueState),
      ...f.value.cueEvents.map(row => row.state)]) state.orchardCompletion = {
      batchIndex: 2, batches: [[2, 1], [1, 0]], capacity: [2, 1], fill: [2, 1],
    };
    f.value.playingState.controlsDisabled = false;
    Object.assign(f.picture.gameCueState.after, { state: 'between', completionPending: false });
    const trigger = f.interaction.trustedInputs[0];
    trigger.before.orchardCompletion = { ...f.value.playingState.orchardCompletion, batchIndex: 1, fill: [2, 0] };
    Object.assign(trigger.after, { state: 'between', roundIndex: 2, roundCount: 2,
      orchardCompletion: structuredClone(f.value.playingState.orchardCompletion) });
    return f;
  };
  assert.equal(validate(orchard()).passed, true);
  const changes = [
    f => { f.value.playingState.orchardCompletion.fill = [1, 2]; },
    f => { f.value.playingState.orchardCompletion.batchIndex = 1; },
    f => { f.value.playingState.orchardCompletion.capacity = [3, 1]; },
    f => { f.interaction.trustedInputs[0].before.orchardCompletion.fill = [1, 0]; },
    f => { f.interaction.trustedInputs[0].after.state = 'play'; },
    f => { f.value.playingState.auto = true; },
    f => { f.value.playingState.completionPending = false; },
    f => { f.picture.gameCueState.after.state = 'ready'; },
    f => { f.value.cueEvents[0].cueId = 'hint'; },
    f => { f.value.ended.event.time = 0; },
    f => { f.value.playing.src = f.value.playing.mappedSource = 'http://127.0.0.1/wrong.wav'; },
  ];
  for (const [index, mutate] of changes.entries()) {
    const f = orchard();
    mutate(f);
    assert.throws(() => validate(f), `invalid Orchard observation ${index}`);
  }
});

test('passive simulated clock reports actual intervals without claiming physical movement',()=>{
  const state=(epochMs,worldTimeMs)=>({documentKey:'game',timeOriginMs:1000,epochMs,worldTimeMs,
    documentVisible:true,state:'play',level:0,auto:false,autoLoop:false,paused:false,
    progress:0,score:0,roundIndex:0,help:false,failures:0});
  const value={basis:'observed-simulation-clock',interpretation:'drift-speed-inference-from-frozen-scene-html',
    contentSha256:'f'.repeat(64),actionId:'goal',physicalPresentation:'not-measured',
    samples:[state(2000,1000),state(2200,1200)],window:{beforeEpochMs:2000,afterEpochMs:2200},
    inputs:[],invalidations:[],guardEvents:[]};
  const check=v=>validateGameClock(v,'scene-game','game','f'.repeat(64),false,'goal');
  assert.equal(check(value),value);
  for(const mutate of [v=>{v.samples[1].documentKey='other';},v=>{v.samples[1].worldTimeMs=900;},
    v=>{v.samples[1].timeOriginMs=1001;},v=>{v.samples[0].documentVisible=false;},
    v=>{v.inputs.push({kind:'replay-input'});},v=>{v.invalidations.push({reason:'hidden'});},
    v=>{v.samples[1].sceneId='wrong';},v=>{v.samples[1].actionId='wrong';},
    v=>{v.samples[1].help=true;},v=>{v.samples.forEach(s=>{s.level=1;});},
    v=>{v.samples[1].level=99;},v=>{v.window.afterEpochMs=2201;},
    v=>{v.guardEvents.push({kind:'native-message'});},v=>{v.physicalPresentation='measured';}]){
    const v=structuredClone(value);mutate(v);assert.throws(()=>check(v));
  }
});

test('post-error public replay requires that same actual help end and original current goal',()=>{
  const f=fixture(), goal={...f.recording,actionId:'goal',actionSha256:'b'.repeat(64)};
  Object.assign(f.spec,{goalActionId:'goal',goalSha256:goal.actionSha256});
  for(const state of [f.value.playingState,f.value.endedState,...Object.values(f.picture.gameCueState),
    ...f.value.cueEvents.map(r=>r.state)])Object.assign(state,{progress:0,score:0,roundIndex:0});
  const spec={role:'after-errors',afterStepIndex:1,afterErrorCueId:'hint-again',goalActionId:'goal',
    goalSha256:goal.actionSha256,cueId:'current-goal'};
  const error=validate(f);const state=epochMs=>({...f.value.endedState,epochMs,progress:0,score:0,
    roundIndex:0,documentVisible:true,cueId:'current-goal',cueStatus:'ready',cueBasis:'last-observed-game-cue'});
  const events=[{type:'playing',ms:1800,time:0,duration:.5,rate:1,muted:false,trusted:true},
    {type:'ended',ms:2300,time:.5,duration:.5,rate:1,muted:false,trusted:true}];
  const audio=i=>({...f.value.playing,clipId:'fresh-replay',epochMs:1000+events[i].ms,
    event:events[i],events:events.slice(0,i+1)});
  const box={left:10,top:10,width:48,height:48},points=[[34,34],[22,22],[46,22],[22,46],[46,46],
    [11,34],[57,34],[34,11],[34,57]].map(([x,y])=>({x,y}));
  const v={sceneId:'scene-game',source:spec,goalEndedEpochMs:1800,priorErrorCaptureId:error.captureId,
    before:{...state(2600),cueId:'hint-again'},after:state(3400),
    control:{name:'重听老师',unique:true,enabled:true,point:{x:34,y:34},geometry:{visible:box,bounds:box,
      samplePointsHit:true,samplePoints:points}},inputTrace:['pointerdown','pointerup','click'].map((type,i)=>({
      documentKey:'game',fromChild:true,epochMs:2610+i*10,event:{type,ms:1610+i*10,trusted:true,pointerType:'touch',label:'重听老师'}})),
    audioRows:[audio(0),audio(1)],cueTrace:[{fromChild:true,documentKey:'game',cueId:'current-goal',status:'playing',
      epochMs:2801,state:state(2801)},{fromChild:true,documentKey:'game',cueId:'current-goal',status:'ready',epochMs:3301,state:state(3301)}],
    stateTrace:[],invalidations:[]};
  const original={sourceDocumentKey:'game',startedEpochMs:1300,endedEpochMs:1800,
    events:[{type:'playing',trusted:true,ms:300}]};
  const check=(v,e)=>validateTaskReplay(v,spec,goal,original,f.resources,e);
  assert.equal(check(v,error).passed,true);
  for(const mutate of [(v,e)=>{e.clip.endedEpochMs=2700;},(v,e)=>{e.triggerStepIndex=2;},
    v=>{v.before.cueId='current-goal';},v=>{v.after.cueId='hint-again';},
    v=>{v.audioRows[0].clipId='old';},v=>{v.audioRows[0].event.trusted=false;},
    v=>{v.cueTrace[0].state.sceneId='wrong';},v=>{v.before.failures=1;},
    v=>{v.after.progress=1;},v=>{v.priorErrorCaptureId='other';}]){
    const a=structuredClone(v),b=structuredClone(error);mutate(a,b);assert.throws(()=>check(a,b));
  }
});

test('new opt-in waits for an unselected original hint to end before another trusted input',async()=>{
  const f=fixture(),records=[f.value.playing];let completed=false;
  const pending=waitForOriginalPlayerClips(records,[f.recording],f.resources,1900,'scene-game','game','native')
    .then(()=>{completed=true;});
  await new Promise(done=>setTimeout(done,5));assert.equal(completed,false);
  records.push(f.value.ended);await pending;assert.equal(completed,true);
  for(const mutate of [f=>{f.value.ended.event.time=0;},f=>{f.value.playing.documentKey='old';},
    f=>{f.value.ended.mappedSource='http://127.0.0.1/wrong.wav';},
    f=>{f.value.playing.event.trusted=false;},f=>{f.resources.clear();}]){
    const f=fixture();mutate(f);await assert.rejects(()=>waitForOriginalPlayerClips(
      [f.value.playing,f.value.ended],[f.recording],f.resources,1900,'scene-game','game','native',true));
  }
});
test('a second real miss binds one natural original help clip and retains later misses', async () => {
  const f = fixture();
  const { playing, ended, cueEvents } = f.value;
  ended.events.splice(1, 0, { type:'pause', ms:1500, time:.5, duration:.5, rate:1, muted:false, trusted:true });
  const states = [1990, 2450].map((epochMs,i) => ({
    kind:'state', documentKey:'game', fromChild:true, state:{ ...f.value.playingState, epochMs, failures:2+i },
  }));
  const clips = await waitForOriginalPlayerClips([playing,...states,ended], [f.recording], f.resources, 1900,
    'scene-game', 'game', 'native', true);
  const inputs = [0,1].map(i => ({documentKey:'game', down:{trusted:true,pointerType:'touch',ms:900+i*50},
    up:{trusted:true,pointerType:'touch'}, before:{failures:i,progress:1}, after:{failures:i+1,progress:1,level:0}}));
  const source = {cueId:f.spec.cueId,speechActionId:f.recording.actionId,actionSha256:f.recording.actionSha256};
  const signals = [{...cueEvents[0], epochMs:2001}];
  const bind = (a=clips,b=signals,c=inputs) => bindOriginalHelpClip(source,a,b,c,f.recording,'game');
  assert.equal(bind().clip.playing.event.time,0);
  assert.equal(bind().clip.ended.event.time,.5);
  assert.equal(bind().clip.events[1].type,'pause');
  assert.equal(bind().clip.gameStateAtOrBeforePlaying.failures,2);
  assert.deepEqual(bind().clip.gameStateChanges.map(row=>row.failures),[3]);
  assert.throws(()=>bind([]));
  assert.throws(()=>bind(clips,[{...signals[0],cueId:'other'}]));
  assert.throws(()=>bind([{...clips[0],documentKey:'old'}]));
  assert.throws(()=>bind(clips,signals,[inputs[0],{...inputs[1],after:{...inputs[1].after,failures:1}}]));
  ended.events[1].type = 'seeking';
  await assert.rejects(()=>waitForOriginalPlayerClips([playing,...states,ended],[f.recording],f.resources,1900,
    'scene-game','game','native',true));
});
test('marble aim reads the live angle against the stock crossing, drift and nearest target', () => {
  const state = { state: 'play', level: 0, auto: false, autoLoop: false, paused: false,
    controlsDisabled: false, documentVisible: true, progress: 0, roundIndex: 0,
    marble: { air: false, delay: 0, x: 640, y: 534, angle: 0, help: false, time: 2,
      speed: 360, drift: 8, width: 108, height: 116, i: 0, queue: [7, 2],
      targets: [{ x: 500, value: 7, used: false }, { x: 640, value: 2, used: false }],
      visibleTargets: [true, true], canvas: { left: 0, top: 0, width: 640, height: 360,
        viewportWidth: 640, viewportHeight: 360, visible: true } } };
  const config = { queue: [7, 2], speed: 360, drift: 8, width: 108, height: 116,
    targets: [{ x: 500, value: 7 }, { x: 640, value: 2 }] };
  assert.equal(marbleRay(state, config, 0).direction, 'left');
  assert.equal(marbleRay(state, config, 0).safe, false);
  state.marble.angle = Math.atan2(-140, 305);
  assert.equal(marbleRay(state, config, 0).safe, true);
  for (const change of [
    row => { row.marble.canvas.visible = false; }, row => { row.controlsDisabled = true; },
    row => { row.marble.targets[1].value = 7; }, row => { row.marble.i = 1; },
    row => { row.marble.queue.reverse(); }, row => { row.marble.targets[0].used = true; },
  ]) {
    const bad = structuredClone(state);
    change(bad);
    assert.throws(() => marbleRay(bad, config, 0));
  }
  config.targets[1].x = state.marble.targets[1].x = 501;
  assert.equal(marbleRay(state, config, 0).safe, false);
});
