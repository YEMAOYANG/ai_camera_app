import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { chromium } from 'playwright-core';

const native = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(join(native, 'package.json'));
const { build } = createRequire(require.resolve('tsx'))('esbuild');
const sha = value => createHash('sha256').update(value).digest('hex');
const entry = `
import React from 'react';
import { createRoot } from 'react-dom/client';
import { SceneProvider } from '@/lib/contexts/scene-context';
import { I18nProvider } from '@/lib/hooks/use-i18n';
import { RendererScreenCanvas } from '@/components/slide-renderer/Editor/RendererScreenCanvas';
import { useStageStore } from '@/lib/store/stage';
import { useSettingsStore } from '@/lib/store/settings';
import { ActionEngine } from '@/lib/action/engine';
import { PlaybackEngine } from '@/lib/playback/engine';
import { AudioPlayer } from '@/lib/utils/audio-player';
import { waitForVisualCueReady, getVisualCueRequest } from '@/lib/playback/visual-cue-ready';
import { isPlaybackRendererEnabled } from '@/lib/config/feature-flags';
if (!isPlaybackRendererEnabled()) throw new Error('The real playback renderer flag must be true');
const events = window.__events = [];
const masks = () => [...document.querySelectorAll('mask[id^="mask-"]')].map(mask => ({
  target: mask.id.slice(5), opacity: Number(getComputedStyle(mask.closest('svg').parentElement).opacity),
}));
const emit = (kind, fields = {}) => {
  const event = {kind, epoch: performance.timeOrigin + performance.now(), masks: masks(), ...fields};
  events.push(event); window.__probeEvent?.(event);
};
const originalPlay = HTMLMediaElement.prototype.play;
HTMLMediaElement.prototype.play = function (...args) {
  this.addEventListener('playing', event => emit('playing', {trusted:event.isTrusted, source:this.currentSrc,
    muted:this.muted, rate:this.playbackRate, duration:this.duration, scene:useStageStore.getState().currentSceneId}));
  this.addEventListener('ended', event => emit('ended', {trusted:event.isTrusted}));
  return originalPlay.apply(this,args);
};
const picture = (id,left,colour) => ({id,type:'image',left,top:150,width:250,height:220,rotate:0,fixedRatio:true,
  src:'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="250" height="220"><rect width="250" height="220" fill="'+colour+'"/></svg>')});
const canvas = {id:'fixture-canvas',viewportSize:1000,viewportRatio:0.5625,
  background:{type:'solid',color:'#fff6e5'},elements:[picture('target-a',100,'#256c6a'),picture('target-b',600,'#d37741')]};
const scene = id => ({id,stageId:'isolated-visual-cue',type:'slide',order:1,title:'Visual cue',content:{type:'slide',canvas}});
const initial = scene('scene-a');
useStageStore.setState({stage:{id:initial.stageId},scenes:[initial],currentSceneId:initial.id});
useSettingsStore.setState({ttsEnabled:false,imageGenerationEnabled:false,videoGenerationEnabled:false});
createRoot(document.querySelector('#root')).render(<I18nProvider><SceneProvider><RendererScreenCanvas/></SceneProvider></I18nProvider>);
const player = new AudioPlayer();
let engine;
let expectedCount = 0;
const speech = id => ({id,type:'speech',text:id,audioUrl:window.__wavUrl});
const focus = (id,target) => ({id,type:'spotlight',elementId:target});
const start = (legacy = false,missing = false,next = false) => {
  engine?.stop();
  const current = scene(next ? 'scene-b' : 'scene-a');
  useStageStore.setState({scenes:[current],currentSceneId:current.id});
  const actions = missing ? [focus('missing','missing'),speech('missing-speech')]
    : next ? [focus('next-scene','target-b'),speech('next-scene-speech')]
    : [focus('first','target-a'),speech('first-speech'),focus('second','target-b'),speech('second-speech'),
      focus('repeat','target-b'),speech('repeat-speech')];
  expectedCount = actions.filter(action=>action.type==='speech').length;
  player.prepareStudentPlayback();
  engine = new PlaybackEngine([{...current,actions}],new ActionEngine(useStageStore,player),player,{
    ...(legacy ? {} : {waitForVisualCueReady:(cue,signal)=>{
      emit('cue-request',{cue});
      return waitForVisualCueReady(cue,signal).then(()=>emit('cue-ready',{cue}));
    }}),
    onWidgetDemoPlaybackIssue:()=>{emit('issue');document.querySelector('#status').textContent='Please press Play to retry.';},
    onSpeechStart:text=>emit('speech-request',{text}),
    onModeChange:mode=>emit('mode',{mode}),
    onComplete:()=>emit('complete'),
  });
  engine.start();
};
document.querySelector('#normal').onclick=()=>start();
document.querySelector('#legacy').onclick=()=>start(true);
document.querySelector('#missing').onclick=()=>start(false,true);
document.querySelector('#next').onclick=()=>start(false,false,true);
document.querySelector('#pause').onclick=()=>engine.pause();
document.querySelector('#play').onclick=()=>{player.prepareStudentPlayback();engine.resume();};
window.__probe = {status:()=>({mode:engine?.getMode(),cursor:engine?.getSnapshot().actionIndex,
  request:getVisualCueRequest(),expectedCount}),stop:()=>engine?.stop(),masks};
document.body.dataset.ready='1';
`;

function shortWav() {
  const bytes = Buffer.alloc(44 + 8000);
  bytes.write('RIFF'); bytes.writeUInt32LE(bytes.length - 8, 4); bytes.write('WAVEfmt ', 8);
  bytes.writeUInt32LE(16, 16); bytes.writeUInt16LE(1, 20); bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(8000, 24); bytes.writeUInt32LE(16000, 28); bytes.writeUInt16LE(2, 32);
  bytes.writeUInt16LE(16, 34); bytes.write('data', 36); bytes.writeUInt32LE(8000, 40);
  return bytes;
}

test('actual renderer finishes and paints the right target before trusted cached WAV playback', {timeout:90000}, async () => {
  const work = process.env.MIRA_TASK_TMPDIR;
  assert.ok(work, 'Run inside the repository task_tmp private directory');
  const proofPrefix=process.env.MIRA_VISUAL_CUE_EVIDENCE_PREFIX||'spotlight-ready';
  assert.match(proofPrefix,/^[a-z0-9-]+$/);
  const wav = process.env.MIRA_VISUAL_CUE_WAV ? await readFile(process.env.MIRA_VISUAL_CUE_WAV) : shortWav();
  const audioPath = '/api/classroom-media/tbpub_'+'a'.repeat(24)+'/audio/'+sha(wav)+'.wav';
  const output = await build({stdin:{contents:entry,loader:'tsx',resolveDir:native,sourcefile:'visual-cue-fixture.tsx'},
    absWorkingDir:native,bundle:true,write:false,format:'iife',platform:'browser',target:'chrome120',logLevel:'silent',
    define:{'process.env':'{"NODE_ENV":"production","NEXT_PUBLIC_MAIC_PLAYBACK_RENDERER_ENABLED":"true"}'},
    plugins:[{name:'local-browser-storage',setup(api){
      api.onResolve({filter:/^undici$/},args=>{throw new Error('Server-only dependency in isolated browser fixture: '+args.importer)});
      api.onResolve({filter:new RegExp('^@openmaic/storage$')},()=>({path:join(native,'node_modules/@openmaic/storage/dist/browser.js')}));
      // Authoring/provider operations are outside this fixed slide playback fixture.
      api.onResolve({filter:new RegExp('^@/lib/api/stage-api$')},()=>({path:'stage-api',namespace:'unused-authoring'}));
      api.onLoad({filter:/.*/,namespace:'unused-authoring'},()=>({contents:'export const createStageAPI = () => ({})',loader:'js'}));
      api.onLoad({filter:/settings\.ts$/},args=>args.path.endsWith('/lib/store/settings.ts')?({contents:"import {create} from 'zustand'; export const useSettingsStore=create(()=>({ttsEnabled:false,ttsProvidersConfig:{},imageGenerationEnabled:false,videoGenerationEnabled:false,language:'zh-CN'}))",loader:'js',resolveDir:native}):undefined);
      api.onResolve({filter:new RegExp('server/proxy-fetch$')},()=>({path:'proxy-fetch',namespace:'forbidden-network'}));
      api.onLoad({filter:/.*/,namespace:'forbidden-network'},()=>({contents:"export const proxyFetch=()=>{throw new Error('External providers are outside this playback fixture')}; export const shouldBypassProxy=()=>false",loader:'js'}));
    }}]});
  const script=output.outputFiles[0].contents;
  const document='<!doctype html><html><style>html,body{margin:0;width:640px;height:360px}#root{width:640px;height:300px}nav{height:60px;display:flex;gap:4px}button{min-width:44px;min-height:44px}</style><div id="root"></div><nav>'+['normal','legacy','missing','next','pause','play'].map(id=>'<button id="'+id+'">'+id+'</button>').join('')+'<span id="status"></span></nav><script>window.__wavUrl='+JSON.stringify(audioPath)+'</script><script src="/fixture.js"></script></html>';
  const server=createServer((request,response)=>{
    if(request.url===audioPath){response.writeHead(200,{'Content-Type':'audio/wav','Cache-Control':'public,max-age=3600'});response.end(wav);}
    else if(request.url==='/fixture.js'){response.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8'});response.end(script);}
    else{response.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});response.end(document);}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin='http://127.0.0.1:'+server.address().port;
  let browser;
  const report={schema:'mira.visual-cue-readiness.browser.v1',rendererFlag:true,viewport:[640,360],
    browserBundleSha256:sha(script),wavSha256:sha(wav),cases:{}};
  try{
    browser=await chromium.launch({channel:'chrome',args:['--disable-background-networking']});
    const context=await browser.newContext({viewport:{width:640,height:360},hasTouch:true});
    await context.route('**/*',route=>route.request().url().startsWith(origin+'/')||/^(data:|blob:|about:)/.test(route.request().url())?route.continue():route.abort());
    const page=await context.newPage(); const errors=[];page.on('pageerror',error=>{errors.push(error.message);console.error('Fixture page error:',error.message);});
    const captured=[];let ring=[];let phase='';const surfaces=[];const surfaceJobs=[];
    let cdp;
    await page.exposeBinding('__probeEvent',(_source,event)=>{
      captured.push(event);
      if(phase==='positive'&&event.kind==='playing'&&process.env.MIRA_VISUAL_CUE_EVIDENCE==='1'){
        const requestedAt=Date.now();
        surfaceJobs.push(cdp.send('Page.captureScreenshot',{format:'jpeg',quality:85,fromSurface:true})
          .then(result=>surfaces.push({eventTime:event.epoch,requestedAt,completedAt:Date.now(),data:result.data})));
      }
    });
    cdp=await context.newCDPSession(page);
    cdp.on('Page.screencastFrame',event=>{
      ring.push({epoch:event.metadata.timestamp*1000,data:event.data});
      if(ring.length>400)ring.shift();
      void cdp.send('Page.screencastFrameAck',{sessionId:event.sessionId});
    });
    await cdp.send('Page.startScreencast',{format:'jpeg',quality:85,maxWidth:640,maxHeight:360,everyNthFrame:1});
    const load=async()=>{
      captured.length=0;ring=[];
      await page.goto(origin,{waitUntil:'load'});
      await page.waitForFunction(()=>document.body.dataset.ready==='1'&&document.querySelector('#screen-element-target-b img')?.complete,null,{timeout:10000});
      // Load and decode the same immutable WAV before any lecture action.
      await page.evaluate(async path=>{const audio=new Audio(path);audio.preload='auto';await new Promise((resolve,reject)=>{audio.onloadeddata=resolve;audio.onerror=reject;audio.load();});},audioPath);
    };
    await load();await page.locator('#legacy').click();
    await page.waitForFunction(()=>window.__events.filter(e=>e.kind==='playing').length>=2);
    const legacy=await page.evaluate(()=>window.__events);
    const early=legacy.filter(e=>e.kind==='playing')[1];
    assert.equal(early.trusted,true);assert.ok(early.masks.some(mask=>mask.target==='target-a'&&mask.opacity>0));
    report.cases.negative={playing:early.epoch,masks:early.masks};
    await page.evaluate(()=>window.__probe.stop());

    await load();phase='positive';await page.locator('#normal').click();
    await page.waitForFunction(()=>window.__events.some(e=>e.kind==='complete'),null,{timeout:30000});
    const normal=await page.evaluate(()=>window.__events);
    const playing=normal.filter(e=>e.kind==='playing');const ready=normal.filter(e=>e.kind==='cue-ready');
    assert.equal(playing.length,3);assert.equal(ready.length,3);
    for(let i=0;i<3;i++){
      assert.equal(playing[i].trusted,true);assert.equal(playing[i].muted,false);assert.equal(playing[i].rate,1);
      assert.ok(ready[i].epoch<playing[i].epoch);
      assert.deepEqual(playing[i].masks,[{target:i===0?'target-a':'target-b',opacity:1}]);
    }
    report.cases.positive=playing.map((event,i)=>({action:ready[i].cue.actionId,ready:ready[i].epoch,
      playing:event.epoch,gapMs:Math.round((event.epoch-ready[i].epoch)*10)/10,masks:event.masks}));
    if(process.env.MIRA_VISUAL_CUE_EVIDENCE==='1'){
      await Promise.all(surfaceJobs);
      const event=playing[1];const surface=surfaces.find(item=>item.eventTime===event.epoch);
      const before=ring.filter(item=>item.epoch<=event.epoch).at(-1);
      assert.ok(surface,'A native surface captured on the true playing event is required');
      const name=proofPrefix+'-playing.jpg';const bytes=Buffer.from(surface.data,'base64');
      await writeFile(join(work,name),bytes);
      report.frame={name,sha256:sha(bytes),eventTime:event.epoch,method:'nativeSurfaceBoundedByRequest',
        requestedAt:surface.requestedAt,completedAt:surface.completedAt,
        requestedDeltaMs:surface.requestedAt-event.epoch,completedDeltaMs:surface.completedAt-event.epoch,
        compositorBefore:before?.epoch,compositorBeforeDeltaMs:before?before.epoch-event.epoch:null};
    }
    phase='';

    await load();await page.locator('#normal').click();
    await page.waitForFunction(()=>window.__events.some(e=>e.kind==='cue-request'));
    await page.locator('#pause').click();
    assert.equal(await page.evaluate(()=>window.__probe.status().mode),'paused');
    assert.equal(await page.evaluate(()=>window.__events.filter(e=>e.kind==='playing').length),0);
    await page.locator('#play').click();
    await page.waitForFunction(()=>window.__events.some(e=>e.kind==='playing'),null,{timeout:10000});
    const resumed=await page.evaluate(()=>window.__events);
    assert.equal(resumed.filter(e=>e.kind==='cue-request').length,2);
    assert.equal(resumed.filter(e=>e.kind==='cue-ready').length,1);
    assert.equal(resumed.filter(e=>e.kind==='issue').length,0);
    report.cases.pauseResume={requests:2,ready:1,playing:resumed.find(e=>e.kind==='playing').epoch};
    await page.evaluate(()=>window.__probe.stop());

    await load();await page.locator('#normal').click();
    await page.waitForFunction(()=>window.__events.some(e=>e.kind==='cue-request'));
    await page.locator('#next').click();
    await page.waitForFunction(()=>window.__events.some(e=>e.kind==='playing'),null,{timeout:10000});
    const switched=await page.evaluate(()=>window.__events);
    assert.deepEqual(switched.filter(e=>e.kind==='cue-ready').map(e=>e.cue.sceneId),['scene-b']);
    assert.deepEqual(switched.filter(e=>e.kind==='playing').map(e=>e.scene),['scene-b']);
    assert.equal(switched.filter(e=>e.kind==='issue').length,0);
    report.cases.sceneSwitch={oldReadyDiscarded:true,playingScene:'scene-b'};
    await page.evaluate(()=>window.__probe.stop());

    await load();await page.locator('#missing').click();
    await page.waitForFunction(()=>window.__events.some(e=>e.kind==='issue'));
    assert.equal(await page.evaluate(()=>window.__probe.status().mode),'paused');
    assert.equal(await page.evaluate(()=>window.__events.filter(e=>e.kind==='playing').length),0);
    assert.ok(await page.locator('#status').isVisible());
    report.cases.missingTarget={paused:true,spoken:false,retryVisible:true};
    assert.deepEqual(errors,[]);
    if(process.env.MIRA_VISUAL_CUE_EVIDENCE==='1')await writeFile(join(work,proofPrefix+'-browser.json'),JSON.stringify(report,null,2)+'\n');
    console.log(JSON.stringify(report,null,2));
    await cdp.send('Page.stopScreencast');await context.close();
  }finally{
    await browser?.close();await new Promise(resolve=>{server.close(resolve);server.closeAllConnections();});
  }
});
