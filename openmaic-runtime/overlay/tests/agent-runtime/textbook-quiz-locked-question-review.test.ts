import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { PGlite } from '@electric-sql/pglite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ensureAssetSchema } from '@openmaic/storage/asset/pg';
import { ensureDocumentSchema, type Queryable } from '@openmaic/storage/document/pg';
import { ensureAgentSessionSchema } from '@openmaic/storage/agent-session/pg';
import { ensureStageMetaSchema } from '@/lib/persistence/stage-meta';
import { createOwnerBoundDocumentStore } from '@/lib/persistence/owner-bound-document-store';
import { validateAppScene, validateAppStage } from '@/lib/document-store/validators';
import { createTextbookAuthoringGuard, textbookCanonical, textbookDigest, type FrozenTextbookContract } from '@/lib/server/mira-textbook-scene-contract';
import { inspectQuizLockedQuestionReview } from '@/lib/server/mira-textbook-quiz-locked-question-review';
import { prepareRejectedQuizLockedQuestionReview, runRejectedQuizLockedQuestionReview,
  prepareRejectedQuizFrozenSpeechRepair, runRejectedQuizFrozenSpeechRepair, runRejectedQuizRepair,
  type QuizLockedQuestionReviewInput } from '@/lib/server/mira-textbook-rejected-scene-repair';
import type { CourseStore } from '@/lib/server/agent-runtime/course-tools';
import frozenFixture from '../fixtures/textbook-scene-contract.v1.json';

type Json = Record<string, any>;
const hash = (v: string | Buffer) => createHash('sha256').update(v).digest('hex');
const cookie = '11111111-1111-4111-8111-111111111111';
const owner = `anon:${cookie}`, stageId = 'stage-quiz-review', sessionId = 'session-quiz-review';
const question = '听老师读：xué。请找出对应的两块积木。', analysis = '这两块拼在一起读 xué。';
function fixture(withVisual = true) {
  const frozen = structuredClone(frozenFixture) as FrozenTextbookContract;
  frozen.contract.pagePlan = [{ page: 1, title: '听音选图', type: 'quiz', move: '听音选图', questionIds: ['q-one'] },
    { page: 2, title: '后续观察', type: 'interactive', widgetType: 'simulation', move: '看图' }];
  frozen.contract.lockedAssessments = [{ id: 'q-one', page: 1, type: 'single', question, questionSpeechRequired: question,
    choices: ['A', 'B', 'C'].map((value, i) => ({ value, label: `第${i + 1}幅图`, asset: `picture-${value}` })), answer: 'C', analysis, points: 10 }];
  frozen.sha256 = textbookDigest(frozen.contract);
  const optionVisuals = Object.fromEntries(['A', 'B', 'C'].map(value => [value, { kind: 'image', src: `/api/classroom-media/${stageId}/media/${value}.png`, alt: `第${value}组构件` }]));
  const original: Json = { id: 'quiz-one', stageId, order: 1, title: '听音选图', type: 'quiz', createdAt: 2, updatedAt: 3,
    content: { type: 'quiz', questions: [{ id: 'q-one', type: 'single', question, points: 10, options: ['A', 'B', 'C'].map((value, i) => ({ value, label: `第${i + 1}幅图` })), answer: ['C'], analysis, hasAnswer: true, optionVisuals,
      ...(withVisual ? { visual: structuredClone(optionVisuals.C) } : {}) }] }, actions: [{ id: 'original-intro', type: 'speech', text: '我们换个地方自己来找一找。' }] };
  const revised = structuredClone(original); revised.actions[0].text = question; delete revised.content.questions[0].visual;
  return { frozen, original, revised };
}
const inspect = (f: ReturnType<typeof fixture>) => inspectQuizLockedQuestionReview(f.original, f.revised, f.frozen, textbookDigest(f.original));

describe('pure locked-question review is an exact two-leaf transformation', () => {
  it.each([true, false])('records exact text provenance and optional answer-reference witness: %s', withVisual => {
    const f = fixture(withVisual), m = inspect(f);
    expect(m.speechReplacement.originalTextSha256).toBe(hash(f.original.actions[0].text));
    expect(m.speechReplacement.revisedText).toBe(question); expect(m.speechReplacement.revisedTextSha256).toBe(hash(question));
    expect(m.removedAnswerReference === null).toBe(!withVisual);
    if (withVisual) expect(m.removedAnswerReference?.sameImageSrc).toBe(f.original.content.questions[0].optionVisuals.C.src);
    expect(m.providerCalls).toBe(0); expect(m.verification).toBe('static_only_not_play_audio_or_publication');
    const { sha256, ...body } = m; expect(sha256).toBe(textbookDigest(body));
    expect(f.original.actions[0].text).not.toBe(question);
  });
  it('keeps required target pictures and non-speech actions only when unchanged', () => {
    const f = fixture(); const lock = f.frozen.contract.lockedAssessments[0]; lock.visualAsset = 'picture-C'; f.frozen.sha256 = textbookDigest(f.frozen.contract);
    f.revised.content.questions[0].visual = structuredClone(f.original.content.questions[0].visual);
    f.original.actions.unshift({ id: 'pause', type: 'wait', duration: 100 }); f.revised.actions.unshift({ id: 'pause', type: 'wait', duration: 100 });
    expect(inspect(f).speechReplacement.actionIndex).toBe(1);
  });
  it.each(['question','analysis','answer','options-order','option-label','picture-src','picture-alt','extra-hint','visual-add','scene-id','stage','order','title','createdAt','updatedAt','metadata','speech-id','speech-fields','extra-speech','analysis-speech','extra-action','null-question'])('rejects revised override: %s', kind => {
    const f = fixture(false), s = f.revised, q = s.content.questions[0];
    if (kind === 'question') q.question += '改'; if (kind === 'analysis') q.analysis += '改'; if (kind === 'answer') q.answer = ['A'];
    if (kind === 'options-order') q.options.reverse(); if (kind === 'option-label') q.options[0].label = '选我';
    if (kind === 'picture-src') q.optionVisuals.C.src = q.optionVisuals.A.src; if (kind === 'picture-alt') q.optionVisuals.C.alt = '正确';
    if (kind === 'extra-hint') q.hint = '选C'; if (kind === 'visual-add') q.visual = structuredClone(q.optionVisuals.C);
    if (kind === 'scene-id') s.id += '-other'; if (kind === 'stage') s.stageId += '-other'; if (kind === 'order') s.order = 2;
    if (kind === 'title') s.title += '改'; if (kind === 'createdAt') s.createdAt++; if (kind === 'updatedAt') s.updatedAt++;
    if (kind === 'metadata') s.metadata = { approved: true }; if (kind === 'speech-id') s.actions[0].id = 'new';
    if (kind === 'speech-fields') s.actions[0].agentId = 'other'; if (kind === 'extra-speech') s.actions.push({ id: 'guide', type: 'speech', text: '选一选' });
    if (kind === 'analysis-speech') s.actions[0].text = analysis; if (kind === 'extra-action') s.actions.push({ id: 'wait', type: 'wait', duration: 10 });
    if (kind === 'null-question') s.content.questions[0] = null;
    expect(() => inspect(f)).toThrow(/TEXTBOOK_REPAIR_QUIZ_LOCKED_/);
  });
  it.each(['multiple-speech','already-correct','wrong-original-question','wrong-original-answer','wrong-page','wrong-question-id','duplicate-lock','missing-lock','wrong-lock-answer','required-visual','nonanswer-visual','audio-original','audio-revised','audio-nested','unknown-visual-field'])('rejects incompatible original/frozen scope: %s', kind => {
    const f = fixture(), q = f.original.content.questions[0], lock = f.frozen.contract.lockedAssessments[0];
    if (kind === 'multiple-speech') f.original.actions.push({ id: 'extra', type: 'speech', text: '另读一句' });
    if (kind === 'already-correct') f.original.actions[0].text = question;
    if (kind === 'wrong-original-question') q.question += '改'; if (kind === 'wrong-original-answer') q.answer = ['A'];
    if (kind === 'wrong-page') f.frozen.contract.pagePlan[0].title = '另一页';
    if (kind === 'wrong-question-id') f.frozen.contract.pagePlan[0].questionIds = ['unknown'];
    if (kind === 'duplicate-lock') f.frozen.contract.lockedAssessments.push(structuredClone(lock));
    if (kind === 'missing-lock') f.frozen.contract.lockedAssessments = [];
    if (kind === 'wrong-lock-answer') lock.answer = 'A';
    if (kind === 'required-visual') lock.visualAsset = 'picture-C';
    if (kind === 'nonanswer-visual') q.visual = structuredClone(q.optionVisuals.A);
    if (kind === 'audio-original') f.original.actions[0].audioUrl = '/formal.wav';
    if (kind === 'audio-revised') f.revised.actions[0].audioId = 'formal';
    if (kind === 'audio-nested') f.original.metadata = { audioMetadata: { provider: 'formal' } };
    if (kind === 'unknown-visual-field') q.optionVisuals.C.style = 'green';
    f.frozen.sha256 = textbookDigest(f.frozen.contract);
    expect(() => inspect(f)).toThrow(/TEXTBOOK_REPAIR_QUIZ_LOCKED_/);
  });
  it.each(['questionAudioUrl', 'feedbackAudioUrl', 'questionAudioMetadata', 'questionAudioBinding'].flatMap(key =>
    ['original', 'revised'].flatMap(side => [null, '', '/formal.wav'].map(value => ({ key, side, value }))),
  ))('rejects known nested quiz audio fields even when empty: $side $key=$value', ({ key, side, value }) => {
    const f = fixture();
    f[side as 'original' | 'revised'].content.questions[0][key] = value;
    expect(() => inspect(f)).toThrow('TEXTBOOK_REPAIR_QUIZ_LOCKED_AUDIO_PRESENT');
  });
  it.each(['missing-page', 'missing-order'])('rejects absent page identity without accessing undefined: %s', kind => {
    const f = fixture();
    if (kind === 'missing-page') f.frozen.contract.pagePlan = [];
    else { delete f.original.order; delete f.revised.order; }
    f.frozen.sha256 = textbookDigest(f.frozen.contract);
    expect(() => inspect(f)).toThrow('TEXTBOOK_REPAIR_QUIZ_LOCKED_PAGE');
  });
  it('rejects source or frozen digest mismatch instead of trusting caller hashes', () => {
    const f = fixture(); expect(() => inspectQuizLockedQuestionReview(f.original, f.revised, f.frozen, '0'.repeat(64))).toThrow('ORIGINAL_SHA');
    f.frozen.contract.pagePlan[0].move = 'changed'; expect(() => inspect(f)).toThrow('FROZEN_SHA');
  });
});

class Pool {
  constructor(readonly db: PGlite) {}
  query = (sql: string, args?: unknown[]) => this.db.query(sql, args);
  connect = async () => ({ query: this.query, release() {} });
}
describe('offline locked quiz CLI mode preserves real SQL/store/guard fences', () => {
  let root: string, db: PGlite, pool: Pool, env: { pool: Pool; dataDir: string }, input: QuizLockedQuestionReviewInput;
  let f: ReturnType<typeof fixture>, store: ReturnType<typeof createOwnerBoundDocumentStore>, archiveBytes: Buffer, later: any;
  const ledgerPath = () => path.join(root, 'classrooms', stageId, 'textbook-authoring-candidate.json');
  const readLedger = async () => JSON.parse(await fs.readFile(ledgerPath(), 'utf8'));
  const document = () => store.loadDocument(stageId);
  const repairDir = (plan: Json) => path.join(root, 'textbook-rejected-quiz-locked-question-reviews', hash(sessionId), stageId, plan.sha256);
  const prompt = () => '\nMIRA_TEXTBOOK_SCENE_AUTHORING_CONTRACT:\n' + JSON.stringify(f.frozen) + '\nEND_MIRA_TEXTBOOK_SCENE_AUTHORING_CONTRACT\n';
  beforeEach(async () => {
    root = await fs.realpath(await fs.mkdtemp(path.join(tmpdir(), 'quiz-locked-review-')));
    db = new PGlite(); await db.waitReady; pool = new Pool(db); env = { pool, dataDir: root }; f = fixture();
    const q: Queryable = { query: <R extends Record<string, unknown>>(text: string, args?: unknown[]) => db.query<R>(text, args) };
    await ensureDocumentSchema(q); await ensureAssetSchema(q); await ensureStageMetaSchema(q); await ensureAgentSessionSchema(q);
    await db.query('INSERT INTO agent_sessions(id,owner_id,prompt,stage_id,status) VALUES($1,$2,$3,$4,$5)', [sessionId, owner, prompt(), stageId, 'succeeded']);
    store = createOwnerBoundDocumentStore({ pool, ownerId: owner, validateScene: validateAppScene, validateStage: validateAppStage });
    await store.saveDocument({ stage: { id: stageId, name: 'Fixture', createdAt: 1, updatedAt: 1 }, scenes: [], outline: { producerRef: sessionId, outlines: [] } } as never);
    const mediaDir = path.join(root, 'classrooms', stageId, 'media'); await fs.mkdir(mediaDir, { recursive: true });
    const media = [];
    for (const [i, value] of ['A','B','C'].entries()) {
      await sharp({ create: { width: 64, height: 64, channels: 3, background: ['#ff0000','#00ff00','#0000ff'][i] } }).png().toFile(path.join(mediaDir, `${value}.png`));
      media.push({ src: f.original.content.questions[0].optionVisuals[value].src, assetKey: `picture-${value}` });
    }
    const guard = createTextbookAuthoringGuard(f.frozen, sessionId, { classroomsDir: path.join(root, 'classrooms'), rejectedScenesDir: path.join(root, 'textbook-rejected-scenes'), ownsStage: async () => true });
    const guarded = guard.wrapStore(store as unknown as CourseStore);
    await guard.context({ stageId, order: 1, type: 'quiz', title: '听音选图', media });
    let rejection: any;
    try { await guarded.putScene(stageId, f.original as never); } catch (error: any) { expect(error.message).toBe('TEXTBOOK_SCENE_QUIZ_SPEECH_MISMATCH'); rejection = error.rejection; }
    expect(rejection?.status).toBe('rejected');
    const archivePath = path.join(root, 'textbook-rejected-scenes', rejection.archiveId); archiveBytes = await fs.readFile(archivePath);
    await guard.context({ stageId, order: 2, type: 'interactive', title: '后续观察', widgetType: 'simulation', media: [media[0]] });
    later = { id: 'later', stageId, order: 2, title: '后续观察', type: 'interactive', content: { type: 'interactive', widgetType: 'simulation', widgetConfig: { type: 'simulation' }, url: '', html: `<html><head><meta name="mira-responsive-activity" content="low-reading-v1"></head><body><img src="${media[0].src}"><script type="application/json" id="mira-narration-cues">{"schemaVersion":"mira.interactive.narration-cues.v1","cues":[{"id":"look","text":"看一看。"}]}</script><script>document.querySelector('img').onclick=()=>window.miraNarrate('look');</script></body></html>` }, actions: [{ id: 'look', type: 'speech', text: '看一看。' }] };
    await guarded.putScene(stageId, later);
    const jobDir = path.join(root, 'job'); await fs.mkdir(jobDir);
    await fs.writeFile(path.join(jobDir, 'owner.cookies'), `# Netscape HTTP Cookie File\nlocalhost\tFALSE\t/\tTRUE\t0\tanonymous_id\t${cookie}\n`);
    await fs.writeFile(path.join(jobDir, 'state.json'), JSON.stringify({ sessionId }));
    await fs.writeFile(path.join(jobDir, 'dispatch.json'), JSON.stringify({ ownerFingerprint: hash(cookie) }));
    await fs.writeFile(path.join(jobDir, 'frozen.json'), JSON.stringify({ sceneContract: f.frozen }));
    const revisedScenePath = path.join(root, 'revised.json'), bytes = JSON.stringify(f.revised); await fs.writeFile(revisedScenePath, bytes);
    input = { jobDir, archivePath, archiveSha256: rejection.archiveSha256, revisedScenePath, revisedSceneSha256: hash(bytes), expectedCurrentDocumentSha256: textbookDigest(await document()), expectedCurrentCandidateSha256: (await readLedger()).sha256 };
  });
  afterEach(async () => { vi.restoreAllMocks(); await db.close(); await fs.rm(root, { recursive: true, force: true }); });
  it('prepares read-only after later authoring, restores exactly once, and keeps immutable history', async () => {
    const before = await document(), ledgerBytes = await fs.readFile(ledgerPath()), plan = await prepareRejectedQuizLockedQuestionReview(input, env);
    expect(plan.schemaVersion).toBe('mira.textbook.rejected-quiz-locked-question-review-plan.v1');
    expect(plan.archiveBeforeDocumentSha256).not.toBe(plan.beforeDocumentSha256);
    expect(plan.lockedQuestionReview).toEqual(inspect(f));
    expect(await document()).toEqual(before); expect(await fs.readFile(ledgerPath())).toEqual(ledgerBytes);
    await expect(fs.stat(repairDir(plan))).rejects.toMatchObject({ code: 'ENOENT' });
    const receipt = await runRejectedQuizLockedQuestionReview(plan, plan.sha256, env), after = (await document())!;
    expect(after.scenes).toEqual([f.revised, later]); expect(after.stage).toEqual(before!.stage); expect(after.outline).toEqual(before!.outline);
    expect(receipt.lockedQuestionReviewSha256).toBe(plan.lockedQuestionReview.sha256); expect(receipt.providerCalls).toBe(0);
    expect(await runRejectedQuizLockedQuestionReview(plan, plan.sha256, env)).toEqual(receipt);
    expect(JSON.parse(await fs.readFile(path.join(repairDir(plan), 'receipt.json'), 'utf8'))).toEqual(receipt);
    expect(await fs.readFile(input.archivePath)).toEqual(archiveBytes);
    expect((await readLedger()).assetBindings).toEqual(JSON.parse(ledgerBytes.toString()).assetBindings);
    expect((await db.query('SELECT status FROM agent_sessions')).rows).toEqual([{ status: 'succeeded' }]);
  });
  it.each(['running','queued','lease','session-owner','stage-owner','deleted','frozen'])('fails closed at prepare and run for %s', async kind => {
    const plan = await prepareRejectedQuizLockedQuestionReview(input, env), ledgerBytes = await fs.readFile(ledgerPath());
    if (kind === 'running' || kind === 'queued') await db.query('UPDATE agent_sessions SET status=$1', [kind]);
    if (kind === 'lease') await db.query("UPDATE agent_sessions SET lease_worker_id='worker'");
    if (kind === 'session-owner') await db.query("UPDATE agent_sessions SET owner_id='foreign'");
    if (kind === 'stage-owner') await db.query("UPDATE stage_meta SET owner_id='foreign'");
    if (kind === 'deleted') await db.query('UPDATE stage_meta SET deleted_at=now()');
    if (kind === 'frozen') await db.query("UPDATE agent_sessions SET prompt='changed'");
    await expect(prepareRejectedQuizLockedQuestionReview(input, env)).rejects.toThrow();
    await expect(runRejectedQuizLockedQuestionReview(plan, plan.sha256, env)).rejects.toThrow();
    expect((await db.query('SELECT id FROM document_scenes WHERE id=$1', [f.original.id])).rows).toEqual([]);
    expect(await fs.readFile(ledgerPath())).toEqual(ledgerBytes);
  });
  it.each(['document','candidate','existing-page','physical-media','wrong-current-sha','changed-review-bytes','changed-archive-bytes'])('retains live content and byte fences: %s', async kind => {
    const plan = await prepareRejectedQuizLockedQuestionReview(input, env);
    if (kind === 'document') { const d = (await document())!; await store.saveDocument({ ...d, stage: { ...d.stage, name: 'changed' } }); }
    if (kind === 'candidate') { const { sha256: _, ...b } = await readLedger(); b.extra = 'changed'; await fs.writeFile(ledgerPath(), JSON.stringify({ ...b, sha256: textbookDigest(b) })); }
    if (kind === 'existing-page') await store.putScene(stageId, f.revised as never);
    if (kind === 'physical-media') await fs.appendFile(path.join(root, 'classrooms', stageId, 'media', 'A.png'), 'changed');
    if (kind === 'wrong-current-sha') { plan.input.expectedCurrentDocumentSha256 = '0'.repeat(64); const { sha256: _, ...b } = plan; plan.sha256 = textbookDigest(b); }
    if (kind === 'changed-review-bytes') await fs.appendFile(input.revisedScenePath, ' ');
    if (kind === 'changed-archive-bytes') await fs.appendFile(input.archivePath, ' ');
    await expect(runRejectedQuizLockedQuestionReview(plan, plan.sha256, env)).rejects.toThrow();
    if (kind !== 'existing-page') expect((await document())!.scenes.map(s => s.id)).toEqual(['later']);
  });
  it('refuses extra caller payload, symbolic links, wrong approval, and re-sealed false witnesses', async () => {
    const plan = await prepareRejectedQuizLockedQuestionReview(input, env);
    await expect(prepareRejectedQuizLockedQuestionReview({ ...input, actions: [] } as QuizLockedQuestionReviewInput, env)).rejects.toThrow('INPUT_SHAPE');
    const link = path.join(root, 'linked.json'); await fs.symlink(input.revisedScenePath, link);
    await expect(prepareRejectedQuizLockedQuestionReview({ ...input, revisedScenePath: link }, env)).rejects.toThrow('SYMLINK_REFUSED');
    await expect(runRejectedQuizLockedQuestionReview(plan, '0'.repeat(64), env)).rejects.toThrow('PLAN_APPROVAL_SHA');
    plan.lockedQuestionReview.speechReplacement.revisedText = analysis; const { sha256: _, ...b } = plan; plan.sha256 = textbookDigest(b);
    await expect(runRejectedQuizLockedQuestionReview(plan, plan.sha256, env)).rejects.toThrow('PLAN_STALE');
  });
  it('does not widen legacy frozen-speech or visuals modes', async () => {
    const { revisedScenePath: _p, revisedSceneSha256: _s, ...legacyInput } = input;
    await expect(prepareRejectedQuizFrozenSpeechRepair(legacyInput, env)).rejects.toThrow('FROZEN_SPEECH_PLAN');
    const plan = await prepareRejectedQuizLockedQuestionReview(input, env);
    await expect(runRejectedQuizFrozenSpeechRepair(plan, plan.sha256, env)).rejects.toThrow('PLAN_APPROVAL_SHA');
    await expect(runRejectedQuizRepair(plan, plan.sha256, env)).rejects.toThrow('PLAN_APPROVAL_SHA');
    expect((await document())!.scenes).toEqual([later]);
  });
  it('recovers ledger-write then DB rollback only with the exact intent', async () => {
    const plan = await prepareRejectedQuizLockedQuestionReview(input, env), query = pool.query; let failed = false;
    pool.query = async (text, args) => { if (text === 'COMMIT' && !failed) { failed = true; throw new Error('fixture commit interrupted'); } return query(text, args); };
    await expect(runRejectedQuizLockedQuestionReview(plan, plan.sha256, env)).rejects.toThrow('fixture commit interrupted'); pool.query = query;
    expect((await document())!.scenes).toEqual([later]); expect((await readLedger()).sha256).toBe(plan.afterCandidateSha256);
    expect((await runRejectedQuizLockedQuestionReview(plan, plan.sha256, env)).documentSha256).toBe(plan.afterDocumentSha256);
  });
});
