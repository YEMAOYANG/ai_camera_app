import { describe, expect, it } from 'vitest';
import {
  classroomNarrationSource,
  questionNarrationSource,
} from '@/components/audio/question-narration';

describe('pre-generated quiz narration', () => {
  it('accepts a saved same-origin classroom recording', () => {
    const src = '/api/classroom-media/lesson_123/audio/question-1.wav';
    expect(questionNarrationSource({ questionAudioUrl: src })).toBe(src);
  });
  it.each([
    'https://untrusted.example/audio.wav',
    '//untrusted.example/audio.wav',
    '/api/generate/tts',
    '/api/classroom-media/a/audio/../../private.wav',
    '/api/classroom-media/a/audio/x.wav?token=anything',
  ])('does not use dynamic or unrelated media: %s', (value) => {
    expect(questionNarrationSource({ questionAudioUrl: value })).toBeNull();
  });
  it('leaves historical questions without narration unchanged', () => {
    expect(questionNarrationSource({ question: '天' })).toBeNull();
  });
  it('accepts the same saved-media contract for selected feedback audio', () => {
    expect(classroomNarrationSource('/api/classroom-media/lesson_123/audio/feedback-A.mp3')).toBe(
      '/api/classroom-media/lesson_123/audio/feedback-A.mp3',
    );
    expect(classroomNarrationSource('https://untrusted.example/feedback.mp3')).toBeNull();
  });
});
