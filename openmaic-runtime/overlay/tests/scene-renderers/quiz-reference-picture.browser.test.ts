import { classroomControlCss } from '@/lib/ui/classroom-controls';
import { describe, expect, it } from 'vitest';
import { chromium } from 'playwright-core';
import { createRequire } from 'node:module';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

type FixtureWindow = Window & {
  mountReferenceQuiz: (fixed: boolean) => void;
  changeReferenceSource: () => void;
  unmountReferenceQuiz: () => void;
  audioStats: { created: number; plays: number; pauses: number };
  failAudio: () => void;
  shortcutCalls: number;
  posts: unknown[];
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

describe.skipIf(process.env.FORMAL_INSPECTION_BROWSER !== '1')('reference picture viewer', () => {
  it('enlarges the original in both quizzes/fullscreen without changing answers, audio or lesson shortcuts', async () => {
    const require = createRequire(import.meta.url);
    const { build } = createRequire(require.resolve('tsx'))('esbuild');
    const mocks: Record<string, string> = {
      '@/lib/hooks/use-i18n': `export const useI18n=()=>({t:k=>k,locale:'zh-CN'});`,
      '@/lib/store': `const state={stage:{fixedTextbook:true},currentSceneId:'quiz',scenes:[]};export const useStageStore=f=>f(state);useStageStore.getState=()=>state;`,
      '@/lib/contexts/mira-student-runtime-context': `export const useMiraStudentRuntimeEvents=()=>null;`,
      '@/lib/quiz/runtime': `export const createQuizAttemptWriter=()=>({});export const loadQuizAttemptState=async()=>({attemptId:'fixture'});export class QuizRetryProgressedError extends Error {}`,
      '@/lib/quiz/view-state': `export const createQuizViewLifetime=()=>({});export const isQuizRuntimeReady=()=>true;export const persistQuizReview=async()=>{};export const persistQuizRetry=async()=>{};export const persistQuizSubmission=async()=>{};export const quizViewStateFromAttempt=()=>({});export const runQuizPersistenceTransition=async()=>{};`,
      '@/lib/utils/model-config': `export const getCurrentModelConfig=()=>({});`,
      '@/components/audio/speech-button': `export const SpeechButton=()=>null;`,
    };
    const bundle = await build({
      stdin: {
        resolveDir: process.cwd(),
        loader: 'tsx',
        contents: `
import React,{useState} from 'react';import {createRoot} from 'react-dom/client';
import {FixedTextbookQuiz} from './components/scene-renderers/fixed-textbook-quiz';
import {SingleChoiceQuestion} from './components/scene-renderers/quiz-view';
import {beginQuestionNarrationScene,releaseQuestionNarrationScene} from './lib/mira/lecture-audio';
import styles from './components/scene-renderers/picture-quiz-layout.module.css';
const image=(color,w=400,h=300)=>'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'"><rect width="100%" height="100%" fill="'+color+'"/><path d="M0 100H400M0 300H400M0 500H400M0 700H400" stroke="black" stroke-width="4"/></svg>');
const base=window.fixtureQuestion||{id:'q',type:'single',question:'看图，听老师说，再选一张。',visual:{kind:'image',src:image('#d9e8dc',400,800),alt:'reference'},options:['A','B','C'].map(value=>({value,label:value})),optionVisuals:Object.fromEntries(['A','B','C'].map((value,i)=>[value,{kind:'image',src:image(['#7cad98','#e0b183','#8fafd0'][i]),alt:value}]))};
window.posts=[];window.fetch=async(_url,init)=>{if(init?.method==='POST')window.posts.push(JSON.parse(init.body));return{ok:true,json:async()=>({ok:true})}};
const root=createRoot(document.querySelector('#app'));let generation=0;
function Fixture({fixed}){const [value,setValue]=useState();const [q,setQ]=useState(()=>({...base,...(window.referenceTestAudio?{questionAudioUrl:'/api/classroom-media/fixture/audio/q.wav'}:{questionAudioUrl:undefined})}));window.changeReferenceSource=()=>setQ(old=>({...old,visual:{...old.visual,src:image('#c7d4e1',400,700)}}));return <><button id="fullscreen" type="button" onClick={()=>document.querySelector('#classroom').requestFullscreen()}>全屏</button><div className="fixture-lesson">{fixed?<FixedTextbookQuiz questions={[q]}/>:<div className={styles.root} data-quiz-phase="answering" style={{height:"100%"}}><SingleChoiceQuestion question={q} index={0} value={value} onChange={setValue}/></div>}</div><output id="selection">{value||''}</output></>}
window.mountReferenceQuiz=(fixed)=>{beginQuestionNarrationScene('quiz');releaseQuestionNarrationScene('quiz');root.render(<Fixture key={++generation} fixed={fixed}/>)};window.unmountReferenceQuiz=()=>root.render(null);
const params=new URLSearchParams(location.search);const classroom=document.querySelector('#classroom');for(const name of ['w','h']){const n=Number(params.get(name));if(n>=280&&n<=1600)classroom.style[name==='w'?'width':'height']=n+'px'}window.mountReferenceQuiz(params.get('fixed')!=='0');`,
      },
      bundle: true,
      write: false,
      outfile: 'reference-test.js',
      format: 'iife',
      platform: 'browser',
      logLevel: 'silent',
      define: { 'process.env.NODE_ENV': '"test"' },
      plugins: [
        {
          name: 'fixture-integrations',
          setup(b: BuildHooks) {
            b.onResolve({ filter: /^@\// }, (a) =>
              mocks[a.path] ? { path: a.path, namespace: 'mock' } : undefined,
            );
            b.onLoad({ filter: /.*/, namespace: 'mock' }, (a) => ({
              contents: mocks[a.path],
              loader: 'js',
            }));
          },
        },
      ],
    });
    const tw = require('tailwindcss');
    const compiled = await tw.compile(
      readFileSync(join(dirname(require.resolve('tailwindcss/package.json')), 'index.css'), 'utf8'),
    );
    const source =
      ['fixed-textbook-quiz', 'quiz-view', 'quiz-picture', 'quiz-reference-picture']
        .map((f) => readFileSync(`components/scene-renderers/${f}.tsx`, 'utf8'))
        .join('\n') + readFileSync('components/audio/question-narration.tsx', 'utf8');
    const css =
      compiled.build([
        ...new Set(source.split(/[\s'"`{}(),]+/)),
        'sm:grid-cols-[minmax(0,0.8fr)_minmax(0,1.5fr)]',
      ]) +
      '\n' +
      bundle.outputFiles.find((f: BundleFile) => f.path.endsWith('.css')).text +
      classroomControlCss() +
      '\nhtml,body{margin:0;width:100%;height:100%}#classroom{width:100%;height:100%;background:white;overflow:auto}#classroom:fullscreen{width:100%!important;height:100%!important}.fixture-lesson{height:calc(100% - 48px)}#app{height:100%}#fullscreen{height:48px;min-width:48px}';
    const js = bundle.outputFiles.find((f: BundleFile) => f.path.endsWith('.js')).text;
    const html = '<html><body><main id="classroom"><div id="app"></div></main></body></html>';
    // Optional operator fixture uses original local bytes; never calls a provider or a server API.
    if (process.env.MIRA_FORMAL_QA_EXPORT_DIR) {
      let question: unknown = null;
      if (process.env.MIRA_QUIZ_REFERENCE_SCENE) {
        const scene = JSON.parse(readFileSync(process.env.MIRA_QUIZ_REFERENCE_SCENE, 'utf8'));
        question = scene.content.questions[0];
        const embed = (value: unknown): unknown => {
          if (Array.isArray(value)) return value.map(embed);
          if (value && typeof value === 'object')
            return Object.fromEntries(
              Object.entries(value).map(([key, item]) => [
                key,
                key === 'src' &&
                typeof item === 'string' &&
                item.startsWith('/api/classroom-media/')
                  ? 'data:image/png;base64,' +
                    readFileSync(
                      join('data/classrooms', item.slice('/api/classroom-media/'.length)),
                    ).toString('base64')
                  : embed(item),
              ]),
            );
          return value;
        };
        question = embed(question);
      }
      mkdirSync(process.env.MIRA_FORMAL_QA_EXPORT_DIR, { recursive: true });
      writeFileSync(
        join(process.env.MIRA_FORMAL_QA_EXPORT_DIR, 'index.html'),
        html
          .replace(
            '<body>',
            `<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>题干原图组件检查（非正式课堂音频）</title><style>${css}</style></head><body>`,
          )
          .replace(
            '</body>',
            () =>
              `<script>window.fixtureQuestion=${JSON.stringify(question)};</script><script>${js.replaceAll('</script', '<\\/script')}</script></body>`,
          ),
      );
    }
    const browser = await chromium.launch({
      executablePath:
        process.env.MIRA_FORMAL_QA_BROWSER_PATH ||
        '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      headless: true,
    });
    try {
      // The full interaction suite below exercises touch targets. This desktop
      // mount uses the same production CSS entry and actual quiz components.
      const desktop = await browser.newPage({ viewport: { width: 1200, height: 800 } });
      await desktop.route('**/*', (route) => route.abort());
      await desktop.setContent(html);
      await desktop.addStyleTag({ content: css });
      await desktop.addScriptTag({ content: js });
      await desktop.locator('[data-quiz-reference-picture]').first().waitFor();
      const desktopControls = await desktop.locator('[data-mira-control]').evaluateAll(elements =>
        elements.map(element => ({ role: element.getAttribute('data-mira-control'), height: element.getBoundingClientRect().height })),
      );
      expect(desktopControls.length).toBeGreaterThan(0);
      expect(desktopControls.every(control => control.height === (control.role === 'primary' ? 40 : 36))).toBe(true);
      if (process.env.MIRA_FORMAL_QA_EXPORT_DIR)
        await desktop.screenshot({ path: join(process.env.MIRA_FORMAL_QA_EXPORT_DIR, 'unified-controls-desktop.png') });
      for (const viewport of [{ width: 390, height: 563 }, { width: 667, height: 300 }]) {
        await desktop.setViewportSize(viewport);
        await desktop.evaluate(() => (window as unknown as FixtureWindow).mountReferenceQuiz(false));
        await desktop.locator('[data-quiz-reference-picture]').first().waitFor();
        const controls = await desktop.locator('[data-mira-control]').evaluateAll(elements =>
          elements.map(element => element.getBoundingClientRect().height),
        );
        expect(controls.length).toBeGreaterThan(0);
        expect(controls.every(height => height === 36), JSON.stringify({ viewport, controls })).toBe(true);
      }
      await desktop.close();
      const page = await browser.newPage({ viewport: { width: 390, height: 563 }, hasTouch: true });
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.route('**/*', (route) => route.abort());
      await page.setContent(html);
      await page.addStyleTag({ content: css });
      // Requested sizes are lesson-canvas sizes, excluding the fixture-only fullscreen row.
      await page.addStyleTag({ content: '#fullscreen{display:none}.fixture-lesson{height:100%}' });
      await page.evaluate(() => {
        const win = window as unknown as FixtureWindow;
        win.audioStats = { created: 0, plays: 0, pauses: 0 };
        win.shortcutCalls = 0;
        Object.assign(window, { referenceTestAudio: true });
        window.addEventListener('keydown', () => {
          win.shortcutCalls++;
        });
        class FakeAudio extends EventTarget {
          paused = true;
          ended = false;
          currentTime = 0;
          src = '';
          constructor() {
            super();
            win.audioStats.created++;
            win.failAudio = () => {
              this.paused = true;
              this.dispatchEvent(new Event('error'));
            };
          }
          play() {
            this.paused = false;
            win.audioStats.plays++;
            return Promise.resolve();
          }
          pause() {
            if (!this.paused) {
              this.paused = true;
              win.audioStats.pauses++;
              this.dispatchEvent(new Event('pause'));
            }
          }
          removeAttribute() {}
        }
        Object.assign(window, { Audio: FakeAudio });
      });
      await page.addScriptTag({ content: js });
      for (const fixed of [false, true]) {
        await page.evaluate(
          (value) => (window as unknown as FixtureWindow).mountReferenceQuiz(value),
          fixed,
        );
        const choices = page.locator(fixed ? '[role=radio]' : '[data-quiz-option]');
        await choices.last().waitFor();
        await choices.nth(1).click();
        const beforeChoice = await choices.nth(1).getAttribute('class');
        if (!fixed) {
          await page.getByRole('button', { name: '听第 1 题', exact: true }).click();
        }
        await page.getByRole('button', { name: '暂停第 1 题', exact: true }).waitFor();
        const audio = await page.evaluate(() => ({
          ...(window as unknown as FixtureWindow).audioStats,
        }));
        // Each answer picture has a neutral, separate viewer on both real quiz paths.
        const optionViewers = page.locator('[data-quiz-option-picture]');
        expect(await optionViewers.count()).toBe(3);
        expect(await page.locator('[data-quiz-option] button,[role=radio] button').count()).toBe(0);
        expect(new Set(await optionViewers.evaluateAll(els => els.map(el => el.className))).size).toBe(1);
        await page.setViewportSize({ width: 320, height: 563 });
        for (let optionIndex = 0; optionIndex < 3; optionIndex++) {
          const enlarge = page.getByRole('button', { name: `放大第${optionIndex + 1}幅选项图`, exact: true });
          await enlarge.scrollIntoViewIfNeeded();
          const bounds = await enlarge.boundingBox();
          expect(bounds!.width).toBeGreaterThanOrEqual(48);
          expect(bounds!.height).toBeGreaterThanOrEqual(48);
          const originalOptionSrc = await choices.nth(optionIndex).locator('img').getAttribute('src');
          const choiceBox = await choices.nth(optionIndex).boundingBox();
          expect(bounds!.y >= choiceBox!.y + choiceBox!.height || bounds!.x >= choiceBox!.x + choiceBox!.width).toBe(true);
          await enlarge.focus();
          const shortcutCount = await page.evaluate(() => (window as unknown as FixtureWindow).shortcutCalls);
          await page.keyboard.press('Space');
          const optionDialog = page.locator('[data-quiz-reference-dialog]');
          await optionDialog.waitFor();
          expect(await optionDialog.locator('img').getAttribute('src')).toBe(originalOptionSrc);
          await optionDialog.getByRole('button', { name: '放大图片', exact: true }).click();
          expect((await optionDialog.locator('img').boundingBox())!.width).toBeGreaterThanOrEqual(352);
          expect(await optionDialog.getByRole('region').evaluate(el => el.scrollWidth > el.clientWidth)).toBe(true);
          await page.keyboard.press('Escape');
          expect(await optionDialog.count()).toBe(0);
          expect(await enlarge.evaluate(el => el === document.activeElement)).toBe(true);
          expect(await page.evaluate(() => (window as unknown as FixtureWindow).shortcutCalls)).toBe(shortcutCount);
          expect(await choices.nth(1).getAttribute('class')).toBe(beforeChoice);
          if (fixed) expect(await choices.nth(1).getAttribute('aria-checked')).toBe('true');
          else expect(await page.locator('#selection').textContent()).toBe('B');
          expect(await page.evaluate(() => (window as unknown as FixtureWindow).audioStats)).toEqual(audio);
          expect(await page.evaluate(() => (window as unknown as FixtureWindow).posts)).toEqual([]);
        }
        await page.setViewportSize({ width: 390, height: 563 });
        const trigger = page.getByRole('button', { name: '放大题干图片', exact: true });
        const originalSrc = await page.locator('[data-quiz-scene-picture] img').getAttribute('src');
        expect(await page.locator('[data-quiz-scene-picture] > button').count()).toBe(0);
        for (const viewport of [
          { width: 390, height: 563 },
          { width: 667, height: 300 },
          { width: 305, height: 367 },
          { width: 320, height: 351 },
          { width: 320, height: 283 },
          { width: 667, height: 205 },
        ]) {
          await page.setViewportSize(viewport);
          const pictureBox = await page.locator('[data-quiz-scene-picture] img').boundingBox();
          expect(
            pictureBox!.width,
            JSON.stringify({ fixed, viewport, pictureBox }),
          ).toBeGreaterThanOrEqual(96);
          expect(
            pictureBox!.height,
            JSON.stringify({ fixed, viewport, pictureBox }),
          ).toBeGreaterThanOrEqual(96);
          const triggerBox = await trigger.boundingBox();
          expect(triggerBox!.width).toBeGreaterThanOrEqual(48);
          expect(triggerBox!.height).toBeGreaterThanOrEqual(48);
          expect(
            triggerBox!.x >= pictureBox!.x + pictureBox!.width ||
              triggerBox!.x + triggerBox!.width <= pictureBox!.x ||
              triggerBox!.y >= pictureBox!.y + pictureBox!.height ||
              triggerBox!.y + triggerBox!.height <= pictureBox!.y,
            JSON.stringify({ fixed, viewport, triggerBox, pictureBox }),
          ).toBe(true);
          await trigger.focus();
          const beforeOpenShortcuts = await page.evaluate(
            () => (window as unknown as FixtureWindow).shortcutCalls,
          );
          await page.keyboard.press('Space');
          expect(
            await page.evaluate(() => (window as unknown as FixtureWindow).shortcutCalls),
          ).toBe(beforeOpenShortcuts);
          const dialog = page.locator('[data-quiz-reference-dialog]');
          await dialog.waitFor();
          expect(await dialog.locator('img').getAttribute('src')).toBe(originalSrc);
          const dimensions = await dialog.locator('button').evaluateAll((elements) =>
            elements.map((element) => {
              const rect = element.getBoundingClientRect();
              return [rect.width, rect.height];
            }),
          );
          expect(dimensions.every(([w, h]) => w >= 48 && h >= 48)).toBe(true);
          const baseWidth = (await dialog.locator('img').boundingBox())!.width;
          expect(baseWidth).toBeGreaterThan(viewport.width - 80);
          const region = dialog.getByRole('region');
          expect(await region.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
          await dialog.getByRole('button', { name: '放大图片', exact: true }).click();
          expect((await dialog.locator('img').boundingBox())!.width).toBeGreaterThan(
            baseWidth * 1.4,
          );
          expect(await region.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
          await region.evaluate((el) => {
            el.scrollTop = 100;
            el.scrollLeft = 60;
          });
          expect(await region.evaluate((el) => el.scrollTop > 0 && el.scrollLeft > 0)).toBe(true);
          await dialog.getByRole('button', { name: '缩小图片', exact: true }).click();
          expect((await dialog.locator('img').boundingBox())!.width).toBeCloseTo(baseWidth, 0);
          await region.focus();
          const shortcuts = await page.evaluate(
            () => (window as unknown as FixtureWindow).shortcutCalls,
          );
          await page.keyboard.press('ArrowDown');
          await page.keyboard.press('ArrowRight');
          await page.keyboard.press('Space');
          await page.keyboard.press('Escape');
          expect(await dialog.count()).toBe(0);
          expect(await trigger.evaluate((el) => el === document.activeElement)).toBe(true);
          expect(
            await page.evaluate(() => (window as unknown as FixtureWindow).shortcutCalls),
          ).toBe(shortcuts);
          expect(await choices.nth(1).getAttribute('class')).toBe(beforeChoice);
          if (fixed) expect(await choices.nth(1).getAttribute('aria-checked')).toBe('true');
          else expect(await page.locator('#selection').textContent()).toBe('B');
          expect(
            await page.evaluate(() => (window as unknown as FixtureWindow).audioStats),
          ).toEqual(audio);
          expect(await page.evaluate(() => (window as unknown as FixtureWindow).posts)).toEqual([]);
        }
        await page.evaluate(() => (window as unknown as FixtureWindow).failAudio());
        await page.locator('[data-question-narration-controls] > [role=status]').waitFor();
        for (const viewport of [
          { width: 390, height: 563 },
          { width: 667, height: 300 },
          { width: 305, height: 367 },
          { width: 320, height: 351 },
          { width: 320, height: 283 },
          { width: 667, height: 205 },
        ]) {
          await page.setViewportSize(viewport);
          const layout = await page.evaluate(() => {
            const picture = document
              .querySelector('[data-quiz-scene-picture] img')!
              .getBoundingClientRect();
            const controls = [
              ...document.querySelectorAll('[data-question-narration-controls] > button'),
            ].map((e) => e.getBoundingClientRect());
            const options = [...document.querySelectorAll('[role=radio],[data-quiz-option]')].map(
              (e) => e.getBoundingClientRect(),
            );
            const fieldset = document.querySelector('[data-fixed-question]');
            return {
              controls: controls.map((r) => ({
                width: r.width,
                height: r.height,
                visible: r.top >= 0 && r.bottom <= innerHeight,
                separate:
                  r.right <= picture.left ||
                  r.left >= picture.right ||
                  r.bottom <= picture.top ||
                  r.top >= picture.bottom,
              })),
              options: options.map((r) => ({
                width: r.width,
                height: r.height,
                visible: r.top >= 0 && r.bottom <= innerHeight,
              })),
              fieldsetMetrics: fieldset ? {
                clientHeight: fieldset.clientHeight, scrollHeight: fieldset.scrollHeight,
                boxes: [...fieldset.querySelectorAll('[data-quiz-scene-picture],[role=radiogroup],[data-quiz-picture-option],[data-quiz-option-picture]')].map(el => ({ tag: el.tagName, classes: el.className, height: el.getBoundingClientRect().height, top: el.getBoundingClientRect().top })),
              } : null,
              fieldsetOverflow: fieldset
                ? fieldset.scrollHeight > fieldset.clientHeight + 1
                : false,
            };
          });
          expect(layout.controls.length).toBe(2);
          expect(
            layout.controls.every(
              (r) => r.width >= 48 && r.height >= 48 && r.visible && r.separate,
            ),
            JSON.stringify({ fixed, viewport, layout }),
          ).toBe(true);
          expect(
            layout.options.every((r) => r.width >= 48 && r.height >= 48 && r.visible),
            JSON.stringify({ fixed, viewport, layout }),
          ).toBe(true);
          expect(layout.fieldsetOverflow, JSON.stringify({ fixed, viewport, layout })).toBe(false);
          await trigger.click();
          await page.getByRole('button', { name: '关闭大图', exact: true }).click();
          expect(
            await page.locator('[data-question-narration-controls] > [role=status]').count(),
          ).toBe(1);
        }
        await page.getByRole('button', { name: '听第 1 题', exact: true }).click();
        await page.getByRole('button', { name: '暂停第 1 题', exact: true }).waitFor();
        expect(
          await page.locator('[data-question-narration-controls] > [role=status]').count(),
        ).toBe(0);
        await page.locator('#fullscreen').evaluate((el) => {
          Object.assign(el.style, {
            display: 'block',
            position: 'fixed',
            top: '0',
            left: '0',
            zIndex: '100',
          });
        });
        await page.locator('#fullscreen').click();
        await page.waitForFunction(() => !!document.fullscreenElement);
        await page.locator('#fullscreen').evaluate((el) => {
          el.style.display = 'none';
        });
        await trigger.click();
        expect(
          await page
            .locator('[data-quiz-reference-dialog]')
            .evaluate((el) => document.fullscreenElement!.contains(el)),
        ).toBe(true);
        await page.keyboard.press('Escape');
        expect(await page.locator('[data-quiz-reference-dialog]').count()).toBe(0);
        expect(await page.evaluate(() => !!document.fullscreenElement)).toBe(true);
        await trigger.click();
        await page.getByRole('button', { name: '关闭大图', exact: true }).click();
        expect(await trigger.evaluate((el) => el === document.activeElement)).toBe(true);
        await page.evaluate(() => document.exitFullscreen());
        await trigger.click();
        await page.evaluate(() => (window as unknown as FixtureWindow).changeReferenceSource());
        await page.waitForFunction(() => !document.querySelector('[data-quiz-reference-dialog]'));
        await trigger.click();
        await page.evaluate(() => (window as unknown as FixtureWindow).unmountReferenceQuiz());
        await page.waitForFunction(() => !document.querySelector('dialog'));
        expect(await page.locator('dialog').count()).toBe(0);
      }
      for (const fixed of [false, true]) {
        await page.evaluate((value) => {
          Object.assign(window, { referenceTestAudio: false });
          (window as unknown as FixtureWindow).mountReferenceQuiz(value);
        }, fixed);
        const trigger = page.getByRole('button', { name: '放大题干图片', exact: true });
        await trigger.waitFor();
        expect(await page.locator('[data-question-narration-controls] > button').count()).toBe(1);
        expect(await page.locator('[data-quiz-scene-picture] button').count()).toBe(0);
        await trigger.click();
        await page.getByRole('button', { name: '关闭大图', exact: true }).click();
      }
      expect(errors).toEqual([]);
    } finally {
      await browser.close();
    }
  }, 120_000);
});
