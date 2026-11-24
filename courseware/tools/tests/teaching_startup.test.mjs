import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { errors } from '../../../student-web/node_modules/playwright/index.mjs';
import { observeTeaching } from '../prepublish_gateway_preview.mjs';

const plan = {
  scene: { id: 'scene-target', order: 2, title: 'Fixture', type: 'slide' },
  clips: [{ actionId: 'speech-first', audioPath: '/audio/original.wav', sha256: 'a'.repeat(64) }],
  pictureIds: [],
};

// Run the actual browser callbacks against a controlled DOM/media-event clock.
// These are startup/operator regressions, not evidence of browser audio playback.
function fixture(options = {}) {
  const state = { tick: 0, playVisible: false, currentId: plan.scene.id, clickAttempts: 0,
    successfulClicks: 0, waits: [], disposed: 0 };
  const window = { __previewTeaching: { sceneId: plan.scene.id, pictureIds: [], clips: [] } };
  const rendered = { getBoundingClientRect: () => ({ width: 100, height: 60 }),
    checkVisibility: () => true };
  const playButton = { disabled: false, getAttribute: () => null,
    getBoundingClientRect: () => ({ width: state.playVisible ? 48 : 0, height: 48 }),
    checkVisibility: () => state.playVisible };
  const context = vm.createContext({ window, CSS: { escape: value => value }, document: {
    querySelector: selector => selector.includes(`data-mira-rendered-scene="${state.currentId}"`) ? rendered : null,
    querySelectorAll: selector => selector === 'button[aria-label="Play"]' ? [playButton] : [],
  } });
  const run = (fn, arg) => {
    context.__arg = arg;
    return structuredClone(vm.runInContext(`(${fn.toString()})(__arg)`, context));
  };
  const start = (changes = {}) => {
    const capture = window.__previewTeaching;
    if (!capture.clips.length) capture.clips.push({ audioPath: plan.clips[0].audioPath,
      startedMs: 10, endedMs: 110, durationMs: 100, playbackRate: 1,
      interrupted: false, muted: false, screen: {}, ...changes });
    state.playVisible = false;
  };
  const api = { state, window, start };
  const page = {
    evaluate: async (fn, arg) => run(fn, arg),
    locator: () => ({ waitFor: async () => assert.equal(state.currentId, plan.scene.id) }),
    getByTestId: () => ({ evaluateAll: async () => 0 }),
    getByRole: (_role, { name }) => name === 'Next scene' ? {
      tap: async () => { state.currentId = plan.scene.id; },
    } : {
      click: async ({ timeout }) => {
        assert.equal(name, 'Play'); assert.equal(timeout, 5000);
        state.clickAttempts++;
        if (options.click) return options.click(api);
        state.successfulClicks++; start();
      },
    },
    waitForFunction: async (fn, arg, settings) => {
      state.waits.push(settings.timeout);
      options.beforeWait?.(api, settings, state.waits.length);
      for (let attempt = 0; attempt < 8; attempt++) {
        state.tick++; options.tick?.(api);
        const result = run(fn, arg);
        if (result) return { jsonValue: async () => result, dispose: async () => { state.disposed++; } };
      }
      throw new errors.TimeoutError('controlled startup timeout');
    },
  };
  return { ...api, page };
}

test('delayed real Play is awaited before one click, including normal scene navigation', async () => {
  const h = fixture({ tick: ({ state }) => { if (state.tick >= 3) state.playVisible = true; } });
  h.state.currentId = 'scene-before';
  const result = await observeTeaching(h.page, plan, false);
  assert.equal(result.passed, true);
  assert.equal(result.navigation, 'next-scene');
  assert.equal(result.startup.action, 'clicked-play');
  assert.equal(h.state.successfulClicks, 1);
  assert.equal(h.window.__previewTeaching, null);
});

test('natural first audio before Play is never clicked or restarted', async () => {
  const h = fixture({ tick: ({ state, start }) => { if (state.tick >= 2) start(); } });
  const result = await observeTeaching(h.page, plan, true);
  assert.equal(result.passed, true);
  assert.equal(result.startup.ready.state, 'started');
  assert.equal(h.state.clickAttempts, 0);
});

test('scene change during startup fails without a click or a full-playback wait', async () => {
  const h = fixture({ tick: ({ state }) => { state.currentId = 'scene-other'; } });
  const result = await observeTeaching(h.page, plan, true);
  assert.equal(result.passed, false);
  assert.equal(result.startup.started.state, 'scene-changed');
  assert.equal(h.state.clickAttempts, 0);
  assert.ok(!h.state.waits.includes(180000));
});

test('autoplay between readiness and the final pre-click check skips Play', async () => {
  const h = fixture({ beforeWait: ({ state, start }, _settings, count) => {
    if (count === 1) state.playVisible = true;
    if (count === 2) start();
  } });
  const result = await observeTeaching(h.page, plan, true);
  assert.equal(result.passed, true);
  assert.equal(result.startup.beforeClick.state, 'started');
  assert.equal(h.state.clickAttempts, 0);
});

test('existing click/autoplay race accepts only the exact live scene and original first audio', async () => {
  const h = fixture({ tick: ({ state }) => { state.playVisible = true; }, click: ({ start }) => {
    start(); throw new errors.TimeoutError('Play became Pause');
  } });
  const result = await observeTeaching(h.page, plan, true);
  assert.equal(result.passed, true);
  assert.equal(result.startup.action, 'autoplay-during-click');
  assert.equal(h.state.clickAttempts, 1);
  assert.equal(h.state.successfulClicks, 0);
});

test('the same click race cannot accept audio from another scene', async () => {
  const h = fixture({ tick: ({ state }) => { state.playVisible = true; }, click: ({ state, start }) => {
    start(); state.currentId = 'scene-other'; throw new errors.TimeoutError('Play disappeared');
  } });
  await assert.rejects(observeTeaching(h.page, plan, true), /Play disappeared/);
  assert.equal(h.window.__previewTeaching, null);
});

test('no Play and no natural start returns a bounded diagnostic, never the 180-second wait', async () => {
  const h = fixture();
  const result = await observeTeaching(h.page, plan, true);
  assert.equal(result.passed, false);
  assert.match(result.error, /did not start: timeout/);
  assert.equal(result.startup.started.timeoutMs, 20000);
  assert.equal(result.startup.started.observed.clipCount, 0);
  assert.deepEqual(h.state.waits, [20000]);
  assert.equal(h.state.clickAttempts, 0);
});

test('a visible Play click without audio also fails at the first-start deadline', async () => {
  const h = fixture({ tick: ({ state }) => { state.playVisible = true; }, click: () => {} });
  const result = await observeTeaching(h.page, plan, true);
  assert.equal(result.passed, false);
  assert.match(result.error, /did not start: timeout/);
  assert.equal(h.state.clickAttempts, 1);
  assert.ok(!h.state.waits.includes(180000));
});

test('wrong or interrupted first audio is not used as permission to click or pass', async () => {
  for (const change of [{ audioPath: '/audio/other.wav' }, { interrupted: true }]) {
    const h = fixture({ tick: ({ start }) => start(change) });
    const result = await observeTeaching(h.page, plan, true);
    assert.equal(result.passed, false);
    assert.equal(result.startup.started.state, 'invalid-first-audio');
    assert.equal(h.state.clickAttempts, 0);
    assert.ok(!h.state.waits.includes(180000));
  }
});

test('a first start still requires its complete original playback', async () => {
  const h = fixture({ tick: ({ start }) => start({ endedMs: undefined }) });
  const result = await observeTeaching(h.page, plan, true);
  assert.equal(result.passed, false);
  assert.equal(result.error, 'Recorded narration did not finish');
  assert.ok(h.state.waits.includes(180000));
});
