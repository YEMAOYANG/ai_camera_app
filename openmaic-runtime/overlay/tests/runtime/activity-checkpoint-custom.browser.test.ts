import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { chromium, type Browser, type Frame, type Page } from 'playwright-core';
import { patchCustomActivityCheckpointAdapters } from '@/lib/mira/activity-checkpoint-custom-adapters';

type Activity = { sceneId: string; sceneTitle: string; htmlPath: string; nativeJourney?: boolean };
type Inventory = { courses: { title: string; activities: Activity[] }[] };
type Checkpoint = { schemaVersion: string; domain: Record<string, unknown>; replayCue: number | null };
type ActivityWindow = Window & { miraActivityCheckpoint: {
  capture(): Checkpoint; restore(value: unknown): boolean;
}; checkpointNarrations: string[] };
const inventoryPath = process.env.MIRA_ACTIVITY_CHECKPOINT_INVENTORY;
const inventory: Inventory = inventoryPath ? JSON.parse(readFileSync(inventoryPath, 'utf8')) : { courses: [] };
const discovery = inventory.courses.flatMap(course => course.activities.map(activity => ({ ...activity, course: course.title })))
  .filter(activity => readFileSync(activity.htmlPath, 'utf8').includes('/* Actual course activity engine.'));

describe.skipIf(process.env.FORMAL_INSPECTION_BROWSER !== '1' || !inventoryPath)('reviewed discovery checkpoints', () => {
  let browser: Browser;
  beforeAll(async () => {
    expect(discovery.length).toBeGreaterThan(0);
    browser = await chromium.launch({ executablePath: process.env.MIRA_FORMAL_QA_BROWSER_PATH ||
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
  });
  afterAll(async () => { await browser?.close(); });

  async function mount(page: Page, html: string): Promise<Frame> {
    const media = `<script id="mira-pre-recorded-audio">
      window.checkpointNarrations=[];
      window.miraCancelNarration=()=>true;
      window.miraNarrate=cueId=>{checkpointNarrations.push(cueId);queueMicrotask(()=>{
        dispatchEvent(new CustomEvent('mira-narration-state',{detail:{cueId,status:'playing'}}));
        dispatchEvent(new CustomEvent('mira-narration-state',{detail:{cueId,status:'ready'}}));
      });return true;};
    </script>`;
    const revised = patchCustomActivityCheckpointAdapters(html);
    expect(revised).not.toBe(html);
    const isolated = revised.replace(/<script\b[^>]*\bid=["']mira-pre-recorded-audio["'][^>]*>[\s\S]*?<\/script\s*>/i, media);
    await page.setContent('<iframe id="game" sandbox="allow-scripts" style="width:1100px;height:800px;border:0"></iframe>');
    await page.locator('#game').evaluate((node, content) => { (node as HTMLIFrameElement).srcdoc = content; }, isolated);
    const frame = (await (await page.locator('#game').elementHandle())!.contentFrame())!;
    await frame.waitForFunction(() => !!(window as unknown as ActivityWindow).miraActivityCheckpoint);
    return frame;
  }
  const capture = (frame: Frame) => frame.evaluate(() => (window as unknown as ActivityWindow).miraActivityCheckpoint.capture());

  it.each(discovery)('$course / $sceneTitle restores an actual action into fresh documents', async activity => {
    const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
    page.setDefaultTimeout(5000);
    await page.route('**/*', route => route.abort());
    try {
      const html = readFileSync(activity.htmlPath, 'utf8');
      let frame = await mount(page, html);
      await frame.getByRole('button', { name: '听老师说', exact: true }).click();
      await expect.poll(async () => (await capture(frame)).domain.admitted).toBe(true);
      const initial = await capture(frame);
      // A genuine child action through the frozen engine. Each mechanism has a
      // different domain transition; no state mutation or input replay is used.
      const name = activity.sceneTitle;
      if (name.includes('找到要数')) await frame.locator('[data-object="pot"]').click();
      else if (name.includes('数过的')) {
        await frame.locator('[data-item="pot-0"]').click();
        await frame.getByRole('button', { name: '放到数过的地方', exact: true }).first().click();
      } else if (name.includes('窗户')) await frame.getByRole('button', { name: '向右移动', exact: true }).click();
      else if (name.includes('指一层')) await frame.getByRole('button', { name: '上一层', exact: true }).click();
      else if (name.includes('再数数')) await frame.locator('[data-item="cone-0"]').click();
      else if (name.includes('放大镜')) await frame.getByRole('button', { name: '看看这个部位', exact: true }).first().click();
      else if (name.includes('寻植')) {
        await frame.getByRole('button', { name: '听下一个线索', exact: true }).click();
        await frame.locator('[data-object="willow"]').click();
      } else if (name.includes('画个圈')) {
        await frame.locator('[data-object="grass"]').click();
        await frame.getByRole('button', { name: '圈住选中的图片', exact: true }).click();
      } else if (name.includes('翻翻看')) await frame.locator('[data-card="0"]').click();
      else if (name.includes('观察卡')) await frame.locator('[data-object="sunflower"]').click();
      else throw new Error('Unreviewed discovery mechanism: ' + name);
      await expect.poll(async () => JSON.stringify((await capture(frame)).domain)).not.toBe(JSON.stringify(initial.domain));
      const saved = await capture(frame);
      for (let repeat = 0; repeat < 2; repeat++) {
        frame = await mount(page, html);
        expect(await frame.evaluate(value => (window as unknown as ActivityWindow).miraActivityCheckpoint.restore(value), saved)).toBe(true);
        expect(await capture(frame)).toEqual(saved);
        expect(await frame.evaluate(() => (window as unknown as ActivityWindow).checkpointNarrations)).toEqual([]);
        expect(await frame.locator('#activity').getAttribute('data-admitted')).toBe('true');
        const before = await capture(frame);
        expect(await frame.evaluate(value => (window as unknown as ActivityWindow).miraActivityCheckpoint.restore(value),
          { ...saved, domain: { ...saved.domain, floor: 8 } })).toBe(false);
        expect(await capture(frame)).toEqual(before);
      }
      // A restored replay remains a real playback request, with no synthetic
      // completion or repeated accepted-object/answer mutation.
      const beforeReplay = await capture(frame);
      await frame.getByRole('button', { name: '重听', exact: true }).click();
      await expect.poll(() => frame.evaluate(() => (window as unknown as ActivityWindow).checkpointNarrations.length)).toBe(1);
      expect((await capture(frame)).domain).toEqual(beforeReplay.domain);
    } finally { await page.close(); }
  }, 20_000);
});
