import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const raw = read('lesson.json');
const lesson = JSON.parse(raw);
const bindings = JSON.parse(read('phonics-cue-bindings.json'));

test('every isolated vowel action is pinned separately from ordinary narration', () => {
  assert.equal(bindings.lessonSha256, createHash('sha256').update(raw).digest('hex'));
  const isolated = Object.entries(bindings.mustExcludeFromGenericTeacherTts);
  assert.equal(isolated.length, 15);
  assert.equal(new Set(isolated.map(([, cue]) => cue)).size, 15);
  const actionText = new Map(lesson.scenes.flatMap(({ key, script = [] }) =>
    script.map((row, i) => [key + '-' + (i + 1), row.say])));
  for (const [id] of isolated) assert.match(actionText.get(id), /^[ɑoeāáǎàōóǒòēéěè]$/u);
  const ordinary = [...actionText].filter(([id, line]) => line && !bindings.mustExcludeFromGenericTeacherTts[id]);
  for (const [, line] of ordinary) assert.doesNotMatch(line, /[ɑāáǎàōóǒòēéěè]/u);
});

test('approved games have a recording action for each cue and meaningful distractors', () => {
  const games = lesson.scenes.filter(scene => scene.type === 'interactive');
  for (const scene of games) {
    let selected;
    const K = {
      ready() {},
      game(config) { selected = config; },
      gameTemplates: {
        wordBubbles: config => config,
        listenDelivery: config => config,
      },
    };
    const source = read('pages/' + scene.page + '.js');
    runInNewContext(source, { K });
    assert.equal(selected.levels.length, 3);
    assert.equal(selected.voiceLead && selected.stepVoiceLead, true);
    for (const [index, cue] of selected.cues.entries()) {
      for (const id of [cue.goal, ...cue.steps, cue.hint, cue.hint2, cue.praise]) {
        assert.ok(scene.gameAudio[id], id);
      }
      const level = selected.levels[index];
      if (level.rounds) {
        for (const { target, cards } of level.rounds) {
          assert.ok(cards.includes(target));
          assert.equal(cards.length, new Set(cards).size);
        }
      } else {
        assert.equal(cue.steps.length, 2 * level.orders.length);
      }
    }
    for (const [, image] of source.matchAll(/__IMG:([^_]+)__/g)) assert.ok(lesson.images[image]);
  }
});
