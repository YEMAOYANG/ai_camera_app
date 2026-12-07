const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function page(name, template, expression) {
  let config;
  const ctx = vm.createContext({
    document: { getElementById() { return {}; }, body: { append() {} } },
    K: { ready() {}, game() {}, gameTemplates: { [template](value) { config = value; return {draw() {}}; } } },
  });
  const file = path.join(__dirname, '../pages', name + '.js');
  vm.runInContext(fs.readFileSync(file, 'utf8'), ctx);
  return { config, positions: vm.runInContext(expression, ctx) };
}

test('sorting image follows its moving cell and keeps each duplicate dock and used slot', () => {
  const { config, positions } = page('sort', 'sortingDepot', 'linkedPositions');
  const level = config.levels[2];
  const cols = level.map[0].length;
  const dockCell = level.docks[2].y * cols + level.docks[2].x;
  const earlier = level.items.map(({ x, y }) => y * cols + x);
  const current = earlier.slice();
  current[0] += 1;
  current[1] = -1 - dockCell;
  const w = { s: 68, ox: 200, oy: 100, slideStart: 1,
    old: {items: earlier}, state: {items: current} };
  const first = positions({ t: 1, data: { level, w } });
  const final = positions({ t: 1.2, data: { level, w } });
  assert.equal(first[0].id, final[0].id);
  assert.equal(final[0].point[0] - first[0].point[0], w.s);
  assert.equal(final[0].point[1], first[0].point[1]);
  const docks = final.filter(row => row.kind === 'dock');
  assert.equal(docks.length, 4);
  assert.equal(new Set(docks.map(row => row.id)).size, 4);
  assert.equal(new Set(docks.map(row => row.token)).size, 2);
  assert.equal(docks.find(row => row.used).id, 'dock-' + dockCell);
});

test('marble candidate projection follows real drift, retains a used slot and exposes the actual pair', () => {
  const { config, positions } = page('pair', 'magnetMarbles', 'pairPositions');
  const level = config.levels[0];
  const w = { x: 640, y: 534, i: 0, time: .7,
    targets: level.targets.map(row => ({ ...row, used: false })) };
  const initial = positions({ state: 'play', data: { level, w } });
  assert.equal(initial.filter(row => row.kind === 'target').length, level.targets.length);
  const stockX = w.targets[1].x + Math.sin(w.time * 2.4 + w.targets[1].x * .019) * level.drift;
  assert.equal(initial[1].x, stockX);
  w.i = 1;
  w.locked = w.targets[0];
  w.locked.used = true;
  const final = positions({ state: 'between', data: { level, w } });
  assert.equal(final[0].id, initial[0].id);
  assert.equal(final[0].used, true);
  assert.equal(final[1].used, false);
  assert.equal(final.find(row => row.id === 'matched-result').token, w.locked.value);
});
