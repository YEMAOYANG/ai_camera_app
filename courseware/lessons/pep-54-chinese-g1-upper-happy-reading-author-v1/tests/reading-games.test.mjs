import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = new URL('../', import.meta.url);
const kit = new URL('../../kit/game_templates/', source);
const lesson = JSON.parse(readFileSync(new URL('lesson.json', source), 'utf8'));

function loadGame(page, template) {
  let config;
  let registered;
  const K = {
    gameTemplates: {},
    ready() {},
    game(value) { registered = value; },
  };
  const context = vm.createContext({ K, Image: class {}, capture: options => { config = options; } });
  vm.runInContext(readFileSync(new URL('classic.js', kit), 'utf8'), context);
  vm.runInContext(`
    const originalCreate = Classic.create;
    Classic.create = (options, implementation) => {
      capture(options);
      return originalCreate(options, implementation);
    };
  `, context);
  vm.runInContext(readFileSync(new URL(template + '.js', kit), 'utf8'), context);
  vm.runInContext(readFileSync(new URL('pages/' + page + '.js', source), 'utf8'), context);
  assert.ok(registered);
  assert.equal(config.levels.length, 3);
  return { config, scene: lesson.scenes.find(item => item.key === page) };
}

function checkCues(config, scene) {
  assert.equal(config.voiceLead && config.stepVoiceLead, true);
  for (const cue of config.cues) {
    for (const reference of [cue.goal, ...cue.steps, cue.hint, cue.hint2, cue.praise]) {
      const line = scene.gameAudio[reference];
      assert.ok(line?.startsWith(scene.key + '-'), reference);
      const index = Number(line.slice(scene.key.length + 1));
      assert.ok(scene.script[index - 1].say, reference);
    }
  }
}

test('听音图卡第一关可示范且所有可操作目标图都绑定待录台词', () => {
  const { config, scene } = loadGame('choose-reading-picture', 'wordBubbles');
  checkCues(config, scene);
  for (const [i, level] of config.levels.entries()) {
    for (const [j, round] of level.rounds.entries()) {
      assert.equal(config.cues[i].steps[j], round.target);
      assert.equal(config.cues[i].steps.length, level.rounds.length);
      for (const key of round.cards) {
        assert.ok(lesson.images[key]);
        assert.equal(config.art.icons[key], '__IMG:' + key + '__');
      }
    }
  }
});

test('迷宫每关按故事先后可通关，最后两关不用画面位置猜顺序', () => {
  const { config, scene } = loadGame('retell-picture-order', 'bubbleMaze');
  checkCues(config, scene);
  const cues = { A: 'first-event', B: 'next-event', C: 'last-event' };
  for (const [i, level] of config.levels.entries()) {
    const expected = Array.from(level.route, key => cues[key]).concat('drive-exit');
    assert.deepEqual(Array.from(config.cues[i].steps), expected);
    assert.equal(level.listenOnly, true);
  }
  assert.notEqual(config.levels[1].map.join('').indexOf('A'), config.levels[2].map.join('').indexOf('A'));
});
