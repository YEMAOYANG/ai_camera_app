import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = new URL('../', import.meta.url);
const kit = new URL('../../kit/game_templates/', source);
const read = (name, root = source) => readFileSync(new URL(name, root), 'utf8');
const lesson = JSON.parse(read('lesson.json'));

function loadGame(page, template) {
  let config;
  let registered;
  const K = { ready() {}, game(game) { registered = game; } };
  const context = vm.createContext({ K, Image: class {}, capture: value => { config = value; } });
  vm.runInContext(read('classic.js', kit), context);
  vm.runInContext(`
    const instantiate = Classic.create;
    Classic.create = (options, implementation) => {
      capture(options);
      return instantiate(options, implementation);
    };
  `, context);
  vm.runInContext(read(template + '.js', kit), context);
  vm.runInContext(read('pages/' + page + '.js'), context);
  assert.ok(registered?.demoOnce);
  return { config, scene: lesson.scenes.find(scene => scene.key === page) };
}

function checkCues(config, scene) {
  for (const row of config.cues) {
    for (const id of [row.goal, ...row.steps, row.hint, row.hint2, row.praise]) {
      const cue = scene.gameAudio[id];
      assert.ok(cue?.startsWith(scene.key + '-'), id);
      const index = Number(cue.slice(scene.key.length + 1)) - 1;
      assert.ok(scene.script[index].say, id);
    }
  }
}

test('拼读轨道只组合本课音节，实际模板校验路径、两点和独立韵母', () => {
  const { config, scene } = loadGame('blend-track', 'slideMerge');
  assert.equal(config.levels.length, 4);
  const spell = token => lesson.images[token].glyph.groups[0].cells[0].glyph;
  const examples = new Map();
  for (const [i, level] of config.levels.entries()) {
    assert.deepEqual(Array.from(config.cues[i].steps), Array.from(level.targets));
    for (const [initial, final, result] of level.pairs) {
      examples.set(spell(initial) + '+' + spell(final), spell(result));
    }
  }
  assert.deepEqual(Object.fromEntries(examples),
    { 'x+ié': 'xié', 'j+üé': 'jué', 'l+üè': 'lüè', 'q+iē': 'qiē' });
  assert.equal(config.levels.at(-1).targets.length, 2);
  checkCues(config, scene);
});

test('听音图卡的每个目标有独立图片定义和待录台词', () => {
  const { config, scene } = loadGame('rhythm-bubble', 'wordBubbles');
  assert.equal(config.levels.length, 3);
  for (const [i, level] of config.levels.entries()) {
    assert.deepEqual(Array.from(config.cues[i].steps), Array.from(level.rounds, turn => turn.target));
    for (const turn of level.rounds) {
      for (const key of turn.cards) {
        assert.equal(config.art.icons[key], '__IMG:' + key + '__');
        assert.equal(lesson.images[key].file, 'assets/' + key + '.png');
      }
    }
  }
  checkCues(config, scene);
});
