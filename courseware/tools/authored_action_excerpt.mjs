// Opt-in original Native action excerpts. No game state setters or audio dispatch.
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { lstat, mkdir, readFile, statfs, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { previewBackend, packageUpstream, listen, close, createGateway, runtimeToken,
  chromium, openScene, ensureNativeChatOpen } from './prepublish_gateway_preview.mjs';
import { nativeFingerprint, nativeProfile, waitForVisibleGameImages,
  validateTrustedPointerTrace } from './prevoice_native_preview.mjs';
import { measureStudentMinimum, measureStudentTarget } from './student_viewport_measurement.mjs';
import { projectBrowserInput } from './projected_browser_input.mjs';
import { planTeachingTargetVisibility, observeTeachingTargetVisibility } from './teaching_target_visibility.mjs';
import { summarizeQuizAudioTrace } from './picture_quiz_acceptance.mjs';

const schemaVersion = 'mira.courseware.native-action-excerpt.v1';
const mode = 'private-native-original-audio-action-excerpt';
const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(k => [k, canonical(value[k])])) : value;
export const excerptSha256 = value => createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');
const bytesSha = value => createHash('sha256').update(value).digest('hex');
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
export async function materializeExcerptMedia(input, destination) {
  const { release, paths, mediaSources, sourceBinding } = input;
  const entries = new Map(release.media.map(entry => [entry.path, entry]));
  assert.equal(entries.size, release.media.length, 'Duplicate physical media URL');
  assert.deepEqual(Object.keys(paths).sort(), [...entries.keys()].sort(), 'Physical media paths differ from the inventory');
  const pins = new Map(sourceBinding.files.map(pin => [pin.path, pin]));
  const logical = [], bytesByName = new Map();
  for (const [name, source] of Object.entries(mediaSources)) {
    assert.ok(/^[a-zA-Z0-9_.-]+$/.test(name) && path.basename(name) === name && !['.', '..'].includes(name), 'Unsafe logical media name');
    const pin = pins.get(source), info = await lstat(source), bytes = await readFile(source);
    assert.ok(pin && info.isFile() && !info.isSymbolicLink()
      && pin.byteSize === bytes.length && pin.sha256 === bytesSha(bytes), 'Logical media source changed: ' + name);
    const suffix = path.extname(name).toLowerCase();
    const servedPaths = [...entries.values()].filter(entry => entry.sha256 === pin.sha256
      && entry.byteSize === pin.byteSize && path.posix.extname(entry.path).toLowerCase() === suffix).map(entry => entry.path);
    assert.ok(servedPaths.length > 0, 'Logical media has no matching physical content URL: ' + name);
    logical.push({ name, source, sha256: pin.sha256, byteSize: pin.byteSize, servedPaths });
    bytesByName.set(name, bytes);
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
  for (const row of physical) {
    await writeFile(row.destination, bytesByName.get(row.sourceName), { flag: 'wx' });
    const actual = await readFile(row.destination);
    assert.ok(bytesSha(actual) === row.sha256 && actual.length === row.byteSize, 'Materialized media bytes changed');
  }
  return { logical, physical };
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
export function installActionExcerptObserver(settings) {
  const documentKey = crypto.randomUUID(), clips = new Map(), blobPaths = new WeakMap(), objectPaths = new Map(), embedded = new Map();
  const epoch = () => performance.timeOrigin + performance.now();
  const activeScene = () => [...document.querySelectorAll('[data-mira-rendered-scene]')]
    .find(node => node.checkVisibility({ opacityProperty: true, visibilityProperty: true }))?.getAttribute('data-mira-rendered-scene') ?? null;
  const emit = data => {
    const sceneId = activeScene();
    window.__miraExcerptEvent({ ...data, epochMs: data.epochMs ?? epoch(), documentKey,
      ...(sceneId === null ? {} : { sceneId }) }).catch(() => {});
  };
  const read = () => {
    const g = window.K?.game?.current, status = window.K?.game?.status?.();
    return g && status ? { documentKey, epochMs: epoch(), state: g.state, level: g.level,
      auto: g.auto, autoLoop: !!g.autoLoop, paused: !!g.paused, progress: g.data.progress ?? null,
      score: g.data.total ?? null, failures: status.misses, stars: g.stars.slice() } : null;
  };
  window.__miraExcerptRead = read;
  window.__miraExcerptDocumentKey = documentKey;
  window.addEventListener('pagehide', () => emit({ kind: 'invalidation', reason: 'document-pagehide' }));
  document.addEventListener('visibilitychange', () => { if (document.hidden) emit({ kind: 'invalidation', reason: 'document-hidden' }); });
  window.addEventListener('message', event => {
    const data = event.data;
    if (event.source !== parent || !data || !Object.values(settings.messageTypes).includes(data.type)) return;
    emit({ kind: 'native-message', message: data, sourceIsParent: true });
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
          watched.set(target, present); emit({ kind: 'highlight-change', target, highlightClassPresent: present, state });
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
      const promise = blob.arrayBuffer().then(buffer => {
        const bytes = new Uint8Array(buffer); let binary = '';
        for (let i = 0; i < bytes.length; i += 16384) binary += String.fromCharCode(...bytes.subarray(i, i + 16384));
        return btoa(binary);
      });
      embedded.set(url, promise);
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
        const value = { type, ms: performance.now(), time: player.currentTime,
          duration: Number.isFinite(player.duration) ? player.duration : null,
          rate: player.playbackRate, muted: player.muted || player.volume === 0, trusted: event.isTrusted };
        row.events.push(value);
        if (event.isTrusted && ['seeking', 'pause'].includes(type) && !row.events.some(e => e.type === 'ended' && e.trusted)) row.interrupted = true;
        const actualSource = player.currentSrc || player.src;
        const observed = { kind: 'audio', ...row, src: actualSource,
          mappedSource: objectPaths.get(actualSource) ?? actualSource, events: row.events.slice(), event: value,
          epochMs: performance.timeOrigin + value.ms, timeOriginMs: performance.timeOrigin };
        if (embedded.has(actualSource)) embedded.get(actualSource).then(embeddedBytes => emit({ ...observed, embeddedBytes }));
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
export function bindExcerptTrace(scene, through, records, recordings, documentKey, resources, nativeDocumentKey = null) {
  const actions = scene.actions.slice(0, through), trace = [], clips = [], byClip = new Map();
  let cursor = 0;
  const add = (action, kind, raw, extra = {}) => {
    trace.push({ sequence: trace.length + 1, sourceActionId: action.id, sourceOrdinal: actions.indexOf(action) + 1,
      sourceActionSha256: excerptSha256(action), kind,
      bindingBasis: raw.actionId ? 'native-explicit-action-id' : 'matched-frozen-contiguous-order',
      observed: { epochMs: raw.epochMs, documentKey, ...extra } });
  };
  for (const raw of [...records].sort((a, b) => a.epochMs - b.epochMs)) {
    if (!['native-message', 'audio', 'highlight-change'].includes(raw.kind)) continue;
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
    }
    if (raw.kind === 'highlight-change') {
      const action = [...actions.slice(0, cursor)].reverse().find(a => a.type === 'widget_highlight' && a.target === raw.target);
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
      add(pair.action, 'speech-ended', raw, { isTrusted: raw.event.trusted, sourceDocumentKey: raw.documentKey });
      cursor = Math.max(cursor, actions.indexOf(pair.action) + 1);
      continue;
    }
    const action = actions[cursor];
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
  assert.equal(cursor, actions.length, 'Original continuous prefix is incomplete');
  for (const pair of byClip.values()) {
    const raw = pair.raw;
    const summary = summarizeExcerptAudio(raw, pair.clip.observedAudioPath);
    // Raw seeking/interrupted remains available in events; the reviewed
    // classifier only permits the one initial zero-position seek pair.
    assert.equal(summary.passed, true, 'Original audio did not naturally finish');
    pair.clip.interrupted = !summary.passed;
    pair.clip.rawInterrupted = summary.rawInterrupted ?? false;
  }
  return { actionTrace: trace, playback: { passed: true,
    expectedAudioActionIds: recordings.map(r => r.actionId), clips, errors: [] } };
}

function readState() { return window.__miraExcerptRead?.(); }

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
  return true;
}

async function inputStep(page, game, cdp, step, index) {
  const target = game.locator('button.arc-key[data-arc-input=' + JSON.stringify(step.input) + ']');
  await target.waitFor({ state: 'visible', timeout: 10000 });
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
  const projection = await projectBrowserInput(page, game, target), label = await target.getAttribute('aria-label');
  await target.evaluate(node => {
    const events = []; window.__miraExcerptPointers = events;
    const listener = e => events.push({ type: e.type, trusted: e.isTrusted, pointerType: e.pointerType,
      ms: performance.now(), x: e.clientX, y: e.clientY });
    node.addEventListener('pointerdown', listener); node.addEventListener('pointerup', listener);
    window.__miraExcerptPointerDispose = () => { node.removeEventListener('pointerdown', listener); node.removeEventListener('pointerup', listener); };
  });
  const before = await game.evaluate(readState);
  try {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...projection.point, id: 0, radiusX: 1, radiusY: 1, force: 1 }] });
    try { await new Promise(done => setTimeout(done, step.holdMs)); }
    finally { await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); }
    await new Promise(done => setTimeout(done, step.settleMs));
    const { down, up } = validateTrustedPointerTrace(await game.evaluate(() => window.__miraExcerptPointers));
    const after = await game.evaluate(readState);
    assert.equal(after.documentKey, before.documentKey);
    return { stepIndex: index, label, point: projection.point, holdMs: step.holdMs, settleMs: step.settleMs,
      documentKey: before.documentKey, before, down, up, after };
  } finally { await game.evaluate(() => window.__miraExcerptPointerDispose?.()).catch(() => {}); }
}

async function capture(page, native, game, item, spec, workspace) {
  const before = await game.evaluate(readState), owner = await game.frameElement();
  if (spec.speechWindow) validateSpeechCaptureStates(before, before, spec);
  const iframeTitle = await owner.getAttribute('title'); await owner.dispose();
  const images = await game.evaluateHandle(waitForVisibleGameImages);
  try {
    const profile = await measureStudentMinimum(page, native, game);
    assert.equal(profile.passed, true, profile.error);
    const targetVisibility = spec.check ? await observeTeachingTargetVisibility(game, spec.check, profile) : null;
    if (targetVisibility) assert.ok(targetVisibility.status === 'observed'
      || targetVisibility.status === 'pending' && targetVisibility.reason === 'authored_highlight_not_observed',
    targetVisibility.reason ?? 'Original target was not observed');
    const captureId = item.sceneId + '-' + randomUUID(), filename = path.join(workspace, captureId + '.png');
    const bytes = await page.screenshot({ path: filename, scale: 'css' });
    await images.evaluate(ready => ready.verify());
    const after = await game.evaluate(readState);
    if (spec.speechWindow) validateSpeechCaptureStates(before, after, spec);
    assert.equal(before.documentKey, after.documentKey, 'Capture document changed');
    assert.equal(iframeTitle, 'Interactive Scene ' + item.sceneId);
    return { captureId, phase: spec.phase, triggerActionId: spec.action.id,
      triggerActionOrdinal: item.originalScene.actions.findIndex(a => a.id === spec.action.id) + 1,
      triggerActionSha256: excerptSha256(spec.action), speechActionId: spec.speechId ?? null,
      recordingSha256: spec.recordingSha256 ?? null, documentKey: before.documentKey, iframeTitle,
      captureWindow: { beforeEpochMs: before.epochMs, afterEpochMs: after.epochMs },
      screenshot: { path: filename, sha256: bytesSha(bytes), byteSize: bytes.length },
      state: Object.fromEntries(['state', 'level', 'auto', 'autoLoop', 'paused', 'progress', 'score', 'failures', 'stars'].map(k => [k, after[k]])),
      targetVisibility, actionTraceSequence: null };
  } finally { await images.dispose(); }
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
    report.runtime.fingerprintBefore = await nativeFingerprint('http://127.0.0.1:' + options.runtimePort, release.classroomId);
    assert.equal(report.runtime.fingerprintBefore.buildId, options.expectedBuild, 'Live Native build changed');
    await materializeExcerptMedia(input, snapshotRoot);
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
    assert.ok(disk.bavail * disk.bsize >= 5 * 1024 ** 3, 'Fresh disk is below 5 GiB; browser not started');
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
      }).catch(error => captureErrors.push(error.message));
    };
    await context.exposeBinding('__miraExcerptEvent', async (source, raw) => {
      if (raw.kind === 'blocked-transport') return guard.blockedTransport(raw.transport, raw.url);
      if (!current) return;
      const fromChild = source.frame.parentFrame() === native;
      if (fromChild) {
        const owner = await source.frame.frameElement(); const title = await owner.getAttribute('title'); await owner.dispose();
        if (title !== 'Interactive Scene ' + current.sceneId) return;
      } else if (source.frame !== native) return;
      if (Object.hasOwn(raw, 'sceneId') && raw.sceneId !== current.sceneId) {
        current.invalidations.push({ reason: 'explicit-scene-conflict', ...raw });
      }
      if (fromChild) {
        game = source.frame; current.documentKeys.add(raw.documentKey);
        if (raw.kind === 'invalidation') current.invalidations.push(raw);
      }
      const row = { ...raw, fromChild }; records.push(row);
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
            const speech = actions.slice(actions.indexOf(action) + 1).find(a => a.type === 'speech');
            const recording = originalRecordings.find(r => r.sceneId === current.sceneId && r.actionId === speech?.id);
            enqueue({ phase: 'authored-highlight', action, speechId: speech?.id, recordingSha256: recording?.wave.sha256,
              check: planTeachingTargetVisibility(current.originalScene).checks.find(c => c.actionId === action.id) });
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
    await context.addInitScript(installActionExcerptObserver, { messageTypes,
      targets: [...new Set(cases.flatMap(c => c.originalScene.actions.filter(a => a.type === 'widget_highlight').map(a => a.target)))] });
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
      current = { ...item, captures: [], documentKeys: new Set(), invalidations: [], messages: new Map(), captured: new Set(), speechCaptureFrames: new Map() };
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
        const expected = originalRecordings.filter(r => r.sceneId === item.sceneId);
        const play = native.getByRole('button', { name: 'Play', exact: true });
        if (!records.some(r => r.kind === 'audio' && r.event.type === 'playing') && await play.isVisible()) {
          if (!records.some(r => r.kind === 'audio' && r.event.type === 'playing')) await play.tap();
        }
        // Bounded by actual original PCM, never a blind repeated 90s wait.
        const deadline = Date.now() + expected.reduce((n, r) => n + r.pcm.durationMs, 0) + 35000;
        let bound, lastError;
        while (Date.now() < deadline) {
          await Promise.all(pending);
          try { bound = bindExcerptTrace(original, item.throughOrdinal, records, expected, state.documentKey, resources, nativeDocumentKey); }
          catch (error) {
            lastError = error;
            if (/Explicit observed|Original (message order|state|target|content|audio namespace|Native audio document)|Unmapped audio/.test(error.message)) throw error;
          }
          if (bound) break;
          if (Date.now() > deadline - expected.reduce((n, r) => n + r.pcm.durationMs, 0) - 15000
              && !records.some(r => r.kind === 'audio' && r.event.type === 'playing')) throw new Error('No original audio started in this excerpt');
          await new Promise(done => setTimeout(done, 50));
        }
        assert.ok(bound, lastError?.message ?? 'Original excerpt timed out');
        await queue;
        Object.assign(result, bound);
        for (const request of item.speechCaptureSpecs ?? []) {
          const captured = current.speechCaptureFrames.get(request.speechActionId);
          assert.ok(captured, 'No picture was captured during requested original speech: ' + request.speechActionId);
          validateSpeechCaptureWindow(captured.picture, captured.spec,
            bound.playback.clips.find(clip => clip.actionId === request.speechActionId), state.documentKey);
        }
        const recipe = input.interactionPlan?.scenes.find(r => r.sceneId === item.sceneId);
        if (recipe) {
          const handoff = prefix.find(a => a.type === 'widget_setState' && a.state?.demo === false && a.state.level === 1);
          assert.ok(handoff && current.captured.has('original-handoff'), 'Original zero handoff was not observed');
          const plan = { schemaVersion: input.interactionPlan.schemaVersion, scenes: [recipe] };
          result.interaction = { plan, planSha256: excerptSha256(plan), trustedInputs: [] };
          const initial = await game.evaluate(readState);
          assert.ok(initial.auto === false && initial.progress === 0 && initial.score === 0 && initial.failures === 0);
          for (let step = 0; step <= recipe.steps.length; step++) {
            for (const spec of recipe.captures.filter(c => c.afterStep === step)) {
              const phase = spec.phase === 'after-two-errors' ? 'after-errors' : spec.phase;
              const picture = await capture(page, native, game, item, { phase, action: handoff }, options.workspace);
              if (phase === 'after-errors') assert.ok(picture.state.failures >= 2, 'Two actual errors were not observed');
              result.captures.push(picture);
            }
            if (step < recipe.steps.length) result.interaction.trustedInputs.push(await inputStep(page, game, cdp, recipe.steps[step], step + 1));
          }
        }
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
      finally { await queue; current = null; game = null; }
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
