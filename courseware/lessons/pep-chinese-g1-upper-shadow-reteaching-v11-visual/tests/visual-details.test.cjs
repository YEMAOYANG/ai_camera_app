const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function pageContext(page, template) {
  const context = vm.createContext({K: {
    ready() {}, stage: () => ({append() {}}), $() {}, game() {},
    gameTemplates: {[template]: () => ({setup() {}, draw() {}})}
  }});
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../pages', page + '.js'), 'utf8'), context);
  return context;
}

test('delivery detail uses acquired items and clears the demonstration at handoff', () => {
  const {shadowDeliveryDetailState: view} = pageContext('direction-delivery', 'listenDelivery');
  const recipients = new Map([['front', 5], ['back', 2]]);
  const world = {recipients, carried: null, delivered: new Map()};
  const game = {state: 'play', data: {w: world}};
  assert.equal(view(game).item, null);
  assert.equal(view(game).recipients.join(','), 'back,front');
  world.carried = 'leaf';
  assert.equal(view(game).item, 'leaf');
  assert.equal(view(game).phase, 'carried');
  world.carried = null;
  world.delivered.set('front', 'leaf');
  assert.equal(view(game).phase, 'delivered');
  game.data.w = {recipients, carried: null, delivered: new Map()};
  assert.equal(view(game).item, null);
  assert.equal(view(game).phase, 'empty');
  game.state = 'ready';
  assert.equal(view(game).visible, false);
  game.state = 'done';
  assert.equal(view(game).visible, false);
});

test('lamp crop follows the live lamp and includes the fixed paper across its full range', () => {
  const {shadowLampDetailCrop: crop} = pageContext('shadow-projection', 'shadowStage');
  const game = {state: 'play', data: {w: {x: 640, d: 228}}};
  const center = crop(game);
  for (const x of [350, 484, 640, 766, 844, 930]) {
    game.data.w.x = x;
    const result = crop(game);
    assert.ok(result.x <= Math.min(600, x - 33));
    assert.ok(result.x + result.width >= Math.max(680, x + 33));
    assert.ok(result.y <= 435 && result.y + result.height >= 444 + 310 * .44 + 42);
  }
  assert.notEqual(crop(game).x + crop(game).width, center.x + center.width);
  game.data.w = {x: 640, d: 228};
  assert.equal(crop(game).width, center.width);
  game.state = 'done';
  assert.equal(crop(game), null);
});
