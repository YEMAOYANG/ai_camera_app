import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, realpath, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import * as fileIO from 'node:fs/promises';
import { saveResultAudioFrames } from '../prepublish_gateway_preview.mjs';
import { traceScreenshotFrames } from '../trace_compositor.mjs';

const hash = value => createHash('sha256').update(value).digest('hex');
const digest = letter => letter.repeat(64);
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64');

function assertTraceImageBudget({ screenshotMaxSize, screenshotMaxCount }) {
  assert.ok(Number.isSafeInteger(screenshotMaxSize) && Number.isSafeInteger(screenshotMaxCount));
  assert.ok(screenshotMaxSize > 0 && screenshotMaxCount > 0);
  assert.ok(screenshotMaxSize ** 2 * 4 * screenshotMaxCount <= 450000000,
    'Screenshot RGBA reservation exceeds the observed Chrome session limit');
}

test('the observed screenshot reservation rejects 640/450 before capture and keeps 640/240', () => {
  assertTraceImageBudget({ screenshotMaxSize: 640, screenshotMaxCount: 240 });
  assertTraceImageBudget({ screenshotMaxSize: 640, screenshotMaxCount: 270 });
  assertTraceImageBudget({ screenshotMaxSize: 640, screenshotMaxCount: 274 });
  assert.throws(() => assertTraceImageBudget({ screenshotMaxSize: 640, screenshotMaxCount: 275 }), /reservation/);
  assert.throws(() => assertTraceImageBudget({ screenshotMaxSize: 640, screenshotMaxCount: 450 }), /reservation/);
});

function fixture({ contractSupported = true } = {}) {
  const scene = { id: 'scene-example' };
  const recording = { actionId: 'run-example',
    followingPath: '/api/classroom-media/tbpub_' + 'a'.repeat(24) + '/audio/' + digest('b') + '.wav',
    followingSha256: digest('b') };
  const following = { audioPath: recording.followingPath, startedMs: 500, endedMs: 700,
    trustedPlaying: true, muted: false, playbackRate: 1, durationMs: 200 };
  const capture = { sceneId: scene.id, clips: [following] };
  const sandbox = { window: { __previewTeaching: capture }, structuredClone,
    performance: { timeOrigin: 1000, now: () => 800 }, Date: { now: () => 1800 } };
  const calls = [];
  const evaluate = (fn, arg) => {
    calls.push({ kind: 'evaluate', source: String(fn) });
    sandbox.argument = arg;
    return vm.runInNewContext('(' + String(fn) + ')(argument)', sandbox);
  };
  const frame = { evaluate,
    async waitForFunction(fn, arg) {
      calls.push({ kind: 'waitForFunction', source: String(fn) });
      assert.equal(await evaluate(fn, arg), true);
    } };
  const evidence = {
    binding: { classroomId: 'tbpub_' + 'a'.repeat(24), releaseSha256: digest('c'),
      contentSha256: digest('d'), packageIdentitySha256: digest('e'),
      runtimeHtmlSha256: digest('f'), runtimeBuildId: 'fixture-native-build',
      sourceReceiptSha256: digest('1'), sceneId: scene.id, actionId: recording.actionId },
    audio: { path: recording.followingPath, sha256: recording.followingSha256,
      startedEpochMs: 1500, trustedPlaying: true, muted: false, playbackRate: 1 },
    order: { precedingEndedEpochMs: 1400, firstSuccessEpochMs: contractSupported ? 1495 : 1480,
      followingStartedEpochMs: 1500 },
    frameIdentity: { basis: 'observed-current-iframe', sceneId: scene.id,
      actionId: recording.actionId, documentKey: 'same-document', current: true, parentMatches: true },
    retention: { basis: 'observed', sceneId: scene.id, documentKey: 'same-document',
      observedFromEpochMs: contractSupported ? 1495 : 1480, observedThroughEpochMs: 1700,
      visible: true, resultHeld: true, invalidations: [] },
  };
  const contracts = [
    { role: 'widget-lease-render', sha256: digest('2') },
    { role: 'action-await', sha256: digest('3') },
    { role: 'playback-advance', sha256: digest('4') },
  ];
  const compositor = { frames: [1490, 1510].map(ms => ({ ms, receivedEpochMs: ms,
    data: png.toString('base64'), sha256: hash(png) })) };
  return { scene, recording, frame, calls, capture, following, evidence, contracts, compositor,
    contractSupported };
}

// A caller must retain this complete, same-attempt snapshot in its original
// receipt. The subsequent offline replay verifies the pointer, actual source
// bytes, package, clocks and manual frame classification. This callback does
// not approve pixels, turn inference into an ACK, or bypass offline replay.
function originalFollowingEvidence(fixture) {
  return async onset => {
    const observed = await fixture.frame.evaluate(() => ({
      sceneId: window.__previewTeaching?.sceneId ?? null,
      timeOriginMs: performance.timeOrigin,
      clips: structuredClone(window.__previewTeaching?.clips ?? []),
    }));
    assert.equal(observed.sceneId, fixture.scene.id, 'Following audio scene changed');
    assert.equal(fixture.evidence.binding.sceneId, fixture.scene.id, 'Evidence scene changed');
    assert.equal(fixture.evidence.binding.actionId, fixture.recording.actionId, 'Evidence action changed');
    assert.equal(fixture.evidence.audio.path, fixture.recording.followingPath, 'Following audio path changed');
    assert.equal(fixture.evidence.audio.sha256, fixture.recording.followingSha256, 'Following PCM changed');
    const candidates = observed.clips.map((clip, index) => ({ clip, index })).filter(({ clip }) =>
      clip.audioPath === fixture.recording.followingPath
      && observed.timeOriginMs + clip.startedMs === onset);
    assert.equal(candidates.length, 1, 'Following audio must be unique in this attempt');
    const { clip, index } = candidates[0];
    assert.ok(clip.trustedPlaying === true && clip.muted === false && !clip.error
      && Number.isFinite(clip.startedMs) && Number.isFinite(clip.endedMs)
      && clip.endedMs > clip.startedMs, 'Natural following ended observation missing');
    const evidence = structuredClone(fixture.evidence);
    if (fixture.contractSupported) evidence.renderingBasis = {
      mode: 'contract-supported', acknowledgement: 'not-directly-observed',
      runtimeBuildId: evidence.binding.runtimeBuildId,
      waitAction: { sceneId: fixture.scene.id, id: fixture.recording.actionId,
        type: 'widget_setState', waitForDemoResult: true },
      contracts: structuredClone(fixture.contracts),
      followingClipPointer: '/followingObservation/clips/' + index,
      followingEndedEpochMs: observed.timeOriginMs + clip.endedMs,
    };
    return evidence;
  };
}

async function inWorkspace(fn) {
  const root = process.env.MIRA_TASK_TMPDIR ?? os.tmpdir();
  const directory = await realpath(await mkdtemp(path.join(root, 'result-audio-caller-')));
  const previous = process.env.MIRA_TASK_TMPDIR;
  process.env.MIRA_TASK_TMPDIR = directory;
  try { return await fn(directory); }
  finally {
    if (previous === undefined) delete process.env.MIRA_TASK_TMPDIR;
    else process.env.MIRA_TASK_TMPDIR = previous;
    await rm(directory, { recursive: true, force: true });
  }
}

for (const contractSupported of [false, true]) {
  test('real save caller retains technical completion without semantic acceptance: '
    + (contractSupported ? 'explicit wait contract with a pre-result before frame' : 'observed result before audio'), async () => {
    const f = fixture({ contractSupported });
    await inWorkspace(async () => {
      const result = await saveResultAudioFrames(f.frame, f.scene, f.recording, f.compositor,
        { readEvidence: originalFollowingEvidence(f) });
      assert.equal(result.captureComplete, true);
      assert.equal(result.passed, false);
      assert.equal(result.status, 'semantic_review_required');
      assert.equal(result.physicalPresentation, 'not-measured');
      assert.equal(result.observedEvidence.audio.startedEpochMs, result.startedEpochMs);
      if (contractSupported) {
        assert.equal(result.observedEvidence.renderingBasis.followingClipPointer, '/followingObservation/clips/0');
        assert.equal(result.observedEvidence.renderingBasis.followingEndedEpochMs, 1700);
        assert.equal(result.evaluation.rendering.acknowledgement, 'not-directly-observed');
      }
      for (const frame of result.frames) assert.equal(hash(await readFile(frame.file)), hash(png));
      assert.ok(f.calls.every(call => ['evaluate', 'waitForFunction'].includes(call.kind)));
    });
  });
}

test('the not-yet-written original receipt hash remains pending while technical collection can continue', async () => {
  const f = fixture();
  delete f.evidence.binding.sourceReceiptSha256;
  await inWorkspace(async () => {
    const result = await saveResultAudioFrames(f.frame, f.scene, f.recording, f.compositor,
      { readEvidence: originalFollowingEvidence(f) });
    assert.equal(result.captureComplete, true);
    assert.equal(result.passed, false);
    assert.equal(result.status, 'semantic_review_required');
    assert.deepEqual(result.evaluation.errors, ['source_binding_missing']);
    assert.equal(result.observedEvidence.binding.sourceReceiptSha256, undefined);
  });
});

test('omitting the fifth argument remains an evidence failure, not a technical or semantic pass', async () => {
  const f = fixture();
  await inWorkspace(() => assert.rejects(
    saveResultAudioFrames(f.frame, f.scene, f.recording, f.compositor),
    error => error.resultAudioFrames?.captureComplete === false && error.resultAudioFrames?.passed === false
      && error.resultAudioFrames.evaluation.errors.includes('source_binding_missing')));
});

for (const [name, mutate, message] of [
  ['missing natural ended', f => { delete f.following.endedMs; }, /Natural following ended/],
  ['wrong current scene', f => { f.capture.sceneId = 'other-scene'; }, /Expected values|Following audio scene/],
  ['wrong evidence scene', f => { f.evidence.binding.sceneId = 'other-scene'; }, /Evidence scene/],
  ['wrong evidence action', f => { f.evidence.binding.actionId = 'other-action'; }, /Evidence action/],
  ['wrong PCM', f => { f.evidence.audio.sha256 = digest('9'); }, /Following PCM/],
  ['duplicate current clip', f => { f.capture.clips.push(structuredClone(f.following)); }, /must be unique/],
  ['untrusted playing', f => { f.following.trustedPlaying = false; }, /Natural following ended/],
  ['after frame outside the original utterance', f => { f.following.endedMs = 505; }, /rendering_contract_support_missing/],
  ['missing one live wait contract', f => { f.contracts.pop(); }, /rendering_contract_support_missing/],
]) {
  test('real save caller rejects ' + name, async () => {
    const f = fixture(); mutate(f);
    await inWorkspace(() => assert.rejects(saveResultAudioFrames(f.frame, f.scene, f.recording, f.compositor,
      { readEvidence: originalFollowingEvidence(f) }), message));
  });
}

// Optional operator integration uses an actual frozen, editable caller capsule
// and its original receipt. Only the final invocation is replaced to expose the
// compiled p331/config closure. Browser, input and quiz boundaries are fixtures;
// the caller's runPair/readEvidence/run/player branches themselves are original.
async function actualCaller(capsuleFile, workspace) {
  const capsule = JSON.parse(await readFile(capsuleFile, 'utf8'));
  assert.equal(hash(capsule.source), capsule.sourceSha256);
  const footer = 'const f={scratch:config.workspace,expectedBuildId:config.expectedBuildId,pairPlan:config.pairPlan,withQuiz:config.withQuiz===true,reuseTeaching:false};await p331.run(f);return f;';
  assert.equal(capsule.source.split(footer).length, 2, 'Unknown caller entry; do not execute a browser');
  const exposed = capsule.source.replace(footer, 'return {p331,config};');
  const module = await import('data:text/javascript;base64,' + Buffer.from(exposed).toString('base64'));
  return module.runNativeOriginalAudio({ ...structuredClone(capsule.config), workspace });
}

const actualCapsule = process.env.MIRA_RESULT_CALLER_CAPSULE;
const actualRaw = process.env.MIRA_RESULT_CALLER_RAW;
test('actual compiled caller reads the real package, executes player errors and retains all quiz rows',
  { skip: !actualCapsule || !actualRaw }, async () => inWorkspace(async workspace => {
    const { p331, config } = await actualCaller(actualCapsule, workspace);
    let actualTraceOptions;
    p331.trace = { ...p331.trace, beginNaturalTraceCapture: (_page, options) => {
      assertTraceImageBudget(options); actualTraceOptions = options;
      return Promise.resolve({ fixtureBoundary: true });
    } };
    const budgetPair = { sceneId: 'scene-example', traceDir: workspace, startupWitness: {} };
    p331.armNaturalBeforeRelease({ page: {}, report: { errors: [] } }, budgetPair,
      { audioPath: '/original.wav', startedMs: 0, durationMs: 2000, playbackRate: 1 }, 1000, 500);
    await budgetPair.promise;
    assert.equal(actualTraceOptions.screenshotMaxSize, 640, 'Do not lower image size to satisfy the budget');
    const raw = JSON.parse(await readFile(actualRaw, 'utf8'));
    const game = raw.evidence.find(row => row.kind === 'original-stock-native-game');
    const following = raw.evidence.find(row => row.kind === 'original-following-audio-observation');
    const natural = raw.evidence.find(row => row.kind === 'natural-pixel-failure')?.result;
    assert.ok(game && following && natural);
    const scene = p331.data.classroom.scenes.find(row => row.id === game.sceneId);
    const previous = p331.data.classroom.scenes.find(row => row.order === scene.order - 1);
    const trace = natural.sampling.compositor;
    const traceFile = path.join(path.dirname(actualRaw), 'trace-' + scene.id, path.basename(trace.raw.file));
    const traceBytes = await readFile(traceFile);
    assert.equal(hash(traceBytes), trace.raw.sha256);
    const naturalFrames = traceScreenshotFrames(JSON.parse(traceBytes).traceEvents, trace.epochOffsetMs);
    const evaluate = (fn, argument) => vm.runInNewContext('(' + String(fn) + ')(argument)', {
      argument, window: { __previewTeaching: structuredClone(following.observed) }, structuredClone,
      performance: { timeOrigin: following.observed.timeOriginMs, now: () => 200000 }, Date,
    });
    const native = { evaluate,
      waitForFunction: async (fn, argument) => assert.equal(await evaluate(fn, argument), true),
      locator: () => ({ isVisible: async () => true }) };
    const reads = [], fs = { ...fileIO, readFile: async (...args) => {
      reads.push(String(args[0])); return fileIO.readFile(...args);
    } };
    const f = { scratch: workspace, fs, native, data: p331.data, descriptors: new Map(), pairs: [],
      report: { errors: [], evidence: [], runtimeFingerprint: raw.runtimeFingerprint },
      api: { ...p331.api, observeGame: async () => structuredClone(game.result) } };
    assert.equal(f.packageDir, undefined, 'The real caller does not assign f.packageDir');
    p331.observeStartup = async () => {};
    p331.closeNatural = async (_f, pair) => {
      pair.natural = { frames: naturalFrames, diagnostics: structuredClone(trace) };
      pair.traceSummary = { fixtureBoundary: true };
    };
    const oldFrames = process.env.MIRA_DEMO_SAVE_FRAMES;
    process.env.MIRA_DEMO_SAVE_FRAMES = '1';
    try {
      const result = await p331.runPair(f, previous.id, scene.id);
      assert.equal(result.naturalResultAudioFrames.captureComplete, true);
      assert.equal(result.naturalResultAudioFrames.passed, false);
      assert.ok(reads.includes(config.packageDir + '/identity.json'));
      assert.equal(result.naturalResultAudioFrames.observedEvidence.binding.packageIdentitySha256,
        hash(await readFile(config.packageDir + '/identity.json')));
    } finally {
      if (oldFrames === undefined) delete process.env.MIRA_DEMO_SAVE_FRAMES;
      else process.env.MIRA_DEMO_SAVE_FRAMES = oldFrames;
    }

    // Execute the original orchestration and player methods. Only external UI
    // effects supply public fixture state; none of these rows is runtime QA.
    let currentFrame;
    const observedInputs = [], navigations = [];
    function playerFrame(spec) {
      const model = { progress: 0, score: 0, misses: 0, help: false, stage: 0, count: 0 };
      const sequences = [spec.labels, spec.wrong.first, spec.wrong.second];
      const g = { auto: false, paused: false, state: 'play', data: {
        get progress() { return model.progress; }, get total() { return model.score; },
        w: { get help() { return model.help; } },
      } };
      const sandbox = { window: { K: { game: { current: g, status: () => ({ misses: model.misses }) } } },
        document: { querySelectorAll: () => [{ offsetWidth: 48, disabled: false, getAttribute: () => 'false' }] },
        requestAnimationFrame: callback => callback(0) };
      const run = (fn, argument) => vm.runInNewContext('(' + String(fn) + ')(argument)', { ...sandbox, argument });
      return { model, sequences, evaluate: run,
        waitForFunction: async (fn, argument) => assert.equal(await run(fn, argument), true) };
    }
    const orchestrationNative = { locator: () => ({ elementHandle: async () => ({ contentFrame: async () => currentFrame }) }) };
    const page = { screenshot: async ({ path: target }) => { await fileIO.writeFile(target, png); return png; } };
    const expectedQuestions = p331.api.quizPlan(p331.data.release.classroom, p331.data.classroom)
      .flatMap(row => row.questions.map(question => question.id));
    assert.equal(expectedQuestions.length, 6);
    const api = { ...p331.api, ensureNativeChatOpen: async () => {},
      observeGame: async (_native, target) => {
        const spec = config.playerOnly.find(row => row.scene === target.id);
        currentFrame = playerFrame(spec.player);
        return { handoff: true, automaticChecksPassed: true, scriptErrors: [], visualOverlaps: [], rails: 1,
          controls: [{ width: 48, height: 48, centerHits: true, profileTouch: { samplePointsHit: true } }],
          layoutProfile: { passed: true } };
      },
      openScene: async (frame, target) => { assert.equal(frame, orchestrationNative); navigations.push(target.id); } };
    p331.readGame = async frame => ({ progress: frame.model.progress, score: frame.model.score,
      status: { misses: frame.model.misses }, world: { help: frame.model.help } });
    p331.press = async (_f, frame, label) => {
      const m = frame.model, wanted = frame.sequences[m.stage][m.count];
      assert.deepEqual(label, wanted); observedInputs.push(label); m.count++;
      if (m.count === frame.sequences[m.stage].length) {
        if (m.stage === 0) { m.progress = 1; m.score = 100; }
        else { m.misses++; m.help = m.misses >= 2; }
        m.stage++; m.count = 0;
      }
      return { fixtureBoundary: true };
    };
    p331.meter = { measureStudentMinimum: async () => ({ passed: true, fixtureBoundary: true }) };
    p331.nativeTools = { nativeFingerprint: async () => ({ buildId: config.expectedBuildId }) };
    p331.failureState = async () => [];
    p331.quiz = { bindPrivateQuizFixture: async () => ({ fixtureBoundary: true }),
      observePrivatePictureQuiz: async ({ scene: target, questions, navigate }) => {
        await navigate(orchestrationNative, target);
        return { passed: true, sceneId: target.id, fixtureBoundary: true,
          questionIds: questions.map(question => question.id) };
      } };
    p331.createFixture = async target => Object.assign(target, { fs: fileIO, page, native: orchestrationNative,
      api, data: p331.data, descriptors: new Map(), report: { errors: [], evidence: [] }, close: async () => {} });
    const complete = { scratch: workspace, expectedBuildId: config.expectedBuildId,
      pairPlan: config.pairPlan, withQuiz: config.withQuiz };
    assert.equal(complete.pairPlan.length, 0);
    await p331.run(complete);
    assert.equal(complete.report.ok, true, complete.failure?.message);
    assert.equal(complete.report.evidence.filter(row => row.kind === 'real-player-first-error').length, 2);
    assert.equal(complete.report.evidence.filter(row => row.kind === 'real-player-second-error-help').length, 2);
    const target = path.join(workspace, 'caller-fixture-roundtrip.json');
    await fileIO.writeFile(target, JSON.stringify(complete.report));
    const reloaded = JSON.parse(await readFile(target, 'utf8'));
    const quiz = reloaded.evidence.filter(row => row.kind === 'stock-private-picture-quiz');
    assert.deepEqual(quiz.flatMap(row => row.questionIds), expectedQuestions);
    assert.equal(navigations.length, quiz.length);
    assert.ok(observedInputs.length > 0);
  }));

const raceCapsule = process.env.MIRA_RESULT_CALLER_RACE_CAPSULE;
test('actual bounded tail prearm is ready before child lookup and rejects the recorded release race',
  { skip: !raceCapsule }, async () => inWorkspace(async workspace => {
    const capsule = JSON.parse(await readFile(raceCapsule, 'utf8'));
    const lines = capsule.source.split('\n');
    const functions = ['traceCaptureOptions', 'prearmCue', 'armNaturalBeforeRelease',
      'startupDecision', 'observeStartup', 'installNatural'].map(name => {
      const line = lines.find(row => row.startsWith('p331.' + name + '='));
      assert.ok(line, 'Missing actual caller function: ' + name); return line;
    });
    let resolveTrace, childReads = 0, binding, requested;
    const trace = new Promise(resolve => { resolveTrace = resolve; });
    const p331 = { assert, trace: { beginNaturalTraceCapture: (_page, options) => {
      assertTraceImageBudget(options); requested = options; return trace;
    } } };
    vm.runInNewContext(functions.join('\n'), { p331, Date, Number, setTimeout });
    const pair = { sceneId: 'scene-example', traceDir: workspace };
    const parent = { sceneId: pair.sceneId, timeOrigin: 1000, nowMs: 1078,
      clips: [{ audioPath: '/original.wav', startedMs: 0, durationMs: 3440, playbackRate: 1, muted: false }] };
    const f = { page: {}, currentPair: pair, report: { errors: [] }, context: {
        exposeBinding: async (_name, callback) => { binding = callback; }, addInitScript: async () => {} } };
    const frame = { parentFrame: () => f.native, frameElement: async () => ({
      getAttribute: async () => 'Interactive Scene ' + pair.sceneId, dispose: async () => {} }),
      evaluate: async () => {
        const release = { type: 'SET_WIDGET_STATE', trusted: true, fromParent: true,
          waitForDemoResult: true, pause: false, portCount: 1,
          state: { pause: false }, epochMs: pair.preArm.captureReadyEpochMs + 1 };
        await binding({ frame }, release);
        return { game: { auto: true, paused: false }, log: ['demo:action:1'], messages: [release] };
      } };
    f.native = { evaluate: async () => structuredClone(parent), locator: () => ({
      elementHandle: async () => { childReads++; return { contentFrame: async () => frame, dispose: async () => {} }; } }) };
    await p331.installNatural(f);
    const scene = { id: pair.sceneId, actions: [{ type: 'speech', audioUrl: '/original.wav' },
      { type: 'widget_setState', waitForDemoResult: true }] };
    const gate = p331.observeStartup(f, scene, pair);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(pair.preArm.remainingRealTimeMs, 2362,
      '2362 ms is a conservative fixture lower bound, not a missing historical performance field');
    assert.equal(childReads, 0, 'The original delayed child lookup must not precede arming/readiness');
    assert.equal(requested.screenshotMaxSize, 640);
    assert.equal(requested.screenshotMaxCount, 270);
    resolveTrace({ fixtureBoundary: true }); await gate;
    assert.equal(childReads, 1);
    assert.equal(pair.trigger.traceWasReadyBeforeRelease, true);
    assert.equal(f.report.errors.length, 0);
    // Actual serialized callback epochs from the delayed child-lookup attempt:
    // parent sample preceded release, but trace ready followed it by 409 ms.
    pair.trigger = null;
    pair.preArm.captureReadyEpochMs = 1796010293380;
    await binding({ frame }, { trusted: true, fromParent: true, type: 'SET_WIDGET_STATE',
      waitForDemoResult: true, pause: false, portCount: 1, epochMs: 1796010292971 });
    assert.equal(pair.trigger.traceWasReadyBeforeRelease, false);
    assert.equal(f.report.errors.length, 1);
    pair.trigger = null; f.report.errors = [];
    await binding({ frame }, { trusted: true, fromParent: true, type: 'SET_WIDGET_STATE',
      waitForDemoResult: true, pause: false, portCount: 1, epochMs: 1796010293380 });
    assert.equal(pair.trigger.traceWasReadyBeforeRelease, false, 'Equality is not ready before release');
  }));
