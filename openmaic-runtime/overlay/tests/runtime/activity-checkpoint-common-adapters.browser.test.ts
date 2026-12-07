import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { chromium, type Browser, type Frame, type Page } from 'playwright-core';
import { CHECKPOINT_VALUE_CODEC, patchCommonActivityCheckpointAdapters } from '@/lib/mira/activity-checkpoint-common-adapters';

type Snapshot = { schemaVersion: string; bindings: Record<string, unknown>; view: Record<string, unknown> };
type CheckpointWindow = Window & {
  miraActivityCheckpoint: { capture(): Snapshot; restore(value: unknown): boolean };
  checkpointNarrations: string[];
};
type Activity = { sceneId: string; sceneTitle: string; htmlPath: string };
type Inventory = { courses: { title: string; activities: Activity[] }[] };

describe('common activity compatibility boundary', () => {
  it('does not opt unknown HTML, a widget API, or an external program into storage', () => {
    for (const html of ['', '<button>Play</button>', '<script>window.getState=()=>({score:1});</script>',
      '<script src="/old-model.js"></script>', '<script>window.miraActivityCheckpoint={version:2};</script>']) {
      expect(patchCommonActivityCheckpointAdapters(html)).toBe(html);
    }
  });

  it('provides a bounded portable value codec without storage, network or executable payloads', () => {
    const helpers = new Function(CHECKPOINT_VALUE_CODEC + ';return {encode:checkpointEncode,decode:checkpointDecode};')() as {
      encode(value: unknown): unknown; decode(value: unknown): unknown;
    };
    const input = { positions: { a: 2 }, selected: new Set(['one', 'two']), placed: new Map([['a', 'left']]) };
    expect(helpers.decode(helpers.encode(input))).toEqual(input);
    for (const invalid of [NaN, Infinity, { prototype: 1 }, new Date(), () => 1,
      { checkpointType: 'set', values: ['duplicate', 'duplicate'] }]) {
      expect(() => helpers.decode(invalid)).toThrow();
    }
    expect(() => helpers.encode(Array.from({ length: 4000 }, () => 0))).toThrow();
  });
});

/** This operator opt-in reads exact archived HTML without copying paid/private
 * course material into fixtures. All browser network requests are aborted.
 * The speech lifecycle is synthetic test evidence, never a listening audit. */
describe.skipIf(process.env.FORMAL_INSPECTION_BROWSER !== '1' || !process.env.MIRA_ACTIVE_CHECKPOINT_INVENTORY)(
  'reviewed common activities in the current course inventory', () => {
    let browser: Browser;
    let activities: { activity: Activity; html: string }[];
    beforeAll(async () => {
      const inventory = JSON.parse(readFileSync(process.env.MIRA_ACTIVE_CHECKPOINT_INVENTORY!, 'utf8')) as Inventory;
      activities = inventory.courses.flatMap(course => course.activities).map(activity => ({ activity,
        html: readFileSync(activity.htmlPath, 'utf8') })).filter(({ html }) =>
        html.includes("const root=document.getElementById('activity-root'), note=document.getElementById('student-note')"));
      expect(activities.length).toBeGreaterThan(500);
      browser = await chromium.launch({ executablePath: process.env.MIRA_FORMAL_QA_BROWSER_PATH ||
        '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
    });
    afterAll(async () => { await browser?.close(); }, 45_000);

    async function createFrame(page: Page, html: string, hold = false): Promise<Frame> {
      const scaffold = `<script>window.checkpointNarrations=[];
        Object.defineProperty(HTMLMediaElement.prototype,'readyState',{configurable:true,get(){return 4;}});
        Object.defineProperty(HTMLMediaElement.prototype,'currentTime',{configurable:true,get(){return this.testTime||0;},set(value){this.testTime=value;this.dispatchEvent(new Event('seeked'));}});
        HTMLMediaElement.prototype.load=function(){this.dispatchEvent(new Event('loadedmetadata'));};
        HTMLMediaElement.prototype.play=function(){this.dispatchEvent(new Event('playing'));return Promise.resolve();};
        window.miraNarrate=cueId=>{checkpointNarrations.push(cueId);if(${hold})return true;queueMicrotask(()=>{
        dispatchEvent(new CustomEvent('mira-narration-state',{detail:{cueId,status:'playing'}}));
        dispatchEvent(new CustomEvent('mira-narration-state',{detail:{cueId,status:'ready'}}));});return true;};</script>`;
      let content = patchCommonActivityCheckpointAdapters(html);
      content = content.replace('const checkpointSchema=', 'window.checkpointCommonIdle=()=>!interactionBusy;const checkpointSchema=');
      content = content.replace(/<script\b[^>]*\bid=["']mira-pre-recorded-audio["'][^>]*>[\s\S]*?<\/script\s*>/i, scaffold);
      if (!content.includes('window.checkpointNarrations=')) content = content.replace(/<head\b[^>]*>/i, match => match + scaffold);
      await page.setContent('<iframe sandbox="allow-scripts" style="width:1100px;height:800px"></iframe>');
      await page.locator('iframe').evaluate((node, content) => { (node as HTMLIFrameElement).srcdoc = content; }, content);
      const frame = (await (await page.locator('iframe').elementHandle())!.contentFrame())!;
      await frame.waitForFunction(() => !!(window as unknown as CheckpointWindow).miraActivityCheckpoint, { timeout: 2500 });
      return frame;
    }
    const capture = (frame: Frame) => frame.evaluate(() => (window as unknown as CheckpointWindow).miraActivityCheckpoint.capture());
    const restore = (frame: Frame, value: Snapshot) => frame.evaluate(value => {
      (window as unknown as CheckpointWindow).checkpointNarrations.length = 0;
      return (window as unknown as CheckpointWindow).miraActivityCheckpoint.restore(value);
    }, value);
    async function newPage() {
      const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
      page.setDefaultTimeout(4000); await page.route('**/*', route => route.abort()); return page;
    }

    it('recognizes every common variant and refuses any changed business program', () => {
      for (const { activity, html } of activities) {
        expect(patchCommonActivityCheckpointAdapters(html), activity.sceneTitle).not.toBe(html);
        expect(patchCommonActivityCheckpointAdapters(html + html)).toBe(html + html);
        const drift = html.replace('interactionBusy=false', 'interactionBusy=true');
        expect(patchCommonActivityCheckpointAdapters(drift), activity.sceneTitle).toBe(drift);
      }
    });

    it('quietly round-trips every exact common program in a real sandboxed browser', async () => {
      const unique = [...new Map(activities.map(entry => [patchCommonActivityCheckpointAdapters(entry.html)
        .match(/const checkpointSchema=([^;]+);/)?.[1], entry])).values()];
      const failures: string[] = [];
      let cursor = 0;
      await Promise.all(Array.from({ length: 1 }, async () => {
        const page = await newPage();
        try {
          while (cursor < unique.length) {
            const { activity, html } = unique[cursor++];
            try {
              const frame = await createFrame(page, html);
              const saved = await capture(frame);
              expect(await restore(frame, saved)).toBe(true);
              expect(await capture(frame)).toEqual(saved);
              expect(await frame.evaluate(() => (window as unknown as CheckpointWindow).checkpointNarrations)).toEqual([]);
              const invalid = structuredClone(saved); invalid.bindings = { ...invalid.bindings, unknownField: 1 };
              expect(await restore(frame, invalid)).toBe(false);
              expect(await capture(frame)).toEqual(saved);
            } catch (error) { failures.push(`${activity.sceneId} ${activity.sceneTitle}: ${String(error)}`); }
          }
        } finally { await page.close(); }
      }));
      expect(failures).toEqual([]);
    }, 180_000);

    it('keeps a genuine non-start action for every common business profile through two new documents and accepts another action', async () => {
      const source = readFileSync(new URL('../../lib/mira/activity-checkpoint-common-adapters.ts', import.meta.url), 'utf8');
      const registry = JSON.parse(source.match(/const REVIEWED_COMMON_PROGRAMS:[^=]+=(\s*\{[\s\S]*?\n\});/)![1]) as Record<string, number>;
      const representatives = new Map<number, { activity: Activity; html: string }>();
      for (const entry of activities) {
        const program = patchCommonActivityCheckpointAdapters(entry.html).match(/mira\.activity-checkpoint\.common\.([^"']+)\.v1/)?.[1];
        if (program && !representatives.has(registry[program])) representatives.set(registry[program], entry);
      }
      expect(representatives.size).toBe(72);
      const failures: string[] = [], page = await newPage();
      const settle = async (frame: Frame) => {
        await frame.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
        await frame.waitForFunction(() => (window as unknown as {checkpointCommonIdle(): boolean}).checkpointCommonIdle(), undefined, { timeout: 12_000 });
      };
      async function begin(frame: Frame) {
        for (const selector of ['#start', '#begin', '#route-start', '#start-btn']) {
          const control = frame.locator(selector);
          if (await control.count() && await control.isVisible() && await control.isEnabled()) { await control.click();
            await expect.poll(() => control.isEnabled(), { timeout: 8000 }).toBe(true); await settle(frame); break; }
        }
      }
      async function act(frame: Frame, before: Snapshot) {
        const controls = frame.locator('button,[role="button"],input[type="range"]');
        for (let index = 0; index < await controls.count(); index++) {
          const control = controls.nth(index);
          const label = await control.evaluate(node => [node.id, node.getAttribute('aria-label') || '', node.textContent || ''].join(' '));
          if (/start|begin|replay|reset|retry|hint|help|重听|再听|重来|清空|重新|重置|提示|示范|撤销|开始|播放老师/i.test(label)
            || !await control.isVisible() || !await control.isEnabled()) continue;
          if (await control.getAttribute('type') === 'range') await control.press('ArrowRight'); else await control.click();
          await settle(frame);
          const saved = await capture(frame);
          if (JSON.stringify(saved.bindings) !== JSON.stringify(before.bindings)) return saved;
        }
        // Model manipulation uses the authored pointer handlers, never a field write.
        for (const canvas of await frame.locator('canvas').all()) {
          const box = await canvas.boundingBox(); if (!box || box.width < 20 || box.height < 20) continue;
          await page.mouse.move(box.x + box.width * .5, box.y + box.height * .55); await page.mouse.down();
          await page.mouse.move(box.x + box.width * .65, box.y + box.height * .6, { steps: 8 }); await page.mouse.up(); await settle(frame);
          const saved = await capture(frame); if (JSON.stringify(saved.bindings) !== JSON.stringify(before.bindings)) return saved;
        }
        throw new Error('no non-start authored domain transition: ' + JSON.stringify(before.bindings));
      }
      try {
        for (const [profile, entry] of representatives) {
          try {
            let frame = await createFrame(page, entry.html); await begin(frame);
            const saved = await act(frame, await capture(frame));
            for (let reload = 0; reload < 2; reload++) {
              frame = await createFrame(page, entry.html);
              expect(await restore(frame, saved)).toBe(true); expect(await capture(frame)).toEqual(saved);
              expect(await frame.evaluate(() => (window as unknown as CheckpointWindow).checkpointNarrations)).toEqual([]);
            }
            const next = await act(frame, saved);
            expect(next.bindings).not.toEqual(saved.bindings);
          } catch (error) { failures.push(`profile ${profile} ${entry.activity.sceneTitle}: ${String(error)}`); }
        }
      } finally { await page.close(); }
      expect(failures).toEqual([]);
    }, 180_000);

    it('keeps a real matched round and feedback across fresh documents without replay or duplicate credit', async () => {
      const entry = activities.find(({ html }) => html.includes('let round=0,started=false,matched=false,feedbackReady=false')
        && html.includes('[data-answer]'))!;
      const page = await newPage();
      try {
        let frame = await createFrame(page, entry.html);
        await frame.locator('#start').click();
        await expect.poll(async () => (await capture(frame)).bindings.started).toBe(true);
        await expect.poll(() => frame.locator('[data-answer]').first().isEnabled()).toBe(true);
        // Each actual option is clicked until the authored model confirms a match.
        for (const answer of await frame.locator('[data-answer]').all()) {
          if ((await capture(frame)).bindings.matched === true) break;
          if (await answer.isVisible()) { await answer.click(); await expect.poll(() => answer.isEnabled()).toBe(true).catch(() => undefined); }
        }
        await expect.poll(async () => (await capture(frame)).bindings.feedbackReady).toBe(true);
        const saved = await capture(frame);
        frame = await createFrame(page, entry.html);
        expect(await restore(frame, saved)).toBe(true);
        expect(await capture(frame)).toEqual(saved);
        expect(await frame.locator('#next').isEnabled()).toBe(true);
        expect(await frame.evaluate(() => (window as unknown as CheckpointWindow).checkpointNarrations)).toEqual([]);
        await frame.locator('#next').click();
        await expect.poll(async () => (await capture(frame)).bindings.round).toBe(1);
      } finally { await page.close(); }
    }, 20_000);

    it('repairs only the exact frozen bird element that previously crashed initial rendering, then restores actual play', async () => {
      const entry = activities.find(({ activity }) => activity.sceneId === '0b3ba8b05c_game')!;
      expect(entry).toBeDefined();
      const corrected = patchCommonActivityCheckpointAdapters(entry.html);
      expect(entry.html.match(/id="option-grass"/g)).toHaveLength(2);
      expect(corrected.match(/id="option-grass"/g)).toHaveLength(1);
      expect(corrected).toContain('id="option-bird" data-mira-picture-choice="bird" aria-label="鸟的翅膀和长尾" data-option="bird"');
      const page = await newPage();
      try {
        const failures: string[] = []; page.on('pageerror', error => failures.push(error.message));
        await page.setContent('<iframe sandbox="allow-scripts" style="width:1100px;height:800px"></iframe>');
        await page.locator('iframe').evaluate((node, content) => { (node as HTMLIFrameElement).srcdoc = content; }, entry.html);
        await expect.poll(() => failures.some(message => message.includes('appendChild'))).toBe(true);
        failures.length = 0;
        let frame = await createFrame(page, entry.html);
        await frame.locator('#start').click();
        await expect.poll(() => frame.locator('#source').isEnabled()).toBe(true);
        await frame.locator('#source').click(); await frame.locator('#option-bird').click();
        await expect.poll(async () => (await capture(frame)).bindings.feedbackReady).toBe(true);
        const saved = await capture(frame);
        frame = await createFrame(page, entry.html);
        expect(await restore(frame, saved)).toBe(true);
        expect(await capture(frame)).toEqual(saved);
        expect(await frame.locator('#pair .feedback-mark').count()).toBe(1);
        await frame.locator('#next').click();
        await expect.poll(async () => (await capture(frame)).bindings.round).toBe(1);
        expect(failures).toEqual([]);
      } finally { await page.close(); }
    }, 20_000);
  },
);
