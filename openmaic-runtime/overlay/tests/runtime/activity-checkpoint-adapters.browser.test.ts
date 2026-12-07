import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium, type Browser, type Frame, type Page } from 'playwright-core';
import { mapEmbeddedActivityDocument, patchActivityCheckpointAdapters } from '@/lib/mira/activity-checkpoint-adapters';

type Json = Record<string, unknown>;
type CheckpointWindow = Window & {
  miraActivityCheckpoint: { version: number; begin(): boolean; capture(): Json; restore(value: unknown): boolean };
  checkpointNarrations: string[];
  getState(): Json;
};

function embeddedDocument(html: string) {
  return '<!doctype html><html><head><meta charset="utf-8"><meta name="mira-responsive-activity" content="low-reading-v1"></head><body><script>'
    + '(function(){const assets=[];let page=' + JSON.stringify(html).replace(/</g, '\\u003c') + ';'
    + 'for(const asset of assets){const binary=atob(asset.base64);const bytes=new Uint8Array(binary.length);'
    + 'for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);'
    + 'const url=URL.createObjectURL(new Blob([bytes],{type:asset.mimeType}));page=page.split(asset.path).join(url);}'
    + 'document.open();document.write(page);document.close();})();</script></body></html>';
}

describe('activity checkpoint compatibility boundary', () => {
  it('leaves unknown and externally hosted activities unchanged', () => {
    for (const html of ['', '<button>Play</button>', '<script>window.getState=()=>({score:1});</script>',
      '<script src="/legacy.js"></script>', '<script>window.miraActivityCheckpoint={version:2};</script>']) {
      expect(patchActivityCheckpointAdapters(html)).toBe(html);
    }
  });
  it('maps only the exact Gateway wrapper, preserving assets and rejecting unknown code without executing it', () => {
    const document = '<html><head></head><body>inner "page" \\ escape</body></html>';
    const wrapped = embeddedDocument(document);
    expect(mapEmbeddedActivityDocument(wrapped, value => value)).toBe(wrapped);
    const revised = mapEmbeddedActivityDocument(wrapped, value => value.replace('<head>', '<head><meta name="test-inner-shim">'))!;
    expect(revised).not.toBe(wrapped);
    expect(mapEmbeddedActivityDocument(revised, value => {
      expect(value).toContain('<head><meta name="test-inner-shim">'); return value;
    })).toBe(revised);
    for (const unknown of [document, wrapped.replace('document.open();', 'window.unreviewed();document.open();'),
      wrapped.replace('const assets=[]', 'const assets=notJson()'),
      '<script>let page="x";document.open();document.write(page);document.close();</script>']) {
      let called = false;
      expect(mapEmbeddedActivityDocument(unknown, value => { called = true; return value; })).toBeNull();
      expect(called).toBe(false);
    }
  });
});

/** Explicit offline browser opt-in reuses the already-reviewed original instead
 * of copying paid lesson/media into a permanent fixture. Override the release
 * path for another publication of the same models. Every request is aborted;
 * narration below is a synthetic lifecycle for state-machine testing only. */
describe.skipIf(process.env.FORMAL_INSPECTION_BROWSER !== '1')('legacy checkpoint state round trips', () => {
  let browser: Browser, motionHtml: string, bridgeHtml: string;
  beforeAll(async () => {
    const publicationPath = process.env.MIRA_ACTIVITY_CHECKPOINT_RELEASE_PATH || resolve(process.cwd(),
      '../../../output/textbook-operator-lessons/pep-chinese-g1-upper-2022-standard/u4-l5/teaching-1/publication/prepared-release.json');
    const publication = JSON.parse(readFileSync(publicationPath, 'utf8'));
    const scenes = publication.release.classroom.scenes as { content?: { html?: string } }[];
    motionHtml = scenes.find(scene => scene.content?.html?.includes('const SUPPORT_MAP'))!.content!.html!;
    bridgeHtml = scenes.find(scene => scene.content?.html?.includes('const TRUE_MAX_HISTORY'))!.content!.html!;
    expect(patchActivityCheckpointAdapters(motionHtml)).not.toBe(motionHtml);
    expect(patchActivityCheckpointAdapters(bridgeHtml)).not.toBe(bridgeHtml);
    browser = await chromium.launch({ executablePath: process.env.MIRA_FORMAL_QA_BROWSER_PATH ||
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
  });
  afterAll(async () => { await browser?.close(); });

  async function createFrame(page: Page, html: string, holdNarration = false): Promise<Frame> {
    const scaffold = `<script>
      window.checkpointNarrations=[];
      Math.random=()=>0.05;
      window.miraCancelNarration=()=>{};
      window.miraNarrate=cueId=>{checkpointNarrations.push(cueId);if(${holdNarration})return true;queueMicrotask(()=>{
        dispatchEvent(new CustomEvent('mira-narration-state',{detail:{cueId,status:'playing'}}));
        dispatchEvent(new CustomEvent('mira-narration-state',{detail:{cueId,status:'ready'}}));
      });return true;};
    </script>`;
    await page.setContent('<style>body{margin:0}iframe{width:1100px;height:800px;border:0}</style>');
    // Replace only media delivery with a synthetic lifecycle; execute the real
    // frozen game program, selectors and interactions unchanged.
    const isolateMedia = (document: string) => document.replace(
      /<script\b[^>]*\bid=["']mira-pre-recorded-audio["'][^>]*>[\s\S]*?<\/script\s*>/i, scaffold);
    const patched = patchActivityCheckpointAdapters(html);
    const isolated = mapEmbeddedActivityDocument(patched, isolateMedia) ?? isolateMedia(patched);
    await page.evaluate(content => {
      const frame = document.createElement('iframe'); frame.sandbox.add('allow-scripts');
      frame.srcdoc = content; document.body.appendChild(frame);
    }, isolated);
    const frame = (await (await page.locator('iframe').elementHandle())!.contentFrame())!;
    await frame.waitForFunction(() => !!(window as unknown as CheckpointWindow).miraActivityCheckpoint);
    return frame;
  }
  async function capture(frame: Frame): Promise<Json> {
    return frame.evaluate(() => (window as unknown as CheckpointWindow).miraActivityCheckpoint.capture());
  }
  async function restore(frame: Frame, value: Json): Promise<boolean> {
    return frame.evaluate(value => {
      const view = window as unknown as CheckpointWindow;
      view.checkpointNarrations.length = 0;
      return view.miraActivityCheckpoint.restore(value);
    }, value);
  }
  async function quiet(frame: Frame) {
    // Let any queued or delayed accidental playback run before asserting quiet.
    await frame.waitForTimeout(30);
    expect(await frame.evaluate(() => (window as unknown as CheckpointWindow).checkpointNarrations)).toEqual([]);
  }
  async function newPage() {
    const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
    page.setDefaultTimeout(6000);
    await page.route('**/*', route => route.abort());
    return page;
  }

  it('matches complete programs, tolerates delivery URLs, and refuses source drift or duplicate models', () => {
    for (const html of [motionHtml, bridgeHtml]) {
      const patched = patchActivityCheckpointAdapters(html);
      expect(patched).toContain('window.miraActivityCheckpoint = Object.freeze');
      expect(patchActivityCheckpointAdapters(patched)).toBe(patched);
      expect(patchActivityCheckpointAdapters(html + html)).toBe(html + html);
    }
    const revised = bridgeHtml.replace('const TRUE_MAX_HISTORY = 24', 'const TRUE_MAX_HISTORY = 25');
    expect(patchActivityCheckpointAdapters(revised)).toBe(revised);
    const delivered = motionHtml.replace(/\/api\/classroom-media\/[^'"\s<>]+/g, 'data:image/webp;base64,eA==');
    expect(patchActivityCheckpointAdapters(delivered)).not.toBe(delivered);
    const wrapper = embeddedDocument(bridgeHtml);
    expect(patchActivityCheckpointAdapters(wrapper)).not.toBe(wrapper);
    expect(patchActivityCheckpointAdapters(patchActivityCheckpointAdapters(wrapper))).toBe(patchActivityCheckpointAdapters(wrapper));
  });

  it('starts a fresh document once with a real authored ticket, never auto-starts restored work, including an embedded document', async () => {
    const page = await newPage();
    try {
      for (const html of [motionHtml, embeddedDocument(bridgeHtml)]) {
        let frame = await createFrame(page, html, true);
        const initial = await capture(frame);
        const result = await frame.evaluate(() => {
          const view = window as unknown as CheckpointWindow;
          view.checkpointNarrations.length = 0;
          return {first:view.miraActivityCheckpoint.begin(),second:view.miraActivityCheckpoint.begin(),
            cues:[...view.checkpointNarrations]};
        });
        expect(result.first).toBe(true); expect(result.second).toBe(false);
        expect(result.cues).toHaveLength(1); expect(result.cues[0]).toMatch(/-intro$/);
        if (initial.schemaVersion === 'mira.activity-checkpoint.condition-motion.v1') {
          expect(await frame.evaluate(() => (window as unknown as CheckpointWindow).getState().requestAudioReady)).toBe(false);
          // begin creates the native ticket, but a bare ready cannot complete it.
          await frame.evaluate(cueId => dispatchEvent(new CustomEvent('mira-narration-state',{detail:{cueId,status:'ready'}})),result.cues[0]);
          expect((await capture(frame)).requestId).toBeNull();
          await frame.evaluate(cueId => {
            dispatchEvent(new CustomEvent('mira-narration-state',{detail:{cueId,status:'playing'}}));
            dispatchEvent(new CustomEvent('mira-narration-state',{detail:{cueId,status:'ready'}}));
          },result.cues[0]);
          expect((await capture(frame)).requestId).toBe('swimming');
          expect(await frame.evaluate(() => (window as unknown as CheckpointWindow).getState().requestAudioReady)).toBe(false);
        }
        const saved = await capture(frame);
        frame = await createFrame(page, html, true);
        expect(await restore(frame,saved)).toBe(true);
        expect(await frame.evaluate(() => (window as unknown as CheckpointWindow).miraActivityCheckpoint.begin())).toBe(false);
        await quiet(frame);
        expect(await capture(frame)).toEqual(saved);
      }
    } finally { await page.close(); }
  },30000);

  it('restores motion conditions and tested consequences quietly into a new opaque iframe, preserving undo and assistance', async () => {
    const page = await newPage();
    try {
      let frame = await createFrame(page, motionHtml);
      await frame.waitForFunction(() => (window as unknown as CheckpointWindow).getState().requestAudioReady === true);
      await frame.locator('[data-env="ice"]').click();
      await frame.locator('[data-motion="swimming"]').click();
      await frame.locator('#testBtn').click();
      const blocked = await capture(frame);
      expect(blocked.testVisible).toBe(true);
      expect(blocked).not.toHaveProperty('requestAudioReady');
      expect(blocked).not.toHaveProperty('currentTicket');
      frame = await createFrame(page, motionHtml);
      expect(await restore(frame, blocked)).toBe(true);
      await quiet(frame);
      expect(await frame.locator('#actorLayer').getAttribute('data-feedback')).toBe('settled-stuck');
      expect(await frame.locator('#actorLayer').getAttribute('data-environment')).toBe('ice');
      expect(await frame.locator('#testBtn').isDisabled()).toBe(true);
      // Bare completion of an old cue cannot unlock restored controls.
      await frame.evaluate(() => dispatchEvent(new CustomEvent('mira-narration-state',
        {detail:{cueId:'l5-p10-request-swimming',status:'ready'}})));
      expect(await frame.locator('#testBtn').isDisabled()).toBe(true);
      await frame.locator('#speakerBtn').click();
      await frame.waitForFunction(() => (window as unknown as CheckpointWindow).getState().requestAudioReady === true);
      await frame.locator('[data-env="water"]').click();
      await frame.locator('#testBtn').click();
      expect(await frame.evaluate(() => (window as unknown as CheckpointWindow).getState().requestMatchedDerived)).toBe(true);
      await frame.locator('#helpBtn').click();
      const matched = await capture(frame);
      frame = await createFrame(page, motionHtml);
      expect(await restore(frame, matched)).toBe(true);
      await quiet(frame);
      expect(await frame.locator('#actorLayer').getAttribute('data-feedback')).toBe('settled-moving');
      expect((await capture(frame)).usedHelp).toEqual(['swimming']);
      expect(await frame.evaluate(() => (window as unknown as CheckpointWindow).getState().externalAssisted)).toBe(false);
      for (const invalid of [
        {...matched,schemaVersion:'unknown'}, {...matched,requestAudioReady:true},
        {...matched,motionKitId:'unknown'}, {...matched,environmentId:'ice'},
        {...matched,lastTest:{requestId:'swimming',env:'unknown',motion:'swimming'}},
      ]) {
        const before = await capture(frame);
        expect(await restore(frame, invalid)).toBe(false);
        expect(await capture(frame)).toEqual(before);
      }
      await frame.locator('#speakerBtn').click();
      await frame.waitForFunction(() => (window as unknown as CheckpointWindow).getState().requestAudioReady === true);
      await frame.locator('#undoBtn').click();
      expect(await frame.locator('#actorLayer').getAttribute('data-environment')).toBe('ice');
      expect(await frame.locator('#actorLayer').getAttribute('data-feedback')).toBe('idle');
      expect((await capture(frame)).usedHelp).toEqual(['swimming']);
    } finally { await page.close(); }
  }, 30000);

  it('restores both bridge roles, shared banks and completed work, keeps undo across documents, and atomically rejects impossible worlds', async () => {
    const page = await newPage();
    try {
      let frame = await createFrame(page, bridgeHtml);
      await frame.locator('#touch-brown').click();
      await frame.locator('#btn-forward-brown').click();
      await frame.locator('#touch-white').click();
      await frame.locator('#btn-forward-white').click(); // blocked, no teleport
      await frame.locator('#btn-help').click();
      await frame.locator('#touch-brown').click();
      await frame.locator('#btn-retreat-brown').click();
      await frame.locator('#btn-retreat-brown').click();
      await frame.locator('#touch-white').click();
      for (let count = 0; count < 3; count++) await frame.locator('#btn-forward-white').click();
      const sharedBank = await capture(frame);
      expect(sharedBank.positions).toEqual({brown:0,white:0});
      frame = await createFrame(page, bridgeHtml);
      expect(await restore(frame, sharedBank)).toBe(true);
      await quiet(frame);
      expect(await frame.locator('#sheep-brown').evaluate(element => (element as HTMLElement).style.bottom)).toBe('16%');
      expect(await frame.locator('#sheep-white').evaluate(element => (element as HTMLElement).style.bottom)).toBe('50%');
      await frame.locator('#touch-brown').click();
      for (let count = 0; count < 4; count++) await frame.locator('#btn-forward-brown').click();
      const completed = await capture(frame);
      expect(completed.completedRound).toBe(true);
      expect((completed.history as unknown[]).length).toBeGreaterThan(0);
      frame = await createFrame(page, bridgeHtml);
      expect(await restore(frame, completed)).toBe(true);
      await quiet(frame);
      expect(await frame.locator('#sheep-brown').evaluate(element => (element as HTMLElement).style.left)).toBe('79.5%');
      expect(await frame.locator('#sheep-white').evaluate(element => (element as HTMLElement).style.left)).toBe('2%');
      expect(await capture(frame)).toEqual(completed);
      for (const invalid of [
        {...completed,schemaVersion:'unknown'}, {...completed,positions:{brown:2,white:2}},
        {...completed,completedRound:false}, {...completed,origins:{brown:4,white:4}},
        {...completed,history:[{positions:{brown:1,white:1}}]}, {...completed,consecutiveBlocked:3},
      ]) {
        const before = await capture(frame);
        expect(await restore(frame, invalid)).toBe(false);
        expect(await capture(frame)).toEqual(before);
      }
      await frame.locator('#btn-undo').click();
      const undone = await capture(frame);
      expect(undone.positions).toEqual({brown:3,white:0});
      expect(undone.completedRound).toBe(false);
      expect(undone.usedHelp).toEqual(completed.usedHelp);
      await frame.locator('#btn-forward-brown').click();
      expect((await capture(frame)).completedRound).toBe(true);
      // Reopening the completed result stays quiet; explicit replay speaks once.
      expect(await restore(frame, completed)).toBe(true);
      await quiet(frame);
      await frame.locator('#btn-replay').click();
      expect(await frame.evaluate(() => (window as unknown as CheckpointWindow).checkpointNarrations.length)).toBe(1);
    } finally { await page.close(); }
  }, 30000);
});
