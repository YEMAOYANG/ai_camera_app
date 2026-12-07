import { describe, expect, it } from 'vitest';
import { chromium } from 'playwright-core';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { classroomControlCss } from '../../lib/ui/classroom-controls';

type File = { path: string; text: string };
type Hooks = { onResolve: (o: object, f: (a: { path: string }) => unknown) => void;
  onLoad: (o: object, f: (a: { path: string }) => object) => void };

describe.skipIf(process.env.FORMAL_INSPECTION_BROWSER !== '1')('nested fixed picture quiz', () => {
  it('keeps actual picture tracks separate and scrolls every control above the footer', async () => {
    const require = createRequire(import.meta.url);
    const { build } = createRequire(require.resolve('tsx'))('esbuild');
    const mocks: Record<string, string> = {
      '@/lib/store': `const s={stage:{id:'fixture',fixedTextbook:true},currentSceneId:'quiz',scenes:[]};export const useStageStore=f=>f(s);useStageStore.getState=()=>s;`,
      '@/lib/contexts/mira-student-runtime-context': `export const useMiraStudentRuntimeEvents=()=>null;`,
      '@/lib/hooks/use-i18n': `export const useI18n=()=>({t:k=>k,locale:'zh-CN'});`,
    };
    const bundle = await build({ stdin: { resolveDir: process.cwd(), loader: 'tsx', contents: `
import React from 'react';import {createRoot} from 'react-dom/client';
import {FixedTextbookQuiz} from './components/scene-renderers/fixed-textbook-quiz';
const picture=(w,h,label)=>'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'"><rect x="2" y="2" width="'+(w-4)+'" height="'+(h-4)+'" rx="12" fill="#fff3d6" stroke="#386b58" stroke-width="4"/><text x="50%" y="62%" text-anchor="middle" font-family="sans-serif" font-size="'+Math.round(h*.45)+'" fill="#244c40">'+label+'</text></svg>');
const root=createRoot(document.querySelector('#app'));
window.mount=(width,count,hasScene)=>{
 const questions=['one','two'].map(id=>({id,type:'single',question:'听题，再看图选择。',
   questionAudioUrl:'/api/classroom-media/fixture/audio/question.wav',
   visual:hasScene?{kind:'image',src:picture(700,395,'◇  ?  ◇'),alt:'reference'}:undefined,
   options:Array.from({length:count},(_,i)=>({value:String(i),label:'choice '+i})),
   optionVisuals:Object.fromEntries(Array.from({length:count},(_,i)=>[String(i),{kind:'image',src:picture(142,98,String(i+1)),alt:'picture '+i}]))}));
 window.posts=[];window.fetch=async(_url,init)=>{
   if(init?.method==='POST'){
     const data=JSON.parse(init.body);window.posts.push(data);
     return {ok:true,json:async()=>({ok:true,result:{results:questions.map(q=>({questionId:q.id,response:data.answers[q.id],correct:true,correctAnswer:data.answers[q.id],explanation:'已记录这次选择',feedback:{text:'已记录这次选择',visual:{kind:'image',src:picture(700,395,'✓'),alt:'feedback picture'}}}))}})};
   }
   return {ok:true,json:async()=>({ok:true})};
 };
 root.render(<div data-mira-classroom-root style={{height:'100%',display:'flex',overflow:'hidden'}}>
   <main data-mira-student-quiz data-mira-playback-shell='storybook' style={{width,flex:'none',height:'100%',display:'flex',flexDirection:'column',overflow:'hidden'}}>
     <header style={{height:48,flex:'none'}}>Picture question</header>
     <div data-mira-canvas-surround style={{flex:1,minHeight:0,padding:4,overflow:'hidden'}}>
       <FixedTextbookQuiz key={width+':'+count+':'+hasScene+':'+Date.now()} questions={questions}/>
     </div>
     <div data-mira-chrome='discussion' style={{height:105,flex:'none'}}><div data-mira-roundtable-layout='standard' style={{height:105}}>
       <div data-mira-chrome='playback-controls' style={{height:48}}>Original playback controls</div><div>Teacher area</div>
     </div></div>
   </main><aside data-mira-chrome='chat' style={{flex:1,minWidth:0}}>Chat</aside>
 </div>);
};` }, bundle: true, write: false, outfile: 'nested-quiz.js', format: 'iife', platform: 'browser',
      logLevel: 'silent', define: { 'process.env.NODE_ENV': '"test"' }, plugins: [{ name: 'context-only-mocks', setup(b: Hooks) {
        b.onResolve({ filter: /^@\// }, a => mocks[a.path] ? { path: a.path, namespace: 'fixture' } : undefined);
        b.onLoad({ filter: /.*/, namespace: 'fixture' }, a => ({ contents: mocks[a.path], loader: 'js' }));
      } }] });
    const tw = require('tailwindcss');
    const compiled = await tw.compile(readFileSync(join(dirname(require.resolve('tailwindcss/package.json')), 'index.css'), 'utf8'));
    const source = ['fixed-textbook-quiz.tsx', 'quiz-picture.tsx', 'quiz-reference-picture.tsx']
      .map(f => readFileSync('components/scene-renderers/' + f, 'utf8')).join('\n')
      + readFileSync('components/audio/question-narration.tsx', 'utf8');
    const css = compiled.build([...new Set(source.split(/[\s'"`{}(),]+/))])
      + bundle.outputFiles.find((f: File) => f.path.endsWith('.css')).text
      + readFileSync('app/mira-student-orbit.css', 'utf8') + classroomControlCss()
      + 'html,body,#app{height:100%;width:100%;margin:0}*{box-sizing:border-box}';
    const js = bundle.outputFiles.find((f: File) => f.path.endsWith('.js')).text;
    const browser = await chromium.launch({ executablePath: process.env.MIRA_FORMAL_QA_BROWSER_PATH
      || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 640, height: 360 }, hasTouch: true });
      const wav=Buffer.alloc(1004);wav.write('RIFF');wav.writeUInt32LE(996,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(24000,24);wav.writeUInt32LE(48000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(960,40);
      await page.route('http://quiz.test/**', route=>route.fulfill(route.request().url().endsWith('.wav')
        ? {status:200,contentType:'audio/wav',body:wav} : {status:200,contentType:'text/html',body:'<html data-mira-student-theme="storybook"><body><div id="app"></div></body></html>'}));
      await page.setContent('<style>html,body{margin:0;width:100%;height:100%;overflow:hidden}</style><div style="height:60px">Student Web</div><iframe class="textbook-classroom-frame" src="http://quiz.test/native" style="display:block;border:0;width:640px;height:300px"></iframe>', { waitUntil: 'load' });
      const native = page.frames()[1];
      await native.addStyleTag({ content: css });
      await native.addScriptTag({ content: js });
      expect(await page.evaluate(() => [innerWidth, innerHeight])).toEqual([640, 360]);
      expect(await native.evaluate(() => [innerWidth, innerHeight])).toEqual([640, 300]);

      const reachable = async (selector: string) => {
        const node = native.locator(selector);
        await node.scrollIntoViewIfNeeded();
        const measured = await node.evaluate(el => {
          const r = el.getBoundingClientRect();
          let left = 0, top = 0, right = innerWidth, bottom = innerHeight;
          for (let p = el.parentElement; p; p = p.parentElement) {
            const s = getComputedStyle(p), b = p.getBoundingClientRect();
            if (/auto|scroll|hidden|clip/.test(s.overflowX)) { left = Math.max(left, b.left + p.clientLeft); right = Math.min(right, b.left + p.clientLeft + p.clientWidth); }
            if (/auto|scroll|hidden|clip/.test(s.overflowY)) { top = Math.max(top, b.top + p.clientTop); bottom = Math.min(bottom, b.top + p.clientTop + p.clientHeight); }
          }
          const points = [0.2, .5, .8].flatMap(x => [0.2, .5, .8].map(y => ({x:r.x+r.width*x,y:r.y+r.height*y})));
          const hits = points.every(p => {const hit=document.elementFromPoint(p.x,p.y);return !!hit&&(hit===el||el.contains(hit));});
          return { box: r.toJSON(), visible: {width:Math.max(0,Math.min(right,r.right)-Math.max(left,r.left)),height:Math.max(0,Math.min(bottom,r.bottom)-Math.max(top,r.top))},hits,points };
        });
        expect(measured.visible.width, JSON.stringify(measured)).toBeGreaterThanOrEqual(44);
        expect(measured.visible.height, JSON.stringify(measured)).toBeGreaterThanOrEqual(44);
        expect(measured.hits, JSON.stringify(measured)).toBe(true);
        for (const point of measured.points) expect(await page.evaluate(p => document.elementFromPoint(p.x,p.y+60)?.tagName, point)).toBe('IFRAME');
      };

      for (const width of [320, 448]) for (const count of [3, 2]) for (const hasScene of [true, false]) {
        await native.evaluate(({width,count,hasScene}) => (window as unknown as {mount:(w:number,c:number,s:boolean)=>void}).mount(width,count,hasScene), {width,count,hasScene});
        await native.locator('[role=radio]').last().waitFor();
        await native.locator('button[aria-label$="第 1 题"]').waitFor();
        const fieldset = native.locator('fieldset');
        const questionScroll = native.locator('section[aria-label="课堂练习"]');
        expect(await questionScroll.evaluate(el=>getComputedStyle(el).overflowY)).toBe('auto');
        await questionScroll.evaluate(el=>{el.scrollTop=0});
        await page.mouse.move(width/2, 60+100);
        await page.mouse.wheel(0,120);
        await expect.poll(()=>questionScroll.evaluate(el=>el.scrollTop)).toBeGreaterThan(0);
        await questionScroll.evaluate(el=>{el.scrollTop=0});
        await native.waitForFunction(() => [...document.images].every(i => i.complete && i.naturalWidth > 0));
        const geometry = await native.locator('[role=radiogroup]').evaluate(group => {
          const boxes = [...group.querySelectorAll('[data-quiz-picture-option]')].map(el => el.getBoundingClientRect().toJSON());
          const radios=[...group.querySelectorAll('[role=radio]')].map(el=>el.getBoundingClientRect().toJSON());
          return { boxes, radios, horizontalOverflow: group.scrollWidth > group.clientWidth + 1,
            images: [...group.querySelectorAll<HTMLImageElement>('button[role=radio] img')].map(i => {
              const r=i.getBoundingClientRect(),scale=Math.min(r.width/i.naturalWidth,r.height/i.naturalHeight);
              return {box:r.toJSON(),paintedWidth:i.naturalWidth*scale,paintedHeight:i.naturalHeight*scale};
            }) };
        });
        expect(geometry.horizontalOverflow, JSON.stringify({width,count,hasScene,geometry})).toBe(false);
        for (let i=0;i<geometry.boxes.length;i++) {
          const b=geometry.boxes[i];expect(b.width).toBeGreaterThanOrEqual(72);
          if(i) expect(b.x).toBeGreaterThanOrEqual(geometry.boxes[i-1].right+4);
          const radio=geometry.radios[i];
          expect(radio.width).toBeGreaterThanOrEqual(44);
          expect(radio.x).toBeGreaterThanOrEqual(b.x-.5);
          expect(radio.right).toBeLessThanOrEqual(b.right+.5);
          if(i) expect(radio.x).toBeGreaterThanOrEqual(geometry.radios[i-1].right+4);
          expect(geometry.images[i].paintedWidth, JSON.stringify(geometry)).toBeGreaterThanOrEqual(72);
          expect(geometry.images[i].paintedHeight, JSON.stringify(geometry)).toBeGreaterThanOrEqual(48);
        }
        if (hasScene) {
          const image = native.locator('[data-quiz-scene-picture] img');
          await image.scrollIntoViewIfNeeded();
          const picture = await image.evaluate(i => {
            const el=i as HTMLImageElement,r=el.getBoundingClientRect(),scale=Math.min(r.width/el.naturalWidth,r.height/el.naturalHeight);
            return {w:el.naturalWidth*scale,h:el.naturalHeight*scale,fit:getComputedStyle(el).objectFit};
          });
          expect(picture.fit).toBe('contain');expect(picture.w).toBeGreaterThanOrEqual(112);expect(picture.h).toBeGreaterThanOrEqual(63);
          expect(picture.w/picture.h).toBeCloseTo(700/395,5);
        }
        if(process.env.MIRA_FORMAL_QA_EXPORT_DIR && count===3 && hasScene) await page.screenshot({path:join(process.env.MIRA_FORMAL_QA_EXPORT_DIR,'nested-quiz-'+width+'-reference.png')});
        await reachable('button[aria-label$="第 1 题"]');
        for(let i=0;i<count;i++) await reachable(`[role=radio] >> nth=${i}`);
        if(process.env.MIRA_FORMAL_QA_EXPORT_DIR && count===3 && hasScene) await page.screenshot({path:join(process.env.MIRA_FORMAL_QA_EXPORT_DIR,'nested-quiz-'+width+'-options.png')});
        for(let i=0;i<count;i++) await reachable(`[data-quiz-picture-option] >> nth=${i} >> button[aria-label="放大第${i+1}幅选项图"]`);
        const viewer=native.getByRole('button',{name:'放大第1幅选项图',exact:true});
        await viewer.tap();
        await native.locator('[data-quiz-reference-dialog]').waitFor({state:'visible'});
        await reachable('[data-quiz-reference-dialog] button[aria-label="关闭大图"]');
        await native.getByRole('button',{name:'关闭大图',exact:true}).tap();
        expect(await native.locator('[role=radio][aria-checked="true"]').count()).toBe(0);
        const footer=native.locator('footer');
        await native.locator('[role=radio]').nth(count-1).tap();
        await reachable('button[aria-label="下一题"]');
        await native.getByRole('button',{name:'下一题',exact:true}).click();
        await native.waitForFunction(() => !!document.querySelector('fieldset[data-fixed-question="two"]'));
        await native.locator('[role=radio]').first().tap();
        await reachable('button:has-text("完成练习")');
        await native.getByRole('button',{name:'完成练习',exact:true}).click();
        await native.locator('[data-quiz-selected-feedback]').waitFor();
        expect(await native.evaluate(() => (window as unknown as {posts:unknown[]}).posts)).toEqual([{answers:{one:String(count-1),two:'0'}}]);
        const feedback=native.locator('[data-quiz-selected-feedback]');await feedback.scrollIntoViewIfNeeded();
        expect(await feedback.getByRole('img',{name:'feedback picture'}).evaluate(i=>(i as HTMLImageElement).naturalWidth)).toBe(700);
        expect(await fieldset.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
        await footer.scrollIntoViewIfNeeded();
        expect((await footer.boundingBox())!.height).toBeGreaterThanOrEqual(44);
        if(process.env.MIRA_FORMAL_QA_EXPORT_DIR && count===3 && hasScene) await page.screenshot({path:join(process.env.MIRA_FORMAL_QA_EXPORT_DIR,'nested-quiz-'+width+'-feedback.png')});
      }
    } finally { await browser.close(); }
  }, 90000);
});
