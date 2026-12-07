/** Local operator command: inspect -> complete. Never starts an Agent or search.
 * Failed source bytes and the terminal session stay in the recovery audit.
 * A completion consumes the original session's existing quality budget unless
 * its frozen snapshot has a separately recorded one-review operator grant.
 */
import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { qualitySha, qualitySnapshot, QUALITY_VIEWPORTS } from '../lib/server/mira-formal-quality-contract';
import { prepareMiraFormalSavedStageRecovery, recoverMiraFormalSavedStage,
  formalAdaptiveSkillSelectionInput } from '../lib/server/mira-formal-professional-classroom';
import { inspectFormalScene } from '../lib/server/mira-formal-scene-inspector';
import { parseFormalCoursewareSpec } from '../lib/server/mira-formal-compiled-classroom';
import { isMiraInteractionCreationPolicy } from '../lib/server/mira-formal-generation-policy';
import { assertMiraFormalSelectionInput } from '../lib/server/mira-formal-skill-selection';
import type { InteractionDesignContext } from '../lib/server/mira-formal-interaction-design';
import { savedStageInspectionPlanner } from './formal-saved-stage-inspection';
import { prepareLearnerAudioTail, claimLearnerAudioTail, type ValidatedLearnerAudioTail } from '../lib/server/mira-formal-learner-audio-tail';
import { claimLearnerDiscussionCompletion } from './formal-learner-discussion-completion-claim';
import { completionTailArgument, validateCompletionTailBudget,
  type ValidatedCompletionTailBudget } from '../lib/server/mira-formal-completion-tail-budget';
import { CLASSROOM_JOBS_DIR, writeJsonFileAtomic } from '../lib/server/classroom-storage';
import type { ClassroomGenerationJob } from '../lib/server/classroom-job-store';
import { assertMiraFormalAudioProviderReady, readMiraFormalAsrJob, readMiraFormalTtsJob, readMiraFormalTtsAsset,
  executeMiraFormalAsr, MIRA_ENGLISH_REPAIR_ASR_DIAGNOSTIC_POLICY,
  type MiraFormalAsrRequest } from '../lib/server/mira-formal-audio';
import { prepareMiraFormalSpeechText, prepareMiraFormalAsrComparisonText, miraFormalAudioClassroomContentSha256,
  normalizeMiraFormalAsrText, miraFormalAsrSimilarityBps, buildLifecycleSegments } from '../lib/server/mira-formal-audio-lifecycle';
import { acquireFormalQualityLock, type QualityLockLease } from '../lib/server/mira-formal-quality-lock';
import { repairMiraFormalAudioSegment, readMiraPronunciationRepairEvidence,
  readMiraEnglishPronunciationRepairEvidence, assertMiraEnglishPronunciationRepairResult,
  readMiraEnglishRepairAsrDiagnosticSource, diagnoseMiraEnglishRepairAsr,
  readMiraEnglishRepairAsrDiagnostic, readMiraEnglishLanguageRepairSource,
  repairMiraEnglishMixedLanguageAudio, readMiraEnglishLanguageRepairPromotion } from '../lib/server/mira-formal-audio-repair';
import { MIRA_FORMAL_MATH_TTS_PRONUNCIATION_POLICY, prepareMiraMathTtsPronunciation } from '../lib/server/mira-formal-math-pronunciation';
import type { FormalQualityReviewGrant } from '../lib/server/mira-formal-teaching-quality';
import { claimUnsentBrowserRecheck } from '../lib/server/mira-formal-browser-recheck';
import { proveVisualPredispatchRecovery, claimVisualPredispatchRecovery, withVisualPredispatchRecovery } from '../lib/server/mira-formal-visual-predispatch';
import { prepareEnglish1ReviewRevalidation, commitEnglish1ReviewRevalidation } from '../lib/server/mira-formal-english1-review-revalidation';
import { parsePaidBudget, withPaidBudget } from '../lib/server/mira-paid-budget';
import { revalidateSavedAsrComparison, readValidatedAsrComparison,
  normalizeAsrComparisonReferences, asrComparisonClaimSha256,
  type AsrComparisonReference } from '../lib/server/mira-formal-asr-revalidation';

const sha = (value: Buffer) => createHash('sha256').update(value).digest('hex');
let lease: QualityLockLease | undefined;

/** Read-only proof of the actual repair1 promotion, not a manifest retry flag. */
async function verifiedAudioRepair(value: unknown, prepared: Awaited<ReturnType<typeof prepareMiraFormalSavedStageRecovery>>) {
  const reference = value as {asrRequestId: string; receiptSha256: string; repairKind?: 'pronunciation1' | 'language1'};
  if (reference?.repairKind === 'language1') {
    if (Object.keys(reference).sort().join(',') !== 'asrRequestId,receiptSha256,repairKind' ||
        !/^formal_asr_[a-f0-9]{48}$/.test(reference.asrRequestId) || !/^[a-f0-9]{64}$/.test(reference.receiptSha256))
      throw new Error('SAVED_STAGE_LANGUAGE_REPAIR_REFERENCE_INVALID');
    const root=process.env.MIRA_FORMAL_AUDIO_DATA_DIR||path.join(process.cwd(),'data/formal-audio');
    const source=JSON.parse(await fs.readFile(path.join(root,'repairs',sha(Buffer.from(reference.asrRequestId)),'language1/source.json'),'utf8'));
    const original=source.originalTts;
    const action=prepared.scenes.find(scene=>scene.id===original?.sceneId)?.actions?.find(action=>action.id===original?.actionId);
    if(!action||action.type!=='speech'||original.classroomId!==prepared.stage.id||
        original.classroomContentSha256!==miraFormalAudioClassroomContentSha256(prepared.stage,prepared.scenes))
      throw new Error('SAVED_STAGE_LANGUAGE_REPAIR_SOURCE_INVALID');
    const verified=await readMiraEnglishLanguageRepairPromotion({asrRequestId:reference.asrRequestId,
      receiptSha256:reference.receiptSha256,classroomId:prepared.stage.id,
      text:prepareMiraFormalSpeechText(action.text.trim(),'english'),expectedOriginalAudioSha256:original.audioSha256});
    return {...reference,...verified};
  }
  const pronunciation = reference?.repairKind === 'pronunciation1';
  const kind = pronunciation ? 'pronunciation1' : 'repair1';
  if (!reference || Object.keys(reference).sort().join(',') !== (pronunciation ? 'asrRequestId,receiptSha256,repairKind' : 'asrRequestId,receiptSha256') ||
      !/^formal_asr_[a-f0-9]{48}$/.test(reference.asrRequestId) || !/^[a-f0-9]{64}$/.test(reference.receiptSha256))
    throw new Error('SAVED_STAGE_AUDIO_REPAIR_REFERENCE_INVALID');
  const root = process.env.MIRA_FORMAL_AUDIO_DATA_DIR || path.join(process.cwd(), 'data/formal-audio');
  const parentDirectory = path.join(root, 'repairs', sha(Buffer.from(reference.asrRequestId)));
  const directory = pronunciation ? path.join(parentDirectory, kind) : parentDirectory;
  const source = JSON.parse(await fs.readFile(path.join(directory, 'source.json'), 'utf8'));
  const journal = JSON.parse(await fs.readFile(path.join(directory, 'promotion.json'), 'utf8'));
  const originalTts = source.tts;
  const asrId = reference.asrRequestId;
  const ttsId = asrId.replace(/^formal_asr_/, 'formal_tts_');
  const scene = prepared.scenes.find(scene => scene.id === originalTts?.sceneId);
  const action = scene?.actions?.find(action => action.id === originalTts?.actionId);
  const englishPronunciation = !pronunciation && source.policy === 'mira-english-pronunciation-repair.v1';
  if ((!englishPronunciation && source.policy !== (pronunciation ? 'mira-math-pronunciation-repair.v1' : 'mira-single-narration-repair.v1')) ||
      Boolean(source.englishPronunciationRepair) !== englishPronunciation || (source.asrRequestId ?? source.asr?.requestId) !== asrId ||
      !originalTts || originalTts.requestId !== ttsId || originalTts.classroomId !== prepared.stage.id ||
      originalTts.classroomContentSha256 !== miraFormalAudioClassroomContentSha256(prepared.stage, prepared.scenes) ||
      !action || action.type !== 'speech' || 'operatorRepair' in originalTts ||
      qualitySha(journal) !== reference.receiptSha256)
    throw new Error('SAVED_STAGE_AUDIO_REPAIR_SOURCE_INVALID');
  const text = prepareMiraFormalSpeechText(action.text.trim(), originalTts.subject);
  const knownBadAsr = source.asr && source.asr.state === 'succeeded' && Number.isSafeInteger(source.asr.similarityBps) &&
    source.asr.similarityBps >= 0 && source.asr.similarityBps < 8500 && source.asr.ttsRequestId === ttsId &&
    source.asr.audioSha256 === originalTts.audioSha256 && originalTts.state === 'succeeded';
  const unknownOrFailedTts = !source.asr && ['failed', 'ambiguous'].includes(originalTts.state) && !originalTts.audioSha256;
  if (englishPronunciation) {
    if (!source.asr) throw new Error('SAVED_STAGE_ENGLISH_PRONUNCIATION_SOURCE_MISSING');
    const evidence = await readMiraEnglishPronunciationRepairEvidence({asrRequestId: asrId,
      tts: originalTts, asr: source.asr, text});
    if (qualitySha(evidence) !== qualitySha(source.englishPronunciationRepair))
      throw new Error('SAVED_STAGE_ENGLISH_PRONUNCIATION_SOURCE_CHANGED');
  }
  if ((!knownBadAsr && !unknownOrFailedTts && !englishPronunciation) || originalTts.textSha256 !== sha(Buffer.from(text)))
    throw new Error('SAVED_STAGE_AUDIO_REPAIR_ORIGINAL_NOT_REJECTED');
  if (pronunciation) {
    const evidence = await readMiraPronunciationRepairEvidence({asrRequestId: asrId, tts: originalTts,
      asr: source.asr, text, expected: {
        failedRepairTtsSha256: source.pronunciationRepair?.failedRepairTtsSha256,
        failedRepairAsrSha256: source.pronunciationRepair?.failedRepairAsrSha256,
      }});
    if (qualitySha(evidence) !== qualitySha(source.pronunciationRepair))
      throw new Error('SAVED_STAGE_PRONUNCIATION_REPAIR_SOURCE_CHANGED');
  }
  const diagnosticReceiptSha256 = journal.englishRepairAsrDiagnosticReceiptSha256;
  if (diagnosticReceiptSha256 !== undefined && ((!englishPronunciation &&
      !(knownBadAsr && !pronunciation && originalTts.subject === 'english' && source.policy === 'mira-single-narration-repair.v1')) ||
      typeof diagnosticReceiptSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(diagnosticReceiptSha256)))
    throw new Error('SAVED_STAGE_ENGLISH_DIAGNOSTIC_REFERENCE_INVALID');
  const diagnostic = diagnosticReceiptSha256 ? await readMiraEnglishRepairAsrDiagnostic({
    asrRequestId: asrId, classroomId: prepared.stage.id, text,
    expectedOriginalAudioSha256: originalTts.audioSha256!, receiptSha256: diagnosticReceiptSha256,
  }) : undefined;
  const tts = await readMiraFormalTtsJob(`${ttsId}.${kind}`);
  const asr = diagnostic?.asr ?? await readMiraFormalAsrJob(`${asrId}.${kind}`);
  const physicalAsrRequestId = `${asrId}.${kind}${diagnostic ? '.diagnostic1' : ''}`;
  if (!tts || !asr || tts.state !== 'succeeded' || asr.state !== 'succeeded' ||
      (diagnostic && qualitySha(diagnostic.tts) !== qualitySha(tts)) ||
      tts.requestId !== `${ttsId}.${kind}` || asr.requestId !== physicalAsrRequestId || asr.ttsRequestId !== tts.requestId ||
      tts.providerId !== 'qwen-tts' || tts.modelId !== 'qwen3-tts-flash' || tts.fallbackUsed !== false ||
      asr.providerId !== 'qwen-asr' || asr.modelId !== 'qwen3-asr-flash' || asr.fallbackUsed !== false ||
      !Number.isSafeInteger(asr.similarityBps) || (asr.similarityBps ?? 0) < 8500 || (asr.similarityBps ?? 0) > 10000 ||
      tts.audioSha256 !== asr.audioSha256)
    throw new Error('SAVED_STAGE_AUDIO_REPAIR_PHYSICAL_INCOMPLETE');
  if (pronunciation) {
    const spoken = prepareMiraMathTtsPronunciation(text);
    const proof = tts.providerPronunciation;
    if (!proof || proof.policyVersion !== MIRA_FORMAL_MATH_TTS_PRONUNCIATION_POLICY ||
        proof.sourceTextSha256 !== sha(Buffer.from(text)) || proof.textSha256 !== sha(Buffer.from(spoken)) ||
        proof.textSha256 === proof.sourceTextSha256 || proof.characters !== [...spoken].length ||
        !/^[a-f0-9]{64}$/.test(proof.providerBodySha256))
      throw new Error('SAVED_STAGE_PRONUNCIATION_PROVIDER_INPUT_NOT_PROVEN');
  }
  const keys = ['classroomId', 'classroomContentSha256', 'subject', 'teacherProfileId',
    'teacherProfileVersion', 'teacherProfileSha256', 'teacherGender', 'sceneId', 'sceneOrder', 'actionId', 'narrationSegmentId'] as const;
  if (keys.some(key => tts[key] !== originalTts[key] || asr[key] !== originalTts[key]))
    throw new Error('SAVED_STAGE_AUDIO_REPAIR_IDENTITY_CHANGED');
  const identity = Object.fromEntries(keys.map(key => [key, originalTts[key]]));
  const ttsRequest = {...identity, requestId: tts.requestId, text, textSha256: sha(Buffer.from(text))};
  const asrRequest = {...identity, requestId: asr.requestId, ttsRequestId: tts.requestId, audioSha256: tts.audioSha256};
  const physicalAsrRequest = diagnostic ? {logicalRequest: asrRequest, diagnosticProfile: {
    policyVersion: MIRA_ENGLISH_REPAIR_ASR_DIAGNOSTIC_POLICY,
    sourceEvidenceSha256: qualitySha(diagnostic.receipt.source),
  }} : asrRequest;
  if (tts.requestSha256 !== qualitySha(ttsRequest) || asr.requestSha256 !== qualitySha(physicalAsrRequest))
    throw new Error('SAVED_STAGE_AUDIO_REPAIR_REQUEST_CHANGED');
  const asset = await readMiraFormalTtsAsset(tts.requestId);
  const transcript = JSON.parse(await fs.readFile(path.join(root, 'transcripts', `${sha(Buffer.from(asr.requestId))}.json`), 'utf8'));
  const actual = prepareMiraFormalAsrComparisonText(transcript.transcript, tts.subject);
  if (qualitySha(asset.record) !== qualitySha(tts) || transcript.requestId !== asr.requestId ||
      transcript.audioSha256 !== asr.audioSha256 || transcript.transcriptSha256 !== asr.transcriptSha256 ||
      sha(Buffer.from(transcript.transcript)) !== asr.transcriptSha256 ||
      sha(Buffer.from(normalizeMiraFormalAsrText(actual))) !== asr.normalizedTranscriptSha256 ||
      miraFormalAsrSimilarityBps(prepareMiraFormalAsrComparisonText(text, tts.subject), actual) !== asr.similarityBps)
    throw new Error('SAVED_STAGE_AUDIO_REPAIR_MEDIA_CHANGED');
  await assertMiraEnglishPronunciationRepairResult({text, tts, asr});
  const audit = {policy: source.policy, originalTtsSha256: qualitySha(originalTts),
    originalAsrSha256: source.asr ? qualitySha(source.asr) : null, originalAudioSha256: source.asr?.audioSha256 ?? null,
    physicalTtsRequestId: tts.requestId, physicalAsrRequestId: asr.requestId,
    ...(pronunciation ? {pronunciationRepairSourceSha256: qualitySha(source.pronunciationRepair)} : {}),
    ...(englishPronunciation ? {englishPronunciationRepairSourceSha256: qualitySha(source.englishPronunciationRepair)} : {}),
    ...(diagnostic ? {englishRepairAsrDiagnosticReceiptSha256: diagnosticReceiptSha256} : {})};
  const promotedTts = {...tts, requestId: ttsId, requestSha256: originalTts.requestSha256,
    createdAt: originalTts.createdAt, operatorRepair: audit};
  const promotedAsr = {...asr, requestId: asrId, ttsRequestId: ttsId,
    requestSha256: qualitySha({...asrRequest, requestId: asrId, ttsRequestId: ttsId}),
    createdAt: source.asr?.createdAt ?? asr.createdAt, operatorRepair: audit};
  if (qualitySha({...audit, tts: promotedTts, asr: promotedAsr}) !== reference.receiptSha256 ||
      qualitySha(await readMiraFormalTtsJob(ttsId)) !== qualitySha(promotedTts) ||
      qualitySha(await readMiraFormalAsrJob(asrId)) !== qualitySha(promotedAsr))
    throw new Error('SAVED_STAGE_AUDIO_REPAIR_PROMOTION_CHANGED');
  return {...reference, sourceSha256: qualitySha(source)};
}

async function verifiedAudioRepairs(value: unknown, prepared: Awaited<ReturnType<typeof prepareMiraFormalSavedStageRecovery>>) {
  const references = Array.isArray(value) ? [...value] : [value];
  if (!references.length || references.length > 240 ||
      references.some(reference => !reference || typeof reference !== 'object' || Array.isArray(reference)) ||
      new Set(references.map(reference => reference.asrRequestId)).size !== references.length)
    throw new Error('SAVED_STAGE_AUDIO_REPAIR_SET_INVALID');
  const receipts = [];
  for (const reference of references) receipts.push(await verifiedAudioRepair(reference, prepared));
  receipts.sort((left, right) => left.asrRequestId < right.asrRequestId ? -1 : 1);
  // Preserve the consumed single-repair claim even if its reference is wrapped
  // in an array. Multiple repairs bind the complete sorted set, without a nonce.
  return receipts.length === 1 ? receipts[0] : receipts;
}

/** Only this frozen classroom's existing English repair audits are relevant.
 * An unfinished known repair must fail before a completion can dispatch audio. */
async function verifiedClassroomEnglishRepairs(
  prepared: Awaited<ReturnType<typeof prepareMiraFormalSavedStageRecovery>>,
  spec: ReturnType<typeof parseFormalCoursewareSpec>,
) {
  const references: Array<Awaited<ReturnType<typeof verifiedAudioRepair>>> = [];
  if (spec.course.subject !== 'english') return references;
  const root = process.env.MIRA_FORMAL_AUDIO_DATA_DIR || path.join(process.cwd(), 'data/formal-audio');
  const {segments} = buildLifecycleSegments({buildItemId: spec.buildItemId, subject: 'english',
    stage: prepared.stage, scenes: prepared.scenes});
  for (const segment of segments) {
    const folder = path.join(root, 'repairs', sha(Buffer.from(segment.asrRequestId)));
    let languageJournal;
    try { languageJournal=JSON.parse(await fs.readFile(path.join(folder,'language1/promotion.json'),'utf8')); }
    catch(error) { if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error; }
    if(languageJournal){
      references.push(await verifiedAudioRepair({asrRequestId:segment.asrRequestId,
        receiptSha256:qualitySha(languageJournal),repairKind:'language1'},prepared));
      continue;
    }
    let source;
    try { source = JSON.parse(await fs.readFile(path.join(folder, 'source.json'), 'utf8')); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue; throw error; }
    if (source.policy !== 'mira-english-pronunciation-repair.v1' && !source.englishPronunciationRepair) {
      if (source.policy !== 'mira-single-narration-repair.v1') continue;
      let journal;
      try { journal = JSON.parse(await fs.readFile(path.join(folder, 'promotion.json'), 'utf8')); }
      catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue; throw error; }
      if (!journal.englishRepairAsrDiagnosticReceiptSha256) continue;
    }
    // Do not skip a missing promotion: the saved source is proof that this
    // otherwise high-scoring narration was explicitly rejected by the operator.
    const journal = JSON.parse(await fs.readFile(path.join(folder, 'promotion.json'), 'utf8'));
    references.push(await verifiedAudioRepair({asrRequestId: segment.asrRequestId,
      receiptSha256: qualitySha(journal)}, prepared));
  }
  return references.sort((left, right) => left.asrRequestId < right.asrRequestId ? -1 : 1);
}

async function main() {
  const [mode, manifestPath, ...extraArgs] = process.argv.slice(2);
  if (!['prepare-quality-response-revalidation','complete-quality-response-revalidation','prepare-visual-predispatch-recovery', 'complete-visual-predispatch-recovery', 'prepare', 'inspect', 'complete', 'complete-learner-discussion-repair', 'complete-learner-discussion-response-recovery', 'complete-learner-discussion-review', 'complete-learner-discussion-audio-tail', 'inspect-learner-discussion-audio-tail', 'complete-browser-recheck', 'diagnose-audio', 'repair-audio', 'complete-audio-tail',
    'prepare-english-language-repair','repair-english-language-audio',
    'prepare-english-repair-diagnostic', 'diagnose-english-repair-audio',
    'revalidate-audio-comparison', 'complete-audio-comparison-tail'].includes(mode) || !manifestPath)
    throw new Error('Usage: recover-formal-saved-stage.ts prepare|inspect|complete|complete-browser-recheck|prepare-english-repair-diagnostic|diagnose-english-repair-audio|repair-audio|revalidate-audio-comparison|complete-audio-comparison-tail manifest.json [--completion-paid-budget sidecar.json]');
  const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
  const completionTailPath = completionTailArgument(mode, manifest, extraArgs);
  const learnerAudioTailMode = ['complete-learner-discussion-audio-tail', 'inspect-learner-discussion-audio-tail'].includes(mode);
  if (learnerAudioTailMode !== (manifest.learnerDiscussionAudioTail !== undefined))
    throw new Error('SAVED_STAGE_LEARNER_AUDIO_TAIL_MODE_INVALID');
  const responseRecoveryMode = ['complete-learner-discussion-response-recovery', 'complete-learner-discussion-review', 'complete-learner-discussion-audio-tail', 'inspect-learner-discussion-audio-tail'].includes(mode);
  if ((mode === 'complete-learner-discussion-review' || learnerAudioTailMode) !== (manifest.learnerDiscussionReviewGrant !== undefined))
    throw new Error('SAVED_STAGE_LEARNER_REVIEW_MODE_INVALID');
  if (responseRecoveryMode !== (manifest.learnerDiscussionResponseRecovery !== undefined))
    throw new Error('SAVED_STAGE_LEARNER_RESPONSE_RECOVERY_MODE_INVALID');
  if (mode === 'complete-browser-recheck' && (manifest.reviewGrantPath || manifest.asrSourceRequestId || manifest.ttsSourceRequestId))
    throw new Error('SAVED_STAGE_BROWSER_RECHECK_CANNOT_MIX_RECOVERIES');
  if (!/^[A-Za-z0-9_-]+$/.test(manifest.jobId) || !/^[a-f0-9]{64}$/.test(manifest.sourceJobSha256))
    throw new Error('SAVED_STAGE_MANIFEST_INVALID');
  const jobPath = path.join(CLASSROOM_JOBS_DIR, `${manifest.jobId}.json`);
  const source = await fs.readFile(jobPath);
  const job = JSON.parse(source.toString('utf8')) as ClassroomGenerationJob;
  const folder = path.join(process.cwd(), 'data/formal-saved-stage-recoveries', manifest.jobId);
  await fs.mkdir(folder, { recursive: true, mode: 0o700 });
  if (job.status === 'succeeded' && job.formalSavedStageRecovery?.sourceJobSha256 === manifest.sourceJobSha256) {
    console.log(JSON.stringify({ status: 'already_completed', jobId: job.id })); return;
  }
  if (sha(source) !== manifest.sourceJobSha256 || job.status !== 'failed' || !job.formalInput
      || !job.completedAt || !job.error || job.formalSavedStageRecovery || job.formalCitationRecovery)
    throw new Error('SAVED_STAGE_SOURCE_JOB_CHANGED');
  const proposal = JSON.parse(await fs.readFile(path.resolve(path.dirname(manifestPath), manifest.repairPath), 'utf8'));
  const repair = { expectedSessionId: manifest.sessionId, expectedStageId: manifest.stageId,
    expectedSourceSnapshotSha256: manifest.sourceSnapshotSha256, scenes: proposal.scenes };
  const prepared = await prepareMiraFormalSavedStageRecovery(job.formalInput, repair);
  const snapshotSha256 = qualitySha(qualitySnapshot(prepared.stage, prepared.scenes));
  const identity = { sourceJobSha256: sha(source), sourceSnapshotSha256: manifest.sourceSnapshotSha256,
    repairSnapshotSha256: snapshotSha256, sessionId: prepared.sessionId, stageId: prepared.stage.id };
  const responseRevalidationMode=['prepare-quality-response-revalidation','complete-quality-response-revalidation'].includes(mode);
  if(responseRevalidationMode!==(manifest.qualityResponseRevalidationEvidencePath!==undefined))
    throw new Error('SAVED_STAGE_REVIEW_REVALIDATION_MODE_INVALID');
  if(responseRevalidationMode&&(completionTailPath||manifest.visualPredispatchEvidencePath||manifest.reviewGrantPath
      ||manifest.asrSourceRequestId||manifest.ttsSourceRequestId||manifest.browserRecheck||manifest.audioRepair||manifest.asrComparisonRevalidation))
    throw new Error('SAVED_STAGE_REVIEW_REVALIDATION_CANNOT_MIX');
  const responseRevalidation=responseRevalidationMode?await prepareEnglish1ReviewRevalidation({root:process.cwd(),recoveryFolder:folder,
    input:job.formalInput,prepared,evidencePath:path.resolve(path.dirname(manifestPath),manifest.qualityResponseRevalidationEvidencePath)}):undefined;
  if(mode==='prepare-quality-response-revalidation') {
    console.log(JSON.stringify({status:'saved_review_revalidated',...identity,audit:responseRevalidation!.audit,
      auditSha256:responseRevalidation!.auditSha256,qualityReceipt:responseRevalidation!.stored.receipt,
      providerCalls:0,claimCreated:false}));return;
  }
  const visualPredispatchMode = ['prepare-visual-predispatch-recovery','complete-visual-predispatch-recovery'].includes(mode);
  if (visualPredispatchMode !== (manifest.visualPredispatchEvidencePath !== undefined))
    throw new Error('SAVED_STAGE_VISUAL_PREDISPATCH_MODE_INVALID');
  if (visualPredispatchMode && (completionTailPath || manifest.reviewGrantPath || manifest.asrSourceRequestId
      || manifest.ttsSourceRequestId || manifest.browserRecheck || manifest.audioRepair || manifest.asrComparisonRevalidation))
    throw new Error('SAVED_STAGE_VISUAL_PREDISPATCH_CANNOT_MIX');
  const visualPredispatch = visualPredispatchMode ? await proveVisualPredispatchRecovery({root:process.cwd(),recoveryFolder:folder,
    identity,authorizationId:parsePaidBudget(job.formalInput!.paidBudget).authorizationId,
    evidencePath:path.resolve(path.dirname(manifestPath),manifest.visualPredispatchEvidencePath)}) : undefined;
  if (mode==='prepare-visual-predispatch-recovery') {
    console.log(JSON.stringify({status:'visual_predispatch_recovery_proven',...identity,
      evidenceSha256:visualPredispatch!.evidenceSha256,providerCalls:0,claimCreated:false}));return;
  }
  const runPaidAudio = <T>(operation: 'repair1' | 'pronunciation1' | 'diagnostic1' | 'language1', requestId: string, work: () => Promise<T>) =>
    withPaidBudget(parsePaidBudget(job.formalInput!.paidBudget),
      `formal-saved-stage:${job.id}:${identity.sourceJobSha256}:${requestId}:${operation}`, work);
  if (['revalidate-audio-comparison','complete-audio-comparison-tail'].includes(mode) &&
      (manifest.reviewGrantPath || manifest.ttsSourceRequestId || manifest.browserRecheck))
    throw new Error('SAVED_ASR_COMPARISON_CANNOT_MIX_RECOVERIES');
  if (manifest.audioRepair && mode !== 'complete-audio-comparison-tail')
    throw new Error('SAVED_STAGE_AUDIO_REPAIR_TAIL_ONLY');
  if (['prepare-english-language-repair','repair-english-language-audio'].includes(mode)) {
    if(manifest.pronunciationRepair||manifest.ttsSourceRequestId||manifest.reviewGrantPath||manifest.browserRecheck||
        manifest.audioRepair||manifest.asrComparisonRevalidation||manifest.englishRepairAsrDiagnostic)
      throw new Error('SAVED_STAGE_LANGUAGE_REPAIR_CANNOT_MIX_RECOVERIES');
    const prior=await readMiraFormalAsrJob(manifest.asrSourceRequestId);
    const action=prepared.scenes.find(scene=>scene.id===prior?.sceneId)?.actions?.find(action=>action.id===prior?.actionId);
    if(!prior||prior.subject!=='english'||prior.classroomId!==prepared.stage.id||!action||action.type!=='speech'||
        prior.classroomContentSha256!==miraFormalAudioClassroomContentSha256(prepared.stage,prepared.scenes))
      throw new Error('SAVED_STAGE_LANGUAGE_REPAIR_SOURCE_INVALID');
    const input={asrRequestId:prior.requestId,classroomId:prepared.stage.id,
      text:prepareMiraFormalSpeechText(action.text.trim(),'english'),expectedOriginalAudioSha256:prior.audioSha256};
    const evidence=await readMiraEnglishLanguageRepairSource(input);
    if(mode==='prepare-english-language-repair'){
      console.log(JSON.stringify({status:'language_repair_prepared',...identity,sourceEvidenceSha256:qualitySha(evidence),providerCalls:0}));return;
    }
    assertMiraFormalAudioProviderReady();
    console.log(JSON.stringify(await runPaidAudio('language1',prior.requestId,()=>repairMiraEnglishMixedLanguageAudio(input))));return;
  }
  if (manifest.pronunciationRepair && (mode !== 'repair-audio' || manifest.ttsSourceRequestId))
    throw new Error('SAVED_STAGE_PRONUNCIATION_REPAIR_MODE_INVALID');
  const englishDiagnosticMode = ['prepare-english-repair-diagnostic', 'diagnose-english-repair-audio'].includes(mode);
  if (manifest.englishRepairAsrDiagnostic !== undefined && (mode !== 'repair-audio' ||
      manifest.pronunciationRepair || manifest.ttsSourceRequestId ||
      !manifest.englishRepairAsrDiagnostic || typeof manifest.englishRepairAsrDiagnostic !== 'object' ||
      Object.keys(manifest.englishRepairAsrDiagnostic).join(',') !== 'receiptSha256' ||
      !/^[a-f0-9]{64}$/.test(manifest.englishRepairAsrDiagnostic.receiptSha256)))
    throw new Error('SAVED_STAGE_ENGLISH_DIAGNOSTIC_ADOPTION_INVALID');
  if (englishDiagnosticMode) {
    if (manifest.pronunciationRepair || manifest.ttsSourceRequestId || manifest.reviewGrantPath ||
        manifest.browserRecheck || manifest.audioRepair || manifest.asrComparisonRevalidation)
      throw new Error('SAVED_STAGE_ENGLISH_DIAGNOSTIC_CANNOT_MIX_RECOVERIES');
    const prior = await readMiraFormalAsrJob(manifest.asrSourceRequestId);
    const action = prepared.scenes.flatMap(scene => scene.actions ?? []).find(action => action.id === prior?.actionId);
    if (!prior || prior.subject !== 'english' || prior.classroomId !== prepared.stage.id ||
        prior.classroomContentSha256 !== miraFormalAudioClassroomContentSha256(prepared.stage, prepared.scenes) ||
        !action || action.type !== 'speech')
      throw new Error('SAVED_STAGE_ENGLISH_DIAGNOSTIC_SOURCE_INVALID');
    const input = {asrRequestId: prior.requestId, classroomId: prepared.stage.id,
      text: prepareMiraFormalSpeechText(action.text.trim(), 'english'), expectedOriginalAudioSha256: prior.audioSha256};
    if (mode === 'prepare-english-repair-diagnostic') {
      const evidence = await readMiraEnglishRepairAsrDiagnosticSource(input);
      console.log(JSON.stringify({status: 'english_repair_diagnostic_prepared', ...identity,
        evidence, sourceEvidenceSha256: qualitySha(evidence), providerCalls: 0})); return;
    }
    assertMiraFormalAudioProviderReady();
    console.log(JSON.stringify(await runPaidAudio('diagnostic1', `${prior.requestId}.repair1`,
      () => diagnoseMiraEnglishRepairAsr(input)))); return;
  }
  if (mode === 'revalidate-audio-comparison') {
    const receipt = await revalidateSavedAsrComparison({stage:prepared.stage,scenes:prepared.scenes,
      binding:{sessionId:prepared.sessionId,stageId:prepared.stage.id,snapshotSha256,
        sourceJobSha256:identity.sourceJobSha256,asrRequestId:manifest.asrSourceRequestId}});
    console.log(JSON.stringify({status:'revalidated',originalSimilarityBps:receipt.source.asrRecord.similarityBps,
      similarityBps:receipt.comparison.similarityBps,
      asrComparisonRevalidation:{...receipt.binding,receiptSha256:receipt.receiptSha256}}));
    return;
  }
  const approvedReviewGrant: FormalQualityReviewGrant | undefined = mode === 'complete' && manifest.reviewGrantPath
    ? JSON.parse(await fs.readFile(path.resolve(path.dirname(manifestPath), manifest.reviewGrantPath), 'utf8'))
    : undefined;
  if (approvedReviewGrant && (approvedReviewGrant.sessionId !== prepared.sessionId
      || approvedReviewGrant.stageId !== prepared.stage.id || approvedReviewGrant.snapshotSha256 !== snapshotSha256
      || approvedReviewGrant.maxAdditionalReviews !== 1)) throw new Error('SAVED_STAGE_REVIEW_GRANT_MISMATCH');
  const reviewGrantSha256 = approvedReviewGrant ? qualitySha(approvedReviewGrant) : undefined;
  await writeJsonFileAtomic(path.join(folder, 'prepared-snapshot.json'), qualitySnapshot(prepared.stage, prepared.scenes));
  if (mode === 'prepare') { console.log(JSON.stringify(identity)); return; }
  assertMiraFormalAudioProviderReady();
  if (mode === 'repair-audio' && manifest.ttsSourceRequestId) {
    const prior = await readMiraFormalTtsJob(manifest.ttsSourceRequestId);
    const action = prepared.scenes.flatMap(scene => scene.actions ?? []).find(action => action.id === prior?.actionId);
    if (!prior || prior.classroomId !== prepared.stage.id || !action || action.type !== 'speech'
        || !['failed', 'ambiguous'].includes(prior.state)) throw new Error('SAVED_STAGE_FAILED_TTS_SOURCE_INVALID');
    console.log(JSON.stringify(await runPaidAudio('repair1', manifest.asrSourceRequestId, () => repairMiraFormalAudioSegment({
      asrRequestId: manifest.asrSourceRequestId, ttsRequestId: prior.requestId,
      expectedOriginalTtsRequestSha256: prior.requestSha256, classroomId: prepared.stage.id,
      text: prepareMiraFormalSpeechText(action.text.trim(), prior.subject), expectedOriginalAudioSha256: null }))));
    return;
  }
  if (mode === 'diagnose-audio' || mode === 'repair-audio') {
    const prior = await readMiraFormalAsrJob(manifest.asrSourceRequestId);
    if (!prior || prior.state !== 'succeeded' || prior.classroomId !== prepared.stage.id
        || !Number.isSafeInteger(prior.similarityBps) || (prior.similarityBps ?? -1) < 0 || (prior.similarityBps ?? 10001) > 10000)
      throw new Error('SAVED_STAGE_AUDIO_DIAGNOSTIC_SOURCE_INVALID');
    const action = prepared.scenes.flatMap(scene => scene.actions ?? []).find(action => action.id === prior.actionId);
    if (!action || action.type !== 'speech') throw new Error('SAVED_STAGE_AUDIO_ACTION_MISSING');
    const expected = prepareMiraFormalSpeechText(action.text.trim(), prior.subject);
    const tts = await readMiraFormalTtsJob(prior.ttsRequestId);
    if (tts?.textSha256 !== sha(Buffer.from(expected))) throw new Error('SAVED_STAGE_AUDIO_TEXT_CHANGED');
    if (prior.similarityBps! >= 8500) {
      // A high score alone never permits a replacement. Only repair1 may use
      // the archived English transcript/WAV proof of this specific misreading.
      if (mode !== 'repair-audio' || manifest.pronunciationRepair || prior.subject !== 'english' || !tts)
        throw new Error('SAVED_STAGE_AUDIO_DIAGNOSTIC_SOURCE_INVALID');
      await readMiraEnglishPronunciationRepairEvidence({asrRequestId: prior.requestId, tts, asr: prior, text: expected});
    }
    if (mode === 'repair-audio') {
      console.log(JSON.stringify(await runPaidAudio(manifest.pronunciationRepair ? 'pronunciation1' : 'repair1', prior.requestId,
        () => repairMiraFormalAudioSegment({ asrRequestId: prior.requestId,
          classroomId: prepared.stage.id, text: expected, expectedOriginalAudioSha256: prior.audioSha256,
          ...(manifest.pronunciationRepair ? {pronunciationRepair: manifest.pronunciationRepair} : {}),
          ...(manifest.englishRepairAsrDiagnostic ? {englishRepairAsrDiagnostic: manifest.englishRepairAsrDiagnostic} : {}) }))));
      return;
    }
    const keys = ['ttsRequestId', 'classroomId', 'classroomContentSha256', 'subject',
      'teacherProfileId', 'teacherProfileVersion', 'teacherProfileSha256', 'teacherGender',
      'sceneId', 'sceneOrder', 'actionId', 'narrationSegmentId', 'audioSha256'] as const;
    const request = { requestId: `${prior.requestId}.diagnostic1`,
      ...Object.fromEntries(keys.map(key => [key, prior[key]])) } as MiraFormalAsrRequest;
    const result = await runPaidAudio('diagnostic1', prior.requestId, () => executeMiraFormalAsr(request, { transcriptEvidence: transcript => {
      const actual = prepareMiraFormalAsrComparisonText(transcript, prior.subject);
      return { normalizedTranscriptSha256: sha(Buffer.from(normalizeMiraFormalAsrText(actual))),
        similarityBps: miraFormalAsrSimilarityBps(prepareMiraFormalAsrComparisonText(expected, prior.subject), actual) };
    } }));
    await writeJsonFileAtomic(path.join(folder, 'audio-diagnostic.json'),
      { originalAsrRequestId: prior.requestId, originalTranscriptSha256: prior.transcriptSha256,
        expected, ...result });
    console.log(JSON.stringify({ expected, transcript: result.transcript,
      similarityBps: result.record.similarityBps, originalTranscriptMatched: result.record.transcriptSha256 === prior.transcriptSha256 }));
    return;
  }
  const preflightPath = path.join(folder, 'browser-preflight.json');
  if (mode === 'inspect') {
    // Reconstruct the same frozen authority used by terminal teaching review.
    // In particular, never replace a declared objective with a generic click
    // on the first DOM button (which can legitimately be an unchanged reset).
    const spec = parseFormalCoursewareSpec(job.formalInput);
    const inspectionOptions = savedStageInspectionPlanner(
      isMiraInteractionCreationPolicy(job.formalInput.professionalCreationPolicy) ? {
        scenes: prepared.scenes,
        gradeBoundary: { ...assertMiraFormalSelectionInput(formalAdaptiveSkillSelectionInput(job.formalInput)) },
        interactionDesign: {
          policy: (job.formalInput.professionalCreationPolicy as {
            interactionDesignPolicy: InteractionDesignContext['policy'];
          }).interactionDesignPolicy,
          independentQuestionIds: spec.independent.map(question => question.id),
        },
      } : undefined,
    );
    const checks = [];
    for (const [sceneIndex, scene] of prepared.scenes.entries()) for (const viewport of QUALITY_VIEWPORTS) {
      const check = await inspectFormalScene({ ...prepared, scene, sceneIndex, snapshotSha256, viewport,
        ...inspectionOptions(scene.id) });
      checks.push(check);
      console.log(JSON.stringify({ sceneId: scene.id, viewport, passed: check.passed, issues: check.issues }));
    }
    await writeJsonFileAtomic(preflightPath, { ...identity, checkedAt: new Date().toISOString(),
      passed: checks.every(check => check.passed), checks });
    if (checks.some(check => !check.passed)) throw new Error('SAVED_STAGE_BROWSER_PREFLIGHT_FAILED');
    return;
  }
  const preflight = JSON.parse(await fs.readFile(preflightPath, 'utf8'));
  if (!preflight.passed || Object.entries(identity).some(([key, value]) => preflight[key] !== value)
      || Date.now() - Date.parse(preflight.checkedAt) > 24 * 60 * 60 * 1000)
    throw new Error('SAVED_STAGE_BROWSER_PREFLIGHT_REQUIRED');
  let completionTailBudget: ValidatedCompletionTailBudget | undefined;
  if (completionTailPath) {
    const stat = await fs.lstat(completionTailPath);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 65536)
      throw new Error('SAVED_STAGE_COMPLETION_BUDGET_SIDECAR_FILE_INVALID');
    const sidecar = JSON.parse(await fs.readFile(completionTailPath, 'utf8'));
    const spec = parseFormalCoursewareSpec(job.formalInput);
    if (job.formalInputSha256 !== qualitySha(job.formalInput))
      throw new Error('SAVED_STAGE_COMPLETION_BUDGET_FORMAL_INPUT_CHANGED');
    completionTailBudget = await validateCompletionTailBudget(sidecar, {
      parentAuthorizationId: parsePaidBudget(job.formalInput.paidBudget).authorizationId,
      buildItemId: spec.buildItemId, jobId: job.id, runtimeRequestId: spec.runtimeRequestId,
      ...identity, formalInputSha256: job.formalInputSha256, ownerId: prepared.ownerId,
      speechActionCount: prepared.scenes.flatMap(scene => scene.actions ?? []).filter(action => action.type === 'speech').length,
      sceneIds: prepared.scenes.map(scene => scene.id),
      lockedQuestionIds: [...spec.guided, ...spec.independent].map(question => question.id),
    });
    const auditPath = path.join(folder, `completion-paid-budget-${completionTailBudget.receiptSha256}.json`);
    try { await fs.writeFile(auditPath, JSON.stringify(sidecar), { flag: 'wx', mode: 0o600 }); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST'
          || qualitySha(JSON.parse(await fs.readFile(auditPath, 'utf8'))) !== completionTailBudget.receiptSha256) throw error;
    }
  }
  let learnerDiscussionAudioTail: ValidatedLearnerAudioTail | undefined;
  if (learnerAudioTailMode) {
    if (!completionTailBudget) throw new Error('SAVED_STAGE_LEARNER_AUDIO_TAIL_BUDGET_REQUIRED');
    const spec = parseFormalCoursewareSpec(job.formalInput);
    learnerDiscussionAudioTail = await prepareLearnerAudioTail({folder, identity, budget: completionTailBudget,
      reference: manifest.learnerDiscussionAudioTail, responseRecovery: manifest.learnerDiscussionResponseRecovery,
      reviewGrant: manifest.learnerDiscussionReviewGrant,
      audioInput: {buildItemId: spec.buildItemId, subject: spec.course.subject, stage: prepared.stage, scenes: prepared.scenes}});
  }
  if (mode === 'inspect-learner-discussion-audio-tail') {
    console.log(JSON.stringify({status: 'audio_tail_preflight_passed', ...identity,
      reference: manifest.learnerDiscussionAudioTail, referenceSha256: learnerDiscussionAudioTail!.referenceSha256,
      providerCalls: 0, claimCreated: false})); return;
  }
  let audioTailReceipt: string | undefined;
  let asrComparisonRevalidation: AsrComparisonReference[] | undefined;
  let audioRepair: Awaited<ReturnType<typeof verifiedAudioRepairs>> | undefined;
  const englishPronunciationRepairs = await verifiedClassroomEnglishRepairs(prepared, parseFormalCoursewareSpec(job.formalInput));
  if (mode === 'complete-audio-tail' || mode === 'complete-audio-comparison-tail') {
    const qualityFolders = await fs.readdir(path.join(process.cwd(), 'data/formal-quality-reviews'));
    let cachedPass = false;
    for (const directory of qualityFolders) {
      try {
        const review = JSON.parse(await fs.readFile(path.join('data/formal-quality-reviews', directory, `${snapshotSha256}.json`), 'utf8'));
        const receipt = review.receipt;
        if (review.status === 'passed' && receipt?.sessionId === prepared.sessionId
            && receipt.stageId === prepared.stage.id && receipt.snapshotSha256 === snapshotSha256) {
          const { receiptSha256, ...unsigned } = receipt;
          cachedPass = qualitySha(unsigned) === receiptSha256;
          if (cachedPass) break;
        }
      } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
    }
    if (mode === 'complete-audio-comparison-tail') {
      const references = normalizeAsrComparisonReferences(manifest.asrComparisonRevalidation);
      if (!cachedPass || !references.length || references.some(reference => reference.sessionId !== prepared.sessionId ||
        reference.stageId !== prepared.stage.id || reference.snapshotSha256 !== snapshotSha256 ||
        reference.sourceJobSha256 !== identity.sourceJobSha256) ||
        (manifest.asrSourceRequestId && !references.some(reference => reference.asrRequestId === manifest.asrSourceRequestId)))
        throw new Error('SAVED_ASR_COMPARISON_CONTEXT_INVALID');
      for (const reference of references)
        await readValidatedAsrComparison({reference,stage:prepared.stage,scenes:prepared.scenes});
      asrComparisonRevalidation=references;
      audioTailReceipt=asrComparisonClaimSha256(references);
      if (manifest.audioRepair) {
        const previous = JSON.parse(await fs.readFile(path.join(folder, `complete-${snapshotSha256}-audio-${audioTailReceipt}.claim`), 'utf8'));
        if (Object.entries(identity).some(([key, value]) => previous[key] !== value))
          throw new Error('SAVED_STAGE_AUDIO_REPAIR_PRIOR_CLAIM_CHANGED');
        audioRepair = await verifiedAudioRepairs(manifest.audioRepair, prepared);
        audioTailReceipt = qualitySha({comparisonReceiptSha256: audioTailReceipt, audioRepair});
      }
    } else {
    const repairedAsr = await readMiraFormalAsrJob(manifest.asrSourceRequestId);
    if (!cachedPass || !repairedAsr || repairedAsr.classroomId !== prepared.stage.id
        || repairedAsr.state !== 'succeeded' || (repairedAsr.similarityBps ?? 0) < 8500
        || !('operatorRepair' in repairedAsr)) throw new Error('SAVED_STAGE_VERIFIED_AUDIO_REPAIR_REQUIRED');
    audioTailReceipt = qualitySha(repairedAsr);
    }
  }
  if (audioTailReceipt && englishPronunciationRepairs.length)
    audioTailReceipt = qualitySha({audioTailReceipt, englishPronunciationRepairs});
  // A crash or concurrent operator is fail-closed; never delete a durable claim
  // automatically. Review the saved result/paid ledger before resuming it.
  lease = await acquireFormalQualityLock(path.join(folder, 'active.lock'));
  let browserRecheckSha256: string | undefined;
  let learnerDiscussionRepairClaimSha256: string | undefined;
  if (responseRevalidation) {
    await commitEnglish1ReviewRevalidation(responseRevalidation);
  } else if (visualPredispatch) {
    await claimVisualPredispatchRecovery(visualPredispatch,folder);
  } else if (learnerDiscussionAudioTail) {
    await claimLearnerAudioTail(learnerDiscussionAudioTail);
    learnerDiscussionRepairClaimSha256 = learnerDiscussionAudioTail.priorCompletionClaimSha256;
  } else if (mode === 'complete-learner-discussion-repair' || responseRecoveryMode) {
    if (!completionTailBudget) throw new Error('SAVED_STAGE_LEARNER_REPAIR_COMPLETION_BUDGET_REQUIRED');
    learnerDiscussionRepairClaimSha256 = await claimLearnerDiscussionCompletion(folder, identity, completionTailBudget.receiptSha256,
      responseRecoveryMode ? manifest.learnerDiscussionResponseRecovery : undefined,
      manifest.learnerDiscussionReviewGrant);
  } else if (mode === 'complete-browser-recheck') {
    browserRecheckSha256 = await claimUnsentBrowserRecheck({ root: process.cwd(), recoveryFolder: folder,
      identity, ownerId: prepared.ownerId, authorizationId: parsePaidBudget(job.formalInput.paidBudget).authorizationId,
      manifest: manifest.browserRecheck });
  } else {
    const legacyClaim = path.join(folder, 'complete.claim');
    try {
      const legacy = JSON.parse(await fs.readFile(legacyClaim, 'utf8'));
      if (!audioTailReceipt && !reviewGrantSha256 && legacy.repairSnapshotSha256 === snapshotSha256)
        throw new Error('SAVED_STAGE_PRIOR_COMPLETION_CLAIM');
    } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
    const claim = await fs.open(path.join(folder,
      `complete-${snapshotSha256}${audioTailReceipt ? `-audio-${audioTailReceipt}` : reviewGrantSha256 ? `-review-${reviewGrantSha256}` : ''}.claim`), 'wx', 0o600);
    await claim.writeFile(JSON.stringify({ ...identity, reviewGrantSha256,
      ...(completionTailBudget ? { completionTailGrantSha256: completionTailBudget.receiptSha256 } : {}),
      ...(englishPronunciationRepairs.length ? {englishPronunciationRepairs} : {}),
      pid: process.pid, createdAt: new Date().toISOString() }));
    await claim.sync(); await claim.close();
  }
  try { await fs.writeFile(path.join(folder, 'source-job.json'), source, { flag: 'wx', mode: 0o600 }); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST'
        || sha(await fs.readFile(path.join(folder, 'source-job.json'))) !== sha(source)) throw error;
  }
  await writeJsonFileAtomic(path.join(folder, `repair-proposal-${snapshotSha256}.json`), proposal);
  const completion = await withVisualPredispatchRecovery(visualPredispatch, () => recoverMiraFormalSavedStage(job.formalInput!, repair, {
    baseUrl: 'http://127.0.0.1:3100', cachedQualityOnly: !!audioTailReceipt || !!responseRevalidation,
    asrComparisonRevalidation,
    approvedReviewGrant,
    completionTailBudget,
    learnerDiscussionRepairClaimSha256,
    learnerDiscussionAudioTail,
    learnerDiscussionResponseRecovery: manifest.learnerDiscussionResponseRecovery,
    learnerDiscussionReviewGrant: manifest.learnerDiscussionReviewGrant,
    onProgress: progress => { console.log(JSON.stringify(progress)); },
  })).catch(async error => {
    if (learnerDiscussionAudioTail) {
      const file = await fs.open(path.join(folder, 'learner-discussion-audio-tail-failure.json'), 'wx', 0o600);
      try {
        await file.writeFile(JSON.stringify({...identity, referenceSha256: learnerDiscussionAudioTail.referenceSha256,
          completionTailGrantSha256: completionTailBudget!.receiptSha256, failedAt: new Date().toISOString(),
          error: error instanceof Error ? error.message : String(error), retryAllowed: false}));
        await file.sync();
      } finally { await file.close(); }
    }
    throw error;
  });
  if (qualitySha(await verifiedClassroomEnglishRepairs(prepared, parseFormalCoursewareSpec(job.formalInput))) !==
      qualitySha(englishPronunciationRepairs)) throw new Error('SAVED_STAGE_ENGLISH_REPAIR_CHANGED_DURING_COMPLETION');
  const receipt = { ...identity, kind: 'operator_saved_stage_repair', originalSessionStatus: prepared.originalSessionStatus,
    recoveryId: `omsaved_${qualitySha(identity).slice(0, 24)}`, completedAt: new Date().toISOString(),
    newAgentSessions: 0, newSearches: 0,
    ...(visualPredispatch ? {visualPredispatchRecoverySha256:visualPredispatch.evidenceSha256} : {}),
    ...(responseRevalidation ? {qualityResponseRevalidationSha256:responseRevalidation.auditSha256} : {}), ...(reviewGrantSha256 ? { reviewGrantSha256 } : {}),
    ...(completionTailBudget ? { completionTailGrantSha256: completionTailBudget.receiptSha256 } : {}),
    ...(completion.learnerDiscussionRepair ? { learnerDiscussionRepair: completion.learnerDiscussionRepair } : {}),
    ...(completion.learnerDiscussionAudioTail ? { learnerDiscussionAudioTail: completion.learnerDiscussionAudioTail } : {}),
    ...(browserRecheckSha256 ? { browserRecheckSha256 } : {}),
    ...(asrComparisonRevalidation ? { asrComparisonRevalidationReceiptSha256: audioTailReceipt,
      asrComparisonRevalidationReceipts: asrComparisonRevalidation } : {}),
    ...(audioRepair ? {audioRepair} : {}),
    ...(englishPronunciationRepairs.length ? {englishPronunciationRepairs} : {}),
    result: completion.result };
  const receiptSha256 = qualitySha(receipt);
  await writeJsonFileAtomic(path.join(folder, 'completion.json'), { ...receipt, receiptSha256 });
  if (sha(await fs.readFile(jobPath)) !== manifest.sourceJobSha256)
    throw new Error('SAVED_STAGE_PROMOTION_SOURCE_CHANGED');
  const result = completion.result;
  await writeJsonFileAtomic(jobPath, { ...job, status: 'succeeded', step: 'completed', progress: 100,
    error: undefined, message: 'Completed after audited repair of the saved classroom',
    updatedAt: receipt.completedAt, completedAt: receipt.completedAt,
    scenesGenerated: result.scenesCount, totalScenes: result.scenesCount,
    result: { classroomId: result.id, url: result.url, scenesCount: result.scenesCount,
      speechActionCount: result.speechActionCount, formalAudio: result.formalAudio,
      professionalCreation: result.professionalCreation, research: result.research,
      ...(result.media ? { media: result.media } : {}), ...(result.video ? { video: result.video } : {}) },
    formalSavedStageRecovery: { originalStatus: 'failed', originalError: job.error,
      originalCompletedAt: job.completedAt, sourceJobSha256: identity.sourceJobSha256,
      sourceSnapshotSha256: identity.sourceSnapshotSha256, repairSnapshotSha256: snapshotSha256,
      recoveryId: receipt.recoveryId, receiptSha256 } } satisfies ClassroomGenerationJob);
  console.log(JSON.stringify({ status: 'succeeded', jobId: job.id, classroomId: result.id, receiptSha256 }));
}
main().then(async () => { await lease?.release(); process.exit(0); })
  .catch(async error => { await lease?.release(); console.error(error.message); process.exit(1); });
