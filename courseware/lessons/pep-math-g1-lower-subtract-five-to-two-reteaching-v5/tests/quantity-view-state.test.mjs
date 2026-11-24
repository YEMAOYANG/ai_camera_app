import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
function load(page, template) {
  let options;
  const K = { ready() {}, $() { return { style: {}, addEventListener() {} }; },
    draw: { rr() {} }, game(value) { options = value; } };
  const context = vm.createContext({ K, Image: class {}, capture: (config, rules) => ({ config, rules }) });
  vm.runInContext(read('../../../kit/game_templates/classic.js') + '\nClassic.create=capture;', context);
  vm.runInContext(read('../../../kit/game_templates/' + template + '.js'), context);
  vm.runInContext(read('../pages/' + page + '.js'), context);
  return { context, ...options };
}
function feedback(game) {
  return { hits: 0, misses: 0, move() {}, drop() {}, jump() {}, fx() {}, resetCheckpoint() {},
    award() { this.hits++; game.data.progress++; }, lost() { this.misses++; } };
}

test('aim quantity follows the actual aim, including a wrong candidate, without precomputing the answer', () => {
  const spec = load('choose-the-missing-part', 'magnetMarbles');
  const level = spec.config.levels[0], world = spec.rules.reset(level);
  const game = { auto: false, state: 'play', data: { level, w: world, progress: 0 } };
  const view = spec.context.marbleQuantityView(game);
  assert.equal(view.panels[0].n, 11);
  assert.equal(view.panels[0].k, 2);
  assert.equal(view.panels[1].n, 8); // Initial vertical aim points to the wrong middle target.
  assert.equal(view.panels[0].mode, 'whole');
  assert.equal(spec.context.marbleQuantityView(game, null, { teacher: true, teacherX: 422 }).panels[1].n, 8);
  game.data.progress = 1;
  assert.equal(spec.context.marbleQuantityView(game).panels[0].mode, 'whole');
});

test('a marble result needs a real accepted hit and disappears with a fresh handoff world', () => {
  const spec = load('choose-the-missing-part', 'magnetMarbles');
  const level = spec.config.levels[0], world = spec.rules.reset(level);
  const game = { auto: true, state: 'between', data: { level, w: world, progress: 0 } };
  const f = feedback(game), dt = 1 / 60;
  for (let i = 0; i < 3600 && !f.hits; i++) {
    spec.rules.update(world, level, spec.rules.pilot(world, level, dt), dt, f);
  }
  assert.equal(f.hits, 1);
  assert.equal(world.locked.used, true);
  const result = spec.context.marbleQuantityView(game).panels[0];
  assert.deepEqual([result.mode, result.n, result.k, result.r], ['joined', 11, 2, 9]);
  game.data = { level, w: spec.rules.reset(level), progress: 0 };
  assert.equal(spec.context.marbleQuantityView(game).panels[0].mode, 'whole');
});

test('card views keep subtraction unresolved until the actual board loses a matched card', () => {
  const spec = load('pair-the-trays', 'fallingTiles');
  const level = spec.config.levels[0], world = spec.rules.reset(level);
  const game = { auto: false, state: 'play', data: { level, w: world, progress: 0 } };
  const initial = spec.context.pairQuantityView(game);
  assert.deepEqual(Array.from(initial.panels, p => [p.n, p.k, p.result]), [[12, 3, undefined], [11, 3, undefined]]);
  const f = feedback(game), dt = 1 / 60;
  for (let i = 0; i < 3600 && !f.hits; i++) {
    spec.rules.update(world, level, spec.rules.pilot(world, level, dt), dt, f);
  }
  assert.equal(f.hits, 1);
  const accepted = spec.context.pairQuantityView(game, initial.history);
  assert.deepEqual(Array.from(accepted.history.pair), ['12-3', '11-2']);
  assert.deepEqual(Array.from(accepted.panels, p => p.result), [9, 9]);
  game.data = { level, w: spec.rules.reset(level), progress: 0 };
  const handoff = spec.context.pairQuantityView(game, accepted.history);
  assert.equal(handoff.history.pair, null);
  assert.ok(handoff.panels.every(p => p.result === undefined));
});

test('a real wrong drop never creates an accepted pair or a solved quantity', () => {
  const spec = load('pair-the-trays', 'fallingTiles');
  const level = spec.config.levels[0], world = spec.rules.reset(level);
  const game = { auto: false, state: 'play', data: { level, w: world, progress: 0 } };
  const initial = spec.context.pairQuantityView(game), f = feedback(game);
  spec.rules.update(world, level, { held: () => false, press: key => key === 'action' }, 1 / 60, f);
  assert.equal(f.misses, 1);
  const wrong = spec.context.pairQuantityView(game, initial.history);
  assert.equal(wrong.history.pair, null);
  assert.ok(wrong.panels.every(p => p.result === undefined));
});
