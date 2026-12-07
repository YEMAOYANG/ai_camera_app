// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDefaultSlide, createDefaultTextElement } from '@/lib/edit/slide-edit-elements';
import type { PPTTextElement } from '@openmaic/dsl';
import type { Scene, SlideContent, Stage } from '@/lib/types/stage';

const saveStageDataIncremental = vi.hoisted(() =>
  vi.fn().mockResolvedValue({ failedChanges: [] as unknown[] }),
);
vi.mock('@/lib/utils/stage-storage', () => ({
  saveStageData: vi.fn().mockResolvedValue(undefined),
  saveStageDataIncremental,
  loadStageData: vi.fn().mockResolvedValue(null),
}));

import { useStageStore } from '@/lib/store/stage';
import { useCanvasStore } from '@/lib/store/canvas';
import { recordAgentChange, stepCourseTimeline } from '@/lib/edit/course-edit';
import { useCourseTimeline } from '@/lib/edit/course-timeline';
import { keepLocalWhereUnchanged } from '@/lib/edit/scene-echo';
import { useSlideEditSession } from '@/components/edit/surfaces/slide/slide-edit-session';
import {
  useResolvedSlideContent,
  useSlideCanvasController,
} from '@/components/edit/surfaces/slide/use-slide-surface';

let root: ReturnType<typeof createRoot> | undefined;
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  useCanvasStore.setState({ editingElementId: '' });
  useSlideEditSession.getState().end();
  useCourseTimeline.getState().clearCourse('stage-1');
  useStageStore.getState().clearStore();
  vi.unstubAllGlobals();
});

function CanvasProbe() {
  useSlideCanvasController();
  const content = useResolvedSlideContent();
  return createElement(
    'div',
    null,
    createElement(
      'div',
      { 'data-main-canvas': true },
      (content.canvas.elements[0] as PPTTextElement | undefined)?.content,
    ),
    createElement('input', { 'data-draft-editor': true }),
  );
}

describe('mounted slide canvas external subscription', () => {
  it('updates the same page from remote changes without a save echo and integrates with course undo', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    saveStageDataIncremental.mockClear();
    useCourseTimeline.getState().clearCourse('stage-1');

    const slide = createDefaultSlide('slide-1');
    slide.elements = [{ ...createDefaultTextElement('text-1'), content: 'Original title' }];
    const scene = {
      id: 'scene-1',
      stageId: 'stage-1',
      title: 'Lesson',
      order: 0,
      type: 'slide',
      content: { type: 'slide', canvas: slide },
      actions: [],
    } satisfies Scene;
    useStageStore.setState({
      stage: { id: 'stage-1', name: 'Course', createdAt: 1, updatedAt: 1 } as Stage,
      scenes: [scene],
      currentSceneId: scene.id,
    });

    const container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    await act(async () => root!.render(createElement(CanvasProbe)));
    expect(container.textContent).toBe('Original title');

    const updateSceneSpy = vi.spyOn(useStageStore.getState(), 'updateScene');
    const replaceRemote = async (title: string) => {
      const content = structuredClone(useStageStore.getState().scenes[0].content) as SlideContent;
      (content.canvas.elements[0] as PPTTextElement).content = title;
      await act(async () => {
        const before = useStageStore.getState();
        useStageStore.setState({
          scenes: keepLocalWhereUnchanged(before.scenes, [{ ...scene, content }]),
        });
        recordAgentChange(before);
      });
    };

    await replaceRemote('AI title');
    expect(container.textContent).toBe('AI title');
    expect(updateSceneSpy).not.toHaveBeenCalled();

    await act(async () => {
      useCanvasStore.getState().setEditingElementId('text-1');
      container.querySelector('input')!.focus();
    });
    await replaceRemote('Later AI title');
    expect(container.textContent).toBe('Later AI title');
    expect(updateSceneSpy).not.toHaveBeenCalled();

    await act(async () =>
      useSlideEditSession.getState().applyTransaction({
        origin: 'canvas',
        history: 'record',
        operations: [{ type: 'text.updateContent', elementId: 'text-1', content: 'Human draft' }],
      }),
    );
    await act(async () => container.querySelector('input')!.blur());
    expect(useCanvasStore.getState().editingElementId).toBe('text-1');
    expect(container.textContent).toBe('Human draft');
    expect(updateSceneSpy).toHaveBeenCalledTimes(1);

    await act(async () => {
      stepCourseTimeline('undo');
    });
    expect(container.textContent).toBe('Later AI title');

    await replaceRemote('AI after blur, selection retained');
    expect(container.textContent).toBe('AI after blur, selection retained');
    expect(updateSceneSpy).toHaveBeenCalledTimes(1);
    updateSceneSpy.mockRestore();
  });

  it('ignores stale-scene transactions and preserves timeline across identical remote echoes', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    saveStageDataIncremental.mockClear();
    useCourseTimeline.getState().clearCourse('stage-1');

    const slide = createDefaultSlide('slide-1');
    slide.elements = [{ ...createDefaultTextElement('text-1'), content: 'Original title' }];
    const scene = {
      id: 'scene-1',
      stageId: 'stage-1',
      title: 'Lesson',
      order: 0,
      type: 'slide',
      content: { type: 'slide', canvas: slide },
      actions: [],
    } satisfies Scene;
    useStageStore.setState({
      stage: { id: 'stage-1', name: 'Course', createdAt: 1, updatedAt: 1 } as Stage,
      scenes: [scene],
      currentSceneId: scene.id,
    });

    const container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    await act(async () => root!.render(createElement(CanvasProbe)));

    await act(async () =>
      useSlideEditSession.getState().applyTransactionForScene('other-scene', {
        origin: 'canvas',
        history: 'record',
        operations: [{ type: 'text.updateContent', elementId: 'text-1', content: 'Stale write' }],
      }),
    );
    expect(container.textContent).toBe('Original title');

    await act(async () =>
      useSlideEditSession.getState().applyTransaction({
        origin: 'canvas',
        history: 'record',
        operations: [{ type: 'text.updateContent', elementId: 'text-1', content: 'Human draft' }],
      }),
    );
    expect(container.textContent).toBe('Human draft');

    // Echoing the exact saved snapshot back from storage must not push a new step.
    const pastLength = useCourseTimeline.getState().lines['stage-1']?.past.length ?? 0;
    const echo = structuredClone(useStageStore.getState().scenes[0].content) as SlideContent;
    await act(async () => {
      const before = useStageStore.getState();
      useStageStore.setState({
        scenes: keepLocalWhereUnchanged(before.scenes, [{ ...scene, content: echo }]),
      });
      recordAgentChange(before);
    });
    expect(useCourseTimeline.getState().lines['stage-1']?.past.length ?? 0).toBe(pastLength);

    await act(async () => {
      stepCourseTimeline('undo');
    });
    expect(container.textContent).toBe('Original title');
  });
});
