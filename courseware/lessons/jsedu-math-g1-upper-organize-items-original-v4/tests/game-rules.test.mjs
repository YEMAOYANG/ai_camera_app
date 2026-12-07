import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const source = new URL('../pages/', import.meta.url);
const kit = new URL('../../../kit/game_templates/', import.meta.url);
const read = (base, file) => readFileSync(new URL(file, base), 'utf8');
const noop = () => {};
const input = button => ({ press: key => key === button, held: () => false });

function load(page, document = { querySelector: () => ({}) }) {
  const sandbox = vm.createContext({
    K: { ready: noop, game(game) { sandbox.game = game; } },
    document,
    Image: class {},
  });
  vm.runInContext(read(kit, 'classic.js'), sandbox);
  vm.runInContext(read(kit, 'sortingDepot.js'), sandbox);
  vm.runInContext('Classic.create = (config, rules) => ({config, rules, draw(){}})', sandbox);
  vm.runInContext(read(source, page + '.js'), sandbox);
  return sandbox.game;
}

function element() {
  return { children: [], classList: { add: noop },
    append(...children) { this.children.push(...children); },
    replaceChildren(...children) { this.children = children; } };
}

function settle(rules, world, level, events) {
  for (let tick = 0; tick < 3900 && events.correct < rules.goal(level); tick++) {
    rules.update(world, level, rules.pilot(world, level), 1 / 60, events);
  }
  assert.equal(events.correct, rules.goal(level));
}

function feedback() {
  return {
    correct: 0, wrong: 0, move: noop, fx: noop, resetCheckpoint: noop,
    award() { this.correct++; },
    lost() { this.wrong++; },
  };
}

for (const page of ['sort-supplies', 'sort-books']) {
  test(page + ' rejects the wrong dock without parking and clears all levels twice', () => {
    const {config, rules} = load(page);
    const first = config.levels[0];
    rules.validate(first, 0);
    const wrongWorld = rules.reset(first);
    const wrongEvents = feedback();
    for (let press = 0; press < 3; press++) rules.update(wrongWorld, first, input('right'), 0.5, wrongEvents);
    assert.equal(wrongEvents.wrong, 1);
    assert.equal(wrongEvents.correct, 0);
    assert.equal(wrongWorld.state.items[page === 'sort-books' ? 1 : 0], 20);
    settle(rules, wrongWorld, first, wrongEvents);
    assert.equal(wrongEvents.wrong, 1);
    for (let pass = 0; pass < 2; pass++) {
      config.levels.forEach((level, index) => {
        rules.validate(level, index);
        const events = feedback();
        settle(rules, rules.reset(level), level, events);
        assert.equal(events.wrong, 0);
      });
    }
  });

  test(page + ' teacher demo parks the narrated object on its first successful action', () => {
    const {config, rules} = load(page);
    const level = config.levels[0];
    rules.validate(level, 0);
    const world = rules.reset(level);
    const events = feedback();
    for (let tick = 0; tick < 3900 && !events.correct; tick++) {
      rules.update(world, level, rules.pilot(world, level), 1 / 60, events);
    }
    assert.equal(events.correct, 1);
    assert.equal(events.wrong, 0);
    const first = level.items[world.state.items.findIndex(cell => cell < 0)];
    assert.equal(first.token, page === 'sort-books' ? 'book-b' : 'paint-brush');
  });

  test(page + ' side panels project only the real first teacher result', () => {
    const rail = element();
    const game = load(page, { querySelector: () => rail, createElement: element });
    const {config, rules} = game;
    const level = config.levels[0];
    rules.validate(level, 0);
    const world = rules.reset(level);
    const events = feedback();
    const runtime = { state:'play', auto:true, data:{level, w:world, progress:0} };
    game.draw(runtime);
    assert.equal(rail.children[0].children.length, level.items.length);
    for (let tick = 0; tick < 3900 && !events.correct; tick++) {
      rules.update(world, level, rules.pilot(world, level), 1 / 60, events);
    }
    runtime.state = 'between';
    runtime.data.progress = events.correct;
    game.draw(runtime);
    const item = page === 'sort-books' ? 'book-b' : 'paint-brush';
    const sample = page === 'sort-books' ? 'read-icon' : 'paint-tray';
    assert.deepEqual(rail.children.map(panel => panel.children[0].src),
      [`__IMG:${item}__`, `__IMG:${sample}__`]);
    runtime.auto = false;
    game.draw(runtime);
    assert.equal(rail.children[0].children.length, level.items.length);
  });
}

test('the same four books genuinely regroup all three ways', () => {
  const {config} = load('sort-books');
  assert.deepEqual(JSON.parse(JSON.stringify(config.levels.map(level => level.items.map(item => item.token)))),
    Array(3).fill(['book-a', 'book-b', 'book-c', 'book-d']));
  const partitions = config.levels.map(level => level.items.map(item => item.group));
  assert.deepEqual(JSON.parse(JSON.stringify(partitions)), [
    ['read','read','write','write'], ['math','nature','math','nature'], ['big','small','small','big'],
  ]);
  for (const level of config.levels) {
    const sameGroup = level.docks.every(dock => level.items.filter(item => item.group === dock.group).length === 2);
    assert.equal(sameGroup, true);
  }
});
