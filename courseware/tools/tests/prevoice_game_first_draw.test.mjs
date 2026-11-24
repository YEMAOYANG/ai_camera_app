import assert from 'node:assert/strict';
import test from 'node:test';
import { waitForVisibleGameImages, measureSnapshotControls } from '../prevoice_native_preview.mjs';

const turn = () => new Promise(resolve => setImmediate(resolve));
function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function picture(src, decode = async () => {}) {
  return { id: src, isConnected: true, parentElement: null, src,
    complete: true, naturalWidth: 40, naturalHeight: 40,
    getAttribute(key) { return key === 'src' ? this.src : null; },
    checkVisibility: () => true,
    getBoundingClientRect: () => ({ left: 4, top: 4, right: 44, bottom: 44 }),
    decode };
}
function fixture() {
  let nodes = [];
  const frames = [], calls = [], canvas = { isConnected: true };
  const original = function (...args) {
    calls.push({ receiver: this, args });
    if (this.throwClear) throw new Error('original draw failure');
    return 'original-return';
  };
  const originalSave = function () { calls.push({ method: 'save', receiver: this }); return 'save-return'; };
  const originalRestore = function () { calls.push({ method: 'restore', receiver: this }); return 'restore-return'; };
  const context = Object.create({ clearRect: original, save: originalSave, restore: originalRestore });
  context.canvas = canvas;
  const status = { state: 'play', level: 1, auto: true, misses: 0 };
  const game = { W: 1280, H: 720, ctx: context, canvas, paused: true,
    data: { progress: 0, total: 0 } };
  const view = { innerWidth: 320, innerHeight: 180, setTimeout, clearTimeout,
    queueMicrotask, requestAnimationFrame: callback => frames.push(callback),
    getComputedStyle: () => ({ overflowX: 'visible', overflowY: 'visible' }),
    K: { errs: [], game: { current: game, status: () => status } } };
  const root = { querySelectorAll: () => nodes };
  return { view, game, context, original, calls, frames,
    nodes(value) { nodes = value; },
    wait(options = {}) { return waitForVisibleGameImages({ root, view,
      waitForDraw: true, timeoutMs: 1000, ...options }); },
    draw(render = () => {}) {
      const returned = context.clearRect(0, 0, 1280, 720);
      assert.equal(context.save(), 'save-return');
      render();
      assert.equal(context.restore(), 'restore-return');
      return returned;
    },
    async twoFrames() {
      for (let n = 0; n < 2; n++) {
        await turn(); assert.ok(frames.length); frames.shift()();
      }
    },
    restored() {
      assert.equal(context.clearRect, original);
      assert.equal(context.save, originalSave); assert.equal(context.restore, originalRestore);
      for (const name of ['clearRect', 'save', 'restore']) assert.equal(Object.hasOwn(context, name), false);
    } };
}

// These are the two real renderer patterns: a first draw creates a panel from
// the current map, or creates it from the current round. Neither is an image
// replacement during decode, and neither needs a lesson identifier here.
for (const kind of ['current-map', 'current-round']) {
  test(`${kind} first draw creates its complete image inventory before decode`, async () => {
    const f = fixture(), pending = deferred();
    const state = kind === 'current-map' ? new Map([['a', 1], ['b', 2]]) : ['a', 'b'];
    let decoded = 0, settled = false;
    const waiting = f.wait().then(value => { settled = true; return value; });
    await turn(); assert.equal(settled, false); assert.equal(f.frames.length, 0);
    assert.equal(f.draw(() => f.nodes([...state.keys()].map(key => picture('/' + key + '.png', () => {
      decoded++; return pending.promise;
    })))), 'original-return');
    await turn(); assert.equal(decoded, 2); assert.equal(settled, false);
    pending.resolve(); await f.twoFrames();
    const ready = await waiting; assert.equal(ready.verify().images.length, 2);
    assert.deepEqual(f.calls[0].args, [0, 0, 1280, 720]);
    assert.equal(f.calls[0].receiver, f.context); f.restored();
  });
}

test('a source swap or unknown insertion after the first draw still fails', async () => {
  for (const failure of ['source-swap', 'late-insertion']) {
    const f = fixture(), pending = deferred(), node = picture('/a.png', () => pending.promise);
    const waiting = f.wait(); await turn(); f.draw(() => f.nodes([node])); await turn();
    if (failure === 'source-swap') node.src = '/b.png';
    else f.nodes([node, picture('/b.png')]);
    pending.resolve(); await assert.rejects(waiting, /images changed/); f.restored();
  }
});

test('a genuinely broken first-draw image is rejected and the observer is restored', async () => {
  const f = fixture(), waiting = f.wait(); await turn();
  f.draw(() => f.nodes([picture('/bad.png', () => Promise.reject(new Error('bad PNG')))]));
  await assert.rejects(waiting, /image decode failed/); f.restored();
});

test('no real canvas draw is bounded instead of accepting empty ready-state pictures', async () => {
  const f = fixture();
  await assert.rejects(f.wait({ timeoutMs: 20 }), /draw.*timed out/);
  assert.equal(f.frames.length, 0); f.restored();
});

test('a partial or full clear alone does not stand in for the completed engine draw', async () => {
  for (const size of [40, 1280]) {
    const f = fixture(), waiting = f.wait({ timeoutMs: 20 }); await turn();
    f.context.clearRect(0, 0, size, size === 1280 ? 720 : 40);
    await assert.rejects(waiting, /draw.*timed out/); f.restored();
  }
});

test('an opened but unfinished outer draw is not a checkpoint', async () => {
  const f = fixture(), waiting = f.wait({ timeoutMs: 20 }); await turn();
  f.context.clearRect(0, 0, 1280, 720); f.context.save();
  await assert.rejects(waiting, /draw.*timed out/); f.restored();
});

test('a later error in the same synchronous draw callback is rejected', async () => {
  const f = fixture(), waiting = f.wait(); await turn(); f.draw();
  f.view.K.errs.push('game: drawTop failed after the outer restore');
  await assert.rejects(waiting, /draw failed/); f.restored();
});

test('wrong game, phase, detached canvas and recorded draw errors cannot supply the checkpoint', async () => {
  for (const failure of ['game', 'phase', 'detached', 'context', 'draw-error']) {
    const f = fixture(), waiting = f.wait(); await turn();
    f.draw(() => {
      if (failure === 'game') f.view.K.game.current = { ...f.game };
      if (failure === 'phase') f.game.data.progress = 1;
      if (failure === 'detached') f.game.canvas.isConnected = false;
      if (failure === 'context') f.game.ctx = { ...f.context };
      if (failure === 'draw-error') f.view.K.errs.push('game: actual draw error');
    });
    await assert.rejects(waiting, /Game|draw/); f.restored();
  }
});

test('the observer preserves an own context descriptor and never swallows an original error', async () => {
  const f = fixture();
  Object.defineProperty(f.context, 'clearRect', { value: f.original, writable: true,
    configurable: true, enumerable: false });
  const descriptor = Object.getOwnPropertyDescriptor(f.context, 'clearRect');
  const waiting = f.wait({ timeoutMs: 20 }); await turn(); f.context.throwClear = true;
  assert.throws(() => f.draw(), /original draw failure/);
  await assert.rejects(waiting, /original draw failure/);
  assert.deepEqual(Object.getOwnPropertyDescriptor(f.context, 'clearRect'), descriptor);
});

function controlFixture(phase = 'play') {
  const handles = [], state = { phase, selected: null };
  const add = label => {
    const node = { connected: true, visible: true, label, disposed: false,
      async evaluate(fn, argument) {
        if (fn.name === 'readSnapshotControl') return { connected: this.connected,
          visible: this.connected && this.visible, label, enabled: true,
          phase: { state: state.phase, level: 1, auto: false, progress: 1, score: 100 } };
        return fn({ isConnected: this.connected }, argument);
      },
      async dispose() { this.disposed = true; } };
    handles.push(node); return node;
  };
  const game = { locator(selector) {
    assert.ok(!selector.includes(':visible'), 'the collection cannot be a live visible-index locator');
    state.selected = selector; return { elementHandles: async () => [...handles] };
  } };
  return { handles, state, add, game };
}

test('between-phase hidden controls have no fabricated geometry and no live nth lookup', async () => {
  const f = controlFixture('between'); f.add('left').visible = false; f.add('action').visible = false;
  const measured = await measureSnapshotControls(null, f.game, [], '.arc-controls button',
    () => assert.fail('hidden controls cannot be measured as 44px'));
  assert.deepEqual(measured, []); assert.ok(f.handles.every(node => node.disposed));
});

test('a play-to-between hide during control measurement fails promptly and keeps the actual phase', async () => {
  const f = controlFixture(); const node = f.add('action');
  await assert.rejects(measureSnapshotControls(null, f.game, [], '.arc-controls button', async () => {
    f.state.phase = 'between'; node.visible = false;
    return { visible: { width: 48, height: 48 } };
  }), /Snapshot control changed: action;.*between.*visible.*false/);
  assert.equal(node.disposed, true);
});

test('a detached required control in play cannot relocate to the next visible button', async () => {
  const f = controlFixture(), original = f.add('action'); f.add('right'); let measurements = 0;
  await assert.rejects(measureSnapshotControls(null, f.game, [], '.arc-controls button', async (_page, _game, stable) => {
    measurements++; original.connected = false;
    assert.equal(await stable.count(), 0);
    throw new Error('visual_target_not_unique');
  }), /Snapshot control changed: action;.*play.*visual_target_not_unique/);
  assert.equal(measurements, 1); assert.ok(f.handles.every(node => node.disposed));
});

test('stable control measurement retains the original label, phase, size and disabled fact', async () => {
  const f = controlFixture(); f.add('right');
  const geometry = { visible: { width: 48, height: 48 }, samplePointsHit: true };
  const rows = await measureSnapshotControls(null, f.game, [], '.arc-controls button', async (_page, _game, stable) => {
    assert.equal(await stable.count(), 1); return geometry;
  });
  assert.equal(rows[0].label, 'right'); assert.equal(rows[0].phaseAtMeasurement.state, 'play');
  assert.equal(rows[0].enabled, true); assert.equal(rows[0].geometry, geometry);
});
