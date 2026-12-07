import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import vm from 'node:vm';

const baseURI = 'http://127.0.0.1/course/';
const cases = [
  {page: 'bubble-dock', template: 'wordBubbles', first: 'bi', second: 'ba',
    world: token => ({caught: {token}}), result: [460, 321, 34, 34], candidate: [440, 200, 85, 85]},
  {page: 'tail-post', template: 'listenDelivery', first: 'rabbit', second: 'monkey',
    world: carried => ({carried}), result: [1105, 242, 69, 69], candidate: [606, 464, 69, 69]},
];
for (const cfg of cases) test(cfg.page + ' mirrors only the exact painted teacher result', () => {
  const nodes = [];
  const document = {
    baseURI,
    createElement() {
      const el = {style: {}, dataset: {}, setAttribute() {}};
      Object.defineProperty(el, 'src', {get: () => el.url, set: src => {el.url = new URL(src, baseURI).href;}});
      return el;
    },
    body: {append(...els) {nodes.push(...els);}},
  };
  let gameTemplate, art;
  const context = vm.createContext({
    URL, document, innerWidth: 448,
    DOMPoint: class {constructor(x, y) {this.x = x;this.y = y;}},
    K: {ready() {}, gameTemplates: {[cfg.template](data) {
      art = data.art.icons;
      return {draw(game, drawContext) {
        for (const [id, coords] of game.paint) drawContext.drawImage({src: new URL(art[id], baseURI).href}, ...coords);
      }};
    }}, game(value) {gameTemplate = value;return {follow() {}};}},
  });
  const source = readFileSync(new URL('../pages/' + cfg.page + '.js', import.meta.url), 'utf8');
  vm.runInContext(source, context);
  const board = {left: 126, top: 90, right: 338, bottom: 209, width: 212, height: 119};
  const world = {auto: true, autoLoop: true, state: 'between', level: 0, data: {w: cfg.world(cfg.first)},
    canvas: {width: 1280, height: 720, getBoundingClientRect: () => board}, paint: [[cfg.first, cfg.candidate]]};
  let actualDraws = 0;
  const canvasContext = {drawImage() {actualDraws++;}, getTransform() {return {transformPoint(point) {return point;}};}};
  gameTemplate.draw(world, canvasContext);
  assert.deepEqual(nodes, [], 'same candidate away from result position is not a result');
  world.paint.push([cfg.second, cfg.result]);
  gameTemplate.draw(world, canvasContext);
  assert.deepEqual(nodes, [], 'a different painted icon is not bound to the current result');
  world.paint.push([cfg.first, cfg.result]);
  gameTemplate.draw(world, canvasContext);
  assert.equal(actualDraws, 6, 'all original draws still reach the original canvas');
  assert.equal(nodes.length, 2);
  assert.equal(nodes[0].hidden, false);
  assert.equal(nodes[0].style.width, '49px');
  assert.equal(nodes[0].src, new URL(art[cfg.first], baseURI).href);
  assert.match(nodes[0].style.cssText, /pointer-events:none/);
  world.data.w = cfg.world(cfg.second);
  gameTemplate.draw(world, canvasContext);
  assert.equal(nodes[0].src, new URL(art[cfg.second], baseURI).href);
  world.data.w = cfg.world(null);
  gameTemplate.draw(world, canvasContext);
  assert.ok(nodes.every(el => el.hidden));
  world.data.w = cfg.world(cfg.second);
  world.auto = false;
  world.state = 'play';
  gameTemplate.draw(world, canvasContext);
  assert.ok(nodes.every(el => el.hidden), 'real handoff cannot expose the teacher result');
});
