import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser } from 'playwright-core';
import { COURSE_OPERATION_SHIM } from '@/lib/mira/course-operation-bridge';

describe.skipIf(process.env.FORMAL_INSPECTION_BROWSER !== '1')('math operation reconnect fence', () => {
  let browser: Browser;
  beforeAll(async () => { browser=await chromium.launch({
    executablePath:process.env.MIRA_FORMAL_QA_BROWSER_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,
  }); });
  afterAll(async () => { await browser?.close(); });

  it('keeps input and checkpoint fenced across reconnect and fails closed on install error', async () => {
    const page=await browser.newPage();
    try {
      await page.setContent('<iframe id="game" sandbox="allow-scripts"></iframe>');
      const authored=`<button id="step">step</button><script>
window.world={child:0,teacher:0,audio:0,installs:0};
document.querySelector('#step').onclick=()=>world.child++;
window.addEventListener('message',e=>{if(e.source!==parent)return;
  if(e.data?.type==='SET_WIDGET_STATE')world.teacher++;
  if(e.data?.type==='MIRA_INTERACTIVE_AUDIO_CONTROL'&&e.data.command==='play')world.audio++;
});
window.miraActivityCheckpoint={version:1,capture(){return {...world}},restore(){return true}};
window.installMathSubtractZeroCourseAdapter=function(){
  if(window.throwInstall)throw Error('fixture');
  const api=window.miraCourseOperation, old=window.miraActivityCheckpoint;
  const guard={...old,capture(){return api.ready?old.capture():null}};
  window.miraActivityCheckpoint=guard;world.installs++;
  const block=e=>{if(!api.ready){e.preventDefault();e.stopImmediatePropagation()}};
  document.addEventListener('click',block,true);
  return {restore(){api.restoreConfirmed(true)},dispose(){document.removeEventListener('click',block,true);
    if(window.miraActivityCheckpoint===guard)window.miraActivityCheckpoint=old;}};
};
</script>`;
      await page.locator('#game').evaluate((element,html)=>{(element as HTMLIFrameElement).srcdoc=html},COURSE_OPERATION_SHIM+authored);
      const frame=page.frameLocator('#game');await frame.locator('#step').waitFor();
      await page.evaluate(()=>{
        const w=window as unknown as {ports:MessagePort[];received:unknown[][];connect:()=>void};w.ports=[];w.received=[];
        w.connect=()=>{const c=new MessageChannel(),i=w.ports.length;w.ports.push(c.port1);w.received.push([]);
          c.port1.onmessage=e=>w.received[i].push(e.data);
          (document.querySelector('#game') as HTMLIFrameElement).contentWindow!.postMessage({type:'mira:course-operation-connect',guardMathInteraction:true},'*',[c.port2]);};
      });
      const connect=()=>page.evaluate(()=>(window as unknown as {connect:()=>void}).connect());
      const messages=(i:number)=>page.evaluate(index=>(window as unknown as {received:{type:string;matches?:boolean}[][]}).received[index],i);
      const post=(i:number,data:unknown)=>page.evaluate(({index,value})=>(window as unknown as {ports:MessagePort[]}).ports[index].postMessage(value),{index:i,value:data});
      const parentMessage=(data:unknown)=>page.locator('#game').evaluate((element,value)=>
        (element as HTMLIFrameElement).contentWindow!.postMessage(value,'*'),data);
      const metrics=()=>frame.locator('body').evaluate(()=>{
        const w=window as unknown as {world:{child:number;teacher:number;audio:number;installs:number};miraActivityCheckpoint:{capture:()=>unknown}};
        return { ...w.world, checkpoint:w.miraActivityCheckpoint.capture() };
      });
      const restore={type:'mira:course-operation-restore',sceneId:'scene-p1',serverState:{kind:'math-zero'},contentSha256:'a'.repeat(64)};
      await connect();await expect.poll(async()=>(await messages(0)).some(x=>x.type==='mira:course-operation-ready')).toBe(true);
      await parentMessage({type:'SET_WIDGET_STATE',state:{phase:'playing'}});
      await frame.locator('#step').click();expect((await metrics()).child).toBe(0);
      await post(0,restore);await expect.poll(async()=>(await messages(0)).some(x=>x.type==='mira:course-operation-restored'&&x.matches)).toBe(true);
      expect((await metrics()).checkpoint).toBe(null);
      await post(0,{type:'mira:course-operation-authorized',sceneId:'scene-p1'});
      await expect.poll(async()=>(await messages(0)).some(x=>x.type==='mira:course-operation-authorization-ready')).toBe(true);
      await parentMessage({type:'SET_WIDGET_STATE',state:{phase:'playing'}});
      await expect.poll(async()=>(await metrics()).teacher).toBe(1);
      await frame.locator('#step').click();expect((await metrics()).child).toBe(1);
      await connect();await expect.poll(async()=>(await messages(1)).some(x=>x.type==='mira:course-operation-ready')).toBe(true);
      await parentMessage({type:'SET_WIDGET_STATE',state:{phase:'playing'}});
      await parentMessage({type:'MIRA_INTERACTIVE_AUDIO_CONTROL',command:'play'});
      await frame.locator('#step').click();expect(await metrics()).toMatchObject({child:1,teacher:1,audio:0,checkpoint:null});
      await post(1,restore);await expect.poll(async()=>(await messages(1)).some(x=>x.type==='mira:course-operation-restored'&&x.matches)).toBe(true);
      await post(1,{type:'mira:course-operation-authorized',sceneId:'scene-p1'});
      await expect.poll(async()=>(await messages(1)).some(x=>x.type==='mira:course-operation-authorization-ready')).toBe(true);
      await parentMessage({type:'SET_WIDGET_STATE',state:{phase:'playing'}});
      await expect.poll(async()=>(await metrics()).teacher).toBe(2);
      await frame.locator('#step').click();expect((await metrics()).child).toBe(2);
      await frame.locator('body').evaluate(()=>window.dispatchEvent(new Event('mira-course-operation-error')));
      await expect.poll(async()=>(await messages(1)).some(x=>x.type==='mira:course-operation-client-error')).toBe(true);
      await frame.locator('#step').click();expect(await metrics()).toMatchObject({child:2,checkpoint:null});
      await frame.locator('body').evaluate(()=>{(window as unknown as {throwInstall:boolean}).throwInstall=true});
      await connect();await expect.poll(async()=>(await messages(2)).some(x=>x.type==='mira:course-operation-ready')).toBe(true);
      await post(2,restore);await expect.poll(async()=>(await messages(2)).some(x=>x.type==='mira:course-operation-restored'&&x.matches===false)).toBe(true);
      await frame.locator('#step').click();expect(await metrics()).toMatchObject({child:2,checkpoint:null});
    } finally { await page.close(); }
  },15_000);
});
