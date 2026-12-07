import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';

const lesson = JSON.parse(readFileSync(new URL('../lesson.json', import.meta.url), 'utf8'));
const scene = (key) => lesson.scenes.find((item) => item.key === key);

test('runtime-only instructions and success remarks stay with their games', () => {
  const gameplayCues = {
    p08: ['tool-hint', 'tool-help', 'tool-praise'],
    p10: ['bridge-help', 'bridge-praise'],
  };
  for (const [key, cues] of Object.entries(gameplayCues)) {
    const game = scene(key);
    assert.equal(game.gameAudioVersion, 2);
    for (const cue of cues) {
      const id = game.gameAudio[cue];
      assert.ok(id.startsWith(key + '-'));
      const line = game.script[Number(id.split('-').at(-1)) - 1];
      assert.ok(line.say);
      for (const source of [scene('p07'), scene('p09')]) {
        assert.ok(!source.script.some((beat) => beat.say === line.say));
      }
    }
  }
});

test('teaching requests the held result before commenting, then hands off from level one', () => {
  for (const key of ['p08', 'p10']) {
    const actions = scene(key).script;
    const resume = actions.findIndex((step) => step.waitForDemoResult);
    const handoff = actions.findIndex((step) => step.setState?.demo === false);
    assert.ok(resume > 0 && handoff > resume);
    assert.deepEqual(actions[resume].setState, {pause:false});
    assert.ok(actions[resume + 1].say);
    assert.deepEqual(actions[handoff].setState, {demo:false, level:1, pause:false});
  }
});
