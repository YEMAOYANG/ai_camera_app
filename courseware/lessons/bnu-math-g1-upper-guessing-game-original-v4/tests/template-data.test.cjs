const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const source = path.resolve(__dirname, '..');
const kit = path.resolve(source, '../../kit/game_templates');

function configFor(template, page, globals = {}) {
  let config;
  const K = { gameTemplates: {}, ready() {}, game(value) { config = value; } };
  const Classic = {
    validToken: value => typeof value === 'string' || Number.isInteger(value),
    clamp: (value, lower, upper) => Math.max(lower, Math.min(value, upper)),
    ease: (value, next, dt, rate = 14) => next + (value - next) * Math.exp(-dt * rate),
    bot: (...keys) => ({ held: key => keys.includes(key), press: key => keys.includes(key) }),
    match: (a, b, level) => Number(a) + Number(b) === level.total,
    create(data, mechanic) {
      data.levels.forEach(mechanic.validate);
      return { ...data, mechanic, setup(game) { game.setupCount++; }, draw() {} };
    },
  };
  const templateCode = fs.readFileSync(path.join(kit, template + '.js'), 'utf8');
  const pageCode = fs.readFileSync(path.join(source, 'pages', page + '.js'), 'utf8');
  vm.runInNewContext(templateCode + '\n' + pageCode, { K, Classic, ...globals });
  return config;
}

const tiles = configFor('fallingTiles', 'p03');
const orchard = configFor('orchardCatch', 'p05');

test('each falling tile has one starting complement, including zero paired with six', () => {
  assert.equal(tiles.levels.length, 3);
  for (const level of tiles.levels) {
    assert.equal(level.total, 6);
    for (const tile of level.pieces) {
      assert.equal(level.bottom.filter(n => n !== null && n + tile === 6).length, 1);
    }
  }
  assert.ok(tiles.levels[1].pieces.includes(6));
  assert.ok(tiles.levels[1].bottom.includes(0));
});

test('orchard rounds cap the whole at six and introduce three different partitions', () => {
  assert.equal(orchard.levels.length, 3);
  assert.equal(new Set(orchard.levels.map(level => level.capacity[0])).size, 3);
  for (const level of orchard.levels) {
    assert.equal(level.capacity.reduce((sum, n) => sum + n), 6);
    assert.equal(level.batches.reduce((sum, [n]) => sum + n, 0), 6);
  }
});

test('stock pilots finish all six rounds twice from a fresh state', () => {
  const ignore = () => {};
  for (const { levels, mechanic } of [tiles, orchard]) {
    for (const level of levels) {
      for (let attempt = 0; attempt < 2; attempt++) {
        const world = mechanic.reset(level);
        let awarded = 0;
        const feedback = {
          fx: ignore, move: ignore, jump: ignore, drop: ignore, resetCheckpoint: ignore,
          award: () => { awarded++; }, lost: () => assert.fail('unexpected pilot miss'),
        };
        for (let frame = 0; frame < 9000 && awarded < mechanic.goal(level); frame++) {
          const dt = 1 / 60;
          mechanic.update(world, level, mechanic.pilot(world, level, dt), dt, feedback);
        }
        assert.equal(awarded, mechanic.goal(level));
      }
    }
  }
});

test('render sources preserve seven ordered pairs, and the quiz uses independent picture counts', () => {
  const diagrams = require('../asset-source/diagram-plan.json');
  const countUnits = name => (fs.readFileSync(path.join(source, 'asset-source', name + '.svg'), 'utf8')
    .match(/data-count-unit="1"/g) ?? []).length;
  assert.deepEqual(diagrams['ordered-six'].columns, Array.from({ length: 7 }, (_, n) => [n, 6 - n]));
  assert.equal(countUnits('ordered-six'), 42);
  for (let n = 0; n <= 6; n++) assert.equal(countUnits('dots-' + n), n);
  for (const [name, plan] of Object.entries(diagrams).filter(([name]) => name.startsWith('pair-'))) {
    assert.equal(plan.counts.reduce((a, b) => a + b), 6);
    assert.equal(countUnits(name), 6);
  }
  assert.deepEqual(diagrams['quiz-join'].counts, [3, 3]);
  assert.equal(countUnits('quiz-hidden'), 1);
  assert.equal(countUnits('quiz-remove'), 6);
  assert.equal(countUnits('home-story-count-layer'), 6);
});

function browserStub(railId) {
  function makeNode(kind) {
    return {
      kind, style: {}, children: [],
      append(...children) { this.children.push(...children); },
      replaceChildren() { this.children = []; },
      getContext: () => ({ beginPath() {}, moveTo() {}, lineTo() {}, stroke() {} }),
    };
  }
  const rail = makeNode('rail');
  const body = makeNode('body');
  body.append = function (node) {
    this.children.push(node);
    node.parentElement = this;
  };
  const document = {
    body, createElement: makeNode,
    getElementById(id) { assert.equal(id, railId); return rail; },
  };
  const window = { innerWidth: 448, innerHeight: 192 };
  const canvas = { getBoundingClientRect: () => ({left:118, top:36, right:330, bottom:155, width:212, height:119}) };
  return { rail, document, window, canvas };
}

test('tile rail mirrors visible cards equally and follows the board after a match', () => {
  const names = browserStub('guessing-tile-rail');
  const config = configFor('fallingTiles', 'p03', names);
  const level = config.levels[0];
  const w = config.mechanic.reset(level);
  const game = { state:'play', canvas:names.canvas, data:{w,level} };
  config.draw(game, {});
  const imgs = () => names.rail.children.filter(node => node.kind === 'img');
  assert.equal(names.rail.parentElement, names.document.body);
  assert.deepEqual(imgs().map(node => node.src), ['__IMG:dots-4__', '__IMG:dots-2__', '__IMG:dots-5__']);
  assert.ok(imgs().every(node => node.className === 'guessing-game-dots'));
  w.i = 1;
  w.board[6][0] = null;
  config.draw(game, {});
  assert.deepEqual(imgs().map(node => node.src), ['__IMG:dots-1__', '__IMG:dots-5__']);
  game.state = 'ready';
  config.draw(game, {});
  assert.equal(names.rail.hidden, true);
});

test('orchard rail shows each current fruit and only the actual filled basket slots', () => {
  const names = browserStub('guessing-orchard-rail');
  const config = configFor('orchardCatch', 'p05', names);
  const level = config.levels[0];
  const w = config.mechanic.reset(level);
  const game = { state:'play', canvas:names.canvas, data:{w,level} };
  const contents = () => names.rail.children.map(group => group.children.map(cell => cell.children.length));
  config.draw(game, {});
  assert.equal(names.rail.parentElement, names.document.body);
  assert.deepEqual(contents(), [[1,1],[0,0],[0,0,0,0]]);
  w.index = 1;
  w.fill[0] = 2;
  config.draw(game, {});
  assert.deepEqual(contents(), [[1,1,1,1],[1,1],[0,0,0,0]]);
});

test('teacher pointers attach to the actual stock action controls after stock setup', () => {
  for (const [template, page, id] of [
    ['fallingTiles', 'p03', 'guessing-drop-control'],
    ['orchardCatch', 'p05', 'guessing-switch-basket-control'],
  ]) {
    const game = { setupCount: 0 };
    const realAction = {};
    const document = {
      querySelector(selector) {
        assert.equal(game.setupCount, 1);
        assert.equal(selector, 'button.arc-key[data-arc-input="action"]');
        return realAction;
      },
    };
    configFor(template, page, { document }).setup(game);
    assert.equal(realAction.id, id);
  }
});
