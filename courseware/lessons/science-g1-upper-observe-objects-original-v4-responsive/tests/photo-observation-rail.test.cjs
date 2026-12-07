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
    dataset: {},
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
  const context = {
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
  };
  vm.runInNewContext(code, context);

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
  assert.equal(rail.dataset.layout, 'compact');
  assert.deepEqual(rail.style, {left: '120px', top: '6px', width: '210px'});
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

  context.innerWidth = 1280;
  game.canvas.getBoundingClientRect = () => ({left: 0, top: 0, width: 1280, height: 720});
  draw(game);
  assert.equal(rail.hidden, false);
  assert.equal(rail.dataset.layout, 'wide');
  assert.deepEqual(rail.style, {left: '64px', top: '56px', width: '512px'});
  assert.deepEqual(current(), [
    ['__IMG:eraser-top__', 'captured'], ['__IMG:eraser-side__', 'captured'],
  ]);
  const css = fs.readFileSync(path.resolve(__dirname, '../pages/photo-two-views.css'), 'utf8');
  assert.match(css, /pointer-events:\s*none/);
  game.state = 'done';
  draw(game);
  assert.equal(rail.hidden, true);
});
