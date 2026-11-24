import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

function page(name) {
  const opening = { style: {}, addEventListener() {} };
  const context = vm.createContext({
    Image: class { complete = true; naturalWidth = 206; naturalHeight = 190; },
    Map,
    K: { ready() {}, $: () => opening, $$: () => [], onState() {}, game() {},
      gameTemplates: { fallingTiles: () => ({}), listenDelivery: () => ({}) } },
  });
  vm.runInContext(readFileSync(new URL(`../pages/${name}.js`, import.meta.url), 'utf8'), context);
  return context;
}

const falling = page('match-the-remainder');
const delivery = page('return-the-quantity');

function fallingGame() {
  const level = { pieces: ['n-11', 'n-13'] };
  const board = Array.from({ length: 7 }, () => Array(6).fill(null));
  board[6][0] = 'r-2'; board[6][3] = 'r-4';
  return { auto: false, state: 'play', data: { level, progress: 0,
    w: { board, x: 2, i: 0, delay: 0 } } };
}

function deliveryGame() {
  return { auto: false, state: 'play', data: {
    level: { orders: [['r-2', 't-11']] },
    w: { goods: new Map([['r-2', 5], ['r-3', 4], ['r-4', 2]]), col: 4, row: 4,
      carried: null, delivered: new Map(), order: 0, heading: 'up' },
  } };
}

test('falling foreground follows the spatially selected public base, including a wrong one', () => {
  const game = fallingGame();
  const first = falling.fallingLampView(game, null);
  assert.equal(first.neighbor, 'r-4');
  assert.equal(first.result, null);
  game.data.w.x = 1;
  assert.equal(falling.fallingLampView(game, first.history).neighbor, 'r-2');
});

test('teacher selection cannot turn into a child answer selector', () => {
  const game = fallingGame();
  assert.equal(falling.fallingLampView(game, null, 0).neighbor, 'r-4');
  game.auto = true;
  assert.equal(falling.fallingLampView(game, null, 0).neighbor, 'r-2');
});

test('a wrong falling placement cannot manufacture a paired result', () => {
  const game = fallingGame();
  const before = falling.fallingLampView(game, null);
  game.data.w.board[6][2] = 'n-11'; game.data.w.delay = .4;
  assert.equal(falling.fallingLampView(game, before.history).result, null);
});

test('a paired picture needs both actual progress and an observed base removal', () => {
  const game = fallingGame();
  const before = falling.fallingLampView(game, null);
  game.data.w.i = 1; game.data.progress = 1; game.data.w.delay = .18;
  assert.equal(falling.fallingLampView(game, before.history).result, null);
  game.data.w.board[6][0] = null; game.auto = true; game.state = 'between';
  const after = falling.fallingLampView(game, before.history);
  assert.equal(after.result, 'r-2');
  assert.equal(after.active, 'n-11');
  assert.equal(after.neighbor, null);
});

test('handoff and a fresh level clear the old paired result', () => {
  const game = fallingGame();
  const before = falling.fallingLampView(game, null);
  game.data.w.board[6][0] = null; game.data.w.i = 1; game.data.progress = 1;
  const after = falling.fallingLampView(game, before.history);
  assert.equal(after.result, 'r-2');
  assert.equal(falling.fallingLampView(fallingGame(), after.history).result, null);
});

test('delivery foreground shows the car-side public package instead of the required answer', () => {
  const game = deliveryGame();
  const view = delivery.deliveryLampView(game);
  assert.equal(view.station.key, 'r-3');
  assert.equal(view.carried, null);
  assert.equal(view.delivered, null);
  game.data.w.col = 5;
  assert.equal(delivery.deliveryLampView(game).station.key, 'r-2');
});

test('only the teacher demonstration may use its explicit highlighted target', () => {
  const game = deliveryGame();
  assert.equal(delivery.deliveryLampView(game, true).station.key, 'r-3');
  game.auto = true;
  assert.equal(delivery.deliveryLampView(game, true).station.key, 'r-2');
});

test('a car on the road cannot claim a pickup-row package is beside it', () => {
  const game = deliveryGame(); game.data.w.row = 2;
  assert.equal(delivery.deliveryLampView(game).station, null);
});

test('the enlarged car uses actual carried state, never an inferred expected package', () => {
  const game = deliveryGame();
  game.data.w.carried = 'r-3';
  const view = delivery.deliveryLampView(game);
  assert.equal(view.carried, 'r-3');
  assert.equal(view.station, null);
  assert.equal(view.delivered, null);
  assert.equal(delivery.deliveryLampView(deliveryGame()).carried, null);
});

test('a delivered proof needs the real matching delivery record', () => {
  const game = deliveryGame(); game.data.w.order = 1;
  assert.equal(delivery.deliveryLampView(game).delivered, null);
  game.data.w.delivered.set('t-11', 'r-3');
  assert.equal(delivery.deliveryLampView(game).delivered, null);
  game.data.w.delivered.set('t-11', 'r-2');
  assert.equal(delivery.deliveryLampView(game).delivered, 't-11');
  assert.equal(delivery.deliveryLampView(deliveryGame()).delivered, null);
});
