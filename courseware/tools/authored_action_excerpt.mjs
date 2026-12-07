// Opt-in original Native action excerpts. No game state setters or audio dispatch.
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { constants } from 'node:fs';
import { createServer } from 'node:http';
import { chmod, copyFile, lstat, mkdir, readFile, statfs, utimes, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { previewBackend, packageUpstream, listen, close, createGateway, runtimeToken,
  chromium, openScene, ensureNativeChatOpen } from './prepublish_gateway_preview.mjs';
import { nativeFingerprint, nativeProfile, waitForVisibleGameImages,
  validateTrustedPointerTrace, classicNextLevelButton } from './prevoice_native_preview.mjs';
import { measureStudentMinimum, measureStudentTarget, measureVisibleElement } from './student_viewport_measurement.mjs';
import { loadCriticalVisualChecks, measureResultVisualTargets, readBoundResultPixels, readPixels, resultVisualSource } from './critical_visual_checks.mjs';
import { projectBrowserInput } from './projected_browser_input.mjs';
import { planTeachingTargetVisibility, observeTeachingTargetVisibility } from './teaching_target_visibility.mjs';
import { summarizeQuizAudioTrace } from './picture_quiz_acceptance.mjs';

const schemaVersion = 'mira.courseware.native-action-excerpt.v1';
const mode = 'private-native-original-audio-action-excerpt';
const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(k => [k, canonical(value[k])])) : value;
export const excerptSha256 = value => createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');
const bytesSha = value => createHash('sha256').update(value).digest('hex');
const unsupportedCloneCodes = new Set(['EXDEV', 'ENOSYS', 'ENOTSUP', 'EOPNOTSUPP']);
const execFileAsync = promisify(execFile);

function darwinExcerptClone(python) {
  if (process.platform !== 'darwin' || !python) return null;
  assert.ok(path.isAbsolute(python), 'Native excerpt clone requires the owning Python interpreter');
  const code = [
    'import sys',
    'from pathlib import Path',
    'from courseware.tools.verify_runtime_supplement import _clone_unsupported',
    'from tools.courseware_backup import BackupError, _clone_file',
    'try:',
    '    _clone_file(Path(sys.argv[1]), Path(sys.argv[2]))',
    'except (BackupError, OSError) as error:',
    '    if not _clone_unsupported(error):',
    '        raise',
    '    sys.exit(69)',
  ].join('\n');
  return async (source, destination) => {
    try {
      await execFileAsync(python, ['-B', '-c', code, source, destination],
        { cwd: fileURLToPath(new URL('../..', import.meta.url)) });
      return true;
    } catch (error) {
      if (error.code === 69) return false;
      throw error;
    }
  };
}
const messageTypes = { widget_setState: 'SET_WIDGET_STATE', widget_highlight: 'HIGHLIGHT_ELEMENT',
  widget_reveal: 'REVEAL_ELEMENT', widget_annotation: 'ANNOTATE_ELEMENT' };
const paidPath = /\/(?:api\/(?:generate|chat|completions|responses|tts|image|agent-chat)|v1\/(?:chat|responses|audio|images))(?:\/|$)/i;
async function verifyPins(pins) {
  for (const pin of pins) {
    const raw = await readFile(pin.path);
    assert.ok(raw.length === pin.byteSize && bytesSha(raw) === pin.sha256, 'Frozen source/producer dependency changed: ' + pin.path);
  }
}

/** Validate every logical source; materialize only the chosen physical URL map.
 * Multiple unchanged source filenames may legitimately contain identical bytes.
 * This is the same pre-server preloader used by the actual collector, not a
 * second rehearsal of its indexing logic.
 */
export async function materializeVerifiedExcerptFile(source, destination, bytes,
  { sourceBefore, copy = copyFile, write = writeFile, nativeClone = null, beforeOrdinaryCopy } = {}) {
  const before = sourceBefore ?? await lstat(source, { bigint: true });
  const key = info => ['dev', 'ino', 'size', 'mode', 'mtimeNs'].map(k => String(info[k])).join(':');
  const unchanged = async () => {
    const info = await lstat(source, { bigint: true });
    assert.ok(info.isFile() && !info.isSymbolicLink() && key(info) === key(before)
      && (await readFile(source)).equals(bytes), 'Materialization source changed');
  };
  assert.ok(before.isFile() && !before.isSymbolicLink(), 'Materialization source is not a regular file');
  await unchanged();
  const noResidue = async () => {
    let residue;
    try { residue = await lstat(destination); }
    catch (check) { if (check.code !== 'ENOENT') throw check; }
    assert.equal(residue, undefined, 'Unsupported clone left an output; ordinary-copy fallback refused');
  };
  let cloned = true;
  let nativeCloned = false;
  try {
    await copy(source, destination, constants.COPYFILE_EXCL | constants.COPYFILE_FICLONE_FORCE);
  } catch (error) {
    if (!unsupportedCloneCodes.has(error.code)) throw error;
    await noResidue();
    // Darwin Node/libuv can report ENOSYS for a supported APFS volume.
    // Python uses clonefile(2) directly, with no implicit byte-copy fallback.
    nativeCloned = nativeClone ? await nativeClone(source, destination) : false;
    cloned = nativeCloned;
    if (!cloned) {
      await noResidue();
      await beforeOrdinaryCopy?.(bytes.length);
      await write(destination, bytes, { flag: 'wx' });
    }
  }
  const target = await lstat(destination, { bigint: true });
  assert.ok(target.isFile() && !target.isSymbolicLink()
    && (before.dev !== target.dev || before.ino !== target.ino), 'Materialization must have an independent inode');
  assert.ok((await readFile(destination)).equals(bytes), 'Materialized media bytes changed');
  if (nativeCloned) assert.ok(target.dev === before.dev && target.mode === before.mode && target.mtimeNs === before.mtimeNs,
    'Native clone did not preserve original file metadata');
  // Match the former writeFile(wx) contract: current-write timestamps and the
  // ordinary process-umask mode, rather than inheriting old source metadata.
  const mode = 0o666 & ~process.umask();
  await chmod(destination, mode);
  const writtenAt = new Date();
  await utimes(destination, writtenAt, writtenAt);
  await unchanged();
  const written = await lstat(destination, { bigint: true });
  assert.ok(written.isFile() && written.dev === target.dev && written.ino === target.ino && written.size === before.size
    && Number(written.mode & 0o7777n) === mode && Math.abs(Number(written.mtimeNs / 1000000n) - writtenAt.getTime()) <= 1,
  'Materialized media file or its write metadata changed');
  assert.ok((await readFile(destination)).equals(bytes), 'Materialized media bytes changed');
  return cloned;
}

export async function materializeExcerptMedia(input, destination, fileOperations = {}) {
  const { release, paths, mediaSources, sourceBinding } = input;
  const entries = new Map(release.media.map(entry => [entry.path, entry]));
  assert.equal(entries.size, release.media.length, 'Duplicate physical media URL');
  assert.deepEqual(Object.keys(paths).sort(), [...entries.keys()].sort(), 'Physical media paths differ from the inventory');
  const pins = new Map(sourceBinding.files.map(pin => [pin.path, pin]));
  const logical = [], bytesByName = new Map(), sourceInfo = new Map();
  for (const [name, source] of Object.entries(mediaSources)) {
    assert.ok(/^[a-zA-Z0-9_.-]+$/.test(name) && path.basename(name) === name && !['.', '..'].includes(name), 'Unsafe logical media name');
    const pin = pins.get(source), info = await lstat(source, { bigint: true }), bytes = await readFile(source);
    assert.ok(pin && info.isFile() && !info.isSymbolicLink()
      && pin.byteSize === bytes.length && pin.sha256 === bytesSha(bytes), 'Logical media source changed: ' + name);
    const suffix = path.extname(name).toLowerCase();
    const servedPaths = [...entries.values()].filter(entry => entry.sha256 === pin.sha256
      && entry.byteSize === pin.byteSize && path.posix.extname(entry.path).toLowerCase() === suffix).map(entry => entry.path);
    assert.ok(servedPaths.length > 0, 'Logical media has no matching physical content URL: ' + name);
    logical.push({ name, source, sha256: pin.sha256, byteSize: pin.byteSize, servedPaths });
    bytesByName.set(name, bytes);
    sourceInfo.set(name, info);
  }
  const physical = [];
  for (const [url, entry] of entries) {
    const name = paths[url], bytes = bytesByName.get(name);
    assert.ok(bytes && entry.sha256 === bytesSha(bytes) && entry.byteSize === bytes.length,
      'Chosen physical media source differs from the signed inventory: ' + url);
    const suffix = path.extname(name).toLowerCase();
    const expected = '/api/classroom-media/' + release.classroomId + '/'
      + (entry.mimeType?.startsWith('audio/') ? 'audio/' : 'media/') + entry.sha256 + suffix;
    assert.equal(url, expected, 'Physical media URL is not its exact content address');
    physical.push({ path: url, sourceName: name, sha256: entry.sha256, byteSize: entry.byteSize,
      destination: path.join(destination, 'media', name) });
  }
  for (const recording of input.originalRecordings ?? []) {
    const entry = entries.get(recording.servedAudioPath), pin = pins.get(recording.wave.path);
    assert.ok(pin && pin.sha256 === recording.wave.sha256 && pin.byteSize === recording.wave.byteSize
      && mediaSources[path.basename(recording.wave.path)] === recording.wave.path
      && entry?.sha256 === pin.sha256 && entry.byteSize === pin.byteSize,
    'Original recording alias no longer maps to its unchanged PCM');
  }
  await mkdir(path.join(destination, 'media'), { recursive: true });
  const nativeClone = fileOperations.nativeClone ?? darwinExcerptClone(input.options?.clonePython);
  for (const row of physical) {
    const cloned = await materializeVerifiedExcerptFile(mediaSources[row.sourceName], row.destination,
      bytesByName.get(row.sourceName), { ...fileOperations, nativeClone, sourceBefore: sourceInfo.get(row.sourceName) });
    const actual = await readFile(row.destination);
    assert.ok(bytesSha(actual) === row.sha256 && actual.length === row.byteSize, 'Materialized media bytes changed');
    fileOperations.onMaterialized?.({ cloned, byteSize: row.byteSize });
  }
  return { logical, physical };
}

export function excerptRemainingResourceBudget(value) {
  if (value === undefined) return null;
  assert.ok(/^(0|[1-9][0-9]*)$/.test(value) && Number.isSafeInteger(Number(value)),
    'Invalid explicit excerpt remaining-resource budget');
  return Number(value);
}

export function checkExcerptBrowserResources(beforeBytes, currentBytes, media, remainingBytes = null) {
  const floor = 5 * 1024 ** 3;
  assert.ok(currentBytes >= floor, 'Fresh disk is below 5 GiB; browser not started');
  if (remainingBytes !== null) {
    assert.ok(currentBytes >= floor + remainingBytes, 'Remaining explicit resource budget does not fit; browser not started');
  }
  if (media.fallbackFiles > 0) assert.ok(beforeBytes >= floor + media.mediaBytes + (remainingBytes ?? 0),
    'Copy fallback requires the full original media budget; browser not started');
  return { beforeMaterializationFreeBytes: beforeBytes, beforeBrowserFreeBytes: currentBytes,
    ...media, remainingBudgetBytes: remainingBytes,
    budgetBasis: media.fallbackFiles ? 'full-original-media-copy-cost' : 'actual-force-clone-materialization',
    allocationFiguresAreObservationsNotUpperBounds: true };
}

export function createExcerptGuard(origins, media, onOwnedEvent) {
  const allowed = new Set(origins), audio = new Set(media.filter(m => m.mimeType?.startsWith('audio/')).map(m => m.path));
  const counts = { paidRequestsSent: 0, paidAttemptsBlocked: 0, audioRequestsBlocked: 0,
    unexpectedRequestsBlocked: 0, attempts: [] };
  const block = (kind, request) => {
    counts[kind]++; counts.attempts.push({ kind, method: request.method(), url: request.url() });
  };
  return { counts, async route(route) {
    const request = route.request(), url = new URL(request.url()), method = request.method();
    if (paidPath.test(url.pathname)) { block('paidAttemptsBlocked', request); return route.abort('blockedbyclient'); }
    if (allowed.has(url.origin) && ['GET', 'HEAD'].includes(method)) {
      if ((request.resourceType() === 'media' || /\.(?:wav|mp3|m4a|ogg)$/i.test(url.pathname)) && !audio.has(url.pathname)) {
        block('audioRequestsBlocked', request); return route.abort('blockedbyclient');
      }
      return route.continue();
    }
    if (allowed.has(url.origin) && method === 'POST' && url.pathname === '/mira/runtime-events')
      return onOwnedEvent(route);
    block('unexpectedRequestsBlocked', request); return route.abort('blockedbyclient');
  }, blockedTransport(type, url) {
    counts.unexpectedRequestsBlocked++; counts.attempts.push({ kind: 'transport', type, url });
  } };
}

/** Installed before any document scripts; only observes messages/media/classes. */
export function validateFallingTileRound(state, levels) {
  if (!levels) return;
  const expected = levels[state?.level], round = state?.fallingTileRound;
  assert.ok(expected && round && JSON.stringify(round.pieces) === JSON.stringify(expected.pieces)
    && JSON.stringify(round.bottom) === JSON.stringify(expected.bottom)
    && Number.isInteger(round.index) && round.index >= 0 && round.index <= expected.pieces.length
    && round.index === state.progress && round.index === state.roundIndex && state.roundCount === expected.pieces.length,
  'Original falling-tile round differs from the source-bound world');
}

export function installActionExcerptObserver(settings) {
  const documentKey = crypto.randomUUID(), clips = new Map(), blobPaths = new WeakMap(), objectPaths = new Map(), embedded = new Map();
  const originalFetch = window.fetch?.bind(window);
  const opaqueWavByteSizes = new Set(settings.opaqueWavByteSizes ?? []);
  const encodeBytes = buffer => {
    const bytes = new Uint8Array(buffer); let binary = '';
    for (let i = 0; i < bytes.length; i += 16384) binary += String.fromCharCode(...bytes.subarray(i, i + 16384));
    return btoa(binary);
  };
  const readOpaqueWav = async source => {
    try {
      const response = await originalFetch(source);
      const size = Number(response.headers.get('content-length'));
      if (response.status !== 200 || response.url !== source || !opaqueWavByteSizes.has(size)
        || !/^audio\/(?:x-)?wav$/i.test(response.headers.get('content-type') ?? '')) {
        await response.body?.cancel();
        return undefined;
      }
      const bytes = await response.arrayBuffer();
      return bytes.byteLength === size ? encodeBytes(bytes) : undefined;
    } catch { return undefined; }
  };
  const epoch = () => performance.timeOrigin + performance.now();
  const syncSamples = [];
  const clockChildren = new Set();
  let priorNativeEndMarker;
  if (settings.frameSyncNonce) {
    let pending;
    const sync = () => {
      const id = syncSamples.length + 1;
      pending = { id, childSentMs: performance.now() };
      parent.postMessage({ excerptFrameClock: settings.frameSyncNonce, id, childKey: documentKey }, '*');
    };
    window.addEventListener('message', event => {
      const receivedMs = performance.now(), data = event.data;
      if (!event.isTrusted || data?.excerptFrameClock !== settings.frameSyncNonce) return;
      if (data.nativeEndMarker?.channelId === settings.frameSyncNonce && event.source === parent
          && syncSamples.some(sample => sample.parentKey === data.nativeEndMarker.nativeDocumentKey)) {
        priorNativeEndMarker = { ...data.nativeEndMarker, childDocumentKey: documentKey,
          childSequence: clockEvidence(receivedMs).sequence, childMonotonicMs: receivedMs };
      } else if (data.parentKey && event.source === parent && data.id === pending?.id && data.childKey === documentKey) {
        syncSamples.push({ ...pending, childReceivedMs: receivedMs, childKey: documentKey,
          parentKey: data.parentKey, parentReceivedMs: data.parentReceivedMs, parentSentMs: data.parentSentMs });
        pending = null;
        if (syncSamples.length < 12) queueMicrotask(sync);
      } else if (!data.parentKey && event.source && event.source !== parent
          && [...document.querySelectorAll('iframe')].some(frame => frame.contentWindow === event.source)) {
        clockChildren.add(event.source);
        event.source.postMessage({ ...data, parentKey: documentKey, parentReceivedMs: receivedMs,
          parentSentMs: performance.now() }, '*');
      }
    });
    window.__miraExcerptFrameClockSamples = () => syncSamples.slice();
    if (parent !== window) queueMicrotask(sync);
  }
  // Map this document's monotonic clock onto a shared wall-clock tick.
  // Sample at installation, before any authored actions can run.
  const wallClock = settings.frameSyncNonce ? null : (() => {
    const anchors = [];
    let beforeMs = performance.now(), oldWall = Date.now();
    for (let i = 0; i < 60000 && anchors.length < 2; i++) {
      const nextBeforeMs = performance.now();
      const wallMs = Date.now();
      const afterMs = performance.now();
      if (wallMs !== oldWall) {
        if (wallMs === oldWall + 1 && afterMs - beforeMs <= 0.5)
          anchors.push({ wallMs, beforeMs, afterMs });
        oldWall = wallMs;
      }
      beforeMs = nextBeforeMs;
    }
    return anchors;
  })();
  let clockSequence = 0;
  const clockEvidence = ms => ({ monotonicMs: ms, originMs: performance.timeOrigin, sequence: ++clockSequence,
    ...(settings.frameSyncNonce ? {} : { wallMs: Date.now(), anchor: wallClock }) });
  const activeScene = () => [...document.querySelectorAll('[data-mira-rendered-scene]')]
    .find(node => node.checkVisibility({ opacityProperty: true, visibilityProperty: true }))?.getAttribute('data-mira-rendered-scene') ?? null;
  const emit = data => {
    const sceneId = activeScene();
    window.__miraExcerptEvent({ ...data, epochMs: data.epochMs ?? epoch(), documentKey,
      ...(sceneId === null ? {} : { sceneId }) }).catch(() => {});
  };
  const orchardState = data => {
    if (!settings.observeOrchardCompletion || !Array.isArray(data.level?.batches)
        || !Array.isArray(data.level?.capacity) || !Array.isArray(data.w?.fill)) return null;
    return { batchIndex: data.w.index, batches: data.level.batches.map(pair => [...pair]),
      capacity: [...data.level.capacity], fill: [...data.w.fill] };
  };
  function observeFallingTileRound(level, world, progress) {
    if (!level || world?.level !== level || !Array.isArray(level.pieces)
        || !Array.isArray(level.bottom) || level.bottom.length !== 6
        || !Array.isArray(world.board) || world.board.length !== 7
        || !world.board.every(row => Array.isArray(row) && row.length === 6)
        || !Number.isInteger(world.i) || world.i !== progress || world.i < 0
        || level.pieces.length < 1 || level.pieces.length > 10 || world.i > level.pieces.length) return null;
    return { pieces: [...level.pieces], bottom: [...level.bottom], index: world.i };
  }

  const read = () => {
    const g = window.K?.game?.current, status = window.K?.game?.status?.();
    const orchard = g && orchardState(g.data);
    const level = g?.data.level, world = g?.data.w;
    const falling = settings.observeFallingTiles ? observeFallingTileRound(level, world, g?.data.progress) : null;
    const sequence = (settings.observeExplicitFirstGoal || settings.observeLevelSequence)
      && (level?.queue ?? level?.route);
    const sequenceRound = Array.isArray(sequence) && Number.isInteger(world?.i) ? {
      index: world.i,
      // bubbleMaze awards one more step on the exit tile after the last
      // route token. A platform route or a marble queue has no such step.
      count: sequence.length + Number(level.queue == null && Array.isArray(level.map)
        && level.map.every(row => typeof row === 'string') && level.map.join('').split('E').length === 2
        && Array.isArray(world.map) && world.map.length === level.map.length
        && world.map.every(Array.isArray)),
    } : null;
    return g && status ? { documentKey, epochMs: epoch(), state: g.state, level: g.level,
      auto: g.auto, autoLoop: !!g.autoLoop, paused: !!g.paused, progress: g.data.progress ?? null,
      score: g.data.total ?? null, failures: status.misses, stars: g.stars.slice(),
      ...(settings.observeLevelSequence ? { levels: status.levels, levelWins: window.K.log.filter(
        entry => typeof entry === 'string' && /^win:\d+:\d+$/.test(entry)) } : {}),
      ...(settings.observeExtendedPlayerEvidence ? { timeOriginMs: performance.timeOrigin,
        levelFailures: status.levelMisses, roundFailures: g.data.failures,
        roundIndex: falling?.index ?? orchard?.batchIndex ?? g.data.w?.round ?? sequenceRound?.index,
        roundCount: falling?.pieces.length ?? orchard?.batches.length ?? g.data.level?.rounds?.length ?? sequenceRound?.count,
        ...(falling ? { fallingTileRound: falling } : {}),
        ...(orchard ? { orchardCompletion: orchard } : {}),
        help: g.data.w?.help === true, worldTimeMs: g.data.w?.t * 1000,
        completionPending: g.data.end > 0, documentVisible: !document.hidden,
        controlsCount: document.querySelectorAll('button[data-arc-input]').length,
        controlsDisabled: [...document.querySelectorAll('button[data-arc-input]')]
          .every(node => node.disabled || node.getAttribute('aria-disabled') === 'true') } : {}) } : null;
  };
  window.__miraExcerptRead = read;
  window.__miraExcerptDocumentKey = documentKey;
  if (settings.observeMarbleAim) window.__miraExcerptMarbleRead = () => {
    const game = window.K?.game?.current, { w, level } = game?.data ?? {};
    if (!w || !Array.isArray(w.targets) || !Array.isArray(level?.queue) || !game.canvas) return null;
    const box = game.canvas.getBoundingClientRect();
    return { angle: w.angle, time: w.time, x: w.x, y: w.y, air: w.air, delay: w.delay, help: w.help,
      queue: [...level.queue], i: w.i, locked: w.targets.indexOf(w.locked),
      speed: level.speed, drift: level.drift, width: level.targetWidth ?? 92, height: level.targetHeight ?? 82,
      ...(settings.observeMarbleSum && level.total !== undefined ? { total: level.total } : {}),
      ...(settings.observeMarbleSymbolic ? { listenOnly: level.listenOnly === true,
        symbolicPairs: Array.isArray(level.pairs) ? level.pairs.map(pair => Array.isArray(pair) ? [...pair] : null) : null,
        stockPairRule: !Object.hasOwn(level, 'matches') && !Object.hasOwn(level, 'total') } : {}),
      targets: w.targets.map(({ x, value, used }) => ({ x, value, used })),
      canvas: { left: box.left, top: box.top, width: box.width, height: box.height,
        viewportWidth: innerWidth, viewportHeight: innerHeight,
        visible: game.canvas.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !document.hidden } };
  };
  if (settings.observeGameCues) {
    window.__miraExcerptGameCueRead = () => {
      const state = read(), g = window.K?.game?.current;
      return state && { ...state, timeOriginMs: performance.timeOrigin,
        levelFailures: window.K.game.status().levelMisses, roundFailures: g.data.failures,
        roundIndex: state.roundIndex ?? g.data.w?.round, help: g.data.w?.help === true };
    };
    window.addEventListener('mira-narration-state', event => {
      const state = window.__miraExcerptGameCueRead();
      if (!state) return;
      const ms = performance.now();
      emit({ kind: 'game-cue', cueId: event.detail?.cueId ?? null, status: event.detail?.status,
        epochMs: performance.timeOrigin + ms, timeOriginMs: performance.timeOrigin, ms, state });
    });
  }
  if (settings.observeTaskReplay) {
    let cueId = null, cueStatus = null;
    window.__miraExcerptReplayRead = () => ({ ...read(), timeOriginMs: performance.timeOrigin,
      cueId, cueStatus, cueBasis: 'last-observed-game-cue' });
    window.addEventListener('mira-narration-state', event => {
      const detail = event.detail ?? {};
      if (typeof detail.cueId === 'string') cueId = detail.cueId;
      cueStatus = detail.status;
      emit({ kind: 'replay-cue', cueId: detail.cueId ?? null, status: detail.status, state: read() });
    });
    for (const type of ['pointerdown', 'pointerup', 'click', 'keydown', 'keyup']) {
      document.addEventListener(type, event => {
        // This observer also runs in Native. Its sidebar/scene navigation is
        // outside the game replay window; only a real game document has state.
        if (!read()) return;
        const ms = performance.now();
        emit({ kind: 'replay-input', epochMs: performance.timeOrigin + ms,
          event: { type, ms, trusted: event.isTrusted, pointerType: event.pointerType ?? null,
            label: event.target?.closest?.('button')?.getAttribute('aria-label') ?? null } });
      }, true);
    }
  }
  window.addEventListener('pagehide', () => emit({ kind: 'invalidation', reason: 'document-pagehide' }));
  document.addEventListener('visibilitychange', () => { if (document.hidden) emit({ kind: 'invalidation', reason: 'document-hidden' }); });
  window.addEventListener('message', event => {
    const data = event.data;
    if (event.source !== parent || !data || !Object.values(settings.messageTypes).includes(data.type)) return;
    const ms = performance.now();
    emit({ kind: 'native-message', message: data, sourceIsParent: true,
      messageIsTrusted: event.isTrusted, epochMs: performance.timeOrigin + ms, orderClock: clockEvidence(ms),
      ...(priorNativeEndMarker ? { priorNativeEndMarker } : {}) });
  });
  let priorState, watched = new Map();
  const scan = () => {
    const state = read();
    if (state) {
      const key = JSON.stringify({ ...state, epochMs: 0 });
      if (key !== priorState) { priorState = key; emit({ kind: 'state', state }); }
      for (const target of settings.targets) {
        const nodes = document.querySelectorAll(target);
        const present = nodes.length === 1 && nodes[0].classList.contains('teach-hl');
        if (watched.get(target) !== present) {
          const ms = performance.now();
          watched.set(target, present); emit({ kind: 'highlight-change', target, highlightClassPresent: present,
            state, epochMs: performance.timeOrigin + ms, orderClock: clockEvidence(ms) });
        }
      }
    }
  };
  new MutationObserver(scan).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
  setInterval(scan, 20);
  const responseBlob = Response.prototype.blob;
  Response.prototype.blob = async function (...args) {
    const blob = await responseBlob.apply(this, args);
    if (this.ok && this.url) blobPaths.set(blob, this.url);
    return blob;
  };
  const create = URL.createObjectURL;
  URL.createObjectURL = function (blob) {
    const url = create.call(this, blob);
    if (blobPaths.has(blob)) objectPaths.set(url, blobPaths.get(blob));
    else if (blob instanceof Blob && /audio\/(?:x-)?wav/.test(blob.type)) {
      embedded.set(url, blob.arrayBuffer().then(encodeBytes));
    }
    return url;
  };
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function (...args) {
    if (!(this instanceof HTMLAudioElement)) return play.apply(this, args);
    const src = this.currentSrc || this.src, mappedSource = objectPaths.get(src) ?? src;
    if (!src) return play.apply(this, args);
    const clipId = crypto.randomUUID(), player = this;
    const row = { clipId, src, mappedSource, initialTime: player.currentTime, interrupted: false, events: [] };
    clips.set(clipId, row);
    const listeners = [];
    const dispose = () => {
      for (const [type, listener] of listeners) player.removeEventListener(type, listener, true);
    };
    for (const type of ['seeking', 'seeked', 'playing', 'timeupdate', 'ended', 'pause', 'error', 'abort', 'ratechange', 'volumechange']) {
      const listener = event => {
        const ms = performance.now(), orderClock = clockEvidence(ms);
        let nativeEndMarker;
        if (clockChildren.size && type === 'ended' && event.isTrusted) {
          nativeEndMarker = { channelId: settings.frameSyncNonce, clipId, nativeDocumentKey: documentKey, nativeSequence: orderClock.sequence,
            nativeMonotonicMs: ms };
          for (const frame of document.querySelectorAll('iframe')) if (clockChildren.has(frame.contentWindow))
            frame.contentWindow.postMessage({ excerptFrameClock: settings.frameSyncNonce, nativeEndMarker }, '*');
        }
        const value = { type, ms, time: player.currentTime,
          duration: Number.isFinite(player.duration) ? player.duration : null,
          rate: player.playbackRate, muted: player.muted || player.volume === 0, trusted: event.isTrusted };
        row.events.push(value);
        if (event.isTrusted && ['seeking', 'pause'].includes(type) && !row.events.some(e => e.type === 'ended' && e.trusted)) row.interrupted = true;
        const actualSource = player.currentSrc || player.src;
        const observed = { kind: 'audio', ...row, src: actualSource,
          mappedSource: objectPaths.get(actualSource) ?? actualSource, events: row.events.slice(), event: value,
          epochMs: performance.timeOrigin + value.ms, timeOriginMs: performance.timeOrigin,
          orderClock, ...(nativeEndMarker ? { nativeEndMarker } : {}) };
        // A srcdoc may play a Gateway-created Blob whose creation this document
        // did not observe. Read only the live opaque URL of a trusted playing
        // event; the binder must still match its exact frozen WAV SHA and PCM.
        if (!embedded.has(actualSource) && !objectPaths.has(actualSource)
          && event.isTrusted && type === 'playing' && originalFetch && opaqueWavByteSizes.size
          && window.origin === 'null' && /^blob:null\/[0-9a-f-]{36}$/i.test(actualSource)) {
          embedded.set(actualSource, readOpaqueWav(actualSource));
        }
        if (embedded.has(actualSource)) embedded.get(actualSource).then(embeddedBytes =>
          emit(embeddedBytes === undefined ? observed : { ...observed, embeddedBytes }));
        else emit(observed);
        // Native's ordinary ended handler may resolve the action and rewind the
        // old element before a later bubble listener reads currentTime. Observe
        // the real event first, then stop only this completed clip's observer;
        // subsequent cleanup seeks belong to neither it nor a later scene.
        if (type === 'ended' && event.isTrusted) dispose();
      };
      listeners.push([type, listener]);
      player.addEventListener(type, listener, { capture: true });
    }
    return play.apply(player, args);
  };
  for (const name of ['WebSocket', 'EventSource']) if (window[name]) window[name] = function (url) {
    emit({ kind: 'blocked-transport', transport: name, url: String(url) }); throw new Error('Private excerpt blocks transport');
  };
  navigator.sendBeacon = (url) => { emit({ kind: 'blocked-transport', transport: 'sendBeacon', url: String(url) }); return false; };
}

export function resolveExcerptAudio(observation, recording, observedResources) {
  let raw, basis;
  if (observation.src.startsWith('data:')) {
    assert.match(observation.src, /^data:audio\/(?:x-)?wav;base64,/);
    const encoded = observation.src.split(',')[1];
    raw = Buffer.from(encoded, 'base64'); assert.equal(raw.toString('base64'), encoded, 'Invalid embedded base64');
    basis = 'embedded-bytes-in-served-document';
  } else if (observation.src.startsWith('blob:') && observation.embeddedBytes !== undefined) {
    raw = Buffer.from(observation.embeddedBytes, 'base64');
    assert.equal(raw.toString('base64'), observation.embeddedBytes, 'Invalid embedded Blob base64');
    basis = 'embedded-bytes-in-served-document';
  } else {
    const url = new URL(observation.mappedSource);
    assert.equal(url.pathname, recording.servedAudioPath, 'Original audio namespace changed');
    raw = observedResources.get(url.pathname);
    basis = observation.src.startsWith('blob:') ? 'observed-response-blob-map' : 'declared-http-resource';
    if (observation.src.startsWith('blob:')) assert.ok(observation.mappedSource !== observation.src, 'Unmapped audio Blob');
  }
  assert.ok(raw && bytesSha(raw) === recording.wave.sha256, 'Observed original PCM bytes changed or missing');
  return { src: observation.src, bytesSha256: bytesSha(raw), bindingBasis: basis };
}

export function summarizeExcerptAudio(raw, expectedSource) {
  const parsed = summarizeQuizAudioTrace({ ...raw, source: expectedSource }, expectedSource);
  const trusted = (raw.events ?? []).filter(e => e.trusted), { playing, ended } = parsed;
  // Reuse the reviewed startup-seek classifier, without importing the quiz's
  // unrelated fixed-1x policy into an original-action observation.
  const passed = raw.initialTime <= .05 && playing && ended && ended.ms > playing.ms
    && Number.isFinite(ended.duration) && ended.duration > 0 && ended.time >= ended.duration - .02
    && trusted.every(e => Number.isFinite(e.rate) && e.rate > 0 && !e.muted && !['error', 'abort'].includes(e.type))
    && parsed.unexpectedSeeks.length === 0 && parsed.prematurePauses.length === 0
    && (parsed.startupSeeks.length === 0 || parsed.startupSeeks.length === 2);
  return { passed: !!passed, rawInterrupted: raw.interrupted, startupSeeks: parsed.startupSeeks };
}

/** Bind actual messages in frozen order; explicit conflicts never get fallback. */
function sameSceneGameRegistrations(scene) {
  const manifests = [...(scene.content?.html ?? '').matchAll(
    /<script type="application\/json" id="mira-narration-cues" data-courseware-reused-audio>([^<]*)<\/script>/g)];
  assert.equal(manifests.length, 1, 'Missing unique original game narration manifest');
  const manifest = JSON.parse(manifests[0][1]);
  assert.equal(manifest.schemaVersion, 'mira.interactive.narration-cues.v1');
  assert.equal(manifest.recordingPolicy, 'scene-or-teaching-v2');
  assert.ok(Array.isArray(manifest.cues) && manifest.cues.length > 0);
  return manifest.cues.filter(cue => scene.actions.some(action =>
    action.id === cue.speechId && action.type === 'speech' && action.text.trim() === cue.text));
}

export function excerptOrderInterval(clock, epoch) {
  const { monotonicMs, originMs, wallMs, anchor, sequence } = clock ?? {};
  assert.ok(Number.isFinite(monotonicMs) && Number.isFinite(originMs) && originMs > 0
    && Number.isSafeInteger(sequence) && sequence > 0 && Number.isSafeInteger(wallMs)
    && originMs + monotonicMs === epoch && Array.isArray(anchor) && anchor.length === 2,
  'Original observation clock is uncalibrated');
  for (const tick of anchor) {
    assert.ok(Number.isSafeInteger(tick.wallMs) && Number.isFinite(tick.beforeMs) && Number.isFinite(tick.afterMs)
      && tick.beforeMs >= 0 && tick.afterMs >= tick.beforeMs && tick.afterMs - tick.beforeMs <= 0.5
      && monotonicMs >= tick.afterMs, 'Original observation clock is uncalibrated');
  }
  assert.ok(anchor[0].wallMs < anchor[1].wallMs && anchor[0].afterMs <= anchor[1].beforeMs,
    'Original observation clock anchors are out of order');
  // Allow the browser's 100-microsecond non-isolated performance-clock
  // resolution on both sides of the measured wall-clock tick.
  const low = Math.max(...anchor.map(tick => tick.wallMs + (monotonicMs - tick.afterMs) - 0.2), wallMs - 0.2);
  const high = Math.min(...anchor.map(tick => tick.wallMs + (monotonicMs - tick.beforeMs) + 0.2), wallMs + 1.2);
  assert.ok(low <= high, 'Original observation wall clock changed');
  return { low, high };
}

export function nativeMonotonicOffset(samples, childKey, parentKey) {
  assert.ok(Array.isArray(samples) && samples.length === 12 && childKey && parentKey && childKey !== parentKey,
    'Original frame clock synchronization is incomplete');
  let low = -Infinity, high = Infinity;
  for (const [index, sample] of samples.entries()) {
    const { id, childSentMs, childReceivedMs, parentReceivedMs, parentSentMs } = sample;
    assert.ok(id === index + 1 && sample.childKey === childKey && sample.parentKey === parentKey
      && [childSentMs, childReceivedMs, parentReceivedMs, parentSentMs].every(ms => Number.isFinite(ms) && ms >= 0)
      && childSentMs <= childReceivedMs && parentReceivedMs <= parentSentMs
      && (index === 0 || childSentMs >= samples[index - 1].childReceivedMs
        && parentReceivedMs >= samples[index - 1].parentSentMs), 'Original frame clock synchronization changed');
    // Each timestamp is coarsened to 100 microseconds in Chromium's ordinary
    // non-isolated context. The bounds permit that error on both ends.
    low = Math.max(low, parentSentMs - childReceivedMs - 0.2);
    high = Math.min(high, parentReceivedMs - childSentMs + 0.2);
  }
  assert.ok(low <= high, 'Original frame clock synchronization has no common offset');
  return { low, high };
}

function nativeMonotonicInterval(row, offset) {
  const { monotonicMs, originMs, sequence } = row.orderClock ?? {};
  assert.ok(Number.isFinite(monotonicMs) && monotonicMs >= 0 && Number.isFinite(originMs) && originMs > 0
    && Number.isSafeInteger(sequence) && sequence > 0 && originMs + monotonicMs === row.epochMs,
  'Original observation clock is uncalibrated');
  const bounds = row.fromChild ? offset : { low: 0, high: 0 };
  return { low: monotonicMs + bounds.low - 0.1, high: monotonicMs + bounds.high + 0.1 };
}

function provesNativeEndBeforeMessage(end, message, channelId, offset) {
  const sent = end.nativeEndMarker, received = message.priorNativeEndMarker;
  return end.kind === 'audio' && end.event.type === 'ended' && end.event.trusted === true && end.fromChild === false
    && message.kind === 'native-message' && message.fromChild === true && message.sourceIsParent === true
    && message.messageIsTrusted === true && sent && received && typeof end.clipId === 'string' && end.clipId
    && typeof channelId === 'string' && channelId && sent.channelId === channelId
    && Object.keys(sent).length === 5 && sent.clipId === end.clipId && sent.nativeDocumentKey === end.documentKey
    && sent.nativeSequence === end.orderClock.sequence && sent.nativeMonotonicMs === end.orderClock.monotonicMs
    && Object.keys(sent).every(key => sent[key] === received[key])
    && received.childDocumentKey === message.documentKey && Number.isSafeInteger(received.childSequence)
    && received.childSequence > 0 && received.childSequence < message.orderClock.sequence
    && Number.isFinite(received.childMonotonicMs) && received.childMonotonicMs >= 0
    && received.childMonotonicMs <= message.orderClock.monotonicMs
    && received.childMonotonicMs + offset.high + 0.1 >= sent.nativeMonotonicMs - 0.1;
}

export function bindExcerptTrace(scene, through, records, recordings, documentKey, resources, nativeDocumentKey = null,
  linearExcludedActionIds = [], frameClockSamples = null, frameClockChannel = null) {
  const actions = scene.actions.slice(0, through), trace = [], clips = [], byClip = new Map();
  if (linearExcludedActionIds.length) {
    const registrations = sameSceneGameRegistrations(scene);
    const gameOnly = actions.filter(action => registrations.some(cue => cue.speechId === action.id));
    assert.deepEqual(linearExcludedActionIds, gameOnly.map(action => action.id), 'Only original game-only registrations leave the prefix');
  }
  const active = actions.filter(action => !linearExcludedActionIds.includes(action.id));
  const relevant = records.filter(row => ['native-message', 'audio', 'highlight-change'].includes(row.kind));
  const calibrated = relevant.some(row => Object.hasOwn(row, 'orderClock'));
  const offset = frameClockSamples === null ? null : nativeMonotonicOffset(frameClockSamples, documentKey, nativeDocumentKey);
  const timing = new Map(relevant.map(row => [row, offset ? nativeMonotonicInterval(row, offset)
    : calibrated ? excerptOrderInterval(row.orderClock, row.epochMs) : { low: row.epochMs, high: row.epochMs }]));
  const overlap = (a, b) => timing.get(a).high >= timing.get(b).low && timing.get(b).high >= timing.get(a).low;
  const sorted = relevant.sort((a, b) => {
    if (a.documentKey === b.documentKey && calibrated) return a.orderClock.sequence - b.orderClock.sequence;
    if (offset && overlap(a, b)) {
      if (provesNativeEndBeforeMessage(a, b, frameClockChannel, offset)) return -1;
      if (provesNativeEndBeforeMessage(b, a, frameClockChannel, offset)) return 1;
    }
    return (timing.get(a).low + timing.get(a).high) - (timing.get(b).low + timing.get(b).high);
  });
  const previousByDocument = new Map();
  let previousPrimary;
  let cursor = 0;
  const add = (action, kind, raw, extra = {}) => {
    trace.push({ sequence: trace.length + 1, sourceActionId: action.id, sourceOrdinal: actions.indexOf(action) + 1,
      sourceActionSha256: excerptSha256(action), kind,
      bindingBasis: raw.actionId ? 'native-explicit-action-id' : 'matched-frozen-contiguous-order',
      observed: { epochMs: raw.epochMs, documentKey,
        ...(calibrated ? { orderDocumentKey: raw.documentKey, orderClock: raw.orderClock } : {}), ...extra } });
  };
  if (calibrated) {
    for (const raw of sorted) {
      const key = raw.documentKey;
      assert.equal(key, raw.fromChild ? documentKey : nativeDocumentKey, 'Original observation clock document changed');
      const previous = previousByDocument.get(key);
      if (previous) {
        assert.deepEqual(raw.orderClock.anchor, previous.orderClock.anchor, 'Original observation clock anchor changed');
        assert.equal(raw.orderClock.originMs, previous.orderClock.originMs, 'Original observation clock origin changed');
        assert.ok(raw.orderClock.sequence > previous.orderClock.sequence && raw.epochMs >= previous.epochMs,
          'Original document observation order changed');
      }
      previousByDocument.set(key, raw);
      if (raw.kind === 'native-message' || raw.kind === 'audio' && ['playing', 'ended'].includes(raw.event.type)) {
        if (previousPrimary && previousPrimary.documentKey !== key) {
          assert.ok(timing.get(previousPrimary).high < timing.get(raw).low
            || offset && overlap(previousPrimary, raw) && provesNativeEndBeforeMessage(previousPrimary, raw, frameClockChannel, offset),
          'Original cross-document action order is unresolved');
        }
        previousPrimary = raw;
      }
    }
  }
  for (const raw of sorted) {
    for (const value of [raw, raw.message].filter(Boolean)) {
      if (Object.hasOwn(value, 'sceneId')) assert.equal(value.sceneId, scene.id, 'Explicit observed scene changed');
      if (value !== raw && Object.hasOwn(value, 'documentKey')) assert.equal(value.documentKey, documentKey, 'Explicit observed document changed');
    }
    if (raw.fromChild) assert.equal(raw.documentKey, documentKey, 'Explicit observed document changed');
    if (raw.kind === 'audio') {
      assert.ok(typeof raw.documentKey === 'string' && raw.documentKey.length > 0, 'Original audio source document is invalid');
      if (!raw.fromChild) assert.equal(raw.documentKey, nativeDocumentKey, 'Original Native audio document changed');
      assert.ok(Number.isFinite(raw.timeOriginMs) && raw.timeOriginMs > 0
        && Number.isFinite(raw.event?.ms) && Math.abs(raw.epochMs - raw.timeOriginMs - raw.event.ms) < 1,
      'Original audio event clock changed');
      if (calibrated) assert.ok(raw.orderClock.originMs === raw.timeOriginMs
        && raw.orderClock.monotonicMs === raw.event.ms, 'Original audio observation clock changed');
    }
    if (raw.kind === 'highlight-change') {
      const action = [...active.slice(0, cursor)].reverse().find(a => a.type === 'widget_highlight' && a.target === raw.target);
      if (action) {
        if (Object.hasOwn(raw, 'actionId')) assert.equal(raw.actionId, action.id, 'Explicit observed action changed');
        add(action, raw.kind, raw, { target: raw.target, highlightClassPresent: raw.highlightClassPresent });
      }
      continue;
    }
    if (raw.kind === 'audio' && !['playing', 'ended'].includes(raw.event.type)) continue;
    if (raw.kind === 'audio' && raw.event.type === 'ended') {
      const pair = byClip.get(raw.clipId);
      assert.ok(pair, 'Audio ended without this prefix playing');
      if (Object.hasOwn(raw, 'actionId')) assert.equal(raw.actionId, pair.action.id, 'Explicit observed action changed');
      assert.equal(raw.event.trusted, true, 'Original ended event is untrusted');
      assert.equal(raw.documentKey, pair.raw.documentKey, 'Original audio source document changed');
      assert.equal(raw.timeOriginMs, pair.raw.timeOriginMs, 'Original audio source time origin changed');
      const recording = recordings.find(r => r.actionId === pair.action.id);
      assert.deepEqual(resolveExcerptAudio(raw, recording, resources), pair.clip.sourceObservation,
        'Original ended audio source changed');
      pair.raw = raw; pair.clip.endedEpochMs = raw.epochMs; pair.clip.events = raw.events;
      add(pair.action, 'speech-ended', raw, { isTrusted: raw.event.trusted, sourceDocumentKey: raw.documentKey,
        ...(raw.nativeEndMarker ? { clipId: raw.clipId, nativeEndMarker: raw.nativeEndMarker } : {}) });
      cursor = Math.max(cursor, active.indexOf(pair.action) + 1);
      continue;
    }
    const action = active[cursor];
    assert.ok(action, 'Unexpected action after the frozen prefix');
    const explicitValues = [raw, raw.message].filter(v => v && Object.hasOwn(v, 'actionId')).map(v => v.actionId);
    for (const value of explicitValues) assert.equal(value, action.id, 'Explicit observed action changed');
    const explicit = explicitValues[0];
    if (raw.kind === 'native-message') {
      assert.equal(raw.sourceIsParent, true);
      assert.equal(raw.message.type, messageTypes[action.type], 'Original message order changed');
      if (action.type === 'widget_setState') assert.deepEqual(raw.message.state, action.state, 'Original state changed');
      else assert.equal(raw.message.target, action.target, 'Original target changed');
      assert.deepEqual(raw.message.content, action.content, 'Original content changed');
      if (action.waitForDemoResult === true) assert.equal(raw.message.waitForDemoResult, true, 'Original result wait was not observed');
      add(action, raw.kind, { ...raw, actionId: explicit }, { messageType: raw.message.type,
        ...(raw.priorNativeEndMarker ? { priorNativeEndMarker: raw.priorNativeEndMarker,
          messageIsTrusted: raw.messageIsTrusted, sourceIsParent: raw.sourceIsParent } : {}),
        ...(action.state ? { state: raw.message.state } : { target: raw.message.target }) });
      if (!action.demoRecording) cursor++;
    } else {
      assert.equal(raw.event.trusted, true, 'Original playing event is untrusted');
      const recording = recordings.find(r => r.actionId === action.id);
      assert.ok(recording, 'Unexpected audio in the original action prefix');
      const sourceObservation = resolveExcerptAudio(raw, recording, resources);
      assert.ok(Number.isFinite(raw.event.duration) && Math.abs(raw.event.duration * 1000 - recording.pcm.durationMs) <= 1,
        'Observed original audio duration differs from PCM');
      const clip = { actionId: action.id, actionSha256: excerptSha256(action), audioPath: recording.audioPath,
        observedAudioPath: recording.servedAudioPath, pathBinding: 'stock-private-pcm-url-projection',
        sha256: recording.wave.sha256, startedEpochMs: raw.epochMs, endedEpochMs: null,
        durationMs: raw.event.duration * 1000, playbackRate: raw.event.rate, muted: raw.event.muted,
        interrupted: false, events: raw.events, sourceObservation, sourceDocumentKey: raw.documentKey };
      clips.push(clip); byClip.set(raw.clipId, { action, clip, raw });
      add(action, 'speech-playing', raw, { isTrusted: raw.event.trusted, sourceDocumentKey: raw.documentKey });
    }
  }
  assert.equal(cursor, active.length, 'Original continuous prefix is incomplete');
  for (const pair of byClip.values()) {
    const raw = pair.raw;
    const summary = summarizeExcerptAudio(raw, pair.clip.observedAudioPath);
    // Raw seeking/interrupted remains available in events; the reviewed
    // classifier only permits the one initial zero-position seek pair.
    assert.equal(summary.passed, true, 'Original audio did not naturally finish');
    pair.clip.interrupted = !summary.passed;
    pair.clip.rawInterrupted = summary.rawInterrupted ?? false;
  }
  return { actionTrace: trace, ...(offset ? { frameClock: { basis: 'native-frame-monotonic-roundtrip-v1',
    parentKey: nativeDocumentKey, childKey: documentKey, samples: frameClockSamples,
    ...(frameClockChannel ? { channelId: frameClockChannel } : {}) } } : {}), playback: { passed: true,
    expectedAudioActionIds: recordings.map(r => r.actionId), clips, errors: [] } };
}

function readState() { return window.__miraExcerptRead?.(); }

function readMarbleState() {
  return { ...window.__miraExcerptRead?.(), marble: window.__miraExcerptMarbleRead?.() };
}

export function validateGameCueState(state, expected, requireHelp = true) {
  assert.ok(state && typeof state.documentKey === 'string' && state.documentKey
    && state.documentKey === expected.documentKey && Number.isFinite(state.timeOriginMs) && state.timeOriginMs > 0
    && state.timeOriginMs === expected.timeOriginMs && Number.isFinite(state.epochMs)
    && state.state === 'play' && state.level === 0 && state.auto === false && state.autoLoop === false
    && Number.isFinite(state.failures) && state.failures >= 2
    && Number.isFinite(state.levelFailures) && state.levelFailures >= 2
    && Number.isFinite(state.roundFailures) && state.roundFailures >= (requireHelp ? 2 : 0)
    && Number.isInteger(state.roundIndex) && state.roundIndex >= 0
    && state.roundIndex === expected.roundIndex && state.progress === expected.progress
    && state.score === expected.score && Number.isFinite(state.progress) && Number.isFinite(state.score)
    && (!requireHelp || state.help === true), 'Game cue is outside the same two-error player target');
}

export function validateSuccessCueState(state, expected, duringPlayback = true, orchard = false) {
  assert.ok(state && typeof state.documentKey === 'string' && state.documentKey
    && state.documentKey === expected.documentKey && Number.isFinite(state.timeOriginMs)
    && state.timeOriginMs > 0 && state.timeOriginMs === expected.timeOriginMs && Number.isFinite(state.epochMs)
    && state.level === 0 && state.auto === false && state.autoLoop === false && state.paused === false
    && state.documentVisible === true && Number.isInteger(state.roundCount) && state.roundCount >= 2
    && state.roundCount === expected.roundCount && state.roundIndex === state.roundCount
    && state.progress === state.roundCount && state.progress === expected.progress
    && Number.isFinite(state.score) && state.score > 0 && state.score === expected.score
    && (orchard ? state.state === 'between' || state.state === 'play' && state.completionPending === true
      : duringPlayback ? state.state === 'play' && state.completionPending === true
      && Number.isInteger(state.controlsCount) && state.controlsCount > 0
      && state.controlsDisabled === true : ['play', 'between'].includes(state.state)),
  'Success cue is not the completed current player round');
  if (orchard) validateOrchardCompletion(state, expected);
}

export function validateOrchardCompletion(state, expected) {
  const observed = state.orchardCompletion;
  assert.ok(observed && Number.isInteger(observed.batchIndex) && observed.batchIndex === state.roundIndex
    && Array.isArray(observed.batches) && observed.batches.length === state.roundCount
    && observed.batches.length >= 2 && observed.batches.length <= 6
    && observed.batches.every(pair => Array.isArray(pair) && pair.length === 2
      && Number.isInteger(pair[0]) && pair[0] >= 1 && pair[0] <= 4
      && Number.isInteger(pair[1]) && pair[1] >= 0 && pair[1] <= 2)
    && Array.isArray(observed.capacity) && observed.capacity.length === 2
    && observed.capacity.every(n => Number.isInteger(n) && n >= 1 && n <= 8)
    && observed.batches.reduce((sum, [n]) => sum + n, 0) === observed.capacity[0] + observed.capacity[1],
  'Orchard harvest configuration is invalid');
  assert.deepEqual(observed.fill, observed.capacity, 'Both original baskets must be filled exactly');
  assert.deepEqual(observed, expected.orchardCompletion, 'Original Orchard completion state changed');
}

export function validateGameClock(value, sceneId, documentKey, contentSha256, help, actionId) {
  assert.equal(value.basis, 'observed-simulation-clock');
  assert.equal(value.contentSha256, contentSha256);
  assert.equal(value.actionId, actionId);
  assert.equal(value.physicalPresentation, 'not-measured');
  assert.deepEqual(value.inputs, []); assert.deepEqual(value.invalidations, []);
  assert.equal(value.samples.length, 2);
  const [a, b] = value.samples;
  for (const state of value.samples) {
    if (Object.hasOwn(state, 'sceneId')) assert.equal(state.sceneId, sceneId);
    if (Object.hasOwn(state, 'actionId')) assert.equal(state.actionId, actionId);
    assert.ok(state.documentKey === documentKey && state.timeOriginMs === a.timeOriginMs
      && Number.isFinite(state.timeOriginMs) && state.timeOriginMs > 0 && Number.isFinite(state.epochMs)
      && Number.isFinite(state.worldTimeMs) && state.documentVisible === true
      && state.state === 'play' && state.level === 0 && state.auto === false && state.autoLoop === false && state.paused === false
      && state.progress === 0 && state.score === 0 && state.roundIndex === 0 && state.help === help
      && Number.isFinite(state.failures) && (help ? state.failures >= 2 : state.failures === 0));
  }
  assert.ok(b.epochMs > a.epochMs && b.epochMs - a.epochMs <= 1000 && b.worldTimeMs > a.worldTimeMs);
  assert.equal(value.window.beforeEpochMs, a.epochMs); assert.equal(value.window.afterEpochMs, b.epochMs);
  for (const row of value.guardEvents) {
    assert.ok(row.kind === 'state' && row.fromChild === true && row.documentKey === documentKey
      && row.epochMs >= a.epochMs && row.epochMs <= b.epochMs && row.state.documentKey === documentKey
      && row.state.state === 'play' && row.state.level === 0 && row.state.auto === false
      && row.state.autoLoop === false && row.state.paused === false && row.state.documentVisible === true
      && row.state.progress === 0 && row.state.score === 0 && row.state.roundIndex === 0
      && row.state.help === help && row.state.timeOriginMs === a.timeOriginMs);
    if (Object.hasOwn(row, 'sceneId')) assert.equal(row.sceneId, sceneId);
    if (Object.hasOwn(row.state, 'sceneId')) assert.equal(row.state.sceneId, sceneId);
    for (const part of [row, row.state]) if (Object.hasOwn(part, 'actionId')) assert.equal(part.actionId, actionId);
  }
  return value;
}

async function observeGameClock(game, item, records, actionId) {
  const mark = records.length, inputMark = item.replayRecords.length, invalidationMark = item.invalidations.length;
  const samples = await game.evaluate(async () => {
    const first = window.__miraExcerptGameCueRead();
    if (!first?.documentVisible) throw new Error('Passive game-clock document is hidden');
    while (performance.timeOrigin + performance.now() - first.epochMs < 180) {
      await Promise.race([new Promise(requestAnimationFrame), new Promise((_, reject) =>
        setTimeout(() => reject(new Error('Passive game-clock frame did not arrive')), 1000))]);
      if (document.hidden) throw new Error('Passive game-clock document became hidden');
    }
    return [first, window.__miraExcerptGameCueRead()];
  });
  const window = { beforeEpochMs: samples[0].epochMs, afterEpochMs: samples[1].epochMs };
  const inside = row => row.epochMs >= window.beforeEpochMs && row.epochMs <= window.afterEpochMs;
  const value = { basis: 'observed-simulation-clock', physicalPresentation: 'not-measured',
    interpretation: 'drift-speed-inference-from-frozen-scene-html', contentSha256: item.authoredContentSha256, actionId,
    window, samples, inputs: item.replayRecords.slice(inputMark).filter(r => r.kind === 'replay-input' && inside(r)),
    invalidations: item.invalidations.slice(invalidationMark), guardEvents: records.slice(mark).filter(inside) };
  return validateGameClock(value, item.sceneId, samples[0].documentKey, item.authoredContentSha256, samples[0].help, actionId);
}

export function gameCueSignal(playing, records, cues, cueId) {
  const signal = cues.filter(r => r.status === 'playing' && r.epochMs >= playing.epochMs)
    .sort((a, b) => a.epochMs - b.epochMs)[0];
  const ended = records.find(r => r.kind === 'audio' && r.clipId === playing.clipId && r.event.type === 'ended');
  if (signal) return signal.cueId === cueId && (!ended || signal.epochMs <= ended.epochMs) ? signal : null;
  return ended ? null : undefined;
}

/** Registered actions are source data, while the first learner cue is live game audio. */
export function bindFirstGameGoal(scene, spec, records, cues, recording, documentKey, nativeDocumentKey, resources) {
  const registrations = sameSceneGameRegistrations(scene).filter(row => row.id === spec.goalCueId);
  const action = scene.actions[spec.goalOrdinal - 1], originalHand = scene.actions[spec.handoffOrdinal - 1];
  assert.ok(registrations.length === 1 && registrations[0].speechId === spec.goalActionId
    && action.id === spec.goalActionId && excerptSha256(action) === spec.goalSha256
    && originalHand.id === spec.handoffActionId && excerptSha256(originalHand) === spec.handoffSha256
    && spec.goalOrdinal > spec.handoffOrdinal, 'First learner cue or handoff differs from the original source');
  assert.equal(originalHand.type, 'widget_setState');
  assert.deepEqual(originalHand.state, { demo: false, pause: false, level: 1 });
  assert.equal(recording.sceneId, scene.id);
  assert.equal(recording.actionId, spec.goalActionId);
  assert.equal(recording.actionSha256, spec.goalSha256);
  const handoff = records.filter(row => row.kind === 'native-message' && row.sourceIsParent === true
    && row.documentKey === documentKey && row.message.type === 'SET_WIDGET_STATE'
    && excerptSha256(row.message.state) === excerptSha256(originalHand.state));
  assert.equal(handoff.length, 1, 'Explicit first goal requires the observed original handoff');
  const scoped = cues.filter(row => row.epochMs >= handoff[0].epochMs).sort((a, b) => a.epochMs - b.epochMs);
  const first = scoped.find(row => row.status === 'playing');
  assert.equal(first?.cueId, spec.goalCueId, 'Original first learner cue has not played or differs');
  const pairs = [];
  for (const playing of records.filter(row => row.kind === 'audio' && row.event.type === 'playing'
      && row.epochMs >= handoff[0].epochMs && row.epochMs <= first.epochMs)) {
    const endpoint = records.filter(row => row.kind === 'audio' && row.clipId === playing.clipId && row.event.type === 'ended');
    if (endpoint.length !== 1 || endpoint[0].epochMs < first.epochMs) continue;
    pairs.push([playing, endpoint[0]]);
  }
  assert.equal(pairs.length, 1, 'First learner cue lacks unique natural playback');
  const [[playing, ended]] = pairs;
  const ready = scoped.find(row => row.status === 'ready' && row.epochMs >= ended.epochMs);
  assert.ok(ready && ready.cueId === spec.goalCueId, 'Original first learner cue did not become ready');
  const cueEvents = scoped.filter(row => row.epochMs <= ready.epochMs);
  const scope = row => {
    if (Object.hasOwn(row, 'sceneId')) assert.equal(row.sceneId, scene.id, 'First learner cue scene changed');
    if (Object.hasOwn(row, 'actionId')) assert.equal(row.actionId, spec.goalActionId, 'First learner cue action changed');
  };
  for (const row of cueEvents) {
    scope(row);
    const { state } = row;
    scope(state);
    assert.ok(row.fromChild === true && row.documentKey === documentKey && row.timeOriginMs > 0
      && Number.isFinite(row.ms) && row.epochMs === row.timeOriginMs + row.ms
      && state.documentKey === documentKey && state.timeOriginMs === row.timeOriginMs,
    'First learner cue game document or clock changed');
    const ordinaryReady = row.status === 'ready' && row.cueId === null && row.epochMs < first.epochMs;
    const waitingForVisibility = row.status === 'hidden' && row.cueId === spec.goalCueId && row.epochMs < first.epochMs;
    assert.ok(ordinaryReady || ((row === first || row === ready || waitingForVisibility) && state.level === 0
      && state.state === 'play' && state.auto === false && state.autoLoop === false && state.paused === false
      && state.documentVisible === true && state.progress === 0 && state.score === 0 && state.failures === 0),
    'First learner cue was not observed at the zero-progress first level');
  }
  for (const row of [playing, ended]) {
    scope(row);
    assert.ok(typeof row.clipId === 'string' && row.clipId && row.event.trusted === true
      && Number.isFinite(row.event.ms) && row.timeOriginMs > 0
      && row.epochMs === row.timeOriginMs + row.event.ms
      && (row.fromChild === true && row.documentKey === documentKey && row.timeOriginMs === first.timeOriginMs
        || row.fromChild === false && row.documentKey === nativeDocumentKey),
    'First learner cue audio document or clock changed');
  }
  assert.ok(playing.epochMs < ended.epochMs && playing.documentKey === ended.documentKey
    && playing.timeOriginMs === ended.timeOriginMs, 'First learner cue playing/end changed');
  const observation = resolveExcerptAudio(playing, recording, resources);
  assert.deepEqual(resolveExcerptAudio(ended, recording, resources), observation);
  assert.equal(summarizeExcerptAudio(ended, recording.servedAudioPath).passed, true, 'First learner cue was interrupted');
  for (const kind of ['playing', 'ended']) {
    assert.equal(ended.events.filter(event => event.type === kind && event.trusted === true).length, 1,
      'First learner cue must have one trusted playing and one trusted ended event');
  }
  assert.deepEqual(playing.event, ended.events.find(event => event.type === 'playing' && event.trusted));
  assert.deepEqual(ended.event, ended.events.find(event => event.type === 'ended' && event.trusted));
  assert.ok(Math.abs(playing.event.duration * 1000 - recording.pcm.durationMs) <= 1);
  const clip = { actionId: recording.actionId, actionSha256: recording.actionSha256, audioPath: recording.audioPath,
    observedAudioPath: recording.servedAudioPath, pathBinding: 'stock-private-pcm-url-projection',
    sha256: recording.wave.sha256, startedEpochMs: playing.epochMs, endedEpochMs: ended.epochMs,
    durationMs: playing.event.duration * 1000, playbackRate: playing.event.rate, muted: playing.event.muted,
    interrupted: false, events: ended.events, sourceObservation: observation, sourceDocumentKey: playing.documentKey };
  return { source: spec, playing, ended, cueEvents, clip, passed: true };
}

/** This is original game-only playback, never a queued lecture or a quiz. */
export function validateGameCueObservation(value, spec, recording, prefixClips, interaction, picture, resources, contentSha256 = null) {
  assert.deepEqual(value.source, spec, 'Game cue original source changed');
  const { playing, ended, playingState, endedState, cueEvents } = value;
  const stateScope = state => {
    if (Object.hasOwn(state, 'sceneId')) assert.equal(state.sceneId, value.sceneId, 'Explicit game cue state scene changed');
    if (Object.hasOwn(state, 'actionId')) assert.equal(state.actionId, spec.speechActionId, 'Explicit game cue state action changed');
  };
  assert.equal(recording.actionId, spec.speechActionId);
  assert.equal(recording.actionSha256, spec.actionSha256);
  assert.equal(value.captureId, picture.captureId);
  const success = spec.role === 'after-round-success';
  const orchard = spec.completionBasis === 'orchardCatch-full-baskets.v1';
  if (Object.hasOwn(spec, 'role')) assert.equal(spec.role, 'after-round-success');
  const validateState = success ? validateSuccessCueState : validateGameCueState;
  for (const state of [playingState, endedState, picture.gameCueState.before, picture.gameCueState.after]) {
    stateScope(state);
    validateState(state, playingState, !success || state !== endedState, orchard);
  }
  const documentKey = playingState.documentKey, origin = playingState.timeOriginMs;
  assert.equal(picture.documentKey, documentKey);
  assert.equal(picture.phase, success ? 'after-round-success' : 'after-errors');
  if (success) assert.equal(picture.interactionAvailability, 'not-asserted-in-completed-round-role');
  assert.equal(picture.speechActionId, spec.speechActionId);
  assert.equal(picture.recordingSha256, recording.wave.sha256);
  assert.equal(picture.gameCueState.before.epochMs, picture.captureWindow.beforeEpochMs);
  assert.equal(picture.gameCueState.after.epochMs, picture.captureWindow.afterEpochMs);
  const scope = row => {
    for (const source of [row, row.message].filter(Boolean)) {
      if (Object.hasOwn(source, 'sceneId')) assert.equal(source.sceneId, value.sceneId, 'Explicit game cue scene changed');
      if (Object.hasOwn(source, 'actionId')) assert.equal(source.actionId, spec.speechActionId, 'Explicit game cue action changed');
      if (source !== row && Object.hasOwn(source, 'documentKey'))
        assert.equal(source.documentKey, row.documentKey, 'Explicit game cue document changed');
    }
  };
  for (const row of [playing, ended]) {
    scope(row);
    assert.ok(row.event.trusted === true && Number.isFinite(row.event.ms)
      && row.epochMs === row.timeOriginMs + row.event.ms && typeof row.documentKey === 'string'
      && row.documentKey && (row.fromChild === true && row.documentKey === documentKey && row.timeOriginMs === origin
        || row.fromChild === false && row.documentKey !== documentKey && prefixClips.some(c => c.sourceDocumentKey === row.documentKey
          && c.events.some(e => e.type === 'playing' && Number.isFinite(e.ms)
            && Math.abs(c.startedEpochMs - e.ms - row.timeOriginMs) <= .01))), 'Game cue audio document/clock changed');
  }
  assert.ok(playing.event.type === 'playing' && ended.event.type === 'ended'
    && playing.clipId === ended.clipId && playing.documentKey === ended.documentKey
    && playing.timeOriginMs === ended.timeOriginMs && ended.epochMs > playing.epochMs
    && playing.epochMs >= Math.max(...prefixClips.map(c => c.endedEpochMs)), 'Game cue original end or prefix changed');
  const observation = resolveExcerptAudio(playing, recording, resources);
  assert.deepEqual(resolveExcerptAudio(ended, recording, resources), observation);
  const natural = summarizeExcerptAudio(ended, recording.servedAudioPath);
  assert.deepEqual(playing.event, ended.events.find(e => e.type === 'playing' && e.trusted === true));
  assert.deepEqual(ended.event, ended.events.find(e => e.type === 'ended' && e.trusted === true));
  assert.equal(natural.passed, true, 'Original game cue did not naturally finish');
  assert.ok(Math.abs(playing.event.duration * 1000 - recording.pcm.durationMs) <= 1);
  assert.ok(picture.captureWindow.beforeEpochMs >= playing.epochMs
    && picture.captureWindow.beforeEpochMs <= picture.captureWindow.afterEpochMs
    && picture.captureWindow.afterEpochMs <= ended.epochMs
    && playingState.epochMs >= playing.epochMs && playingState.epochMs <= picture.captureWindow.beforeEpochMs
    && endedState.epochMs >= ended.epochMs,
  'Game cue picture is outside its original audio');
  assert.ok(cueEvents.some(r => r.cueId === spec.cueId && r.status === 'playing'
      && r.epochMs <= picture.captureWindow.beforeEpochMs)
    && cueEvents.some(r => (r.cueId === spec.cueId || r.cueId === null)
      && r.status === 'ready' && r.epochMs >= ended.epochMs), 'Original game cue event is missing');
  for (const row of cueEvents) {
    scope(row); stateScope(row.state); validateState(row.state, playingState, false, orchard);
    assert.ok(row.fromChild === true && row.documentKey === documentKey && row.timeOriginMs === origin
      && row.epochMs === origin + row.ms && (row.cueId === spec.cueId
        && ['playing', 'ready'].includes(row.status) || row.cueId === null && row.status === 'ready'), 'Wrong game cue event');
  }
  const inputs = interaction.trustedInputs, trigger = inputs[value.triggerStepIndex - 1];
  assert.ok(Number.isInteger(value.triggerStepIndex) && value.triggerStepIndex >= 1
    && trigger && trigger.documentKey === documentKey
    && trigger.before.epochMs <= origin + trigger.down.ms && origin + trigger.down.ms <= playing.epochMs
    && origin + trigger.up.ms <= trigger.after.epochMs, 'Game cue has no original trusted input');
  validateTrustedPointerTrace([trigger.down, trigger.up]);
  if (success) assert.ok(trigger.before.progress === playingState.progress - 1
    && Number.isFinite(trigger.before.score) && trigger.before.score < playingState.score
    && trigger.after.progress === playingState.progress && trigger.after.score === playingState.score,
  'Success cue is not tied to the completing trusted action');
  if (orchard) {
    assert.equal(trigger.after.state, 'between', 'The original Orchard level did not finish');
    validateOrchardCompletion(trigger.after, playingState);
    const prior = trigger.before.orchardCompletion, completed = playingState.orchardCompletion;
    assert.ok(prior && prior.batchIndex === completed.batchIndex - 1 && Array.isArray(prior.fill)
      && prior.fill.length === 2 && prior.fill.every((n, i) => Number.isInteger(n) && n >= 0 && n <= completed.fill[i])
      && prior.fill.filter((n, i) => n !== completed.fill[i]).length === 1
      && completed.fill.reduce((a, b) => a + b) - prior.fill.reduce((a, b) => a + b) === completed.batches.at(-1)[0],
    'The final trusted Orchard catch did not fill the remaining basket slots');
    assert.deepEqual(prior.batches, completed.batches);
    assert.deepEqual(prior.capacity, completed.capacity);
  }
  assert.ok(cueEvents.every(r => r.state.epochMs >= trigger.before.epochMs && r.state.epochMs <= r.epochMs),
    'Game cue state clock changed');
  assert.ok(cueEvents.filter(r => r.status === 'playing').every(r => r.epochMs >= origin + trigger.down.ms),
    'Game cue event predates its trusted trigger');
  assert.ok(inputs.slice(value.triggerStepIndex).every(row => row.before.epochMs >= ended.epochMs),
    'Input interrupted the original game cue');
  assert.deepEqual(value.invalidations, []);
  for (const row of value.guardEvents) {
    scope(row); stateScope(row.state);
    if (success) {
      assert.ok(row.kind === 'state' && row.fromChild === true && row.documentKey === documentKey);
      validateSuccessCueState(row.state, playingState, false, orchard);
      assert.ok(Number.isFinite(row.epochMs) && row.epochMs >= Math.min(playing.epochMs, ...cueEvents.map(r => r.epochMs))
        && row.epochMs <= endedState.epochMs && row.state.epochMs <= row.epochMs);
      continue;
    }
    assert.ok(row.kind === 'state' && row.fromChild === true && row.documentKey === documentKey
      && row.state.documentKey === documentKey && row.state.auto === false && row.state.level === 0
      && row.state.state === 'play'
      && row.state.progress === playingState.progress && row.state.score === playingState.score
      && Number.isFinite(row.state.failures) && row.state.failures >= 2,
    'Game cue was reset, hidden or changed target');
    assert.ok(Number.isFinite(row.epochMs) && Number.isFinite(row.state.epochMs)
      && row.epochMs >= Math.min(playing.epochMs, ...cueEvents.map(r => r.epochMs))
      && row.epochMs <= endedState.epochMs && row.state.epochMs <= row.epochMs
      && row.state.epochMs >= Math.min(playing.epochMs, ...cueEvents.map(r => r.epochMs))
      && (!Object.hasOwn(row.state, 'roundIndex') || row.state.roundIndex === playingState.roundIndex)
      && (!Object.hasOwn(row.state, 'timeOriginMs') || row.state.timeOriginMs === origin)
      && (!Object.hasOwn(row.state, 'autoLoop') || row.state.autoLoop === false), 'Game cue observed target or clock changed');
  }
  if (value.motionObservation) {
    assert.equal(success, false, 'Success is not the two-error movement role');
    assert.equal(value.motionObservation.contentSha256, contentSha256);
    const { baseline, duringCue } = value.motionObservation;
    validateGameClock(baseline, value.sceneId, documentKey, value.motionObservation.contentSha256, false, spec.goalActionId);
    validateGameClock(duringCue, value.sceneId, documentKey, value.motionObservation.contentSha256, true, spec.speechActionId);
    assert.ok(baseline.window.afterEpochMs <= interaction.trustedInputs[0].before.epochMs
      && duringCue.window.beforeEpochMs >= playing.epochMs && duringCue.window.afterEpochMs <= ended.epochMs);
  }
  return { ...value, passed: true, clip: { actionId: recording.actionId, actionSha256: recording.actionSha256,
    audioPath: recording.audioPath, observedAudioPath: recording.servedAudioPath,
    pathBinding: 'stock-private-pcm-url-projection', sha256: recording.wave.sha256,
    sourceDocumentKey: playing.documentKey, startedEpochMs: playing.epochMs, endedEpochMs: ended.epochMs,
    durationMs: playing.event.duration * 1000, playbackRate: playing.event.rate, muted: playing.event.muted,
    interrupted: false, rawInterrupted: natural.rawInterrupted, events: ended.events, sourceObservation: observation } };
}

function requireTeacherState(state, phase) {
  assert.ok(state?.level === 0 && state.auto === true && state.autoLoop === true,
    'Speech capture requires the actual first teacher demonstration');
  if (phase === 'initial') assert.ok(state.state === 'play' && state.paused === true && state.progress === 0,
    'Speech capture is outside the prepared teacher phase');
  else assert.ok(phase === 'first-result' && state.state === 'between' && state.progress > 0,
    'Speech capture is outside the held teacher result');
}

/** Match the selected ordinary speech by the continuous observed audio order,
 * not by a filename/PCM alias shared by several source actions.
 */
export function requestedSpeechCapture(item, raw, records, recordings, nativeDocumentKey) {
  if (!item.speechCaptureSpecs?.length || raw.kind !== 'audio' || raw.event?.type !== 'playing') return null;
  assert.equal(raw.event.trusted, true, 'Selected original playing event is untrusted');
  const played = [...records].filter(r => r.kind === 'audio' && r.event?.type === 'playing' && r.event.trusted)
    .sort((a, b) => a.epochMs - b.epochMs).filter((row, i, all) => all.findIndex(r => r.clipId === row.clipId) === i);
  const index = played.findIndex(r => r.clipId === raw.clipId);
  const recording = recordings[index];
  const request = item.speechCaptureSpecs.find(spec => spec.speechActionId === recording?.actionId);
  if (!request) return null;
  assert.equal(raw.fromChild, false, 'Capture speech must be ordinary Native narration');
  assert.ok(typeof nativeDocumentKey === 'string' && nativeDocumentKey.length > 0);
  assert.equal(raw.documentKey, nativeDocumentKey, 'Selected narration document changed');
  if (Object.hasOwn(raw, 'sceneId')) assert.equal(raw.sceneId, item.sceneId, 'Selected narration scene changed');
  if (Object.hasOwn(raw, 'actionId')) assert.equal(raw.actionId, recording.actionId, 'Selected narration action changed');
  assert.ok(Number.isFinite(raw.epochMs) && Number.isFinite(raw.timeOriginMs) && Number.isFinite(raw.event.ms)
    && Math.abs(raw.epochMs - raw.timeOriginMs - raw.event.ms) < 1, 'Selected narration clock changed');
  assert.ok(raw.event.muted === false && Number.isFinite(raw.event.rate) && raw.event.rate > 0
    && Number.isFinite(raw.initialTime) && raw.initialTime >= 0 && raw.initialTime <= .05
    && Number.isFinite(raw.event.duration) && Math.abs(raw.event.duration * 1000 - recording.pcm.durationMs) <= 1,
  'Selected narration is not the original PCM playback');
  const actions = item.originalScene.actions.slice(0, item.throughOrdinal);
  const speechIndex = actions.findIndex(action => action.id === recording.actionId), speech = actions[speechIndex];
  const action = actions[speechIndex - 1];
  assert.ok(speech?.type === 'speech' && recording.kind === 'speech'
    && recording.actionSha256 === excerptSha256(speech) && action?.id === request.triggerActionId,
  'Selected speech/anchor differs from the original prefix');
  let check;
  if (request.phase === 'authored-highlight') {
    check = planTeachingTargetVisibility(item.originalScene).checks.find(c => c.actionId === action.id);
    assert.ok(action.type === 'widget_highlight' && check?.status === 'ready'
      && check.phase === request.teacherPhase && ['initial', 'first-result'].includes(check.phase),
    'Selected speech has no original teacher highlight');
  } else assert.ok(request.phase === 'teacher-first-result' && request.teacherPhase === 'first-result'
    && action.type === 'widget_setState' && action.waitForDemoResult === true,
  'Selected speech has no original result wait');
  return { phase: request.phase, teacherPhase: request.teacherPhase, action, check,
    speechId: recording.actionId, recordingSha256: recording.wave.sha256, recording,
    ...(request.depotLevels ? { depotLevels: request.depotLevels } : {}),
    speechWindow: { playing: raw, sceneId: item.sceneId } };
}

export async function observedSpeechPCM(raw, recording, resources, mediaLoads) {
  const deadline = Date.now() + recording.pcm.durationMs;
  while (!resources.has(recording.servedAudioPath)) {
    assert.ok(Date.now() < deadline, 'Original speech PCM response was not observed before capture');
    const loading = mediaLoads.get(recording.servedAudioPath);
    if (loading) {
      let timer;
      try {
        await Promise.race([loading, new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error('Original speech PCM response did not finish before capture')),
            Math.max(1, deadline - Date.now()));
        })]);
      } finally { clearTimeout(timer); }
      assert.ok(resources.has(recording.servedAudioPath), 'Completed response has no observed original PCM bytes');
    } else await new Promise(done => setTimeout(done, 5));
  }
  return resolveExcerptAudio(raw, recording, resources);
}

export function validateSpeechCaptureStates(before, after, spec) {
  assert.equal(before.documentKey, spec.speechWindow.documentKey, 'Speech capture document changed before the picture');
  assert.equal(after.documentKey, before.documentKey, 'Speech capture document changed during the picture');
  assert.ok(before.epochMs >= spec.speechWindow.playing.epochMs && after.epochMs >= before.epochMs,
    'Speech capture began before original playing or its clock reversed');
  requireTeacherState(before, spec.teacherPhase); requireTeacherState(after, spec.teacherPhase);
  assert.deepEqual(Object.fromEntries(['state', 'level', 'auto', 'autoLoop', 'paused', 'progress', 'score'].map(k => [k, after[k]])),
    Object.fromEntries(['state', 'level', 'auto', 'autoLoop', 'paused', 'progress', 'score'].map(k => [k, before[k]])),
    'Teacher phase changed while capturing the original speech');
  return true;
}

/** This only validates a new opt-in capture against its already bound natural
 * clip. Existing admission computes withinAudioPlayback from these same bounds.
 */
export function validateSpeechCaptureWindow(picture, spec, clip, documentKey) {
  const { playing, sceneId, sourceObservation } = spec.speechWindow;
  assert.ok(playing.event.trusted && playing.event.type === 'playing');
  assert.equal(picture.iframeTitle, 'Interactive Scene ' + sceneId, 'Speech capture scene changed');
  assert.equal(picture.documentKey, documentKey, 'Speech capture document changed');
  assert.equal(picture.phase, spec.phase, 'Speech capture phase changed');
  assert.equal(picture.triggerActionId, spec.action.id, 'Speech capture original anchor changed');
  assert.equal(picture.triggerActionSha256, excerptSha256(spec.action), 'Speech capture original anchor bytes changed');
  assert.equal(picture.speechActionId, spec.speechId, 'Speech capture recording action changed');
  assert.equal(picture.recordingSha256, spec.recordingSha256, 'Speech capture recording bytes changed');
  assert.ok(clip?.actionId === spec.speechId && clip.sha256 === spec.recordingSha256
    && clip.startedEpochMs === playing.epochMs && clip.sourceDocumentKey === playing.documentKey
    && clip.muted === false && clip.interrupted === false && sourceObservation?.bytesSha256 === spec.recordingSha256
    && clip.sourceObservation?.bytesSha256 === sourceObservation.bytesSha256,
  'Speech capture is not bound to this original natural clip');
  const window = picture.captureWindow;
  assert.ok(Number.isFinite(window.beforeEpochMs) && Number.isFinite(window.afterEpochMs)
    && window.afterEpochMs >= window.beforeEpochMs && window.beforeEpochMs >= clip.startedEpochMs
    && window.afterEpochMs <= clip.endedEpochMs, 'Whole speech capture window is outside the original recording');
  requireTeacherState(picture.state, spec.teacherPhase);
  if (spec.depotLevels) assert.ok(picture.depotState, 'Requested sorting depot state was not observed');
  return true;
}

/** Preserve the actual collector failure before reporting its missing picture. */
export function validateRequestedSpeechCaptures(requests, frames, clips, documentKey, captureErrors = []) {
  if (captureErrors.length) throw new Error(captureErrors.join('; '));
  for (const request of requests ?? []) {
    const captured = frames.get(request.speechActionId);
    assert.ok(captured, 'No picture was captured during requested original speech: ' + request.speechActionId);
    validateSpeechCaptureWindow(captured.picture, captured.spec,
      clips.find(clip => clip.actionId === request.speechActionId), documentKey);
  }
  return true;
}

/** A natural off remains in the action trace. It is no longer an initial-state
 * picture request after the same original first-demo release has been observed.
 * This never applies to a requested speech, highlight-on, unknown state or child
 * handoff; their physical checks remain mandatory.
 */
export function crossedTeacherHighlightOff(item, action, raw, check) {
  if (raw.kind !== 'highlight-change' || raw.highlightClassPresent !== false
    || raw.fromChild !== true || check?.status !== 'ready' || check.phase !== 'initial'
    || check.actionId !== action.id || check.actionSha256 !== excerptSha256(action)
    || raw.target !== action.target || item.documentKeys?.size !== 1) return null;
  const documentKey = [...item.documentKeys][0], state = raw.state;
  const point = item.messages.get(action.id), releaseId = check.sourceStates?.release?.id;
  const release = item.messages.get(releaseId);
  const releaseAction = item.originalScene.actions.find(a => a.id === releaseId);
  const scoped = (row, id) => row && row.documentKey === documentKey && row.sourceIsParent === true
    && [row, row.message].every(value => value
      && (!Object.hasOwn(value, 'sceneId') || value.sceneId === item.sceneId)
      && (!Object.hasOwn(value, 'actionId') || value.actionId === id)
      && (!Object.hasOwn(value, 'documentKey') || value.documentKey === documentKey));
  if (raw.documentKey !== documentKey || state?.documentKey !== documentKey
    || (Object.hasOwn(raw, 'sceneId') && raw.sceneId !== item.sceneId)
    || (Object.hasOwn(raw, 'actionId') && raw.actionId !== action.id)
    || (Object.hasOwn(state, 'sceneId') && state.sceneId !== item.sceneId)
    || (Object.hasOwn(state, 'actionId') && state.actionId !== action.id)
    || !scoped(point, action.id) || point.message.type !== 'HIGHLIGHT_ELEMENT'
    || point.message.target !== action.target || !scoped(release, releaseId)
    || release.message.type !== 'SET_WIDGET_STATE' || release.message.waitForDemoResult !== true
    || !release.message.state || typeof release.message.state !== 'object'
    || releaseAction?.type !== 'widget_setState' || releaseAction.waitForDemoResult !== true
    || excerptSha256(releaseAction) !== check.sourceStates.release.sha256
    || excerptSha256(release.message.state) !== excerptSha256(releaseAction.state)
    || check.sourceStates.release.ordinal <= check.actionOrdinal
    || ![point.epochMs, release.epochMs, raw.epochMs, state.epochMs].every(Number.isFinite)
    || point.epochMs > release.epochMs || release.epochMs > state.epochMs
    || state.epochMs > raw.epochMs) return null;
  if (state.level !== 0 || state.auto !== true || state.autoLoop !== true || state.paused !== false
    || !Number.isInteger(state.progress) || !Number.isFinite(state.score)
    || !(state.state === 'play' && state.progress === 0
      || state.state === 'between' && state.progress > 0)) return null;
  return { reason: 'natural-highlight-off-after-original-teacher-release',
    sceneId: item.sceneId, sourceActionId: action.id, sourceActionSha256: excerptSha256(action),
    authoredPhase: check.phase, observedPhase: state.state === 'play' ? 'teacher-running' : 'teacher-first-result',
    documentKey, releaseActionId: releaseId, releaseActionSha256: excerptSha256(releaseAction),
    releaseEpochMs: release.epochMs, highlightOffEpochMs: raw.epochMs, observedState: structuredClone(state) };
}

/** An optional off picture may start in the initial state and finish across
 * the actual original release. This requires the complete bound prefix, not a
 * time-proximity guess or a required speech/on/handoff exception. */
export function crossedQueuedTeacherHighlightOff(item, spec, diagnostic, bound) {
  const raw = spec.optionalNaturalHighlightOff, check = spec.check, action = spec.action;
  if (!raw || spec.speechWindow || spec.gameCueWindow || spec.phase !== 'authored-highlight'
    || !bound?.playback?.passed || !Array.isArray(bound.actionTrace)
    || check?.status !== 'ready' || check.phase !== 'initial'
    || check.sceneId !== item.sceneId || diagnostic.sceneId !== item.sceneId
    || diagnostic.triggerActionId !== action.id || diagnostic.triggerActionOrdinal !== check.actionOrdinal
    || diagnostic.triggerActionSha256 !== check.actionSha256
    || diagnostic.expectedPhase !== 'authored-highlight' || diagnostic.expectedTeacherPhase !== 'initial'
    || diagnostic.speechActionId !== (spec.speechId ?? null)
    || item.originalScene.id !== item.sceneId || item.documentKeys?.size !== 1
    || item.invalidations?.length || raw.kind !== 'highlight-change'
    || raw.highlightClassPresent !== false || raw.fromChild !== true
    || raw.target !== action.target || action.type !== 'widget_highlight'
    || check.actionId !== action.id || check.actionSha256 !== excerptSha256(action)
    || !['profile_board_obscured', 'authored_phase_not_observed'].includes(String(diagnostic.error).split('\n')[0])) return null;
  const key = [...item.documentKeys][0], before = diagnostic.stateBefore, after = diagnostic.stateAfterFailure;
  const sameScope = (row, id) => row && row.documentKey === key && [row, row.message].filter(Boolean)
    .every(v => (!Object.hasOwn(v, 'sceneId') || v.sceneId === item.sceneId)
      && (!Object.hasOwn(v, 'actionId') || v.actionId === id)
      && (!Object.hasOwn(v, 'documentKey') || v.documentKey === key));
  const initial = state => state && state.documentKey === key && state.state === 'play'
    && state.level === 0 && state.auto === true && state.autoLoop === true
    && state.paused === true && state.progress === 0 && Number.isFinite(state.score);
  if (!sameScope(raw, action.id) || !initial(raw.state) || !initial(before)
    || after?.documentKey !== key || after.timeOriginMs !== before.timeOriginMs
    || !Number.isFinite(before.timeOriginMs) || before.timeOriginMs <= 0
    || after.level !== 0 || after.auto !== true || after.autoLoop !== true || after.paused !== false
    || !((after.state === 'play' && after.progress === 0)
      || (after.state === 'between' && after.progress > 0))) return null;
  const prepareRef = check.sourceStates?.prepare, releaseRef = check.sourceStates?.release;
  const prepare = item.originalScene.actions.find(a => a.id === prepareRef?.id);
  const releaseAction = item.originalScene.actions.find(a => a.id === releaseRef?.id);
  const point = item.messages.get(action.id), release = item.messages.get(releaseRef?.id);
  if (!prepare || excerptSha256(prepare) !== prepareRef.sha256
    || prepare.state?.demo !== true || prepare.state?.pause !== true || prepare.state?.level !== 1
    || !releaseAction || releaseAction.waitForDemoResult !== true
    || excerptSha256(releaseAction) !== releaseRef.sha256 || releaseRef.ordinal <= check.actionOrdinal
    || !sameScope(point, action.id) || !sameScope(release, releaseAction.id)
    || point.sourceIsParent !== true || release.sourceIsParent !== true
    || point.message?.type !== 'HIGHLIGHT_ELEMENT' || point.message.target !== action.target
    || release.message?.type !== 'SET_WIDGET_STATE' || release.message.waitForDemoResult !== true
    || excerptSha256(release.message.state) !== excerptSha256(releaseAction.state)) return null;
  const measurement = diagnostic.profileWindow, image = diagnostic.screenshotWindow;
  const times = [point.epochMs, raw.state.epochMs, raw.epochMs, before.epochMs,
    measurement?.startedEpochMs, measurement?.endedEpochMs, release.epochMs,
    image?.startedEpochMs, image?.endedEpochMs, after.epochMs];
  if (!times.every(Number.isFinite) || !diagnostic.screenshot?.sha256
    || point.epochMs > raw.state.epochMs || raw.state.epochMs > raw.epochMs
    || raw.epochMs > before.epochMs || before.epochMs > measurement.startedEpochMs
    || measurement.startedEpochMs > measurement.endedEpochMs
    || measurement.endedEpochMs > image.startedEpochMs || image.startedEpochMs > image.endedEpochMs
    || image.endedEpochMs > after.epochMs || raw.epochMs >= release.epochMs
    || measurement.startedEpochMs > release.epochMs || release.epochMs > image.endedEpochMs) return null;
  const proof = (id, ordinal, sha, kind, epoch) => bound.actionTrace.find(row => row.sourceActionId === id
    && row.sourceOrdinal === ordinal && row.sourceActionSha256 === sha && row.kind === kind
    && row.observed?.documentKey === key && row.observed.epochMs === epoch);
  const pointProof = proof(action.id, check.actionOrdinal, check.actionSha256, 'native-message', point.epochMs);
  const releaseProof = proof(releaseAction.id, releaseRef.ordinal, releaseRef.sha256, 'native-message', release.epochMs);
  const offProof = proof(action.id, check.actionOrdinal, check.actionSha256, 'highlight-change', raw.epochMs);
  if (!pointProof || !releaseProof || !offProof || offProof.observed.highlightClassPresent !== false
    || pointProof.observed.messageType !== 'HIGHLIGHT_ELEMENT'
    || releaseProof.observed.messageType !== 'SET_WIDGET_STATE'
    || excerptSha256(releaseProof.observed.state) !== excerptSha256(releaseAction.state)
    || !(pointProof.sequence < offProof.sequence && offProof.sequence < releaseProof.sequence)) return null;
  return { reason: 'optional-initial-highlight-off-capture-crossed-original-teacher-release',
    sceneId: item.sceneId, sourceActionId: action.id, sourceActionSha256: check.actionSha256,
    authoredPhase: 'initial', initialPhaseObserved: false, documentKey: key,
    originalOffEpochMs: raw.epochMs, releaseActionId: releaseAction.id,
    releaseActionSha256: releaseRef.sha256, releaseEpochMs: release.epochMs,
    traceSequences: { highlight: pointProof.sequence, off: offProof.sequence, release: releaseProof.sequence },
    profileWindow: measurement, screenshotWindow: image, screenshot: diagnostic.screenshot,
    observedStateBefore: diagnosticState(before), observedStateAfter: diagnosticState(after),
    originalOptionalCaptureError: diagnostic.error };
}

function completedLearnerLevel(state, level) {
  return state.level === level && state.state === 'between' && state.auto === false && state.autoLoop === false
    && state.paused === false && Number.isInteger(state.levels) && level + 1 < state.levels
    && Number.isInteger(state.roundCount) && state.roundCount > 0
    && state.roundIndex === state.roundCount && state.progress === state.roundCount
    && state.score > 0 && Number.isInteger(state.stars[level]) && state.stars[level] > 0
    && state.levelWins.filter(entry => entry === 'win:' + (level + 1) + ':' + state.stars[level]).length === 1;
}

export function matchesLevelCueRole(source, level, role, progress, cueId) {
  const requested = role === 'entry' && source.entryCaptures?.find(row => row.level === level);
  if (requested && requested.cueId !== cueId) return false;
  if (!source.levelCueRoles) return (cueId === 'praise') === (role === 'completion');
  const configured = source.levelCueRoles[level];
  if (!configured) return false;
  const expected = role === 'completion' ? configured.praise
    : role === 'entry' ? configured.steps[0] ?? configured.goal : configured.steps[progress];
  return typeof expected === 'string' && cueId === expected;
}

export function validateLevelAdvance(row, level, praise) {
  const { before, after, advance, down, up, point } = row;
  assert.ok(advance.selector === classicNextLevelButton && advance.frameDepth === 2
    && advance.geometry.samplePointsHit === true && advance.geometry.samplePoints.length === 9
    && advance.geometry.visible.width >= 44 && advance.geometry.visible.height >= 44
    && point.x >= advance.geometry.visible.left && point.x <= advance.geometry.visible.left + advance.geometry.visible.width
    && point.y >= advance.geometry.visible.top && point.y <= advance.geometry.visible.top + advance.geometry.visible.height,
  'Next-level button was not hit through every classroom parent');
  assert.ok(completedLearnerLevel(before, level) && praise.signal.state.level === level
    && praise.ready.epochMs >= praise.ended.epochMs && before.epochMs >= praise.ready.epochMs,
  'Next level requires real completion and the original praise ready');
  if (before.orchardCompletion) validateOrchardCompletion(before, praise.signal.state);
  validateTrustedPointerTrace([down, up]);
  assert.ok(before.documentKey === row.documentKey && after.documentKey === row.documentKey
    && before.timeOriginMs === after.timeOriginMs && before.timeOriginMs + down.ms >= before.epochMs
    && before.timeOriginMs + up.ms <= after.epochMs && after.level === level + 1 && after.levels === before.levels
    && after.state === 'play' && after.auto === false && after.autoLoop === false && after.paused === false
    && after.progress === 0 && after.score === before.score && after.levelFailures === 0
    && after.stars[level] === before.stars[level] && JSON.stringify(after.levelWins) === JSON.stringify(before.levelWins),
  'Trusted next-level touch did not advance exactly one level and reset its progress');
  return row;
}

export function validateExcerptPointerPair(observed, documentKey) {
  assert.equal(observed?.documentKey, documentKey, 'Original input document changed');
  const { down, up } = validateTrustedPointerTrace(observed.events);
  assert.ok(observed.events.length === 2 && observed.events[0] === down && observed.events[1] === up
    && Number.isFinite(up.ms) && Number.isSafeInteger(down.pointerId) && down.pointerId === up.pointerId,
  'Original touch did not form one uninterrupted pointer pair');
  return { down, up };
}

export async function inputStep(page, game, cdp, step, index, level = null, praise = null, marbleConfig = null) {
  const next = step.input === 'next-level';
  const target = game.locator(next ? classicNextLevelButton
    : 'button.arc-key[data-arc-input=' + JSON.stringify(step.input) + ']');
  await target.waitFor({ state: 'visible', timeout: 10000 });
  if (next) assert.equal(await target.count(), 1, 'Expected one original next-level button');
  await target.evaluate(node => new Promise((resolve, reject) => {
    const deadline = performance.now() + 10000;
    const tick = () => {
      if (!node.isConnected) return reject(new Error('Original control document changed'));
      if (!node.disabled && node.getAttribute('aria-disabled') !== 'true') return resolve();
      if (performance.now() >= deadline) return reject(new Error('Original goal has not enabled controls'));
      requestAnimationFrame(tick);
    }; tick();
  }));
  assert.equal(await target.isEnabled(), true, 'Original goal has not enabled controls');
  const profile = await measureStudentMinimum(page, game.parentFrame(), game);
  assert.equal(profile.passed, true, profile.error);
  const geometry = await measureStudentTarget(page, game, target, profile.frames);
  assert.ok(geometry.visible.width >= 44 && geometry.visible.height >= 44 && geometry.samplePointsHit);
  const label = await target.getAttribute('aria-label') || (next ? (await target.textContent())?.trim() : null);
  if (next) assert.ok(label, 'The original next-level button has no observed label');
  const before = await game.evaluate(marbleConfig ? readMarbleState : readState);
  if (next) assert.ok(completedLearnerLevel(before, level) && before.epochMs >= praise.ready.epochMs,
    'Do not tap before current level completes and its original praise naturally ends');
  let marbleVisual;
  if (marbleConfig) {
    const aimed = marbleRay(before, marbleConfig, level);
    marbleVisual = await observeMarbleTarget(page, game, cdp, before, aimed.index, profile, step.input === 'action', marbleConfig.symbolicCardPaint);
    const latest = await game.evaluate(readMarbleState);
    assert.ok(sameMarbleScope(before, latest) && latest.progress === before.progress
      && latest.marble.angle === before.marble.angle, 'Original launcher changed while checking the visible target');
    assert.deepEqual(latest.marble.canvas, before.marble.canvas, 'Original marble canvas moved before touch');
    marbleVisual.checkEpochMs = latest.epochMs;
    const currentAim = marbleRay(latest, marbleConfig, level);
    if (step.input === 'action') assert.ok(currentAim.safe, 'Original launcher moved out of the safe ray before firing');
    else assert.equal(step.input, currentAim.direction, 'Original launcher steering direction changed');
  }
  const projection = await projectBrowserInput(page, game, target);
  assert.ok(projection.point.x >= geometry.visible.left && projection.point.x <= geometry.visible.left + geometry.visible.width
    && projection.point.y >= geometry.visible.top && projection.point.y <= geometry.visible.top + geometry.visible.height
    && await target.isEnabled(), 'Original projected input target changed before touch');
  await target.evaluate(node => {
    const events = [], all = [];
    window.__miraExcerptPointerObservation = { events, all, documentKey: window.__miraExcerptDocumentKey };
    const listener = e => {
      const row = { type: e.type, trusted: e.isTrusted, pointerType: e.pointerType, pointerId: e.pointerId,
        ms: performance.now(), x: e.clientX, y: e.clientY };
      if (all.length < 20) all.push({ ...row, matched: e.composedPath().includes(node), targetTag: e.target?.tagName });
      if (e.composedPath().includes(node)) events.push(row);
    };
    const types = ['pointerdown', 'pointerup', 'pointercancel'];
    for (const type of types) document.addEventListener(type, listener, true);
    window.__miraExcerptPointerDispose = () => {
      for (const type of types) document.removeEventListener(type, listener, true);
    };
  });
  try {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...projection.point, id: 0, radiusX: 1, radiusY: 1, force: 1 }] });
    try { await new Promise(done => setTimeout(done, step.holdMs)); }
    finally { await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); }
    await new Promise(done => setTimeout(done, step.settleMs));
    const observed = await game.evaluate(() => window.__miraExcerptPointerObservation);
    let down, up;
    try {
      ({ down, up } = validateExcerptPointerPair(observed, before.documentKey));
    } catch (error) {
      error.originalTouchObservation = { step, expectedDocumentKey: before.documentKey, point: projection.point,
        observed, outerTarget: await page.evaluate(point => {
          const element = document.elementFromPoint(point.x, point.y);
          return element && { tag: element.tagName, id: element.id, className: element.className };
        }, projection.point).catch(() => null) };
      throw error;
    }
    if (marbleConfig && step.input === 'action') {
      await game.waitForFunction(({ progress, failures, documentKey }) => {
        const state = window.__miraExcerptRead?.();
        return state?.documentKey !== documentKey || state.progress !== progress || state.failures !== failures;
      }, before, { timeout: 5000 });
    }
    const after = await game.evaluate(marbleConfig ? readMarbleState : readState);
    assert.equal(after.documentKey, before.documentKey);
    const row = { stepIndex: index, label,
      point: projection.point, holdMs: step.holdMs, settleMs: step.settleMs, documentKey: before.documentKey,
      before, down, up, after };
    if (marbleConfig) row.marbleControl = { input: step.input, frameDepth: profile.frames.length, geometry, visual: marbleVisual };
    if (!next) return row;
    row.advance = { selector: classicNextLevelButton, frameDepth: profile.frames.length, geometry, praise };
    return validateLevelAdvance(row, level, praise);
  } finally { await game.evaluate(() => window.__miraExcerptPointerDispose?.()).catch(() => {}); }
}

// The approved template advances the projectile at fixed vx until it crosses
// y=229. The last frame can overshoot that line by at most the stock 0.05s cap.
function observedSymbolicPairs(world, config) {
  return !Object.hasOwn(config, 'symbolicPairs') || world?.listenOnly === true && world.stockPairRule === true
    && JSON.stringify(world.queue) === JSON.stringify(config.queue)
    && JSON.stringify(world.symbolicPairs) === JSON.stringify(config.symbolicPairs);
}

export function marbleRay(state, config, level) {
  const w = state?.marble, canvas = w?.canvas;
  const { queue } = config;
  const sum = Object.hasOwn(config, 'total');
  assert.ok(!sum || Number.isSafeInteger(config.total) && w?.total === config.total,
    'Original magnetMarbles total changed');
  assert.ok(state?.state === 'play' && state.level === level && state.auto === false && state.autoLoop === false
    && state.paused === false && state.controlsDisabled === false && state.documentVisible === true
    && w && w.air === false && Number.isFinite(w.delay) && w.delay <= 0 && w.x === 640 && w.y === 534
    && Number.isFinite(w.angle) && Math.abs(w.angle) <= .79 && typeof w.help === 'boolean'
    && Number.isFinite(w.time) && w.time >= 0 && Number.isFinite(w.speed) && w.speed >= 320 && w.speed <= 720
    && Number.isFinite(w.drift) && w.drift >= 0 && w.drift <= 34
    && Number.isInteger(w.width) && w.width >= 92 && w.width <= 200
    && Number.isInteger(w.height) && w.height >= 82 && w.height <= 128
    && Array.isArray(w.queue) && queue.length > 0 && JSON.stringify(w.queue) === JSON.stringify(queue)
    && Number.isInteger(w.i) && w.i >= 0 && w.i < queue.length && w.i === state.progress && w.i === state.roundIndex
    && Array.isArray(w.targets) && w.targets.length >= queue.length && w.targets.length <= 8
    && w.targets.every(t => Number.isInteger(t.value) && typeof t.used === 'boolean'
      && Number.isFinite(t.x) && t.x >= 225 + w.width / 2 && t.x <= 1055 - w.width / 2)
    && ['speed', 'drift', 'width', 'height'].every(key => w[key] === config[key])
    && w.targets.length === config.targets.length
    && w.targets.every((t, i) => t.x === config.targets[i].x && t.value === config.targets[i].value)
    && w.targets.filter(t => t.used).length === w.i && canvas?.visible === true
    && ['left', 'top', 'width', 'height', 'viewportWidth', 'viewportHeight'].every(k => Number.isFinite(canvas[k]))
    && canvas.width > 0 && canvas.height > 0, 'Original magnetMarbles aim state is unavailable or changed');
  assert.ok(observedSymbolicPairs(w, config), 'Original magnetMarbles symbolic pairs changed');
  const required = config.symbolicPairs?.find(([token]) => token === queue[w.i])?.[1] ?? queue[w.i];
  const matches = w.targets.filter(t => !t.used && (sum ? t.value + queue[w.i] === config.total : t.value === required));
  assert.equal(matches.length, 1, 'Original magnetMarbles target is no longer unique');
  const target = matches[0], index = w.targets.indexOf(target);
  const visibleX = x => canvas.left + x / 1280 * canvas.width;
  const visibleY = y => canvas.top + y / 720 * canvas.height;
  assert.ok(visibleX(target.x - w.drift - w.width / 2) >= 0
    && visibleX(target.x + w.drift + w.width / 2) <= canvas.viewportWidth
    && visibleY(229 - w.height / 2) >= 0 && visibleY(229 + w.height / 2) <= canvas.viewportHeight,
  'Original magnetMarbles target is outside the visible canvas');
  const vx = Math.sin(w.angle) * w.speed * (w.help ? .83 : 1);
  const x = 640 + Math.tan(w.angle) * (534 - 229);
  const low = Math.min(x, x + vx * .05), high = Math.max(x, x + vx * .05);
  const worst = Math.max(Math.abs(low - target.x), Math.abs(high - target.x)) + w.drift;
  const safe = low >= 225 && high <= 1055 && worst < w.width / 2 + (w.help ? 17 : 3)
    && w.targets.every((other, i) => i === index || other.used
      || worst < Math.max(low - other.x - w.drift, other.x - w.drift - high, 0));
  const delta = Math.atan2(target.x - 640, 534 - 229) - w.angle;
  return { index, safe, direction: delta < 0 ? 'left' : 'right',
    holdMs: Math.max(28, Math.min(100, Math.round(Math.abs(delta) / 1.7 * 750))) };
}

export function marbleVisualRegion(w, index, card) {
  const { width, height } = card ?? w;
  return [(w.targets[index].x - width / 2 - w.drift) / 1280, (229 - height / 2) / 720,
    (width + 2 * w.drift) / 1280, height / 720];
}

export function marblePaintPixels(pixels, help) {
  const [r, g, b] = help ? [249, 213, 138] : [182, 212, 165];
  let count = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i] === r && pixels[i + 1] === g && pixels[i + 2] === b && pixels[i + 3] === 255) count++;
  }
  assert.ok(count >= 12 && count * 5 >= pixels.length / 4, 'Stock marble paint is not visible in the real classroom frame');
  return count;
}

export function symbolicMarbleCardPixels(pixels, width, height, card) {
  const matches = (offset, color) => pixels[offset] === color[0] && pixels[offset + 1] === color[1]
    && pixels[offset + 2] === color[2] && pixels[offset + 3] === 255;
  let fill = 0, ink = 0, left = width, right = -1, top = height, bottom = -1;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const offset = (y * width + x) * 4;
    if (matches(offset, card.fill)) fill++;
    if (x >= Math.ceil(width * .2) && x < Math.floor(width * .8)
        && y >= Math.ceil(height * .1) && y < Math.floor(height * .9) && matches(offset, card.ink)) {
      ink++;
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
    }
  }
  assert.ok(fill >= 12 && fill * 5 >= width * height, 'Original marble card fill is not visible');
  assert.ok(ink >= 12 && right - left + 1 >= 3 && bottom - top + 1 >= 7,
    'Original marble card center is missing visible number ink');
  return fill;
}

async function observeMarbleTarget(page, game, cdp, state, index, profile, firing, card) {
  const { frames } = profile;
  assert.equal(frames.length, 2, 'Original marble target does not have two visible classroom frames');
  const region = marbleVisualRegion(state.marble, index, card);
  const geometry = await measureVisibleElement(game.locator('canvas#gm'), frames, region);
  const { bounds, visible } = geometry;
  assert.ok(bounds.width > 0 && bounds.height > 0
    && ['left', 'top', 'width', 'height'].every(k => Math.abs(bounds[k] - visible[k]) <= .5),
  'Original marble target is clipped by the classroom');
  const result = { region, frames, geometry, index, documentKey: state.documentKey };
  if (!firing) return result;
  const x = Math.ceil(visible.left), y = Math.ceil(visible.top);
  const clip = { x, y, width: Math.floor(visible.left + visible.width) - x,
    height: Math.floor(visible.top + visible.height) - y };
  assert.ok(clip.width > 0 && clip.height > 0, 'Original marble target has no visible pixels');
  // Screenshot capture must not install temporary viewport emulation between
  // touch gestures. Clip the current compositor surface from the input session.
  const { data: base64 } = await cdp.send('Page.captureScreenshot', {
    format: 'png', fromSurface: true, captureBeyondViewport: false, clip: { ...clip, scale: 1 },
  });
  const png = Buffer.from(base64, 'base64');
  const { pixels, width, height } = await readPixels(page, 'data:image/png;base64,' + base64);
  assert.ok(width === clip.width && height === clip.height, 'Original marble crop dimensions changed');
  result.paint = { clip, sha256: bytesSha(png), base64, matchingPixels: card
    ? symbolicMarbleCardPixels(pixels, width, height, card) : marblePaintPixels(pixels, state.marble.help) };
  return result;
}

function sameMarbleScope(before, after) {
  return before.documentKey === after.documentKey && before.timeOriginMs === after.timeOriginMs
    && before.level === after.level && before.failures === after.failures && after.auto === false
    && after.autoLoop === false && after.paused === false && after.marble
    && JSON.stringify(before.marble.queue) === JSON.stringify(after.marble.queue);
}

export async function aimedMarbleInput(page, game, cdp, step, index, level, config, cue, diagnostic) {
  const { corrections } = diagnostic;
  for (let iteration = 0; iteration <= 12; iteration++) {
    await game.waitForFunction(({ level, progress }) => {
      const marble = window.__miraExcerptMarbleRead?.();
      const state = window.__miraExcerptRead?.();
      return marble && !marble.air && marble.delay <= 0 && state?.level === level
        && state.progress === progress && state.state === 'play' && state.controlsDisabled === false;
    }, { level, progress: cue.signal.state.progress }, { timeout: 3000 });
    const state = await game.evaluate(readMarbleState);
    diagnostic.latest = state;
    const aim = marbleRay(state, config, level);
    assert.ok(cue.signal.state.progress === state.progress && cue.signal.state.level === level
      && cue.ready.epochMs >= cue.ended.epochMs && state.epochMs >= cue.ready.epochMs,
    'Original marble prompt has not naturally ended for this current target');
    if (aim.safe) {
      const row = await inputStep(page, game, cdp, step, index, level, null, config);
      diagnostic.firing = row;
      const { before, after } = row;
      const locked = marbleRay(before, config, level).index;
      assert.ok(sameMarbleScope(before, after) && (!Object.hasOwn(config, 'total') || after.marble.total === config.total)
        && observedSymbolicPairs(after.marble, config)
        && after.progress === before.progress + 1
        && after.marble.i === before.marble.i + 1 && after.marble.locked === locked
        && after.score > before.score && after.marble.angle === before.marble.angle
        && after.marble.targets.length === before.marble.targets.length
        && before.marble.targets.every((t, i) => {
          const result = after.marble.targets[i];
          return result.x === t.x && result.value === t.value && result.used === (i === locked || t.used);
        }), 'Original marble did not lock the matching target exactly once');
      return { ...row, marbleAim: { corrections } };
    }
    if (iteration === 12) break;
    const row = await inputStep(page, game, cdp, { input: aim.direction, holdMs: aim.holdMs, settleMs: 55 },
      index, level, null, config);
    corrections.push(row);
    const { before, after } = row;
    assert.ok(sameMarbleScope(before, after) && (!Object.hasOwn(config, 'total') || after.marble.total === config.total)
      && observedSymbolicPairs(after.marble, config)
      && before.progress === after.progress && before.score === after.score
      && before.marble.locked === after.marble.locked && JSON.stringify(before.marble.targets) === JSON.stringify(after.marble.targets)
      && (aim.direction === 'left' ? after.marble.angle <= before.marble.angle : after.marble.angle >= before.marble.angle),
    'Trusted marble correction changed the round or moved in the wrong direction');
  }
  throw new Error('Trusted corrections could not reach a unique original marble target');
}

export function validateTaskReplay(value, spec, recording, goalClip, resources, errorCue = null) {
  const { before, after, control, inputTrace, cueTrace, audioRows } = value;
  assert.deepEqual(value.source, spec, 'Replay original source changed');
  const afterErrors = spec.role === 'after-errors';
  if (Object.hasOwn(spec, 'role')) assert.equal(spec.role, 'after-errors');
  if (afterErrors) assert.ok(Number.isInteger(spec.afterStepIndex) && spec.afterStepIndex >= 1
    && errorCue?.passed === true && errorCue.source.cueId === spec.afterErrorCueId
    && !Object.hasOwn(errorCue.source, 'role') && errorCue.source.goalActionId === spec.goalActionId
    && errorCue.source.goalSha256 === spec.goalSha256
    && errorCue.playingState.documentKey === before.documentKey && errorCue.playingState.failures >= 2
    && errorCue.playingState.help === true && errorCue.playingState.progress === 0 && errorCue.playingState.score === 0
    && errorCue.playingState.roundIndex === 0 && errorCue.playingState.timeOriginMs === before.timeOriginMs
    && errorCue.triggerStepIndex === spec.afterStepIndex
    && value.priorErrorCaptureId === errorCue.captureId && before.epochMs >= errorCue.clip.endedEpochMs,
  'Replay precedes the observed two-error cue natural end');
  const zero = (state, cue = false) => {
    assert.ok(state && state.documentKey === before.documentKey && typeof state.documentKey === 'string'
      && state.documentKey && Number.isFinite(state.epochMs)
      && state.state === 'play' && state.level === 0 && state.auto === false && state.autoLoop === false
      && state.paused === false && state.progress === 0 && state.score === 0
      && (afterErrors ? state.failures === before.failures && state.failures >= 2
        && state.roundIndex === 0 && state.help === true && state.documentVisible === true
        && Number.isFinite(state.levelFailures) && state.levelFailures >= 2 && state.levelFailures === before.levelFailures
        && Number.isFinite(state.roundFailures) && state.roundFailures >= 2 && state.roundFailures === before.roundFailures
        : state.failures === 0)
      && Array.isArray(state.stars) && state.stars.length === 0,
    'Replay changed the original zero state or current task');
    if (Object.hasOwn(state, 'sceneId')) assert.equal(state.sceneId, value.sceneId);
    if (Object.hasOwn(state, 'actionId')) assert.equal(state.actionId, spec.goalActionId);
    if (afterErrors) assert.equal(state.timeOriginMs, before.timeOriginMs);
    if (cue) assert.ok(Number.isFinite(state.timeOriginMs) && state.timeOriginMs === before.timeOriginMs
      && state.cueId === (afterErrors && state === before ? spec.afterErrorCueId : spec.cueId) && state.cueStatus === 'ready'
      && state.cueBasis === 'last-observed-game-cue', 'Replay current cue or clock changed');
  };
  const scope = row => {
    for (const source of [row, row.message].filter(Boolean)) {
      if (Object.hasOwn(source, 'sceneId')) assert.equal(source.sceneId, value.sceneId, 'Explicit replay scene changed');
      if (Object.hasOwn(source, 'actionId')) assert.equal(source.actionId, spec.goalActionId, 'Explicit replay action changed');
      if (Object.hasOwn(source, 'documentKey')) assert.equal(source.documentKey, before.documentKey, 'Explicit replay document changed');
    }
  };
  for (const state of [before, after]) zero(state, true);
  assert.ok(before.epochMs >= goalClip.endedEpochMs && after.epochMs >= before.epochMs,
    'Original goal has not naturally ended');
  assert.equal(goalClip.sourceDocumentKey, before.documentKey, 'Current game goal came from another document');
  const goalPlaying = goalClip.events.filter(e => e.type === 'playing' && e.trusted === true);
  assert.ok(goalPlaying.length === 1 && Number.isFinite(goalPlaying[0].ms)
    && Math.abs(before.timeOriginMs - (goalClip.startedEpochMs - goalPlaying[0].ms)) <= .01,
  'Original goal clock changed');
  assert.equal(value.goalEndedEpochMs, goalClip.endedEpochMs);
  const box = control.geometry.visible;
  assert.ok(control.name === '重听老师' && control.unique === true && control.enabled === true
    && box.width >= 44 && box.height >= 44 && control.geometry.samplePointsHit === true
    && control.geometry.samplePoints.length === 9 && control.point.x >= box.left
    && control.point.x <= box.left + box.width && control.point.y >= box.top
    && control.point.y <= box.top + box.height, 'Public replay control is not usable');
  const expectedPoints = [[.5,.5],[.25,.25],[.75,.25],[.25,.75],[.75,.75]]
    .map(([x,y]) => ({x:box.left+x*box.width,y:box.top+y*box.height}))
    .concat([{x:box.left+1,y:box.top+box.height/2},{x:box.left+box.width-1,y:box.top+box.height/2},
      {x:box.left+box.width/2,y:box.top+1},{x:box.left+box.width/2,y:box.top+box.height-1}]);
  assert.ok(expectedPoints.every((p,i) => Math.abs(p.x-control.geometry.samplePoints[i].x)<=.5
    && Math.abs(p.y-control.geometry.samplePoints[i].y)<=.5), 'Replay nine-point witness changed');
  assert.deepEqual(inputTrace.map(r => r.event.type), ['pointerdown', 'pointerup', 'click'], 'Replay requires exactly one click');
  let last = before.epochMs;
  for (const row of inputTrace) {
    scope(row);
    assert.ok(row.fromChild === true && row.documentKey === before.documentKey
      && row.event.trusted === true && row.event.label === '重听老师'
      && row.epochMs >= last && row.epochMs === before.timeOriginMs + row.event.ms
      && (row.event.type === 'click' || row.event.pointerType === 'touch'), 'Replay input was not trusted in this document');
    last = row.epochMs;
  }
  assert.equal(audioRows.length, 2, 'Replay needs one natural original clip');
  const [playing, ended] = audioRows;
  for (const row of audioRows) {
    scope(row);
    assert.ok(row.fromChild === true && row.timeOriginMs === before.timeOriginMs
      && Number.isFinite(row.event.ms) && row.epochMs === row.timeOriginMs + row.event.ms,
    'Replay audio clock or source role changed');
  }
  assert.ok(playing.event.type === 'playing' && ended.event.type === 'ended'
    && playing.event.trusted === true && ended.event.trusted === true
    && playing.clipId === ended.clipId && playing.documentKey === goalClip.sourceDocumentKey
    && ended.documentKey === playing.documentKey && playing.timeOriginMs === ended.timeOriginMs
    && playing.epochMs >= last && ended.epochMs > playing.epochMs && after.epochMs >= ended.epochMs,
  'Replay audio clock, source document or natural end changed');
  const observation = resolveExcerptAudio(playing, recording, resources);
  assert.deepEqual(resolveExcerptAudio(ended, recording, resources), observation);
  const natural = summarizeExcerptAudio(ended, recording.servedAudioPath);
  assert.equal(natural.passed, true, 'Replayed original audio did not naturally finish');
  assert.ok(Math.abs(playing.event.duration * 1000 - recording.pcm.durationMs) <= 1);
  assert.ok(cueTrace.some(r => r.cueId === spec.cueId && r.status === 'playing')
    && cueTrace.some(r => r.cueId === spec.cueId && r.status === 'ready' && r.epochMs >= ended.epochMs),
  'Current replay cue was not observed');
  for (const row of cueTrace) {
    scope(row); zero(row.state);
    assert.ok(row.fromChild === true && row.documentKey === before.documentKey
      && row.epochMs >= before.epochMs && row.epochMs <= after.epochMs
      && row.state.epochMs >= before.epochMs && row.state.epochMs <= after.epochMs
      && (row.cueId === null && row.status === 'ready' && row.epochMs <= playing.epochMs
        || afterErrors && row.cueId === spec.afterErrorCueId && row.status === 'ready' && row.epochMs <= playing.epochMs
        || row.cueId === spec.cueId && ['playing', 'ready'].includes(row.status)), 'Wrong or failed replay cue');
  }
  assert.deepEqual(value.invalidations, [], 'Replay was invalidated');
  for (const row of value.stateTrace) {
    scope(row); zero(row.state);
    assert.ok(row.kind === 'state' && row.documentKey === before.documentKey
      && row.epochMs >= before.epochMs && row.epochMs <= after.epochMs
      && row.state.epochMs >= before.epochMs && row.state.epochMs <= after.epochMs,
    'Replay received a reset, progress change or another action');
  }
  return { ...value, schemaVersion: 'mira.courseware.current-task-replay.v1', passed: true,
    clip: { actionId: recording.actionId, actionSha256: recording.actionSha256,
      audioPath: recording.audioPath, observedAudioPath: recording.servedAudioPath,
      pathBinding: 'stock-private-pcm-url-projection', sha256: recording.wave.sha256,
      sourceDocumentKey: playing.documentKey, timeOriginMs: playing.timeOriginMs,
      startedEpochMs: playing.epochMs, endedEpochMs: ended.epochMs,
      durationMs: playing.event.duration * 1000, playbackRate: playing.event.rate,
      muted: playing.event.muted, interrupted: false, rawInterrupted: natural.rawInterrupted,
      events: ended.events, sourceObservation: observation } };
}

async function observeTaskReplay(page, native, game, cdp, item, bound, records, resources, pending,
  spec = item.replayAfterHandoff, errorCue = null) {
  const recording = item.recordings.find(r => r.actionId === spec.goalActionId);
  const goal = bound.playback.clips.find(c => c.actionId === spec.goalActionId);
  assert.ok(goal && recording, 'Original current goal is missing');
  assert.ok(item.captures.some(c => c.phase === 'original-handoff'
    && c.triggerActionId === spec.handoffActionId && c.state.progress === 0 && c.state.score === 0),
  'Original handoff zero picture is missing');
  const target = game.locator('button.arc-voice[aria-label="重听老师"]:visible,button.g-replay-cue[aria-label="重听老师"]:visible');
  assert.equal(await target.count(), 1, 'Public replay control is not unique');
  await target.waitFor({ state: 'visible' }); assert.equal(await target.isEnabled(), true);
  const profile = await measureStudentMinimum(page, native, game); assert.equal(profile.passed, true);
  const geometry = await measureStudentTarget(page, game, target, profile.frames);
  assert.ok(geometry.visible.width >= 44 && geometry.visible.height >= 44
    && geometry.samplePointsHit && geometry.samplePoints.length === 9, 'Public replay control is too small or blocked');
  const projection = await projectBrowserInput(page, game, target);
  const before = await game.evaluate(() => window.__miraExcerptReplayRead());
  const recordMark = records.length, replayMark = item.replayRecords.length, invalidationMark = item.invalidations.length;
  const value = { sceneId: item.sceneId, source: structuredClone(spec), goalEndedEpochMs: goal.endedEpochMs,
    before, control: { name: '重听老师', unique: true, enabled: true, geometry, point: projection.point },
    ...(errorCue ? { priorErrorCaptureId: errorCue.captureId } : {}) };
  try {
    assert.ok(before.epochMs >= goal.endedEpochMs
      && before.cueId === (errorCue ? spec.afterErrorCueId : spec.cueId) && before.cueStatus === 'ready'
      && before.progress === 0 && before.score === 0 && before.auto === false, 'Original goal is not ready for replay');
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...projection.point, id: 0, radiusX: 1, radiusY: 1, force: 1 }] });
    try { await new Promise(done => setTimeout(done, 90)); }
    finally { await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); }
    const deadline = Date.now() + recording.pcm.durationMs + 10000;
    while (Date.now() < deadline) {
      await Promise.all(pending);
      const ended = records.slice(recordMark).find(r => r.kind === 'audio' && r.event.type === 'ended');
      const ready = item.replayRecords.slice(replayMark).some(r => r.kind === 'replay-cue'
        && r.cueId === spec.cueId && r.status === 'ready');
      if (ended && ready) break;
      await new Promise(done => setTimeout(done, 20));
    }
    value.after = await game.evaluate(() => window.__miraExcerptReplayRead());
    const rows = records.slice(recordMark).filter(r => r.epochMs >= before.epochMs);
    const replay = item.replayRecords.slice(replayMark).filter(r => r.epochMs >= before.epochMs);
    value.inputTrace = replay.filter(r => r.kind === 'replay-input');
    value.cueTrace = replay.filter(r => r.kind === 'replay-cue');
    value.audioRows = rows.filter(r => r.kind === 'audio' && ['playing', 'ended'].includes(r.event.type));
    value.stateTrace = rows.filter(r => r.kind !== 'audio');
    value.invalidations = item.invalidations.slice(invalidationMark);
    return validateTaskReplay(value, spec, recording, goal, resources, errorCue);
  } catch (error) {
    error[errorCue ? 'replayAfterErrors' : 'replayAfterHandoff'] = { ...value, passed: false, error: error.message }; throw error;
  }
}

export function captureFailureContext(item, spec) {
  assert.equal(item.originalScene.id, item.sceneId, 'Diagnostic scene differs from its original scene');
  const index = item.originalScene.actions.findIndex(action => action.id === spec.action.id);
  assert.ok(index >= 0 && excerptSha256(item.originalScene.actions[index]) === excerptSha256(spec.action),
    'Diagnostic action differs from the frozen original');
  return { sceneId: item.sceneId, authoredStageId: item.originalScene.stageId ?? null,
    triggerActionId: spec.action.id, triggerActionOrdinal: index + 1,
    triggerActionSha256: excerptSha256(spec.action), expectedPhase: spec.phase,
    expectedTeacherPhase: spec.check?.phase ?? spec.teacherPhase ?? null,
    speechActionId: spec.speechId ?? null };
}

const diagnosticState = value => value ? Object.fromEntries(['documentKey', 'timeOriginMs', 'epochMs',
  'state', 'level', 'auto', 'autoLoop', 'paused', 'progress', 'score', 'failures']
  .filter(key => Object.hasOwn(value, key)).map(key => [key, value[key]])) : null;

export function bindFailureDiagnosticTrace(diagnostic, trace) {
  const key = diagnostic.stateBefore?.documentKey, cutoff = diagnostic.profileWindow?.endedEpochMs;
  const conflict = trace.some(row => row.observed?.documentKey && key && row.observed.documentKey !== key);
  const prefix = !conflict && Number.isFinite(cutoff) ? trace.filter(row =>
    Number.isFinite(row.observed?.epochMs) && row.observed.epochMs <= cutoff) : [];
  const observed = prefix.some(row => row.sourceActionId === diagnostic.triggerActionId
    && row.sourceOrdinal === diagnostic.triggerActionOrdinal
    && row.sourceActionSha256 === diagnostic.triggerActionSha256);
  return { ...diagnostic, actionTraceAssociation: { status: conflict ? 'document-conflict'
    : observed ? 'bound-original-action-observed' : 'original-action-not-bound-in-recorded-prefix',
    basis: 'existing original action trace before the recorded measurement end; not a presentation clock',
    actualTracePrefixLastActions: prefix.slice(-8).map(row => ({ kind: row.kind,
      sourceActionId: row.sourceActionId, sourceOrdinal: row.sourceOrdinal,
      sourceActionSha256: row.sourceActionSha256, bindingBasis: row.bindingBasis,
      observed: { ...diagnosticState(row.observed),
        ...(Object.hasOwn(row.observed ?? {}, 'isTrusted') ? { isTrusted: row.observed.isTrusted } : {}),
        ...(Object.hasOwn(row.observed ?? {}, 'messageType') ? { messageType: row.observed.messageType } : {}),
        ...(row.observed?.state && typeof row.observed.state === 'object'
          ? { state: Object.fromEntries(['demo', 'pause', 'level'].filter(k => Object.hasOwn(row.observed.state, k))
            .map(k => [k, row.observed.state[k]])) } : {}) } })) } };
}

export function readLateVisualPhase(phase) {
  const state = window.__miraExcerptRead?.(), g = window.K?.game?.current;
  if (!state || !g || state.auto || state.autoLoop || state.paused) return null;
  if (phase === 'after-two-errors') {
    const hint = g.bubbleObj;
    if (state.state !== 'play' || state.failures < 2 || g.levelMisses < 2 || hint?.kind !== 'no'
        || !hint.text || !(hint.t > 0 && hint.t <= hint.dur - .3)) return null;
    return { state, hint: { kind: hint.kind, levelMisses: g.levelMisses, text: hint.text, duration: hint.dur, elapsed: hint.t } };
  }
  const button = document.querySelector('#gcard .card #g-next');
  if (state.state !== 'between' || !g.stars[g.level] || !window.K.log.some(row => typeof row === 'string' && row.startsWith('win:' + (g.level + 1) + ':'))
      || !button?.checkVisibility({ opacityProperty: true, visibilityProperty: true })
      || button.disabled || button.getBoundingClientRect().width <= 0) return null;
  return { state, nextCard: true };
}

export function sameLateVisualPhase(before, after, phase, step) {
  assert.ok(before && after && step && before.state.documentKey === after.state.documentKey
    && before.state.documentKey === step.after.documentKey && step.after.epochMs <= before.state.epochMs
    && before.state.epochMs <= after.state.epochMs && ['state', 'level', 'progress', 'score', 'failures']
      .every(key => step.after[key] === before.state[key] && before.state[key] === after.state[key]),
  'Late visual state changed or is not bound to the trusted input');
  if (phase === 'after-two-errors') {
    assert.ok(step.after.failures >= 2 && step.after.failures > step.before.failures
      && before.hint.levelMisses === after.hint.levelMisses && before.hint.levelMisses >= 2
      && before.hint.kind === 'no' && after.hint.kind === 'no'
      && before.hint.text === after.hint.text && before.hint.duration === after.hint.duration
      && before.hint.elapsed <= after.hint.elapsed, 'The current second-error hint was not rendered');
  } else {
    assert.ok(step.before.state === 'play' && step.after.state === 'between'
      && step.before.progress < step.after.progress && before.nextCard && after.nextCard,
    'The current next-level card was not rendered');
  }
}

export async function captureSpeechPicture(readReadyState, screenshot, readGeometry, persist, initial, spec) {
  const before = await readReadyState();
  validateSpeechCaptureStates(initial, before, spec);
  const bytes = await screenshot();
  // Sample the owning state immediately, before I/O or decoding the measured PNG.
  const [state, geometry] = await Promise.allSettled([readReadyState(), readGeometry()]);
  await persist(bytes);
  if (state.status === 'rejected') throw state.reason;
  validateSpeechCaptureStates(before, state.value, spec);
  if (geometry.status === 'rejected') throw geometry.reason;
  return { before, after: state.value, geometry: geometry.value, bytes };
}

async function capture(page, native, game, item, spec, workspace) {
  const read = spec.gameCueWindow || spec.levelStep ? () => window.__miraExcerptGameCueRead() : readState;
  const before = await game.evaluate(read);
  if (spec.speechWindow) validateSpeechCaptureStates(before, before, spec);
  if (spec.levelStep) {
    validateLevelStepPictureState(spec.levelStep, before);
    validateFallingTileRound(before, item.levelSequence?.fallingTileLevels);
  }
  const success = spec.gameCueWindow?.spec.role === 'after-round-success';
  const cueState = success ? (state, expected) => validateSuccessCueState(state, expected, true,
    spec.gameCueWindow.spec.completionBasis === 'orchardCatch-full-baskets.v1') : validateGameCueState;
  if (spec.gameCueWindow) cueState(before, spec.gameCueWindow.playingState);
  const iframeTitle = await readExcerptFrameTitle(game);
  let images, profile = null, targetVisibility = null;
  const profileWindow = { startedEpochMs: null, endedEpochMs: null };
  let depotBefore = null, depotAfter = null;
  let lateBefore, lateAfter, lateVisual;
  try {
    images = await game.evaluateHandle(waitForVisibleGameImages);
    if (success) {
      // A result is a different role. It never claims controls usable through
      // a completion card; the original handoff/input profiles stay mandatory.
      const visibleOwner = await game.frameElement();
      try { assert.equal(await visibleOwner.isVisible(), true, 'Success iframe is hidden'); }
      finally { await visibleOwner.dispose(); }
    } else {
      profileWindow.startedEpochMs = Date.now();
      profile = await measureStudentMinimum(page, native, game, { diagnosticsOnFailure: true });
      profileWindow.endedEpochMs = Date.now();
      assert.equal(profile.passed, true, profile.error);
    }
    targetVisibility = spec.check ? await observeTeachingTargetVisibility(game, spec.check, profile) : null;
    if (targetVisibility) assert.ok(targetVisibility.status === 'observed'
      || targetVisibility.status === 'pending' && targetVisibility.reason === 'authored_highlight_not_observed',
    targetVisibility.reason ?? 'Original target was not observed');
    const visualChecks = spec.speechWindow && spec.phase === 'teacher-first-result'
      ? item.resultVisualChecks.filter(check => check.speechActionId === spec.speechId) : spec.lateVisual?.checks ?? [];
    if (spec.lateVisual) {
      const active = await game.waitForFunction(readLateVisualPhase, spec.lateVisual.phase, { timeout: 3000 });
      lateBefore = await active.jsonValue();
      await active.dispose();
    }
    const card = spec.lateVisual?.phase === 'level-complete'
      ? game.locator('#gcard .card:has(#g-next)') : null;
    const [priorGeometry, cardBefore] = await Promise.all([
      visualChecks.length ? measureResultVisualTargets(page, game, profile, visualChecks) : [],
      card ? measureVisibleElement(card, profile.frames) : null,
    ]);
    const readDepot = () => game.evaluate(() => {
      const sample = window.__miraExcerptRead();
      const game = window.K.game.current;
      const { level, w } = game.data;
      const { map, items, docks } = level;
      return { sample, config: { map, items, docks }, clock: game.t, slideStart: w.slideStart,
        previous: w.old?.items, positions: w.state?.items };
    });
    if (spec.depotLevels) depotBefore = await readDepot();
    const captureId = item.sceneId + '-' + randomUUID(), filename = path.join(workspace, captureId + '.png');
    const readResultGeometry = () => visualChecks.length
      ? measureResultVisualTargets(page, game, profile, visualChecks) : [];
    const precise = spec.speechWindow && !spec.depotLevels;
    const shot = precise ? await captureSpeechPicture(() => images.evaluate(ready => {
      const state = window.__miraExcerptRead();
      ready.verify();
      return state;
    }), () => page.screenshot({ type: 'png', scale: 'css' }), readResultGeometry,
    bytes => writeFile(filename, bytes, { flag: 'wx', mode: 0o600 }), before, spec) : null;
    const bytes = shot?.bytes ?? await page.screenshot({ path: filename, scale: 'css' });
    if (spec.lateVisual) lateAfter = await game.evaluate(readLateVisualPhase, spec.lateVisual.phase);
    if (spec.depotLevels) depotAfter = await readDepot();
    if (!shot) await images.evaluate(ready => ready.verify());
    const after = shot?.after ?? await game.evaluate(read);
    if (spec.speechWindow) validateSpeechCaptureStates(before, after, spec);
    if (depotBefore) validateDepotState(depotBefore, depotAfter, spec, before, after);
    if (spec.gameCueWindow) cueState(after, spec.gameCueWindow.playingState);
    if (spec.levelStep) {
      validateLevelStepPictureState(spec.levelStep, after);
      validateFallingTileRound(after, item.levelSequence?.fallingTileLevels);
    }
    const [afterGeometry, cardAfter] = await Promise.all([
      shot?.geometry ?? readResultGeometry(),
      card ? measureVisibleElement(card, profile.frames) : null,
    ]);
    const pixels = visualChecks.length ? await readBoundResultPixels(page, visualChecks, bytes, priorGeometry,
      afterGeometry, spec.lateVisual?.phase) : undefined;
    if (spec.lateVisual) {
      sameLateVisualPhase(lateBefore, lateAfter, spec.lateVisual.phase, spec.lateVisual.step);
      lateVisual = { ...pixels, before: lateBefore, after: lateAfter, step: spec.lateVisual.stepIndex };
      if (card) {
        assert.deepEqual(cardBefore, cardAfter, 'The original next-level card moved during capture');
        const panel = cardBefore.visible;
        lateVisual.card = panel;
        for (const check of lateVisual.checks) {
          const r = check.pixelRegion;
          if (Math.min(r.left + r.width, panel.left + panel.width) > Math.max(r.left, panel.left)
            && Math.min(r.top + r.height, panel.top + panel.height) > Math.max(r.top, panel.top)) {
            check.passed = false;
            check.error = 'critical_visual_next_card_obscures_roi';
          }
        }
        lateVisual.passed = lateVisual.checks.every(check => check.passed);
      }
    }
    const resultVisual = spec.lateVisual ? undefined : pixels;
    if (resultVisual && !shot) {
      const latest = await game.evaluate(read);
      validateSpeechCaptureStates(before, latest, spec);
    }
    assert.equal(before.documentKey, after.documentKey, 'Capture document changed');
    assert.equal(iframeTitle, 'Interactive Scene ' + item.sceneId);
    return { captureId, phase: spec.phase, triggerActionId: spec.action.id,
      triggerActionOrdinal: item.originalScene.actions.findIndex(a => a.id === spec.action.id) + 1,
      triggerActionSha256: excerptSha256(spec.action), speechActionId: spec.speechId ?? null,
      recordingSha256: spec.recordingSha256 ?? null, documentKey: before.documentKey, iframeTitle,
      captureWindow: { beforeEpochMs: (shot?.before ?? before).epochMs, afterEpochMs: after.epochMs },
      screenshot: { path: filename, sha256: bytesSha(bytes), byteSize: bytes.length },
      state: Object.fromEntries(['state', 'level', 'auto', 'autoLoop', 'paused', 'progress', 'score', 'failures', 'stars'].map(k => [k, after[k]])),
      targetVisibility, actionTraceSequence: null,
      ...(resultVisual ? { resultVisual } : {}),
      ...(lateVisual ? { lateVisual } : {}),
      ...(depotBefore ? { depotState: { before: depotBefore, after: depotAfter,
        configSha256: excerptSha256(spec.depotLevels[0]) } } : {}),
      ...(spec.levelStep ? { levelStep: { ...spec.levelStep, before, after, profile } } : {}),
      ...(spec.gameCueWindow ? { gameCueState: { before, after } } : {}),
      ...(success ? { interactionAvailability: 'not-asserted-in-completed-round-role' } : {}) };
  } catch (error) {
    // Failure-only evidence. Neither the original error nor any acceptance
    // assertion is changed. These sequential windows do not claim one frame.
    try {
      const screenshotWindow = { startedEpochMs: Date.now(), endedEpochMs: null };
      let screenshot = null, screenshotError = null;
      try {
        const filename = path.join(workspace, item.sceneId + '-capture-failure-' + randomUUID() + '.png');
        const bytes = await page.screenshot({ path: filename, scale: 'css' });
        screenshot = { path: filename, sha256: bytesSha(bytes), byteSize: bytes.length };
      } catch { screenshotError = 'failure-diagnostic-screenshot-unavailable'; }
      screenshotWindow.endedEpochMs = Date.now();
      const afterFailure = await game.evaluate(read).catch(() => null);
      error.captureFailureDiagnostic = { ...captureFailureContext(item, spec),
        error: error.message, profileWindow, screenshotWindow,
        observationBasis: 'sequential measurement and subsequent screenshot windows; not the same frame or physical presentation',
        stateBefore: diagnosticState(before), stateAfterFailure: diagnosticState(afterFailure),
        minimumProfile: profile, targetVisibility, screenshot,
        ...(depotBefore ? { depotStateDiagnostic: { before: depotBefore, after: depotAfter } } : {}),
        ...(screenshotError ? { screenshotError } : {}) };
    } catch { /* The original failure remains authoritative if diagnostics fail. */ }
    throw error;
  } finally { if (images) await images.dispose(); }
}

export function validateDepotState(before, after, spec, captureBefore, captureAfter) {
  validateSpeechCaptureStates(before.sample, after.sample, spec);
  // Classic.reset uses o.levels[l], and K.game.current.level exposes that
  // zero-based index even though the authored SET_WIDGET_STATE uses level 1.
  assert.equal(before.sample.level, 0, 'Sorting depot result is not the original first level index');
  assert.ok(before.sample.epochMs >= captureBefore.epochMs && after.sample.epochMs <= captureAfter.epochMs);
  const hash = excerptSha256(spec.depotLevels[0]);
  for (const row of [before, after]) {
    assert.equal(excerptSha256(row.config), hash, 'Sorting depot live configuration changed');
    assert.ok(Array.isArray(row.positions) && Array.isArray(row.previous)
      && row.positions.length === row.config.items.length && row.previous.length === row.positions.length
      && [...row.positions, ...row.previous].every(Number.isSafeInteger)
      && Number.isFinite(row.clock) && Number.isFinite(row.slideStart) && row.clock >= row.slideStart,
    'Sorting depot live state is incomplete');
  }
  assert.deepEqual(after.positions, before.positions, 'Sorting depot positions changed during screenshot');
  assert.deepEqual(after.previous, before.previous, 'Sorting depot transition changed during screenshot');
  assert.equal(after.slideStart, before.slideStart, 'Sorting depot animation changed during screenshot');
  assert.ok(after.clock >= before.clock, 'Sorting depot animation clock reversed');
}

const selectedGameCues = item => [...(item.gameCueSpecs ?? []), ...(item.successCueSpecs ?? [])];

function originalLevelHandoff(item, records, documentKey) {
  const handoff = item.originalScene.actions[item.levelSequence.handoffOrdinal - 1];
  return records.find(row => row.kind === 'native-message' && row.sourceIsParent === true
    && row.documentKey === documentKey && row.message.type === 'SET_WIDGET_STATE'
    && excerptSha256(row.message.state) === excerptSha256(handoff.state));
}

export function validateLevelStepPictureState(step, state) {
  assert.ok(state?.documentKey === step.documentKey && state.timeOriginMs === step.timeOriginMs
    && state.epochMs >= step.signalEpochMs && state.documentVisible === true
    && state.level === step.level && state.progress === step.progress && state.roundIndex === step.progress
    && state.state === 'play' && state.auto === false && state.autoLoop === false && state.paused === false,
  'Original step picture changed its active learner phase');
}

export function bindLevelStepPicture(picture, cue) {
  const step = picture?.levelStep, window = picture?.captureWindow;
  const phase = cue.role === 'entry' ? 'level-entry-cue' : 'level-step-cue';
  assert.ok(step && picture.phase === phase && (cue.role !== 'entry' || step.progress === 0)
    && step.cueId === cue.source.cueId
    && step.level === cue.level && step.progress === cue.signal.state.progress
    && step.signalEpochMs === cue.signal.epochMs && step.documentKey === cue.signal.documentKey
    && step.timeOriginMs === cue.signal.timeOriginMs && picture.speechActionId === cue.source.actionId
    && picture.documentKey === step.documentKey && picture.recordingSha256 === cue.sourceObservation.bytesSha256
    && window.beforeEpochMs >= cue.playing.epochMs && window.afterEpochMs <= cue.ended.epochMs,
  'Original step picture is not wholly inside this exact natural cue');
  validateLevelStepPictureState(step, step.before);
  validateLevelStepPictureState(step, step.after);
  assert.ok(step.before.epochMs === window.beforeEpochMs && step.after.epochMs === window.afterEpochMs
    && step.before.epochMs <= step.after.epochMs && step.profile?.passed === true,
  'Original step picture has no valid measured state window');
  return picture.captureId;
}

function bindLevelCue(item, level, role, since, records, recordings, resources, documentKey, nativeDocumentKey, progress = 0) {
  const entry = role === 'entry';
  const step = role === 'step';
  const roleByState = row => item.levelSequence.levelCueRoles
    ? (entry || step ? row.state.progress === progress
      : row.state.progress === row.state.roundCount && (row.state.completionPending === true || row.state.state === 'between'))
    : (entry || step ? row.state.progress === progress : true)
      && matchesLevelCueRole(item.levelSequence, level, role, progress, row.cueId);
  const signals = item.gameCueEvents.filter(row => row.status === 'playing' && row.epochMs >= since
    && row.state?.level === level && roleByState(row)).sort((a,b) => a.epochMs - b.epochMs);
  assert.ok(step ? signals.length > 0 : signals.length === 1, 'Expected original cue in the current level and phase');
  const signal = signals[0];
  assert.ok(matchesLevelCueRole(item.levelSequence, level, role, progress, signal.cueId),
    'Observed cue differs from this level’s compiled narration role');
  const source = item.levelSequence.cueBindings.find(row => row.cueId === signal.cueId);
  assert.ok(source, 'Current level cue is not an original game-only registration');
  const recording = recordings.find(row => row.sceneId === item.sceneId && row.actionId === source.actionId);
  assert.ok(recording?.actionSha256 === source.actionSha256, 'Current level cue recording changed');
  const ready = item.gameCueEvents.find(row => row.status === 'ready' && row.cueId === signal.cueId
    && row.epochMs >= signal.epochMs && row.state?.level === level);
  assert.ok(ready, 'Original level cue has not naturally become ready');
  const pairs = records.flatMap(playing => {
    if (playing.kind !== 'audio' || playing.event.type !== 'playing' || playing.epochMs < since
        || playing.epochMs > signal.epochMs) return [];
    const ends = records.filter(row => row.kind === 'audio' && row.clipId === playing.clipId && row.event.type === 'ended');
    return ends.length === 1 && signal.epochMs <= ends[0].epochMs && ends[0].epochMs <= ready.epochMs
      ? [[playing, ends[0]]] : [];
  });
  assert.equal(pairs.length, 1, 'Original level cue does not have one matching playing/ended pair');
  const [[playing, ended]] = pairs;
  for (const event of [signal, ready, playing, ended]) {
    if (Object.hasOwn(event, 'sceneId')) assert.equal(event.sceneId, item.sceneId);
    if (Object.hasOwn(event, 'actionId')) assert.equal(event.actionId, source.actionId);
    const ms = event.event?.ms ?? event.ms;
    assert.ok(Number.isFinite(ms) && Number.isFinite(event.timeOriginMs) && event.timeOriginMs > 0
      && event.epochMs === event.timeOriginMs + ms, 'Original level cue clock changed');
  }
  for (const event of [signal, ready]) {
    const { state } = event;
    assert.ok(event.fromChild === true && event.documentKey === documentKey && state.documentKey === documentKey
      && state.timeOriginMs === event.timeOriginMs && state.level === level && state.documentVisible === true
      && state.auto === false && state.autoLoop === false && state.paused === false
      && (entry || step ? state.state === 'play' && state.progress === progress
          && (entry ? state.levelFailures === 0 : state.roundIndex === progress && progress < state.roundCount)
          : (state.state === 'between' || state.state === 'play' && state.completionPending === true)
            && Number.isInteger(state.roundCount) && state.roundCount > 0
            && state.progress === state.roundCount && state.roundIndex === state.roundCount),
    'Original level cue did not occur in its actual learner phase');
    validateFallingTileRound(state, item.levelSequence.fallingTileLevels);
    if (!entry && !step && state.orchardCompletion) validateOrchardCompletion(state, signal.state);
  }
  assert.ok(playing.epochMs < ended.epochMs && playing.documentKey === ended.documentKey
    && playing.timeOriginMs === ended.timeOriginMs && playing.fromChild === ended.fromChild
    && (playing.fromChild === true && playing.documentKey === documentKey && playing.timeOriginMs === signal.timeOriginMs
      || playing.fromChild === false && playing.documentKey === nativeDocumentKey),
  'Original level cue did not play and end in one current document');
  const observation = resolveExcerptAudio(playing, recording, resources);
  assert.deepEqual(resolveExcerptAudio(ended, recording, resources), observation);
  assert.ok(Math.abs(playing.event.duration * 1000 - recording.pcm.durationMs) <= 1
    && summarizeExcerptAudio(ended, recording.servedAudioPath).passed, 'Original level cue PCM did not end naturally');
  for (const row of [playing, ended]) {
    assert.deepEqual(ended.events.filter(event => event.type === row.event.type && event.trusted === true), [row.event],
      'Original level cue has an ambiguous trusted endpoint');
  }
  return { source, role, level, signal, ready, playing, ended, sourceObservation: observation };
}

async function waitForLevelCue(callback, pcmBudgetMs) {
  const deadline = Date.now() + pcmBudgetMs + 15000;
  let lastError;
  do {
    try { return callback(); } catch (error) { lastError = error; }
    await new Promise(done => setTimeout(done, 30));
  } while (Date.now() < deadline);
  throw lastError;
}

export async function readExcerptFrameTitle(frame) {
  const owner = await frame.frameElement();
  try { return await owner.getAttribute('title'); }
  finally { await owner.dispose(); }
}

export function createExcerptFrameScope(sceneId) {
  const expectedTitle = 'Interactive Scene ' + sceneId, known = new WeakMap();
  return async (frame, documentKey) => {
    if (typeof documentKey !== 'string' || !documentKey) return false;
    const prior = known.get(frame);
    if (prior?.documentKey === documentKey) return prior.checked;
    const checked = readExcerptFrameTitle(frame).then(title => title === expectedTitle);
    known.set(frame, { documentKey, checked });
    return checked;
  };
}

export function bindOriginalHelpClip(source, clips, signals, inputs, recording, documentKey) {
  assert.equal(recording?.actionSha256, source.actionSha256, 'Original help recording changed');
  assert.equal(inputs.length, 2);
  for (const [index, input] of inputs.entries()) {
    assert.ok(input.documentKey === documentKey && input.down?.trusted === true && input.up?.trusted === true
      && input.down.pointerType === 'touch' && input.up.pointerType === 'touch'
      && input.before.failures === index && input.after.failures >= index + 1
      && input.after.progress === input.before.progress, 'Original help requires two actual trusted errors');
  }
  const last = inputs[1];
  const matches = clips.flatMap(clip => {
    if (!clip.fromChild || clip.documentKey !== documentKey || !clip.actionIds.includes(source.speechActionId)
        || clip.sha256 !== recording.wave.sha256 || clip.playing.epochMs < clip.timeOriginMs + last.down.ms) return [];
    const playing = signals.filter(row => row.status === 'playing' && row.documentKey === documentKey
      && row.epochMs >= clip.playing.epochMs && row.epochMs <= clip.ended.epochMs);
    if (playing.length !== 1 || playing[0].cueId !== source.cueId
        || playing[0].state?.documentKey !== documentKey || playing[0].state.failures < 2
        || playing[0].state.level !== last.after.level) return [];
    return [{ clip, signal: playing[0] }];
  });
  assert.equal(matches.length, 1, 'No unique original help cue ended naturally after two trusted errors');
  return matches[0];
}

export async function waitForOriginalPlayerClips(records, recordings, resources, sinceEpochMs, sceneId,
  documentKey, nativeDocumentKey, retainEvidence = false) {
  const verified = [];
  for (const playing of records.filter(r => r.kind === 'audio' && r.event.type === 'playing' && r.epochMs >= sinceEpochMs)) {
    if (Object.hasOwn(playing, 'sceneId')) assert.equal(playing.sceneId, sceneId);
    assert.ok(playing.event.trusted === true && playing.epochMs === playing.timeOriginMs + playing.event.ms
      && (playing.fromChild === true && playing.documentKey === documentKey
        || playing.fromChild === false && playing.documentKey === nativeDocumentKey));
    const recording = recordings.find(r => {
      if (Object.hasOwn(playing, 'actionId') && playing.actionId !== r.actionId) return false;
      try { resolveExcerptAudio(playing, r, resources); return true; } catch { return false; }
    });
    assert.ok(recording, 'Player audio is outside the original same-scene PCM inventory');
    const deadline = Date.now() + recording.pcm.durationMs + 10000;
    let ended;
    while (!(ended = records.find(r => r.kind === 'audio' && r.clipId === playing.clipId && r.event.type === 'ended'))
      && Date.now() < deadline) await new Promise(done => setTimeout(done, 20));
    assert.ok(ended && ended.event.trusted === true && ended.documentKey === playing.documentKey && ended.timeOriginMs === playing.timeOriginMs
      && ended.epochMs === ended.timeOriginMs + ended.event.ms, 'Original player audio did not end in this document');
    if (Object.hasOwn(ended, 'sceneId')) assert.equal(ended.sceneId, sceneId);
    if (Object.hasOwn(ended, 'actionId')) assert.equal(ended.actionId, recording.actionId);
    assert.equal(summarizeExcerptAudio(ended, recording.servedAudioPath).passed, true,
      'An original player cue was interrupted before the next input');
    if (!retainEvidence) continue;
    const original = resolveExcerptAudio(playing, recording, resources);
    const { bytesSha256, bindingBasis } = original;
    assert.deepEqual(resolveExcerptAudio(ended, recording, resources), original);
    const events = ended.events;
    for (const endpoint of [playing, ended]) {
      assert.deepEqual(events.filter(event => event.type === endpoint.event.type && event.trusted === true),
        [endpoint.event], 'Original player audio endpoints are ambiguous');
    }
    const actions = recordings.filter(row => row.servedAudioPath === recording.servedAudioPath
      && row.wave.sha256 === bytesSha256 && (!Object.hasOwn(playing, 'actionId') || row.actionId === playing.actionId));
    const scope = records.filter(row => row.kind === 'state' && row.fromChild === true
      && row.documentKey === documentKey && row.state?.documentKey === documentKey
      && Number.isFinite(row.state.epochMs) && row.state.epochMs <= ended.epochMs);
    const baseline = scope.filter(row => row.state.epochMs <= playing.epochMs).at(-1);
    verified.push({ sceneId, clipId: playing.clipId, documentKey: playing.documentKey, fromChild: playing.fromChild,
      timeOriginMs: playing.timeOriginMs, actionIds: actions.map(row => row.actionId),
      sha256: bytesSha256, bindingBasis,
      playing: { epochMs: playing.epochMs, event: playing.event },
      ended: { epochMs: ended.epochMs, event: ended.event }, events,
      ...(baseline ? { gameStateAtOrBeforePlaying: diagnosticState(baseline.state) } : {}),
      gameStateChanges: scope.filter(row => row.state.epochMs > playing.epochMs).map(row => diagnosticState(row.state)) });
  }
  return verified;
}

async function finishGameCue(item, spec, game, records, interaction, prefixClips, resources) {
  const observed = item.gameCuePending.get(spec.cueId), picture = item.gameCuePictures.get(spec.cueId);
  assert.ok(observed && picture, 'Requested original game cue picture was not observed');
  if (observed.finishedValue) return validateGameCueObservation(observed.finishedValue, spec,
    observed.recording, prefixClips, interaction, picture, resources, item.authoredContentSha256);
  const ended = records.find(r => r.kind === 'audio' && r.clipId === observed.playing.clipId && r.event.type === 'ended');
  const endedState = observed.endedState ?? await game.evaluate(() => window.__miraExcerptGameCueRead());
  const cueStart = gameCueSignal(observed.playing, records, item.gameCueEvents, spec.cueId);
  assert.ok(cueStart, 'Requested game cue start was not observed');
  const value = { sceneId: item.sceneId, source: spec, captureId: picture.captureId,
    triggerStepIndex: interaction.trustedInputs.findLastIndex(r =>
      observed.playing.epochMs >= observed.playingState.timeOriginMs + r.down.ms) + 1,
    playing: observed.playing, ended, playingState: observed.playingState, endedState,
    cueEvents: item.gameCueEvents.filter(r => r.epochMs >= cueStart.epochMs && r.epochMs <= endedState.epochMs),
    invalidations: item.invalidations.slice(), guardEvents: records.filter(r => r.kind !== 'audio'
      && r.epochMs >= Math.min(cueStart.epochMs, observed.playing.epochMs) && r.epochMs <= endedState.epochMs),
    ...(observed.motionDuring ? { motionObservation: { contentSha256: item.authoredContentSha256,
      baseline: item.motionBaseline, duringCue: observed.motionDuring } } : {}) };
  const verified = validateGameCueObservation(value, spec, observed.recording,
    prefixClips, interaction, picture, resources, item.authoredContentSha256);
  if (item.replayAfterErrors || item.successCueSpecs) observed.finishedValue = verified;
  return verified;
}

export async function observeAuthoredExcerpts(input) {
  const { release, classroom, paths, activityPlayback, sourceBinding, producer, originalRecordings, cases, options } = input;
  const report = { schemaVersion, mode, ok: false, formalVoicedG6: false, actualStudentAcceptance: false,
    realDatabaseWrites: 0, sourceUnchanged: false, sourceBinding, producer, runtime: {},
    fixture: { classroomId: release.classroomId, sha256: release.sha256, servedClassroomSha256: null, scenes: [] },
    originalRecordings, excerpts: [], paid: null, errors: [] };
  let browser, backend, upstream, gateway, shell, native, current, game, queue = Promise.resolve();
  const resources = new Map(), mediaLoads = new Map(), pending = [], assets = new Map(), records = [], captureErrors = [];
  const snapshotRoot = path.join(options.workspace, 'private-fixture');
  try {
    await verifyPins([...sourceBinding.files, ...producer.tools]);
    const declared = await loadCriticalVisualChecks(sourceBinding.source,
      { phase: ['teacher-result', 'after-two-errors', 'level-complete'] });
    const declaredResults = declared.filter(check => check.phase === 'teacher-result');
    for (const item of cases) {
      item.lateChecks = declared.filter(check => check.sceneId === item.sceneId
        && ['after-two-errors', 'level-complete'].includes(check.phase));
      const recipe = input.interactionPlan?.scenes.find(row => row.sceneId === item.sceneId);
      assert.ok(item.lateChecks.every(check => recipe?.captures.some(spec => spec.phase === check.phase)),
        'Declared late visual check requires the corresponding trusted-input capture');
      item.resultVisualChecks = declaredResults.filter(check => check.sceneId === item.sceneId
        && item.originalScene.actions.slice(0, item.throughOrdinal).some(action => action.id === check.actionId));
      assert.ok(item.resultVisualChecks.every(check => resultVisualSource(item.originalScene, check)
        && item.speechCaptureSpecs?.some(spec => spec.speechActionId === check.speechActionId)),
      'Declared teacher result needs the exact original --capture-speech');
    }
    report.runtime.fingerprintBefore = await nativeFingerprint('http://127.0.0.1:' + options.runtimePort, release.classroomId);
    assert.equal(report.runtime.fingerprintBefore.buildId, options.expectedBuild, 'Live Native build changed');
    const firstDisk = await statfs(options.workspace), beforeMaterialization = firstDisk.bavail * firstDisk.bsize;
    const mediaAllocation = { clonedFiles: 0, fallbackFiles: 0, mediaBytes: 0 };
    const remainingBudget = excerptRemainingResourceBudget(process.env.MIRA_COURSEWARE_EXCERPT_REMAINING_BYTES);
    const fullMediaBytes = release.media.reduce((sum, entry) => sum + entry.byteSize, 0);
    await materializeExcerptMedia(input, snapshotRoot, {
      async beforeOrdinaryCopy(byteSize) {
        const fresh = await statfs(options.workspace);
        checkExcerptBrowserResources(beforeMaterialization, fresh.bavail * fresh.bsize - byteSize,
          { fallbackFiles: 1, mediaBytes: fullMediaBytes }, remainingBudget);
      },
      onMaterialized({ cloned, byteSize }) {
        mediaAllocation[cloned ? 'clonedFiles' : 'fallbackFiles']++;
        mediaAllocation.mediaBytes += byteSize;
      },
    });
    let frameUrl = '';
    shell = createServer((req, res) => {
      if (req.method !== 'GET' || req.url !== '/') return res.writeHead(404).end();
      res.writeHead(200, { 'content-type': 'text/html' }).end('<style>body{margin:0}header{height:60px}.textbook-classroom-frame{display:block;width:100%;height:calc(100dvh - 60px);border:0}</style><header></header><iframe class="textbook-classroom-frame" allow="autoplay; fullscreen" src="' + frameUrl.replaceAll('&', '&amp;') + '"></iframe>');
    });
    const shellOrigin = await listen(shell), owned = previewBackend(release, classroom, [], undefined, activityPlayback);
    backend = owned.server; const backendOrigin = await listen(backend);
    upstream = packageUpstream(snapshotRoot, release, paths, 'http://127.0.0.1:' + options.runtimePort);
    const reservation = createServer(), origin = await listen(reservation); await close(reservation);
    gateway = createGateway({ backendUrl: backendOrigin, upstreamUrl: await listen(upstream), publicOrigin: origin,
      studentWebOrigin: shellOrigin, secureCookie: false, internalToken: 'private-original-action-excerpt' });
    await listen(gateway, Number(new URL(origin).port));
    frameUrl = origin + '/classroom/' + release.classroomId + '?mira=1&textbook=1';
    const disk = await statfs(options.workspace);
    process.stderr.write(JSON.stringify({ excerptResourcePlan: {
      beforeMaterializationFreeBytes: beforeMaterialization, beforeBrowserFreeBytes: disk.bavail * disk.bsize,
      ...mediaAllocation, remainingBudgetBytes: remainingBudget,
      budgetBasis: mediaAllocation.fallbackFiles ? 'full-original-media-copy-cost' : 'actual-force-clone-materialization',
      allocationFiguresAreObservationsNotUpperBounds: true } }) + '\n');
    checkExcerptBrowserResources(beforeMaterialization, disk.bavail * disk.bsize, mediaAllocation, remainingBudget);
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    const context = await browser.newContext({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 1, hasTouch: true, serviceWorkers: 'block' });
    const guard = createExcerptGuard([origin, shellOrigin], release.media, async route => {
      assert.ok(backend.listening && backend.address().address === '127.0.0.1');
      const response = await fetch(backendOrigin + '/internal/learning/textbooks/runtime/events', {
        method: 'POST', headers: { 'x-mira-textbook-token': runtimeToken, 'content-type': 'application/json' },
        body: route.request().postData(), signal: AbortSignal.timeout(10000) });
      return route.fulfill({ status: response.status, contentType: 'application/json', body: Buffer.from(await response.arrayBuffer()) });
    });
    report.paid = guard.counts;
    await context.route('**/*', guard.route);
    const enqueue = spec => {
      const item = current, frame = game;
      queue = queue.then(async () => {
        assert.ok(item && frame, 'Current excerpt iframe is unavailable');
        const picture = await capture(page, native, frame, item, spec, options.workspace);
        item.captures.push(picture);
        if (spec.speechWindow) item.speechCaptureFrames.set(spec.speechId, { picture, spec });
        if (spec.gameCueWindow) item.gameCuePictures.set(spec.gameCueWindow.spec.cueId, picture);
        if (spec.levelStep) item.stepPictures.set(spec.levelStep.signalEpochMs, picture);
        if (picture.resultVisual && !picture.resultVisual.passed)
          captureErrors.push('Teacher result pixels did not meet the declared physical minimum: '
            + picture.resultVisual.checks.filter(check => !check.passed).map(check => check.id).join(', '));
      }).catch(error => {
        if (spec.optionalNaturalHighlightOff && error.captureFailureDiagnostic)
          item.pendingOptionalOffFailures.push({ spec, error });
        else captureErrors.push(error.message);
        if (error.captureFailureDiagnostic) item.captureFailureDiagnostics.push(error.captureFailureDiagnostic);
      });
    };
    await context.exposeBinding('__miraExcerptEvent', async (source, raw) => {
      if (raw.kind === 'blocked-transport') return guard.blockedTransport(raw.transport, raw.url);
      const itemAtEntry = current;
      if (!itemAtEntry) return;
      const fromChild = source.frame.parentFrame() === native;
      if (fromChild) {
        if (!(await itemAtEntry.matchesFrame(source.frame, raw.documentKey)) || current !== itemAtEntry) return;
      } else if (source.frame !== native) return;
      if (Object.hasOwn(raw, 'sceneId') && raw.sceneId !== current.sceneId) {
        current.invalidations.push({ reason: 'explicit-scene-conflict', ...raw });
      }
      if (fromChild) {
        game = source.frame; current.documentKeys.add(raw.documentKey);
        if (raw.kind === 'invalidation') current.invalidations.push(raw);
      }
      const row = { ...raw, fromChild };
      if (raw.kind === 'game-cue') {
        if ((selectedGameCues(current).length || current.levelSequence || current.originalHelpCue) && fromChild) current.gameCueEvents.push(row);
        const entry = row.state?.progress === 0
          && current.levelSequence?.entryCaptures?.some(spec => spec.level === row.state.level && spec.cueId === row.cueId);
        const step = current.interactionActive
            && current.stepCaptureSpecs.some(spec => spec.level === row.state?.level && spec.progress === row.state?.progress)
            && matchesLevelCueRole(current.levelSequence, row.state.level, 'step', row.state.progress, row.cueId);
        if (fromChild && game && raw.status === 'playing' && (entry || step)) {
          const source = current.levelSequence.cueBindings.find(binding => binding.cueId === row.cueId);
          const recording = originalRecordings.find(r => r.sceneId === current.sceneId && r.actionId === source?.actionId);
          assert.ok(recording, 'Original selected step recording is missing');
          const action = current.originalScene.actions[current.levelSequence.handoffOrdinal - 1];
          enqueue({ phase: entry ? 'level-entry-cue' : 'level-step-cue',
            action, speechId: recording.actionId, recordingSha256: recording.wave.sha256,
            levelStep: { level: row.state.level, progress: row.state.progress, cueId: row.cueId,
              signalEpochMs: row.epochMs, documentKey: row.documentKey, timeOriginMs: row.timeOriginMs } });
        }
        return;
      }
      if (raw.kind === 'replay-cue' || raw.kind === 'replay-input') {
        if ((current.replayAfterHandoff || current.replayAfterErrors || current.observeGameClock) && fromChild)
          current.replayRecords.push(row);
        return;
      }
      records.push(row);
      if (selectedGameCues(current).length && current.interactionActive && raw.kind === 'native-message')
        current.invalidations.push({ reason: 'authored-action-during-game-cue-interaction', ...row });
      if (raw.kind === 'audio' && raw.event.type === 'playing' && current.interactionActive && selectedGameCues(current).length) {
        const item = current;
        for (const spec of selectedGameCues(item)) {
          const recording = originalRecordings.find(r => r.sceneId === item.sceneId && r.actionId === spec.speechActionId);
          let candidate = false;
          try { candidate = resolveExcerptAudio(row, recording, resources).bytesSha256 === recording.wave.sha256; }
          catch { try { candidate = new URL(row.mappedSource).pathname === recording.servedAudioPath; } catch {} }
          if (!candidate) continue;
          try {
            // Distinct original cue IDs can share identical PCM. The stock
            // helper signals playing after Audio.play resolves; associate the
            // actual active clip, never a later cue with the same file hash.
            const signalDeadline = Date.now() + recording.pcm.durationMs + 10000;
            let signal;
            while (current === item && Date.now() < signalDeadline
              && (signal = gameCueSignal(row, records, item.gameCueEvents, spec.cueId)) === undefined)
              await new Promise(done => setTimeout(done, 10));
            if (current !== item || !signal) continue;
            assert.ok(!item.gameCuePending.has(spec.cueId), 'Selected original game cue played more than once');
            const observed = { spec, recording, playing: row, deadline: Date.now() + recording.pcm.durationMs + 10000 };
            item.gameCuePending.set(spec.cueId, observed);
            if (row.src.startsWith('data:') || row.embeddedBytes !== undefined) resolveExcerptAudio(row, recording, resources);
            else await observedSpeechPCM(row, recording, resources, mediaLoads);
            assert.equal(current, item, 'Game cue scene changed before capture');
            observed.playingState = await game.evaluate(() => window.__miraExcerptGameCueRead());
            (spec.role === 'after-round-success' ? validateSuccessCueState : validateGameCueState)(
              observed.playingState, observed.playingState, true, spec.completionBasis === 'orchardCatch-full-baskets.v1');
            if (item.observeGameClock && !spec.role) observed.motionDuring = await observeGameClock(game, item, records, spec.speechActionId);
            const handoff = item.originalScene.actions.find(a => a.id === spec.handoffActionId);
            enqueue({ phase: spec.role === 'after-round-success' ? 'after-round-success' : 'after-errors', action: handoff, speechId: spec.speechActionId,
              recordingSha256: recording.wave.sha256, gameCueWindow: observed });
          } catch (error) { captureErrors.push(error.message); }
        }
      }
      if (raw.kind === 'native-message') {
        const action = current.originalScene.actions.slice(0, current.throughOrdinal).filter(a =>
          messageTypes[a.type] === raw.message.type && (a.state ? excerptSha256(a.state) === excerptSha256(raw.message.state) : a.target === raw.message.target))
          .find(a => !current.messages.has(a.id));
        if (action) current.messages.set(action.id, row);
      }
      let selectedSpeech = false;
      if (current.speechCaptureSpecs?.length && raw.kind === 'audio' && raw.event.type === 'playing') {
        const item = current;
        try {
          const spec = requestedSpeechCapture(item, row, records,
            originalRecordings.filter(r => r.sceneId === item.sceneId), nativeDocumentKey);
          if (spec) {
            selectedSpeech = true;
            assert.ok(game && item.documentKeys.size === 1, 'Selected speech game document is not current');
            const key = 'capture-speech:' + spec.speechId;
            assert.ok(!item.captured.has(key), 'Selected speech played more than once');
            item.captured.add(key);
            spec.speechWindow.sourceObservation = await observedSpeechPCM(row, spec.recording, resources, mediaLoads);
            spec.speechWindow.documentKey = [...item.documentKeys][0];
            assert.equal(current, item, 'Selected speech scene changed before capture');
            enqueue(spec);
          }
        } catch (error) { captureErrors.push(error.message); }
      }
      if (!selectedSpeech && game && raw.kind === 'audio' && raw.event.type === 'playing') {
        const actions = current.originalScene.actions.slice(0, current.throughOrdinal);
        const recording = originalRecordings.filter(r => r.sceneId === current.sceneId).find(r => {
          try { resolveExcerptAudio(raw, r, resources); return true; } catch { return false; }
        });
        if (recording) {
          const speechIndex = actions.findIndex(a => a.id === recording.actionId);
          const prior = actions[speechIndex - 1];
          if (prior?.type === 'widget_highlight' && current.highlightActionIds.includes(prior.id)) {
            enqueue({ phase: 'authored-highlight', action: prior, speechId: recording.actionId,
              recordingSha256: recording.wave.sha256,
              check: planTeachingTargetVisibility(current.originalScene).checks.find(c => c.actionId === prior.id) });
          } else if (prior?.waitForDemoResult === true) enqueue({ phase: 'teacher-first-result', action: prior,
            speechId: recording.actionId, recordingSha256: recording.wave.sha256 });
        }
      }
      if (!game || !fromChild) return;
      const actions = current.originalScene.actions.slice(0, current.throughOrdinal);
      if (raw.kind === 'highlight-change') {
        const action = [...actions].reverse().find(a => a.type === 'widget_highlight' && a.target === raw.target && current.messages.has(a.id));
        if (action && current.highlightActionIds.includes(action.id)) {
          const tag = action.id + ':' + raw.highlightClassPresent;
          if (!current.captured.has(tag)) {
            current.captured.add(tag);
            const check = planTeachingTargetVisibility(current.originalScene).checks.find(c => c.actionId === action.id);
            const crossed = crossedTeacherHighlightOff(current, action, row, check);
            if (crossed) { current.captureSkips.push(crossed); return; }
            const speech = actions.slice(actions.indexOf(action) + 1).find(a => a.type === 'speech');
            const recording = originalRecordings.find(r => r.sceneId === current.sceneId && r.actionId === speech?.id);
            enqueue({ phase: 'authored-highlight', action, speechId: speech?.id, recordingSha256: recording?.wave.sha256,
              check, ...(raw.highlightClassPresent === false ? { optionalNaturalHighlightOff: structuredClone(row) } : {}) });
          }
        }
      }
      if (raw.kind === 'state') for (const action of actions) {
        const phase = action.waitForDemoResult === true && raw.state.auto === true && raw.state.state === 'between' && raw.state.progress > 0
          ? 'teacher-first-result' : action.state?.demo === false && action.state.level === 1 && raw.state.auto === false && raw.state.progress === 0 && raw.state.score === 0
            ? 'original-handoff' : null;
        if (phase && current.messages.has(action.id) && !current.captured.has(phase)) {
          current.captured.add(phase); enqueue({ phase, action });
        }
      }
    });
    const observerSettings = { messageTypes, frameSyncNonce: randomUUID(),
      targets: [...new Set(cases.flatMap(c => c.originalScene.actions.filter(a => a.type === 'widget_highlight').map(a => a.target)))] };
    if (cases.some(item => item.replayAfterHandoff || item.replayAfterErrors || item.observeGameClock)) observerSettings.observeTaskReplay = true;
    if (cases.some(item => selectedGameCues(item).length || item.levelSequence || item.originalHelpCue)) {
      observerSettings.observeGameCues = true;
      observerSettings.opaqueWavByteSizes = [...new Set(originalRecordings.map(r => r.wave.byteSize))];
    }
    if (cases.some(item => item.replayAfterErrors || item.successCueSpecs || item.levelSequence || item.originalHelpCue))
      observerSettings.observeExtendedPlayerEvidence = true;
    if (cases.some(item => item.firstGameGoal)) observerSettings.observeExplicitFirstGoal = true;
    if (cases.some(item => item.levelSequence)) observerSettings.observeLevelSequence = true;
    if (cases.some(item => item.levelSequence?.fallingTileLevels)) observerSettings.observeFallingTiles = true;
    if (cases.some(item => item.levelSequence?.marbleAimLevels)) observerSettings.observeMarbleAim = true;
    if (cases.some(item => item.levelSequence?.marbleAimLevels?.some(level => Object.hasOwn(level, 'symbolicPairs'))))
      observerSettings.observeMarbleSymbolic = true;
    if (cases.some(item => item.levelSequence?.marbleAimLevels?.some(level => Object.hasOwn(level, 'total'))))
      observerSettings.observeMarbleSum = true;
    if (cases.some(item => item.levelSequence
        || item.successCueSpecs?.some(spec => spec.completionBasis === 'orchardCatch-full-baskets.v1')))
      observerSettings.observeOrchardCompletion = true;
    await context.addInitScript(installActionExcerptObserver, observerSettings);
    await context.addCookies([{ name: 'mira_openmaic_runtime', value: runtimeToken, url: origin, httpOnly: true, sameSite: 'Lax' }]);
    const page = await context.newPage();
    page.on('response', response => {
      const url = new URL(response.url());
      if (url.origin !== origin || !response.ok()) return;
      const media = release.media.find(m => m.path === url.pathname);
      if (media) {
        const loading = response.body().then(raw => { assert.equal(bytesSha(raw), media.sha256); resources.set(url.pathname, raw); });
        pending.push(loading); mediaLoads.set(url.pathname, loading);
      }
      if (/^\/_next\/static\/.+\.(?:js|css)$/.test(url.pathname)) pending.push(response.body().then(raw => assets.set(url.pathname, { path: url.pathname, sha256: bytesSha(raw), byteSize: raw.length })));
      if (url.pathname === '/api/classroom') pending.push(response.body().then(raw => {
        const value = JSON.parse(raw);
        if (!url.searchParams.has('scene')) report.fixture.servedClassroomSha256 = bytesSha(raw);
        if (value.scene) {
          const scene = value.scene;
          report.fixture.scenes = report.fixture.scenes.filter(s => s.sceneId !== scene.id);
          report.fixture.scenes.push({ sceneId: scene.id, servedContentSha256: excerptSha256(scene.content),
            servedActionsSha256: excerptSha256(scene.actions), servedHtmlSha256: bytesSha(scene.content?.html ?? '') });
        }
      }));
    });
    assert.equal((await page.goto(shellOrigin)).status(), 200);
    native = await (await page.locator('iframe.textbook-classroom-frame').elementHandle()).contentFrame();
    await nativeProfile(page, native);
    const nativeDocumentKey = await native.evaluate(() => window.__miraExcerptDocumentKey);
    assert.ok(typeof nativeDocumentKey === 'string' && nativeDocumentKey, 'Native observer document missing');
    await native.getByRole('button', { name: '开始上课', exact: true }).click({ timeout: 20000 });
    await ensureNativeChatOpen(native);
    const cdp = await context.newCDPSession(page);
    for (const item of cases) {
      current = { ...item, matchesFrame: createExcerptFrameScope(item.sceneId),
        captures: [], captureSkips: [], captureFailureDiagnostics: [], pendingOptionalOffFailures: [], documentKeys: new Set(), invalidations: [], messages: new Map(), captured: new Set(), speechCaptureFrames: new Map(), replayRecords: [],
        gameCueEvents: [], gameCuePending: new Map(), gameCuePictures: new Map(), stepPictures: new Map(),
        stepCaptureSpecs: (options.levelStepCaptures ?? []).filter(spec => spec.sceneId === item.sceneId) };
      game = null; records.length = 0; captureErrors.length = 0;
      const original = item.originalScene, prefix = original.actions.slice(0, item.throughOrdinal);
      const result = { sceneId: item.sceneId, authoredSceneSha256: item.authoredSceneSha256,
        authoredContentSha256: item.authoredContentSha256, fullActionsSha256: excerptSha256(original.actions),
        range: { fromOrdinal: 1, throughOrdinal: item.throughOrdinal, throughActionId: prefix.at(-1).id, actionsSha256: excerptSha256(prefix) },
        originalActions: prefix.map((a, i) => ({ ordinal: i + 1, id: a.id, type: a.type, sha256: excerptSha256(a) })),
        actionTrace: [], playback: { passed: false, clips: [], errors: [] }, captures: current.captures,
        continuity: { sameDocument: false, documentKeys: [], invalidations: current.invalidations, unexpectedActions: [] },
        interaction: null, ok: false, errors: [] };
      report.excerpts.push(result);
      try {
        await openScene(native, classroom.scenes.find(s => s.id === item.sceneId));
        const owner = await native.locator('iframe[title=' + JSON.stringify('Interactive Scene ' + item.sceneId) + ']').elementHandle();
        game = await owner.contentFrame(); await owner.dispose();
        await game.waitForFunction(() => window.K?.game?.current, null, { timeout: 20000 });
        const state = await game.evaluate(readState); current.documentKeys.add(state.documentKey);
        const excluded = (item.firstGameGoal ?? item.levelSequence)?.linearExcludedActionIds ?? [];
        const expected = originalRecordings.filter(r => r.sceneId === item.sceneId && r.actionOrdinal <= item.throughOrdinal
          && !excluded.includes(r.actionId));
        const firstRecording = item.firstGameGoal && originalRecordings.find(
          r => r.sceneId === item.sceneId && r.actionId === item.firstGameGoal.goalActionId);
        const play = native.getByRole('button', { name: 'Play', exact: true });
        if (!records.some(r => r.kind === 'audio' && r.event.type === 'playing') && await play.isVisible()) {
          if (!records.some(r => r.kind === 'audio' && r.event.type === 'playing')) await play.tap();
        }
        // Bounded by actual original PCM, never a blind repeated 90s wait.
        const deadline = Date.now() + expected.reduce((n, r) => n + r.pcm.durationMs, 0)
          + (firstRecording?.pcm.durationMs ?? 0) + 35000;
        let bound, lastError, firstGoal, levelEntry;
        while (Date.now() < deadline) {
          await Promise.all(pending);
          try {
            if (item.firstGameGoal) firstGoal = bindFirstGameGoal(original, item.firstGameGoal, records,
              current.gameCueEvents, firstRecording, state.documentKey, nativeDocumentKey, resources);
            if (item.levelSequence) {
              const handoff = originalLevelHandoff(current, records, state.documentKey);
              assert.ok(handoff, 'Original handoff for multi-level narration has not run');
              levelEntry = bindLevelCue(current, 0, 'entry', handoff.epochMs, records, originalRecordings,
                resources, state.documentKey, nativeDocumentKey);
              if (item.levelSequence.entryCaptures?.some(spec => spec.level === 0)) {
                await queue;
                levelEntry.pictureCaptureId = bindLevelStepPicture(current.stepPictures.get(levelEntry.signal.epochMs), levelEntry);
              }
            }
            const separated = firstGoal ?? levelEntry;
            const linearRecords = separated ? records.filter(row => row.kind !== 'audio' || row.clipId !== separated.playing.clipId) : records;
            const frameClockSamples = await game.evaluate(() => window.__miraExcerptFrameClockSamples?.() ?? []);
            result.frameClock = { basis: 'native-frame-monotonic-roundtrip-v1', parentKey: nativeDocumentKey,
              childKey: state.documentKey, channelId: observerSettings.frameSyncNonce, samples: frameClockSamples };
            bound = bindExcerptTrace(original, item.throughOrdinal, linearRecords, expected, state.documentKey, resources,
              nativeDocumentKey, excluded, frameClockSamples, observerSettings.frameSyncNonce);
          }
          catch (error) {
            lastError = error;
            if (/Explicit observed|Original (message order|state|target|content|audio namespace|Native audio document|observation clock|observation wall clock|document observation order|audio observation clock)|Unmapped audio/.test(error.message)) throw error;
          }
          if (bound) break;
          if (Date.now() > deadline - expected.reduce((n, r) => n + r.pcm.durationMs, 0) - 15000
              && !records.some(r => r.kind === 'audio' && r.event.type === 'playing')) throw new Error('No original audio started in this excerpt');
          await new Promise(done => setTimeout(done, 50));
        }
        assert.ok(bound, lastError?.message ?? 'Original excerpt timed out');
        await queue;
        Object.assign(result, bound);
        if (firstGoal) {
          const hand = bound.actionTrace.find(row => row.sourceActionId === item.firstGameGoal.handoffActionId
            && row.kind === 'native-message');
          assert.ok(hand && hand.observed.epochMs <= firstGoal.playing.epochMs,
            'First learner cue started before the bound original handoff');
          assert.ok(bound.playback.clips.every(clip => clip.endedEpochMs <= firstGoal.playing.epochMs
            || clip.startedEpochMs >= firstGoal.ended.epochMs),
            'First learner cue overlapped ordinary original narration');
          if (!item.originalHelpCue) result.firstGameGoal = firstGoal;
        }
        if (levelEntry) {
          assert.ok(bound.playback.clips.every(clip => clip.endedEpochMs <= levelEntry.playing.epochMs
            || clip.startedEpochMs >= levelEntry.ended.epochMs), 'First level cue overlapped ordinary original narration');
          result.levelPlayback = { source: item.levelSequence, entry: levelEntry };
        }
        for (const failure of current.pendingOptionalOffFailures) {
          const skip = crossedQueuedTeacherHighlightOff(current, failure.spec, failure.error.captureFailureDiagnostic, bound);
          failure.processed = true;
          if (skip) {
            current.captureSkips.push(skip);
            failure.error.captureFailureDiagnostic.resolution = 'optional-initial-phase-not-observed-across-original-release';
          } else captureErrors.push(failure.error.message);
        }
        if (item.replayAfterErrors) current.recordings = expected;
        validateRequestedSpeechCaptures(item.speechCaptureSpecs, current.speechCaptureFrames,
          bound.playback.clips, state.documentKey, captureErrors);
        if (item.replayAfterHandoff) {
          current.recordings = expected;
          try { result.replayAfterHandoff = await observeTaskReplay(page, native, game, cdp,
            current, bound, records, resources, pending); }
          catch (error) { result.replayAfterHandoff = error.replayAfterHandoff; throw error; }
        }
        const recipe = input.interactionPlan?.scenes.find(r => r.sceneId === item.sceneId);
        if (recipe) {
          const handoff = prefix.find(a => a.type === 'widget_setState' && a.state?.demo === false && a.state.level === 1);
          assert.ok(handoff && current.captured.has('original-handoff'), 'Original zero handoff was not observed');
          const plan = { schemaVersion: input.interactionPlan.schemaVersion, scenes: [recipe] };
          result.interaction = { plan, planSha256: excerptSha256(plan), trustedInputs: [] };
          const initial = await game.evaluate(readState);
          assert.ok(initial.auto === false && initial.progress === 0 && initial.score === 0 && initial.failures === 0);
          const prefixClips = firstGoal ? [...bound.playback.clips, firstGoal.clip] : bound.playback.clips;
          if (firstGoal) assert.ok(initial.epochMs >= firstGoal.cueEvents.at(-1).epochMs,
            'Trusted input began before the original first goal was ready');
          current.interactionActive = true;
          current.interactionStartedEpochMs = initial.epochMs;
          let level = 0, levelSince = (levelEntry?.ready.epochMs ?? initial.epochMs);
          let currentEntry = levelEntry;
          if (item.levelSequence?.levelCueRoles)
            assert.equal(initial.levels, item.levelSequence.levelCueRoles.length, 'Current game levels differ from compiled audio roles');
          const sceneRecordings = originalRecordings.filter(r => r.sceneId === item.sceneId);
          const waitLevelCue = (cueLevel, role, since, progress) => waitForLevelCue(() => bindLevelCue(current, cueLevel,
            role, since, records, sceneRecordings, resources, state.documentKey, nativeDocumentKey, progress),
          Math.max(...sceneRecordings.map(r => r.pcm.durationMs), 0));
          const completedStepCues = async praise => {
            const cues = [];
            if (!item.levelSequence.stepVoiceLead) return cues;
            let since = levelSince;
            for (let progress = 1; progress < praise.signal.state.roundCount; progress++) {
              const cue = await waitLevelCue(level, 'step', since, progress);
              assert.ok(cue.ready.epochMs <= praise.playing.epochMs, 'Step instruction overlapped the original praise');
              const edge = result.interaction.trustedInputs.find(row => row.before.level === level
                && row.after.level === level && row.before.progress === progress - 1 && row.after.progress === progress);
              assert.ok(edge && edge.before.timeOriginMs + edge.down.ms <= cue.playing.epochMs,
                'Step cue does not follow a real learner progress event');
              if (current.stepCaptureSpecs.some(spec => spec.level === level && spec.progress === progress)) {
                await queue;
                cue.pictureCaptureId = bindLevelStepPicture(current.stepPictures.get(cue.signal.epochMs), cue);
              }
              cues.push(cue); since = cue.ready.epochMs;
            }
            return cues;
          };
          if (item.observeGameClock) current.motionBaseline = await observeGameClock(game, current, records, current.gameCueSpecs[0].goalActionId);
          const waitCues = async () => {
            for (const observed of current.gameCuePending.values()) {
              while (Date.now() < observed.deadline) {
                const ended = records.find(r => r.kind === 'audio' && r.clipId === observed.playing.clipId && r.event.type === 'ended');
                if (ended && current.gameCueEvents.some(r => r.status === 'ready' && r.epochMs >= ended.epochMs)) break;
                await new Promise(done => setTimeout(done, 10));
              }
              assert.ok(records.some(r => r.kind === 'audio' && r.clipId === observed.playing.clipId && r.event.type === 'ended'),
                'Original selected game cue did not end');
              if ((item.replayAfterErrors || item.successCueSpecs) && !observed.endedState)
                observed.endedState = await game.evaluate(() => window.__miraExcerptGameCueRead());
            }
          };
          const retainPlayerAudio = Boolean(item.originalHelpCue);
          for (let step = 0; step <= recipe.steps.length; step++) {
            if (item.successCueSpecs || item.replayAfterErrors || item.levelSequence || retainPlayerAudio) {
              if (retainPlayerAudio && step === recipe.steps.length) {
                const supported = current.interactionStartedEpochMs;
                const deadline = Date.now() + 10000;
                while (!current.gameCueEvents.some(row => row.status === 'playing' && row.epochMs >= supported
                    && row.documentKey === state.documentKey && row.cueId === item.originalHelpCue.cueId
                    && row.state?.failures >= 2) && Date.now() < deadline)
                  await new Promise(done => setTimeout(done, 20));
              }
              const clips = await waitForOriginalPlayerClips(records, sceneRecordings, resources,
                current.interactionStartedEpochMs, item.sceneId, state.documentKey, nativeDocumentKey, retainPlayerAudio);
              if (retainPlayerAudio && step === recipe.steps.length) {
                await Promise.all(pending);
                const source = item.originalHelpCue;
                const recording = sceneRecordings.find(row => row.actionId === source.speechActionId);
                const help = bindOriginalHelpClip(source, clips, current.gameCueEvents,
                  result.interaction.trustedInputs, recording, state.documentKey);
                result.originalHelpAudio = { source, firstGameGoal: firstGoal, ...help, originalPlayerAudioClips: clips };
              }
            }
            if (item.replayAfterErrors?.afterStepIndex === step) {
              await waitCues(); await queue;
              const selected = current.gameCueSpecs.find(s => s.cueId === item.replayAfterErrors.afterErrorCueId);
              const errorCue = await finishGameCue(current, selected, game, records,
                result.interaction, bound.playback.clips, resources);
              try { result.replayAfterErrors = await observeTaskReplay(page, native, game, cdp,
                current, bound, records, resources, pending, item.replayAfterErrors, errorCue); }
              catch (error) { result.replayAfterErrors = error.replayAfterErrors; throw error; }
            }
            for (const spec of recipe.captures.filter(c => c.afterStep === step)) {
              const phase = spec.phase === 'after-two-errors' ? 'after-errors' : spec.phase;
              if (phase === 'level-complete') {
                await game.locator(classicNextLevelButton).waitFor({ state: 'visible', timeout: 15000 });
              }
              const checks = item.lateChecks.filter(check => check.phase === spec.phase);
              const lateVisual = checks.length ? { phase: spec.phase, checks, stepIndex: step,
                step: result.interaction.trustedInputs[step - 1] } : undefined;
              const picture = await capture(page, native, game, item, { phase, action: handoff, lateVisual }, options.workspace);
              if (phase === 'after-errors') assert.ok(picture.state.failures >= 2, 'Two actual errors were not observed');
              if (phase === 'level-complete') assert.equal(picture.state.state, 'between');
              if (/^level-[23]-initial$/.test(phase)) assert.ok(picture.state.state === 'play' && picture.state.progress === 0
                && picture.state.level === Number(phase[6]) - 1);
              result.captures.push(picture);
              if (picture.lateVisual && !picture.lateVisual.passed)
                throw new Error('Original late-stage visual check failed: '
                  + picture.lateVisual.checks.filter(check => !check.passed).map(check => check.id).join(', '));
            }
            if (step < recipe.steps.length) {
              if (selectedGameCues(item).length) await waitCues();
              const move = recipe.steps[step], next = move.input === 'next-level';
              const praise = next ? await waitLevelCue(level, 'completion', levelSince) : null;
              const stepCues = next ? await completedStepCues(praise) : null;
              let row;
              if (move.aim) {
                const sample = await game.evaluate(readState);
                const cue = sample.progress === 0 ? currentEntry : await waitLevelCue(level, 'step', levelSince, sample.progress);
                const diagnostic = { stepIndex: step + 1, corrections: [] };
                try {
                  row = await aimedMarbleInput(page, game, cdp, move, step + 1, level,
                    item.levelSequence.marbleAimLevels[level], cue, diagnostic);
                } catch (error) {
                  if (error.originalTouchObservation) diagnostic.originalTouchObservation = error.originalTouchObservation;
                  result.interaction.marbleAimFailure = diagnostic;
                  throw error;
                }
              } else {
                row = await inputStep(page, game, cdp, move, step + 1, level, praise);
                if (!next && item.levelSequence?.marbleAimLevels)
                  assert.equal(row.after.progress, row.before.progress, 'Original marble success without its matching lock witness');
              }
              validateFallingTileRound(row.before, item.levelSequence?.fallingTileLevels);
              validateFallingTileRound(row.after, item.levelSequence?.fallingTileLevels);
              if (next) {
                level += 1;
                const entry = await waitLevelCue(level, 'entry', row.before.timeOriginMs + row.up.ms);
                assert.equal(entry.signal.state.score, row.before.score, 'New level entry score changed');
                if (item.levelSequence.entryCaptures?.some(spec => spec.level === level)) {
                  await queue;
                  entry.pictureCaptureId = bindLevelStepPicture(current.stepPictures.get(entry.signal.epochMs), entry);
                }
                row.advance.entry = entry;
                row.advance.stepCues = stepCues;
                levelSince = entry.ready.epochMs;
                currentEntry = entry;
              }
              result.interaction.trustedInputs.push(row);
            }
          }
          if (item.levelSequence && level + 1 === initial.levels) {
            const praise = await waitLevelCue(level, 'completion', levelSince);
            const stepCues = await completedStepCues(praise);
            await game.waitForFunction(() => window.__miraExcerptRead()?.state === 'done', null, { timeout: 12000 });
            result.levelPlayback.final = { praise, stepCues, state: await game.evaluate(readState) };
          }
          if (selectedGameCues(item).length) {
            await waitCues(); await queue;
            result.gameCueObservations = [];
            for (const spec of selectedGameCues(item)) {
              result.gameCueObservations.push(await finishGameCue(current, spec, game, records,
                result.interaction, prefixClips, resources));
            }
          }
        }
        assert.equal(current.stepPictures.size, current.stepCaptureSpecs.length + (item.levelSequence?.entryCaptures?.length ?? 0),
          'An opt-in original level picture was missing or ambiguous');
        for (const cap of result.captures) {
          const row = result.actionTrace.find(r => r.sourceActionId === cap.triggerActionId && r.kind === 'native-message');
          assert.ok(row, 'Capture original action was not observed'); cap.actionTraceSequence = row.sequence;
        }
        result.continuity.documentKeys = [...current.documentKeys];
        result.continuity.sameDocument = current.documentKeys.size === 1 && current.invalidations.length === 0;
        assert.equal(result.continuity.sameDocument, true, 'Original excerpt document changed');
        assert.ok(!captureErrors.length, captureErrors.join('; '));
        assert.ok(result.captures.length, 'No requested original phase was captured');
        for (const id of item.highlightActionIds) assert.ok(result.captures.some(c => c.triggerActionId === id
          && c.targetVisibility?.status === 'observed' && c.targetVisibility.witness?.highlightPresent === true),
        'The original highlight was never visibly observed: ' + id);
        result.ok = true;
      } catch (error) { result.errors.push(error.message); result.continuity.unexpectedActions = structuredClone(records); }
      finally {
        await queue;
        for (const failure of current.pendingOptionalOffFailures) if (!failure.processed)
          captureErrors.push(failure.error.message);
        // Optional failure diagnostics only: successful receipts retain their
        // existing shape, and the original error strings are not relabelled.
        if (captureErrors.length) result.captureErrors = [...captureErrors];
        if (current.captureFailureDiagnostics.length) result.captureFailureDiagnostics = current.captureFailureDiagnostics
          .map(diagnostic => bindFailureDiagnosticTrace(diagnostic, result.actionTrace));
        if (current.captureSkips.length) result.captureSkips = structuredClone(current.captureSkips);
        current = null; game = null;
      }
    }
    await Promise.all(pending);
    report.runtime.fingerprintAfter = await nativeFingerprint('http://127.0.0.1:' + options.runtimePort, release.classroomId);
    report.runtime.assets = [...assets.values()];
    report.runtime.unchanged = excerptSha256(report.runtime.fingerprintBefore) === excerptSha256(report.runtime.fingerprintAfter);
    assert.equal(report.runtime.unchanged, true, 'Live runtime changed');
    assert.ok(report.runtime.assets.length && report.fixture.servedClassroomSha256, 'Actual runtime/index responses missing');
    report.sourceUnchanged = (await Promise.all(sourceBinding.files.map(async pin => {
      const raw = await readFile(pin.path); return raw.length === pin.byteSize && bytesSha(raw) === pin.sha256;
    }))).every(Boolean);
    await verifyPins(producer.tools);
    report.ok = report.sourceUnchanged && report.excerpts.every(e => e.ok) && report.errors.length === 0
      && report.paid.attempts.length === 0;
  } catch (error) { report.errors.push(error.message); }
  finally {
    await browser?.close();
    await Promise.all([gateway, upstream, backend, shell].filter(Boolean).map(close));
  }
  return report;
}

if (import.meta.main) {
  const chunks = []; for await (const chunk of process.stdin) chunks.push(chunk);
  const report = await observeAuthoredExcerpts(JSON.parse(Buffer.concat(chunks).toString('utf8')));
  console.log(JSON.stringify(report)); process.exitCode = report.ok ? 0 : 1;
}
