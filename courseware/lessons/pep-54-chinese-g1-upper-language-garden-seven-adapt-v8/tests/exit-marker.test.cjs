const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = readFileSync(path.join(__dirname, '../pages/sound-route.js'), 'utf8');

test('the compact exit marker follows the single flag actually drawn in each world', () => {
  const endpoints = [];
  const brush = { clearRect() {}, beginPath() {}, setLineDash() {}, moveTo() {},
    lineTo(x, y) { endpoints.push([x, y]); }, stroke() {} };
  const marker = {style: {}};
  const wire = {getContext: () => brush};
  const rail = {querySelector: key => key === 'canvas' ? wire : marker};
  const generic = {querySelector: () => ({style: {}})};
  let gameView;
  let labels = [['⚑', 920, 480, '#ffda82']];
  vm.runInNewContext(source, {
    document: {body: {append() {}}},
    window: {innerWidth: 448, innerHeight: 192},
    K: {
      ready() {}, stage: () => ({append() {}}),
      $: key => key === '#garden-route-exit' ? rail : generic,
      game: activity => { gameView = activity; },
      gameTemplates: {bubbleMaze: () => ({
        reset() {},
        draw(stage, c) {
          for (const [label, x, y, color] of labels) {
            c.fillStyle = color;
            c.fillText(label, x, y);
          }
        }
      })}
    }
  });
  const stock = [];
  const context = {
    fillText(label, x, y) { stock.push([label, x, y]); },
    getTransform: () => ({transformPoint: ({x,y}) => ({x: x + 40, y})})
  };
  const canvas = {
    width: 1280, height: 720,
    getBoundingClientRect: () => ({left: 118, top: 36, width: 212, height: 120, right: 330, bottom: 156})
  };
  const game = {state: 'play', canvas, data: {w: {map: [['.', 'E']]}}};
  gameView.draw(game, context);
  assert.equal(rail.hidden, false);
  assert.deepEqual(endpoints.at(-1), [277, 116]);
  assert.deepEqual(stock.at(-1), ['⚑', 920, 480]);
  assert.deepEqual(game.data.w.map, [['.', 'E']]);

  labels = [['⚑', 480, 300, '#ffda82'], ['⚑', 640, 46, '#ffe2a0']];
  game.state = 'between';
  gameView.draw(game, context);
  assert.equal(rail.hidden, false);
  assert.deepEqual(endpoints.at(-1), [204.125, 86]);

  labels = [['⚑', 640, 46, '#ffe2a0']];
  gameView.draw(game, context);
  assert.equal(rail.hidden, true);

  labels.push(['⚑', 300, 100, '#ffda82'], ['⚑', 480, 300, '#ffda82']);
  gameView.draw(game, context);
  assert.equal(rail.hidden, true);
  game.data.w.map = [['.', '.']];
  gameView.draw(game, context);
  assert.equal(rail.hidden, true);
});
