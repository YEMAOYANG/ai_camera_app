import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { deriveRejectedSpeechManifest, derivedSpeechCueId, restoreDerivedSpeech } from '@/lib/server/mira-textbook-derived-speech-repair';

const sha = 'a'.repeat(64);
const html = (cues: any[]) => `<html><head></head><body><script type="application/json" id="mira-narration-cues">${JSON.stringify({ schemaVersion: 'mira.interactive.narration-cues.v1', cues })}</script></body></html>`;
const cues = [{ id: 'intro', text: '先听朋友说。' }, { id: 'hello', text: 'Hello.' }, { id: 'hello-reply', text: 'Hello.' }];
const fixture = () => ({ id: 'p2', stageId: 'stage', order: 1, title: '朋友', type: 'interactive', content: { type: 'interactive', html: html(cues) }, actions: [{ id: 's1', type: 'speech', text: cues[0].text }, { id: 'keep', type: 'widget_highlight', target: '#friend' }, { id: 's2', type: 'speech', text: '再想一想。' }] });
const frozen = { sceneContract: { contract: { pagePlan: [{ page: 1, title: '朋友', type: 'interactive' }] } } };

describe('one rejected scene exact text union', () => {
  it('retains original actions byte-for-byte, collapses only duplicate cue text, and derives stable IDs', () => {
    const scene = fixture(), before = JSON.stringify(scene), manifest = deriveRejectedSpeechManifest(scene, sha);
    expect(manifest.expectedCues).toEqual([...cues.slice(0, 2), { id: derivedSpeechCueId(sha, '再想一想。'), text: '再想一想。' }]);
    expect(manifest.mergedCues).toEqual([{ text: 'Hello.', retainedCueId: 'hello', removedCueIds: ['hello-reply'] }]);
    expect(manifest.addedSpeech).toHaveLength(1);
    expect(manifest).not.toHaveProperty('mergedSpeech');
    const revised = structuredClone(scene); revised.content.html = html(manifest.expectedCues);
    expect(restoreDerivedSpeech(scene, revised, frozen, sha)).toEqual(manifest);
    expect(JSON.stringify(revised.actions.slice(0, scene.actions.length))).toBe(JSON.stringify(scene.actions));
    expect(revised.actions.at(-1)).toEqual(manifest.addedSpeech[0]);
    expect(JSON.stringify(scene)).toBe(before);
    expect(deriveRejectedSpeechManifest(scene, sha)).toEqual(manifest);
  });
  it.each(['new-text', 'removed-text', 'changed-punctuation', 'duplicate-text', 'changed-id', 'duplicate-id', 'speech-only-wrong-id', 'extra-field'])('refuses revised cue drift: %s', kind => {
    const scene = fixture(), revised = structuredClone(scene), values: any[] = structuredClone(deriveRejectedSpeechManifest(scene, sha).expectedCues);
    if (kind === 'new-text') values.push({ id: 'new', text: '新增教学内容。' });
    if (kind === 'removed-text') values.pop();
    if (kind === 'changed-punctuation') values[1].text = 'Hello!';
    if (kind === 'duplicate-text') values.push({ id: 'duplicate', text: values[1].text });
    if (kind === 'changed-id') values[0].id = 'another';
    if (kind === 'duplicate-id') values[1].id = values[0].id;
    if (kind === 'speech-only-wrong-id') values[2].id = 'wrong';
    if (kind === 'extra-field') values[0].audioUrl = 'voice.wav';
    revised.content.html = html(values);
    expect(() => restoreDerivedSpeech(scene, revised, frozen, sha)).toThrow('TEXTBOOK_REPAIR_DERIVED_SPEECH_');
  });
  it.each(['duplicate-action-id', 'conflicting-duplicate-speech', 'audio-action', 'audio-node', 'audio-helper', 'audio-constructor', 'audio-in-template', 'two-cue-blocks', 'dynamic-only-cues'])('refuses ambiguous or recorded source: %s', kind => {
    const scene: any = fixture();
    if (kind === 'duplicate-action-id') scene.actions[1].id = scene.actions[0].id;
    if (kind === 'conflicting-duplicate-speech') { scene.actions[2].text = scene.actions[0].text; scene.actions[2].speakerId = 'other'; }
    if (kind === 'audio-action') scene.actions[0].audioUrl = 'saved.wav';
    if (kind === 'audio-node') scene.content.html += '<audio src="saved.wav"></audio>';
    if (kind === 'audio-helper') scene.content.html += '<script id="mira-pre-recorded-audio"></script>';
    if (kind === 'audio-constructor') scene.content.html += '<script>new Audio("saved.wav")</script>';
    if (kind === 'audio-in-template') scene.content.html += '<template><audio></audio></template>';
    if (kind === 'two-cue-blocks') scene.content.html += html(cues);
    if (kind === 'dynamic-only-cues') scene.content.html = '<script>window.cues=[]</script>';
    expect(() => deriveRejectedSpeechManifest(scene, sha)).toThrow('TEXTBOOK_REPAIR_DERIVED_SPEECH_');
  });
  it('deduplicates only complete identical speech bodies, retains order, and records every original identity and hash', () => {
    const scene = fixture();
    scene.actions.push({ id: 'hello-first', type: 'speech', text: 'Hello.' }, { id: 'second-highlight', type: 'widget_highlight', target: '#friend' }, { id: 'hello-repeat', type: 'speech', text: 'Hello.' });
    const before = JSON.stringify(scene), manifest = deriveRejectedSpeechManifest(scene, sha);
    const hashAction = (a: object) => createHash('sha256').update(JSON.stringify(a, Object.keys(a).sort())).digest('hex');
    expect(manifest.addedSpeech).toEqual([]);
    expect(manifest.mergedSpeech).toEqual([{ text: 'Hello.', retainedActionId: 'hello-first', retainedActionSha256: hashAction(scene.actions[3]), removedActions: [{ actionId: 'hello-repeat', originalIndex: 5, actionSha256: hashAction(scene.actions[5]) }] }]);
    const revised = structuredClone(scene); revised.content.html = html(manifest.expectedCues);
    revised.actions = []; // Operator input cannot decide which actions survive.
    restoreDerivedSpeech(scene, revised, frozen, sha);
    expect(revised.actions).toEqual(scene.actions.slice(0, -1));
    expect(JSON.stringify(scene)).toBe(before);
    expect(deriveRejectedSpeechManifest(scene, sha)).toEqual(manifest);
  });
  it.each(['speaker', 'extra-field', 'metadata'])('rejects identical words with different %s semantics', kind => {
    const scene = fixture(); scene.actions.push({ id: 'first', type: 'speech', text: 'Hello.' }, { id: 'repeat', type: 'speech', text: 'Hello.' });
    if (kind === 'speaker') { Object.assign(scene.actions[3], { speakerId: 'alex' }); Object.assign(scene.actions[4], { speakerId: 'lily' }); }
    if (kind === 'extra-field') Object.assign(scene.actions[4], { duration: 2 });
    if (kind === 'metadata') { Object.assign(scene.actions[3], { metadata: { voice: 'a' } }); Object.assign(scene.actions[4], { metadata: { voice: 'b' } }); }
    expect(() => deriveRejectedSpeechManifest(scene, sha)).toThrow('SOURCE_SPEECH_DUPLICATE_CONFLICT');
  });
  it('does not permit a no-addition plan without any actual duplicate to remove', () => {
    const scene = fixture(); scene.actions.push({ id: 'first', type: 'speech', text: 'Hello.' });
    expect(() => deriveRejectedSpeechManifest(scene, sha)).toThrow('ACTION_ID_COLLISION');
  });
  it('cannot bypass an existing frozen speech plan or a different page identity', () => {
    const scene = fixture(), revised = structuredClone(scene); revised.content.html = html(deriveRejectedSpeechManifest(scene, sha).expectedCues);
    for (const page of [{ page: 1, title: '朋友', type: 'interactive', speechPlan: [] }, { page: 1, title: '朋友', type: 'interactive', cueSpeechMap: [] }, { page: 2, title: '朋友', type: 'interactive' }, { page: 1, title: '其他课', type: 'interactive' }]) {
      expect(() => restoreDerivedSpeech(scene, revised, { sceneContract: { contract: { pagePlan: [page] } } }, sha)).toThrow('TEXTBOOK_REPAIR_DERIVED_SPEECH_');
    }
  });
});
