import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
test('both approved game models complete all three levels twice via stock physics and pilot', () => {
  for (const [template, page, expected] of [
    ['magnetMarbles', 'room-match', [2, 2, 3]],
    ['sortingDepot', 'closet', [2, 2, 3]],
  ]) {
    const context = vm.createContext({K: {ready() {}, game(game) { this.current = game; }}});
    const run = (code) => vm.runInContext(code, context);
    const kit = '../../../kit/game_templates/';
    run(read(kit + 'classic.js'));
    run('Classic.create = (config, mechanics) => ({config, mechanics, draw() {}})');
    run(read(kit + template + '.js'));
    run(read('../pages/' + page + '.js'));
    const result = JSON.parse(run(`JSON.stringify((() => {
      const {config, mechanics} = K.current;
      config.levels.forEach(mechanics.validate);
      return [0, 1].map(() => config.levels.map(level => {
        const world = mechanics.reset(level);
        let hits = 0, misses = 0;
        const feedback = {move(){}, jump(){}, fx(){}, drop(){}, resetCheckpoint(){},
          award(){hits++;}, lost(){misses++;}};
        for (let i=0; i<5000 && hits<mechanics.goal(level); i++) {
          mechanics.update(world, level, mechanics.pilot(world, level, 1/60), 1/60, feedback);
        }
        return {hits, misses};
      }));
    })())`));
    assert.deepEqual(result, [expected, expected].map(pass => pass.map(hits => ({hits, misses: 0}))));
  }
});

test('picture answers name the correct objects under the stated rule', () => {
  const lesson = JSON.parse(read('../lesson.json'));
  const questions = lesson.scenes.find(scene => scene.type === 'quiz').questions;
  const expected = ['shirt','shirt','book','butterfly','turtle','ball'];
  assert.deepEqual(questions.map(q => q.options[q.answer[0]].visual.image), expected);
  assert.equal(questions[0].visual.image, 'groups-right');
  assert.equal(questions[1].visual.image, 'groups-wrong');
  const code = read('../pictograms.py');
  assert.match(code, /board\('groups-right',\[\['book','pencil'\],\['shirt','hat'\],\['ball','car'\]\]\)/);
  assert.match(code, /board\('groups-wrong',\[\['book','hat'\],\['shirt','pencil'\],\['ball','car'\]\]\)/);
});
