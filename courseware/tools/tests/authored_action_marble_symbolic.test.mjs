import assert from 'node:assert/strict';
import test from 'node:test';
import { marbleRay } from '../authored_action_excerpt.mjs';

test('trusted aim resolves each spoken symbol to its live original number card', () => {
  const config = { queue: ['first', 'next'], symbolicPairs: [['first', 5], ['next', 6]],
    speed: 360, drift: 0, width: 104, height: 120, targets: [{ x: 640, value: 5 }, { x: 850, value: 6 }] };
  const state = { state: 'play', level: 0, auto: false, autoLoop: false, paused: false,
    controlsDisabled: false, documentVisible: true, progress: 0, roundIndex: 0,
    marble: { ...config, listenOnly: true, stockPairRule: true, air: false, delay: 0,
      x: 640, y: 534, angle: 0, help: false, time: 2, i: 0,
      targets: config.targets.map(target => ({ ...target, used: false })),
      canvas: { left: 0, top: 0, width: 640, height: 360, viewportWidth: 640, viewportHeight: 360, visible: true } } };
  assert.equal(marbleRay(state, config, 0).index, 0);
  state.progress = state.roundIndex = state.marble.i = 1;
  state.marble.targets[0].used = true;
  assert.equal(marbleRay(state, config, 0).index, 1);
  state.marble.symbolicPairs = [['first', 5], ['next', 5]];
  assert.throws(() => marbleRay(state, config, 0), /symbolic pairs changed/);
  state.marble.symbolicPairs = config.symbolicPairs;
  state.marble.stockPairRule = false;
  assert.throws(() => marbleRay(state, config, 0), /symbolic pairs changed/);
});
