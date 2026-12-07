const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const lessonDir = path.join(__dirname, '..');
const lesson = JSON.parse(fs.readFileSync(path.join(lessonDir, 'lesson.json'), 'utf8'));
const catalog = JSON.parse(fs.readFileSync(
  path.join(lessonDir, '..', '..', 'kit', 'game_templates', 'catalog.json'), 'utf8'));

function currentGame(page, template) {
  const entryPoint = 'K.gameTemplates.' + template;
  assert.ok(catalog.templates.some(game => game.status === '可用' &&
    game.versions.some(version => version.entryPoint === entryPoint && version.status === '可用')));
  let value;
  vm.runInNewContext(fs.readFileSync(path.join(lessonDir, 'pages', page + '.js'), 'utf8'), {
    document: { baseURI: "https://fixture.example/" },
    URL,
    K: {
      ready() {},
      game(config) { value = config; },
      gameTemplates: { [template]: config => ({ config, draw() {} }) }
    }
  });
  value = value.config;
  const scene = lesson.scenes.find(item => item.page === page);
  assert.equal(scene.gameAudioVersion, 2);
  assert.ok(value.voiceLead && value.stepVoiceLead);
  function recording(cue) {
    const ref = scene.gameAudio[cue];
    assert.ok(ref?.startsWith(scene.key + '-'));
    const say = scene.script[Number(ref.slice(scene.key.length + 1)) - 1]?.say;
    assert.ok(say, 'Every configured cue references a real teacher line');
    return say;
  }
  for (const cues of value.cues) {
    for (const cue of [cues.goal, cues.hint, cues.hint2, cues.praise, ...cues.steps]) recording(cue);
  }
  for (const image of Object.values(value.art.icons)) {
    const key = /^__IMG:([a-z-]+)__$/.exec(image)?.[1];
    assert.ok(lesson.images[key] && fs.existsSync(path.join(lessonDir, lesson.images[key].file)));
  }
  return { config: value, recording };
}

test('each timed bubble round requires the physical item named in the saved cue', () => {
  const names = {
    eraser: '橡皮', ruler: '尺子', notebook: '作业本',
    pencil: '铅笔', pencilcase: '笔袋', sharpener: '转笔刀'
  };
  const { config, recording } = currentGame('tool-rescue', 'wordBubbles');
  assert.equal(config.levels.map(level => level.rounds.length).join(), '2,2,3');
  config.levels.forEach((level, i) => {
    level.rounds.forEach(({ cards, target }, j) => {
      assert.equal(cards.filter(card => card === target).length, 1);
      assert.equal(config.cues[i].steps[j], target);
      assert.ok(recording(target).includes(names[target]));
    });
  });
});

test('each truck order uses the work picture that matches the selected tool', () => {
  const taskByTool = {
    ruler: 'task-line',
    eraser: 'task-erase',
    pencilcase: 'task-pens'
  };
  const { config, recording } = currentGame('sort-the-bag', 'listenDelivery');
  assert.equal(config.levels.map(level => level.orders.length).join(), '1,2,3');
  config.levels.forEach((level, i) => {
    level.orders.forEach(([tool, task], j) => {
      assert.equal(taskByTool[tool], task);
      assert.ok(level.pickup.some(([id]) => id === tool));
      assert.ok(level.drop.some(([id]) => id === task));
      assert.equal(config.cues[i].steps[j * 2], 'take-' + tool);
      assert.equal(config.cues[i].steps[j * 2 + 1], 'give-' + tool);
      assert.doesNotMatch(recording('take-' + tool), /尺子|橡皮|笔袋/u);
    });
  });
});

for (const [page, template] of [['tool-rescue', 'wordBubbles'], ['sort-the-bag', 'listenDelivery']]) {
  test(`${page}: the enlarged teacher result mirrors the drawn item and clears on handoff`, () => {
    const baseURI = 'https://fixture.example/';
    const nodes = [];
    let activity;
    let drawn = [];
    const board = {left: 110, right: 322, top: 75, bottom: 194, width: 212, height: 119};
    vm.runInNewContext(fs.readFileSync(path.join(lessonDir, 'pages', page + '.js'), 'utf8'), {
      document: {
        baseURI,
        createElement() { return {style: {}, dataset: {}, setAttribute() {}}; },
        body: {append(node) { nodes.push(node); }}
      },
      URL,
      innerWidth: 449,
      innerHeight: 246,
      DOMPoint: class { constructor(x, y) { Object.assign(this, {x, y}); } },
      K: {
        ready() {},
        game(config) { activity = config; },
        gameTemplates: { [template]: config => ({ config, draw(_game, context) {
          for (const {id, x, width} of drawn) {
            context.drawImage({src: new URL(config.art.icons[id], baseURI).href}, x, 330, width, width);
          }
        } }) }
      }
    });
    const context = {drawImage() {}, getTransform: () => ({transformPoint: point => point})};
    const game = {
      state: 'between', auto: true, autoLoop: true, level: 0, data: {w: {}},
      canvas: {width: 1280, height: 720, getBoundingClientRect: () => board},
    };
    const card = () => nodes.find(node => node.id === 'schoolbag-view-demo-result');
    const original = id => page === 'tool-rescue' ? {caught: {token: id}} : {carried: id};
    const actualDraw = id => page === 'tool-rescue'
      ? {id, x: 470, width: 34} : {id, x: 1105, width: 69};
    const choice = id => ({id, x: 470, width: 83});

    drawn = [choice('ruler')];
    activity.draw(game, context);
    assert.equal(card(), undefined);
    game.data.w = original('ruler');
    activity.draw(game, context);
    assert.equal(card(), undefined, 'a visible option is not the result');
    drawn.push(actualDraw('ruler'));
    activity.draw(game, context);
    assert.equal(card().dataset.icon, 'ruler');
    assert.equal(card().hidden, false);
    assert.equal(card().style.width, '49px');
    assert.ok(parseInt(card().style.left, 10) > board.right);

    game.data.w = original('eraser');
    activity.draw(game, context);
    assert.equal(card().hidden, true, 'authoring state did not match a drawn result');
    drawn = [choice('ruler'), actualDraw('eraser')];
    activity.draw(game, context);
    assert.equal(card().dataset.icon, 'eraser');
    assert.equal(card().src, activity.config.art.icons.eraser);
    assert.equal(card().hidden, false);

    game.auto = false;
    game.autoLoop = false;
    game.state = 'play';
    activity.draw(game, context);
    assert.equal(card().hidden, true);
    game.auto = true;
    game.autoLoop = true;
    game.state = 'between';
    game.data.w = {};
    activity.draw(game, context);
    assert.equal(card().hidden, true);
  });
}
