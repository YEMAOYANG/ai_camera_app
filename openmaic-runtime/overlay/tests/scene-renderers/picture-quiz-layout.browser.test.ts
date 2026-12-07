import { describe, expect, it } from 'vitest';
import { chromium } from 'playwright-core';
import { createRequire } from 'node:module';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { classroomControlCss } from '../../lib/ui/classroom-controls';

type FixtureWindow = Window & {
  mountQuiz: (fixed: boolean, count: number, hasScene?: boolean) => void;
  mountScene: (type: 'slide' | 'interactive') => void;
  posts: Array<{ answers: Record<string, string> }>;
  mountStudentQuiz: (fixed: boolean, hasScene: boolean, kind?: 'quiz' | 'slide') => number;
  showStudentQuizToast: () => void;
};
type BundleFile = { path: string; text: string };
type BuildHooks = {
  onResolve: (
    options: { filter: RegExp },
    callback: (args: { path: string }) => { path: string; namespace: string } | undefined,
  ) => void;
  onLoad: (
    options: { filter: RegExp; namespace: string },
    callback: (args: { path: string }) => { contents: string; loader: string },
  ) => void;
};

describe.skipIf(process.env.FORMAL_INSPECTION_BROWSER !== '1')(
  'picture question mobile layout',
  () => {
    it('keeps all choices visible, equal before answering, and preserves exact submitted answers', async () => {
      const require = createRequire(import.meta.url);
      const { build } = createRequire(require.resolve('tsx'))('esbuild');
      const mocks: Record<string, string> = {
        '@/components/stage/scene-renderer': `export const SceneRenderer=()=>window.quizContent;`,
        '@/lib/contexts/scene-context': `export const SceneProvider=({children})=>children;`,
        '@/components/whiteboard': `export const Whiteboard=()=>null;`,
        '@/components/canvas/canvas-toolbar': `export const CanvasToolbar=()=>null;`,
        '@/components/scene-renderers/classroom-complete': `export const ClassroomCompletePageConnected=()=>null;`,
        '@/lib/workbench/panel-context': `export const useInWorkbenchPanel=()=>false;`,
        '@/lib/mira/student-classroom-pages': `export const useStudentClassroomPages=()=>null;`,
        '@/lib/hooks/use-i18n': `export const useI18n=()=>({t:k=>k,locale:'zh-CN'});`,
        '@/lib/store': `const state={get stage(){return {fixedTextbook:window.quizTestFixed??true}},currentSceneId:'quiz',scenes:[]};export const useStageStore=f=>f(state);useStageStore.getState=()=>state;`,
        '@/lib/contexts/mira-student-runtime-context': `export const useMiraStudentRuntimeEvents=()=>null;export const useMiraStudentRuntime=()=>true;`,
        '@/lib/quiz/runtime': `export const createQuizAttemptWriter=()=>({flushDraft:async()=>{},scheduleDraft(){}});export const loadQuizAttemptState=async()=>({attemptId:'test'});export class QuizRetryProgressedError extends Error {}`,
        '@/lib/quiz/view-state': `export const createQuizViewLifetime=()=>({invalidate(){}});export const isQuizRuntimeReady=gate=>gate.status==='ready';export const persistQuizReview=async()=>{};export const persistQuizRetry=async()=>{};export const persistQuizSubmission=async()=>{};export const quizViewStateFromAttempt=()=>({phase:'not_started',answers:{},results:[]});export const runQuizPersistenceTransition=async()=>{};`,
        '@/lib/utils/model-config': `export const getCurrentModelConfig=()=>({});`,
        '@/components/audio/speech-button': `export const SpeechButton=()=>null;`,
      };
      const bundle = await build({
        stdin: {
          resolveDir: process.cwd(),
          loader: 'tsx',
          contents: `
import React from 'react';import {createRoot} from 'react-dom/client';
import {CanvasArea} from './components/canvas/canvas-area';
import {CanvasToolbar} from './components/canvas/canvas-toolbar';
import {Toaster,toast} from 'sonner';
import {FixedTextbookQuiz} from './components/scene-renderers/fixed-textbook-quiz';
import {QuizView,SingleChoiceQuestion} from './components/scene-renderers/quiz-view';
import styles from './components/scene-renderers/picture-quiz-layout.module.css';
const picture=(color)=>'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="'+color+'"/><circle cx="200" cy="150" r="70" fill="white"/></svg>');
let generation=0;window.mountQuiz=(fixed,count,hasScene=true)=>{generation++;const q={id:'q',type:'single',question:'下一步用哪个动作？请听老师说，再看图选择。',questionAudioUrl:'/api/classroom-media/test/audio/question.wav',options:Array.from({length:count},(_,i)=>({value:String(i),label:'图'+i})),optionVisuals:Object.fromEntries(Array.from({length:count},(_,i)=>[String(i),{kind:'image',src:picture(['#428c72','#df8a50','#6983b4'][i]),alt:'picture'+i}])),visual:hasScene?{kind:'image',src:picture('#e2e9cd'),alt:'scene'}:undefined};window.posts=[];window.fetch=async(_url,init)=>{if(init?.method==='POST')window.posts.push(JSON.parse(init.body));return{ok:true,json:async()=>init?.method==='POST'?{ok:true,partial:{results:[{questionId:'q',response:'1',correct:true,explanation:'选对了',correctAnswer:'1'}]}}:{ok:true}}};window.quizContent=fixed?<FixedTextbookQuiz key={'fixed'+count+':'+generation} questions={[q]}/>:<div className={styles.root} data-quiz-phase='answering' style={{height:'100%',display:'flex',flexDirection:'column'}}><div data-quiz-answer-header style={{display:'flex',justifyContent:'space-between',alignItems:'center',flexShrink:0}}>答题中<button style={{minHeight:48,minWidth:48}}>✓</button></div><div data-quiz-question-scroll style={{flex:1,overflowY:'auto'}}><SingleChoiceQuestion question={q} index={0} onChange={()=>{}}/></div></div>;root.render(<CanvasArea currentScene={{id:'quiz',type:'quiz',content:{type:'quiz',questions:[q]}}} mode='playback' hideToolbar currentSceneIndex={0} scenesCount={1} engineState='idle' whiteboardOpen={false}/>);};const root=createRoot(document.querySelector('#app'));window.mountScene=(type)=>{window.quizContent=<iframe title='activity' srcDoc='<button>Play</button>'/>;root.render(<CanvasArea currentScene={{id:type,type,content:{type}}} mode='playback' hideToolbar currentSceneIndex={0} scenesCount={1} engineState='idle' whiteboardOpen={false}/>);};window.mountQuiz(true,3);

window.mountStudentQuiz=(fixed,hasScene,kind='quiz')=>{
  generation++;
  window.quizTestFixed=fixed;
  const makeQuestion=id=>({
    id,type:'single',question:'请听题，再选一幅图。',questionAudioUrl:'/api/classroom-media/test/audio/question.wav',
    options:['0','1','2'].map(value=>({value,label:'图'+value})),
    optionVisuals:Object.fromEntries(['0','1','2'].map((value,index)=>[value,{kind:'image',src:picture(['#428c72','#df8a50','#6983b4'][index]),alt:'choice '+value}])),
    visual:hasScene?{kind:'image',src:picture('#e2e9cd'),alt:'scene'}:undefined,
  });
  const questions=[makeQuestion('one'),makeQuestion('two')];
  const quiz=kind==='quiz';
  window.quizContent=quiz?<QuizView key={generation} stageId='quiz-test' sceneId='quiz' questions={questions}/>:<span>Slide</span>;
  root.render(<>
    <div data-mira-classroom-root style={{height:'100%',overflow:'hidden'}}>
      <div data-quiz-fixture={generation} data-mira-playback-shell='storybook' data-mira-student-quiz={quiz?'':undefined}
        style={{height:'100%',display:'flex',flexDirection:'column',overflow:'hidden'}}>
        <div data-mira-chrome='scene-sidebar' data-mira-sidebar-collapsed='true' style={{width:0}}/>
        <header data-mira-chrome='header' style={{height:48,flexShrink:0}}>Classroom</header>
        <div style={{flex:1,minHeight:0,overflow:'hidden'}}>
          <CanvasArea currentScene={{id:kind,type:kind,content:{type:kind,questions}}} mode='playback'
            hideToolbar currentSceneIndex={0} scenesCount={2} engineState='idle' whiteboardOpen={false}/>
        </div>
        <div data-mira-chrome='discussion' style={{flexShrink:0}}>
          <div data-mira-fixed-textbook={fixed?'':undefined} data-mira-roundtable-layout='standard'
            style={{height:fixed?216:192}}>
            <div><CanvasToolbar currentSceneIndex={0} scenesCount={2} engineState='idle' whiteboardOpen={false}
              sidebarCollapsed onToggleSidebar={()=>{}} onPrevSlide={()=>{}} onNextSlide={()=>{}}
              onPlayPause={()=>{}} onWhiteboardClose={()=>{}} onToggleMute={()=>{}} audioPlaybackAvailable
              onToggleAutoPlay={()=>{}} onCycleSpeed={()=>{}} onTogglePresentation={()=>{}} onToggleChat={()=>{}} /></div>
            <div data-mira-interaction-row/>
          </div>
        </div>
      </div>
    </div>
    <Toaster position='top-center'/>
  </>);
  return generation;
};
window.showStudentQuizToast=()=>{
  toast.message('课堂提示',{id:'qa-notice-'+generation,description:'这条提示仍然可以查看。',duration:Infinity,
    action:{label:'知道了',onClick:()=>{}}});
};
`,
        },
        bundle: true,
        write: false,
        outfile: 'quiz-test.js',
        format: 'iife',
        platform: 'browser',
        logLevel: 'silent',
        define: { 'process.env.NODE_ENV': '"test"' },
        plugins: [
          {
            name: 'app-integrations',
            setup(b: BuildHooks) {
              b.onResolve({ filter: /^@\// }, (a: { path: string }) =>
                mocks[a.path] ? { path: a.path, namespace: 'mock' } : undefined,
              );
              b.onLoad({ filter: /.*/, namespace: 'mock' }, (a: { path: string }) => ({
                contents: mocks[a.path],
                loader: 'js',
              }));
            },
          },
        ],
      });
      const tw = require('tailwindcss');
      const compiled = await tw.compile(
        readFileSync(
          join(dirname(require.resolve('tailwindcss/package.json')), 'index.css'),
          'utf8',
        ),
      );
      const files = ['fixed-textbook-quiz.tsx', 'quiz-view.tsx', 'quiz-picture.tsx']
        .map((f) => `components/scene-renderers/${f}`)
        .concat('components/audio/question-narration.tsx', 'components/canvas/canvas-area.tsx',
          'components/canvas/canvas-toolbar.tsx');
      const source = files.map((f) => readFileSync(f, 'utf8')).join('\n');
      const css =
        compiled.build([
          ...new Set(source.split(/[\s'"`{}(),]+/)),
          'sm:grid-cols-[minmax(0,0.8fr)_minmax(0,1.5fr)]',
        ]) +
        '\n' +
        bundle.outputFiles.find((f: BundleFile) => f.path.endsWith('.css')).text +
        '\nhtml,body,#app{height:100%;width:100%;margin:0}';
      const js = bundle.outputFiles.find((f: BundleFile) => f.path.endsWith('.js')).text;
      const studentCss = readFileSync(join(dirname(require.resolve('sonner')), 'styles.css'), 'utf8')
        + '\n' + readFileSync('app/mira-student-orbit.css', 'utf8') + classroomControlCss();
      if (process.env.MIRA_FORMAL_QA_EXPORT_DIR) {
        mkdirSync(process.env.MIRA_FORMAL_QA_EXPORT_DIR, { recursive: true });
        writeFileSync(
          join(process.env.MIRA_FORMAL_QA_EXPORT_DIR, 'picture-quiz.html'),
          `<html><head><style>${css}</style></head><body><div id="app"></div><script>${js.replaceAll('</script', '<\\/script')}</script></body></html>`,
        );
      }
      const browser = await chromium.launch({
        executablePath:
          process.env.MIRA_FORMAL_QA_BROWSER_PATH ||
          '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
        headless: true,
      });
      try {
        const page = await browser.newPage({
          viewport: { width: 390, height: 564 },
          hasTouch: true,
        });
        await page.route('**/*', (r) => r.abort());
        await page.setContent('<html><body><div id="app"></div></body></html>');
        await page.addStyleTag({ content: css });
        await page.addScriptTag({ content: js });
        // Heights cover the lesson viewport after chrome, plus a short landscape.
        for (const fixed of [false, true])
          for (const count of [2, 3])
            for (const hasScene of [true, false])
              for (const viewport of [
                { width: 320, height: 390 },
                { width: 305, height: 367 },
                { width: 320, height: 351 },
                { width: 320, height: 283 },
                { width: 390, height: 564 },
                { width: 844, height: 300 },
                { width: 844, height: 220 },
                { width: 667, height: 205 },
              ]) {
                await page.setViewportSize(viewport);
                await page.evaluate(
                  ({ fixed, count, hasScene }) =>
                    (window as unknown as FixtureWindow).mountQuiz(fixed, count, hasScene),
                  { fixed, count, hasScene },
                );
                const options = page.locator(fixed ? '[role=radio]' : '[data-quiz-option]');
                await options.last().waitFor();
                await page.waitForFunction(
                  (count) =>
                    document.querySelectorAll('[role=radio],[data-quiz-option]').length === count &&
                    !document.querySelector('[role=radio]:disabled'),
                  count,
                );
                // A container query resolves after the new scene is laid out.
                await page.evaluate(
                  () =>
                    new Promise<void>((resolve) =>
                      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
                    ),
                );
                await page.waitForFunction(() => {
                  const card = document.querySelector('[data-quiz-picture-card]');
                  return (
                    (!card || getComputedStyle(card).transform === 'none') &&
                    document.getAnimations().every((animation) => animation.playState !== 'running')
                  );
                });
                const canvas = await page
                  .locator('[data-mira-canvas-surround] > div')
                  .first()
                  .boundingBox();
                expect(canvas?.width).toBe(viewport.width - 16);
                if (hasScene) {
                  const scene = await page
                    .getByRole('img', { name: 'scene', exact: true })
                    .boundingBox();
                  expect(scene!.height, JSON.stringify({ fixed, count, viewport, scene })).toBeGreaterThanOrEqual(96);
                  expect(scene!.width, JSON.stringify({ fixed, count, viewport, scene })).toBeGreaterThanOrEqual(96);
                }
                const boxes = await options.evaluateAll((elements) =>
                  elements.map((el) => {
                    const r = el.getBoundingClientRect();
                    let top = 0,
                      left = 0,
                      right = innerWidth,
                      bottom = innerHeight;
                    for (let parent = el.parentElement; parent; parent = parent.parentElement) {
                      const style = getComputedStyle(parent),
                        box = parent.getBoundingClientRect();
                      if (/auto|scroll|hidden|clip/.test(style.overflowY)) {
                        top = Math.max(top, box.top + parent.clientTop);
                        bottom = Math.min(bottom, box.top + parent.clientTop + parent.clientHeight);
                      }
                      if (/auto|scroll|hidden|clip/.test(style.overflowX)) {
                        left = Math.max(left, box.left + parent.clientLeft);
                        right = Math.min(right, box.left + parent.clientLeft + parent.clientWidth);
                      }
                    }
                    const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
                    const image = el.querySelector('img');
                    const imageBox = image?.getBoundingClientRect();
                    let unclipped = true;
                    for (
                      let parent = image?.parentElement;
                      parent && parent !== el;
                      parent = parent.parentElement
                    ) {
                      if (getComputedStyle(parent).clip !== 'auto') unclipped = false;
                    }
                    const imageVisible =
                      !!image?.complete &&
                      image.naturalWidth > 0 &&
                      !!imageBox &&
                      imageBox.width >= 48 &&
                      imageBox.height >= 48 &&
                      unclipped &&
                      imageBox.x >= r.x &&
                      imageBox.y >= r.y &&
                      imageBox.right <= r.right + 1 &&
                      imageBox.bottom <= r.bottom + 1;
                    return {
                      x: r.x,
                      y: r.y,
                      width: r.width,
                      height: r.height,
                      bottom: r.bottom,
                      right: r.right,
                      fullyVisible:
                        r.top >= top &&
                        r.left >= left &&
                        r.bottom <= bottom + 1 &&
                        r.right <= right + 1,
                      receivesPointer: !!hit && el.contains(hit),
                      imageVisible,
                    };
                  }),
                );
                for (const box of boxes) {
                  expect(box.fullyVisible, JSON.stringify({ fixed, count, viewport, boxes })).toBe(
                    true,
                  );
                  expect(box.receivesPointer).toBe(true);
                  expect(box.imageVisible, JSON.stringify({ fixed, count, viewport, boxes })).toBe(
                    true,
                  );
                  expect(
                    box.width,
                    JSON.stringify({ fixed, count, viewport, boxes }),
                  ).toBeGreaterThanOrEqual(48);
                  expect(box.height).toBeGreaterThanOrEqual(48);
                  expect(box.y).toBeGreaterThanOrEqual(0);
                  expect(box.x).toBeGreaterThanOrEqual(0);
                  expect(
                    box.bottom,
                    JSON.stringify({ fixed, count, viewport, boxes }),
                  ).toBeLessThanOrEqual(viewport.height);
                  expect(box.right).toBeLessThanOrEqual(viewport.width);
                }
                expect(
                  Math.max(...boxes.map((b) => b.width)) - Math.min(...boxes.map((b) => b.width)),
                ).toBeLessThan(1);
                if (fixed) {
                  await options.nth(0).click();
                  await options.nth(1).click();
                  await page.getByRole('button', { name: '完成练习' }).click();
                  await page.waitForFunction(
                    () => (window as unknown as FixtureWindow).posts.length === 1,
                  );
                  expect(
                    await page.evaluate(() => (window as unknown as FixtureWindow).posts),
                  ).toEqual([{ answers: { q: '1' } }]);
                }
              }
        // The adaptive question branch must not stretch ordinary slide content.
        await page.setViewportSize({ width: 844, height: 390 });
        await page.evaluate(() => (window as unknown as FixtureWindow).mountScene('slide'));
        await page.getByTitle('activity').waitFor();
        const slide = await page.locator('[data-mira-canvas-surround] > div').first().boundingBox();
        expect(slide!.width / slide!.height).toBeCloseTo(16 / 9, 2);
        await page.evaluate(() => (window as unknown as FixtureWindow).mountScene('interactive'));
        const frame = await page.getByTitle('activity').elementHandle();
        await page.setViewportSize({ width: 390, height: 844 });
        expect(await frame!.evaluate((element) => element.isConnected)).toBe(true);
        const activity = await page
          .locator('[data-mira-canvas-surround] > div')
          .first()
          .boundingBox();
        expect(activity!.width).toBe(374);

        // Embed both real quiz renderers in the default short classroom shell,
        // including the actual CanvasArea, toolbar, student CSS, and Sonner portal.
        page.setDefaultTimeout(5000);
        await page.addStyleTag({ content: studentCss });
        await page.evaluate(() => document.documentElement.setAttribute('data-mira-student-theme', 'storybook'));
        const hitBox = (element: Element) => {
          const r = element.getBoundingClientRect();
          const radius = parseFloat(getComputedStyle(element).borderTopLeftRadius);
          const diagonal = Math.abs(r.width - r.height) < 1 && radius >= r.width / 2 ? 15 : 21;
          const samples = [
            [0, 0], [-21, 0], [21, 0], [0, -21], [0, 21],
            [-diagonal, -diagonal], [-diagonal, diagonal], [diagonal, -diagonal], [diagonal, diagonal],
          ];
          const misses = [];
          for (const [dx, dy] of samples) {
            const hit = document.elementFromPoint(r.left + r.width / 2 + dx, r.top + r.height / 2 + dy);
            if (!element.contains(hit)) misses.push([dx, dy, hit?.tagName, hit?.getAttribute('aria-label')]);
          }
          return {
            reachable: r.width >= 44 && r.height >= 44 && misses.length === 0,
            label: element.getAttribute('aria-label'),
            rect: [r.x, r.y, r.width, r.height],
            misses,
          };
        };
        const embeddedViewports = [
          { width: 640, height: 360 },
          { width: 480, height: 360 },
          { width: 1280, height: 800 },
        ];
        const embeddedCases = embeddedViewports.flatMap(view =>
          [true, false].flatMap(fixed => [true, false].map(hasScene => ({ view, fixed, hasScene }))),
        );
        for (const { view, fixed, hasScene } of embeddedCases) {
          await page.setViewportSize(view);
          const generation = await page.evaluate(({ fixed, hasScene }) =>
            (window as unknown as FixtureWindow).mountStudentQuiz(fixed, hasScene), { fixed, hasScene });
          await page.locator(`[data-quiz-fixture="${generation}"]`).waitFor();
          const sidebar = page.locator('[data-mira-sidebar-collapsed="true"]');
          await sidebar.waitFor({ state: 'attached' });
          if (view.width <= 640) {
            expect(await sidebar.evaluate(el => getComputedStyle(el).pointerEvents)).toBe('none');
          }
          if (!fixed) {
            const start = page.getByRole('button', { name: 'quiz.startQuiz', exact: true });
            await start.waitFor();
            await page.waitForFunction(() => document.getAnimations().every(a => a.playState !== 'running'));
            const hit = await start.evaluate(hitBox);
            expect(hit.reachable, JSON.stringify({ view, hasScene, ...hit })).toBe(true);
            await start.click();
          }
          const options = page.locator(fixed ? '[role=radio]' : '[data-quiz-option]');
          await expect.poll(() => options.count()).toBe(3);
          const narration = page.getByRole('button', { name: '听第 1 题', exact: true });
          const next = page.getByRole('button', { name: '下一题', exact: true });
          await narration.waitFor();
          await page.waitForFunction(() => {
            const motion = document.querySelector('[data-quiz-answer-header]')?.parentElement;
            const transform = motion ? getComputedStyle(motion).transform : 'none';
            const settled = transform === 'none' || new DOMMatrixReadOnly(transform).isIdentity;
            return settled && document.getAnimations().every(a => a.playState !== 'running');
          });
          const bar = page.locator('[data-mira-roundtable-layout="standard"]');
          expect((await bar.boundingBox())?.height).toBe(view.width <= 640 ? 105 : fixed ? 216 : 192);
          if (view.width > 640) {
            const desktopLayout = await page.evaluate(() => {
              const shell = document.querySelector('[data-mira-student-quiz]')!;
              const measure = () => [
                '[data-mira-canvas-surround]',
                '[data-mira-roundtable-layout="standard"]',
                '[data-mira-chrome="playback-controls"]',
                '[role="radio"], [data-quiz-option]',
              ].map(selector => {
                const element = shell.querySelector(selector)!;
                const style = getComputedStyle(element);
                return [element.getBoundingClientRect().toJSON(), style.display, style.overflowX];
              });
              const scoped = measure();
              shell.removeAttribute('data-mira-student-quiz');
              const baseline = measure();
              shell.setAttribute('data-mira-student-quiz', '');
              return { scoped, baseline };
            });
            expect(desktopLayout.scoped).toEqual(desktopLayout.baseline);
          }
          const notice = page.locator('[data-sonner-toast][data-visible="true"]');
          for (const toast of [false, true]) {
            if (toast) await page.evaluate(() => (window as unknown as FixtureWindow).showStudentQuizToast());
            await notice.waitFor({ state: toast ? 'visible' : 'detached' });
            if (toast) {
              if (view.width <= 640) {
                const box = await notice.boundingBox();
                expect(box!.y + box!.height).toBeLessThanOrEqual(48);
              }
            }
            await page.waitForFunction(() => document.getAnimations().every(a => a.playState !== 'running'));
            for (const [index, option] of (await options.all()).entries()) {
              const initial = await option.evaluate(hitBox);
              if (view.width > 640 && !initial.reachable) await option.scrollIntoViewIfNeeded();
              const hit = await option.evaluate(hitBox);
              if (view.width > 640 && !fixed && hasScene && !toast && index === 0) {
                console.info('Desktop reference quiz first answer', { initial: initial.reachable, afterScroll: hit.reachable });
              }
              expect(hit.reachable, JSON.stringify({ fixed, view, hasScene, toast, ...hit })).toBe(true);
              expect(await option.locator('img').evaluate(async img => {
                await (img as HTMLImageElement).decode();
                return (img as HTMLImageElement).naturalWidth > 0;
              })).toBe(true);
            }
            for (const control of [narration, next]) {
              if (view.width > 640) await control.scrollIntoViewIfNeeded();
              const hit = await control.evaluate(hitBox);
              expect(hit.reachable, JSON.stringify({ fixed, view, hasScene, toast, ...hit })).toBe(true);
            }
          }
          await notice.getByRole('button', { name: '知道了' }).click();
          await notice.waitFor({ state: 'detached' });
          if (view.width <= 640) {
            const toolbar = bar.locator('[data-mira-chrome="playback-controls"]');
            const buttons = await toolbar.locator('button[data-mira-control="toolbar"]').all();
            expect(buttons).toHaveLength(10);
            for (const button of buttons) {
              // Only the toolbar can pan at 480px. The quiz controls above must
              // all pass hit testing from the initial scroll position.
              const scroll = view.width === 480 ? await button.evaluate(el => {
                const row = el.closest<HTMLElement>('[data-mira-chrome="playback-controls"]')!;
                const viewportRight = Math.min(row.getBoundingClientRect().right, innerWidth);
                row.scrollLeft += Math.max(0, Math.ceil(el.getBoundingClientRect().right - viewportRight));
                return { clientWidth: row.clientWidth, scrollWidth: row.scrollWidth, scrollLeft: row.scrollLeft, viewportRight };
              }) : undefined;
              const hit = await button.evaluate(hitBox);
              expect(hit.reachable, JSON.stringify({ fixed, view, hasScene, ...hit, scroll })).toBe(true);
            }
            await toolbar.evaluate(row => { row.scrollLeft = 0; });
          }
          await options.nth(1).click();
          await next.click();
          await page.getByRole('button', { name: '听第 2 题', exact: true }).waitFor();
        }
        await page.setViewportSize({ width: 640, height: 360 });
        const slideGeneration = await page.evaluate(() =>
          (window as unknown as FixtureWindow).mountStudentQuiz(true, false, 'slide'));
        await page.locator(`[data-quiz-fixture="${slideGeneration}"]`).waitFor();
        expect(await page.locator('[data-mira-student-quiz]').count()).toBe(0);
        expect((await page.locator('[data-mira-roundtable-layout="standard"]').boundingBox())?.height).toBe(153);
      } finally {
        await browser.close();
      }
    }, 100000);
  },
);
