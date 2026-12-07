const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const kit = path.resolve(root, '../../kit/game_templates');
const read = file => fs.readFileSync(file, 'utf8');
const lesson = JSON.parse(read(path.join(root, 'lesson.json')));
const catalog = JSON.parse(read(path.join(kit, 'catalog.json')));

function checkActivity(key, template) {
  const scene = lesson.scenes.find(row => row.key === key);
  const registration = catalog.templates.find(row => row.id === template);
  assert.ok(registration.versions.some(row => row.version === 1 && row.status === '可用'));
  let config;
  const K = {gameTemplates: {}, ready() {}, game() {}};
  const Classic = {
    validToken: mark => typeof mark === 'string' && /^[\w-]+$/.test(mark),
    create(value, definition) {
      config = value;
      config.levels.forEach((level, index) => definition.validate(level, index));
      return {draw() {}};
    },
  };
  const context = vm.createContext({K, Classic, URL, document: {baseURI: 'https://classroom.example/'}});
  vm.runInContext(read(path.join(kit, template + '.js')), context);
  vm.runInContext(read(path.join(root, 'pages', scene.page + '.js')), context);
  assert.equal(config.levels.length, 3);
  for (const cue of config.cues.flatMap(({goal, hint, hint2, praise, steps = []}) =>
      [goal, hint, hint2, praise, ...steps])) {
    const line = scene.gameAudio[cue];
    assert.ok(line.startsWith(key + '-'));
    assert.ok(scene.script[Number(line.split('-').at(-1)) - 1]?.say);
  }
  for (const macro of [...Object.values(config.art.icons), ...config.art.frames,
    config.art.sticker, config.art.backdrop]) {
    const image = /^__IMG:([a-z-]+)__$/.exec(macro)?.[1];
    assert.ok(fs.existsSync(path.join(root, lesson.images[image].file)));
  }
  return config;
}

test('delivery coordinates and all spoken pickup/delivery pairs use the registered factory', () => {
  const config = checkActivity('p04', 'listenDelivery');
  config.levels.forEach((level, index) => {
    assert.equal(level.orders.length, index + 1);
    level.orders.forEach(([item, dock], order) => {
      assert.equal(item.replace('-card', '-dock'), dock);
      assert.equal(config.cues[index].steps[order * 2], 'take-' + item);
      assert.equal(config.cues[index].steps[order * 2 + 1], 'give-' + dock);
    });
  });
});

test('depot factory solves all layouts with a recipient for each material', () => {
  const config = checkActivity('p07', 'sortingDepot');
  config.levels.forEach(level => {
    const groups = list => Array.from(list, row => row.group).sort();
    assert.deepEqual(groups(level.items), groups(level.docks));
  });
});

test('six assessment choices point to real representations', () => {
  const {questions} = lesson.scenes.find(scene => scene.type === 'quiz');
  assert.equal(questions.length, 6);
  for (const question of questions) {
    assert.equal(question.answer.length, 1);
    assert.ok(question.options[question.answer[0]]);
    for (const option of Object.values(question.options)) {
      const image = lesson.images[option.visual.image];
      assert.ok(image.glyph || fs.existsSync(path.join(root, image.file)));
    }
  }
});
