import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

function load(name) {
  const context = vm.createContext({ K: { ready() {}, game() {}, onState() {},
    gameTemplates: { orchardCatch: () => ({}), listenDelivery: () => ({}) } } });
  vm.runInContext(fs.readFileSync(new URL('../pages/' + name + '.js', import.meta.url), 'utf8'), context);
  return context;
}

for (const name of ['catch-the-shoes', 'deliver-to-owners']) {
  const page = load(name);
  test(name + ' rejects invisible, empty and clipped teacher boxes', () => {
    const viewport = { width: 448, height: 192 }, box = { left: 58, top: 4, width: 64, height: 86 };
    assert.deepEqual({ ...page.shoreTeacherBox(box, viewport, true) }, box);
    assert.equal(page.shoreTeacherBox(box, viewport, false), null);
    assert.equal(page.shoreTeacherBox(null, viewport, true), null);
    for (const bad of [{ width: 0 }, { height: 0 }, { left: -1 }, { top: -1 },
      { left: 430 }, { top: 180 }, { width: NaN }]) {
      assert.equal(page.shoreTeacherBox({ ...box, ...bad }, viewport, true), null);
    }
  });
  test(name + ' projects the actual stage box with both physical axes', () => {
    const board = { left: 12, top: 20, width: 1000, height: 562.5 };
    const projected = page.shoreWorldBox(board, { left: 44, top: 96, width: 310, height: 132 });
    assert.deepEqual({ ...projected }, { left: 46.375, top: 95, width: 242.1875, height: 103.125 });
    assert.equal(page.shoreWorldBox(board, null), null);
  });
  test(name + ' distinguishes teacher prepare/result from child and G6 autopilot', () => {
    const teacher = { auto: true, autoLoop: true, level: 0, state: 'play' };
    assert.equal(page.shoreTeacherPhase(teacher), 'prepare');
    assert.equal(page.shoreTeacherPhase({ ...teacher, state: 'between' }), 'result');
    for (const changes of [{ auto: false }, { autoLoop: false }, { level: 1 },
      { state: 'ready' }, { state: 'done' }]) {
      assert.equal(page.shoreTeacherPhase({ ...teacher, ...changes }), null);
    }
  });
}

test('owner anchor follows both actual public stations, including a changed layout', () => {
  const page = load('deliver-to-owners');
  const game = { data: { w: { recipients: new Map([['leo', 2], ['nina', 6]]) } } };
  assert.deepEqual({ ...page.shoreOwnerWorldBox(game) }, { left: 430, top: 153, width: 420, height: 78 });
  game.data.w.recipients = new Map([['nina', 1], ['leo', 8]]);
  assert.deepEqual({ ...page.shoreOwnerWorldBox(game) }, { left: 344, top: 153, width: 678, height: 78 });
  game.data.w.recipients.clear();
  assert.equal(page.shoreOwnerWorldBox(game), null);
});
