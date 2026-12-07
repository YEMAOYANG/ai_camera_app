import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const repository = new URL('../../../', import.meta.url);
const page = name => new URL(`../pages/${name}.js`, import.meta.url);
const source = url => fs.readFileSync(url, 'utf8');

function loadActivity(template, filename) {
  const K = { gameTemplates: {}, ready() {}, game(activity) { this.activity = activity; } };
  const Classic = {
    create(config, mechanic) { return { config, mechanic }; },
    bot(...keys) { return keys; },
    validToken(value) { return typeof value === 'string' && value.length <= 18; },
  };
  const runtime = vm.createContext({ K, Classic });
  vm.runInContext(source(new URL(`kit/game_templates/${template}.js`, repository)), runtime);
  vm.runInContext(source(page(filename)), runtime);
  return K.activity;
}

function cardValue(asset) {
  const [, , a, b] = asset.match(/(eq)-(\d+)-(\d+)/);
  return [Number(a), Number(b)];
}

test('sorting levels are solvable and group cards by actual equal differences', () => {
  const { config, mechanic } = loadActivity('sortingDepot', 'sort-depot');
  assert.equal(config.levels.length, 3);
  for (const level of config.levels) {
    assert.doesNotThrow(() => mechanic.validate(level));
    for (const card of [...level.items, ...level.docks]) {
      const [a,b] = cardValue(card.token ?? card.sample);
      assert.equal(card.group, `difference-${a - b}`);
    }
  }
});

test('maze levels are solvable and gather fixed-start cards in increasing difference order', () => {
  const { config, mechanic } = loadActivity('bubbleMaze', 'order-maze');
  assert.equal(config.levels.length, 3);
  for (const level of config.levels) {
    assert.doesNotThrow(() => mechanic.validate(level));
    const cards = level.route.map(letter => cardValue(config.art.icons[letter]));
    assert.equal(new Set(cards.map(([a]) => a)).size, 1);
    assert.deepEqual(Array.from(cards, ([a,b]) => a - b), [0,1,2]);
    assert.equal(level.listenOnly,true);
  }
});
