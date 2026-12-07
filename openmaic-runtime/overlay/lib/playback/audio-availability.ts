import type { Action, LegacySpeechAction, SpeechAction } from '@/lib/types/action';

/** Whether a speech action points at already-generated narration audio. */
export function hasSpeechAudioReference(action: SpeechAction): boolean {
  const legacyAction = action as LegacySpeechAction;
  return Boolean(action.audioId?.trim() || legacyAction.audioUrl?.trim());
}

/** Whether a playback timeline contains any already-generated narration audio. */
export function hasPreGeneratedSpeechAudio(actions: readonly Action[] | undefined): boolean {
  return Boolean(
    actions?.some((action) => action.type === 'speech' && hasSpeechAudioReference(action)),
  );
}
