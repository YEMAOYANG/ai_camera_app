import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';

const source = fs.readFileSync(new URL('../pages/deliver-by-number.js', import.meta.url), 'utf8');
const board = {left: 118, top: 36.375, width: 212, height: 119.25, right: 330};
const controls = [
  {name: 'left', left: 338, top: 72, width: 48, height: 48},
  {name: 'right', left: 394, top: 72, width: 48, height: 48},
  {name: 'up', left: 338, top: 16, width: 48, height: 48},
  {name: 'down', left: 338, top: 128, width: 48, height: 48},
  {name: 'action', left: 394, top: 128, width: 48, height: 48},
];
function overlap(a, b) {
  return Math.max(0, Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left)) *
    Math.max(0, Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top));
}
function element() {
  return {style: {}, hidden: false, src: '', complete: true, naturalWidth: 340,
    getAttribute(name) {return this[name];}, setAttribute(name, value) {this[name] = value;}};
}
function fixture() {
  const nodes = Object.fromEntries(['delivery-job', 'delivery-nearby', 'delivery-carried'].map(id => [id, element()]));
  const parcel = element(), vehicle = element();
  nodes['delivery-carried'].querySelector = selector => selector === '.rw-carried-quantity' ? parcel : vehicle;
  const utilities = [{getBoundingClientRect: () => ({left: 6, right: 54, width: 48})}];
  let options;
  const context = {innerWidth: 448, innerHeight: 192,
    document: {body: {append() {}}, getElementById: id => nodes[id] ?? null,
      querySelectorAll: () => utilities},
    K: {ready() {}, gameTemplates: {listenDelivery: config => ({...config})},
      stage: () => ({getBoundingClientRect: () => board}), game: value => {options = value;}, $: () => ({})}};
  vm.runInNewContext(source, context);
  const world = {row: 4, col: 4, goods: new Map([['p31', 4]]), recipients: new Map([['n31', 6]]),
    carried: null, delivered: new Map(), get order() {throw new Error('future order read');}};
  const game = {auto: false, data: {w: world}};
  const read = node => Object.fromEntries(['left', 'top', 'width', 'height'].map(key => [key, Number.parseFloat(node.style[key])]));
  return {nodes, game, world, draw: () => options.drawTop(game), read,
    boxes: vm.runInNewContext(source.slice(0, source.indexOf('const rwDeliveryLevels')) + '\nrwDeliveryBoxes')};
}

test('the unmodified right-rail cargo rectangle intersects five compact player controls', () => {
  const original = {left: board.right + 4, top: 3, width: 94, height: 148};
  assert.equal(controls.filter(control => overlap(original, control) > 0).length, 5);
  // Geometry establishes a risk; it does not claim a painted-browser failure.
});

test('an actual player pickup puts cargo and the current neighbor in separate left-rail panels', () => {
  const f = fixture();
  f.world.carried = 'p31'; f.draw();
  assert.equal(f.nodes['delivery-carried'].hidden, false);
  assert.equal(f.nodes['delivery-nearby'].hidden, false);
  const cargo = f.read(f.nodes['delivery-carried']), neighbor = f.read(f.nodes['delivery-nearby']);
  for (const panel of [cargo, neighbor]) {
    assert.ok(panel.left >= 57 && panel.left + panel.width < board.left);
    assert.ok(panel.top >= 0 && panel.top + panel.height <= 192);
    for (const control of controls) assert.equal(overlap(panel, control), 0, control.name);
  }
  assert.equal(overlap(cargo, neighbor), 0);
  assert.ok(cargo.height >= 100 && neighbor.height >= 70);
});

test('teacher auto demonstration retains its original right-side cargo rectangle', () => {
  const f = fixture(); f.game.auto = true; f.world.carried = 'p31'; f.draw();
  assert.deepEqual(f.read(f.nodes['delivery-carried']), {left: 334, top: 3, width: 94, height: 148});
  assert.deepEqual(f.read(f.nodes['delivery-nearby']), {left: 57, top: 3, width: 57, height: 185});
});

test('a real delivered result remains in the player rail and reset hides the cargo', () => {
  const f = fixture();
  f.world.row = 0; f.world.col = 6; f.world.delivered.set('n31', 'p31'); f.draw();
  assert.equal(f.nodes['delivery-carried'].hidden, false);
  assert.ok(f.read(f.nodes['delivery-carried']).left < board.left);
  f.world.row = 4; f.world.col = 4; f.world.delivered.clear(); f.draw();
  assert.equal(f.nodes['delivery-carried'].hidden, true);
  assert.equal(f.nodes['delivery-nearby'].hidden, false);
});

test('wide layouts keep the original teacher and player positions', () => {
  const f = fixture();
  const wide = {left: 0, top: 0, width: 1280, height: 720, right: 1280};
  assert.equal(JSON.stringify(f.boxes(wide, 1280, 720, 0, false)), JSON.stringify(f.boxes(wide, 1280, 720, 0, true)));
});
