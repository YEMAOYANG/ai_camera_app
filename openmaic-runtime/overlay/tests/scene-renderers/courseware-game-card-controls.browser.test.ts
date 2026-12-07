import { chromium } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { COURSEWARE_GAME_CARD_SCALE_MESSAGE } from '@/lib/ui/classroom-controls';
import { patchHtmlForIframe } from '@/lib/utils/iframe';

const card = `<!doctype html><html><head><style>
  body { overflow: hidden; }
  #cv { position: absolute; left: 50%; top: 50%; width: 1280px; height: 720px;
    margin: -360px 0 0 -640px; transform: scale(var(--k)); overflow: hidden; }
  #gcard { position: absolute; inset: 0; display: grid; place-items: center; }
  .card { padding: 40px 70px; text-align: center; font-size: 38px; }
  #cv #gcard .btn.xl { height: 96px; min-width: 236px; border-radius: 24px; }
</style></head><body>
  <div id="cv"><div id="gcard"><div class="card"><p>第 1 关</p>
    <button class="btn xl" id="g-next">下一关</button>
    <button class="btn xl" id="g-retry" hidden>再试一次</button>
  </div></div></div>
  <script>
    function fit() {
      const root = document.documentElement;
      const scale = Math.min((root.clientWidth || innerWidth) / 1280, (root.clientHeight || innerHeight) / 720);
      root.style.setProperty('--k', scale > 0 ? scale : 1);
    }
    window.addEventListener('resize', fit);
    fit();
    const next = document.querySelector('#g-next'), retry = document.querySelector('#g-retry');
    next.onclick = () => { next.hidden = true; retry.hidden = false; };
    retry.onclick = () => { retry.hidden = true; next.hidden = false; };
  </script>
</body></html>`;

describe.skipIf(process.env.FORMAL_INSPECTION_BROWSER !== '1')('courseware game card touch targets', () => {
  it.each([
    { name: 'responsive', width: 623, height: 131, scale: 1 },
    { name: 'fixed', width: 1280, height: 720, scale: 131 / 720 },
  ])('keeps both controls tappable inside a 640 × 360 $name classroom', async ({ width, height, scale }) => {
    const browser = await chromium.launch({
      executablePath: process.env.MIRA_FORMAL_QA_BROWSER_PATH ||
        (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : undefined),
    });
    try {
      const page = await browser.newPage({ viewport: { width: 640, height: 360 }, hasTouch: true });
      page.setDefaultTimeout(5000);
      await page.setContent('<main></main>');
      await page.evaluate(({ html, type, width, height, scale }) => {
        const frame = document.createElement('iframe');
        frame.sandbox.add('allow-scripts');
        frame.style.cssText = `position:absolute;left:8px;top:116px;border:0;width:${width}px;height:${height}px;
          transform:scale(${scale});transform-origin:top left`;
        frame.srcdoc = html;
        frame.addEventListener('load', () => frame.contentWindow?.postMessage({ type, scale }, '*'));
        document.querySelector('main')?.append(frame);
      }, { html: patchHtmlForIframe(card), type: COURSEWARE_GAME_CARD_SCALE_MESSAGE, width, height, scale });

      const frame = page.frameLocator('iframe');
      const next = frame.getByRole('button', { name: '下一关' });
      const retry = frame.getByRole('button', { name: '再试一次' });
      await next.waitFor();
      await frame.locator('html[style*="--mira-widget-scale"]').waitFor({ state: 'attached' });
      const iframe = page.locator('iframe');
      const bounds = await iframe.evaluate(element => ({
        box: element.getBoundingClientRect().toJSON() as DOMRect, scale: element.getBoundingClientRect().width / (element as HTMLElement).offsetWidth,
      }));
      for (const target of [next, retry]) {
        const inside = await target.evaluate(element => element.getBoundingClientRect().toJSON() as DOMRect);
        expect(inside.width * bounds.scale).toBeGreaterThanOrEqual(44);
        expect(inside.height * bounds.scale).toBeGreaterThanOrEqual(44);
        // Exercise a point 20px from the centre. The undersized original
        // cannot receive it, even though a normal centre tap would work.
        await page.touchscreen.tap(
          bounds.box.x + (inside.x + inside.width / 2) * bounds.scale,
          bounds.box.y + (inside.y + inside.height / 2) * bounds.scale - 20,
        );
        await target.waitFor({ state: 'hidden' });
      }
      await next.waitFor();
    } finally {
      await browser.close();
    }
  }, 25000);
});
