import { classroomControlCss } from "@/lib/ui/classroom-controls";
import { describe, expect, it } from "vitest";
import { chromium } from "playwright-core";
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";

describe.skipIf(process.env.FORMAL_INSPECTION_BROWSER !== "1")(
  "fullscreen touch layout",
  () => {
    it("keeps chrome and bottom activity buttons reachable without replacing the real iframe", async () => {
      const require = createRequire(import.meta.url);
      const { build } = createRequire(require.resolve("tsx"))("esbuild");
      // Unrelated network, ASR and roster integrations are isolated. Roundtable,
      // CanvasToolbar, layout measurement, fullscreen and pooled iframe are real.
      const mocks: Record<string, string> = {
        "@/lib/hooks/use-i18n": `export const useI18n=()=>({t:k=>k});`,
        "next/navigation": `export const useRouter=()=>({push(){}});`,
        "@/components/slide-renderer/SlideThumbnail": `export const SlideThumbnail=()=>null;`,
        "@/components/slide-renderer/components/ThumbnailInteractive": `export const ThumbnailInteractive=()=>null;`,
        "@/lib/store": `const s={stage:{fixedTextbook:true},currentSceneId:"one",scenes:[{id:"one",title:"First activity",type:"interactive",content:{type:"interactive"}},{id:"two",title:"Second activity",type:"interactive",content:{type:"interactive"}}],generatingOutlines:[],setCurrentSceneId(){}};export const useStageStore=f=>f?f(s):s;useStageStore.use={failedOutlines:()=>[]};export const useCanvasStore={use:{viewportSize:()=>1000,viewportRatio:()=>16/9}};`,
        "@/lib/store/stage": `export const PENDING_SCENE_ID="pending";const s={scenes:[]};export const useStageStore=f=>f(s);useStageStore.getState=()=>s;`,
        "@/lib/store/settings": `const s={ttsMuted:false,ttsEnabled:true,asrEnabled:false,ttsVolume:1,chatAreaWidth:320,playbackSpeed:1,setTTSMuted(){},setTTSVolume(){},setPlaybackSpeed(){}};export const useSettingsStore=f=>f(s);export const PLAYBACK_SPEEDS=[1,1.5,2];`,
        "@/lib/hooks/use-audio-recorder": `export const useAudioRecorder=()=>({isRecording:false,isProcessing:false,startRecording(){},stopRecording(){},cancelRecording(){}});`,
        "@/lib/contexts/mira-student-runtime-context": `export const useMiraStudentRuntime=()=>true;export const useMiraStudentRuntimeEvents=()=>null;`,
        "@/lib/mira/student-interaction-bridge": `export const studentInteractionObjectives=()=>[];export const connectStudentInteractionFrame=()=>()=>{};export const STUDENT_INTERACTION_OBSERVER='';`,
        "@/lib/mira/student-runtime": `export const getMiraEffectiveAsrEnabled=()=>false;`,
        "@/lib/orchestration/registry/store": `export const useAgentRegistry={getState:()=>({getAgent:()=>undefined})};`,
        "@/components/chat/proactive-card": `export const ProactiveCard=()=>null;`,
        "@/components/ui/avatar-display": `import React from 'react';export const AvatarDisplay=({alt})=><span>{alt}</span>;`,
        "@/lib/store/canvas": `const s={pickTarget:null,setPickTarget(){}};export const useCanvasStore={use:{pickTarget:()=>null},getState:()=>s};`,
        "@/lib/store/element-refs": `const refs=[];export const useElementRefsStore={use:{refs:()=>refs},getState:()=>({refs})};`,
      };
      const html =
        '<!doctype html><meta name="mira-responsive-activity" content="low-reading-v1"><style>html,body{height:100%;margin:0;overflow:auto}body{box-sizing:border-box;padding:8px}button{min-width:90px;min-height:56px}footer{display:flex;gap:12px}</style><button id="make">Save plant</button><output id="album">0</output><button id="start" style="display:none;position:fixed;top:50%;left:50%;transform:translate(-50%,-50%)">Start activity</button><div style="height:1100px"></div><footer><button id="bottomSave">Save bottom</button><button id="bottomReplay">Replay bottom</button></footer><script>window.documentToken=Math.random().toString(36);window.cards=0;window.starts=0;start.onclick=()=>++window.starts;window.bottomSaves=0;window.bottomReplays=0;window.recordedCueState="ready";make.onclick=()=>{album.textContent=String(++cards)};bottomSave.onclick=()=>++window.bottomSaves;bottomReplay.onclick=()=>++window.bottomReplays;</script>';
      const bundle = await build({
        stdin: {
          resolveDir: process.cwd(),
          loader: "tsx",
          contents: `
import React,{useState,useEffect} from 'react';import {createRoot} from 'react-dom/client';
import {Roundtable} from './components/roundtable';
import {SceneSidebar} from './components/stage/scene-sidebar';
import {InteractiveIframeHost} from './components/scene-renderers/InteractiveIframeHost';
import {InteractiveRenderer} from './components/scene-renderers/interactive-renderer';
import {useInteractiveIframePool} from './lib/store/interactive-iframe-pool';
const html=${JSON.stringify(html)};window.stopCalls=0;window.continueCalls=0;
function App(){const [live,setLive]=useState(false);const [soft,setSoft]=useState(false);window.setLive=setLive;window.setSoft=setSoft;const [root,setRoot]=useState(null);const [full,setFull]=useState(false);const [playing,setPlaying]=useState(false);const [chat,setChat]=useState(true);const [sidebar,setSidebar]=useState(true);const [visible,setVisible]=useState(true);window.setControlsVisible=setVisible;const [speech,setSpeech]=useState(false);window.setSpeech=setSpeech;window.unmount=()=>createRootInstance.unmount();
useEffect(()=>{const fn=()=>setFull(!!document.fullscreenElement);document.addEventListener('fullscreenchange',fn);return()=>document.removeEventListener('fullscreenchange',fn)},[]);
return <div data-mira-classroom-root ref={setRoot} style={{width:'100vw',height:'100vh',background:'white',position:'relative',display:'flex','--mira-presentation-content-inset':'7px'}}><SceneSidebar collapsed={sidebar} onCollapseChange={setSidebar} onSceneSelect={id=>{window.selectedScene=id}}/><div style={{flex:1,minWidth:0,display:'flex',flexDirection:'column',overflow:'hidden'}}>{!full&&<header data-mira-chrome='header' className='h-20 px-8 flex items-center justify-between gap-4' style={{flexShrink:0}}><div className='flex items-center gap-3 min-w-0 flex-1'><button aria-label='Back' className='shrink-0 p-2'><span style={{display:'block',width:20,height:20}}/></button><div className='flex flex-col min-w-0'><h1 className='truncate'>Lesson</h1></div></div><div data-testid='header-controls' className='flex items-center gap-4'><div className='shrink-0 flex items-center gap-1 px-2 py-1.5'><button>CN</button><button aria-label='Theme'><span style={{display:'block',width:16,height:16}}/></button><button aria-label='Settings'><span style={{display:'block',width:16,height:16}}/></button></div><label className='shrink-0 inline-flex items-center gap-2.5 h-9 px-3'><span>Pro mode</span><button role='switch' aria-checked='false' aria-label='Edit course'>Edit</button></label><button aria-label='Export' className='shrink-0'><span style={{display:'block',width:16,height:16}}/></button></div></header>}<div data-mira-canvas-area style={{height:full?'100%':undefined,flex:1,minHeight:0,boxSizing:'border-box'}}><div style={{height:'100%',padding:8,boxSizing:'border-box'}}><InteractiveRenderer content={{type:'interactive',html,url:''}} sceneId='one'/></div></div><div data-mira-chrome='discussion' style={full?{position:'absolute',bottom:0,width:'100%'}:{flexShrink:0}}> <Roundtable idleText="Verified first teacher instruction" playbackView={live?{phase:'discussionActive',bubbleRole:'teacher',sourceText:'Live discussion',buttonState:'none',isInLiveFlow:true}:speech?{phase:'lecturePaused',bubbleRole:'teacher',sourceText:'Recorded teacher instruction',buttonState:'play',isInLiveFlow:false}:undefined} initialParticipants={[{id:'teacher',name:'Teacher',role:'teacher',avatar:''},{id:'alex',name:'Alex',role:'student',avatar:''},{id:'lily',name:'Lily',role:'student',avatar:''},{id:'ben',name:'Ben',role:'student',avatar:''}]} currentSceneIndex={1} scenesCount={14} isPresenting={full} controlsVisible={visible} autoPlayLecture={false} onAutoPlayLectureChange={()=>{}} engineMode={live?'live':playing?'playing':'idle'} isSoftClosing={soft} onContinueDiscussion={()=>window.continueCalls++} onStopDiscussion={()=>{window.stopCalls++;setLive(false);setSoft(false)}} onPlayPause={()=>setPlaying(!playing)} onTogglePresentation={()=>full?document.exitFullscreen():root.requestFullscreen()} chatCollapsed={chat} onToggleChat={()=>setChat(!chat)} sidebarCollapsed={sidebar} onToggleSidebar={()=>setSidebar(!sidebar)} onWhiteboardClose={()=>{}} onPrevSlide={()=>{}} onNextSlide={()=>{}}/></div></div><InteractiveIframeHost container={root}/></div>};const createRootInstance=createRoot(document.querySelector('#app'));createRootInstance.render(<App/>);`,
        },
        bundle: true,
        write: false,
        format: "iife",
        platform: "browser",
        logLevel: "silent",
        define: { "process.env.NODE_ENV": '"test"' },
        plugins: [
          {
            name: "unrelated-integrations",
            setup(b: any) {
              b.onResolve({ filter: /^(@\/|next\/navigation)/ }, (a: any) =>
                mocks[a.path] ? { path: a.path, namespace: "mock" } : undefined,
              );
              b.onLoad({ filter: /.*/, namespace: "mock" }, (a: any) => ({
                contents: mocks[a.path],
                loader: "tsx",
                resolveDir: process.cwd(),
              }));
            },
          },
        ],
      });
      const tw = require("tailwindcss");
      const twDir = dirname(require.resolve("tailwindcss/package.json"));
      const compiled = await tw.compile(
        readFileSync(join(twDir, "index.css"), "utf8") + "\n" + readFileSync("app/globals.css", "utf8").match(/@utility scrollbar-hide \{[\s\S]*?\n\}/)![0],
      );
      const source = [
        "components/roundtable/index.tsx",
        "components/header.tsx",
        "components/stage/scene-sidebar.tsx",
        "components/canvas/canvas-toolbar.tsx",
        "components/roundtable/presentation-speech-overlay.tsx",
      ]
        .map((p) => readFileSync(p, "utf8"))
        .join("\n");
      const tokens = Array.from(new Set(source.split(/[\s'"`{}(),]+/)));
      const css =
        compiled.build(tokens) +
        // Match the real application viewport ancestors. Fullscreen removes
        // the root from normal flow; a zero-height test body would falsely
        // clip its pooled iframe through the storybook overflow boundary.
        "\nhtml,body,#app{width:100%;height:100%;margin:0}body{overflow:hidden}\n" +
        readFileSync("app/mira-student-orbit.css", "utf8") + classroomControlCss();
      if (process.env.MIRA_FORMAL_QA_EXPORT_DIR) {
        mkdirSync(process.env.MIRA_FORMAL_QA_EXPORT_DIR, { recursive: true });
        writeFileSync(
          join(
            process.env.MIRA_FORMAL_QA_EXPORT_DIR,
            "fullscreen-touch-host.html",
          ),
          '<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>' +
            css +
            '</style></head><body><div id="app"></div><script>' +
            bundle.outputFiles[0].text.replaceAll("</script", "<\\/script") +
            "</script></body></html>",
        );
      }
      const browser = await chromium.launch({
        executablePath:
          process.env.MIRA_FORMAL_QA_BROWSER_PATH ||
          "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        headless: true,
      });
      try {
        for (const theme of ["", "storybook"]) {
          const page = await browser.newPage({
            viewport: { width: 390, height: 844 },
            hasTouch: true,
          });
          page.setDefaultTimeout(10000);
          page.on("pageerror", (e) => console.error(e.message));
          await page.route("**/*", (r) => r.abort());
          await page.setContent(
            `<html ${theme ? 'data-mira-student-theme="storybook"' : ""}><head></head><body><div id="app"></div></body></html>`,
          );
          await page.addStyleTag({ content: css });
          await page.evaluate(() => {
            const Original = ResizeObserver;
            const state = { active: 0, disconnected: 0 };
            (window as any).toolbarObservers = state;
            window.ResizeObserver = class extends Original {
              tracked = false;
              observe(e: Element, o?: ResizeObserverOptions) {
                if (e.hasAttribute("data-mira-presentation-toolbar")) {
                  this.tracked = true;
                  state.active++;
                }
                super.observe(e, o);
              }
              disconnect() {
                if (this.tracked) {
                  state.active--;
                  state.disconnected++;
                  this.tracked = false;
                }
                super.disconnect();
              }
            };
          });
          await page.addScriptTag({ content: bundle.outputFiles[0].text });
          const iframe = page.locator('iframe[title="Interactive Scene one"]');
          await iframe.waitFor();
          const child = await (await iframe.elementHandle())!.contentFrame();
          await child!.getByRole("button", { name: "Save plant" }).click();
          const token = await child!.evaluate(
            () => (window as any).documentToken,
          );
          await page.evaluate(() => {
            (window as any).originalFrame = document.querySelector("iframe");
            (window as any).originalWindow = (
              window as any
            ).originalFrame.contentWindow;
          });
          const checkDirectory = async () => {
            const before = await iframe.boundingBox();
            const toggle = page.getByRole('button', {name:'Toggle sidebar', exact:true});
            const panel = page.locator('[data-mira-chrome="scene-sidebar"]');
            const close = page.getByRole('button', {name:'关闭课程目录', exact:true});
            for (const selected of [null, 'First activity', 'Second activity']) {
              await toggle.click();
              await close.waitFor({state:'visible'});
              await page.waitForFunction(() => document.querySelector('[data-mira-chrome="scene-sidebar"]')!.getBoundingClientRect().width >= 270);
              expect(await iframe.boundingBox(),JSON.stringify(await page.evaluate(()=>({header:document.querySelector("header")?.getBoundingClientRect().toJSON(),scrolls:[...document.querySelectorAll("*")].filter(e=>e.scrollTop).map(e=>({tag:e.tagName,cls:e.className,top:e.scrollTop,h:e.clientHeight,sh:e.scrollHeight,children:[...e.children].map(c=>({tag:c.tagName,cls:c.className,rect:c.getBoundingClientRect().toJSON(),scrollH:c.scrollHeight}))})),overflow:[...document.querySelectorAll('[data-mira-chrome="discussion"] *')].filter(e=>e.getBoundingClientRect().bottom>document.querySelector('[data-mira-chrome="discussion"]')!.getBoundingClientRect().bottom+1).slice(0,15).map(e=>({tag:e.tagName,cls:e.className,rect:e.getBoundingClientRect().toJSON(),attrs:e.getAttributeNames().filter(a=>a.startsWith("data-")).map(a=>[a,e.getAttribute(a)])})),toggle:document.querySelector('[aria-label="Toggle sidebar"]')?.getBoundingClientRect().toJSON()})))).toEqual(before);
              const rect = await close.boundingBox();
              expect(rect!.width).toBeGreaterThanOrEqual(48);
              expect(rect!.height).toBeGreaterThanOrEqual(48);
              expect(await close.evaluate(b=>{const r=b.getBoundingClientRect();return b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))})).toBe(true);
              if (selected) await panel.getByTestId('scene-item').filter({hasText:selected}).click();
              else await close.click();
              await page.waitForFunction(() => document.querySelector('[data-mira-chrome="scene-sidebar"]')!.getAttribute('data-mira-sidebar-collapsed')==='true');
              expect(await iframe.boundingBox(),JSON.stringify(await page.evaluate(()=>({header:document.querySelector("header")?.getBoundingClientRect().toJSON(),scrolls:[...document.querySelectorAll("*")].filter(e=>e.scrollTop).map(e=>({tag:e.tagName,cls:e.className,top:e.scrollTop,h:e.clientHeight,sh:e.scrollHeight,children:[...e.children].map(c=>({tag:c.tagName,cls:c.className,rect:c.getBoundingClientRect().toJSON(),scrollH:c.scrollHeight}))})),overflow:[...document.querySelectorAll('[data-mira-chrome="discussion"] *')].filter(e=>e.getBoundingClientRect().bottom>document.querySelector('[data-mira-chrome="discussion"]')!.getBoundingClientRect().bottom+1).slice(0,15).map(e=>({tag:e.tagName,cls:e.className,rect:e.getBoundingClientRect().toJSON(),attrs:e.getAttributeNames().filter(a=>a.startsWith("data-")).map(a=>[a,e.getAttribute(a)])})),toggle:document.querySelector('[aria-label="Toggle sidebar"]')?.getBoundingClientRect().toJSON()})))).toEqual(before);
              expect(await child!.evaluate(()=>(window as any).documentToken)).toBe(token);
              if (selected) expect(await page.evaluate(()=>(window as any).selectedScene)).toBe(selected==='First activity'?'one':'two');
            }
          };
          // Real normal-flow parents: header, flexible canvas, then fixed chrome.
          // The earlier fullscreen fixture alone could not detect the 192px
          // normal Roundtable consuming most of a short landscape viewport.
          for (const [width, height] of [[844, 390], [667, 375], [320, 568], [390, 844]]) {
            const rowHeight = width <= 640 ? 153 : 105;
            await page.setViewportSize({ width, height });
            await page.evaluate(() => (window as any).setSpeech(true));
            const toggle = page.locator('[data-mira-compact-discussion-toggle]');
            await toggle.waitFor({ state: 'visible' });
            await page.waitForFunction(w=>Math.abs(document.querySelector('iframe')!.getBoundingClientRect().width-(w-16))<1,width);
            const canvasBefore = await iframe.boundingBox();
            await checkDirectory();
            // Native scrolling keeps each real classmate reachable, without
            // arrows layered above portraits or the text/voice controls.
            for (const name of ['Alex','Lily','Ben','Alex']) {
              const avatar=page.getByRole('button',{name,exact:true});
              await avatar.scrollIntoViewIfNeeded();
              const portrait=await avatar.boundingBox();
              expect(portrait!.width).toBeGreaterThanOrEqual(48);
              expect(portrait!.height).toBeGreaterThanOrEqual(48);
              const reach=await avatar.evaluate(b=>{const r=b.getBoundingClientRect();const p=b.closest('[data-mira-participant-viewport]')!.getBoundingClientRect();return {contained:r.left>=p.left-0.5&&r.right<=p.right+0.5,hit:b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}});
              expect(reach,JSON.stringify({theme,width,name,portrait,hit:await avatar.evaluate(b=>{const r=b.getBoundingClientRect();return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.outerHTML.slice(0,500)})})).toEqual({contained:true,hit:true});
              // Touch must not synthesize the mouse hover that opens a profile
              // card over the toolbar after its intentional 300ms delay.
              await avatar.tap();
            }

            expect(canvasBefore!.height).toBeGreaterThanOrEqual(height - 48 - rowHeight - 20);
            expect((await page.locator('[data-mira-chrome="header"]').boundingBox())!.height).toBe(48);
            expect((await page.locator('[data-mira-roundtable-layout="standard"]').boundingBox())!.height).toBe(rowHeight);
            const touch = await page.locator('[data-mira-chrome="header"] button, [data-mira-roundtable-layout="standard"] button, [data-mira-user-avatar]').evaluateAll(elements => elements.filter(el => {
              const s=getComputedStyle(el),r=el.getBoundingClientRect();
              return s.display!=='none' && s.visibility!=='hidden' && r.width>0 && r.height>0 && !el.closest('[data-mira-speech-stage]') && !el.hasAttribute('data-mira-participant-avatar');
            }).map(el => {
              const r=el.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
              return {label:el.getAttribute('aria-label')||el.textContent,rect:{x:r.x,y:r.y,right:r.right,bottom:r.bottom},width:r.width,height:r.height,inViewport:r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight,hit:!!hit&&(el.contains(hit)||hit.contains(el)), hitElement:hit?.outerHTML.slice(0,300)};
            }));
            for (const item of touch) {
              expect(item.width, item.label||'control').toBeGreaterThanOrEqual(48);
              expect(item.height, item.label||'control').toBeGreaterThanOrEqual(48);
              expect(item.inViewport, JSON.stringify(item)).toBe(true);
              expect(item.hit, JSON.stringify(item)).toBe(true);
            }
            await toggle.click();
            await page.waitForFunction(()=>document.querySelector('[data-mira-compact-discussion-toggle]')?.getAttribute('aria-expanded')==='true');
            expect((await page.locator('[data-mira-speech-stage]').boundingBox())!.height).toBeGreaterThan(100);
            expect(await iframe.boundingBox()).toEqual(canvasBefore);
            await toggle.click();
            await page.waitForFunction(()=>document.querySelector('[data-mira-compact-discussion-toggle]')?.getAttribute('aria-expanded')==='false');
            const textInput=page.locator('[data-mira-input-mode="text"]');
            await textInput.click();
            await page.locator('textarea').fill('A question to keep');
            expect(await iframe.boundingBox()).toEqual(canvasBefore);
            await textInput.click();
            await page.locator('textarea').waitFor({state:'detached'});
            await child!.getByRole('button',{name:'Save plant',exact:true}).click();
            expect(await child!.evaluate(()=>(window as any).documentToken)).toBe(token);
          }
          await page.evaluate(() => (window as any).setSpeech(false));
          let completedBottomActions = 0;
          for (const [width, height] of [[390, 844], [360, 844], [320, 568]]) {
            await page.setViewportSize({ width, height });
            await page
              .getByRole("button", { name: "stage.fullscreen", exact: true })
              .click();
            await page.waitForFunction(() => !!document.fullscreenElement);
            const exit = page.getByRole("button", {
              name: "stage.exitFullscreen",
              exact: true,
            });
            await exit.waitFor();
            if (await page.locator("[data-mira-composer]").count())
              await page
                .locator("[data-mira-presentation-backdrop]")
                .click({ position: { x: 3, y: 3 } });
            await page.locator("[data-mira-composer]").waitFor({state:"detached"});
            // Before autoplay starts the verified first instruction still has
            // a reachable teacher entry; it must not consume another toolbar row.
            const idleTeacher = page.getByRole('button', {name:'edit.nav.expand Teacher', exact:true});
            await idleTeacher.waitFor();
            await page.waitForFunction(() => document.querySelector('[data-mira-presentation-toolbar]')!.getBoundingClientRect().height <= 110);
            await checkDirectory();
            const beforeTeacher = await iframe.boundingBox();
            await idleTeacher.click();
            await page.waitForFunction(() => {
              const e=document.querySelector('[data-mira-left-speech][data-mira-speech-collapsed="false"]');
              return e && getComputedStyle(e).transform==='none';
            });
            expect(await page.locator('[data-mira-discussion-rail="dock"]').isVisible()).toBe(true);
            const panelVisible=await page.locator('[data-mira-left-speech]').evaluate(e=>{const r=e.getBoundingClientRect();return [[r.left+8,r.top+8],[r.right-8,r.top+8],[r.left+8,r.bottom-8],[r.right-8,r.bottom-8],[r.left+r.width/2,r.top+r.height/2]].map(([x,y])=>({x,y,visible:e.contains(document.elementFromPoint(x,y))}))});
            expect(panelVisible.every(p=>p.visible),JSON.stringify(panelVisible)).toBe(true);
            expect(await iframe.boundingBox()).toEqual(beforeTeacher);
            await page.getByRole('button', {name:'edit.nav.collapse Teacher', exact:true}).click();
            await idleTeacher.waitFor();

            await page.evaluate(() =>
              (window as any).setControlsVisible(false),
            );
            await page
              .locator('[data-mira-discussion-rail="dock"]')
              .waitFor({ state: "detached" });
            await page.evaluate(() => (window as any).setControlsVisible(true));
            await page.locator('[data-mira-discussion-rail="dock"]').waitFor();

            await page.waitForFunction(() => {
              const a = document
                .querySelector("[data-mira-presentation-toolbar]")!
                .getBoundingClientRect();
              const d = document
                .querySelector("[data-mira-presentation-dock]")!
                .getBoundingClientRect();
              return d.bottom + 8 <= a.top;
            });
            await page.waitForFunction(() => {
              const rail=document.querySelector('[data-mira-discussion-rail="dock"]');
              return rail && getComputedStyle(rail.parentElement!).transform==='none';
            });
            // The real placeholder must shrink the iframe's CSS viewport, not
            // merely clip an unchanged full-height document behind fixed chrome.
            await page.waitForFunction(() => {
              const frame = document.querySelector("iframe")!.getBoundingClientRect();
              const dock = document.querySelector("[data-mira-presentation-dock]")!.getBoundingClientRect();
              return frame.bottom + 8 <= dock.top;
            });
            const frameBox = (await iframe.boundingBox())!;
            await page.mouse.move(frameBox.x + frameBox.width / 2, frameBox.y + frameBox.height / 2);
            await page.mouse.wheel(0, 4000);
            await child!.waitForFunction(() => {
              const s = document.body;
              return s.scrollHeight > s.clientHeight && s.scrollTop >= s.scrollHeight - s.clientHeight - 1;
            });
            // Check the entire 56px button, including every edge, against host
            // overlays as well as the child's hit testing, then perform real taps.
            for (const id of ["bottomSave", "bottomReplay"]) {
              const button = child!.locator(`#${id}`);
              const box = (await button.boundingBox())!;
              expect(box.height).toBeGreaterThanOrEqual(48);
              expect(box.width).toBeGreaterThanOrEqual(48);
              const points = [[box.x+1,box.y+1],[box.x+box.width-1,box.y+1],[box.x+1,box.y+box.height-1],[box.x+box.width-1,box.y+box.height-1],[box.x+box.width/2,box.y+box.height/2]];
              const hits=await page.evaluate(points => points.map(([x,y]) => ({point:[x,y],hit:document.elementFromPoint(x,y) === document.querySelector("iframe"),elements:document.elementsFromPoint(x,y).slice(0,3).map(e=>({tag:e.tagName,cls:e.className}))})), points);
              expect(hits.every(h=>h.hit),JSON.stringify({theme,width,id,box,hits})).toBe(true);
              expect(await button.evaluate(b => {
                const r=b.getBoundingClientRect();
                return [[1,1],[r.width-1,1],[1,r.height-1],[r.width-1,r.height-1],[r.width/2,r.height/2]].every(([x,y]) => b.contains(document.elementFromPoint(r.x+x,r.y+y)));
              })).toBe(true);
              await page.touchscreen.tap(box.x+box.width/2,box.y+box.height/2);
            }
            completedBottomActions++;
            expect(await child!.evaluate(() => [(window as any).bottomSaves,(window as any).bottomReplays])).toEqual([completedBottomActions,completedBottomActions]);
            await page.waitForFunction(() => Array.from(document.querySelectorAll('[data-mira-discussion-rail="dock"] > button')).every(b => {const r=b.getBoundingClientRect();return r.width>=48&&r.height>=48;}));
            const dockButtons = await page.locator('[data-mira-discussion-rail="dock"] > button').evaluateAll(buttons => buttons.map(b => {
              const r=b.getBoundingClientRect();return {width:r.width,height:r.height,hit:b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))};
            }));
            expect(dockButtons.length).toBe(3);
            for(const b of dockButtons){expect(b.width).toBeGreaterThanOrEqual(48);expect(b.height).toBeGreaterThanOrEqual(48);expect(b.hit).toBe(true);}
            const measured = await page.evaluate(() => {
              const toolbar = document.querySelector(
                "[data-mira-presentation-toolbar]",
              )!;
              const dock = document.querySelector(
                "[data-mira-presentation-dock]",
              )!;
              const controls = Array.from(
                toolbar.querySelectorAll("button"),
              ).map((b) => {
                const r = b.getBoundingClientRect();
                return {
                  name: b.getAttribute("aria-label") || b.title,
                  rect: r.toJSON(),
                  hit: b.contains(
                    document.elementFromPoint(
                      r.x + r.width / 2,
                      r.y + r.height / 2,
                    ),
                  ),
                };
              });
              return {
                controls,
                toolbar: toolbar.getBoundingClientRect().toJSON(),
                dock: dock.getBoundingClientRect().toJSON(),
                viewport: document.documentElement.clientWidth,
              };
            });
            for (const name of [
              "Toggle sidebar",
              "Mute",
              "Playback speed",
              "Previous scene",
              "Play",
              "Next scene",
              "Auto-play",
              "stage.exitFullscreen",
              "Toggle chat",
            ])
              expect(
                measured.controls.some((c) => c.name === name),
                name,
              ).toBe(true);
            for (const c of measured.controls) {
              // Chromium can report 47.99997 for a computed 48px box during translation.
              expect(c.rect.width + 0.001, c.name).toBeGreaterThanOrEqual(48);
              expect(c.rect.height + 0.001, c.name).toBeGreaterThanOrEqual(48);
              expect(c.rect.x, c.name).toBeGreaterThanOrEqual(0);
              expect(c.rect.right, c.name).toBeLessThanOrEqual(
                measured.viewport + 1,
              );
              expect(c.hit, c.name).toBe(true);
            }
            for (let i = 0; i < measured.controls.length; i++)
              for (let j = i + 1; j < measured.controls.length; j++) {
                const a = measured.controls[i].rect,
                  b = measured.controls[j].rect;
                expect(
                  a.right <= b.left + 0.5 ||
                    b.right <= a.left + 0.5 ||
                    a.bottom <= b.top + 0.5 ||
                    b.bottom <= a.top + 0.5,
                  "touch targets overlap",
                ).toBe(true);
              }
            await page
              .getByRole("button", { name: "Toggle chat", exact: true })
              .click();
            await page
              .getByRole("button", { name: "Toggle chat", exact: true })
              .click();
            const textToggle = page.getByRole("button", {
              name: "roundtable.textInput",
              exact: true,
            });
            if ((await textToggle.getAttribute("data-active")) === "true")
              await textToggle.click();
            await textToggle.click();
            await page.locator("[data-mira-composer]").waitFor();
            await page.waitForFunction(
              () =>
                document
                  .querySelector("[data-mira-composer]")!
                  .getBoundingClientRect().bottom <
                document
                  .querySelector("[data-mira-presentation-toolbar]")!
                  .getBoundingClientRect().top,
            );
            // The outside-click backdrop must not cover enlarged toolbar rows.
            expect(
              await exit.evaluate((b) => {
                const r = b.getBoundingClientRect();
                return b.contains(
                  document.elementFromPoint(
                    r.x + r.width / 2,
                    r.y + r.height / 2,
                  ),
                );
              }),
            ).toBe(true);
            const box = (await exit.boundingBox())!;
            await page.mouse.move(
              box.x + box.width / 2,
              box.y + box.height / 2,
            );
            await page.mouse.click(
              box.x + box.width / 2,
              box.y + box.height / 2,
            );
            await page.waitForFunction(
              () =>
                !document.fullscreenElement &&
                (window as any).toolbarObservers.active === 0,
            );
            expect(
              await page.evaluate(() => ({
                frame:
                  document.querySelector("iframe") ===
                  (window as any).originalFrame,
                win:
                  (document.querySelector("iframe") as HTMLIFrameElement)
                    .contentWindow === (window as any).originalWindow,
                observers: (window as any).toolbarObservers.active,
              })),
            ).toEqual({ frame: true, win: true, observers: 0 });
            expect(await page.locator('[data-mira-classroom-root]').evaluate(e=> (e as HTMLElement).style.getPropertyValue('--mira-presentation-content-inset'))).toBe('7px');
            expect(await page.locator('[data-mira-canvas-area]').evaluate(e=>getComputedStyle(e).paddingBottom)).toBe('0px');
            await page.waitForFunction(() => {
              const root=document.querySelector('[data-mira-classroom-root]')!.getBoundingClientRect();
              const header=document.querySelector('[data-mira-chrome="header"]')!.getBoundingClientRect();
              const row=document.querySelector('[data-mira-roundtable-layout="standard"]')!.getBoundingClientRect();
              const frame=document.querySelector('iframe')!.getBoundingClientRect();
              return row.height===153 && Math.abs(frame.height-(root.height-header.height-row.height-16))<1;
            });
            expect(
              await child!.evaluate(() => ({
                token: (window as any).documentToken,
                cards: (window as any).cards,
                cue: (window as any).recordedCueState,
              })),
            ).toEqual({ token, cards: 5, cue: "ready" });
          }
          // Real teacher controls yield a safe row to the live iframe.
          for (const viewport of [{width:844,height:390},{width:667,height:375}]) {
          await page.setViewportSize(viewport);
          await page.evaluate(() => (window as any).setSpeech(true));
          await page.getByRole('button', { name: 'stage.fullscreen', exact: true }).click();
          await page.waitForFunction(() => !!document.fullscreenElement);
          if (await page.locator('[data-mira-composer]').count()) await page.locator('[data-mira-presentation-backdrop]').click({position:{x:3,y:3}});
          await page.locator('[data-mira-composer]').waitFor({state:'detached'});
          const pill = page.locator('[data-mira-collapsed-speech]');
          await pill.waitFor();
          await page.waitForFunction(() => {
            const p = document.querySelector('[data-mira-collapsed-speech]')?.getBoundingClientRect();
            const f = document.querySelector('iframe')?.getBoundingClientRect();
            return p && f && f.bottom + 4 <= p.top;
          });
          await page.waitForFunction(() => Array.from(document.querySelectorAll('[data-mira-collapsed-speech] button')).every(b => b.getBoundingClientRect().height >= 48));
          for (const control of await pill.locator('button').all()) {
            const box = (await control.boundingBox())!;
            expect(box.width).toBeGreaterThanOrEqual(48);
            expect(box.height).toBeGreaterThanOrEqual(48);
            const hit=await control.evaluate(b => {const r=b.getBoundingClientRect(),e=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {ok:b.contains(e),rect:r.toJSON(),hit:e?.outerHTML.slice(0,500),ancestor:b.parentElement?.parentElement?.outerHTML.slice(0,400)};}); expect(hit.ok,JSON.stringify(hit)).toBe(true);
          }
          await pill.getByRole('button', {name:'edit.nav.expand Teacher'}).click();
          const collapse = page.getByRole('button', {name:'edit.nav.collapse Teacher'});
          await collapse.waitFor();
          await page.waitForFunction(()=>document.querySelector('[data-mira-collapse-speech]')!.getBoundingClientRect().height>=48);
          expect((await collapse.boundingBox())!.height).toBeGreaterThanOrEqual(48);
          await collapse.focus();
          await page.keyboard.press('Space');
          await pill.waitFor();
          const navigation = await page.locator('[data-mira-presentation-toolbar] button').evaluateAll(bs=>bs.map(b=>{const r=b.getBoundingClientRect();return {name:b.getAttribute('aria-label')||b.getAttribute('title'),width:r.width,height:r.height,x:r.x,right:r.right,hit:b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))};}));
          for(const control of navigation){expect(control.width,JSON.stringify({viewport,control})).toBeGreaterThanOrEqual(48);expect(control.height).toBeGreaterThanOrEqual(48);expect(control.x).toBeGreaterThanOrEqual(0);expect(control.right).toBeLessThanOrEqual(viewport.width);expect(control.hit,JSON.stringify({viewport,control})).toBe(true);}
          await page.getByRole('button', {name:'stage.exitFullscreen',exact:true}).click();
          await page.waitForFunction(() => !document.fullscreenElement);
          }
          await child!.locator('#start').evaluate(e=>(e as HTMLElement).style.display='block');
          // Revealing chrome between real pointerdown/up cannot move the target.
          for (const viewport of [{width:390,height:844},{width:320,height:568}]) {
            await page.setViewportSize(viewport);
            await page.getByRole('button', {name:'stage.fullscreen',exact:true}).click();
            await page.waitForFunction(() => !!document.fullscreenElement);
            await page.evaluate(() => (window as any).setControlsVisible(false));
            await page.locator('[data-mira-discussion-rail="dock"]').waitFor({state:'detached'});
            await page.waitForFunction(() => {const inset=parseFloat(document.querySelector<HTMLElement>('[data-mira-classroom-root]')!.style.getPropertyValue('--mira-presentation-content-inset'));return inset>100 && document.querySelector('iframe')!.getBoundingClientRect().bottom <= innerHeight-inset-7;});
            const start = child!.getByRole('button',{name:'Start activity'});
            const before=(await start.boundingBox())!;
            const count=await child!.evaluate(()=>(window as any).starts);
            await page.mouse.move(before.x+before.width/2,before.y+before.height/2);
            await page.mouse.down();
            await page.evaluate(() => (window as any).setControlsVisible(true));
            await page.locator('[data-mira-discussion-rail="dock"]').waitFor();
            const after=(await start.boundingBox())!;
            expect(after.y, JSON.stringify({viewport,before,after})).toBe(before.y);
            await page.mouse.up();
            expect(await child!.evaluate(()=>(window as any).starts)).toBe(count+1);
            await page.getByRole('button',{name:'stage.exitFullscreen',exact:true}).click();
            await page.waitForFunction(() => !document.fullscreenElement);
          }
          await page.evaluate(() => (window as any).setSpeech(false));
          // Live and soft-closing discussions retain all navigation at the same
          // dimensions. Their real callbacks run locally, without a live model.
          for (const viewport of [{width:320,height:568},{width:390,height:844},{width:667,height:375}]) {
            await page.setViewportSize(viewport);
            for (const full of [false,true]) {
              if ((await page.evaluate(()=>!!document.fullscreenElement))!==full) {
                await page.getByRole('button',{name:full?'stage.fullscreen':'stage.exitFullscreen',exact:true}).click();
                await page.waitForFunction(f=>!!document.fullscreenElement===f,full);
              }
              await page.evaluate(()=>{(window as any).setControlsVisible(true);(window as any).setSoft(false);(window as any).setLive(true)});
              const stop=page.getByRole('button',{name:'roundtable.stopDiscussion',exact:true});
              await stop.waitFor();
              const before=await iframe.boundingBox();
              for (const soft of [false,true]) {
                await page.evaluate(s=>(window as any).setSoft(s),soft);
                const continuation=page.getByRole('button',{name:'roundtable.softClosing',exact:true});
                await continuation.waitFor({state:soft?'visible':'detached'});
                const controls=await page.locator('[data-mira-chrome="playback-controls"] button').evaluateAll(bs=>bs.map(b=>{
                  const r=b.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
                  return {name:b.getAttribute('aria-label')||b.getAttribute('title'),x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:r.width,height:r.height,hit:b.contains(hit)};
                }));
                for(const c of controls){expect(c.width+0.001,JSON.stringify({viewport,full,soft,c})).toBeGreaterThanOrEqual(48);expect(c.height+0.001).toBeGreaterThanOrEqual(48);expect(c.x).toBeGreaterThanOrEqual(0);expect(c.right).toBeLessThanOrEqual(viewport.width);expect(c.hit,JSON.stringify({viewport,full,soft,c})).toBe(true);}
                for(let i=0;i<controls.length;i++)for(let j=i+1;j<controls.length;j++){const a=controls[i],b=controls[j];expect(a.right<=b.x+0.5||b.right<=a.x+0.5||a.bottom<=b.y+0.5||b.bottom<=a.y+0.5,JSON.stringify({viewport,full,soft,a,b})).toBe(true);}
              }
              const counts=await page.evaluate(()=>[(window as any).continueCalls,(window as any).stopCalls]);
              await page.getByRole('button',{name:'roundtable.softClosing',exact:true}).click();
              await page.locator('textarea').waitFor({state:'visible'});
              expect(await page.evaluate(()=>(window as any).continueCalls)).toBe(counts[0]+1);
              expect(await iframe.boundingBox(),JSON.stringify(await page.evaluate(()=>({header:document.querySelector("header")?.getBoundingClientRect().toJSON(),scrolls:[...document.querySelectorAll("*")].filter(e=>e.scrollTop).map(e=>({tag:e.tagName,cls:e.className,top:e.scrollTop,h:e.clientHeight,sh:e.scrollHeight,children:[...e.children].map(c=>({tag:c.tagName,cls:c.className,rect:c.getBoundingClientRect().toJSON(),scrollH:c.scrollHeight}))})),overflow:[...document.querySelectorAll('[data-mira-chrome="discussion"] *')].filter(e=>e.getBoundingClientRect().bottom>document.querySelector('[data-mira-chrome="discussion"]')!.getBoundingClientRect().bottom+1).slice(0,15).map(e=>({tag:e.tagName,cls:e.className,rect:e.getBoundingClientRect().toJSON(),attrs:e.getAttributeNames().filter(a=>a.startsWith("data-")).map(a=>[a,e.getAttribute(a)])})),toggle:document.querySelector('[aria-label="Toggle sidebar"]')?.getBoundingClientRect().toJSON()})))).toEqual(before);
              await page.keyboard.press('Escape');
              await page.locator('textarea').waitFor({state:'detached'});
              await stop.click();
              expect(await page.evaluate(()=>(window as any).stopCalls)).toBe(counts[1]+1);
              await stop.waitFor({state:'detached'});
              expect(await iframe.boundingBox(),JSON.stringify(await page.evaluate(()=>({header:document.querySelector("header")?.getBoundingClientRect().toJSON(),scrolls:[...document.querySelectorAll("*")].filter(e=>e.scrollTop).map(e=>({tag:e.tagName,cls:e.className,top:e.scrollTop,h:e.clientHeight,sh:e.scrollHeight,children:[...e.children].map(c=>({tag:c.tagName,cls:c.className,rect:c.getBoundingClientRect().toJSON(),scrollH:c.scrollHeight}))})),overflow:[...document.querySelectorAll('[data-mira-chrome="discussion"] *')].filter(e=>e.getBoundingClientRect().bottom>document.querySelector('[data-mira-chrome="discussion"]')!.getBoundingClientRect().bottom+1).slice(0,15).map(e=>({tag:e.tagName,cls:e.className,rect:e.getBoundingClientRect().toJSON(),attrs:e.getAttributeNames().filter(a=>a.startsWith("data-")).map(a=>[a,e.getAttribute(a)])})),toggle:document.querySelector('[aria-label="Toggle sidebar"]')?.getBoundingClientRect().toJSON()})))).toEqual(before);
            }
            await page.getByRole('button',{name:'stage.exitFullscreen',exact:true}).click();
            await page.waitForFunction(()=>!document.fullscreenElement);
          }
          // Outside the mobile breakpoint, original toolbar geometry is restored.
          await page.setViewportSize({ width: 1280, height: 900 });
          await page.evaluate(()=>{(window as any).setLive(true);(window as any).setSoft(true)});
          await page.getByRole('button',{name:'roundtable.softClosing',exact:true}).waitFor();
          for(const label of await page.locator('[data-mira-live-control-label]').all()) expect(await label.isVisible()).toBe(true);
          for(const icon of await page.locator('[data-mira-live-control-icon]').all()) expect(await icon.isVisible()).toBe(false);
          await page.getByRole('button',{name:'roundtable.stopDiscussion',exact:true}).click();
          await page
            .getByRole("button", { name: "stage.fullscreen", exact: true })
            .click();
          await page.waitForFunction(() => !!document.fullscreenElement);
          expect(
            await page
              .locator("[data-mira-presentation-toolbar]")
              .evaluate((e) => getComputedStyle(e).paddingLeft),
          ).toBe("0px");
          expect(await page.locator('[data-mira-canvas-area]').evaluate(e=>getComputedStyle(e).paddingBottom)).toBe('0px');
          expect((await iframe.boundingBox())!.height).toBe(884);
          await page
            .getByRole("button", { name: "stage.exitFullscreen", exact: true })
            .click();
          await page.waitForFunction(
            () =>
              !document.fullscreenElement &&
              (window as any).toolbarObservers.active === 0,
          );
          expect(
            await page.evaluate(() => (window as any).toolbarObservers),
          ).toMatchObject({ active: 0 });
          // A later owner priority change must survive our effect cleanup even
          // when it writes the same pixel value.
          await page.getByRole("button", {name:"stage.fullscreen",exact:true}).click();
          await page.waitForFunction(()=>document.querySelector<HTMLElement>('[data-mira-classroom-root]')!.style.getPropertyValue('--mira-presentation-content-inset')!=='7px');
          const laterValue=await page.locator('[data-mira-classroom-root]').evaluate(e=>{const s=(e as HTMLElement).style;const v=s.getPropertyValue('--mira-presentation-content-inset');s.setProperty('--mira-presentation-content-inset',v,'important');return v;});
          await page.evaluate(()=>window.dispatchEvent(new Event('resize')));
          expect(await page.locator('[data-mira-classroom-root]').evaluate(e=>(e as HTMLElement).style.getPropertyPriority('--mira-presentation-content-inset'))).toBe('important');
          await page.getByRole("button", {name:"stage.exitFullscreen",exact:true}).click();
          await page.waitForFunction(()=>!document.fullscreenElement&&(window as any).toolbarObservers.active===0);
          expect(await page.locator('[data-mira-classroom-root]').evaluate(e=>[(e as HTMLElement).style.getPropertyValue('--mira-presentation-content-inset'),(e as HTMLElement).style.getPropertyPriority('--mira-presentation-content-inset')])).toEqual([laterValue,'important']);
          await page.locator('[data-mira-classroom-root]').evaluate(e=>(e as HTMLElement).style.setProperty('--mira-presentation-content-inset','7px'));
          // Unmounting an active presentation must restore the classroom-owned
          // inline value and leave no observation or document-wide inset behind.
          await page.getByRole("button", {name:"stage.fullscreen",exact:true}).click();
          await page.waitForFunction(()=>!!document.fullscreenElement);
          await page.waitForFunction(()=>document.querySelector<HTMLElement>('[data-mira-classroom-root]')!.style.getPropertyValue('--mira-presentation-content-inset')!=='7px');
          const rootHandle=await page.locator('[data-mira-classroom-root]').elementHandle();
          await page.evaluate(()=>(window as any).unmount());
          expect(await rootHandle!.evaluate(e=>(e as HTMLElement).style.getPropertyValue('--mira-presentation-content-inset'))).toBe('7px');
          expect(await page.evaluate(()=>document.documentElement.style.getPropertyValue('--mira-presentation-content-inset'))).toBe('');
          await page.close();
        }
      } finally {
        await browser.close();
      }
    }, 120000);
  },
);
