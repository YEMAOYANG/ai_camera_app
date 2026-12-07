import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

function projectedGame(page, template) {
  const nodes = new Map();
  const makeNode = () => ({
    style: {}, dataset: {}, children: [],
    setAttribute() {},
    replaceChildren(...children) { this.children = children; },
    append(node) { this.children.push(node); },
  });
  const document = {
    createElement: makeNode,
    body: { append(node) { nodes.set(node.id, node); } },
  };
  let activity;
  let stockDraws = 0;
  const K = {
    ready() {},
    game(next) { activity = next; },
    gameTemplates: { [template]: () => ({ draw() { stockDraws++; } }) },
  };
  vm.runInNewContext(readFileSync(new URL('../pages/' + page + '.js', import.meta.url), 'utf8'), {
    K, document, window: { innerWidth: 464, innerHeight: 192 },
  });
  function paint(w, level, state = 'play') {
    const frozen = JSON.stringify(w);
    activity.draw({ state, data: { w, level },
      canvas: { getBoundingClientRect: () => ({ left: 126, width: 212 }) } });
    assert.equal(JSON.stringify(w), frozen);
    return nodes;
  }
  return { paint, stockDrawCount: () => stockDraws };
}

test('basket enlargement follows actual occupancy and the current falling group', () => {
  const game = projectedGame('share-eight', 'orchardCatch');
  const level = { capacity: [3,5], batches: [[3,1],[2,0]] };
  const state = { fill: [0,0], index: 0 };
  const nodes = game.paint(state, level);
  assert.equal(nodes.get('recess-left-basket').children.filter(tile => tile.src).length, 0);
  assert.equal(nodes.get('recess-right-basket').children.length, 5);
  assert.equal(nodes.get('recess-falling-group').children.length, 3);
  state.fill[0] = 3;
  state.index++;
  game.paint(state, level);
  assert.equal(nodes.get('recess-left-basket').children.filter(tile => tile.src).length, 3);
  assert.equal(nodes.get('recess-falling-group').children.length, 2);
  game.paint(state, level, 'ready');
  assert.ok([...nodes.values()].every(node => node.hidden));
  assert.equal(game.stockDrawCount(), 3);
});

test('marble display lists current targets in board order without exposing a matching hint', () => {
  const game = projectedGame('pair-nine', 'magnetMarbles');
  const level = { total: 9, queue: [2,4] };
  const state = { targets: [{value:5,used:false},{value:7,used:false},{value:3,used:false}],
    i: 0, delay: 0, help: false };
  const nodes = game.paint(state, level);
  const targets = nodes.get('recess-marble-targets');
  assert.deepEqual(targets.children.map(card => card.textContent), ['5','7','3']);
  state.help = true;
  game.paint(state, level);
  assert.ok(targets.children.every(card => card.className === 'recess-marble-target'));
  state.targets[1].used = true; state.i = 1; state.delay = 0.32;
  game.paint(state, level);
  assert.ok(targets.children[1].children[0].src);
  assert.equal(nodes.get('recess-marble-active').hidden, true);
  state.delay = 0;
  game.paint(state, level);
  assert.equal(nodes.get('recess-marble-active').textContent, '4');
  assert.equal(nodes.get('recess-marble-goal').textContent, '9');
});
