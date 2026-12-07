import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

function viewFor(page, template, count) {
  const links = [];
  const brush = {clearRect() { links.length = 0; }, beginPath() {}, moveTo() {},
    lineTo(x, y) { links.push([x, y]); }, stroke() {}};
  const tiles = Array.from({length: count}, () => ({style: {}, getAttribute(key) { return this[key]; }}));
  const rail = {querySelector: () => ({getContext: () => brush}), querySelectorAll: () => tiles};
  let activity;
  let config;
  const context = {window: {innerWidth: 448, innerHeight: 192}, document: {body: {append() {}}},
    K: {ready() {}, $: () => rail, game(value) { activity = value; },
      gameTemplates: {[template](value) { config = value; return {draw() {}}; }}}};
  vm.runInNewContext(readFileSync(new URL('../pages/' + page + '.js', import.meta.url), 'utf8'), context);
  const canvas = {getBoundingClientRect: () => ({left: 118, top: 36, width: 212, height: 120})};
  return {activity, config, tiles, links, canvas, rail};
}

test('word bubbles show both real choices and their drifting positions', () => {
  const {activity, config, tiles, links, canvas, rail} = viewFor('garden-five-bubbles', 'wordBubbles', 2);
  const game = {state: 'play', canvas, data: {level: config.levels[0], w: {t: 0, round: 0}}};
  activity.draw(game);
  assert.deepEqual(tiles.map((tile) => tile.src), ['__IMG:door-open__', '__IMG:door-shut__']);
  const before = links.map(([x]) => x);
  game.data.w.t = 1;
  activity.draw(game);
  assert.notDeepEqual(links.map(([x]) => x), before);
  game.state = 'done';
  activity.draw(game);
  assert.equal(rail.hidden, true);
});

test('depot references follow a push while preserving all items and docks', () => {
  const {activity, config, tiles, links, canvas} = viewFor('garden-five-depot', 'sortingDepot', 8);
  const w = {ox: 360, oy: 130, s: 80, state: {items: [19, 27]}};
  const game = {state: 'play', canvas, data: {level: config.levels[0], w}};
  activity.draw(game);
  assert.deepEqual(tiles.filter((tile) => !tile.hidden).map((tile) => tile.src),
    ['__IMG:spring-seeds__', '__IMG:winter-mittens__', '__IMG:spring-plot__', '__IMG:winter-snow__']);
  const original = links.map(([x]) => x);
  w.state.items[0] = 20;
  activity.draw(game);
  assert.ok(links[0][0] > original[0]);
  assert.deepEqual(links.slice(1).map(([x]) => x), original.slice(1));
});
