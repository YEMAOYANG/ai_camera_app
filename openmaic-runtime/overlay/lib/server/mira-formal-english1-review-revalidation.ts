import { readCourseStorageFile as readFile } from './course-storage-registry';
/** Re-parse one preserved English1 reply after the wire evidence bound is aligned. */
import { createHash } from 'node:crypto';
import { open, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { qualitySha, qualitySnapshot } from './mira-formal-quality-contract';
import { finalizeFormalQualityResponse, type FormalQualityInput } from './mira-formal-teaching-quality';
import { formalAdaptiveSkillSelectionInput, type prepareMiraFormalSavedStageRecovery } from './mira-formal-professional-classroom';
import { parseFormalCoursewareSpec } from './mira-formal-compiled-classroom';
import { formalPlayfulContext, MIRA_FORMAL_PLAYFUL_REVIEW_VERSION } from './mira-formal-playful-policy';
import { readBrowserRecheckBudget } from './mira-formal-browser-recheck';
import { acquireFormalQualityLock } from './mira-formal-quality-lock';
import { writeJsonFileAtomic } from './classroom-storage';
import type { InteractionDesignContext } from './mira-formal-interaction-design';

const TARGET='278de60ab4580431b84b6b8fe656a82cc25b4b8409871857a8217f172ece6983';
const REVIEW='550b7f32a490d9374d2291c2de3077712d1e491819c1e771e03b0ec2aa9b382b';
const PREFIX=TARGET+'-predispatch-1356e0162f945f506ee93d1727a4009c4a72666fc4e11f49a9601cc25c7afd92';
const AUTH='d8eca649c6be4ccb5d19b8422b1333253d76bef3ef0b555b7027efb6471f74fc';
const bytesSha=(b:Buffer)=>createHash('sha256').update(b).digest('hex');
const json=async(p:string)=>JSON.parse(await readFile(p,'utf8'));
function check(v:unknown):asserts v {if(!v)throw new Error('SAVED_ENGLISH1_REVIEW_REVALIDATION_NOT_PROVEN');}
type Args={root:string;recoveryFolder:string;evidencePath:string;
  input:Parameters<typeof prepareMiraFormalSavedStageRecovery>[0];
  prepared:Awaited<ReturnType<typeof prepareMiraFormalSavedStageRecovery>>};
const originals=new WeakMap<object,Args>();

export async function prepareEnglish1ReviewRevalidation(args:Args) {
  const {root,input,prepared,recoveryFolder}=args;
  const evidence=await json(args.evidencePath);
  check(evidence.schemaVersion==='mira.english1.saved-quality-response-revalidation.v1'
    &&evidence.jobId==='omformal_35329ccda267db6155963636'&&evidence.authorizationId===AUTH
    &&qualitySha(input)==='ec788e0b8393230e870a2f221cfe1329d1b40263ab814485c9d8b1671f6c414e'
    &&qualitySha(qualitySnapshot(prepared.stage,prepared.scenes))===TARGET);
  const folder=join(root,'data/formal-quality-reviews',REVIEW);
  const all=await readdir(folder);
  check(!all.includes(TARGET+'.json')&&!all.some(f=>f.startsWith(TARGET+'-local-revalidation'))
    &&!(await readdir(recoveryFolder)).includes('completion.json'));
  const raw=await readFile(join(folder,PREFIX+'-provider.json'));
  check(bytesSha(raw)==='b820d569bc564c65ca6faaef62c06e22981cf2015e8f8d1903087b9613cbb690'
    &&evidence.providerResponseSha256===bytesSha(raw));
  const response=JSON.parse(raw.toString()),storedInput=await json(join(folder,PREFIX+'-input.json'));
  const observations=await json(join(folder,PREFIX+'-browser.json')),visual=await json(join(folder,PREFIX+'-visual.json'));
  const attempts=await json(join(folder,'attempts.json'));
  check(qualitySha(attempts)===evidence.priorAttemptsSha256&&qualitySha(observations)===evidence.browserSha256
    &&qualitySha(visual)===evidence.visualSha256&&qualitySha(storedInput)===evidence.inputSha256
    &&attempts.filter((a:any)=>a.artifactPrefix===PREFIX&&a.status==='failed').length===1);
  const claim=await readFile(join(recoveryFolder,`complete-${TARGET}-visual-predispatch.claim`));
  check(bytesSha(claim)===evidence.priorClaimSha256
    &&evidence.failureLog.trim().endsWith('FORMAL_QUALITY_EVIDENCE_ID_INVALID')
    &&bytesSha(Buffer.from(evidence.failureLog))===evidence.failureLogSha256);
  const spec=parseFormalCoursewareSpec(input),frozen=formalAdaptiveSkillSelectionInput(input);
  check(qualitySha(storedInput.teachingBrief)===qualitySha(frozen.teachingBrief)
    &&qualitySha(storedInput.gradeBoundary)===qualitySha(frozen.gradeBoundary)
    &&qualitySha(storedInput.snapshot)===TARGET&&storedInput.ownerId===prepared.ownerId
    &&storedInput.sessionId===prepared.sessionId&&storedInput.stageId===prepared.stage.id);
  const qualityInput:FormalQualityInput={stage:prepared.stage,scenes:prepared.scenes,ownerId:prepared.ownerId,
    sessionId:prepared.sessionId,gradeBoundary:storedInput.gradeBoundary,teachingBrief:storedInput.teachingBrief,
    selectionPlan:storedInput.selectionPlan,difficultyPolicy:storedInput.teachingBrief.difficultyPolicy,
    playfulLearning:formalPlayfulContext(input.professionalCreationPolicy,spec),
    interactionDesign:{policy:(input.professionalCreationPolicy as {interactionDesignPolicy:InteractionDesignContext['policy']}).interactionDesignPolicy,
      independentQuestionIds:spec.independent.map(q=>q.id)}};
  const identity={ownerId:prepared.ownerId,sessionId:prepared.sessionId,stageId:prepared.stage.id,
    gradeBoundarySha256:qualitySha(qualityInput.gradeBoundary),teachingBriefSha256:qualitySha(qualityInput.teachingBrief),
    selectionPlanSha256:qualityInput.selectionPlan.planSha256,interactionDesignContextSha256:qualitySha(qualityInput.interactionDesign),
    playfulContextSha256:qualitySha(qualityInput.playfulLearning),difficultyPolicySha256:qualitySha(qualityInput.difficultyPolicy)};
  check(qualitySha(identity)===REVIEW&&response.requestId===`quality-${qualitySha({...identity,snapshotSha256:TARGET})}`
    &&response.phase==='verification_after_repair'&&response.billingEvidence==='reported'
    &&response.providerRequestIdHash==='3359f77f16846de1554320caaf7f288187d9bbba14f4b13da0941d9a64ca782a');
  const row=evidence.providerReservation;
  check(row.id==='8a7153a3449ecc8b2bdb03977ecf88bf2163be26a1dad54989aca2025496f2b5'
    &&row.authorization_id===AUTH&&row.state==='settled'
    &&JSON.parse(row.actual_units_json).input_tokens===response.inputTokens
    &&JSON.parse(row.actual_units_json).output_tokens===response.outputTokens);
  const budget=await readBrowserRecheckBudget(AUTH);
  check(budget.authorizationId===AUTH&&budget.purpose==='production'&&budget.unsettledReservationCount===0
    &&budget.latestProviderDispatchAt===row.dispatched_at);
  const result=finalizeFormalQualityResponse(qualityInput,response,observations,visual);
  check(result.status==='passed'&&result.receipt&&result.interactionDesign);
  const stored={...result,reviewPromptVersion:MIRA_FORMAL_PLAYFUL_REVIEW_VERSION,playfulContextSha256:identity.playfulContextSha256};
  const audit={schemaVersion:evidence.schemaVersion,sourceArtifactPrefix:PREFIX,snapshotSha256:TARGET,
    evidenceSha256:qualitySha(evidence),sourceResponseSha256:bytesSha(raw),priorAttemptsSha256:qualitySha(attempts),
    kind:'local_response_revalidation',newProviderCalls:0,originalProviderRequestId:response.requestId,
    resultSha256:qualitySha(stored),qualityReceiptSha256:result.receipt.receiptSha256,
    reason:'Align the ID wire-format bound with the existing 30-source-quote bound; preserve all original evidence and judgments.'};
  const proof={audit,auditSha256:qualitySha(audit),stored,folder,attempts};originals.set(proof,args);return proof;
}

/** Caller owns the saved-stage lock; the quality lock guards append + canonical receipt. */
export async function commitEnglish1ReviewRevalidation(proof:Awaited<ReturnType<typeof prepareEnglish1ReviewRevalidation>>) {
  const args=originals.get(proof);check(args);
  const lease=await acquireFormalQualityLock(join(proof.folder,'review.lock'));
  try {
    const current=await prepareEnglish1ReviewRevalidation(args);check(current.auditSha256===proof.auditSha256);
    const claim=await open(join(args.recoveryFolder,`complete-${TARGET}-local-response-revalidation.claim`),'wx',0o600);
    try{await claim.writeFile(JSON.stringify({...proof.audit,auditSha256:proof.auditSha256,createdAt:new Date().toISOString(),pid:process.pid}));await claim.sync();}finally{await claim.close();}
    const prefix=TARGET+'-local-revalidation-'+proof.auditSha256;
    const auditFile=await open(join(proof.folder,prefix+'-audit.json'),'wx',0o600);
    try{await auditFile.writeFile(JSON.stringify({...proof.audit,auditSha256:proof.auditSha256}));await auditFile.sync();}finally{await auditFile.close();}
    await writeJsonFileAtomic(join(proof.folder,prefix+'.json'),proof.stored);
    await writeJsonFileAtomic(join(proof.folder,'attempts.json'),[...proof.attempts,{snapshotSha256:TARGET,status:'passed',
      startedAt:Date.now(),kind:'local_response_revalidation',artifactPrefix:prefix,revalidationAuditSha256:proof.auditSha256,
      sourceArtifactPrefix:PREFIX,sourceResponseSha256:proof.audit.sourceResponseSha256}]);
    const canonical=await open(join(proof.folder,TARGET+'.json'),'wx',0o600);
    try{await canonical.writeFile(JSON.stringify(proof.stored));await canonical.sync();}finally{await canonical.close();}
  } finally {await lease.release();}
}
