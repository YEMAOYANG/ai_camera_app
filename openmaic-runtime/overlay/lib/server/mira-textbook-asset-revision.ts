/** Explicit local image revision. No HTTP entry point, provider, audio or publication. */
import { createHash, randomUUID } from 'node:crypto';
import { constants, promises as fs } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { parse, type DefaultTreeAdapterMap } from 'parse5';
import { validateScene } from '@openmaic/dsl';
import { PgDocumentStore, type Queryable } from '@openmaic/storage/document/pg';
import { validateAppStage } from '@/lib/document-store/validators';
import { createOwnerBoundDocumentStore, type TransactionSource } from '@/lib/persistence/owner-bound-document-store';
import { resolveRequestOwner } from './identity/resolve';
import type { CourseDocument, CourseStore } from './agent-runtime/course-tools';
import { assertTextbookScene, textbookCanonical, textbookDigest, textbookContractFromFrozenFile, textbookContractFromPrompt } from './mira-textbook-scene-contract';

type Json = Record<string, any>;
const hash = (bytes: string | Buffer) => createHash('sha256').update(bytes).digest('hex');
const check = (value: unknown, code: string): void => { if (!value) throw new Error(`TEXTBOOK_ASSET_REVISION_${code}`); };
const hex = (v: unknown): v is string => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
const object = (v: unknown): v is Json => !!v && typeof v === 'object' && !Array.isArray(v);
const keys = (v: unknown, fields: string[]) => object(v) && Object.keys(v).sort().join(',') === [...fields].sort().join(',');
const seal = (v: Json): Json => ({ ...v, sha256: textbookDigest(v) });
function unseal(v: Json): Json { const { sha256, ...body } = v; check(hex(sha256) && textbookDigest(body) === sha256, 'SEAL'); return body; }
const encoded = (v: unknown) => Buffer.from(textbookCanonical(v) + '\n');
const PLAN = 'mira.textbook.asset-revision-plan.v1';
const VERIFY = 'static_only_not_play_audio_or_publication';

export interface AssetRevisionInput {
  jobDir: string;
  stageId: string;
  expectedDocumentSha256: string;
  expectedCandidateSha256: string;
  changes: Array<{
    assetKey: string;
    expectedOldBindingSha256: string;
    expectedOldBytesSha256: string;
    newFilePath: string;
    newBytesSha256: string;
    reviewBasis: string;
    lockedQuizOptionLeaf?: {
      sceneId: string;
      questionId: string;
      optionValue: string;
      assetKey: string;
    };
  }>;
}
export interface AssetRevisionEnvironment { pool: TransactionSource; dataDir: string }

async function read(file: string): Promise<Buffer> {
  check(typeof file === 'string' && path.isAbsolute(file), 'ABSOLUTE_PATH');
  const exact = path.resolve(file);
  check(await fs.realpath(exact) === exact, 'SYMLINK');
  const handle = await fs.open(exact, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const stat = await handle.stat();
    check(stat.isFile() && stat.size <= 64 * 1024 * 1024, 'FILE_SIZE');
    return await handle.readFile();
  } finally { await handle.close(); }
}
async function directory(dir: string) {
  let current = path.parse(dir).root;
  for (const part of dir.slice(current.length).split(path.sep)) {
    current = path.join(current, part);
    try { await fs.mkdir(current, { mode: 0o700 }); } catch (e: any) { if (e.code !== 'EEXIST') throw e; }
    const s = await fs.lstat(current); check(s.isDirectory() && !s.isSymbolicLink(), 'DIRECTORY');
  }
}
async function immutable(file: string, bytes: Buffer) {
  await directory(path.dirname(file));
  try {
    const fd = await fs.open(file, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
    try { await fd.writeFile(bytes); await fd.sync(); } finally { await fd.close(); }
  } catch (e: any) { if (e.code !== 'EEXIST') throw e; check((await read(file)).equals(bytes), 'IMMUTABLE_COLLISION'); }
}
async function image(bytes: Buffer) {
  check(bytes.length > 0 && bytes.length <= 32 * 1024 * 1024, 'IMAGE_SIZE');
  const decoded = sharp(bytes, { limitInputPixels: 40_000_000 });
  const meta = await decoded.metadata();
  check(['png', 'jpeg', 'webp'].includes(meta.format ?? '') && meta.width && meta.height && (!meta.pages || meta.pages === 1), 'IMAGE_FORMAT');
  await decoded.stats(); // Decode, rather than accepting a truncated image header.
  return { sha256: hash(bytes), width: meta.width!, height: meta.height!, extension: meta.format === 'jpeg' ? 'jpg' : meta.format! };
}
function mediaFile(dataDir: string, stageId: string, src: string) {
  const prefix = `/api/classroom-media/${stageId}/media/`;
  check(typeof src === 'string' && src.startsWith(prefix) && /^[A-Za-z0-9_.-]+\.(?:png|jpg|jpeg|webp)$/.test(src.slice(prefix.length)), 'MEDIA_SOURCE');
  return path.join(dataDir, 'classrooms', stageId, 'media', src.slice(prefix.length));
}
async function inputs(input: AssetRevisionInput, env: AssetRevisionEnvironment) {
  check(keys(input, ['jobDir', 'stageId', 'expectedDocumentSha256', 'expectedCandidateSha256', 'changes']), 'INPUT');
  check(typeof input.stageId === 'string' && /^[A-Za-z0-9_-]{1,160}$/.test(input.stageId) && hex(input.expectedDocumentSha256) && hex(input.expectedCandidateSha256), 'INPUT_ID');
  check(typeof input.jobDir === 'string' && path.isAbsolute(input.jobDir) && Array.isArray(input.changes) && input.changes.length > 0 && input.changes.length <= 8, 'INPUT_CHANGES');
  check(new Set(input.changes.map(c => c.assetKey)).size === input.changes.length, 'DUPLICATE_KEY');
  const dataDir = await fs.realpath(env.dataDir), job = path.resolve(input.jobDir);
  const cookies = (await read(path.join(job, 'owner.cookies'))).toString();
  const owners = cookies.split(/\r?\n/).map(l => l.replace(/^#HttpOnly_/, '')).filter(l => l && !l.startsWith('#')).map(l => l.split('\t')).filter(p => p.length === 7 && p[5] === 'anonymous_id').map(p => p[6]);
  check(owners.length === 1 && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(owners[0]), 'OWNER_COOKIE');
  const ownerOutcome = await resolveRequestOwner({ headers: new Headers({ cookie: `anonymous_id=${owners[0]}` }) });
  if (!ownerOutcome.ok || ownerOutcome.principal.assurance === 'minted') {
    throw new Error('TEXTBOOK_ASSET_REVISION_OWNER_COOKIE');
  }
  const ownerId = ownerOutcome.principal.ownerId;
  const ownerFingerprint = hash(owners[0]);
  const state = JSON.parse((await read(path.join(job, 'state.json'))).toString());
  const dispatch = JSON.parse((await read(path.join(job, 'dispatch.json'))).toString());
  const frozenFile = JSON.parse((await read(path.join(job, 'frozen.json'))).toString());
  check(typeof state.sessionId === 'string' && state.sessionId.length > 0 && dispatch.ownerFingerprint === ownerFingerprint, 'JOB_BINDING');
  const frozen = textbookContractFromFrozenFile(frozenFile);
  const replacements = [];
  for (const c of input.changes) {
    const fields = ['assetKey', 'expectedOldBindingSha256', 'expectedOldBytesSha256', 'newFilePath', 'newBytesSha256', 'reviewBasis', ...(c.lockedQuizOptionLeaf ? ['lockedQuizOptionLeaf'] : [])];
    check(keys(c, fields) && typeof c.assetKey === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}$/.test(c.assetKey) && [c.expectedOldBindingSha256, c.expectedOldBytesSha256, c.newBytesSha256].every(hex) && typeof c.reviewBasis === 'string' && c.reviewBasis.trim().length > 0 && c.reviewBasis.length <= 4000, 'CHANGE');
    if (c.lockedQuizOptionLeaf) {
      const leaf = c.lockedQuizOptionLeaf;
      check(keys(leaf, ['sceneId', 'questionId', 'optionValue', 'assetKey']) && leaf.assetKey === c.assetKey && [leaf.sceneId, leaf.questionId, leaf.optionValue].every(v => typeof v === 'string' && v.length > 0 && v.length <= 160), 'LOCKED_LEAF');
    }
    const bytes = await read(c.newFilePath), meta = await image(bytes);
    check(meta.sha256 === c.newBytesSha256 && meta.sha256 !== c.expectedOldBytesSha256, 'NEW_BYTES');
    const src = `/api/classroom-media/${input.stageId}/media/revised-${meta.sha256}.${meta.extension}`;
    replacements.push({ input: c, bytes, meta, src });
  }
  return { dataDir, ownerId, ownerFingerprint, sessionId: state.sessionId as string, stageId: input.stageId, frozen, replacements, candidatePath: path.join(dataDir, 'classrooms', input.stageId, 'textbook-authoring-candidate.json') };
}
type State = Awaited<ReturnType<typeof inputs>>;
async function transaction<T>(env: AssetRevisionEnvironment, readOnly: boolean, body: (q: Queryable, pool: TransactionSource) => Promise<T>): Promise<T> {
  const client = await env.pool.connect();
  const q: Queryable = { query: async <R extends Record<string, unknown>>(sql: string, args?: unknown[]) => {
    if (readOnly) { check(/^\s*SELECT\b/i.test(sql), 'READ_ONLY'); sql = sql.replace(/\s+FOR SHARE\s*$/i, ''); }
    return { rows: (await client.query(sql, args)).rows as R[] };
  } };
  let serial = 0;
  const nested: TransactionSource = { connect: async () => {
    let savepoint: string | undefined;
    return { release() {}, query: async (sql, args) => {
      if (sql.startsWith('BEGIN')) { check(!savepoint, 'TRANSACTION'); savepoint = `asset_revision_${++serial}`; return client.query(`SAVEPOINT ${savepoint}`); }
      if (sql === 'COMMIT' || sql === 'ROLLBACK') { check(savepoint, 'TRANSACTION'); if (sql === 'ROLLBACK') await client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`); const r = await client.query(`RELEASE SAVEPOINT ${savepoint}`); savepoint = undefined; return r; }
      return client.query(sql, args);
    } };
  } };
  try {
    await client.query(readOnly ? 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY' : 'BEGIN');
    const result = await body(q, nested); await client.query('COMMIT'); return result;
  } catch (e) { await client.query('ROLLBACK'); throw e; }
  finally { client.release(); }
}
async function authority(q: Queryable, s: State, lock: boolean) {
  const row = (await q.query('SELECT owner_id,prompt,status,deleted_at,lease_worker_id FROM agent_sessions WHERE id=$1' + (lock ? ' FOR UPDATE' : ''), [s.sessionId])).rows[0];
  check(row && row.owner_id === s.ownerId && row.deleted_at === null && ['succeeded', 'failed', 'cancelled'].includes(String(row.status)) && row.lease_worker_id === null, 'SESSION_NOT_TERMINAL_OWNED');
  const meta = (await q.query('SELECT owner_id,deleted_at FROM stage_meta WHERE stage_id=$1' + (lock ? ' FOR UPDATE' : ''), [s.stageId])).rows[0];
  check(meta && meta.owner_id === s.ownerId && meta.deleted_at === null, 'STAGE_NOT_OWNED');
  const active = await q.query("SELECT id FROM agent_sessions WHERE (stage_id=$1 OR active_stage_id=$1) AND deleted_at IS NULL AND (status IN ('queued','running') OR lease_worker_id IS NOT NULL)", [s.stageId]);
  check(active.rows.length === 0, 'STAGE_ACTIVE');
  const frozen = textbookContractFromPrompt(String(row.prompt));
  check(frozen && textbookDigest(frozen) === textbookDigest(s.frozen), 'FROZEN_CHANGED');
  const doc = await new PgDocumentStore(q, { withTransaction: async fn => fn(q) }).loadDocument(s.stageId) as CourseDocument | null;
  check(doc && doc.stage.id === s.stageId && (doc.outline as Json)?.producerRef === s.sessionId, 'DOCUMENT_SESSION');
  return doc!;
}
async function candidate(s: State) { const bytes = await read(s.candidatePath), value = JSON.parse(bytes.toString()); unseal(value); return { bytes, value }; }
async function validateAssets(s: State, ledger: Json, proposed = false) {
  check(Array.isArray(ledger.assetBindings) && Array.isArray(ledger.bindingHistory), 'BINDINGS');
  const cache = new Map<string, Json>(), supplied = new Map(proposed ? s.replacements.map(r => [r.src, r]) : []);
  const asset = async (b: Json) => {
    check(keys(b, ['assetKey', 'src', 'sha256', 'width', 'height', 'bindingVersion', 'status']) && typeof b.assetKey === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}$/.test(b.assetKey) && b.status === 'author_candidate' && hex(b.sha256) && [b.width, b.height, b.bindingVersion].every(n => Number.isSafeInteger(n) && n > 0), 'BINDING');
    const file = mediaFile(s.dataDir, s.stageId, b.src);
    let actual = cache.get(b.src);
    if (!actual) { actual = supplied.get(b.src)?.meta ?? await image(await read(file)); cache.set(b.src, actual); }
    check(actual.sha256 === b.sha256 && actual.width === b.width && actual.height === b.height, 'IMAGE_BYTES_CHANGED');
  };
  const current = new Map<string, Json>();
  for (const b of ledger.assetBindings) { await asset(b); check(!current.has(b.assetKey), 'DUPLICATE_BINDING'); current.set(b.assetKey, b); }
  const chains = new Map<string, Json>();
  for (const h of ledger.bindingHistory) {
    check(keys(h, ['assetKey', 'from', 'to']), 'HISTORY'); await asset(h.from); await asset(h.to);
    check(current.has(h.assetKey) && h.from.assetKey === h.assetKey && h.to.assetKey === h.assetKey && h.to.bindingVersion === h.from.bindingVersion + 1 && (chains.has(h.assetKey) ? textbookDigest(chains.get(h.assetKey)) === textbookDigest(h.from) : h.from.bindingVersion === 1), 'HISTORY_CHAIN');
    chains.set(h.assetKey, h.to);
  }
  for (const [key, b] of current) check(chains.has(key) ? textbookDigest(chains.get(key)) === textbookDigest(b) : b.bindingVersion === 1, 'HISTORY_CURRENT');
}
function validateDocument(s: State, doc: CourseDocument, ledger: Json) {
  check(keys(ledger, ['schemaVersion', 'sessionId', 'stageId', 'frozenContract', 'status', 'verification', 'assetBindings', 'bindingHistory', 'scenes', 'sha256']) && ledger.schemaVersion === 'mira.textbook.authoring-candidate.v1' && ledger.sessionId === s.sessionId && ledger.stageId === s.stageId && textbookDigest(ledger.frozenContract) === textbookDigest(s.frozen) && ledger.status === 'author_candidate' && ledger.verification === 'static_contract_only_not_play_or_semantic_review', 'CANDIDATE_IDENTITY');
  unseal(ledger);
  check(doc.scenes.length === s.frozen.contract.pagePlan.length && Array.isArray(ledger.scenes) && doc.scenes.length === ledger.scenes.length && new Set(doc.scenes.map(p => p.id)).size === doc.scenes.length, 'COMPLETE_DOCUMENT');
  for (const [i, scene] of doc.scenes.entries()) {
    check(scene.order === i + 1 && scene.stageId === s.stageId && validateScene(scene).valid, 'SCENE_DSL');
    assertTextbookScene(scene, s.frozen, ledger.assetBindings);
    check(textbookDigest(ledger.scenes[i]) === textbookDigest({ sceneId: scene.id, order: scene.order, sha256: textbookDigest(scene), canonicalJson: textbookCanonical(scene), contractSha256: s.frozen.sha256 }), 'SCENE_LEDGER');
  }
}
/** Preserve source bytes: only quoted, literal HTML img[src] values are mutable. */
function patchHtmlImageSources(html: string, from: string, to: string) {
  const spans: { start: number; end: number }[] = [], errors: string[] = [];
  const tree = parse(html, { sourceCodeLocationInfo: true, onParseError: e => errors.push(e.code) });
  check(!errors.includes('duplicate-attribute'), 'UNSUPPORTED_DEPENDENCY');
  const visit = (node: DefaultTreeAdapterMap['node']) => {
    if ('tagName' in node) {
      if (node.tagName === 'template') return;
      const source = node.attrs.find(a => a.name === 'src');
      if (node.tagName === 'img' && node.namespaceURI === 'http://www.w3.org/1999/xhtml' && source?.value === from) {
        const loc = node.sourceCodeLocation?.attrs?.src;
        check(loc, 'UNSUPPORTED_DEPENDENCY');
        const raw = html.slice(loc!.startOffset, loc!.endOffset), match = /^src\s*=\s*(['"])([\s\S]*)\1$/i.exec(raw);
        check(match && match[2] === from, 'UNSUPPORTED_DEPENDENCY');
        const start = loc!.startOffset + raw.indexOf(match![1]) + 1;
        spans.push({ start, end: start + from.length });
      }
    }
    if ('childNodes' in node) node.childNodes.forEach(visit);
  };
  visit(tree); spans.sort((a, b) => a.start - b.start);
  // Every occurrence must be one of those exact attributes, never script,
  // style, comment, template, another attribute or a longer URL.
  let cursor = 0;
  for (const span of spans) {
    check(span.start >= cursor && !html.slice(cursor, span.start).includes(from), 'UNSUPPORTED_DEPENDENCY');
    cursor = span.end;
  }
  check(spans.length > 0 && !html.slice(cursor).includes(from), 'UNSUPPORTED_DEPENDENCY');
  let revised = html;
  for (const span of [...spans].reverse()) revised = revised.slice(0, span.start) + to + revised.slice(span.end);
  return { revised, spans };
}
function patchDocument(doc: CourseDocument, before: Json, frozen: Json, changes: Json[]) {
  const after = structuredClone(doc), dependencies: Json[] = [], allowed = new Set<string>(), htmlPaths = new Set<string>(), exactFeedbackPaths = new Set<string>();
  for (const [i, scene] of doc.scenes.entries()) {
    const c = scene.content as Json, root = ['scenes', String(i), 'content'];
    if (scene.type === 'interactive' && typeof c.html === 'string') htmlPaths.add(textbookCanonical([...root, 'html']));
    if (scene.type === 'slide') c.canvas.elements.forEach((e: Json, j: number) => { if (e.type === 'image') allowed.add(textbookCanonical([...root, 'canvas', 'elements', String(j), 'src'])); });
    if (scene.type === 'quiz') c.questions.forEach((q: Json, j: number) => {
      if (q.visual?.kind === 'image') allowed.add(textbookCanonical([...root, 'questions', String(j), 'visual', 'src']));
      for (const [key, v] of Object.entries(q.optionVisuals ?? {}) as [string, Json][]) if (v.kind === 'image') allowed.add(textbookCanonical([...root, 'questions', String(j), 'optionVisuals', key, 'src']));
      for (const [key, feedback] of Object.entries(q.optionFeedback ?? {}) as [string, Json][]) {
        const visual = q.optionVisuals?.[key];
        if (visual?.kind === 'image' && textbookCanonical(feedback.visual) === textbookCanonical(visual))
          exactFeedbackPaths.add(textbookCanonical([...root, 'questions', String(j), 'optionFeedback', key, 'visual', 'src']));
      }
    });
  }
  for (const change of changes) {
    const sourceBindings = before.assetBindings.filter((b: Json) => b.src === change.from.src);
    const leaf = change.lockedQuizOptionLeaf as Json | undefined;
    if (leaf) {
      const sceneIndexes = doc.scenes.flatMap((scene, index) => scene.id === leaf.sceneId ? [index] : []);
      check(sceneIndexes.length === 1, 'LOCKED_LEAF_SCENE');
      const sceneIndex = sceneIndexes[0], scene = doc.scenes[sceneIndex];
      check(scene.type === 'quiz', 'LOCKED_LEAF_SCENE');
      const questions = (scene.content as Json).questions as Json[];
      const questionIndexes = questions.flatMap((question, index) => question.id === leaf.questionId ? [index] : []);
      check(questionIndexes.length === 1, 'LOCKED_LEAF_QUESTION');
      const questionIndex = questionIndexes[0], question = questions[questionIndex];
      const locks = frozen.contract.lockedAssessments.filter((assessment: Json) => assessment.id === leaf.questionId && assessment.page === scene.order);
      check(locks.length === 1, 'LOCKED_LEAF_FROZEN');
      const choices = locks[0].choices.filter((choice: Json) => choice.value === leaf.optionValue);
      check(choices.length === 1 && choices[0].asset === leaf.assetKey, 'LOCKED_LEAF_FROZEN');
      const visual = question.optionVisuals?.[leaf.optionValue];
      check(visual?.kind === 'image' && visual.src === change.from.src, 'LOCKED_LEAF_SOURCE');
      const targetParts = ['scenes', String(sceneIndex), 'content', 'questions', String(questionIndex), 'optionVisuals', leaf.optionValue, 'src'];
      const targetPath = textbookCanonical(targetParts);
      check(allowed.has(targetPath) && sourceBindings.some((binding: Json) => binding.assetKey === leaf.assetKey), 'LOCKED_LEAF_SOURCE');
      const targets = [{ parts: targetParts, kind: 'locked-quiz-option-image-src' }];
      const feedback = question.optionFeedback?.[leaf.optionValue];
      if (feedback !== undefined) {
        check(object(feedback) && textbookCanonical(feedback.visual) === textbookCanonical(visual), 'LOCKED_LEAF_FEEDBACK_MISMATCH');
        const parts = ['scenes', String(sceneIndex), 'content', 'questions', String(questionIndex), 'optionFeedback', leaf.optionValue, 'visual', 'src'];
        check(exactFeedbackPaths.has(textbookCanonical(parts)), 'LOCKED_LEAF_FEEDBACK_MISMATCH');
        targets.push({ parts, kind: 'locked-quiz-option-feedback-image-src' });
      }
      const targetPaths = new Set(targets.map(target => textbookCanonical(target.parts)));

      const retainedReferences: Json[] = [];
      function inspect(v: any, parts: string[]) {
        if (typeof v === 'string' && v.includes(change.from.src)) {
          const location = textbookCanonical(parts);
          if (targetPaths.has(location)) return;
          if (htmlPaths.has(location)) {
            const parsed = patchHtmlImageSources(v, change.from.src, change.from.src);
            retainedReferences.push({ path: '/' + parts.map(p => p.replace(/~/g, '~0').replace(/\//g, '~1')).join('/'), kind: 'html-img-src', occurrences: parsed.spans.length, valueSha256: hash(v) });
          } else {
            check(v === change.from.src && (allowed.has(location) || exactFeedbackPaths.has(location)), 'LOCKED_LEAF_UNSUPPORTED_REFERENCE');
            retainedReferences.push({ path: '/' + parts.map(p => p.replace(/~/g, '~0').replace(/\//g, '~1')).join('/'), kind: 'image-src', occurrences: 1, valueSha256: hash(v) });
          }
        } else if (Array.isArray(v)) v.forEach((value, i) => inspect(value, [...parts, String(i)]));
        else if (object(v)) for (const [key, value] of Object.entries(v)) inspect(value, [...parts, key]);
      }
      inspect(doc, []);
      for (const entry of targets) {
        let target: any = after;
        for (const part of entry.parts.slice(0, -1)) target = target[part];
        check(target[entry.parts.at(-1)!] === change.from.src, 'LOCKED_LEAF_SOURCE');
        target[entry.parts.at(-1)!] = change.to.src;
      }
      function atPath(root: any, pointer: string) {
        return pointer.slice(1).split('/').map(p => p.replace(/~1/g, '/').replace(/~0/g, '~')).reduce((value, part) => value[part], root);
      }
      for (const reference of retainedReferences) check(hash(atPath(after, reference.path)) === reference.valueSha256, 'LOCKED_LEAF_RETENTION');
      for (const entry of targets) dependencies.push({
        assetKey: change.assetKey,
        sceneId: scene.id,
        order: scene.order,
        path: '/' + entry.parts.map(p => p.replace(/~/g, '~0').replace(/\//g, '~1')).join('/'),
        kind: entry.kind,
        questionId: leaf.questionId,
        optionValue: leaf.optionValue,
        frozenChoiceAsset: choices[0].asset,
        sharedBindingAssetKeys: sourceBindings.map((binding: Json) => binding.assetKey).sort(),
        retainedSourceReferences: retainedReferences,
        beforeSceneSha256: textbookDigest(scene),
      });
      continue;
    }
    check(sourceBindings.length === 1, 'AMBIGUOUS_SOURCE');
    let count = 0;
    function walk(v: any, parts: string[]) {
      if (typeof v === 'string' && v.includes(change.from.src)) {
        const location = textbookCanonical(parts), isHtml = htmlPaths.has(location);
        check(isHtml || (v === change.from.src && allowed.has(location)), 'UNSUPPORTED_DEPENDENCY');
        let target: any = after; for (const part of parts.slice(0, -1)) target = target[part];
        const scene = doc.scenes[Number(parts[1])];
        const dependency: Json = { assetKey: change.assetKey, sceneId: scene.id, order: scene.order, path: '/' + parts.map(p => p.replace(/~/g, '~0').replace(/\//g, '~1')).join('/'), beforeSceneSha256: textbookDigest(scene) };
        if (isHtml) {
          // Earlier assets may already have been revised in this same HTML.
          const current = target[parts.at(-1)!];
          const { revised, spans } = patchHtmlImageSources(current, change.from.src, change.to.src);
          target[parts.at(-1)!] = revised;
          Object.assign(dependency, { kind: 'html-img-src', sourceOffsetUnit: 'utf16', sourceSpans: spans, beforeHtmlSha256: hash(current), afterHtmlSha256: hash(revised) });
        } else {
          target[parts.at(-1)!] = change.to.src;
        }
        dependencies.push(dependency); count++;
      } else if (Array.isArray(v)) v.forEach((value, i) => walk(value, [...parts, String(i)]));
      else if (object(v)) for (const [key, value] of Object.entries(v)) walk(value, [...parts, key]);
    }
    walk(doc, []); check(count > 0, 'UNUSED_ASSET');
  }
  for (const d of dependencies) d.afterSceneSha256 = textbookDigest(after.scenes.find(p => p.id === d.sceneId));
  return { after, dependencies };
}
async function describe(input: AssetRevisionInput, s: State, doc: CourseDocument, ledgerBytes: Buffer) {
  const ledger = JSON.parse(ledgerBytes.toString());
  check(textbookDigest(doc) === input.expectedDocumentSha256 && ledger.sha256 === input.expectedCandidateSha256, 'STALE_BEFORE');
  validateDocument(s, doc, ledger); await validateAssets(s, ledger);
  const changes = s.replacements.map(r => {
    const from = ledger.assetBindings.find((b: Json) => b.assetKey === r.input.assetKey);
    check(from && textbookDigest(from) === r.input.expectedOldBindingSha256 && from.sha256 === r.input.expectedOldBytesSha256, 'OLD_BINDING');
    check(!ledger.assetBindings.some((b: Json) => b.src === r.src), 'NEW_SOURCE_ALREADY_BOUND');
    return {
      assetKey: from.assetKey,
      from,
      to: { ...from, src: r.src, sha256: r.meta.sha256, width: r.meta.width, height: r.meta.height, bindingVersion: from.bindingVersion + 1 },
      ...(r.input.lockedQuizOptionLeaf ? { lockedQuizOptionLeaf: r.input.lockedQuizOptionLeaf } : {}),
    };
  });
  check(new Set(changes.map(c => c.to.src)).size === changes.length, 'DUPLICATE_NEW_SOURCE');
  const { after, dependencies } = patchDocument(doc, ledger, s.frozen, changes);
  const body = unseal(ledger);
  const afterCandidate = seal({ ...body, assetBindings: body.assetBindings.map((b: Json) => changes.find(c => c.assetKey === b.assetKey)?.to ?? b), bindingHistory: [...body.bindingHistory, ...changes.map(({ assetKey, from, to }) => ({ assetKey, from, to }))], scenes: after.scenes.map(scene => ({ sceneId: scene.id, order: scene.order, sha256: textbookDigest(scene), canonicalJson: textbookCanonical(scene), contractSha256: s.frozen.sha256 })) });
  validateDocument(s, after, afterCandidate); await validateAssets(s, afterCandidate, true);
  const plan = seal({ schemaVersion: PLAN, verification: VERIFY, input, dataDir: s.dataDir, sessionId: s.sessionId, stageId: s.stageId, ownerFingerprint: s.ownerFingerprint, contractSha256: s.frozen.sha256, beforeDocumentSha256: textbookDigest(doc), afterDocumentSha256: textbookDigest(after), beforeCandidateSha256: ledger.sha256, beforeCandidateFileSha256: hash(ledgerBytes), afterCandidateSha256: afterCandidate.sha256, afterCandidateFileSha256: hash(encoded(afterCandidate)), changes, dependencies });
  return { plan, after, afterCandidate, beforeCandidate: ledger };
}
export async function prepareTextbookAssetRevision(input: AssetRevisionInput, env: AssetRevisionEnvironment): Promise<Json> {
  const s = await inputs(input, env);
  return transaction(env, true, async q => {
    const doc = await authority(q, s, false), ledger = await candidate(s);
    const result = await describe(input, s, doc, ledger.bytes);
    check(hash((await candidate(s)).bytes) === hash(ledger.bytes), 'CANDIDATE_FENCE');
    return result.plan;
  });
}
/** Candidate rename and SQL commit are recoverable, not a cross-system atomic commit. */
export async function runTextbookAssetRevision(plan: Json, approvedPlanSha256: string, env: AssetRevisionEnvironment): Promise<Json> {
  unseal(plan); check(plan.schemaVersion === PLAN && plan.sha256 === approvedPlanSha256, 'PLAN_APPROVAL');
  const s = await inputs(plan.input, env);
  const dir = path.join(s.dataDir, 'textbook-asset-revisions', hash(s.sessionId), s.stageId, plan.sha256);
  const intent = path.join(dir, 'intent.json'), originalCandidate = path.join(dir, 'original-candidate.json'), originalDoc = path.join(dir, 'original-document.json');
  let prior = false;
  try { check((await read(intent)).equals(encoded(plan)), 'INTENT_COLLISION'); prior = true; } catch (e: any) { if (e.code !== 'ENOENT') throw e; }
  const receipt = await transaction(env, false, async (q, pool) => {
    const actualDoc = await authority(q, s, true), actual = await candidate(s);
    check([plan.beforeDocumentSha256, ...(prior ? [plan.afterDocumentSha256] : [])].includes(textbookDigest(actualDoc)), 'DOCUMENT_CHANGED');
    check([plan.beforeCandidateFileSha256, ...(prior ? [plan.afterCandidateFileSha256] : [])].includes(hash(actual.bytes)), 'CANDIDATE_CHANGED');
    const beforeDoc = prior ? JSON.parse((await read(originalDoc)).toString()) : actualDoc;
    const beforeBytes = prior ? await read(originalCandidate) : actual.bytes;
    check(hash(beforeBytes) === plan.beforeCandidateFileSha256 && textbookDigest(beforeDoc) === plan.beforeDocumentSha256, 'ORIGINAL_CHANGED');
    const next = await describe(plan.input, s, beforeDoc, beforeBytes);
    check(textbookCanonical(next.plan) === textbookCanonical(plan), 'PLAN_STALE');
    // Both sides are checked as complete objects; no reconstruction from a partial ledger.
    if (textbookDigest(actualDoc) === plan.afterDocumentSha256) check(textbookCanonical(actualDoc) === textbookCanonical(next.after), 'AFTER_DOCUMENT');
    if (hash(actual.bytes) === plan.afterCandidateFileSha256) check(actual.bytes.equals(encoded(next.afterCandidate)), 'AFTER_CANDIDATE');
    if (prior) {
      check((await read(originalDoc)).equals(encoded(beforeDoc)), 'ORIGINAL_CHANGED');
      for (const scene of beforeDoc.scenes) if (plan.dependencies.some((d: Json) => d.sceneId === scene.id)) check((await read(path.join(dir, `original-scene-${hash(scene.id)}.json`))).equals(encoded(scene)), 'ORIGINAL_CHANGED');
      for (const c of plan.changes) {
        check(hash(await read(path.join(dir, `original-image-${c.from.sha256}`))) === c.from.sha256, 'ORIGINAL_CHANGED');
        check(hash(await read(path.join(dir, `replacement-image-${c.to.sha256}`))) === c.to.sha256, 'ORIGINAL_CHANGED');
      }
    }
    await immutable(originalCandidate, beforeBytes); await immutable(originalDoc, encoded(beforeDoc));
    for (const scene of beforeDoc.scenes) if (plan.dependencies.some((d: Json) => d.sceneId === scene.id)) await immutable(path.join(dir, `original-scene-${hash(scene.id)}.json`), encoded(scene));
    for (const c of plan.changes) {
      await immutable(path.join(dir, `original-image-${c.from.sha256}`), await read(mediaFile(s.dataDir, s.stageId, c.from.src)));
      const replacement = s.replacements.find(r => r.input.assetKey === c.assetKey)!;
      await immutable(path.join(dir, `replacement-image-${c.to.sha256}`), replacement.bytes);
    }
    // Intent is committed before the first public media/SQL/candidate write.
    await immutable(intent, encoded(plan));
    for (const r of s.replacements) await immutable(mediaFile(s.dataDir, s.stageId, r.src), r.bytes);
    await validateAssets(s, next.afterCandidate);
    let current = actualDoc;
    if (textbookDigest(current) === plan.beforeDocumentSha256) {
      for (const revised of next.after.scenes.filter(scene => plan.dependencies.some((d: Json) => d.sceneId === scene.id))) {
        const intermediate = { ...current, scenes: current.scenes.map(scene => scene.id === revised.id ? revised : scene) };
        const fences = [textbookDigest(current), textbookDigest(intermediate)]; let index = 0;
        const store = createOwnerBoundDocumentStore({ pool, ownerId: s.ownerId, validateScene, validateStage: validateAppStage, mutationFence: async tx => {
          check(textbookDigest(await authority(tx, s, true)) === fences[index++], 'DOCUMENT_FENCE');
          check(hash((await candidate(s)).bytes) === hash(actual.bytes), 'CANDIDATE_FENCE');
        } }) as unknown as CourseStore;
        await store.putScene(s.stageId, revised); check(index === 2, 'FENCE_COUNT'); current = intermediate;
      }
    }
    const finalDoc = await authority(q, s, true);
    check(textbookDigest(finalDoc) === plan.afterDocumentSha256, 'AFTER_DOCUMENT');
    validateDocument(s, finalDoc, next.afterCandidate); await validateAssets(s, next.afterCandidate);
    check(hash((await candidate(s)).bytes) === hash(actual.bytes), 'CANDIDATE_FENCE');
    if (hash(actual.bytes) !== plan.afterCandidateFileSha256) {
      const temporary = `${s.candidatePath}.${randomUUID()}.tmp`;
      await immutable(temporary, encoded(next.afterCandidate));
      try { check(hash((await candidate(s)).bytes) === hash(actual.bytes), 'CANDIDATE_FENCE'); await fs.rename(temporary, s.candidatePath); }
      finally { try { await fs.unlink(temporary); } catch (e: any) { if (e.code !== 'ENOENT') throw e; } }
      const parent = await fs.open(path.dirname(s.candidatePath), constants.O_RDONLY); try { await parent.sync(); } finally { await parent.close(); }
    }
    check(hash((await candidate(s)).bytes) === plan.afterCandidateFileSha256, 'AFTER_CANDIDATE');
    return seal({ schemaVersion: 'mira.textbook.asset-revision-receipt.v1', revisionId: plan.sha256, status: 'static_candidate_accepted', verification: VERIFY, sessionId: s.sessionId, stageId: s.stageId, planSha256: plan.sha256, documentSha256: plan.afterDocumentSha256, candidateSha256: plan.afterCandidateSha256, changes: plan.changes, dependencies: plan.dependencies, providerCalls: 0 });
  });
  await immutable(path.join(dir, 'receipt.json'), encoded(receipt));
  return receipt;
}
