import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const lesson = JSON.parse(readFileSync(new URL('../lesson.json', import.meta.url), 'utf8'));
const load = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

function configuredGame(sceneId, template) {
  const scene = lesson.scenes.find((item) => item.key === sceneId);
  let spec;
  const sandbox = vm.createContext({
    K: {ready() {}, $() {return {addEventListener() {}};}, gameTemplates: {}, game(config) {spec = config;}},
    Classic: {
      validToken: (value) => typeof value === 'string' && /^[a-z][a-z-]*$/.test(value),
      create(config, mechanic) {
        config.levels.forEach(mechanic.validate);
        return config;
      },
    },
  });
  vm.runInContext(load('../../../kit/game_templates/' + template + '.js'), sandbox);
  vm.runInContext(load('../pages/' + scene.page + '.js'), sandbox);
  assert.ok(spec);
  return {scene, spec};
}

test('spring through winter art drives only the corresponding season docks', () => {
  const {scene, spec} = configuredGame('p06', 'sortingDepot');
  const expected = {shoot: 'spring', lotus: 'summer', grain: 'autumn', snowman: 'winter'};
  assert.deepEqual(Array.from(spec.levels, (level) => level.items.length), [2, 3, 4]);
  for (const level of spec.levels) {
    for (const item of level.items) assert.equal(item.group, expected[item.token]);
    for (const dock of level.docks) assert.equal(dock.sample, dock.group);
  }
  assert.equal(spec.voiceLead, true);
  for (const cue of spec.cues) for (const key of Object.values(cue)) assert.ok(scene.gameAudio[key]);
});

test('listener dispatch preserves both text-grounded pairs and every audio step', () => {
  const {scene, spec} = configuredGame('p07', 'listenDelivery');
  assert.equal(spec.voiceLead, true);
  assert.equal(spec.stepVoiceLead, true);
  const order = {
    shoot: {listener:'bird', pick:'mail-pick-spring', send:'mail-send-bird'},
    lotus: {listener:'frog', pick:'mail-pick-summer', send:'mail-send-frog'},
  };
  assert.deepEqual(Array.from(spec.levels, (level) => level.lanes.length), [1, 2, 3]);
  for (const [index, level] of spec.levels.entries()) {
    const actual = Array.from(level.orders).flatMap(([item, recipient]) => {
      const rule = order[item];
      assert.equal(recipient, rule.listener);
      return [rule.pick, rule.send];
    });
    assert.deepEqual(Array.from(spec.cues[index].steps), actual);
    for (const key of actual) {
      const number = Number(scene.gameAudio[key].split('-').at(-1));
      assert.ok(scene.script[number - 1]?.say);
    }
  }
});
