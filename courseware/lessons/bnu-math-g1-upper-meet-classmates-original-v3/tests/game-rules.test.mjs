import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import vm from 'node:vm';

const source = new URL('../', import.meta.url);
const kits = new URL('../../../kit/game_templates/', import.meta.url);
const lesson = JSON.parse(readFileSync(new URL('lesson.json', source)));
const noop = () => {};

function load(page, template, render = false) {
  const operations = [];
  const ink = new Proxy({}, {get: (_target, key) => (...args) => operations.push([key, ...args])});
  const nodes = new Map();
  const body = {append: (...list) => list.forEach(node => { node.parentElement = body; })};
  const rectangle = {left: 0, top: 0, width: 220, height: 46};
  const context = vm.createContext({
    Image: class {},
    innerWidth: 449,
    innerHeight: 190,
    document: {body, querySelector: id => {
      if (!nodes.has(id)) nodes.set(id, {getContext: () => ink, getBoundingClientRect: () => rectangle});
      return nodes.get(id);
    }},
    K: {ready: noop, game: result => { context.result = result; }},
  });
  const read = (base, name) => readFileSync(new URL(name, base), 'utf8');
  vm.runInContext(read(kits, 'classic.js'), context);
  vm.runInContext(read(kits, template + '.js'), context);
  const authored = '{\n' + read(source, 'pages/' + page + '.js') + '\n}';
  vm.runInContext(authored, context);
  assert.equal(context.result.levels, 3);
  vm.runInContext('Classic.create = (config, rules) => ({config, rules, draw(){}})', context);
  vm.runInContext(authored, context);
  return render ? {...context.result, operations, nodes, body} : context.result;
}

function play(rules, level, index, onFirstAward = noop) {
  rules.validate(level, index);
  const world = rules.reset(level, index);
  let progress = 0;
  let losses = 0;
  const feedback = {fx: noop, move: noop, jump: noop, drop: noop, observe: noop,
    award: (_x, _y, n = 1) => {
      if (progress === 0) onFirstAward(world);
      progress += n;
    },
    lost: () => { losses++; },
    resetCheckpoint: () => { progress = 0; }};
  for (let frame = 0; frame < 3600 && progress < rules.goal(level); frame++) {
    const input = rules.pilot(world, level, 1 / 60);
    rules.update(world, level, input, 1 / 60, feedback);
  }
  assert.equal(losses, 0);
  assert.equal(progress, rules.goal(level));
  return world;
}

test('the approved stock pilots complete all six levels twice', () => {
  for (const [page, template] of [['count-game', 'orchardCatch'], ['shape-game', 'compareSnake']]) {
    const {config, rules} = load(page, template);
    const scene = lesson.scenes.find(item => item.key === page);
    for (const cue of Object.values(config.cues[0])) assert.ok(scene.gameAudio[cue], cue);
    for (let repeat = 0; repeat < 2; repeat++) {
      config.levels.forEach((level, index) => {
        const world = play(rules, level, index);
        if (page === 'count-game') {
          assert.deepEqual([...world.fill], [...level.capacity]);
          if (index === 0) assert.equal(world.side, 0);
        } else {
          assert.equal(world.round, level.rounds.length);
        }
      });
    }
  }
});

test('the compact render uses current stock world without changing it', () => {
  for (const [page, template] of [['count-game', 'orchardCatch'], ['shape-game', 'compareSnake']]) {
    const {config, rules, draw, operations, nodes, body} = load(page, template, true);
    const level = config.levels[0];
    rules.validate(level, 0);
    const w = rules.reset(level, 0);
    const state = JSON.stringify(w);
    draw({data: {w, level}, state: 'play', canvas: {
      getBoundingClientRect: () => ({left: 110, top: 36, width: 212, height: 120}),
    }});
    assert.equal(JSON.stringify(w), state);
    assert.ok(nodes.size > 0);
    for (const node of nodes.values()) assert.equal(node.parentElement, body);
    const count = (name, predicate = () => true) => operations.filter(([op, ...args]) =>
      op === name && predicate(args)).length;
    if (page === 'count-game') {
      assert.equal(count('fillRect', ([, , width, height]) => width === 4 && height === 16), 2);
      assert.equal(count('strokeRect', ([, , width, height]) => width === 10 && height === 20), 5);
    } else {
      assert.equal(count('arc', ([, , radius]) => radius === 11), 2);
      assert.equal(count('fillRect', ([, , width, height]) => width === 28 && height === 16), 1);
    }
  }
});

test('the authored first count and shape matches support the teacher demonstration', () => {
  const count = load('count-game', 'orchardCatch');
  const shape = load('shape-game', 'compareSnake');
  const left = count.config.levels[0];
  assert.deepEqual([...left.capacity], [3, 2]);
  assert.equal(left.batches[0][0], 2);
  play(count.rules, left, 0, world => {
    assert.deepEqual([...world.fill], [2, 0]);
  });
  const right = shape.config.levels[0];
  assert.equal(right.diagrams[right.start].kind, 'circle');
  assert.deepEqual([...right.rounds[0].foods].map(food => right.diagrams[food[2]].kind),
                   ['circle', 'rectangle']);
  play(shape.rules, right, 0, world => {
    assert.equal(world.round, 1);
    assert.equal(world.ref, 'round-small');
  });
});
