const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

test('the observation rail separates the requested view from actual saved photos', () => {
  const code = fs.readFileSync(path.resolve(__dirname, '../pages/photo-two-views.js'), 'utf8');
  const rail = {
    hidden: true,
    style: {},
    children: [],
    replaceChildren(...children) { this.children = children; },
  };
  const document = {
    body: {append(node) { assert.equal(node, rail); }},
    getElementById(id) {
      assert.equal(id, 'photo-observation-rail');
      return rail;
    },
    createElement(tag) {
      assert.equal(tag, 'img');
      return {dataset: {}};
    },
  };
  let factoryInput;
  let draw;
  vm.runInNewContext(code, {
    innerWidth: 640,
    document,
    K: {
      ready() {},
      gameTemplates: {
        shutterScout(config) {
          factoryInput = config;
          return {draw() {}};
        },
      },
      game(config) { draw = config.draw; },
    },
  });

  const game = {
    state: 'ready',
    canvas: {getBoundingClientRect: () => ({left: 120, top: 40, width: 210})},
    data: {level: factoryInput.levels[0], w: {photos: []}},
  };
  const current = () => rail.children.map(image => [image.src, image.dataset.phase]);

  draw(game);
  assert.equal(rail.hidden, true);
  game.state = 'play';
  draw(game);
  assert.equal(rail.hidden, false);
  assert.deepEqual(current(), [['__IMG:eraser-top__', 'target']]);

  game.data.w.photos.push({view: 'eraser-top'});
  draw(game);
  assert.deepEqual(current(), [
    ['__IMG:eraser-side__', 'target'], ['__IMG:eraser-top__', 'captured'],
  ]);

  game.data.w.photos.push({view: 'eraser-side'});
  game.state = 'between';
  draw(game);
  assert.deepEqual(current(), [
    ['__IMG:eraser-top__', 'captured'], ['__IMG:eraser-side__', 'captured'],
  ]);

  game.state = 'done';
  draw(game);
  assert.equal(rail.hidden, true);
});
