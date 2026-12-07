import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { qualitySha } from '@/lib/server/mira-formal-quality-contract';
import type { MiraFormalTtsJob, MiraFormalAsrJob } from '@/lib/server/mira-formal-audio';
import { prepareMiraEnglishTtsPronunciation, MIRA_FORMAL_ENGLISH_TTS_PRONUNCIATION_POLICY } from '@/lib/server/mira-formal-english-pronunciation';
const audio = vi.hoisted(() => ({ readMiraFormalAsrJob:vi.fn(),readMiraFormalTtsJob:vi.fn(),
  readMiraFormalTtsAsset:vi.fn(),assertMiraFormalAudioProviderReady:vi.fn(),executeMiraFormalTts:vi.fn(),executeMiraFormalAsr:vi.fn(),
  MIRA_FORMAL_AUDIO_POLICY:{tts:{modelId:'qwen3-tts-flash'},subjects:{english:{voiceId:'Jennifer',qwenLanguageType:'Chinese'}}} }));
vi.mock('@/lib/server/mira-formal-audio',()=>audio);
vi.mock('@/lib/server/mira-formal-quality-lock',()=>({acquireFormalQualityLock:async()=>({release:async()=>{}})}));
import { repairMiraFormalAudioSegment, readMiraEnglishPronunciationRepairEvidence } from '@/lib/server/mira-formal-audio-repair';
const sha=(text:string|Buffer)=>createHash('sha256').update(text).digest('hex');
const text='把动词换成 eat 和 sing,yesterday 和 tomorrow。哪些动词加 -ed,哪些是换了个新模样?';
const bad='把动词换成 eat 和 see,yesterday 和 tomorrow。哪些动词加减ed,哪些是换了个新模样?';
const good='把动词换成 eat 和 sing,yesterday 和 tomorrow。哪些动词加 E, D,哪些是换了个新模样?';
const wav=Buffer.from('RIFF original immutable test WAV');
const identity={classroomId:'stage-english',classroomContentSha256:'1'.repeat(64),subject:'english',
  teacherProfileId:'mira_english_standard',teacherProfileVersion:2,teacherProfileSha256:'2'.repeat(64),
  teacherGender:'female',sceneId:'p3',sceneOrder:17,actionId:'speech17',narrationSegmentId:'segment17'};
const originalTts={...identity,kind:'tts',requestId:'formal_tts_english17',requestSha256:'3'.repeat(64),
  state:'succeeded',providerId:'qwen-tts',modelId:'qwen3-tts-flash',fallbackUsed:false,textSha256:sha(text),
  audioSha256:sha(wav),assetFileName:'original.wav',sizeBytes:wav.length,createdAt:'2026-09-15T00:00:00Z'} as unknown as MiraFormalTtsJob;
const originalAsr={...identity,kind:'asr',requestId:'formal_asr_english17',requestSha256:'4'.repeat(64),
  ttsRequestId:originalTts.requestId,state:'succeeded',providerId:'qwen-asr',modelId:'qwen3-asr-flash',fallbackUsed:false,
  audioSha256:originalTts.audioSha256,transcriptSha256:sha(bad),similarityBps:9215} as unknown as MiraFormalAsrJob;
const input={asrRequestId:originalAsr.requestId,classroomId:identity.classroomId,text,expectedOriginalAudioSha256:originalTts.audioSha256!};
let root:string, nextTranscript:string, corruptProof:string|undefined;
const job=(kind:string,id:string)=>path.join(root,'jobs',kind,sha(id)+'.json');
const archive=async(asr:MiraFormalAsrJob,transcript:string)=>fs.writeFile(path.join(root,'transcripts',sha(asr.requestId)+'.json'),
  JSON.stringify({requestId:asr.requestId,audioSha256:asr.audioSha256,transcript,transcriptSha256:sha(transcript)}));
beforeEach(async()=>{
  vi.clearAllMocks();root=await fs.mkdtemp(path.join(os.tmpdir(),'mira-english-repair-'));vi.stubEnv('MIRA_FORMAL_AUDIO_DATA_DIR',root);
  for(const folder of ['assets','jobs/tts','jobs/asr','transcripts'])await fs.mkdir(path.join(root,folder),{recursive:true});
  await fs.writeFile(path.join(root,'assets/original.wav'),wav);await fs.writeFile(job('tts',originalTts.requestId),JSON.stringify(originalTts));
  await fs.writeFile(job('asr',originalAsr.requestId),JSON.stringify(originalAsr));await archive(originalAsr,bad);
  nextTranscript=good;corruptProof=undefined;
  audio.readMiraFormalTtsJob.mockResolvedValue(originalTts);audio.readMiraFormalAsrJob.mockResolvedValue(originalAsr);
  audio.executeMiraFormalTts.mockImplementation(async request=>{
    const spoken=prepareMiraEnglishTtsPronunciation(request.text);
    const proof:Record<string,unknown>={policyVersion:MIRA_FORMAL_ENGLISH_TTS_PRONUNCIATION_POLICY,sourceTextSha256:sha(text),
      textSha256:sha(spoken),characters:Array.from(spoken).length,providerBodySha256:qualitySha({model:'qwen3-tts-flash',
        input:{text:spoken,voice:'Jennifer',language_type:'Chinese'},parameters:{rate:0}})};
    if(corruptProof)proof[corruptProof]='corrupted';
    return {record:{...originalTts,...request,requestSha256:qualitySha(request),audioSha256:'5'.repeat(64),
      providerPronunciation:corruptProof==='missing'?undefined:proof}};
  });
  audio.executeMiraFormalAsr.mockImplementation(async request=>{
    const record={...originalAsr,...request,requestSha256:qualitySha(request),transcriptSha256:sha(nextTranscript),similarityBps:9700};
    await archive(record,nextTranscript);return {record};
  });
});
afterEach(async()=>{vi.unstubAllEnvs();await fs.rm(root,{recursive:true,force:true});});
describe('one audited English pronunciation repair',()=>{
  it('binds high-score misreading and preserves 9215 in retained source after promotion',async()=>{
    const evidence=await readMiraEnglishPronunciationRepairEvidence({asrRequestId:input.asrRequestId,tts:originalTts,asr:originalAsr,text});
    expect(evidence).toMatchObject({policyVersion:'mira-english-pronunciation-repair.v1',problem:'suffix_read_as_minus',
      originalTtsSha256:qualitySha(originalTts),originalAsrSha256:qualitySha(originalAsr),originalAudioSha256:sha(wav),sourceTextSha256:sha(text)});
    await repairMiraFormalAudioSegment(input);
    const folder=path.join(root,'repairs',sha(input.asrRequestId));
    const source=JSON.parse(await fs.readFile(path.join(folder,'source.json'),'utf8'));
    const promotion=JSON.parse(await fs.readFile(path.join(folder,'promotion.json'),'utf8'));
    expect(source.policy).toBe('mira-english-pronunciation-repair.v1');expect(source.englishPronunciationRepair).toEqual(evidence);
    expect(source.asr.similarityBps).toBe(9215);expect(source.tts).toEqual(originalTts);
    expect(promotion.englishPronunciationRepairSourceSha256).toBe(qualitySha(evidence));
    expect(promotion.tts.operatorRepair.physicalTtsRequestId).toBe(originalTts.requestId+'.repair1');
    expect(promotion.asr.similarityBps).toBe(9700);expect(promotion.tts.requestSha256).toBe(originalTts.requestSha256);
    expect(await readMiraEnglishPronunciationRepairEvidence({asrRequestId:input.asrRequestId,tts:source.tts,asr:source.asr,text})).toEqual(evidence);
  });
  it('rejects ordinary high-score audio without the specific minus misreading',async()=>{
    const clean={...originalAsr,transcriptSha256:sha(good)};await archive(clean,good);audio.readMiraFormalAsrJob.mockResolvedValue(clean);
    await expect(repairMiraFormalAudioSegment(input)).rejects.toThrow('PROBLEM_NOT_PROVEN');
    expect(audio.executeMiraFormalTts).not.toHaveBeenCalled();
  });
  it.each(['archive','wav','text','audio-binding'])('rejects altered original %s before dispatch',async which=>{
    if(which==='archive')await archive(originalAsr,good);
    if(which==='wav')await fs.writeFile(path.join(root,'assets/original.wav'),'different bytes');
    if(which==='audio-binding')audio.readMiraFormalAsrJob.mockResolvedValue({...originalAsr,audioSha256:'6'.repeat(64)});
    await expect(repairMiraFormalAudioSegment({...input,...(which==='text'?{text:text+'other'}:{})})).rejects.toThrow();
    expect(audio.executeMiraFormalTts).not.toHaveBeenCalled();
  });
  it.each(['missing','policyVersion','sourceTextSha256','textSha256','characters','providerBodySha256'])
  ('rejects missing or wrong physical %s before ASR/promotion',async field=>{
    corruptProof=field;await expect(repairMiraFormalAudioSegment(input)).rejects.toThrow('PROVIDER_INPUT_NOT_PROVEN');
    expect(audio.executeMiraFormalAsr).not.toHaveBeenCalled();
    expect(JSON.parse(await fs.readFile(job('tts',originalTts.requestId),'utf8'))).toEqual(originalTts);
  });
  it.each([bad,good.replace('sing','see'),good.replace('sing','sing see'),good.replace('E, D','E')])
  ('rejects high-score replacement with wrong actual words: %s',async transcript=>{
    nextTranscript=transcript;await expect(repairMiraFormalAudioSegment(input)).rejects.toThrow('RESULT_NOT_VERIFIED');
    expect(JSON.parse(await fs.readFile(job('tts',originalTts.requestId),'utf8'))).toEqual(originalTts);
  });
});
