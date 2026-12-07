import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

function setup(page, template) {
  const source = readFileSync(new URL('../pages/' + page + '.js', import.meta.url), 'utf8');
  const nodes = new Map(), anchors = [];
  const view = { innerWidth: 448, innerHeight: 192 };
  const wire = {getContext: () => ({clearRect() {}, beginPath() {}, moveTo() {},
    lineTo(...point) { anchors.push(point); }, stroke() {}})};
  const rail = {querySelector: () => wire, querySelectorAll: () => [...nodes.values()],
    append(node) { nodes.set(node.id, node); }};
  let activity, config;
  vm.runInNewContext(source, {
    window: view,
    document: {querySelector: () => rail, body: {append() {}}, getElementById: id => nodes.get(id),
      createElement: () => ({style: {}, classList: {toggle(_, enabled) { this.earned = enabled; }},
        getAttribute(key) { return this[key]; }, remove() { nodes.delete(this.id); }})},
    K: {ready() {}, game: options => {activity = options;},
      gameTemplates: {[template](value) {config = value; return {draw() {}};}}},
  });
  const game = {t: 0, state: 'play', data: {},
    canvas: {getBoundingClientRect: () => ({left: 118, top: 36, width: 212, height: 119})}};
  return {config, activity, game, nodes, rail, anchors, view};
}

test('pinyin options and shelf follow live board, without prematurely awarding during animation', () => {
  const {config, activity, game, nodes, view, rail} = setup('garden-pinyin-slide', 'slideMerge');
  const level = config.levels[0], board = level.board.flat();
  const w = {board, remaining: [...level.targets], animation: null, startedAt: 0};
  game.data = {w, level};
  activity.draw(game, {});
  assert.equal(nodes.get('garden-merge-piece-0').textContent, 'b');
  assert.equal(nodes.get('garden-merge-piece-1').textContent, 'ǐ');
  assert.equal(nodes.get('garden-merge-shelf-0').textContent, 'bǐ');
  assert.equal(nodes.get('garden-merge-shelf-0').classList.earned, false);
  w.animation = {motions: [{from: 4, to: 4, value: 'b'}, {from: 6, to: 4, value: 'ǐ'}], results: [0]};
  w.remaining = [null]; w.board = board.map(() => null);
  activity.draw(game, {});
  assert.equal(nodes.get('garden-merge-shelf-0').classList.earned, false);
  game.t = 1;
  activity.draw(game, {});
  assert.equal(nodes.has('garden-merge-piece-1'), false);
  assert.equal(nodes.get('garden-merge-shelf-0').classList.earned, true);
  view.innerWidth = 1280;
  activity.draw(game, {});
  assert.equal(rail.hidden, true);
});

test('delivery displays both recipients and all goods neutrally in stock column order', () => {
  const {config, activity, game, nodes, rail, anchors} = setup('garden-story-delivery', 'listenDelivery');
  const level = config.levels[0];
  game.data = {w: {goods: new Map([...level.pickup].reverse()), recipients: new Map([...level.drop].reverse())}};
  activity.draw(game, {});
  assert.equal(nodes.size, 4);
  assert.equal(nodes.get('garden-delivery-goods-0').src, config.art.icons.cabbage);
  assert.equal(nodes.get('garden-delivery-goods-1').src, config.art.icons.seeds);
  assert.equal(anchors.length, 4);
  assert.ok(anchors[2][0] < anchors[3][0]);
  assert.ok(anchors[0][1] < anchors[2][1]);
  game.state = 'done';
  activity.draw(game, {});
  assert.equal(rail.hidden, true);
});

test('two goods use the left gutter without entering the live board or sharing a box', () => {
  const {config, activity, game, nodes, view} = setup('garden-story-delivery', 'listenDelivery');
  const level = config.levels[0];
  game.data = {w: {goods: new Map(level.pickup), recipients: new Map(level.drop)}};
  activity.draw(game, {});
  const cabbage = nodes.get('garden-delivery-goods-0');
  const seeds = nodes.get('garden-delivery-goods-1');
  const x = Number.parseInt(cabbage.style.left, 10);
  const cabbageTop = Number.parseInt(cabbage.style.top, 10);
  const seedsTop = Number.parseInt(seeds.style.top, 10);
  assert.equal(cabbage.classList.earned, true);
  assert.equal(seeds.classList.earned, true);
  assert.equal(cabbage.style.left, seeds.style.left);
  assert.equal(x + 60, 116);
  assert.ok(cabbageTop >= 0 && cabbageTop + 62 < seedsTop && seedsTop + 62 <= view.innerHeight);
  assert.equal(nodes.get('garden-delivery-recipient-0').classList.earned, false);
});
