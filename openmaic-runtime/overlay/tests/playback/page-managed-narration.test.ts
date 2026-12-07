import { afterEach, describe, expect, it, vi } from 'vitest';
import { fixedPageManagedSpeechIds, fixedInteractiveNarrationText, speechAfterActivityGesture, lectureModeOwnsAudio, usesTextbookPageNarration } from '@/lib/mira/page-managed-narration';
import { PlaybackEngine } from '@/lib/playback/engine';
import type { Scene } from '@/lib/types/stage';
import type { SpeechAction } from '@/lib/types/action';
import type { ActionEngine } from '@/lib/action/engine';
import type { AudioPlayer } from '@/lib/utils/audio-player';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { connectInteractiveAudioControls } from '@/lib/mira/interactive-audio-controls';
import { getPageNarration, releasePageNarrationPause, togglePageNarration } from '@/lib/mira/page-narration';

// Exercise the actual sandbox-delivery transformation, not a parallel mock of it.
const gatewayServerPath = [
  fileURLToPath(new URL('../../../../gateway/src/server.mjs', import.meta.url)),
  process.env.MIRA_GATEWAY_SERVER_PATH,
].find((candidate): candidate is string => Boolean(candidate && existsSync(candidate)));

const gateway = gatewayServerPath
  ? (createRequire(import.meta.url)(gatewayServerPath) as {
      bindTextbookPageNarration: (
        scene: Scene,
        runtime: {
          purpose: string;
          classroomId: string;
          media: Array<{ path: string; mimeType: string; byteSize: number; sha256: string }>;
        },
        verifiedMediaPaths?: Set<string>,
      ) => void;
      embedTextbookSceneMedia: (
        html: string,
        assets: Array<{ path: string; mimeType: string; base64: string }>,
      ) => string;
    })
  : null;
const itWithGateway = it.skipIf(!gateway);

const cues = [
  { id: 'start', text: '先听老师，再找一张图。' },
  { id: 'correct', text: '你找到了。' },
  { id: 'retry', text: '再听一遍。' },
  { id: 'help', text: '看老师示范。' },
  { id: 'done', text: '这一轮完成了。' },
];
function activity(extension = 'wav'): Scene {
  const clips = Object.fromEntries(cues.map(c => [c.id, `/api/classroom-media/lesson/audio/${c.id}.${extension}`]));
  return {
    id: 'activity', type: 'interactive', stageId: 'lesson', order: 2,
    content: { type: 'interactive', html: `<script type="application/json" id="mira-narration-cues">${JSON.stringify({ schemaVersion: 'mira.interactive.narration-cues.v1', cues })}</script><script id="mira-pre-recorded-audio">(()=>{const clips=${JSON.stringify(clips)};let active=null;})();</script>` },
    actions: cues.map(c => ({ id: `speech-${c.id}`, type: 'speech', text: c.text,
      audioId: c.id, audioUrl: `http://127.0.0.1:3100${clips[c.id]}` })),
  } as Scene;
}
function playback(scene: Scene) {
  let end = () => {};
  const audio = { play: vi.fn(async () => true), pause: vi.fn(), stop: vi.fn(),
    onEnded: vi.fn((next: () => void) => { end = next; }), hasActiveAudio: () => false, isPlaying: () => true };
  const transcript = vi.fn(), complete = vi.fn();
  const managed = fixedPageManagedSpeechIds(scene, true);
  const engine = new PlaybackEngine([scene], {
    clearEffects: vi.fn(), resetPlaybackVisualState: vi.fn(), execute: vi.fn(),
  } as unknown as ActionEngine, audio as unknown as AudioPlayer, {
    isSpeechManagedByPage: id => managed.has(id), onSpeechStart: transcript, onComplete: complete,
  });
  return { engine, audio, transcript, complete, ended: () => end() };
}
async function flush() { for (let i = 0; i < 30; i++) await Promise.resolve(); }

function deliveredActivity(large = false, separateOpening = false): Scene {
  const scene = activity('mp3');
  const classroomId = 'tbpub_' + 'a'.repeat(24);
  scene.stageId = classroomId;
  if (scene.content.type !== 'interactive') throw new Error();
  scene.content.html = scene.content.html!.replaceAll('/lesson/', `/${classroomId}/`);
  for (const action of scene.actions ?? []) {
    if (action.type === 'speech') action.audioUrl = action.audioUrl!.replace('http://127.0.0.1:3100', '').replace('/lesson/', `/${classroomId}/`);
  }
  const bytes = Buffer.from('verified mp3 fixture bytes');
  const media = cues.map(c => ({ path: `/api/classroom-media/${classroomId}/audio/${c.id}.mp3`,
    mimeType:'audio/mpeg',byteSize:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex') }));
  const assets = media.map(m => ({path:m.path,mimeType:m.mimeType,base64:bytes.toString('base64')}));
  if (large) {
    const imagePath=`/api/classroom-media/${classroomId}/media/atlas.png`;
    scene.content.html+=`<img src="${imagePath}">`.repeat(3);
    assets.push({path:imagePath,mimeType:'image/png',base64:Buffer.alloc(1024*1024).toString('base64')});
  }
  if (separateOpening) scene.actions!.unshift({id:'opening',type:'speech',text:'我们来做一个小游戏。',audioId:'opening',
    audioUrl:`/api/classroom-media/${classroomId}/audio/opening.mp3`});
  if (!gateway) throw new Error('gateway/src/server.mjs is unavailable');
  gateway.bindTextbookPageNarration(scene,{purpose:'fixed_textbook',classroomId,media},new Set(assets.map(asset=>asset.path)));
  scene.content.html=gateway.embedTextbookSceneMedia(scene.content.html,assets);
  return scene;
}

const stepAliases = ['step-one', 'step-two', 'step-three', 'step-four'];
function deliveredAliasActivity(large = false): Scene {
  const classroomId = 'tbpub_' + 'a'.repeat(24);
  const audioPath = `/api/classroom-media/${classroomId}/audio/shared-step.mp3`;
  const text = '再看当前空着的格子。';
  const aliases = stepAliases.map(id => ({id, speechId:'shared-step', text}));
  const clips = Object.fromEntries(aliases.map(cue => [cue.id, audioPath]));
  const scene = {id:'alias-activity', stageId:classroomId, type:'interactive', order:1,
    actions:[{id:'shared-step', type:'speech', text, audioId:'shared-step', audioUrl:audioPath}],
    content:{type:'interactive', html:'<script id="mira-narration-cues" type="application/json">'
      + JSON.stringify({schemaVersion:'mira.interactive.narration-cues.v1', cues:aliases})
      + '</script><script id="mira-pre-recorded-audio">(()=>{const clips='
      + JSON.stringify(clips) + ';let active=null;})();</script>'}} as Scene;
  const bytes = Buffer.from('same frozen cue recording');
  const media = [{path:audioPath, mimeType:'audio/mpeg', byteSize:bytes.length,
    sha256:createHash('sha256').update(bytes).digest('hex')}];
  const assets = [{path:audioPath, mimeType:'audio/mpeg', base64:bytes.toString('base64')}];
  if (large && scene.content.type === 'interactive') {
    const path = `/api/classroom-media/${classroomId}/media/atlas.png`;
    scene.content.html += `<img src="${path}">`.repeat(3);
    assets.push({path, mimeType:'image/png', base64:Buffer.alloc(1024*1024).toString('base64')});
  }
  if (!gateway) throw new Error('gateway/src/server.mjs is unavailable');
  gateway.bindTextbookPageNarration(scene, {purpose:'fixed_textbook', classroomId, media}, new Set([audioPath]));
  if (scene.content.type === 'interactive') scene.content.html = gateway.embedTextbookSceneMedia(scene.content.html!, assets);
  return scene;
}
afterEach(() => vi.restoreAllMocks());

describe('fixed interactive recorded cue ownership', () => {
  it('enables private cue arbitration without enabling the fixed student grading flag', () => {
    const stage = { id: 'private-review', miraTextbookPreviewNarration: true };
    expect(usesTextbookPageNarration(stage)).toBe(true);
    expect('fixedTextbook' in stage).toBe(false);
    expect(usesTextbookPageNarration({ fixedTextbook: true })).toBe(true);
    for (const invalid of [null, {}, { miraTextbookPreviewNarration: 'true' }, { fixedTextbook: 1 }])
      expect(usesTextbookPageNarration(invalid)).toBe(false);
    expect(fixedPageManagedSpeechIds(activity(), usesTextbookPageNarration(stage)).size).toBe(cues.length);
  });
  it('does not claim lecture audio for skipped page cues, while preserving openings, actions and live discussions', () => {
    const scene = activity(), managed = fixedPageManagedSpeechIds(scene, true);
    expect(lectureModeOwnsAudio('playing', scene, managed)).toBe(false);
    expect(lectureModeOwnsAudio('live', scene, managed)).toBe(true);
    expect(lectureModeOwnsAudio('paused', scene, managed)).toBe(false);
    expect(lectureModeOwnsAudio('playing', scene, new Set())).toBe(true);
    const opening = { ...scene, actions: [{ id: 'opening', type: 'speech', text: '先观察。' }, ...scene.actions!] } as Scene;
    expect(lectureModeOwnsAudio('playing', opening, managed)).toBe(true);
    const effects = { ...scene, actions: [...scene.actions!, { id: 'focus', type: 'spotlight', elementId: 'target' }] } as Scene;
    expect(lectureModeOwnsAudio('playing', effects, managed)).toBe(true);
  });
  itWithGateway.each([false, true])('keeps feedback out of the real engine after gateway embedding (blob=%s)', async large => {
    const scene=deliveredActivity(large);
    if(scene.content.type!=='interactive') throw new Error();
    expect(scene.content.html!.includes('document.write(page)')).toBe(large);
    expect([...fixedPageManagedSpeechIds(scene,true)]).toEqual(cues.map(c=>`speech-${c.id}`));
    const withoutMetadata=structuredClone(scene);delete withoutMetadata.miraPageNarration;
    expect(fixedPageManagedSpeechIds(withoutMetadata,true).size).toBe(0); // Original production regression.
    const p=playback(scene);p.engine.start();await flush();
    expect(p.audio.play).not.toHaveBeenCalled();expect(p.transcript).not.toHaveBeenCalled();
    expect(p.complete).toHaveBeenCalledOnce();p.engine.stop();
  });
  itWithGateway('preserves a non-cue opening after authenticated sandbox delivery', async () => {
    const scene=deliveredActivity(false,true),p=playback(scene);p.engine.start();await flush();
    expect(p.audio.play).toHaveBeenCalledTimes(1);p.ended();await flush();
    expect(p.audio.play).toHaveBeenCalledTimes(1);
    expect(p.transcript.mock.calls).toEqual([['我们来做一个小游戏。']]);p.engine.stop();
  });
  itWithGateway('does not use gateway metadata outside fixed interactive scenes', () => {
    const scene=deliveredActivity();expect(fixedPageManagedSpeechIds(scene,false).size).toBe(0);
    scene.type='quiz';scene.content={type:'quiz',questions:[{id:'q',question:cues[0].text}]} as Scene['content'];
    expect([...fixedPageManagedSpeechIds(scene,true)]).toEqual(cues.map(c=>`speech-${c.id}`));
  });
  itWithGateway.each(['classroom','scene','speech','cue','text','audio','duplicate','duplicate-cue','extra-key','empty','changed-action','duplicate-action','null-action','non-array-actions'])
    ('rejects an invalid delivery binding without trusting rewritten HTML: %s', mode => {
      const scene=deliveredActivity(),value=scene.miraPageNarration!;
      if(mode==='classroom')value.classroomId='tbpub_'+'b'.repeat(24);
      if(mode==='scene')value.sceneId='other';
      if(mode==='speech')value.bindings[0].speechId='missing';
      if(mode==='cue')value.bindings[0].cueId='bad id';
      if(mode==='text')value.bindings[0].text='另一句话。';
      if(mode==='audio')value.bindings[0].audioPath=value.bindings[0].audioPath.replace('start.mp3','correct.mp3');
      if(mode==='duplicate')value.bindings.push({...value.bindings[0]});
      if(mode==='duplicate-cue')value.bindings[1].cueId=value.bindings[0].cueId;
      if(mode==='extra-key')Object.assign(value,{untrusted:true});
      if(mode==='empty')value.bindings=[];
      if(mode==='changed-action')scene.actions![0]={...scene.actions![0],text:'另一句话。'} as SpeechAction;
      if(mode==='duplicate-action')scene.actions!.push({...scene.actions![0]});
      if(mode==='null-action')Object.assign(scene,{actions:[null]});
      if(mode==='non-array-actions')Object.assign(scene,{actions:{}});
      expect(fixedPageManagedSpeechIds(scene,true).size).toBe(0);
    });
  it.each(['wav', 'mp3'])('keeps %s feedback and opening cues out of top-level playback without mutating actions', async extension => {
    const scene = activity(extension), original = JSON.stringify(scene);
    const p = playback(scene); p.engine.start(); await flush();
    expect(p.audio.play).not.toHaveBeenCalled();
    expect(p.transcript).not.toHaveBeenCalled();
    expect(p.complete).toHaveBeenCalledOnce();
    expect(p.engine.isExhausted()).toBe(true);
    expect(JSON.stringify(scene)).toBe(original);
    p.engine.stop();
  });
  it('plays a separate lecture opening, then waits for activity-owned feedback', async () => {
    const scene = activity();
    scene.actions!.unshift({ id: 'opening', type: 'speech', text: '我们来做一个小游戏。', audioId: 'opening',
      audioUrl: '/api/classroom-media/lesson/audio/opening.wav' });
    const p = playback(scene); p.engine.start(); await flush();
    expect(p.audio.play).toHaveBeenCalledTimes(1);
    p.ended(); await flush();
    expect(p.audio.play).toHaveBeenCalledTimes(1);
    expect(p.transcript.mock.calls).toEqual([['我们来做一个小游戏。']]);
    expect(p.complete).toHaveBeenCalledOnce(); p.engine.stop();
  });
  it('does not replay an owned answer when restoring its original action index', async () => {
    const scene = activity(), p = playback(scene);
    expect(await p.engine.jumpToAction(1, { autoplay: false })).toBe(true);
    p.engine.continuePlayback(); await flush();
    expect(p.audio.play).not.toHaveBeenCalled(); expect(p.transcript).not.toHaveBeenCalled();
    expect(scene.actions![1].id).toBe('speech-correct'); p.engine.stop();
  });
  it('requires both exact spoken text and recorded path', () => {
    const scene = activity();
    scene.actions![0] = { ...scene.actions![0], text: '不同的讲解。' } as SpeechAction;
    scene.actions![1] = { ...scene.actions![1], audioUrl: '/api/classroom-media/lesson/audio/different.wav' } as SpeechAction;
    expect([...fixedPageManagedSpeechIds(scene, true)]).toEqual(['speech-retry', 'speech-help', 'speech-done']);
  });
  it.each(['missing-helper', 'duplicate-cues', 'bad-cue', 'bad-path', 'missing-clip'])('leaves invalid or legacy manifests alone: %s', mode => {
    const scene = activity(); if (scene.content.type !== 'interactive') throw new Error();
    if (mode === 'missing-helper') scene.content.html = '<button>开始</button>';
    if (mode === 'duplicate-cues') scene.content.html = (scene.content.html ?? '') + (scene.content.html ?? '');
    if (mode === 'bad-cue') scene.content.html = scene.content.html!.replace('"id":"start"', '"id":"bad id"');
    if (mode === 'missing-clip') scene.content.html = scene.content.html!.replace('"done":"/api/classroom-media/lesson/audio/done.wav"', '"other":"/api/classroom-media/lesson/audio/done.wav"');
    if (mode === 'bad-path') scene.content.html = scene.content.html!.replace('/lesson/audio/start.wav', '/lesson/audio/../secret.wav');
    expect(fixedPageManagedSpeechIds(scene, true).size).toBe(0);
  });
  it('preserves non-textbook and quiz behavior', () => {
    expect(fixedPageManagedSpeechIds(activity(), false).size).toBe(0);
    const scene = activity(); scene.type = 'quiz';
    scene.content = { type: 'quiz', questions: [{ id: 'q', question: cues[0].text }] } as Scene['content'];
    expect([...fixedPageManagedSpeechIds(scene, true)]).toEqual(cues.map(c => `speech-${c.id}`));
  });
});


describe('current interactive teacher captions', () => {
  itWithGateway.each([false, true])('keeps every same-speech alias and its conditional caption (blob=%s)', async large => {
    const scene = deliveredAliasActivity(large), before = JSON.stringify(scene);
    expect(scene.miraPageNarration!.bindings.map(binding => binding.cueId)).toEqual(stepAliases);
    expect([...fixedPageManagedSpeechIds(scene, true)]).toEqual(['shared-step']);
    for (const cueId of stepAliases) {
      expect(fixedInteractiveNarrationText(scene, true, scene.id, cueId)).toBe('再看当前空着的格子。');
    }
    const p = playback(scene); p.engine.start(); await flush();
    expect(p.audio.play).not.toHaveBeenCalled();
    expect(p.transcript).not.toHaveBeenCalled();
    expect(p.complete).toHaveBeenCalledOnce(); p.engine.stop();
    expect(JSON.stringify(scene)).toBe(before);
  });
  itWithGateway('accepts each bound alias through the real conditional audio controller without playing on mount', () => {
    const scene = deliveredAliasActivity(), handlers = new Map<string, (event: any) => void>();
    vi.stubGlobal('window', {addEventListener:(name:string, handler:(event:any)=>void) => handlers.set(name,handler),
      removeEventListener:(name:string) => handlers.delete(name)});
    const target = {postMessage:vi.fn()};
    const frame = {contentWindow:target, addEventListener:vi.fn(), removeEventListener:vi.fn()} as unknown as HTMLIFrameElement;
    let active = true;
    releasePageNarrationPause();
    const dispose = connectInteractiveAudioControls({frame, active:() => active,
      isBoundCue:cueId => fixedInteractiveNarrationText(scene, true, scene.id, cueId) !== null});
    try {
      expect(target.postMessage.mock.calls.filter(([message]) => message.command === 'play')).toHaveLength(0);
      const channel = target.postMessage.mock.calls[0][0].channel;
      const send = (cueId:string, status:string) => handlers.get('message')!({source:target,
        data:{type:'MIRA_INTERACTIVE_AUDIO_STATE', channel, cueId, status, hasReplay:true}});
      for (const cueId of stepAliases) {
        send(cueId, 'playing'); expect(getPageNarration().phase).toBe('playing');
        send(cueId, 'ended'); expect(getPageNarration().phase).toBe('ended');
        expect(togglePageNarration()).toBe(true);
        expect(target.postMessage.mock.calls.at(-1)![0]).toMatchObject({command:'play', channel});
        send(cueId, 'ended');
      }
      send('unbound', 'playing'); expect(getPageNarration().phase).toBe('ended');
      active = false;
      send(stepAliases[0], 'playing'); expect(getPageNarration().phase).toBe('ended');
    } finally { dispose(); releasePageNarrationPause(); vi.unstubAllGlobals(); }
  });
  itWithGateway.each(['text', 'audio', 'cue'])('rejects a conflicting alias binding: %s', kind => {
    const scene = deliveredAliasActivity(), binding = scene.miraPageNarration!.bindings[1];
    if (kind === 'text') binding.text = '冲突的句子。';
    if (kind === 'audio') binding.audioPath = binding.audioPath.replace('shared-step','other');
    if (kind === 'cue') binding.cueId = scene.miraPageNarration!.bindings[0].cueId;
    expect(fixedPageManagedSpeechIds(scene,true).size).toBe(0);
    for (const cueId of stepAliases) expect(fixedInteractiveNarrationText(scene,true,scene.id,cueId)).toBeNull();
  });
  it.each(gateway ? [activity, () => deliveredActivity(false), () => deliveredActivity(true)] : [activity])
    ('resolves each bound cue after real delivery transforms and never accepts arbitrary text', factory => {
      const scene = factory();
      for (const cue of cues) expect(fixedInteractiveNarrationText(scene, true, scene.id, cue.id)).toBe(cue.text);
      expect(fixedInteractiveNarrationText(scene, false, scene.id, 'start')).toBeNull();
      expect(fixedInteractiveNarrationText(scene, true, 'other-scene', 'start')).toBeNull();
      expect(fixedInteractiveNarrationText(scene, true, scene.id, 'unbound')).toBeNull();
      (scene.actions!.find(action => action.id === 'speech-start') as SpeechAction).text = 'changed text';
      expect(fixedInteractiveNarrationText(scene, true, scene.id, 'start')).toBeNull();
    });
  it('keeps the latest teacher sentence through repeated gestures, and handles the displayed opening before a cue plays', () => {
    const scene = activity();
    expect(speechAfterActivityGesture(scene, null)).toBe(cues[0].text);
    let text: string | null = cues[2].text;
    for (let i = 0; i < 4; i++) text = speechAfterActivityGesture(scene, text);
    expect(text).toBe(cues[2].text);
    expect(speechAfterActivityGesture({ ...scene, type: 'quiz' } as Scene, text)).toBeNull();
    expect(speechAfterActivityGesture(null, text)).toBeNull();
  });
  it('preserves only current-scene teacher text while a fixed quiz takes the sound channel', () => {
    const scene = { id: 'quiz', type: 'quiz', content: { type: 'quiz', questions: [
      { id: 'q', question: '听一听，选一选。' },
    ] }, actions: [{ id: 'feedback', type: 'speech', text: '先对齐尺子零点，再比较。' }] } as Scene;
    expect(speechAfterActivityGesture(scene, '先对齐尺子零点，再比较。', true)).toBe('先对齐尺子零点，再比较。');
    expect(speechAfterActivityGesture(scene, '听一听，选一选。', true)).toBe('听一听，选一选。');
    expect(speechAfterActivityGesture(scene, '旧场景的回答', true)).not.toBe('旧场景的回答');
    expect(speechAfterActivityGesture(scene, null, true)).not.toBeNull();
    expect(speechAfterActivityGesture(scene, '先对齐尺子零点，再比较。', false)).toBeNull();
  });
});
