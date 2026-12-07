const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const root = path.join(__dirname, '..');
const prior = path.join(root, '..', 'pep-54-chinese-g1-lower-it-will-rain-adapt-v3');
const pages = [['listen-for-weather-words', 'words'], ['choose-the-scene', 'maze']];

function load(base, page) {
  let config;
  const template = value => {config = value; return {};};
  const K = {gameTemplates: {wordBubbles: template, bubbleMaze: template},
    ready() {}, stage: () => ({append() {}}), $() {}, game() {}};
  const context = vm.createContext({K});
  const source = fs.readFileSync(path.join(base, 'pages', page + '.js'), 'utf8');
  vm.runInContext(source, context);
  return {source, config, model: context.rainFigureState, layout: context.rainFigureLayout, mount: context.mountRainFigures};
}
function words(options = {}) {
  const config = load(root, pages[0][0]).config;
  return {state: 'play', auto: false, autoLoop: false,
    data: {level: config.levels[0], progress: 0, failures: 0,
      w: {round: 0, t: 0, x: 640, pulse: 0, help: false, caught: null}}, ...options};
}
function maze() {
  const level = load(root, pages[1][0]).config.levels[0];
  return {state: 'play', auto: false, autoLoop: false, data: {level, progress: 0, failures: 0,
    w: {map: level.map.map(row => [...row.replace('S', '.')]), ox: (1280 - 9 * 67) / 2,
      oy: 113 + (7 - 5) * 67 / 2, i: 0, vx: 1, vy: 1, dir: 'right', pew: 0, help: false}}};
}
const plain = value => JSON.parse(JSON.stringify(value));
const deepFreeze = object => {
  Object.freeze(object);
  Object.values(object).forEach(value => {if (value && typeof value === 'object' && !Object.isFrozen(value)) deepFreeze(value);});
  return object;
};

test('V4 keeps complete lesson, registered image bytes and approved game configs unchanged', () => {
  assert.equal(fs.readFileSync(path.join(root, 'lesson.json'), 'utf8'), fs.readFileSync(path.join(prior, 'lesson.json'), 'utf8'));
  for (const [page] of pages) assert.deepEqual(plain(load(root, page).config), plain(load(prior, page).config));
  const files = fs.readdirSync(path.join(prior, 'assets'));
  for (const file of files) assert.deepEqual(fs.readFileSync(path.join(root, 'assets', file)), fs.readFileSync(path.join(prior, 'assets', file)));
});

test('both pages use the same physical presentation implementation', () => {
  const source = pages.map(([page]) => load(root, page).source.split('// Read-only picture views')[1]);
  assert.ok(source[0]); assert.equal(source[0], source[1]);
});

test('all original result alternatives get their image URLs before any game-follow frame', () => {
  for (const [page, kind] of pages) {
    const {config, mount} = load(root, page);
    const node = () => ({children: [], style: {}, dataset: {}, classList: {add() {}}, setAttribute() {},
      append(...children) {this.children.push(...children); for (const child of children) child.parentNode = this;}});
    const doc = {body: node(), createElement: node, createElementNS: node, querySelector() {return null;}};
    let callback;
    mount({canvas: {ownerDocument: doc}, follow(_node, fn) {callback = fn;}}, config, kind, {});
    const result = doc.body.children.find(item => item.id === 'rain-earned-picture');
    assert.equal(typeof callback, 'function');
    assert.deepEqual(result.children.map(item => item.src).sort(), [...Object.values(config.art.icons)].sort());
    assert.ok(result.children.every(item => item.hidden && item.dataset.token));
  }
});

test('weather gallery includes every current alternative at exact approved drifting positions', () => {
  const {model} = load(root, pages[0][0]); const game = words();
  game.data.w.t = 1.2;
  const actual = model(game, 'words');
  assert.deepEqual(plain(actual.choices.map(item => item.token)), ['dark', 'bright']);
  assert.equal(actual.choices[0].x, 485 + Math.sin(1.2 * .62) * 10);
  assert.equal(actual.choices[1].x, 795 + Math.sin(1.2 * .62 + 1.48) * 10);
  assert.equal(actual.earned, null); assert.equal(actual.teacherResult, false);
});

test('maze gallery is spatially ordered and does not disclose the required story sequence', () => {
  const {model} = load(root, pages[1][0]); const game = maze();
  const actual = model(game, 'maze');
  assert.deepEqual(plain(actual.choices.map(item => item.token)), ['B', 'A']);
  assert.equal(actual.choices[0].x, game.data.w.ox + 3.5 * 67);
  assert.equal(actual.choices[0].y, game.data.w.oy + 3.5 * 67);
  assert.equal(actual.choices[1].x, game.data.w.ox + 4.5 * 67);
  assert.equal(actual.actor.x, game.data.w.ox + 1.5 * 67);
  assert.equal(actual.actor.y, game.data.w.oy + 1.5 * 67);
});

test('neither initial state nor the first miss identifies a correct alternative', () => {
  for (const [page, kind] of pages) {
    const {model} = load(root, page); const game = kind === 'words' ? words() : maze();
    game.data.w.help = true; game.data.failures = 1;
    assert.ok(model(game, kind).choices.every(item => item.hint === false));
    game.data.failures = 2;
    assert.equal(model(game, kind).choices.filter(item => item.hint).length, 1);
  }
});

test('teacher first success preserves the actual earned weather picture, not next-round wet leaves', () => {
  const {model} = load(root, pages[0][0]); const game = words({auto: true, autoLoop: true, state: 'between'});
  Object.assign(game.data, {progress: 1}); Object.assign(game.data.w, {round: 1, caught: {x: 485, token: 'dark'}});
  const actual = model(game, 'words');
  assert.equal(actual.earned, 'dark'); assert.equal(actual.teacherResult, true);
  assert.deepEqual(plain(actual.choices.map(item => item.token)), ['dry', 'wet']);
  game.auto = false;
  assert.equal(model(game, 'words').teacherResult, false);
});

test('weather reset and inconsistent caught state cannot retain an unearned photo', () => {
  const {model} = load(root, pages[0][0]); const game = words();
  game.data.w.caught = {token: 'dark'};
  assert.equal(model(game, 'words').earned, null);
  Object.assign(game.data, {progress: 1}); Object.assign(game.data.w, {round: 1, caught: {token: 'wet'}});
  assert.equal(model(game, 'words').earned, null);
  Object.assign(game.data, {progress: 0}); game.data.w.caught.token = 'dark';
  assert.equal(model(game, 'words').earned, null);
});

test('maze actual collection is retained through teacher stop, then cleared at handoff', () => {
  const {model} = load(root, pages[1][0]); const game = maze();
  Object.assign(game, {auto: true, autoLoop: true, state: 'between'});
  game.data.w.map[1][4] = '.'; game.data.w.i = 1; game.data.progress = 1;
  assert.equal(model(game, 'maze').earned, 'A'); assert.equal(model(game, 'maze').teacherResult, true);
  assert.deepEqual(plain(model(game, 'maze').choices.map(item => item.token)), ['B']);
  game.data.progress = 0;
  assert.equal(model(game, 'maze').earned, null);
});

test('all view derivations leave template-owned frozen state untouched', () => {
  for (const [page, kind] of pages) {
    const {model} = load(root, page); const game = kind === 'words' ? words() : maze();
    const before = JSON.stringify(game); deepFreeze(game);
    assert.ok(model(game, kind)); assert.equal(JSON.stringify(game), before);
  }
});

test('unknown, ready, out-of-range and invalid geometry states do not fabricate views', () => {
  const {model} = load(root, pages[0][0]); const game = words();
  game.state = 'ready'; assert.equal(model(game, 'words'), null);
  game.state = 'play'; game.data.w.round = 99; assert.equal(model(game, 'words'), null);
  game.data.w.round = 0; game.data.w.x = NaN; assert.equal(model(game, 'words'), null);
  assert.equal(model(words(), 'other'), null);
});

const board = {left: 118, top: 36.375, width: 212, height: 119.25, right: 330, bottom: 155.625};
const viewport = {width: 448, height: 192};
const rails = [[6, 44], [6, 100], [338, 72], [394, 72], [394, 16], [338, 128]]
  .map(([left, top]) => ({left, top, right: left + 48, bottom: top + 48, width: 48, height: 48}));
const overlaps = (a, b) => a.x < b.right && a.x + a.w > b.left && a.y < b.bottom && a.y + a.h > b.top;

test('actual Student-minimum ROI makes original weather photos at least 54px high without covering rails', () => {
  const {model, layout} = load(root, pages[0][0]); const result = layout(board, viewport, rails, model(words(), 'words'));
  assert.equal(result.gallery.h - 8, 54.009375000000006);
  assert.ok(result.gallery.cardWidth - 8 >= 54);
  for (const area of [result.gallery, result.hero, result.side, result.hud]) {
    assert.ok(area.x >= 0 && area.y >= 0 && area.x + area.w <= viewport.width && area.y + area.h <= viewport.height);
    assert.ok(rails.every(rail => !overlaps(area, rail)));
  }
  const originalPhotoHeight = 118 * 212 / 1280;
  assert.ok((result.gallery.h - 8) / originalPhotoHeight > 2.7);
});

test('all four maze choices receive equally large photos without using route order or hiding alternatives', () => {
  const {model, layout, config} = load(root, pages[1][0]); const game = maze();
  game.data.level = config.levels[2]; game.data.w.map = config.levels[2].map.map(row => [...row.replace('S', '.')]);
  game.data.w.ox = (1280 - 11 * 67) / 2; game.data.w.oy = 113 + 67 / 2;
  const actual = model(game, 'maze'); const result = layout(board, viewport, rails, actual);
  assert.equal(actual.choices.length, 4);
  assert.ok(result.gallery.cardWidth - 8 >= 56); assert.ok(result.gallery.h - 8 >= 56);
  assert.ok(rails.every(rail => !overlaps(result.gallery, rail)));
});

test('a layout too narrow to fit real alternatives is not represented as readable', () => {
  const {model, layout} = load(root, pages[0][0]);
  const result = layout({...board, left: 58, right: 90, width: 32}, viewport,
    [{left: 2, right: 50, width: 48}, {left: 90, right: 138, width: 48}], model(words(), 'words'));
  assert.equal(result, null);
});

test('unchanged approved maze still rejects out-of-order collection and completes all three routes', () => {
  const {config} = load(root, pages[1][0]); let rules;
  const bot = (...keys) => ({press: key => keys.includes(key), held: key => keys.includes(key)});
  const context = vm.createContext({K: {gameTemplates: {}}, Classic: {bot,
    create: (_config, methods) => {rules = methods;}, ease: (_, next) => next}});
  vm.runInContext(fs.readFileSync(path.join(root, '../../kit/game_templates/bubbleMaze.js'), 'utf8'), context);
  context.K.gameTemplates.bubbleMaze(config);
  for (const level of config.levels) {
    rules.validate(level); const world = rules.reset(level);
    let correct = 0, missed = 0;
    const feedback = {award() {correct++;}, lost() {missed++;}, fx() {}, move() {}, jump() {}, drop() {}};
    if (level === config.levels[0]) {
      for (const direction of ['right', 'down', 'down', 'right']) rules.update(world, level, bot(direction), .34, feedback);
      assert.equal(world.i, 0); assert.equal(world.map[3][3], 'B'); assert.equal(missed, 1);
    }
    for (let frame = 0; frame < 3600 && correct < rules.goal(level); frame++) {
      rules.update(world, level, rules.pilot(world, level), 1 / 60, feedback);
    }
    assert.equal(correct, rules.goal(level)); assert.equal(world.i, level.route.length + 1);
  }
});
