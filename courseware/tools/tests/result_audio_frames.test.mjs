import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { bindFollowingResultClip, installTeachingCapture, replayResultAudioEvidence, resultAudioEvidenceSha256, summarizeDemoRecording,
  summarizeResultAudioEvidence } from '../prepublish_gateway_preview.mjs';
import { chromium } from '../../../student-web/node_modules/playwright/index.mjs';
import { browserFixtureOptions, launchBrowserFixture } from './browser_test_support.mjs';

const sha = value => createHash('sha256').update(value).digest('hex');
const source = n => n.repeat(64);

function fixture() {
  const capture = {
    sceneId: 'scene-example', actionId: 'run-example', audioPath: '/original.wav', sha256: source('a'),
    startedEpochMs: 1000, captureCallbackSpanMs: 80, physicalPresentation: 'not-measured',
    frames: [{ phase: 'before', sha256: source('b'), captureCompletedEpochMs: 960 },
      { phase: 'after', sha256: source('c'), captureCompletedEpochMs: 1040 }],
  };
  const evidence = {
    binding: { classroomId: 'tbpub_' + 'd'.repeat(24), releaseSha256: source('e'),
      contentSha256: source('f'), sceneId: capture.sceneId, actionId: capture.actionId,
      packageIdentitySha256: source('1'), runtimeBuildId: 'observed-build', runtimeHtmlSha256: source('2'),
      sourceReceiptSha256: source('3') },
    audio: { path: capture.audioPath, sha256: capture.sha256, startedEpochMs: 1000,
      trustedPlaying: true, muted: false, playbackRate: 1 },
    order: { precedingEndedEpochMs: 850, firstSuccessEpochMs: 900, followingStartedEpochMs: 1000 },
    frameIdentity: { basis: 'observed-current-iframe', sceneId: capture.sceneId,
      actionId: capture.actionId, documentKey: 'actual-document', current: true, parentMatches: true },
    retention: { basis: 'observed', observedFromEpochMs: 950, observedThroughEpochMs: 1050,
      sceneId: capture.sceneId, documentKey: 'actual-document', visible: true, resultHeld: true, invalidations: [] },
  };
  const approval = { reviewedBy: 'lesson owner', approved: true,
    evidenceSha256: resultAudioEvidenceSha256(capture, evidence),
    frames: capture.frames.map(frame => ({ phase: frame.phase, sha256: frame.sha256, recognizableResult: true })) };
  return { capture, evidence, approval };
}

function contractFixture() {
  const f = fixture();
  f.capture.frames[0].captureCompletedEpochMs = 880; // A stale pre-success bitmap is retained honestly.
  f.evidence.renderingBasis = { mode: 'contract-supported', acknowledgement: 'not-directly-observed',
    runtimeBuildId: f.evidence.binding.runtimeBuildId,
    waitAction: { sceneId: f.capture.sceneId, id: f.capture.actionId, type: 'widget_setState', waitForDemoResult: true },
    contracts: [{ role: 'widget-lease-render', sha256: source('4') },
      { role: 'action-await', sha256: source('5') }, { role: 'playback-advance', sha256: source('6') }],
    followingClipPointer: '/followingClip', followingEndedEpochMs: 1100 };
  f.approval.evidenceSha256 = resultAudioEvidenceSha256(f.capture, f.evidence);
  f.approval.frames = f.capture.frames.map(frame => ({ phase: frame.phase, sha256: frame.sha256,
    sceneRecognizable: true, classification: frame.phase === 'before' ? 'pre-result' : 'result',
    recognizableResult: frame.phase === 'after' }));
  return f;
}

test('the formal receipt retains only the uniquely observed, naturally ended following clip', () => {
  const { capture, evidence } = contractFixture();
  const origin = 100;
  capture.frames[0].captureCompletedEpochMs = evidence.order.firstSuccessEpochMs - 12.5;
  capture.clock = { audio: { timeOriginMs: origin } };
  capture.observedEvidence = evidence;
  const recording = { actionId: capture.actionId, followingPath: capture.audioPath, followingSha256: capture.sha256 };
  const clip = { audioPath: capture.audioPath, trustedPlaying: true, muted: false, playbackRate: 1,
    startedMs: capture.startedEpochMs - origin, endedMs: 1100 - origin };
  assert.deepEqual(bindFollowingResultClip([clip], recording, capture, origin), clip);
  assert.equal(bindFollowingResultClip([clip, clip], recording, capture, origin), null);
  assert.equal(bindFollowingResultClip([clip], recording, capture, origin + 1), null);
  assert.equal(bindFollowingResultClip([clip], { ...recording, followingSha256: source('8') }, capture, origin), null);
  for (const bad of [{ endedMs: null }, { endedMs: 930 }, { startedMs: 901 }, { trustedPlaying: false },
    { muted: true }, { interrupted: true }, { error: 'media-error' }]) {
    assert.equal(bindFollowingResultClip([{ ...clip, ...bad }], recording, capture, origin), null);
  }
  capture.observedEvidence.frameIdentity.current = false;
  assert.equal(bindFollowingResultClip([clip], recording, capture, origin), null);
});

test('explicit contract support keeps the stale before image false and labels the drawn-before-speech conclusion as inferred', () => {
  const f = contractFixture(), result = summarizeResultAudioEvidence(f.capture, f.evidence, f.approval);
  assert.equal(result.passed, true);
  assert.equal(result.rendering.basis, 'contract-supported');
  assert.equal(result.rendering.completionBeforeAudio, 'inferred-from-pinned-live-wait-contract');
  assert.equal(result.rendering.acknowledgement, 'not-directly-observed');
  assert.equal(result.semanticReview.frames[0].recognizableResult, false);
  assert.equal(result.physicalPresentation, 'not-measured');
});

for (const [name, change] of [
  ['missing original wait', f => { f.evidence.renderingBasis.waitAction.waitForDemoResult = false; }],
  ['wrong wait scene', f => { f.evidence.renderingBasis.waitAction.sceneId = 'other-scene'; }],
  ['wrong wait action', f => { f.evidence.renderingBasis.waitAction.id = 'other-action'; }],
  ['missing current runtime contract', f => { f.evidence.renderingBasis.contracts.pop(); }],
  ['wrong runtime build', f => { f.evidence.renderingBasis.runtimeBuildId = 'other-build'; }],
  ['after frame beyond following utterance', f => { f.evidence.renderingBasis.followingEndedEpochMs = 1020; }],
  ['after frame beyond observed hold', f => { f.evidence.retention.observedThroughEpochMs = 1030; }],
  ['reset across onset', f => { f.evidence.retention.invalidations = [{ kind: 'reset', epochMs: 980 }]; }],
  ['hidden result', f => { f.evidence.retention.visible = false; }],
  ['invented successful before image', f => { f.approval.frames[0].recognizableResult = true; }],
  ['unrecognizable current scene', f => { f.approval.frames[0].sceneRecognizable = false; }],
  ['wrong after image', f => { f.approval.frames[1].recognizableResult = false; }],
]) {
  test('contract-supported branch rejects ' + name, () => {
    const f = contractFixture(); change(f);
    f.approval.evidenceSha256 = resultAudioEvidenceSha256(f.capture, f.evidence);
    assert.equal(summarizeResultAudioEvidence(f.capture, f.evidence, f.approval).passed, false);
  });
}

test('the parent audio observer reads a portal iframe element without ever accessing its opaque child document', async () => {
  let opaqueReads = 0;
  class Media {
    constructor() { this.listeners = new Map(); this.src = 'http://127.0.0.1/api/classroom-media/example/audio/result.wav';
      this.duration = 1; this.volume = 1; this.muted = false; this.playbackRate = 1; }
    addEventListener(name, listener) { this.listeners.set(name, listener); }
    play() { return Promise.resolve(); }
  }
  class Audio extends Media {}
  class Response { async blob() { return {}; } }
  class LocalURL extends URL { static createObjectURL() { return 'blob:test'; } static revokeObjectURL() {} }
  const iframe = { checkVisibility: () => true, get contentWindow() { opaqueReads++; throw new Error('SecurityError'); } };
  const scene = { getBoundingClientRect: () => ({ width: 640, height: 300 }), checkVisibility: () => true,
    querySelector: () => { throw new Error('The iframe is in a portal, not below this scene'); } };
  const capture = { sceneId: 'scene-example', pictureIds: [], clips: [] };
  const sandbox = { HTMLMediaElement: Media, HTMLAudioElement: Audio, Response, URL: LocalURL,
    window: { __previewTeaching: capture }, location: { origin: 'http://127.0.0.1' }, CSS: { escape: value => value },
    performance: { now: () => 50 }, document: { querySelector: selector => selector.startsWith('iframe') ? iframe : scene } };
  vm.runInNewContext('(' + installTeachingCapture.toString() + ')()', sandbox);
  const audio = new Audio(); await audio.play(); audio.listeners.get('playing')({ isTrusted: true });
  assert.equal(opaqueReads, 0);
  assert.equal(capture.clips[0].trustedPlaying, true);
  assert.deepEqual(JSON.parse(JSON.stringify(capture.clips[0].resultFrameVisibility)),
    { sceneId: 'scene-example', frameVisible: true, sceneVisible: true });
});

test('real opaque sandbox and portal remain compatible with trusted original audio observation', browserFixtureOptions(), async () => {
  const browser = await launchBrowserFixture(chromium, { channel: 'chrome' });
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
    const audioPath = '/api/classroom-media/example/audio/result.wav';
    const wav = Buffer.alloc(44 + 3200);
    wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
    wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(16000, 24); wav.writeUInt32LE(32000, 28); wav.writeUInt16LE(2, 32);
    wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(3200, 40);
    await page.route('http://127.0.0.1/**', route => route.request().url().endsWith('.wav')
      ? route.fulfill({ contentType: 'audio/wav', body: wav })
      : route.fulfill({ contentType: 'text/html', body: '<section data-mira-rendered-scene="scene-example" style="width:640px;height:200px"></section>'
        + '<div id="stable-portal"><iframe title="Interactive Scene scene-example" sandbox="allow-scripts" '
        + 'srcdoc="<p>result</p>" style="width:200px;height:80px"></iframe></div>'
        + '<button onclick="new Audio(\'' + audioPath + '\').play()">Play original</button>' }));
    await page.goto('http://127.0.0.1/fixture');
    await page.evaluate(installTeachingCapture);
    await page.evaluate(() => { window.__previewTeaching = { sceneId: 'scene-example', pictureIds: [], clips: [] }; });
    assert.equal(await page.evaluate(() => {
      try { return !!document.querySelector('iframe').contentWindow.document; } catch (error) { return error.name; }
    }), 'SecurityError');
    await page.getByRole('button', { name: 'Play original', exact: true }).click();
    await page.waitForFunction(() => Number.isFinite(window.__previewTeaching.clips[0]?.endedMs));
    const clip = await page.evaluate(() => window.__previewTeaching.clips[0]);
    assert.equal(clip.trustedPlaying, true);
    assert.equal(clip.resultFrameVisibility.frameVisible, true);
    assert.equal(clip.resultFrameVisibility.sceneVisible, true);
    assert.equal(await page.locator('iframe').getAttribute('sandbox'), 'allow-scripts');
  } finally { await browser.close(); }
});

test('an actual before-audio capture and retained result can pass after explicit pixel review, regardless of callback span', () => {
  const { capture, evidence, approval } = fixture();
  const result = summarizeResultAudioEvidence(capture, evidence, approval);
  assert.equal(result.technicalComplete, true);
  assert.equal(result.passed, true);
  assert.equal(result.status, 'accepted');
  assert.equal(result.captureCallbackSpanMs, 80);
  assert.equal(result.physicalPresentation, 'not-measured');
  assert.equal(result.rendering.basis, 'observed-pixels-captured-before-audio');
  assert.equal(result.rendering.acknowledgement, 'not-directly-observed');
});

test('short spans do not auto-approve unreviewed or different pixels', () => {
  const { capture, evidence, approval } = fixture();
  capture.captureCallbackSpanMs = 16;
  const pending = summarizeResultAudioEvidence(capture, evidence);
  assert.equal(pending.technicalComplete, true);
  assert.equal(pending.passed, false);
  assert.equal(pending.status, 'semantic_review_required');
  approval.evidenceSha256 = resultAudioEvidenceSha256(capture, evidence);
  approval.frames[0].recognizableResult = false;
  assert.equal(summarizeResultAudioEvidence(capture, evidence, approval).passed, false);
  approval.frames[0].recognizableResult = true;
  approval.frames[0].sha256 = sha('different original pixels');
  assert.equal(summarizeResultAudioEvidence(capture, evidence, approval).passed, false);
});

test('an observed positive playback rate is recorded without inventing a standard requirement for exactly one', () => {
  const f = fixture(); f.evidence.audio.playbackRate = 1.5;
  f.approval.evidenceSha256 = resultAudioEvidenceSha256(f.capture, f.evidence);
  assert.equal(summarizeResultAudioEvidence(f.capture, f.evidence, f.approval).passed, true);
});

for (const [name, change] of [
  ['missing before frame', f => { f.capture.frames.shift(); }],
  ['capture completed after audio despite an earlier estimated timestamp', f => {
    f.capture.frames[0].ms = 950; f.capture.frames[0].captureCompletedEpochMs = 1001;
  }],
  ['untrusted audio', f => { f.evidence.audio.trustedPlaying = false; }],
  ['muted audio', f => { f.evidence.audio.muted = true; }],
  ['unreleased audio bytes', f => { f.evidence.audio.sha256 = source('9'); }],
  ['old scene', f => { f.evidence.frameIdentity.sceneId = 'old-scene'; }],
  ['old action', f => { f.evidence.frameIdentity.actionId = 'old-run'; }],
  ['old iframe document', f => { f.evidence.retention.documentKey = 'old-document'; }],
  ['hidden frame', f => { f.evidence.retention.visible = false; }],
  ['result not held', f => { f.evidence.retention.resultHeld = false; }],
  ['reset before voice', f => { f.evidence.retention.invalidations.push({ kind: 'reset', epochMs: 980 }); }],
  ['navigation across onset', f => { f.evidence.retention.invalidations.push({ kind: 'navigation', epochMs: 1010 }); }],
  ['no actual success', f => { f.evidence.order.firstSuccessEpochMs = null; }],
  ['result before original cue ended', f => { f.evidence.order.firstSuccessEpochMs = 800; }],
  ['old result image predating success', f => { f.evidence.order.firstSuccessEpochMs = 970; }],
  ['uncovered retention interval', f => { f.evidence.retention.observedThroughEpochMs = 990; }],
  ['missing package binding', f => { delete f.evidence.binding.packageIdentitySha256; }],
  ['missing actual build', f => { delete f.evidence.binding.runtimeBuildId; }],
]) {
  test(name + ' remains insufficient even with an approval object', () => {
    const f = fixture(); change(f);
    f.approval.evidenceSha256 = resultAudioEvidenceSha256(f.capture, f.evidence);
    const result = summarizeResultAudioEvidence(f.capture, f.evidence, f.approval);
    assert.equal(result.technicalComplete, false);
    assert.equal(result.passed, false);
    assert.equal(result.status, 'insufficient_evidence');
  });
}

test('precise live-contract inference is labelled and never fabricated as an observed ACK or lease nonce', () => {
  const { capture, evidence, approval } = fixture();
  const pins = [{ role: 'kit', sha256: source('4') }, { role: 'native', sha256: source('5') }];
  evidence.frameIdentity = { basis: 'live-contract-inference', sceneId: capture.sceneId,
    actionId: capture.actionId, current: true, parentMatches: true, contractPins: pins };
  evidence.retention = { basis: 'live-contract-inference', sceneId: capture.sceneId,
    observedFromEpochMs: 950, observedThroughEpochMs: 1050, visible: true, resultHeld: true,
    invalidations: [], contractPins: pins };
  approval.evidenceSha256 = resultAudioEvidenceSha256(capture, evidence);
  const result = summarizeResultAudioEvidence(capture, evidence, approval);
  assert.equal(result.passed, true);
  assert.equal(result.frameIdentity.basis, 'live-contract-inference');
  assert.equal(result.rendering.acknowledgement, 'not-directly-observed');
  delete evidence.frameIdentity.contractPins;
  assert.equal(summarizeResultAudioEvidence(capture, evidence, approval).passed, false);
});

test('the review hash binds all original sources, current package/build, audio onset and frame bytes without mutating old outcomes', () => {
  const { capture, evidence, approval } = fixture();
  capture.passed = false;
  const before = structuredClone(capture);
  summarizeResultAudioEvidence(capture, evidence, approval);
  assert.deepEqual(capture, before);
  for (const change of [f => { f.evidence.binding.sourceReceiptSha256 = source('6'); },
    f => { f.evidence.binding.runtimeBuildId = 'other-build'; },
    f => { f.evidence.binding.releaseSha256 = source('7'); },
    f => { f.capture.startedEpochMs++; f.evidence.audio.startedEpochMs++; f.evidence.order.followingStartedEpochMs++; }]) {
    const f = fixture(); change(f);
    assert.equal(summarizeResultAudioEvidence(f.capture, f.evidence, f.approval).passed, false);
  }
});

test('offline replay reconstructs scope, order and callbacks from original bytes and rejects mixed-source or shifted evidence', async () => {
  const directory = await mkdtemp(path.join(process.env.MIRA_TASK_TMPDIR ?? os.tmpdir(), 'result-audio-replay-'));
  try {
    const f = fixture();
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==', 'base64');
    for (const frame of f.capture.frames) {
      frame.file = path.join(directory, frame.phase + '.png'); frame.sha256 = sha(png);
      frame.ms = frame.captureCompletedEpochMs; await writeFile(frame.file, png);
    }
    const identity = { editionId: 'current-edition', revisionId: 'current-directory', nodeId: 'current-node' };
    const identityBytes = Buffer.from(JSON.stringify(identity));
    const packageFile = path.join(directory, 'identity.json'); await writeFile(packageFile, identityBytes);
    f.evidence.binding.packageIdentitySha256 = sha(identityBytes);
    const original = { ...structuredClone(f.capture), passed: false,
      observedEvidence: { audio: structuredClone(f.evidence.audio),
        frameIdentity: structuredClone(f.evidence.frameIdentity), retention: structuredClone(f.evidence.retention) },
      clock: { audio: { timeOriginMs: 0 }, audioTimestampSource: 'performance.timeOrigin + trusted playing startedMs' } };
    const receipt = { classroomId: f.evidence.binding.classroomId, releaseSha256: f.evidence.binding.releaseSha256,
      runtimeFingerprint: { buildId: f.evidence.binding.runtimeBuildId, htmlSha256: f.evidence.binding.runtimeHtmlSha256 },
      evidence: [{ sceneId: f.capture.sceneId,
        descriptor: { releaseSha256: f.evidence.binding.releaseSha256, contentSha256: f.evidence.binding.contentSha256 },
        recordingOrder: { actionId: f.capture.actionId, passed: true, endedMs: 850, firstResultMs: 900,
          followingStartedMs: 1000, followingPath: f.capture.audioPath, followingSha256: f.capture.sha256 },
        resultAudioFrames: original }] };
    const receiptBytes = Buffer.from(JSON.stringify(receipt));
    const receiptFile = path.join(directory, 'original-failed.json'); await writeFile(receiptFile, receiptBytes);
    f.evidence.binding.sourceReceiptSha256 = sha(receiptBytes);
    const args = { ...f, approval: f.approval,
      sources: [{ file: receiptFile, sha256: sha(receiptBytes) }, { file: packageFile, sha256: sha(identityBytes) }],
      capturePointer: '/evidence/0/resultAudioFrames', gamePointer: '/evidence/0',
      checkedPackageBinding: { editionId: identity.editionId, alignmentRevisionId: identity.revisionId, nodeId: identity.nodeId },
      packageProjection: { release: {
        classroomId: receipt.classroomId, sha256: receipt.releaseSha256,
        studentActivityControls: { scenes: [{ sceneId: f.capture.sceneId, contentSha256: f.evidence.binding.contentSha256 }] },
        media: [{ path: f.capture.audioPath, sha256: f.capture.sha256 }] } } };
    args.approval.evidenceSha256 = resultAudioEvidenceSha256(args.capture, args.evidence);
    args.approval.frames = args.capture.frames.map(frame => ({ phase: frame.phase, sha256: frame.sha256, recognizableResult: true }));
    assert.equal((await replayResultAudioEvidence(args)).passed, true);
    const shifted = structuredClone(args); shifted.capture.frames[0].captureCompletedEpochMs++;
    shifted.approval.evidenceSha256 = resultAudioEvidenceSha256(shifted.capture, shifted.evidence);
    await assert.rejects(replayResultAudioEvidence(shifted), /callback.*changed/i);
    const movedSuccess = structuredClone(args); movedSuccess.evidence.order.firstSuccessEpochMs++;
    movedSuccess.approval.evidenceSha256 = resultAudioEvidenceSha256(movedSuccess.capture, movedSuccess.evidence);
    await assert.rejects(replayResultAudioEvidence(movedSuccess), /sequence changed/);
    const oldPackage = structuredClone(args); oldPackage.checkedPackageBinding.nodeId = 'other-node';
    await assert.rejects(replayResultAudioEvidence(oldPackage), /Package identity differs/);
    for (const field of ['sceneId', 'actionId']) {
      const conflictingReceipt = structuredClone(receipt);
      conflictingReceipt.evidence[0].resultAudioFrames[field] = 'different-explicit-' + field;
      const conflictingBytes = Buffer.from(JSON.stringify(conflictingReceipt));
      const conflictingFile = path.join(directory, 'explicit-conflict-' + field + '.json'); await writeFile(conflictingFile, conflictingBytes);
      const conflicting = structuredClone(args);
      conflicting.sources[0] = { file: conflictingFile, sha256: sha(conflictingBytes) };
      conflicting.evidence.binding.sourceReceiptSha256 = sha(conflictingBytes);
      conflicting.approval.evidenceSha256 = resultAudioEvidenceSha256(conflicting.capture, conflicting.evidence);
      await assert.rejects(replayResultAudioEvidence(conflicting), /Original frame (scene|action) changed/);
    }
    const wrongPixels = structuredClone(args), other = Buffer.concat([png, Buffer.from('another actual artifact')]);
    const otherFile = path.join(directory, 'other.png'); await writeFile(otherFile, other);
    wrongPixels.capture.frames[0] = { ...wrongPixels.capture.frames[0], file: otherFile, sha256: sha(other) };
    wrongPixels.approval.frames[0].sha256 = sha(other);
    wrongPixels.approval.evidenceSha256 = resultAudioEvidenceSha256(wrongPixels.capture, wrongPixels.evidence);
    await assert.rejects(replayResultAudioEvidence(wrongPixels), /does not belong to the original/);
    const traceBytes = Buffer.from(JSON.stringify({ traceEvents: f.capture.frames.map(frame => ({
      name: 'Screenshot', cat: 'disabled-by-default-devtools.screenshot', ts: frame.ms * 1000,
      args: { snapshot: png.toString('base64'), expected_display_time: frame.ms * 1000 + 5_000_000 },
    })) }));
    const traceFile = path.join(directory, 'original-trace.json'); await writeFile(traceFile, traceBytes);
    const traceReceipt = structuredClone(receipt);
    traceReceipt.evidence[0].resultAudioFrames.sampling = { compositor: {
      timestampSource: 'original Tracing Screenshot event microseconds', epochOffsetMs: 0,
      complete: true, dataLossOccurred: false, raw: { sha256: sha(traceBytes) },
    } };
    const traceReceiptBytes = Buffer.from(JSON.stringify(traceReceipt));
    const traceReceiptFile = path.join(directory, 'original-trace-failed.json'); await writeFile(traceReceiptFile, traceReceiptBytes);
    const traced = structuredClone(args);
    traced.evidence.binding.sourceReceiptSha256 = sha(traceReceiptBytes);
    traced.sources[0] = { file: traceReceiptFile, sha256: sha(traceReceiptBytes) };
    traced.sources.push({ file: traceFile, sha256: sha(traceBytes) });
    traced.approval.evidenceSha256 = resultAudioEvidenceSha256(traced.capture, traced.evidence);
    assert.equal((await replayResultAudioEvidence(traced)).passed, true, 'Expected display time is not used as a callback clock');
    traced.capture.frames[0].captureCompletedEpochMs = 990;
    traced.approval.evidenceSha256 = resultAudioEvidenceSha256(traced.capture, traced.evidence);
    await assert.rejects(replayResultAudioEvidence(traced), /callback timestamp changed/);
    const inferred = structuredClone(args), pins = [];
    for (const role of ['kit', 'native']) {
      const file = path.join(directory, role + '-contract.txt'), bytes = Buffer.from('exact ' + role + ' source fixture');
      await writeFile(file, bytes); pins.push({ role, sha256: sha(bytes) });
      inferred.sources.push({ file, sha256: sha(bytes) });
    }
    const inferredReceipt = structuredClone(receipt);
    delete inferredReceipt.evidence[0].resultAudioFrames.observedEvidence;
    const recorderBytes = Buffer.from('export ' + installTeachingCapture.toString()
      + '\nexport function summarizeTeachingPlayback(){}\nexport ' + summarizeDemoRecording.toString());
    const recorderFile = path.join(directory, 'original-recorder.mjs'); await writeFile(recorderFile, recorderBytes);
    inferredReceipt.toolPins = [{ path: 'courseware/tools/prepublish_gateway_preview.mjs', sha256: sha(recorderBytes) }];
    inferred.sources.push({ file: recorderFile, sha256: sha(recorderBytes) });
    inferred.evidence.audio.basis = 'pinned-original-recorder-inference';
    inferred.evidence.audio.recorderSha256 = sha(recorderBytes);
    inferred.evidence.audio.playbackRate = null;
    inferred.evidence.audio.rateObservation = 'not-recorded';
    inferredReceipt.held = { parentSceneId: f.capture.sceneId, epochMs: 950,
      game: { state: 'between', auto: true, level: 0, progress: 1 } };
    inferredReceipt.coverage = { epochMs: 1200, messages: [{ type: 'SET_WIDGET_STATE', trusted: true,
      fromParent: true, state: { demo: false, level: 1 }, epochMs: 1100 }] };
    const inferredBytes = Buffer.from(JSON.stringify(inferredReceipt));
    const inferredFile = path.join(directory, 'original-inferred.json'); await writeFile(inferredFile, inferredBytes);
    inferred.sources[0] = { file: inferredFile, sha256: sha(inferredBytes) };
    inferred.evidence.binding.sourceReceiptSha256 = sha(inferredBytes);
    inferred.evidence.frameIdentity = { basis: 'live-contract-inference', sceneId: f.capture.sceneId,
      actionId: f.capture.actionId, current: true, parentMatches: true, contractPins: pins };
    inferred.evidence.retention = { basis: 'live-contract-inference', sceneId: f.capture.sceneId,
      visible: true, resultHeld: true, observedFromEpochMs: 950, observedThroughEpochMs: 1200,
      invalidations: [{ kind: 'state-reset-or-pause', epochMs: 1100 }], contractPins: pins };
    inferred.retentionWitness = { statePointer: '/held', messagesPointer: '/coverage' };
    inferred.approval.evidenceSha256 = resultAudioEvidenceSha256(inferred.capture, inferred.evidence);
    const inferredResult = await replayResultAudioEvidence(inferred);
    assert.equal(inferredResult.passed, true);
    assert.equal(inferredResult.frameIdentity.basis, 'live-contract-inference');
    assert.equal(inferredResult.audioObservation, 'pinned-original-recorder-inference');
    assert.equal(inferredResult.playbackRateObservation, 'not-recorded');
    const inventedRate = structuredClone(inferred); inventedRate.evidence.audio.playbackRate = 1;
    await assert.rejects(replayResultAudioEvidence(inventedRate), /unrecorded legacy playback rate must not be filled in/);
    const labelOnly = structuredClone(inferred); delete labelOnly.evidence.audio.basis;
    await assert.rejects(replayResultAudioEvidence(labelOnly), /Missing original audio events require explicit recorder inference/);
    const omittedReset = structuredClone(inferred); omittedReset.evidence.retention.invalidations = [];
    omittedReset.approval.evidenceSha256 = resultAudioEvidenceSha256(omittedReset.capture, omittedReset.evidence);
    await assert.rejects(replayResultAudioEvidence(omittedReset), /reset\/navigation evidence changed/);
    const fakeObservedLease = structuredClone(inferred);
    fakeObservedLease.evidence.frameIdentity.basis = 'observed-current-iframe';
    fakeObservedLease.evidence.frameIdentity.documentKey = 'made-up-old-nonce';
    await assert.rejects(replayResultAudioEvidence(fakeObservedLease), /missing original lease cannot become observed/);
    const supported = structuredClone(args);
    supported.evidence.renderingBasis = contractFixture().evidence.renderingBasis;
    const protocols = {
      'widget-lease-render': "new MessageChannel(); currentEntry()?.lease === lease; options.isCurrent(); data.status === 'frame-rendered'; hostFrame=requestAnimationFrame; if(canContinue())finish();",
      'action-await': "if(action.waitForDemoResult === true){} this.widgetMessageCallback?.('SET_WIDGET_STATE',payload); await confirmation;",
      'playback-advance': "if(action.type === 'widget_setState' && action.waitForDemoResult === true){} await this.actionEngine.execute(action,{signal:pending.signal}); this.actionIndex++; this.processNext(generation);",
    };
    supported.evidence.renderingBasis.contracts = [];
    for (const [role, source] of Object.entries(protocols)) {
      const bytes = Buffer.from(source), file = path.join(directory, role + '.ts'); await writeFile(file, bytes);
      supported.sources.push({ file, sha256: sha(bytes) });
      supported.evidence.renderingBasis.contracts.push({ role, sha256: sha(bytes) });
    }
    const supportedReceipt = structuredClone(receipt);
    supportedReceipt.followingClip = { audioPath: f.capture.audioPath, trustedPlaying: true,
      muted: false, startedMs: 1000, endedMs: 1100 };
    const supportedBytes = Buffer.from(JSON.stringify(supportedReceipt));
    const supportedFile = path.join(directory, 'contract-original.json'); await writeFile(supportedFile, supportedBytes);
    supported.sources[0] = { file: supportedFile, sha256: sha(supportedBytes) };
    supported.evidence.binding.sourceReceiptSha256 = sha(supportedBytes);
    const wait = { id: f.capture.actionId, type: 'widget_setState', waitForDemoResult: true };
    supported.packageProjection.release.classroom = { scenes: [{ id: f.capture.sceneId,
      actions: [wait, { type: 'speech', audioUrl: f.capture.audioPath }], content: { html:
        "g.followers.forEach(function(f){}); if(demoReceipt?.succeeded&&!demoReceipt.scheduled){} W.requestAnimationFrame(function(){}); finishDemoReceipt(receipt,visible?'frame-rendered':'unavailable');" } }] };
    supported.approval.frames = supported.capture.frames.map(frame => ({ phase: frame.phase, sha256: frame.sha256,
      sceneRecognizable: true, classification: frame.phase === 'before' ? 'pre-result' : 'result',
      recognizableResult: frame.phase === 'after' }));
    supported.approval.evidenceSha256 = resultAudioEvidenceSha256(supported.capture, supported.evidence);
    assert.equal((await replayResultAudioEvidence(supported)).passed, true);
    const missingWait = structuredClone(supported);
    missingWait.packageProjection.release.classroom.scenes[0].actions[0].waitForDemoResult = false;
    await assert.rejects(replayResultAudioEvidence(missingWait), /does not declare this original demonstration wait/);
    const movedEnd = structuredClone(supported); movedEnd.evidence.renderingBasis.followingEndedEpochMs++;
    movedEnd.approval.evidenceSha256 = resultAudioEvidenceSha256(movedEnd.capture, movedEnd.evidence);
    await assert.rejects(replayResultAudioEvidence(movedEnd), /Original following end changed/);
    const missingProtocol = structuredClone(supported);
    missingProtocol.evidence.renderingBasis.contracts[0].sha256 = missingProtocol.evidence.renderingBasis.contracts[1].sha256;
    missingProtocol.approval.evidenceSha256 = resultAudioEvidenceSha256(missingProtocol.capture, missingProtocol.evidence);
    await assert.rejects(replayResultAudioEvidence(missingProtocol), /Pinned runtime wait\/render contract is unavailable/);
    assert.deepEqual(await readFile(receiptFile), receiptBytes, 'The original failed receipt remains byte-for-byte unchanged');
  } finally { await rm(directory, { recursive: true, force: true }); }
});
