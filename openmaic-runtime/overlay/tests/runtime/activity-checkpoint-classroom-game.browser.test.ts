import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { chromium, type Browser, type Frame, type Page } from 'playwright-core';
import { CHECKPOINT_VALUE_CODEC } from '@/lib/mira/activity-checkpoint-common-adapters';
import { patchClassroomGameCheckpointAdapters } from '@/lib/mira/activity-checkpoint-classroom-game-adapters';

type Json = Record<string, unknown>;
type CheckpointWindow = Window & {
  miraActivityCheckpoint: { version: number; begin(): boolean; capture(): Json; restore(value: unknown): boolean };
  checkpointNarrations: string[];
};
type Inventory = { courses: { title: string; activities: { sceneTitle: string; htmlPath: string }[] }[] };

describe('classroom game compatibility boundary', () => {
  it('validates an untruncated authored move history beyond the former 512-item boundary', () => {
    const source=readFileSync(new URL('../../lib/mira/activity-checkpoint-classroom-game-adapters.ts',import.meta.url),'utf8');
    const profiles=JSON.parse(source.match(/const CLASSROOM_PROFILES: ClassroomProfile\[\] = ([\s\S]*?);\n\nexport function/)![1]) as {archive:boolean;read:string;validate:string}[];
    const profile=profiles.find(value=>value.archive&&value.read.startsWith('({inside,history,round'))!;
    expect(profile).toBeDefined();
    const validate=new Function('values','ids',CHECKPOINT_VALUE_CODEC+'const integer=(value,min,max)=>Number.isSafeInteger(value)&&value>=min&&value<=max;'+profile.validate) as (value:unknown,ids:string[])=>boolean;
    const ids=['orange','teal','purple','yellow'];
    // The original move() appends the previous inside set on each entry/exit,
    // without a history cap. Alternating one child can legally reach 513 moves.
    const values={inside:new Set(['orange']),history:Array.from({length:513},(_,index)=>index%2?['orange']:[]),round:1,target:3,complete:false,selected:null,attempts:[],helpUses:0,revision:513};
    expect(validate(values,ids)).toBe(true);
    expect(validate({...values,history:Array(50001).fill([])},ids)).toBe(false);
    expect(validate({...values,inside:new Set(['unknown-child'])},ids)).toBe(false);
  });
  it('keeps unsupported documents and foreign checkpoint contracts intact', () => {
    for (const html of ['', '<button>开始</button>', '<script>let round=0;function render(){}</script>',
      '<script>window.miraActivityCheckpoint={version:2}</script>']) {
      expect(patchClassroomGameCheckpointAdapters(html)).toBe(html);
    }
  });
});

/** Reuse immutable, already archived originals; never make a media/provider call.
 * The optional live inventory is produced by the existing release audit. */
describe.skipIf(process.env.FORMAL_INSPECTION_BROWSER !== '1' || !process.env.MIRA_ACTIVE_GAME_INVENTORY_PATH)(
  'reviewed classroom game progress in real sandboxed documents', () => {
    let browser: Browser;
    let originals: { course: string; title: string; html: string }[];
    beforeAll(async () => {
      const inventory = JSON.parse(readFileSync(process.env.MIRA_ACTIVE_GAME_INVENTORY_PATH!, 'utf8')) as Inventory;
      const unique = new Map<string, { course: string; title: string; html: string }>();
      for (const course of inventory.courses) for (const activity of course.activities) {
        const html = readFileSync(activity.htmlPath, 'utf8');
        const revised = patchClassroomGameCheckpointAdapters(html);
        if (revised === html) continue;
        const signature = revised.match(/mira\.activity-checkpoint\.classroom-game\.([^"']+)\.v1/)?.[1];
        if (!signature) throw new Error('Missing reviewed program signature');
        // One program may read different page-data modes (picture, letter,
        // expression, book). Exercise every immutable document, not one mode.
        unique.set(activity.htmlPath, { course: course.title, title: activity.sceneTitle, html });
      }
      originals = [...unique.values()];
      expect(originals.length).toBeGreaterThan(15);
      if (process.env.MIRA_CHECKPOINT_CASE_PATTERN) {
        const pattern = new RegExp(process.env.MIRA_CHECKPOINT_CASE_PATTERN);
        originals = originals.filter(original => pattern.test(original.title));
      }
      if (process.env.MIRA_CHECKPOINT_CASE_LIMIT) originals = originals.slice(0, Number(process.env.MIRA_CHECKPOINT_CASE_LIMIT));
      browser = await chromium.launch({ executablePath: process.env.MIRA_FORMAL_QA_BROWSER_PATH ||
        '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true,
        args: ['--disk-cache-size=1048576', '--media-cache-size=1048576'] });
    }, 45000);
    afterAll(async () => { await browser?.close(); }, 30000);

    async function documentFrame(page: Page, html: string): Promise<Frame> {
      const scaffold = `<script>
        window.checkpointNarrations=[];Math.random=()=>0.05;
        window.miraCancelNarration=()=>{};
        window.miraNarrate=cueId=>{checkpointNarrations.push(cueId);setTimeout(()=>{
          dispatchEvent(new CustomEvent('mira-narration-state',{detail:{cueId,status:'playing'}}));
          setTimeout(()=>dispatchEvent(new CustomEvent('mira-narration-state',{detail:{cueId,status:'ready'}})),2);
        },0);return true;};
      </script>`;
      const patched = patchClassroomGameCheckpointAdapters(html).replace(
        /<script\b[^>]*\bid=["']mira-pre-recorded-audio["'][^>]*>[\s\S]*?<\/script\s*>/i, scaffold);
      await page.setContent('<style>body{margin:0}iframe{width:1100px;height:820px;border:0}</style>');
      await page.evaluate(content => {
        const frame = document.createElement('iframe'); frame.sandbox.add('allow-scripts');
        frame.srcdoc = content; document.body.appendChild(frame);
      }, patched);
      const frame = (await (await page.locator('iframe').elementHandle())!.contentFrame())!;
      await frame.waitForFunction(() => !!(window as unknown as CheckpointWindow).miraActivityCheckpoint);
      await page.evaluate(() => {
        const frame = document.querySelector('iframe')!;
        frame.contentWindow!.postMessage({ type: 'MIRA_NARRATION_VISIBILITY', visible: true }, '*');
      });
      return frame;
    }

    async function editWorld(frame: Frame, title: string): Promise<void> {
      const click = async (selector: string) => { await frame.locator(selector).first().click(); await frame.waitForTimeout(35); };
      if (title === '小小动作导演') return click('#ear-left');
      if (title === '把游戏棒传给伙伴') return click('[data-child-id="purple"]');
      if (title === '让每个伙伴都有座位') { await click('#standing [data-child-id="purple"]'); return click('#chairs button'); }
      if (title === '我的游戏会小作品') { await click('#add-triangle'); return frame.locator('#pieces').click({ position: { x: 160, y: 120 } }); }
      if (title === '帮伙伴组成小队') {
        await frame.locator('#char-orange').press('Enter');
        const circle = (await frame.locator('#teamCircle').boundingBox())!;
        return frame.page().mouse.click(circle.x + circle.width / 2, circle.y + circle.height / 2);
      }
      if (title === '走过图形小路') return click('#actionTwo');
      if (title === '站在同一条地线上') return frame.locator('#charShort').press('ArrowDown');
      if (title === '一个伙伴找一个伙伴') { await click('[data-id="left-1"]'); return click('[data-id="right-1"]'); }
      if (title === '换个队形再试一试') { await frame.locator('#L1').press('Enter'); return frame.locator('#R1').press('Enter'); }
      if (title === '看看教室的四周') { await click('#listenBtn'); return click('.item-slot'); }
      if (title === '摆出我们的教室') { await click('.palette-btn[data-item-id="desk"]'); return frame.locator('.zone[data-zone="front"]').press('Enter'); }
      if (title === '做一张介绍小卡片') return click('[data-avatar-id="orange"]');
      if (title === '帮伙伴安排座位') { await click('.seat-slot[data-direction="front"]'); return click('.seat-slot[data-direction="back"]'); }
      throw new Error('Unreviewed classroom action: ' + title);
    }

    async function continueWorld(frame: Frame, title: string): Promise<void> {
      const undo = frame.locator('#undo,#undoBtn,#btnUndo,#backBtn,#retryBtn,#btnRetry').filter({ visible: true }).first();
      if (await undo.count() && await undo.isEnabled()) { await undo.click(); await frame.waitForTimeout(35); return; }
      if (title === '看看教室的四周') { await frame.locator('#detailCloseBtn').click(); await frame.waitForTimeout(20); return; }
      if (title === '做一张介绍小卡片') { await frame.locator('[data-avatar-id="teal"]').click(); await frame.waitForTimeout(35); return; }
      if (title === '站在同一条地线上') { await frame.locator('#charShort').press('ArrowDown'); return; }
      if (title === '一个伙伴找一个伙伴') { await frame.locator('[data-id="left-2"]').click(); await frame.locator('[data-id="right-2"]').click(); return; }
      await editWorld(frame, title);
    }

    it('round trips every reviewed program through fresh and reentered documents without audio or new evidence', async () => {
      const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
      page.setDefaultTimeout(5000);
      await page.route('**/*', route => route.abort());
      const failures: string[] = [];
      try {
        for (const original of originals) {
          if (process.env.MIRA_CHECKPOINT_DIAGNOSTICS === '1') console.log('Checking', original.course, original.title);
          try {
            let frame = await documentFrame(page, original.html);
            await frame.waitForTimeout(80);
            const capture = () => frame.evaluate(() => (window as unknown as CheckpointWindow).miraActivityCheckpoint.capture());
            await capture();
            const start = frame.locator('#startBtn,#start,#start-btn,#btn-start,#btnStart,#beginBtn,#begin,#startButton').first();
            if (await start.count() && await start.isVisible() && await start.isEnabled()) await start.click();
            await frame.waitForTimeout(100);
            const untouched = await capture();
            await editWorld(frame, original.title);
            await frame.waitForTimeout(80);
            const saved = await capture();
            expect(saved.bindings, original.title + ': real edit must change domain').not.toEqual(untouched.bindings);
            for (let entry = 0; entry < 2; entry++) {
              frame = await documentFrame(page, original.html);
              const result = await frame.evaluate(snapshot => {
                const view = window as unknown as CheckpointWindow;
                view.checkpointNarrations.length = 0;
                return view.miraActivityCheckpoint.restore(snapshot);
              }, saved);
              expect(result, original.title).toBe(true);
              await page.evaluate(() => document.querySelector('iframe')!.contentWindow!.postMessage({ type: 'MIRA_NARRATION_VISIBILITY', visible: true }, '*'));
              await frame.waitForTimeout(12);
              expect((await capture()).bindings, original.title).toEqual(saved.bindings);
              expect(await frame.evaluate(() => (window as unknown as CheckpointWindow).checkpointNarrations), original.title).toEqual([]);
              const before = await capture();
              expect(await frame.evaluate(() => (window as unknown as CheckpointWindow).miraActivityCheckpoint.restore({ schemaVersion: 'foreign' }))).toBe(false);
              expect((await capture()).bindings).toEqual(before.bindings);
              await continueWorld(frame, original.title);
              await frame.waitForTimeout(80);
              expect((await capture()).bindings, original.title + ': restored controls must still edit domain').not.toEqual(saved.bindings);
            }
          } catch (error) {
            const failure = `${original.course} / ${original.title}: ${error instanceof Error ? error.message : String(error)}`;
            failures.push(failure);
            if (process.env.MIRA_CHECKPOINT_DIAGNOSTICS === '1') console.error(failure);
            if (failures.length >= 20) break;
          }
        }
      } finally { await page.close(); }
      expect(failures).toEqual([]);
    }, 300000);
  },
);
