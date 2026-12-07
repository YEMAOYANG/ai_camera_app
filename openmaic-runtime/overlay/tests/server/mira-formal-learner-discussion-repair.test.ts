import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FormalQualityInput, FormalQualityResult } from '@/lib/server/mira-formal-teaching-quality';
import { qualitySha, qualitySnapshot } from '@/lib/server/mira-formal-quality-contract';
import { repairFormalLearnerDiscussions, type LearnerDiscussionResponseRecovery } from '@/lib/server/mira-formal-learner-discussion-repair';
const mocks = vi.hoisted(() => ({ paid: vi.fn() }));
vi.mock('@/lib/server/mira-paid-budget', () => ({ paidBudgetContext: { getStore: mocks.paid } }));
vi.mock('@/lib/server/mira-courseware-provider', () => ({ MIRA_COURSEWARE_PROVIDER_SCHEMA: 'mira.openmaic.courseware-provider-call.v1', executeMiraCoursewareProvider: vi.fn() }));
const context = { sourceSnapshotSha256: 'a'.repeat(64), authorizationId: 'b'.repeat(64), repairReference: 'c'.repeat(64) };
function input(): FormalQualityInput {
  return { stage: { id: 'stage-test', name: '分数课堂', generatedAgentConfigs: [{ id: 'teacher', role: 'teacher' }] },
    sessionId: 'test-session', ownerId: 'test-owner', gradeBoundary: { gradeCode: 'primary_6' },
    selectionPlan: { planSha256: 'd'.repeat(64), primaryMethod: 'feynman-learning' }, teachingBrief: { objective: '理解分数' },
    scenes: ['p1','p2','p4','p3','p5','p6','p7','p8'].map((id,i) => ({
      id: `scene-${id}`, title: id, order: i, type: ['p3','p5'].includes(id) ? 'interactive' : ['p6','p7'].includes(id) ? 'quiz' : 'slide',
      content: { type: 'slide', html: `<p>${id} immutable</p>`, questions: ['p6','p7'].includes(id) ? [{ id: `${id}-q1` },{ id: `${id}-q2` }] : [] },
      actions: Array.from({length: i < 4 ? 5 : 4}, (_,j) => ({ id: `${id}-speech-${j}`,type: 'speech',text: `${id} original narration ${j}` })),
    })),
  } as unknown as FormalQualityInput;
}
function rejection(i: FormalQualityInput): FormalQualityResult {
  return { status: 'needs_revision', snapshotSha256: qualitySha(qualitySnapshot(i.stage,i.scenes)), issues: [{ sceneId: 'scene-p3',
    problem: 'Feynman requires real learner explanation before revealing the rule and an opportunity to explain again.', repair: 'Add real learner discussion.' }] };
}
function generated(i: FormalQualityInput) {
  return { insertions: ['scene-p1','scene-p8'].map((sceneId,j) => ({ sceneId,
    afterActionCount: i.scenes.find(s => s.id === sceneId)!.actions!.length,
    action: {id:`learner-${j}`,type:'discussion',agentId:'teacher',topic:'请你说说自己的想法',
      prompt:'请老师请这位同学用自己的话说一说自己的想法。请老师问完后等这位同学通过课堂输入（文字或语音）回答，不要替他回答，也不要提前说出答案或换算规则；AI同学不能代替这位同学回答。'},
  })) };
}
describe('one frozen classroom learner explanation repair', () => {
  let cacheRoot: string;
  beforeEach(async () => { cacheRoot = await mkdtemp(join(tmpdir(),'learner-repair-'));
    mocks.paid.mockReturnValue({ namespace:'test-session:completion',binding:{authorizationId:context.authorizationId,required:true} }); });
  afterEach(async () => { await rm(cacheRoot,{recursive:true,force:true}); });
  function provider(i: FormalQualityInput) { return vi.fn(async (request: unknown) => {
    const r = request as Record<string,unknown>;
    return {schemaVersion:'mira.openmaic.courseware-provider-call.v1' as const,requestId:String(r.requestId),phase:String(r.phase),content:JSON.stringify(generated(i)),
      providerRequestIdHash:'e'.repeat(64),inputTokens:100,outputTokens:40,billingEvidence:'reported' as const}; }); }
  it('appends only two AI actions while preserving games, all existing actions, 36 speech segments and four questions', async () => {
    const i=input(), original=structuredClone(i), p=provider(i);
    const output=await repairFormalLearnerDiscussions(i,rejection(i),context,{provider:p,cacheRoot});
    expect(i).toEqual(original);
    for(const scene of output.scenes) {
      const old=i.scenes.find(s=>s.id===scene.id)!;
      expect(scene.content).toEqual(old.content);
      expect(scene.actions!.slice(0,old.actions!.length)).toEqual(old.actions);
      expect(scene.actions!.length-old.actions!.length).toBe(['scene-p1','scene-p8'].includes(scene.id)?1:0);
    }
    expect(output.scenes.flatMap(s=>s.actions!).filter(a=>a.type==='speech')).toHaveLength(36);
    expect(output.receipt.inputSnapshotSha256).toBe(rejection(i).snapshotSha256);
    expect(output.receipt.outputSnapshotSha256).not.toBe(output.receipt.inputSnapshotSha256);
    const {receiptSha256,...unsigned}=output.receipt;expect(receiptSha256).toBe(qualitySha(unsigned));
    expect(p.mock.calls[0][0]).toMatchObject({phase:'learner_discussion_repair'});
  });
  it('reuses only a complete matching audit without a second paid call', async () => {
    const i=input(),p=provider(i);const first=await repairFormalLearnerDiscussions(i,rejection(i),context,{provider:p,cacheRoot});
    expect(await repairFormalLearnerDiscussions(i,rejection(i),context,{provider:p,cacheRoot})).toEqual(first);expect(p).toHaveBeenCalledTimes(1);
  });
  it('keeps the same repair identity when later review reads change only accounting metadata', async () => {
    const i=input(),p=provider(i),r=rejection(i);
    const first=await repairFormalLearnerDiscussions(i,{...r,remainingReviewAttempts:2},context,{provider:p,cacheRoot});
    const next=await repairFormalLearnerDiscussions(i,{...r,remainingReviewAttempts:null,reviewAttemptLimitEnabled:false},context,{provider:p,cacheRoot});
    expect(next).toEqual(first);expect(p).toHaveBeenCalledTimes(1);
  });
  it.each(['snapshot','method','teacher','order','existing-discussion','unrelated-rejection','paid-namespace','paid-authorization'])('rejects %s before dispatch',async scenario=>{
    const i=input(), r=rejection(i),p=provider(i);
    if(scenario==='snapshot')r.snapshotSha256='f'.repeat(64);
    if(scenario==='method')i.selectionPlan.primaryMethod='workshop-style';
    if(scenario==='teacher')i.stage.generatedAgentConfigs=[];
    if(scenario==='order')i.scenes[0].order=10;
    if(scenario==='existing-discussion')i.scenes[0].actions!.push({id:'existing',type:'discussion',topic:'already here'});
    if(scenario==='unrelated-rejection')r.issues[0].problem='Missing fraction math';
    if(scenario==='paid-namespace')mocks.paid.mockReturnValue({namespace:'other',binding:{authorizationId:context.authorizationId,required:true}});
    if(scenario==='paid-authorization')mocks.paid.mockReturnValue({namespace:'test-session:completion',binding:{authorizationId:'f'.repeat(64),required:true}});
    await expect(repairFormalLearnerDiscussions(i,r,context,{provider:p,cacheRoot})).rejects.toThrow();expect(p).not.toHaveBeenCalled();
  });
  it.each(['peer','position','extra-field','missing-real-learner','duplicate-id'])('preserves malformed %s response then refuses a retry',async scenario=>{
    const i=input(),p=provider(i),g=generated(i);
    if(scenario==='peer')g.insertions[0].action.agentId='peer-lele';
    if(scenario==='position')g.insertions[0].afterActionCount=0;
    if(scenario==='extra-field')Object.assign(g.insertions[0],{html:'rewritten'});
    if(scenario==='missing-real-learner')g.insertions[0].action.prompt='请乐乐说说自己的答案，给全班同学讲清楚，这是一个小组讨论，请教师先示范。';
    if(scenario==='duplicate-id')g.insertions[0].action.id=i.scenes[0].actions![0].id;
    p.mockImplementation(async(request)=>({...await provider(i)(request),content:JSON.stringify(g)}));
    await expect(repairFormalLearnerDiscussions(i,rejection(i),context,{provider:p,cacheRoot})).rejects.toThrow();
    await expect(repairFormalLearnerDiscussions(i,rejection(i),context,{provider:p,cacheRoot})).rejects.toThrow('PRIOR_DISPATCH');expect(p).toHaveBeenCalledTimes(1);
    const folder=join(cacheRoot,(await readdir(cacheRoot))[0]);expect(await readdir(folder)).toContain('provider-response.json');expect(await readdir(folder)).toContain('failure.json');
  });
  it('retains an ambiguous Provider failure and never automatically retries',async()=>{
    const i=input(),p=vi.fn().mockRejectedValue(new Error('transport timeout'));
    await expect(repairFormalLearnerDiscussions(i,rejection(i),context,{provider:p,cacheRoot})).rejects.toThrow('transport timeout');
    await expect(repairFormalLearnerDiscussions(i,rejection(i),context,{provider:p,cacheRoot})).rejects.toThrow('PRIOR_DISPATCH');expect(p).toHaveBeenCalledTimes(1);
  });
  it.each([
    ['missing', undefined, 'deepseek-v4.1-flash-candidate-v1'],
    ['legacy-server', 'deepseek-v4-pro-flash-v1', 'deepseek-v4.1-flash-candidate-v1'],
    ['candidate-server', 'deepseek-v4.1-flash-candidate-v1', undefined],
  ])('rejects a %s selector mismatch before creating a dispatch claim', async (_case, selected, inputPolicy) => {
    const previous = process.env.MIRA_OPENMAIC_STRUCTURED_SCENE_POLICY;
    try {
      if (selected === undefined) delete process.env.MIRA_OPENMAIC_STRUCTURED_SCENE_POLICY;
      else process.env.MIRA_OPENMAIC_STRUCTURED_SCENE_POLICY = selected;
      const i = input(), p = provider(i);
      if (inputPolicy !== undefined) i.modelPolicyId = inputPolicy as FormalQualityInput['modelPolicyId'];
      await expect(repairFormalLearnerDiscussions(i, rejection(i), context, { provider: p, cacheRoot }))
        .rejects.toThrow('FORMAL_LEARNER_DISCUSSION_REPAIR_MODEL_POLICY_MISMATCH');
      expect(p).not.toHaveBeenCalled();
      expect(await readdir(cacheRoot)).toEqual([]);
    } finally {
      if (previous === undefined) delete process.env.MIRA_OPENMAIC_STRUCTURED_SCENE_POLICY;
      else process.env.MIRA_OPENMAIC_STRUCTURED_SCENE_POLICY = previous;
    }
  });
  it('binds a selected candidate repair receipt to the current Flash model and frozen input', async () => {
    const previous = process.env.MIRA_OPENMAIC_STRUCTURED_SCENE_POLICY;
    try {
      process.env.MIRA_OPENMAIC_STRUCTURED_SCENE_POLICY = 'deepseek-v4.1-flash-candidate-v1';
      const i = input(); i.modelPolicyId = 'deepseek-v4.1-flash-candidate-v1';
      const p = provider(i), result = await repairFormalLearnerDiscussions(i, rejection(i), context, { provider: p, cacheRoot });
      expect(result.receipt.modelId).toBe('deepseek-flash');
      expect(result.receipt.frozenContextSha256).toBe(qualitySha({ gradeBoundary: i.gradeBoundary,
        selectionPlan: i.selectionPlan, teachingBrief: i.teachingBrief, modelPolicyId: i.modelPolicyId }));
      expect(JSON.parse(String((p.mock.calls[0][0] as Record<string, unknown>).userPrompt)).modelPolicyId).toBe(i.modelPolicyId);
    } finally {
      if (previous === undefined) delete process.env.MIRA_OPENMAIC_STRUCTURED_SCENE_POLICY;
      else process.env.MIRA_OPENMAIC_STRUCTURED_SCENE_POLICY = previous;
    }
  });
  it('allows only one concurrent dispatch',async()=>{
    const i=input(),p=provider(i);const r=await Promise.allSettled([0,1].map(()=>repairFormalLearnerDiscussions(i,rejection(i),context,{provider:p,cacheRoot})));
    expect(r.filter(x=>x.status==='fulfilled')).toHaveLength(1);expect(p).toHaveBeenCalledTimes(1);
  });
  it('rejects a cached output mutation without calling the Provider',async()=>{
    const i=input(),p=provider(i);await repairFormalLearnerDiscussions(i,rejection(i),context,{provider:p,cacheRoot});
    const path=join(cacheRoot,(await readdir(cacheRoot))[0],'completion.json');const d=JSON.parse(await readFile(path,'utf8'));d.scenes[3].content.html='different game';await writeFile(path,JSON.stringify(d));
    await expect(repairFormalLearnerDiscussions(i,rejection(i),context,{provider:p,cacheRoot})).rejects.toThrow('CACHED_OUTPUT_CHANGED');expect(p).toHaveBeenCalledTimes(1);
  });

  const sourceFiles = { inputSha256:'input.json',requestSha256:'request.json',dispatchClaimSha256:'dispatch.claim',
    rejectedReviewSha256:'rejected-review.json',providerResponseSha256:'provider-response.json',failureSha256:'failure.json' };
  async function seedPriorActionRejection() {
    const i=input(),p=provider(i);
    // Model the old validator rejecting an already archived, fully returned
    // Provider response. This is isolated fixture construction, not recovery.
    const original=await repairFormalLearnerDiscussions(i,rejection(i),context,{provider:p,cacheRoot});
    const folder=join(cacheRoot,(await readdir(cacheRoot))[0]);
    await rm(join(folder,'completion.json'));
    const claim=JSON.parse(await readFile(join(folder,'dispatch.claim'),'utf8'));
    const {authorizationId:_authorizationId,namespace:_namespace,repairReference:_repairReference,startedAt,...identity}=claim;
    await writeFile(join(folder,'failure.json'),JSON.stringify({...identity,failedAt:startedAt+1,error:'FORMAL_LEARNER_DISCUSSION_REPAIR_ACTION_INVALID',retryAllowed:false}));
    const bytes:Record<string,string>={},hashes:Record<string,string>={};
    for(const [key,file] of Object.entries(sourceFiles)) { bytes[file]=await readFile(join(folder,file),'utf8');hashes[key]=qualitySha(JSON.parse(bytes[file])); }
    p.mockClear();
    return {i,p,folder,original,bytes,hashes:hashes as unknown as LearnerDiscussionResponseRecovery};
  }
  it('accepts explicit classroom input and waiting without requiring magic words for the real learner',async()=>{
    const i=input(),p=provider(i);expect(generated(i).insertions[0].action.prompt).not.toMatch(/真实|屏幕前/);
    const result=await repairFormalLearnerDiscussions(i,rejection(i),context,{provider:p,cacheRoot});
    expect(result.receipt.insertions[0].action.prompt).toBe(generated(i).insertions[0].action.prompt);
  });
  it('recovers an unchanged paid response without any Provider dispatch and retains the entire failure record',async()=>{
    const f=await seedPriorActionRejection();
    const result=await repairFormalLearnerDiscussions(f.i,rejection(f.i),context,{provider:f.p,cacheRoot,cachedResponseOnly:f.hashes});
    expect(result).toEqual(f.original);expect(f.p).not.toHaveBeenCalled();
    for(const [file,bytes] of Object.entries(f.bytes))expect(await readFile(join(f.folder,file),'utf8')).toBe(bytes);
    const audit=JSON.parse(await readFile(join(f.folder,'response-recovery.json'),'utf8'));
    expect(audit).toMatchObject({providerCalls:0,status:'completed',sourceHashes:f.hashes,completionReceiptSha256:result.receipt.receiptSha256});
    expect(await repairFormalLearnerDiscussions(f.i,rejection(f.i),context,{provider:f.p,cacheRoot,cachedResponseOnly:f.hashes})).toEqual(result);
    expect(f.p).not.toHaveBeenCalled();
  });
  it('never treats a saved response as automatic permission to retry or recover',async()=>{
    const f=await seedPriorActionRejection();
    await expect(repairFormalLearnerDiscussions(f.i,rejection(f.i),context,{provider:f.p,cacheRoot})).rejects.toThrow('PRIOR_DISPATCH');
    expect(f.p).not.toHaveBeenCalled();expect(await readdir(f.folder)).not.toContain('response-recovery.claim');
  });
  it.each(Object.keys(sourceFiles))('rejects recovery when the frozen %s changes',async key=>{
    const f=await seedPriorActionRejection();const hashes={...f.hashes,[key]:'f'.repeat(64)};
    await expect(repairFormalLearnerDiscussions(f.i,rejection(f.i),context,{provider:f.p,cacheRoot,cachedResponseOnly:hashes})).rejects.toThrow('RESPONSE_RECOVERY_SOURCE_CHANGED');
    expect(f.p).not.toHaveBeenCalled();expect(await readdir(f.folder)).not.toContain('response-recovery.claim');
  });
  it('refuses an ambiguous transport failure even when all supplied hashes match',async()=>{
    const f=await seedPriorActionRejection();const failure=JSON.parse(f.bytes['failure.json']);failure.error='transport timeout';
    await writeFile(join(f.folder,'failure.json'),JSON.stringify(failure));f.hashes.failureSha256=qualitySha(failure);
    await expect(repairFormalLearnerDiscussions(f.i,rejection(f.i),context,{provider:f.p,cacheRoot,cachedResponseOnly:f.hashes})).rejects.toThrow('RESPONSE_RECOVERY_IDENTITY_INVALID');
    expect(f.p).not.toHaveBeenCalled();
  });
  it('rejects a self-rehashed response with the wrong Provider request identity',async()=>{
    const f=await seedPriorActionRejection();const response=JSON.parse(f.bytes['provider-response.json']);response.requestId='another-request';
    await writeFile(join(f.folder,'provider-response.json'),JSON.stringify(response));f.hashes.providerResponseSha256=qualitySha(response);
    await expect(repairFormalLearnerDiscussions(f.i,rejection(f.i),context,{provider:f.p,cacheRoot,cachedResponseOnly:f.hashes})).rejects.toThrow('RESPONSE_RECOVERY_IDENTITY_INVALID');
    expect(f.p).not.toHaveBeenCalled();
  });
  it('fails closed on concurrent recovery without a Provider fallback',async()=>{
    const f=await seedPriorActionRejection();
    const outcomes=await Promise.allSettled([0,1].map(()=>repairFormalLearnerDiscussions(f.i,rejection(f.i),context,{provider:f.p,cacheRoot,cachedResponseOnly:f.hashes})));
    expect(outcomes.filter(r=>r.status==='fulfilled')).toHaveLength(1);expect(f.p).not.toHaveBeenCalled();
  });
  it('rejects a recovery cache missing its separate immutable recovery audit',async()=>{
    const f=await seedPriorActionRejection();await repairFormalLearnerDiscussions(f.i,rejection(f.i),context,{provider:f.p,cacheRoot,cachedResponseOnly:f.hashes});
    await rm(join(f.folder,'response-recovery.json'));
    await expect(repairFormalLearnerDiscussions(f.i,rejection(f.i),context,{provider:f.p,cacheRoot,cachedResponseOnly:f.hashes})).rejects.toThrow('RESPONSE_RECOVERY_AUDIT_INVALID');
    expect(f.p).not.toHaveBeenCalled();
  });
  it.each(['no-input','no-wait','ai-answer'])('rejects an invitation lacking a real %s contract',async scenario=>{
    const i=input(),p=provider(i),g=generated(i);
    const prompt=g.insertions[0].action.prompt;
    g.insertions[0].action.prompt=scenario==='no-input'?prompt.replace('课堂输入','课本内容'):
      scenario==='no-wait'?prompt.replace('等这位同学','请这位同学'):prompt.replace('AI同学不能代替这位同学回答','AI同学先替这位同学回答');
    p.mockImplementation(async(request)=>({...await provider(i)(request),content:JSON.stringify(g)}));
    await expect(repairFormalLearnerDiscussions(i,rejection(i),context,{provider:p,cacheRoot})).rejects.toThrow('ACTION_INVALID');
  });
});
