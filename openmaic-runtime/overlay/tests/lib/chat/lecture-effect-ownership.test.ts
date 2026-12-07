// @vitest-environment jsdom
import { act, createElement, useLayoutEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useChatSessions } from '@/components/chat/use-chat-sessions';
import { ActionEngine } from '@/lib/action/engine';
import { PlaybackEngine } from '@/lib/playback/engine';
import { useCanvasStore } from '@/lib/store/canvas';
import { useStageStore } from '@/lib/store/stage';
import type { AudioPlayer } from '@/lib/utils/audio-player';
import type { Action } from '@/lib/types/action';
import type { Scene } from '@/lib/types/stage';
import type { SessionType } from '@/lib/types/chat';

const translation = vi.hoisted(() => ({ t: (key: string) => key }));
vi.mock('@/lib/hooks/use-i18n', () => ({ useI18n: () => translation }));
vi.mock('@/lib/model-settings/capabilities', () => ({
  loadModelCapabilities: async () => ({}),
  classroomChatUsable: () => true,
}));
// Only the /api/chat/pi SSE boundary is simulated. The actual hook, session
// callbacks, StreamBuffer queue and ActionEngine remain in this regression.

let root: Root;
let chat: ReturnType<typeof useChatSessions>;
let store: ReturnType<typeof useStageStore.getState>;
const engines: PlaybackEngine[] = [];
const actions: ActionEngine[] = [];
const scene = { id: 'scene', stageId: 'room', type: 'slide', title: 'Fixture', order: 1,
  content: { type: 'slide', canvas: { id: 'canvas', elements: [] } }, actions: [] } as unknown as Scene;
const effect = (kind: 'spotlight' | 'laser', target: string): Action => ({ id: kind+'-'+target, type: kind, elementId: target });
const speech = (id: string): Action => ({ id, type: 'speech', text: id, audioId: id });

beforeEach(async () => {
  vi.useFakeTimers();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', vi.fn(() => { throw new Error('No network in lecture ownership regression'); }));
  store = useStageStore.getState();
  useStageStore.setState({ stage: { id: 'room' } as NonNullable<typeof store.stage>,
    scenes: [scene], currentSceneId: scene.id, chats: [], setChats: vi.fn() });
  useCanvasStore.getState().clearAllEffects();
  const host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host);
  function Harness() {
    const current = useChatSessions();
    useLayoutEffect(() => { chat = current; });
    return null;
  }
  await act(async () => { root.render(createElement(Harness)); });
});

afterEach(async () => {
  await act(async () => { engines.splice(0).forEach(engine => engine.stop()); root.unmount(); });
  actions.splice(0).forEach(engine => engine.dispose());
  useStageStore.setState(store, true);
  useCanvasStore.getState().clearAllEffects();
  document.body.innerHTML = '';
  vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.useRealTimers();
});

async function advance(ms: number) { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); }
async function lecture() { let id = ''; await act(async () => { id = chat.startLecture(scene.id); }); return id; }
function badges(id: string) {
  return chat.sessions.find(session => session.id === id)?.messages.flatMap(message => message.parts)
    .filter(part => part.type.startsWith('action-')) ?? [];
}

describe('lecture chat mirrors own no stage effects', () => {
  for (const kind of ['spotlight', 'laser'] as const) {
    it('keeps the '+kind+' badge without an independent timer clearing the next playback focus', async () => {
      const sessionId = await lecture();
      const execute = vi.spyOn(ActionEngine.prototype, 'execute');
      const owner = new ActionEngine(useStageStore); actions.push(owner);
      let ended: (() => void) | undefined;
      const audio = { play: vi.fn(async () => true), onEnded: (callback: () => void) => { ended = callback; },
        stop: vi.fn(), isPlaying: () => false, hasActiveAudio: () => false } as unknown as AudioPlayer;
      let index = 0;
      const engine = new PlaybackEngine([{ ...scene, actions: [effect(kind,'old'),speech('first'),
        effect('spotlight','current'),speech('last')] }],owner,audio,{
        onEffectFire: fired => chat.addLectureMessage(sessionId,effect(fired.kind,fired.targetId),index++),
        onSpeechStart: text => chat.addLectureMessage(sessionId,speech(text),index++),
      });
      engines.push(engine);
      await act(async () => { engine.start(); });
      await advance(4700);
      await act(async () => { ended?.(); });
      await advance(700);
      // The previous lecture badge used to create another ActionEngine whose
      // independent five-second clear fired here, after the current cue began.
      expect(useCanvasStore.getState().spotlightElementId).toBe('current');
      expect(execute).toHaveBeenCalledTimes(2);
      expect(execute.mock.contexts.every(context => context === owner)).toBe(true);
      expect(badges(sessionId).map(part => part.type)).toEqual(['action-'+kind,'action-spotlight']);
    });
  }

  for (const type of ['qa', 'discussion'] satisfies SessionType[]) {
    it('executes a first live '+type+' action from the same agent after a lecture and keeps both badges', async () => {
      const lectureId = await lecture();
      await act(async () => { chat.addLectureMessage(lectureId,effect('spotlight','lecture'),0); });
      await advance(90);
      const execute = vi.spyOn(ActionEngine.prototype, 'execute');
      const ssePayload = [
        { type: 'agent_start', data: { messageId: 'live-message', agentId: 'default-1', agentName: 'Teacher' } },
        { type: 'action', data: { messageId: 'live-message', agentId: 'default-1',
          actionId: 'live-focus', actionName: 'spotlight', params: { elementId: 'live' } } },
        { type: 'done', data: { totalActions: 1, totalAgents: 1, cueUserReceived: true } },
      ].map((event) => `data: ${JSON.stringify(event)}\n\n`).join('');
      vi.mocked(fetch).mockImplementationOnce(async (input) => {
        if (String(input) !== '/api/chat/pi') throw new Error('Unexpected fetch: ' + String(input));
        const encoder = new TextEncoder();
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(encoder.encode(ssePayload));
            controller.close();
          },
        });
        return new Response(stream, {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' },
        });
      });
      let liveId = '';
      await act(async () => { liveId = await chat.createSession(type,'Live'); });
      let request!: Promise<void>;
      await act(async () => { request = chat.sendMessage('Show the object'); });
      await advance(1800);
      await act(async () => { await request; });
      expect(execute).toHaveBeenCalledTimes(1);
      expect(useCanvasStore.getState().spotlightElementId).toBe('live');
      expect(badges(lectureId).map(part => part.type)).toEqual(['action-spotlight']);
      expect(badges(liveId).map(part => part.type)).toEqual(['action-spotlight']);
      expect(chat.sessions.find(session=>session.id===lectureId)?.messages[0].metadata?.agentId).toBe('default-1');
      expect(chat.sessions.find(session=>session.id===liveId)?.messages.find(message=>message.id==='live-message')?.metadata?.agentId).toBe('default-1');
      // Cancelling/completing the live session retains its action badge.
      await act(async () => { await chat.endSession(liveId); });
      expect(badges(liveId)).toHaveLength(1);
    });
  }

  it('preserves a paused lecture badge on resume without replaying it into a later focus', async () => {
    const sessionId = await lecture();
    await act(async () => {
      chat.addLectureMessage(sessionId,effect('laser','historical'),0);
      chat.pauseBuffer(sessionId);
    });
    const owner = new ActionEngine(useStageStore); actions.push(owner);
    await owner.execute(effect('spotlight','current'));
    const execute = vi.spyOn(ActionEngine.prototype,'execute');
    await advance(300);
    expect(badges(sessionId)).toHaveLength(0);
    await act(async () => { chat.resumeBuffer(sessionId); });
    await advance(120);
    expect(badges(sessionId).map(part=>part.type)).toEqual(['action-laser']);
    expect(useCanvasStore.getState().spotlightElementId).toBe('current');
    expect(execute).not.toHaveBeenCalled();
    await act(async () => { await chat.endSession(sessionId); });
    expect(badges(sessionId)).toHaveLength(1);
  });
});
