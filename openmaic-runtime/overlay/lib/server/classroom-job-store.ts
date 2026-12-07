import { readCourseStorageFile, assertCourseStorageFileWritable, accessCourseStorageFile,
  readCourseStorageJson, parseCourseStorageJson, inheritCourseStorageVersion } from './course-storage-registry';
import { promises as fs } from 'fs';
import { createHash } from 'crypto';
import path from 'path';
import type {
  ClassroomGenerationProgress,
  ClassroomGenerationStep,
  GenerateClassroomInput,
  GenerateClassroomResult,
} from '@/lib/server/classroom-generation';
import {
  CLASSROOM_JOBS_DIR,
  ensureClassroomJobsDir,
  writeJsonFileAtomic,
} from '@/lib/server/classroom-storage';
import { assertMiraFormalGenerationInput } from '@/lib/server/mira-formal-generation-policy';
import type { MiraFormalAudioLifecycleReceipt } from '@/lib/server/mira-formal-audio-lifecycle';
import type { MiraFormalMediaReceipt } from '@/lib/server/mira-formal-media';
import type { MiraFormalVideoReceipt } from '@/lib/server/mira-formal-video';
import type {
  MiraFormalProfessionalCreationReceipt,
  MiraFormalResearchReceipt,
} from '@/lib/server/mira-formal-professional-classroom';
import { MIRA_FORMAL_RUNTIME_CONTRACT_VERSION } from '@/lib/server/mira-formal-generation-policy';

export type ClassroomGenerationJobStatus = 'queued' | 'running' | 'succeeded' | 'failed';

export interface ClassroomGenerationJob {
  id: string;
  status: ClassroomGenerationJobStatus;
  step: ClassroomGenerationStep | 'queued' | 'failed';
  progress: number;
  message: string;
  createdAt: string;
  updatedAt: string;
  runtimeRequestId?: string;
  formalContractVersion?: string;
  formalInputSha256?: string;
  formalInput?: GenerateClassroomInput;
  dispatchAmbiguous?: boolean;
  startedAt?: string;
  completedAt?: string;
  inputSummary: {
    requirementPreview: string;
    hasPdf: boolean;
    pdfTextLength: number;
    pdfImageCount: number;
  };
  scenesGenerated: number;
  totalScenes?: number;
  result?: {
    classroomId: string;
    url: string;
    scenesCount: number;
    speechActionCount?: number;
    formalAudio?: MiraFormalAudioLifecycleReceipt;
    narrationAssets?: import('./mira-formal-question-narration').FormalNarrationMaterializationReceipt;
    professionalCreation?: MiraFormalProfessionalCreationReceipt;
    research?: MiraFormalResearchReceipt;
    media?: MiraFormalMediaReceipt;
    video?: MiraFormalVideoReceipt;
  };
  formalCitationRecovery?: {
    originalStatus: 'failed';
    originalError: 'FORMAL_PROFESSIONAL_RESEARCH_CITATION_MISSING';
    originalCompletedAt: string;
    jobSnapshotSha256: string;
    recoveryId: string;
    receiptSha256: string;
  };
  formalSavedStageRecovery?: {
    originalStatus: 'failed';
    originalError: string;
    originalCompletedAt: string;
    sourceJobSha256: string;
    sourceSnapshotSha256: string;
    repairSnapshotSha256: string;
    recoveryId: string;
    receiptSha256: string;
  };
  error?: string;
}

function jobFilePath(jobId: string) {
  return path.join(CLASSROOM_JOBS_DIR, `${jobId}.json`);
}

function formalDispatchMarkerPath(jobId: string) {
  return path.join(CLASSROOM_JOBS_DIR, `${jobId}.formal-dispatch-started.json`);
}

function buildInputSummary(input: GenerateClassroomInput): ClassroomGenerationJob['inputSummary'] {
  return {
    requirementPreview:
      input.requirement.length > 200 ? `${input.requirement.slice(0, 197)}...` : input.requirement,
    hasPdf: !!input.pdfContent,
    pdfTextLength: input.pdfContent?.text.length || 0,
    pdfImageCount: input.pdfContent?.images.length || 0,
  };
}

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, item]) => [key, canonical(item)]),
    );
  }
  return value;
}

function canonicalJson(value: unknown): string {
  return JSON.stringify(canonical(value));
}

function sha256(value: string | Uint8Array): string {
  return createHash('sha256').update(value).digest('hex');
}

function formalJobId(runtimeRequestId: string): string {
  return `omformal_${sha256(runtimeRequestId).slice(0, 24)}`;
}

async function writeJsonFileExclusiveAtomic(filePath: string, data: unknown): Promise<boolean> {
  await assertCourseStorageFileWritable(filePath);
  await ensureClassroomJobsDir();
  const tempPath = `${filePath}.${process.pid}.${Date.now()}.${Math.random()
    .toString(16)
    .slice(2)}.tmp`;
  const handle = await fs.open(tempPath, 'wx');
  try {
    await handle.writeFile(JSON.stringify(data, null, 2), 'utf8');
    await handle.sync();
  } finally {
    await handle.close();
  }
  try {
    await fs.link(tempPath, filePath);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') return false;
    throw error;
  } finally {
    await fs.unlink(tempPath).catch(() => undefined);
  }
}

/** Simple per-job mutex to serialize read-modify-write on the same job file. */
const jobLocks = new Map<string, Promise<void>>();

async function withJobLock<T>(jobId: string, fn: () => Promise<T>): Promise<T> {
  const prev = jobLocks.get(jobId) ?? Promise.resolve();
  let resolve: () => void;
  const next = new Promise<void>((r) => {
    resolve = r;
  });
  jobLocks.set(jobId, next);
  try {
    await prev;
    return await fn();
  } finally {
    resolve!();
    if (jobLocks.get(jobId) === next) jobLocks.delete(jobId);
  }
}

/** Max age (ms) before a "running" job without an active runner is considered stale. */
const STALE_JOB_TIMEOUT_MS = 30 * 60 * 1000; // 30 minutes

function markStaleIfNeeded(job: ClassroomGenerationJob): ClassroomGenerationJob {
  if (job.status !== 'running') return job;
  const updatedAt = new Date(job.updatedAt).getTime();
  if (Date.now() - updatedAt > STALE_JOB_TIMEOUT_MS) {
    if (job.runtimeRequestId) {
      return {
        ...job,
        dispatchAmbiguous: true,
        message: 'Formal generation is stale and its dispatch outcome is unknown',
      };
    }
    return {
      ...job,
      status: 'failed',
      step: 'failed',
      message: 'Job appears stale (no progress update for 30 minutes)',
      error: 'Stale job: process may have restarted during generation',
      completedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  }
  return job;
}

export function isValidClassroomJobId(jobId: string): boolean {
  return /^[a-zA-Z0-9_-]+$/.test(jobId);
}

export async function createClassroomGenerationJob(
  jobId: string,
  input: GenerateClassroomInput,
): Promise<ClassroomGenerationJob> {
  const now = new Date().toISOString();
  const job: ClassroomGenerationJob = {
    id: jobId,
    status: 'queued',
    step: 'queued',
    progress: 0,
    message: 'Classroom generation job queued',
    createdAt: now,
    updatedAt: now,
    inputSummary: buildInputSummary(input),
    scenesGenerated: 0,
  };

  await ensureClassroomJobsDir();
  await writeJsonFileAtomic(jobFilePath(jobId), job);
  return job;
}

export async function createOrGetFormalClassroomGenerationJob(
  input: GenerateClassroomInput,
): Promise<{ job: ClassroomGenerationJob; created: boolean }> {
  assertMiraFormalGenerationInput(input);
  const jobId = formalJobId(input.runtimeRequestId);
  const formalInput = JSON.parse(JSON.stringify(canonical(input))) as GenerateClassroomInput;
  const inputSha256 = sha256(JSON.stringify(formalInput));
  return withJobLock(jobId, async () => {
    const existing = await readClassroomGenerationJob(jobId);
    if (existing) {
      if (
        existing.runtimeRequestId !== input.runtimeRequestId ||
        existing.formalContractVersion !== MIRA_FORMAL_RUNTIME_CONTRACT_VERSION ||
        existing.formalInputSha256 !== inputSha256
      ) {
        throw new Error('FORMAL_RUNTIME_REQUEST_CONFLICT');
      }
      return { job: existing, created: false };
    }
    const now = new Date().toISOString();
    const job: ClassroomGenerationJob = {
      id: jobId,
      status: 'queued',
      step: 'queued',
      progress: 0,
      message: 'Classroom generation job queued',
      createdAt: now,
      updatedAt: now,
      runtimeRequestId: input.runtimeRequestId,
      formalContractVersion: MIRA_FORMAL_RUNTIME_CONTRACT_VERSION,
      formalInputSha256: inputSha256,
      formalInput,
      inputSummary: buildInputSummary(input),
      scenesGenerated: 0,
    };
    const created = await writeJsonFileExclusiveAtomic(jobFilePath(jobId), job);
    if (created) return { job, created: true };
    const winner = await readStoredClassroomGenerationJob(jobId);
    if (
      !winner ||
      winner.runtimeRequestId !== input.runtimeRequestId ||
      winner.formalContractVersion !== MIRA_FORMAL_RUNTIME_CONTRACT_VERSION ||
      winner.formalInputSha256 !== inputSha256
    ) {
      throw new Error('FORMAL_RUNTIME_REQUEST_CONFLICT');
    }
    return { job: winner, created: false };
  });
}

export async function claimFormalClassroomGenerationDispatch(jobId: string): Promise<boolean> {
  const job = await readStoredClassroomGenerationJob(jobId);
  if (
    !job ||
    job.status !== 'queued' ||
    !job.runtimeRequestId ||
    !job.formalInput ||
    !job.formalInputSha256 ||
    sha256(JSON.stringify(canonical(job.formalInput))) !== job.formalInputSha256
  ) {
    return false;
  }
  return writeJsonFileExclusiveAtomic(formalDispatchMarkerPath(jobId), {
    schemaVersion: 'mira.openmaic.formal-dispatch-start.v1',
    jobId,
    runtimeRequestId: job.runtimeRequestId,
    formalInputSha256: job.formalInputSha256,
    startedAt: new Date().toISOString(),
  });
}

/** A restart may reattach completion, but may never claim a second dispatch. */
export async function readResumableFormalClassroomGenerationJob(
  jobId: string,
): Promise<ClassroomGenerationJob | null> {
  const job = await readStoredClassroomGenerationJob(jobId);
  if (
    !job || job.status !== 'running' || !job.runtimeRequestId || !job.formalInput ||
    job.id !== formalJobId(job.runtimeRequestId) ||
    job.formalContractVersion !== MIRA_FORMAL_RUNTIME_CONTRACT_VERSION ||
    job.formalInput.runtimeRequestId !== job.runtimeRequestId ||
    sha256(JSON.stringify(canonical(job.formalInput))) !== job.formalInputSha256
  ) return null;
  assertMiraFormalGenerationInput(job.formalInput);
  try {
    const marker = JSON.parse(await readCourseStorageFile(formalDispatchMarkerPath(jobId), 'utf-8'));
    if (
      marker.schemaVersion !== 'mira.openmaic.formal-dispatch-start.v1' ||
      marker.jobId !== job.id || marker.runtimeRequestId !== job.runtimeRequestId ||
      marker.formalInputSha256 !== job.formalInputSha256
    ) return null;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
  return job;
}

export async function readClassroomGenerationJobByRuntimeRequestId(
  runtimeRequestId: string,
): Promise<ClassroomGenerationJob | null> {
  if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(runtimeRequestId)) {
    throw new Error('FORMAL_RUNTIME_REQUEST_ID_INVALID');
  }
  const job = await readClassroomGenerationJob(formalJobId(runtimeRequestId));
  if (!job) return null;
  if (job.runtimeRequestId !== runtimeRequestId) {
    throw new Error('FORMAL_RUNTIME_REQUEST_CONFLICT');
  }
  return job;
}

export async function readClassroomGenerationJob(
  jobId: string,
): Promise<ClassroomGenerationJob | null> {
  const job = await readStoredClassroomGenerationJob(jobId);
  if (!job) return null;
  const observed = markStaleIfNeeded(job);
  if (observed.runtimeRequestId && observed.status === 'queued') {
    try {
      await accessCourseStorageFile(formalDispatchMarkerPath(jobId));
      return {
        ...observed,
        dispatchAmbiguous: true,
        message: 'Formal dispatch started but no durable running state is available',
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }
  return observed;
}

async function readStoredClassroomGenerationJob(
  jobId: string,
): Promise<ClassroomGenerationJob | null> {
  try {
    return await readCourseStorageJson<ClassroomGenerationJob>(jobFilePath(jobId));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return null;
    }
    throw error;
  }
}

export async function updateClassroomGenerationJob(
  jobId: string,
  patch: Partial<ClassroomGenerationJob>,
): Promise<ClassroomGenerationJob> {
  return withJobLock(jobId, async () => {
    const existing = await readStoredClassroomGenerationJob(jobId);
    if (!existing) {
      throw new Error(`Classroom generation job not found: ${jobId}`);
    }

    const updated: ClassroomGenerationJob = {
      ...existing,
      ...patch,
      updatedAt: new Date().toISOString(),
    };

    inheritCourseStorageVersion(updated, existing);
    await writeJsonFileAtomic(jobFilePath(jobId), updated);
    return updated;
  });
}

export async function markClassroomGenerationJobRunning(
  jobId: string,
): Promise<ClassroomGenerationJob> {
  return withJobLock(jobId, async () => {
    const existing = await readStoredClassroomGenerationJob(jobId);
    if (!existing) {
      throw new Error(`Classroom generation job not found: ${jobId}`);
    }

    const updated: ClassroomGenerationJob = {
      ...existing,
      status: 'running',
      startedAt: existing.startedAt || new Date().toISOString(),
      message: 'Classroom generation started',
      updatedAt: new Date().toISOString(),
    };

    inheritCourseStorageVersion(updated, existing);
    await writeJsonFileAtomic(jobFilePath(jobId), updated);
    return updated;
  });
}

export async function updateClassroomGenerationJobProgress(
  jobId: string,
  progress: ClassroomGenerationProgress,
): Promise<ClassroomGenerationJob> {
  return updateClassroomGenerationJob(jobId, {
    status: 'running',
    step: progress.step,
    progress: progress.progress,
    message: progress.message,
    scenesGenerated: progress.scenesGenerated,
    totalScenes: progress.totalScenes,
  });
}

export async function markClassroomGenerationJobSucceeded(
  jobId: string,
  result: GenerateClassroomResult,
): Promise<ClassroomGenerationJob> {
  return updateClassroomGenerationJob(jobId, {
    status: 'succeeded',
    step: 'completed',
    progress: 100,
    message: 'Classroom generation completed',
    completedAt: new Date().toISOString(),
    scenesGenerated: result.scenesCount,
    result: {
      classroomId: result.id,
      url: result.url,
      scenesCount: result.scenesCount,
      ...(result.speechActionCount !== undefined
        ? { speechActionCount: result.speechActionCount }
        : {}),
      ...(result.formalAudio ? { formalAudio: result.formalAudio } : {}),
      ...(result.narrationAssets ? { narrationAssets: result.narrationAssets } : {}),
      ...(result.professionalCreation ? { professionalCreation: result.professionalCreation } : {}),
      ...(result.research ? { research: result.research } : {}),
      ...(result.media ? { media: result.media } : {}),
      ...(result.video ? { video: result.video } : {}),
    },
  });
}

export async function markClassroomGenerationJobFailed(
  jobId: string,
  error: string,
): Promise<ClassroomGenerationJob> {
  return updateClassroomGenerationJob(jobId, {
    status: 'failed',
    step: 'failed',
    message: 'Classroom generation failed',
    completedAt: new Date().toISOString(),
    error,
  });
}

/**
 * Atomically promote the one exact citation-recovery source job. The original
 * terminal bytes are the compare token; no ordinary generation transition is
 * reused, and a repeated call is accepted only when the same recovery receipt
 * is already present.
 */
export async function promoteFailedFormalClassroomGenerationJobFromCitationRecovery(input: {
  jobId: string;
  expected: {
    error: 'FORMAL_PROFESSIONAL_RESEARCH_CITATION_MISSING';
    formalInputSha256: string;
    completedAt: string;
    jobSnapshotSha256: string;
  };
  recovery: {
    recoveryId: string;
    receiptSha256: string;
  };
  result: NonNullable<ClassroomGenerationJob['result']>;
}): Promise<{ job: ClassroomGenerationJob; applied: boolean }> {
  if (
    !isValidClassroomJobId(input.jobId) ||
    input.expected.error !== 'FORMAL_PROFESSIONAL_RESEARCH_CITATION_MISSING' ||
    !/^[a-f0-9]{64}$/u.test(input.expected.formalInputSha256) ||
    !/^[a-f0-9]{64}$/u.test(input.expected.jobSnapshotSha256) ||
    !/^[a-f0-9]{64}$/u.test(input.recovery.receiptSha256) ||
    !/^[A-Za-z0-9_-]+$/u.test(input.recovery.recoveryId)
  ) {
    throw new Error('FORMAL_CITATION_RECOVERY_PROMOTION_INVALID');
  }
  return withJobLock(input.jobId, async () => {
    const raw = await readCourseStorageFile(jobFilePath(input.jobId));
    const existing = parseCourseStorageJson<ClassroomGenerationJob>(raw);
    const audit = existing.formalCitationRecovery;
    if (existing.status === 'succeeded') {
      if (
        existing.formalInputSha256 === input.expected.formalInputSha256 &&
        audit?.originalStatus === 'failed' &&
        audit.originalError === input.expected.error &&
        audit.originalCompletedAt === input.expected.completedAt &&
        audit.jobSnapshotSha256 === input.expected.jobSnapshotSha256 &&
        audit.recoveryId === input.recovery.recoveryId &&
        audit.receiptSha256 === input.recovery.receiptSha256 &&
        canonicalJson(existing.result) === canonicalJson(input.result)
      ) {
        return { job: existing, applied: false };
      }
      throw new Error('FORMAL_CITATION_RECOVERY_PROMOTION_CONFLICT');
    }
    if (
      existing.status !== 'failed' ||
      existing.error !== input.expected.error ||
      existing.formalInputSha256 !== input.expected.formalInputSha256 ||
      existing.completedAt !== input.expected.completedAt ||
      sha256(raw) !== input.expected.jobSnapshotSha256 ||
      existing.formalCitationRecovery !== undefined
    ) {
      throw new Error('FORMAL_CITATION_RECOVERY_SOURCE_MISMATCH');
    }
    const completedAt = new Date().toISOString();
    const updated: ClassroomGenerationJob = {
      ...existing,
      status: 'succeeded',
      step: 'completed',
      progress: 100,
      message: 'Classroom generation completed through formal citation recovery',
      updatedAt: completedAt,
      completedAt,
      scenesGenerated: input.result.scenesCount,
      totalScenes: input.result.scenesCount,
      result: input.result,
      formalCitationRecovery: {
        originalStatus: 'failed',
        originalError: input.expected.error,
        originalCompletedAt: input.expected.completedAt,
        jobSnapshotSha256: input.expected.jobSnapshotSha256,
        recoveryId: input.recovery.recoveryId,
        receiptSha256: input.recovery.receiptSha256,
      },
      error: undefined,
    };
    inheritCourseStorageVersion(updated, existing);
    await writeJsonFileAtomic(jobFilePath(input.jobId), updated);
    return { job: updated, applied: true };
  });
}
