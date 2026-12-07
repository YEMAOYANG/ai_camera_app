// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import {
  LECTURE_AUDIO_EVENT,
  isLectureSpeaking,
  pageNarrationAllowed,
  setLectureSpeaking,
} from '@/lib/mira/lecture-audio';

describe('interactive page lines and the lecture', () => {
  afterEach(() => setLectureSpeaking(false));

  it('lets a page speak only while it is shown and the lecture is silent', () => {
    expect(pageNarrationAllowed(true, false)).toBe(true);
    expect(pageNarrationAllowed(true, true)).toBe(false);
    expect(pageNarrationAllowed(false, false)).toBe(false);
  });

  it('announces each change of the lecture once', () => {
    const seen: boolean[] = [];
    const listener = (event: Event) =>
      seen.push((event as CustomEvent<{ speaking: boolean }>).detail.speaking);
    window.addEventListener(LECTURE_AUDIO_EVENT, listener);
    setLectureSpeaking(true);
    setLectureSpeaking(true);
    setLectureSpeaking(false);
    window.removeEventListener(LECTURE_AUDIO_EVENT, listener);
    expect(seen).toEqual([true, false]);
    expect(isLectureSpeaking()).toBe(false);
  });
});
