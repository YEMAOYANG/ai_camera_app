/** Real Chrome proof, no model calls. FORMAL_INSPECTION_BROWSER=1 makes a missing
 * executable a failure. Uses the actual SlideCanvas and actual iframe patcher;
 * production Next route/Quiz/PBL integration is verified against the candidate. */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createServer, type Server } from 'node:http';
import { createRequire } from 'node:module';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import type { AddressInfo } from 'node:net';
import { patchHtmlForIframe } from '@/lib/utils/iframe';
import { qualitySha, qualitySnapshot } from '@/lib/server/mira-formal-quality-contract';
import {
  FORMAL_PREVIEW_HEADER,
  FORMAL_QUALITY_DIR,
  readFormalPreview,
} from '@/lib/server/mira-formal-preview-snapshot';
import { createDefaultSlide, createDefaultTextElement } from '@/lib/edit/slide-edit-elements';
import type { FormalSceneInspectionInput } from '@/lib/types/formal-scene-inspection';
import type { Scene } from '@/lib/types/stage';
import videoFixture from '../fixtures/formal-inspection-video.json';

const fixture = vi.hoisted(() => ({
  sessionId: `inspector-browser-${process.pid}`,
  stageId: 'stage-inspector-browser',
  sceneId: 'scene-inspector-browser',
}));
vi.mock('@/lib/server/agent-runtime/curriculum-tools', () => ({
  probeStageAccess: async () => ({ kind: 'owned' }),
}));
vi.mock('@/lib/server/agent-runtime/store', () => ({
  getAgentSessionStore: async () => ({
    getSession: async () => ({ ownerId: 'fixture-owner', stageId: 'stage-miraform-placeholder' }),
  }),
}));
vi.mock('@/lib/server/agent-runtime/owner-scoped-documents', () => ({
  getOwnerScopedDocumentStore: async () => ({
    loadDocument: async () => ({
      stage: { id: fixture.stageId },
      scenes: [{ id: fixture.sceneId }],
      outline: { producer: 'server-job', producerRef: fixture.sessionId },
    }),
  }),
}));
import { inspectFormalScene } from '@/lib/server/mira-formal-scene-inspector';
import { CLASSROOMS_DIR } from '@/lib/server/classroom-storage';

const required = process.env.FORMAL_INSPECTION_BROWSER === '1';
const productionBaseUrl = process.env.MIRA_QA_REAL_PRODUCTION_BASE_URL;
const stage = { id: fixture.stageId, name: '只读浏览器检查', createdAt: 1, updatedAt: 1 };
function input(scene: Scene, viewport = { width: 1280, height: 720 }): FormalSceneInspectionInput {
  return {
    scene,
    scenes: [scene],
    stage,
    viewport,
    sceneIndex: 0,
    ownerId: 'fixture-owner',
    sessionId: fixture.sessionId,
    snapshotSha256: qualitySha(qualitySnapshot(stage, [scene])),
  };
}
function interactive(html: string): Scene {
  return {
    id: fixture.sceneId,
    stageId: stage.id,
    title: '数一数',
    order: 0,
    type: 'interactive',
    content: { type: 'interactive', url: '', html },
    actions: [],
  };
}
const escape = (value: string) =>
  value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');

describe.skipIf(!required)('formal scene inspection in real isolated Chrome', () => {
  let server: Server;
  let bundle: string;
  let forbiddenCalls = 0;
  let canaryOrigin = '';
  let imageBytes: Buffer;
  const imageName = `inspection-${process.pid}.png`;
  const imagePath = path.join(CLASSROOMS_DIR, stage.id, 'media', imageName);
  const videoName = `inspection-${process.pid}.mp4`;
  const videoPath = path.join(CLASSROOMS_DIR, stage.id, 'media', videoName);
  beforeAll(async () => {
    imageBytes = await sharp({
      create: { width: 64, height: 64, channels: 3, background: '#28a745' },
    })
      .png()
      .toBuffer();
    await fs.mkdir(path.dirname(imagePath), { recursive: true });
    await fs.writeFile(imagePath, imageBytes, { flag: 'wx' });
    await fs.writeFile(videoPath, Buffer.from(videoFixture.base64, 'base64'), { flag: 'wx' });
    const require = createRequire(import.meta.url);
    // tsx is a pinned dev tool already used by this repo. Its esbuild is only
    // needed to mount the real renderer in this isolated HTTP test fixture.
    const { build } = createRequire(require.resolve('tsx'))('esbuild');
    const result = await build({
      stdin: {
        resolveDir: process.cwd(),
        loader: 'tsx',
        contents:
          'import React from "react"; import {createRoot} from "react-dom/client"; import {SlideCanvas} from "@openmaic/renderer"; createRoot(document.getElementById("formal-scene-root")).render(React.createElement(SlideCanvas,{slide:window.fixture.content.canvas,chrome:false}));',
      },
      bundle: true,
      write: false,
      format: 'iife',
      platform: 'browser',
      define: { 'process.env.NODE_ENV': '"production"' },
      loader: { '.css': 'empty' },
      logLevel: 'silent',
    });
    bundle = result.outputFiles[0].text;
    server = createServer(async (request, response) => {
      if (
        request.method === 'GET' &&
        request.url?.startsWith(`/api/classroom-media/${stage.id}/media/`)
      ) {
        if (request.url === `/api/classroom-media/${stage.id}/media/${imageName}`) {
          response.setHeader('content-type', 'image/png');
          response.setHeader('access-control-allow-origin', '*');
          response.end(imageBytes);
        } else if (request.url === `/api/classroom-media/${stage.id}/media/${videoName}`) {
          response.setHeader('content-type', 'video/mp4');
          response.setHeader('access-control-allow-origin', '*');
          response.end(Buffer.from(videoFixture.base64, 'base64'));
        } else {
          response.writeHead(404);
          response.end();
        }
        return;
      }
      if (request.url === '/_next/static/inspection-test.js') {
        response.setHeader('content-type', 'text/javascript');
        response.end(bundle);
        return;
      }
      if (request.url?.startsWith('/api/')) {
        forbiddenCalls += 1;
        response.writeHead(500);
        response.end();
        return;
      }
      const token = request.url?.split('/').at(-1) ?? '';
      const snapshot =
        request.headers[FORMAL_PREVIEW_HEADER] === token ? await readFormalPreview(token) : null;
      if (!snapshot) {
        response.writeHead(404);
        response.end();
        return;
      }
      const { scene, viewport } = snapshot;
      let content = '';
      if (scene.content.type === 'interactive')
        content = `<iframe id="formal-interactive-frame" sandbox="allow-scripts allow-forms allow-popups" style="position:absolute;top:${(viewport.height - 720 * Math.min(viewport.width / 1280, viewport.height / 720)) / 2}px;border:0;width:1280px;height:720px;transform-origin:top left;transform:scale(${Math.min(viewport.width / 1280, viewport.height / 720)})" srcdoc="${escape(patchHtmlForIframe(scene.content.html ?? ''))}"></iframe>`;
      response.setHeader('content-type', 'text/html; charset=utf-8');
      response.end(
        `<!doctype html><html><head><style>html,body{margin:0}#formal-scene-root{width:${viewport.width}px;height:${viewport.height}px;overflow:hidden;position:relative}</style></head><body><main id="formal-scene-root" data-qa-ready="true">${content}</main>${scene.type === 'slide' ? `<script>window.fixture=${JSON.stringify(scene).replaceAll('<', '\\u003c')}</script><script src="/_next/static/inspection-test.js"></script>` : ''}</body></html>`,
      );
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    canaryOrigin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    vi.stubEnv('MIRA_FORMAL_QA_BASE_URL', productionBaseUrl || canaryOrigin);
    vi.stubEnv(
      'MIRA_FORMAL_QA_BROWSER_PATH',
      process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ??
        '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    );
  }, 30_000);
  afterAll(async () => {
    if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
    await fs.rm(path.join(FORMAL_QUALITY_DIR, qualitySha(fixture.sessionId)), {
      recursive: true,
      force: true,
    });
    await fs.rm(imagePath, { force: true });
    await fs.rm(videoPath, { force: true });
    vi.unstubAllEnvs();
  });

  it('runs a declared real iframe control and records a PNG plus DOM hash at both viewports', async () => {
    const scene = interactive(
      '<!doctype html><html><body><h1>把积木分成两组</h1><input id="count" type="range" min="1" max="5" value="2"><output id="answer">2</output><script>count.addEventListener("input",()=>answer.textContent=count.value)</script></body></html>',
    );
    for (const viewport of [
      { width: 1280, height: 720 },
      { width: 1024, height: 768 },
    ]) {
      const result = await inspectFormalScene({
        ...input(scene, viewport),
        probes: [
          {
            id: 'count-change',
            action: 'range',
            selector: '#count',
            value: '4',
            expect: { selector: '#answer', textIncludes: '4', changed: true },
          },
        ],
      });
      expect(result.issues).toEqual([]);
      expect(result.passed).toBe(true);
      expect(result.probeCount).toBe(1);
      expect(result.screenshotSha256).toMatch(/^[a-f0-9]{64}$/);
      expect(result.domSha256).toMatch(/^[a-f0-9]{64}$/);
      expect(result.visibleText).toContain('把积木分成两组');
    }
  }, 60_000);

  it('adaptive interaction verifies separate visible explanatory feedback and rejects decorative changes', async () => {
    const markup = (effect: string, nested = false) => `<html><body><h1>合并两组积木</h1>
      ${nested ? '<div id="result">' : ''}<button id="combine" onclick="${effect}">把两组合起来</button>
      ${nested ? '</div>' : '<output id="result">先动手看结果</output>'}</body></html>`;
    const probe = { id: 'objective-0', action: 'click' as const, selector: '#combine',
      expect: { selector: '#result', textIncludes: '一共四个', textIncludesAll: ['因为两组合并'],
        changed: true, distinctFeedback: true } };
    const good = interactive(markup("document.querySelector('#result').textContent='一共四个，因为两组合并'"));
    for (const viewport of [{ width: 1280, height: 720 }, { width: 1024, height: 768 }]) {
      const observed = await inspectFormalScene({ ...input(good, viewport), probes: [probe] });
      expect(observed.passed).toBe(true);
      expect(observed.probeResults).toContainEqual(expect.objectContaining({ id: 'objective-0', passed: true }));
    }
    for (const scene of [
      interactive(markup("this.textContent='一共四个，因为两组合并'")),
      interactive(markup("document.querySelector('#result').style.color='red'")),
      interactive(markup("this.textContent='一共四个，因为两组合并'", true)),
      interactive(markup("document.querySelector('#result').textContent='一共四个，因为两组合并';document.querySelector('#result').style.display='none'")),
    ]) {
      const observed = await inspectFormalScene({ ...input(scene), probes: [probe] });
      expect(observed.passed).toBe(false);
      expect(observed.issues).toContain('probe_failed:objective-0');
    }
  }, 60_000);

  it('clicks the real control inside a scaled letterboxed iframe without bypassing occlusion', async () => {
    const html = (covered = false) =>
      `<html><body style="margin:0"><button id="choice" style="position:absolute;left:900px;top:200px;width:140px;height:60px" onclick="if(event.isTrusted)document.querySelector('#answer').textContent='点到了'">选择 a</button><p id="answer">等待选择</p>${covered ? '<div style="position:absolute;left:890px;top:190px;width:180px;height:90px;z-index:99;background:white">遮挡</div>' : ''}</body></html>`;
    for (const viewport of [
      { width: 1280, height: 720 },
      { width: 1024, height: 768 },
    ]) {
      const result = await inspectFormalScene(input(interactive(html()), viewport));
      expect(result.passed).toBe(true);
      expect(result.probeCount).toBe(1);
      expect(result.visibleText).toContain('点到了');
    }
    const covered = await inspectFormalScene(
      input(interactive(html(true)), { width: 1024, height: 768 }),
    );
    expect(covered.passed).toBe(false);
    expect(covered.issues).toContain('probe_failed:auto-click');
    expect(covered.visibleText).not.toContain('点到了');
  }, 60000);

  it('decodes and replays the owned video while detecting a missing video', async () => {
    const html = (name: string) =>
      `<h1>看看整理材料的过程</h1><video width="480" height="270" controls preload="auto" src="${productionBaseUrl || canaryOrigin}/api/classroom-media/${stage.id}/media/${name}"></video><button id="observe" onclick="this.textContent='我看到了'">说说你看到了什么</button>`;
    const result = await inspectFormalScene(input(interactive(html(videoName))));
    expect(result.issues).toEqual([]);
    expect(result.probeResults).toContainEqual(
      expect.objectContaining({
        id: 'video-playback-0',
        passed: true,
        message: expect.stringContaining('playback and replay advanced'),
      }),
    );
    const missing = await inspectFormalScene(input(interactive(html('missing.mp4'))));
    expect(missing.passed).toBe(false);
    expect(missing.probeResults).toContainEqual(
      expect.objectContaining({ id: 'video-playback-0', passed: false }),
    );
  }, 60_000);

  it('renders the actual SlideCanvas and detects clipping in a deliberately bad slide', async () => {
    const canvas = createDefaultSlide('inspector-canvas');
    const text = {
      ...createDefaultTextElement('inspector-text'),
      content: '<p>认识数字五</p>',
      left: 80,
      top: 90,
      width: 450,
      height: 80,
    };
    const scene = {
      id: fixture.sceneId,
      stageId: stage.id,
      title: '认识数字五',
      order: 0,
      type: 'slide',
      content: { type: 'slide', canvas: { ...canvas, elements: [text] } },
      actions: [],
    } as Scene;
    const good = await inspectFormalScene(input(scene));
    expect(good.issues).toEqual([]);
    expect(good.passed).toBe(true);
    expect(good.visibleText).toContain('认识数字五');
    if (scene.content.type !== 'slide') throw new Error('fixture');
    const bad = {
      ...scene,
      content: {
        ...scene.content,
        canvas: { ...scene.content.canvas, elements: [{ ...text, left: 950, width: 300 }] },
      },
    } as Scene;
    const failed = await inspectFormalScene(input(bad));
    expect(failed.passed).toBe(false);
    expect(failed.issues.some((issue) => issue.startsWith('outside_canvas:'))).toBe(true);
  }, 60_000);

  it('loads a real same-stage local PNG inside the actual sandboxed srcdoc', async () => {
    const scene = interactive(
      `<html><body><h1>给绿色积木分组</h1><img id="local-picture" width="64" height="64" alt="绿色积木" src="/api/classroom-media/${stage.id}/media/${imageName}"><button onclick="this.textContent='已分好'">分一分</button></body></html>`,
    );
    const result = await inspectFormalScene(input(scene));
    expect(result.issues).toEqual([]);
    expect(result.metrics.failedImages).toEqual([]);
    expect(result.passed).toBe(true);
    expect(result.probeCount).toBe(1);
    expect(forbiddenCalls).toBe(0);
  }, 60_000);

  it('reports JS, image, and forbidden network errors without reaching a student/provider API', async () => {
    const scene = interactive(
      `<html><body><h1>Broken fixture</h1><button onclick="this.textContent='Changed'">Change</button><img src="/api/classroom-media/${stage.id}/media/missing.png"><img src="/api/classroom-media/other-stage/media/private.png"><script>fetch('${canaryOrigin}/api/pbl/v2/open-task',{method:'POST'}).catch(()=>{});fetch('https://example.invalid/private-write',{method:'POST'}).catch(()=>{});throw new Error('fixture-broken')</script></body></html>`,
    );
    const result = await inspectFormalScene(input(scene));
    expect(result.passed).toBe(false);
    expect(result.issues.some((issue) => issue.includes('fixture-broken'))).toBe(true);
    expect(result.issues.some((issue) => issue.startsWith('image_unavailable:'))).toBe(true);
    expect(result.issues).toEqual(
      expect.arrayContaining([expect.stringContaining("connect-src 'none'")]),
    );
    expect(forbiddenCalls).toBe(0);
  }, 60_000);

  it.skipIf(!productionBaseUrl)(
    'renders the actual private Next QuizView and PBL workspace without student activity',
    async () => {
      const quiz = {
        id: fixture.sceneId,
        stageId: stage.id,
        title: '选出三个',
        order: 0,
        type: 'quiz',
        content: {
          type: 'quiz',
          questions: [
            {
              id: 'q1',
              type: 'single',
              question: '三个再添一个，一共几个？',
              options: [
                { label: '四个', value: 'A' },
                { label: '两个', value: 'B' },
              ],
            },
          ],
        },
        actions: [],
      } as Scene;
      const quizResult = await inspectFormalScene(input(quiz));
      expect(quizResult.issues).toEqual([]);
      expect(quizResult.passed).toBe(true);
      expect(quizResult.probeCount).toBe(1);
      const project = {
        uiPhase: 'hero',
        title: '整理玩具',
        description: '把积木按颜色分组',
        proficiency: 'beginner',
        language: 'zh-CN',
        tags: [],
        status: 'active',
        roles: [{ id: 'teacher', type: 'instructor', name: '老师' }],
        milestones: [
          {
            id: 'step1',
            title: '给积木分组',
            status: 'active',
            order: 0,
            microtasks: [
              {
                id: 'task1',
                title: '找出红色积木',
                status: 'todo',
                assignee: 'user',
                hints: [],
                order: 0,
              },
            ],
          },
        ],
        submissions: [],
        evaluations: [],
        threads: [{ agentId: 'teacher', messages: [] }],
        engagementEvents: [],
        runtimeEvents: [],
        createdAt: '2026-09-07T00:00:00.000Z',
        updatedAt: '2026-09-07T00:00:00.000Z',
      };
      const pbl = {
        id: fixture.sceneId,
        stageId: stage.id,
        title: '整理玩具',
        order: 0,
        type: 'pbl',
        content: { type: 'pbl', projectV2: project },
        actions: [],
      } as Scene;
      const pblResult = await inspectFormalScene(input(pbl));
      expect(pblResult.issues).toEqual([]);
      expect(pblResult.passed).toBe(true);
      expect(pblResult.probeCount).toBe(1);
      expect(pblResult.coverage).toBe('pbl-local-navigation');
      expect(forbiddenCalls).toBe(0);
    },
    60_000,
  );

  it('fails a button with no observable outcome and closes an aborted browser', async () => {
    const inert = interactive('<html><body><h1>练习</h1><button>没有效果</button></body></html>');
    const result = await inspectFormalScene(input(inert));
    expect(result.passed).toBe(false);
    expect(result.issues).toContain('probe_failed:auto-click');
    const controller = new AbortController();
    const pending = inspectFormalScene(input(inert), controller.signal);
    setTimeout(() => controller.abort(), 100);
    await expect(pending).rejects.toThrow();
  }, 60_000);
});
