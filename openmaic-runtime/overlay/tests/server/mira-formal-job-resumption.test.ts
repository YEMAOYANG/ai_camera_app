import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('formal job restart authority', () => {
  let cwd: string;
  let root: string;
  beforeEach(async () => {
    cwd = process.cwd();
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'mira-job-resume-'));
    process.chdir(root);
    vi.resetModules();
  });
  afterEach(async () => {
    process.chdir(cwd);
    await fs.rm(root, { recursive: true, force: true });
  });
  async function fixture() {
    const policy = await import('@/lib/server/mira-formal-generation-policy');
    const store = await import('@/lib/server/classroom-job-store');
    const input = {
      requirement: 'locked formal brief', runtimeRequestId: 'mira-restart-authority-1',
      formalRuntimeContract: policy.MIRA_FORMAL_RUNTIME_CLASSROOM_CONTRACT,
      coursewareAuthority: policy.MIRA_COURSEWARE_AUTHORITY,
      professionalCreationPolicy: policy.MIRA_LEGACY_PROFESSIONAL_CREATION_POLICY,
      enableWebSearch: true, enableImageGeneration: false, enableVideoGeneration: false,
      enableTTS: false, agentMode: 'generate' as const,
    };
    const { job } = await store.createOrGetFormalClassroomGenerationJob(input);
    return { store, input, job };
  }
  it('reattaches only the original running dispatch and never claims it twice', async () => {
    const { store, job } = await fixture();
    expect(await store.readResumableFormalClassroomGenerationJob(job.id)).toBeNull();
    expect(await store.claimFormalClassroomGenerationDispatch(job.id)).toBe(true);
    await store.markClassroomGenerationJobRunning(job.id);
    expect(await store.readResumableFormalClassroomGenerationJob(job.id)).toMatchObject({ id: job.id, status: 'running' });
    expect(await store.claimFormalClassroomGenerationDispatch(job.id)).toBe(false);
  });
  it('rejects missing or altered durable dispatch authority', async () => {
    const { store, job } = await fixture();
    await store.markClassroomGenerationJobRunning(job.id);
    expect(await store.readResumableFormalClassroomGenerationJob(job.id)).toBeNull();
    const marker = path.join(root, 'data/classroom-jobs', `${job.id}.formal-dispatch-started.json`);
    await fs.writeFile(marker, JSON.stringify({ schemaVersion: 'mira.openmaic.formal-dispatch-start.v1', jobId: job.id, runtimeRequestId: job.runtimeRequestId, formalInputSha256: 'wrong' }));
    expect(await store.readResumableFormalClassroomGenerationJob(job.id)).toBeNull();
  });
  it('rejects changed input and terminal jobs', async () => {
    const { store, job, input } = await fixture();
    await store.claimFormalClassroomGenerationDispatch(job.id);
    await store.markClassroomGenerationJobRunning(job.id);
    await store.updateClassroomGenerationJob(job.id, { formalInput: { ...input, requirement: 'changed' } });
    expect(await store.readResumableFormalClassroomGenerationJob(job.id)).toBeNull();
    await store.updateClassroomGenerationJob(job.id, { formalInput: input, status: 'succeeded' });
    expect(await store.readResumableFormalClassroomGenerationJob(job.id)).toBeNull();
  });
  it('requires a new request identity for the image policy and persists its media receipt', async () => {
    const { store, input, job } = await fixture();
    const policy = await import('@/lib/server/mira-formal-generation-policy');
    const { buildMiraFormalMediaReceipt } = await import('@/lib/server/mira-formal-media');
    const imageInput = {
      ...input,
      enableImageGeneration: true,
      professionalCreationPolicy: policy.MIRA_PROFESSIONAL_CREATION_POLICY,
    };
    await expect(store.createOrGetFormalClassroomGenerationJob(imageInput))
      .rejects.toThrow('FORMAL_RUNTIME_REQUEST_CONFLICT');
    const created = await store.createOrGetFormalClassroomGenerationJob({
      ...imageInput, runtimeRequestId: 'new-image-policy-request',
    });
    expect(created.job.formalInputSha256).not.toBe(job.formalInputSha256);
    const media = await buildMiraFormalMediaReceipt({
      runtimeRequestId: 'new-image-policy-request', buildItemId: 'build-image-1',
      classroomId: 'stage-image-1', sessionId: 'image-session', scenes: [], traces: [],
    });
    await store.markClassroomGenerationJobSucceeded(created.job.id, {
      id: 'stage-image-1', url: 'http://runtime.test/classroom/stage-image-1',
      stage: {} as import('@/lib/types/stage').Stage, scenes: [], scenesCount: 0,
      createdAt: new Date().toISOString(), media,
    });
    expect((await store.readClassroomGenerationJob(created.job.id))?.result?.media).toEqual(media);
    expect((await store.readClassroomGenerationJob(job.id))?.formalInput).toEqual(input);
    expect((await store.readClassroomGenerationJob(job.id))?.result?.media).toBeUndefined();
  });
});
