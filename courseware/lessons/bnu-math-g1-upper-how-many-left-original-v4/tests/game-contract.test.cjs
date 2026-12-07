const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = path.resolve(__dirname, '..');
const kit = path.resolve(source, '../../kit/game_templates');
const read = filename => readFileSync(filename, 'utf8');
const manuscript = JSON.parse(read(path.join(source, 'manuscript.json')));
const lesson = JSON.parse(read(path.join(source, 'lesson.json')));

function configuration(template, page) {
  let registered = false;
  const context = vm.createContext({
    K: { ready() {}, game() { registered = true; } },
    Image: class {},
    document: { querySelector() { return { querySelector() { return {}; }, querySelectorAll() { return []; } }; } }
  });
  const code = [path.join(kit, 'classic.js'), path.join(kit, template + '.js'),
    path.join(source, 'pages', page + '.js')].map(read).join('\n');
  vm.runInContext(code, context);
  assert.ok(registered);
  return JSON.parse(vm.runInContext('JSON.stringify(config)', context));
}

test('the two approved templates accept their exact source and all level cues bind to speech', () => {
  const configurations = [
    ['p04', configuration('orchardCatch', 'pack-fruit')],
    ['p05', configuration('magnetMarbles', 'find-leftovers')]
  ];
  for (const [id, config] of configurations) {
    const scene = lesson.scenes.find(item => item.key === id);
    assert.equal(config.levels.length, 3);
    for (const [index, level] of manuscript.games[id].levels.entries()) {
      for (const [kind, line] of Object.entries(level.audio)) {
        assert.equal(config.cues[index][kind], line.id);
        const action = Number(scene.gameAudio[line.id].split('-')[1]);
        assert.equal(scene.script[action - 1].say, line.text);
      }
    }
  }
});

test('a marble stage contains exactly one remaining-count target and no answer on the story', () => {
  const config = configuration('magnetMarbles', 'find-leftovers');
  for (const level of config.levels) {
    const [total, removed] = level.story;
    const correct = 'count-' + (total - removed);
    assert.deepEqual(level.pairs, [[level.queue[0], correct]]);
    assert.equal(level.targets.filter(target => target.value === correct).length, 1);
    assert.ok(level.listenOnly);
  }
});
