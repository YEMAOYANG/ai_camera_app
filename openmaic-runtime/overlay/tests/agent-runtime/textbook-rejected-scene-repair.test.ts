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
import { archiveRejectedTextbookScene } from '@/lib/server/mira-textbook-rejected-scene';
import { createTextbookAuthoringGuard, textbookCanonical, textbookDigest, type FrozenTextbookContract } from '@/lib/server/mira-textbook-scene-contract';
import { prepareMissingLockedQuiz, runMissingLockedQuiz, type MissingLockedQuizInput, prepareRejectedCurrentHtmlPreserveSpeechRepair, runRejectedCurrentHtmlPreserveSpeechRepair, type CurrentHtmlPreserveSpeechRepairInput, prepareRejectedCurrentSlideRepair, runRejectedCurrentSlideRepair, type CurrentSlideRepairInput, prepareRejectedSceneRepair, runRejectedSceneRepair, prepareSavedSceneRepair, runSavedSceneRepair, prepareRejectedQuizRepair, runRejectedQuizRepair, prepareRejectedSlideRepair, runRejectedSlideRepair, prepareSavedSlideSpotlightRepair, runSavedSlideSpotlightRepair, prepareSavedSlideStaticRepair, runSavedSlideStaticRepair, type SavedSlideStaticRepairInput, type SavedSlideSpotlightRepairInput, type SlideRepairInput, type QuizRepairInput, type RepairInput, type SavedSceneRepairInput, prepareRejectedQuizPicturesRepair, runRejectedQuizPicturesRepair, type QuizPicturesRepairInput } from '@/lib/server/mira-textbook-rejected-scene-repair';
import type { CourseStore } from '@/lib/server/agent-runtime/course-tools';
import type { Scene } from '@/lib/types/stage';
import frozenFixture from '../fixtures/textbook-scene-contract.v1.json';


describe('rejected slide append-only repair', () => {
  let slideInput: SlideRepairInput, slide: any, prior: any, additions: any;
  const repairDir = (plan: any) => path.join(root, 'textbook-rejected-slide-additions-repairs', hash(sessionId), stageId, plan.sha256);
  const writeAdditions = async (value: unknown) => {
    const bytes = JSON.stringify(value); await fs.writeFile(slideInput.appendElementsPath, bytes);
    slideInput.appendElementsSha256 = hash(bytes);
  };
  beforeEach(async () => {
    frozen.contract.pagePlan.push({ page: 2, title: '观察整卡', type: 'slide', move: '听完整示范' }, { page: 3, title: '继续观察', type: 'interactive', widgetType: 'simulation', move: '观察下一张图' });
    frozen.sha256 = textbookDigest(frozen.contract);
    await sql('UPDATE agent_sessions SET prompt=$1', [prompt()]);
    await fs.writeFile(path.join(input.jobDir, 'frozen.json'), JSON.stringify({ sceneContract: frozen }));
    await fs.rm(ledgerFile());
    const guard = createTextbookAuthoringGuard(frozen, sessionId, { classroomsDir: path.join(root, 'classrooms'), rejectedScenesDir: path.join(root, 'textbook-rejected-scenes'), ownsStage: async () => true });
    const guarded = guard.wrapStore(store as unknown as CourseStore), src = '/api/classroom-media/' + stageId + '/media/picture.png';
    await guard.context({ stageId, order: 1, type: 'interactive', title: '观察', widgetType: 'simulation', media: [{ src, assetKey: 'picture' }] });
    prior = { ...scene, content: { ...scene.content, html: await fs.readFile(input.revisedHtmlPath, 'utf8') } };
    await guarded.putScene(stageId, prior);
    await guard.context({ stageId, order: 2, type: 'slide', title: '观察整卡', media: [{ src, assetKey: 'picture' }] });
    slide = { id: 'scene-p2', stageId, order: 2, title: '观察整卡', type: 'slide', createdAt: 12, updatedAt: 19,
      content: { type: 'slide', canvas: { id: 'canvas-two', viewportSize: 1000, viewportRatio: 0.5625,
        theme: { backgroundColor: '#ffffff', themeColors: ['#153f50'], fontColor: '#153f50', fontName: 'sans-serif' },
        background: { type: 'solid', color: '#ffffff' }, elements: [
          { id: 'existing-frame', type: 'shape', left: 50, top: 100, width: 250, height: 300, rotate: 0, fixedRatio: false, fill: '#ffffff', viewBox: [1, 1], path: 'M0 0 L1 0 L1 1 L0 1Z' },
        ] } }, actions: [{ id: 'existing-spotlight', type: 'spotlight', elementId: 'existing-frame' }, { id: 'slide-intro', type: 'speech', text: '这张卡要完整地读。' }, { id: 'slide-whole', type: 'speech', text: '请看清整张音节卡。' }] };
    let rejection: any;
    try { await guarded.putScene(stageId, slide); } catch (error: any) { expect(error.message).toBe('TEXTBOOK_SCENE_TEACHING_IMAGE_MISSING'); rejection = error.rejection; }
    expect(rejection?.status).toBe('rejected');
    additions = { elements: [
      { id: 'added-image', type: 'image', left: 400, top: 150, width: 200, height: 200, rotate: 0, fixedRatio: true, src },
      { id: 'added-glyph', type: 'shape', left: 100, top: 150, width: 160, height: 180, rotate: 0, fixedRatio: true, viewBox: [200, 200], path: 'M20 20 L180 20 L20 180 L180 180', fill: 'none', outline: { width: 10, color: '#153f50', style: 'solid' } },
    ], spotlightBeforeSpeech: [{ speechId: 'slide-whole', elementId: 'added-glyph' }] };
    const file = path.join(root, 'slide-additions.json'); await fs.writeFile(file, JSON.stringify(additions));
    slideInput = { jobDir: input.jobDir, archivePath: path.join(root, 'textbook-rejected-scenes', rejection.archiveId), archiveSha256: rejection.archiveSha256, appendElementsPath: file, appendElementsSha256: hash(await fs.readFile(file)) };
    originalBytes = await fs.readFile(slideInput.archivePath); ledger = await readLedger();
  });
  it('read-only prepare, append exact elements and stable spotlight, retain prior scene and action subsequence', async () => {
    const before = (await document())!, ledgerBytes = await fs.readFile(ledgerFile()), plan = await prepareRejectedSlideRepair(slideInput, env);
    expect(plan.schemaVersion).toBe('mira.textbook.rejected-slide-additions-repair-plan.v1');
    expect(plan.slideAdditions.elements).toEqual(additions.elements);
    expect(await document()).toEqual(before); expect(await fs.readFile(ledgerFile())).toEqual(ledgerBytes);
    await expect(fs.stat(repairDir(plan))).rejects.toMatchObject({ code: 'ENOENT' });
    const receipt = await runRejectedSlideRepair(plan, plan.sha256, env), after = (await document())!, added = after.scenes[1] as any;
    expect(after.scenes[0]).toEqual(prior); expect(added.content.canvas.elements.slice(-2)).toEqual(additions.elements);
    expect(added.actions[2]).toEqual({ id: plan.slideAdditions.spotlightBeforeSpeech[0].actionId, type: 'spotlight', elementId: 'added-glyph' });
    expect(added.actions[3]).toEqual(slide.actions[2]);
    const restored = structuredClone(added); restored.content.canvas.elements.splice(slide.content.canvas.elements.length); restored.actions = restored.actions.filter((a: any) => slide.actions.some((o: any) => o.id === a.id));
    expect(restored).toEqual(slide); expect(after.stage).toEqual(before.stage); expect(after.outline).toEqual(before.outline);
    expect(receipt.providerCalls).toBe(0); expect(receipt.verification).toBe('static_only_not_play_audio_or_publication');
    expect(await runRejectedSlideRepair(plan, plan.sha256, env)).toEqual(receipt);
    expect(await fs.readFile(slideInput.archivePath)).toEqual(originalBytes); expect((await readLedger()).assetBindings).toEqual(ledger.assetBindings);
  });
  it('allows no spotlight and retains the original action array exactly', async () => {
    delete additions.spotlightBeforeSpeech; await writeAdditions(additions);
    const plan = await prepareRejectedSlideRepair(slideInput, env); expect(plan.slideAdditions.spotlightBeforeSpeech).toEqual([]);
    await runRejectedSlideRepair(plan, plan.sha256, env); expect(((await document())!.scenes[1] as any).actions).toEqual(slide.actions);
  });
  it('accepts bounded arc disks with opaque fill alongside outlined unfilled paths', async () => {
    additions.elements.push({ id: 'added-round-cap', type: 'shape', left: 100, top: 150, width: 160, height: 180, rotate: 0, fixedRatio: true, viewBox: [200, 200], path: 'M28 20 A8 8 0 1 0 12 20 A8 8 0 1 0 28 20 Z', fill: '#153f50' });
    await writeAdditions(additions);
    const plan = await prepareRejectedSlideRepair(slideInput, env);
    expect(plan.slideAdditions.elements).toEqual(additions.elements);
    await runRejectedSlideRepair(plan, plan.sha256, env);
    expect(((await document())!.scenes[1] as any).content.canvas.elements.slice(-3)).toEqual(additions.elements);
  });
  it.each(['empty', 'array', 'override', 'text', 'duplicate-original', 'duplicate-new', 'link', 'markup', 'bad-path', 'url-fill', 'pattern', 'invisible', 'outside', 'outside-path', 'rotated', 'remote-image', 'data-svg', 'foreign-image', 'filter'])('rejects invalid additions: %s', async kind => {
    const v = structuredClone(additions), e = v.elements[1];
    if (kind === 'empty') v.elements = [];
    if (kind === 'override') v.actions = [];
    if (kind === 'text') e.type = 'text';
    if (kind === 'duplicate-original') e.id = 'existing-frame';
    if (kind === 'duplicate-new') e.id = v.elements[0].id;
    if (kind === 'link') e.link = { type: 'web', target: 'https://example.com' };
    if (kind === 'markup') e.path = '<svg onload="alert(1)">';
    if (kind === 'bad-path') e.path = 'M20';
    if (kind === 'url-fill') e.fill = 'url(https://example.com/image.svg)';
    if (kind === 'pattern') e.pattern = '<script>alert(1)</script>';
    if (kind === 'invisible') delete e.outline;
    if (kind === 'outside') e.top = 600;
    if (kind === 'outside-path') e.path = 'M300 300L400 400';
    if (kind === 'rotated') e.rotate = 30;
    if (kind === 'remote-image') v.elements[0].src = 'https://example.com/picture.png';
    if (kind === 'data-svg') v.elements[0].src = 'data:image/svg+xml;base64,PHN2Zz4=';
    if (kind === 'foreign-image') v.elements[0].src = '/api/classroom-media/other/media/picture.png';
    if (kind === 'filter') v.elements[0].filters = { opacity: '0%' };
    await writeAdditions(kind === 'array' ? v.elements : v);
    await expect(prepareRejectedSlideRepair(slideInput, env)).rejects.toThrow('TEXTBOOK_REPAIR_SLIDE_');
    expect((await document())!.scenes).toEqual([prior]); expect(await readLedger()).toEqual(ledger);
  });
  it.each(['unknown-speech', 'non-speech', 'duplicate', 'original-target', 'image-target', 'small-target', 'payload'])('rejects invalid spotlight: %s', async kind => {
    const v = structuredClone(additions), b = v.spotlightBeforeSpeech[0];
    if (kind === 'unknown-speech') b.speechId = 'missing';
    if (kind === 'non-speech') b.speechId = 'existing-spotlight';
    if (kind === 'duplicate') v.spotlightBeforeSpeech.push(b);
    if (kind === 'original-target') b.elementId = 'existing-frame';
    if (kind === 'image-target') b.elementId = 'added-image';
    if (kind === 'small-target') v.elements[1].width = 20;
    if (kind === 'payload') b.type = 'speech';
    await writeAdditions(v);
    await expect(prepareRejectedSlideRepair(slideInput, env)).rejects.toThrow('TEXTBOOK_REPAIR_SLIDE_SPOTLIGHT_');
    expect((await document())!.scenes).toEqual([prior]);
  });
  it('retains actual media binding and byte verification', async () => {
    const invalid = structuredClone(additions); invalid.elements[0].src = '/api/classroom-media/' + stageId + '/media/unbound.png'; await writeAdditions(invalid);
    await expect(prepareRejectedSlideRepair(slideInput, env)).rejects.toThrow('IMAGE_BINDING_MISSING');
    await writeAdditions(additions); const plan = await prepareRejectedSlideRepair(slideInput, env);
    await sharp({ create: { width: 64, height: 64, channels: 3, background: '#0000ff' } }).png().toFile(path.join(root, 'classrooms', stageId, 'media', 'picture.png'));
    await expect(runRejectedSlideRepair(plan, plan.sha256, env)).rejects.toThrow('IMAGE_BYTES_CHANGED'); expect((await document())!.scenes).toEqual([prior]);
  });
  it('retains strict mode/input/file identity', async () => {
    const plan = await prepareRejectedSlideRepair(slideInput, env);
    await expect(runRejectedQuizRepair(plan, plan.sha256, env)).rejects.toThrow('PLAN_APPROVAL_SHA');
    await expect(runRejectedSceneRepair(plan, plan.sha256, env)).rejects.toThrow('PLAN_APPROVAL_SHA');
    await expect(prepareRejectedSlideRepair({ ...slideInput, actions: [] } as SlideRepairInput, env)).rejects.toThrow('INPUT_SHAPE');
    await expect(prepareRejectedSlideRepair({ ...slideInput, archivePath: input.archivePath, archiveSha256: input.archiveSha256 }, env)).rejects.toThrow('SLIDE_ONLY');
    await fs.appendFile(slideInput.appendElementsPath, ' ');
    await expect(runRejectedSlideRepair(plan, plan.sha256, env)).rejects.toThrow('SLIDE_ADDITIONS_SHA');
  });
  it.each(['owner', 'running', 'frozen', 'existing', 'stale-document'])('retains authority/document fence: %s', async kind => {
    const plan = await prepareRejectedSlideRepair(slideInput, env);
    if (kind === 'owner') await sql("UPDATE stage_meta SET owner_id='foreign'");
    if (kind === 'running') await sql("UPDATE agent_sessions SET status='running'");
    if (kind === 'frozen') await sql("UPDATE agent_sessions SET prompt='changed'");
    if (kind === 'existing') await store.putScene(stageId, slide);
    if (kind === 'stale-document') await store.putScene(stageId, { ...prior, title: 'Changed source' });
    await expect(runRejectedSlideRepair(plan, plan.sha256, env)).rejects.toThrow(); expect(await readLedger()).toEqual(ledger);
  });
  it('recovers ledger-write/DB-rollback only under exact intent', async () => {
    const plan = await prepareRejectedSlideRepair(slideInput, env), query = pool.query; let failed = false;
    pool.query = async (text, args) => { if (text === 'COMMIT' && !failed) { failed = true; throw new Error('slide commit interrupted'); } return query(text, args); };
    await expect(runRejectedSlideRepair(plan, plan.sha256, env)).rejects.toThrow('slide commit interrupted'); pool.query = query;
    expect((await document())!.scenes).toEqual([prior]); expect((await readLedger()).sha256).toBe(plan.afterCandidateSha256);
    expect((await runRejectedSlideRepair(plan, plan.sha256, env)).documentSha256).toBe(plan.afterDocumentSha256);
    await fs.writeFile(path.join(repairDir(plan), 'intent.json'), JSON.stringify({ ...plan, unrelated: true }));
    await expect(runRejectedSlideRepair(plan, plan.sha256, env)).rejects.toThrow('INTENT_COLLISION');
  });
  it('recovers committed state and missing receipt without another insertion', async () => {
    const plan = await prepareRejectedSlideRepair(slideInput, env), open = fs.open.bind(fs); let failed = false;
    vi.spyOn(fs, 'open').mockImplementation(async (...args: Parameters<typeof fs.open>) => {
      if (String(args[0]).endsWith('/receipt.json') && !failed) { failed = true; throw new Error('slide receipt interrupted'); } return open(...args);
    });
    await expect(runRejectedSlideRepair(plan, plan.sha256, env)).rejects.toThrow('slide receipt interrupted');
    const queries: string[] = [], query = pool.query; pool.query = async (text, args) => { queries.push(text); return query(text, args); };
    await runRejectedSlideRepair(plan, plan.sha256, env); expect(queries.some(q => q.includes('INSERT INTO document_scenes'))).toBe(false);
    expect((await document())!.scenes[0]).toEqual(prior);
  });
  describe('explicit current slide recovery after later authoring', () => {
    let currentInput: CurrentSlideRepairInput, later: any;
    const currentRepairDir = (plan: any) => path.join(root, 'textbook-rejected-current-slide-additions-repairs', hash(sessionId), stageId, plan.sha256);
    const bindCurrent = async () => {
      currentInput.expectedCurrentDocumentSha256 = textbookDigest(await document());
      currentInput.expectedCurrentCandidateSha256 = (await readLedger()).sha256;
    };
    beforeEach(async () => {
      const guard = createTextbookAuthoringGuard(frozen, sessionId, { classroomsDir: path.join(root, 'classrooms'), ownsStage: async () => true });
      const guarded = guard.wrapStore(store as unknown as CourseStore);
      await guard.context({ stageId, order: 3, type: 'interactive', title: '继续观察', widgetType: 'simulation', media: [{ src: `/api/classroom-media/${stageId}/media/picture.png`, assetKey: 'picture' }] });
      later = { ...structuredClone(prior), id: 'scene-later', order: 3, title: '继续观察' };
      await guarded.putScene(stageId, later);
      currentInput = { ...slideInput, expectedCurrentDocumentSha256: '', expectedCurrentCandidateSha256: '' };
      await bindCurrent();
    });
    it('read-only preparation preserves archive history and appends between unchanged prior/later pages exactly once', async () => {
      const before = (await document())!, ledgerBytes = await fs.readFile(ledgerFile()), history = JSON.parse(originalBytes.toString());
      expect(currentInput.expectedCurrentDocumentSha256).not.toBe(history.beforeDocumentSha256);
      expect(currentInput.expectedCurrentCandidateSha256).not.toBe(history.beforeCandidateSha256);
      const plan = await prepareRejectedCurrentSlideRepair(currentInput, env);
      expect(plan.schemaVersion).toBe('mira.textbook.rejected-current-slide-additions-repair-plan.v1');
      expect(plan.archiveBeforeDocumentSha256).toBe(history.beforeDocumentSha256);
      expect(plan.archiveBeforeCandidateSha256).toBe(history.beforeCandidateSha256);
      expect(plan.beforeDocumentSha256).toBe(currentInput.expectedCurrentDocumentSha256);
      expect(plan.beforeCandidateSha256).toBe(currentInput.expectedCurrentCandidateSha256);
      expect(plan.slideAdditions.elements).toEqual(additions.elements);
      expect(await document()).toEqual(before); expect(await fs.readFile(ledgerFile())).toEqual(ledgerBytes);
      await expect(fs.stat(currentRepairDir(plan))).rejects.toMatchObject({ code: 'ENOENT' });
      const receipt = await runRejectedCurrentSlideRepair(plan, plan.sha256, env), after = (await document())!;
      expect(after.scenes.map(s => s.order)).toEqual([1, 2, 3]);
      expect(after.scenes[0]).toEqual(prior); expect(after.scenes[2]).toEqual(later);
      expect(after.stage).toEqual(before.stage); expect(after.outline).toEqual(before.outline);
      const added: any = after.scenes[1], restored = structuredClone(added);
      expect(added.content.canvas.elements.slice(slide.content.canvas.elements.length)).toEqual(additions.elements);
      expect(added.actions[2]).toEqual({ id: plan.slideAdditions.spotlightBeforeSpeech[0].actionId, type: 'spotlight', elementId: 'added-glyph' });
      restored.content.canvas.elements.splice(slide.content.canvas.elements.length);
      restored.actions = restored.actions.filter((a: any) => slide.actions.some((original: any) => original.id === a.id));
      expect(restored).toEqual(slide);
      const afterLedger = await readLedger(), oldLedger = JSON.parse(ledgerBytes.toString());
      for (const saved of oldLedger.scenes) expect(afterLedger.scenes.find((s: any) => s.sceneId === saved.sceneId)).toEqual(saved);
      expect(afterLedger.assetBindings).toEqual(oldLedger.assetBindings);
      expect(receipt.schemaVersion).toBe('mira.textbook.rejected-current-slide-additions-repair-receipt.v1');
      expect(receipt.providerCalls).toBe(0); expect(receipt.verification).toBe('static_only_not_play_audio_or_publication');
      expect(await runRejectedCurrentSlideRepair(plan, plan.sha256, env)).toEqual(receipt);
      expect(await fs.readFile(currentInput.archivePath)).toEqual(originalBytes);
      await expect(fs.stat(repairDir(plan))).rejects.toMatchObject({ code: 'ENOENT' });
    });
    it('keeps legacy snapshot/schema/input boundaries unchanged', async () => {
      await expect(prepareRejectedSlideRepair(slideInput, env)).rejects.toThrow('STALE_BEFORE');
      await expect(prepareRejectedSlideRepair(currentInput, env)).rejects.toThrow('INPUT_SHAPE');
      await expect(prepareRejectedCurrentSlideRepair(slideInput as CurrentSlideRepairInput, env)).rejects.toThrow('INPUT_SHAPE');
      await expect(prepareRejectedCurrentSlideRepair({ ...currentInput, expectedCurrentDocumentSha256: 'bad' }, env)).rejects.toThrow('CURRENT_SNAPSHOT_SHA');
      await expect(prepareRejectedCurrentSlideRepair({ ...currentInput, actions: [] } as CurrentSlideRepairInput, env)).rejects.toThrow('INPUT_SHAPE');
      const plan = await prepareRejectedCurrentSlideRepair(currentInput, env);
      await expect(runRejectedSlideRepair(plan, plan.sha256, env)).rejects.toThrow('PLAN_APPROVAL_SHA');
      await expect(runRejectedCurrentSlideRepair(plan, '0'.repeat(64), env)).rejects.toThrow('PLAN_APPROVAL_SHA');
      // A correctly sealed legacy plan still cannot be executed by the new entry point.
      const { sha256: ignored, ...body } = plan;
      const legacyBody = { ...body, schemaVersion: 'mira.textbook.rejected-slide-additions-repair-plan.v1' };
      const legacyPlan = { ...legacyBody, sha256: textbookDigest(legacyBody) };
      await expect(runRejectedCurrentSlideRepair(legacyPlan, legacyPlan.sha256, env)).rejects.toThrow('PLAN_APPROVAL_SHA');
    });
    it.each(['document', 'candidate', 'candidate-scene', 'target-id', 'target-order'])('rejects stale/inconsistent current %s without changing the archive', async kind => {
      const plan = await prepareRejectedCurrentSlideRepair(currentInput, env);
      if (kind === 'document') await store.saveDocument({ ...(await document())!, stage: { ...(await document())!.stage, name: 'Changed stage' } });
      if (kind === 'candidate' || kind === 'candidate-scene') {
        const { sha256: ignored, ...body } = await readLedger();
        if (kind === 'candidate') body.unreviewed = true; else body.scenes[1].sha256 = '0'.repeat(64);
        await fs.writeFile(ledgerFile(), JSON.stringify({ ...body, sha256: textbookDigest(body) }));
      }
      if (kind === 'target-id') await store.putScene(stageId, { ...later, id: slide.id, order: 4 });
      if (kind === 'target-order') await store.putScene(stageId, { ...later, id: 'conflicting-page', order: slide.order });
      const before = await document(), candidateBytes = await fs.readFile(ledgerFile());
      await expect(runRejectedCurrentSlideRepair(plan, plan.sha256, env)).rejects.toThrow();
      expect(await document()).toEqual(before); expect(await fs.readFile(ledgerFile())).toEqual(candidateBytes);
      expect(await fs.readFile(currentInput.archivePath)).toEqual(originalBytes);
      await expect(fs.stat(currentRepairDir(plan))).rejects.toMatchObject({ code: 'ENOENT' });
      if (kind === 'candidate-scene') { await bindCurrent(); await expect(prepareRejectedCurrentSlideRepair(currentInput, env)).rejects.toThrow('LEDGER_DOCUMENT'); }
    });
    it.each(['running', 'lease', 'session-owner', 'stage-owner', 'frozen'])('retains current live authority for %s', async kind => {
      const plan = await prepareRejectedCurrentSlideRepair(currentInput, env), before = await document(), candidateBytes = await fs.readFile(ledgerFile());
      if (kind === 'running') await sql("UPDATE agent_sessions SET status='running'");
      if (kind === 'lease') await sql("UPDATE agent_sessions SET lease_worker_id='worker'");
      if (kind === 'session-owner') await sql("UPDATE agent_sessions SET owner_id='foreign'");
      if (kind === 'stage-owner') await sql("UPDATE stage_meta SET owner_id='foreign'");
      if (kind === 'frozen') await sql("UPDATE agent_sessions SET prompt='not-frozen'");
      await expect(runRejectedCurrentSlideRepair(plan, plan.sha256, env)).rejects.toThrow();
      expect(await document()).toEqual(before); expect(await fs.readFile(ledgerFile())).toEqual(candidateBytes);
      await expect(fs.stat(currentRepairDir(plan))).rejects.toMatchObject({ code: 'ENOENT' });
    });
    it('keeps the append-only shape/spotlight boundaries and verifies actual media bytes at run', async () => {
      const bad = structuredClone(additions); bad.elements[1].id = 'existing-frame'; await writeAdditions(bad);
      currentInput.appendElementsSha256 = slideInput.appendElementsSha256;
      await expect(prepareRejectedCurrentSlideRepair(currentInput, env)).rejects.toThrow('SLIDE_ELEMENT_IDS');
      await writeAdditions(additions); currentInput.appendElementsSha256 = slideInput.appendElementsSha256;
      const plan = await prepareRejectedCurrentSlideRepair(currentInput, env);
      await sharp({ create: { width: 64, height: 64, channels: 3, background: '#0000ff' } }).png().toFile(path.join(root, 'classrooms', stageId, 'media', 'picture.png'));
      await expect(runRejectedCurrentSlideRepair(plan, plan.sha256, env)).rejects.toThrow('IMAGE_BYTES_CHANGED');
      expect((await document())!.scenes).toEqual([prior, later]);
    });
    it('recovers a committed current-slide intent with a missing receipt without reinsertion', async () => {
      const plan = await prepareRejectedCurrentSlideRepair(currentInput, env), open = fs.open.bind(fs); let failed = false;
      vi.spyOn(fs, 'open').mockImplementation(async (...args: Parameters<typeof fs.open>) => {
        if (String(args[0]).endsWith('/receipt.json') && !failed) { failed = true; throw new Error('current-slide receipt interrupted'); } return open(...args);
      });
      await expect(runRejectedCurrentSlideRepair(plan, plan.sha256, env)).rejects.toThrow('current-slide receipt interrupted');
      const queries: string[] = [], query = pool.query; pool.query = async (text, args) => { queries.push(text); return query(text, args); };
      const receipt = await runRejectedCurrentSlideRepair(plan, plan.sha256, env);
      expect(queries.some(q => q.includes('INSERT INTO document_scenes'))).toBe(false);
      expect(receipt.documentSha256).toBe(textbookDigest(await document()));
      expect((await document())!.scenes[2]).toEqual(later);
    });
  });
});


const hash = (s: string | Buffer) => createHash('sha256').update(s).digest('hex');
const cookie = '11111111-1111-4111-8111-111111111111';
const owner = `anon:${cookie}`, stageId = 'stage-repair', sessionId = 'session-repair';
class Pool {
  constructor(readonly db: PGlite) {}
  query = (sql: string, args?: unknown[]) => this.db.query(sql, args);
  connect = async () => ({ query: this.query, release() {} });
}
let root: string, db: PGlite, pool: Pool, env: { pool: Pool; dataDir: string }, input: RepairInput;
let frozen: FrozenTextbookContract, scene: any, store: ReturnType<typeof createOwnerBoundDocumentStore>, ledger: any, originalBytes: Buffer;
const ledgerFile = () => path.join(root, 'classrooms', stageId, 'textbook-authoring-candidate.json');
const prompt = () => '\nMIRA_TEXTBOOK_SCENE_AUTHORING_CONTRACT:\n' + JSON.stringify(frozen) + '\nEND_MIRA_TEXTBOOK_SCENE_AUTHORING_CONTRACT\n';
const readLedger = async () => JSON.parse(await fs.readFile(ledgerFile(), 'utf8'));
const document = () => store.loadDocument(stageId);
async function sql(text: string, args?: unknown[]) { return db.query(text, args); }

beforeEach(async () => {
  root = await fs.realpath(await fs.mkdtemp(path.join(tmpdir(), 'rejected-repair-')));
  db = new PGlite(); await db.waitReady; pool = new Pool(db); env = { pool, dataDir: root };
  const schemaQuery: Queryable = { query: <R extends Record<string, unknown>>(text: string, args?: unknown[]) => db.query<R>(text, args) };
  await ensureDocumentSchema(schemaQuery); await ensureAssetSchema(schemaQuery); await ensureStageMetaSchema(schemaQuery); await ensureAgentSessionSchema(schemaQuery);
  frozen = structuredClone(frozenFixture) as FrozenTextbookContract;
  frozen.contract.pagePlan = [{ page: 1, title: '观察', type: 'interactive', widgetType: 'simulation', move: '看图并点选', cueSpeech: [{ cueId: 'intro', text: '看图，听老师说。' }] }];
  frozen.contract.lockedAssessments = []; frozen.sha256 = textbookDigest(frozen.contract);
  await sql('INSERT INTO agent_sessions(id,owner_id,prompt,stage_id,status) VALUES($1,$2,$3,$4,$5)', [sessionId, owner, prompt(), stageId, 'succeeded']);
  store = createOwnerBoundDocumentStore({ pool, ownerId: owner, validateScene: validateAppScene, validateStage: validateAppStage });
  await store.saveDocument({ stage: { id: stageId, name: 'Fixture', createdAt: 1, updatedAt: 1 }, scenes: [], outline: { producerRef: sessionId, outlines: [] } } as never);
  const imageDir = path.join(root, 'classrooms', stageId, 'media'); await fs.mkdir(imageDir, { recursive: true });
  await sharp({ create: { width: 64, height: 64, channels: 3, background: '#ff0000' } }).png().toFile(path.join(imageDir, 'picture.png'));
  const src = `/api/classroom-media/${stageId}/media/picture.png`;
  const guard = createTextbookAuthoringGuard(frozen, sessionId, { classroomsDir: path.join(root, 'classrooms') });
  guard.wrapStore(store as unknown as CourseStore);
  await guard.context({ stageId, order: 1, type: 'interactive', title: '观察', widgetType: 'simulation', media: [{ src, assetKey: 'picture' }] });
  const html = `<html><head><meta name="mira-responsive-activity" content="low-reading-v1"></head><body><img src="${src}"><script type="application/json" id="mira-narration-cues">${JSON.stringify({ schemaVersion: 'mira.interactive.narration-cues.v1', cues: [{ id: 'intro', text: '看图，听老师说。' }] })}</script><script>document.querySelector('img').onclick=()=>window.miraNarrate('intro');</script></body></html>`;
  scene = { id: 'scene-p1', stageId, order: 1, title: '观察', type: 'interactive', content: { type: 'interactive', widgetType: 'simulation', widgetConfig: { type: 'simulation' }, url: '', html: html.replace('</head>', "<style>:root{--avatar:url('/avatars/unbound.png')}</style></head>") }, actions: [{ id: 'speech-intro', type: 'speech', text: '看图，听老师说。' }] };
  ledger = await readLedger();
  const receipt = await archiveRejectedTextbookScene({ root: path.join(root, 'textbook-rejected-scenes'), sessionId, stageId, sceneCanonicalJson: textbookCanonical(scene), contractSha256: frozen.sha256, beforeDocumentSha256: textbookDigest(await document()), beforeCandidateSha256: ledger.sha256, code: 'TEXTBOOK_SCENE_IMAGE_BINDING_MISSING', diagnostics: {} });
  const jobDir = path.join(root, 'job'); await fs.mkdir(jobDir);
  await fs.writeFile(path.join(jobDir, 'owner.cookies'), `# Netscape HTTP Cookie File\nlocalhost\tFALSE\t/\tTRUE\t0\tanonymous_id\t${cookie}\n`);
  await fs.writeFile(path.join(jobDir, 'state.json'), JSON.stringify({ sessionId }));
  await fs.writeFile(path.join(jobDir, 'dispatch.json'), JSON.stringify({ ownerFingerprint: hash(cookie) }));
  await fs.writeFile(path.join(jobDir, 'frozen.json'), JSON.stringify({ sceneContract: frozen }));
  const htmlPath = path.join(root, 'repair.html'); await fs.writeFile(htmlPath, html);
  input = { jobDir, archivePath: path.join(root, 'textbook-rejected-scenes', receipt.archiveId!), archiveSha256: receipt.archiveSha256!, revisedHtmlPath: htmlPath, revisedHtmlSha256: hash(html) };
  originalBytes = await fs.readFile(input.archivePath);
});
afterEach(async () => { vi.restoreAllMocks(); await db.close(); await fs.rm(root, { recursive: true, force: true }); });

describe('local rejected-scene repair using real SQL owner store and frozen guard', () => {
  it('prepares without writes, inserts only HTML-repaired missing scene, and replays one immutable receipt', async () => {
    const before = await document(); const beforeLedger = await fs.readFile(ledgerFile());
    const plan = await prepareRejectedSceneRepair(input, env);
    expect(await document()).toEqual(before); expect(await fs.readFile(ledgerFile())).toEqual(beforeLedger);
    await expect(fs.stat(path.join(root, 'textbook-rejected-scene-repairs'))).rejects.toMatchObject({ code: 'ENOENT' });
    const result = await runRejectedSceneRepair(plan, plan.sha256, env);
    expect(result.status).toBe('static_candidate_accepted'); expect(result.providerCalls).toBe(0);
    const after = (await document())!; expect(after.scenes).toHaveLength(1);
    expect({ ...after.scenes[0], content: scene.content }).toEqual(scene);
    expect(after.stage).toEqual(before!.stage); expect(after.outline).toEqual(before!.outline);
    expect(await runRejectedSceneRepair(plan, plan.sha256, env)).toEqual(result);
    expect(await fs.readFile(input.archivePath)).toEqual(originalBytes);
    expect((await sql('SELECT status FROM agent_sessions')).rows).toEqual([{ status: 'succeeded' }]);
  });
  it('keeps the original guard rejection and never saves or archives a failed repair', async () => {
    const invalid = scene.content.html; await fs.writeFile(input.revisedHtmlPath, invalid + ' '); input.revisedHtmlSha256 = hash(invalid + ' ');
    await expect(prepareRejectedSceneRepair(input, env)).rejects.toThrow('TEXTBOOK_SCENE_IMAGE_BINDING_MISSING');
    expect((await document())!.scenes).toEqual([]); expect(await readLedger()).toEqual(ledger);
    expect(await fs.readdir(path.dirname(input.archivePath))).toHaveLength(1);
  });
  it.each(['owner', 'session-owner', 'running', 'lease', 'deleted', 'frozen'])('fails closed for live %s changes after prepare', async kind => {
    const plan = await prepareRejectedSceneRepair(input, env);
    if (kind === 'owner') await sql("UPDATE stage_meta SET owner_id='foreign'");
    if (kind === 'session-owner') await sql("UPDATE agent_sessions SET owner_id='foreign'");
    if (kind === 'running') await sql("UPDATE agent_sessions SET status='running'");
    if (kind === 'lease') await sql("UPDATE agent_sessions SET lease_worker_id='worker'");
    if (kind === 'deleted') await sql('UPDATE stage_meta SET deleted_at=now()');
    if (kind === 'frozen') await sql("UPDATE agent_sessions SET prompt='changed'");
    await expect(runRejectedSceneRepair(plan, plan.sha256, env)).rejects.toThrow();
    expect((await sql('SELECT id FROM document_scenes')).rows).toEqual([]);
    expect(await readLedger()).toEqual(ledger);
  });
  it('refuses an existing page/order and stale whole document even with matching producer', async () => {
    const plan = await prepareRejectedSceneRepair(input, env);
    await store.putScene(stageId, { ...scene, id: 'different-scene' });
    await expect(runRejectedSceneRepair(plan, plan.sha256, env)).rejects.toThrow('PAGE_EXISTS');
    expect((await document())!.scenes.map(s => s.id)).toEqual(['different-scene']);
  });
  it('refuses changed source bytes, repair bytes, or an unapproved plan seal', async () => {
    const plan = await prepareRejectedSceneRepair(input, env);
    await expect(runRejectedSceneRepair(plan, '0'.repeat(64), env)).rejects.toThrow('PLAN_APPROVAL_SHA');
    await fs.appendFile(input.revisedHtmlPath, ' ');
    await expect(runRejectedSceneRepair(plan, plan.sha256, env)).rejects.toThrow('HTML_SHA');
    await fs.appendFile(input.archivePath, ' ');
    await expect(prepareRejectedSceneRepair(input, env)).rejects.toThrow('ARCHIVE_SHA');
    expect((await document())!.scenes).toEqual([]);
  });
  it('refuses image byte changes at the real guard before any insertion', async () => {
    const plan = await prepareRejectedSceneRepair(input, env);
    await sharp({ create: { width: 64, height: 64, channels: 3, background: '#0000ff' } }).png().toFile(path.join(root, 'classrooms', stageId, 'media', 'picture.png'));
    await expect(runRejectedSceneRepair(plan, plan.sha256, env)).rejects.toThrow('IMAGE_BYTES_CHANGED');
    expect((await document())!.scenes).toEqual([]);
  });
  it('recovers after a ledger write followed by a DB rollback without treating it as a saved page', async () => {
    const plan = await prepareRejectedSceneRepair(input, env);
    const originalQuery = pool.query;
    let failed = false;
    pool.query = async (text, args) => {
      if (text === 'COMMIT' && !failed) { failed = true; throw new Error('simulated commit interrupted'); }
      return originalQuery(text, args);
    };
    await expect(runRejectedSceneRepair(plan, plan.sha256, env)).rejects.toThrow('simulated commit');
    pool.query = originalQuery;
    expect((await document())!.scenes).toEqual([]);
    expect((await readLedger()).sha256).toBe(plan.afterCandidateSha256);
    const receipt = await runRejectedSceneRepair(plan, plan.sha256, env);
    expect(receipt.documentSha256).toBe(plan.afterDocumentSha256);
    expect((await document())!.scenes).toHaveLength(1);
  });
  it('recovers after committed DB/ledger and missing receipt, without another write', async () => {
    const plan = await prepareRejectedSceneRepair(input, env);
    const open = fs.open.bind(fs); let failed = false;
    vi.spyOn(fs, 'open').mockImplementation(async (...args: Parameters<typeof fs.open>) => {
      if (String(args[0]).endsWith('/receipt.json') && !failed) { failed = true; throw new Error('receipt interrupted'); }
      return open(...args);
    });
    await expect(runRejectedSceneRepair(plan, plan.sha256, env)).rejects.toThrow('receipt interrupted');
    expect((await document())!.scenes).toHaveLength(1);
    const queries: string[] = []; const originalQuery = pool.query;
    pool.query = async (text, args) => { queries.push(text); return originalQuery(text, args); };
    await runRejectedSceneRepair(plan, plan.sha256, env);
    expect(queries.some(q => q.includes('INSERT INTO document_scenes'))).toBe(false);
  });
  it('rejects a complete-scene override and symlink inputs instead of widening HTML-only repair', async () => {
    await expect(prepareRejectedSceneRepair({ ...input, scene: { ...scene, actions: [] } } as RepairInput, env)).rejects.toThrow('INPUT_SHAPE');
    const link = path.join(root, 'repair-link.html'); await fs.symlink(input.revisedHtmlPath, link);
    await expect(prepareRejectedSceneRepair({ ...input, revisedHtmlPath: link }, env)).rejects.toThrow('SYMLINK_REFUSED');
    expect((await document())!.scenes).toEqual([]);
  });
  it('preserves another saved page, stage and outline byte semantics while inserting the missing page', async () => {
    frozen.contract.pagePlan.push({ ...frozen.contract.pagePlan[0], page: 2, title: '另一页' });
    frozen.sha256 = textbookDigest(frozen.contract);
    await sql('UPDATE agent_sessions SET prompt=$1', [prompt()]);
    await fs.writeFile(path.join(input.jobDir, 'frozen.json'), JSON.stringify({ sceneContract: frozen }));
    const { sha256: _oldSeal, ...body } = ledger;
    body.frozenContract = frozen;
    await fs.writeFile(ledgerFile(), JSON.stringify({ ...body, sha256: textbookDigest(body) }));
    const other = { ...scene, id: 'scene-other', order: 2, title: '另一页', content: { ...scene.content, html: await fs.readFile(input.revisedHtmlPath, 'utf8') } };
    await createTextbookAuthoringGuard(frozen, sessionId, { classroomsDir: path.join(root, 'classrooms') }).wrapStore(store as unknown as CourseStore).putScene(stageId, other);
    const before = (await document())!;
    const archived = await archiveRejectedTextbookScene({ root: path.join(root, 'textbook-rejected-scenes'), sessionId, stageId, sceneCanonicalJson: textbookCanonical(scene), contractSha256: frozen.sha256, beforeDocumentSha256: textbookDigest(before), beforeCandidateSha256: (await readLedger()).sha256, code: 'TEXTBOOK_SCENE_IMAGE_BINDING_MISSING', diagnostics: {} });
    input.archivePath = path.join(root, 'textbook-rejected-scenes', archived.archiveId!); input.archiveSha256 = archived.archiveSha256!;
    const plan = await prepareRejectedSceneRepair(input, env);
    await runRejectedSceneRepair(plan, plan.sha256, env);
    const after = (await document())!;
    expect(after.scenes).toHaveLength(2);
    expect(textbookCanonical(after.scenes.find(s => s.id === other.id))).toBe(textbookCanonical(before.scenes[0]));
    expect(after.stage).toEqual(before.stage); expect(after.outline).toEqual(before.outline);
  });
  it('does not treat an unrelated after-shaped page as interrupted execution without the exact intent', async () => {
    const plan = await prepareRejectedSceneRepair(input, env);
    await store.putScene(stageId, { ...scene, content: { ...scene.content, html: await fs.readFile(input.revisedHtmlPath, 'utf8') } });
    await expect(runRejectedSceneRepair(plan, plan.sha256, env)).rejects.toThrow('PAGE_EXISTS');
    expect(await readLedger()).toEqual(ledger);
  });

});


describe('separate saved-scene HTML repair using real SQL owner store and frozen guard', () => {
  let savedInput: SavedSceneRepairInput;
  let savedScene: any;
  beforeEach(async () => {
    savedScene = { ...scene, content: { ...scene.content, html: await fs.readFile(input.revisedHtmlPath, 'utf8') } };
    await createTextbookAuthoringGuard(frozen, sessionId, { classroomsDir: path.join(root, 'classrooms') }).wrapStore(store as unknown as CourseStore).putScene(stageId, savedScene);
    // This mode works from a real saved scene and must not depend on a rejected archive.
    await fs.rm(path.join(root, 'textbook-rejected-scenes'), { recursive: true });
    const source = path.join(root, 'original-scene.json');
    await fs.writeFile(source, JSON.stringify(savedScene, null, 2) + '\n');
    const replacement = savedScene.content.html.replace('</head>', '<style>body{background:#faf8f1}</style></head>');
    await fs.writeFile(input.revisedHtmlPath, replacement);
    savedInput = { jobDir: input.jobDir, stageId, sceneId: savedScene.id, originalScenePath: source, originalSceneFileSha256: hash(await fs.readFile(source)), originalSceneSha256: textbookDigest(savedScene), revisedHtmlPath: input.revisedHtmlPath, revisedHtmlSha256: hash(replacement) };
  });
  const repairDir = (plan: any) => path.join(root, 'textbook-saved-scene-repairs', hash(sessionId), stageId, plan.sha256);
  it('prepares read-only, replaces only HTML, and retains original saved snapshot with one receipt', async () => {
    const before = (await document())!; const ledgerBytes = await fs.readFile(ledgerFile());
    const plan = await prepareSavedSceneRepair(savedInput, env);
    expect(plan.schemaVersion).toBe('mira.textbook.saved-scene-html-repair-plan.v1');
    expect(plan.originalSceneSha256).toBe(textbookDigest(savedScene));
    expect(plan.beforeDocumentSha256).toBe(textbookDigest(before));
    expect(plan.beforeCandidateSha256).toBe((await readLedger()).sha256);
    expect(await document()).toEqual(before); expect(await fs.readFile(ledgerFile())).toEqual(ledgerBytes);
    await expect(fs.stat(path.join(root, 'textbook-saved-scene-repairs'))).rejects.toMatchObject({ code: 'ENOENT' });
    const receipt = await runSavedSceneRepair(plan, plan.sha256, env);
    const after = (await document())!;
    expect(after.scenes).toHaveLength(before.scenes.length);
    const afterScene = after.scenes[0] as typeof savedScene;
    expect({ ...afterScene, content: { ...afterScene.content, html: savedScene.content.html } }).toEqual(savedScene);
    expect(after.stage).toEqual(before.stage); expect(after.outline).toEqual(before.outline);
    expect(receipt.schemaVersion).toBe('mira.textbook.saved-scene-html-repair-receipt.v1');
    expect(receipt.providerCalls).toBe(0); expect(receipt.status).toBe('static_candidate_accepted');
    expect(await fs.readFile(path.join(repairDir(plan), 'original-scene.json'), 'utf8')).toBe(textbookCanonical(savedScene) + '\n');
    expect(await runSavedSceneRepair(plan, plan.sha256, env)).toEqual(receipt);
    await expect(fs.stat(path.join(root, 'textbook-rejected-scenes'))).rejects.toMatchObject({ code: 'ENOENT' });
    expect((await sql('SELECT status FROM agent_sessions')).rows).toEqual([{ status: 'succeeded' }]);
  });
  it.each(['owner', 'session-owner', 'running', 'queued', 'lease', 'deleted', 'frozen'])('refuses %s change between saved prepare and run', async kind => {
    const plan = await prepareSavedSceneRepair(savedInput, env); const before = (await document())!; const ledgerBytes = await fs.readFile(ledgerFile());
    if (kind === 'owner') await sql("UPDATE stage_meta SET owner_id='foreign'");
    if (kind === 'session-owner') await sql("UPDATE agent_sessions SET owner_id='foreign'");
    if (kind === 'running') await sql("UPDATE agent_sessions SET status='running'");
    if (kind === 'queued') await sql("UPDATE agent_sessions SET status='queued'");
    if (kind === 'lease') await sql("UPDATE agent_sessions SET lease_worker_id='worker'");
    if (kind === 'deleted') await sql('UPDATE stage_meta SET deleted_at=now()');
    if (kind === 'frozen') await sql("UPDATE agent_sessions SET prompt='changed'");
    await expect(runSavedSceneRepair(plan, plan.sha256, env)).rejects.toThrow();
    expect((await sql('SELECT data AS scene FROM document_scenes WHERE id=$1', [savedScene.id])).rows[0]).toBeDefined();
    expect(await fs.readFile(ledgerFile())).toEqual(ledgerBytes);
    // The raw stored scene remains the exact original even where owner reads are no longer allowed.
    const row = (await sql('SELECT data AS scene FROM document_scenes WHERE id=$1', [savedScene.id])).rows[0] as any;
    expect(row.scene).toEqual(before.scenes[0]);
    await expect(fs.stat(repairDir(plan))).rejects.toMatchObject({ code: 'ENOENT' });
  });
  it('requires an existing exact saved page and rejects a different original snapshot', async () => {
    const missing = { ...savedScene, id: 'missing-scene', order: 2 };
    await fs.writeFile(savedInput.originalScenePath, JSON.stringify(missing));
    const missingInput = { ...savedInput, sceneId: missing.id, originalSceneFileSha256: hash(await fs.readFile(savedInput.originalScenePath)), originalSceneSha256: textbookDigest(missing) };
    await expect(prepareSavedSceneRepair(missingInput, env)).rejects.toThrow('SAVED_SCENE_CHANGED_OR_MISSING');
    const altered = { ...savedScene, actions: [{ ...savedScene.actions[0], id: 'other-speech' }] };
    await fs.writeFile(savedInput.originalScenePath, JSON.stringify(altered));
    await expect(prepareSavedSceneRepair({ ...savedInput, originalSceneFileSha256: hash(await fs.readFile(savedInput.originalScenePath)), originalSceneSha256: textbookDigest(altered) }, env)).rejects.toThrow('SAVED_SCENE_CHANGED_OR_MISSING');
    expect((await document())!.scenes).toEqual([savedScene]);
  });
  it('fails stale full document or ledger changes even while the original page is unchanged', async () => {
    const plan = await prepareSavedSceneRepair(savedInput, env);
    const before = (await document())!;
    await store.saveDocument({ ...before, stage: { ...before.stage, name: 'Different document' } });
    await expect(runSavedSceneRepair(plan, plan.sha256, env)).rejects.toThrow('PLAN_STALE');
    await store.saveDocument(before);
    const { sha256: _seal, ...body } = await readLedger();
    const changed = { ...body, operatorNote: 'not in approved whole ledger' };
    await fs.writeFile(ledgerFile(), JSON.stringify({ ...changed, sha256: textbookDigest(changed) }));
    await expect(runSavedSceneRepair(plan, plan.sha256, env)).rejects.toThrow('PLAN_STALE');
    expect((await document())!.scenes).toEqual([savedScene]);
  });
  it('rejects any extra scene/action input, duplicate HTML, changed bytes and wrong approval', async () => {
    await expect(prepareSavedSceneRepair({ ...savedInput, scene: { ...savedScene, actions: [] } } as SavedSceneRepairInput, env)).rejects.toThrow('SAVED_INPUT_SHAPE');
    const plan = await prepareSavedSceneRepair(savedInput, env);
    await expect(runSavedSceneRepair(plan, '0'.repeat(64), env)).rejects.toThrow('PLAN_APPROVAL_SHA');
    await expect(runRejectedSceneRepair(plan, plan.sha256, env)).rejects.toThrow('PLAN_APPROVAL_SHA');
    await fs.appendFile(savedInput.revisedHtmlPath, ' ');
    await expect(runSavedSceneRepair(plan, plan.sha256, env)).rejects.toThrow('HTML_SHA');
    await fs.appendFile(savedInput.originalScenePath, ' ');
    await expect(runSavedSceneRepair(plan, plan.sha256, env)).rejects.toThrow('SAVED_SOURCE_FILE_SHA');
    const duplicate = { ...savedScene, content: { ...savedScene.content, widgetConfig: { type: 'simulation', html: savedScene.content.html } } };
    await fs.writeFile(savedInput.originalScenePath, JSON.stringify(duplicate));
    await expect(prepareSavedSceneRepair({ ...savedInput, originalSceneFileSha256: hash(await fs.readFile(savedInput.originalScenePath)), originalSceneSha256: textbookDigest(duplicate) }, env)).rejects.toThrow('DUPLICATE_HTML_UNSUPPORTED');
  });
  it('uses the current structural and actual image-byte guard without saving rejection archives', async () => {
    const plan = await prepareSavedSceneRepair(savedInput, env);
    const validHtml = await fs.readFile(savedInput.revisedHtmlPath, 'utf8');
    const invalid = validHtml.replace('</head>', "<style>body{background:url('/avatars/unbound.png')}</style></head>");
    await fs.writeFile(savedInput.revisedHtmlPath, invalid);
    await expect(prepareSavedSceneRepair({ ...savedInput, revisedHtmlSha256: hash(invalid) }, env)).rejects.toThrow('IMAGE_BINDING_MISSING');
    await fs.writeFile(savedInput.revisedHtmlPath, validHtml);
    await sharp({ create: { width: 64, height: 64, channels: 3, background: '#00ff00' } }).png().toFile(path.join(root, 'classrooms', stageId, 'media', 'picture.png'));
    await expect(runSavedSceneRepair(plan, plan.sha256, env)).rejects.toThrow('IMAGE_BYTES_CHANGED');
    expect((await document())!.scenes).toEqual([savedScene]);
    await expect(fs.stat(path.join(root, 'textbook-rejected-scenes'))).rejects.toMatchObject({ code: 'ENOENT' });
  });
  it('recovers DB-before/ledger-after by restoring the saved original ledger entry, not deleting it', async () => {
    const plan = await prepareSavedSceneRepair(savedInput, env); const before = (await document())!;
    const originalQuery = pool.query; let failed = false;
    pool.query = async (text, args) => {
      if (text === 'COMMIT' && !failed) { failed = true; throw new Error('saved commit interrupted'); }
      return originalQuery(text, args);
    };
    await expect(runSavedSceneRepair(plan, plan.sha256, env)).rejects.toThrow('saved commit interrupted');
    pool.query = originalQuery;
    expect(await document()).toEqual(before);
    expect((await readLedger()).sha256).toBe(plan.afterCandidateSha256);
    const receipt = await runSavedSceneRepair(plan, plan.sha256, env);
    expect(receipt.documentSha256).toBe(plan.afterDocumentSha256);
    expect((await document())!.scenes).toHaveLength(1);
    expect((await readLedger()).scenes).toHaveLength(1);
  });
  it('recovers DB-after/ledger-after with no receipt by replacing the page with its original during before reconstruction', async () => {
    const plan = await prepareSavedSceneRepair(savedInput, env);
    const open = fs.open.bind(fs); let failed = false;
    vi.spyOn(fs, 'open').mockImplementation(async (...args: Parameters<typeof fs.open>) => {
      if (String(args[0]).endsWith('/receipt.json') && !failed) { failed = true; throw new Error('saved receipt interrupted'); }
      return open(...args);
    });
    await expect(runSavedSceneRepair(plan, plan.sha256, env)).rejects.toThrow('saved receipt interrupted');
    expect(textbookDigest(await document())).toBe(plan.afterDocumentSha256);
    const queries: string[] = []; const originalQuery = pool.query;
    pool.query = async (text, args) => { queries.push(text); return originalQuery(text, args); };
    const receipt = await runSavedSceneRepair(plan, plan.sha256, env);
    expect(receipt.documentSha256).toBe(plan.afterDocumentSha256);
    expect(queries.some(q => q.includes('INSERT INTO document_scenes'))).toBe(false);
    expect(await fs.readFile(path.join(repairDir(plan), 'original-scene.json'), 'utf8')).toBe(textbookCanonical(savedScene) + '\n');
  });
  it('does not accept after-shaped state without the exact private intent and original snapshot', async () => {
    const plan = await prepareSavedSceneRepair(savedInput, env);
    const revised = { ...savedScene, content: { ...savedScene.content, html: await fs.readFile(savedInput.revisedHtmlPath, 'utf8') } };
    await createTextbookAuthoringGuard(frozen, sessionId, { classroomsDir: path.join(root, 'classrooms') }).wrapStore(store as unknown as CourseStore).putScene(stageId, revised);
    await expect(runSavedSceneRepair(plan, plan.sha256, env)).rejects.toThrow('SAVED_SCENE_CHANGED_OR_MISSING');
    await fs.mkdir(repairDir(plan), { recursive: true });
    await fs.writeFile(path.join(repairDir(plan), 'intent.json'), textbookCanonical(plan) + '\n');
    await fs.writeFile(path.join(repairDir(plan), 'original-scene.json'), textbookCanonical(revised) + '\n');
    await expect(runSavedSceneRepair(plan, plan.sha256, env)).rejects.toThrow('SAVED_SNAPSHOT_COLLISION');
  });
  it('preserves all other saved pages and their ledger entries exactly', async () => {
    frozen.contract.pagePlan.push({ ...frozen.contract.pagePlan[0], page: 2, title: '另一页' });
    frozen.sha256 = textbookDigest(frozen.contract);
    await sql('UPDATE agent_sessions SET prompt=$1', [prompt()]);
    await fs.writeFile(path.join(input.jobDir, 'frozen.json'), JSON.stringify({ sceneContract: frozen }));
    const { sha256: _oldSeal, ...body } = await readLedger();
    body.frozenContract = frozen; body.scenes[0].contractSha256 = frozen.sha256;
    await fs.writeFile(ledgerFile(), JSON.stringify({ ...body, sha256: textbookDigest(body) }));
    const other = { ...savedScene, id: 'scene-other', order: 2, title: '另一页' };
    await createTextbookAuthoringGuard(frozen, sessionId, { classroomsDir: path.join(root, 'classrooms') }).wrapStore(store as unknown as CourseStore).putScene(stageId, other);
    const before = (await document())!; const otherLedger = (await readLedger()).scenes.find((s: any) => s.sceneId === other.id);
    const plan = await prepareSavedSceneRepair(savedInput, env);
    await runSavedSceneRepair(plan, plan.sha256, env);
    const after = (await document())!;
    expect(after.scenes).toHaveLength(2);
    expect(after.scenes.find(s => s.id === other.id)).toEqual(before.scenes.find(s => s.id === other.id));
    expect((await readLedger()).scenes.find((s: any) => s.sceneId === other.id)).toEqual(otherLedger);
    expect(after.stage).toEqual(before.stage); expect(after.outline).toEqual(before.outline);
  });
});

describe('separate rejected quiz optionVisuals repair with real SQL, guard and immutable recovery', () => {
  let quizInput: QuizRepairInput, quiz: any, priorScene: any, visuals: any;
  const repairDir = (plan: any) => path.join(root, 'textbook-rejected-quiz-visual-repairs', hash(sessionId), stageId, plan.sha256);
  const replaceVisuals = async (value: unknown) => {
    const bytes = Buffer.from(JSON.stringify(value));
    await fs.writeFile(quizInput.revisedOptionVisualsPath, bytes);
    quizInput.revisedOptionVisualsSha256 = hash(bytes);
  };
  beforeEach(async () => {
    frozen.contract.pagePlan.push({ page: 2, title: '找整卡', type: 'quiz', move: '听音选图', questionIds: ['q-one'], narrationGuidance: ['听完再选一张图。'] });
    frozen.contract.lockedAssessments = [{ id: 'q-one', page: 2, type: 'single', question: '听老师读声母：sh。请找出对应的整张卡。', choices: [
      { label: '第一张图', value: 'A', asset: 'glyph-ch' }, { label: '第二张图', value: 'B', asset: 'glyph-sh' }, { label: '第三张图', value: 'C', asset: 'glyph-zh' },
    ], answer: 'B', points: 10, analysis: '对应整卡是sh。' }];
    frozen.sha256 = textbookDigest(frozen.contract);
    await sql('UPDATE agent_sessions SET prompt=$1', [prompt()]);
    await fs.writeFile(path.join(input.jobDir, 'frozen.json'), JSON.stringify({ sceneContract: frozen }));
    await fs.rm(ledgerFile());
    const guard = createTextbookAuthoringGuard(frozen, sessionId, { classroomsDir: path.join(root, 'classrooms'), rejectedScenesDir: path.join(root, 'textbook-rejected-scenes'), ownsStage: async () => true });
    const guarded = guard.wrapStore(store as unknown as CourseStore);
    await guard.context({ stageId, order: 1, type: 'interactive', title: '观察', widgetType: 'simulation', media: [{ src: `/api/classroom-media/${stageId}/media/picture.png`, assetKey: 'picture' }] });
    priorScene = { ...scene, content: { ...scene.content, html: await fs.readFile(input.revisedHtmlPath, 'utf8') } };
    await guarded.putScene(stageId, priorScene);
    const media = [];
    visuals = {};
    for (const [i, key] of ['glyph-ch', 'glyph-sh', 'glyph-zh'].entries()) {
      const file = `${key}.png`, src = `/api/classroom-media/${stageId}/media/${file}`;
      await sharp({ create: { width: 64, height: 64, channels: 3, background: ['#ff0000', '#00ff00', '#0000ff'][i] } }).png().toFile(path.join(root, 'classrooms', stageId, 'media', file));
      media.push({ src, assetKey: key });
      visuals[['A', 'B', 'C'][i]] = { kind: 'image', src, alt: ['第一张图', '第二张图', '第三张图'][i] };
    }
    await guard.context({ stageId, order: 2, type: 'quiz', title: '找整卡', media });
    quiz = { id: 'scene-p2', stageId, order: 2, title: '找整卡', type: 'quiz', createdAt: 12, updatedAt: 19,
      content: { type: 'quiz', questions: [{ id: 'q-one', type: 'single', question: frozen.contract.lockedAssessments[0].question, options: [{ label: '第一张图', value: 'A' }, { label: '第二张图', value: 'B' }, { label: '第三张图', value: 'C' }], optionVisuals: {}, answer: ['B'], analysis: '对应整卡是sh。', points: 10, hasAnswer: true }] },
      actions: [{ id: 'speech-guide', type: 'speech', text: '听完再选一张图。' }, { id: 'speech-question', type: 'speech', text: frozen.contract.lockedAssessments[0].question }] };
    let rejection: any;
    try { await guarded.putScene(stageId, quiz); } catch (error: any) { rejection = error.rejection; }
    expect(rejection?.status).toBe('rejected');
    const mapPath = path.join(root, 'option-visuals.json');
    const bytes = JSON.stringify({ 'q-one': visuals }, null, 2) + '\n'; await fs.writeFile(mapPath, bytes);
    quizInput = { jobDir: input.jobDir, archivePath: path.join(root, 'textbook-rejected-scenes', rejection.archiveId), archiveSha256: rejection.archiveSha256, revisedOptionVisualsPath: mapPath, revisedOptionVisualsSha256: hash(bytes) };
    originalBytes = await fs.readFile(quizInput.archivePath); ledger = await readLedger();
  });
  it('prepares read-only and inserts only exact optionVisuals with prior page, metadata and all actions unchanged', async () => {
    const before = (await document())!, ledgerBytes = await fs.readFile(ledgerFile());
    const plan = await prepareRejectedQuizRepair(quizInput, env);
    expect(plan.schemaVersion).toBe('mira.textbook.rejected-quiz-visual-repair-plan.v1');
    expect(await document()).toEqual(before); expect(await fs.readFile(ledgerFile())).toEqual(ledgerBytes);
    await expect(fs.stat(repairDir(plan))).rejects.toMatchObject({ code: 'ENOENT' });
    const receipt = await runRejectedQuizRepair(plan, plan.sha256, env);
    const after = (await document())!, added = after.scenes.find(s => s.id === quiz.id) as any;
    expect(after.scenes).toHaveLength(2); expect(after.scenes[0]).toEqual(priorScene);
    expect(added.content.questions[0].optionVisuals).toEqual(visuals);
    const restored = structuredClone(added); restored.content.questions[0].optionVisuals = {};
    expect(restored).toEqual(quiz); expect(after.stage).toEqual(before.stage); expect(after.outline).toEqual(before.outline);
    expect(receipt.schemaVersion).toBe('mira.textbook.rejected-quiz-visual-repair-receipt.v1');
    expect(receipt.providerCalls).toBe(0); expect(receipt.documentSha256).toBe(textbookDigest(after));
    expect(JSON.parse(await fs.readFile(path.join(repairDir(plan), 'receipt.json'), 'utf8'))).toEqual(receipt);
    expect(await runRejectedQuizRepair(plan, plan.sha256, env)).toEqual(receipt);
    expect(await fs.readFile(quizInput.archivePath)).toEqual(originalBytes);
    expect((await readLedger()).scenes.map((s: any) => s.sha256)).toEqual(after.scenes.map(s => textbookDigest(s)));
  });
  it('keeps all four legacy HTML entry points separate from the new plan and input shape', async () => {
    const plan = await prepareRejectedQuizRepair(quizInput, env);
    await expect(runRejectedSceneRepair(plan, plan.sha256, env)).rejects.toThrow('PLAN_APPROVAL_SHA');
    await expect(runSavedSceneRepair(plan, plan.sha256, env)).rejects.toThrow('PLAN_APPROVAL_SHA');
    await expect(prepareRejectedSceneRepair(quizInput as unknown as RepairInput, env)).rejects.toThrow('INPUT_SHAPE');
    await expect(prepareSavedSceneRepair(quizInput as unknown as SavedSceneRepairInput, env)).rejects.toThrow('SAVED_INPUT_SHAPE');
    await expect(prepareRejectedSceneRepair({ ...input, archivePath: quizInput.archivePath, archiveSha256: quizInput.archiveSha256 }, env)).rejects.toThrow('HTML_ONLY');
    await expect(prepareRejectedQuizRepair({ ...quizInput, archivePath: input.archivePath, archiveSha256: input.archiveSha256 }, env)).rejects.toThrow('QUIZ_ONLY');
    expect((await document())!.scenes).toEqual([priorScene]);
  });
  it.each(['unknown-question', 'question-override', 'scene-override', 'array', 'empty', 'missing-option', 'extra-option', 'extra-visual-field', 'not-image'])('refuses invalid mapping %s without touching source or ledger', async kind => {
    let value: any = { 'q-one': structuredClone(visuals) };
    if (kind === 'unknown-question') value = { 'other-question': visuals };
    if (kind === 'question-override') value = { 'q-one': { ...visuals, answer: ['A'] } };
    if (kind === 'scene-override') value = { scene: quiz };
    if (kind === 'array') value = [];
    if (kind === 'empty') value = {};
    if (kind === 'missing-option') delete value['q-one'].C;
    if (kind === 'extra-option') value['q-one'].D = visuals.A;
    if (kind === 'extra-visual-field') value['q-one'].A.width = 100;
    if (kind === 'not-image') value['q-one'].A.kind = 'text';
    await replaceVisuals(value);
    await expect(prepareRejectedQuizRepair(quizInput, env)).rejects.toThrow('TEXTBOOK_REPAIR_QUIZ_VISUALS_');
    expect((await document())!.scenes).toEqual([priorScene]); expect(await readLedger()).toEqual(ledger);
    expect(await fs.readFile(quizInput.archivePath)).toEqual(originalBytes);
  });
  it('rejects byte changes, invalid JSON/UTF8, symlinks, extra input fields and wrong approval', async () => {
    const plan = await prepareRejectedQuizRepair(quizInput, env);
    await expect(runRejectedQuizRepair(plan, '0'.repeat(64), env)).rejects.toThrow('PLAN_APPROVAL_SHA');
    await expect(prepareRejectedQuizRepair({ ...quizInput, actions: [] } as QuizRepairInput, env)).rejects.toThrow('INPUT_SHAPE');
    const link = path.join(root, 'visuals-link.json'); await fs.symlink(quizInput.revisedOptionVisualsPath, link);
    await expect(prepareRejectedQuizRepair({ ...quizInput, revisedOptionVisualsPath: link }, env)).rejects.toThrow('SYMLINK_REFUSED');
    await fs.appendFile(quizInput.revisedOptionVisualsPath, ' ');
    await expect(runRejectedQuizRepair(plan, plan.sha256, env)).rejects.toThrow('QUIZ_VISUALS_SHA');
    for (const bytes of [Buffer.from('{ invalid }'), Buffer.from([0xff, 0xfe])]) {
      await fs.writeFile(quizInput.revisedOptionVisualsPath, bytes); quizInput.revisedOptionVisualsSha256 = hash(bytes);
      await expect(prepareRejectedQuizRepair(quizInput, env)).rejects.toThrow('QUIZ_VISUALS_JSON');
    }
    await fs.appendFile(quizInput.archivePath, ' ');
    await expect(prepareRejectedQuizRepair(quizInput, env)).rejects.toThrow('ARCHIVE_SHA');
  });
  it('runs the unchanged frozen quiz and actual bytes guard: swapped choices and changed media fail', async () => {
    await replaceVisuals({ 'q-one': { ...visuals, A: visuals.B, B: visuals.A } });
    await expect(prepareRejectedQuizRepair(quizInput, env)).rejects.toThrow('QUIZ_ASSET_BINDING_MISSING');
    await replaceVisuals({ 'q-one': visuals });
    const plan = await prepareRejectedQuizRepair(quizInput, env);
    await sharp({ create: { width: 64, height: 64, channels: 3, background: '#ffff00' } }).png().toFile(path.join(root, 'classrooms', stageId, 'media', 'glyph-sh.png'));
    await expect(runRejectedQuizRepair(plan, plan.sha256, env)).rejects.toThrow('IMAGE_BYTES_CHANGED');
    expect((await document())!.scenes).toEqual([priorScene]); expect(await readLedger()).toEqual(ledger);
  });
  it.each(['owner', 'session-owner', 'running', 'queued', 'lease', 'deleted', 'frozen'])('refuses live %s change after prepare', async kind => {
    const plan = await prepareRejectedQuizRepair(quizInput, env);
    if (kind === 'owner') await sql("UPDATE stage_meta SET owner_id='foreign'");
    if (kind === 'session-owner') await sql("UPDATE agent_sessions SET owner_id='foreign'");
    if (kind === 'running') await sql("UPDATE agent_sessions SET status='running'");
    if (kind === 'queued') await sql("UPDATE agent_sessions SET status='queued'");
    if (kind === 'lease') await sql("UPDATE agent_sessions SET lease_worker_id='worker'");
    if (kind === 'deleted') await sql('UPDATE stage_meta SET deleted_at=now()');
    if (kind === 'frozen') await sql("UPDATE agent_sessions SET prompt='changed'");
    await expect(runRejectedQuizRepair(plan, plan.sha256, env)).rejects.toThrow();
    expect((await sql('SELECT id FROM document_scenes')).rows).toEqual([{ id: priorScene.id }]);
    expect(await readLedger()).toEqual(ledger);
  });
  it('rejects a changed whole document, changed whole ledger and an after-shaped page without intent', async () => {
    const plan = await prepareRejectedQuizRepair(quizInput, env), before = (await document())!;
    await store.saveDocument({ ...before, stage: { ...before.stage, name: 'Changed' } });
    await expect(runRejectedQuizRepair(plan, plan.sha256, env)).rejects.toThrow('STALE_BEFORE');
    await store.saveDocument(before);
    const { sha256: _seal, ...body } = ledger, changed = { ...body, operatorNote: 'changed' };
    await fs.writeFile(ledgerFile(), JSON.stringify({ ...changed, sha256: textbookDigest(changed) }));
    await expect(runRejectedQuizRepair(plan, plan.sha256, env)).rejects.toThrow('STALE_BEFORE');
    await fs.writeFile(ledgerFile(), JSON.stringify(ledger));
    await store.putScene(stageId, { ...quiz, content: { ...quiz.content, questions: [{ ...quiz.content.questions[0], optionVisuals: visuals }] } });
    await expect(runRejectedQuizRepair(plan, plan.sha256, env)).rejects.toThrow('PAGE_EXISTS');
  });
  it('recovers DB-before/ledger-after while retaining the real prior page', async () => {
    const plan = await prepareRejectedQuizRepair(quizInput, env), before = (await document())!;
    const query = pool.query; let failed = false;
    pool.query = async (text, args) => { if (text === 'COMMIT' && !failed) { failed = true; throw new Error('quiz commit interrupted'); } return query(text, args); };
    await expect(runRejectedQuizRepair(plan, plan.sha256, env)).rejects.toThrow('quiz commit interrupted');
    pool.query = query;
    expect(await document()).toEqual(before); expect((await readLedger()).sha256).toBe(plan.afterCandidateSha256);
    const receipt = await runRejectedQuizRepair(plan, plan.sha256, env);
    expect(receipt.documentSha256).toBe(plan.afterDocumentSha256); expect((await document())!.scenes[0]).toEqual(priorScene);
  });
  it('recovers DB-after/ledger-after and missing receipt without another scene insert', async () => {
    const plan = await prepareRejectedQuizRepair(quizInput, env), open = fs.open.bind(fs); let failed = false;
    vi.spyOn(fs, 'open').mockImplementation(async (...args: Parameters<typeof fs.open>) => {
      if (String(args[0]).endsWith('/receipt.json') && !failed) { failed = true; throw new Error('quiz receipt interrupted'); }
      return open(...args);
    });
    await expect(runRejectedQuizRepair(plan, plan.sha256, env)).rejects.toThrow('quiz receipt interrupted');
    expect(textbookDigest(await document())).toBe(plan.afterDocumentSha256);
    const queries: string[] = [], query = pool.query;
    pool.query = async (text, args) => { queries.push(text); return query(text, args); };
    const receipt = await runRejectedQuizRepair(plan, plan.sha256, env);
    expect(queries.some(q => q.includes('INSERT INTO document_scenes'))).toBe(false);
    expect(receipt.providerCalls).toBe(0); expect((await document())!.scenes).toHaveLength(2);
    expect(await fs.readFile(quizInput.archivePath)).toEqual(originalBytes);
  });
});


describe('saved slide spotlight-only repair', () => {
  let spotlightInput: SavedSlideSpotlightRepairInput, savedSlide: any, prior: any;
  const bindings = () => [{ speechId: 'slide-wipe', elementId: 'image-wipe' }, { speechId: 'slide-read', elementId: 'image-read' }];
  const repairDir = (plan: any) => path.join(root, 'textbook-saved-slide-spotlight-repairs', hash(sessionId), stageId, plan.sha256);
  const writeBindings = async (value: unknown) => { const bytes = JSON.stringify(value); await fs.writeFile(spotlightInput.spotlightBindingsPath, bytes); spotlightInput.spotlightBindingsSha256 = hash(bytes); };
  const writeOriginal = async (value: unknown) => { const bytes = JSON.stringify(value); await fs.writeFile(spotlightInput.originalScenePath, bytes); spotlightInput.originalSceneFileSha256 = hash(bytes); spotlightInput.originalSceneSha256 = textbookDigest(value); };
  beforeEach(async () => {
    frozen.contract.pagePlan.push({ page: 2, title: '看图听词', type: 'slide', move: '听词并观察对应图片' }); frozen.sha256 = textbookDigest(frozen.contract);
    await sql('UPDATE agent_sessions SET prompt=$1', [prompt()]); await fs.writeFile(path.join(input.jobDir, 'frozen.json'), JSON.stringify({ sceneContract: frozen })); await fs.rm(ledgerFile());
    const guard = createTextbookAuthoringGuard(frozen, sessionId, { classroomsDir: path.join(root, 'classrooms') }), src = '/api/classroom-media/' + stageId + '/media/picture.png';
    const guarded = guard.wrapStore(store as unknown as CourseStore);
    await guard.context({ stageId, order: 1, type: 'interactive', title: '观察', widgetType: 'simulation', media: [{ src, assetKey: 'picture' }] });
    prior = { ...scene, content: { ...scene.content, html: await fs.readFile(input.revisedHtmlPath, 'utf8') } }; await guarded.putScene(stageId, prior);
    await guard.context({ stageId, order: 2, type: 'slide', title: '看图听词', media: [{ src, assetKey: 'picture' }] });
    savedSlide = { id: 'scene-p2', stageId, order: 2, title: '看图听词', type: 'slide', createdAt: 12, updatedAt: 19,
      content: { type: 'slide', canvas: { id: 'canvas-two', viewportSize: 1000, viewportRatio: 0.5625,
        theme: { backgroundColor: '#ffffff', themeColors: ['#153f50'], fontColor: '#153f50', fontName: 'sans-serif' },
        elements: ['wipe', 'read'].map((name, i) => ({ id: 'image-' + name, type: 'image', left: 100 + i * 400, top: 180, width: 200, height: 200, rotate: 0, fixedRatio: true, src })) } },
      actions: [{ id: 'slide-start', type: 'speech', text: '先观察两幅图。' }, { id: 'slide-wipe', type: 'speech', text: '这个小朋友在擦桌子。' }, { id: 'slide-read', type: 'speech', text: '这个小朋友在读书。' }] };
    await guarded.putScene(stageId, savedSlide); await fs.rm(path.join(root, 'textbook-rejected-scenes'), { recursive: true });
    spotlightInput = { jobDir: input.jobDir, stageId, sceneId: savedSlide.id, originalScenePath: path.join(root, 'saved-slide.json'), originalSceneFileSha256: '', originalSceneSha256: '', spotlightBindingsPath: path.join(root, 'spotlight-bindings.json'), spotlightBindingsSha256: '' };
    await writeOriginal(savedSlide); await writeBindings(bindings()); ledger = await readLedger();
  });
  it('prepares read-only and inserts only stable spotlights immediately before the named original speech', async () => {
    const before = (await document())!, ledgerBytes = await fs.readFile(ledgerFile()), original = await fs.readFile(spotlightInput.originalScenePath);
    const plan = await prepareSavedSlideSpotlightRepair(spotlightInput, env);
    expect(plan.schemaVersion).toBe('mira.textbook.saved-slide-spotlight-repair-plan.v1'); expect(await document()).toEqual(before); expect(await fs.readFile(ledgerFile())).toEqual(ledgerBytes);
    await expect(fs.stat(repairDir(plan))).rejects.toMatchObject({ code: 'ENOENT' });
    const receipt = await runSavedSlideSpotlightRepair(plan, plan.sha256, env), after = (await document())!, revised = after.scenes[1] as any;
    expect(receipt.schemaVersion).toBe('mira.textbook.saved-slide-spotlight-repair-receipt.v1'); expect(receipt.providerCalls).toBe(0); expect(receipt.verification).toBe('static_only_not_play_audio_or_publication');
    expect(revised.actions).toHaveLength(5); expect(revised.actions[0]).toEqual(savedSlide.actions[0]);
    for (const [i, b] of bindings().entries()) {
      const id = 'saved-slide-spotlight-' + textbookDigest({ sceneId: savedSlide.id, ...b }).slice(0, 32);
      expect(revised.actions[i * 2 + 1]).toEqual({ id, type: 'spotlight', elementId: b.elementId }); expect(revised.actions[i * 2 + 2]).toEqual(savedSlide.actions[i + 1]);
    }
    expect({ ...revised, actions: revised.actions.filter((a: any) => a.type !== 'spotlight') }).toEqual(savedSlide);
    expect(after.scenes[0]).toEqual(prior); expect(after.stage).toEqual(before.stage); expect(after.outline).toEqual(before.outline);
    expect(await fs.readFile(spotlightInput.originalScenePath)).toEqual(original); expect((await readLedger()).assetBindings).toEqual(ledger.assetBindings);
    expect(await runSavedSlideSpotlightRepair(plan, plan.sha256, env)).toEqual(receipt);
    await expect(fs.stat(path.join(root, 'textbook-rejected-scenes'))).rejects.toMatchObject({ code: 'ENOENT' });
  });
  it.each(['empty', 'object', 'unknown-key', 'unknown-speech', 'non-speech', 'duplicate-speech', 'duplicate-target', 'missing-image'])('rejects bindings without a unique existing speech/image relation: %s', async kind => {
    const value: any = bindings();
    if (kind === 'unknown-key') value[0].type = 'script';
    if (kind === 'unknown-speech') value[0].speechId = 'missing';
    if (kind === 'non-speech') value[0].speechId = 'image-wipe';
    if (kind === 'duplicate-speech') value[1].speechId = value[0].speechId;
    if (kind === 'duplicate-target') value[1].elementId = value[0].elementId;
    if (kind === 'missing-image') value[0].elementId = 'missing';
    await writeBindings(kind === 'empty' ? [] : kind === 'object' ? { bindings: value } : value);
    await expect(prepareSavedSlideSpotlightRepair(spotlightInput, env)).rejects.toThrow('TEXTBOOK_REPAIR_SAVED_SPOTLIGHT_'); expect((await document())!.scenes).toEqual([prior, savedSlide]);
  });
  it.each(['shape', 'tiny', 'outside', 'rotated', 'filters', 'clip', 'flip', 'mask', 'animated', 'overlay', 'foreign', 'remote', 'duplicate-existing-spotlight'])('refuses non-plain or obscured target: %s', async kind => {
    const changed = structuredClone(savedSlide), target = changed.content.canvas.elements[0];
    if (kind === 'shape') target.type = 'shape';
    if (kind === 'tiny') target.width = 47;
    if (kind === 'outside') target.left = 990;
    if (kind === 'rotated') target.rotate = 90;
    if (kind === 'filters') target.filters = { opacity: '0%' };
    if (kind === 'clip') target.clip = { range: [[0, 0], [1, 1]], shape: 'rect' };
    if (kind === 'flip') target.flipH = true;
    if (kind === 'mask') target.colorMask = '#ffffff';
    if (kind === 'animated') changed.content.canvas.animations = [{}];
    if (kind === 'overlay') changed.content.canvas.elements.push({ ...target, id: 'overlay' });
    if (kind === 'foreign') target.src = '/api/classroom-media/foreign/media/picture.png';
    if (kind === 'remote') target.src = 'https://example.com/picture.png';
    if (kind === 'duplicate-existing-spotlight') changed.actions.unshift({ id: 'existing-highlight', type: 'spotlight', elementId: target.id });
    await writeOriginal(changed); await expect(prepareSavedSlideSpotlightRepair(spotlightInput, env)).rejects.toThrow('TEXTBOOK_REPAIR_SAVED_'); expect((await document())!.scenes).toEqual([prior, savedSlide]);
  });
  it('keeps old modes and new mode mutually exclusive, and rejects caller action or canvas overrides', async () => {
    const plan = await prepareSavedSlideSpotlightRepair(spotlightInput, env);
    await expect(runSavedSceneRepair(plan, plan.sha256, env)).rejects.toThrow('PLAN_APPROVAL_SHA'); await expect(runRejectedSlideRepair(plan, plan.sha256, env)).rejects.toThrow('PLAN_APPROVAL_SHA');
    await expect(prepareSavedSceneRepair(spotlightInput as unknown as SavedSceneRepairInput, env)).rejects.toThrow('SAVED_INPUT_SHAPE');
    await expect(prepareSavedSlideSpotlightRepair({ ...spotlightInput, actions: [] } as SavedSlideSpotlightRepairInput, env)).rejects.toThrow('SAVED_INPUT_SHAPE');
    const htmlInput = { ...spotlightInput, revisedHtmlPath: input.revisedHtmlPath, revisedHtmlSha256: input.revisedHtmlSha256 } as any; delete htmlInput.spotlightBindingsPath; delete htmlInput.spotlightBindingsSha256;
    await expect(prepareSavedSceneRepair(htmlInput, env)).rejects.toThrow('HTML_ONLY');
    await writeOriginal(prior); spotlightInput.sceneId = prior.id; await expect(prepareSavedSlideSpotlightRepair(spotlightInput, env)).rejects.toThrow('SAVED_SLIDE_ONLY');
  });
  it.each(['owner', 'session-owner', 'running', 'queued', 'lease', 'frozen', 'document', 'ledger'])('retains the complete saved-mode fence after prepare: %s', async kind => {
    const plan = await prepareSavedSlideSpotlightRepair(spotlightInput, env), before = (await document())!;
    if (kind === 'owner') await sql("UPDATE stage_meta SET owner_id='foreign'");
    if (kind === 'session-owner') await sql("UPDATE agent_sessions SET owner_id='foreign'");
    if (kind === 'running' || kind === 'queued') await sql('UPDATE agent_sessions SET status=$1', [kind]);
    if (kind === 'lease') await sql("UPDATE agent_sessions SET lease_worker_id='worker'");
    if (kind === 'frozen') await sql("UPDATE agent_sessions SET prompt='changed'");
    if (kind === 'document') await store.saveDocument({ ...before, stage: { ...before.stage, name: 'changed' } });
    if (kind === 'ledger') { const { sha256: _, ...body } = await readLedger(); body.operatorNote = 'drift'; await fs.writeFile(ledgerFile(), JSON.stringify({ ...body, sha256: textbookDigest(body) })); }
    await expect(runSavedSlideSpotlightRepair(plan, plan.sha256, env)).rejects.toThrow();
    expect((await sql('SELECT data FROM document_scenes WHERE id=$1', [savedSlide.id])).rows[0]).toEqual({ data: savedSlide }); await expect(fs.stat(repairDir(plan))).rejects.toMatchObject({ code: 'ENOENT' });
  });
  it('checks the exact original/bindings bytes and current bound image bytes at run', async () => {
    const plan = await prepareSavedSlideSpotlightRepair(spotlightInput, env);
    await fs.appendFile(spotlightInput.spotlightBindingsPath, ' '); await expect(runSavedSlideSpotlightRepair(plan, plan.sha256, env)).rejects.toThrow('SAVED_SPOTLIGHT_BINDINGS_SHA'); await writeBindings(bindings());
    await fs.appendFile(spotlightInput.originalScenePath, ' '); await expect(runSavedSlideSpotlightRepair(plan, plan.sha256, env)).rejects.toThrow('SAVED_SOURCE_FILE_SHA'); await writeOriginal(savedSlide);
    await sharp({ create: { width: 64, height: 64, channels: 3, background: '#00ff00' } }).png().toFile(path.join(root, 'classrooms', stageId, 'media', 'picture.png'));
    await expect(runSavedSlideSpotlightRepair(plan, plan.sha256, env)).rejects.toThrow('IMAGE_BYTES_CHANGED'); expect((await document())!.scenes).toEqual([prior, savedSlide]);
  });
  it('restores the saved original entry after DB-before/ledger-after without deleting any scene', async () => {
    const plan = await prepareSavedSlideSpotlightRepair(spotlightInput, env), before = await document(), query = pool.query; let failed = false;
    pool.query = async (text, args) => { if (text === 'COMMIT' && !failed) { failed = true; throw new Error('spotlight commit interrupted'); } return query(text, args); };
    await expect(runSavedSlideSpotlightRepair(plan, plan.sha256, env)).rejects.toThrow('spotlight commit interrupted'); pool.query = query;
    expect(await document()).toEqual(before); expect((await readLedger()).sha256).toBe(plan.afterCandidateSha256);
    expect((await runSavedSlideSpotlightRepair(plan, plan.sha256, env)).documentSha256).toBe(plan.afterDocumentSha256); expect((await document())!.scenes).toHaveLength(2);
  });
  it('recovers DB-after/missing-receipt without another write and requires exact intent plus original snapshot', async () => {
    const plan = await prepareSavedSlideSpotlightRepair(spotlightInput, env), open = fs.open.bind(fs); let failed = false;
    vi.spyOn(fs, 'open').mockImplementation(async (...args: Parameters<typeof fs.open>) => { if (String(args[0]).endsWith('/receipt.json') && !failed) { failed = true; throw new Error('spotlight receipt interrupted'); } return open(...args); });
    await expect(runSavedSlideSpotlightRepair(plan, plan.sha256, env)).rejects.toThrow('spotlight receipt interrupted');
    expect(textbookDigest(await document())).toBe(plan.afterDocumentSha256);
    const queries: string[] = [], query = pool.query; pool.query = async (text, args) => { queries.push(text); return query(text, args); };
    await runSavedSlideSpotlightRepair(plan, plan.sha256, env); expect(queries.some(q => q.includes('INSERT INTO document_scenes'))).toBe(false);
    expect(await fs.readFile(path.join(repairDir(plan), 'original-scene.json'), 'utf8')).toBe(textbookCanonical(savedSlide) + '\n');
    await fs.writeFile(path.join(repairDir(plan), 'intent.json'), JSON.stringify({ ...plan, unrelated: true })); await expect(runSavedSlideSpotlightRepair(plan, plan.sha256, env)).rejects.toThrow('INTENT_COLLISION');
  });
});


describe('saved slide static text/geometry/source repair', () => {
  let staticInput: SavedSlideStaticRepairInput, savedSlide: any, prior: any;
  const repairDir = (plan: any) => path.join(root, 'textbook-saved-slide-static-repairs', hash(sessionId), stageId, plan.sha256);
  const writeEdits = async (value: unknown) => { const bytes = JSON.stringify(value); await fs.writeFile(staticInput.staticEditsPath, bytes); staticInput.staticEditsSha256 = hash(bytes); };
  const writeOriginal = async (value: unknown) => { const bytes = JSON.stringify(value); await fs.writeFile(staticInput.originalScenePath, bytes); staticInput.originalSceneFileSha256 = hash(bytes); staticInput.originalSceneSha256 = textbookDigest(value); };
  const target = (id: string) => savedSlide.content.canvas.elements.find((e: any) => e.id === id);
  const note = () => ({ elementId: 'source', beforeElementSha256: textbookDigest(target('source')), left: 50, top: 400, width: 900, height: 162.5, summary: '来源与使用范围', paragraphs: ['使用自己的课本，不记录朗读完成。'], sources: [{ url: 'https://example.com/textbook?a=1&b=2', readAt: '2026-10-20T00:00:00Z' }] });
  const edits = () => ({ sourceNotes: [note()], geometryEdits: [{ elementId: 'picture', beforeElementSha256: textbookDigest(target('picture')), left: 60, top: 170, width: 200, height: 200 }], plainTextReplacements: [{ elementId: 'subtitle', beforeElementSha256: textbookDigest(target('subtitle')), text: '先慢慢听，不比速度' }], appendPlainTexts: ['四','十','十四','四十'].map((text, i) => ({ id: 'word-' + i, left: 300 + i * 170, top: 220, width: 160, height: 120, text, fontSize: 64 })), spotlightBindings: ['four','ten','fourteen','forty'].map((name, i) => ({ speechId: 'speech-' + name, elementId: 'word-' + i })) });
  beforeEach(async () => {
    frozen.contract.pagePlan.push({ page: 2, title: '慢慢听', type: 'slide', move: '听词并比较顺序' }); frozen.sha256 = textbookDigest(frozen.contract);
    await sql('UPDATE agent_sessions SET prompt=$1', [prompt()]); await fs.writeFile(path.join(input.jobDir, 'frozen.json'), JSON.stringify({ sceneContract: frozen })); await fs.rm(ledgerFile());
    const guard = createTextbookAuthoringGuard(frozen, sessionId, { classroomsDir: path.join(root, 'classrooms') }), src = '/api/classroom-media/' + stageId + '/media/picture.png', guarded = guard.wrapStore(store as unknown as CourseStore);
    await guard.context({ stageId, order: 1, type: 'interactive', title: '观察', widgetType: 'simulation', media: [{ src, assetKey: 'picture' }] });
    prior = { ...scene, content: { ...scene.content, html: await fs.readFile(input.revisedHtmlPath, 'utf8') } }; await guarded.putScene(stageId, prior);
    await guard.context({ stageId, order: 2, type: 'slide', title: '慢慢听', media: [{ src, assetKey: 'picture' }] });
    const text = (id: string, top: number, content: string) => ({ id, type: 'text', left: 60, top, width: 880, height: 49, rotate: 0, content, defaultColor: '#333333', defaultFontName: 'Microsoft YaHei' });
    savedSlide = { id: 'scene-static', stageId, order: 2, title: '慢慢听', type: 'slide', createdAt: 12, updatedAt: 19, content: { type: 'slide', canvas: { id: 'canvas-static', viewportSize: 1000, viewportRatio: 0.5625, theme: { backgroundColor: '#ffffff', themeColors: ['#153f50'], fontColor: '#153f50', fontName: 'sans-serif' }, elements: [text('subtitle', 50, '<p style="font-size:18px;text-align:center">实现说明</p>'), { id: 'picture', type: 'image', left: 60, top: 170, width: 300, height: 300, rotate: 0, fixedRatio: true, src }, text('source', 510, '<details style="pointer-events:auto"><summary>来源</summary>原教材</details>')] } }, actions: [{ id: 'speech-start', type: 'speech', text: '我们先慢慢听，不比速度。' }, ...['四','十','十四','四十'].map((text, i) => ({ id: 'speech-' + ['four','ten','fourteen','forty'][i], type: 'speech', text: '先听这个词，老师读' + text + '。' }))] };
    await guarded.putScene(stageId, savedSlide); await fs.rm(path.join(root, 'textbook-rejected-scenes'), { recursive: true });
    staticInput = { jobDir: input.jobDir, stageId, sceneId: savedSlide.id, originalScenePath: path.join(root, 'saved-static.json'), originalSceneFileSha256: '', originalSceneSha256: '', staticEditsPath: path.join(root, 'static-edits.json'), staticEditsSha256: '' };
    await writeOriginal(savedSlide); await writeEdits(edits()); ledger = await readLedger();
  });
  it('prepares read-only; edits only declared leaves, inserts stable focus, preserves original speech and all other scenes', async () => {
    const before = (await document())!, bytes = await fs.readFile(ledgerFile()), original = await fs.readFile(staticInput.originalScenePath);
    const plan = await prepareSavedSlideStaticRepair(staticInput, env);
    expect(plan.schemaVersion).toBe('mira.textbook.saved-slide-static-repair-plan.v1'); expect(await document()).toEqual(before); expect(await fs.readFile(ledgerFile())).toEqual(bytes); await expect(fs.stat(repairDir(plan))).rejects.toMatchObject({ code: 'ENOENT' });
    const receipt = await runSavedSlideStaticRepair(plan, plan.sha256, env), after = (await document())!, revised: any = after.scenes[1], elements = revised.content.canvas.elements;
    expect(receipt.schemaVersion).toBe('mira.textbook.saved-slide-static-repair-receipt.v1'); expect(receipt.providerCalls).toBe(0);
    expect(after.scenes[0]).toEqual(prior); expect({ ...revised, actions: savedSlide.actions, content: savedSlide.content }).toEqual(savedSlide);
    expect(revised.actions.filter((a: any) => a.type !== 'spotlight')).toEqual(savedSlide.actions); expect(revised.actions).toHaveLength(9);
    for (const b of edits().spotlightBindings) { const index = revised.actions.findIndex((a: any) => a.id === b.speechId); expect(revised.actions[index - 1]).toEqual({ id: 'saved-slide-static-spotlight-' + textbookDigest({ sceneId: savedSlide.id, ...b }).slice(0,32), type: 'spotlight', elementId: b.elementId }); }
    const source = elements.find((e: any) => e.id === 'source'); expect(source.content).toContain('<details '); expect(source.content).not.toContain(' open'); expect(source.content).toContain('height:140px'); expect(source.content).toContain('bottom:140px'); expect(source.content).toContain('height:360px'); expect(source.content).toContain('https://example.com/textbook?a=1&amp;b=2'); expect(source.content).not.toMatch(/<a[ >]|href=|onclick=|<script/);
    expect(elements[0]).toEqual({ ...target('subtitle'), content: '<p style="font-size:18px;text-align:center">先慢慢听，不比速度</p>' }); expect(elements[1]).toEqual({ ...target('picture'), width: 200, height: 200 });
    expect(await fs.readFile(staticInput.originalScenePath)).toEqual(original); expect((await readLedger()).assetBindings).toEqual(ledger.assetBindings); expect(await runSavedSlideStaticRepair(plan, plan.sha256, env)).toEqual(receipt);
  });
  it('accepts focus on existing safe text without changing its content or any canvas field', async () => {
    await writeEdits({ spotlightBindings: [{ speechId: 'speech-start', elementId: 'subtitle' }] }); const plan = await prepareSavedSlideStaticRepair(staticInput, env); await runSavedSlideStaticRepair(plan, plan.sha256, env);
    expect(((await document())!.scenes[1] as any).content).toEqual(savedSlide.content);
  });
  it.each(['unknown', 'html', 'url', 'time', 'too-high', 'too-small', 'duplicate', 'hash', 'script', 'control'])('rejects unsafe or unbound source-note edit: %s', async kind => {
    const value: any = { sourceNotes: [note()] }, n = value.sourceNotes[0];
    if (kind === 'unknown') n.onclick = 'evil()'; if (kind === 'html') n.paragraphs = ['<img src=x onerror=evil()>']; if (kind === 'url') n.sources[0].url = 'javascript:evil()'; if (kind === 'time') n.sources[0].readAt = 'not-observed'; if (kind === 'too-high') n.top = 359; if (kind === 'too-small') n.height = 159; if (kind === 'duplicate') value.sourceNotes.push(n); if (kind === 'hash') n.beforeElementSha256 = '0'.repeat(64); if (kind === 'script') n.summary = '<script>x</script>'; if (kind === 'control') n.summary = 'source\u202e';
    await writeEdits(value); await expect(prepareSavedSlideStaticRepair(staticInput, env)).rejects.toThrow('TEXTBOOK_REPAIR_STATIC_'); expect((await document())!.scenes).toEqual([prior, savedSlide]);
  });
  it.each(['ratio', 'outside', 'attributes', 'unknown', 'duplicate'])('refuses image geometry changes beyond four bounded aspect-correct numbers: %s', async kind => {
    const value: any = { geometryEdits: edits().geometryEdits };
    if (kind === 'ratio') value.geometryEdits[0].height = 100; if (kind === 'outside') value.geometryEdits[0].left = 999; if (kind === 'attributes') value.geometryEdits[0].src = 'https://example.com/image.png'; if (kind === 'unknown') value.geometryEdits[0].elementId = 'no-image'; if (kind === 'duplicate') value.geometryEdits.push(value.geometryEdits[0]);
    await writeEdits(value); await expect(prepareSavedSlideStaticRepair(staticInput, env)).rejects.toThrow('TEXTBOOK_REPAIR_STATIC_');
  });
  it.each(['caller-html', 'unknown-text', 'not-in-speech', 'font', 'small', 'duplicate-id', 'unbound', 'wrong-speech', 'action-override'])('refuses unrestricted new or replacement text: %s', async kind => {
    const value: any = edits();
    if (kind === 'caller-html') value.plainTextReplacements[0].text = '<b>四</b>'; if (kind === 'unknown-text') value.plainTextReplacements[0].content = '<p>四</p>'; if (kind === 'not-in-speech') value.plainTextReplacements[0].text = '新知识'; if (kind === 'font') value.appendPlainTexts[0].fontSize = 999; if (kind === 'small') value.appendPlainTexts[0].height = 48; if (kind === 'duplicate-id') value.appendPlainTexts[0].id = 'subtitle'; if (kind === 'unbound') value.spotlightBindings = []; if (kind === 'wrong-speech') value.spotlightBindings[0].speechId = 'speech-ten'; if (kind === 'action-override') value.spotlightBindings[0].type = 'script';
    await writeEdits(value); await expect(prepareSavedSlideStaticRepair(staticInput, env)).rejects.toThrow('TEXTBOOK_REPAIR_STATIC_');
  });
  it.each(['script', 'iframe', 'href', 'onload', 'hide', 'opacity', 'transform', 'url-style', 'foreign-svg', 'clip', 'rotation', 'covered'])('rejects unsafe or obscured existing text targets: %s', async kind => {
    const changed = structuredClone(savedSlide), t = changed.content.canvas.elements[0];
    if (kind === 'script') t.content = '<script>evil()</script>'; if (kind === 'iframe') t.content = '<iframe src="https://example.com"></iframe>'; if (kind === 'href') t.content = '<a href="https://example.com">四</a>'; if (kind === 'onload') t.content = '<p onload="evil()">四</p>'; if (kind === 'hide') t.content = '<p style="display:none">四</p>'; if (kind === 'opacity') t.content = '<p style="opacity:0">四</p>'; if (kind === 'transform') t.content = '<p style="transform:scale(0)">四</p>'; if (kind === 'url-style') t.content = '<p style="background:url(https://example.com)">四</p>'; if (kind === 'foreign-svg') t.content = '<svg><text>四</text></svg>'; if (kind === 'clip') t.clip = {}; if (kind === 'rotation') t.rotate = 90; if (kind === 'covered') changed.content.canvas.elements.push({ ...t, id: 'cover' });
    await writeOriginal(changed); await writeEdits({ spotlightBindings: [{ speechId: 'speech-start', elementId: 'subtitle' }] }); await expect(prepareSavedSlideStaticRepair(staticInput, env)).rejects.toThrow('TEXTBOOK_REPAIR_STATIC_');
  });
  it('rejects already-focused targets and modes cannot consume each other plans or input shapes', async () => {
    const plan = await prepareSavedSlideStaticRepair(staticInput, env); await expect(runSavedSlideSpotlightRepair(plan, plan.sha256, env)).rejects.toThrow('PLAN_APPROVAL_SHA'); await expect(runSavedSceneRepair(plan, plan.sha256, env)).rejects.toThrow('PLAN_APPROVAL_SHA'); await expect(runRejectedSlideRepair(plan, plan.sha256, env)).rejects.toThrow('PLAN_APPROVAL_SHA'); await expect(prepareSavedSlideSpotlightRepair(staticInput as any, env)).rejects.toThrow('SAVED_INPUT_SHAPE');
    const changed = structuredClone(savedSlide); changed.actions.unshift({ id: 'old-focus', type: 'spotlight', elementId: 'subtitle' }); await writeOriginal(changed); await writeEdits({ spotlightBindings: [{ speechId: 'speech-start', elementId: 'subtitle' }] }); await expect(prepareSavedSlideStaticRepair(staticInput, env)).rejects.toThrow('STATIC_SPOTLIGHT_ALREADY_PRESENT');
  });
  it.each(['stage-owner','owner','running','queued','lease','frozen','document','ledger'])('retains saved authority/full-document/full-ledger fences: %s', async kind => {
    const plan = await prepareSavedSlideStaticRepair(staticInput, env), before = (await document())!;
    if (kind === 'stage-owner') await sql("UPDATE stage_meta SET owner_id='foreign'"); if (kind === 'owner') await sql("UPDATE agent_sessions SET owner_id='foreign'"); if (kind === 'running' || kind === 'queued') await sql('UPDATE agent_sessions SET status=$1',[kind]); if (kind === 'lease') await sql("UPDATE agent_sessions SET lease_worker_id='worker'"); if (kind === 'frozen') await sql("UPDATE agent_sessions SET prompt='changed'"); if (kind === 'document') await store.saveDocument({ ...before, stage: { ...before.stage, name: 'changed' } }); if (kind === 'ledger') { const { sha256: _, ...body } = await readLedger(); body.extra = 'changed'; await fs.writeFile(ledgerFile(), JSON.stringify({ ...body, sha256: textbookDigest(body) })); }
    await expect(runSavedSlideStaticRepair(plan, plan.sha256, env)).rejects.toThrow(); expect((await sql('SELECT data FROM document_scenes WHERE id=$1',[savedSlide.id])).rows[0]).toEqual({ data: savedSlide }); await expect(fs.stat(repairDir(plan))).rejects.toMatchObject({ code: 'ENOENT' });
  });
  it('rechecks exact input/original bytes and current bound PNG bytes at run', async () => {
    const plan = await prepareSavedSlideStaticRepair(staticInput, env); await fs.appendFile(staticInput.staticEditsPath, ' '); await expect(runSavedSlideStaticRepair(plan, plan.sha256, env)).rejects.toThrow('STATIC_EDITS_SHA'); await writeEdits(edits()); await fs.appendFile(staticInput.originalScenePath,' '); await expect(runSavedSlideStaticRepair(plan, plan.sha256, env)).rejects.toThrow('SAVED_SOURCE_FILE_SHA'); await writeOriginal(savedSlide);
    await sharp({ create: { width: 64,height:64,channels:3,background:'#00ff00' } }).png().toFile(path.join(root,'classrooms',stageId,'media','picture.png')); await expect(runSavedSlideStaticRepair(plan, plan.sha256, env)).rejects.toThrow('IMAGE_BYTES_CHANGED');
  });
  it('recovers DB-before/ledger-after by restoring the original saved scene, not deletion', async () => {
    const plan = await prepareSavedSlideStaticRepair(staticInput, env), before = await document(), query = pool.query; let failed = false;
    pool.query = async (text,args) => { if(text === 'COMMIT' && !failed) { failed = true; throw new Error('static commit interrupted'); } return query(text,args); };
    await expect(runSavedSlideStaticRepair(plan,plan.sha256,env)).rejects.toThrow('static commit interrupted'); pool.query = query; expect(await document()).toEqual(before); expect((await readLedger()).sha256).toBe(plan.afterCandidateSha256); await runSavedSlideStaticRepair(plan,plan.sha256,env); expect((await document())!.scenes).toHaveLength(2);
  });
  it('recovers DB-after/missing-receipt with exact intent and no repeated store write', async () => {
    const plan = await prepareSavedSlideStaticRepair(staticInput, env), open = fs.open.bind(fs); let failed = false;
    vi.spyOn(fs,'open').mockImplementation(async (...args:Parameters<typeof fs.open>) => { if(String(args[0]).endsWith('/receipt.json') && !failed) { failed=true; throw new Error('static receipt interrupted'); } return open(...args); });
    await expect(runSavedSlideStaticRepair(plan,plan.sha256,env)).rejects.toThrow('static receipt interrupted'); expect(textbookDigest(await document())).toBe(plan.afterDocumentSha256);
    const queries:string[] = [],query=pool.query; pool.query=async(text,args)=>{queries.push(text);return query(text,args);}; await runSavedSlideStaticRepair(plan,plan.sha256,env); expect(queries.some(q=>q.includes('INSERT INTO document_scenes'))).toBe(false);
    await fs.writeFile(path.join(repairDir(plan),'original-scene.json'),'{}'); await expect(runSavedSlideStaticRepair(plan,plan.sha256,env)).rejects.toThrow('SAVED_SNAPSHOT_COLLISION');
  });
});



describe('separate rejected quiz frozen target and option pictures repair', () => {
  let quizInput: QuizPicturesRepairInput, quiz: any, priorScene: any, visuals: any, pictures: any;
  const repairDir = (plan: any) => path.join(root, 'textbook-rejected-quiz-pictures-repairs', hash(sessionId), stageId, plan.sha256);
  const replacePictures = async (value: unknown) => {
    const bytes = Buffer.from(JSON.stringify(value));
    await fs.writeFile(quizInput.picturesPath, bytes); quizInput.picturesSha256 = hash(bytes);
  };
  const buildFixture = async (withTarget = true) => {
    const current = (await document())!;
    await store.saveDocument({ ...current, scenes: [] });
    frozen.contract.pagePlan = frozen.contract.pagePlan.filter(p => p.page === 1);
    frozen.contract.pagePlan.push({ page: 2, title: '找整卡', type: 'quiz', move: '听音选图', questionIds: ['q-one'], narrationGuidance: ['听完再选一张图。'] });
    frozen.contract.lockedAssessments = [{ id: 'q-one', page: 2, type: 'single', question: '听老师读声母：sh。请找出对应的整张卡。', choices: [
      { label: '第一张图', value: 'A', asset: 'glyph-ch' }, { label: '第二张图', value: 'B', asset: 'glyph-sh' }, { label: '第三张图', value: 'C', asset: 'glyph-zh' },
    ], answer: 'B', points: 10, analysis: '对应整卡是sh。', ...(withTarget ? { visualAsset: 'picture' } : {}) }];
    frozen.sha256 = textbookDigest(frozen.contract);
    await sql('UPDATE agent_sessions SET prompt=$1', [prompt()]);
    await fs.writeFile(path.join(input.jobDir, 'frozen.json'), JSON.stringify({ sceneContract: frozen }));
    await fs.rm(ledgerFile());
    const guard = createTextbookAuthoringGuard(frozen, sessionId, { classroomsDir: path.join(root, 'classrooms'), rejectedScenesDir: path.join(root, 'textbook-rejected-scenes'), ownsStage: async () => true });
    const guarded = guard.wrapStore(store as unknown as CourseStore);
    await guard.context({ stageId, order: 1, type: 'interactive', title: '观察', widgetType: 'simulation', media: [{ src: `/api/classroom-media/${stageId}/media/picture.png`, assetKey: 'picture' }] });
    priorScene = { ...scene, content: { ...scene.content, html: await fs.readFile(input.revisedHtmlPath, 'utf8') } };
    await guarded.putScene(stageId, priorScene);
    const media = [];
    visuals = {};
    for (const [i, key] of ['glyph-ch', 'glyph-sh', 'glyph-zh'].entries()) {
      const file = `${key}.png`, src = `/api/classroom-media/${stageId}/media/${file}`;
      await sharp({ create: { width: 64, height: 64, channels: 3, background: ['#ff0000', '#00ff00', '#0000ff'][i] } }).png().toFile(path.join(root, 'classrooms', stageId, 'media', file));
      media.push({ src, assetKey: key });
      visuals[['A', 'B', 'C'][i]] = { kind: 'image', src, alt: ['第一张图', '第二张图', '第三张图'][i] };
    }
    await guard.context({ stageId, order: 2, type: 'quiz', title: '找整卡', media });
    quiz = { id: 'scene-p2', stageId, order: 2, title: '找整卡', type: 'quiz', createdAt: 12, updatedAt: 19,
      content: { type: 'quiz', questions: [{ id: 'q-one', type: 'single', question: frozen.contract.lockedAssessments[0].question, options: [{ label: '第一张图', value: 'A' }, { label: '第二张图', value: 'B' }, { label: '第三张图', value: 'C' }], optionVisuals: {}, answer: ['B'], analysis: '对应整卡是sh。', points: 10, hasAnswer: true }] },
      actions: [{ id: 'speech-guide', type: 'speech', text: '听完再选一张图。' }, { id: 'speech-question', type: 'speech', text: frozen.contract.lockedAssessments[0].question }] };
    let rejection: any;
    try { await guarded.putScene(stageId, quiz); } catch (error: any) { rejection = error.rejection; }
    expect(rejection?.status).toBe('rejected');
    const mapPath = path.join(root, 'pictures.json');
    pictures = { visual: { kind: 'image', src: `/api/classroom-media/${stageId}/media/picture.png`, alt: '待辨认的目标图' }, optionVisuals: visuals };
    const bytes = JSON.stringify(pictures, null, 2) + '\n'; await fs.writeFile(mapPath, bytes);
    quizInput = { jobDir: input.jobDir, archivePath: path.join(root, 'textbook-rejected-scenes', rejection.archiveId), archiveSha256: rejection.archiveSha256, questionId: 'q-one', picturesPath: mapPath, picturesSha256: hash(bytes) };
    originalBytes = await fs.readFile(quizInput.archivePath); ledger = await readLedger();
  };
  beforeEach(async () => { await buildFixture(); });

  it('prepares read-only and restores only two frozen picture fields; retains the prior page and immutable evidence', async () => {
    const before = (await document())!, ledgerBytes = await fs.readFile(ledgerFile());
    const plan = await prepareRejectedQuizPicturesRepair(quizInput, env);
    expect(plan.schemaVersion).toBe('mira.textbook.rejected-quiz-pictures-repair-plan.v1');
    expect(plan.input).toEqual(quizInput);
    expect(await document()).toEqual(before); expect(await fs.readFile(ledgerFile())).toEqual(ledgerBytes);
    await expect(fs.stat(repairDir(plan))).rejects.toMatchObject({ code: 'ENOENT' });
    const receipt = await runRejectedQuizPicturesRepair(plan, plan.sha256, env);
    const after = (await document())!, added = after.scenes.find(s => s.id === quiz.id) as any;
    expect(after.scenes).toHaveLength(2); expect(after.scenes[0]).toEqual(priorScene);
    expect(added.content.questions[0].visual).toEqual(pictures.visual);
    expect(added.content.questions[0].optionVisuals).toEqual(visuals);
    const restored = structuredClone(added); delete restored.content.questions[0].visual; restored.content.questions[0].optionVisuals = {};
    expect(restored).toEqual(quiz); expect(after.stage).toEqual(before.stage); expect(after.outline).toEqual(before.outline);
    expect(receipt.schemaVersion).toBe('mira.textbook.rejected-quiz-pictures-repair-receipt.v1');
    expect(receipt.providerCalls).toBe(0); expect(receipt.verification).toBe('static_only_not_play_audio_or_publication');
    expect(JSON.parse(await fs.readFile(path.join(repairDir(plan), 'intent.json'), 'utf8'))).toEqual(plan);
    expect(JSON.parse(await fs.readFile(path.join(repairDir(plan), 'receipt.json'), 'utf8'))).toEqual(receipt);
    expect(await runRejectedQuizPicturesRepair(plan, plan.sha256, env)).toEqual(receipt);
    expect(await fs.readFile(quizInput.archivePath)).toEqual(originalBytes);
    expect((await readLedger()).scenes.map((s: any) => s.sha256)).toEqual(after.scenes.map(s => textbookDigest(s)));
  });
  it('requires an actual frozen target visual rather than the general DSL optional image allowance', async () => {
    await buildFixture(false);
    await expect(prepareRejectedQuizPicturesRepair(quizInput, env)).rejects.toThrow('QUIZ_PICTURES_FROZEN_TARGET');
    expect((await document())!.scenes).toEqual([priorScene]); expect(await readLedger()).toEqual(ledger);
  });
  it('does not accept unknown questions, non-quiz archives or caller-supplied extra fields', async () => {
    await expect(prepareRejectedQuizPicturesRepair({ ...quizInput, questionId: 'unknown' }, env)).rejects.toThrow('QUIZ_PICTURES_QUESTION');
    await expect(prepareRejectedQuizPicturesRepair({ ...quizInput, actions: [] } as QuizPicturesRepairInput, env)).rejects.toThrow('INPUT_SHAPE');
    await expect(prepareRejectedQuizPicturesRepair({ ...quizInput, archivePath: input.archivePath, archiveSha256: input.archiveSha256 }, env)).rejects.toThrow('QUIZ_ONLY');
  });
  it('keeps the old options-only input and plan schemas separate in both directions', async () => {
    const plan = await prepareRejectedQuizPicturesRepair(quizInput, env);
    await expect(prepareRejectedQuizRepair(quizInput as unknown as QuizRepairInput, env)).rejects.toThrow('INPUT_SHAPE');
    await expect(runRejectedQuizRepair(plan, plan.sha256, env)).rejects.toThrow('PLAN_APPROVAL_SHA');
    await expect(runRejectedSceneRepair(plan, plan.sha256, env)).rejects.toThrow('PLAN_APPROVAL_SHA');
    const oldInput = { jobDir: quizInput.jobDir, archivePath: quizInput.archivePath, archiveSha256: quizInput.archiveSha256, revisedOptionVisualsPath: quizInput.picturesPath, revisedOptionVisualsSha256: quizInput.picturesSha256 };
    await expect(prepareRejectedQuizPicturesRepair(oldInput as unknown as QuizPicturesRepairInput, env)).rejects.toThrow('INPUT_SHAPE');
    const { sha256: _sha, ...body } = plan;
    const oldBody = { ...body, schemaVersion: 'mira.textbook.rejected-quiz-visual-repair-plan.v1' };
    const oldPlan = { ...oldBody, sha256: textbookDigest(oldBody) };
    await expect(runRejectedQuizPicturesRepair(oldPlan, oldPlan.sha256, env)).rejects.toThrow('PLAN_APPROVAL_SHA');
  });
  it.each(['missing-target', 'missing-options', 'empty-target', 'empty-options', 'array', 'extra-field', 'question-map', 'answer-override', 'missing-choice', 'extra-choice', 'target-extra', 'option-extra', 'target-kind', 'target-alt', 'option-alt'])('refuses malformed pictures %s without changes', async kind => {
    let v: any = structuredClone(pictures);
    if (kind === 'missing-target') delete v.visual;
    if (kind === 'missing-options') delete v.optionVisuals;
    if (kind === 'empty-target') v.visual = {};
    if (kind === 'empty-options') v.optionVisuals = {};
    if (kind === 'array') v = [];
    if (kind === 'extra-field') v.question = 'changed';
    if (kind === 'question-map') v = { 'q-one': v };
    if (kind === 'answer-override') v.answer = ['A'];
    if (kind === 'missing-choice') delete v.optionVisuals.C;
    if (kind === 'extra-choice') v.optionVisuals.D = v.optionVisuals.A;
    if (kind === 'target-extra') v.visual.width = 100;
    if (kind === 'option-extra') v.optionVisuals.A.onClick = 'changed';
    if (kind === 'target-kind') v.visual.kind = 'text';
    if (kind === 'target-alt') v.visual.alt = ' ';
    if (kind === 'option-alt') delete v.optionVisuals.A.alt;
    await replacePictures(v);
    await expect(prepareRejectedQuizPicturesRepair(quizInput, env)).rejects.toThrow('TEXTBOOK_REPAIR_QUIZ_PICTURES_');
    expect((await document())!.scenes).toEqual([priorScene]); expect(await readLedger()).toEqual(ledger);
    expect(await fs.readFile(quizInput.archivePath)).toEqual(originalBytes);
  });
  it.each(['external', 'data-svg', 'foreign-stage', 'query', 'unbound-target', 'wrong-target', 'swapped-options'])('refuses %s source or binding', async kind => {
    const v = structuredClone(pictures);
    if (kind === 'external') v.visual.src = 'https://example.com/picture.png';
    if (kind === 'data-svg') v.visual.src = 'data:image/svg+xml,<svg/>';
    if (kind === 'foreign-stage') v.visual.src = '/api/classroom-media/foreign-stage/media/picture.png';
    if (kind === 'query') v.visual.src += '?new=true';
    if (kind === 'unbound-target') v.visual.src = `/api/classroom-media/${stageId}/media/new-picture.png`;
    if (kind === 'wrong-target') v.visual.src = visuals.B.src;
    if (kind === 'swapped-options') { v.optionVisuals.A = visuals.B; v.optionVisuals.B = visuals.A; }
    await replacePictures(v);
    await expect(prepareRejectedQuizPicturesRepair(quizInput, env)).rejects.toThrow(/QUIZ_PICTURES_SOURCE|QUIZ_ASSET_BINDING_MISSING|IMAGE_BINDING_MISSING/);
    expect((await document())!.scenes).toEqual([priorScene]); expect(await readLedger()).toEqual(ledger);
  });
  it('binds immutable request/archive bytes and refuses malformed UTF8 and symlinks', async () => {
    const plan = await prepareRejectedQuizPicturesRepair(quizInput, env);
    await expect(runRejectedQuizPicturesRepair(plan, '0'.repeat(64), env)).rejects.toThrow('PLAN_APPROVAL_SHA');
    const link = path.join(root, 'pictures-link.json'); await fs.symlink(quizInput.picturesPath, link);
    await expect(prepareRejectedQuizPicturesRepair({ ...quizInput, picturesPath: link }, env)).rejects.toThrow('SYMLINK_REFUSED');
    await fs.appendFile(quizInput.picturesPath, ' ');
    await expect(runRejectedQuizPicturesRepair(plan, plan.sha256, env)).rejects.toThrow('QUIZ_PICTURES_SHA');
    for (const bytes of [Buffer.from('{ invalid }'), Buffer.from([0xff, 0xfe])]) {
      await fs.writeFile(quizInput.picturesPath, bytes); quizInput.picturesSha256 = hash(bytes);
      await expect(prepareRejectedQuizPicturesRepair(quizInput, env)).rejects.toThrow('QUIZ_PICTURES_JSON');
    }
    await fs.appendFile(quizInput.archivePath, ' ');
    await expect(prepareRejectedQuizPicturesRepair(quizInput, env)).rejects.toThrow('ARCHIVE_SHA');
  });
  it.each(['picture.png', 'glyph-sh.png'])('checks actual %s bytes again after preparation', async file => {
    const plan = await prepareRejectedQuizPicturesRepair(quizInput, env);
    await sharp({ create: { width: 64, height: 64, channels: 3, background: '#ffff00' } }).png().toFile(path.join(root, 'classrooms', stageId, 'media', file));
    await expect(runRejectedQuizPicturesRepair(plan, plan.sha256, env)).rejects.toThrow('IMAGE_BYTES_CHANGED');
    expect((await document())!.scenes).toEqual([priorScene]); expect(await readLedger()).toEqual(ledger);
  });
  it.each(['owner', 'session-owner', 'running', 'queued', 'lease', 'deleted', 'frozen'])('preserves authority fence after %s changes', async kind => {
    const plan = await prepareRejectedQuizPicturesRepair(quizInput, env);
    if (kind === 'owner') await sql("UPDATE stage_meta SET owner_id='foreign'");
    if (kind === 'session-owner') await sql("UPDATE agent_sessions SET owner_id='foreign'");
    if (kind === 'running') await sql("UPDATE agent_sessions SET status='running'");
    if (kind === 'queued') await sql("UPDATE agent_sessions SET status='queued'");
    if (kind === 'lease') await sql("UPDATE agent_sessions SET lease_worker_id='worker'");
    if (kind === 'deleted') await sql('UPDATE stage_meta SET deleted_at=now()');
    if (kind === 'frozen') await sql("UPDATE agent_sessions SET prompt='changed'");
    await expect(runRejectedQuizPicturesRepair(plan, plan.sha256, env)).rejects.toThrow();
    expect((await sql('SELECT id FROM document_scenes')).rows).toEqual([{ id: priorScene.id }]);
    expect(await readLedger()).toEqual(ledger);
  });
  it('requires the exact full before document/ledger and refuses recovery without matching intent', async () => {
    const plan = await prepareRejectedQuizPicturesRepair(quizInput, env), before = (await document())!;
    await store.saveDocument({ ...before, stage: { ...before.stage, name: 'Changed' } });
    await expect(runRejectedQuizPicturesRepair(plan, plan.sha256, env)).rejects.toThrow('STALE_BEFORE');
    await store.saveDocument(before);
    const { sha256: _seal, ...body } = ledger, changed = { ...body, operatorNote: 'changed' };
    await fs.writeFile(ledgerFile(), JSON.stringify({ ...changed, sha256: textbookDigest(changed) }));
    await expect(runRejectedQuizPicturesRepair(plan, plan.sha256, env)).rejects.toThrow('STALE_BEFORE');
    await fs.writeFile(ledgerFile(), JSON.stringify(ledger));
    await store.putScene(stageId, { ...quiz, content: { ...quiz.content, questions: [{ ...quiz.content.questions[0], ...pictures }] } });
    await expect(runRejectedQuizPicturesRepair(plan, plan.sha256, env)).rejects.toThrow('PAGE_EXISTS');
  });
  it('retains transaction locks and recovers DB-before/ledger-after without changing prior pages', async () => {
    const plan = await prepareRejectedQuizPicturesRepair(quizInput, env), before = (await document())!;
    const query = pool.query, queries: string[] = []; let failed = false;
    pool.query = async (text, args) => { queries.push(text); if (text === 'COMMIT' && !failed) { failed = true; throw new Error('pictures commit interrupted'); } return query(text, args); };
    await expect(runRejectedQuizPicturesRepair(plan, plan.sha256, env)).rejects.toThrow('pictures commit interrupted');
    pool.query = query;
    expect(queries.some(q => q.includes('agent_sessions') && q.includes('FOR UPDATE'))).toBe(true);
    expect(queries.some(q => q.includes('stage_meta') && q.includes('FOR UPDATE'))).toBe(true);
    expect(queries.some(q => q.startsWith('SAVEPOINT'))).toBe(true);
    expect(await document()).toEqual(before); expect((await readLedger()).sha256).toBe(plan.afterCandidateSha256);
    const receipt = await runRejectedQuizPicturesRepair(plan, plan.sha256, env);
    expect(receipt.documentSha256).toBe(plan.afterDocumentSha256); expect((await document())!.scenes[0]).toEqual(priorScene);
  });
  it('recovers DB-after/ledger-after with missing receipt without another scene write', async () => {
    const plan = await prepareRejectedQuizPicturesRepair(quizInput, env), open = fs.open.bind(fs); let failed = false;
    vi.spyOn(fs, 'open').mockImplementation(async (...args: Parameters<typeof fs.open>) => {
      if (String(args[0]).endsWith('/receipt.json') && !failed) { failed = true; throw new Error('pictures receipt interrupted'); }
      return open(...args);
    });
    await expect(runRejectedQuizPicturesRepair(plan, plan.sha256, env)).rejects.toThrow('pictures receipt interrupted');
    expect(textbookDigest(await document())).toBe(plan.afterDocumentSha256);
    const queries: string[] = [], query = pool.query;
    pool.query = async (text, args) => { queries.push(text); return query(text, args); };
    const receipt = await runRejectedQuizPicturesRepair(plan, plan.sha256, env);
    expect(queries.some(q => q.includes('INSERT INTO document_scenes'))).toBe(false);
    expect(receipt.providerCalls).toBe(0); expect((await document())!.scenes).toHaveLength(2);
    expect(await fs.readFile(quizInput.archivePath)).toEqual(originalBytes);
    await fs.writeFile(path.join(repairDir(plan), 'intent.json'), '{}');
    await expect(runRejectedQuizPicturesRepair(plan, plan.sha256, env)).rejects.toThrow('INTENT_COLLISION');
  });
});

// 0200 appends explicit frozen-speech modes; all existing test bytes above remain unchanged.
import {
  prepareRejectedFrozenSpeechRepair, runRejectedFrozenSpeechRepair,
  prepareRejectedQuizFrozenSpeechRepair, runRejectedQuizFrozenSpeechRepair,
  type FrozenSpeechRepairInput, type QuizFrozenSpeechRepairInput,
} from '@/lib/server/mira-textbook-rejected-scene-repair';

describe('explicit rejected HTML frozen-speech recovery rebased onto a reviewed current document', () => {
  let recoveryInput: FrozenSpeechRepairInput, rejected: any, later: any, history: any;
  const lines = ['先看清当前图形。', '请沿着路线试一试。', '这一笔已经完成。', '现在可以再听一次。'];
  const repairDir = (plan: any) => path.join(root, 'textbook-rejected-frozen-speech-repairs', hash(sessionId), stageId, plan.sha256);
  const sealed = (value: any) => { const { sha256: _ignored, ...body } = value; return { ...body, sha256: textbookDigest(body) }; };
  const bindCurrent = async () => {
    recoveryInput.expectedCurrentDocumentSha256 = textbookDigest(await document());
    recoveryInput.expectedCurrentCandidateSha256 = (await readLedger()).sha256;
  };
  // Negative cases archive a deliberately damaged test scene without overwriting any prior evidence.
  const archiveVariant = async () => {
    const r = await archiveRejectedTextbookScene({ root: path.join(root, 'textbook-rejected-scenes'), sessionId, stageId,
      sceneCanonicalJson: textbookCanonical(rejected), contractSha256: frozen.sha256,
      beforeDocumentSha256: history.beforeDocumentSha256, beforeCandidateSha256: history.beforeCandidateSha256,
      code: 'TEXTBOOK_SCENE_CUE_SPEECH_MISMATCH', diagnostics: { fixture: 'negative-source-variant' } });
    recoveryInput.archivePath = path.join(root, 'textbook-rejected-scenes', r.archiveId!);
    recoveryInput.archiveSha256 = r.archiveSha256!;
  };
  const changeFrozen = async (change: (page: any) => void) => {
    change(frozen.contract.pagePlan[0]); frozen.sha256 = textbookDigest(frozen.contract);
    await sql('UPDATE agent_sessions SET prompt=$1', [prompt()]);
    await fs.writeFile(path.join(input.jobDir, 'frozen.json'), JSON.stringify({ sceneContract: frozen }));
    const l = await readLedger(); l.frozenContract = frozen;
    for (const s of l.scenes) s.contractSha256 = frozen.sha256;
    await fs.writeFile(ledgerFile(), JSON.stringify(sealed(l))); await archiveVariant(); await bindCurrent();
  };
  beforeEach(async () => {
    const speechPlan = lines.map((text, i) => ({ actionId: `frozen-${i + 1}`, text }));
    const cueSpeechMap = speechPlan.map((p, i) => ({ cueId: `cue-${i + 1}`, ...p }));
    frozen.contract.pagePlan = [
      { page: 1, title: '观察', type: 'interactive', widgetType: 'simulation', move: '看图并描线', speechPlan, cueSpeechMap },
      { page: 2, title: '后续页', type: 'interactive', widgetType: 'simulation', move: '听图形介绍' },
    ];
    frozen.sha256 = textbookDigest(frozen.contract);
    await sql('UPDATE agent_sessions SET prompt=$1', [prompt()]);
    await fs.writeFile(path.join(input.jobDir, 'frozen.json'), JSON.stringify({ sceneContract: frozen }));
    await fs.rm(ledgerFile());
    const src = `/api/classroom-media/${stageId}/media/picture.png`;
    const guard = createTextbookAuthoringGuard(frozen, sessionId, { classroomsDir: path.join(root, 'classrooms'),
      rejectedScenesDir: path.join(root, 'textbook-rejected-scenes'), ownsStage: async () => true });
    const guarded = guard.wrapStore(store as unknown as CourseStore);
    await guard.context({ stageId, order: 1, type: 'interactive', title: '观察', widgetType: 'simulation', media: [{ src, assetKey: 'picture' }] });
    const html = `<html><head><meta name="mira-responsive-activity" content="low-reading-v1"></head><body><img src="${src}"><script type="application/json" id="mira-narration-cues">${JSON.stringify({ schemaVersion: 'mira.interactive.narration-cues.v1', cues: cueSpeechMap.map(c => ({ id: c.cueId, text: c.text })) })}</script><script>document.querySelector('img').onclick=()=>window.miraNarrate('cue-1');</script></body></html>`;
    rejected = { ...scene, createdAt: 11, updatedAt: 23, content: { ...scene.content, html }, actions: [
      { id: 'original-highlight', type: 'widget_highlight', target: 'trace-target' },
      { id: 'generated-second', type: 'speech', text: lines[1] },
      { id: 'original-last-highlight', type: 'widget_highlight', target: 'repeat-target' },
      { id: 'generated-fourth', type: 'speech', text: lines[3] },
    ] };
    let rejection: any;
    try { await guarded.putScene(stageId, rejected); } catch (error: any) {
      expect(error.message).toBe('TEXTBOOK_SCENE_CUE_SPEECH_MISMATCH'); rejection = error.rejection;
    }
    expect(rejection?.status).toBe('rejected');
    const archivePath = path.join(root, 'textbook-rejected-scenes', rejection.archiveId);
    history = JSON.parse(await fs.readFile(archivePath, 'utf8'));
    const repair = html.replace('</head>', '<style>body{padding:0;box-sizing:border-box}</style></head>');
    await fs.writeFile(input.revisedHtmlPath, repair);
    // The author really saved a later page after the original rejection; current bindings must differ.
    await guard.context({ stageId, order: 2, type: 'interactive', title: '后续页', widgetType: 'simulation', media: [{ src, assetKey: 'picture' }] });
    const laterHtml = html.replace(JSON.stringify({ schemaVersion: 'mira.interactive.narration-cues.v1', cues: cueSpeechMap.map(c => ({ id: c.cueId, text: c.text })) }), JSON.stringify({ schemaVersion: 'mira.interactive.narration-cues.v1', cues: [{ id: 'later-intro', text: '看看下一张图。' }] }));
    later = { ...scene, id: 'scene-later', order: 2, title: '后续页', content: { ...scene.content, html: laterHtml }, actions: [{ id: 'later-speech', type: 'speech', text: '看看下一张图。' }] };
    await guarded.putScene(stageId, later);
    recoveryInput = { jobDir: input.jobDir, archivePath, archiveSha256: rejection.archiveSha256,
      revisedHtmlPath: input.revisedHtmlPath, revisedHtmlSha256: hash(repair),
      expectedCurrentDocumentSha256: textbookDigest(await document()), expectedCurrentCandidateSha256: (await readLedger()).sha256 };
  });
  it('prepares without writes, restores only missing speeches, retains original actions and later pages, and replays one receipt', async () => {
    const before = (await document())!, ledgerBytes = await fs.readFile(ledgerFile()), archiveBytes = await fs.readFile(recoveryInput.archivePath);
    expect(recoveryInput.expectedCurrentDocumentSha256).not.toBe(history.beforeDocumentSha256);
    expect(recoveryInput.expectedCurrentCandidateSha256).not.toBe(history.beforeCandidateSha256);
    const plan = await prepareRejectedFrozenSpeechRepair(recoveryInput, env);
    expect(plan.schemaVersion).toBe('mira.textbook.rejected-frozen-speech-repair-plan.v1');
    expect(plan.archiveBeforeDocumentSha256).toBe(history.beforeDocumentSha256);
    expect(plan.archiveBeforeCandidateSha256).toBe(history.beforeCandidateSha256);
    expect(plan.beforeDocumentSha256).toBe(recoveryInput.expectedCurrentDocumentSha256);
    expect(plan.addedFrozenSpeech).toEqual([{ id: 'frozen-1', type: 'speech', text: lines[0] }, { id: 'frozen-3', type: 'speech', text: lines[2] }]);
    expect(await document()).toEqual(before); expect(await fs.readFile(ledgerFile())).toEqual(ledgerBytes);
    await expect(fs.stat(repairDir(plan))).rejects.toMatchObject({ code: 'ENOENT' });
    const receipt = await runRejectedFrozenSpeechRepair(plan, plan.sha256, env), after = (await document())!;
    const restored: any = after.scenes.find(s => s.id === rejected.id);
    expect(restored.actions.filter((a: any) => a.type === 'speech').map((a: any) => a.text)).toEqual(lines);
    expect(restored.actions.filter((a: any) => rejected.actions.some((original: any) => original.id === a.id))).toEqual(rejected.actions);
    expect({ ...restored, content: { ...restored.content, html: rejected.content.html }, actions: rejected.actions }).toEqual(rejected);
    expect(after.scenes.find(s => s.id === later.id)).toEqual(later); expect(after.stage).toEqual(before.stage); expect(after.outline).toEqual(before.outline);
    expect((await readLedger()).scenes.find((s: any) => s.sceneId === later.id)).toEqual(JSON.parse(ledgerBytes.toString()).scenes[0]);
    expect(receipt.schemaVersion).toBe('mira.textbook.rejected-frozen-speech-repair-receipt.v1');
    expect(receipt.providerCalls).toBe(0); expect(receipt.verification).toBe('static_only_not_play_audio_or_publication');
    expect(receipt.documentSha256).toBe(textbookDigest(after)); expect(receipt.candidateSha256).toBe((await readLedger()).sha256);
    expect(JSON.parse(await fs.readFile(path.join(repairDir(plan), 'intent.json'), 'utf8'))).toEqual(plan);
    expect(await runRejectedFrozenSpeechRepair(plan, plan.sha256, env)).toEqual(receipt);
    expect(await fs.readFile(recoveryInput.archivePath)).toEqual(archiveBytes);
  });
  it('allows a complete speech sequence for HTML-only rebase and does not add or rename actions', async () => {
    rejected.actions = lines.map((text, i) => ({ id: `existing-${i + 1}`, type: 'speech', text }));
    await archiveVariant(); const plan = await prepareRejectedFrozenSpeechRepair(recoveryInput, env);
    expect(plan.addedFrozenSpeech).toEqual([]); await runRejectedFrozenSpeechRepair(plan, plan.sha256, env);
    expect(((await document())!.scenes.find(s => s.id === rejected.id) as any).actions).toEqual(rejected.actions);
  });
  it('allows unchanged HTML when missing speeches are the only repair', async () => {
    await fs.writeFile(recoveryInput.revisedHtmlPath, rejected.content.html); recoveryInput.revisedHtmlSha256 = hash(rejected.content.html);
    const plan = await prepareRejectedFrozenSpeechRepair(recoveryInput, env); await runRejectedFrozenSpeechRepair(plan, plan.sha256, env);
    expect(((await document())!.scenes.find(s => s.id === rejected.id) as any).content.html).toBe(rejected.content.html);
  });
  it.each(['unknown', 'duplicate-text', 'reversed', 'no-speech', 'duplicate-id', 'insert-id-collision'])('rejects damaged original speech/action sequence: %s', async kind => {
    if (kind === 'unknown') rejected.actions[1].text = '没有在冻结稿中的讲解。';
    if (kind === 'duplicate-text') rejected.actions[3].text = lines[1];
    if (kind === 'reversed') [rejected.actions[1], rejected.actions[3]] = [rejected.actions[3], rejected.actions[1]];
    if (kind === 'no-speech') rejected.actions = rejected.actions.filter((a: any) => a.type !== 'speech');
    if (kind === 'duplicate-id') rejected.actions[3].id = rejected.actions[1].id;
    if (kind === 'insert-id-collision') rejected.actions[0].id = 'frozen-1';
    await archiveVariant(); const before = await document(), ledgerBytes = await fs.readFile(ledgerFile());
    await expect(prepareRejectedFrozenSpeechRepair(recoveryInput, env)).rejects.toThrow('TEXTBOOK_REPAIR_FROZEN_SPEECH_');
    expect(await document()).toEqual(before); expect(await fs.readFile(ledgerFile())).toEqual(ledgerBytes);
  });
  it.each(['audioId', 'audioUrl', 'audioMetadata'])('refuses any archived %s, including a falsy property value', async key => {
    rejected.actions[1][key] = null; await archiveVariant();
    await expect(prepareRejectedFrozenSpeechRepair(recoveryInput, env)).rejects.toThrow('FROZEN_SPEECH_AUDIO_PRESENT');
  });
  it.each(['plan-missing', 'plan-duplicate-id', 'plan-duplicate-text', 'cue-missing', 'cue-extra', 'cue-duplicate-id', 'cue-duplicate-action', 'cue-text'])('rejects inconsistent frozen one-to-one narration contract: %s', async kind => {
    await changeFrozen(page => {
      if (kind === 'plan-missing') delete page.speechPlan;
      if (kind === 'plan-duplicate-id') page.speechPlan[3].actionId = page.speechPlan[0].actionId;
      if (kind === 'plan-duplicate-text') page.speechPlan[3].text = page.speechPlan[0].text;
      if (kind === 'cue-missing') page.cueSpeechMap.pop();
      if (kind === 'cue-extra') page.cueSpeechMap.push({ cueId: 'extra', actionId: 'extra', text: '没有这句。' });
      if (kind === 'cue-duplicate-id') page.cueSpeechMap[3].cueId = page.cueSpeechMap[0].cueId;
      if (kind === 'cue-duplicate-action') page.cueSpeechMap[3] = { ...page.cueSpeechMap[0], cueId: 'different-cue' };
      if (kind === 'cue-text') page.cueSpeechMap[3].text = '文字被改过。';
    });
    await expect(prepareRejectedFrozenSpeechRepair(recoveryInput, env)).rejects.toThrow('TEXTBOOK_REPAIR_FROZEN_SPEECH_');
    expect((await document())!.scenes).toEqual([later]);
  });
  it('requires both explicit current bindings and retains legacy input/mode separation', async () => {
    const { expectedCurrentDocumentSha256: _doc, expectedCurrentCandidateSha256: _ledger, ...legacyInput } = recoveryInput;
    await expect(prepareRejectedFrozenSpeechRepair(legacyInput as FrozenSpeechRepairInput, env)).rejects.toThrow('INPUT_SHAPE');
    await expect(prepareRejectedFrozenSpeechRepair({ ...recoveryInput, expectedCurrentDocumentSha256: 'not-a-sha' }, env)).rejects.toThrow('CURRENT_SNAPSHOT_SHA');
    await expect(prepareRejectedFrozenSpeechRepair({ ...recoveryInput, actions: [] } as FrozenSpeechRepairInput, env)).rejects.toThrow('INPUT_SHAPE');
    await expect(prepareRejectedSceneRepair(legacyInput, env)).rejects.toThrow('STALE_BEFORE');
    const plan = await prepareRejectedFrozenSpeechRepair(recoveryInput, env);
    await expect(runRejectedSceneRepair(plan, plan.sha256, env)).rejects.toThrow('PLAN_APPROVAL_SHA');
    await expect(runRejectedQuizFrozenSpeechRepair(plan, plan.sha256, env)).rejects.toThrow('PLAN_APPROVAL_SHA');
    await expect(runRejectedFrozenSpeechRepair(plan, '0'.repeat(64), env)).rejects.toThrow('PLAN_APPROVAL_SHA');
  });
  it.each(['document', 'ledger', 'ledger-scene', 'target-id', 'target-order'])('refuses stale or inconsistent reviewed current state: %s', async kind => {
    const plan = await prepareRejectedFrozenSpeechRepair(recoveryInput, env);
    if (kind === 'document') await store.saveDocument({ ...(await document())!, stage: { ...(await document())!.stage, name: 'Changed stage' } });
    if (kind === 'ledger' || kind === 'ledger-scene') { const l = await readLedger(); if (kind === 'ledger') l.unreviewed = true; else l.scenes[0].sha256 = '0'.repeat(64); await fs.writeFile(ledgerFile(), JSON.stringify(sealed(l))); }
    if (kind === 'target-id') await store.putScene(stageId, { ...later, id: rejected.id, order: 3 });
    if (kind === 'target-order') await store.putScene(stageId, { ...later, id: 'unrelated-target', order: rejected.order });
    await expect(runRejectedFrozenSpeechRepair(plan, plan.sha256, env)).rejects.toThrow();
    if (kind === 'ledger-scene') {
      await bindCurrent(); await expect(prepareRejectedFrozenSpeechRepair(recoveryInput, env)).rejects.toThrow('LEDGER_DOCUMENT');
    }
  });
  it.each(['running', 'queued', 'lease', 'owner', 'stage-owner', 'frozen'])('retains live authority and terminal lock for %s', async kind => {
    const plan = await prepareRejectedFrozenSpeechRepair(recoveryInput, env), ledgerBytes = await fs.readFile(ledgerFile());
    if (kind === 'running' || kind === 'queued') await sql('UPDATE agent_sessions SET status=$1', [kind]);
    if (kind === 'lease') await sql("UPDATE agent_sessions SET lease_worker_id='worker'");
    if (kind === 'owner') await sql("UPDATE agent_sessions SET owner_id='foreign'");
    if (kind === 'stage-owner') await sql("UPDATE stage_meta SET owner_id='foreign'");
    if (kind === 'frozen') await sql("UPDATE agent_sessions SET prompt='not-frozen'");
    await expect(runRejectedFrozenSpeechRepair(plan, plan.sha256, env)).rejects.toThrow();
    expect((await sql('SELECT id FROM document_scenes WHERE id=$1', [rejected.id])).rows).toEqual([]);
    expect(await fs.readFile(ledgerFile())).toEqual(ledgerBytes); await expect(fs.stat(repairDir(plan))).rejects.toMatchObject({ code: 'ENOENT' });
  });
  it('still rejects revised HTML with an unbound resource and actual media byte changes', async () => {
    const good = await fs.readFile(recoveryInput.revisedHtmlPath, 'utf8');
    const bad = good.replace('</body>', '<img src="/avatars/unbound.png"></body>');
    await fs.writeFile(recoveryInput.revisedHtmlPath, bad); recoveryInput.revisedHtmlSha256 = hash(bad);
    await expect(prepareRejectedFrozenSpeechRepair(recoveryInput, env)).rejects.toThrow('IMAGE_BINDING_MISSING');
    await fs.writeFile(recoveryInput.revisedHtmlPath, good); recoveryInput.revisedHtmlSha256 = hash(good);
    const plan = await prepareRejectedFrozenSpeechRepair(recoveryInput, env);
    await sharp({ create: { width: 64, height: 64, channels: 3, background: '#0000ff' } }).png().toFile(path.join(root, 'classrooms', stageId, 'media', 'picture.png'));
    await expect(runRejectedFrozenSpeechRepair(plan, plan.sha256, env)).rejects.toThrow('IMAGE_BYTES_CHANGED');
    expect((await document())!.scenes).toEqual([later]);
  });
  it('recovers ledger-write/DB-rollback under the exact rebased intent without dropping later pages', async () => {
    const plan = await prepareRejectedFrozenSpeechRepair(recoveryInput, env), query = pool.query; let failed = false;
    pool.query = async (text, args) => { if (text === 'COMMIT' && !failed) { failed = true; throw new Error('frozen speech commit interrupted'); } return query(text, args); };
    await expect(runRejectedFrozenSpeechRepair(plan, plan.sha256, env)).rejects.toThrow('frozen speech commit interrupted'); pool.query = query;
    expect((await document())!.scenes).toEqual([later]); expect((await readLedger()).sha256).toBe(plan.afterCandidateSha256);
    const receipt = await runRejectedFrozenSpeechRepair(plan, plan.sha256, env);
    expect(receipt.documentSha256).toBe(plan.afterDocumentSha256); expect((await document())!.scenes.find(s => s.id === later.id)).toEqual(later);
  });
  it('recovers committed state with missing receipt without reinserting, and refuses changed intent', async () => {
    const plan = await prepareRejectedFrozenSpeechRepair(recoveryInput, env), open = fs.open.bind(fs); let failed = false;
    vi.spyOn(fs, 'open').mockImplementation(async (...args: Parameters<typeof fs.open>) => {
      if (String(args[0]).endsWith('/receipt.json') && !failed) { failed = true; throw new Error('frozen speech receipt interrupted'); } return open(...args);
    });
    await expect(runRejectedFrozenSpeechRepair(plan, plan.sha256, env)).rejects.toThrow('frozen speech receipt interrupted');
    const queries: string[] = [], query = pool.query; pool.query = async (text, args) => { queries.push(text); return query(text, args); };
    await runRejectedFrozenSpeechRepair(plan, plan.sha256, env);
    expect(queries.some(q => q.includes('INSERT INTO document_scenes'))).toBe(false);
    await fs.writeFile(path.join(repairDir(plan), 'intent.json'), JSON.stringify({ ...plan, changed: true }));
    await expect(runRejectedFrozenSpeechRepair(plan, plan.sha256, env)).rejects.toThrow('INTENT_COLLISION');
  });
  it('never infers recovery from after-shaped database state without the exact prior intent', async () => {
    const plan = await prepareRejectedFrozenSpeechRepair(recoveryInput, env);
    const whole = { ...rejected, content: { ...rejected.content, html: await fs.readFile(recoveryInput.revisedHtmlPath, 'utf8') }, actions: lines.map((text, i) => ({ id: `frozen-${i + 1}`, type: 'speech', text })) };
    await store.putScene(stageId, whole);
    await expect(runRejectedFrozenSpeechRepair(plan, plan.sha256, env)).rejects.toThrow('PAGE_EXISTS');
    await expect(fs.stat(repairDir(plan))).rejects.toMatchObject({ code: 'ENOENT' });
  });
});

describe('explicit rejected quiz frozen-speech recovery keeps all locked question content immutable', () => {
  let quizInput: QuizFrozenSpeechRepairInput, quiz: any, prior: any, later: any, history: any;
  const guide = '请听完，再选一张图片。', question = '听老师读声母：sh。请找出对应的整张卡。', analysis = '对应整卡是sh。';
  const archiveVariant = async () => {
    const r = await archiveRejectedTextbookScene({ root: path.join(root, 'textbook-rejected-scenes'), sessionId, stageId,
      sceneCanonicalJson: textbookCanonical(quiz), contractSha256: frozen.sha256, beforeDocumentSha256: history.beforeDocumentSha256,
      beforeCandidateSha256: history.beforeCandidateSha256, code: 'TEXTBOOK_SCENE_QUIZ_SPEECH_MISMATCH', diagnostics: { fixture: 'negative-quiz-variant' } });
    quizInput.archivePath = path.join(root, 'textbook-rejected-scenes', r.archiveId!); quizInput.archiveSha256 = r.archiveSha256!;
  };
  beforeEach(async () => {
    frozen.contract.pagePlan.push({ page: 2, title: '找整卡', type: 'quiz', move: '听音选图', questionIds: ['q-one'], narrationGuidance: [guide],
      speechPlan: [{ actionId: 'frozen-guide', text: guide }, { actionId: 'frozen-question', text: question }] });
    frozen.contract.pagePlan.push({ ...frozen.contract.pagePlan[0], page: 3, title: '后续观察' });
    frozen.contract.lockedAssessments = [{ id: 'q-one', page: 2, type: 'single', question, choices: [
      { label: '第一张图', value: 'A', asset: 'glyph-ch' }, { label: '第二张图', value: 'B', asset: 'glyph-sh' }, { label: '第三张图', value: 'C', asset: 'glyph-zh' },
    ], answer: 'B', points: 10, analysis }];
    frozen.sha256 = textbookDigest(frozen.contract);
    await sql('UPDATE agent_sessions SET prompt=$1', [prompt()]);
    await fs.writeFile(path.join(input.jobDir, 'frozen.json'), JSON.stringify({ sceneContract: frozen }));
    await fs.rm(ledgerFile());
    const guard = createTextbookAuthoringGuard(frozen, sessionId, { classroomsDir: path.join(root, 'classrooms'),
      rejectedScenesDir: path.join(root, 'textbook-rejected-scenes'), ownsStage: async () => true });
    const guarded = guard.wrapStore(store as unknown as CourseStore), src = `/api/classroom-media/${stageId}/media/picture.png`;
    await guard.context({ stageId, order: 1, type: 'interactive', title: '观察', widgetType: 'simulation', media: [{ src, assetKey: 'picture' }] });
    prior = { ...scene, content: { ...scene.content, html: await fs.readFile(input.revisedHtmlPath, 'utf8') } };
    await guarded.putScene(stageId, prior);
    const media: { src: string; assetKey: string }[] = [], optionVisuals: Record<string, any> = {};
    for (const [i, key] of ['glyph-ch', 'glyph-sh', 'glyph-zh'].entries()) {
      const file = `${key}.png`, url = `/api/classroom-media/${stageId}/media/${file}`;
      await sharp({ create: { width: 64, height: 64, channels: 3, background: ['#ff0000', '#00ff00', '#0000ff'][i] } }).png().toFile(path.join(root, 'classrooms', stageId, 'media', file));
      media.push({ src: url, assetKey: key }); optionVisuals[['A', 'B', 'C'][i]] = { kind: 'image', src: url, alt: ['第一张图', '第二张图', '第三张图'][i] };
    }
    await guard.context({ stageId, order: 2, type: 'quiz', title: '找整卡', media });
    quiz = { id: 'scene-p2', stageId, order: 2, title: '找整卡', type: 'quiz', createdAt: 12, updatedAt: 19,
      content: { type: 'quiz', questions: [{ id: 'q-one', type: 'single', question, options: [{ label: '第一张图', value: 'A' }, { label: '第二张图', value: 'B' }, { label: '第三张图', value: 'C' }], optionVisuals, answer: ['B'], analysis, points: 10, hasAnswer: true }] },
      actions: [{ id: 'generated-guide', type: 'speech', text: guide }] };
    let rejection: any;
    try { await guarded.putScene(stageId, quiz); } catch (error: any) { expect(error.message).toBe('TEXTBOOK_SCENE_QUIZ_SPEECH_MISMATCH'); rejection = error.rejection; }
    expect(rejection?.status).toBe('rejected');
    const archivePath = path.join(root, 'textbook-rejected-scenes', rejection.archiveId); history = JSON.parse(await fs.readFile(archivePath, 'utf8'));
    await guard.context({ stageId, order: 3, type: 'interactive', title: '后续观察', widgetType: 'simulation', media: [{ src, assetKey: 'picture' }] });
    later = { ...prior, id: 'scene-p3', order: 3, title: '后续观察' }; await guarded.putScene(stageId, later);
    quizInput = { jobDir: input.jobDir, archivePath, archiveSha256: rejection.archiveSha256,
      expectedCurrentDocumentSha256: textbookDigest(await document()), expectedCurrentCandidateSha256: (await readLedger()).sha256 };
  });
  it('fills the missing exact question stem, preserves guide and all content/metadata, and replays the distinct receipt', async () => {
    const before = (await document())!, ledgerBytes = await fs.readFile(ledgerFile()), archiveBytes = await fs.readFile(quizInput.archivePath);
    const plan = await prepareRejectedQuizFrozenSpeechRepair(quizInput, env);
    expect(plan.schemaVersion).toBe('mira.textbook.rejected-quiz-frozen-speech-repair-plan.v1');
    expect(plan.archiveBeforeDocumentSha256).toBe(history.beforeDocumentSha256); expect(plan.beforeDocumentSha256).not.toBe(history.beforeDocumentSha256);
    expect(plan.addedFrozenSpeech).toEqual([{ id: 'frozen-question', type: 'speech', text: question }]);
    expect(await document()).toEqual(before); expect(await fs.readFile(ledgerFile())).toEqual(ledgerBytes);
    const result = await runRejectedQuizFrozenSpeechRepair(plan, plan.sha256, env), after = (await document())!;
    const repaired: any = after.scenes.find(s => s.id === quiz.id);
    expect(repaired.actions).toEqual([...quiz.actions, { id: 'frozen-question', type: 'speech', text: question }]);
    expect({ ...repaired, actions: quiz.actions }).toEqual(quiz);
    expect(after.scenes.filter(s => s.id !== quiz.id)).toEqual([prior, later]); expect(after.stage).toEqual(before.stage); expect(after.outline).toEqual(before.outline);
    expect(result.schemaVersion).toBe('mira.textbook.rejected-quiz-frozen-speech-repair-receipt.v1'); expect(result.providerCalls).toBe(0);
    expect(result.documentSha256).toBe(textbookDigest(after)); expect(result.candidateSha256).toBe((await readLedger()).sha256);
    expect(await runRejectedQuizFrozenSpeechRepair(plan, plan.sha256, env)).toEqual(result); expect(await fs.readFile(quizInput.archivePath)).toEqual(archiveBytes);
    const receiptFile = path.join(root, 'textbook-rejected-quiz-frozen-speech-repairs', hash(sessionId), stageId, plan.sha256, 'receipt.json');
    expect(JSON.parse(await fs.readFile(receiptFile, 'utf8'))).toEqual(result);
  });
  it.each(['extra-analysis', 'allowlisted-analysis', 'missing-frozen-stem', 'changed-answer', 'missing-picture'])('rejects out-of-contract narration or content: %s', async kind => {
    if (kind === 'extra-analysis') quiz.actions.push({ id: 'answer-narration', type: 'speech', text: analysis });
    if (kind === 'allowlisted-analysis' || kind === 'missing-frozen-stem') {
      const page: any = frozen.contract.pagePlan[1];
      if (kind === 'allowlisted-analysis') { page.narrationGuidance.push(analysis); page.speechPlan.push({ actionId: 'answer-narration', text: analysis }); }
      else page.speechPlan = [page.speechPlan[0]];
      frozen.sha256 = textbookDigest(frozen.contract); await sql('UPDATE agent_sessions SET prompt=$1', [prompt()]);
      await fs.writeFile(path.join(input.jobDir, 'frozen.json'), JSON.stringify({ sceneContract: frozen }));
      const { sha256: _seal, ...l } = await readLedger(); l.frozenContract = frozen;
      for (const s of l.scenes) s.contractSha256 = frozen.sha256;
      await fs.writeFile(ledgerFile(), JSON.stringify({ ...l, sha256: textbookDigest(l) }));
      quizInput.expectedCurrentCandidateSha256 = (await readLedger()).sha256;
    }
    if (kind === 'changed-answer') quiz.content.questions[0].answer = ['A'];
    if (kind === 'missing-picture') delete quiz.content.questions[0].optionVisuals.C;
    await archiveVariant();
    await expect(prepareRejectedQuizFrozenSpeechRepair(quizInput, env)).rejects.toThrow();
    expect((await document())!.scenes).toEqual([prior, later]);
  });
  it('cannot accept HTML/content override fields or use another repair mode to execute this plan', async () => {
    const plan = await prepareRejectedQuizFrozenSpeechRepair(quizInput, env);
    await expect(prepareRejectedQuizFrozenSpeechRepair({ ...quizInput, revisedHtmlPath: input.revisedHtmlPath } as QuizFrozenSpeechRepairInput, env)).rejects.toThrow('INPUT_SHAPE');
    await expect(prepareRejectedQuizFrozenSpeechRepair({ ...quizInput, questions: [] } as QuizFrozenSpeechRepairInput, env)).rejects.toThrow('INPUT_SHAPE');
    await expect(runRejectedFrozenSpeechRepair(plan, plan.sha256, env)).rejects.toThrow('PLAN_APPROVAL_SHA');
    await expect(runRejectedQuizRepair(plan, plan.sha256, env)).rejects.toThrow('PLAN_APPROVAL_SHA');
    await expect(runRejectedQuizPicturesRepair(plan, plan.sha256, env)).rejects.toThrow('PLAN_APPROVAL_SHA');
    await expect(runRejectedSceneRepair(plan, plan.sha256, env)).rejects.toThrow('PLAN_APPROVAL_SHA');
    expect((await document())!.scenes).toEqual([prior, later]);
  });
});

// 0213: exact original rejection text union, separately authorized from frozen speech plans.
import { prepareRejectedCurrentHtmlRepair, runRejectedCurrentHtmlRepair, prepareRejectedDerivedActionContentRepair, runRejectedDerivedActionContentRepair, prepareRejectedDerivedSpeechRepair, runRejectedDerivedSpeechRepair, type CurrentHtmlRepairInput, type DerivedActionContentRepairInput, type DerivedSpeechRepairInput } from '@/lib/server/mira-textbook-rejected-scene-repair';
import { deriveRejectedSpeechManifest } from '@/lib/server/mira-textbook-derived-speech-repair';

describe('explicit original-rejection derived speech repair', () => {
  let derivedInput: DerivedSpeechRepairInput, rejected: any, revisedHtml: string, manifest: ReturnType<typeof deriveRejectedSpeechManifest>;
  const repairDir = (plan: any) => path.join(root, 'textbook-rejected-derived-speech-repairs', hash(sessionId), stageId, plan.sha256);
  const cueBlock = (cues: any[]) => JSON.stringify({ schemaVersion: 'mira.interactive.narration-cues.v1', cues });
  const replaceCues = (html: string, cues: any[]) => html.replace(/(<script type="application\/json" id="mira-narration-cues">)[\s\S]*?(<\/script>)/, (_, a, b) => a + cueBlock(cues) + b);
  const writeHtml = async (html: string) => { await fs.writeFile(derivedInput.revisedHtmlPath, html); derivedInput.revisedHtmlSha256 = hash(html); };
  beforeEach(async () => {
    rejected = structuredClone(scene);
    rejected.content.html = replaceCues(rejected.content.html, [{ id: 'intro', text: scene.actions[0].text }, { id: 'hello-preview', text: 'Hello.' }, { id: 'hello-reply', text: 'Hello.' }]);
    rejected.actions.push({ id: 'original-highlight', type: 'widget_highlight', target: '#friend' }, { id: 'original-speech-only', type: 'speech', text: '想一想，再试一次。' });
    const a = await archiveRejectedTextbookScene({ root: path.join(root, 'textbook-rejected-scenes'), sessionId, stageId, sceneCanonicalJson: textbookCanonical(rejected), contractSha256: frozen.sha256, beforeDocumentSha256: textbookDigest(await document()), beforeCandidateSha256: (await readLedger()).sha256, code: 'TEXTBOOK_SCENE_CUE_SPEECH_MISMATCH', diagnostics: { fixture: 'original-text-union' } });
    manifest = deriveRejectedSpeechManifest(rejected, textbookDigest(rejected));
    revisedHtml = replaceCues(await fs.readFile(input.revisedHtmlPath, 'utf8'), manifest.expectedCues);
    await fs.writeFile(input.revisedHtmlPath, revisedHtml);
    derivedInput = { ...input, archivePath: path.join(root, 'textbook-rejected-scenes', a.archiveId!), archiveSha256: a.archiveSha256!, revisedHtmlSha256: hash(revisedHtml), expectedCurrentDocumentSha256: textbookDigest(await document()), expectedCurrentCandidateSha256: (await readLedger()).sha256 };
  });
  it('preserves the full duplicate-action rejection, checks CAS, and saves one exact deduplicated scene idempotently', async () => {
    rejected.actions.push({ id: 'hello-first', type: 'speech', text: 'Hello.' }, { id: 'hello-repeat', type: 'speech', text: 'Hello.' });
    const archived = await archiveRejectedTextbookScene({ root: path.join(root, 'textbook-rejected-scenes'), sessionId, stageId, sceneCanonicalJson: textbookCanonical(rejected), contractSha256: frozen.sha256, beforeDocumentSha256: textbookDigest(await document()), beforeCandidateSha256: (await readLedger()).sha256, code: 'TEXTBOOK_SCENE_CUE_SPEECH_MISMATCH', diagnostics: { fixture: 'identical-speech-only' } });
    manifest = deriveRejectedSpeechManifest(rejected, textbookDigest(rejected));
    expect(manifest.addedSpeech).toHaveLength(0); expect(manifest.mergedSpeech).toHaveLength(1);
    derivedInput.archivePath = path.join(root, 'textbook-rejected-scenes', archived.archiveId!); derivedInput.archiveSha256 = archived.archiveSha256!;
    await writeHtml(replaceCues(revisedHtml, manifest.expectedCues));
    const bytes = await fs.readFile(derivedInput.archivePath), before = await document(), ledgerBytes = await fs.readFile(ledgerFile());
    await expect(prepareRejectedDerivedSpeechRepair({ ...derivedInput, expectedCurrentDocumentSha256: '0'.repeat(64) }, env)).rejects.toThrow();
    await expect(prepareRejectedDerivedSpeechRepair({ ...derivedInput, expectedCurrentCandidateSha256: '0'.repeat(64) }, env)).rejects.toThrow();
    const plan = await prepareRejectedDerivedSpeechRepair(derivedInput, env);
    expect(plan.derivedSpeech).toEqual(manifest); expect(await document()).toEqual(before); expect(await fs.readFile(ledgerFile())).toEqual(ledgerBytes);
    await fs.appendFile(derivedInput.archivePath, ' ');
    await expect(runRejectedDerivedSpeechRepair(plan, plan.sha256, env)).rejects.toThrow();
    expect(await document()).toEqual(before); await fs.writeFile(derivedInput.archivePath, bytes);
    const receipt = await runRejectedDerivedSpeechRepair(plan, plan.sha256, env), saved = (await document())!.scenes[0] as typeof rejected;
    expect(saved.actions).toEqual(rejected.actions.filter((a: { id: string }) => a.id !== 'hello-repeat'));
    expect(receipt.providerCalls).toBe(0); expect(await runRejectedDerivedSpeechRepair(plan, plan.sha256, env)).toEqual(receipt);
    expect(await fs.readFile(derivedInput.archivePath)).toEqual(bytes); expect((await document())!.scenes).toHaveLength(1);
  });
  it('prepares read-only, appends only original cue text, preserves all identities/actions/assets, and replays the same receipt', async () => {
    const before = await document(), archiveBytes = await fs.readFile(derivedInput.archivePath), ledgerBytes = await fs.readFile(ledgerFile());
    const plan = await prepareRejectedDerivedSpeechRepair(derivedInput, env);
    expect(plan.derivedSpeech).toEqual(manifest); expect(plan.addedFrozenSpeech).toBeUndefined();
    expect(await document()).toEqual(before); expect(await fs.readFile(ledgerFile())).toEqual(ledgerBytes);
    await expect(fs.stat(repairDir(plan))).rejects.toMatchObject({ code: 'ENOENT' });
    const receipt = await runRejectedDerivedSpeechRepair(plan, plan.sha256, env), after = (await document())!;
    expect(receipt.providerCalls).toBe(0); expect(receipt.verification).toBe('static_only_not_play_audio_or_publication');
    const accepted: any = after.scenes[0];
    expect(textbookCanonical(accepted.actions.slice(0, rejected.actions.length))).toBe(textbookCanonical(rejected.actions));
    expect(accepted.actions.slice(rejected.actions.length)).toEqual(manifest.addedSpeech);
    const restored = structuredClone(accepted); restored.content.html = rejected.content.html; restored.actions = restored.actions.slice(0, rejected.actions.length);
    expect(restored).toEqual(rejected); expect(after.stage).toEqual(before!.stage); expect(after.outline).toEqual(before!.outline);
    expect((await readLedger()).assetBindings).toEqual(ledger.assetBindings);
    expect(await runRejectedDerivedSpeechRepair(plan, plan.sha256, env)).toEqual(receipt);
    expect(await fs.readFile(derivedInput.archivePath)).toEqual(archiveBytes);
  });
  it.each(['new-text', 'remove-original-speech', 'changed-id', 'recorded-audio', 'extra-input', 'running-owner', 'document-drift', 'candidate-drift', 'foreign-source', 'asset-byte-drift'])('refuses boundary violation %s without changing the saved document', async kind => {
    const before = await document();
    if (kind === 'new-text') await writeHtml(replaceCues(revisedHtml, [...manifest.expectedCues, { id: 'invented', text: '新增内容。' }]));
    if (kind === 'remove-original-speech') await writeHtml(replaceCues(revisedHtml, manifest.expectedCues.slice(0, -1)));
    if (kind === 'changed-id') await writeHtml(replaceCues(revisedHtml, manifest.expectedCues.map((c, i) => i ? c : { ...c, id: 'changed' })));
    if (kind === 'recorded-audio') await writeHtml(revisedHtml + '<audio src="saved.wav"></audio>');
    if (kind === 'extra-input') (derivedInput as any).actions = [];
    if (kind === 'running-owner') await sql("UPDATE agent_sessions SET status='running',lease_worker_id='worker'");
    if (kind === 'document-drift') derivedInput.expectedCurrentDocumentSha256 = '0'.repeat(64);
    if (kind === 'candidate-drift') derivedInput.expectedCurrentCandidateSha256 = '0'.repeat(64);
    if (kind === 'foreign-source') await writeHtml(revisedHtml.replace(`/api/classroom-media/${stageId}/media/picture.png`, '/api/classroom-media/other/media/picture.png'));
    if (kind === 'asset-byte-drift') await fs.appendFile(path.join(root, 'classrooms', stageId, 'media', 'picture.png'), 'changed');
    await expect(prepareRejectedDerivedSpeechRepair(derivedInput, env)).rejects.toThrow();
    expect(await document()).toEqual(before);
  });
  it('refuses changes after prepare and cannot use a derived plan with another mode', async () => {
    const plan = await prepareRejectedDerivedSpeechRepair(derivedInput, env);
    await expect(runRejectedFrozenSpeechRepair(plan, plan.sha256, env)).rejects.toThrow('PLAN_APPROVAL_SHA');
    await fs.appendFile(derivedInput.revisedHtmlPath, '\n');
    await expect(runRejectedDerivedSpeechRepair(plan, plan.sha256, env)).rejects.toThrow('HTML_SHA');
    expect((await document())!.scenes).toHaveLength(0);
  });
  it('reconciles a committed document with a prior candidate, and recovers a missing receipt without another scene', async () => {
    const beforeLedger = await fs.readFile(ledgerFile()), plan = await prepareRejectedDerivedSpeechRepair(derivedInput, env);
    const receipt = await runRejectedDerivedSpeechRepair(plan, plan.sha256, env);
    await fs.writeFile(ledgerFile(), beforeLedger);
    await fs.rm(path.join(repairDir(plan), 'receipt.json'));
    expect(await runRejectedDerivedSpeechRepair(plan, plan.sha256, env)).toEqual(receipt);
    expect((await document())!.scenes).toHaveLength(1); expect((await readLedger()).sha256).toBe(plan.afterCandidateSha256);
    await fs.rm(path.join(repairDir(plan), 'receipt.json'));
    expect(await runRejectedDerivedSpeechRepair(plan, plan.sha256, env)).toEqual(receipt);
    expect((await document())!.scenes).toHaveLength(1);
  });
  it('recovers the candidate-after/document-before commit window with the same explicit intent', async () => {
    const plan = await prepareRejectedDerivedSpeechRepair(derivedInput, env), query = pool.query; let failed = false;
    pool.query = async (text, args) => { if (text === 'COMMIT' && !failed) { failed = true; throw new Error('derived speech commit interrupted'); } return query(text, args); };
    await expect(runRejectedDerivedSpeechRepair(plan, plan.sha256, env)).rejects.toThrow('derived speech commit interrupted'); pool.query = query;
    expect((await document())!.scenes).toHaveLength(0); expect((await readLedger()).sha256).toBe(plan.afterCandidateSha256);
    const receipt = await runRejectedDerivedSpeechRepair(plan, plan.sha256, env);
    expect(receipt.providerCalls).toBe(0); expect((await document())!.scenes).toHaveLength(1);
    expect(await runRejectedDerivedSpeechRepair(plan, plan.sha256, env)).toEqual(receipt);
  });
});

describe('0223 bounded current HTML and derived action-content repairs', () => {
  const archive = async (rejected: any, code: string) => {
    const receipt = await archiveRejectedTextbookScene({ root: path.join(root, 'textbook-rejected-scenes'), sessionId, stageId, sceneCanonicalJson: textbookCanonical(rejected), contractSha256: frozen.sha256, beforeDocumentSha256: 'a'.repeat(64), beforeCandidateSha256: 'b'.repeat(64), code, diagnostics: { fixture: '0223' } });
    return { archivePath: path.join(root, 'textbook-rejected-scenes', receipt.archiveId!), archiveSha256: receipt.archiveSha256! };
  };
  const currentFences = async () => ({ expectedCurrentDocumentSha256: textbookDigest(await document()), expectedCurrentCandidateSha256: (await readLedger()).sha256 });

  it('fills exactly one empty image source while preserving actions, cues, scripts and the existing URL set', async () => {
    const src = `/api/classroom-media/${stageId}/media/picture.png`;
    const clean = await fs.readFile(input.revisedHtmlPath, 'utf8');
    const rejected = structuredClone(scene);
    rejected.content.html = clean.replace(`<img src="${src}">`, `<img id="conditionIcon" src=""><span data-frozen-picture="${src}"></span>`);
    const archived = await archive(rejected, 'TEXTBOOK_SCENE_IMAGE_BINDING_MISSING');
    const revised = rejected.content.html.replace('id="conditionIcon" src=""', `id="conditionIcon" src="${src}"`);
    const revisedHtmlPath = path.join(root, 'current-html-repair.html'); await fs.writeFile(revisedHtmlPath, revised);
    const repairInput: CurrentHtmlRepairInput = { jobDir: input.jobDir, ...archived, ...(await currentFences()), revisedHtmlPath, revisedHtmlSha256: hash(revised), expectedOriginalHtmlSha256: hash(rejected.content.html), expectedOriginalActionsSha256: hash(textbookCanonical(rejected.actions)), imageId: 'conditionIcon', replacementSrc: src };
    const before = await document(), plan = await prepareRejectedCurrentHtmlRepair(repairInput, env);
    expect(plan.schemaVersion).toBe('mira.textbook.rejected-current-html-repair-plan.v1');
    expect(plan.htmlRepair).toMatchObject({ imageId: 'conditionIcon', replacementSrc: src, beforeHtmlSha256: repairInput.expectedOriginalHtmlSha256, afterHtmlSha256: repairInput.revisedHtmlSha256, originalActionsSha256: repairInput.expectedOriginalActionsSha256 });
    expect(await document()).toEqual(before);
    const receipt = await runRejectedCurrentHtmlRepair(plan, plan.sha256, env), saved: any = (await document())!.scenes[0];
    expect(receipt.providerCalls).toBe(0); expect(saved.content.html).toBe(revised); expect(saved.actions).toEqual(rejected.actions);
    expect(await runRejectedCurrentHtmlRepair(plan, plan.sha256, env)).toEqual(receipt);
  });

  it.each(['script-edit', 'unseen-url', 'original-action-sha', 'current-document-sha'])('rejects current HTML boundary violation: %s', async kind => {
    const src = `/api/classroom-media/${stageId}/media/picture.png`;
    const clean = await fs.readFile(input.revisedHtmlPath, 'utf8'), rejected = structuredClone(scene);
    rejected.content.html = clean.replace(`<img src="${src}">`, `<img id="conditionIcon" src=""><span data-frozen-picture="${src}"></span>`);
    const archived = await archive(rejected, 'TEXTBOOK_SCENE_IMAGE_BINDING_MISSING');
    let revised = rejected.content.html.replace('id="conditionIcon" src=""', `id="conditionIcon" src="${src}"`);
    if (kind === 'script-edit') revised = revised.replace("window.miraNarrate('intro')", "window.miraNarrate('changed')");
    const revisedHtmlPath = path.join(root, 'current-html-invalid.html'); await fs.writeFile(revisedHtmlPath, revised);
    const repairInput: CurrentHtmlRepairInput = { jobDir: input.jobDir, ...archived, ...(await currentFences()), revisedHtmlPath, revisedHtmlSha256: hash(revised), expectedOriginalHtmlSha256: hash(rejected.content.html), expectedOriginalActionsSha256: hash(textbookCanonical(rejected.actions)), imageId: 'conditionIcon', replacementSrc: kind === 'unseen-url' ? `/api/classroom-media/${stageId}/media/unseen.png` : src };
    if (kind === 'original-action-sha') repairInput.expectedOriginalActionsSha256 = '0'.repeat(64);
    if (kind === 'current-document-sha') repairInput.expectedCurrentDocumentSha256 = '0'.repeat(64);
    await expect(prepareRejectedCurrentHtmlRepair(repairInput, env)).rejects.toThrow(); expect((await document())!.scenes).toHaveLength(0);
  });

  it('adds only missing immutable-cue speech and changes one exact non-speech content leaf', async () => {
    const clean = await fs.readFile(input.revisedHtmlPath, 'utf8'), rejected = structuredClone(scene);
    const cuePayload = { schemaVersion: 'mira.interactive.narration-cues.v1', cues: [{ id: 'intro', text: '看图，听老师说。' }, ...Array.from({ length: 8 }, (_, i) => ({ id: `seat-cue-${i + 1}`, text: `座位提示${i + 1}。` }))] };
    rejected.content.html = clean.replace(/(<script type="application\/json" id="mira-narration-cues">)[\s\S]*?(<\/script>)/, `$1${JSON.stringify(cuePayload)}$2`);
    rejected.actions.push(...Array.from({ length: 4 }, (_, i) => ({ id: `original-speech-${i + 1}`, type: 'speech', text: `原旁白${i + 1}。` })));
    rejected.actions.push({ id: 'seat-highlight', type: 'widget_highlight', target: '#seatGrid', content: '四周有四个空位。' });
    const archived = await archive(rejected, 'TEXTBOOK_SCENE_CUE_SPEECH_MISMATCH');
    const repairInput: DerivedActionContentRepairInput = { jobDir: input.jobDir, ...archived, ...(await currentFences()), expectedOriginalHtmlSha256: hash(rejected.content.html), expectedOriginalActionsSha256: hash(textbookCanonical(rejected.actions)), actionId: 'seat-highlight', expectedOriginalContent: '四周有四个空位。', replacementContent: '四周坐着四位伙伴。' };
    const plan = await prepareRejectedDerivedActionContentRepair(repairInput, env), before = await document();
    expect(plan.schemaVersion).toBe('mira.textbook.rejected-derived-action-content-repair-plan.v1');
    expect(plan.actionContentPatch).toMatchObject({ actionId: 'seat-highlight', type: 'widget_highlight', target: '#seatGrid', originalContent: repairInput.expectedOriginalContent, replacementContent: repairInput.replacementContent, originalHtmlSha256: repairInput.expectedOriginalHtmlSha256 });
    expect(plan.htmlCueUnion).toMatchObject({ originalCueCount: 9, unionCueCount: 13, beforeHtmlSha256: repairInput.expectedOriginalHtmlSha256 });
    expect(plan.htmlCueUnion.appendedCues).toHaveLength(4); expect(plan.derivedSpeech.addedSpeech).toHaveLength(8); expect(await document()).toEqual(before);
    const receipt = await runRejectedDerivedActionContentRepair(plan, plan.sha256, env), saved: any = (await document())!.scenes[0];
    expect(receipt.providerCalls).toBe(0); expect(hash(saved.content.html)).toBe(plan.htmlCueUnion.afterHtmlSha256);
    expect(saved.actions.slice(0, rejected.actions.length).filter((action: any) => action.type === 'speech')).toEqual(rejected.actions.filter((action: any) => action.type === 'speech'));
    expect(saved.actions.find((action: any) => action.id === 'seat-highlight')).toEqual({ ...rejected.actions.at(-1), content: repairInput.replacementContent });
    expect(saved.actions.filter((action: any) => action.type === 'speech')).toHaveLength(13);
    expect(new Set(saved.actions.filter((action: any) => action.type === 'speech').map((action: any) => action.text)).size).toBe(13);
    expect(await runRejectedDerivedActionContentRepair(plan, plan.sha256, env)).toEqual(receipt);
  });

  it.each(['speech-action', 'wrong-old-content', 'original-action-sha', 'current-candidate-sha'])('rejects derived action-content boundary violation: %s', async kind => {
    const clean = await fs.readFile(input.revisedHtmlPath, 'utf8'), rejected = structuredClone(scene);
    const cuePayload = { schemaVersion: 'mira.interactive.narration-cues.v1', cues: [{ id: 'intro', text: '看图，听老师说。' }, { id: 'seat-cue', text: '点一点击中间的小伙伴。' }] };
    rejected.content.html = clean.replace(/(<script type="application\/json" id="mira-narration-cues">)[\s\S]*?(<\/script>)/, `$1${JSON.stringify(cuePayload)}$2`);
    rejected.actions.push({ id: 'original-speech-only', type: 'speech', text: '原旁白。' });
    rejected.actions.push({ id: 'seat-highlight', type: 'widget_highlight', target: '#seatGrid', content: '四周有四个空位。' });
    const archived = await archive(rejected, 'TEXTBOOK_SCENE_CUE_SPEECH_MISMATCH');
    const repairInput: DerivedActionContentRepairInput = { jobDir: input.jobDir, ...archived, ...(await currentFences()), expectedOriginalHtmlSha256: hash(rejected.content.html), expectedOriginalActionsSha256: hash(textbookCanonical(rejected.actions)), actionId: kind === 'speech-action' ? 'speech-intro' : 'seat-highlight', expectedOriginalContent: kind === 'wrong-old-content' ? '错误原文' : '四周有四个空位。', replacementContent: '四周坐着四位伙伴。' };
    if (kind === 'original-action-sha') repairInput.expectedOriginalActionsSha256 = '0'.repeat(64);
    if (kind === 'current-candidate-sha') repairInput.expectedCurrentCandidateSha256 = '0'.repeat(64);
    await expect(prepareRejectedDerivedActionContentRepair(repairInput, env)).rejects.toThrow(); expect((await document())!.scenes).toHaveLength(0);
  });
});

describe('current rejected HTML repair preserving exact speech and cues', () => {
  let currentInput: CurrentHtmlPreserveSpeechRepairInput, rejected: any, later: any, sourceBytes: Buffer, goodHtml: string;
  const repairDir = (plan: any) => path.join(root, 'textbook-rejected-current-html-preserve-speech-repairs', hash(sessionId), stageId, plan.sha256);
  const writeHtml = async (html: string) => { await fs.writeFile(currentInput.revisedHtmlPath, html); currentInput.revisedHtmlSha256 = hash(html); };
  beforeEach(async () => {
    frozen.contract.pagePlan.push({ page: 2, title: '下一页', type: 'interactive', widgetType: 'simulation', move: '继续看图' });
    frozen.sha256 = textbookDigest(frozen.contract);
    await sql('UPDATE agent_sessions SET prompt=$1', [prompt()]);
    await fs.writeFile(path.join(input.jobDir, 'frozen.json'), JSON.stringify({ sceneContract: frozen }));
    await fs.rm(ledgerFile());
    const guard = createTextbookAuthoringGuard(frozen, sessionId, { classroomsDir: path.join(root, 'classrooms'), rejectedScenesDir: path.join(root, 'textbook-rejected-scenes'), ownsStage: async () => true });
    const guarded = guard.wrapStore(store as unknown as CourseStore), src = `/api/classroom-media/${stageId}/media/picture.png`;
    await guard.context({ stageId, order: 1, type: 'interactive', title: '观察', widgetType: 'simulation', media: [{ src, assetKey: 'picture' }] });
    goodHtml = await fs.readFile(input.revisedHtmlPath, 'utf8');
    rejected = { ...structuredClone(scene), createdAt: 12, updatedAt: 19, content: { ...scene.content, html: goodHtml.replace('</body>', '<script>window.miraNarrate = function () {};</script></body>') } };
    let rejection: any;
    try { await guarded.putScene(stageId, rejected); } catch (error: any) { expect(error.message).toBe('TEXTBOOK_SCENE_UNSAFE_AUDIO_OR_STORAGE'); rejection = error.rejection; }
    expect(rejection?.status).toBe('rejected');
    const archivePath = path.join(root, 'textbook-rejected-scenes', rejection.archiveId);
    sourceBytes = await fs.readFile(archivePath);
    await guard.context({ stageId, order: 2, type: 'interactive', title: '下一页', widgetType: 'simulation', media: [{ src, assetKey: 'picture' }] });
    later = { ...structuredClone(scene), id: 'scene-after-rejection', order: 2, title: '下一页', content: { ...scene.content, html: goodHtml } };
    await guarded.putScene(stageId, later);
    currentInput = { jobDir: input.jobDir, archivePath, archiveSha256: hash(sourceBytes), revisedHtmlPath: input.revisedHtmlPath, revisedHtmlSha256: hash(goodHtml), expectedCurrentDocumentSha256: textbookDigest(await document()), expectedCurrentCandidateSha256: (await readLedger()).sha256 };
  });
  it('prepares read-only and restores only repaired HTML while retaining exact original actions/cues and later pages', async () => {
    const before = (await document())!, ledgerBytes = await fs.readFile(ledgerFile()), history = JSON.parse(sourceBytes.toString());
    const plan = await prepareRejectedCurrentHtmlPreserveSpeechRepair(currentInput, env);
    expect(plan.schemaVersion).toBe('mira.textbook.rejected-current-html-preserve-speech-repair-plan.v1');
    expect(plan.archiveBeforeDocumentSha256).toBe(history.beforeDocumentSha256);
    expect(plan.archiveBeforeCandidateSha256).toBe(history.beforeCandidateSha256);
    expect(plan.beforeDocumentSha256).toBe(currentInput.expectedCurrentDocumentSha256);
    expect(plan.beforeDocumentSha256).not.toBe(history.beforeDocumentSha256);
    expect(plan.preservedSpeech.originalActionsSha256).toBe(hash(textbookCanonical(rejected.actions)));
    expect(plan.preservedSpeech.cueCount).toBe(1); expect(plan.derivedSpeech).toBeUndefined();
    expect(await document()).toEqual(before); expect(await fs.readFile(ledgerFile())).toEqual(ledgerBytes);
    await expect(fs.stat(repairDir(plan))).rejects.toMatchObject({ code: 'ENOENT' });
    const receipt = await runRejectedCurrentHtmlPreserveSpeechRepair(plan, plan.sha256, env), after = (await document())!;
    expect(after.scenes[0]).toEqual({ ...rejected, content: { ...rejected.content, html: goodHtml } });
    expect((after.scenes[0] as Scene).actions).toEqual(rejected.actions); expect(after.scenes[1]).toEqual(later);
    expect(after.stage).toEqual(before.stage); expect(after.outline).toEqual(before.outline);
    expect((await readLedger()).scenes[1]).toEqual(JSON.parse(ledgerBytes.toString()).scenes[0]);
    expect(receipt.schemaVersion).toBe('mira.textbook.rejected-current-html-preserve-speech-repair-receipt.v1');
    expect(receipt.providerCalls).toBe(0); expect(receipt.verification).toBe('static_only_not_play_audio_or_publication');
    expect(await runRejectedCurrentHtmlPreserveSpeechRepair(plan, plan.sha256, env)).toEqual(receipt);
    expect(await fs.readFile(currentInput.archivePath)).toEqual(sourceBytes);
  });
  it.each(['text', 'id', 'add', 'remove', 'duplicate'])('refuses any cue identity/content mutation: %s', async kind => {
    const match = goodHtml.match(/(<script type="application\/json" id="mira-narration-cues">)([\s\S]*?)(<\/script>)/)!;
    const payload = JSON.parse(match[2]);
    if (kind === 'text') payload.cues[0].text = '新加的一句声音。';
    if (kind === 'id') payload.cues[0].id = 'new-intro';
    if (kind === 'add') payload.cues.push({ id: 'new-line', text: '新加的一句声音。' });
    if (kind === 'remove') payload.cues = [];
    if (kind === 'duplicate') payload.cues.push(payload.cues[0]);
    await writeHtml(goodHtml.replace(match[0], match[1] + JSON.stringify(payload) + match[3]));
    await expect(prepareRejectedCurrentHtmlPreserveSpeechRepair(currentInput, env)).rejects.toThrow('TEXTBOOK_REPAIR_');
    expect((await document())!.scenes).toEqual([later]);
  });
  it('rejects caller speech/actions or arbitrary scene overrides and retains legacy fences/schema separation', async () => {
    await expect(prepareRejectedCurrentHtmlPreserveSpeechRepair({ ...currentInput, actions: [{ id: 'speech-intro', type: 'speech', text: '替换讲解。' }] } as CurrentHtmlPreserveSpeechRepairInput, env)).rejects.toThrow('INPUT_SHAPE');
    await expect(prepareRejectedCurrentHtmlPreserveSpeechRepair({ ...currentInput, scene: rejected } as CurrentHtmlPreserveSpeechRepairInput, env)).rejects.toThrow('INPUT_SHAPE');
    const { expectedCurrentDocumentSha256: ignoredDoc, expectedCurrentCandidateSha256: ignoredCandidate, ...legacy } = currentInput;
    await expect(prepareRejectedSceneRepair(legacy, env)).rejects.toThrow('STALE_BEFORE');
    await expect(prepareRejectedSceneRepair(currentInput, env)).rejects.toThrow('INPUT_SHAPE');
    await expect(prepareRejectedCurrentHtmlPreserveSpeechRepair(legacy as CurrentHtmlPreserveSpeechRepairInput, env)).rejects.toThrow('INPUT_SHAPE');
    await expect(prepareRejectedCurrentHtmlPreserveSpeechRepair({ ...currentInput, expectedCurrentCandidateSha256: 'bad' }, env)).rejects.toThrow('CURRENT_SNAPSHOT_SHA');
    const plan = await prepareRejectedCurrentHtmlPreserveSpeechRepair(currentInput, env);
    await expect(runRejectedSceneRepair(plan, plan.sha256, env)).rejects.toThrow('PLAN_APPROVAL_SHA');
    await expect(runRejectedCurrentSlideRepair(plan, plan.sha256, env)).rejects.toThrow('PLAN_APPROVAL_SHA');
    await expect(runRejectedCurrentHtmlPreserveSpeechRepair(plan, '0'.repeat(64), env)).rejects.toThrow('PLAN_APPROVAL_SHA');
  });
  it.each(['document', 'candidate', 'page', 'running', 'owner'])('retains exact current state and authority for %s', async kind => {
    const plan = await prepareRejectedCurrentHtmlPreserveSpeechRepair(currentInput, env);
    if (kind === 'document') await store.saveDocument({ ...(await document())!, stage: { ...(await document())!.stage, name: 'Changed stage' } });
    if (kind === 'candidate') { const { sha256: ignored, ...body } = await readLedger(); body.changed = true; await fs.writeFile(ledgerFile(), JSON.stringify({ ...body, sha256: textbookDigest(body) })); }
    if (kind === 'page') await store.putScene(stageId, { ...later, id: 'conflict', order: 1 });
    if (kind === 'running') await sql("UPDATE agent_sessions SET status='running'");
    if (kind === 'owner') await sql("UPDATE stage_meta SET owner_id='foreign'");
    const before = await document(), bytes = await fs.readFile(ledgerFile());
    await expect(runRejectedCurrentHtmlPreserveSpeechRepair(plan, plan.sha256, env)).rejects.toThrow();
    expect(await document()).toEqual(before); expect(await fs.readFile(ledgerFile())).toEqual(bytes);
    await expect(fs.stat(repairDir(plan))).rejects.toMatchObject({ code: 'ENOENT' });
  });
  it('still refuses unsafe HTML, unchanged HTML, mismatched file bytes and modified archive speech', async () => {
    await writeHtml(goodHtml.replace('</body>', '<script>window.miraNarrate = function () {return false;};</script></body>'));
    await expect(prepareRejectedCurrentHtmlPreserveSpeechRepair(currentInput, env)).rejects.toThrow('UNSAFE_AUDIO_OR_STORAGE');
    await writeHtml(rejected.content.html);
    await expect(prepareRejectedCurrentHtmlPreserveSpeechRepair(currentInput, env)).rejects.toThrow('NO_CHANGE');
    await writeHtml(goodHtml); const plan = await prepareRejectedCurrentHtmlPreserveSpeechRepair(currentInput, env);
    await fs.appendFile(currentInput.revisedHtmlPath, ' ');
    await expect(runRejectedCurrentHtmlPreserveSpeechRepair(plan, plan.sha256, env)).rejects.toThrow('HTML_SHA');
    await writeHtml(goodHtml);
    const changedArchive = JSON.parse(sourceBytes.toString()), changedScene = JSON.parse(changedArchive.sceneCanonicalJson);
    changedScene.actions[0].text = '试图替换原语音。'; changedArchive.sceneCanonicalJson = textbookCanonical(changedScene);
    await fs.writeFile(currentInput.archivePath, JSON.stringify(changedArchive));
    await expect(prepareRejectedCurrentHtmlPreserveSpeechRepair(currentInput, env)).rejects.toThrow('ARCHIVE_SHA');
  });
});

// 0245: explicit one-sentence review; legacy frozen and derived modes retain their original fences.
import {
  prepareRejectedReviewedFrozenSpeechRepair, runRejectedReviewedFrozenSpeechRepair,
  type ReviewedFrozenSpeechRepairInput,
} from '@/lib/server/mira-textbook-rejected-scene-repair';

describe('reviewed single unplanned speech removal before frozen recovery', () => {
  let reviewedInput: ReviewedFrozenSpeechRepairInput, rejected: any, later: any;
  const lines = Array.from({ length: 27 }, (_, i) => `第${i + 1}个观察动作已经完成。`);
  const extra = { id: 'unplanned-speech', type: 'speech', text: '这是一句未列入冻结稿的额外引导。' };
  const repairDir = (plan: any) => path.join(root, 'textbook-rejected-reviewed-frozen-speech-repairs', hash(sessionId), stageId, plan.sha256);
  const rearchive = async () => {
    const r = await archiveRejectedTextbookScene({ root: path.join(root, 'textbook-rejected-scenes'), sessionId, stageId,
      sceneCanonicalJson: textbookCanonical(rejected), contractSha256: frozen.sha256,
      beforeDocumentSha256: textbookDigest(await document()), beforeCandidateSha256: (await readLedger()).sha256,
      code: 'TEXTBOOK_SCENE_CUE_SPEECH_MISMATCH', diagnostics: { fixture: 'explicit-reviewed-single-removal' } });
    reviewedInput.archivePath = path.join(root, 'textbook-rejected-scenes', r.archiveId!);
    reviewedInput.archiveSha256 = r.archiveSha256!;
  };
  beforeEach(async () => {
    const speechPlan = lines.map((text, i) => ({ actionId: `frozen-${i + 1}`, text }));
    const cueSpeechMap = speechPlan.map((p, i) => ({ cueId: `cue-${i + 1}`, ...p }));
    frozen.contract.pagePlan = [
      { page: 1, title: '观察', type: 'interactive', widgetType: 'simulation', move: '听音操作', speechPlan, cueSpeechMap },
      { page: 2, title: '后续页', type: 'interactive', widgetType: 'simulation', move: '观察后续图画' },
    ];
    frozen.sha256 = textbookDigest(frozen.contract);
    await sql('UPDATE agent_sessions SET prompt=$1', [prompt()]);
    await fs.writeFile(path.join(input.jobDir, 'frozen.json'), JSON.stringify({ sceneContract: frozen }));
    await fs.rm(ledgerFile());
    const src = `/api/classroom-media/${stageId}/media/picture.png`;
    const guard = createTextbookAuthoringGuard(frozen, sessionId, { classroomsDir: path.join(root, 'classrooms'),
      rejectedScenesDir: path.join(root, 'textbook-rejected-scenes'), ownsStage: async () => true });
    const guarded = guard.wrapStore(store as unknown as CourseStore);
    await guard.context({ stageId, order: 1, type: 'interactive', title: '观察', widgetType: 'simulation', media: [{ src, assetKey: 'picture' }] });
    const html = `<html><head><meta name="mira-responsive-activity" content="low-reading-v1"></head><body><img src="${src}"><script type="application/json" id="mira-narration-cues">${JSON.stringify({ schemaVersion: 'mira.interactive.narration-cues.v1', cues: cueSpeechMap.map(c => ({ id: c.cueId, text: c.text })) })}</script><script>document.querySelector('img').onclick=()=>window.miraNarrate('cue-1');</script></body></html>`;
    rejected = { ...scene, createdAt: 11, updatedAt: 23, content: { ...scene.content, html }, actions: [
      { id: 'original-highlight', type: 'widget_highlight', target: 'first-picture' }, structuredClone(extra),
      { id: 'original-first', type: 'speech', text: lines[0] },
      { id: 'original-annotation', type: 'widget_annotation', target: 'second-picture', content: '再看看当前图形' },
      { id: 'original-second', type: 'speech', text: lines[1] },
    ] };
    let rejection: any;
    try { await guarded.putScene(stageId, rejected); } catch (error: any) {
      expect(error.message).toBe('TEXTBOOK_SCENE_CUE_SPEECH_MISMATCH'); rejection = error.rejection;
    }
    expect(rejection?.status).toBe('rejected');
    await guard.context({ stageId, order: 2, type: 'interactive', title: '后续页', widgetType: 'simulation', media: [{ src, assetKey: 'picture' }] });
    const laterHtml = html.replace(JSON.stringify({ schemaVersion: 'mira.interactive.narration-cues.v1', cues: cueSpeechMap.map(c => ({ id: c.cueId, text: c.text })) }), JSON.stringify({ schemaVersion: 'mira.interactive.narration-cues.v1', cues: [{ id: 'later-intro', text: '看看后续图画。' }] }));
    later = { ...scene, id: 'scene-later', order: 2, title: '后续页', content: { ...scene.content, html: laterHtml }, actions: [{ id: 'later-speech', type: 'speech', text: '看看后续图画。' }] };
    await guarded.putScene(stageId, later);
    await fs.writeFile(input.revisedHtmlPath, html);
    reviewedInput = { jobDir: input.jobDir, archivePath: path.join(root, 'textbook-rejected-scenes', rejection.archiveId), archiveSha256: rejection.archiveSha256,
      revisedHtmlPath: input.revisedHtmlPath, revisedHtmlSha256: hash(html),
      expectedCurrentDocumentSha256: textbookDigest(await document()), expectedCurrentCandidateSha256: (await readLedger()).sha256,
      removeUnplannedSpeech: { actionId: extra.id, expectedTextSha256: hash(extra.text) } };
  });
  it('prepares read-only, documents exactly one removed sentence, restores all 27 lines, and replays one receipt', async () => {
    const before = (await document())!, ledgerBytes = await fs.readFile(ledgerFile()), archiveBytes = await fs.readFile(reviewedInput.archivePath);
    const plan = await prepareRejectedReviewedFrozenSpeechRepair(reviewedInput, env);
    expect(plan.schemaVersion).toBe('mira.textbook.rejected-reviewed-frozen-speech-repair-plan.v1');
    expect(plan.removedUnplannedSpeech).toEqual({ actionId: extra.id, originalIndex: 1, text: extra.text, textSha256: hash(extra.text), actionSha256: textbookDigest(extra), originalActionsSha256: textbookDigest(rejected.actions), retainedActionsSha256: textbookDigest(rejected.actions.filter((a: any) => a.id !== extra.id)) });
    expect(plan.addedFrozenSpeech).toHaveLength(25);
    expect(await document()).toEqual(before); expect(await fs.readFile(ledgerFile())).toEqual(ledgerBytes);
    await expect(fs.stat(repairDir(plan))).rejects.toMatchObject({ code: 'ENOENT' });
    const receipt = await runRejectedReviewedFrozenSpeechRepair(plan, plan.sha256, env), after = (await document())!;
    const restored: any = after.scenes.find(s => s.id === rejected.id);
    expect(restored.actions.filter((a: any) => a.type === 'speech').map((a: any) => a.text)).toEqual(lines);
    expect(restored.actions.filter((a: any) => rejected.actions.some((prior: any) => prior.id === a.id))).toEqual(rejected.actions.filter((a: any) => a.id !== extra.id));
    expect({ ...restored, actions: rejected.actions }).toEqual(rejected);
    expect(after.scenes.find(s => s.id === later.id)).toEqual(later); expect(after.stage).toEqual(before.stage); expect(after.outline).toEqual(before.outline);
    expect(receipt.providerCalls).toBe(0); expect(receipt.verification).toBe('static_only_not_play_audio_or_publication');
    expect(receipt.schemaVersion).toBe('mira.textbook.rejected-reviewed-frozen-speech-repair-receipt.v1');
    expect(await runRejectedReviewedFrozenSpeechRepair(plan, plan.sha256, env)).toEqual(receipt);
    expect(await fs.readFile(reviewedInput.archivePath)).toEqual(archiveBytes);
  });
  it.each(['missing', 'array', 'extra-field', 'wrong-id', 'invalid-hash', 'changed-text-hash', 'non-speech', 'frozen-speech', 'duplicate-id', 'two-unplanned', 'unplanned-payload'])('rejects invalid explicit deletion %s without writes', async kind => {
    const v: any = structuredClone(reviewedInput);
    if (kind === 'missing') delete v.removeUnplannedSpeech;
    if (kind === 'array') v.removeUnplannedSpeech = [v.removeUnplannedSpeech];
    if (kind === 'extra-field') v.removeUnplannedSpeech.reason = 'extra';
    if (kind === 'wrong-id') v.removeUnplannedSpeech.actionId = 'missing';
    if (kind === 'invalid-hash') v.removeUnplannedSpeech.expectedTextSha256 = 'invalid';
    if (kind === 'changed-text-hash') v.removeUnplannedSpeech.expectedTextSha256 = '0'.repeat(64);
    if (kind === 'non-speech') { v.removeUnplannedSpeech.actionId = 'original-highlight'; v.removeUnplannedSpeech.expectedTextSha256 = hash(''); }
    if (kind === 'frozen-speech') { v.removeUnplannedSpeech.actionId = 'original-first'; v.removeUnplannedSpeech.expectedTextSha256 = hash(lines[0]); }
    if (kind === 'duplicate-id') rejected.actions.push(structuredClone(extra));
    if (kind === 'two-unplanned') rejected.actions.push({ id: 'second-unplanned', type: 'speech', text: '另一句也未列入冻结计划。' });
    if (kind === 'unplanned-payload') rejected.actions[1].unexpected = 'cannot-hide';
    if (['duplicate-id', 'two-unplanned', 'unplanned-payload'].includes(kind)) { await rearchive(); v.archivePath = reviewedInput.archivePath; v.archiveSha256 = reviewedInput.archiveSha256; }
    const before = await document(), bytes = await fs.readFile(ledgerFile());
    await expect(prepareRejectedReviewedFrozenSpeechRepair(v, env)).rejects.toThrow('TEXTBOOK_REPAIR_');
    expect(await document()).toEqual(before); expect(await fs.readFile(ledgerFile())).toEqual(bytes);
  });
  it.each(['audioId', 'audioUrl', 'audioMetadata'])('cannot hide a removed %s binding, even a null value', async key => {
    rejected.actions[1][key] = null; await rearchive();
    await expect(prepareRejectedReviewedFrozenSpeechRepair(reviewedInput, env)).rejects.toThrow('FROZEN_SPEECH_AUDIO_PRESENT');
  });
  it('cannot delete a frozen action identity even when its archived text is unplanned', async () => {
    rejected.actions[1].id = 'frozen-3';
    reviewedInput.removeUnplannedSpeech.actionId = 'frozen-3';
    await rearchive();
    await expect(prepareRejectedReviewedFrozenSpeechRepair(reviewedInput, env)).rejects.toThrow('REVIEWED_SPEECH_REMOVAL_FROZEN_ID');
  });
  it('requires the remaining speech to stay a nonempty ordered frozen subset', async () => {
    [rejected.actions[2], rejected.actions[4]] = [rejected.actions[4], rejected.actions[2]];
    await rearchive(); await expect(prepareRejectedReviewedFrozenSpeechRepair(reviewedInput, env)).rejects.toThrow('FROZEN_SPEECH_NOT_ORDERED_SUBSET');
  });
  it.each(['document', 'candidate'])('requires current %s SHA in prepare and revalidates it in run', async kind => {
    const key = kind === 'document' ? 'expectedCurrentDocumentSha256' : 'expectedCurrentCandidateSha256';
    await expect(prepareRejectedReviewedFrozenSpeechRepair({ ...reviewedInput, [key]: '0'.repeat(64) }, env)).rejects.toThrow('STALE_BEFORE');
    const plan = await prepareRejectedReviewedFrozenSpeechRepair(reviewedInput, env);
    if (kind === 'document') await store.saveDocument({ ...(await document())!, stage: { ...(await document())!.stage, name: 'Changed' } });
    else { const { sha256: _sha, ...body } = await readLedger(); body.changed = true; await fs.writeFile(ledgerFile(), JSON.stringify({ ...body, sha256: textbookDigest(body) })); }
    await expect(runRejectedReviewedFrozenSpeechRepair(plan, plan.sha256, env)).rejects.toThrow('STALE_BEFORE');
  });
  it.each(['running', 'lease', 'owner', 'stage-owner'])('requires terminal owned session without lease after %s changes', async kind => {
    const plan = await prepareRejectedReviewedFrozenSpeechRepair(reviewedInput, env), bytes = await fs.readFile(ledgerFile());
    if (kind === 'running') await sql("UPDATE agent_sessions SET status='running'");
    if (kind === 'lease') await sql("UPDATE agent_sessions SET lease_worker_id='worker'");
    if (kind === 'owner') await sql("UPDATE agent_sessions SET owner_id='foreign'");
    if (kind === 'stage-owner') await sql("UPDATE stage_meta SET owner_id='foreign'");
    await expect(runRejectedReviewedFrozenSpeechRepair(plan, plan.sha256, env)).rejects.toThrow();
    expect(await fs.readFile(ledgerFile())).toEqual(bytes); await expect(fs.stat(repairDir(plan))).rejects.toMatchObject({ code: 'ENOENT' });
  });
  it('rejects running session in read-only prepare too', async () => {
    await sql("UPDATE agent_sessions SET status='running'");
    await expect(prepareRejectedReviewedFrozenSpeechRepair(reviewedInput, env)).rejects.toThrow('SESSION_NOT_TERMINAL_OWNED');
  });
  it('keeps old modes unchanged and requires exact approved plan and evidence', async () => {
    const { removeUnplannedSpeech: _removed, ...oldInput } = reviewedInput;
    await expect(prepareRejectedFrozenSpeechRepair(oldInput, env)).rejects.toThrow('FROZEN_SPEECH_NOT_ORDERED_SUBSET');
    await expect(prepareRejectedReviewedFrozenSpeechRepair(oldInput as ReviewedFrozenSpeechRepairInput, env)).rejects.toThrow('INPUT_SHAPE');
    const plan = await prepareRejectedReviewedFrozenSpeechRepair(reviewedInput, env);
    await expect(runRejectedFrozenSpeechRepair(plan, plan.sha256, env)).rejects.toThrow('PLAN_APPROVAL_SHA');
    await expect(runRejectedReviewedFrozenSpeechRepair(plan, '0'.repeat(64), env)).rejects.toThrow('PLAN_APPROVAL_SHA');
    const changed = structuredClone(plan); changed.removedUnplannedSpeech.text = 'forged';
    await expect(runRejectedReviewedFrozenSpeechRepair(changed, changed.sha256, env)).rejects.toThrow('SEAL_INVALID');
    const { sha256: _seal, ...body } = changed; const resealed = { ...body, sha256: textbookDigest(body) };
    await expect(runRejectedReviewedFrozenSpeechRepair(resealed, resealed.sha256, env)).rejects.toThrow('PLAN_STALE');
  });
  it('still enforces HTML cue equality, physical image bytes and archive SHA', async () => {
    const good = await fs.readFile(reviewedInput.revisedHtmlPath, 'utf8');
    const bad = good.replace('第27个观察动作已经完成。', '不是冻结的教师原文。');
    await fs.writeFile(reviewedInput.revisedHtmlPath, bad); reviewedInput.revisedHtmlSha256 = hash(bad);
    await expect(prepareRejectedReviewedFrozenSpeechRepair(reviewedInput, env)).rejects.toThrow('CUE_SPEECH_MISMATCH');
    await fs.writeFile(reviewedInput.revisedHtmlPath, good); reviewedInput.revisedHtmlSha256 = hash(good);
    const plan = await prepareRejectedReviewedFrozenSpeechRepair(reviewedInput, env);
    await sharp({ create: { width: 64, height: 64, channels: 3, background: '#0000ff' } }).png().toFile(path.join(root, 'classrooms', stageId, 'media', 'picture.png'));
    await expect(runRejectedReviewedFrozenSpeechRepair(plan, plan.sha256, env)).rejects.toThrow('IMAGE_BYTES_CHANGED');
    await fs.appendFile(reviewedInput.archivePath, ' ');
    await expect(prepareRejectedReviewedFrozenSpeechRepair(reviewedInput, env)).rejects.toThrow('ARCHIVE_SHA');
  });
  it('recovers ledger-write DB rollback through the exact immutable intent', async () => {
    const plan = await prepareRejectedReviewedFrozenSpeechRepair(reviewedInput, env), query = pool.query; let failed = false;
    pool.query = async (text, args) => { if (text === 'COMMIT' && !failed) { failed = true; throw new Error('reviewed speech commit interrupted'); } return query(text, args); };
    await expect(runRejectedReviewedFrozenSpeechRepair(plan, plan.sha256, env)).rejects.toThrow('reviewed speech commit interrupted'); pool.query = query;
    expect((await document())!.scenes).toEqual([later]); expect((await readLedger()).sha256).toBe(plan.afterCandidateSha256);
    const receipt = await runRejectedReviewedFrozenSpeechRepair(plan, plan.sha256, env);
    expect(receipt.documentSha256).toBe(plan.afterDocumentSha256);
  });
});

describe('missing frozen quiz with first local deterministic PNG bindings', () => {
  let request: MissingLockedQuizInput;
  const directory = (plan: Record<string, unknown>) => path.join(root, 'textbook-missing-locked-quiz-repairs', hash(sessionId), stageId, String(plan.sha256));
  beforeEach(async () => {
    frozen.contract.pagePlan.push({ page: 2, title: '找整卡', type: 'quiz', move: '听音选图', questionIds: ['q-one'], narrationGuidance: [] });
    frozen.contract.lockedAssessments = [{ id: 'q-one', page: 2, type: 'single', question: '听老师读声母：sh。请找出对应的整张卡。', choices: [
      { label: '第一张图', value: 'A', asset: 'glyph-ch' }, { label: '第二张图', value: 'B', asset: 'glyph-sh' }, { label: '第三张图', value: 'C', asset: 'glyph-zh' },
    ], answer: 'B', points: 10, analysis: '对应整卡是sh。' }];
    frozen.sha256 = textbookDigest(frozen.contract);
    await sql('UPDATE agent_sessions SET prompt=$1', [prompt()]);
    await fs.writeFile(path.join(input.jobDir, 'frozen.json'), JSON.stringify({ sceneContract: frozen }));
    await fs.rm(ledgerFile());
    const guard = createTextbookAuthoringGuard(frozen, sessionId, { classroomsDir: path.join(root, 'classrooms') });
    const guarded = guard.wrapStore(store as unknown as CourseStore);
    await guard.context({ stageId, order: 1, type: 'interactive', title: '观察', widgetType: 'simulation', media: [{ src: `/api/classroom-media/${stageId}/media/picture.png`, assetKey: 'picture' }] });
    await guarded.putScene(stageId, { ...scene, content: { ...scene.content, html: await fs.readFile(input.revisedHtmlPath, 'utf8') } });
    const assets: MissingLockedQuizInput['assets'] = [];
    for (const [i, key] of ['glyph-ch', 'glyph-sh', 'glyph-zh'].entries()) {
      const file = path.join(root, 'classrooms', stageId, 'media', key + '.png');
      await sharp({ create: { width: 64, height: 64, channels: 3, background: ['red', 'green', 'blue'][i] } }).png().toFile(file);
      assets.push({ assetKey: key, src: `/api/classroom-media/${stageId}/media/${key}.png`, sha256: hash(await fs.readFile(file)), width: 64, height: 64 });
    }
    request = { jobDir: input.jobDir, stageId, page: 2, assets,
      expectedCurrentDocumentSha256: textbookDigest(await document()), expectedCurrentCandidateSha256: (await readLedger()).sha256 };
  });
  it('prepares without writes, reconstructs exact frozen quiz, archives originals and replays idempotently', async () => {
    const before = (await document())!, beforeLedger = await readLedger();
    const plan = await prepareMissingLockedQuiz(request, env);
    expect(await document()).toEqual(before); expect(await readLedger()).toEqual(beforeLedger);
    await expect(fs.stat(directory(plan))).rejects.toMatchObject({ code: 'ENOENT' });
    const result = await runMissingLockedQuiz(plan, plan.sha256, env), after = (await document())!;
    expect(after.scenes[0]).toEqual(before.scenes[0]); expect(after.stage).toEqual(before.stage); expect(after.outline).toEqual(before.outline);
    expect(after.scenes[1].order).toBe(2); expect((after.scenes[1] as Scene).actions).toMatchObject([{ type: 'speech', text: frozen.contract.lockedAssessments[0].question }]);
    expect(((after.scenes[1] as Scene).content as { questions: unknown[] }).questions[0]).toMatchObject({ id: 'q-one', answer: ['B'], points: 10, question: frozen.contract.lockedAssessments[0].question });
    const ledger = await readLedger();
    expect(ledger.bindingHistory).toEqual(beforeLedger.bindingHistory);
    expect(ledger.assetBindings.slice(1)).toMatchObject(request.assets.map(a => ({ ...a, bindingVersion: 1 })));
    for (const binding of ledger.assetBindings) expect(Object.keys(binding).sort()).toEqual(['assetKey', 'bindingVersion', 'height', 'sha256', 'src', 'status', 'width']);
    expect(plan.assetProvenance).toBe('operator_deterministic_png');
    expect(JSON.parse(await fs.readFile(path.join(directory(plan), 'original-document.json'), 'utf8'))).toEqual(before);
    expect(JSON.parse(await fs.readFile(path.join(directory(plan), 'original-candidate.json'), 'utf8'))).toEqual(beforeLedger);
    for (const asset of request.assets) expect(hash(await fs.readFile(path.join(directory(plan), asset.sha256 + '.png')))).toBe(asset.sha256);
    expect(result.providerCalls).toBe(0); expect(result.verification).toBe('static_only_not_play_audio_or_publication');
    expect(await runMissingLockedQuiz(plan, plan.sha256, env)).toEqual(result);
    expect((await document())!.scenes).toHaveLength(2);
  });
  it.each(['owner', 'session-owner', 'running', 'lease', 'deleted', 'frozen'])('refuses changed live %s before mutation', async kind => {
    const plan = await prepareMissingLockedQuiz(request, env), before = await document(), ledger = await readLedger();
    if (kind === 'owner') await sql("UPDATE stage_meta SET owner_id='foreign'");
    if (kind === 'session-owner') await sql("UPDATE agent_sessions SET owner_id='foreign'");
    if (kind === 'running') await sql("UPDATE agent_sessions SET status='running'");
    if (kind === 'lease') await sql("UPDATE agent_sessions SET lease_worker_id='worker'");
    if (kind === 'deleted') await sql('UPDATE stage_meta SET deleted_at=now()');
    if (kind === 'frozen') await sql("UPDATE agent_sessions SET prompt='changed'");
    await expect(runMissingLockedQuiz(plan, plan.sha256, env)).rejects.toThrow('TEXTBOOK_REPAIR_');
    expect((await sql('SELECT id FROM document_scenes')).rows).toHaveLength(before!.scenes.length); expect(await readLedger()).toEqual(ledger);
  });
  it('refuses stale documents, arbitrary scenes, rebinding keys and wrong approval', async () => {
    const plan = await prepareMissingLockedQuiz(request, env), before = (await document())!;
    await expect(runMissingLockedQuiz(plan, '0'.repeat(64), env)).rejects.toThrow('PLAN_APPROVAL_SHA');
    await expect(prepareMissingLockedQuiz({ ...request, scene: {} } as unknown as MissingLockedQuizInput, env)).rejects.toThrow('INPUT_SHAPE');
    await expect(prepareMissingLockedQuiz({ ...request, page: 1 }, env)).rejects.toThrow('MISSING_QUIZ_FROZEN_PAGE');
    await expect(prepareMissingLockedQuiz({ ...request, assets: [{ ...request.assets[0], assetKey: 'picture' }, ...request.assets.slice(1)] }, env)).rejects.toThrow('ASSET_SCOPE');
    await store.saveDocument({ ...before, stage: { ...before.stage, name: 'changed' } });
    await expect(runMissingLockedQuiz(plan, plan.sha256, env)).rejects.toThrow('DOCUMENT_CHANGED');
  });
  it('checks actual PNG bytes, dimensions, file identity and unique choice images', async () => {
    const plan = await prepareMissingLockedQuiz(request, env);
    await expect(prepareMissingLockedQuiz({ ...request, assets: [{ ...request.assets[0], width: 65 }, ...request.assets.slice(1)] }, env)).rejects.toThrow('PNG_FORMAT');
    const file = path.join(root, 'classrooms', stageId, 'media', 'glyph-ch.png');
    await fs.appendFile(file, 'changed');
    await expect(runMissingLockedQuiz(plan, plan.sha256, env)).rejects.toThrow('PNG_SHA');
    const saved = file + '.original'; await fs.rename(file, saved); await fs.symlink(saved, file);
    await expect(prepareMissingLockedQuiz(request, env)).rejects.toThrow('SYMLINK_REFUSED');
    expect((await document())!.scenes).toHaveLength(1);
  });
  it('recovers a transaction rollback after candidate persistence without duplicating bindings', async () => {
    const plan = await prepareMissingLockedQuiz(request, env), before = await document();
    const query = pool.query; let failed = false;
    pool.query = async (text, args) => { if (text === 'COMMIT' && !failed) { failed = true; throw new Error('missing quiz commit interrupted'); } return query(text, args); };
    await expect(runMissingLockedQuiz(plan, plan.sha256, env)).rejects.toThrow('missing quiz commit interrupted');
    pool.query = query; expect(await document()).toEqual(before); expect((await readLedger()).sha256).toBe(plan.afterCandidateSha256);
    await runMissingLockedQuiz(plan, plan.sha256, env);
    expect((await document())!.scenes).toHaveLength(2); expect((await readLedger()).assetBindings).toHaveLength(4);
  });
  it('recovers a missing receipt after commit, retaining the same original candidate', async () => {
    const plan = await prepareMissingLockedQuiz(request, env), original = await readLedger(), open = fs.open.bind(fs); let failed = false;
    vi.spyOn(fs, 'open').mockImplementation(async (...args: Parameters<typeof fs.open>) => { if (String(args[0]).endsWith('/receipt.json') && !failed) { failed = true; throw new Error('missing quiz receipt interrupted'); } return open(...args); });
    await expect(runMissingLockedQuiz(plan, plan.sha256, env)).rejects.toThrow('missing quiz receipt interrupted');
    expect((await document())!.scenes).toHaveLength(2);
    await runMissingLockedQuiz(plan, plan.sha256, env);
    expect(JSON.parse(await fs.readFile(path.join(directory(plan), 'original-candidate.json'), 'utf8'))).toEqual(original);
  });
});
