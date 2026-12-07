import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { PGlite } from '@electric-sql/pglite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ensureAssetSchema } from '@openmaic/storage/asset/pg';
import { ensureDocumentSchema, type Queryable } from '@openmaic/storage/document/pg';
import { ensureAgentSessionSchema } from '@openmaic/storage/agent-session/pg';
import { ensureStageMetaSchema } from '@/lib/persistence/stage-meta';
import { createOwnerBoundDocumentStore } from '@/lib/persistence/owner-bound-document-store';
import { validateAppScene, validateAppStage } from '@/lib/document-store/validators';
import { inspectCompleteSceneReplacement, inspectCompleteSceneReplacementBytes, inspectReviewHtml, prepareCurrentReviewRevision, runCurrentReviewRevision, type CurrentReviewRevisionInput, type ReviewCompleteSceneReplacement } from '@/lib/server/mira-textbook-current-review-revision';
import { createTextbookAuthoringGuard, textbookDigest } from '@/lib/server/mira-textbook-scene-contract';
import type { CourseStore } from '@/lib/server/agent-runtime/course-tools';
import frozenFixture from '../fixtures/textbook-scene-contract.v1.json';

const media = '/api/classroom-media/stage-review/media/scene.png';
const checkButton = '<button class="check-btn" id="checkSeatBtn" type="button" aria-label="检查当前座位">✓ 检查</button>';
const speech = ['听完以后再操作。'];
const sha = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');

function page(options: {
  code?: string;
  cueText?: string;
  image?: string;
  widget?: string;
  extraBody?: string;
  style?: string;
} = {}) {
  const code = options.code ?? `
    let played = false;
    window.addEventListener('mira-narration-state', event => {
      const detail = event.detail || {};
      if (detail.status === 'playing' && detail.cueId === 'cue') played = true;
      if (detail.status === 'ready' && detail.cueId === 'cue' && played) played = false;
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && typeof window.miraCancelNarration === 'function') window.miraCancelNarration();
    });
    window.addEventListener('pagehide', () => {
      if (typeof window.miraCancelNarration === 'function') window.miraCancelNarration();
    });`;
  return `<!doctype html><html><head><style>${options.style ?? 'button { min-height: 48px; min-width: 48px; }'}</style></head><body><main><img src="${options.image ?? media}"></main>${options.extraBody ?? ''}<script type="application/json" id="mira-narration-cues">${JSON.stringify({ schemaVersion: 'mira.interactive.narration-cues.v1', cues: [{ id: 'cue', text: options.cueText ?? speech[0] }] })}</script><script type="application/json" id="widget-config">${options.widget ?? '{"type":"simulation"}'}</script><script>${code}</script></body></html>`;
}

describe('bounded current review HTML revision', () => {
  it('accepts behavior-only replacement with identical visible DOM, media, widget config, and matching cue speech', () => {
    const before = page({ code: 'const oldBehavior = true;' });
    const after = page();
    const evidence = inspectReviewHtml(before, after, speech);
    expect(evidence).toMatchObject({
      cueCount: 1,
      uniqueSpeechCount: 1,
      visibleDomChange: 'none',
      narrationGate: 'matching_cue_playing_then_ready',
      hiddenRecovery: 'visibilitychange_and_pagehide_cancel_then_explicit_replay',
      minimumTouchTargetPx: 48,
    });
  });

  it('accepts only the exact explicit-check button as a visible DOM addition', () => {
    const before = page({ code: 'const oldBehavior = true;' });
    const after = page({ extraBody: checkButton });
    expect(inspectReviewHtml(before, after, speech, 'add-explicit-check-button-v1').visibleDomChange).toBe('add-explicit-check-button-v1');
  });

  it.each([
    ['media', () => page({ image: media.replace('scene.png', 'other.png') }), 'HTML_MEDIA_CHANGED'],
    ['widget', () => page({ widget: '{"type":"matching"}' }), 'HTML_WIDGET_CHANGED'],
    ['cue', () => page({ cueText: '另一句话。' }), 'HTML_CUE_ACTION_MISMATCH'],
    ['timer', () => page({ code: `${pageCode()}\nsetTimeout(() => {}, 1);` }), 'HTML_FORBIDDEN_RUNTIME'],
    ['no-playing', () => page({ code: pageCode().replace("detail.status === 'playing'", "detail.status === 'buffering'") }), 'HTML_PLAYING_GATE'],
    ['no-ready', () => page({ code: pageCode().replace("detail.status === 'ready'", "detail.status === 'ended'") }), 'HTML_READY_GATE'],
    ['visible-dom', () => page({ extraBody: '<p>extra</p>' }), 'HTML_VISIBLE_DOM_CHANGED'],
  ])('rejects %s drift', (_name, changed, code) => {
    const before = page({ code: 'const oldBehavior = true;' });
    expect(() => inspectReviewHtml(before, changed(), speech)).toThrow(`TEXTBOOK_CURRENT_REVIEW_REVISION_${code}`);
  });

  it('rejects a lookalike or duplicate check control', () => {
    const before = page({ code: 'const oldBehavior = true;' });
    expect(() => inspectReviewHtml(before, page({ extraBody: checkButton.replace('✓ 检查', '检查') }), speech, 'add-explicit-check-button-v1')).toThrow('TEXTBOOK_CURRENT_REVIEW_REVISION_HTML_VISIBLE_DOM_CHANGED');
    expect(() => inspectReviewHtml(before, page({ extraBody: checkButton + checkButton }), speech, 'add-explicit-check-button-v1')).toThrow('TEXTBOOK_CURRENT_REVIEW_REVISION_HTML_VISIBLE_DOM_CHANGED');
  });
});

function pageCode() {
  return `
    let played = false;
    window.addEventListener('mira-narration-state', event => {
      const detail = event.detail || {};
      if (detail.status === 'playing' && detail.cueId === 'cue') played = true;
      if (detail.status === 'ready' && detail.cueId === 'cue' && played) played = false;
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && typeof window.miraCancelNarration === 'function') window.miraCancelNarration();
    });
    window.addEventListener('pagehide', () => {
      if (typeof window.miraCancelNarration === 'function') window.miraCancelNarration();
    });`;
}

function slideScene(label: string, updatedAt: number) {
  return {
    id: 'scene-p2', stageId: 'stage-review', order: 2, title: '问一问，认识朋友', type: 'slide', outlineId: 'p2', createdAt: 1, updatedAt,
    content: { type: 'slide', canvas: {
      id: 'canvas-p2', viewportSize: 1000, viewportRatio: 0.5625,
      theme: { backgroundColor: '#ffffff', themeColors: ['#153f50'], fontColor: '#153f50', fontName: 'sans-serif' },
      background: { type: 'solid', color: '#ffffff' },
      elements: [{ id: 'story-state', type: 'text', left: 80, top: 80, width: 840, height: 120, rotate: 0, content: `<p>${label}</p>`, defaultColor: '#153f50', defaultFontName: 'sans-serif' }],
    } },
    actions: [{ id: 'speech-p2', type: 'speech', text: '听一听，再决定。' }],
  };
}

function completeSpec(original: ReturnType<typeof slideScene>, current: ReturnType<typeof slideScene>, replacement: ReturnType<typeof slideScene>) {
  const originalBytes = Buffer.from(JSON.stringify(original)), replacementBytes = Buffer.from(JSON.stringify(replacement));
  const spec: ReviewCompleteSceneReplacement = {
    exactSceneId: 'scene-p2', expectedFrozenContractSha256: 'a'.repeat(64),
    originalScenePath: '/review/original-scene-p2.json', originalSceneFileSha256: sha(originalBytes), expectedOriginalSceneSha256: textbookDigest(original),
    expectedCurrentSceneSha256: textbookDigest(current), replacementScenePath: '/review/replacement-scene-p2.json', replacementSceneFileSha256: sha(replacementBytes),
    expectedReplacementSceneSha256: textbookDigest(replacement), assetAdditions: [], reason: '把卡片拼页改为连续校园世界。',
  };
  return { spec, originalBytes, replacementBytes };
}

describe('exact complete-scene review revision fences', () => {
  it('accepts independently fenced original/current/replacement identities and raw replacement bytes', () => {
    const original = slideScene('original-world', 1), current = slideScene('current-reviewed-world', 2), replacement = slideScene('continuous-campus-world', 3);
    const { spec, originalBytes, replacementBytes } = completeSpec(original, current, replacement);
    expect(inspectCompleteSceneReplacementBytes(originalBytes, replacementBytes, spec)).toEqual({ original, replacement });
    expect(inspectCompleteSceneReplacement(current, original, replacement, 'scene-p2', spec, 'a'.repeat(64))).toMatchObject({
      exactSceneId: 'scene-p2', originalSceneSha256: textbookDigest(original), currentSceneSha256: textbookDigest(current), replacementSceneSha256: textbookDigest(replacement),
      preservedIdentity: { stageId: 'stage-review', order: 2, type: 'slide', title: '问一问，认识朋友' },
    });
  });

  it('rejects changed bytes even when parsed JSON would be semantically equivalent', () => {
    const original = slideScene('original-world', 1), current = slideScene('current-reviewed-world', 2), replacement = slideScene('continuous-campus-world', 3);
    const { spec, originalBytes, replacementBytes } = completeSpec(original, current, replacement);
    expect(() => inspectCompleteSceneReplacementBytes(originalBytes, Buffer.concat([replacementBytes, Buffer.from(' ')]), spec)).toThrow('TEXTBOOK_CURRENT_REVIEW_REVISION_COMPLETE_SCENE_BYTES');
  });

  it.each([
    ['revision id', (spec: ReviewCompleteSceneReplacement) => ({ revisionId: 'scene-p3', spec }), 'COMPLETE_SCENE_ID'],
    ['frozen contract', (spec: ReviewCompleteSceneReplacement) => ({ revisionId: 'scene-p2', spec: { ...spec, expectedFrozenContractSha256: 'b'.repeat(64) } }), 'COMPLETE_SCENE_CONTRACT'],
    ['original scene', (spec: ReviewCompleteSceneReplacement) => ({ revisionId: 'scene-p2', spec: { ...spec, expectedOriginalSceneSha256: 'b'.repeat(64) } }), 'COMPLETE_SCENE_ORIGINAL'],
    ['current scene', (spec: ReviewCompleteSceneReplacement) => ({ revisionId: 'scene-p2', spec: { ...spec, expectedCurrentSceneSha256: 'b'.repeat(64) } }), 'COMPLETE_SCENE_CURRENT'],
    ['replacement scene', (spec: ReviewCompleteSceneReplacement) => ({ revisionId: 'scene-p2', spec: { ...spec, expectedReplacementSceneSha256: 'b'.repeat(64) } }), 'COMPLETE_SCENE_REPLACEMENT'],
  ])('rejects a mismatched %s fence', (_name, mutate, code) => {
    const original = slideScene('original-world', 1), current = slideScene('current-reviewed-world', 2), replacement = slideScene('continuous-campus-world', 3);
    const changed = mutate(completeSpec(original, current, replacement).spec);
    expect(() => inspectCompleteSceneReplacement(current, original, replacement, changed.revisionId, changed.spec, 'a'.repeat(64))).toThrow(`TEXTBOOK_CURRENT_REVIEW_REVISION_${code}`);
  });

  it('rejects identity drift even when the replacement canonical hash matches it', () => {
    const original = slideScene('original-world', 1), current = slideScene('current-reviewed-world', 2), replacement = { ...slideScene('continuous-campus-world', 3), order: 3 };
    const { spec } = completeSpec(original, current, replacement as ReturnType<typeof slideScene>);
    expect(() => inspectCompleteSceneReplacement(current, original, replacement, 'scene-p2', spec, 'a'.repeat(64))).toThrow('TEXTBOOK_CURRENT_REVIEW_REVISION_COMPLETE_SCENE_IDENTITY');
  });
});

describe('complete-scene path through prepare, apply, candidate ledger, and immutable archive', () => {
  const cookie = '11111111-1111-4111-8111-111111111111', owner = `anon:${cookie}`, stageId = 'stage-complete-review', sessionId = 'session-complete-review';
  let db: PGlite, root: string, pool: Pool, store: ReturnType<typeof createOwnerBoundDocumentStore>, input: CurrentReviewRevisionInput;
  let oldScene: ReturnType<typeof scene>, original: ReturnType<typeof scene>, replacement: ReturnType<typeof scene>, originalBytes: Buffer, replacementBytes: Buffer, newBytes: Buffer, receiptBytes: Buffer, newSrc: string, frozen: typeof frozenFixture;
  class Pool {
    async query(sql: string, args?: unknown[]) { return db.query(sql, args); }
    connect = async () => ({ query: this.query.bind(this), release() {} });
  }
  const prompt = () => '\nMIRA_TEXTBOOK_SCENE_AUTHORING_CONTRACT:\n' + JSON.stringify(frozen) + '\nEND_MIRA_TEXTBOOK_SCENE_AUTHORING_CONTRACT\n';
  const ledgerPath = () => path.join(root, 'classrooms', stageId, 'textbook-authoring-candidate.json');
  const mediaPath = () => path.join(root, 'classrooms', stageId, 'media', newSrc.split('/').at(-1)!);
  const revisionDir = (plan: { sha256: string }) => path.join(root, 'textbook-current-review-revisions', sha(sessionId), stageId, plan.sha256);
  function scene(src: string, updatedAt: number, label: string) {
    return {
      id: 'scene-p1', stageId, order: 1, title: '连续校园', type: 'slide', outlineId: 'p1', createdAt: 1, updatedAt,
      content: { type: 'slide', canvas: {
        id: 'canvas-p1', viewportSize: 1000, viewportRatio: 0.5625,
        theme: { backgroundColor: '#ffffff', themeColors: ['#153f50'], fontColor: '#153f50', fontName: 'sans-serif' },
        background: { type: 'solid', color: '#ffffff' },
        elements: [{ id: 'world', type: 'image', left: 0, top: 0, width: 1000, height: 562, rotate: 0, fixedRatio: true, src }, { id: 'state', type: 'text', left: 40, top: 440, width: 920, height: 80, rotate: 0, content: `<p>${label}</p>`, defaultColor: '#153f50', defaultFontName: 'sans-serif' }],
      } },
      actions: [{ id: 'speech-p1', type: 'speech', text: '看一看校园里的朋友。' }],
    };
  }
  beforeEach(async () => {
    root = await fs.realpath(await fs.mkdtemp(path.join(tmpdir(), 'complete-scene-review-')));
    db = new PGlite(); await db.waitReady; pool = new Pool();
    const query: Queryable = { query: <R extends Record<string, unknown>>(sql: string, args?: unknown[]) => db.query<R>(sql, args) };
    await ensureDocumentSchema(query); await ensureAssetSchema(query); await ensureAgentSessionSchema(query); await ensureStageMetaSchema(query);
    frozen = structuredClone(frozenFixture);
    frozen.contract.pagePlan = [{ page: 1, title: '连续校园', type: 'slide', move: '看图听校园故事' }];
    frozen.contract.lockedAssessments = [];
    frozen.sha256 = textbookDigest(frozen.contract);
    await db.query('INSERT INTO agent_sessions(id,owner_id,prompt,stage_id,status) VALUES($1,$2,$3,$4,$5)', [sessionId, owner, prompt(), stageId, 'succeeded']);
    store = createOwnerBoundDocumentStore({ pool, ownerId: owner, validateScene: validateAppScene, validateStage: validateAppStage });
    await store.saveDocument({ stage: { id: stageId, name: '连续校园', createdAt: 1, updatedAt: 1 }, scenes: [], outline: { producerRef: sessionId, outlines: [] } } as never);
    const mediaDir = path.join(root, 'classrooms', stageId, 'media'); await fs.mkdir(mediaDir, { recursive: true });
    const oldBytes = await sharp({ create: { width: 64, height: 64, channels: 3, background: '#ff0000' } }).png().toBuffer();
    newBytes = await sharp({ create: { width: 96, height: 54, channels: 3, background: '#00ff00' } }).png().toBuffer();
    const oldSrc = `/api/classroom-media/${stageId}/media/old-world.png`;
    newSrc = `/api/classroom-media/${stageId}/media/review-${sha(newBytes)}.png`;
    await fs.writeFile(path.join(mediaDir, 'old-world.png'), oldBytes);
    const guard = createTextbookAuthoringGuard(frozen, sessionId, { classroomsDir: path.join(root, 'classrooms') }), guarded = guard.wrapStore(store as unknown as CourseStore);
    await guard.context({ stageId, order: 1, title: '连续校园', type: 'slide', media: [{ assetKey: 'old-world', src: oldSrc }] });
    oldScene = scene(oldSrc, 2, 'current'); await guarded.putScene(stageId, oldScene as never);
    original = scene(oldSrc, 1, 'preserved original'); replacement = scene(newSrc, 3, 'continuous replacement');
    originalBytes = Buffer.from(JSON.stringify(original)); replacementBytes = Buffer.from(JSON.stringify(replacement));
    const jobDir = path.join(root, 'job'); await fs.mkdir(jobDir);
    await fs.writeFile(path.join(jobDir, 'owner.cookies'), `# Netscape HTTP Cookie File\nlocalhost\tFALSE\t/\tTRUE\t0\tanonymous_id\t${cookie}\n`);
    await fs.writeFile(path.join(jobDir, 'state.json'), JSON.stringify({ sessionId }));
    await fs.writeFile(path.join(jobDir, 'dispatch.json'), JSON.stringify({ ownerFingerprint: sha(cookie) }));
    await fs.writeFile(path.join(jobDir, 'frozen.json'), JSON.stringify({ sceneContract: frozen }));
    const originalPath = path.join(root, 'original.json'), replacementPath = path.join(root, 'replacement.json'), sourcePath = path.join(root, 'new-world.png'), receiptPath = path.join(root, 'asset-manifest.json');
    receiptBytes = Buffer.from(JSON.stringify({ status: 'draft_not_bound', sha256: sha(newBytes) }));
    await fs.writeFile(originalPath, originalBytes); await fs.writeFile(replacementPath, replacementBytes); await fs.writeFile(sourcePath, newBytes); await fs.writeFile(receiptPath, receiptBytes);
    const ledgerBytes = await fs.readFile(ledgerPath()), ledger = JSON.parse(ledgerBytes.toString()), doc = await store.loadDocument(stageId);
    input = {
      jobDir, stageId, expectedDocumentSha256: textbookDigest(doc), expectedCandidateSha256: ledger.sha256, expectedCandidateFileSha256: sha(ledgerBytes), stateTransitionNotes: ['完整校园场景只进入可追溯候选修订。'],
      revisions: [{
        sceneId: oldScene.id, expectedSceneSha256: textbookDigest(oldScene), reviewBasis: '连续世界质量审查已拒绝卡片拼页。',
        speechTextReplacements: [], appendedSpeechActions: [], htmlReplacement: null, canvasGeometryChanges: [], canvasImageReplacements: [], canvasTextReplacements: [], canvasElementAppends: [],
        completeSceneReplacement: {
          exactSceneId: oldScene.id, expectedFrozenContractSha256: frozen.sha256,
          originalScenePath: originalPath, originalSceneFileSha256: sha(originalBytes), expectedOriginalSceneSha256: textbookDigest(original), expectedCurrentSceneSha256: textbookDigest(oldScene),
          replacementScenePath: replacementPath, replacementSceneFileSha256: sha(replacementBytes), expectedReplacementSceneSha256: textbookDigest(replacement),
          assetAdditions: [{ assetKey: 'continuous-world', sourceFilePath: sourcePath, sourceFileSha256: sha(newBytes), sourceReceiptPath: receiptPath, sourceReceiptFileSha256: sha(receiptBytes) }],
          reason: '用占满主要视区的连续校园世界替换卡片拼页。',
        },
      }],
    };
  });
  afterEach(async () => { await db.close(); await fs.rm(root, { recursive: true, force: true }); });

  it('keeps prepare read-only, applies one exact scene, extends only the candidate asset ledger, and archives all fenced inputs immutably', async () => {
    const beforeDoc = await store.loadDocument(stageId), beforeCandidate = await fs.readFile(ledgerPath());
    const plan = await prepareCurrentReviewRevision(input, { pool, dataDir: root });
    expect(plan.schemaVersion).toBe('mira.textbook.current-review-revision-plan.v1');
    expect(plan.revisions[0].completeSceneEvidence).toMatchObject({ exactSceneId: oldScene.id, originalSceneSha256: textbookDigest(original), currentSceneSha256: textbookDigest(oldScene), replacementSceneSha256: textbookDigest(replacement) });
    expect(await store.loadDocument(stageId)).toEqual(beforeDoc); expect(await fs.readFile(ledgerPath())).toEqual(beforeCandidate); await expect(fs.stat(mediaPath())).rejects.toMatchObject({ code: 'ENOENT' });
    const receipt = await runCurrentReviewRevision(plan, plan.sha256, { pool, dataDir: root }), after = (await store.loadDocument(stageId))!, ledger = JSON.parse(await fs.readFile(ledgerPath(), 'utf8'));
    expect(after.scenes).toEqual([replacement]); expect(receipt.providerCalls).toBe(0); expect(receipt.assetAdditions).toEqual(plan.assetAdditions);
    expect(ledger.assetBindings.slice(0, -1)).toEqual(JSON.parse(beforeCandidate.toString()).assetBindings);
    expect(ledger.assetBindings.at(-1)).toMatchObject({ assetKey: 'continuous-world', src: newSrc, sha256: sha(newBytes), bindingVersion: 1, status: 'author_candidate' });
    expect(await fs.readFile(mediaPath())).toEqual(newBytes);
    const dir = revisionDir(plan as { sha256: string }), token = sha(oldScene.id);
    expect(await fs.readFile(path.join(dir, `declared-original-scene-${token}.json`))).toEqual(originalBytes);
    expect(await fs.readFile(path.join(dir, `replacement-scene-${token}.json`))).toEqual(replacementBytes);
    expect(await fs.readFile(path.join(dir, `source-image-${sha(newBytes)}.png`))).toEqual(newBytes);
    expect(await fs.readFile(path.join(dir, `source-receipt-${sha(receiptBytes)}.json`))).toEqual(receiptBytes);
    expect(await runCurrentReviewRevision(plan, plan.sha256, { pool, dataDir: root })).toEqual(receipt);
  });

  it('rejects complete-scene and leaf edits in the same revision', async () => {
    input.revisions[0].speechTextReplacements = [{ actionId: 'speech-p1', expectedOldText: '看一看校园里的朋友。', replacementText: '另一句。', reason: 'invalid mixed mode' }];
    await expect(prepareCurrentReviewRevision(input, { pool, dataDir: root })).rejects.toThrow('TEXTBOOK_CURRENT_REVIEW_REVISION_COMPLETE_SCENE_MIXED');
  });

  it('rejects asset bytes changed after the review plan was authored', async () => {
    const source = input.revisions[0].completeSceneReplacement!.assetAdditions[0].sourceFilePath;
    await fs.writeFile(source, Buffer.concat([newBytes, Buffer.from('changed')]));
    await expect(prepareCurrentReviewRevision(input, { pool, dataDir: root })).rejects.toThrow('TEXTBOOK_CURRENT_REVIEW_REVISION_COMPLETE_SCENE_ASSET_BYTES');
  });

  it('rejects a stale document before any public media write', async () => {
    const plan = await prepareCurrentReviewRevision(input, { pool, dataDir: root });
    await store.putScene(stageId, { ...oldScene, updatedAt: 99 } as never);
    await expect(runCurrentReviewRevision(plan, plan.sha256, { pool, dataDir: root })).rejects.toThrow('TEXTBOOK_CURRENT_REVIEW_REVISION_DOCUMENT_CHANGED');
    await expect(fs.stat(mediaPath())).rejects.toMatchObject({ code: 'ENOENT' });
  });
});
