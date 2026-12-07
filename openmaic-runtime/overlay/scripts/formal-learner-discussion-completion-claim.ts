import { promises as fs } from 'node:fs';
import path from 'node:path';
import { qualitySha } from '../lib/server/mira-formal-quality-contract';
import type { LearnerDiscussionResponseRecovery } from '../lib/server/mira-formal-learner-discussion-repair';
import type { FormalQualityReviewGrant } from '../lib/server/mira-formal-teaching-quality';

export interface LearnerRepairCompletionIdentity {
  sourceJobSha256: string;
  sourceSnapshotSha256: string;
  repairSnapshotSha256: string;
  sessionId: string;
  stageId: string;
}

/** A distinct one-time action after the exact original completion failed.
 * The original claim and every paid outcome remain untouched. */
export async function claimLearnerDiscussionCompletion(
  folder: string, identity: LearnerRepairCompletionIdentity, completionTailGrantSha256: string,
  responseRecovery?: LearnerDiscussionResponseRecovery,
  reviewGrant?: FormalQualityReviewGrant,
) {
  if (!/^[a-f0-9]{64}$/.test(completionTailGrantSha256)
      || !/^[a-f0-9]{64}$/.test(identity.repairSnapshotSha256))
    throw new Error('SAVED_STAGE_LEARNER_REPAIR_CLAIM_IDENTITY_INVALID');
  try {
    await fs.access(path.join(folder, 'completion.json'));
    throw new Error('SAVED_STAGE_LEARNER_REPAIR_ALREADY_COMPLETED');
  } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  const prior = JSON.parse(await fs.readFile(path.join(folder, `complete-${identity.repairSnapshotSha256}.claim`), 'utf8'));
  if (!prior || Object.entries(identity).some(([key, value]) => prior[key] !== value)
      || prior.completionTailGrantSha256 !== completionTailGrantSha256
      || prior.reviewGrantSha256 !== undefined)
    throw new Error('SAVED_STAGE_LEARNER_REPAIR_PRIOR_CLAIM_MISMATCH');
  const priorCompletionClaimSha256 = qualitySha(prior);
  if (responseRecovery) {
    if (Object.keys(responseRecovery).sort().join(',') !== ['inputSha256', 'requestSha256', 'dispatchClaimSha256',
      'rejectedReviewSha256', 'providerResponseSha256', 'failureSha256'].sort().join(',')
      || Object.values(responseRecovery).some(value => typeof value !== 'string' || !/^[a-f0-9]{64}$/.test(value)))
      throw new Error('SAVED_STAGE_LEARNER_RESPONSE_AUDIT_INVALID');
    const repair = JSON.parse(await fs.readFile(path.join(folder,
      `complete-${identity.repairSnapshotSha256}-learner-discussion-repair.claim`), 'utf8'));
    if (Object.entries(identity).some(([key, value]) => repair[key] !== value)
      || repair.completionTailGrantSha256 !== completionTailGrantSha256
      || repair.priorCompletionClaimSha256 !== priorCompletionClaimSha256)
      throw new Error('SAVED_STAGE_LEARNER_RESPONSE_PRIOR_CLAIM_MISMATCH');
  }
  if (reviewGrant) {
    if (!responseRecovery || reviewGrant.sessionId !== identity.sessionId || reviewGrant.stageId !== identity.stageId)
      throw new Error('SAVED_STAGE_LEARNER_REVIEW_IDENTITY_INVALID');
    const recovery = JSON.parse(await fs.readFile(path.join(folder,
      `complete-${identity.repairSnapshotSha256}-learner-discussion-response-recovery.claim`), 'utf8'));
    if (Object.entries(identity).some(([key, value]) => recovery[key] !== value)
      || recovery.completionTailGrantSha256 !== completionTailGrantSha256
      || recovery.priorCompletionClaimSha256 !== priorCompletionClaimSha256
      || qualitySha(recovery.responseRecovery) !== qualitySha(responseRecovery))
      throw new Error('SAVED_STAGE_LEARNER_REVIEW_PRIOR_CLAIM_MISMATCH');
  }
  const suffix = reviewGrant ? `learner-discussion-review-${qualitySha(reviewGrant)}`
    : responseRecovery ? 'learner-discussion-response-recovery' : 'learner-discussion-repair';
  const claim = await fs.open(path.join(folder, `complete-${identity.repairSnapshotSha256}-${suffix}.claim`), 'wx', 0o600);
  try {
    await claim.writeFile(JSON.stringify({ ...identity, completionTailGrantSha256,
      priorCompletionClaimSha256, ...(responseRecovery ? { responseRecovery } : {}),
      ...(reviewGrant ? { reviewGrant } : {}),
      pid: process.pid, createdAt: new Date().toISOString() }));
    await claim.sync();
  } finally { await claim.close(); }
  return priorCompletionClaimSha256;
}
