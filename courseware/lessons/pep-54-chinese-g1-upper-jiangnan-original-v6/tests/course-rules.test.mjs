import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import vm from 'node:vm';

const source = new URL('../', import.meta.url);
const kit = new URL('../../../kit/game_templates/', import.meta.url);
const lesson = JSON.parse(readFileSync(new URL('lesson.json', source), 'utf8'));

function loadGame(file, engine, getRecipe = false) {
  const scene = lesson.scenes.find(scene => scene.page === file);
  assert.ok(scene);
  const context = vm.createContext({
    Image: class {},
    K: {game(result) { context.result = result; }, ready() {}},
  });
  for (const name of ['classic.js', engine + '.js']) {
    vm.runInContext(readFileSync(new URL(name, kit), 'utf8'), context);
  }
  vm.runInContext(readFileSync(new URL(`pages/${file}.js`, source), 'utf8'), context);
  if (getRecipe) return {config: vm.runInContext('config', context), scene};
  return context.result;
}

test('the exact shared engines validate the six successive game levels', () => {
  assert.equal(loadGame('word-pictures', 'wordBubbles').levels, 3);
  assert.equal(loadGame('fish-directions', 'bubbleMaze').levels, 3);
});

test('the direction labels mean actual location around the fixed center', () => {
  const {config} = loadGame('fish-directions', 'bubbleMaze', true);
  const points = {A: [6, 3], B: [2, 3], C: [4, 5], D: [4, 1]};
  for (const level of config.levels) {
    assert.equal(level.map[3][4], '#');
    for (const key of level.route) {
      const [x, y] = points[key];
      assert.equal(level.map[y][x], key);
    }
  }
});

test('every game goal, step, hint and praise resolves to recorded dialogue', () => {
  for (const [name, engine] of [['fish-directions','bubbleMaze'], ['word-pictures','wordBubbles']]) {
    const {config,scene} = loadGame(name,engine,true);
    assert.equal(config.voiceLead,true);
    assert.equal(config.stepVoiceLead,true);
    for (const c of config.cues) for (const key of [c.goal,c.hint,c.hint2,c.praise,...c.steps]) {
      const action = scene.gameAudio[key];
      assert.ok(action, key);
      const ordinal = Number(action.slice(scene.key.length + 1));
      assert.ok(scene.script[ordinal - 1]?.say, action);
    }
  }
});
