import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { PGlite } from '@electric-sql/pglite';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { ensureAssetSchema } from '@openmaic/storage/asset/pg';
import { ensureDocumentSchema, type Queryable } from '@openmaic/storage/document/pg';
import { ensureAgentSessionSchema } from '@openmaic/storage/agent-session/pg';
import { ensureStageMetaSchema } from '@/lib/persistence/stage-meta';
import { createOwnerBoundDocumentStore } from '@/lib/persistence/owner-bound-document-store';
import { validateAppScene, validateAppStage } from '@/lib/document-store/validators';
import { createTextbookAuthoringGuard, textbookCanonical, textbookDigest } from '@/lib/server/mira-textbook-scene-contract';
import { prepareTextbookAssetRevision, runTextbookAssetRevision, type AssetRevisionInput } from '@/lib/server/mira-textbook-asset-revision';
import type { CourseStore } from '@/lib/server/agent-runtime/course-tools';
import type { InteractiveContent, Scene } from '@/lib/types/stage';
import fixture from '../fixtures/textbook-scene-contract.v1.json';

const hash = (v: string | Buffer) => createHash('sha256').update(v).digest('hex');
const cookie = '11111111-1111-4111-8111-111111111111', owner = `anon:${cookie}`, stageId = 'stage-assets', sessionId = 'session-assets';
let db: PGlite, root: string, frozen: any, store: ReturnType<typeof createOwnerBoundDocumentStore>, input: AssetRevisionInput, sourceBytes: Map<string, Buffer>;
class Pool {
  failCommit = false;
  failAfterCommit = false;
  failScene = false;
  async query(sql: string, args?: unknown[]) {
    if (sql === 'COMMIT' && this.failCommit) { this.failCommit = false; throw new Error('injected-before-commit'); }
    if (this.failScene && /INSERT INTO document_scenes/.test(sql)) { this.failScene = false; throw new Error('injected-scene-write'); }
    const result = await db.query(sql, args);
    if (sql === 'COMMIT' && this.failAfterCommit) { this.failAfterCommit = false; throw new Error('injected-after-commit'); }
    return result;
  }
  connect = async () => ({ query: this.query.bind(this), release() {} });
}
let pool: Pool, env: { pool: Pool; dataDir: string };
const ledgerPath = () => path.join(root, 'classrooms', stageId, 'textbook-authoring-candidate.json');
const ledger = async () => JSON.parse(await fs.readFile(ledgerPath(), 'utf8'));
const doc = () => store.loadDocument(stageId);
const src = (key: string) => `/api/classroom-media/${stageId}/media/${key}.png`;
const revisionDir = (plan: any) => path.join(root, 'textbook-asset-revisions', hash(sessionId), stageId, plan.sha256);
const prompt = () => '\nMIRA_TEXTBOOK_SCENE_AUTHORING_CONTRACT:\n' + JSON.stringify(frozen) + '\nEND_MIRA_TEXTBOOK_SCENE_AUTHORING_CONTRACT\n';
async function refreshInput() { input.expectedDocumentSha256 = textbookDigest(await doc()); input.expectedCandidateSha256 = (await ledger()).sha256; }
async function seedDocument(value: any) {
  for (const scene of value.scenes) await store.putScene(stageId, scene);
  const current = await ledger(); delete current.sha256;
  current.scenes = value.scenes.map((s: any) => ({ sceneId: s.id, order: s.order, sha256: textbookDigest(s), canonicalJson: textbookCanonical(s), contractSha256: frozen.sha256 }));
  await fs.writeFile(ledgerPath(), JSON.stringify({ ...current, sha256: textbookDigest(current) })); await refreshInput();
}
async function seedInteractive(extra = '', imageMarkup = `<img SRC = '${src('smell')}' alt="闻"><img src="${src('smell')}" id="result-image"><img src="${src('cactus')}" alt="带刺的植物">`) {
  frozen.contract.pagePlan[0] = { page: 1, title: '观察方法', type: 'interactive', widgetType: 'simulation', move: '看图观察' };
  frozen.sha256 = textbookDigest(frozen.contract);
  await db.query('UPDATE agent_sessions SET prompt=$1', [prompt()]);
  await fs.writeFile(path.join(input.jobDir, 'frozen.json'), JSON.stringify({ sceneContract: frozen }));
  const current = await ledger(); delete current.sha256; current.frozenContract = frozen;
  await fs.writeFile(ledgerPath(), JSON.stringify({ ...current, sha256: textbookDigest(current) }));
  const value = (await doc())!, scenes = value.scenes as Scene[];
  const html = `<!doctype html><html><head><meta name="mira-responsive-activity" content="low-reading-v1"><style>button { min-height: 48px; }</style></head><body><!-- keep byte spacing -->\n${imageMarkup}<img src="${src('eyes')}" alt="看"><script id="mira-narration-cues" type="application/json">{"schemaVersion":"mira.interactive.narration-cues.v1","cues":[{"id":"intro","text":"站远一点，轻轻闻。"}]}</script><script type="application/json" id="widget-config">{"type":"simulation"}</script><script>let sequence=[];document.querySelector('img').onclick=()=>{sequence.push('child-choice');window.miraNarrate('intro');};</script>${extra}</body></html>`;
  scenes[0] = { ...scenes[0], type: 'interactive', content: { type: 'interactive', html, widgetType: 'simulation', widgetConfig: { type: 'simulation', concept: '观察', description: '看图观察', variables: [] } } };
  await seedDocument(value); return html;
}
beforeEach(async () => {
  root = await fs.realpath(await fs.mkdtemp(path.join(tmpdir(), 'asset-revision-')));
  db = new PGlite(); await db.waitReady; pool = new Pool(); env = { pool, dataDir: root };
  const query: Queryable = { query: <R extends Record<string, unknown>>(sql: string, args?: unknown[]) => db.query<R>(sql, args) };
  await ensureDocumentSchema(query); await ensureAssetSchema(query); await ensureAgentSessionSchema(query); await ensureStageMetaSchema(query);
  frozen = structuredClone(fixture);
  frozen.contract.pagePlan = [{ page: 1, title: '观察方法', type: 'slide', move: '看图观察' }, { page: 2, title: '选择方法', type: 'quiz', questionIds: ['method'], move: '辨认观察方法' }, { page: 3, title: '安全观察', type: 'quiz', questionIds: ['safety'], move: '选择安全观察方法' }];
  frozen.contract.lockedAssessments = [
    { id: 'method', page: 2, type: 'single', question: '看图，选择一种方法。', choices: [{ value: 'A', label: '看', asset: 'eyes' }, { value: 'B', label: '闻', asset: 'smell' }], answer: 'A', points: 10, analysis: '用眼睛看。' },
    { id: 'safety', page: 3, type: 'single', question: '有刺的植物怎样观察？', choices: [{ value: 'A', label: '看', asset: 'eyes' }, { value: 'B', label: '摸', asset: 'touch' }], answer: 'A', points: 10, analysis: '站在旁边看。', visualAsset: 'cactus' },
  ]; frozen.sha256 = textbookDigest(frozen.contract);
  await db.query('INSERT INTO agent_sessions(id,owner_id,prompt,stage_id,status) VALUES($1,$2,$3,$4,$5)', [sessionId, owner, prompt(), stageId, 'succeeded']);
  store = createOwnerBoundDocumentStore({ pool, ownerId: owner, validateScene: validateAppScene, validateStage: validateAppStage });
  await store.saveDocument({ stage: { id: stageId, name: '观察植物', createdAt: 1, updatedAt: 1 }, scenes: [], outline: { producerRef: sessionId, outlines: [] } } as never);
  const media = path.join(root, 'classrooms', stageId, 'media'); await fs.mkdir(media, { recursive: true }); sourceBytes = new Map();
  for (const [key, color] of [['eyes', '#ff0000'], ['touch', '#0000ff'], ['smell', '#00ff00'], ['cactus', '#ff00ff']]) {
    const bytes = await sharp({ create: { width: 64, height: 64, channels: 3, background: color } }).png().toBuffer(); sourceBytes.set(key, bytes); await fs.writeFile(path.join(media, `${key}.png`), bytes);
  }
  const guard = createTextbookAuthoringGuard(frozen, sessionId, { classroomsDir: path.join(root, 'classrooms') }), guarded = guard.wrapStore(store as unknown as CourseStore);
  await guard.context({ stageId, order: 1, title: '观察方法', type: 'slide', media: [...sourceBytes.keys()].map(key => ({ assetKey: key, src: src(key) })) });
  await guarded.putScene(stageId, { id: 'scene-p1', stageId, order: 1, title: '观察方法', type: 'slide', content: { type: 'slide', canvas: { id: 'canvas1', viewportSize: 1000, viewportRatio: 0.5625, theme: { backgroundColor: '#ffffff', themeColors: ['#153f50'], fontColor: '#153f50', fontName: 'sans-serif' }, background: { type: 'solid', color: '#ffffff' }, elements: [{ id: 'image-smell', type: 'image', left: 0, top: 0, width: 500, height: 500, rotate: 0, fixedRatio: true, src: src('smell') }] } }, actions: [{ id: 'speech-1', type: 'speech', text: '站远一点，轻轻闻。' }] } as never);
  for (const [i, lock] of frozen.contract.lockedAssessments.entries()) {
    const q: any = { id: lock.id, type: 'single', question: lock.question, points: lock.points, options: lock.choices.map((c: any) => ({ value: c.value, label: c.label })), answer: [lock.answer], analysis: lock.analysis, optionVisuals: Object.fromEntries(lock.choices.map((c: any) => [c.value, { kind: 'image', src: src(c.asset), alt: c.label }])) };
    if (lock.visualAsset) q.visual = { kind: 'image', src: src(lock.visualAsset), alt: '带刺的植物' };
    await guarded.putScene(stageId, { id: `scene-p${i + 2}`, stageId, order: i + 2, title: frozen.contract.pagePlan[i + 1].title, type: 'quiz', content: { type: 'quiz', questions: [q] }, actions: [{ id: `speech-${i + 2}`, type: 'speech', text: lock.question }] } as never);
  }
  const jobDir = path.join(root, 'job'); await fs.mkdir(jobDir);
  await fs.writeFile(path.join(jobDir, 'owner.cookies'), `# Netscape HTTP Cookie File\nlocalhost\tFALSE\t/\tTRUE\t0\tanonymous_id\t${cookie}\n`);
  await fs.writeFile(path.join(jobDir, 'state.json'), JSON.stringify({ sessionId }));
  await fs.writeFile(path.join(jobDir, 'dispatch.json'), JSON.stringify({ ownerFingerprint: hash(cookie) }));
  await fs.writeFile(path.join(jobDir, 'frozen.json'), JSON.stringify({ sceneContract: frozen }));
  input = { jobDir, stageId, expectedDocumentSha256: '', expectedCandidateSha256: '', changes: [] };
  for (const [key, color] of [['smell', '#999999'], ['cactus', '#444444']]) {
    const bytes = await sharp({ create: { width: 128, height: 128, channels: 3, background: color } }).png().toBuffer(), newFilePath = path.join(root, `${key}-new.png`);
    await fs.writeFile(newFilePath, bytes); const binding = (await ledger()).assetBindings.find((b: any) => b.assetKey === key);
    input.changes.push({ assetKey: key, expectedOldBindingSha256: textbookDigest(binding), expectedOldBytesSha256: binding.sha256, newFilePath, newBytesSha256: hash(bytes), reviewBasis: '已人工复核新图表达的观察方法与安全距离。' });
  }
  await refreshInput();
});
afterEach(async () => { vi.restoreAllMocks(); await db.close(); await fs.rm(root, { recursive: true, force: true }); });

describe('explicit local asset revision', () => {
  it('revises only source-bounded static img attributes, including repeated images and multiple assets in one HTML', async () => {
    const html = await seedInteractive(), original = (await doc())!, candidateBytes = await fs.readFile(ledgerPath());
    const plan = await prepareTextbookAssetRevision(input, env);
    expect(await doc()).toEqual(original); expect(await fs.readFile(ledgerPath())).toEqual(candidateBytes);
    const htmlDependencies = (plan.dependencies as { kind?: string; assetKey: string; sourceSpans: { start: number; end: number }[]; beforeHtmlSha256: string; afterHtmlSha256: string }[]).filter(d => d.kind === 'html-img-src');
    const changes = plan.changes as { assetKey: string; from: { src: string }; to: { src: string } }[];
    expect(htmlDependencies.map(d => d.sourceSpans.length)).toEqual([2, 1]);
    let expected = html;
    for (const dependency of htmlDependencies) {
      const change = changes.find(c => c.assetKey === dependency.assetKey)!;
      expect(dependency.beforeHtmlSha256).toBe(hash(expected));
      for (const span of [...dependency.sourceSpans].reverse()) {
        expect(expected.slice(span.start, span.end)).toBe(change.from.src);
        expected = expected.slice(0, span.start) + change.to.src + expected.slice(span.end);
      }
      expect(dependency.afterHtmlSha256).toBe(hash(expected));
    }
    const receipt = await runTextbookAssetRevision(plan, plan.sha256, env), after = (await doc())!;
    const afterScene = after.scenes[0] as Scene, beforeScene = original.scenes[0] as Scene;
    const afterContent = afterScene.content as InteractiveContent;
    expect(afterContent.html).toBe(expected);
    let restored = afterContent.html!;
    for (const change of changes) restored = restored.split(change.to.src).join(change.from.src);
    expect(restored).toBe(html); expect(afterScene.actions).toEqual(beforeScene.actions);
    expect(afterContent.widgetConfig).toEqual((beforeScene.content as InteractiveContent).widgetConfig);
    expect((await ledger()).bindingHistory).toHaveLength(2);
    expect(await fs.readFile(path.join(revisionDir(plan), 'original-candidate.json'))).toEqual(candidateBytes);
    expect(JSON.parse(await fs.readFile(path.join(revisionDir(plan), 'original-document.json'), 'utf8'))).toEqual(original);
    expect(await runTextbookAssetRevision(plan, plan.sha256, env)).toEqual(receipt);
    expect(receipt.providerCalls).toBe(0);
  });
  it.each(['script', 'style', 'comment', 'text', 'attribute', 'template', 'longer-url'])('rejects an additional HTML %s reference without modifying any source', async kind => {
    const extra: Record<string, string> = {
      script: `<script>const source='${src('smell')}';</script>`,
      style: `<style>.item { background-image:url('${src('smell')}'); }</style>`,
      comment: `<!-- ${src('smell')} -->`, text: `<p>${src('smell')}</p>`,
      attribute: `<div data-source="${src('smell')}"></div>`,
      template: `<template><img src="${src('smell')}"></template>`,
      'longer-url': `<img src="${src('smell')}?variant=2">`,
    };
    await seedInteractive(extra[kind]); const before = await doc(), bytes = await fs.readFile(ledgerPath());
    await expect(prepareTextbookAssetRevision(input, env)).rejects.toThrow(kind === 'longer-url' ? 'TEXTBOOK_SCENE_IMAGE_BINDING_MISSING' : 'TEXTBOOK_ASSET_REVISION_UNSUPPORTED_DEPENDENCY');
    expect(await doc()).toEqual(before); expect(await fs.readFile(ledgerPath())).toEqual(bytes);
  });
  it.each(['duplicate', 'encoded', 'unquoted'])('rejects ambiguous or nonliteral %s image attributes', async kind => {
    const images: Record<string, string> = {
      duplicate: `<img src="${src('smell')}" src="${src('eyes')}">`,
      encoded: `<img src="${src('smell').replace('/api/', '&#47;api/')}">`,
      unquoted: `<img src=${src('smell')}>`,
    };
    // A second literal occurrence makes the bounded HTML path inspect the
    // entire document even when the first src uses an entity.
    await seedInteractive('', images[kind] + `<img src="${src('smell')}"><img src="${src('cactus')}">`);
    await expect(prepareTextbookAssetRevision(input, env)).rejects.toThrow('TEXTBOOK_ASSET_REVISION_UNSUPPORTED_DEPENDENCY');
  });
  it('read-only prepare; changes precisely three src leaves, preserves originals and frozen identities, uses standard history', async () => {
    const original = (await doc())!, originalBytes = await fs.readFile(ledgerPath());
    const plan = await prepareTextbookAssetRevision(input, env);
    expect(plan.dependencies).toHaveLength(3); expect(await doc()).toEqual(original); expect(await fs.readFile(ledgerPath())).toEqual(originalBytes);
    await expect(fs.stat(revisionDir(plan))).rejects.toMatchObject({ code: 'ENOENT' });
    const receipt = await runTextbookAssetRevision(plan, plan.sha256, env), after = (await doc())!, result = await ledger();
    expect(receipt.providerCalls).toBe(0); expect(receipt.verification).toBe('static_only_not_play_audio_or_publication');
    expect(result.bindingHistory).toHaveLength(2); expect(Object.keys(result).sort()).toEqual(Object.keys(JSON.parse(originalBytes.toString())).sort());
    const restored = structuredClone(after) as any;
    for (const d of plan.dependencies) { const parts = d.path.slice(1).split('/'); let target = restored; for (const p of parts.slice(0, -1)) target = target[p]; target[parts.at(-1)!] = plan.changes.find((c: any) => c.assetKey === d.assetKey).from.src; }
    expect(restored).toEqual(original); expect(result.frozenContract).toEqual(frozen);
    expect(await fs.readFile(path.join(revisionDir(plan), 'original-candidate.json'))).toEqual(originalBytes);
    expect(JSON.parse(await fs.readFile(path.join(revisionDir(plan), 'original-document.json'), 'utf8'))).toEqual(original);
    for (const c of plan.changes) {
      expect(c.to.bindingVersion).toBe(2);
      expect(await fs.readFile(path.join(root, 'classrooms', stageId, 'media', `${c.assetKey}.png`))).toEqual(sourceBytes.get(c.assetKey));
      expect(await fs.readFile(path.join(revisionDir(plan), `original-image-${c.from.sha256}`))).toEqual(sourceBytes.get(c.assetKey));
    }
    expect(await runTextbookAssetRevision(plan, plan.sha256, env)).toEqual(receipt);
    expect((await ledger()).bindingHistory).toHaveLength(2);
    // The ordinary generator still cannot rebind a saved asset.
    const guard = createTextbookAuthoringGuard(frozen, sessionId, { classroomsDir: path.join(root, 'classrooms') }); guard.wrapStore(store as unknown as CourseStore);
    await expect(guard.context({ stageId, order: 1, title: '观察方法', type: 'slide', media: [{ assetKey: 'smell', src: src('smell') }] })).rejects.toThrow('ASSET_REBIND_REQUIRES_REVISION');
  });
  it.each(['running', 'queued', 'lease', 'foreign-owner', 'stage-owner', 'deleted', 'frozen', 'other-stage-active'])('rejects authority changes: %s', async kind => {
    const plan = await prepareTextbookAssetRevision(input, env), original = await doc(), bytes = await fs.readFile(ledgerPath());
    if (['running', 'queued'].includes(kind)) await db.query('UPDATE agent_sessions SET status=$1', [kind]);
    if (kind === 'lease') await db.query("UPDATE agent_sessions SET lease_worker_id='worker'");
    if (kind === 'foreign-owner') await db.query("UPDATE agent_sessions SET owner_id='foreign'");
    if (kind === 'stage-owner') await db.query("UPDATE stage_meta SET owner_id='foreign'");
    if (kind === 'deleted') await db.query('UPDATE agent_sessions SET deleted_at=now()');
    if (kind === 'frozen') await db.query("UPDATE agent_sessions SET prompt='changed'");
    if (kind === 'other-stage-active') await db.query("INSERT INTO agent_sessions(id,owner_id,prompt,stage_id,active_stage_id,status) VALUES('other',$1,'other','placeholder',$2,'running')", [owner, stageId]);
    await expect(runTextbookAssetRevision(plan, plan.sha256, env)).rejects.toThrow('TEXTBOOK_ASSET_REVISION_');
    expect(await doc()).toEqual(original); expect(await fs.readFile(ledgerPath())).toEqual(bytes);
    await expect(fs.stat(revisionDir(plan))).rejects.toMatchObject({ code: 'ENOENT' });
  });
  it('does not block unrelated subject sessions', async () => {
    await db.query("INSERT INTO agent_sessions(id,owner_id,prompt,stage_id,status,lease_worker_id) VALUES('other',$1,'other','another-stage','running','worker')", [owner]);
    const plan = await prepareTextbookAssetRevision(input, env); await runTextbookAssetRevision(plan, plan.sha256, env);
    expect((await db.query("SELECT status,lease_worker_id FROM agent_sessions WHERE id='other'")).rows[0]).toEqual({ status: 'running', lease_worker_id: 'worker' });
  });
  it.each(['source-bytes', 'old-bytes', 'symlink', 'old-binding', 'extra-field', 'approval'])('rejects tampering: %s', async kind => {
    const plan = await prepareTextbookAssetRevision(input, env);
    if (kind === 'source-bytes') await fs.writeFile(input.changes[0].newFilePath, sourceBytes.get('eyes')!);
    if (kind === 'old-bytes') await fs.writeFile(path.join(root, 'classrooms', stageId, 'media', 'smell.png'), sourceBytes.get('eyes')!);
    if (kind === 'symlink') { await fs.rename(input.changes[0].newFilePath, input.changes[0].newFilePath + '.real'); await fs.symlink(input.changes[0].newFilePath + '.real', input.changes[0].newFilePath); }
    if (kind === 'old-binding') plan.input.changes[0].expectedOldBindingSha256 = '0'.repeat(64);
    if (kind === 'extra-field') plan.input.additionalMutation = 'forbidden';
    await expect(runTextbookAssetRevision(plan, kind === 'approval' ? '0'.repeat(64) : plan.sha256, env)).rejects.toThrow('TEXTBOOK_ASSET_REVISION_');
  });
  it('rejects stale document and candidate byte identities separately', async () => {
    const plan = await prepareTextbookAssetRevision(input, env);
    const original = await fs.readFile(ledgerPath()); await fs.appendFile(ledgerPath(), ' ');
    await expect(runTextbookAssetRevision(plan, plan.sha256, env)).rejects.toThrow('CANDIDATE_CHANGED');
    await fs.writeFile(ledgerPath(), original); const changed: any = (await doc())!; changed.scenes[0].title = 'changed'; await store.putScene(stageId, changed.scenes[0]);
    await expect(runTextbookAssetRevision(plan, plan.sha256, env)).rejects.toThrow('DOCUMENT_CHANGED');
  });
  it('checks locked quiz and every retained scene against the frozen contract', async () => {
    const changed: any = await doc(); changed.scenes[1].content.questions[0].answer = ['B']; await seedDocument(changed);
    await expect(prepareTextbookAssetRevision(input, env)).rejects.toThrow('LOCKED_QUESTION_CHANGED');
  });
  it('rejects hidden string references and aliased old image sources', async () => {
    const original: any = await doc(), hidden = structuredClone(original);
    hidden.scenes[0].content.canvas.elements.push({ id: 'hidden', type: 'text', left: 0, top: 0, width: 400, height: 80, rotate: 0, content: `<p>${src('smell')}</p>`, defaultColor: '#333333', defaultFontName: 'sans-serif' });
    await seedDocument(hidden); await expect(prepareTextbookAssetRevision(input, env)).rejects.toThrow('UNSUPPORTED_DEPENDENCY');
    await seedDocument(original);
    const guard = createTextbookAuthoringGuard(frozen, sessionId, { classroomsDir: path.join(root, 'classrooms') }); guard.wrapStore(store as unknown as CourseStore);
    await guard.context({ stageId, order: 1, type: 'slide', title: '观察方法', media: [{ assetKey: 'smell-alias', src: src('smell') }] }); await refreshInput();
    await expect(prepareTextbookAssetRevision(input, env)).rejects.toThrow('AMBIGUOUS_SOURCE');
  });
  it('revises one exact frozen quiz option leaf while retaining every other reference to a shared source', async () => {
    const guard = createTextbookAuthoringGuard(frozen, sessionId, { classroomsDir: path.join(root, 'classrooms') }); guard.wrapStore(store as unknown as CourseStore);
    await guard.context({ stageId, order: 1, type: 'slide', title: '观察方法', media: [{ assetKey: 'image-smell-alias', src: src('smell') }] });
    await refreshInput();
    input.changes = [input.changes.find(change => change.assetKey === 'smell')!];
    input.changes[0].lockedQuizOptionLeaf = { sceneId: 'scene-p2', questionId: 'method', optionValue: 'B', assetKey: 'smell' };
    const original = (await doc())!, beforeLedger = await ledger(), plan = await prepareTextbookAssetRevision(input, env);
    expect(plan.dependencies).toHaveLength(1);
    expect(plan.dependencies[0]).toMatchObject({
      kind: 'locked-quiz-option-image-src', sceneId: 'scene-p2', questionId: 'method', optionValue: 'B', frozenChoiceAsset: 'smell',
      sharedBindingAssetKeys: ['image-smell-alias', 'smell'],
    });
    expect(plan.dependencies[0].retainedSourceReferences).toEqual(expect.arrayContaining([
      expect.objectContaining({ path: '/scenes/0/content/canvas/elements/0/src', kind: 'image-src' }),
    ]));
    const receipt = await runTextbookAssetRevision(plan, plan.sha256, env), after = (await doc())!, afterLedger = await ledger();
    const oldSrc = src('smell'), newSrc = plan.changes[0].to.src;
    expect(((after.scenes[0] as Scene).content as any).canvas.elements[0].src).toBe(oldSrc);
    expect(((after.scenes[1] as Scene).content as any).questions[0].optionVisuals.B.src).toBe(newSrc);
    expect(((after.scenes[2] as Scene).content as any).questions[0].visual.src).toBe(src('cactus'));
    expect(after.scenes.map((scene: any) => scene.id)).toEqual(original.scenes.map((scene: any) => scene.id));
    expect(afterLedger.assetBindings.find((binding: any) => binding.assetKey === 'smell').src).toBe(newSrc);
    expect(afterLedger.assetBindings.find((binding: any) => binding.assetKey === 'image-smell-alias').src).toBe(oldSrc);
    expect(afterLedger.bindingHistory).toHaveLength(beforeLedger.bindingHistory.length + 1);
    expect(receipt.providerCalls).toBe(0);
  });
  it('rebinds an exact same-option feedback image and archives both dependencies without changing the question or feedback', async () => {
    const guard = createTextbookAuthoringGuard(frozen, sessionId, { classroomsDir: path.join(root, 'classrooms') }); guard.wrapStore(store as unknown as CourseStore);
    await guard.context({ stageId, order: 1, type: 'slide', title: '观察方法', media: [{ assetKey: 'image-smell-alias', src: src('smell') }] });
    const value: any = await doc(), question = value.scenes[1].content.questions[0];
    question.optionFeedback = Object.fromEntries(Object.entries(question.optionVisuals).map(([key, visual]) => [key, { text: `feedback-${key}`, visual: structuredClone(visual) }]));
    await seedDocument(value);
    input.changes = [input.changes.find(change => change.assetKey === 'smell')!];
    input.changes[0].lockedQuizOptionLeaf = { sceneId: 'scene-p2', questionId: 'method', optionValue: 'B', assetKey: 'smell' };
    const original = structuredClone(value), beforeLedger = await ledger(), plan = await prepareTextbookAssetRevision(input, env);
    expect(await doc()).toEqual(original);
    expect(plan.dependencies.map((d: any) => d.kind)).toEqual(['locked-quiz-option-image-src', 'locked-quiz-option-feedback-image-src']);
    const receipt = await runTextbookAssetRevision(plan, plan.sha256, env), after: any = await doc();
    expect(after.scenes[1].content.questions[0].optionFeedback.B.visual).toEqual(after.scenes[1].content.questions[0].optionVisuals.B);
    expect(after.scenes[1].content.questions[0].optionFeedback.A).toEqual(question.optionFeedback.A);
    after.scenes[1].content.questions[0].optionVisuals.B.src = question.optionVisuals.B.src;
    after.scenes[1].content.questions[0].optionFeedback.B.visual.src = question.optionFeedback.B.visual.src;
    expect(after).toEqual(original);
    expect((await ledger()).bindingHistory).toHaveLength(beforeLedger.bindingHistory.length + 1);
    expect(receipt.providerCalls).toBe(0);
    expect(JSON.parse(await fs.readFile(path.join(revisionDir(plan), 'original-document.json'), 'utf8'))).toEqual(original);
  });
  it.each(['src', 'alt'])('rejects a same-option feedback image with a different %s', async field => {
    const value: any = await doc(), question = value.scenes[1].content.questions[0];
    question.optionFeedback = Object.fromEntries(Object.entries(question.optionVisuals).map(([key, visual]) => [key, { text: `feedback-${key}`, visual: structuredClone(visual) }]));
    question.optionFeedback.B.visual[field] = field === 'src' ? src('eyes') : 'different feedback depiction';
    await seedDocument(value);
    input.changes = [input.changes.find(change => change.assetKey === 'smell')!];
    input.changes[0].lockedQuizOptionLeaf = { sceneId: 'scene-p2', questionId: 'method', optionValue: 'B', assetKey: 'smell' };
    const beforeBytes = await fs.readFile(ledgerPath());
    await expect(prepareTextbookAssetRevision(input, env)).rejects.toThrow('LOCKED_LEAF_FEEDBACK_MISMATCH');
    expect(await doc()).toEqual(value); expect(await fs.readFile(ledgerPath())).toEqual(beforeBytes);
  });
  it.each([
    ['scene', { sceneId: 'scene-p1', questionId: 'method', optionValue: 'B', assetKey: 'smell' }, 'LOCKED_LEAF_SCENE'],
    ['question', { sceneId: 'scene-p2', questionId: 'missing', optionValue: 'B', assetKey: 'smell' }, 'LOCKED_LEAF_QUESTION'],
    ['choice asset', { sceneId: 'scene-p2', questionId: 'method', optionValue: 'A', assetKey: 'smell' }, 'LOCKED_LEAF_FROZEN'],
    ['asset identity', { sceneId: 'scene-p2', questionId: 'method', optionValue: 'B', assetKey: 'eyes' }, 'LOCKED_LEAF'],
  ])('rejects an inexact locked quiz leaf: %s', async (_kind, leaf, code) => {
    input.changes = [input.changes.find(change => change.assetKey === 'smell')!];
    input.changes[0].lockedQuizOptionLeaf = leaf;
    await expect(prepareTextbookAssetRevision(input, env)).rejects.toThrow(`TEXTBOOK_ASSET_REVISION_${code}`);
  });
  it('rejects hidden shared-source dependencies even when the requested locked leaf is exact', async () => {
    const changed: any = await doc();
    changed.scenes[0].content.canvas.elements.push({ id: 'hidden-shared-source', type: 'text', left: 0, top: 700, width: 800, height: 60, rotate: 0, content: `<p>${src('smell')}</p>`, defaultColor: '#333333', defaultFontName: 'sans-serif' });
    await seedDocument(changed);
    input.changes = [input.changes.find(change => change.assetKey === 'smell')!];
    input.changes[0].lockedQuizOptionLeaf = { sceneId: 'scene-p2', questionId: 'method', optionValue: 'B', assetKey: 'smell' };
    await expect(prepareTextbookAssetRevision(input, env)).rejects.toThrow('TEXTBOOK_ASSET_REVISION_LOCKED_LEAF_UNSUPPORTED_REFERENCE');
  });
  it.each(['before-before', 'before-after', 'after-before', 'after-after'])('recovers exact persistent state %s without extra binding versions', async state => {
    const plan = await prepareTextbookAssetRevision(input, env), beforeDoc = await doc(), beforeBytes = await fs.readFile(ledgerPath());
    if (state === 'before-before') { pool.failScene = true; await expect(runTextbookAssetRevision(plan, plan.sha256, env)).rejects.toThrow('injected-scene-write'); }
    if (state === 'before-after') { pool.failCommit = true; await expect(runTextbookAssetRevision(plan, plan.sha256, env)).rejects.toThrow('injected-before-commit'); }
    if (state.startsWith('after')) {
      await runTextbookAssetRevision(plan, plan.sha256, env); await fs.unlink(path.join(revisionDir(plan), 'receipt.json'));
      if (state === 'after-before') await fs.writeFile(ledgerPath(), beforeBytes);
    }
    expect(textbookDigest(await doc())).toBe(state.startsWith('before') ? textbookDigest(beforeDoc) : plan.afterDocumentSha256);
    expect((await ledger()).sha256).toBe(state.endsWith('before') ? plan.beforeCandidateSha256 : plan.afterCandidateSha256);
    const receipt = await runTextbookAssetRevision(plan, plan.sha256, env);
    expect(textbookDigest(await doc())).toBe(plan.afterDocumentSha256); expect((await ledger()).sha256).toBe(plan.afterCandidateSha256);
    expect((await ledger()).bindingHistory).toHaveLength(2); expect(await runTextbookAssetRevision(plan, plan.sha256, env)).toEqual(receipt);
  });
  it('refuses altered original backups during recovery', async () => {
    const plan = await prepareTextbookAssetRevision(input, env); pool.failCommit = true;
    await expect(runTextbookAssetRevision(plan, plan.sha256, env)).rejects.toThrow('injected-before-commit');
    await fs.appendFile(path.join(revisionDir(plan), 'original-candidate.json'), ' ');
    await expect(runTextbookAssetRevision(plan, plan.sha256, env)).rejects.toThrow('ORIGINAL_CHANGED');
  });
  it('recovers a successful COMMIT whose acknowledgement was lost, without another SQL scene write', async () => {
    const plan = await prepareTextbookAssetRevision(input, env); pool.failAfterCommit = true;
    await expect(runTextbookAssetRevision(plan, plan.sha256, env)).rejects.toThrow('injected-after-commit');
    expect(textbookDigest(await doc())).toBe(plan.afterDocumentSha256);
    await expect(fs.stat(path.join(revisionDir(plan), 'receipt.json'))).rejects.toMatchObject({ code: 'ENOENT' });
    pool.failScene = true;
    const receipt = await runTextbookAssetRevision(plan, plan.sha256, env);
    expect(receipt.candidateSha256).toBe(plan.afterCandidateSha256); expect(pool.failScene).toBe(true);
  });
  it('requires every archived original image during recovery', async () => {
    const plan = await prepareTextbookAssetRevision(input, env); pool.failScene = true;
    await expect(runTextbookAssetRevision(plan, plan.sha256, env)).rejects.toThrow('injected-scene-write');
    await fs.unlink(path.join(revisionDir(plan), `original-image-${plan.changes[0].from.sha256}`));
    await expect(runTextbookAssetRevision(plan, plan.sha256, env)).rejects.toMatchObject({ code: 'ENOENT' });
  });
  it('rejects a concurrent candidate write at the owner-store fence and rolls back SQL', async () => {
    const plan = await prepareTextbookAssetRevision(input, env), before = await doc();
    const originalQuery = pool.query.bind(pool); let injected = false;
    pool.query = async (sql, args) => {
      const result = await originalQuery(sql, args);
      if (!injected && /INSERT INTO document_scenes/.test(sql)) { injected = true; await fs.appendFile(ledgerPath(), ' '); }
      return result;
    };
    await expect(runTextbookAssetRevision(plan, plan.sha256, env)).rejects.toThrow('CANDIDATE_FENCE'); expect(await doc()).toEqual(before);
  });
});
