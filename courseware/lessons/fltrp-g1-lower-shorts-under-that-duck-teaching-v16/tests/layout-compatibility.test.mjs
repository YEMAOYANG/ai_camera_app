import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

function load(name, version = 'v16') {
  const configs = [];
  const context = vm.createContext({ K: { ready() {}, game() {}, onState() {}, gameTemplates: {
    orchardCatch(config) { configs.push(config); return {}; },
    listenDelivery(config) { configs.push(config); return {}; },
  } } });
  const file = new URL('../../fltrp-g1-lower-shorts-under-that-duck-teaching-' + version + '/pages/' + name + '.js', import.meta.url);
  vm.runInContext(fs.readFileSync(file, 'utf8'), context);
  return { context, config: JSON.parse(JSON.stringify(configs[0])) };
}
const rect = (left, top, width = 48, height = 48) => ({ left, top, width, height, right: left + width, bottom: top + height });
// The real 333 plan matches the original diagnostic's 362.666656 x 204 board.
const normal = { left: 138 + 2 / 3, top: 0, width: 362 + 2 / 3, height: 204 };
const normalControls = [rect(26 + 2 / 3, 106), rect(82 + 2 / 3, 106), rect(509 + 1 / 3, 106), rect(565 + 1 / 3, 106), rect(509 + 1 / 3, 50), rect(509 + 1 / 3, 162), rect(565 + 1 / 3, 50)];
const narrow = { left: 118, top: 36.375, width: 212, height: 119.25 };
const narrowControls = [rect(6, 44), rect(6, 100), rect(338, 72), rect(394, 72), rect(338, 16), rect(338, 128), rect(394, 16)];
const ordinary = { left: 118, top: 66.375, width: 404, height: 227.25 };
const ordinaryControls = [rect(6, 128), rect(6, 184), rect(530, 156), rect(586, 156), rect(530, 100), rect(530, 212), rect(586, 100)];
const forKind = (items, kind) => kind === 'catch' ? [items[0], items[1], items[2], items[3], items[6]] : items;

for (const [kind, name] of [['catch', 'catch-the-shoes'], ['delivery', 'deliver-to-owners']]) {
  const page = load(name).context;
  test(kind + ': frozen v15 still reproduces the normal-horizontal-utility rejection', () => {
    assert.equal(load(name, 'v15').context.shoreLayout(kind, normal, 640, 204, forKind(normalControls, kind)), null);
  });
  test(kind + ': legitimate horizontal utilities leave two complete, disjoint foreground pictures', () => {
    const controls = forKind(normalControls, kind);
    const hud = [rect(145, 6, 42, 13)];
    const layout = page.shoreLayout(kind, normal, 640, 204, controls, hud);
    assert.ok(layout);
    for (const picture of layout.boxes) {
      assert.equal(picture.width, kind === 'catch' ? 64 : 96);
      assert.equal(picture.height, 86);
      assert.ok(picture.left >= 0 && picture.top >= 0 && picture.left + picture.width <= 640 && picture.top + picture.height <= 204);
      assert.ok(picture.left + picture.width <= normal.left + (kind === 'catch' ? 44 : 253) * normal.width / 1280);
      for (const obstacle of [...controls, ...hud]) assert.equal(page.shoreOverlaps(picture, obstacle), false);
    }
    assert.equal(page.shoreOverlaps(...layout.boxes), false);
  });
  test(kind + ': accepted vertical geometry remains byte-equivalent at both representative sizes', () => {
    const prior = load(name, 'v15').context;
    for (const [board, width, height, controls] of [[narrow, 448, 192, narrowControls], [ordinary, 640, 360, ordinaryControls]]) {
      const actual = page.shoreLayout(kind, board, width, height, forKind(controls, kind));
      const old = prior.shoreLayout(kind, board, width, height, forKind(controls, kind));
      assert.ok(actual && old);
      assert.equal(JSON.stringify(actual), JSON.stringify(old));
    }
  });
  test(kind + ': every foreground/control intersection stays a failure', () => {
    const controls = forKind(normalControls, kind);
    const layout = page.shoreLayout(kind, normal, 640, 204, controls);
    for (let i = 2; i < controls.length; i++) {
      for (const picture of layout.boxes) {
        const changed = controls.map((button, j) => i === j ? rect(picture.left + 1, picture.top + 1) : button);
        assert.equal(page.shoreLayout(kind, normal, 640, 204, changed), null);
      }
    }
  });
  test(kind + ': a real HUD intersection, missing control or undersized button cannot force readiness', () => {
    const controls = forKind(normalControls, kind);
    assert.equal(page.shoreLayout(kind, normal, 640, 204, controls, [rect(110, 20, 96, 86)]), null);
    assert.equal(page.shoreLayout(kind, normal, 640, 204, controls.slice(1)), null);
    assert.equal(page.shoreLayout(kind, normal, 640, 204, controls.map((r, i) => i === 2 ? rect(r.left, r.top, 43, 48) : r)), null);
    assert.equal(page.shoreLayout(kind, normal, 640, 187, controls), null);
    assert.equal(page.shoreLayout(kind, { ...normal, width: NaN }, 640, 204, controls), null);
  });
  test(kind + ': original outside highlight collides with voice, while the fallback inset has no painted intersection', () => {
    const controls = forKind(normalControls, kind);
    const layout = page.shoreLayout(kind, normal, 640, 204, controls);
    const picture = layout.boxes[1], voice = controls[1];
    assert.equal(page.shoreOverlaps(picture, voice), false, 'DOM boxes alone missed the original defect');
    const outside = { left: picture.left - 3, top: picture.top - 3, width: picture.width + 6, height: picture.height + 6 };
    assert.equal(page.shoreOverlaps(outside, voice), true, 'the real3px outside outline reaches the voice button');
    assert.equal(picture.insetHighlight, true);
    assert.equal(page.shoreOverlaps(picture, voice), false, 'negative3px offset keeps the3px outline within its picture');
    const js = fs.readFileSync(new URL('../pages/' + name + '.js', import.meta.url), 'utf8');
    assert.match(js, /\[data-shore-inset-highlight\]\.teach-hl\{outline-offset:-3px!important\}/);
    const vertical = page.shoreLayout(kind, narrow, 448, 192, forKind(narrowControls, kind));
    assert.ok(vertical.boxes.every(box => !box.insetHighlight), 'accepted vertical highlights keep the original outside style');
  });
  test(kind + ': approved rules, original cues, speeds and all authored actions stay unchanged', () => {
    assert.deepEqual(load(name).config, load(name, 'v15').config);
    const current = JSON.parse(fs.readFileSync(new URL('../lesson.json', import.meta.url)));
    const prior = JSON.parse(fs.readFileSync(new URL('../../fltrp-g1-lower-shorts-under-that-duck-teaching-v15/lesson.json', import.meta.url)));
    assert.deepEqual(current, prior);
  });
}

test('the existing owner portrait anchor follows its actual card in both rail arrangements and cargo phases', () => {
  const page = load('deliver-to-owners').context;
  for (const [board, width, height, controls] of [[normal, 640, 204, normalControls], [narrow, 448, 192, narrowControls]]) {
    const layout = page.shoreLayout('delivery', board, width, height, controls);
    for (const carried of [false, true]) {
      const ownerBox = layout.boxes[carried ? 0 : 1];
      const portrait = page.shoreOwnerPortraitBox(ownerBox);
      assert.equal(portrait.left, ownerBox.left + 49);
      assert.equal(portrait.top, ownerBox.top + 5);
      assert.ok(portrait.left + portrait.width <= ownerBox.left + ownerBox.width);
      assert.ok(portrait.top + portrait.height <= ownerBox.top + ownerBox.height);
    }
  }
});
