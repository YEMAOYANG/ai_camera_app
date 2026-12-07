import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const source = read('lesson.json');
const lesson = JSON.parse(source);
const plan = JSON.parse(read('phonics-cue-bindings.json'));
const actions = Object.fromEntries(lesson.scenes.flatMap(({ key, script = [] }) =>
  script.map((step, index) => [key + '-' + (index + 1), step.say])));

test('13 exact phoneme actions stay outside ordinary teacher voice', () => {
  assert.equal(plan.lessonSha256, createHash('sha256').update(source).digest('hex'));
  assert.equal(plan.formalUseAllowed, false);
  const cues = Object.entries(plan.mustExcludeFromGenericTeacherTts);
  assert.equal(cues.length, 13);
  for (const [action, cue] of cues) {
    assert.equal(cue.status, 'recording_unbound');
    assert.equal(actions[action], cue.symbol);
  }
});

test('the two approved templates use their exact recording and matching rules', () => {
  for (const scene of lesson.scenes.filter(x => x.type === 'interactive')) {
    let config;
    const K = {
      ready() {},
      game(value) { config = value; },
      gameTemplates: { wordBubbles: x => x, magnetMarbles: x => x },
    };
    runInNewContext(read('pages/' + scene.page + '.js'), { K });
    assert.equal(config.levels.length, 3);
    for (const [index, level] of config.levels.entries()) {
      const cue = config.cues[index];
      for (const id of [cue.goal, ...(cue.steps ?? []), cue.hint, cue.hint2, cue.praise]) {
        assert.ok(actions[scene.gameAudio[id]], id);
      }
      for (const { target, cards } of level.rounds ?? []) {
        assert.ok(cards.includes(target) && new Set(cards).size === cards.length);
        assert.equal(plan.mustExcludeFromGenericTeacherTts[scene.gameAudio[target]].cueId, target);
      }
      for (const token of level.queue ?? []) {
        const result = level.pairs.find(([value]) => value === token)[1];
        assert.ok(level.targets.some(({ value }) => value === result));
      }
    }
  }
});
