import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { qualitySha, qualitySnapshot } from '@/lib/server/mira-formal-quality-contract';
import { buildLifecycleSegments } from '@/lib/server/mira-formal-audio-lifecycle';
import { assertLearnerAudioTailProgress, claimLearnerAudioTail, prepareLearnerAudioTail,
  repairLearnerAudioTail, type LearnerAudioTailReference } from '@/lib/server/mira-formal-learner-audio-tail';

const mocks = vi.hoisted(() => ({tts: new Map(), asr: new Map(), repair: vi.fn(), renewal: vi.fn()}));
vi.mock('@/lib/server/mira-formal-completion-tail-budget', () => ({assertCompletionTailRenewal: mocks.renewal}));
vi.mock('@/lib/server/mira-formal-audio-repair', () => ({repairMiraFormalAudioSegment: mocks.repair}));
vi.mock('@/lib/server/mira-formal-audio', async importOriginal => ({...await importOriginal<object>(),
  readMiraFormalTtsJob: async (id: string) => mocks.tts.get(id) ?? null,
  readMiraFormalAsrJob: async (id: string) => mocks.asr.get(id) ?? null,
  readMiraFormalTtsAsset: async (id: string) => ({record: mocks.tts.get(id), bytes: Buffer.from('audio')}),
}));
let root: string;
beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'learner-audio-tail-'));
  vi.spyOn(process, 'cwd').mockReturnValue(root);
  vi.stubGlobal('fetch', vi.fn(() => {throw new Error('Provider dispatch forbidden');}));
  mocks.tts.clear(); mocks.asr.clear(); mocks.repair.mockReset(); mocks.renewal.mockReset();
  mocks.renewal.mockReturnValue({authorizationId: '1'.repeat(64)});
});
afterEach(async () => {vi.restoreAllMocks(); vi.unstubAllGlobals(); await fs.rm(root, {recursive:true,force:true});});
async function write(file: string, value: unknown) {
  await fs.mkdir(path.dirname(file), {recursive:true}); await fs.writeFile(file, JSON.stringify(value));
}
async function fixture() {
  const stage = {id:'stage-test',name:'Test classroom'} as any;
  const scenes = [{id:'scene-1', stageId:stage.id, order:0, type:'slide', title:'Test', content:{type:'slide'},
    actions: Array.from({length:4}, (_, i) => ({id:`speech-${i}`,type:'speech',text:`请把第${i+1}个数字读出来。`}))}] as any;
  const input = {stage, scenes, subject:'math' as const, buildItemId:'build-test'};
  const plan = buildLifecycleSegments(input);
  const records = plan.segments.map((segment, i) => ({tts: i > 2 ? null : {
    requestId:segment.ttsRequestId, requestSha256:'a'.repeat(64), sceneOrder:i,
    classroomContentSha256:plan.classroomContentSha256, textSha256:segment.textSha256,
    sceneId:segment.sceneId, actionId:segment.actionId, state:i === 2 ? 'ambiguous' : 'succeeded',
    ...(i === 2 ? {safeErrorCode:'provider_outcome_unknown'} : {audioSha256:String(i+1).repeat(64)})},
    asr: i >= 2 ? null : {requestId:segment.asrRequestId,ttsRequestId:segment.ttsRequestId,
      state:'succeeded',audioSha256:String(i+1).repeat(64),similarityBps:10000,
      classroomContentSha256:plan.classroomContentSha256}}));
  records.forEach((record,i) => {if(record.tts) mocks.tts.set(plan.segments[i].ttsRequestId,record.tts);
    if(record.asr) mocks.asr.set(plan.segments[i].asrRequestId,record.asr);});
  const identity = {sourceJobSha256:'2'.repeat(64), sourceSnapshotSha256:'3'.repeat(64),
    repairSnapshotSha256:'4'.repeat(64), sessionId:'session-test',stageId:stage.id};
  const derivedSnapshotSha256 = qualitySha(qualitySnapshot(stage, scenes));
  const originalGrant = {identity,expiresAt:100};
  const originalGrantSha256 = qualitySha(originalGrant);
  const originalClaim = {...identity,completionTailGrantSha256:originalGrantSha256};
  const priorCompletionClaimSha256 = qualitySha(originalClaim);
  const responseRecovery = {inputSha256:'5'.repeat(64)} as any;
  const reviewGrant = {reviewIdentitySha256:'6'.repeat(64),snapshotSha256:derivedSnapshotSha256} as any;
  const prior = {...identity,completionTailGrantSha256:originalGrantSha256,priorCompletionClaimSha256,responseRecovery,reviewGrant};
  const unsigned = {...identity,inputSnapshotSha256:identity.repairSnapshotSha256,outputSnapshotSha256:derivedSnapshotSha256,
    authorizationId:'1'.repeat(64),repairReference:priorCompletionClaimSha256};
  const completion = {scenes,receipt:{...unsigned,receiptSha256:qualitySha(unsigned)}};
  const qualityUnsigned = {sessionId:identity.sessionId,stageId:stage.id,snapshotSha256:derivedSnapshotSha256};
  const quality = {status:'passed',snapshotSha256:derivedSnapshotSha256,
    receipt:{...qualityUnsigned,receiptSha256:qualitySha(qualityUnsigned)}};
  const reference: LearnerAudioTailReference = {priorReviewClaimSha256:qualitySha(prior),
    learnerRepairIdentitySha256:'7'.repeat(64),learnerRepairCompletionSha256:qualitySha(completion),
    derivedSnapshotSha256,qualityReceiptSha256:quality.receipt.receiptSha256,
    failedTtsRequestId:plan.segments[2].ttsRequestId,failedTtsRecordSha256:qualitySha(records[2].tts),
    completedSegmentCount:2,expectedSegmentCount:4};
  const folder = path.join(root,'recovery');
  await write(path.join(folder,`complete-${identity.repairSnapshotSha256}-learner-discussion-review-${qualitySha(reviewGrant)}.claim`),prior);
  await write(path.join(folder,`completion-paid-budget-${originalGrantSha256}.json`),originalGrant);
  await write(path.join(folder,`complete-${identity.repairSnapshotSha256}.claim`),originalClaim);
  for(const suffix of ['learner-discussion-repair','learner-discussion-response-recovery'])
    await write(path.join(folder,`complete-${identity.repairSnapshotSha256}-${suffix}.claim`),prior);
  await write(path.join(root,'data/formal-learner-discussion-repairs',reference.learnerRepairIdentitySha256,'completion.json'),completion);
  await write(path.join(root,'data/formal-quality-reviews',reviewGrant.reviewIdentitySha256,`${derivedSnapshotSha256}.json`),quality);
  const args = {folder,identity,budget:{receiptSha256:'8'.repeat(64)} as any,reference,responseRecovery,reviewGrant,audioInput:input};
  return {args,input,plan,records,completion,quality};
}
describe('audited learner audio tail', () => {
  it('requires a new durable claim and repairs only the proven missing narration', async () => {
    const f=await fixture(); const token=await prepareLearnerAudioTail(f.args);
    expect(mocks.repair).not.toHaveBeenCalled(); expect(fetch).not.toHaveBeenCalled();
    await expect(repairLearnerAudioTail(token,f.input,f.completion.receipt as any,f.quality.receipt.receiptSha256)).rejects.toThrow('CLAIM_REQUIRED');
    await claimLearnerAudioTail(token);
    await expect(claimLearnerAudioTail(token)).rejects.toThrow('EEXIST');
    mocks.repair.mockResolvedValue({originalTtsSha256:f.args.reference.failedTtsRecordSha256,
      physicalTtsRequestId:`${f.plan.segments[2].ttsRequestId}.repair1`,physicalAsrRequestId:`${f.plan.segments[2].asrRequestId}.repair1`});
    const receipt=await repairLearnerAudioTail(token,f.input,f.completion.receipt as any,f.quality.receipt.receiptSha256);
    expect(mocks.repair).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ttsRequestId:f.plan.segments[2].ttsRequestId,
      asrRequestId:f.plan.segments[2].asrRequestId,expectedOriginalAudioSha256:null}));
    expect(receipt).toMatchObject({reusedSegmentCount:2,newReviews:0,newSearches:0,newAgentSessions:0});
    expect(fetch).not.toHaveBeenCalled();
  });
  it.each(['prefix deleted','prefix ASR rejected','unknown changed','suffix dispatched','count changed'])('rejects %s before repair', async kind => {
    const f=await fixture();
    if(kind==='prefix deleted') f.records[0].tts=null;
    if(kind==='prefix ASR rejected') f.records[0].asr!.similarityBps=8400;
    if(kind==='unknown changed') f.records[2].tts!.state='failed';
    if(kind==='suffix dispatched') f.records[3].tts=f.records[0].tts;
    if(kind==='count changed') f.args.reference.completedSegmentCount=1;
    expect(()=>assertLearnerAudioTailProgress(f.args.reference,f.plan,f.records)).toThrow('SAVED_STAGE_LEARNER_AUDIO_TAIL_');
    expect(mocks.repair).not.toHaveBeenCalled();
  });
  it('rejects a changed cached quality pass or consumed review claim', async()=>{
    const f=await fixture(); f.args.reference.priorReviewClaimSha256='f'.repeat(64);
    await expect(prepareLearnerAudioTail(f.args)).rejects.toThrow('CONSUMED_REVIEW_CLAIM_CHANGED');
    const other=await fixture(); other.args.reference.qualityReceiptSha256='e'.repeat(64);
    await expect(prepareLearnerAudioTail(other.args)).rejects.toThrow('CACHED_QUALITY_PASS_CHANGED');
    expect(mocks.repair).not.toHaveBeenCalled();
  });
  it('rechecks saved records and the exact derived snapshot after claiming',async()=>{
    const f=await fixture();const token=await prepareLearnerAudioTail(f.args);await claimLearnerAudioTail(token);
    const changed=structuredClone(f.input);changed.scenes[0].actions[0].text='changed';
    await expect(repairLearnerAudioTail(token,changed,f.completion.receipt as any,f.quality.receipt.receiptSha256)).rejects.toThrow('EXECUTION_CHANGED');
    mocks.tts.delete(f.plan.segments[0].ttsRequestId);
    await expect(repairLearnerAudioTail(token,f.input,f.completion.receipt as any,f.quality.receipt.receiptSha256)).rejects.toThrow('SAVED_SEGMENT_CHANGED');
    expect(mocks.repair).not.toHaveBeenCalled();
  });
});
