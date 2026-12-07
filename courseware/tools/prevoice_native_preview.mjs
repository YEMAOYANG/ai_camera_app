// Silent source-image observation. Rendering stays in the stock gateway and Native player.
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import path from 'node:path';
import { readFile, writeFile } from 'node:fs/promises';
import { previewBackend, packageUpstream, listen, close, createGateway, runtimeToken, chromium,
  openScene, ensureNativeChatOpen, collectAuthoredVisualBounds } from './prepublish_gateway_preview.mjs';
import { measureStudentMinimum, measureStudentTarget, measureVisibleElement, measureStudentClassroomProfile,
  studentMinimumViewport, studentMinimumHeaderHeight } from './student_viewport_measurement.mjs';
import { projectBrowserInput } from './projected_browser_input.mjs';
import { observeClassroomSceneDescriptor } from './classroom_scene_descriptor_witness.mjs';
import { loadCriticalVisualChecks, observeSlideCriticalVisualChecks } from './critical_visual_checks.mjs';
import { observeSilentPictureQuiz } from './picture_quiz_acceptance.mjs';

const sha = value => createHash('sha256').update(value).digest('hex');
const paidPath = /\/(?:api\/(?:generate|chat|completions|responses|tts|image|agent-chat)|v1\/(?:chat|responses|audio|images))(?:\/|$)/i;
const ACTION_SCHEMA = 'mira.courseware.prevoice-native-actions.v1';
const SEQUENCE_SCHEMA = 'mira.courseware.prevoice-native-demo-actions.v1';
const TEACHER_INPUT_SCHEMA = 'mira.courseware.prevoice-native-teacher-inputs.v1';
const QUIZ_IMAGE_SCHEMA = 'mira.courseware.prevoice-native-quiz-images.v1';
const SEQUENCE_CONTRACT = 'mira.courseware.authored-demo-handoff-sequence.v1';
const PUBLIC_START_BASELINE = 'trusted-public-start';

// Observer metadata never changes a game world. Epochs come from this one child
// document; source commands below are the exact frozen widget states.
async function installSequenceObserver(game) {
  return game.evaluate(token => {
    const observedGame = window.K.game.current;
    const identity = {documentToken:token,timeOrigin:performance.timeOrigin};
    window.__prevoiceSequenceObserver = {read() {
      const g=window.K.game.current,worldJson=JSON.stringify(g.data.w);
      if(typeof worldJson!=='string'||worldJson.length>131072)throw new Error('Sequence world is not bounded JSON');
      return {frameIdentity:identity,gameIdentityStable:g===observedGame,epochMs:performance.timeOrigin+performance.now(),
        status:window.K.game.status(),paused:!!g.paused,progress:g.data.progress,score:g.data.total,
        worldJson,errors:[...window.K.errs],log:window.K.log.slice(-20)};
    }};
    return identity;
  },randomUUID());
}

async function sequenceState(game) {
  const state=await game.evaluate(()=>window.__prevoiceSequenceObserver.read());
  assert.equal(state.gameIdentityStable,true,'Sequence game/document changed');
  state.worldSha256=sha(state.worldJson);return state;
}

async function watchFreshLearnerStart(button) {
  // The original button handler calls K.begin and resets the board synchronously.
  // Reading in the next animation frame would compare an already advancing world.
  await button.evaluate(element => {
    const observer = window.__prevoiceSequenceObserver;
    element.addEventListener('click', event => {
      observer.freshStart = {click: {trusted: event.isTrusted, ms: performance.now()},
        state: observer.read()};
    }, {once: true});
  });
}

async function observedSequenceFrames(game) {
  const token=randomUUID();
  await game.evaluate(token=>{
    const observer=window.__prevoiceSequenceObserver;
    observer.renderToken=token;observer.rendered=null;
    let frames=0;
    const tick=()=>{
      if(observer.renderToken!==token)return;
      if(++frames<2)requestAnimationFrame(tick);
      else observer.rendered={...observer.read(),observedAnimationFrames:frames};
    };
    requestAnimationFrame(tick);
  },token);
  await game.waitForFunction(token=>window.__prevoiceSequenceObserver?.renderToken===token
    &&window.__prevoiceSequenceObserver.rendered,token,{timeout:20000});
  const state=await game.evaluate(()=>window.__prevoiceSequenceObserver.rendered);
  state.worldSha256=sha(state.worldJson);return state;
}

async function applySequenceState(game,kind,source) {
  const value=await game.evaluate(state=>{
    const before=window.__prevoiceSequenceObserver.read();
    window.K.onState(state);
    return {before,after:window.__prevoiceSequenceObserver.read()};
  },source.state);
  for(const row of [value.before,value.after])row.worldSha256=sha(row.worldJson);
  return {kind,source:structuredClone(source),...value};
}

function sequenceWindow(before,after,item) {
  assert.deepEqual(before.frameIdentity,after.frameIdentity,'Sequence iframe changed');
  assert.ok(before.gameIdentityStable&&after.gameIdentityStable,'Sequence game changed');
  assert.ok(after.epochMs>=before.epochMs,'Sequence clock reversed');
  return {sceneId:item.id,sourceContentSha256:item.sourceContentSha256,frameIdentity:before.frameIdentity,
    gameIdentityStable:true,startEpochMs:before.epochMs,endEpochMs:after.epochMs};
}

export function validateDemoHandoffSequence(sequence,expected,baselineMode,setupInput) {
  assert.equal(sequence.schemaVersion,SEQUENCE_CONTRACT);
  assert.deepEqual(sequence.authored,expected,'Wrong authored sequence source');
  assert.match(expected.throughHandoffActionsSha256,/^[a-f0-9]{64}$/,'Missing full original action span');
  const {commands,initial,firstResult,frameIdentity,prepareRendered,firstResultRendered,handoffRendered}=sequence;
  assert.deepEqual(commands.map(c=>c.kind),['prepare','run','handoff'],'Wrong sequence command order');
  const state=row=>{
    assert.deepEqual(row.frameIdentity,frameIdentity,'Sequence iframe changed');
    assert.equal(row.gameIdentityStable,true,'Sequence game changed');
    assert.ok(Number.isFinite(row.epochMs)&&row.epochMs>=frameIdentity.timeOrigin);
    assert.equal(row.worldSha256,sha(row.worldJson),'World observation changed');
    assert.deepEqual(row.errors,[]);
  };
  for(const command of commands){
    assert.deepEqual(command.source,expected[command.kind],'Sequence command is not authored');
    state(command.before);state(command.after);
  }
  for(const rendered of [prepareRendered,firstResultRendered,handoffRendered]){
    state(rendered);assert.equal(rendered.observedAnimationFrames,2,'Missing observed source frames');
  }
  const [prepare,run,handoff]=commands;
  const at=(s,auto,progress)=>{
    assert.equal(s.status.auto,auto);assert.equal(s.status.level,1);assert.equal(s.progress,progress);
  };
  at(prepare.after,true,0);assert.equal(prepare.after.paused,true);
  at(prepareRendered,true,0);assert.equal(prepareRendered.paused,true);
  at(run.before,true,0);assert.equal(run.before.paused,true);
  at(run.after,true,0);assert.equal(run.after.paused,false);
  at(handoff.before,true,1);assert.equal(handoff.before.status.state,'between');
  at(firstResultRendered,true,1);assert.equal(firstResultRendered.status.state,'between');
  assert.ok(handoff.before.log.includes('demo:action:1'),'No observed first demonstration');
  at(handoff.after,false,0);assert.equal(handoff.after.paused,false);
  assert.equal(handoff.after.status.state,'play');assert.equal(handoff.after.status.misses,0);
  assert.equal(handoff.after.score,0);
  const learnerStart=sequence.freshLearnerStart;
  assert.equal(baselineMode,learnerStart?.mode,'Wrong handoff baseline selection');
  let resetWorld=prepare.after.worldJson;
  if (baselineMode===PUBLIC_START_BASELINE) {
    const {click,state: fresh,rendered,window,target,playfield}=learnerStart;
    const {down,up}=validateTrustedPointerTrace(setupInput.events);
    assert.deepEqual(setupInput.events,[setupInput.down,setupInput.up]);
    assert.deepEqual([down,up],[setupInput.down,setupInput.up]);
    assert.equal(setupInput.before.status.state,'ready','Start did not begin from a fresh game');
    assert.ok(target.visible.width>=44&&target.visible.height>=44&&target.samplePointsHit===true,
      'Fresh Start was not visible and hittable');
    assert.ok(playfield.visible.width>0&&playfield.visible.height>0&&playfield.samplePointsHit===true,
      'Fresh learner board was not visible through its parent frames');
    state(fresh);state(rendered);
    for (const row of [fresh,rendered]) {
      at(row,false,0);
      assert.equal(row.status.state,'play');assert.equal(row.status.misses,0);
      assert.equal(row.status.levelMisses,0);assert.equal(row.score,0);assert.equal(row.paused,false);
    }
    assert.equal(rendered.observedAnimationFrames,2);
    assert.deepEqual(window,sequenceWindow(fresh,rendered,
      {id:expected.sceneId,sourceContentSha256:expected.sourceContentSha256}));
    assert.ok(click.trusted===true&&Number.isFinite(click.ms)&&up.ms<=click.ms
      &&frameIdentity.timeOrigin+click.ms<=fresh.epochMs
      &&rendered.epochMs<=prepare.before.epochMs,'Fresh Start is outside the trusted sequence');
    assert.equal(handoff.after.status.levelMisses,0);
    resetWorld=fresh.worldJson;
  } else assert.equal(learnerStart,undefined,'Undeclared handoff baseline');
  assert.equal(handoff.after.worldJson,resetWorld,'Authored handoff did not reset the actual world');
  at(handoffRendered,false,0);assert.equal(handoffRendered.score,0);assert.equal(handoffRendered.status.misses,0);
  for(const [capture,phase,progress]of [[initial,'initial',0],[firstResult,'first-result',1]]){
    assert.equal(capture.phase,phase,'Relabelled teacher capture');
    assert.ok(capture.ok&&capture.profile?.passed&&capture.renderChain);
    assert.equal(capture.state.status.auto,true);assert.equal(capture.state.progress,progress);
    assert.equal(capture.state.status.level,1);
    assert.equal(capture.state.status.state,phase==='first-result'?'between':'play');
    assert.equal(capture.sequenceFrame.execution,'autopilot');
    assert.equal(capture.sequenceFrame.phase,phase);
    assert.equal(capture.sequenceFrame.gameIdentityStable,true);
    assert.deepEqual(capture.sequenceFrame.frameIdentity,frameIdentity);
    assert.equal(capture.sequenceFrame.sceneId,expected.sceneId);
    assert.equal(capture.sequenceFrame.sourceContentSha256,expected.sourceContentSha256);
  }
  const epochs=[prepare.before.epochMs,prepare.after.epochMs,prepareRendered.epochMs,initial.sequenceFrame.startEpochMs,
    initial.sequenceFrame.endEpochMs,run.before.epochMs,run.after.epochMs,
    firstResultRendered.epochMs,
    firstResult.sequenceFrame.startEpochMs,firstResult.sequenceFrame.endEpochMs,
    handoff.before.epochMs,handoff.after.epochMs,handoffRendered.epochMs];
  assert.ok(epochs.every((n,i)=>Number.isFinite(n)&&(i===0||n>=epochs[i-1])),'Wrong sequence epoch order');
  return true;
}

export function validateTrustedPointerTrace(events) {
  assert.ok(Array.isArray(events), 'Missing observed pointer events');
  const down = events.find(e => e.type === 'pointerdown');
  const up = events.find(e => e.type === 'pointerup');
  assert.ok(down?.trusted === true && up?.trusted === true
    && down.pointerType === 'touch' && up.pointerType === 'touch'
    && Number.isFinite(down.ms) && up.ms >= down.ms, 'Input was not a trusted touch down/up');
  return { down, up };
}

export const classicNextLevelButton = '#gcard button#g-next, body > button#g-next[data-mira-student-activity-card-action]';

export function validatePlayerCapture(phase, state, trace) {
  const newLevel = /^level-([23])-initial$/.exec(phase);
  assert.ok(newLevel || ['player-initial','player-result','after-two-errors','before-action','level-complete'].includes(phase),
    'Unknown player capture phase');
  assert.ok(state.status?.auto === false && Number.isInteger(state.status.misses)
    && state.status.misses >= 0, 'Player capture requires a real non-auto status counter');
  assert.ok(Array.isArray(trace) && trace.every(t => t.trusted === true
    && t.down?.trusted === true && t.up?.trusted === true), 'Untrusted player trace');
  if (phase !== 'player-initial') assert.ok(trace.length, 'Player result requires observed input');
  if (phase === 'after-two-errors') assert.ok(state.status.misses >= 2, 'Two real errors have not been observed');
  if (phase === 'level-complete') {
    const finish=state.levelCompletion;
    assert.ok(finish?.template==='platformHop'&&finish.version===1&&state.status.state==='between'
      &&Number.isInteger(finish.routeLength)&&finish.routeLength>0
      &&finish.routeIndex===finish.routeLength&&state.progress===finish.routeLength,
      'Level completion requires the live approved route goal before reset');
  }
  if (newLevel) {
    const level = Number(newLevel[1]), transition = trace.at(-1);
    assert.ok(transition?.input === 'next-level' && transition.before?.status?.level === level - 1
      && transition.before.status.state === 'between' && transition.after?.status?.level === level
      && transition.after.status.state === 'play' && state.status.level === level
      && state.status.state === 'play' && state.status.levelMisses === 0 && state.progress === 0,
    'Initial evidence does not follow a trusted entry to the declared level');
  }
  return { failures: state.status.misses, failureSource: 'K.game.status().misses' };
}

export function installNoInputObserver(options) {
  const token=typeof options==='string'?options:options.token;
  const observeGame=typeof options==='object'&&options.observeGame===true;
  const observeVisibility=typeof options==='object'&&options.observeVisibility===true;
  const surfaceNode=observeVisibility?(options.surfaceNode??document.body):null;
  if(window.__prevoiceNoInputObserver)throw new Error('A no-input observer is already active');
  const identity={token,documentToken:crypto.randomUUID(),timeOrigin:performance.timeOrigin};
  const events=[],invalidations=[];
  const types=['keydown','keyup','pointerdown','pointerup','pointermove','pointercancel',
    'mousedown','mouseup','click','touchstart','touchmove','touchend','wheel'];
  const now=()=>performance.timeOrigin+performance.now();
  const record=event=>events.push({type:event.type,trusted:event.isTrusted,epochMs:now()});
  const hidden=()=>{if(document.hidden)invalidations.push({type:'document-hidden',epochMs:now()});};
  const leaving=()=>invalidations.push({type:'pagehide',epochMs:now()});
  const stateMessage=event=>{if(event.data?.type==='SET_WIDGET_STATE')invalidations.push({type:'state-message',epochMs:now()});};
  const gameSamples=[];let raf=null,stopped=false;
  const originalGame=observeGame?window.K.game.current:null,originalWorld=originalGame?.data.w;
  const sample=()=>{
    if(observeVisibility&&(!surfaceNode?.isConnected||!surfaceNode.checkVisibility({opacityProperty:true,visibilityProperty:true})
      ||surfaceNode.getBoundingClientRect().width<=0||surfaceNode.getBoundingClientRect().height<=0))
      invalidations.push({type:'surface-hidden-or-detached',epochMs:now()});
    if(!observeGame)return;
    const row=window.__prevoiceSequenceObserver.read(),g=window.K.game.current;
    gameSamples.push({epochMs:row.epochMs,frameIdentity:row.frameIdentity,gameIdentityStable:row.gameIdentityStable,
      worldIdentityStable:g.data.w===originalWorld,status:row.status,paused:row.paused,progress:row.progress,score:row.score});
    if(g!==originalGame||g.data.w!==originalWorld||row.status.auto!==false||row.status.level!==1
      ||row.status.state!=='play'||row.paused||row.progress!==0||row.score!==0||row.status.misses!==0)
      invalidations.push({type:'handoff-state-changed',epochMs:now()});
    if(gameSamples.length>1000)invalidations.push({type:'observation-overflow',epochMs:now()});
  };
  const tick=()=>{if(stopped)return;sample();raf=requestAnimationFrame(tick);};
  for(const type of types)window.addEventListener(type,record,true);
  document.addEventListener('visibilitychange',hidden,true);window.addEventListener('pagehide',leaving,true);
  hidden();
  if(observeGame)window.addEventListener('message',stateMessage,true);
  if(observeGame||observeVisibility){sample();raf=requestAnimationFrame(tick);}
  const read=()=>({...identity,epochMs:now(),observedEventTypes:types.slice(),events:events.slice(),invalidations:invalidations.slice(),
    ...(observeVisibility?{visibilityObserved:true}:{})});
  window.__prevoiceNoInputObserver={token,finish(){
    stopped=true;if(raf!==null)cancelAnimationFrame(raf);sample();
    const result={...read(),...(observeGame?{gameSamples}: {})};
    for(const type of types)window.removeEventListener(type,record,true);
    document.removeEventListener('visibilitychange',hidden,true);window.removeEventListener('pagehide',leaving,true);
    if(observeGame)window.removeEventListener('message',stateMessage,true);
    delete window.__prevoiceNoInputObserver;return result;
  }};
  return read();
}

export function summarizeNoInputObservation({sceneId,requestedMs,before,after,surfaces,error}) {
  const publicState=row=>row&&({frameIdentity:row.frameIdentity,gameIdentityStable:row.gameIdentityStable,
    epochMs:row.epochMs,status:row.status,paused:row.paused,progress:row.progress,score:row.score});
  const result={schemaVersion:'mira.courseware.prevoice-no-input-observation.v1',sceneId,
    execution:'passive-observation',requestedMs,before:publicState(before),after:publicState(after),
    startEpochMs:before?.epochMs??null,endEpochMs:after?.epochMs??null,
    elapsedMs:Number.isFinite(before?.epochMs)&&Number.isFinite(after?.epochMs)?after.epochMs-before.epochMs:null,
    surfaces,actualStudentAcceptance:false,passed:false};
  try {
    assert.ok(!error,error);
    assert.ok(Number.isInteger(requestedMs)&&requestedMs>=1&&requestedMs<=5000,'Unbounded no-input observation');
    assert.ok(typeof before.frameIdentity?.documentToken==='string'&&before.frameIdentity.documentToken.length>0
      &&Number.isFinite(before.frameIdentity.timeOrigin)&&before.frameIdentity.timeOrigin>0,'No-input game document was not observed');
    assert.deepEqual(after.frameIdentity,before.frameIdentity,'No-input game document changed');
    for(const row of [before,after])assert.ok(row.gameIdentityStable===true&&Number.isFinite(row.epochMs)
      &&row.status.auto===false&&row.status.level===1&&row.status.state==='play'
      &&row.paused===false&&row.progress===0&&row.score===0&&row.status.misses===0,
      'No-input observation did not remain at the original zero handoff');
    assert.ok(result.elapsedMs>=requestedMs,'Requested real observation time was not observed');
    assert.deepEqual(surfaces.map(s=>s.surface).sort(),['game','native','student-shell']);
    for(const surface of surfaces){
      const low=surface.before,high=surface.after;
      assert.ok(!surface.error&&low&&high,'No-input observer was lost');
      assert.ok(typeof low.token==='string'&&low.token.length>0&&typeof low.documentToken==='string'
        &&low.documentToken.length>0&&Number.isFinite(low.timeOrigin)&&low.timeOrigin>0
        &&Number.isFinite(low.epochMs)&&low.epochMs>=low.timeOrigin,'No-input surface identity was not observed');
      assert.deepEqual([high.token,high.documentToken,high.timeOrigin],[low.token,low.documentToken,low.timeOrigin],
        'No-input surface document changed');
      assert.ok(Number.isFinite(high.epochMs)&&high.epochMs>=low.epochMs,'No-input surface clock changed');
      assert.deepEqual(low.events,[]);assert.deepEqual(high.events,[],'Input was observed during the passive interval');
      assert.deepEqual(low.invalidations,[]);assert.deepEqual(high.invalidations,[],'No-input surface became unavailable');
    }
    result.passed=true;
  }catch(failure){result.error=failure.message;}
  return result;
}

export function summarizeNoInputPictures({observation,startCapture,endCapture}) {
  const result={...observation,schemaVersion:'mira.courseware.prevoice-no-input-observation.v2',startCapture,
    endCapturePhase:'player-initial',endCaptureSha256:endCapture?.screenshot?.sha256,passed:false};
  try{
    assert.equal(observation.passed,true,observation.error);
    for(const [capture,phase,execution]of [[startCapture,'no-input-start','passive-observation'],[endCapture,'player-initial','trusted-operator']]){
      assert.ok(capture?.ok&&capture.profile?.passed&&capture.renderChain,'Missing passive interval PNG');
      assert.match(capture.screenshot?.sha256??'',/^[a-f0-9]{64}$/);
      const f=capture.sequenceFrame;
      assert.ok(capture.phase===phase&&f.phase===phase&&f.execution===execution&&f.sceneId===observation.sceneId
        &&f.gameIdentityStable&&f.sourceContentSha256===startCapture.sequenceFrame.sourceContentSha256);
      assert.deepEqual(f.frameIdentity,observation.before.frameIdentity);
      assert.deepEqual(capture.trustedInputs,[],'Passive interval contains a player input');
      assert.ok(capture.state.status.auto===false&&capture.state.status.level===1&&capture.state.status.state==='play'
        &&capture.state.paused===false&&capture.state.progress===0&&capture.state.score===0&&capture.state.failures===0);
      assert.ok(Number.isFinite(f.startEpochMs)&&Number.isFinite(f.endEpochMs)&&f.startEpochMs<=f.endEpochMs);
    }
    const begin=startCapture.sequenceFrame,end=endCapture.sequenceFrame;
    assert.ok(observation.startEpochMs<=begin.startEpochMs&&begin.endEpochMs+observation.requestedMs<=end.startEpochMs
      &&end.endEpochMs<=observation.endEpochMs,'PNG windows do not enclose the requested passive interval');
    const samples=observation.surfaces.find(s=>s.surface==='game').after.gameSamples;
    assert.ok(samples.length>=2&&samples[0].epochMs<=observation.startEpochMs
      &&samples.at(-1).epochMs>=observation.endEpochMs,'Missing continuous game observations');
    for(const [i,row]of samples.entries())assert.ok(row.frameIdentity.documentToken===observation.before.frameIdentity.documentToken
      &&row.frameIdentity.timeOrigin===observation.before.frameIdentity.timeOrigin&&row.gameIdentityStable&&row.worldIdentityStable
      &&row.status.auto===false&&row.status.level===1&&row.status.state==='play'&&row.status.misses===0
      &&row.paused===false&&row.progress===0&&row.score===0&&Number.isFinite(row.epochMs)
      &&(!i||row.epochMs>=samples[i-1].epochMs),'Passive game was reset or changed');
    result.passed=true;
  }catch(error){result.error=error.message;}
  return result;
}

export async function observeNoInputInterval(page,native,game,item,requestedMs,captureZero,captureStart=null) {
  const surfaces=[];let before,after,error,startCapture,endCapture;
  try {
    assert.ok(native.parentFrame()===page.mainFrame()&&game.parentFrame()===native,'No-input frame chain changed');
    for(const [surface,frame]of [['student-shell',page.mainFrame()],['native',native],['game',game]]){
      const token=randomUUID();
      const node=captureStart&&surface!=='game'?await(surface==='student-shell'?native:game).frameElement():null;
      try{surfaces.push({surface,frame,token,before:await frame.evaluate(installNoInputObserver,
        captureStart?{token,observeGame:surface==='game',observeVisibility:true,surfaceNode:node}:token)});}
      finally{await node?.dispose();}
    }
    before=await sequenceState(game);
    if(captureStart)startCapture=await captureStart();
    await game.waitForFunction(({start,ms})=>{
      const row=window.__prevoiceSequenceObserver?.read();
      if(!row||!row.gameIdentityStable||row.status.auto!==false||row.status.level!==1
        ||row.status.state!=='play'||row.paused||row.progress!==0||row.score!==0||row.status.misses!==0)
        throw new Error('Original zero handoff changed during no-input observation');
      return performance.timeOrigin+performance.now()>=start+ms;
    },{start:startCapture?.sequenceFrame.endEpochMs??before.epochMs,ms:requestedMs},{timeout:requestedMs+2000});
    endCapture=await captureZero();
    after=await sequenceState(game);
  }catch(failure){error=failure.message;}
  finally {
    for(const surface of surfaces){
      try{surface.after=await surface.frame.evaluate(token=>{
        const observer=window.__prevoiceNoInputObserver;
        if(!observer||observer.token!==token)throw new Error('No-input observer/document changed');
        return observer.finish();
      },surface.token);}catch(failure){surface.error=failure.message;}
    }
  }
  const observation=summarizeNoInputObservation({sceneId:item.id,requestedMs,before,after,
    surfaces:surfaces.map(({frame,token,...observed})=>observed),error});
  return captureStart?summarizeNoInputPictures({observation,startCapture,endCapture}):observation;
}

export async function nativeFingerprint(origin, classroomId, fetchResponse = fetch) {
  const health = await fetchResponse(origin + '/api/health',
    {redirect:'error',signal:AbortSignal.timeout(30000)});
  assert.equal(health.status, 200, 'Native health is unavailable');
  const healthBytes = Buffer.from(await health.arrayBuffer());
  const response = await fetchResponse(origin + '/classroom/' + classroomId + '?mira=1&textbook=1',
    {redirect:'error',signal:AbortSignal.timeout(30000)});
  assert.equal(response.status, 200, 'Native HTML is unavailable');
  const htmlBytes = Buffer.from(await response.arrayBuffer());
  const html = htmlBytes.toString('utf8');
  const buildId = /\\"b\\":\\"([\w-]+)\\"/.exec(html)?.[1] ?? /"b":"([\w-]+)"/.exec(html)?.[1];
  assert.ok(buildId, 'Native HTML has no observed build identity');
  return { source:'actual-native-health-and-html-get', origin, buildId,
    healthPath:'/api/health',healthSha256:sha(healthBytes),htmlSha256:sha(htmlBytes) };
}

async function playerState(game) {
  return game.evaluate(() => {
    const g = window.K.game.current;
    return {status:window.K.game.status(),paused:!!g.paused,
      progress:g.data.progress ?? null,score:g.data.total ?? null};
  });
}

async function trustedPress(page, game, target, cdp, timing) {
  await target.waitFor({state:'visible',timeout:15000});
  assert.equal(await target.isEnabled(), true, 'Public input is disabled');
  const projected = await projectBrowserInput(page, game, target);
  await target.evaluate(button => {
    const events = [];
    const record = event => events.push({type:event.type,trusted:event.isTrusted,
      pointerType:event.pointerType,ms:performance.now(),x:event.clientX,y:event.clientY});
    button.addEventListener('pointerdown',record);button.addEventListener('pointerup',record);
    window.__prevoiceActionEvents = events;
    window.__prevoiceActionDispose = () => {
      button.removeEventListener('pointerdown',record);button.removeEventListener('pointerup',record);
    };
  });
  const before = await playerState(game);
  try {
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...projected.point,id:0,radiusX:1,radiusY:1,force:1}]});
    try { await new Promise(resolve=>setTimeout(resolve,timing.holdMs)); }
    finally { await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]}); }
    await game.waitForFunction(() => window.__prevoiceActionEvents.some(e=>e.type==='pointerup'),null,{timeout:5000});
    const events = await game.evaluate(()=>window.__prevoiceActionEvents);
    const {down,up} = validateTrustedPointerTrace(events);
    await new Promise(resolve=>setTimeout(resolve,timing.settleMs));
    return {trusted:true,holdMs:timing.holdMs,settleMs:timing.settleMs,point:projected.point,
      down,up,events,before,after:await playerState(game)};
  } catch (error) {
    error.observedInput = {holdMs:timing.holdMs,settleMs:timing.settleMs,
      point:projected.point,before,
      events:await game.evaluate(()=>window.__prevoiceActionEvents).catch(()=>[]),
      after:await playerState(game).catch(()=>null)};
    throw error;
  } finally { await game.evaluate(()=>window.__prevoiceActionDispose?.()).catch(()=>{}); }
}

async function observePlayerInputs(page, native, game, scene, item, recipe, options, descriptor, release, cdp) {
  const trace=[],captures=[];
  const observation = {sceneId:scene.id,type:'game',execution:'trusted-operator',
    setup:{publicStart:false,publicReset:false,authoredHandoff:{actionId:item.handoff.actionId,stateSha256:item.handoff.stateSha256},worldInjection:false},
    setupInput:null,trustedInputs:trace,captures,
    imageSemantics:'independent review required; setup is not a player action',ok:false};
  try {
  const start = game.locator('#start-btn');
  assert.equal(await start.count(),1,'A unique public Start button is required');
  const startProfile = await measureStudentMinimum(page,native,game);
  assert.equal(startProfile.passed,true,startProfile.error);
  const startTarget = await measureStudentTarget(page,game,start,startProfile.frames);
  assert.ok(startTarget.visible.width>=44 && startTarget.visible.height>=44 && startTarget.samplePointsHit,
    'Public Start must be visible and hittable through every parent');
  const publicStartBaseline=recipe.handoffBaseline===PUBLIC_START_BASELINE;
  let sequence;
  if(publicStartBaseline){
    assert.ok(item.demoSequence,'Public Start baseline requires the authored sequence');
    sequence={schemaVersion:SEQUENCE_CONTRACT,authored:structuredClone(item.demoSequence),commands:[],
      frameIdentity:await installSequenceObserver(game)};
    observation.demoBeforeHandoff=sequence;
    await watchFreshLearnerStart(start);
  }
  observation.setupInput = await trustedPress(page,game,start,cdp,{holdMs:90,settleMs:100});
  observation.setup.publicStart = true;
  if(publicStartBaseline){
    const observed=await game.evaluate(()=>window.__prevoiceSequenceObserver.freshStart);
    assert.ok(observed,'Missing synchronous fresh learner world from public Start');
    observed.state.worldSha256=sha(observed.state.worldJson);
    const rendered=await observedSequenceFrames(game);
    const freshProfile=await measureStudentMinimum(page,native,game);
    assert.equal(freshProfile.passed,true,freshProfile.error);
    sequence.freshLearnerStart={mode:PUBLIC_START_BASELINE,...observed,rendered,
      window:sequenceWindow(observed.state,rendered,item),target:{visible:startTarget.visible,
        samplePointsHit:startTarget.samplePointsHit},playfield:{visible:freshProfile.canvas.visible,
        samplePointsHit:freshProfile.boardParentHit.samplePointsHit}};
  }
  const expected = item.nativeWidget ? {contentSha256:item.sourceContentSha256}
    : release.studentActivityControls.scenes.find(row=>row.sceneId===scene.id);
  if(item.teacherImageSequence) {
    await game.evaluate(state=>window.K.onState(state),item.teacherImageSequence.prepare.state);
    await game.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const initial=await gameSnapshot(page,native,game,scene,options,'initial',descriptor,release.sha256,expected.contentSha256,!!item.nativeWidget);
    await game.evaluate(state=>window.K.onState(state),item.teacherImageSequence.run.state);
    await game.waitForFunction(()=>window.K.game.status().state==='between'&&window.K.log.includes('demo:action:1'),null,{timeout:35000});
    const firstResult=await gameSnapshot(page,native,game,scene,options,'first-result',descriptor,release.sha256,expected.contentSha256,!!item.nativeWidget);
    observation.teacherImages={authored:item.teacherImageSequence,initial,firstResult};
    assert.ok(initial.ok&&firstResult.ok,'Teacher images failed their actual render/geometry checks');
  }
  if(item.demoSequence){
    observation.demoBeforeHandoff=sequence??{schemaVersion:SEQUENCE_CONTRACT,
      authored:structuredClone(item.demoSequence),commands:[]};
    await observeDemoBeforeHandoff(page,native,game,scene,item,options,descriptor,release,expected,
      observation.demoBeforeHandoff,recipe.handoffBaseline,observation.setupInput);
  }else{
    // This is the exact frozen author handoff, not a user reset or a world edit.
    await game.evaluate(state=>window.K.onState(state),item.handoff.state);
  }
  if(item.demoSequence)await game.waitForFunction(()=>window.K.game.status().auto===false && !window.K.game.current.paused,null,{timeout:20000});
  else await game.waitForFunction(()=>window.K.game.status().auto===false && !window.K.game.current.paused);
  const initial = await playerState(game);
  assert.equal(initial.status.misses,0,'The player trace must start with zero prior errors');
  async function capture(afterStep) {
    let last;
    for(const spec of recipe.captures.filter(row=>row.afterStep===afterStep)) {
      const snapshot=(phase,execution='trusted-operator') => item.demoSequence
        ? sequenceSnapshot(page,native,game,scene,item,options,phase,execution,descriptor,release,expected)
        : gameSnapshot(page,native,game,scene,options,phase,descriptor,release.sha256,expected.contentSha256,!!item.nativeWidget);
      let picture;
      if(spec.phase==='after-two-errors'&&recipe.afterErrorIdleMs){
        const {end,evidence}=await observeSnakeWrongStop(page,native,game,item,recipe.afterErrorIdleMs,trace,snapshot);
        observation.afterErrorIdle=evidence;
        picture=end;
      }else picture=await snapshot(spec.phase);
      picture.trustedInputs=structuredClone(trace);captures.push(picture);
      last=picture;
      try {
        Object.assign(picture.state,validatePlayerCapture(spec.phase,picture.state,trace));
        assert.equal(picture.ok,true,'Player capture geometry/render chain failed');
      } catch (error) { picture.ok=false;picture.error=error.message;throw error; }
    }
    return last;
  }
  if(options.noInputObserveMs){
    const startCapture=options.captureNoInputStart?async()=>{
      const picture=await sequenceSnapshot(page,native,game,scene,item,options,'no-input-start','passive-observation',descriptor,release,expected);
      picture.trustedInputs=[];Object.assign(picture.state,validatePlayerCapture('player-initial',picture.state,[]));
      return picture;
    }:null;
    observation.noInputObservation=await observeNoInputInterval(page,native,game,item,options.noInputObserveMs,()=>capture(0),startCapture);
    assert.equal(observation.noInputObservation.passed,true,observation.noInputObservation.error);
  }else await capture(0);
  for(const [index,step] of recipe.steps.entries()) {
    const next=step.input==='next-level';
    assert.ok(!next || !item.nativeWidget,'Next-level recipes require the stock Classic result button');
    const selector=next ? classicNextLevelButton : item.nativeWidget ? (step.input==='action'?'[data-phaser-action]':
      '[data-phaser-direction="'+step.input+'"],[data-phaser-adjust="'+(step.input==='left'?-1:1)+'"]')
      : 'button.arc-key[data-arc-input="'+step.input+'"]';
    const target=game.locator(selector);
    if(next) await target.waitFor({state:'visible',timeout:15000});
    assert.equal(await target.count(),1,'A unique public direction/action button is required');
    await game.waitForFunction(selector=>[...document.querySelectorAll(selector)]
      .some(b=>!b.disabled && !b.closest('[inert]')),selector,{timeout:15000});
    const profile=await measureStudentMinimum(page,native,game);
    assert.equal(profile.passed,true,profile.error);
    const geometry=await measureStudentTarget(page,game,target,profile.frames);
    assert.ok(geometry.visible.width>=44 && geometry.visible.height>=44 && geometry.samplePointsHit,
      'Public input must be visible and hittable through every parent');
    try {
      const before=item.demoSequence?await sequenceState(game):null;
      const current=next ? (await playerState(game)).status : null;
      if(next) assert.ok(current.state==='between' && current.auto===false && current.level<current.levels,
        'Next level requires the genuine player result screen');
      const row={input:step.input,...await trustedPress(page,game,target,cdp,step)};
      if(next) {
        const advanced=row.after.status;
        assert.ok(row.before.status.state==='between' && row.before.status.level===current.level
          && advanced.state==='play' && advanced.auto===false && advanced.level===current.level+1,
          'Trusted next-level tap did not advance one level');
      }
      if(before)row.sequenceWindow=sequenceWindow(before,await sequenceState(game),item);
      trace.push(row);
    }
    catch (error) {
      if(error.observedInput) observation.failedInput={input:step.input,...error.observedInput};
      throw error;
    }
    await capture(index+1);
  }
  observation.ok=captures.length===recipe.captures.length && captures.every(c=>c.ok);
  } catch(error) {
    observation.error=error.message;
    if(item.demoSequence)observation.lastSequenceState=await sequenceState(game).catch(()=>null);
    if(error.observedInput && !observation.failedInput) observation.failedSetupInput=error.observedInput;
    observation.lastObservedState=await playerState(game).catch(()=>null);
    try { observation.diagnosticScreenshot=await screenshot(page,options.workspace,scene.id,'error'); }
    catch(diagnosticError) { observation.diagnosticError=diagnosticError.message; }
  }
  return observation;
}

async function observeSnakeWrongStop(page,native,game,item,durationMs,trace,snapshot){
  assert.ok(item.observeSnakeWrongStop&&trace.length,'Missing exact source and prior trusted input for the wrong stop');
  const watchers=[];
  let before,after,start,end,samples;
  try{
    for(const [surface,frame] of [['student-shell',page.mainFrame()],['native',native],['game',game]]){
      const token=randomUUID();
      const initial=await frame.evaluate(installNoInputObserver,{token,observeVisibility:true});
      watchers.push({surface,frame,token,before:initial});
    }
    before=await sequenceState(game);
    const stopped=JSON.parse(before.worldJson);
    assert.ok(stopped.moving===false&&before.status.state==='play'&&before.status.auto===false
      &&before.status.level===1&&before.status.misses>=2&&!before.paused,'No actual stopped snake after two errors');
    start=await snapshot('after-error-idle-start','passive-observation');
    samples=await game.evaluate(async ({world,identity,startEpochMs,durationMs})=>{
      const results=[];
      return new Promise((resolve,reject)=>{
        const timer=setTimeout(()=>reject(new Error('Stopped snake animations did not run')),durationMs+2000);
        const sample=()=>{
          const s=window.__prevoiceSequenceObserver.read();
          if(!s.gameIdentityStable||s.frameIdentity.documentToken!==identity.documentToken
            ||s.frameIdentity.timeOrigin!==identity.timeOrigin||s.worldJson!==world||results.length>=1000){
            clearTimeout(timer);
            return reject(new Error('The stopped snake world changed during the idle interval'));
          }
          results.push(s.epochMs);
          if(s.epochMs>=startEpochMs+durationMs){clearTimeout(timer);resolve(results);}
          else requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
      });
    },{world:before.worldJson,identity:before.frameIdentity,startEpochMs:start.sequenceFrame.endEpochMs,durationMs});
    end=await snapshot('after-two-errors');
    after=await sequenceState(game);
    assert.equal(after.worldSha256,before.worldSha256,'Stopped world changed before the next direction');
    for(const capture of [start,end]){
      assert.ok(capture.ok&&capture.state.world.moving===false,'Missing visible stopped board');
      capture.trustedInputs=structuredClone(trace);
      Object.assign(capture.state,validatePlayerCapture('after-two-errors',capture.state,trace));
    }
  }finally{
    for(const watch of watchers){
      watch.after=await watch.frame.evaluate(token=>{
        const observer=window.__prevoiceNoInputObserver;
        if(observer?.token!==token)throw new Error('Idle observation document changed');
        return observer.finish();
      },watch.token);
    }
  }
  for(const watcher of watchers){
    assert.deepEqual(watcher.after.events,[],'Input occurred during the snake stop');
    assert.deepEqual(watcher.after.invalidations,[],'The stopped board became unavailable');
  }
  return {end,evidence:{schemaVersion:'mira.courseware.prevoice-after-error-idle.v1',durationMs,
    before,after,startCapture:start,endCaptureSha256:end.screenshot.sha256,samples,
    surfaces:watchers.map(({frame,token,...watch})=>watch)}};
}

async function sequenceSnapshot(page,native,game,scene,item,options,phase,execution,descriptor,release,expected){
  const before=await sequenceState(game);
  if(phase==='level-complete')assert.ok(item.observePlatformCompletion&&before.status.state==='between',
    'Level completion requires a bound result before reset');
  const picture=await gameSnapshot(page,native,game,scene,options,phase,descriptor,release.sha256,expected.contentSha256);
  const after=await sequenceState(game);
  if(phase==='level-complete')assert.ok(before.worldSha256===after.worldSha256
    &&before.progress===picture.state.progress&&after.progress===picture.state.progress
    &&before.status.level===picture.state.status.level&&after.status.level===picture.state.status.level
    &&after.status.state==='between','The complete level changed while it was photographed');
  picture.sequenceFrame={...sequenceWindow(before,after,item),phase,execution};
  if(options.captureNoInputStart)picture.state.paused=after.paused;
  return picture;
}

async function observeDemoBeforeHandoff(page,native,game,scene,item,options,descriptor,release,expected,sequence,baselineMode,setupInput){
  sequence.frameIdentity??=await installSequenceObserver(game);
  sequence.commands.push(await applySequenceState(game,'prepare',item.demoSequence.prepare));
  sequence.prepareRendered=await observedSequenceFrames(game);
  sequence.initial=await sequenceSnapshot(page,native,game,scene,item,options,'initial','autopilot',descriptor,release,expected);
  sequence.commands.push(await applySequenceState(game,'run',item.demoSequence.run));
  await game.waitForFunction(()=>window.K.game.status().auto===true&&window.K.game.status().state==='between'
    &&window.K.log.includes('demo:action:1'),null,{timeout:35000});
  sequence.firstResultRendered=await observedSequenceFrames(game);
  sequence.firstResult=await sequenceSnapshot(page,native,game,scene,item,options,'first-result','autopilot',descriptor,release,expected);
  sequence.commands.push(await applySequenceState(game,'handoff',item.demoSequence.handoff));
  sequence.handoffRendered=await observedSequenceFrames(game);
  validateDemoHandoffSequence(sequence,item.demoSequence,baselineMode,setupInput);
  return sequence;
}

export function createSilentGuard(origins, classroomId, { quizOrigin } = {}) {
  const allowed = new Set(origins);
  const counts = { paidRequestsSent: 0, paidAttemptsBlocked: 0, audioRequestsBlocked: 0,
    unexpectedRequestsBlocked: 0, attempts: [] };
  function decide(urlString, method) {
    const url = new URL(urlString);
    let reason;
    if (paidPath.test(url.pathname)) reason = 'paid';
    else if (!allowed.has(url.origin)) reason = 'unexpected-origin';
    else if (!['GET', 'HEAD'].includes(method) && !(method === 'POST' && url.pathname === '/mira/runtime-events')) reason = 'paid-capable-mutation';
    else if (/\.(?:wav|mp3|ogg|m4a)(?:$|\?)/i.test(url.pathname) || /\/audio\//.test(url.pathname)) reason = 'silent-audio';
    else if (!(/^\/(?:$|classroom\/|_next\/static\/|avatars\/|icons\/|images\/|fonts\/|favicon.ico$)/.test(url.pathname)
      || ['/api/classroom', '/api/server-providers', '/api/access-code/status', '/mira/runtime-events', '/mira/activity-state'].includes(url.pathname)
      || url.pathname.startsWith('/api/classroom-media/' + classroomId + '/media/')
      || (url.origin === quizOrigin && url.pathname === '/mira/textbook-quiz' && !url.search && method === 'GET'))) reason = 'unexpected-path';
    if (!reason) return true;
    if (reason === 'paid' || reason === 'paid-capable-mutation') counts.paidAttemptsBlocked++;
    else if (reason === 'silent-audio') counts.audioRequestsBlocked++;
    else counts.unexpectedRequestsBlocked++;
    counts.attempts.push({ method, origin: url.origin, path: url.pathname, reason });
    return false;
  }
  return { counts, decide, route: async route => {
    const request = route.request();
    if (decide(request.url(), request.method())) return route.continue();
    return route.fulfill({ status: 403, contentType: 'application/json', body: '{"error":"silent_source_preview_blocked"}' });
  } };
}

export function silentBrowserPolicy() {
  window.__prevoiceSilent = true;
  window.__prevoiceBlockedTransports = [];
  HTMLMediaElement.prototype.play = function () { return Promise.reject(new Error('silent/prevoice-image-only')); };
  // Patching the prototype avoids reading navigator.serviceWorker in opaque game iframes.
  if (typeof ServiceWorkerContainer !== 'undefined') {
    ServiceWorkerContainer.prototype.register = function () {
      window.__prevoiceBlockedTransports.push('service-worker');
      return Promise.reject(new Error('Service worker disabled in silent source preview'));
    };
  }
  window.WebSocket = class { constructor() {
    window.__prevoiceBlockedTransports.push('websocket');
    throw new Error('WebSocket disabled in silent source preview');
  } };
}

export function checkRenderChain(markers, expected) {
  if (expected.nativeWidget) {
    return markers.iframeTitle === 'Interactive Scene ' + expected.sceneId
      && markers.iframePatch === true && markers.storageShim === true && markers.rails === 0
      && markers.nativeWidgetBinding?.fixtureSha === expected.fixtureSha
      && markers.nativeWidgetBinding?.contentSha === expected.contentSha;
  }
  return markers.iframeTitle === 'Interactive Scene ' + expected.sceneId
    && markers.iframePatch === true && markers.storageShim === true && markers.rails === 1
    && expected.descriptor?.releaseSha256 === expected.fixtureSha
    && expected.descriptor?.contentSha256 === expected.contentSha;
}

export const nativeProfile = measureStudentClassroomProfile;

async function screenshot(page, workspace, sceneId, phase) {
  const filename = path.join(workspace, sceneId + '-' + phase + '.png');
  const scale = await page.evaluate(() => devicePixelRatio > 1 ? 'device' : 'css');
  const bytes = await page.screenshot({ path: filename, scale });
  return { path: filename, sha256: sha(bytes) };
}

// Runs in the child document and returns a handle-local verifier. It only
// observes image readiness; it never changes game state, image sources or paint.
export async function waitForVisibleGameImages(options = {}) {
  const root = options.root ?? document, view = options.view ?? window;
  const timeoutMs = options.timeoutMs ?? 20000;
  const now = () => view.performance?.now() ?? Date.now(), deadline = now() + timeoutMs;
  const require = (ok, message) => { if (!ok) throw new Error(message); };
  const observedGame = view.K?.game?.current;
  require(observedGame, 'Game is unavailable while waiting for visible images');
  const phase = () => {
    require(view.K?.game?.current === observedGame, 'Game changed while waiting for visible images');
    const status = view.K.game.status(), data = observedGame.data;
    return JSON.stringify({ state: status.state, level: status.level, auto: status.auto,
      misses: status.misses, paused: !!observedGame.paused, progress: data.progress, score: data.total });
  };
  const before = phase();
  if (options.waitForDraw === true) {
    // The stock Classic loop clears its full canvas, saves the outer context,
    // calls the authored draw, then restores that context. Observe this real
    // cycle before inventorying DOM images that the authored draw may create.
    // The microtask runs after the whole synchronous frame callback, including
    // drawTop and the engine's error handler. This is a JS draw checkpoint, not
    // a claim about compositor presentation.
    const context = observedGame.ctx, canvas = observedGame.canvas;
    require(context && canvas && context.canvas === canvas && canvas.isConnected,
      'Game draw observation is unavailable');
    const names = ['clearRect', 'save', 'restore'];
    const methods = names.map(name => ({ name, original: context[name],
      descriptor: Object.getOwnPropertyDescriptor(context, name) }));
    require(methods.every(row => typeof row.original === 'function'),
      'Game draw observation is unavailable');
    let timer, armed = false, depth = 0, scheduled = false, settled = false;
    const restoreMethods = () => {
      for (const row of methods) {
        if (row.descriptor) Object.defineProperty(context, row.name, row.descriptor);
        else delete context[row.name];
      }
    };
    try {
      await new Promise((resolve, reject) => {
        const fail = error => { if (!settled) { settled = true; reject(error); } };
        const current = () => {
          require(phase() === before, 'Game phase changed before its complete draw');
          require(observedGame.ctx === context && observedGame.canvas === canvas
            && context.canvas === canvas && canvas.isConnected
            && methods.every(row => context[row.name] === row.wrapper),
          'Game draw context changed');
          require(!view.K.errs?.length, 'Game draw failed: ' + view.K.errs?.join('; '));
        };
        const complete = () => {
          if (scheduled) return;
          scheduled = true;
          (view.queueMicrotask ?? queueMicrotask)(() => {
            if (settled) return;
            try { current(); require(depth === 0, 'Game draw context is unbalanced');
              settled = true; resolve(); }
            catch (error) { fail(error); }
          });
        };
        for (const row of methods) {
          row.wrapper = function (...args) {
            let returned;
            try { returned = Reflect.apply(row.original, this, args); }
            catch (error) { fail(error); throw error; }
            if (this !== context || settled) return returned;
            try {
              current();
              if (row.name === 'clearRect' && args.length === 4 && args[0] === 0 && args[1] === 0
                  && args[2] === observedGame.W && args[3] === observedGame.H) {
                require(!armed, 'Game draw boundary is ambiguous'); armed = true;
              } else if (armed && row.name === 'save') depth++;
              else if (armed && row.name === 'restore') {
                require(depth > 0, 'Game draw context is unbalanced');
                if (--depth === 0) complete();
              }
            } catch (error) { fail(error); }
            return returned;
          };
          Object.defineProperty(context, row.name, { configurable: true, writable: true,
            enumerable: row.descriptor?.enumerable ?? false, value: row.wrapper });
        }
        timer = view.setTimeout(() => fail(new Error('Game complete draw observation timed out')),
          Math.max(1, deadline - now()));
      });
    } finally { view.clearTimeout(timer); restoreMethods(); }
  }
  const source = image => JSON.stringify([
    image.getAttribute('src')?.trim() ? image.src : null,
    image.getAttribute('srcset'), image.getAttribute('sizes'),
  ]);
  const visible = image => {
    if (!(image.currentSrc || image.getAttribute('src')?.trim() || image.getAttribute('srcset')?.trim())) return false;
    if (!image.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
    const box = image.getBoundingClientRect();
    let left = Math.max(0, box.left), top = Math.max(0, box.top);
    let right = Math.min(view.innerWidth, box.right), bottom = Math.min(view.innerHeight, box.bottom);
    for (let node = image.parentElement; node; node = node.parentElement) {
      const style = view.getComputedStyle(node), bounds = node.getBoundingClientRect();
      if (/^(hidden|clip|scroll|auto)$/.test(style.overflowX)) {
        left = Math.max(left, bounds.left); right = Math.min(right, bounds.right);
      }
      if (/^(hidden|clip|scroll|auto)$/.test(style.overflowY)) {
        top = Math.max(top, bounds.top); bottom = Math.min(bottom, bounds.bottom);
      }
    }
    return right > left && bottom > top;
  };
  const hasSource = image => image.currentSrc || image.getAttribute('src')?.trim()
    || image.getAttribute('srcset')?.trim();
  const images = () => [...root.querySelectorAll('img')].filter(visible);
  const observed = images(), sources = observed.map(source);
  const counts = values => values.reduce((result, value) =>
    result.set(value, (result.get(value) ?? 0) + 1), new Map());
  // A page may keep its already assigned picture hidden until onload/decode.
  // Register sources, without decoding hidden placeholders or inventing paint.
  const assigned = [...root.querySelectorAll('img')].filter(hasSource);
  const assignedSources = new Map(assigned.map(image => [image, source(image)]));
  const availableSources = counts(assigned.map(source));
  const initiallyVisible = counts(sources);
  let settledSources;
  const label = (image, index) => image.id ? '#' + image.id : 'img[' + index + ']';
  const currentImages = () => {
    require(phase() === before, 'Game phase changed while waiting for visible images');
    const current = images(), currentSources = current.map(source), currentCounts = counts(currentSources);
    require(current.every(image => image.isConnected
        && (!assignedSources.has(image) || source(image) === assignedSources.get(image)))
      && [...currentCounts].every(([key, count]) => count <= (availableSources.get(key) ?? 0))
      && [...initiallyVisible].every(([key, count]) => (currentCounts.get(key) ?? 0) >= count)
      && (!settledSources || JSON.stringify(currentSources) === JSON.stringify(settledSources)),
    'Visible game images changed while waiting for decode');
    return current;
  };
  const loaded = image => image.complete && image.naturalWidth > 0 && image.naturalHeight > 0;
  const verify = () => {
    const current = currentImages();
    return { phase: JSON.parse(before), images: current.map((image, index) => {
      require(loaded(image),
        'Visible game image is not loaded: ' + label(image, index));
      return { id: image.id || null, complete: image.complete,
        naturalWidth: image.naturalWidth, naturalHeight: image.naturalHeight };
    }) };
  };
  let timer;
  try {
    await Promise.race([
      (async () => {
        let batch = observed;
        for (;;) {
          require(now() < deadline, 'Visible game image readiness timed out');
          const decoded = await Promise.allSettled(batch.map(image => image.decode()));
          const current = currentImages();
          for (const [index, result] of decoded.entries()) {
            require(result.status === 'fulfilled' || current.some(image =>
              image !== batch[index] && source(image) === source(batch[index])),
              'Visible game image decode failed: ' + label(batch[index], index));
          }
          // A renderer may legally replace an image while decode is pending.
          // Recheck that same source on the current node, rather than declaring
          // a DOM identity change to be a content failure.
          if (decoded.some(result => result.status !== 'fulfilled')
              || current.length !== batch.length
              || current.some((image, index) => source(image) !== source(batch[index])
                || (!loaded(image) && image !== batch[index]))) {
            batch = current; continue;
          }
          verify();
          const decodedSources = current.map(source);
          await new Promise(resolve => view.requestAnimationFrame(() => view.requestAnimationFrame(resolve)));
          const afterFrames = currentImages();
          if (JSON.stringify(afterFrames.map(source)) !== JSON.stringify(decodedSources)) {
            batch = afterFrames; continue;
          }
          settledSources = decodedSources;
          verify(); break;
        }
      })(),
      new Promise((_, reject) => { timer = view.setTimeout(() =>
        reject(new Error('Visible game image readiness timed out')), timeoutMs); }),
    ]);
    return { verify };
  } finally { view.clearTimeout(timer); }
}

async function parentHitDiagnostics(page, native, profile) {
  const points = profile.boardParentHit?.samplePoints ?? [];
  const describe = positions => positions.map(({ x, y }) => {
    const node = document.elementFromPoint(x, y);
    return { x, y, hit: node ? { tag: node.tagName, id: node.id, className: String(node.className).slice(0, 180) } : null };
  });
  return { outer: await page.evaluate(describe, points), native: await native.evaluate(describe,
    points.map(({ x, y }) => ({ x, y: y - studentMinimumHeaderHeight }))) };
}

function readSnapshotControl(node) {
  const box = node.getBoundingClientRect(), g = window.K?.game?.current;
  return { connected: node.isConnected,
    visible: node.isConnected && node.checkVisibility({ opacityProperty: true, visibilityProperty: true })
      && box.width > 0 && box.height > 0,
    label: node.getAttribute('aria-label'), enabled: !node.matches(':disabled,[aria-disabled="true"]'),
    phase: { ...window.K?.game?.status(), paused: !!g?.paused,
      progress: g?.data?.progress, score: g?.data?.total } };
}

export async function measureSnapshotControls(page, game, frames, selector, measure = measureStudentTarget) {
  // :visible produces live nth locators. The rail may naturally hide on a win
  // while an earlier nth is being measured. Bind each actual DOM node once;
  // a hidden/detached node must never silently become a different control.
  const nodes = await game.locator(selector).elementHandles(), result = [];
  try {
    for (const node of nodes) {
      const before = await node.evaluate(readSnapshotControl);
      if (!before.visible) continue;
      const stable = { count: () => node.evaluate(element => Number(element.isConnected)),
        evaluate: (fn, argument) => node.evaluate(fn, argument) };
      try {
        const geometry = await measure(page, game, stable, frames, undefined, { hitLeaf: false });
        const after = await node.evaluate(readSnapshotControl);
        assert.ok(after.connected && after.visible && JSON.stringify(after.phase) === JSON.stringify(before.phase),
          'Snapshot control visibility/phase changed during measurement');
        result.push({ label: before.label, enabled: before.enabled, geometry,
          phaseAtMeasurement: before.phase,
          measurement: 'geometry-only; teacher-demo controls may be locked; this is not a handoff test' });
      } catch (error) {
        const after = await node.evaluate(readSnapshotControl).catch(() => null);
        throw new Error('Snapshot control changed: ' + before.label + '; '
          + JSON.stringify({ before: before.phase, after: after?.phase, visible: after?.visible })
          + '; ' + error.message, { cause: error });
      }
    }
    return result;
  } finally { await Promise.all(nodes.map(node => node.dispose())); }
}

async function gameSnapshot(page, native, game, scene, options, phase, descriptor, fixtureSha, contentSha, nativeWidget = false) {
  const images = await game.evaluateHandle(waitForVisibleGameImages, { waitForDraw: !nativeWidget });
  try {
  // Save pixels before checking geometry: a failed profile still needs its actual diagnostic frame.
  const picture = await screenshot(page, options.workspace, scene.id, phase);
  await images.evaluate(ready => ready.verify());
  const profile = await measureStudentMinimum(page, native, game);
  const owner = await game.frameElement();
  const iframeTitle = await owner.getAttribute('title');
  await owner.dispose();
  const state = await game.evaluate(includeLevelCompletion => {
    const g = window.K.game.current;
    const simple = (value, depth = 0) => {
      if (value === null || ['number', 'boolean'].includes(typeof value)) return value;
      if (typeof value === 'string') return value.slice(0, 256);
      if (depth > 2 || !value || typeof value !== 'object') return undefined;
      if (Array.isArray(value)) return value.slice(0, 24).map(x => simple(x, depth + 1));
      if (Object.getPrototypeOf(value) !== Object.prototype) return undefined;
      return Object.fromEntries(Object.entries(value).slice(0, 48).map(([k, v]) => [k, simple(v, depth + 1)]).filter(([, v]) => v !== undefined));
    };
    return { status: window.K.game.status(), log: window.K.log.slice(-20), errors: window.K.errs,
      progress: g.data.progress, score: g.data.total, world: simple(g.data.w),
      ...(includeLevelCompletion ? {levelCompletion:{template:'platformHop',version:1,
        routeLength:g.data.level.route.length,routeIndex:g.data.w.i}} : {}),
      iframePatch: !!document.querySelector('style[data-iframe-patch]'),
      storageShim: !!document.querySelector('script[data-iframe-storage-shim]'),
      nativeWidgetBinding: JSON.parse(document.querySelector('meta[name="mira-private-widget"]')?.content || 'null'),
      rails: document.querySelectorAll('[data-mira-student-activity-rails]').length };
  },phase==='level-complete');
  const renderChain = checkRenderChain({ iframeTitle, ...state }, { sceneId: scene.id, descriptor, fixtureSha, contentSha, nativeWidget });
  const controls = [], targets = [];
  if (profile.frames) {
    const selector = nativeWidget
      ? '.phaser-controls button,[data-phaser-action],.g-replay-cue'
      : '.arc-controls button';
    controls.push(...await measureSnapshotControls(page, game, profile.frames, selector));
    for (const id of options.targets[scene.id] ?? []) {
      const node = game.locator(`[id=${JSON.stringify(id)}]`);
      const visible = await node.count() === 1 && await node.isVisible();
      targets.push({ id, visible, ...(visible ? { geometry: await measureVisibleElement(node, profile.frames) } : {}) });
    }
  }
  const authoredVisuals = await game.evaluate(collectAuthoredVisualBounds);
  await images.evaluate(ready => ready.verify());
  return { phase, screenshot: picture, profile, renderChain, state, controls, targets,
    authoredVisuals,
    ...(profile.passed ? {} : { parentHitDiagnostics: await parentHitDiagnostics(page, native, profile) }),
    ok: profile.passed && renderChain && state.errors.length === 0
      && (!nativeWidget || controls.length > 0 && controls.every(c => c.geometry.visible.width >= 44
        && c.geometry.visible.height >= 44)) };
  } finally { await images.dispose(); }
}

async function observeSlide(page, native, scene, item, options, criticalChecks) {
  const initial = { screenshot: await screenshot(page, options.workspace, scene.id, 'initial') };
  initial.profile = await nativeProfile(page, native);
  initial.pictures = [];
  const rendered = native.locator(`[data-mira-rendered-scene=${JSON.stringify(scene.id)}]`);
  for (const id of item.pictureIds) {
    const image = rendered.locator(`[id=${JSON.stringify('screen-element-' + id)}] img`);
    await image.waitFor({ state: 'attached' });
    await image.evaluate(node => node.decode());
    initial.pictures.push({ elementId: id, intrinsicPixels: await image.evaluate(node => [node.naturalWidth, node.naturalHeight]),
      geometry: await measureStudentTarget(page, native, image, initial.profile.frames, undefined, { hitLeaf: false }) });
  }
  // Re-take only after original PNGs decoded; no substitute image or audio is introduced.
  initial.screenshot = await screenshot(page, options.workspace, scene.id, 'initial');
  const criticalVisualChecks = criticalChecks.length
    ? await observeSlideCriticalVisualChecks(page, native, initial.profile, scene.id, criticalChecks, {
      slide: scene, textScreenshotPath: criticalChecks.some(check => check.targetType === 'text')
        ? path.join(options.workspace, `${scene.id}-critical-text.png`) : undefined,
    }) : undefined;
  return { sceneId: scene.id, type: 'slide', initial, firstResult: null,
    ...(criticalVisualChecks ? { criticalVisualChecks } : {}), imageSemantics: 'author inspection required',
    ok: (criticalVisualChecks?.passed ?? true) && initial.pictures.every(p =>
      p.geometry.visible.width > 0 && p.geometry.visible.height > 0 && p.geometry.samplePointsHit) };
}

export async function provePrevoiceGameDescriptor(observer, release, expected, reads) {
  assert.ok(expected, 'Silent preview game has no checked student activity descriptor');
  await Promise.all(reads.map(({ read }) => read));
  return observer.prove({ schemaVersion: release.studentActivityControls.schemaVersion,
    releaseSha256: release.sha256, contentSha256: expected.contentSha256,
    template: expected.template, version: expected.version }, reads.map(({ row }) => row));
}

export async function observeSourceImages(work, input) {
  const { release, classroom, paths, activityPlayback, cases, options, sourceBinding, interactionPlan, demoBeforeHandoff } = input;
  const report = { schemaVersion: 'mira.courseware.prevoice-native-images.v1', mode: 'silent/prevoice-image-only',
    ok: false, formalGatesEvaluated: false, formalVoicedG6: false, actualStudentAcceptance: false,
    realDatabaseWrites: 0, paidRequestsSent: 0, sourceBinding, observations: [], errors: [] };
  let browser, gateway, upstream, backend, shell;
  const loadedAssets=[],pendingAssets=[];
  try {
    const slideChecks = sourceBinding?.source
      ? await loadCriticalVisualChecks(sourceBinding.source, { phase: 'slide-initial' }) : [];
    assert.ok([3100, 3116].includes(options.runtimePort));
    const quiz = cases.some(item => item.type === 'quiz');
    if (quiz) {
      assert.ok(cases.length === 1 && !interactionPlan && (options.deviceScaleFactor ?? 1) === 1);
      report.schemaVersion = QUIZ_IMAGE_SCHEMA;
    }
    assert.ok(!demoBeforeHandoff||interactionPlan,'Demo before handoff requires an interaction plan');
    if(interactionPlan) {
      report.schemaVersion=input.teacherBeforeInput?TEACHER_INPUT_SCHEMA:demoBeforeHandoff?SEQUENCE_SCHEMA:ACTION_SCHEMA;
      report.interactionPlan=structuredClone(interactionPlan);
      report.interactionPlanBinding={canonicalSha256:input.interactionPlanSha256,
        ...(options.interactionPlanSource ? {sourceFile:options.interactionPlanSource} : {})};
      report.runtimeFingerprint=await nativeFingerprint('http://127.0.0.1:'+options.runtimePort,release.classroomId);
      if(demoBeforeHandoff)assert.ok(cases.every(item=>item.demoSequence),'Missing original authored demo sequence');
    }
    if(input.noInputObserveMs){
      assert.ok(interactionPlan&&demoBeforeHandoff,'No-input observation requires the original demo/handoff sequence');
      for(const [sid,ms]of Object.entries(input.noInputObserveMs))assert.ok(cases.some(item=>item.id===sid)
        &&Number.isInteger(ms)&&ms>=1&&ms<=5000,'Invalid no-input observation scope/duration');
    }
    if(input.captureNoInputStart!==undefined)assert.ok(input.captureNoInputStart===true&&input.noInputObserveMs,
      'No-input start pictures require an explicit bounded interval');
    let frameUrl = '';
    shell = createServer((request, response) => {
      if (request.method !== 'GET' || request.url !== '/') { response.writeHead(404).end(); return; }
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      response.end(`<style>body{margin:0}header{height:60px}.textbook-classroom-frame{display:block;width:100%;height:calc(100dvh - 60px);border:0}</style>
        <header></header><iframe class="textbook-classroom-frame" allow="autoplay; fullscreen" src="${frameUrl.replaceAll('&', '&amp;')}"></iframe>`);
    });
    const shellOrigin = await listen(shell);
    backend = previewBackend(release, classroom, [], undefined, activityPlayback).server;
    upstream = packageUpstream(work, release, paths, 'http://127.0.0.1:' + options.runtimePort);
    const reservation = createServer(); const origin = await listen(reservation); await close(reservation);
    gateway = createGateway({ backendUrl: await listen(backend), upstreamUrl: await listen(upstream), publicOrigin: origin,
      studentWebOrigin: shellOrigin, secureCookie: false, internalToken: 'ephemeral-prevoice-source-images' });
    await listen(gateway, Number(new URL(origin).port));
    frameUrl = origin + '/classroom/' + release.classroomId + '?mira=1&textbook=1';
    browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio'] });
    const density = options.deviceScaleFactor ?? 1;
    assert.ok([1,2,3].includes(density),'Unsupported pixel density');
    const context = await browser.newContext({ viewport: { width: 640, height: 360 }, deviceScaleFactor: density, hasTouch: true });
    if(density!==1)report.captureDeviceScaleFactor=density;
    const guard = createSilentGuard([origin, shellOrigin], release.classroomId, { quizOrigin: quiz ? origin : undefined });
    report.network = guard.counts;
    await context.route('**/*', guard.route);
    await context.addInitScript(silentBrowserPolicy);
    await context.addCookies([{ name: 'mira_openmaic_runtime', value: runtimeToken, url: origin, httpOnly: true, sameSite: 'Lax' }]);
    const page = await context.newPage();
    const observers = new Map(cases.filter(item => item.type === 'interactive' && !item.nativeWidget).map(item => [
      item.id, observeClassroomSceneDescriptor(gateway, page, { origin, classroomId: release.classroomId, sceneId: item.id }),
    ]));
    const jsonReads = new Map([...observers.keys()].map(id => [id, []]));
    const quizMediaReads = new Map(), quizGetStatuses = [];
    const quizPaths = new Set(quiz ? release.media.map(asset => asset.path) : []);
    page.on('pageerror', error => { if (!/Minified React error #418/.test(error.message)) report.errors.push(error.message); });
    page.on('response', async response => {
      const url = new URL(response.url());
      if (quiz && url.origin === origin && response.request().method() === 'GET') {
        if (quizPaths.has(url.pathname)) quizMediaReads.set(url.pathname, response.body().then(raw => ({
          href: url.href, status: response.status(), sha256: sha(raw), byteSize: raw.length,
        })).catch(() => null));
        if (url.pathname === '/mira/textbook-quiz' && !url.search) quizGetStatuses.push(response.status());
      }
      if(interactionPlan && url.origin===origin && /^\/_next\/static\/.+\.(?:js|css)$/.test(url.pathname)) {
        pendingAssets.push(response.body().then(raw=>loadedAssets.push({path:url.pathname,status:response.status(),sha256:sha(raw)})));
      }
      if (url.origin === origin && url.pathname === '/api/classroom' && url.searchParams.size === 2
          && url.searchParams.get('id') === release.classroomId) {
        const reads = jsonReads.get(url.searchParams.get('scene'));
        if (!reads) return;
        const row = { href: url.href, status: response.status(), jsonError: null };
        const read = response.json().catch(error => { row.jsonError = error.message; });
        reads.push({ row, read });
      }
    });
    assert.equal((await page.goto(shellOrigin)).status(), 200);
    const native = await (await page.locator('iframe.textbook-classroom-frame').elementHandle()).contentFrame();
    await nativeProfile(page, native);
    await native.getByRole('button', { name: '开始上课', exact: true }).click({ timeout: 20000 });
    const cdp=interactionPlan ? await context.newCDPSession(page) : null;
    for (const item of cases) {
      const scene = classroom.scenes.find(row => row.id === item.id);
      try {
        await openScene(native, scene);
        if (item.type === 'slide') {
          const checks = slideChecks.filter(check => check.sceneId === scene.id);
          report.observations.push(await observeSlide(page, native, scene, item, options, checks));
          continue;
        }
        if (item.type === 'quiz') {
          const observed = await observeSilentPictureQuiz({ page, native, scene, item, release, origin,
            mediaReads: quizMediaReads, picture: () => screenshot(page, options.workspace, scene.id, 'first-question') });
          assert.ok(quizGetStatuses.length && quizGetStatuses.every(status => status === 200), 'silent_quiz_fixture_read_failed');
          report.observations.push({ ...observed, readOnlyQuizStatuses: [...quizGetStatuses] });
          continue;
        }
        await ensureNativeChatOpen(native);
        const owner = await native.locator(`iframe[title=${JSON.stringify('Interactive Scene ' + scene.id)}]`).elementHandle();
        const game = await owner.contentFrame(); await owner.dispose();
        await game.waitForFunction(custom => window.K?.game?.current && (custom || document.querySelector('[data-mira-student-activity-rails]')), !!item.nativeWidget, { timeout: 20000 });
        const expected = item.nativeWidget ? {contentSha256: item.sourceContentSha256}
          : release.studentActivityControls.scenes.find(row => row.sceneId === scene.id);
        const descriptorWitness = item.nativeWidget ? undefined : await provePrevoiceGameDescriptor(
          observers.get(scene.id), release, expected, jsonReads.get(scene.id));
        const descriptor = descriptorWitness?.descriptor;
        if(interactionPlan) {
          const observed = await observePlayerInputs(page,native,game,scene,item,
            interactionPlan.scenes.find(row=>row.sceneId===scene.id),input.noInputObserveMs?.[scene.id]
              ?{...options,noInputObserveMs:input.noInputObserveMs[scene.id],
                ...(input.captureNoInputStart?{captureNoInputStart:true}:{})}:options,descriptor,release,cdp);
          report.observations.push({ ...observed, ...(descriptorWitness ? { descriptorWitness } : {}) });
          continue;
        }
        await game.evaluate(state => { window.K.game.current.setAuto(true, true); window.K.begin(); window.K.onState(state); }, item.prepare);
        const initial = await gameSnapshot(page, native, game, scene, options, 'initial', descriptor, release.sha256, expected.contentSha256, !!item.nativeWidget);
        await game.evaluate(state => window.K.onState(state), item.run);
        await game.waitForFunction(() => window.K.game.status().state === 'between' && window.K.log.includes('demo:action:1'), null, { timeout: 35000 });
        const firstResult = await gameSnapshot(page, native, game, scene, options, 'first-result', descriptor, release.sha256, expected.contentSha256, !!item.nativeWidget);
        report.observations.push({ sceneId: scene.id, type: 'game', execution: 'autopilot', initial, firstResult,
          imageSemantics: 'author inspection required', ok: initial.ok && firstResult.ok,
          ...(descriptorWitness ? { descriptorWitness } : {}) });
      } catch (error) {
        report.observations.push({ sceneId: item.id, type: item.type, ok: false, error: error.message,
          ...(error.descriptorWitness ? { descriptorWitness: error.descriptorWitness } : {}),
          diagnosticScreenshot: await screenshot(page, options.workspace, item.id, 'error') });
      }
    }
    report.blockedTransports = (await Promise.all(page.frames().map(frame => frame.evaluate(() => window.__prevoiceBlockedTransports ?? [])))).flat();
    if (cases.some(item => item.nativeWidget)) report.nativeWidgetLayout = await native.evaluate(() => ({
      adapter:!!document.querySelector('#mira-native-physics-layout'),
      compact:document.querySelectorAll('[data-mira-short-game-layout]').length,
      frames:[...document.querySelectorAll('iframe')].map(f=>({title:f.title,visible:f.getBoundingClientRect().width>0,
        nativePhysics:(f.srcdoc||'').includes('W.MiraPhaser = function (spec)'),core:(f.srcdoc||'').includes('K.game=function')}))
    }));
    if(interactionPlan) {
      await Promise.all(pendingAssets);
      const final=await nativeFingerprint('http://127.0.0.1:'+options.runtimePort,release.classroomId);
      assert.equal(final.buildId,report.runtimeFingerprint.buildId,'Native build changed during capture');
      assert.ok(loadedAssets.length && loadedAssets.every(a=>a.status===200),'Loaded Native assets are missing or failed');
      report.runtimeFingerprint={...report.runtimeFingerprint,finalHtmlSha256:final.htmlSha256,loadedAssets};
    }
    if (report.blockedTransports.length) report.errors.push('Bypassing transports were attempted and blocked: ' + report.blockedTransports.join(', '));
    report.ok = report.observations.length === cases.length && report.observations.every(row => row.ok)
      && report.errors.length === 0 && guard.counts.paidAttemptsBlocked === 0 && guard.counts.unexpectedRequestsBlocked === 0;
    if (quiz) report.ok &&= guard.counts.audioRequestsBlocked === 0;
    if (guard.counts.paidAttemptsBlocked) report.errors.push('Paid-capable requests were attempted and blocked; source image rehearsal failed');
  } catch (error) { report.errors.push(error.message); }
  finally {
    await browser?.close();
    await Promise.all([gateway, upstream, backend, shell].filter(Boolean).map(close));
  }
  return report;
}

if (import.meta.main) {
  const chunks = []; for await (const chunk of process.stdin) chunks.push(chunk);
  const report = await observeSourceImages(process.argv[2], JSON.parse(Buffer.concat(chunks).toString('utf8')));
  console.log(JSON.stringify(report)); process.exitCode = report.ok ? 0 : 1;
}
