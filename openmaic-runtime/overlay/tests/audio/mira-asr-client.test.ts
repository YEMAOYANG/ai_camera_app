import { describe, expect, it } from 'vitest';
import {
  captureMiraAsrTurn,
  forwardPersistedMiraTranscription,
  isMiraRuntimeSearch,
  resolveClientAsrProvider,
  shouldUseBrowserNativeAsr,
} from '@/lib/hooks/use-audio-recorder';

describe('Mira runtime ASR client selection', () => {
  it('recognizes only the explicit Mira classroom launch marker', () => {
    expect(isMiraRuntimeSearch('?mira=1')).toBe(true);
    expect(isMiraRuntimeSearch('?foo=bar&mira=1')).toBe(true);
    expect(isMiraRuntimeSearch('')).toBe(false);
    expect(isMiraRuntimeSearch('?mira=0')).toBe(false);
  });

  it('forces server Qwen and disables the browser-native path in Mira classrooms', () => {
    expect(resolveClientAsrProvider('?mira=1', 'browser-native')).toBe('qwen-asr');
    expect(shouldUseBrowserNativeAsr('?mira=1', 'browser-native')).toBe(false);
    expect(resolveClientAsrProvider('', 'browser-native')).toBe('browser-native');
    expect(shouldUseBrowserNativeAsr('', 'browser-native')).toBe(true);
  });

  it('captures the current scene when recording starts instead of when transcription finishes', () => {
    expect(
      captureMiraAsrTurn({
        scenes: [
          { id: 'scene-later', order: 3 },
          { id: 'scene-at-start', order: 2 },
        ],
        currentSceneId: 'scene-at-start',
        turnId: 'asr-turn-1',
      }),
    ).toEqual({ sceneIndex: 0, sceneId: 'scene-at-start', turnId: 'asr-turn-1' });
  });

  it('persists a Mira ASR turn before continuing and fails closed when persistence fails', async () => {
    const order: string[] = [];
    await forwardPersistedMiraTranscription({
      runtimeEvents: {
        asrTranscribed: async () => {
          order.push('persisted');
        },
      },
      turn: { sceneIndex: 1, sceneId: 'scene-1', turnId: 'asr-turn-1' },
      transcript: '十二',
      onTranscription: () => order.push('continued'),
    });
    expect(order).toEqual(['persisted', 'continued']);

    const downstream: string[] = [];
    await expect(
      forwardPersistedMiraTranscription({
        runtimeEvents: {
          asrTranscribed: async () => {
            throw new Error('ledger unavailable');
          },
        },
        turn: { sceneIndex: 1, sceneId: 'scene-1', turnId: 'asr-turn-2' },
        transcript: '十三',
        onTranscription: () => downstream.push('must-not-run'),
      }),
    ).rejects.toThrow('ledger unavailable');
    expect(downstream).toEqual([]);
  });
});
