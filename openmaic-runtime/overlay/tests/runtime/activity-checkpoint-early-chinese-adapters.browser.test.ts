import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { chromium, type Browser, type Frame, type Page } from 'playwright-core';
import { patchEarlyChineseActivityCheckpointAdapters } from '@/lib/mira/activity-checkpoint-early-chinese-adapters';
import { ACTIVITY_CHECKPOINT_ARCHIVE_RUNTIME } from '@/lib/mira/activity-checkpoint-archive';

type Snapshot = { schemaVersion: string; bindings: { domain: Record<string, unknown>; references: unknown[]; images: unknown[] }; view: unknown[] };
type CheckpointWindow = Window & { miraActivityCheckpoint: { capture(): Snapshot; restore(value: unknown): boolean; begin(): boolean }; checkpointNarrations: string[] };
type Activity = { sceneId: string; sceneTitle: string; htmlPath: string };
type Inventory = { courses: { title: string; activities: Activity[] }[] };
const decodeArchive = new Function(ACTIVITY_CHECKPOINT_ARCHIVE_RUNTIME + ';return checkpointArchiveDecode;')() as (value: unknown) => Snapshot['bindings'];
function packetOf(snapshot: Snapshot): Snapshot['bindings'] {
  const outer = snapshot.bindings as unknown as { checkpointArchive?: unknown };
  return outer.checkpointArchive ? decodeArchive(outer.checkpointArchive) : snapshot.bindings;
}

function firstDifference(actual: unknown, expected: unknown, path = 'bindings'): string {
  if (JSON.stringify(actual) === JSON.stringify(expected)) return '';
  if (actual && expected && typeof actual === 'object' && typeof expected === 'object') {
    for (const key of new Set([...Object.keys(actual), ...Object.keys(expected)])) {
      const diff = firstDifference((actual as Record<string, unknown>)[key], (expected as Record<string, unknown>)[key], path + '.' + key);
      if (diff) return diff;
    }
  }
  return path + ': ' + JSON.stringify(actual)?.slice(0,180) + ' != ' + JSON.stringify(expected)?.slice(0,180);
}

describe('early Chinese activity compatibility boundary', () => {
  it('leaves unknown programs, teacher APIs and existing contracts unchanged', () => {
    for (const html of ['', '<button>Play</button>', '<script>window.getState=()=>({score:1});</script>',
      '<script src="/old-game.js"></script>', '<script>window.miraActivityCheckpoint={version:2};</script>']) {
      expect(patchEarlyChineseActivityCheckpointAdapters(html)).toBe(html);
    }
  });
});

/** Operator opt-in reads verified published HTML directly. It never publishes,
 * calls paid services or copies private teaching material into test fixtures. */
describe.skipIf(process.env.FORMAL_INSPECTION_BROWSER !== '1' || !process.env.MIRA_ACTIVE_CHECKPOINT_INVENTORY)(
  'early Chinese published activities', () => {
    let browser: Browser;
    let fixtureServer: Server, fixtureOrigin: string;
    let activities: { activity: Activity; html: string; patched: string; program: string }[];
    beforeAll(async () => {
      const inventory = JSON.parse(readFileSync(process.env.MIRA_ACTIVE_CHECKPOINT_INVENTORY!, 'utf8')) as Inventory;
      activities = inventory.courses.flatMap(course => course.activities).map(activity => {
        const html = readFileSync(activity.htmlPath, 'utf8'), patched = patchEarlyChineseActivityCheckpointAdapters(html);
        return { activity, html, patched, program: patched.match(/mira\.activity-checkpoint\.early-chinese\.([^"']+)\.v1/)?.[1] || '' };
      }).filter(entry => entry.program !== '');
      expect(activities.length).toBeGreaterThanOrEqual(151);
      browser = await chromium.launch({ executablePath: process.env.MIRA_FORMAL_QA_BROWSER_PATH ||
        '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
      fixtureServer = createServer((_request, response) => {
        response.writeHead(200, { 'Content-Type': 'text/html' });
        response.end('<!doctype html><html><head></head><body></body></html>');
      });
      await new Promise<void>(resolve => fixtureServer.listen(0, '127.0.0.1', resolve));
      fixtureOrigin = 'http://127.0.0.1:' + (fixtureServer.address() as { port: number }).port;
    }, 30_000);
    afterAll(async () => {
      await browser?.close();
      if (fixtureServer) {
        fixtureServer.closeAllConnections();
        await new Promise<void>(resolve => fixtureServer.close(() => resolve()));
      }
    }, 45_000);

    async function createFrame(page: Page, entry: { patched: string }, fresh = true): Promise<Frame> {
      const scaffold = `<script>window.checkpointNarrations=[];
        window.miraNarrate=cueId=>{checkpointNarrations.push(cueId);setTimeout(()=>{
        dispatchEvent(new CustomEvent('mira-narration-state',{detail:{cueId,status:'playing'}}));
        dispatchEvent(new CustomEvent('mira-narration-state',{detail:{cueId,status:'ready'}}));},5);return true;};
        window.miraPageNarrate=cue=>window.miraNarrate(cue);
        HTMLMediaElement.prototype.play=function(){const target=this;setTimeout(()=>{target.dispatchEvent(new Event('playing'));target.dispatchEvent(new Event('ended'));},5);return Promise.resolve();};</script>`;
      let content = entry.patched.replace(/<script\b[^>]*\bid=["']mira-pre-recorded-audio["'][^>]*>[\s\S]*?<\/script\s*>/i, scaffold);
      content = content.replace('const initialDomain=readDomain();', 'window.checkpointTestIsIdle=()=>earlyAfterCuePending===0&&earlyTimers.size===0&&(window.miraPageCheckpointGate?.stable()??true);const initialDomain=readDomain();');
      content = content.replace('const capture=()=>{rememberSettled();', 'window.checkpointTestBusinessIdle=()=>profile.stable();const capture=()=>{rememberSettled();');
      if (process.env.MIRA_CHECKPOINT_DIAGNOSTICS === '1') content = content
        .replace('validate:packet=>{earlyIndexNodes();if(', "validate:packet=>{earlyIndexNodes();window.checkpointValidation=JSON.stringify({refs:earlyValidReferences(packet.references),badRefs:packet.references.filter(ref=>!earlyValidReferences([ref])).map(ref=>[ref.id,ref.tag,ref.images.length]),shape:earlyDomainShape(packet.domain,initialDomain.domain),badImages:packet.images.filter(pair=>!earlyKnownId(pair[0])||!Object.hasOwn(earlyAssets,pair[1]))});if(")
        .replace('const values=decodeDomain(snapshot.bindings);if(!validDomain(values))return false;',
          "const values=decodeDomain(snapshot.bindings);if(!validDomain(values)){window.checkpointFailure='invalid-domain';return false;}")
        .replace('let values;try{values=earlyUnpack(packet.domain);}catch(_){return false;}',
          "let values;try{values=earlyUnpack(packet.domain);}catch(_){window.checkpointFailure='unpack '+String(_);return false;}")
        .replace('}catch(_){return false;}\n  };', "}catch(_){window.checkpointFailure='outer '+String(_);return false;}\n  };")
        .replace('}catch(_){\n        try{profile.write(previous);', "}catch(_){window.checkpointFailure=String(_);\n        try{profile.write(previous);");
      if (!content.includes('window.checkpointNarrations=')) content = content.replace(/<head\b[^>]*>/i, match => match + scaffold);
      // srcdoc under about:blank cannot resolve published /api image paths.
      // A test-only origin lets the offline image route exercise success
      // instead of introducing an image-error fallback absent in the classroom.
      content = content.replace(/<head\b[^>]*>/i, match => match + '<base href="' + fixtureOrigin + '/">');
      await page.setContent('<iframe sandbox="allow-scripts" style="width:1100px;height:850px"></iframe>');
      await page.locator('iframe').evaluate((node, content) => { (node as HTMLIFrameElement).srcdoc = content; }, content);
      const frame = (await (await page.locator('iframe').elementHandle())!.contentFrame())!;
      await frame.waitForFunction(() => !!(window as unknown as CheckpointWindow).miraActivityCheckpoint, undefined, { timeout: 3000 });
      // The production checkpoint bridge waits for the document's load event:
      // authored load initializers and image fallback handlers must settle
      // before an authenticated returning world is restored.
      await frame.waitForLoadState('load');
      if (fresh) await frame.evaluate(() => (window as unknown as CheckpointWindow).miraActivityCheckpoint.begin());
      return frame;
    }
    const capture = (frame: Frame) => frame.evaluate(() => (window as unknown as CheckpointWindow).miraActivityCheckpoint.capture());
    const restore = (frame: Frame, value: Snapshot) => frame.evaluate(value => {
      (window as unknown as CheckpointWindow).checkpointNarrations.length = 0;
      return (window as unknown as CheckpointWindow).miraActivityCheckpoint.restore(value);
    }, value);
    async function newPage() {
      const page = await browser.newPage({ viewport: { width: 1250, height: 1000 } });
      await page.goto(fixtureOrigin);
      page.setDefaultTimeout(1800);
      await page.route('**/*', route => route.request().resourceType() === 'image'
        ? route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="140" height="100"><rect width="140" height="100" fill="#ddd"/></svg>' })
        : route.abort());
      return page;
    }

    it('recognizes all current variants and quietly validates every exact program in a real sandbox', async () => {
      const unique = [...new Map(activities.map(entry => [entry.program, entry])).values()];
      expect(unique).toHaveLength(76);
      const source=readFileSync(new URL('../../lib/mira/activity-checkpoint-early-chinese-adapters.ts',import.meta.url),'utf8');
      const profiles=JSON.parse(source.match(/const EARLY_PROFILES:[^=]+=(\s*\[[\s\S]*?\n\]);/)![1]) as {family:number}[];
      const registry=JSON.parse(source.match(/const REVIEWED_EARLY_PROGRAMS:[^=]+=(\s*\{[\s\S]*?\n\});/)![1]) as Record<string,number>;
      const failures: string[] = [], page = await newPage();
      try {
        for (const entry of unique) {
          if(process.env.MIRA_CHECKPOINT_FAMILIES&&!process.env.MIRA_CHECKPOINT_FAMILIES.split(',').includes(String(profiles[registry[entry.program]].family)))continue;
          try {
            const frame = await createFrame(page, entry);
            await frame.waitForFunction(() => (window as unknown as { checkpointTestIsIdle(): boolean }).checkpointTestIsIdle(), undefined, { timeout: 8000 });
            if (await frame.locator('#stage3d').count()) {
              await frame.locator('#stage3d canvas').waitFor({ state: 'visible', timeout: 8000 });
              await frame.waitForFunction(() => (window as unknown as { checkpointTestIsIdle(): boolean }).checkpointTestIsIdle(), undefined, { timeout: 8000 });
            }
            const saved = await capture(frame);
            expect(await restore(frame, saved), await frame.evaluate(() => (window as unknown as {checkpointFailure?: string}).checkpointFailure)).toBe(true);
            const restored=await capture(frame);expect(restored,firstDifference(restored,saved)).toEqual(saved);
            expect(await frame.evaluate(() => (window as unknown as CheckpointWindow).checkpointNarrations)).toEqual([]);
            const invalid = structuredClone(saved); invalid.bindings = { ...invalid.bindings, unreviewed: true } as Snapshot['bindings'];
            expect(await restore(frame, invalid)).toBe(false);
          } catch (error) { failures.push(`${entry.activity.sceneId} ${entry.activity.sceneTitle}: ${String(error)}`); }
        }
      } finally { await page.close(); }
      expect(failures).toEqual([]);
    }, 180_000);

    it('restores each reviewed business family twice after an authored decision, drag, transformation or trace and continues play', async () => {
      const source = readFileSync(new URL('../../lib/mira/activity-checkpoint-early-chinese-adapters.ts', import.meta.url), 'utf8');
      const profiles = JSON.parse(source.match(/const EARLY_PROFILES:[^=]+=(\s*\[[\s\S]*?\n\]);/)![1]) as { family: number }[];
      const registry = JSON.parse(source.match(/const REVIEWED_EARLY_PROGRAMS:[^=]+=(\s*\{[\s\S]*?\n\});/)![1]) as Record<string, number>;
      const representatives = [...new Map(activities.map(entry => [entry.program, entry])).values()];
      expect(new Set(representatives.map(entry => profiles[registry[entry.program]].family)).size).toBe(63);
      const failures: string[] = [], page = await newPage();
      const settle = async (frame: Frame) => {
        await frame.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
        await frame.waitForFunction(() => {const w=window as unknown as {checkpointTestIsIdle(): boolean;checkpointTestBusinessIdle?():boolean};return w.checkpointTestIsIdle()&&w.checkpointTestBusinessIdle?.()!==false;}, undefined, { timeout: 8000 });
      };
      const click = async (frame: Frame, selector: string) => { await frame.locator(selector).first().click(); await settle(frame); };
      async function drag(frame: Frame, from: string, to: string) {
        const origin = await frame.locator(from).first().boundingBox(), destination = await frame.locator(to).first().boundingBox();
        if (!origin || !destination) throw new Error('drag target missing: ' + from + ' → ' + to);
        await page.mouse.move(origin.x + origin.width / 2, origin.y + origin.height / 2); await page.mouse.down();
        await page.mouse.move(destination.x + destination.width / 2, destination.y + destination.height / 2, { steps: 10 });
        await page.mouse.up(); await settle(frame);
      }
      async function tracePath(frame: Frame, selector: string) {
        const points = await frame.locator(selector).first().evaluate(node => {
          const path = node as SVGGeometryElement, matrix = path.getScreenCTM()!, length = path.getTotalLength();
          return Array.from({ length: 61 }, (_, index) => {
            const point = path.getPointAtLength(length * index / 60);
            return { x: matrix.a * point.x + matrix.c * point.y + matrix.e, y: matrix.b * point.x + matrix.d * point.y + matrix.f };
          });
        });
        const iframe = await frame.frameElement(), box = (await iframe.boundingBox())!;
        const border = await iframe.evaluate(node => ({ x: (node as HTMLElement).clientLeft, y: (node as HTMLElement).clientTop }));
        const screen = points.map(point => ({ x: point.x + box.x + border.x, y: point.y + box.y + border.y }));
        await page.mouse.move(screen[0].x, screen[0].y); await page.mouse.down();
        for (const point of screen.slice(1)) await page.mouse.move(point.x, point.y);
        await page.mouse.up(); await settle(frame);
      }
      async function begin(frame: Frame) {
        for (const selector of ['#start-overlay button', '#startOverlay button', '#startPanel button', '#start', '#begin', '#start-btn', '#btn-start', '#startBtn', '#start-game-btn', '.start-btn', '.start-btn-big', '[onclick="startGame()"]']) {
          const node = frame.locator(selector).first();
          if (await node.count() && await node.isVisible() && await node.isEnabled()) { await node.click(); await settle(frame); break; }
        }
      }
      const pairs: Record<number, [string[], string[]]> = {
        1: [['#card-stand'], ['#done']], 2: [['#roof'], ['#doors']], 3: [['#card-tower'], ['#next']],
        4: [['#card-yellow', '#slot-0'], ['#card-yangtze', '#slot-1']], 5: [['#card-he'], ['#card-lan']],
        6: [['#btn-demo'], ['#btn-done']], 7: [['#btn-toggle'], ['#btn-toggle']],
        12: [['#teacher-card'], ['#child-listening']], 13: [['#raise-btn'], ['#say-btn']],
        15: [['.card'], ['#finish-btn']], 17: [['#mouth-hotspot'], ['#ear-left-hotspot']],
        18: [['#changeBtn'], ['#changeBtn']], 19: [['#card-mouth'], ['#card-ear']], 22: [['#btnStand'], ['#btnSit']],
        23: [['#card-stand'], ['#card-sit']],
        27: [['#opt-A'], ['#opt-B']], 28: [['#opt-A'], ['#opt-B']], 30: [['#scene'], ['#scene']],
        31: [['#opt-A'], ['#opt-B']], 33: [['#follow-mode'], ['#nextBtn']], 35: [['#next-btn'], ['#next-btn']],
        38: [['#nextBtn'], ['#nextBtn']],
        42: [['#btn-十'], ['#btn-田']],
        44: [['#line-2-btn'], ['#line-3-btn']], 46: [['#dayBtn'], ['#nightBtn']],
        47: [['#btn-ri-change'], ['#btn-yue-change']], 48: [['#img-sun', '#text-chari'], ['#img-moon', '#text-charyue']],
        55: [['#listen', '.person[data-person="teal"]'], ['#next']],
        58: [['.card[data-id="night"]'], ['.card[data-id="wash"]']],
        59: [['#card-yellow', '#slot-0'], ['#card-yangtze', '#slot-1']],
        61: [['.person[data-person="teal"]'], ['#next']],
      };
      async function action(frame: Frame, family: number, second: boolean, saved: Snapshot) {
        const phase = second ? 1 : 0, domain = packetOf(saved).domain;
        if (pairs[family]) { for (const selector of pairs[family][phase]) await click(frame, selector); return; }
        switch (family) {
          case 0: return click(frame, await frame.locator('#big').count() ? second ? '#small' : '#big' : second ? '#card-yangtze' : '#card-yellow');
          case 8: return drag(frame, '#c' + phase, '#s' + phase);
          case 9:
            if (second) { const next = frame.locator('#btn-continue'); if (await next.isVisible() && await next.isEnabled()) await click(frame, '#btn-continue'); }
            return drag(frame, second ? '#item-glue' : '#item-paper', '#receiver');
          case 10: return drag(frame, second ? '#item-case' : '#item-book', '#backpack-zone');
          case 11: {
            await click(frame, '[data-card]:not(.used)'); return click(frame, '[data-slot="' + phase + '"]');
          }
          case 14: return drag(frame, '#item-book-' + (phase + 1), '#slot-shelf');
          case 16: return drag(frame, '#activity-card', second ? '#slot-playground' : '#slot-library');
          case 20: return drag(frame, second ? '.card[data-category="foot"]' : '.card[data-category="hand"]', second ? '#basketFoot' : '#basketHand');
          case 21: return click(frame, second ? '[data-char="耳"]' : '[data-char="口"]');
          case 24: {
            const points = await frame.locator('#pad path').evaluateAll(nodes => {
              const node = nodes.find(node => node.getAttribute('d')?.includes('L')) as SVGGeometryElement;
              if (!node) return [];
              const matrix = node.getScreenCTM()!, length = node.getTotalLength();
              return Array.from({ length: 30 }, (_, index) => { const p = node.getPointAtLength(length * index / 29); return { x: matrix.a * p.x + matrix.c * p.y + matrix.e, y: matrix.b * p.x + matrix.d * p.y + matrix.f }; });
            });
            if (!points.length) throw new Error('trace path unavailable');
            await page.mouse.move(points[0].x, points[0].y); await page.mouse.down();
            for (const point of points.slice(1)) await page.mouse.move(point.x, point.y); await page.mouse.up(); await settle(frame); return;
          }
          case 25: return drag(frame, second ? '.card[data-part="ear"]' : '.card[data-part="mouth"]', second ? '.drop[data-part="ear"]' : '.drop[data-part="mouth"]');
          case 26: return click(frame, await frame.locator('#card-first').count() ? second ? '#card-second' : '#card-first' : second ? '#card-mu' : '#card-jin');
          case 29: {
            const box = await frame.locator('#stage3d canvas').boundingBox(); if (!box) throw new Error('3D canvas unavailable');
            // The upper-right corner is the real replay button. Rotate the
            // unobstructed world background with genuine pointer input.
            await page.mouse.move(box.x + box.width * .08, box.y + box.height * .65); await page.mouse.down();
            await page.mouse.move(box.x + box.width * .18, box.y + box.height * .72, { steps: 8 }); await page.mouse.up(); await settle(frame); return;
          }
          case 32: return click(frame, second ? '[data-id="bookstore"]' : '[data-id="library"]');
          case 34: return drag(frame, second ? '.drag-card[data-type="bad"]' : '.drag-card[data-type="good"]', second ? '#basketBad' : '#basketGood');
          case 36: return click(frame, '.option-card[data-correct="1"]');
          case 37:
            if (second) await click(frame, '#main-action-btn'); return click(frame, '#choice-container > *');
          case 39: return click(frame, '#cards-row > :nth-child(' + (Number(domain.correctCardsIndex) + 1) + ')');
          case 40: {
            const control=frame.locator('#rightCharBox rect[fill="transparent"]').last();
            const box=await control.boundingBox();if(!box)throw new Error('stroke hitbox absent');
            await page.mouse.click(box.x+box.width/2,box.y+box.height/2);await settle(frame);return;
          }
          case 41: return drag(frame, '#stroke-block', '.drop-zone-hint');
          case 43: {
            await tracePath(frame, '#strokes-container [data-stroke-index="' + Number(domain.traceStrokeIndex) + '"]');
            expect(packetOf(await capture(frame)).domain.traceStrokeIndex).toBe(Number(domain.traceStrokeIndex) + 1); return;
          }
          case 52: case 62: {
            const state = domain.state as { currentStrokeIndex: number };
            await tracePath(frame, '#tian-svg .stroke-path >> nth=' + state.currentStrokeIndex);
            expect((packetOf(await capture(frame)).domain.state as { currentStrokeIndex: number }).currentStrokeIndex).toBe(state.currentStrokeIndex + 1); return;
          }
          case 57: {
            if (second) return click(frame, '#btn-clear');
            const box = (await frame.locator('#pad').boundingBox())!;
            await page.mouse.move(box.x + box.width * 70 / 360, box.y + box.height / 2); await page.mouse.down();
            await page.mouse.move(box.x + box.width * 290 / 360, box.y + box.height / 2, { steps: 24 }); await page.mouse.up(); await settle(frame);
            expect(packetOf(await capture(frame)).domain.traced).toEqual([true]);
            expect(packetOf(await capture(frame)).domain.completed).toEqual([true, false, false, false]); return;
          }
          case 60: {
            if (second) return click(frame, '#clear-btn');
            await click(frame, '#btn-stroke-1');
            const canvas = frame.locator('#gridCanvas'), box = (await canvas.boundingBox())!;
            const grid = await canvas.evaluate(node => {const c=node as HTMLCanvasElement,size=Math.min(c.width-80,c.height-60,400);return {x:(c.width-size)/2,y:(c.height-size)/2,size};});
            await page.mouse.move(box.x + grid.x + grid.size * .2, box.y + grid.y + grid.size * .35); await page.mouse.down();
            await page.mouse.move(box.x + grid.x + grid.size * .8, box.y + grid.y + grid.size * .35, { steps: 30 }); await page.mouse.up(); await settle(frame);
            expect((packetOf(await capture(frame)).domain.userDrawnPoints as unknown[]).length).toBeGreaterThan(8);
            expect(packetOf(await capture(frame)).domain.starsEarned).toBe(1); return;
          }
          case 45: return second ? click(frame, '[data-var="book-card"]') : drag(frame, '[data-id="pencil"]', '[data-zone="pencilcase"]');
          case 49: return drag(frame, second ? '.stroke-card[data-shape="tall"]' : '.stroke-card[data-shape="short"]', second ? '.drop-slot[data-shape="tall"]' : '.drop-slot[data-shape="short"]');
          case 50: {
            const cards = domain.cards as { matchId: string; type: string }[];
            const selected = second ? cards.findIndex(card => card.matchId === cards[0].matchId && card.type !== cards[0].type) : 0;
            return click(frame, '#card-' + selected);
          }
          case 51: {
            const card = (domain.cards as { x: number; y: number; category: string }[])[phase], target = (domain.baskets as { x: number; y: number; width: number; height: number; category: string }[]).find(item => item.category === card.category)!;
            const box = (await frame.locator('#gameCanvas').boundingBox())!;
            await page.mouse.move(box.x + (card.x + 55) / 960 * box.width, box.y + (card.y + 55) / 380 * box.height); await page.mouse.down();
            await page.mouse.move(box.x + (target.x + target.width / 2) / 960 * box.width, box.y + (target.y + target.height / 2) / 380 * box.height, { steps: 10 }); await page.mouse.up(); await settle(frame); return;
          }
          case 53: return click(frame, second ? '.word-card[data-hanzi="月"]' : '.word-card[data-hanzi="日"]');
          case 54: return click(frame, second ? '.nature-card[data-hanzi="月"]' : '.nature-card[data-hanzi="日"]');
          case 56: {
            const mode = await frame.locator('#root').getAttribute('class');
            if (mode?.includes('mode-sequence')) {
              if (!second) await click(frame, '#play');
              return click(frame, '#next');
            }
            if (mode?.includes('mode-match')) {
              if(second)await click(frame,'#next');
              const current=packetOf(await capture(frame)).domain;
              await click(frame, '[data-card="' + (current.step || 0) + '"]'); return click(frame, '[data-slot="0"]');
            }
            if (mode?.includes('mode-choice')) return click(frame, '[data-choice="' + phase + '"]');
            await click(frame, '[data-card="' + phase + '"]'); return click(frame, '[data-slot="' + phase + '"]');
          }
          default: throw new Error('missing business recipe ' + family);
        }
      }
      try {
        for (const entry of representatives) {
          const family = profiles[registry[entry.program]].family;
          if (process.env.MIRA_CHECKPOINT_FAMILIES && !process.env.MIRA_CHECKPOINT_FAMILIES.split(',').includes(String(family))) continue;
          try {
            let frame = await createFrame(page, entry); await begin(frame);
            if (family === 55) await click(frame, '#listen');
            await settle(frame);
            const baseline = await capture(frame); await action(frame, family, false, baseline);
            await expect.poll(async () => JSON.stringify(packetOf(await capture(frame)).domain), { timeout: 3500 }).not.toBe(JSON.stringify(packetOf(baseline).domain));
            const saved = await capture(frame);
            for (let reload = 0; reload < 2; reload++) {
              frame = await createFrame(page, entry, false);
              expect(await restore(frame, saved), 'restore ' + reload + ' ' + await frame.evaluate(() => {
                const target=window as unknown as {checkpointFailure?: string;checkpointValidation?: string}; return target.checkpointFailure+' '+target.checkpointValidation;
              })).toBe(true);
              const restored = (await capture(frame)).bindings;
              expect(restored, firstDifference(restored, saved.bindings)).toEqual(saved.bindings);
              if (family === 55) {
                expect(await frame.locator('.person[data-result="correct"]').count()).toBe(1);
                expect(await frame.locator('#next').isEnabled()).toBe(true);
              }
              expect(await frame.evaluate(() => (window as unknown as CheckpointWindow).checkpointNarrations)).toEqual([]);
              if(family===57)expect(await frame.locator('#star-1').getAttribute('fill')).toBe('#f4b41a');
            }
            if(family===20){
              const invalid=structuredClone(saved);invalid.bindings.domain.placedCount=5;
              expect(await restore(frame,invalid)).toBe(false);
              expect((await capture(frame)).bindings).toEqual(saved.bindings);
            }
            await action(frame, family, true, saved);
            await expect.poll(async () => JSON.stringify(packetOf(await capture(frame)).domain), { timeout: 3500 }).not.toBe(JSON.stringify(packetOf(saved).domain));
            if (family === 50) {
              const matched = await capture(frame);
              expect(packetOf(matched).domain.matchedCount).toBe(1);
              expect(packetOf(matched).domain.matchedIndices).toHaveLength(2);
              for (let reload = 0; reload < 2; reload++) {
                frame = await createFrame(page, entry, false);
                expect(await restore(frame, matched)).toBe(true);
                expect((await capture(frame)).bindings).toEqual(matched.bindings);
                expect(await frame.locator('#gameBoard .matched').count()).toBe(2);
                expect(await frame.locator('#gameBoard .flipped').count()).toBe(2);
                expect(await frame.evaluate(() => (window as unknown as CheckpointWindow).checkpointNarrations)).toEqual([]);
              }
              const invalid = structuredClone(matched);
              invalid.bindings.domain.matchedCount = 2;
              expect(await restore(frame, invalid)).toBe(false);
              expect((await capture(frame)).bindings).toEqual(matched.bindings);
              const matchedIndices = packetOf(matched).domain.matchedIndices as number[];
              const next = Array.from({ length: 8 }, (_, index) => index).find(index => !matchedIndices.includes(index))!;
              await click(frame, '#card-' + next);
              expect(packetOf(await capture(frame)).domain.flippedIndices).toEqual([next]);
            }
            if (family === 49) {
              // A genuine failed image request exercises the author's exact
              // published SVG fallback, including return to an offline lesson.
              await page.route('**/api/classroom-media/**', route => route.abort());
              try {
              frame = await createFrame(page, entry); await begin(frame); await settle(frame);
              expect(await frame.locator('#imgMountain').getAttribute('src')).toMatch(/^data:image\/svg\+xml;utf8,/);
              const empty = await capture(frame); await action(frame, family, false, empty);
              const offline = await capture(frame);
              expect(packetOf(offline).domain.placedCount).toBe(1);
              for (let reload = 0; reload < 2; reload++) {
                frame = await createFrame(page, entry, false);
                expect(await restore(frame, offline)).toBe(true);
                expect((await capture(frame)).bindings).toEqual(offline.bindings);
              }
              const invalid = structuredClone(offline);
              (invalid.bindings.images[0] as [string, string])[1] = 'unreviewed-image';
              expect(await restore(frame, invalid)).toBe(false);
              expect((await capture(frame)).bindings).toEqual(offline.bindings);
              await action(frame, family, true, offline);
              expect(packetOf(await capture(frame)).domain.placedCount).toBe(2);
              } finally { await page.unroute('**/api/classroom-media/**'); }
            }
          } catch (error) { failures.push(`family ${family} ${entry.activity.sceneTitle}: ${String(error)}`); }
        }
      } finally { await page.close(); }
      expect(failures).toEqual([]);
    }, 180_000);
  },
);
