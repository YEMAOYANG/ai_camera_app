import { classroomControlCss } from '@/lib/ui/classroom-controls';
import { describe, expect, it } from 'vitest';
import { chromium } from 'playwright-core';
import { createRequire } from 'node:module';
import { readFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';

type FixtureWindow = Window & {
  mountResultQuiz: (restoreWrong?: boolean) => void;
  posts: Array<{ answers: Record<string, string> }>;
};
type BundleFile = { path: string; text: string };
type BuildHooks = {
  onResolve: (options: { filter: RegExp }, callback: (args: { path: string }) => { path: string; namespace: string } | undefined) => void;
  onLoad: (options: { filter: RegExp; namespace: string }, callback: (args: { path: string }) => { contents: string; loader: string }) => void;
};

describe.skipIf(process.env.FORMAL_INSPECTION_BROWSER !== '1')('fixed textbook result pictures', () => {
  it('keeps preanswer selection neutral and uses server check/cross results at 390 and 320 pixels', async () => {
    const require = createRequire(import.meta.url);
    const { build } = createRequire(require.resolve('tsx'))('esbuild');
    const mocks: Record<string, string> = {
      '@/lib/store': `const state={stage:{fixedTextbook:true},currentSceneId:'quiz',scenes:[]};export const useStageStore=f=>f(state);useStageStore.getState=()=>state;`,
      '@/lib/contexts/mira-student-runtime-context': `export const useMiraStudentRuntimeEvents=()=>null;`,
    };
    const bundle = await build({
      stdin: { resolveDir: process.cwd(), loader: 'tsx', contents: `
import React from 'react';import {createRoot} from 'react-dom/client';import {FixedTextbookQuiz} from './components/scene-renderers/fixed-textbook-quiz';
const picture=color=>'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="white"/><g fill="'+color+'"><rect x="20" y="50" width="95" height="200"/><rect x="150" y="50" width="95" height="200"/><rect x="280" y="50" width="95" height="200"/></g></svg>');
const question={id:'q',type:'single',question:'听老师说，再选一幅图。',answer:'B',hasAnswer:true,analysis:'原分析保持不变',visual:{kind:'image',src:picture('#c9dfd0'),alt:'情境图'},options:['A','B','C'].map(value=>({value,label:value})),optionVisuals:Object.fromEntries(['A','B','C'].map((value,i)=>[value,{kind:'image',src:picture(['#75a98d','#d4a26a','#849fbd'][i]),alt:'选项'+value}]))};
const root=createRoot(document.querySelector('#app'));let generation=0;
const result=response=>({questionId:'q',response,correct:response==='B',explanation:'原分析保持不变',correctAnswer:'B'});
window.mountResultQuiz=(restoreWrong=false)=>{window.posts=[];window.fetch=async(url,init)=>{let saved=restoreWrong?[result('A')]:[];if(init?.method==='POST'){const body=JSON.parse(init.body);window.posts.push(body);saved=[result(body.answers.q)]}return{ok:true,json:async()=>({ok:true,partial:{results:saved}})}};root.render(<FixedTextbookQuiz key={++generation} questions={[question]}/>)};window.mountResultQuiz();` },
      bundle: true, write: false, outfile: 'fixed-result-test.js', format: 'iife', platform: 'browser', logLevel: 'silent',
      define: { 'process.env.NODE_ENV': '"test"' },
      plugins: [{ name: 'fixture-integrations', setup(b: BuildHooks) {
        b.onResolve({ filter: /^@\// }, a => mocks[a.path] ? { path: a.path, namespace: 'mock' } : undefined);
        b.onLoad({ filter: /.*/, namespace: 'mock' }, a => ({ contents: mocks[a.path], loader: 'js' }));
      } }],
    });
    const compiled = await require('tailwindcss').compile(readFileSync(join(dirname(require.resolve('tailwindcss/package.json')), 'index.css'), 'utf8'));
    const source = ['fixed-textbook-quiz', 'quiz-picture', 'quiz-reference-picture'].map(file => readFileSync(`components/scene-renderers/${file}.tsx`, 'utf8')).join('\n') + readFileSync('components/audio/question-narration.tsx', 'utf8');
    const css = compiled.build([...new Set(source.split(/[\s'"`{}(),]+/)), 'sm:grid-cols-[minmax(0,0.8fr)_minmax(0,1.5fr)]']) + '\n' + bundle.outputFiles.find((file: BundleFile) => file.path.endsWith('.css')).text + classroomControlCss() + '\nhtml,body,#app{margin:0;width:100%;height:100%}';
    const js = bundle.outputFiles.find((file: BundleFile) => file.path.endsWith('.js')).text;
    const browser = await chromium.launch({ executablePath: process.env.MIRA_FORMAL_QA_BROWSER_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 563 }, hasTouch: true });
      const errors: string[] = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.route('**/*', route => route.abort());
      await page.setContent('<html><body><main id="app"></main></body></html>');
      await page.addStyleTag({ content: css });
      await page.addScriptTag({ content: js });
      for (const width of [390, 320]) {
        await page.setViewportSize({ width, height: 563 });
        const choices = page.getByRole('radio');
        for (const answer of ['A', 'B']) {
          await page.evaluate(() => (window as unknown as FixtureWindow).mountResultQuiz());
          await choices.last().waitFor();
          expect(await page.locator('[data-quiz-result-symbol]').count()).toBe(0);
          expect(await page.locator('[data-quiz-option-result]').count()).toBe(0);
          expect(new Set(await choices.evaluateAll(elements => elements.map(element => element.className))).size).toBe(1);
          const choice = page.getByRole('radio', { name: answer, exact: true });
          await choice.click();
          const selectedClass = await choice.getAttribute('class');
          const other = page.getByRole('radio', { name: answer === 'A' ? 'B' : 'A', exact: true });
          await other.click();
          expect(await other.getAttribute('class')).toBe(selectedClass);
          expect(await page.locator('[data-quiz-result-symbol]').count()).toBe(0);
          await choice.click();
          for (const button of await page.locator('[data-quiz-option-picture]').all()) {
            const box = await button.boundingBox();
            expect(box!.width).toBeGreaterThanOrEqual(48); expect(box!.height).toBeGreaterThanOrEqual(48);
          }
          await page.getByRole('button', { name: '完成练习', exact: true }).click();
          await page.locator('[data-quiz-selected-feedback]').waitFor();
          expect(await choice.getAttribute('aria-checked')).toBe('true');
          expect(await choice.getAttribute('data-quiz-option-result')).toBe(answer === 'B' ? 'correct' : 'incorrect');
          expect(await page.getByRole('radio', { name: 'B', exact: true }).getAttribute('data-quiz-option-result')).toBe('correct');
          if (answer === 'A') {
            expect(await page.getByRole('radio', { name: 'B', exact: true }).getAttribute('aria-checked')).toBe('false');
            expect(await choice.getAttribute('class')).not.toContain('bg-[#e1eee3]');
            expect(await page.locator('[data-quiz-option-status="incorrect"] svg.lucide-x').count()).toBe(1);
          }
          expect(await page.locator('[data-quiz-selected-feedback] [data-quiz-result-symbol]').getAttribute('data-quiz-result-symbol')).toBe(answer === 'B' ? 'correct' : 'incorrect');
          expect(await page.locator('[data-quiz-selected-feedback]').textContent()).toContain('原分析保持不变');
          const posts = await page.evaluate(() => (window as unknown as FixtureWindow).posts);
          expect(posts).toEqual([{ answers: { q: answer } }]);
          for (const option of await page.locator('[data-quiz-picture-option]').all()) {
            const image = await option.locator('[role="radio"] img').boundingBox();
            const status = await option.locator('[data-quiz-option-status]').boundingBox();
            expect(image!.height).toBeGreaterThanOrEqual(48);
            expect(status!.y).toBeGreaterThanOrEqual(image!.y + image!.height - 1);
          }
          const enlarge = page.getByRole('button', { name: '放大第1幅选项图', exact: true });
          await enlarge.click();
          const dialog = page.locator('[data-quiz-reference-dialog]');
          await dialog.getByRole('button', { name: '放大图片', exact: true }).click();
          expect((await dialog.locator('img').boundingBox())!.width).toBeGreaterThanOrEqual(352);
          await page.keyboard.press('Escape');
          expect(await choice.getAttribute('aria-checked')).toBe('true');
          expect(await page.evaluate(() => (window as unknown as FixtureWindow).posts)).toEqual(posts);
          // Cover supplementary text: the actual shape remains present and visible.
          const mask = await page.addStyleTag({ content: 'h2,p,legend,[role="radio"]>.sr-only{font-size:0!important;color:transparent!important}' });
          const mark = page.locator('[data-quiz-selected-feedback] [data-quiz-result-symbol]');
          await mark.scrollIntoViewIfNeeded();
          expect(await mark.isVisible()).toBe(true);
          expect((await mark.locator('svg').boundingBox())!.width).toBeGreaterThanOrEqual(28);
          if (process.env.MIRA_FORMAL_QA_EXPORT_DIR) {
            mkdirSync(process.env.MIRA_FORMAL_QA_EXPORT_DIR, { recursive: true });
            await page.screenshot({ path: join(process.env.MIRA_FORMAL_QA_EXPORT_DIR, `fixed-result-${width}-${answer}.png`) });
          }
          await mask.evaluate(element => (element as Element).remove());
          expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        }
        await page.evaluate(() => (window as unknown as FixtureWindow).mountResultQuiz(true));
        await page.locator('[data-quiz-selected-feedback]').waitFor();
        expect(await page.getByRole('radio', { name: 'A', exact: true }).getAttribute('aria-checked')).toBe('true');
        expect(await page.getByRole('radio', { name: 'B', exact: true }).getAttribute('aria-checked')).toBe('false');
        expect(await page.locator('[data-quiz-selected-feedback] svg.lucide-x').count()).toBe(1);
        expect(await page.evaluate(() => (window as unknown as FixtureWindow).posts)).toEqual([]);
      }
      expect(errors).toEqual([]);
    } finally { await browser.close(); }
  }, 60000);
});
