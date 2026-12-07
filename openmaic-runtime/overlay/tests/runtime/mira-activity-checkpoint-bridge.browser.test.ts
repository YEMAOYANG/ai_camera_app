import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright-core';
import { createRequire } from 'node:module';
import { createServer, type Server } from 'node:http';
import { readFileSync } from 'node:fs';
import { patchPinyinActivityCheckpointAdapters } from '@/lib/mira/activity-checkpoint-pinyin-adapters';
import { CHECKPOINT_VALUE_CODEC } from '@/lib/mira/activity-checkpoint-common-adapters';
import { ACTIVITY_CHECKPOINT_ARCHIVE_RUNTIME } from '@/lib/mira/activity-checkpoint-archive';

const fixtureServers=new Set<Server>();
const hostScaffold='<iframe id="game" sandbox="allow-scripts" style="width:700px;height:180px"></iframe><iframe id="sibling" sandbox="allow-scripts" srcdoc="<p>Untrusted sibling</p>"></iframe>';

const identity = {
  classroomId: 'classroom-a', sceneId: 'bridge', sceneIndex: 12,
  releaseSha256: 'a'.repeat(64), contentSha256: 'b'.repeat(64),
};
/** Tiny authored game: restore changes domain state directly, never input, audio or credit. */
function authoredGame(hooks = true, audioCommit = false) {
  return `<button id="forward">向前一步</button><output id="position">0</output>
<script>
window.game={step:0,history:[],clicks:0,audio:0,restoreCalls:0,beginCalls:0,captureCalls:0};
document.querySelector('#forward').onclick=function(event){game.step++;game.history.push(game.step);game.clicks++;game.audio++;document.querySelector('#position').textContent=String(game.step);document.body.dataset.trusted=String(event.isTrusted)};
window.addEventListener('message',event=>{if(event.source!==window.parent)return;if(event.data?.type==='SET_WIDGET_STATE'){game.step=event.data.state.step;game.history=[];document.querySelector('#position').textContent=String(game.step)}else if(event.data?.type==='HIGHLIGHT_ELEMENT')document.body.dataset.highlighted='true'});
${audioCommit ? `document.querySelector('#forward').onclick=function(){game.clicks++;game.audio++;dispatchEvent(new CustomEvent('mira-narration-state',{detail:{cueId:'forward',status:'playing'}}));setTimeout(()=>dispatchEvent(new CustomEvent('mira-narration-state',{detail:{cueId:'forward',status:'ready'}})),10)};
window.addEventListener('mira-narration-state',event=>{if(event.detail?.status==='ready')queueMicrotask(()=>queueMicrotask(()=>{game.step++;game.history.push(game.step);document.querySelector('#position').textContent=String(game.step)}))});` : ''}
${hooks ? `window.miraActivityCheckpoint={version:1,begin:function(){game.beginCalls++;game.audio++},capture:function(){game.captureCalls++;return {step:game.step,history:game.history.slice()}},restore:function(s){if(!s||!Number.isInteger(s.step)||!Array.isArray(s.history))return false;game.step=s.step;game.history=s.history.slice();game.restoreCalls++;document.querySelector('#position').textContent=String(game.step);return true}};` : ''}
</script>`;
}

type Host = Window & {
  events: { method: string; path: string; body?: { learningSessionId: string; state: { step: number; history: number[] } } }[];
  errors: string[]; saved: { step: number; history: number[] } | null; active: boolean;
  checkpointReady: boolean; phases: string[];
  assessments: unknown[]; assessmentConnects: number;
  connect: () => void; disconnect: () => void; releaseGet: () => void; releaseLoadImage: () => Promise<void>;
  requestSelectedIntro: (requested: boolean) => void;
  replaceDocument: () => void; reenter: () => void; forgedMessages?: unknown[];
};
type GameWindow = Window & { game: { step: number; clicks: number; audio: number; restoreCalls: number; beginCalls: number;captureCalls:number;loadInitializers?:number;loadTrusted?:boolean } };

async function harness(page: Page, options: { hooks?: boolean; holdGet?: boolean; saved?: unknown; gatewayWrapped?: boolean;audioCommit?:boolean;preview?:boolean;delayedLoad?:boolean;assessed?:boolean;authored?:string;readySelector?:string } = {}) {
  const require = createRequire(import.meta.url);
  const { build } = createRequire(require.resolve('tsx'))('esbuild');
  let authored = options.authored ?? authoredGame(options.hooks !== false,options.audioCommit);
  let releaseLoadImage: (()=>void)|undefined;
  let observedLoadImage=false;
  const loadImageGate=new Promise<void>(resolve=>{releaseLoadImage=resolve;});
  let fixtureOrigin:string|undefined;
  if(options.delayedLoad){
    const server=createServer((request,response)=>{
      response.setHeader('Cache-Control','no-store');
      if(request.url==='/checkpoint-test'){
        response.setHeader('Content-Type','text/html');response.end(hostScaffold);return;
      }
      if(request.url==='/checkpoint-load-image.png'){
        observedLoadImage=true;
        void loadImageGate.then(()=>{
          if(response.destroyed)return;
          response.setHeader('Content-Type','image/png');
          response.end(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6rWQAAAAASUVORK5CYII=','base64'));
        });
        return;
      }
      response.statusCode=404;response.end();
    });
    fixtureServers.add(server);
    await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
    const address=server.address();
    if(!address||typeof address==='string')throw Error('checkpoint_fixture_address');
    fixtureOrigin='http://127.0.0.1:'+address.port;
    // The browser's real image completion controls window.load. No load event
    // is fabricated, and the original game deliberately resets in that event.
    authored+=`<script>window.addEventListener('load',function(event){game.step=0;game.history=[];game.loadInitializers=(game.loadInitializers||0)+1;game.loadTrusted=event.isTrusted;document.querySelector('#position').textContent='0';});</script><img width="20" height="20" loading="eager" src="${fixtureOrigin}/checkpoint-load-image.png">`;
    await page.exposeFunction('releaseLoadImage',()=>{releaseLoadImage?.();});
  }
  if (options.gatewayWrapped) {
    const gateway = await import(new URL('../../../../gateway/src/server.mjs', import.meta.url).href) as {
      embedTextbookSceneMedia: (html: string, assets: { path: string; mimeType: string; base64: string }[]) => string;
    };
    // A valid tiny image with padding makes the actual Gateway choose its >2MiB
    // deduplicated Blob wrapper. No network, provider, or production data is used.
    const png = Buffer.concat([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6rWQAAAAASUVORK5CYII=', 'base64'), Buffer.alloc(32768)]);
    const document = '<!doctype html><html><head><meta name="mira-responsive-activity" content="low-reading-v1"></head><body>'
      + authored + '<img hidden src="/checkpoint-atlas.png">'.repeat(70) + '</body></html>';
    authored = gateway.embedTextbookSceneMedia(document, [{ path: '/checkpoint-atlas.png', mimeType: 'image/png', base64: png.toString('base64') }]);
    expect(authored).toContain('document.open();document.write(page);document.close();');
  }
  const bundle = await build({
    stdin: { resolveDir: process.cwd(), loader: 'ts', contents: `
import {connectActivityCheckpointFrame,ACTIVITY_CHECKPOINT_SHIM} from './lib/mira/activity-checkpoint-bridge';
import {patchHtmlForIframe} from './lib/utils/iframe';
${options.assessed?`import {connectStudentInteractionFrame,STUDENT_INTERACTION_OBSERVER} from './lib/mira/student-interaction-bridge';`:''}
const identity=${JSON.stringify(identity)};
window.events=[];window.errors=[];window.active=true;window.checkpointReady=false;window.phases=[];window.saved=${JSON.stringify('saved' in options ? options.saved : { step: 3, history: [1, 2, 3] })};
window.assessments=[];window.assessmentConnects=0;let disconnectAssessment=null;
const stopAssessment=()=>{disconnectAssessment?.();disconnectAssessment=null;};
const startAssessment=()=>{${options.assessed?`stopAssessment();window.assessmentConnects++;disconnectAssessment=connectStudentInteractionFrame({frame:document.querySelector('#game'),objectives:[{objectiveIndex:0,demonstration:{sceneId:'demo',quote:'先看示范'},operation:{sceneId:'bridge',controlSelector:'#forward',action:'click'},feedback:{sceneId:'bridge',selector:'#position',textIncludes:'4',reasonQuote:'向前一步'},independentJudgment:{sceneId:'quiz',questionId:'q4'}}],active:()=>window.active&&window.checkpointReady,onOperation:async operation=>{window.assessments.push(operation);}});`:''}};
let revision=4, mutationId=null, resolveGet;
const gate=${options.holdGet ? 'new Promise(resolve=>{resolveGet=resolve})' : 'Promise.resolve()'};
window.releaseGet=()=>resolveGet?.();
const descriptor=()=>({sceneId:identity.sceneId,sceneIndex:identity.sceneIndex,contentSha256:identity.contentSha256,revision,mutationId,state:window.saved});
const authority=()=>({ok:true,schemaVersion:'mira.textbook.activity-state.v1',classroomId:identity.classroomId,releaseSha256:identity.releaseSha256,learningSessionId:'session-a',activities:[descriptor()],activity:descriptor()});
const storageValues=new Map();
const storage={getItem:key=>storageValues.get(key)??null,setItem:(key,value)=>storageValues.set(key,value),removeItem:key=>storageValues.delete(key)};
const fetcher=async(path,init)=>{
 const method=init?.method??'GET', body=init?.body?JSON.parse(init.body):undefined;
 window.events.push({path,method,...(body?{body}:{})});
 if(method==='GET')await gate;
 else {if(body.learningSessionId!=='session-a'||body.expectedRevision!==revision)return new Response('{}',{status:409});window.saved=body.state;revision++;mutationId=body.mutationId;}
 return new Response(JSON.stringify(authority()),{headers:{'content-type':'application/json'}});
};
const html=${options.assessed?'STUDENT_INTERACTION_OBSERVER+':''}${options.gatewayWrapped ? `patchHtmlForIframe(${JSON.stringify(authored)})` : `ACTIVITY_CHECKPOINT_SHIM+${JSON.stringify(authored)}`};
window.connect=()=>{${options.preview?'return;':''}window.disconnect?.();const disconnectCheckpoint=connectActivityCheckpointFrame({frame:document.querySelector('#game'),identity,active:()=>window.active,bindSelectedIntro:control=>{window.requestSelectedIntro=control},onError:error=>window.errors.push(error.message),onRestoring:()=>{window.checkpointReady=false;stopAssessment();window.phases.push('restoring')},onReady:()=>{window.checkpointReady=true;window.phases.push('ready');startAssessment();},fetcher,storage});window.disconnect=()=>{disconnectCheckpoint();stopAssessment();};};
window.replaceDocument=()=>{document.querySelector('#game').srcdoc=html;};
window.reenter=()=>{window.disconnect?.();document.querySelector('#game').remove();const frame=document.createElement('iframe');frame.id='game';frame.sandbox='allow-scripts';frame.style='width:700px;height:180px';frame.srcdoc=html;document.body.prepend(frame);window.connect();};
document.querySelector('#game').srcdoc=html;window.connect();
` },
    bundle: true, write: false, format: 'iife', platform: 'browser', logLevel: 'silent',
  });
  await page.context().route('**/*', async route => {
    if(fixtureOrigin&&route.request().url().startsWith(fixtureOrigin+'/'))return route.continue();
    if(route.request().url()==='http://localhost/checkpoint-test')return route.fulfill({contentType:'text/html',body:hostScaffold});
    return route.abort();
  });
  await page.goto((fixtureOrigin||'http://localhost')+'/checkpoint-test');
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const frame = page.frameLocator('#game');
  if(options.readySelector)await frame.locator(options.readySelector).waitFor();
  else await frame.getByRole('button', { name: '向前一步' }).waitFor();
  if(options.delayedLoad)await expect.poll(()=>observedLoadImage,{timeout:3000}).toBe(true);
  return frame;
}

async function gameMetrics(page: Page) {
  const element = await page.$('#game');
  const frame = await element!.contentFrame();
  return frame!.evaluate(() => (window as unknown as GameWindow).game);
}
async function setNarrationVisibility(page: Page, visible: boolean) {
  await page.evaluate(value => {
    const frame = document.querySelector('#game') as HTMLIFrameElement;
    frame.contentWindow!.postMessage({ type: 'MIRA_NARRATION_VISIBILITY', visible: value }, '*');
  }, visible);
}

describe.skipIf(process.env.FORMAL_INSPECTION_BROWSER !== '1')('sandboxed activity checkpoint bridge', () => {
  let browser: Browser;
  beforeAll(async () => {
    browser = await chromium.launch({
      executablePath: process.env.MIRA_FORMAL_QA_BROWSER_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      headless: true,
    });
  });
  afterAll(async () => {
    await browser?.close();
    await Promise.all([...fixtureServers].map(server=>new Promise<void>(resolve=>{
      server.closeAllConnections();server.close(()=>resolve());
    })));
    fixtureServers.clear();
  });

  const lateOpening = authoredGame(false) + `<script>
window.miraActivityCheckpoint={version:1,capture:function(){return {step:game.step,history:game.history.slice()}},
restore:function(s){if(!s||!Number.isInteger(s.step)||!Array.isArray(s.history))return false;game.step=s.step;game.history=s.history.slice();game.restoreCalls++;document.querySelector('#position').textContent=String(game.step);return true}};
window.installOpening=function(){window.miraActivityCheckpoint={...window.miraActivityCheckpoint,beginRequiresSelectedSceneIntent:true,
begin:function(){game.beginCalls++;game.audio++;return true}};window.dispatchEvent(new CustomEvent('mira-course-operation-ready'));};
</script>`;
  async function installOpening(page: Page) {
    const frame = await (await page.$('#game'))!.contentFrame();
    await frame!.evaluate(() => (window as unknown as {installOpening:()=>void}).installOpening());
  }

  it('starts an explicitly selected fresh page only after its operation adapter is ready', async () => {
    const page = await browser.newPage();
    try {
      await harness(page,{saved:null,authored:lateOpening});
      await page.waitForFunction(()=>(window as unknown as Host).checkpointReady);
      await page.evaluate(()=>(window as unknown as Host).requestSelectedIntro(true));
      await setNarrationVisibility(page,true);
      expect((await gameMetrics(page)).beginCalls).toBe(0);
      await installOpening(page);
      await expect.poll(async () => (await gameMetrics(page)).beginCalls).toBe(1);
      await page.evaluate(()=>(window as unknown as Host).requestSelectedIntro(true));
      await setNarrationVisibility(page,true);
      await page.waitForTimeout(100);
      expect(await gameMetrics(page)).toMatchObject({beginCalls:1,audio:1,clicks:0,restoreCalls:0});
    } finally { await page.close(); }
  }, 15_000);

  it('waits for the lecture visibility fence before starting the selected page', async () => {
    const page=await browser.newPage();
    try {
      await harness(page,{saved:null,authored:lateOpening});
      await page.waitForFunction(()=>(window as unknown as Host).checkpointReady);
      await page.evaluate(()=>(window as unknown as Host).requestSelectedIntro(true));
      await installOpening(page);
      await page.waitForTimeout(100);
      expect((await gameMetrics(page)).beginCalls).toBe(0);
      await setNarrationVisibility(page,true);
      await expect.poll(async () => (await gameMetrics(page)).beginCalls).toBe(1);
    } finally { await page.close(); }
  },15_000);

  it('cancels the selected intro when the child leaves the page', async () => {
    const page=await browser.newPage();
    try {
      await harness(page,{saved:null,authored:lateOpening});
      await page.waitForFunction(()=>(window as unknown as Host).checkpointReady);
      await page.evaluate(()=>(window as unknown as Host).requestSelectedIntro(true));
      await page.evaluate(()=>{
        (window as unknown as Host).active=false;
        (document.querySelector('#game') as HTMLIFrameElement).contentWindow!.postMessage({type:'mira:checkpoint-visibility',active:false},'*');
        (window as unknown as Host).requestSelectedIntro(false);
      });
      await installOpening(page);
      await setNarrationVisibility(page,true);
      await page.waitForTimeout(100);
      expect((await gameMetrics(page)).beginCalls).toBe(0);
    } finally { await page.close(); }
  },15_000);

  it.each(['unselected','restored','cancelled','child-input'] as const)(
    'does not auto-start a page that is %s', async mode => {
      const page=await browser.newPage();
      try {
        const frame=await harness(page,{saved:mode==='restored'?{step:3,history:[1,2,3]}:null,authored:lateOpening});
        await page.waitForFunction(()=>(window as unknown as Host).checkpointReady);
        if(mode!=='unselected') await page.evaluate(()=>(window as unknown as Host).requestSelectedIntro(true));
        await setNarrationVisibility(page,true);
        if(mode==='cancelled') await page.evaluate(()=>(window as unknown as Host).requestSelectedIntro(false));
        if(mode==='child-input') await frame.getByRole('button',{name:'向前一步'}).click();
        await installOpening(page);
        await page.waitForTimeout(150);
        expect((await gameMetrics(page)).beginCalls).toBe(0);
      } finally { await page.close(); }
    },15_000,
  );

  it('protects a restored world from late teacher state until genuine child input, while fresh lessons keep their original demo', async () => {
    const page=await browser.newPage();
    const message=(type:string,state?:unknown)=>page.locator('#game').evaluate((node,value)=>{
      (node as HTMLIFrameElement).contentWindow!.postMessage(value,'*');
    },{type,...(state?{state}:{})});
    try{
      let frame=await harness(page,{saved:null});
      await page.waitForFunction(()=>(window as unknown as Host).checkpointReady);
      await message('SET_WIDGET_STATE',{step:2});
      await expect.poll(()=>frame.locator('#position').textContent()).toBe('2');
      await frame.locator('#forward').click();
      await expect.poll(()=>page.evaluate(()=>(window as unknown as Host).saved?.step)).toBe(3);
      await page.evaluate(()=>(window as unknown as Host).replaceDocument());
      frame=page.frameLocator('#game');
      await expect.poll(()=>frame.locator('#position').textContent()).toBe('3');
      await message('SET_WIDGET_STATE',{step:0});
      await message('HIGHLIGHT_ELEMENT');
      await expect.poll(()=>frame.locator('body').getAttribute('data-highlighted')).toBe('true');
      await page.waitForTimeout(350);
      expect(await frame.locator('#position').textContent()).toBe('3');
      expect(await gameMetrics(page)).toMatchObject({step:3,clicks:0,audio:0});
      expect(await page.evaluate(()=>(window as unknown as Host).saved)).toEqual({step:3,history:[3]});
      // Scripted input cannot release the fence. An actual pointer action does.
      await frame.locator('#forward').evaluate(node=>node.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true})));
      await message('SET_WIDGET_STATE',{step:0});
      await page.waitForTimeout(50);
      expect(await frame.locator('#position').textContent()).toBe('3');
      await frame.locator('#forward').click();
      await message('SET_WIDGET_STATE',{step:8});
      await expect.poll(()=>frame.locator('#position').textContent()).toBe('8');
      await expect.poll(()=>page.evaluate(()=>(window as unknown as Host).saved?.step)).toBe(8);
      await page.evaluate(()=>(window as unknown as Host).replaceDocument());
      await expect.poll(()=>frame.locator('#position').textContent()).toBe('8');
      await frame.locator('#forward').focus();await frame.locator('#forward').press('ArrowRight');
      await message('SET_WIDGET_STATE',{step:9});
      await expect.poll(()=>frame.locator('#position').textContent()).toBe('9');
      expect(await page.evaluate(()=>(window as unknown as Host).errors)).toEqual([]);
    }finally{await page.close();}
  },20_000);

  it('preserves the original teacher state protocol in author previews without a progress authority',async()=>{
    const page=await browser.newPage();
    try{
      const frame=await harness(page,{preview:true});
      await page.locator('#game').evaluate(node=>{
        const child=(node as HTMLIFrameElement).contentWindow!;
        child.postMessage({type:'mira:checkpoint-local-preview'},'*');
        child.postMessage({type:'SET_WIDGET_STATE',state:{step:6}},'*');
      });
      await expect.poll(()=>frame.locator('#position').textContent()).toBe('6');
      expect(await page.evaluate(()=>(window as unknown as Host).events)).toEqual([]);
    }finally{await page.close();}
  },10_000);

  it.skipIf(!process.env.MIRA_ACTIVITY_CHECKPOINT_INVENTORY)('restores the real winter picture with its selected object, undo and saved version despite a delayed teacher demonstration',async()=>{
    const inventory=JSON.parse(readFileSync(process.env.MIRA_ACTIVITY_CHECKPOINT_INVENTORY!,'utf8')) as {
      courses:{activities:{htmlSha256:string;htmlPath:string}[]}[];
    };
    const activity=inventory.courses.flatMap(course=>course.activities)
      .find(item=>item.htmlSha256==='3c1259ed0afbc44604549d45318a2651ed2887501f15d650586fce3a9881a1d0');
    expect(activity).toBeTruthy();
    const media=`<script id="mira-pre-recorded-audio">window.checkpointNarrations=[];window.miraCancelNarration=()=>{};window.miraNarrate=cueId=>{checkpointNarrations.push(cueId);queueMicrotask(()=>{dispatchEvent(new CustomEvent('mira-narration-state',{detail:{cueId,status:'playing'}}));queueMicrotask(()=>dispatchEvent(new CustomEvent('mira-narration-state',{detail:{cueId,status:'ready'}})));});return true;};</script>`;
    const authored=patchPinyinActivityCheckpointAdapters(readFileSync(activity!.htmlPath,'utf8'))
      .replace(/<script\b[^>]*\bid=["']mira-pre-recorded-audio["'][^>]*>[\s\S]*?<\/script\s*>/i,media);
    const decode=new Function('value',CHECKPOINT_VALUE_CODEC+ACTIVITY_CHECKPOINT_ARCHIVE_RUNTIME+';const decoded=checkpointDecode(value);return Object.hasOwn(decoded,"checkpointArchive")?checkpointArchiveDecode(decoded.checkpointArchive):decoded;') as (value:unknown)=>{state:{objects:{x:number}[];selected:string;history:unknown[];versions:unknown[];origin:string}};
    const page=await browser.newPage({viewport:{width:1200,height:1000}});
    const snapshot=async()=>{
      const frame=await(await page.locator('#game').elementHandle())!.contentFrame();
      return frame!.evaluate(()=>((window as unknown as {miraActivityCheckpoint:{capture():{domain:unknown}}}).miraActivityCheckpoint.capture()));
    };
    const teacher=()=>page.locator('#game').evaluate(node=>(node as HTMLIFrameElement).contentWindow!.postMessage({type:'SET_WIDGET_STATE',state:{objects:[],hasSnowOverlay:true}},'*'));
    try{
      let frame=await harness(page,{saved:null,authored,readySelector:'#add-plum'});
      await page.locator('#game').evaluate(node=>{(node as HTMLIFrameElement).style.cssText='width:1100px;height:820px;border:0';});
      await page.waitForFunction(()=>(window as unknown as Host).checkpointReady);
      await frame.locator('#add-plum').click();await frame.locator('#move-right').click();await frame.locator('#btn-save-version').click();
      await expect.poll(async()=>decode((await snapshot()).domain).state.versions.length).toBe(1);
      const saved=await snapshot(),world=decode(saved.domain);
      expect(world.state.objects).toHaveLength(1);expect(world.state.objects[0].x).toBe(.085);
      expect(world.state.selected).toBe('object:1');expect(world.state.history).toHaveLength(2);
      await expect.poll(()=>page.evaluate(()=>(window as unknown as Host).saved)).toEqual(saved);
      for(const reentry of [false,true]){
        await page.evaluate(value=>{const host=window as unknown as Host;if(value)host.reenter();else host.replaceDocument();},reentry);
        frame=page.frameLocator('#game');
        await page.locator('#game').evaluate(node=>{(node as HTMLIFrameElement).style.cssText='width:1100px;height:820px;border:0';});
        await expect.poll(async()=>decode((await snapshot()).domain)).toEqual(world);
        await teacher();
        await page.waitForTimeout(350);
        expect(decode((await snapshot()).domain)).toEqual(world);
        expect(await frame.locator('#scene-canvas [data-object-id="1"]').count()).toBe(1);
        expect(await frame.locator('#version-v1 [data-object-id="1"]').count()).toBe(1);
        expect(await frame.locator('#move-right').isEnabled()).toBe(true);
        expect(await frame.locator('#btn-undo').isEnabled()).toBe(true);
        expect(await page.evaluate(()=>(window as unknown as Host).saved)).toEqual(saved);
      }
      await frame.locator('#move-right').click();
      expect(decode((await snapshot()).domain).state.objects[0].x).toBe(world.state.objects[0].x+.035);
      await teacher();
      await expect.poll(async()=>decode((await snapshot()).domain).state.origin).toBe('teacher-demonstration');
      expect(decode((await snapshot()).domain).state.objects).toHaveLength(0);
      expect(decode((await snapshot()).domain).state.versions).toHaveLength(1);
      expect(await page.evaluate(()=>(window as unknown as Host).errors)).toEqual([]);
    }finally{await page.close();}
  },30_000);

  it('restores fresh documents quietly, then saves trusted actions and restores classroom reentry', async () => {
    const page = await browser.newPage();
    try {
      const frame = await harness(page);
      await expect.poll(() => frame.locator('#position').textContent()).toBe('3');
      // Find by iframe element so an unrelated sibling can never masquerade as the game.
      const metrics = async () => {
        const element = await page.$('#game'); const game = await element!.contentFrame();
        return game!.evaluate(() => (window as unknown as GameWindow).game);
      };
      expect(await metrics()).toMatchObject({ step: 3, clicks: 0, audio: 0, restoreCalls: 1 });
      expect(await page.evaluate(() => (window as unknown as Host).events.map(event => event.method))).toEqual(['GET']);
      await frame.getByRole('button', { name: '向前一步' }).click();
      await page.waitForFunction(() => (window as unknown as Host).events.some(event => event.method === 'POST'));
      expect(await metrics()).toMatchObject({ step: 4, clicks: 1, audio: 1 });
      expect(await frame.locator('body').getAttribute('data-trusted')).toBe('true');
      await page.evaluate(() => (window as unknown as Host).replaceDocument());
      await expect.poll(() => frame.locator('#position').textContent()).toBe('4');
      expect(await metrics()).toMatchObject({ step: 4, clicks: 0, audio: 0, restoreCalls: 1 });
      await page.evaluate(() => (window as unknown as Host).reenter());
      await expect.poll(() => frame.locator('#position').textContent()).toBe('4');
      expect(await metrics()).toMatchObject({ step: 4, clicks: 0, audio: 0, restoreCalls: 1 });
      const requests = await page.evaluate(() => (window as unknown as Host).events);
      expect(requests.filter(event => event.method === 'POST')).toHaveLength(1);
      expect(requests.find(event => event.method === 'POST')?.body?.learningSessionId).toBe('session-a');
      expect(requests.every(event => event.path === '/mira/activity-state')).toBe(true);
      await expect.poll(() => page.evaluate(() => (window as unknown as Host).phases)).toEqual([
        'restoring', 'ready', 'restoring', 'ready', 'restoring', 'ready',
      ]);
      expect(await page.evaluate(() => (window as unknown as Host).errors)).toEqual([]);
      expect(await page.locator('#game').getAttribute('sandbox')).toBe('allow-scripts');
    } finally { await page.close(); }
  }, 15_000);

  it('does not save or accept initial clicks until authority hydration has completed', async () => {
    const page = await browser.newPage();
    try {
      const frame = await harness(page, { holdGet: true });
      await page.waitForFunction(() => (window as unknown as Host).events.length === 1);
      expect(await page.evaluate(() => [(window as unknown as Host).checkpointReady, (window as unknown as Host).phases])).toEqual([false, ['restoring']]);
      await frame.getByRole('button', { name: '向前一步' }).click();
      await page.waitForTimeout(300);
      expect(await frame.locator('#position').textContent()).toBe('0');
      expect(await page.evaluate(() => (window as unknown as Host).events.map(event => event.method))).toEqual(['GET']);
      await page.evaluate(() => (window as unknown as Host).releaseGet());
      await expect.poll(() => frame.locator('#position').textContent()).toBe('3');
      await expect.poll(() => page.evaluate(() => (window as unknown as Host).checkpointReady)).toBe(true);
      await frame.getByRole('button', { name: '向前一步' }).click();
      await expect.poll(() => page.evaluate(() => (window as unknown as Host).saved?.step)).toBe(4);
      expect(await page.evaluate(() => (window as unknown as Host).events.filter(event => event.method === 'POST'))).toHaveLength(1);
    } finally { await page.close(); }
  }, 15_000);

  it('keeps the real participation observer disconnected during hydration so restored feedback cannot credit a blocked click',async()=>{
    const page=await browser.newPage();
    try{
      const frame=await harness(page,{holdGet:true,assessed:true});
      await page.waitForFunction(()=>(window as unknown as Host).events.length===1);
      expect(await page.evaluate(()=>(window as unknown as Host).assessmentConnects)).toBe(0);
      await frame.getByRole('button',{name:'向前一步'}).click();
      expect(await gameMetrics(page)).toMatchObject({step:0,clicks:0,audio:0});
      await page.evaluate(()=>(window as unknown as Host).releaseGet());
      await expect.poll(()=>frame.locator('#position').textContent()).toBe('3');
      await expect.poll(()=>page.evaluate(()=>(window as unknown as Host).assessmentConnects)).toBe(1);
      // The observer's genuine trusted-gesture inspection lasts up to 2s.
      // Restoring different feedback must not satisfy the blocked old click.
      await page.waitForTimeout(2100);
      expect(await page.evaluate(()=>(window as unknown as Host).assessments)).toEqual([]);
      expect(await page.evaluate(()=>(window as unknown as Host).events.map(event=>event.method))).toEqual(['GET']);
      await frame.getByRole('button',{name:'向前一步'}).click();
      await expect.poll(()=>page.evaluate(()=>(window as unknown as Host).assessments)).toMatchObject([
        {objectiveIndex:0,controlSelector:'#forward',action:'click',feedbackText:'4'},
      ]);
      expect(await gameMetrics(page)).toMatchObject({step:4,clicks:1,audio:1});
      await expect.poll(()=>page.evaluate(()=>(window as unknown as Host).saved?.step)).toBe(4);
      await page.evaluate(()=>(window as unknown as Host).reenter());
      await expect.poll(()=>frame.locator('#position').textContent()).toBe('4');
      await page.waitForTimeout(300);
      expect(await page.evaluate(()=>(window as unknown as Host).assessments)).toHaveLength(1);
      expect(await gameMetrics(page)).toMatchObject({step:4,clicks:0,audio:0,restoreCalls:1});
    }finally{await page.close();}
  },15_000);

  it('waits for real load initializers before restoring and preserves the restored world across reentry',async()=>{
    const page=await browser.newPage();
    try{
      const frame=await harness(page,{delayedLoad:true});
      await expect.poll(()=>frame.locator('body').evaluate(node=>node.ownerDocument.readyState)).toBe('interactive');
      // A contract exists while the real image is still loading. Neither the
      // initial connection nor its 500ms retry may hydrate the old game yet.
      await page.waitForTimeout(600);
      expect(await page.evaluate(()=>(window as unknown as Host).events)).toEqual([]);
      expect(await page.evaluate(()=>(window as unknown as Host).checkpointReady)).toBe(false);
      expect(await gameMetrics(page)).toMatchObject({step:0,restoreCalls:0,audio:0,clicks:0});
      await page.evaluate(()=>(window as unknown as Host).releaseLoadImage());
      await expect.poll(()=>frame.locator('#position').textContent()).toBe('3');
      expect(await gameMetrics(page)).toMatchObject({step:3,loadInitializers:1,loadTrusted:true,restoreCalls:1,beginCalls:0,audio:0,clicks:0});
      expect(await page.evaluate(()=>(window as unknown as Host).events.map(event=>event.method))).toEqual(['GET']);
      await setNarrationVisibility(page,true);
      expect(await gameMetrics(page)).toMatchObject({beginCalls:0,audio:0});
      await frame.getByRole('button',{name:'向前一步'}).click();
      await expect.poll(()=>page.evaluate(()=>(window as unknown as Host).saved?.step)).toBe(4);
      expect(await frame.locator('body').getAttribute('data-trusted')).toBe('true');
      for(const operation of ['replaceDocument','reenter'] as const){
        await page.evaluate(name=>(window as unknown as Host)[name](),operation);
        await expect.poll(()=>frame.locator('#position').textContent()).toBe('4');
        expect(await gameMetrics(page)).toMatchObject({step:4,loadInitializers:1,loadTrusted:true,restoreCalls:1,beginCalls:0,audio:0,clicks:0});
      }
      expect(await page.evaluate(()=>(window as unknown as Host).events.filter(event=>event.method==='POST'))).toHaveLength(1);
      expect(await page.evaluate(()=>(window as unknown as Host).errors)).toEqual([]);
    }finally{await page.close();}
  },20_000);

  it('waits for real load before declaring an original page unsupported and leaves its controls playable',async()=>{
    const page=await browser.newPage();
    try{
      const frame=await harness(page,{delayedLoad:true,hooks:false});
      await expect.poll(()=>frame.locator('body').evaluate(node=>node.ownerDocument.readyState)).toBe('interactive');
      await page.waitForTimeout(600);
      expect(await page.evaluate(()=>(window as unknown as Host).checkpointReady)).toBe(false);
      expect(await page.evaluate(()=>(window as unknown as Host).events)).toEqual([]);
      await page.evaluate(()=>(window as unknown as Host).releaseLoadImage());
      await expect.poll(()=>page.evaluate(()=>(window as unknown as Host).checkpointReady)).toBe(true);
      expect(await gameMetrics(page)).toMatchObject({loadInitializers:1,loadTrusted:true,restoreCalls:0});
      await frame.getByRole('button',{name:'向前一步'}).click();
      expect(await frame.locator('#position').textContent()).toBe('1');
      expect(await page.evaluate(()=>(window as unknown as Host).events)).toEqual([]);
      expect(await page.evaluate(()=>(window as unknown as Host).errors)).toEqual([]);
    }finally{await page.close();}
  },15_000);

  it('saves an audio-ended domain commit before the periodic poll, then reenters quietly',async()=>{
    const page=await browser.newPage();
    try{
      await page.clock.install();
      const frame=await harness(page,{audioCommit:true});
      await expect.poll(()=>frame.locator('#position').textContent()).toBe('3');
      await page.clock.pauseAt(new Date(Date.now()+1000));
      await frame.getByRole('button',{name:'向前一步'}).click();
      expect(await frame.locator('#position').textContent()).toBe('3');
      await page.clock.runFor(10);
      // The 250ms interval remains frozen. The real lifecycle notification and
      // the author's two asynchronous domain commits must be enough to save.
      await expect.poll(()=>page.evaluate(()=>(window as unknown as Host).saved?.step)).toBe(4);
      await page.clock.resume();
      await page.evaluate(()=>(window as unknown as Host).reenter());
      await expect.poll(()=>frame.locator('#position').textContent()).toBe('4');
      expect(await gameMetrics(page)).toMatchObject({step:4,clicks:0,audio:0,restoreCalls:1});
    }finally{await page.close();}
  },20_000);

  it('starts an author preview once without requesting student authority or saving progress',async()=>{
    const page=await browser.newPage();
    try{
      await harness(page,{preview:true,saved:null});
      await page.evaluate(()=>{
        const frame=document.querySelector('#game') as HTMLIFrameElement;
        frame.contentWindow!.postMessage({type:'mira:checkpoint-local-preview'},'*');
      });
      await setNarrationVisibility(page,true);
      await expect.poll(async()=>(await gameMetrics(page)).beginCalls).toBe(1);
      await page.evaluate(()=>{
        const frame=document.querySelector('#game') as HTMLIFrameElement;
        frame.contentWindow!.postMessage({type:'mira:checkpoint-local-preview'},'*');
      });
      await setNarrationVisibility(page,true);
      expect(await gameMetrics(page)).toMatchObject({step:0,beginCalls:1,audio:1,restoreCalls:0});
      expect(await page.evaluate(()=>(window as unknown as Host).events)).toEqual([]);
    }finally{await page.close();}
  },15_000);

  it('suspends background capture without confusing lecture-audio visibility with game ownership',async()=>{
    const page=await browser.newPage();
    try{
      await page.clock.install();const frame=await harness(page);
      await expect.poll(()=>frame.locator('#position').textContent()).toBe('3');
      await page.clock.pauseAt(new Date(Date.now()+1000));
      const active=async(value:boolean)=>{await page.evaluate(v=>{
        (document.querySelector('#game') as HTMLIFrameElement).contentWindow!.postMessage({type:'mira:checkpoint-visibility',active:v},'*');
      },value);};
      await active(false);await page.waitForFunction(()=>true);
      const before=(await gameMetrics(page)).captureCalls;
      await page.clock.runFor(2000);expect((await gameMetrics(page)).captureCalls).toBe(before);
      await active(true);await setNarrationVisibility(page,false);
      await frame.getByRole('button',{name:'向前一步'}).click();
      await expect.poll(()=>page.evaluate(()=>(window as unknown as Host).saved?.step)).toBe(4);
    }finally{await page.close();}
  },15_000);

  it.each([false, true])('starts a fresh game once after hydration and visibility (real Gateway wrapper: %s)', async gatewayWrapped => {
    const page = await browser.newPage();
    try {
      const frame = await harness(page, { gatewayWrapped, saved: null, holdGet: true });
      await page.waitForFunction(() => (window as unknown as Host).events.length === 1);
      await setNarrationVisibility(page, true);
      await page.waitForTimeout(40);
      expect(await gameMetrics(page)).toMatchObject({ step: 0, beginCalls: 0, audio: 0, restoreCalls: 0 });
      expect(await page.evaluate(() => (window as unknown as Host).checkpointReady)).toBe(false);
      await page.evaluate(() => (window as unknown as Host).releaseGet());
      await page.waitForFunction(() => (window as unknown as Host).checkpointReady);
      expect(await gameMetrics(page)).toMatchObject({ beginCalls: 0, audio: 0, restoreCalls: 0 });
      await setNarrationVisibility(page, true);
      await expect.poll(async () => (await gameMetrics(page)).beginCalls).toBe(1);
      expect(await gameMetrics(page)).toMatchObject({ clicks: 0, audio: 1, restoreCalls: 0 });
      for (const visible of [true, false, true, true]) await setNarrationVisibility(page, visible);
      await page.waitForTimeout(300);
      expect(await gameMetrics(page)).toMatchObject({ beginCalls: 1, audio: 1 });
      expect(await page.evaluate(() => (window as unknown as Host).events.map(event => event.method))).toEqual(['GET']);
      if (gatewayWrapped) {
        expect(await page.locator('#game').getAttribute('srcdoc')).toContain('<meta name="mira-activity-checkpoint" content="v1">');
        // The source wrapper and surviving inner document both carry the marker;
        // document.write during parsing may retain both. Only one live shim runs.
        expect(await frame.locator('meta[name="mira-activity-checkpoint"][content="v1"]').count()).toBeGreaterThanOrEqual(1);
        expect(await frame.locator('script[data-mira-activity-checkpoint]').count()).toBe(1);
      }
      expect(await page.evaluate(() => (window as unknown as Host).errors)).toEqual([]);
    } finally { await page.close(); }
  }, 15_000);

  it.each([false, true])('keeps restored games quiet across visibility and fresh documents (real Gateway wrapper: %s)', async gatewayWrapped => {
    const page = await browser.newPage();
    try {
      const frame = await harness(page, { gatewayWrapped });
      await page.waitForFunction(() => (window as unknown as Host).checkpointReady);
      for (const visible of [true, false, true]) await setNarrationVisibility(page, visible);
      await page.waitForTimeout(280);
      expect(await gameMetrics(page)).toMatchObject({ step: 3, beginCalls: 0, audio: 0, restoreCalls: 1 });
      expect(await page.evaluate(() => (window as unknown as Host).events.map(event => event.method))).toEqual(['GET']);
      await frame.getByRole('button', { name: '向前一步' }).click();
      await expect.poll(() => page.evaluate(() => (window as unknown as Host).saved?.step)).toBe(4);
      await page.evaluate(() => (window as unknown as Host).replaceDocument());
      await expect.poll(() => frame.locator('#position').textContent()).toBe('4');
      await page.waitForFunction(() => (window as unknown as Host).checkpointReady);
      await setNarrationVisibility(page, true);
      await page.waitForTimeout(280);
      expect(await gameMetrics(page)).toMatchObject({ step: 4, beginCalls: 0, audio: 0, clicks: 0, restoreCalls: 1 });
      expect(await page.evaluate(() => (window as unknown as Host).events.filter(event => event.method === 'POST'))).toHaveLength(1);
      expect(await page.evaluate(() => (window as unknown as Host).errors)).toEqual([]);
    } finally { await page.close(); }
  }, 15_000);

  it('keeps older pages without checkpoint hooks playable and sends no state requests', async () => {
    const page = await browser.newPage();
    try {
      const frame = await harness(page, { hooks: false });
      await frame.getByRole('button', { name: '向前一步' }).click();
      expect(await frame.locator('#position').textContent()).toBe('1');
      await page.waitForTimeout(650);
      expect(await page.evaluate(() => (window as unknown as Host).events)).toEqual([]);
      expect(await page.evaluate(() => (window as unknown as Host).errors)).toEqual([]);
      expect(await page.evaluate(() => [(window as unknown as Host).checkpointReady, (window as unknown as Host).phases])).toEqual([true, ['ready']]);
    } finally { await page.close(); }
  }, 15_000);

  it('resends a rejected hidden snapshot after becoming active without requiring another action', async () => {
    const page = await browser.newPage();
    try {
      const frame = await harness(page);
      await expect.poll(() => frame.locator('#position').textContent()).toBe('3');
      await page.evaluate(() => { (window as unknown as Host).active = false; });
      await frame.getByRole('button', { name: '向前一步' }).click();
      expect(await frame.locator('#position').textContent()).toBe('4');
      await page.waitForTimeout(350);
      expect(await page.evaluate(() => (window as unknown as Host).events.filter(event => event.method === 'POST'))).toEqual([]);
      expect(await page.evaluate(() => (window as unknown as Host).saved?.step)).toBe(3);
      // No new authored event: the 250ms capture loop must retry after the negative ACK.
      await page.evaluate(() => { (window as unknown as Host).active = true; });
      await expect.poll(() => page.evaluate(() => (window as unknown as Host).saved?.step)).toBe(4);
      await page.waitForTimeout(550);
      const posts = await page.evaluate(() => (window as unknown as Host).events.filter(event => event.method === 'POST'));
      expect(posts).toHaveLength(1);
      expect(posts[0].body).toMatchObject({ learningSessionId: 'session-a', state: { step: 4, history: [1, 2, 3, 4] } });
      await page.evaluate(() => (window as unknown as Host).replaceDocument());
      await expect.poll(() => frame.locator('#position').textContent()).toBe('4');
      expect(await page.evaluate(() => (window as unknown as Host).errors)).toEqual([]);
    } finally { await page.close(); }
  }, 15_000);

  it('ignores forged window messages, sibling ports and inactive or disconnected frames', async () => {
    const page = await browser.newPage();
    try {
      const frame = await harness(page);
      await expect.poll(() => frame.locator('#position').textContent()).toBe('3');
      await page.evaluate(() => window.postMessage({ type: 'mira:checkpoint-state', state: { step: 99 } }, '*'));
      const sibling = await (await page.$('#sibling'))!.contentFrame();
      await sibling!.evaluate(() => {
        const channel = new MessageChannel(); (window as unknown as Host).forgedMessages = [];
        channel.port1.onmessage = event => (window as unknown as Host).forgedMessages!.push(event.data);
        window.parent.frames[0].postMessage({ type: 'mira:activity-checkpoint-connect' }, '*', [channel.port2]);
        channel.port1.postMessage({ type: 'mira:checkpoint-restore', state: { step: 99, history: [] } });
      });
      await page.waitForTimeout(300);
      expect(await sibling!.evaluate(() => (window as unknown as Host).forgedMessages)).toEqual([]);
      expect(await frame.locator('#position').textContent()).toBe('3');
      expect(await page.evaluate(() => (window as unknown as Host).events.filter(event => event.method === 'POST'))).toEqual([]);
      await page.evaluate(() => { (window as unknown as Host).active = false; });
      await frame.getByRole('button', { name: '向前一步' }).click();
      await page.waitForTimeout(300);
      expect(await page.evaluate(() => (window as unknown as Host).events.filter(event => event.method === 'POST'))).toEqual([]);
      await page.evaluate(() => (window as unknown as Host).disconnect());
      await frame.getByRole('button', { name: '向前一步' }).click();
      await page.waitForTimeout(300);
      expect(await page.evaluate(() => (window as unknown as Host).events.filter(event => event.method === 'POST'))).toEqual([]);
    } finally { await page.close(); }
  }, 15_000);
});
