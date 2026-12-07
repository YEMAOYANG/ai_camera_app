import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgentTool } from '@earendil-works/pi-agent-core';
import type { Scene } from '@/lib/types/stage';

const config = vi.hoisted(() => ({
  disabled: false,
  providers: null as Record<string, { disabled?: boolean }> | null,
  model: 'happyhorse-1.0-t2v',
  key: 'offline-key',
  base: 'https://dashscope.aliyuncs.com',
}));
vi.mock('@/lib/server/provider-config', () => ({
  getServerVideoProviders: () => config.providers ?? { happyhorse: { models: [config.model] } },
  isServerProviderDisabled: () => config.disabled,
  resolveVideoModel: () => config.model,
  resolveVideoApiKey: () => config.key,
  resolveVideoBaseUrl: () => config.base,
}));
vi.mock('@/lib/persistence/server-provider', () => ({
  getServerPersistenceProvider: async () => ({
    pool: { query: async () => ({ rows: [] }) },
  }),
}));

import {
  assertMiraFormalVideoProviderReady,
  withMiraFormalVideoTrace,
  buildMiraFormalVideoReceipt,
  formalSceneVideoReferences,
  probeMiraFormalVideo,
  type MiraFormalVideoTrace,
} from '@/lib/server/mira-formal-video';
import {
  assertMiraFormalGenerationInput,
  isExactMiraProfessionalCreationPolicy,
  MIRA_LEGACY_PROFESSIONAL_CREATION_POLICY,
  MIRA_IMAGE_PROFESSIONAL_CREATION_POLICY,
  MIRA_INTEGRATED_PROFESSIONAL_CREATION_POLICY,
  MIRA_PROFESSIONAL_CREATION_POLICY,
  MIRA_VIDEO_PROFESSIONAL_CREATION_POLICY,
  MIRA_MULTISTATE_PROFESSIONAL_CREATION_POLICY,
  MIRA_PLAYFUL_PROFESSIONAL_CREATION_POLICY,
  MIRA_QWEN3_PLAYFUL_PROFESSIONAL_CREATION_POLICY,
  getMiraFormalGenerationRuntimePolicy,
  MIRA_FORMAL_RUNTIME_CLASSROOM_CONTRACT,
  MIRA_COURSEWARE_AUTHORITY,
  MIRA_FORMAL_GENERATION_POLICY,
} from '@/lib/server/mira-formal-generation-policy';
import {
  filterMiraFormalMediaTools,
  isMiraFormalAdaptiveSkillSession,
  MIRA_FORMAL_VIDEO_SESSION_ORIGIN,
} from '@/lib/server/mira-professional-research-policy';

const identity = {
  runtimeRequestId: 'request-video-1',
  buildItemId: 'build-video-1',
  classroomId: 'stage-video-1',
  sessionId: `miraformal_${'b'.repeat(64)}`,
};
const session = {
  sessionId: identity.sessionId,
  ownerId: `mira-formal-professional:${'b'.repeat(64)}`,
  skillId: 'mira-primary-courseware',
  origin: MIRA_FORMAL_VIDEO_SESSION_ORIGIN,
};
const digest = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest('hex');
function slide(src?: string): Scene {
  return {
    id: 'scene-video-1',
    stageId: identity.classroomId,
    type: 'slide',
    order: 0,
    content: {
      type: 'slide',
      canvas: { elements: src ? [{ id: 'movie', type: 'video', src }] : [] },
    },
    actions: [],
  } as unknown as Scene;
}
function html(value: string): Scene {
  return {
    ...slide(),
    type: 'interactive',
    content: { type: 'interactive', html: value },
  } as unknown as Scene;
}

describe('formal video bounded request and final assets', () => {
  let root: string;
  let attemptsDir: string;
  beforeEach(async () => {
    root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'mira-video-test-')));
    attemptsDir = path.join(root, 'attempts');
    config.disabled = false;
    config.providers = null;
    config.model = 'happyhorse-1.0-t2v';
    config.key = 'offline-key';
    config.base = 'https://dashscope.aliyuncs.com';
    vi.stubEnv('DEFAULT_VIDEO_PROVIDER', 'happyhorse');
    vi.stubGlobal(
      'fetch',
      vi.fn(() => {
        throw new Error('NO_NETWORK_IN_OFFLINE_TEST');
      }),
    );
  });
  afterEach(async () => {
    await fs.rm(root, { recursive: true, force: true });
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  async function asset(fixtureName = 'mira-formal-video-5s.json') {
    const fixture = JSON.parse(
      await fs.readFile(new URL(`../fixtures/${fixtureName}`, import.meta.url), 'utf8'),
    );
    const bytes = Buffer.from(fixture.base64, 'base64');
    expect(digest(bytes)).toBe(fixture.sha256);
    const sha = digest(bytes);
    const directory = path.join(root, identity.classroomId, 'media');
    await fs.mkdir(directory, { recursive: true });
    const file = path.join(directory, `generated-${sha}.mp4`);
    await fs.writeFile(file, bytes);
    return {
      file,
      bytes,
      src: `/api/classroom-media/${identity.classroomId}/media/generated-${sha}.mp4`,
      sha,
    };
  }
  function tool(
    src: string,
    execute = vi.fn(async () => ({
      content: [],
      details: { src, mime: 'video/mp4', durationSec: 5 },
    })),
  ) {
    const traces: MiraFormalVideoTrace[] = [];
    const wrapped = withMiraFormalVideoTrace(
      { name: 'generate_video', execute } as unknown as AgentTool<never, never>,
      identity.sessionId,
      async (trace) => {
        traces.push(trace);
      },
      { attemptsDir, ownsStage: async (id) => id === identity.classroomId },
    );
    return { wrapped, traces, execute };
  }
  const invoke = (wrapped: AgentTool<never, never>, extra = {}, call = 'video-call-1') =>
    wrapped.execute(
      call,
      {
        stageId: identity.classroomId,
        prompt: 'A five-second teaching situation',
        ...extra,
      } as never,
      new AbortController().signal,
    );
  const receipt = (
    scenes: Scene[],
    traces: unknown[],
    probe = vi.fn(async () => ({ width: 1280, height: 720, durationMs: 5000 })),
  ) =>
    buildMiraFormalVideoReceipt(
      { ...identity, scenes, traces },
      { classroomsDir: root, attemptsDir, probe },
    );

  it('fails before reservation when the actual official selector would choose another provider', () => {
    config.providers = { seedance: {}, happyhorse: {} };
    expect(() => assertMiraFormalVideoProviderReady()).toThrow('PROVIDER_NOT_READY');
    config.providers = { seedance: { disabled: true }, happyhorse: {} };
    expect(() => assertMiraFormalVideoProviderReady()).not.toThrow();
    config.providers = { happyhorse: {}, seedance: {} };
    expect(() => assertMiraFormalVideoProviderReady()).not.toThrow();
  });

  it('serves the exact final stage-owned MP4 bytes and MIME from the student media route', async () => {
    const media = await asset();
    const generated = tool(media.src);
    await invoke(generated.wrapped);
    const scenes = [
      slide(media.src),
      { ...html(`<video controls src="${media.src}"></video>`), id: 'scene-video-2' },
    ];
    const video = await receipt(scenes, generated.traces);
    vi.doMock('@/lib/server/classroom-storage', () => ({
      CLASSROOMS_DIR: root,
      isValidClassroomId: (id: string) => /^[a-zA-Z0-9_-]+$/.test(id),
    }));
    try {
      const { GET } = await import('@/app/api/classroom-media/[classroomId]/[...path]/route');
      const { NextRequest } = await import('next/server');
      const response = await GET(new NextRequest(`http://runtime.test${media.src}`), {
        params: Promise.resolve({
          classroomId: identity.classroomId,
          path: ['media', `generated-${media.sha}.mp4`],
        }),
      });
      expect(response.status).toBe(200);
      expect(response.headers.get('Content-Type')).toBe('video/mp4');
      expect(Buffer.from(await response.arrayBuffer())).toEqual(media.bytes);
      expect(video.classroomId).toBe(identity.classroomId);
      expect(video.assets[0]).toMatchObject({
        src: media.src,
        sha256: media.sha,
        sceneIds: scenes.map((scene) => scene.id),
      });
      expect(JSON.parse(JSON.stringify(scenes))).toEqual(scenes);
    } finally {
      vi.doUnmock('@/lib/server/classroom-storage');
    }
  });

  it('keeps all four old policies video-off and accepts video-on only for the new exact policy', () => {
    const base = {
      requirement: 'locked brief',
      runtimeRequestId: identity.runtimeRequestId,
      formalRuntimeContract: MIRA_FORMAL_RUNTIME_CLASSROOM_CONTRACT,
      coursewareAuthority: MIRA_COURSEWARE_AUTHORITY,
      enableWebSearch: true,
      enableTTS: false,
      agentMode: 'generate' as const,
    };
    for (const policy of [
      MIRA_LEGACY_PROFESSIONAL_CREATION_POLICY,
      MIRA_IMAGE_PROFESSIONAL_CREATION_POLICY,
      MIRA_INTEGRATED_PROFESSIONAL_CREATION_POLICY,
      MIRA_PROFESSIONAL_CREATION_POLICY,
    ]) {
      expect(policy).not.toHaveProperty('video');
      const input = {
        ...base,
        professionalCreationPolicy: policy,
        enableImageGeneration: 'image' in policy,
        enableVideoGeneration: false,
      };
      expect(() => assertMiraFormalGenerationInput(input)).not.toThrow();
      expect(() =>
        assertMiraFormalGenerationInput({ ...input, enableVideoGeneration: true }),
      ).toThrow('INPUT_POLICY_INVALID');
    }
    const input = {
      ...base,
      professionalCreationPolicy: MIRA_VIDEO_PROFESSIONAL_CREATION_POLICY,
      enableImageGeneration: true,
      enableVideoGeneration: true,
    };
    expect(() => assertMiraFormalGenerationInput(input)).not.toThrow();
    expect(() =>
      assertMiraFormalGenerationInput({ ...input, enableVideoGeneration: false }),
    ).toThrow('INPUT_POLICY_INVALID');
    expect(
      isExactMiraProfessionalCreationPolicy({
        ...MIRA_VIDEO_PROFESSIONAL_CREATION_POLICY,
        video: { ...MIRA_VIDEO_PROFESSIONAL_CREATION_POLICY.video, maxCalls: 2 },
      }),
    ).toBe(false);
    expect(MIRA_FORMAL_GENERATION_POLICY.professionalCreation).toEqual(
      MIRA_QWEN3_PLAYFUL_PROFESSIONAL_CREATION_POLICY,
    );
    expect(getMiraFormalGenerationRuntimePolicy().professionalCreation).toEqual(
      MIRA_QWEN3_PLAYFUL_PROFESSIONAL_CREATION_POLICY,
    );
    expect(isExactMiraProfessionalCreationPolicy(MIRA_PLAYFUL_PROFESSIONAL_CREATION_POLICY)).toBe(true);
    expect(isExactMiraProfessionalCreationPolicy(MIRA_MULTISTATE_PROFESSIONAL_CREATION_POLICY)).toBe(true);
    expect(MIRA_VIDEO_PROFESSIONAL_CREATION_POLICY).not.toHaveProperty('interactionDesignPolicy');
    expect(digest(JSON.stringify(MIRA_PROFESSIONAL_CREATION_POLICY))).not.toBe(
      digest(JSON.stringify(MIRA_VIDEO_PROFESSIONAL_CREATION_POLICY)),
    );
  });

  it('uses persisted video origin rather than global availability to expose tools and adaptive context', () => {
    const tools = ['generate_video', 'generate_image', 'generate_scene'].map((name) => ({ name }));
    expect(filterMiraFormalMediaTools(tools, session)).toEqual(tools);
    expect(isMiraFormalAdaptiveSkillSession(session)).toBe(true);
    expect(
      filterMiraFormalMediaTools(tools, {
        ...session,
        origin: 'mira-formal-professional-adaptive-skills-v2',
      }).map((t) => t.name),
    ).toEqual(['generate_image', 'generate_scene']);
    expect(
      filterMiraFormalMediaTools(tools, { ...session, origin: 'mira-formal-professional' }).map(
        (t) => t.name,
      ),
    ).toEqual(['generate_scene']);
  });

  it('rejects disabled/wrong model/wrong origin/missing credentials without I/O', () => {
    expect(() => assertMiraFormalVideoProviderReady()).not.toThrow();
    for (const change of [
      { disabled: true },
      { model: 'other' },
      { key: '' },
      { base: 'https://other.test' },
    ]) {
      const before = { ...config };
      Object.assign(config, change);
      expect(() => assertMiraFormalVideoProviderReady()).toThrow('FORMAL_VIDEO_');
      Object.assign(config, before);
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it('pins one 5s/720p/16:9 attempt and durable trace before returning a local asset', async () => {
    const file = await asset();
    const job = tool(file.src);
    await invoke(job.wrapped);
    expect(job.execute).toHaveBeenCalledWith(
      'video-call-1',
      expect.objectContaining({ durationSec: 5, resolution: '720p', aspectRatio: '16:9' }),
      expect.any(AbortSignal),
      undefined,
    );
    expect(job.traces).toEqual([
      expect.objectContaining({
        src: file.src,
        sessionId: identity.sessionId,
        providerId: 'happyhorse',
        modelId: 'happyhorse-1.0-t2v',
      }),
    ]);
    const result = await receipt([slide(file.src)], job.traces);
    expect(result).toMatchObject({
      videoCount: 1,
      assets: [
        {
          width: 1280,
          height: 720,
          durationMs: 5000,
          sha256: file.sha,
          sceneIds: ['scene-video-1'],
        },
      ],
    });
    expect(result.receiptSha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('blocks concurrent attempts and fresh-wrapper reentry without another provider call', async () => {
    const file = await asset();
    const first = tool(file.src);
    const second = tool(file.src);
    const outcomes = await Promise.allSettled([
      invoke(first.wrapped),
      invoke(second.wrapped, {}, 'video-call-2'),
    ]);
    expect(outcomes.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(first.execute.mock.calls.length + second.execute.mock.calls.length).toBe(1);
    await expect(invoke(tool(file.src).wrapped, {}, 'video-call-3')).rejects.toThrow(
      'ATTEMPT_LIMIT',
    );
  });

  it('does not restore paid allowance after provider failure or hide the failure as a zero-video course', async () => {
    const file = await asset();
    const execute = vi.fn(async () => {
      throw new Error('uncertain provider result');
    });
    const job = tool(file.src, execute);
    await expect(invoke(job.wrapped)).rejects.toThrow('uncertain provider result');
    await expect(invoke(tool(file.src).wrapped)).rejects.toThrow('ATTEMPT_LIMIT');
    await expect(receipt([slide()], [])).rejects.toThrow('ATTEMPT_UNRESOLVED');
  });

  it('rejects policy overrides and foreign stage before reserving or calling the provider', async () => {
    const file = await asset();
    const job = tool(file.src);
    for (const extra of [
      { durationSec: 10 },
      { resolution: '1080p' },
      { aspectRatio: '1:1' },
      { stageId: 'foreign' },
    ])
      await expect(invoke(job.wrapped, extra)).rejects.toThrow('FORMAL_VIDEO_');
    expect(job.execute).not.toHaveBeenCalled();
    await expect(fs.stat(attemptsDir)).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('allows zero videos when unused and reads only video HTML source slots', async () => {
    expect((await receipt([slide()], [])).videoCount).toBe(0);
    expect(
      formalSceneVideoReferences(
        html(
          '<video src="first"><source src="second"></video><audio><source src="audio"></audio><picture><source src="image"></picture>',
        ),
      ),
    ).toEqual(['first', 'second']);
  });

  it('requires every generated asset to be referenced and every referenced asset to have the same-stage trace', async () => {
    const file = await asset();
    const job = tool(file.src);
    await invoke(job.wrapped);
    await expect(receipt([slide()], job.traces)).rejects.toThrow('GENERATED_ASSET_UNREFERENCED');
    await expect(receipt([slide(file.src)], [])).rejects.toThrow('TRACE_MISSING');
    await expect(
      receipt([slide(file.src)], [{ ...job.traces[0], classroomId: 'foreign' }]),
    ).rejects.toThrow('TRACE_INVALID');
    await expect(
      receipt(
        [slide(file.src), { ...slide(file.src), id: 'scene-2', stageId: 'foreign' }],
        job.traces,
      ),
    ).rejects.toThrow('SCENE_STAGE_MISMATCH');
  });

  it('rejects unowned/unattested paths, file mutations and oversized/incorrect video dimensions or duration', async () => {
    await expect(receipt([slide('https://other.test/video.mp4')], [])).rejects.toThrow(
      'SOURCE_UNATTESTED',
    );
    const file = await asset();
    const job = tool(file.src);
    await invoke(job.wrapped);
    for (const metadata of [
      { width: 1920, height: 1080, durationMs: 5000 },
      { width: 1280, height: 720, durationMs: 10000 },
    ])
      await expect(
        receipt(
          [slide(file.src)],
          job.traces,
          vi.fn(async () => metadata),
        ),
      ).rejects.toThrow('OUTPUT_POLICY_INVALID');
    await fs.appendFile(file.file, 'changed');
    await expect(receipt([slide(file.src)], job.traces)).rejects.toThrow('HASH_MISMATCH');
  });

  it('accepts 5042ms of real video with a 5163ms AAC tail without changing the receipt shape', async () => {
    const file = await asset('mira-formal-video-aac-tail.json');
    const generated = tool(file.src);
    await invoke(generated.wrapped);
    const measured = await probeMiraFormalVideo(file.file);
    expect(measured).toEqual({
      width: 1280,
      height: 720,
      durationMs: 5042,
      durationEvidence: {
        source: 'video_stream',
        videoStreamDurationMs: 5042,
        containerDurationMs: 5163,
      },
    });
    const result = await buildMiraFormalVideoReceipt(
      { ...identity, scenes: [slide(file.src)], traces: generated.traces },
      { classroomsDir: root, attemptsDir },
    );
    expect(result.assets[0]).toEqual({
      src: file.src,
      sha256: file.sha,
      mimeType: 'video/mp4',
      byteSize: file.bytes.length,
      width: 1280,
      height: 720,
      durationMs: 5042,
      sceneIds: ['scene-video-1'],
    });
    expect(result.assets[0]).not.toHaveProperty('durationEvidence');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('rejects genuinely overlong video even if the provider claims five seconds', async () => {
    const file = await asset('mira-formal-video-too-long.json');
    const generated = tool(file.src);
    await invoke(generated.wrapped);
    expect((await probeMiraFormalVideo(file.file)).durationMs).toBe(5250);
    await expect(
      buildMiraFormalVideoReceipt(
        { ...identity, scenes: [slide(file.src)], traces: generated.traces },
        { classroomsDir: root, attemptsDir },
      ),
    ).rejects.toThrow('OUTPUT_POLICY_INVALID');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('probes real offline MP4 bytes rather than trusting provider duration metadata', async () => {
    const file = await asset();
    expect(await probeMiraFormalVideo(file.file)).toEqual({
      width: 1280,
      height: 720,
      durationMs: 5000,
      durationEvidence: {
        source: 'video_stream',
        videoStreamDurationMs: 5000,
        containerDurationMs: 5000,
      },
    });
    await fs.writeFile(file.file, 'not an MP4');
    await expect(probeMiraFormalVideo(file.file)).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();
  });
});
