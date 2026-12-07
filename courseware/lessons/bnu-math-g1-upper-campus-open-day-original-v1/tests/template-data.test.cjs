const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { runInNewContext } = require('node:vm');
const test = require('node:test');

const source = path.resolve(__dirname, '..');
const kit = path.resolve(source, '../../kit/game_templates');
const lesson = require('../lesson.json');

function loadConfig(template, page) {
  let config;
  const K = { gameTemplates: {}, ready() {}, game(value) { config = value; } };
  const Classic = {
    clamp: (value, low, high) => Math.max(low, Math.min(value, high)),
    ease: (value, target, dt, rate) => target + (value - target) * Math.exp(-dt * rate),
    validToken: value => typeof value === 'string' || Number.isInteger(value),
    bot: (...keys) => ({ held: key => keys.includes(key), press: key => keys.includes(key) }),
    create(data, mechanic) {
      data.levels.forEach(mechanic.validate);
      return { ...data, mechanic };
    },
  };
  const templateCode = fs.readFileSync(path.join(kit, template + '.js'), 'utf8');
  const pageCode = fs.readFileSync(path.join(source, 'pages', page + '.js'), 'utf8');
  runInNewContext(templateCode + '\n' + pageCode, { K, Classic });
  return config;
}

test('paper glider starts with contrasting above and below positions relative to the same reference', () => {
  const { levels } = loadConfig('windCourier', 'p03');
  assert.equal(levels.length, 3);
  assert.equal(levels[0].legs[0].ref, levels[0].legs[1].ref);
  assert.equal(levels[0].legs[0].shift, -1);
  assert.equal(levels[0].legs[1].shift, 1);
});

test('every spoken left or right position matches the delivery column relative to books', () => {
  const config = loadConfig('listenDelivery', 'p05');
  const scene = lesson.scenes.find(scene => scene.key === 'p05');
  for (const [index, level] of config.levels.entries()) {
    const columns = new Map(level.drop);
    for (const [orderIndex, [card, station]] of level.orders.entries()) {
      const [pickup, side] = config.cues[index].steps.slice(orderIndex * 2, orderIndex * 2 + 2);
      assert.equal(pickup, card === 'picture-card' ? 'pick-picture' : 'pick-seat');
      const isLeft = columns.get(station) < columns.get('books-dock');
      assert.equal(side, isLeft ? 'to-left' : 'to-right');
      const line = Number(scene.gameAudio[side].split('-').at(-1));
      assert.match(scene.script[line - 1].say, isLeft ? /书架的左边/ : /书架的右边/);
    }
  }
});

test('stock pilots complete all six levels twice from fresh worlds', () => {
  const ignore = () => {};
  for (const config of [loadConfig('windCourier', 'p03'), loadConfig('listenDelivery', 'p05')]) {
    const { mechanic, levels } = config;
    for (const level of levels) {
      for (let run = 0; run < 2; run++) {
        const world = mechanic.reset(level);
        let awards = 0;
        const feedback = {
          move: ignore, jump: ignore, drop: ignore, fx: ignore,
          award: () => { awards++; }, lost: () => assert.fail('unexpected pilot miss'),
        };
        const dt = 1 / 60;
        for (let frame = 0; frame < 9000 && awards < mechanic.goal(level); frame++) {
          mechanic.update(world, level, mechanic.pilot(world, level, dt), dt, feedback);
        }
        assert.equal(awards, mechanic.goal(level));
      }
    }
  }
});

test('unmarked quiz chart uses twelve desks and each tested cue identifies its marked option', () => {
  const readChart = name => fs.readFileSync(path.join(source, 'asset-source', name + '.svg'), 'utf8');
  const quiz = lesson.scenes.find(scene => scene.key === 'p07');
  const chart = readChart('quiz-seat-grid');
  assert.equal((chart.match(/width="100" height="60"/g) || []).length, 12);
  assert.doesNotMatch(chart, /fill="#f6b33c"|stroke="#d96830"/);
  const targets = [
    ['seat', /从窗边数.*第二张/, 279],
    ['repair', /从门边数第二张/, 408],
  ];
  for (const [id, wording, markerX] of targets) {
    const item = quiz.questions.find(item => item.id === id);
    assert.match(item.question, wording);
    assert.equal(item.visual.image, 'quiz-seat-grid');
    const option = item.options[item.answer[0]].visual.image;
    assert.match(readChart(option), new RegExp('x="' + markerX + '" y="125" width="114"'));
  }
});
