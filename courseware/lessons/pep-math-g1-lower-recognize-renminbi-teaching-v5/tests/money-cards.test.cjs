const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = path.resolve(__dirname, '..');
const layout = JSON.parse(fs.readFileSync(path.join(source, 'art-source/money-layouts.json')));
const lesson = JSON.parse(fs.readFileSync(path.join(source, 'lesson.json')));
const kit = path.resolve(source, '../../kit/game_templates');
const unitFactor = {y:100, j:10, f:1};

function printedAmounts(image) {
  const spec = layout[image];
  const entries = spec.amounts || spec.tokens.map(token => token.slice(1));
  return entries.reduce((counts, entry) => {
    const unit = entry.at(-1);
    counts[unit] = (counts[unit] || 0) + Number(entry.slice(0, -1));
    return counts;
  }, {});
}

function totalFen(image) {
  return Object.entries(printedAmounts(image)).reduce((sum, [unit, value]) => sum + value * unitFactor[unit], 0);
}

function configOf(page, template) {
  const captured = {};
  const element = {dataset:{}};
  const K = {gameTemplates:{}, ready() {}, $:() => element, stage:() => ({append() {}}), game:() => ({follow() {}})};
  const Classic = {
    validToken: value => typeof value === 'string' && value.length > 0,
    match: (order, group, level) => level.matches(order, group),
    create(config, mechanics) {
      config.levels.forEach((level, index) => mechanics.validate(level, index));
      captured.config = config;
      return {};
    },
  };
  const context = vm.createContext({K, Classic});
  vm.runInContext(fs.readFileSync(path.join(kit, template + '.js'), 'utf8'), context);
  vm.runInContext(fs.readFileSync(path.join(source, 'pages', page + '.js'), 'utf8'), context);
  return captured.config;
}

test('each coin exchange diagram shows the same amount on both sides, with ten individual coins', () => {
  assert.equal(totalFen('change-one-ten-yuan-note'), totalFen('change-two-five-yuan-notes'));
  for (const [one, ten] of [['change-one-yuan-coin', 'change-ten-one-jiao-coins'],
    ['change-one-jiao-note', 'change-ten-one-fen-coins']]) {
    assert.equal(layout[ten].tokens.length, 10);
    assert.equal(layout[ten].columns, 5);
    assert.equal(totalFen(one), totalFen(ten));
  }
});

test('the approved sorting template can find a route on each map, using the denominations pictured at its docks', () => {
  const config = configOf('sort-the-envelopes', 'sortingDepot');
  const unit = {yuan:'y', jiao:'j', fen:'f'};
  assert.equal(config.levels.length, 3);
  for (const level of config.levels) {
    for (const item of level.items) assert.equal(layout['depot-' + item.token].tokens[0].at(-1), unit[item.group]);
    for (const dock of level.docks) assert.equal(layout['depot-' + dock.sample].tokens[0].at(-1), unit[dock.group]);
  }
});

test('every spoken exchange order has a unique target with both the pictured amount and requested unit', () => {
  const config = configOf('aim-at-the-exchange', 'magnetMarbles');
  const requestedUnits = {
    'order-six-yuan':'y', 'order-twelve-yuan':'y', 'order-yuan-to-jiao':'j',
    'order-jiao-to-fen':'f', 'order-jiao-back':'y', 'order-fen-back':'j',
  };
  for (const level of config.levels) {
    for (const order of level.queue) {
      const matches = level.targets.filter(target => level.matches(order, target.value));
      assert.equal(matches.length, 1, order);
      const image = matches[0].value;
      assert.equal(totalFen(image), totalFen(order), order);
      assert.deepEqual(Object.keys(printedAmounts(image)), [requestedUnits[order]], order);
    }
  }
});

test('each image question has one mathematically correct answer in its declared position', () => {
  const questions = lesson.scenes.filter(scene => scene.type === 'quiz').flatMap(scene => scene.questions);
  const recognition = questions[0];
  const results = Object.entries(recognition.options).filter(([, option]) =>
    layout[option.visual.image].tokens.every(token => token.endsWith('y')));
  assert.deepEqual(results.map(([choice]) => choice), recognition.answer);
  for (const question of questions.slice(1)) {
    const matches = Object.entries(question.options).filter(([, option]) =>
      totalFen(option.visual.image) === totalFen(question.visual.image));
    assert.deepEqual(matches.map(([choice]) => choice), question.answer, question.id);
  }
});
