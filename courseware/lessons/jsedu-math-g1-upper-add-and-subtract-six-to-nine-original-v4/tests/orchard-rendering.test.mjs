import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../pages/add-orchard.js', import.meta.url), 'utf8');

test('active bunch uses each current batch exactly once at the stock anchor', () => {
  const board = {};
  const apples = [];
  const plate = [];
  const context = vm.createContext({
    Image: class { complete = true; naturalWidth = 512; },
    document: {getElementById: () => ({style: {left: '585px', top: '222px', width: '110px', height: '74px'}})},
    K: {
      ready() {},
      game() {},
      gameTemplates: {orchardCatch: () => board},
      draw: {rr: (_canvas, x, y, width, height) => plate.push({x, y, width, height})}
    },
    canvas: {
      fill() {},
      drawImage(art, x, y, width, height) {
        assert.equal(art.naturalWidth, 512);
        assert.equal(width, height);
        apples.push({x, y, size: width});
      }
    }
  });
  assert.equal(vm.runInContext('typeof Classic', context), 'undefined');
  const run = vm.runInContext(source + '\n({config, drawActiveBunch})', context);
  for (const level of run.config.levels) {
    for (const [index, [quantity]] of level.batches.entries()) {
      apples.length = 0;
      plate.length = 0;
      run.drawActiveBunch(context.canvas, level, {index});
      assert.equal(apples.length, quantity);
      assert.equal(new Set(apples.map(({x, y}) => `${x},${y}`)).size, quantity);
      assert.equal(plate.length, 1);
      assert.equal(plate[0].x + plate[0].width / 2, 640);
      assert.ok(plate[0].y >= 229);
      for (const apple of apples) assert.ok(apple.size > 35);
    }
    const count = apples.length;
    run.drawActiveBunch(context.canvas, level, {index: level.batches.length});
    assert.equal(apples.length, count);
  }
});
