import { afterAll,beforeAll,describe,expect,it } from 'vitest';
import { readFileSync } from 'node:fs';
import { chromium,type Browser,type Frame,type Page } from 'playwright-core';
import { patchCustomActivityCheckpointAdapters } from '@/lib/mira/activity-checkpoint-custom-adapters';
import { ACTIVITY_CHECKPOINT_ARCHIVE_RUNTIME } from '@/lib/mira/activity-checkpoint-archive';
import { CHECKPOINT_VALUE_CODEC } from '@/lib/mira/activity-checkpoint-common-adapters';

type Snapshot={schemaVersion:string;bindings:unknown;view:unknown};
type RuntimeWindow=Window&{miraActivityCheckpoint:{capture():Snapshot;restore(s:unknown):boolean;begin?():boolean};checkpointCalls:string[]};
type Activity={sceneTitle:string;htmlPath:string;htmlSha256:string};
const decodeDomain=new Function(CHECKPOINT_VALUE_CODEC+ACTIVITY_CHECKPOINT_ARCHIVE_RUNTIME+`
  return bindings=>{const value=checkpointDecode(bindings);return Object.hasOwn(value,'checkpointArchive')
    ?checkpointArchiveDecode(value.checkpointArchive):value;};
`)() as (bindings:unknown)=>unknown;
const path=process.env.MIRA_ACTIVITY_CHECKPOINT_INVENTORY;
const inventory:{courses:{title:string;activities:Activity[]}[]}=path?JSON.parse(readFileSync(path,'utf8')):{courses:[]};
const cases=inventory.courses.flatMap(c=>c.activities.map(a=>({...a,course:c.title}))).filter(a=>{
  const patched=patchCustomActivityCheckpointAdapters(readFileSync(a.htmlPath,'utf8'));
  return patched.includes('mira-activity-checkpoint-adapter:reviewed-profile:v1');
}).filter((a,i,all)=>all.findIndex(b=>b.htmlSha256===a.htmlSha256)===i);
type BusinessAction=string|{ready:string}|{selector:string;viewBox:{x:number;y:number;width:number;height:number}};
type BusinessCase={title:string;htmlSha256:string;before:BusinessAction[];after:BusinessAction[]};
const BUSINESS_CASES:BusinessCase[]=[
  {
    "title": "自己搭一组三拼音节",
    "htmlSha256": "c7008a2ade61c7a8d3cd4c31c932e55507f3c09d8a8c74c10890ffbdc54338a0",
    "before": [
      "[data-piece='g']",
      ".slot-box"
    ],
    "after": [
      "#undo-btn"
    ]
  },
  {
    "title": "编两串自己的声音",
    "htmlSha256": "ffc4472831cae411af8d227ed7de48cb3060e05ae5275f9f893cfe4c0765cf3e",
    "before": [
      "[data-word]",
      "button[data-row='0'][data-slot='0']"
    ],
    "after": [
      "#undoBtn"
    ]
  },
  {
    "title": "把轮船的题签排清楚",
    "htmlSha256": "304dbfc11de15f5b1b9aedbe98076bbada29eea21709847625d88b877205bea6",
    "before": [
      "#tray-0",
      "#board"
    ],
    "after": [
      "#right"
    ]
  },
  {
    "title": "布置一幅自己的家乡图",
    "htmlSha256": "609869f68890171555ce7a5ff5d48baec79414e16e512008f1ef416f0cdbcdc5",
    "before": [
      "#bgForest",
      "#paletteCloud"
    ],
    "after": [
      "#moveRightBtn"
    ]
  },
  {
    "title": "把图里的小伙伴安置好",
    "htmlSha256": "c289ac707f5fe0e41d574801bd3feda98355df1181f39eef4408a12468746b30",
    "before": [
      "#tray-cloud",
      "[data-region='sky']"
    ],
    "after": [
      "#undo"
    ]
  },
  {
    "title": "形状朋友回家",
    "htmlSha256": "5d3cd01d8f0a15ae1e826d5691a1db54499841cf589bd83d90ed667dca8d2cbd",
    "before": [
      "#tapChoices [data-shape=\"sphere\"]"
    ],
    "after": [
      "#next"
    ]
  },
  {
    "title": "生活里找一找",
    "htmlSha256": "9714db4aba7dc8ea25bd656008c4ad64641ed3bc7c64db1f814c4db51789b559",
    "before": [
      "#node1"
    ],
    "after": [
      "#node2"
    ]
  },
  {
    "title": "让纸偶说对自己的话",
    "htmlSha256": "7c581cb6f8bd73338da161aae0db7bbaad877a92dad8c7a10e373cf5f5e02391",
    "before": [
      "[data-actor='alex']"
    ],
    "after": [
      "[data-actor='lily']"
    ]
  },
  {
    "title": "排演我们自己的见面戏",
    "htmlSha256": "cb4dc100855675b733d09b8af890d04073b671ffe593653e118174b7c51e8a8a",
    "before": [
      "[data-context='morning']",
      "#try",
      "[data-actor='alex']"
    ],
    "after": [
      "[data-actor='lily']"
    ]
  },
  {
    "title": "把问候传给朋友",
    "htmlSha256": "9e9fea6f1c8b88e398dcdc94ad6dc3ccc56726512c3f14e14c48d1fda2d3d26c",
    "before": [
      "#alex"
    ],
    "after": [
      "#flower",
      "#lily"
    ]
  },
  {
    "title": "修好小对话",
    "htmlSha256": "b9a23761d1bf479b2100a884b23db9c8151464b39ae8db8ec857f443aeab161d",
    "before": [
      "#choiceTray button"
    ],
    "after": [
      "#choiceTray button >> nth=-1"
    ]
  },
  {
    "title": "见面还是告别",
    "htmlSha256": "9d2e9ebe5cf285bad7a72a63993155c6021b203a1fb8833ed659904d5a9cb91d",
    "before": [
      "#approach",
      "[data-sound='hello']"
    ],
    "after": [
      "#leave"
    ]
  },
  {
    "title": "记住朋友的声音",
    "htmlSha256": "85d2b309bb580a7e4eb2c73f840483537c3366d26b4f7e1d8d5003c11813ffe1",
    "before": [
      ".sound-wave[data-person=\"alex\"]",
      "#alex"
    ],
    "after": [
      ".sound-wave[data-person=\"lily\"]",
      "#lily"
    ]
  },
  {
    "title": "编一段小对话",
    "htmlSha256": "08a7cb39f6399f5b0cbad8b083f3d2c1f4f647fe4729a336f249d2b4c4f404cd",
    "before": [
      "[data-sound='hello']",
      "#add"
    ],
    "after": [
      "[data-sound='hi']",
      "#add"
    ]
  },
  {
    "title": "问一问，认识朋友",
    "htmlSha256": "159c0aecc0d0142acf1b0aa8c4e493b6de3a1f0277bcc28d6892f117dfa31850",
    "before": [
      "[data-person='alex']",
      "[data-question-slot='2']",
      "#ask"
    ],
    "after": [
      "[data-person='lily']"
    ]
  },
  {
    "title": "换个时候，再来问候",
    "htmlSha256": "dfff5c3318e9adf67ec48b309cf318a4078050e52c9c49563bf368a4c43d1c75",
    "before": [
      "[data-time='noon']",
      "[data-greeting-slot='0']",
      "#run"
    ],
    "after": [
      "[data-time='night']"
    ]
  },
  {
    "title": "我的观察镜头",
    "htmlSha256": "f8deaef9c2e2a172b4d2cb06a42d61234419ea43bec40471cd4be01e60f79b59",
    "before": [
      "#start",
      "#in"
    ],
    "after": [
      "#out"
    ]
  },
  {
    "title": "植物线索侦探",
    "htmlSha256": "a940bf186aec6b02f2264558ba00283e2215c13960a1c6425d2d2f6b8666910c",
    "before": [
      "#start",
      "#colour"
    ],
    "after": [
      "#shape"
    ]
  },
  {
    "title": "做我的观察卡",
    "htmlSha256": "f32ede07fccfe9f1140e8c1a369936f776d56e5e6a83bacef69572671b4fbce3",
    "before": [
      "#start",
      "[data-plant]",
      "#source"
    ],
    "after": [
      "#dot"
    ]
  },
  {
    "title": "我来出植物谜题",
    "htmlSha256": "23d46bd5255bf6aff2a3b685a0328ced8fcc869aeb94a56183008567e4d9ccdd",
    "before": [
      "#start",
      "[data-plant]",
      "[data-clue]"
    ],
    "after": [
      "[data-clue] >> nth=-1"
    ]
  },
  {
    "title": "用证据检查我们的脚印猜想",
    "htmlSha256": "2775cffd87e1d2802d8d2373e67262c4b6cdc4c72722252986122aa18cda4a99",
    "before": [
      "#replay",
      {
        "selector": "#world svg",
        "viewBox": {
          "x": 510,
          "y": 322,
          "width": 720,
          "height": 480
        }
      },
      "#tools button"
    ],
    "after": [
      "#next"
    ]
  },
  {
    "title": "新问题要选合适的方法",
    "htmlSha256": "8633bf1a982f9da4fbdc399d2f207b30056b24f5b5c899e3268d8f1a3ee4d845",
    "before": [
      "#replay",
      "#tool-mag"
    ],
    "after": [
      "#tool-ruler"
    ]
  },
  {
    "title": "和伙伴完成一次好习惯挑战",
    "htmlSha256": "7cfb15621286e79aa6ec190e9d579c1f6c75638a60e6f1316ab300421c13fb85",
    "before": [
      "#replay",
      "#teacher",
      "#open-box"
    ],
    "after": [
      "#undo-header"
    ]
  },
  {
    "title": "推一推，看看怎样回来",
    "htmlSha256": "d0edf1e738d88bfeabd9ada6b040a6214d8f3111150815152a81f12709ab290d",
    "before": [
      "#replay",
      "#choices button:first-child",
      "#pushLeft"
    ],
    "after": [
      "#release",
      {
        "ready": "html[data-ready='true']"
      }
    ]
  },
  {
    "title": "装一装，再推一推",
    "htmlSha256": "e0ca67a415a9f0f70b11e78d6903a9d95e7aacaa71e1d10c452d3ab598d2b66e",
    "before": [
      "#replay",
      "#placeBottom",
      "#fix",
      "#faceSmile",
      "#close",
      "#pushRight"
    ],
    "after": [
      "#release",
      {
        "ready": "html[data-ready='true']"
      }
    ]
  },
  {
    "title": "先试钓，再找线索",
    "htmlSha256": "59023a4e6975b29736ce14030e31d3fad1d949a91ae8853229702e2baadc9cde",
    "before": [
      "#replay",
      "[data-fish]",
      "#lift"
    ],
    "after": [
      "[data-fish] >> nth=-1",
      "#lift"
    ]
  },
  {
    "title": "修好一条钓不起来的鱼",
    "htmlSha256": "32addd6759fcb30aad581617d68d83ab951349ddaab8c118b2d08c88c1b88924",
    "before": [
      "#replay",
      "[data-part]",
      "#attach",
      "#test"
    ],
    "after": [
      "#remove"
    ]
  },
  {
    "title": "隔着杯壁取出回形针",
    "htmlSha256": "9d9e11183fe96f096d16f7028ba7326db42ada884f63b909b24b8756c1b16b33",
    "before": [
      "#replay",
      "#magnetChoice",
      "#right"
    ],
    "after": [
      "#left"
    ]
  },
  {
    "title": "把问候传给朋友",
    "htmlSha256": "667a1a8efc3526db37a15e6b5fc2f75b56fd3db72e1cd116914ab715d27ec08f",
    "before": [
      "#alex"
    ],
    "after": [
      "#lily"
    ]
  },
  {
    "title": "修好小对话",
    "htmlSha256": "49bf489cdeabbc7aaf6f0dc13f1288a4f238c1495413e3fa339c10816f3fdb20",
    "before": [
      "#seg_ben",
      "#slot-0"
    ],
    "after": [
      "#seg_lily",
      "#slot-1"
    ]
  },
  {
    "title": "见面还是告别",
    "htmlSha256": "2b3e7c1da3dc8ef88913f387fe56d5797c47660a20648723e528cc9968fb8060",
    "before": [
      "#start",
      "#alex",
      ".destination[data-x='0.64']"
    ],
    "after": [
      "#alex",
      ".destination[data-x='0.12']"
    ]
  },
  {
    "title": "记住朋友的声音",
    "htmlSha256": "fd188f194ef6035941b2c11b8e540f90744595e7a886f40e293966ae5fb5fdf4",
    "before": [
      "#start",
      "#cards [data-index='0']"
    ],
    "after": [
      "#cards [data-index='1']"
    ]
  },
  {
    "title": "编一段小对话",
    "htmlSha256": "5bb8ba2a663891fb3f4e39363093d2859f9b3b65bc95f87aed927cf5badf2d9c",
    "before": [
      "[data-phrase='hello']",
      "#add"
    ],
    "after": [
      "[data-role='lily']",
      "[data-phrase='hi']",
      "#add"
    ]
  },
  {
    "title": "把问候传给朋友",
    "htmlSha256": "a91751eb00e45f981de7c43061d23180a24fe02aefd1832afca01e9517f73198",
    "before": [
      "#alex"
    ],
    "after": [
      "#flower",
      "#lily"
    ]
  },
  {
    "title": "修好小对话",
    "htmlSha256": "509f4873f0671eaed72f293202157357ac7a2afb30028c121e3224bb6dbdf79f",
    "before": [
      "#choiceTray button"
    ],
    "after": [
      "#choiceTray button >> nth=-1"
    ]
  },
  {
    "title": "先试钓，再找线索",
    "htmlSha256": "d09df128e9ce347efef10d13c44fbe97ee341d08ed3d7d33812717c414f470b2",
    "before": [
      "#replay",
      "[data-fish]",
      "#lift"
    ],
    "after": [
      "[data-fish] >> nth=-1",
      "#lift"
    ]
  },
  {
    "title": "修好一条钓不起来的鱼",
    "htmlSha256": "80dcd8aaccc0d6f9e2eda195ad5068903b45a8376216b6d2a142f8b907e68a20",
    "before": [
      "#replay",
      "[data-part]",
      "#attach",
      "#test"
    ],
    "after": [
      "#remove"
    ]
  },
  {
    "title": "隔着杯壁取出回形针",
    "htmlSha256": "a9618f16898a986a9491569cf90f6f18cb2b66935bbfac3107e87e209b57f308",
    "before": [
      "#replay",
      "#magnetChoice",
      "#right"
    ],
    "after": [
      "#left"
    ]
  },
  {
    "title": "模型摆一摆",
    "htmlSha256": "2f8f29543d4bd75e09dcd5fe755b4a2f23eb88f163d3b5a64ed8ef11719d2243",
    "before": [
      "#modelButtons [data-shape='sphere']",
      "#next",
      "#modelButtons [data-shape='cylinder']",
      "#move",
      "#turn",
      "#turn"
    ],
    "after": [
      "#next",
      "#modelButtons [data-shape='cuboid']",
      "#move"
    ]
  }
];
const selected=process.env.MIRA_CHECKPOINT_CASE_FILTER;

describe.skipIf(process.env.FORMAL_INSPECTION_BROWSER!=='1'||!path)('reviewed custom lexical profiles',()=>{
  let browser:Browser;
  beforeAll(async()=>{browser=await chromium.launch({executablePath:process.env.MIRA_FORMAL_QA_BROWSER_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});},60_000);
  afterAll(async()=>{await browser?.close();},60_000);
  const capture=(frame:Frame)=>frame.evaluate(()=>(window as unknown as RuntimeWindow).miraActivityCheckpoint.capture());
  async function mount(page:Page,html:string){
    const media=`<script id="mira-pre-recorded-audio">window.checkpointCalls=[];window.miraCancelNarration=()=>true;window.miraNarrate=cueId=>{checkpointCalls.push(cueId);queueMicrotask(()=>{dispatchEvent(new CustomEvent('mira-narration-state',{detail:{cueId,status:'playing'}}));queueMicrotask(()=>dispatchEvent(new CustomEvent('mira-narration-state',{detail:{cueId,status:'ready'}})));});return true;};</script>`;
    const isolated=patchCustomActivityCheckpointAdapters(html).replace(/<script\b[^>]*\bid=["']mira-pre-recorded-audio["'][^>]*>[\s\S]*?<\/script\s*>/i,media);
    await page.setContent('<iframe id="game" sandbox="allow-scripts" style="width:1100px;height:820px;border:0"></iframe>');
    await page.locator('#game').evaluate((el,value)=>{(el as HTMLIFrameElement).srcdoc=value;},isolated);
    const frame=(await (await page.locator('#game').elementHandle())!.contentFrame())!;
    await frame.waitForFunction(()=>!!(window as unknown as RuntimeWindow).miraActivityCheckpoint,{},{timeout:15_000});
    return frame;
  }
  const visible=(page:Page)=>page.locator('#game').evaluate(el=>(el as HTMLIFrameElement).contentWindow!.postMessage({type:'MIRA_NARRATION_VISIBILITY',visible:true},'*'));
  async function act(frame:Frame,selectors:BusinessAction[]){for(const action of selectors){
    if(typeof action==='string')await frame.locator(action).first().click();
    else if('ready' in action)await frame.locator(action.ready).waitFor({state:'attached',timeout:10_000});
    else{
      const locator=frame.locator(action.selector).first(),box=(await locator.boundingBox())!;
      const view=action.viewBox,scale=Math.min(box.width/view.width,box.height/view.height);
      await locator.click({position:{x:(box.width-view.width*scale)/2+view.x*scale,y:(box.height-view.height*scale)/2+view.y*scale}});
    }
    await frame.evaluate(()=>new Promise(resolve=>setTimeout(resolve,25)));
  }}

  it.each(BUSINESS_CASES.filter(c=>!selected||new RegExp(selected).test(c.title)))('$title retains real child work and accepts the next action',async c=>{
    const activity=cases.find(a=>a.htmlSha256===c.htmlSha256);expect(activity).toBeTruthy();
    const html=readFileSync(activity!.htmlPath,'utf8');
    const page=await browser.newPage({viewport:{width:1200,height:900}});
    const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
    page.setDefaultTimeout(4000);await page.route('**/*',route=>route.abort());
    try{
      let frame=await mount(page,html);await visible(page);
      await frame.evaluate(()=>(window as unknown as RuntimeWindow).miraActivityCheckpoint.begin?.());
      await frame.evaluate(()=>new Promise(resolve=>setTimeout(resolve,30)));
      const initial=await capture(frame);await act(frame,c.before);
      const saved=await capture(frame);expect(decodeDomain(saved.bindings)).not.toEqual(decodeDomain(initial.bindings));
      for(let repeat=0;repeat<2;repeat++){
        frame=await mount(page,html);
        expect(await frame.evaluate(s=>(window as unknown as RuntimeWindow).miraActivityCheckpoint.restore(s),saved)).toBe(true);
        await visible(page);await frame.evaluate(()=>new Promise(resolve=>setTimeout(resolve,35)));
        expect(decodeDomain((await capture(frame)).bindings)).toEqual(decodeDomain(saved.bindings));
      }
      await act(frame,c.after);
      expect(decodeDomain((await capture(frame)).bindings)).not.toEqual(decodeDomain(saved.bindings));
      expect(errors).toEqual([]);
    }finally{await page.close();}
  },40_000);

  it.each(cases.filter(a=>!selected||new RegExp(selected).test(`${a.course}/${a.sceneTitle}`)))('$course / $sceneTitle hydrates quietly into two fresh documents',async a=>{
    const page=await browser.newPage({viewport:{width:1200,height:900}});
    const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
    page.setDefaultTimeout(5000);await page.route('**/*',route=>route.abort());
    try{
      const html=readFileSync(a.htmlPath,'utf8');let frame=await mount(page,html);
      await visible(page);await frame.evaluate(()=>(window as unknown as RuntimeWindow).miraActivityCheckpoint.begin?.());
      // Let original audio callbacks commit; the mock replaces only transport,
      // never the author's domain transitions, answer logic or gate handlers.
      await frame.evaluate(()=>new Promise(resolve=>setTimeout(resolve,25)));
      const saved=await capture(frame);
      for(let repeat=0;repeat<2;repeat++){
        frame=await mount(page,html);
        const before=await frame.evaluate(()=>(window as unknown as RuntimeWindow).checkpointCalls.length);
        expect(await frame.evaluate(s=>(window as unknown as RuntimeWindow).miraActivityCheckpoint.restore(s),saved)).toBe(true);
        await visible(page);
        await frame.evaluate(()=>new Promise(resolve=>setTimeout(resolve,35)));
        expect(decodeDomain((await capture(frame)).bindings)).toEqual(decodeDomain(saved.bindings));
        expect(await frame.evaluate(()=>(window as unknown as RuntimeWindow).checkpointCalls.length)).toBe(before);
        const rejected={...saved,schemaVersion:'unknown.program.v9'};
        expect(await frame.evaluate(s=>(window as unknown as RuntimeWindow).miraActivityCheckpoint.restore(s),rejected)).toBe(false);
        expect(decodeDomain((await capture(frame)).bindings)).toEqual(decodeDomain(saved.bindings));
      }
      expect(errors).toEqual([]);
    }finally{await page.close();}
  },40_000);
});
