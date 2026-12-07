import { describe, expect, it } from 'vitest';
import { chromium } from 'playwright-core';
import { createRequire } from 'node:module';
import { patchHtmlForIframe } from '@/lib/utils/iframe';
import { STUDENT_INTERACTION_OBSERVER } from '@/lib/mira/student-interaction-bridge';

const objective = {
  objectiveIndex: 0,
  demonstration: { sceneId: 'demo', quote: '先看示范' },
  operation: { sceneId: 'operate', controlSelector: '#quantity', action: 'range', value: '12' },
  feedback: {
    sceneId: 'operate',
    selector: '#result',
    textIncludes: '一个十两个一',
    reasonQuote: '十个一是一个十',
  },
  independentJudgment: { sceneId: 'quiz', questionId: 'q4' },
};
const original = `<input aria-label="数量" id="quantity" type="range" min="0" max="20" value="2"><output id="result">两个一</output>
<script>quantity.oninput=()=>{result.textContent=Number(quantity.value)===12?'一个十两个一，因为十个一是一个十':'当前数量'+quantity.value}</script>`;
const escape = (value: string) =>
  value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');

describe.skipIf(process.env.FORMAL_INSPECTION_BROWSER !== '1')(
  'actual student operation browser bridge',
  () => {
    it('includes both choices in each reviewed English row without widening to unrelated groups', async () => {
      const require = createRequire(import.meta.url);
      const { build } = createRequire(require.resolve('tsx'))('esbuild');
      const pairs = [
        ['he', 'him'],
        ['her', 'she'],
        ['we', 'us'],
        ['me', 'i'],
        ['them', 'they'],
      ];
      const plan = {
        ...objective,
        operation: { sceneId: 'operate', controlSelector: '#pick-him', action: 'click' },
        exploration: {
          reset: { selector: '#reset' },
          states: pairs.map((pair) => ({
            operations: [{ selector: '#pick-' + pair[1], action: 'click' }],
          })),
        },
      };
      const groups = pairs
        .map(
          (pair, index) =>
            `<div class="row"><div class="tiles">${pair.map((word) => `<button id="pick-${word}" type="button">${word}</button>`).join('')}<button id="disabled-${index}" disabled></button></div></div>`,
        )
        .join('');
      const html = `<main>${groups}<button id="reset">Reset</button><div><button id="outside">Next</button></div></main><script id="mira-interaction-plan" type="application/json">${JSON.stringify({ schemaVersion: 'mira.openmaic.interaction-design-plan.v2', objectives: [plan] })}</script>`;
      const bundle = await build({
        stdin: {
          resolveDir: process.cwd(),
          loader: 'ts',
          contents: `
          import {studentInteractionObjectives} from './lib/mira/student-interaction-bridge';
          window.controls=studentInteractionObjectives([{id:'operate',order:0,type:'interactive',content:{type:'interactive',html:${JSON.stringify(html)}}}])[0].participationControls;
        `,
        },
        bundle: true,
        write: false,
        format: 'iife',
        platform: 'browser',
        logLevel: 'silent',
      });
      const browser = await chromium.launch({
        executablePath:
          process.env.MIRA_FORMAL_QA_BROWSER_PATH ||
          '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
        headless: true,
      });
      try {
        const page = await browser.newPage();
        await page.route('**/*', (route) => route.abort());
        await page.setContent('<main>Isolated control-scope check</main>');
        await page.addScriptTag({ content: bundle.outputFiles[0].text });
        const controls = await page.evaluate(
          () =>
            (
              window as unknown as {
                controls: Array<{ controlSelector: string; action: string }>;
              }
            ).controls,
        );
        expect(controls.map((control) => control.controlSelector).sort()).toEqual(
          pairs
            .flat()
            .map((word) => '#pick-' + word)
            .sort(),
        );
        expect(controls).toHaveLength(10);
      } finally {
        await browser.close();
      }
    });

    it('retries a delayed private handshake and a rejected save without accepting synthetic clicks', async () => {
      const require = createRequire(import.meta.url);
      const { build } = createRequire(require.resolve('tsx'))('esbuild');
      const plan = {
        ...objective,
        operation: { sceneId: 'operate', controlSelector: '#sample', action: 'click' },
        exploration: { reset: { selector: '#reset' }, states: [] },
      };
      const html = `<div><button id="sample">示范取值</button><button id="alternative">其他取值</button><button id="reset">重置</button><button id="submit" type="SUBMIT">提交</button><button id="disabled" disabled>禁用</button></div><output id="result" style="display:block">等待操作</output><script type="application/json" id="mira-interaction-plan">${JSON.stringify({ schemaVersion: 'mira.openmaic.interaction-design-plan.v2', objectives: [plan] })}</script><script>alternative.onclick=()=>result.textContent='3/5 × 3 = 9/5';setTimeout(()=>{const script=document.createElement('script');script.textContent=${JSON.stringify(STUDENT_INTERACTION_OBSERVER.replace(/^<script[^>]*>/, '').replace(/<\/script>$/, ''))};document.head.append(script);document.body.dataset.observer='ready';},600);</script>`;
      const bundle = await build({
        stdin: {
          resolveDir: process.cwd(),
          loader: 'ts',
          contents: `
        import {connectStudentInteractionFrame,studentInteractionObjectives} from './lib/mira/student-interaction-bridge';
        window.attempts=[];window.saved=false;
        const objectives=studentInteractionObjectives([{id:'operate',order:0,type:'interactive',content:{type:'interactive',html:${JSON.stringify(html)}}}]);
        window.controls=objectives[0].participationControls;
        window.disconnect=connectStudentInteractionFrame({frame:document.querySelector('iframe'),objectives,active:()=>true,onOperation:async op=>{window.attempts.push(op);if(window.attempts.length===1)throw new Error('temporary save failure');window.saved=true;}});
      `,
        },
        bundle: true,
        write: false,
        format: 'iife',
        platform: 'browser',
        logLevel: 'silent',
      });
      const browser = await chromium.launch({
        executablePath:
          process.env.MIRA_FORMAL_QA_BROWSER_PATH ||
          '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
        headless: true,
      });
      try {
        const page = await browser.newPage();
        await page.route('**/*', (route) => route.abort());
        await page.setContent(
          `<iframe sandbox="allow-scripts" style="width:700px;height:200px" srcdoc="${escape(html)}"></iframe>`,
        );
        await page.addScriptTag({ content: bundle.outputFiles[0].text });
        const frame = page.frames().find((frame) => frame !== page.mainFrame())!;
        await frame.waitForSelector('body[data-observer="ready"]');
        await page.waitForTimeout(300); // One handshake retry after the deliberately delayed listener.
        type Host = Window & { attempts: unknown[]; saved: boolean; controls: unknown[] };
        expect(await page.evaluate(() => (window as unknown as Host).controls)).toEqual([
          { controlSelector: '#sample', action: 'click' },
          { controlSelector: '#alternative', action: 'click' },
        ]);
        await frame.getByRole('button', { name: '其他取值' }).click();
        await page.waitForFunction(() => (window as unknown as Host).attempts.length === 1);
        await page.waitForTimeout(50);
        expect(await page.evaluate(() => (window as unknown as Host).saved)).toBe(false);
        await frame.evaluate(() => {
          (document.querySelector('#alternative') as HTMLButtonElement).click();
          window.parent.postMessage(
            {
              type: 'mira:student-interaction',
              observationId: 1,
              operation: { objectiveIndex: 0 },
            },
            '*',
          );
        });
        await page.waitForTimeout(50);
        expect(await page.evaluate(() => (window as unknown as Host).attempts.length)).toBe(1);
        await frame.getByRole('button', { name: '其他取值' }).click(); // Same result must retry the original real observation.
        await page.waitForFunction(() => (window as unknown as Host).saved);
        const attempts = await page.evaluate(() => (window as unknown as Host).attempts);
        expect(attempts).toHaveLength(2);
        expect(attempts[1]).toEqual(attempts[0]);
        expect(attempts[0]).toMatchObject({
          controlSelector: '#alternative',
          feedbackText: '3/5 × 3 = 9/5',
        });
        await frame.getByRole('button', { name: '其他取值' }).click();
        await page.waitForTimeout(50);
        expect(await page.evaluate(() => (window as unknown as Host).attempts.length)).toBe(2);
      } finally {
        await browser.close();
      }
    }, 15_000);

    it('accepts trusted manipulation and rejects teacher scripts, postMessage forgery and stale/hidden channels', async () => {
      const require = createRequire(import.meta.url);
      const { build } = createRequire(require.resolve('tsx'))('esbuild');
      const bundle = await build({
        stdin: {
          resolveDir: process.cwd(),
          loader: 'ts',
          contents: `
      import {connectStudentInteractionFrame} from './lib/mira/student-interaction-bridge';
      window.events=[]; window.active=true;
      window.connect=()=>{ window.disconnect?.(); window.disconnect=connectStudentInteractionFrame({
        frame:document.querySelector('iframe'), objectives:${JSON.stringify([objective])},
        active:()=>window.active, onOperation:async op=>{window.events.push(op);} }); };
      window.connect();`,
        },
        bundle: true,
        write: false,
        format: 'iife',
        platform: 'browser',
        logLevel: 'silent',
      });
      const browser = await chromium.launch({
        executablePath:
          process.env.MIRA_FORMAL_QA_BROWSER_PATH ||
          '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
        headless: true,
      });
      try {
        const page = await browser.newPage();
        await page.route('**/*', (route) => route.abort());
        await page.setContent(
          `<iframe sandbox="allow-scripts" srcdoc="${escape(patchHtmlForIframe(original))}"></iframe>`,
        );
        await page.addScriptTag({ content: bundle.outputFiles[0].text });
        const frame = page.frames().find((frame) => frame !== page.mainFrame())!;
        await frame.evaluate(() => {
          const range = document.querySelector('input')!;
          range.value = '12';
          range.dispatchEvent(new Event('input', { bubbles: true }));
          window.parent.postMessage({ objectiveIndex: 0, passed: true }, '*');
        });
        await page.waitForTimeout(100);
        expect(
          await page.evaluate(() => (window as unknown as { events: unknown[] }).events),
        ).toEqual([]);
        // Reset via page script; only subsequent trusted keyboard input may complete.
        await frame.evaluate(() => {
          const range = document.querySelector('input')!;
          range.value = '11';
          document.querySelector('output')!.textContent = '当前数量11';
        });
        await frame.getByRole('slider').focus();
        await frame.getByRole('slider').press('ArrowRight');
        await page.waitForFunction(
          () => (window as unknown as { events: unknown[] }).events.length === 1,
        );
        expect(
          await page.evaluate(() => (window as unknown as { events: unknown[] }).events[0]),
        ).toMatchObject({
          objectiveIndex: 0,
          value: '12',
          feedbackText: '一个十两个一，因为十个一是一个十',
        });
        // A kept-alive scene may still run scripts, but its closed/hidden host port is inert.
        await page.evaluate(() => {
          const w = window as unknown as { active: boolean; disconnect: () => void };
          w.active = false;
          w.disconnect();
        });
        await frame.evaluate(() => {
          const range = document.querySelector('input')!;
          range.value = '11';
          document.querySelector('output')!.textContent = '当前数量11';
        });
        await frame.getByRole('slider').press('ArrowRight');
        await page.waitForTimeout(100);
        expect(
          await page.evaluate(() => (window as unknown as { events: unknown[] }).events.length),
        ).toBe(1);
        // Re-entry opens a fresh channel; the old document's observation cannot cross a scene swap.
        await page.evaluate(() => {
          const w = window as unknown as { active: boolean; connect: () => void };
          w.active = true;
          w.connect();
        });
        await frame.evaluate(() => {
          const range = document.querySelector('input')!;
          range.value = '11';
          document.querySelector('output')!.textContent = '当前数量11';
        });
        await frame.getByRole('slider').press('ArrowRight');
        await page.waitForFunction(
          () => (window as unknown as { events: unknown[] }).events.length === 2,
        );
        // A real value change is participation even if visible rounded feedback
        // stays the same. Hidden descendant text is not needed as evidence.
        await page.evaluate(() => (window as unknown as { connect: () => void }).connect());
        await frame.evaluate(() => {
          const range = document.querySelector('input')!,
            result = document.querySelector('output')!;
          range.value = '11';
          result.innerHTML =
            '<span>可见结果没有变化</span><span id="hidden-result" style="display:none">等待</span>';
          range.oninput = () => {
            document.querySelector('#hidden-result')!.textContent =
              '一个十两个一，因为十个一是一个十';
          };
        });
        await frame.getByRole('slider').press('ArrowRight');
        await page.waitForTimeout(100);
        expect(
          await page.evaluate(() => (window as unknown as { events: unknown[] }).events.length),
        ).toBe(3);
        await page.evaluate(() => (window as unknown as { connect: () => void }).connect());
        await frame.evaluate(() => {
          const range = document.querySelector('input')!,
            result = document.querySelector('output')!;
          range.value = '11';
          result.textContent = '当前数量11';
          result.style.opacity = '0';
          range.oninput = () => {
            result.textContent = '一个十两个一，因为十个一是一个十';
          };
        });
        await frame.getByRole('slider').press('ArrowRight');
        await page.waitForTimeout(100);
        expect(
          await page.evaluate(() => (window as unknown as { events: unknown[] }).events.length),
        ).toBe(3);
      } finally {
        await browser.close();
      }
    }, 30_000);
  },
);
