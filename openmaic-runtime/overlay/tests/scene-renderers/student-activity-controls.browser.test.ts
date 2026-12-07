// @vitest-environment node
import { chromium } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import {
  injectStudentActivityControls,
  planStudentActivityControls,
  STUDENT_ACTIVITY_CONTROLS_MESSAGE,
  studentActivityControlsBelowTouchTarget,
} from '@/lib/interactive/student-activity-controls';
import { patchHtmlForIframe } from '@/lib/utils/iframe';
import { fitGenUiViewport } from '@/lib/interactive/logical-viewport';

const compact = { width: 640, height: 360, boardHeight: 191 };
const medium = { width: 1000, height: 563, boardHeight: 283 };
const target = '[data-mira-student-activity-rail-button]';

function authoredPage(inputs: readonly string[], boardHeight: number) {
  const pad = inputs.map(role =>
    '<button type="button" class="arc-key" data-arc-input="' + role + '" aria-label="' + role + '"></button>').join('');
  return `<!doctype html><html style="--k:${boardHeight / 720}"><head><style>
    body { overflow:hidden; }
    #cv { position:absolute; left:50%; top:50%; width:1280px; height:720px;
      margin:-360px 0 0 -640px; transform:scale(var(--k)); overflow:hidden; }
    .arc-controls { position:absolute; bottom:0; }
    .arc-key { pointer-events:auto; width:94px; height:94px; }
  </style></head><body><div id="cv" class="classic-arcade"><div class="arc-controls">
    <button type="button" class="arc-key arc-music" data-game-native-space aria-label="music"></button>
    <button type="button" class="arc-key arc-voice" data-game-native-space aria-label="voice"></button>
    <div class="arc-pad">${pad}</div>
  </div></div></body></html>`;
}

describe.skipIf(process.env.FORMAL_INSPECTION_BROWSER !== '1')('compact student activity rails', () => {
  it.each([
    { template: 'orchardCatch', inputs: ['left', 'right', 'action'], viewport: compact },
    { template: 'orchardCatch', inputs: ['left', 'right', 'action'], viewport: medium },
    { template: 'magnetMarbles', inputs: ['left', 'right', 'action'], viewport: compact },
    { template: 'listenDelivery', inputs: ['left', 'right', 'up', 'down', 'action'], viewport: compact },
    { template: 'fallingTiles', inputs: ['left', 'right', 'down', 'action'], viewport: compact },
  ])('keeps the original $template buttons reachable at $viewport.width×$viewport.height', async ({ template, inputs, viewport }) => {
    const { width, height, boardHeight } = viewport;
    const slot = { left: 8, top: 56, width: width - 17, height: boardHeight };
    const key = ['a'.repeat(64), 'b'.repeat(64), template, 1].join(':');
    const plan = planStudentActivityControls(slot, slot, key);
    const html = patchHtmlForIframe(injectStudentActivityControls(authoredPage(inputs, boardHeight), key));
    const browser = await chromium.launch({
      executablePath: process.env.MIRA_FORMAL_QA_BROWSER_PATH ||
        (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : undefined),
    });
    try {
      const page = await browser.newPage({ viewport: { width, height }, hasTouch: true });
      page.setDefaultTimeout(5000);
      // Chrome requires a committed site before an opaque sandboxed srcdoc
      // is attached. An intercepted response gives the fixture that origin
      // without allowing a network fetch or changing the child sandbox.
      const fixtureUrl = 'http://127.0.0.1:32187/classroom-fixture';
      await page.route('**/*', route => route.request().url() === fixtureUrl && route.request().method() === 'GET'
        ? route.fulfill({ contentType: 'text/html', body:
            '<main></main><div id="toolbar" style="position:absolute;inset:'
              + (slot.top + slot.height) + 'px 0 auto;height:48px"></div>' })
        : route.abort());
      expect((await page.goto(fixtureUrl))?.status()).toBe(200);
      expect(page.url()).toBe(fixtureUrl);
      await page.evaluate(({ html, slot }) => {
        const frame = document.createElement('iframe');
        frame.sandbox.add('allow-scripts');
        frame.style.cssText = `position:absolute;border:0;left:${slot.left}px;top:${slot.top}px;
          width:${slot.width}px;height:${slot.height}px`;
        frame.srcdoc = html;
        document.querySelector('main')?.append(frame);
      }, { html, slot });
      const frame = page.frameLocator('iframe');
      await frame.locator('#cv').waitFor();
      const board = (await frame.locator('#cv').boundingBox())!;
      const boardWidth = boardHeight * 1280 / 720;
      expect(board.x).toBeCloseTo(slot.left + (slot.width - boardWidth) / 2, 1);
      expect(board.width).toBeCloseTo(boardWidth, 1);
      await page.locator('iframe').evaluate((element, data) => {
        (element as HTMLIFrameElement).contentWindow?.postMessage(data, '*');
      }, { key, plan, type: STUDENT_ACTIVITY_CONTROLS_MESSAGE });
      await frame.locator(target).first().waitFor();
      expect(await frame.locator(target).count()).toBe(inputs.length + 2);
      const toolbar = (await page.locator('#toolbar').boundingBox())!;
      await frame.locator('body').evaluate(body => {
        const controls = body.querySelectorAll<HTMLButtonElement>('.arc-key');
        const events: { role: string | null; type: string; input: string }[] = [];
        for (const button of controls) {
          for (const eventType of ['pointerdown', 'pointerup', 'keydown']) {
            button.addEventListener(eventType, event => {
              if (!event.isTrusted) return;
              const input = event instanceof PointerEvent ? event.pointerType : (event as KeyboardEvent).key;
              events.push({ role: button.getAttribute('aria-label'), type: event.type, input });
              body.setAttribute('data-test-input-events', JSON.stringify(events));
            });
          }
        }
      });
      for (const control of await frame.locator(target).all()) {
        const box = (await control.boundingBox())!;
        expect(box.width).toBe(48);
        expect(box.height).toBe(48);
        expect(box.x + box.width <= board.x || box.x >= board.x + board.width).toBe(true);
        expect(box.y + box.height).toBeLessThanOrEqual(toolbar.y);
        expect(box.x + box.width).toBeLessThanOrEqual(slot.left + slot.width);
        await page.touchscreen.tap(box.x + box.width / 2, box.y + 3);
      }
      const right = (await frame.getByRole('button', { name: 'right', exact: true }).boundingBox())!;
      const client = await page.context().newCDPSession(page);
      await client.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [{ x: right.x + 3, y: right.y + right.height / 2 }],
      });
      const read = async (): Promise<{ role: string; type: string; input: string }[]> =>
        JSON.parse(await frame.locator('body').getAttribute('data-test-input-events') ?? '[]');
      const hold = { role: 'right', type: 'pointerdown', input: 'touch' };
      const release = { role: 'right', type: 'pointerup', input: 'touch' };
      await expect.poll(async () => (await read()).at(-1)).toEqual(hold);
      await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await expect.poll(async () => (await read()).at(-1)).toEqual(release);
      await frame.getByRole('button', { name: 'action', exact: true }).press('Enter');
      const events = await read();
      expect(events.filter(event => event.type === 'pointerdown' && event.input === 'touch')).toHaveLength(inputs.length + 3);
      expect(events.slice(-2)).toEqual([
        release,
        { role: 'action', type: 'keydown', input: 'Enter' },
      ]);
    } finally {
      await browser.close();
    }
  }, 25000);
  it.each([
    { width: 640, height: 360, slot: { left: 8, top: 54, width: 448, height: 192 }, reflow: true },
    { width: 1000, height: 563, slot: { left: 228, top: 56, width: 444, height: 135 }, reflow: true },
    { width: 1280, height: 720, slot: { left: 60, top: 56, width: 1060, height: 380 }, reflow: false },
  ])('projects actual Classic touch targets through two $width×$height frame layers',
    async ({ width, height, slot, reflow }) => {
      const key = ['a'.repeat(64), 'b'.repeat(64), 'shutterScout', 1].join(':');
      const inputs = ['left', 'right', 'up', 'down', 'action'];
      const needsRails = width === 640 || studentActivityControlsBelowTouchTarget(slot);
      const plan = needsRails ? planStudentActivityControls(slot, slot, key, true) : null;
      expect(!!plan).toBe(reflow);
      const fit = fitGenUiViewport(slot, plan ? 'responsive' : 'fixed');
      const boardHeight = plan ? Math.min(slot.height, slot.width * 720 / 1280) : 720;
      const authored = authoredPage(inputs, boardHeight).replace('</style>', '.arc-pad{display:flex;gap:4px}</style>');
      const html = patchHtmlForIframe(injectStudentActivityControls(authored, key));
      const browser = await chromium.launch({
        executablePath: process.env.MIRA_FORMAL_QA_BROWSER_PATH ||
          (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : undefined),
      });
      try {
        const page = await browser.newPage({ viewport: { width, height }, hasTouch: true });
        await page.setContent('<iframe id="native" style="position:absolute;top:60px;left:0;width:100vw;height:calc(100vh - 60px);border:0"></iframe>');
        await page.locator('#native').evaluate(frame => {
          (frame as HTMLIFrameElement).srcdoc = '<body data-test-native style="margin:0"></body>';
        });
        const native = page.frameLocator('#native');
        await native.locator('body[data-test-native]').evaluate((body, data) => {
          const child = body.ownerDocument.createElement('iframe');
          child.id = 'game';
          child.sandbox.add('allow-scripts');
          child.style.cssText = 'position:absolute;border:0;transform-origin:top left';
          Object.assign(child.style, { left: data.fit.box.left + 'px', top: data.fit.box.top + 'px',
            width: (data.plan ? data.fit.box.width : 1280) + 'px',
            height: (data.plan ? data.fit.box.height : 720) + 'px',
            transform: 'scale(' + data.fit.scale + ')' });
          child.addEventListener('load', () => child.contentWindow?.postMessage({
            type: data.message, key: data.key, plan: data.plan,
          }, '*'));
          child.srcdoc = data.html;
          body.append(child);
        }, { fit, plan, html, key, message: STUDENT_ACTIVITY_CONTROLS_MESSAGE });
        const game = native.frameLocator('#game');
        await game.locator('#cv').waitFor();
        if (reflow) await game.locator(target).first().waitFor();
        // Playwright's outer locator box is not reliable through a sandboxed,
        // transformed iframe. Read each real DOM box in its own coordinate space.
        const geometry = (node: Element) => ({
          box: node.getBoundingClientRect().toJSON() as DOMRect,
          viewport: { width: innerWidth, height: innerHeight },
        });
        const outer = (await page.locator('#native').evaluate(geometry)).box;
        const surface = (await native.locator('#game').evaluate(geometry)).box;
        const { box: board, viewport: gameViewport } = await game.locator('#cv').evaluate(geometry);
        const { viewport: nativeViewport } = await native.locator('body').evaluate(geometry);
        const surfaceScale = { x: surface.width / gameViewport.width, y: surface.height / gameViewport.height };
        const outerScale = { x: outer.width / nativeViewport.width, y: outer.height / nativeViewport.height };
        const overlaps = (a: DOMRect, b: DOMRect) =>
          a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
        const boxes: DOMRect[] = [];
        for (const role of inputs) {
          const control = game.locator('[data-arc-input="' + role + '"]');
          const { box } = await control.evaluate(geometry);
          const sx = surfaceScale.x * outerScale.x, sy = surfaceScale.y * outerScale.y;
          expect(Math.min(box.width * sx, box.height * sy), role).toBeGreaterThanOrEqual(44);
          if (reflow) expect(overlaps(box, board), role).toBe(false);
          for (const other of boxes) expect(overlaps(box, other), role).toBe(false);
          boxes.push(box);
          for (const [x, y] of [[1, .5], [.5, 1], [.5, .5]]) {
            const childPoint = {
              x: box.left + (x === 1 ? box.width - 2 / sx : box.width * x),
              y: box.top + (y === 1 ? box.height - 2 / sy : box.height * y),
            };
            const nativePoint = { x: surface.left + childPoint.x * surfaceScale.x,
              y: surface.top + childPoint.y * surfaceScale.y };
            const outerPoint = { x: outer.left + nativePoint.x * outerScale.x,
              y: outer.top + nativePoint.y * outerScale.y };
            expect(await control.evaluate((button, point) =>
              button.contains(button.ownerDocument.elementFromPoint(point.x, point.y)), childPoint),
            role + ' inner point ' + JSON.stringify(childPoint)).toBe(true);
            expect(await native.locator('body').evaluate((body, point) =>
              body.ownerDocument.elementFromPoint(point.x, point.y)?.id, nativePoint),
            role + ' native point ' + JSON.stringify(nativePoint)).toBe('game');
            expect(await page.evaluate(point => document.elementFromPoint(point.x, point.y)?.id, outerPoint),
              role + ' outer point ' + JSON.stringify(outerPoint)).toBe('native');
          }
        }
        expect(board.left).toBeGreaterThanOrEqual(-1);
        expect(board.top).toBeGreaterThanOrEqual(-1);
        expect(board.right).toBeLessThanOrEqual(gameViewport.width + 1);
        expect(board.bottom).toBeLessThanOrEqual(gameViewport.height + 1);
      } finally {
        await browser.close();
      }
    }, 25000);

});
