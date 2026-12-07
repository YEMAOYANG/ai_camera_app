import assert from 'node:assert/strict';
import fs from 'node:fs';
import {test} from 'node:test';
import vm from 'node:vm';

const read = file => fs.readFileSync(new URL(file, import.meta.url), 'utf8');
const lesson = JSON.parse(read('../lesson.json'));
const catalog = JSON.parse(read('../../../kit/game_templates/catalog.json'));

function scenario(page, template) {
  const registered = catalog.templates.find(row => row.id === template);
  assert.ok(registered.versions.some(version => version.status === '可用' && version.ownerApprovedOn));
  let found;
  const K = {gameTemplates: {}, ready() {}, game() {}};
  const Classic = {
    validToken: token => /^[\w-]+$/.test(token),
    create(config, mechanic) {
      found = config;
      config.levels.forEach((level, index) => mechanic.validate(level, index));
      return {draw() {}};
    },
  };
  const context = vm.createContext({K, Classic});
  vm.runInContext(read(`../../../kit/game_templates/${template}.js`), context);
  vm.runInContext(read(`../pages/${page}.js`), context);
  assert.equal(found?.levels.length, 3);
  return JSON.parse(JSON.stringify(found));
}

test('听身体部位决定动作图，每关目标都有角色录音和正式图', () => {
  const config = scenario('listen-body', 'wordBubbles');
  const page = lesson.scenes.find(scene => scene.page === 'listen-body');
  const targets = new Set();
  for (const [i, level] of config.levels.entries()) {
    for (const [r, round] of level.rounds.entries()) {
      targets.add(round.target);
      const cue = config.cues[i].steps[r];
      assert.equal(cue, 'body-' + round.target);
      assert.ok(page.gameAudio[cue]);
      const key = config.art.icons[round.target].match(/^__IMG:(.+)__$/)[1];
      assert.ok(lesson.images[key]);
    }
  }
  assert.deepEqual([...targets].sort(), ['ear', 'eye', 'foot', 'hand', 'mouth']);
});

test('姿势图按课文从站、坐到行、卧，逐次延长路线', () => {
  const config = scenario('pose-route', 'bubbleMaze');
  assert.deepEqual(config.levels.map(level => level.route), [['A', 'B'], ['A', 'B', 'C'], ['A', 'B', 'C', 'D']]);
  const cues = config.cues.at(-1).steps;
  assert.deepEqual(cues, ['pose-stand', 'pose-sit', 'pose-walk', 'pose-lie', 'pose-exit']);
});

test('四个字的笔画按教材安排，横折在同一条轨迹', () => {
  const spec = JSON.parse(read('../diagrams/stroke-spec.json'));
  assert.deepEqual(Object.values(spec.formStrokePaths).map(strokes => strokes.length), [3, 5, 6, 4]);
  assert.equal(spec.quizStrokePaths['fold-continuous'].length, 1);
  assert.equal(spec.quizStrokePaths['fold-break'].length, 2);
});
