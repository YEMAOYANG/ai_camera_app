import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { resolve } from 'node:path';
import { chromium, type Browser, type Frame, type Page } from 'playwright-core';
import { patchFormalActivityCheckpointAdapters } from '@/lib/mira/activity-checkpoint-formal-adapters';

type Snapshot = Record<string, unknown>;
type CheckpointWindow = Window & { miraActivityCheckpoint: {capture(): Snapshot; restore(value: unknown): boolean}; checkpointCalls: unknown[] };
type Action = string | {selector?:string;press?:string;text?:string;wait?:number};
type Case = {title:string;htmlSha256:string;sourceSha256:string;before:Action[];after:Action[]};
const CASES: Case[] = [
  {
    "title": "点口形,看它读什么",
    "htmlSha256": "304983c6047617ed92cbc13f36afba3b7ba919a8b83bcbac7d95afaf9e412225",
    "sourceSha256": "63144ed54da9d7a3410498a981ad37dec63e272221add3fb33edc5800943b2f7",
    "before": [
      "#btn-round"
    ],
    "after": [
      "#btn-flat"
    ]
  },
  {
    "title": "口形配对小游戏",
    "htmlSha256": "4046e24a920899a4ffd8d8456182fb0906dd69975e46866e37ed51ec4e6d209f",
    "sourceSha256": "7e7475e272b84b8d15d4f0a57cf9b791faa3b429537352d18e59b65ea4205456",
    "before": [
      "#startBtn",
      "#letter-a"
    ],
    "after": [
      "#letter-o"
    ]
  },
  {
    "title": "给大写字母找到小写伙伴",
    "htmlSha256": "d1cd854b26829e3f8fa9277f9226ed9e2e88b78e4ebc96ae1f5a222cf642b0d0",
    "sourceSha256": "bcd4a2e987a86ddd7df6845e3b5bec92cc3416e07ff6af704c7cd9cd3ac719aa",
    "before": [
      "#opt-i",
      "#next",
      "#opt-l"
    ],
    "after": [
      "#next",
      "#opt-p"
    ]
  },
  {
    "title": "跟着读一读，听单词开头",
    "htmlSha256": "335c9b33bf23c868fe2e09230c1eeff9ab8ba4eea5f7973ba248d7d7f3102482",
    "sourceSha256": "9c5153d74ba6cf2cea5b77f4d933227e914b3575a3a15c1e2248a64b4b971f3a",
    "before": [
      "#letter-k",
      "#word-kite",
      "#confirm"
    ],
    "after": [
      "#letter-r",
      "#word-red",
      "#confirm"
    ]
  },
  {
    "title": "顺着数轴走一走",
    "htmlSha256": "5e77bdf51acfd87c83cdb0f56c9c04b120d3712bd8c4a50ec294c2d77c9a9d3c",
    "sourceSha256": "cad5bfaa7c77e605fadb472317fd18d186044795b43fd9991f1c930bec9dbde4",
    "before": [
      "#preset-11"
    ],
    "after": [
      "#preset-19"
    ]
  },
  {
    "title": "十位和个位的家",
    "htmlSha256": "c480e631dbb943f7be7bf7f712752658e014741a90e66bd00fd6a2f64d2410e0",
    "sourceSha256": "beb272dacf36b34b69751024887539fbecc92612014a343a65ee501535b75f6f",
    "before": [
      {
        "selector": "#ones-slider",
        "press": "ArrowRight"
      }
    ],
    "after": [
      {
        "selector": "#tens-slider",
        "press": "ArrowLeft"
      }
    ]
  },
  {
    "title": "两个数比一比",
    "htmlSha256": "d26d4e9cf6beb7cefa2dd1da11a7a64fec0c0e275c100894f0e34e3dba0f8164",
    "sourceSha256": "e1c307b4cffda5e23871ddc753f7122983cba9cab995d9ab19f563fe23bab4fd",
    "before": [
      "#card-right"
    ],
    "after": [
      "#card-left"
    ]
  },
  {
    "title": "时间词开关:看动词怎么变",
    "htmlSha256": "5418a89aa047a9e857b0fcbe0ccc31d3ff941bd10b8843635123f386b02bad1c",
    "sourceSha256": "36c79fcc0bfca1c329e6879df3d8d33bca870cdbb4b8e56b70fb28d1b74b8213",
    "before": [
      "#time-tomorrow",
      "#verb-eat"
    ],
    "after": [
      "#time-yesterday"
    ]
  },
  {
    "title": "时间词裁判:把动词送对家",
    "htmlSha256": "21ecf4b2d9daad17987bbecfcd4754fc870d054fcc75e18e27364fd6c5df4b99",
    "sourceSha256": "f789cae4bcfc0221a33e956874370e2647d3e99dc191d03922a9ffbe4bbd6b7b",
    "before": [
      "#bank .card:first-child"
    ],
    "after": [
      {
        "selector": "#bank .card",
        "text": "ran"
      },
      "#slot-0"
    ]
  },
  {
    "title": "3D 昨天小店:看动作变过去式",
    "htmlSha256": "e1fcf5fcfebf9263d40e57e100288e515b87ebc7030d2077ddcac6c680e009ee",
    "sourceSha256": "b0139f79f8a4ad1498256fab74f9257b687ff7f58442303b811b5459929fac46",
    "before": [
      "#action-play",
      "#zoom-in-btn"
    ],
    "after": [
      "#action-sing"
    ]
  },
  {
    "title": "拖动分子分母，看分数变百分数",
    "htmlSha256": "bb6caf7c1413bf237eba420f34c7016ee4503a10ac02add079b3a4f77db487ab",
    "sourceSha256": "92b992031d9a8f5834e3769cfa3897c100a06560724a93f708897a231690bade",
    "before": [
      "#numerator-plus"
    ],
    "after": [
      "#denominator-plus"
    ]
  },
  {
    "title": "3D分块塔：拼出目标分数",
    "htmlSha256": "2952d8bcef00c5a50331d72ced182e838a7896b412459d1ecc4970bd1fc60f3a",
    "sourceSha256": "d04dd44907940c1ffe4563a7d07e95228be231ea3c00d903225a2bb70d982dbe",
    "before": [
      "#split-btn",
      "#game-numerator-plus",
      "#check-btn",
      ".cube:nth-child(2)"
    ],
    "after": [
      "#regroup-btn"
    ]
  },
  {
    "title": "3D 行动台：同一个我，不同的角色",
    "htmlSha256": "3ef4169b6d3d0970606bf52fb8117438cdfd3230fb2042fb8a38d240d5d2d03d",
    "sourceSha256": "05c92e4a46d9a3d8166e163940cba1040cf70034ed7336877941bdf5a713228a",
    "before": [
      "#mode-object",
      "#view-left"
    ],
    "after": [
      "#mode-subject"
    ]
  },
  {
    "title": "代词安检门：把对的词放进去",
    "htmlSha256": "ab6b808576f095b9f83228a3b1f80df9395804a2eaf67ff57cabe80fa2d60d6b",
    "sourceSha256": "7e317f8295510029213a8103372f6068b565b91262ccc16dedeeefa46ac2dbe4",
    "before": [
      "#pick-him",
      "#pick-she"
    ],
    "after": [
      "#pick-us"
    ]
  },
  {
    "title": "摆一摆：每份量 × 份数 = 总量",
    "htmlSha256": "dbdb2bf3b65119ef9afa7a91ae14aa126231fcdd126cd783e8d31c75d9d6e170",
    "sourceSha256": "2be45fd21db887a65835dcf044ed0dcc90aafd56f92bfa82778fdf4f23054599",
    "before": [
      "#preset-35x3"
    ],
    "after": [
      "#preset-49x2"
    ]
  },
  {
    "title": "转一转：把几份相同的分数块叠成总量",
    "htmlSha256": "eee87a3196177165bd561366e254e3128acd2f7451f11f3e75aadacb1d65c4cf",
    "sourceSha256": "85dad5ac18f28f2f51b3ca285e42351ec893dad21e154639ab89e6737a8547d3",
    "before": [
      "#p4",
      "#zoomIn"
    ],
    "after": [
      "#p6"
    ]
  },
  {
    "title": "拼一拼：凑出总量",
    "htmlSha256": "99118a94ef8839ff5e793455af5eaeb6b99eaef2fd2ea52504d932836902c5ff",
    "sourceSha256": "a802e6bf3ae3a579127b9d55706066a0323dacad1f614d800c2986c37c351ea9",
    "before": [
      ".start-btn-large",
      ".fraction-card[data-value=\"1/4\"]",
      ".count-card[data-value=\"2\"]",
      "#addBlockBtn"
    ],
    "after": [
      "#addBlockBtn"
    ]
  },
  {
    "title": "选位游戏：先判断，再选代词",
    "htmlSha256": "67f44328141ad9dc71d59a45cbea568f639ea6cf0fd449069399e8067f10ae02",
    "sourceSha256": "21b8ba2c68902c5235315d58b0b334ee568051283655f213007c4cdd1995ee49",
    "before": [
      "#state-b",
      "#role-subject"
    ],
    "after": [
      "#role-object"
    ]
  },
  {
    "title": "转一转：看谁问候谁",
    "htmlSha256": "2d8d11f0af6a97da2fe88291c3394ab6756f66a9cc03821cfd118e2dffb36c46",
    "sourceSha256": "89ccb04ad51a096ff82ec83c87bd88e6702de8655bd35b28b9259a24bb502e6c",
    "before": [
      "#zoom-in"
    ],
    "after": [
      "#zoom-out"
    ]
  },
  {
    "title": "分数条探索器：每份量×份数=总量",
    "htmlSha256": "584cd0218a969e3880d7deef0b3e5438fcd016676b18f505f7b73ed911924364",
    "sourceSha256": "5456e61ee6a345de88484e6400ccf81c0efe206a04f902cfc009f733a25b5073",
    "before": [
      "#preset-4"
    ],
    "after": [
      "#preset-5"
    ]
  },
  {
    "title": "3D倒水：3杯2/5升是多少？",
    "htmlSha256": "dde9fe578cc9e819ece77f32aba1a53944ad844de2f91a1f8d4e906e23415708",
    "sourceSha256": "cbc93bec725a66ebc720a390d34ff39f6384cf549e43c3880641c2f2a5c0e736",
    "before": [
      "#cup-remove",
      "#pour",
      {
        "wait": 500
      }
    ],
    "after": [
      "#cup-add"
    ]
  },
  {
    "title": "凑总量小作坊：拼出目标总量",
    "htmlSha256": "e2f0ef019d6fd59dbbb433039d004c443f4c838df4af9e7d0413a3568b6fe7ab",
    "sourceSha256": "258355a9fe163630dae8feef5db118a2c0b6cff6077d718b99b7e17dfa20eb20",
    "before": [
      "#unit-2",
      "#n-3",
      "#build"
    ],
    "after": [
      "#unit-3",
      "#build"
    ]
  },
  {
    "title": "信息分拣站：事实还是观点",
    "htmlSha256": "9eaceabb00c27b3bd6a9650c84614f76e66a3c1ef8565268c671319d818a3813",
    "sourceSha256": "6829991db654e6d3a9e9ee23d5b3e91b57632c44b1845e474445690b7aa04d1e",
    "before": [
      "#sentence-2",
      "#judge-fact"
    ],
    "after": [
      "#judge-opinion"
    ]
  },
  {
    "title": "证据放大镜：那句话起了什么作用",
    "htmlSha256": "b98cd1549165524d168795cfd5ae3fef291b972cdfa5882f8e1a816d09ba45e6",
    "sourceSha256": "9c77aadbe7889f38a66996265405bb008cfa13d22814a5c5082e2a043fda7bf9",
    "before": [
      "#sen-1"
    ],
    "after": [
      "#sen-2"
    ]
  },
  {
    "title": "分类游戏：句子送进哪只箱子",
    "htmlSha256": "d1ba8c7f296cba37328d5f2dfae46e6d91a4817f03e7a288a001faa759bfe74e",
    "sourceSha256": "cc95f8a1d68a92e8cfbd1fb51011408eb0a28bfcd321419368f304ff3a07f8bd",
    "before": [
      "#actual-control",
      "#card2-fact"
    ],
    "after": [
      "#card2-opinion"
    ]
  },
  {
    "title": "看证据：一句话的两种身份",
    "htmlSha256": "7106e1f622492eea7dde826767b829ab053f8bb51be29908f373422234060f23",
    "sourceSha256": "33e12c44f59f62ee2c1d1a30dadeb6805af18a3aa378ef1403da3ca29a47ec19",
    "before": [
      "#step2"
    ],
    "after": [
      "#step3"
    ]
  }
];

it('formal adapters refuse unknown programs and preserve explicit existing APIs', () => {
  for (const html of ['', '<script>window.getState=()=>({position:1});</script>',
    '<script>window.miraActivityCheckpoint={version:2};</script>', '<button>Move</button>'])
    expect(patchFormalActivityCheckpointAdapters(html)).toBe(html);
});

describe.skipIf(process.env.FORMAL_INSPECTION_BROWSER !== '1')('reviewed formal games restore real domains', () => {
  let browser: Browser, server: Server, origin: string;
  const documents = new Map<string,string>();
  beforeAll(async () => {
    const inventoryPath=process.env.MIRA_ACTIVITY_CHECKPOINT_INVENTORY;
    if(!inventoryPath)throw new Error('MIRA_ACTIVITY_CHECKPOINT_INVENTORY must reference the private verified active inventory');
    const inventory=JSON.parse(readFileSync(inventoryPath,'utf8'));
    const formal=inventory.courses.filter((c:{scope:string})=>c.scope==='formal').flatMap((c:{activities:unknown[]})=>c.activities);
    expect(formal).toHaveLength(CASES.length);
    for(const item of CASES){
      const activity=formal.find((a:{htmlSha256:string})=>a.htmlSha256===item.htmlSha256);
      if(!activity)throw new Error('Reviewed formal source missing: '+item.title);
      const html=readFileSync(activity.htmlPath,'utf8');
      const patched=patchFormalActivityCheckpointAdapters(html);
      expect(patched,item.title).not.toBe(html);
      expect(patchFormalActivityCheckpointAdapters(patched)).toBe(patched);
      expect(patchFormalActivityCheckpointAdapters(html+html)).toBe(html+html);
      const source=inventory.scripts.find((s:{sha256:string})=>s.sha256===item.sourceSha256);
      const script=readFileSync(source.path,'utf8');
      expect(patchFormalActivityCheckpointAdapters(html.replace(script,script+'/* unreviewed source */'))).toBe(
        html.replace(script,script+'/* unreviewed source */'));
      const scaffold='<script>Math.random=()=>0.05;window.checkpointCalls=[];window.miraNarrate=(...args)=>{checkpointCalls.push(args);return true;};</script>';
      documents.set(item.htmlSha256,patched.replace(/<head\b[^>]*>/i,match=>match+scaffold));
    }
    server=createServer((request,response)=>{
      const key=new URL(request.url||'/',origin||'http://localhost').pathname.split('/').pop()||'';
      const html=documents.get(key);
      const content=html?'<html><body style="margin:0"><iframe sandbox="allow-scripts allow-forms" style="width:1200px;height:900px;border:0" srcdoc="'
        +html.replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;')+'"></iframe></body></html>':'<p>Course directory</p>';
      response.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store'});response.end(content);
    });
    await new Promise<void>(done=>server.listen(0,'127.0.0.1',done));
    origin='http://127.0.0.1:'+(server.address() as {port:number}).port;
    browser=await chromium.launch({executablePath:process.env.MIRA_FORMAL_QA_BROWSER_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  },30000);
  afterAll(async()=>{await browser?.close();server?.closeAllConnections();await new Promise<void>(done=>server?server.close(()=>done()):done());},30000);
  async function frameFor(page:Page):Promise<Frame>{
    const frame=(await(await page.locator('iframe').elementHandle())!.contentFrame())!;
    await frame.waitForFunction(()=>!!(window as unknown as CheckpointWindow).miraActivityCheckpoint,undefined,{timeout:15000});
    return frame;
  }
  async function capture(frame:Frame){return frame.evaluate(()=>(window as unknown as CheckpointWindow).miraActivityCheckpoint.capture());}
  async function restore(frame:Frame,snapshot:Snapshot){
    const result=await frame.evaluate(value=>{const w=window as unknown as CheckpointWindow;w.checkpointCalls=[];return w.miraActivityCheckpoint.restore(value);},snapshot);
    expect(result).toBe(true);
    expect(await frame.evaluate(()=>(window as unknown as CheckpointWindow).checkpointCalls)).toEqual([]);
  }
  async function act(frame:Frame,actions:Action[]){
    for(const action of actions){
      if(typeof action==='string')await frame.locator(action).click();
      else if(action.wait)await frame.waitForTimeout(action.wait);
      else{const locator=action.text?frame.locator(action.selector!).filter({hasText:new RegExp('^'+action.text+'$')}):frame.locator(action.selector!);
        if(action.press)await locator.press(action.press);else await locator.click();}
    }
  }
  for(const item of CASES)it(item.title+' — full refresh, reentry and continued play',async()=>{
    const page=await browser.newPage({viewport:{width:1280,height:960}});
    page.setDefaultTimeout(5000);
    try{
      await page.route('**/*',async route=>{
        const url=route.request().url();
        if(url.startsWith(origin+'/'))return route.continue();
        if(url==='https://unpkg.com/three@0.160.0/build/three.module.js')return route.fulfill({
          path:resolve(process.cwd(),'public/vendor/three/0.160.0/three.module.js'),contentType:'text/javascript',headers:{'access-control-allow-origin':'*'}});
        if(url==='https://unpkg.com/three@0.160.0/examples/jsm/controls/OrbitControls.js'){
          const path=process.env.MIRA_FORMAL_ORBIT_CONTROLS_PATH;if(!path)throw new Error('Provide the official r160 OrbitControls source for offline 3D inspection');
          return route.fulfill({path,contentType:'text/javascript',headers:{'access-control-allow-origin':'*'}});
        }
        return route.abort();
      });
      const url=origin+'/activity/'+item.htmlSha256;
      await page.goto(url);let frame=await frameFor(page);
      const initial=await capture(frame);
      await act(frame,item.before);
      const saved=await capture(frame);
      expect(saved).not.toEqual(initial);
      if(item.title==='点口形,看它读什么')expect((saved.bindings as {state:{currentMouth:string}}).state.currentMouth).toBe('round');
      expect(JSON.stringify(saved).length).toBeLessThan(60*1024);
      await page.reload();frame=await frameFor(page);
      await restore(frame,saved);expect(await capture(frame)).toEqual(saved);
      await page.goto(origin+'/directory');await page.goto(url);frame=await frameFor(page);
      await restore(frame,saved);expect(await capture(frame)).toEqual(saved);
      if(item.title==='3D分块塔：拼出目标分数')expect((saved.bindings as {selectedCube:number}).selectedCube).toBe(1);
      if(item.title==='3D倒水：3杯2/5升是多少？'){
        const before=(saved.bindings as {state:{progress:number}}).state.progress;
        expect(before).toBeGreaterThan(0);expect(before).toBeLessThan(1);
        await frame.locator('#pour').click();await frame.waitForTimeout(100);
        expect(((await capture(frame)).bindings as {state:{progress:number}}).state.progress).toBeGreaterThan(before);
        await frame.waitForTimeout(1500);
        expect(((await capture(frame)).bindings as {state:{progress:number}}).state.progress).toBe(1);
      }
      await act(frame,item.after);
      expect((await capture(frame)).bindings).not.toEqual(saved.bindings);
      const malformed=structuredClone(saved);malformed.schemaVersion='unreviewed';
      const previous=await capture(frame);
      expect(await frame.evaluate(value=>(window as unknown as CheckpointWindow).miraActivityCheckpoint.restore(value),malformed)).toBe(false);
      expect(await capture(frame)).toEqual(previous);
    }finally{await page.close();}
  },40000);
});
