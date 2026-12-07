// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InteractiveIframeHost } from '@/components/scene-renderers/InteractiveIframeHost';
import { useInteractiveIframePool } from '@/lib/store/interactive-iframe-pool';
import { useStageStore } from '@/lib/store/stage';
import { useWidgetIframeStore } from '@/lib/store/widget-iframe';
import { releasePageNarrationPause, requestSelectedSceneIntro, pausePageNarration, getPageNarration } from '@/lib/mira/page-narration';
import { setLectureSpeaking } from '@/lib/mira/lecture-audio';
import type { Scene } from '@/lib/types/stage';
import type { connectActivityCheckpointFrame } from '@/lib/mira/activity-checkpoint-bridge';
import type { connectStudentInteractionFrame } from '@/lib/mira/student-interaction-bridge';
import type { connectCourseOperationFrame } from '@/lib/mira/course-operation-bridge';

type BridgeOptions = Parameters<typeof connectActivityCheckpointFrame>[0];
type InteractionOptions = Parameters<typeof connectStudentInteractionFrame>[0];
type CourseOptions = Parameters<typeof connectCourseOperationFrame>[0];
const mocks = vi.hoisted(() => ({ connect: vi.fn(), disconnect: vi.fn(),
  assessConnect: vi.fn(), assessDisconnect: vi.fn(), objectives: [] as InteractionOptions['objectives'],
  runtime: { interactionCompleted: vi.fn(), completeWhenReady: vi.fn() },
  courseConnect: vi.fn(), courseDisconnect: vi.fn(),
}));
vi.mock('@/lib/contexts/mira-student-runtime-context', () => ({
  useMiraStudentRuntimeEvents: () => mocks.runtime, useMiraStudentRuntime: () => true,
}));
vi.mock('@/lib/mira/activity-checkpoint-bridge', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/mira/activity-checkpoint-bridge')>();
  return {
    ...actual,
    connectActivityCheckpointFrame: (options: BridgeOptions) => { mocks.connect(options); return mocks.disconnect; },
  };
});
vi.mock('@/lib/mira/student-interaction-bridge', () => ({
  studentInteractionObjectives: () => mocks.objectives,
  connectStudentInteractionFrame: (options: InteractionOptions) => { mocks.assessConnect(options); return mocks.assessDisconnect; },
}));
vi.mock('@/lib/mira/course-operation-bridge', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/mira/course-operation-bridge')>();
  return {
    ...actual,
    connectCourseOperationFrame: (options: CourseOptions) => { mocks.courseConnect(options); return mocks.courseDisconnect; },
  };
});
vi.mock('@/lib/hooks/use-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));

let root: Root | undefined;
let messages: ReturnType<typeof vi.fn>;
const rect = { left: 10, top: 20, width: 800, height: 450 };
const metadata = {schemaVersion:'mira.textbook.activity-state.v1',releaseSha256:'a'.repeat(64),contentSha256:'b'.repeat(64)};
function frame() { return document.querySelector('iframe') as HTMLIFrameElement; }
function visibility() {
  return messages.mock.calls.filter(([message]) => message.type === 'MIRA_NARRATION_VISIBILITY')
    .map(([message]) => message.visible as boolean);
}
function callbacks() { return mocks.connect.mock.calls.at(-1)![0] as BridgeOptions; }
async function mount(checkpoint: boolean, hasAdapter = checkpoint, guardedMath = false) {
  const html = '<html><head>' + (hasAdapter ? '<meta name="mira-activity-checkpoint" content="v1">' : '')
    + '</head><body>original activity</body></html>';
  const room = guardedMath ? 'tbpub_c52a83637037d27822e26450' : 'room';
  const binding = guardedMath ? {...metadata,releaseSha256:'41b056348d6eabfecb3f21b713ad2325ab31365b3360ff9b165e31ab426f91ba'} : metadata;
  const scene = {id:'one',stageId:room,order:1,type:'interactive',content:{type:'interactive',html},
    ...(checkpoint ? {miraActivityPersistence:binding} : {}),
    ...(guardedMath ? {miraCourseInteraction:{schemaVersion:'mira.textbook.interaction-operation.v1',contractSha256:'c'.repeat(64),contentSha256:binding.contentSha256}} : {})} as Scene;
  useStageStore.setState({stage:{id:room} as never,scenes:[scene],currentSceneId:'one'});
  const pool = useInteractiveIframePool.getState();
  pool.configureClassroom(room, []); pool.mount('one',{srcDoc:html});
  pool.claim('one','visible-owner'); pool.setRect('one',rect); pool.setActive('one');
  const container = document.createElement('div'); document.body.append(container);
  root = createRoot(container);
  await act(async () => root!.render(createElement(InteractiveIframeHost)));
}

describe('activity checkpoint restoration and narration fence', () => {
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    useInteractiveIframePool.getState().reset();
    useStageStore.setState({stage:null,scenes:[],currentSceneId:null});
    releasePageNarrationPause(); requestSelectedSceneIntro(null); setLectureSpeaking(false);
    messages = vi.fn(); mocks.connect.mockClear(); mocks.disconnect.mockClear();
    mocks.assessConnect.mockClear(); mocks.assessDisconnect.mockClear(); mocks.objectives = [];
    mocks.courseConnect.mockClear(); mocks.courseDisconnect.mockClear();
    mocks.runtime.interactionCompleted.mockClear(); mocks.runtime.completeWhenReady.mockClear();
    const view = {postMessage:messages} as unknown as Window;
    vi.spyOn(HTMLIFrameElement.prototype,'contentWindow','get').mockReturnValue(view);
  });
  afterEach(async () => {
    await act(async () => root?.unmount()); root = undefined;
    useStageStore.setState({stage:null,scenes:[],currentSceneId:null});
    useInteractiveIframePool.getState().reset(); document.body.replaceChildren();
    vi.restoreAllMocks(); vi.unstubAllGlobals();
    releasePageNarrationPause(); requestSelectedSceneIntro(null); setLectureSpeaking(false);
  });

  it('keeps metadata-free legacy classrooms playable without a checkpoint connection', async () => {
    await mount(false);
    expect(mocks.connect).not.toHaveBeenCalled();
    expect(visibility().at(-1)).toBe(true);
    await act(async () => frame().dispatchEvent(new Event('load')));
    expect(visibility().at(-1)).toBe(true);
    expect(frame().srcdoc).toContain('original activity');
    expect(frame().getAttribute('sandbox')).toBe('allow-scripts allow-forms allow-popups');
  });

  it('forwards only the selected scene intent after restore and cancels it on pause', async () => {
    await mount(true);
    const control = vi.fn();
    callbacks().bindSelectedIntro?.(control);
    await act(async () => requestSelectedSceneIntro('another'));
    await act(async () => callbacks().onReady?.());
    expect(control).not.toHaveBeenCalledWith(true);
    await act(async () => requestSelectedSceneIntro('one'));
    expect(control).toHaveBeenCalledWith(true);
    expect(getPageNarration().selectedIntroSceneId).toBe(null);
    await act(async () => pausePageNarration());
    expect(control).toHaveBeenLastCalledWith(false);
  });

  it('fences the two pinned math releases until operations are authorized, queueing teacher state', async () => {
    await mount(true, true, true);
    const send=useWidgetIframeStore.getState().getSendMessage('one')!;
    const payload={state:{phase:'playing'}};
    await act(async () => send('SET_WIDGET_STATE',payload));
    payload.state.phase='changed-later';
    expect(messages.mock.calls.some(([m]) => m.type==='SET_WIDGET_STATE')).toBe(false);
    await act(async () => callbacks().onReady?.());
    const operation=mocks.courseConnect.mock.calls.at(-1)![0] as CourseOptions;
    expect(operation.guardMathInteraction).toBe(true);
    expect(visibility().at(-1)).toBe(false);
    expect(frame().getAttribute('tabindex')).toBe('-1');
    await act(async () => operation.onReady?.());
    expect(visibility().at(-1)).toBe(true);
    expect(frame().getAttribute('tabindex')).toBe(null);
    expect(messages.mock.calls.filter(([m]) => m.type==='SET_WIDGET_STATE')).toHaveLength(1);
    expect(messages.mock.calls.find(([m]) => m.type==='SET_WIDGET_STATE')?.[0].state.phase).toBe('playing');
    await act(async () => operation.onRestoring?.());
    expect(visibility().at(-1)).toBe(false);
    expect(frame().getAttribute('tabindex')).toBe('-1');
  });

  it('refuses math authorization when the bounded teacher-state queue overflows', async () => {
    await mount(true,true,true);
    const send=useWidgetIframeStore.getState().getSendMessage('one')!;
    await act(async () => { for(let i=0;i<33;i++)send('SET_WIDGET_STATE',{state:{step:i}}); });
    await act(async () => callbacks().onReady?.());
    const operation=mocks.courseConnect.mock.calls.at(-1)![0] as CourseOptions;
    expect(operation.canAuthorize?.()).toBe(false);
    expect(visibility().at(-1)).toBe(false);
  });

  it('drops teacher messages that arrive after the student leaves the pinned page', async () => {
    await mount(true,true,true);
    const send=useWidgetIframeStore.getState().getSendMessage('one')!;
    await act(async () => callbacks().onReady?.());
    const operation=mocks.courseConnect.mock.calls.at(-1)![0] as CourseOptions;
    await act(async () => operation.onReady?.());
    await act(async () => {
      useStageStore.setState({currentSceneId:'another'});
      useInteractiveIframePool.getState().setActive('another');
    });
    await act(async () => send('SET_WIDGET_STATE',{state:{phase:'playing'}}));
    expect(messages.mock.calls.some(([m]) => m.type==='SET_WIDGET_STATE')).toBe(false);
  });

  it('does not gate an older activity that has backend metadata but no supported adapter marker', async () => {
    await mount(true, false);
    expect(mocks.connect).not.toHaveBeenCalled();
    expect(visibility().at(-1)).toBe(true);
    await act(async () => frame().dispatchEvent(new Event('load')));
    expect(visibility().at(-1)).toBe(true);
  });

  it('waits for restore acknowledgment before enabling narration and retains hydration across visibility changes', async () => {
    await mount(true);
    const original = frame();
    expect(mocks.connect).toHaveBeenCalledTimes(1);
    expect(visibility().length).toBeGreaterThan(0);
    expect(visibility().every(value => value === false)).toBe(true);
    expect(callbacks().identity).toEqual({classroomId:'room',sceneId:'one',sceneIndex:0,
      releaseSha256:metadata.releaseSha256,contentSha256:metadata.contentSha256});
    await act(async () => original.dispatchEvent(new Event('load')));
    expect(visibility().at(-1)).toBe(false);
    await act(async () => callbacks().onRestoring?.());
    expect(visibility().at(-1)).toBe(false);
    await act(async () => callbacks().onReady?.());
    expect(visibility().at(-1)).toBe(true);
    await act(async () => {
      useStageStore.setState({currentSceneId:'another'});
      useInteractiveIframePool.getState().setActive('another');
    });
    expect(visibility().at(-1)).toBe(false);
    expect(mocks.connect).toHaveBeenCalledTimes(1);
    await act(async () => {
      useStageStore.setState({currentSceneId:'one'});
      useInteractiveIframePool.getState().setActive('one');
    });
    expect(visibility().at(-1)).toBe(true);
    expect(frame()).toBe(original);
    expect(mocks.connect).toHaveBeenCalledTimes(1);
    expect(mocks.disconnect).not.toHaveBeenCalled();
    // A real document reload is different from hiding a retained iframe.
    await act(async () => original.dispatchEvent(new Event('load')));
    expect(visibility().at(-1)).toBe(false);
    await act(async () => callbacks().onReady?.());
    expect(visibility().at(-1)).toBe(true);
  });

  it('opens no assessment observation port during hydration and disconnects it before restoring again', async () => {
    mocks.objectives = [{ objectiveIndex: 0,
      demonstration: { sceneId: 'demo', quote: '先看示范' },
      operation: { sceneId: 'one', controlSelector: '#move', action: 'click' },
      feedback: { sceneId: 'one', selector: '#feedback', textIncludes: '移动了', reasonQuote: '实际操作' },
      independentJudgment: { sceneId: 'quiz', questionId: 'q1' },
    }];
    await mount(true);
    expect(mocks.assessConnect).not.toHaveBeenCalled();
    await act(async () => callbacks().onReady?.());
    expect(mocks.assessConnect).toHaveBeenCalledTimes(1);
    const oldObserver = mocks.assessConnect.mock.calls[0][0] as InteractionOptions;
    expect(oldObserver.active()).toBe(true);
    await act(async () => callbacks().onRestoring?.());
    expect(oldObserver.active()).toBe(false);
    expect(mocks.assessDisconnect).toHaveBeenCalledTimes(1);
    expect(mocks.assessConnect).toHaveBeenCalledTimes(1);
    await act(async () => callbacks().onReady?.());
    expect(mocks.assessConnect).toHaveBeenCalledTimes(2);
    expect(mocks.runtime.interactionCompleted).not.toHaveBeenCalled();
    expect(mocks.runtime.completeWhenReady).not.toHaveBeenCalled();
  });
});
