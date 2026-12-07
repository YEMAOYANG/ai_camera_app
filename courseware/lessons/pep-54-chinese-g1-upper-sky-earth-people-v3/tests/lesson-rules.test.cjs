const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const lesson = JSON.parse(fs.readFileSync(path.join(root, 'lesson.json'), 'utf8'));
const catalog = JSON.parse(fs.readFileSync(
  path.join(root, '..', '..', 'kit', 'game_templates', 'catalog.json'), 'utf8'));

function authoredActivity(key, template) {
  const scene = lesson.scenes.find(row => row.key === key);
  const registration = catalog.templates.find(row => row.id === template);
  assert.equal(registration?.status, '可用');
  assert.ok(registration.versions.some(row => row.version === 1 &&
    row.status === '可用' && row.entryPoint === 'K.gameTemplates.' + template));
  let config;
  vm.runInNewContext(fs.readFileSync(path.join(root, 'pages', scene.page + '.js'), 'utf8'), {
    URL,
    document: { baseURI: 'https://classroom.example/' },
    K: {
      ready() {},
      game() {},
      gameTemplates: { [template](value) { config = value; return { draw() {} }; } }
    }
  });
  assert.ok(config.voiceLead && config.stepVoiceLead);
  for (const level of config.cues) {
    for (const cue of [level.goal, level.hint, level.hint2, level.praise, ...level.steps]) {
      const speechId = scene.gameAudio[cue];
      assert.ok(speechId?.startsWith(key + '-'));
      assert.ok(scene.script[Number(speechId.split('-').at(-1)) - 1]?.say);
    }
  }
  for (const value of [...Object.values(config.art.icons), ...config.art.frames, config.art.sticker]) {
    const image = /^__IMG:([a-z-]+)__$/.exec(value)?.[1];
    assert.ok(lesson.images[image]);
  }
  return config;
}

test('all phonetic rounds match one exact letter in the art and narration', () => {
  const config = authoredActivity('p05', 'wordBubbles');
  const expected = { sky: '天', ground: '地', people: '人' };
  assert.equal(config.levels.map(level => level.rounds.length).join(), '2,2,3');
  config.levels.forEach((level, i) => level.rounds.forEach((round, j) => {
    assert.equal(round.cards.filter(card => card === round.target).length, 1);
    assert.equal(config.cues[i].steps[j], round.target);
    assert.equal(lesson.images[round.target].glyph.groups[0].cells[0].glyph, expected[round.target]);
  }));
});

test('delivery pairs characters with their semantic picture and requires both real steps', () => {
  const config = authoredActivity('p08', 'listenDelivery');
  assert.equal(config.levels.map(level => level.orders.length).join(), '1,2,3');
  config.levels.forEach((level, i) => level.orders.forEach(([id, dock], j) => {
    assert.equal(dock, id + '-dock');
    assert.ok(level.pickup.some(([token]) => token === id));
    assert.ok(level.drop.some(([token]) => token === dock));
    assert.equal(config.cues[i].steps[j * 2], 'take-' + id);
    assert.equal(config.cues[i].steps[j * 2 + 1], 'bring-' + id);
  }));
});

test('assessment tests three word choices and three different dialogue perspectives', () => {
  const { questions } = lesson.scenes.find(row => row.type === 'quiz');
  const expected = ['sky', 'ground', 'people', 'quiz-listener', 'quiz-talker', 'he'];
  assert.equal(questions.length, expected.length);
  questions.forEach((question, index) => {
    assert.equal(question.answer.length, 1);
    assert.equal(question.options[question.answer[0]].visual.image, expected[index]);
  });
});
