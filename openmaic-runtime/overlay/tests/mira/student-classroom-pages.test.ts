import { afterEach, describe, expect, it, vi } from 'vitest';
import { createStudentClassroomPages } from '@/lib/mira/student-classroom-pages';
import type { Scene } from '@/lib/types/stage';

vi.mock('@/lib/classroom/pbl-fallback-hydration', () => ({
  hydrateClassroomFallbackScenes: async (_id: string, scenes: Scene[]) => scenes,
}));

const classroomId = 'tbpub_' + 'a'.repeat(24);
const summary = (id: string, order: number): Scene => ({
  id, stageId: classroomId, order, title: id, type: 'interactive',
  content: { type: 'interactive', html: '' }, miraPageSummary: true,
});
const first = summary('first', 1);
const second = summary('second', 2);
const fullPage = (scene: Scene) => ({ ...scene, miraPageSummary: undefined,
  content: { type: 'interactive', html: '<button>开始</button>' } });

afterEach(() => vi.unstubAllGlobals());

describe('fixed textbook page requests', () => {
  it('starts with the resumed page and reuses an in-flight prefetch when the student turns the page', async () => {
    const fetcher = vi.fn(async (url: string) => {
      const scene = url.endsWith('scene=first') ? first : second;
      return Response.json({ success: true, scene: fullPage(scene) });
    });
    vi.stubGlobal('fetch', fetcher);
    const pages = createStudentClassroomPages(classroomId, [first, second]);
    expect(fetcher).not.toHaveBeenCalled();
    await expect(pages.read(second.id)).resolves.toMatchObject({ id: second.id });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0][0]).toContain('scene=second');
    const prefetch = pages.read(first.id, 'low');
    expect(pages.read(first.id)).toBe(prefetch);
    await expect(prefetch).resolves.toMatchObject({ id: first.id });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('retries a failed prefetch, rejects a mismatched page and stops work when leaving the classroom', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(Response.json({ success: true, scene: fullPage(second) }))
      .mockResolvedValueOnce(Response.json({ success: true, scene: fullPage(first) }));
    vi.stubGlobal('fetch', fetcher);
    const pages = createStudentClassroomPages(classroomId, [first, second]);
    await expect(pages.read(first.id, 'low')).rejects.toThrow('暂时打不开');
    await expect(pages.read(first.id)).rejects.toThrow('不一致');
    await expect(pages.read(first.id)).resolves.toMatchObject({ id: first.id });
    const signal = fetcher.mock.calls[2][1].signal as AbortSignal;
    pages.dispose();
    expect(signal.aborted).toBe(true);
    await expect(pages.read(second.id)).rejects.toThrow('不可用');
    expect(fetcher).toHaveBeenCalledTimes(3);
  });
});
