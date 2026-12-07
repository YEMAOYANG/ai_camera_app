import assert from 'node:assert/strict';
import test from 'node:test';
import { marbleRay } from '../authored_action_excerpt.mjs';

test('credible aiming binds the current target and observed total on each round', () => {
  const config = { queue: [3, 2], total: 8, speed: 360, drift: 0, width: 104, height: 120,
    targets: [{ x: 640, value: 5 }, { x: 850, value: 6 }] };
  const state = { state: 'play', level: 0, auto: false, autoLoop: false, paused: false,
    controlsDisabled: false, documentVisible: true, progress: 0, roundIndex: 0,
    marble: { ...config, air: false, delay: 0, x: 640, y: 534, angle: 0, help: false, time: 2, i: 0,
      targets: config.targets.map(target => ({ ...target, used: false })),
      canvas: { left: 0, top: 0, width: 640, height: 360, viewportWidth: 640, viewportHeight: 360, visible: true } } };
  assert.equal(marbleRay(state, config, 0).index, 0);
  state.progress = state.roundIndex = state.marble.i = 1;
  state.marble.targets[0].used = true;
  state.marble.angle = .60;
  assert.equal(marbleRay(state, config, 0).index, 1);
  assert.equal(marbleRay(state, config, 0).safe, true);
  delete state.marble.total;
  assert.throws(() => marbleRay(state, config, 0), /total changed/);
  state.marble.total = 7;
  assert.throws(() => marbleRay(state, config, 0), /total changed/);
  state.marble.total = 8;
  state.marble.targets[1].value = 2;
  assert.throws(() => marbleRay(state, config, 0), /aim state/);
});
