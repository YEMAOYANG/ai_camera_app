// @vitest-environment node
import { join } from 'node:path';
import { chromium, type Frame, type Locator, type Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { injectStudentActivityControls, planStudentActivityControls, STUDENT_ACTIVITY_CONTROLS_MESSAGE } from '@/lib/interactive/student-activity-controls';
import { patchHtmlForIframe } from '@/lib/utils/iframe';

const marker = '[data-mira-student-activity-card-action="narrow"]';
const ids = ['start-btn', 'g-next', 'g-retry', 'btn-again'];
const variants = [
  { name: 'complete labels', labels: ['开始 ▶', '下一关 ▶', '再试一次 ↺', '再玩一次 ↺'] },
  { name: 'numeric and icon labels', labels: ['1', '▶', '↺', '重玩'] },
];

function authored(labels: string[]) {
  return `<!doctype html><html><head><style>
    html,body{margin:0;overflow:hidden;font-family:sans-serif}
    #cv{position:absolute;left:50%;top:50%;width:1280px;height:720px;margin:-360px 0 0 -640px;transform:scale(var(--k));overflow:hidden}
    #ready,#finish,#gcard{position:absolute;inset:0;display:flex;align-items:center;justify-content:center}
    .gone{visibility:hidden;opacity:0;pointer-events:none}
    .card{padding:34px 70px 40px;background:white;text-align:center}
    .btn{display:inline-flex;align-items:center;justify-content:center;height:96px;min-height:96px;border:0;padding:0 54px;font:38px sans-serif}
    .arc-key{height:94px;min-width:94px}
  </style></head><body><div id="cv" class="classic-arcade">
    <div id="ready"><div class="card"><button class="btn xl" id="start-btn">${labels[0]}</button></div></div>
    <div id="gcard" class="gone"></div>
    <div id="finish" class="gone"><div class="card"><button class="btn xl green" id="btn-again">${labels[3]}</button></div></div>
    <div class="arc-controls"><button type="button" class="arc-key arc-music" data-game-native-space>♪</button><button type="button" class="arc-key arc-voice" data-game-native-space>↻</button><div class="arc-pad"><button type="button" class="arc-key" data-arc-input="left">◀</button><button type="button" class="arc-key" data-arc-input="right">▶</button><button type="button" class="arc-key" data-arc-input="action">1</button></div></div>
  </div><script>
    const labels=${JSON.stringify(labels)},cv=document.querySelector('#cv');
    const ready=document.querySelector('#ready'),progress=document.querySelector('#gcard'),finish=document.querySelector('#finish');
    window.K={stage:()=>cv,scale:0};window.actionTrace=[];
    function record(event){window.actionTrace.push({id:event.currentTarget.id,trusted:event.isTrusted});}
    function round(id,label){progress.className='';progress.innerHTML='<div class="card"><button class="btn xl" id="'+id+'">'+label+'</button></div>';document.getElementById(id).onclick=event=>{record(event);if(id==='g-next')round('g-retry',labels[2]);else{progress.className='gone';finish.className='';}};}
    document.querySelector('#start-btn').onclick=event=>{record(event);ready.className='gone';round('g-next',labels[1]);};
    document.querySelector('#btn-again').onclick=event=>{record(event);finish.className='gone';ready.className='';};
    function fit(){document.documentElement.style.setProperty('--k',window.K.scale=Math.min(innerWidth/1280,innerHeight/720));}fit();addEventListener('resize',fit);
  </script></body></html>`;
}

async function visibleLabel(button: Locator) {
  return button.evaluate(node => {
    const button = node as HTMLButtonElement, box = button.getBoundingClientRect();
    const style = getComputedStyle(button), walker = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
    const glyphs: { text: string; left: number; top: number; right: number; bottom: number }[] = [];
    for (let text = walker.nextNode(); text; text = walker.nextNode()) {
      let offset = 0;
      for (const char of text.textContent || '') {
        const end = offset + char.length;
        if (char.trim()) {
          const range = document.createRange(); range.setStart(text, offset); range.setEnd(text, end);
          for (const r of range.getClientRects()) glyphs.push({ text: char, left: r.left, top: r.top, right: r.right, bottom: r.bottom });
        }
        offset = end;
      }
    }
    const inside = { left: box.left + button.clientLeft, top: box.top + button.clientTop,
      right: box.left + button.clientLeft + button.clientWidth, bottom: box.top + button.clientTop + button.clientHeight };
    return { label: button.textContent, width: box.width, height: box.height, client: [button.clientWidth, button.clientHeight],
      scroll: [button.scrollWidth, button.scrollHeight], font: style.fontSize, line: style.lineHeight,
      padding: [style.paddingLeft, style.paddingRight], glyphs,
      glyphsInside: glyphs.length > 0 && glyphs.every(r => r.left >= inside.left - .5 && r.right <= inside.right + .5
        && r.top >= inside.top - .5 && r.bottom <= inside.bottom + .5) };
  });
}

async function hitParentChain(page: Page, frame: Frame, button: Locator) {
  const points = await button.evaluate(node => {
    const r = node.getBoundingClientRect();
    const points = [[.5,.5],[.25,.25],[.75,.25],[.25,.75],[.75,.75]]
      .map(([x,y]) => ({ x:r.left+x*r.width,y:r.top+y*r.height }))
      .concat([{x:r.left+1,y:r.top+r.height/2},{x:r.right-1,y:r.top+r.height/2},
        {x:r.left+r.width/2,y:r.top+1},{x:r.left+r.width/2,y:r.bottom-1}]);
    return points.map(p => ({ ...p, hit: node.contains(document.elementFromPoint(p.x,p.y)) }));
  });
  expect(points.every(p => p.hit)).toBe(true);
  let current = frame, projected = points.map(({x,y}) => ({x,y}));
  while (current !== page.mainFrame()) {
    const viewport = await current.evaluate(() => [innerWidth, innerHeight]);
    const owner = await current.frameElement();
    const box = await owner.evaluate(node => (node as Element).getBoundingClientRect().toJSON());
    projected = projected.map(p => ({x:box.left+p.x*box.width/viewport[0],y:box.top+p.y*box.height/viewport[1]}));
    expect(await owner.evaluate((node, points) => points.every(p => document.elementFromPoint(p.x,p.y) === node), projected)).toBe(true);
    await owner.dispose(); current = current.parentFrame()!;
  }
  return projected[0];
}

describe.skipIf(process.env.FORMAL_INSPECTION_BROWSER !== '1')('compact game card action text', () => {
  it.each(variants)('contains $name and preserves the original actions through three frame layers', async ({name,labels}) => {
    const browser = await chromium.launch({ channel:'chrome' });
    let page: Page | undefined;
    try {
      page = await browser.newPage({viewport:{width:640,height:360},hasTouch:true});
      const errors: string[] = []; page.on('pageerror',e=>errors.push(e.message));
      await page.setContent('<style>body{margin:0}#native{display:block;border:0;width:640px;height:300px}</style><header style="height:60px"></header><iframe id="native"></iframe>');
      const native = await (await page.locator('#native').elementHandle())!.contentFrame();
      await native!.setContent('<style>html,body{margin:0;overflow:hidden}#game{position:absolute;left:8px;top:54px;width:448px;height:192px;border:0}</style><iframe id="game" sandbox="allow-scripts"></iframe>');
      const key = ['a'.repeat(64),'b'.repeat(64),'wordBubbles',1].join(':');
      const iframe = native!.locator('#game');
      await iframe.evaluate((node, html) => { (node as HTMLIFrameElement).srcdoc=html; },
        patchHtmlForIframe(injectStudentActivityControls(authored(labels),key)));
      const game = await (await iframe.elementHandle())!.contentFrame();
      const slot = {left:8,top:54,width:448,height:192};
      const plan = planStudentActivityControls(slot,slot,key,true)!;
      expect(plan.compact?.cardAction.width).toBe(48);
      await iframe.evaluate((node,data) => (node as HTMLIFrameElement).contentWindow!.postMessage(data,'*'),
        {type:STUDENT_ACTIVITY_CONTROLS_MESSAGE,key,plan});
      for (const [index,id] of ids.entries()) {
        const button = game!.locator('#'+id+marker); await button.waitFor();
        await game!.evaluate(()=>new Promise<void>(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
        const measurement = await visibleLabel(button);
        if (name === 'complete labels' && process.env.MIRA_TASK_TMPDIR) await page.screenshot({
          path:join(process.env.MIRA_TASK_TMPDIR,`card-label-${process.env.MIRA_UI_LABEL_STAGE || 'run'}-${id}.png`)});
        console.log(JSON.stringify({variant:name,id,...measurement}));
        expect(measurement.label).toBe(labels[index]);
        expect([measurement.width,measurement.height]).toEqual([48,48]);
        expect(measurement.scroll[0]).toBeLessThanOrEqual(measurement.client[0]);
        expect(measurement.scroll[1]).toBeLessThanOrEqual(measurement.client[1]);
        expect(measurement.glyphsInside).toBe(true);
        const center = await hitParentChain(page,game!,button);
        const noOverlap = await game!.evaluate(() => {
          const boxes = [...document.querySelectorAll('button')].filter(n => n.checkVisibility({visibilityProperty:true,opacityProperty:true}))
            .map(n => n.getBoundingClientRect()).filter(r=>r.width&&r.height);
          return boxes.every((a,i)=>boxes.slice(i+1).every(b=>Math.min(a.right,b.right)-Math.max(a.left,b.left)<=.1
            || Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)<=.1));
        });
        expect(noOverlap).toBe(true);
        const direction = game!.locator('[data-arc-input="left"]');
        expect(await direction.evaluate(node=>({padding:getComputedStyle(node).padding,line:getComputedStyle(node).lineHeight})))
          .toEqual({padding:'0px',line:'20px'});
        await page.touchscreen.tap(center.x,center.y); await button.waitFor({state:'detached'});
      }
      expect(await game!.evaluate(()=>(window as unknown as {actionTrace:unknown}).actionTrace))
        .toEqual(ids.map(id=>({id,trusted:true})));
      expect(errors).toEqual([]);
    } finally { await browser.close(); }
  },30000);
});
