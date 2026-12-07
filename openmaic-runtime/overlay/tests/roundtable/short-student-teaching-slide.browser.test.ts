import { classroomControlCss } from "@/lib/ui/classroom-controls";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import type { AddressInfo } from "node:net";
import { dirname, join } from "node:path";
import { chromium, type Locator } from "playwright-core";
import { describe, expect, it } from "vitest";

// The scene box uses the normal playback aspect rule. The real Roundtable owns
// the controls and teacher panel. Session storage and providers are out of scope.
const app = `
import React, {useEffect, useRef, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Roundtable} from './components/roundtable';
function App() {
  const [profile, setProfile] = useState('stock');
  const [fullscreen, setFullscreen] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [sidebar, setSidebar] = useState(true);
  const [chat, setChat] = useState(true);
  const root = useRef(null);
  window.setProfile = setProfile;
  useEffect(() => {
    const sync = () => setFullscreen(document.fullscreenElement === root.current);
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  const teaching = profile === 'slide' || profile === 'return-slide';
  const compactActivity = profile === 'game' || profile === 'guided';
  return (
    <main ref={root} data-mira-classroom-root style={{height:'100vh',display:'flex'}}>
      <section
        data-mira-playback-shell="storybook"
        data-mira-short-game-layout={compactActivity ? '' : undefined}
        data-mira-compact-student-slide={teaching ? '' : undefined}
        data-mira-compact-student-game={compactActivity && !fullscreen ? '' : undefined}
        data-mira-student-quiz={profile === 'quiz' && !fullscreen ? '' : undefined}
        style={{flex:1,display:'flex',flexDirection:'column',position:'relative',minWidth:0}}
      >
        <div style={{display:'flex',flexDirection:'column',flex:1,minWidth:0,minHeight:0}}>
          {!fullscreen && <header data-mira-chrome="header">Lesson</header>}
          <div data-mira-canvas-area style={{display:'flex',flex:1,minHeight:0}}>
            <div data-mira-canvas-surround style={{display:'flex',flex:1,minHeight:0,justifyContent:'center'}}>
              <div data-testid="board" style={{height:'100%',maxWidth:'100%',aspectRatio:'16 / 9'}}/>
            </div>
          </div>
          <div data-mira-chrome="discussion"
            style={fullscreen ? {position:'absolute',inset:'auto 0 0'} : {flexShrink:0}}>
            <Roundtable
              compactTeachingSceneId={teaching ? 'one' : undefined}
              idleText="Count the row"
              playbackView={{phase:'lecturePaused',bubbleRole:'teacher',sourceText:'Count the row',
                buttonState:'play',isInLiveFlow:false}}
              initialParticipants={[{id:'teacher',name:'Teacher',role:'teacher',avatar:''}]}
              currentSceneIndex={1} scenesCount={4} isPresenting={fullscreen} controlsVisible
              engineMode={playing ? 'playing' : 'paused'} autoPlayLecture={false} onAutoPlayLectureChange={()=>{}}
              sidebarCollapsed={sidebar} onToggleSidebar={()=>setSidebar(!sidebar)}
              chatCollapsed={chat} onToggleChat={()=>setChat(!chat)}
              onPrevSlide={()=>{}}
              onNextSlide={()=>setProfile(({slide:'game',game:'return-slide','return-slide':'quiz'})[profile] ?? 'slide')}
              onPlayPause={()=>setPlaying(!playing)}
              onWhiteboardClose={()=>{}}
              onTogglePresentation={() => {
                const action = fullscreen ? document.exitFullscreen() : root.current.requestFullscreen();
                action.catch(error => {window.fullscreenError = error.message;});
              }}
            />
          </div>
        </div>
        {!chat && (
          <aside
            data-mira-short-game-chat={profile !== 'stock' ? '' : undefined}
            data-testid="notes"
            style={{display:'flex',flexShrink:0}}
          >
            <div data-mira-chrome="chat" style={{width:320}}>Notes and chat</div>
          </aside>
        )}
      </section>
    </main>
  );
}
createRoot(document.querySelector('#app')).render(<App/>);
`;

const mocks: Record<string, string> = {
  "@/lib/hooks/use-i18n": `export const useI18n=()=>({t:k=>k});`,
  "@/lib/store": `const s={stage:{fixedTextbook:true},currentSceneId:"one",scenes:[{id:"one",content:{type:"slide"}}]};export const useStageStore=f=>f?f(s):s;`,
  "@/lib/store/settings": `const s={ttsMuted:false,ttsEnabled:true,asrEnabled:false,ttsVolume:1,chatAreaWidth:320,playbackSpeed:1,setTTSMuted(){},setTTSVolume(){},setPlaybackSpeed(){}};export const useSettingsStore=f=>f(s);export const PLAYBACK_SPEEDS=[1,1.5,2];`,
  "@/lib/hooks/use-audio-recorder": `export const useAudioRecorder=()=>({isRecording:false,isProcessing:false,startRecording(){},stopRecording(){},cancelRecording(){}});`,
  "@/lib/contexts/mira-student-runtime-context": `export const useMiraStudentRuntime=()=>true;export const useMiraStudentRuntimeEvents=()=>null;`,
  "@/lib/mira/student-runtime": `export const getMiraEffectiveAsrEnabled=()=>false;`,
  "@/lib/orchestration/registry/store": `export const useAgentRegistry={getState:()=>({getAgent:()=>undefined})};`,
  "@/components/chat/proactive-card": `export const ProactiveCard=()=>null;`,
  "@/components/ui/avatar-display": `import React from 'react';export const AvatarDisplay=({alt})=><span>{alt}</span>;`,
};

describe.skipIf(process.env.FORMAL_INSPECTION_BROWSER !== "1")("short student teaching slide", () => {
  it("adds slide space in the embedded and fullscreen views while keeping the toolbar and teacher reachable", async () => {
    const require = createRequire(import.meta.url);
    const { build } = createRequire(require.resolve("tsx"))("esbuild");
    const bundle = await build({
      stdin: { contents: app, resolveDir: process.cwd(), loader: "tsx" },
      bundle: true, write: false, format: "iife", platform: "browser", logLevel: "silent",
      define: { "process.env.NODE_ENV": JSON.stringify("test") },
      plugins: [{
        name: "classroom-layout-fixture",
        setup(builder: any) {
          builder.onResolve({ filter: /^@\// }, ({ path }: { path: string }) =>
            mocks[path] ? { path, namespace: "fixture" } : undefined);
          builder.onLoad({ filter: /.*/, namespace: "fixture" }, ({ path }: { path: string }) => ({
            contents: mocks[path], loader: "tsx", resolveDir: process.cwd(),
          }));
        },
      }],
    });
    const tw = require("tailwindcss");
    const twDir = dirname(require.resolve("tailwindcss/package.json"));
    const utility = readFileSync("app/globals.css", "utf8").match(/@utility scrollbar-hide \{[\s\S]*?\n\}/)![0];
    const core = await tw.compile(readFileSync(join(twDir, "index.css"), "utf8") + "\n" + utility);
    const classes = [
      "components/canvas/canvas-toolbar.tsx",
      "components/roundtable/index.tsx",
      "components/roundtable/presentation-speech-overlay.tsx",
    ].map(path => readFileSync(path, "utf8")).join("\n").split(/[\s'"\x60{}(),]+/);
    const css = core.build([...new Set(classes)]) + classroomControlCss() +
      readFileSync("app/mira-student-orbit.css", "utf8") + "\nhtml,body,#app{margin:0;height:100%;overflow:hidden}";
    const scene = '<!doctype html><html data-mira-student-theme="storybook"><head><style>' + css +
      '</style></head><body><div id="app"></div><script>' +
      bundle.outputFiles[0].text.replaceAll("</script", "<\\/script") + '</script></body></html>';
    const server = createServer((request, response) => {
      response.setHeader("content-type", "text/html; charset=utf-8");
      if (request.url === "/lesson") response.end(scene);
      else if (request.url === "/embedded") response.end('<!doctype html><body style="margin:0"><header style="height:60px"></header>' +
        '<iframe allow="fullscreen" allowfullscreen title="Embedded lesson" src="/lesson" style="display:block;width:100vw;height:calc(100vh - 60px);border:0"></iframe>');
      else response.writeHead(404).end();
    });
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const origin = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
    let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
    try {
      browser = await chromium.launch({
        ...(process.env.MIRA_FORMAL_QA_BROWSER_PATH
          ? { executablePath: process.env.MIRA_FORMAL_QA_BROWSER_PATH }
          : { channel: "chrome" }),
        headless: true,
        // The pinned Playwright's RenderDocument switch denies fullscreen in
        // installed Chrome. This loopback fixture uses Chrome's native features.
        args: ["--disable-features="],
      });
      for (const { embedded, hasTouch } of [
        { embedded: false, hasTouch: true },
        { embedded: true, hasTouch: true },
        { embedded: true, hasTouch: false },
      ]) {
        const page = await browser.newPage({ viewport: { width: 640, height: 360 }, hasTouch });
        const activate = (control: Locator) => hasTouch ? control.tap() : control.click();
        page.setDefaultTimeout(8000);
        try {
          await page.route("**/*", route => route.request().url().startsWith(origin + "/") ? route.continue() : route.abort());
          await page.goto(origin + (embedded ? "/embedded" : "/lesson"));
          const frame = embedded ? (await page.locator('iframe').elementHandle())!.contentFrame() : page.mainFrame();
          const classroom = (await frame)!;
          const board = classroom.getByTestId("board");
          await board.waitFor();
          expect(await classroom.evaluate(() => ({
            width: innerWidth,
            height: innerHeight,
            fine: matchMedia("(hover: hover) and (pointer: fine)").matches,
            coarse: matchMedia("(any-pointer: coarse)").matches,
          }))).toEqual({ width: 640, height: embedded ? 300 : 360, fine: !hasTouch, coarse: hasTouch });
          // DOM boxes are in the child's CSS space, including after the iframe
          // enters the browser's fullscreen layer.
          const boardBox = () => board.evaluate(element => {
            const { x, y, width, height } = element.getBoundingClientRect();
            return { x, y, width, height };
          });
          const stock = await boardBox();
          const toolbar = classroom.locator('[data-mira-chrome="playback-controls"]');
          const controls = toolbar.locator("button");
          const originalCount = await controls.count();
          expect(originalCount).toBe(10);
          const verifyControls = async () => {
            const sizes = await controls.evaluateAll(buttons => {
              const boxes = buttons.map(button => button.getBoundingClientRect());
              return buttons.map((button, index) => {
                const box = boxes[index];
                const hit = [[0, 0], [-21.8, 0], [21.8, 0], [0, -21.8], [0, 21.8]].every(([dx, dy]) =>
                  button.contains(document.elementFromPoint(box.x + box.width / 2 + dx, box.y + box.height / 2 + dy)));
                const inViewport = box.left >= 0 && box.top >= 0 && box.right <= innerWidth && box.bottom <= innerHeight;
                const overlaps = boxes.some((other, otherIndex) => index !== otherIndex &&
                  box.right > other.left && box.left < other.right && box.bottom > other.top && box.top < other.bottom);
                return { name: button.getAttribute("aria-label"), width: box.width, height: box.height, hit, inViewport, overlaps };
              });
            });
            expect(sizes).toHaveLength(originalCount);
            expect(sizes.filter(size => size.width < 48 || size.height < 48 || !size.hit || !size.inViewport || size.overlaps)).toEqual([]);
          };
          const select = (name: string) => classroom.evaluate(name => (window as any).setProfile(name), name);
          await select("slide");
          await classroom.locator("[data-mira-compact-student-slide]").waitFor();
          const fitted = await boardBox();
          expect(fitted.width).toBeGreaterThan(stock.width);
          const teacherDock = classroom.locator("[data-mira-roundtable-layout='standard']");
          const shortInteraction = classroom.locator("[data-mira-interaction-row]");
          if (embedded) {
            expect(fitted.height).toBeGreaterThanOrEqual(190);
            expect(fitted.height - stock.height).toBeGreaterThanOrEqual(50);
            expect(await teacherDock.evaluate(node => node.getBoundingClientRect().height)).toBe(48);
            expect(await shortInteraction.isVisible()).toBe(false);
          }
          await verifyControls();
          if (!hasTouch) {
            const play = toolbar.getByRole("button", { name: "Play", exact: true });
            const playSize = await play.evaluate(button => button.getBoundingClientRect().toJSON());
            await play.click({ position: { x: playSize.width / 2 + 21.8, y: playSize.height / 2 } });
            const pause = toolbar.getByRole("button", { name: "Pause", exact: true });
            await pause.waitFor();
            await verifyControls();
            await pause.click();
            await play.waitFor();
          }
          const discussion = classroom.locator("[data-mira-compact-discussion-toggle]");
          if (embedded) {
            const target = await discussion.evaluate(button => {
              const box = button.getBoundingClientRect();
              const row = button.closest("[data-mira-roundtable-layout]")?.getBoundingClientRect();
              return {
                width: box.width, height: box.height,
                inToolbarRow: !!row && box.top >= row.top && box.bottom <= row.bottom,
                hits: [6, 24, 42].flatMap(y => [6, 24, 42].map(x =>
                  button.contains(document.elementFromPoint(box.left + x, box.top + y)))).filter(Boolean).length,
              };
            });
            expect(target).toEqual({ width: 48, height: 48, inToolbarRow: true, hits: 9 });
          }
          await activate(discussion);
          await classroom.locator("[data-mira-speech-stage]").waitFor();
          expect(await boardBox()).toEqual(fitted);
          if (embedded) {
            expect(await shortInteraction.evaluate(row => getComputedStyle(row).position)).toBe("absolute");
          }
          await activate(discussion);
          if (embedded) expect(await shortInteraction.isVisible()).toBe(false);

          await activate(classroom.getByRole("button", { name: "stage.fullscreen", exact: true }));
          await classroom.waitForFunction(() => !!document.fullscreenElement || (window as any).fullscreenError);
          expect(await classroom.evaluate(() => (window as any).fullscreenError)).toBeUndefined();
          await classroom.waitForFunction(() => innerHeight === 360);
          const speech = classroom.locator("[data-mira-left-speech]");
          const teacher = speech.getByRole("button", { name: "edit.nav.expand Teacher", exact: true });
          await teacher.waitFor();
          const presented = await boardBox();
          expect(presented.width).toBeGreaterThan(fitted.width);
          await verifyControls();
          await activate(teacher);
          await speech.getByText("Count the row", { exact: true }).waitFor();
          expect(await boardBox()).toEqual(presented);
          await classroom.getByRole("button", { name: "stage.exitFullscreen", exact: true }).click();
          await classroom.waitForFunction(() => !document.fullscreenElement);
          await classroom.locator("[data-mira-presentation-chrome]").waitFor({ state: "detached" });

          // Keep the real toolbar's notes state through natural Next actions.
          // Horizontal boundaries are stable even when the teacher row changes height.
          const toggleNotes = toolbar.getByRole("button", { name: "Toggle chat", exact: true });
          const next = toolbar.getByRole("button", { name: "Next scene", exact: true });
          const notes = classroom.getByTestId("notes");
          await activate(toggleNotes);
          await notes.waitFor();
          if (embedded) {
            const withNotes = await boardBox();
            const notesBox = await notes.evaluate(node => node.getBoundingClientRect().toJSON());
            expect(withNotes.height).toBeGreaterThanOrEqual(190);
            expect(withNotes.x + withNotes.width).toBeLessThanOrEqual(notesBox.left);
            await activate(discussion);
            const overlay = await shortInteraction.evaluate(node => node.getBoundingClientRect().toJSON());
            expect(overlay.right).toBeLessThanOrEqual(notesBox.left);
            expect(await boardBox()).toEqual(withNotes);
            await activate(discussion);
          }
          const expectedColumn = await notes.evaluate(node => {
            const r = node.getBoundingClientRect();
            return { left: r.left, right: r.right, width: r.width };
          });
          expect(expectedColumn).toEqual({ left: 464, right: 640, width: 176 });
          for (const [profile, marker] of [
            ["slide", "data-mira-compact-student-slide"],
            ["game", "data-mira-compact-student-game"],
            ["return-slide", "data-mira-compact-student-slide"],
            ["quiz", "data-mira-student-quiz"],
          ]) {
            if (profile !== "slide") await activate(next);
            await classroom.locator(`[${marker}]`).waitFor();
            await verifyControls();
            const geometry = await board.evaluate(node => {
              const board = node.getBoundingClientRect();
              const panel = document.querySelector('[data-testid="notes"]')!.getBoundingClientRect();
              return {
                column: { left: panel.left, right: panel.right, width: panel.width },
                boardVisible: board.left >= 0 && board.top >= 0 && board.right <= panel.left
                  && board.bottom <= innerHeight && board.width > 0 && board.height > 0,
              };
            });
            expect(geometry).toEqual({ column: expectedColumn, boardVisible: true });
          }
          await activate(toggleNotes);
          await notes.waitFor({ state: "detached" });
          await verifyControls();

          for (const [profile, marker] of [["game", "data-mira-compact-student-game"], ["quiz", "data-mira-student-quiz"]]) {
            await select(profile);
            await classroom.locator(`[${marker}]`).waitFor();
            await classroom.locator("[data-mira-compact-student-slide]").waitFor({ state: "detached" });
            await verifyControls();
          }
          if (embedded) {
            // Guided media already uses the same host marker in 0339. This
            // fixture only guards shell parity, not the real rope interaction.
            await select("game");
            await classroom.locator("[data-mira-short-game-layout]").waitFor();
            const gameBoard = await boardBox();
            const gameRail = await teacherDock.evaluate(node => node.getBoundingClientRect().height);
            await select("guided");
            await classroom.locator("[data-mira-short-game-layout]").waitFor();
            expect(await boardBox()).toEqual(gameBoard);
            expect(await teacherDock.evaluate(node => node.getBoundingClientRect().height)).toBe(gameRail);
            expect(gameRail).toBe(48);
            await verifyControls();
          }
          if (!hasTouch) {
            const settledWideLayout = () => teacherDock.evaluate(async dock => {
              const board = document.querySelector('[data-testid="board"]')!;
              const transitionNames = new Set<string>();
              let previous = '';
              let stableFrames = 0;
              const deadline = performance.now() + 2000;
              while (performance.now() < deadline) {
                await new Promise(requestAnimationFrame);
                const active = dock.getAnimations().filter(animation => animation.playState === 'running');
                for (const animation of active) {
                  if (animation instanceof CSSTransition) transitionNames.add(animation.transitionProperty);
                }
                const { x, y, width, height } = board.getBoundingClientRect();
                const geometry = { board: { x, y, width, height }, rail: dock.getBoundingClientRect().height };
                const encoded = JSON.stringify(geometry);
                stableFrames = !active.length && encoded === previous ? stableFrames + 1 : 0;
                if (stableFrames >= 3) return { geometry, transitions: [...transitionNames], stableFrames };
                previous = encoded;
              }
              throw new Error('Wide board/dock did not settle: ' + JSON.stringify({ previous, transitions: [...transitionNames] }));
            });
            for (const [width, height] of [[1000, 563], [1280, 720]]) {
              await page.setViewportSize({ width, height });
              await classroom.waitForFunction(([w, h]) => innerWidth === w && innerHeight === h, [width, height - 60]);
              await select("stock");
              await classroom.locator("[data-mira-compact-student-slide], [data-mira-short-game-layout]").waitFor({ state: "detached" });
              const wideStock = await settledWideLayout();
              await select("slide");
              await classroom.locator("[data-mira-compact-student-slide]").waitFor();
              const wideTeaching = await settledWideLayout();
              console.info("0340 settled wide layout", JSON.stringify({ width, height, wideStock, wideTeaching }));
              expect(wideTeaching.geometry).toEqual(wideStock.geometry);
              expect(wideStock.geometry.rail).toBeGreaterThan(48);
              const play = toolbar.getByRole("button", { name: "Play", exact: true });
              expect(await play.evaluate(button => {
                const box = button.getBoundingClientRect();
                return { width: box.width, height: box.height };
              })).toEqual({ width: 30, height: 30 });
            }
          }
        } finally {
          await page.close();
        }
      }
    } finally {
      await browser?.close();
      await new Promise<void>(resolve => server.close(() => resolve()));
    }
  }, 50000);
});
