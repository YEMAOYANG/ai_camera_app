// @vitest-environment node
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { chromium, type Locator, type Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { injectStudentActivityControls, planStudentActivityControls, STUDENT_ACTIVITY_CONTROLS_MESSAGE } from '@/lib/interactive/student-activity-controls';
import { patchHtmlForIframe } from '@/lib/utils/iframe';

const marker='[data-mira-student-activity-card-action]';
const profiles=[{template:'shutterScout',inputs:['left','right','up','down','action']},
  {template:'magnetMarbles',inputs:['left','right','action']}];
function authored(inputs: string[]) {
  return `<!doctype html><html><head><style>
    body {overflow:hidden}
    #cv {position:absolute;left:50%;top:50%;width:1280px;height:720px;margin:-360px 0 0 -640px;transform:scale(var(--k));overflow:hidden}
    #ready,#finish {position:absolute;inset:0;display:flex;align-items:center;justify-content:center}
    .gone {visibility:hidden;opacity:0;pointer-events:none}
    .card {background:white;padding:34px 70px 40px;text-align:center;border:4px solid #a80;border-radius:40px}
    .btn {display:inline-flex;align-items:center;justify-content:center;border:0;padding:0 54px;font-family:inherit;font-size:38px}
    #ready .btn.xl,#finish .btn.xl {height:84px;min-height:96px}
    .shutter-observation {display:flex;gap:16px}.shutter-observation img {width:100px;height:100px}
    .arc-key {height:94px;min-width:94px}
  </style></head><body><div id="cv" class="classic-arcade">
    <div id="ready"><div class="card"><p>先看整体</p><button class="btn xl" id="start-btn">开始 ▶</button></div></div>
    <div id="finish" class="gone"><div class="card"><p>本局观察结果</p><section class="shutter-observation"><img alt="top" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='100' height='100'/%3E"><img alt="side" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='100' height='100'/%3E"></section><button class="btn xl green" id="btn-again">再玩一次 ↺</button></div></div>
    <div class="arc-controls"><button type="button" class="arc-key arc-music" data-game-native-space></button><button type="button" class="arc-key arc-voice" data-game-native-space></button><div class="arc-pad">${inputs.map(name=>'<button type="button" class="arc-key" data-arc-input="'+name+'"></button>').join('')}</div></div>
  </div><script>
    const ready=document.querySelector('#ready'),finish=document.querySelector('#finish');
    document.body.dataset.startCount='0';document.body.dataset.replayCount='0';document.body.dataset.inputTrace='[]';
    for(const type of ['pointerdown','pointerup','click']) document.addEventListener(type,event=>{
      if(!event.isTrusted)return;
      const target=event.target instanceof Element?event.target:null;
      const events=JSON.parse(document.body.dataset.inputTrace);
      events.push({type,isTrusted:event.isTrusted,clientX:event.clientX,clientY:event.clientY,
        pointerType:event.pointerType||null,targetId:target?.id||null,
        rect:target?.getBoundingClientRect().toJSON(),viewport:[innerWidth,innerHeight],
        startCount:document.body.dataset.startCount,replayCount:document.body.dataset.replayCount});
      document.body.dataset.inputTrace=JSON.stringify(events.slice(-48));
    },true);
    document.querySelector('#start-btn').addEventListener('click',()=>{document.body.dataset.startCount=String(+document.body.dataset.startCount+1);ready.classList.add('gone');finish.classList.remove('gone');});
    document.querySelector('#btn-again').addEventListener('click',()=>{document.body.dataset.replayCount=String(+document.body.dataset.replayCount+1);finish.classList.add('gone');ready.classList.remove('gone');});
    function fit(){document.documentElement.style.setProperty('--k',Math.min(innerWidth/1280,innerHeight/720));}fit();addEventListener('resize',fit);
  </script></body></html>`;
}

describe.skipIf(process.env.FORMAL_INSPECTION_BROWSER!=='1')('Classic start and final replay touch targets',()=>{
  it.each(profiles)('keeps original $template actions and photos separate through scale changes',async({template,inputs})=>{
    const browser=await chromium.launch({executablePath:process.env.MIRA_FORMAL_QA_BROWSER_PATH ||
      (process.platform==='darwin'?'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome':undefined)});
    const diagnostics: unknown[]=[];
    let page: Page | undefined;
    try {
      page=await browser.newPage({viewport:{width:640,height:360},hasTouch:true});
      const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));page.setDefaultTimeout(5000);
      const key=['a'.repeat(64),'b'.repeat(64),template,1].join(':');
      const html=patchHtmlForIframe(injectStudentActivityControls(authored(inputs),key));
      await page.setContent('<iframe style="position:absolute;left:8px;top:56px;width:623px;height:143px;border:0" sandbox="allow-scripts"></iframe>');
      const outer=page.locator('iframe');await outer.evaluate((node,html)=>(node as HTMLIFrameElement).srcdoc=html,html);
      const frame=page.frameLocator('iframe');await frame.locator('#start-btn').waitFor();
      // This reproduces the original compact minimum-height failure before
      // the authenticated plan is activated; a centre-only click would miss it.
      expect((await frame.locator('#start-btn').boundingBox())!.height).toBeLessThan(44);
      async function sample(phase: string, id: string) {
        const snapshot={phase,id,pageViewport:page!.viewportSize(),outer:await outer.boundingBox(),
          root:await page!.evaluate(()=>({viewport:[innerWidth,innerHeight],scroll:[scrollX,scrollY],
            visual:visualViewport?{width:visualViewport.width,height:visualViewport.height,scale:visualViewport.scale,offsetLeft:visualViewport.offsetLeft,offsetTop:visualViewport.offsetTop}:null})),
          inner:await frame.locator('body').evaluate((body,id)=>{
            const view=body.ownerDocument.defaultView!,button=body.querySelector<HTMLElement>('#'+id);
            return {viewport:[view.innerWidth,view.innerHeight],scroll:[view.scrollX,view.scrollY],
              button:button?.getBoundingClientRect().toJSON(),board:body.querySelector('#cv')?.getBoundingClientRect().toJSON(),
              left:button?.style.getPropertyValue('--mira-student-card-left'),top:button?.style.getPropertyValue('--mira-student-card-top'),
              width:button?.style.getPropertyValue('width'),startCount:body.dataset.startCount,replayCount:body.dataset.replayCount};
          },id)};
        diagnostics.push(snapshot);return snapshot;
      }
      let starts=0,replays=0;
      for(const [width,height,boardHeight] of [[640,360,143],[1000,563,191],[640,360,143]]) {
        await sample('before-resize','start-btn');
        await page.setViewportSize({width,height});
        const slot={left:8,top:56,width:width-17,height:boardHeight};
        const plan=planStudentActivityControls(slot,slot,key)!;expect(plan).not.toBeNull();
        await outer.evaluate((node,{slot,key,plan,type})=>{
          const iframe=node as HTMLIFrameElement;iframe.style.width=slot.width+'px';iframe.style.height=slot.height+'px';
          iframe.contentWindow!.postMessage({key,plan,type},'*');
        },{slot,key,plan,type:STUDENT_ACTIVITY_CONTROLS_MESSAGE});
        async function committed(action: Locator) {
          await action.waitFor();
          // postMessage is asynchronous, and this same original button can
          // already carry the marker from the preceding viewport. Await this
          // plan's coordinates, its canvas, and two consecutive painted frames.
          await expect.poll(()=>action.evaluate(async(node,{slot,plan})=>{
            const view=node.ownerDocument.defaultView!,button=node as HTMLButtonElement;
            const near=(a:number,b:number)=>Math.abs(a-b)<0.05;
            const read=()=>{
              const rect=button.getBoundingClientRect(),board=node.ownerDocument.querySelector('#cv')!.getBoundingClientRect();
              return {box:[rect.x,rect.y,rect.width,rect.height],board:[board.x,board.y,board.width,board.height],
                left:parseFloat(button.style.getPropertyValue('--mira-student-card-left')),
                top:parseFloat(button.style.getPropertyValue('--mira-student-card-top')),
                viewport:[view.innerWidth,view.innerHeight],visible:button.isConnected&&!button.hidden&&!button.disabled,
                hits:[-21,0,21].every(offset=>node.ownerDocument.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2+offset)===button)};
            };
            await new Promise<void>(resolve=>view.requestAnimationFrame(()=>resolve()));const a=read();
            await new Promise<void>(resolve=>view.requestAnimationFrame(()=>resolve()));const b=read();
            return JSON.stringify(a)===JSON.stringify(b)&&b.visible&&b.hits
              &&near(b.left,plan.buttons[0].left)&&near(b.top,plan.buttons[0].top-56)
              &&b.viewport[0]===slot.width&&b.viewport[1]===slot.height
              &&near(b.board[0],plan.canvas.left)&&near(b.board[1],plan.canvas.top)
              &&near(b.board[2],plan.canvas.width)&&near(b.board[3],plan.canvas.height);
          },{slot,plan}),{timeout:5000}).toBe(true);
        }
        for(const id of ['start-btn','btn-again']) {
          const action=frame.locator('#'+id+marker);await action.waitFor();
          await sample('marker-observed-before-plan-wait',id);
          await committed(action);
          const box=(await action.boundingBox())!, board=(await frame.locator('#cv').boundingBox())!;
          await sample('plan-committed',id);
          expect(box.height).toBe(48);expect(box.width).toBe(104);
          expect(box.x+box.width).toBeLessThanOrEqual(board.x-7);
          expect(box.y).toBeGreaterThanOrEqual(slot.top+6);
          expect(box.y+box.height).toBeLessThanOrEqual(slot.top+slot.height-6);
          for(const point of [-21,0,21]) {
            expect(await action.evaluate((node,offset)=>{
              const r=node.getBoundingClientRect();return node.ownerDocument.elementFromPoint(r.x+r.width/2,r.y+r.height/2+offset)===node;
            },point)).toBe(true);
          }
          if(id==='btn-again') {
            const before=await frame.locator('.shutter-observation img').evaluateAll(nodes=>nodes.map(node=>node.getBoundingClientRect().toJSON()));
            await outer.evaluate((node,{key,type})=>(node as HTMLIFrameElement).contentWindow!.postMessage({key,plan:null,type},'*'),{key,type:STUDENT_ACTIVITY_CONTROLS_MESSAGE});
            await frame.locator(marker).waitFor({state:'detached'});
            const after=await frame.locator('.shutter-observation img').evaluateAll(nodes=>nodes.map(node=>node.getBoundingClientRect().toJSON()));
            expect(after).toEqual(before);
            await outer.evaluate((node,{key,plan,type})=>(node as HTMLIFrameElement).contentWindow!.postMessage({key,plan,type},'*'),{key,plan,type:STUDENT_ACTIVITY_CONTROLS_MESSAGE});
            await committed(action);
          }
          // The final touch uses a fresh main-frame box after every resize and
          // detach/restore. Never reuse the pre-ack or pre-restore coordinates.
          const tapBox=(await action.boundingBox())!;
          expect(tapBox.width).toBe(104);expect(tapBox.height).toBe(48);
          expect(tapBox.x).toBeCloseTo(box.x,1);expect(tapBox.y).toBeCloseTo(box.y,1);
          const iframeBox=(await outer.boundingBox())!;
          const inner=await action.evaluate(node=>node.getBoundingClientRect().toJSON());
          expect(tapBox.x).toBeCloseTo(iframeBox.x+inner.x,1);
          expect(tapBox.y).toBeCloseTo(iframeBox.y+inner.y,1);
          const point={x:tapBox.x+tapBox.width/2,y:tapBox.y+tapBox.height/2+21};
          expect(await page.evaluate(point=>document.elementFromPoint(point.x,point.y)===document.querySelector('iframe'),point)).toBe(true);
          diagnostics.push({phase:'trusted-tap-request',id,point,tapBox,iframeBox,inner});
          await page.touchscreen.tap(point.x,point.y);
          if(id==='start-btn') {starts++;await expect.poll(()=>frame.locator('body').getAttribute('data-start-count')).toBe(String(starts));}
          else {replays++;await expect.poll(()=>frame.locator('body').getAttribute('data-replay-count')).toBe(String(replays));}
          await action.waitFor({state:'detached'});
          const trace=await frame.locator('body').evaluate(body=>JSON.parse(body.dataset.inputTrace||'[]'));
          expect(trace.slice(-3).map((event:{type:string})=>event.type)).toEqual(['pointerdown','pointerup','click']);
          expect(trace.slice(-3).every((event:{isTrusted:boolean,targetId:string})=>event.isTrusted&&event.targetId===id)).toBe(true);
          for(const event of trace.slice(-3)) {
            expect(Math.abs(event.clientX-(point.x-iframeBox.x))).toBeLessThanOrEqual(1);
            expect(Math.abs(event.clientY-(point.y-iframeBox.y))).toBeLessThanOrEqual(1);
          }
        }
      }
      expect(errors).toEqual([]);
    } catch(error) {
      let failureState:unknown=null;
      try {failureState={outer:await page?.locator('iframe').boundingBox(),
        inner:await page?.frameLocator('iframe').locator('body').evaluate(body=>{
          const view=body.ownerDocument.defaultView!;
          return {viewport:[view.innerWidth,view.innerHeight],scroll:[view.scrollX,view.scrollY],
            board:body.querySelector('#cv')?.getBoundingClientRect().toJSON(),
            buttons:['start-btn','btn-again'].map(id=>{
              const button=body.querySelector<HTMLElement>('#'+id);
              return {id,rect:button?.getBoundingClientRect().toJSON(),style:button?.getAttribute('style'),
                projected:button?.hasAttribute('data-mira-student-activity-card-action')};
            }),inputTrace:JSON.parse(body.dataset.inputTrace||'[]'),
            startCount:body.dataset.startCount,replayCount:body.dataset.replayCount};
        })};} catch {failureState='unavailable';}
      console.error(JSON.stringify({schemaVersion:'mira.classic-card-action-browser-diagnostics.v1',template,
        snapshots:diagnostics,failureState}));
      throw error;
    } finally {await browser.close();}
  },45000);

  it('keeps the original game actions hittable through the schoolbag, chat and real fullscreen', async () => {
    const browser = await chromium.launch({
      ...(process.env.MIRA_FORMAL_QA_BROWSER_PATH
        ? { executablePath: process.env.MIRA_FORMAL_QA_BROWSER_PATH }
        : { channel: 'chrome' }),
      // See short-student-teaching-slide.browser.test.ts for the pinned Chrome fullscreen switch.
      args: ['--disable-features='],
    });
    const server = createServer();
    try {
      const page = await browser.newPage({ viewport: { width: 640, height: 360 }, hasTouch: true });
      const errors: string[] = [];
      page.on('pageerror', error => errors.push(error.message));
      const key = ['a'.repeat(64), 'b'.repeat(64), 'shadowStage', 1].join(':');
      const gameHtml = authored(profiles[0].inputs)
        .replace('.arc-key {height:94px;', '.arc-key {pointer-events:auto;height:94px;')
        .replace('<div id="finish"', '<div id="gcard" class="gone"></div><div id="finish"')
        .replace('</style></head><body>', [
          '@media (max-width:450px) {#detail{display:block!important;position:fixed;',
          'left:max(4px,calc(50vw - 88.888889vh + 4px));top:30px;width:144px;height:105px;background:teal}}',
          '</style></head><body><div id="detail" style="display:none" role="img" aria-label="Separate illustration"></div>',
        ].join(''))
        .replace('<div id="ready">', '<div id="target" style="position:absolute;left:524px;top:200px;width:146px;height:150px;background:orange"></div><div id="ready">')
        .replace("finish.classList.remove('gone');});", "roundAction('g-next','下一关');});")
        .replace("    function fit(){", [
          "const cv=document.querySelector('#cv');window.K={stage:()=>cv,scale:0};",
          "const progress=document.querySelector('#gcard');",
          "function roundAction(id,label){",
          "  progress.className='';progress.innerHTML='<div class=\"card\"><button class=\"btn xl\" id=\"'+id+'\">'+label+'</button></div>';",
          "  document.getElementById(id).onclick=()=>{if(id==='g-next')roundAction('g-retry','再试一次');",
          "    else {progress.className='gone';finish.classList.remove('gone');}};",
          "}",
          "function fit(){",
        ].join('\n'))
        .replace("setProperty('--k',Math.min(innerWidth/1280,innerHeight/720));",
          "setProperty('--k',window.K.scale=Math.min(innerWidth/1280,innerHeight/720));");
      const css = readFileSync('app/mira-student-orbit.css', 'utf8');
      const nativeHtml = [
        '<!doctype html><html><head><style>', css,
        'html,body,#room{margin:0;width:100%;height:100%;overflow:hidden}',
        '#shell,#main{position:relative;display:flex;flex-direction:column;flex:1;min-width:0;height:100%}',
        '#header,#toolbar{height:48px;flex:0 0 48px}#discussion{flex:0 0 auto}#section{height:105px}',
        '#area{box-sizing:border-box;flex:1;min-height:0;display:flex;flex-direction:column}',
        ':where(#surround){box-sizing:border-box;display:flex;flex:1;min-height:0;padding:8px}',
        '#game{box-sizing:border-box;flex:1;min-width:0;width:100%;height:100%;border:0}',
        '#chat[hidden]{display:none}',
        '#room:fullscreen #header{display:none}#room:fullscreen #discussion{position:absolute;bottom:0;height:48px;width:100%}#room:fullscreen #section{height:48px}',
        '</style></head><body><div id="room" data-mira-classroom-root>',
        '<div id="shell" data-mira-playback-shell="storybook" data-mira-fixed-game-landscape data-mira-compact-student-game data-mira-short-game-layout>',
        '<div id="main"><div id="header"></div><div id="area" data-mira-canvas-area>',
        '<div id="surround" data-mira-canvas-surround><iframe id="game" sandbox="allow-scripts"></iframe></div>',
        '</div><div id="discussion" data-mira-chrome="discussion">',
        '<div id="section" data-mira-roundtable-layout="standard"><div id="toolbar" data-mira-chrome="playback-controls">',
        '<button id="toggle">Toggle chat</button><button id="full">Fullscreen</button>',
        '</div><button id="teacher" data-mira-compact-discussion-toggle>Teacher</button>',
        '<div data-mira-interaction-row>Teacher discussion</div></div></div></div>',
        '<div id="chat" hidden><div data-mira-chrome="chat">Notes and chat</div></div></div></div>',
        '<script>const room=document.querySelector("#room"),chat=document.querySelector("#chat");',
        'const section=document.querySelector("#section");',
        'document.addEventListener("fullscreenchange",()=>{',
        'if(document.fullscreenElement){section.style.minHeight="48px";section.removeAttribute("data-mira-roundtable-layout");}',
        'else {section.style.minHeight="";section.setAttribute("data-mira-roundtable-layout","standard");}});',
        'document.querySelector("#teacher").onclick=()=>{',
        'section.dataset.miraDiscussionExpanded=String(section.dataset.miraDiscussionExpanded!=="true");};',
        'document.querySelector("#toggle").onclick=()=>{chat.hidden=!chat.hidden;',
        'chat.toggleAttribute("data-mira-short-game-chat",!chat.hidden);};',
        'document.querySelector("#full").onclick=()=>{',
        '(document.fullscreenElement?document.exitFullscreen():room.requestFullscreen()).catch(error=>{',
        'document.body.dataset.fullscreenError=error.message;});};</script></body></html>',
      ].join('\n');

      const schoolbagHtml = '<style>body{margin:0}#native{display:block;width:640px;height:300px;border:0}</style>' +
        '<header style="height:60px"></header><iframe id="native" src="/classroom" allow="fullscreen" allowfullscreen></iframe>';
      server.on('request', (request, response) => {
        response.setHeader('Content-Type', 'text/html; charset=utf-8');
        response.end(request.url === '/classroom' ? nativeHtml : schoolbagHtml);
      });
      await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
      await page.goto('http://127.0.0.1:' + (server.address() as AddressInfo).port);
      const native = page.locator('#native');
      const classroom = page.frameLocator('#native');
      const iframe = classroom.locator('#game');
      await iframe.evaluate((node, html) => (node as HTMLIFrameElement).srcdoc = html,
        patchHtmlForIframe(injectStudentActivityControls(gameHtml, key)));
      const game = classroom.frameLocator('#game');
      const board = game.locator('#cv');
      await board.waitFor();

      async function applyCurrentLayout(expectedWidth: number, expectedNativeHeight: number, minimumSlotHeight: number) {
        const readLayout = () => iframe.evaluate(node => {
          const { left, top, width, height } = node.getBoundingClientRect();
          return { slot: { left, top, width, height }, height: window.innerHeight };
        });
        await expect.poll(async () => {
          const { slot, height } = await readLayout();
          return height === expectedNativeHeight && Math.abs(slot.width - expectedWidth) < 1
            && slot.height >= minimumSlotHeight;
        }).toBe(true);
        const dimensions = await readLayout();
        const plan = planStudentActivityControls(dimensions.slot, dimensions.slot, key, true)!;
        expect(plan).not.toBeNull();
        await iframe.evaluate((node, message) =>
          (node as HTMLIFrameElement).contentWindow!.postMessage(message, '*'),
          { type: STUDENT_ACTIVITY_CONTROLS_MESSAGE, key, plan });
        await expect.poll(() => board.evaluate((node, expected) => {
          const rect = node.getBoundingClientRect();
          const actual = { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
          const kitScale = (node.ownerDocument.defaultView as Window & { K?: { scale: number } }).K?.scale;
          return (Object.keys(actual) as (keyof typeof actual)[]).every(name => Math.abs(actual[name] - expected[name]) < 1)
            && Math.abs((kitScale ?? 0) - rect.width / 1280) < 0.001;
        }, plan.canvas)).toBe(true);
        return plan;
      }

      async function hitOnAllLayers(control: Locator) {
        await control.waitFor();
        const outer = (await native.boundingBox())!;
        const middle = await iframe.evaluate(node => node.getBoundingClientRect().toJSON());
        const target = await control.evaluate(node => {
          const rect = node.getBoundingClientRect();
          const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
          const points = [[x, y], [x - 21.8, y], [x + 21.8, y], [x, y - 21.8], [x, y + 21.8]];
          return { width: rect.width, height: rect.height, points, enabled: !(node as HTMLButtonElement).disabled,
            hits: points.every(([x, y]) => node.contains(node.ownerDocument.elementFromPoint(x, y))) };
        });
        expect([target.width, target.height].every(size => size >= 48)).toBe(true);
        expect(target.enabled && target.hits).toBe(true);
        const innerPoints = target.points.map(([x, y]) => ({ x: x + middle.x, y: y + middle.y }));
        const nativeHits = await iframe.evaluate((node, points) => points.map(({ x, y }) => {
          const top = node.ownerDocument.elementFromPoint(x, y);
          return { x, y, hits: top === node, top: top?.id || top?.tagName || null };
        }), innerPoints);
        expect(nativeHits.every(hit => hit.hits), JSON.stringify({ middle, target, nativeHits })).toBe(true);
        const outerPoints = innerPoints.map(({ x, y }) => ({ x: x + outer.x, y: y + outer.y }));
        expect(await native.evaluate((node, points) =>
          points.every(({ x, y }) => node.ownerDocument.elementFromPoint(x, y) === node), outerPoints)).toBe(true);
        return outerPoints[2];
      }

      await applyCurrentLayout(624, 300, 203);
      const teacher = classroom.getByRole('button', { name: 'Teacher', exact: true });
      const discussion = classroom.locator('[data-mira-interaction-row]');
      expect((await teacher.boundingBox())?.width).toBe(48);
      await teacher.tap();
      await discussion.waitFor();
      expect((await iframe.boundingBox())!.height).toBeGreaterThanOrEqual(203);
      await teacher.tap();
      await discussion.waitFor({ state: 'hidden' });
      const original = game.locator('#start-btn');
      await original.waitFor();
      await classroom.getByRole('button', { name: 'Toggle chat' }).tap();
      const chatPlan = await applyCurrentLayout(448, 300, 191);
      expect(chatPlan.canvas.width).toBeCloseTo(212, 1);
      expect(await board.evaluate(node => {
        const picture = node.ownerDocument.querySelector('#detail')!.getBoundingClientRect();
        const target = node.ownerDocument.querySelector('#target')!.getBoundingClientRect();
        return picture.width === 144 && picture.bottom <= node.ownerDocument.defaultView!.innerHeight
          && target.left >= picture.right && target.width > 20;
      })).toBe(true);
      expect(await classroom.locator('#chat').evaluate(node => {
        const panel = node.getBoundingClientRect(), iframe = document.querySelector('#game')!.getBoundingClientRect();
        const toolbar = document.querySelector('#toolbar')!.getBoundingClientRect();
        return panel.top === 48 && panel.bottom <= toolbar.top && iframe.right <= panel.left;
      })).toBe(true);
      for (const id of ['start-btn', 'g-next', 'g-retry', 'btn-again']) {
        const action = game.locator('#' + id + marker);
        const point = await hitOnAllLayers(action);
        await page.touchscreen.tap(point.x, point.y);
        await action.waitFor({ state: 'detached' });
      }
      expect(await game.locator('body').getAttribute('data-start-count')).toBe('1');
      expect(await game.locator('body').getAttribute('data-replay-count')).toBe('1');
      await hitOnAllLayers(game.locator('[data-arc-input="left"]'));

      await classroom.getByRole('button', { name: 'Toggle chat' }).tap();
      await applyCurrentLayout(624, 300, 203);
      await classroom.getByRole('button', { name: 'Fullscreen' }).tap();
      await expect.poll(() => iframe.evaluate(() =>
        document.body.dataset.fullscreenError || !!document.fullscreenElement)).toBe(true);
      const fullPlan = await applyCurrentLayout(528, 360, 296);
      expect(fullPlan.canvas.width).toBeGreaterThan(410);
      await hitOnAllLayers(game.locator('#start-btn' + marker));
      await hitOnAllLayers(game.locator('[data-arc-input="right"]'));
      await classroom.getByRole('button', { name: 'Fullscreen' }).tap();
      await expect.poll(() => iframe.evaluate(() => !!document.fullscreenElement)).toBe(false);
      await applyCurrentLayout(624, 300, 203);
      expect(await game.locator('body').getAttribute('data-start-count')).toBe('1');
      expect(errors).toEqual([]);
    } finally {
      await browser.close();
      await new Promise<void>(resolve => server.close(() => resolve()));
    }
  }, 45000);
});
