import { readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { injectStudentActivityControls, planStudentActivityControls,
  STUDENT_ACTIVITY_CONTROLS_MESSAGE } from '@/lib/interactive/student-activity-controls';
import { classroomControlCss } from '@/lib/ui/classroom-controls';
import { injectIntoDocumentHead } from '@/lib/utils/html-document';

type ShapeWindow = Window & {
  K: {
    begin(): void;
    onState(state: Record<string, unknown>): void;
    log: string[];
    errs: string[];
    game: { current: { auto: boolean; data: {
      total: number; progress: number; w: { col: number; cells: number[][]; filled: Set<number> };
    } } };
  };
};

const key = ['a'.repeat(64), 'b'.repeat(64), 'shapeBridge', '1'].join(':');
const enabled = process.env.FORMAL_INSPECTION_BROWSER === '1' && !!process.env.MIRA_SHAPE_BRIDGE_HTML;

describe.skipIf(!enabled)('approved shape bridge compact controls', () => {
  it.each([
    { width: 640, height: 360, slot: { left: 8, top: 56, width: 623, height: 143 } },
    { width: 1000, height: 563, slot: { left: 8, top: 56, width: 983, height: 300 } },
  ])('uses original trusted move, rotate and place inputs at $width × $height', async ({ width, height, slot }) => {
    const browser = await chromium.launch({
      executablePath: process.env.MIRA_FORMAL_QA_BROWSER_PATH ||
        '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    });
    try {
      const html = readFileSync(process.env.MIRA_SHAPE_BRIDGE_HTML!, 'utf8');
      const plan = planStudentActivityControls(slot, slot, key);
      expect(plan).not.toBeNull();
      const page = await browser.newPage({ viewport: { width, height }, hasTouch: true });
      page.setDefaultTimeout(5000);
      await page.route('**/*', route => route.abort());
      await page.setContent('<style>body{margin:0}</style><main></main>');
      const content = injectIntoDocumentHead(injectStudentActivityControls(html, key),
        '<style>' + classroomControlCss('iframe') + '</style>');
      await page.evaluate(({ content, slot, key, plan, type }) => {
        const iframe = document.createElement('iframe');
        iframe.sandbox.add('allow-scripts');
        iframe.style.cssText = `position:absolute;border:0;left:${slot.left}px;top:${slot.top}px;
          width:${slot.width}px;height:${slot.height}px`;
        iframe.srcdoc = content;
        iframe.addEventListener('load', () => iframe.contentWindow!.postMessage({ type, key, plan }, '*'));
        document.querySelector('main')!.append(iframe);
      }, { content, slot, key, plan, type: STUDENT_ACTIVITY_CONTROLS_MESSAGE });
      const frame = (await page.locator('iframe').elementHandle())!;
      const game = (await frame.contentFrame())!;
      await game.waitForFunction(() => !!(window as unknown as ShapeWindow).K?.game?.current);
      await game.evaluate(() => {
        const K = (window as unknown as ShapeWindow).K;
        K.begin();
        K.onState({ demo: true, level: 1 });
      });
      await game.waitForFunction(() => (window as unknown as ShapeWindow).K.log.some((entry: string) => entry === 'demo:action:1'));
      await game.evaluate(() => (window as unknown as ShapeWindow).K.onState({ demo: false, level: 1 }));
      await game.locator('[data-mira-student-activity-rails]').waitFor({ state: 'attached' });
      const handoff = await game.evaluate(() => {
        const g = (window as unknown as ShapeWindow).K.game.current;
        return { auto: g.auto, total: g.data.total, progress: g.data.progress, filled: g.data.w.filled.size };
      });
      expect(handoff).toEqual({ auto: false, total: 0, progress: 0, filled: 0 });
      const canvas = await game.locator('#cv').evaluate(element => element.getBoundingClientRect().toJSON());
      const buttons = game.locator('[data-mira-student-activity-rail-button]');
      await buttons.first().waitFor({ state: 'visible' });
      expect(await buttons.count()).toBe(6);
      const measured: { label: string; width: number; height: number }[] = [];
      for (const button of await buttons.all()) {
        const box = await button.evaluate(element => {
          const rect = element.getBoundingClientRect();
          return { ...rect.toJSON(), visible: element.contains(document.elementFromPoint(
            rect.left + rect.width / 2, rect.top + rect.height / 2)) };
        });
        expect(box.width).toBeGreaterThanOrEqual(44);
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.visible).toBe(true);
        measured.push({ label: (await button.getAttribute('aria-label'))!, width: box.width, height: box.height });
        const overlapWidth = Math.min(canvas.right, box.right) - Math.max(canvas.left, box.left);
        const overlapHeight = Math.min(canvas.bottom, box.bottom) - Math.max(canvas.top, box.top);
        expect(overlapWidth <= 0 || overlapHeight <= 0).toBe(true);
      }
      const snapshot = () => game.evaluate(() => {
        const g = (window as unknown as ShapeWindow).K.game.current;
        return { col: g.data.w.col, cells: JSON.stringify(g.data.w.cells),
          filled: g.data.w.filled.size, progress: g.data.progress, total: g.data.total };
      });
      const tap = async (input: string) => {
        const button = game.locator('[data-arc-input="' + input + '"]');
        const point = await button.evaluate(element => {
          const rect = element.getBoundingClientRect();
          if (!element.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2))) {
            throw new Error('Shape bridge input is covered');
          }
          return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
        });
        expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName,
          { x: slot.left + point.x, y: slot.top + point.y })).toBe('IFRAME');
        await page.touchscreen.tap(slot.left + point.x, slot.top + point.y);
        await page.waitForTimeout(60);
      };
      const initial = await snapshot();
      await tap('right');
      expect((await snapshot()).col).toBe(initial.col + 1);
      await tap('up');
      expect((await snapshot()).cells).not.toBe(initial.cells);
      for (let turn = 0; turn < 3; turn++) await tap('up');
      expect((await snapshot()).cells).toBe(initial.cells);
      await tap('action');
      await game.waitForFunction(() => (window as unknown as ShapeWindow).K.game.current.data.progress > 0);
      const placed = await snapshot();
      expect(placed.filled).toBe(initial.filled + 1);
      expect(placed.total).toBeGreaterThan(0);
      console.log(JSON.stringify({ viewport: [width, height], controls: measured, handoff, initial, placed }));
      expect(await game.evaluate(() => (window as unknown as ShapeWindow).K.errs)).toEqual([]);
    } finally {
      await browser.close();
    }
  }, 30000);
});
