import { afterEach, describe, expect, it, vi } from 'vitest';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  isFormalInspectionRequestAllowed,
  formalInspectionContentSecurityPolicy,
} from '@/lib/server/mira-formal-inspection-network';
import {
  FORMAL_QUALITY_DIR,
  registerFormalPreview,
  readFormalPreview,
  releaseFormalPreview,
} from '@/lib/server/mira-formal-preview-snapshot';
import {
  qualitySha,
  qualitySceneProjection,
  qualitySnapshot,
} from '@/lib/server/mira-formal-quality-contract';
import type {
  FormalPreviewSnapshot,
  FormalSceneInspectionInput,
} from '@/lib/types/formal-scene-inspection';

const ownership = vi.hoisted(() => ({
  kind: 'owned',
  owner: 'owner',
  stage: 'stage-placeholder',
  producerRef: 'session',
}));
vi.mock('@/lib/server/agent-runtime/curriculum-tools', () => ({
  probeStageAccess: async () => ({ kind: ownership.kind }),
}));
vi.mock('@/lib/server/agent-runtime/store', () => ({
  getAgentSessionStore: async () => ({
    getSession: async () => ({ ownerId: ownership.owner, stageId: ownership.stage }),
  }),
}));
vi.mock('@/lib/server/agent-runtime/owner-scoped-documents', () => ({
  getOwnerScopedDocumentStore: async () => ({
    loadDocument: async () => ({
      stage: { id: 'stage-one' },
      scenes: [{ id: 'scene-one' }],
      outline: { producer: 'server-job', producerRef: ownership.producerRef },
    }),
  }),
}));
import {
  inspectFormalScene,
  formalInspectionConfiguration,
} from '@/lib/server/mira-formal-scene-inspector';

const stage = { id: 'stage-one', name: 'Grade one', createdAt: 1, updatedAt: 1 };
const scene = {
  id: 'scene-one',
  stageId: stage.id,
  type: 'interactive' as const,
  title: 'Count',
  order: 0,
  content: { type: 'interactive' as const, url: '', html: '<p>Count</p>' },
  actions: [],
};
const input = (): FormalSceneInspectionInput => ({
  scene,
  stage,
  scenes: [scene],
  sceneIndex: 0,
  ownerId: 'owner',
  sessionId: 'session',
  snapshotSha256: qualitySha(qualitySnapshot(stage, [scene])),
});
const snapshot = (): FormalPreviewSnapshot => ({
  ...input(),
  schemaVersion: 1,
  expiresAt: Date.now() + 90_000,
  sceneSha256: qualitySha(qualitySceneProjection(scene, 0)),
  actualSourceSha256: qualitySha(scene),
  viewport: { width: 1280, height: 720 },
});
const tokens: string[] = [];
afterEach(async () => {
  for (const token of tokens.splice(0)) await releaseFormalPreview(token);
  vi.unstubAllEnvs();
  ownership.kind = 'owned';
  ownership.owner = 'owner';
  ownership.stage = stage.id;
  ownership.producerRef = 'session';
});

describe('formal preview immutable capability', () => {
  it('requires an opaque capability and verifies the source hash', async () => {
    const token = await registerFormalPreview(snapshot());
    tokens.push(token);
    expect(await readFormalPreview(token)).toMatchObject({ sceneSha256: snapshot().sceneSha256 });
    expect(await readFormalPreview('../classrooms/secret')).toBeNull();
    expect(await readFormalPreview('f'.repeat(64))).toBeNull();
    const file = path.join(FORMAL_QUALITY_DIR, '.pending', `${token}.json`);
    const changed = JSON.parse(await fs.readFile(file, 'utf8'));
    changed.scene.content.html = '<p>Changed</p>';
    await fs.writeFile(file, JSON.stringify(changed));
    expect(await readFormalPreview(token)).toBeNull();
  });
  it('rejects expired capabilities and deletes them after use', async () => {
    const token = await registerFormalPreview({ ...snapshot(), expiresAt: Date.now() - 1 });
    tokens.push(token);
    expect(await readFormalPreview(token)).toBeNull();
    await releaseFormalPreview(token);
    await expect(
      fs.stat(path.join(FORMAL_QUALITY_DIR, '.pending', `${token}.json`)),
    ).rejects.toMatchObject({ code: 'ENOENT' });
  });
  it('rejects a changed final payload before launching a browser', async () => {
    await expect(
      inspectFormalScene({ ...input(), scene: { ...scene, title: 'Changed' } }),
    ).rejects.toThrow('SNAPSHOT_MISMATCH');
  });
  it('rejects a foreign/deleted stage, a wrong session owner, and a different producer', async () => {
    for (const kind of ['foreign', 'missing', 'tombstoned']) {
      ownership.kind = kind;
      await expect(inspectFormalScene(input())).rejects.toThrow('NOT_OWNED');
    }
    ownership.kind = 'owned';
    ownership.owner = 'other';
    await expect(inspectFormalScene(input())).rejects.toThrow('NOT_OWNED');
    ownership.owner = 'owner';
    ownership.producerRef = 'other-session';
    await expect(inspectFormalScene(input())).rejects.toThrow('PRODUCER_MISMATCH');
  });
  it('accepts the real new-course session placeholder when the document producer owns the scene', async () => {
    ownership.stage = 'stage-miraform-placeholder';
    vi.stubEnv('MIRA_FORMAL_QA_BROWSER_PATH', '');
    await expect(inspectFormalScene(input())).rejects.toThrow('RENDERER_NOT_CONFIGURED');
  });
  it('rejects aborts, unsupported viewports, and scripts disguised as a probe action', async () => {
    await expect(inspectFormalScene(input(), AbortSignal.abort())).rejects.toThrow();
    await expect(
      inspectFormalScene({ ...input(), viewport: { width: 100, height: 100 } }),
    ).rejects.toThrow('VIEWPORT_INVALID');
    await expect(
      inspectFormalScene({
        ...input(),
        probes: [
          {
            id: 'bad',
            action: 'evaluate',
            selector: 'body',
            expect: { selector: 'body', changed: true },
          } as never,
        ],
      }),
    ).rejects.toThrow('PROBE_INVALID');
  });
  it('requires an explicit browser and a local origin without credentials', () => {
    vi.stubEnv('MIRA_FORMAL_QA_BROWSER_PATH', '');
    expect(() => formalInspectionConfiguration()).toThrow();
    vi.stubEnv(
      'MIRA_FORMAL_QA_BROWSER_PATH',
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    );
    for (const value of [
      'http://other.test',
      'http://user:secret@localhost',
      'http://localhost/path',
    ]) {
      vi.stubEnv('MIRA_FORMAL_QA_BASE_URL', value);
      expect(() => formalInspectionConfiguration()).toThrow();
    }
    vi.stubEnv('MIRA_FORMAL_QA_BASE_URL', 'http://127.0.0.1:3100');
    expect(formalInspectionConfiguration().baseOrigin).toBe('http://127.0.0.1:3100');
  });
});

describe('read-only inspection network', () => {
  const request = (url: string, resourceType = 'script', method = 'GET') =>
    isFormalInspectionRequestAllowed({
      url,
      resourceType,
      method,
      stageId: stage.id,
      baseOrigin: 'http://127.0.0.1:3100',
      previewUrl: 'http://127.0.0.1:3100/internal/formal-scene-preview/token',
    });
  it('allows pinned static KaTeX and Three.js, including their fonts', () => {
    for (const url of [
      'https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/katex.min.js',
      'https://unpkg.com/three@0.160.0/build/three.module.js',
      'https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/fonts/KaTeX_Main-Regular.woff2',
    ])
      expect(request(url)).toBe(true);
  });
  it('allows only the six built-in renderer font files and includes their exact CSP font sources', () => {
    const fonts = [
      'SourceHanSans',
      'SourceHanSerif',
      'LXGWWenKai',
      'ZhuQueFangSong',
      'WenDingPLKaiTi',
      'ZcoolHappy',
    ];
    const csp = formalInspectionContentSecurityPolicy({
      baseOrigin: 'http://127.0.0.1:3100',
      stageId: stage.id,
      scene,
    });
    const fontSources = csp
      .split('; ')
      .find((directive) => directive.startsWith('font-src '))!
      .split(' ');
    for (const name of fonts) {
      const url = `https://file.maic.chat/fonts/${name}.woff2`;
      expect(request(url, 'font')).toBe(true);
      expect(fontSources).toContain(url);
      expect(request(`${url}?private=lesson`, 'font')).toBe(false);
      expect(request(url, 'fetch')).toBe(false);
      expect(request(url, 'script')).toBe(false);
      expect(request(url, 'font', 'POST')).toBe(false);
    }
    expect(fontSources).not.toContain('https://file.maic.chat/fonts/');
    expect(request('https://file.maic.chat/fonts/Unknown.woff2', 'font')).toBe(false);
    expect(request('https://file.maic.chat/private/SourceHanSans.woff2', 'font')).toBe(false);
    expect(request('http://file.maic.chat/fonts/SourceHanSans.woff2', 'font')).toBe(false);
  });
  it('blocks dynamic/external reads, CDN package/query widening, and every write method', () => {
    for (const url of [
      'http://169.254.169.254/credentials',
      'https://example.com/code.js',
      'https://cdn.jsdelivr.net/npm/unknown@1.0.0/index.js',
      'https://cdn.jsdelivr.net/npm/three@latest/build/three.js',
      'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.js?private=snapshot',
    ])
      expect(request(url)).toBe(false);
    const staticUrl = 'https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/katex.min.js';
    expect(request(staticUrl, 'fetch')).toBe(false);
    expect(request(staticUrl, 'script', 'POST')).toBe(false);
    expect(request('http://127.0.0.1:3100/api/pbl/v2/open-task', 'fetch', 'POST')).toBe(false);
    expect(request('http://127.0.0.1:3100/api/stages/stage-one', 'fetch')).toBe(false);
  });
  it('allows the built-in PBL logo optimizer request with bounded unique parameters only', () => {
    const optimized = (target: string, parameters = 'w=64&q=75') =>
      `http://127.0.0.1:3100/_next/image?url=${encodeURIComponent(target)}&${parameters}`;
    expect(request(optimized('/openmaic-mark.png'), 'image')).toBe(true);
    expect(request(optimized('/avatars/teacher.png'), 'image')).toBe(true);
    for (const target of [
      'https://example.com/openmaic-mark.png',
      '//127.0.0.1:9999/openmaic-mark.png',
      '/other.png',
      '/openmaic-mark.png?private=lesson',
      '/api/classroom-media/stage-other/media/private.png',
      '/avatars/../private.png',
    ])
      expect(request(optimized(target), 'image')).toBe(false);
    for (const parameters of [
      'w=64&q=75&private=lesson',
      'w=64&q=75&url=%2Fother.png',
      'w=64&w=128&q=75',
      'w=64&q=75&q=80',
      'w=0&q=75',
      'w=4097&q=75',
      'w=64.5&q=75',
      'w=64&q=0',
      'w=64&q=101',
      'w=64&q=75.5',
      'w=64',
    ])
      expect(request(optimized('/openmaic-mark.png', parameters), 'image')).toBe(false);
    const logo = optimized('/openmaic-mark.png');
    expect(request(logo, 'fetch')).toBe(false);
    expect(request(logo, 'script')).toBe(false);
    expect(request(logo, 'image', 'POST')).toBe(false);
    expect(request(logo.replace(':3100/', ':3133/'), 'image')).toBe(false);
  });
  it('allows only the same-stage media namespace', () => {
    expect(
      request(
        'http://127.0.0.1:3100/api/classroom-media/stage-one/media/generated-abc.png',
        'image',
      ),
    ).toBe(true);
    expect(
      request(
        'http://127.0.0.1:3100/api/classroom-media/stage-other/media/generated-abc.png',
        'image',
      ),
    ).toBe(false);
    expect(
      request('http://127.0.0.1:3100/api/classroom-media/stage-one/media/../private.png', 'image'),
    ).toBe(false);
  });
  it('allows owned MP4 media reads while denying foreign, remote and API requests', () => {
    const url = 'http://127.0.0.1:3100/api/classroom-media/stage-one/media/generated-abc.mp4';
    expect(request(url, 'media')).toBe(true);
    expect(request(url, 'fetch')).toBe(false);
    expect(request(url, 'script')).toBe(false);
    expect(request(url, 'media', 'POST')).toBe(false);
    expect(request(url + '?token=private', 'media')).toBe(false);
    expect(request(url.replace('stage-one', 'stage-other'), 'media')).toBe(false);
    expect(request(url.replace('http://127.0.0.1:3100', 'https://example.com'), 'media')).toBe(
      false,
    );
    const policy = formalInspectionContentSecurityPolicy({
      baseOrigin: 'http://127.0.0.1:3100',
      stageId: stage.id,
      scene,
    });
    expect(policy).toContain(
      'media-src http://127.0.0.1:3100/api/classroom-media/stage-one/media/',
    );
    expect(policy).toContain("connect-src 'none'");
  });
});
