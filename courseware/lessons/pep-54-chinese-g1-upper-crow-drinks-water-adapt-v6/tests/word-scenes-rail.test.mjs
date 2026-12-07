import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = readFileSync(new URL('../pages/word-scenes.js', import.meta.url), 'utf8');

test('compact rail follows all cards, round changes and desktop visibility without changing the stock game', () => {
  const cards = Array.from({length: 3}, () => ({ style: {}, getAttribute() { return this.src; } }));
  const anchors = [];
  const wire = { getContext: () => ({ clearRect() {}, beginPath() {}, moveTo() {},
    lineTo(x, y) { anchors.push([x, y]); }, stroke() {} }) };
  const rail = { querySelector: () => wire, querySelectorAll: () => cards };
  const viewport = {innerWidth: 448, innerHeight: 192};
  let activity, options, baseDraws = 0;
  vm.runInNewContext(source, {
    window: viewport,
    document: {querySelector: () => rail, body: {append(node) { assert.equal(node, rail); }}},
    K: {ready() {}, game: value => { activity = value; },
      gameTemplates: {wordBubbles(config) { options = config; return {draw() {baseDraws++;}}; }}},
  });
  const game = {state: 'play', data: {w: {round: 0, t: 0}, level: options.levels[0]},
    canvas: {getBoundingClientRect: () => ({left: 118, top: 36, width: 212, height: 119})}};
  activity.draw(game, {});
  assert.equal(rail.hidden, false);
  assert.equal(cards[0].src, options.art.icons.search);
  assert.equal(cards[1].src, options.art.icons.drink);
  assert.equal(cards[2].hidden, true);
  assert.equal(parseInt(cards[1].style.left) - parseInt(cards[0].style.left), 55);
  assert.equal(anchors.length, 2);
  assert.ok(anchors[0][0] < anchors[1][0]);
  game.data.level = options.levels[1];
  activity.draw(game, {});
  assert.equal(cards[0].src, options.art.icons.take);
  assert.equal(cards[1].src, options.art.icons.drop);
  assert.equal(cards[2].src, options.art.icons.stone);
  assert.equal(cards[2].hidden, false);
  game.state = 'done';
  activity.draw(game, {});
  assert.equal(rail.hidden, true);
  game.state = 'play';
  viewport.innerWidth = 1280;
  activity.draw(game, {});
  assert.equal(rail.hidden, true);
  assert.equal(baseDraws, 4);
});
