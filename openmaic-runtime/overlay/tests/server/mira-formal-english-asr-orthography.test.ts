import { describe, expect, it } from 'vitest';
import { compareArchivedEnglishOrthography } from '@/lib/server/mira-formal-english-asr-orthography';
import { miraFormalAsrSimilarityBps } from '@/lib/server/mira-formal-audio-lifecycle';

describe('archived English narration orthography', () => {
  const expected = '这位是女孩 Mila，她是主动发出问候动作的人。';
  const transcript = '这位是女孩儿米拉，她是主动发出问候动作的人。';

  it('preserves the original comparison and explains the exact two spelling changes', () => {
    expect(miraFormalAsrSimilarityBps(expected, transcript)).toBe(8095);
    expect(compareArchivedEnglishOrthography(expected, transcript)).toMatchObject({
      similarityBps: 10000,
      appliedRules: [
        { side: 'expected', from: 'Mila', to: '米拉', occurrences: 1 },
        { side: 'transcript', from: '女孩儿', to: '女孩', occurrences: 1 },
      ],
    });
    expect(miraFormalAsrSimilarityBps(expected, transcript)).toBe(8095);
  });

  it('does not normalize another name, a changed role or taught pronoun', () => {
    for (const changed of [transcript.replace('米拉', '米娜'), transcript.replace('她', '他'),
      transcript.replace('主动', '被动'), `${transcript}I`, `${transcript}me`,
      `${transcript}She`, `${transcript}her`, `${transcript}They`, `${transcript}them`]) {
      expect(() => compareArchivedEnglishOrthography(expected, changed)).toThrow('SOURCE_INVALID');
    }
    expect(() => compareArchivedEnglishOrthography(expected.replace('Mila', 'Mina'), transcript))
      .toThrow('SOURCE_INVALID');
  });
});
