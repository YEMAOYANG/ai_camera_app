import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const raw = read('lesson.json');
const lesson = JSON.parse(raw);
const map = JSON.parse(read('phonics-cue-bindings.json'));
const authoredActions = Object.fromEntries(lesson.scenes.flatMap(({ key, script = [] }) =>
  script.map((row, i) => [key + '-' + (i + 1), row.say])));

test('phoneme exemplars and the natural context stay separately bound and unsupplied', () => {
  assert.equal(map.lessonSha256, createHash('sha256').update(raw).digest('hex'));
  assert.equal(map.formalUseAllowed, false);
  const cues = Object.entries(map.mustExcludeFromGenericTeacherTts);
  assert.equal(cues.length, 13);
  assert.equal(new Set(cues.map(([, cue]) => cue.cueId)).size, 13);
  for (const [action, cue] of cues) {
    assert.equal(cue.status, 'recording_unbound');
    assert.equal(authoredActions[action], cue.symbol);
  }
});

test('both approved games reference the authored cues and correct answer sets', () => {
  for (const scene of lesson.scenes.filter(x => x.type === 'interactive')) {
    let selected;
    const K = {
      ready() {},
      game(config) { selected = config; },
      gameTemplates: { wordBubbles: config => config, magnetMarbles: config => config },
    };
    runInNewContext(read('pages/' + scene.page + '.js'), { K });
    assert.equal(selected.levels.length, 3);
    for (const [i, level] of selected.levels.entries()) {
      const cue = selected.cues[i];
      for (const id of [cue.goal, ...(cue.steps ?? []), cue.hint, cue.hint2, cue.praise]) {
        assert.ok(authoredActions[scene.gameAudio[id]], id);
      }
      for (const { target, cards } of level.rounds ?? []) {
        assert.ok(cards.includes(target) && new Set(cards).size === cards.length);
        assert.equal(map.mustExcludeFromGenericTeacherTts[scene.gameAudio[target]].cueId, target);
      }
      for (const item of level.queue ?? []) {
        const match = level.pairs.find(([initial]) => initial === item);
        assert.ok(level.targets.some(({ value }) => value === match[1]));
      }
    }
  }
});
