import { createLogger } from '@/lib/logger';
import { generateClassroom, type GenerateClassroomInput } from '@/lib/server/classroom-generation';
import { getServerPersistenceProvider } from '@/lib/persistence/server-provider';
import { resumeMiraFormalProfessionalClassroom } from '@/lib/server/mira-formal-professional-classroom';
import {
  markClassroomGenerationJobFailed,
  markClassroomGenerationJobRunning,
  markClassroomGenerationJobSucceeded,
  claimFormalClassroomGenerationDispatch,
  readResumableFormalClassroomGenerationJob,
  updateClassroomGenerationJobProgress,
} from '@/lib/server/classroom-job-store';

const log = createLogger('ClassroomJob');
const JOB_RUNNERS_KEY = Symbol.for('mira.formal-classroom-job.runners');
const globalState = globalThis as typeof globalThis & {
  [JOB_RUNNERS_KEY]?: Map<string, Promise<void>>;
};
const runningJobs = (globalState[JOB_RUNNERS_KEY] ??= new Map<string, Promise<void>>());

// A PostgreSQL session lock survives HTTP requests and is released by the
// server on process exit. It also excludes duplicate owners across bundles
// and processes without creating another Agent, job, or dispatch receipt.
async function withFormalJobOwner(
  jobId: string,
  body: (assertOwner: () => Promise<void>) => Promise<void>,
): Promise<void> {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) throw new Error('FORMAL_PROFESSIONAL_AGENT_RUNTIME_NOT_CONFIGURED');
  const { pool } = await getServerPersistenceProvider(connectionString);
  const client = await pool.connect();
  const key = `mira.formal-classroom-completion:${jobId}`;
  let locked = false;
  let lost = false;
  const onError = () => { lost = true; };
  client.on('error', onError);
  const assertOwner = async () => {
    // Shutdown closes the shared pool after draining the Agent runner. This
    // checked-out advisory-lock client can still answer SELECT 1 while the
    // store's next pool query already rejects. Preserve the durable job for
    // reattachment instead of recording that shutdown as a content failure.
    if (pool.ending || pool.ended) lost = true;
    if (!lost) {
      try { await client.query('SELECT 1'); } catch { lost = true; }
    }
    if (lost) throw new Error('FORMAL_CLASSROOM_OWNER_LOST');
  };
  try {
    const result = await client.query<{ acquired: boolean }>(
      'SELECT pg_try_advisory_lock(hashtextextended($1, 0)) AS acquired', [key],
    );
    locked = result.rows[0]?.acquired === true;
    if (locked) await body(assertOwner);
  } finally {
    if (locked) {
      await client.query('SELECT pg_advisory_unlock(hashtextextended($1, 0))', [key])
        .catch(() => {});
    }
    client.removeListener('error', onError);
    client.release(lost);
  }
}

export function runClassroomGenerationJob(
  jobId: string,
  input: GenerateClassroomInput,
  baseUrl: string,
): Promise<void> {
  const existing = runningJobs.get(jobId);
  if (existing) {
    return existing;
  }

  const execute = async (assertOwner: () => Promise<void> = async () => {}) => {
    let authorityVerified = !input.runtimeRequestId;
    try {
      let resume = false;
      if (input.runtimeRequestId) {
        const claimed = await claimFormalClassroomGenerationDispatch(jobId);
        if (!claimed) {
          const saved = await readResumableFormalClassroomGenerationJob(jobId);
          if (!saved || JSON.stringify(saved.formalInput) !== JSON.stringify(input)) return;
          resume = true;
        }
        authorityVerified = true;
      }
      await assertOwner();
      await markClassroomGenerationJobRunning(jobId);

      const generate = resume ? resumeMiraFormalProfessionalClassroom : generateClassroom;
      const result = await generate(input, {
        baseUrl,
        onProgress: async (progress) => {
          await assertOwner();
          await updateClassroomGenerationJobProgress(jobId, progress);
        },
      });

      await assertOwner();
      await markClassroomGenerationJobSucceeded(jobId, result);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      log.error(`Classroom generation job ${jobId} failed:`, error);
      // A lost owner leaves durable work intact for the next authorized poll.
      if (
        !authorityVerified || message === 'FORMAL_CLASSROOM_OWNER_LOST' ||
        message === 'FORMAL_PROFESSIONAL_SESSION_MISSING' ||
        message === 'FORMAL_PROFESSIONAL_SESSION_CONFLICT'
      ) return;
      try {
        await assertOwner();
        await markClassroomGenerationJobFailed(jobId, message);
      } catch (markFailedError) {
        log.error(`Failed to persist failed status for job ${jobId}:`, markFailedError);
      }
    }
  };
  const jobPromise = (input.runtimeRequestId ? withFormalJobOwner(jobId, execute) : execute())
    .catch((error) => log.error(`Unable to acquire classroom job owner ${jobId}:`, error))
    .finally(() => runningJobs.delete(jobId));

  runningJobs.set(jobId, jobPromise);
  return jobPromise;
}
