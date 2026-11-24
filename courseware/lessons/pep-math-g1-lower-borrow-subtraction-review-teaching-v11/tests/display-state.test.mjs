import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const require = createRequire(new URL('../../../../student-web/package.json', import.meta.url));
const { JSDOM } = require('jsdom');
const read = name => readFileSync(new URL(name, import.meta.url), 'utf8');
const dt = 1 / 60;

function fixture(page, template) {
  const dom = new JSDOM(read('../pages/' + page + '.html') + `
    <div id="ready" class="gone"><img class="pic"></div>
    <div id="finish" class="gone"></div><div id="gcard" class="gone"></div>
    <button data-arc-input="action"></button><button data-arc-input="down"></button>`,
  { runScripts: 'outside-only' });
  const scope = dom.getInternalVMContext();
  const { document } = dom.window;
  const board = { left: 118, top: 36.375, width: 212, height: 119.25 };
  Object.defineProperties(dom.window, { innerWidth: { value: 448 }, innerHeight: { value: 192 } });
  let options;
  const game = value => { options = value; };
  game.current = { follow() {} };
  scope.K = {
    ready() {}, game, draw: { rr() {} },
    $(selector) { return document.querySelector(selector); },
    $$(selector) { return document.querySelectorAll(selector); },
    stage() { return { getBoundingClientRect: () => board }; },
    onState() {},
  };
  scope.capture = (config, rules) => ({ config, rules });
  vm.runInContext(read('../../../kit/game_templates/classic.js') + '\nClassic.create = capture;', scope);
  vm.runInContext(read('../../../kit/game_templates/' + template + '.js'), scope);
  vm.runInContext(read('../pages/' + page + '.js'), scope);
  const state = { auto: true, state: 'play', level: 0, data: {} };
  const reset = index => {
    const level = options.config.levels[index];
    options.rules.validate(level, index);
    state.level = index;
    state.state = 'play';
    state.data = { level, w: options.rules.reset(level, index), progress: 0 };
    options.drawTop(state, {});
  };
  const feedback = {
    move() {}, drop() {}, jump() {}, fx() {}, resetCheckpoint() {},
    lost() {},
    award() { state.data.progress++; state.state = 'between'; },
  };
  const firstAction = () => {
    for (let frame = 0; frame < 14400 && state.data.progress === 0; frame++) {
      const { w, level } = state.data;
      options.rules.update(w, level, options.rules.pilot(w, level, dt), dt, feedback);
    }
    assert.equal(state.data.progress, 1, 'the shared rules must accept exactly one first action');
    options.drawTop(state, {});
  };
  reset(0);
  return { dom, document, options, state, reset, firstAction };
}

test('the hop proof follows the actual landed platform and clears at handoff and each new level', () => {
  const f = fixture('hop-along-the-table', 'platformHop');
  try {
    const proof = f.document.querySelector('#borrow-math-hop-proof');
    assert.equal(proof.hidden, true);
    assert.deepEqual([...f.document.querySelectorAll('.borrow-math-label')].map(x => x.textContent),
      ['12−8', '13−7', '13−8', '14−8', '14−9', '15−8']);
    f.firstAction();
    assert.equal(f.state.data.w.checkpoint[3], '13-8');
    assert.equal(proof.hidden, false);
    assert.equal(proof.getAttribute('src'), '__IMG:hop-proof-13-8__');
    assert.equal(proof.alt, '13减8，剩5张书签');
    f.state.auto = false;
    f.state.data.w.platform = null;
    f.options.drawTop(f.state, {});
    assert.equal(proof.hidden, true, 'the previous proof must leave the next jump visible');
    f.state.data.w.platform = f.state.data.w.checkpoint;
    f.state.data.w.moving = false;
    f.options.drawTop(f.state, {});
    assert.equal(proof.hidden, false, 'the accepted result remains available while standing still');
    f.reset(0);
    assert.equal(proof.hidden, true, 'teacher handoff must not retain the demonstrated result');
    for (const [index, expected] of [[1, '15-8'], [2, '12-3']]) {
      f.reset(index);
      assert.equal(proof.hidden, true, 'the next rule starts with no prior result');
      f.firstAction();
      assert.equal(proof.getAttribute('src'), '__IMG:hop-proof-' + expected + '__');
    }
    f.document.querySelector('#finish').classList.remove('gone');
    f.options.drawTop(f.state, {});
    assert.equal(proof.hidden, true, 'a result panel cannot cover the finish controls');
  } finally { f.dom.window.close(); }
});

test('adjacent low route labels are staggered below their own platform with leader lines', () => {
  const f = fixture('hop-along-the-table', 'platformHop');
  try {
    const labels = [...f.document.querySelectorAll('.borrow-math-label')];
    assert.deepEqual(labels.flatMap((node, i) => node.classList.contains('borrow-math-label-lower') ? [i] : []), [2, 5]);
    assert.equal(f.document.querySelectorAll('#borrow-math-platform-2').length, 1);
    assert.equal(f.document.querySelector('#borrow-math-platform-2').textContent, '13−8');
    for (const index of [2, 5]) {
      const [, y] = f.state.data.level.platforms[index];
      const platformCenter = 36.375 + (y + 13) * 212 / 1280;
      assert.equal(Number.parseFloat(labels[index].style.top), platformCenter + 22);
    }
  } finally { f.dom.window.close(); }
});

test('depot known quantities reveal no answer before a valid park and reset after handoff', () => {
  const f = fixture('move-to-the-right-result', 'sortingDepot');
  try {
    const proof = f.document.querySelector('#borrow-math-parked-proof');
    const problem = f.document.querySelector('#borrow-math-active-task');
    f.state.auto = false;
    f.options.drawTop(f.state, {});
    assert.equal(proof.hidden, true);
    assert.equal(problem.getAttribute('aria-label'), '11−6');
    assert.equal(problem.querySelectorAll('img').length, 6);
    assert.equal(problem.querySelectorAll('#borrow-math-known-0-0').length, 1);
    let misses = 0;
    f.options.rules.update(f.state.data.w, f.state.data.level,
      { held: () => false, press: key => key === 'right' }, dt,
      { move() {}, fx() {}, lost() { misses++; } });
    f.options.drawTop(f.state, {});
    assert.equal(misses, 1);
    assert.equal(proof.hidden, true, 'a rejected dock must not display a solved quantity');
    f.reset(0);
    f.state.auto = true;
    f.firstAction();
    assert.ok(f.state.data.w.state.items[0] < 0);
    assert.ok(f.state.data.w.state.items[1] >= 0);
    assert.equal(proof.hidden, false);
    assert.equal(proof.getAttribute('src'), '__IMG:depot-amount-5__');
    assert.equal(proof.alt, '5张书签');
    f.state.auto = false;
    f.reset(0);
    assert.equal(proof.hidden, true);
    for (const index of [1, 2]) {
      f.reset(index);
      assert.equal(proof.hidden, true);
      f.firstAction();
      const parked = f.state.data.w.state.items.findIndex(cell => cell < 0);
      const value = f.state.data.level.items[parked].group;
      assert.equal(proof.getAttribute('src'), '__IMG:depot-amount-' + value + '__');
    }
  } finally { f.dom.window.close(); }
});

test('the authored first route matches accepted moves and the static down-key anchor stays unique', () => {
  const f = fixture('move-to-the-right-result', 'sortingDepot');
  try {
    const route = f.document.querySelector('#teacher-first-route');
    assert.equal(route.parentElement, f.document.body, 'the route uses physical-pixel foreground styles, outside the scaled play canvas');
    assert.equal(route.hidden, false);
    assert.equal(route.textContent.trim(), '↑ → ↓ ↓');
    assert.equal(f.document.querySelectorAll('#push-down-to-result').length, 1);
    assert.equal(f.document.querySelector('#push-down-to-result').getAttribute('aria-label'), '向下推的屏幕方向键');
    const actorCells = [];
    let previous = f.state.data.w.state.p;
    let accepted = 0;
    const feedback = { move() {}, drop() {}, jump() {}, fx() {}, resetCheckpoint() {}, lost() {}, award() { accepted++; } };
    for (let frame = 0; frame < 1200 && !accepted; frame++) {
      const { w, level } = f.state.data;
      f.options.rules.update(w, level, f.options.rules.pilot(w, level, dt), dt, feedback);
      if (w.state.p !== previous) { actorCells.push(w.state.p); previous = w.state.p; }
    }
    assert.equal(accepted, 1);
    assert.deepEqual(actorCells, [10, 11, 19, 27]); // Up, right, down-push, down-park on the original eight-column map.
    assert.equal(f.state.data.w.state.items[0], -36);
    f.state.auto = false;
    f.reset(0);
    assert.equal(route.hidden, true, 'the teacher route must leave when the child takes over');
  } finally { f.dom.window.close(); }
});
