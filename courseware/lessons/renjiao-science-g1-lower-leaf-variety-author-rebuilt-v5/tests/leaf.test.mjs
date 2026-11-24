import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const sourceRoot = new URL('../', import.meta.url);
const kitRoot = new URL('../../../kit/game_templates/', import.meta.url);
async function authored(name, configName, functionName, installName) {
  const text = await readFile(new URL(`pages/${name}.js`, sourceRoot), 'utf8');
  const context = vm.createContext({});
  vm.runInContext(text.slice(0, text.indexOf(`function ${installName}`))
    + `;globalThis.result={config:${configName},display:${functionName}}`, context);
  return context.result;
}
const camera = await authored('viewpoints', 'leafCameraConfig', 'leafCameraDisplay', 'leafInstallCameraPictures');
const sorting = await authored('outline-sort', 'leafSortingConfig', 'leafSortingDisplay', 'leafInstallSortingPictures');
const plain = value => JSON.parse(JSON.stringify(value));
function input(...values) { return { held: key => values.includes(key), press: key => values.includes(key) }; }
async function mechanic(name, config) {
  const K = { gameTemplates: {} };
  const Classic = { create: (_config, value) => value,
    clamp: (n, low, high) => Math.max(low, Math.min(n, high)),
    center: (x, y, width, height) => ({ x, y, width, height }),
    validToken: value => typeof value === 'string' && value.length > 0,
    bot: input, box() {}, sprite() {}, token() {} };
  const context = vm.createContext({ K, Classic });
  vm.runInContext(await readFile(new URL(`${name}.js`, kitRoot), 'utf8'), context);
  const result = K.gameTemplates[name](config);
  config.levels.forEach(result.validate);
  return result;
}

test('camera enlarged view and current goal match the approved mechanic at every sampled phase', async () => {
  const mechanicSource = await readFile(new URL('shutterScout.js', kitRoot), 'utf8');
  const subjectCode = mechanicSource.match(/function subject\(w,l\)\{([\s\S]*?)\n  \}/)[0];
  const subject = vm.runInNewContext(`(()=>{const viewsEnabled=true;${subjectCode};return subject})()`);
  for (const level of camera.config.levels) {
    for (let t = 0; t < 9; t += .037) {
      const world = { t, photos: [] }, s = subject(world, level), display = camera.display(world, level);
      assert.equal(display.live, level.photoViews[s.state === 1 ? 'top' : 'side']);
      assert.equal(display.goal, level.photoViews[level.shots[0] === 1 ? 'top' : 'side']);
    }
  }
});

test('both camera views use actual successful photos; reset loses every earned image', async () => {
  const m = await mechanic('shutterScout', camera.config);
  const icons = new Map(Object.keys(camera.config.art.icons).map(key => [key, { complete: true, naturalWidth: 64 }]));
  for (let repetition = 0; repetition < 2; repetition++) for (const level of camera.config.levels) {
    const world = m.reset(level), records = []; let points = 0;
    const fb = { drop() {}, fx() {}, move() {}, lost() {}, award() { points++; }, observe(id, views) { records.push({ id, views }); } };
    for (let step = 0; step < 8000 && world.photos.length < level.shots.length; step++)
      m.update(world, level, m.pilot(world, level), .02, fb, { icons });
    assert.equal(points, level.shots.length);
    assert.equal(records.length, 1);
    assert.equal(records[0].views.top, level.photoViews.top); assert.equal(records[0].views.side, level.photoViews.side);
    const display = camera.display(world, level);
    assert.deepEqual(plain(display.photos), plain(world.photos.map(photo => photo.view)));
    assert.equal(display.goal, null);
    const clean = m.reset(level); assert.equal(camera.display(clean, level).photos.length, 0);
    assert.equal(camera.display(clean, level).goal, level.photoViews[level.shots[0] ? 'top' : 'side']);
  }
});

test('the three authored depot rooms solve twice through approved movement and matching rules', async () => {
  const m = await mechanic('sortingDepot', sorting.config);
  for (let repetition = 0; repetition < 2; repetition++) for (const level of sorting.config.levels) {
    const world = m.reset(level); let points = 0, misses = 0;
    const fb = { move() {}, fx() {}, lost() { misses++; }, award() { points++; }, resetCheckpoint() { points = 0; } };
    for (let step = 0; step < 8000 && world.state.items.some(position => position >= 0); step++)
      m.update(world, level, m.pilot(world, level), .05, fb);
    assert.equal(points, level.items.length); assert.equal(misses, 0);
    for (const [index, position] of world.state.items.entries()) {
      const dockPosition = -1 - position;
      const dock = level.docks.find(d => d.y * level.map[0].length + d.x === dockPosition);
      assert.equal(dock.group, level.items[index].group);
    }
    assert.equal(sorting.display(world, level, 0).parked.length, level.items.length);
    const clean = sorting.display(m.reset(level), level, 0);
    assert.equal(clean.parked.length, 0); assert.equal(clean.current, 0); assert.equal(clean.hintGroups.length, 0);
  }
});

test('first real wrong dock gives no answer; only the actual second miss enables comparison', async () => {
  const m = await mechanic('sortingDepot', sorting.config), level = sorting.config.levels[0], world = m.reset(level);
  let failures = 0;
  const fb = { move() {}, fx() {}, award() {}, resetCheckpoint() {}, lost() { failures++; m.adapt(world, failures); } };
  for (const key of ['up','right','right','down','down','left','left','up','up','right','down','left','down','right'])
    m.update(world, level, input(key), 1, fb);
  const before = JSON.stringify(world.state);
  m.update(world, level, input('right'), 1, fb);
  assert.equal(failures, 1); assert.equal(JSON.stringify(world.state), before);
  assert.equal(sorting.display(world, level, failures).hintGroups.length, 0);
  m.update(world, level, input('right'), 1, fb);
  assert.equal(failures, 2); assert.equal(JSON.stringify(world.state), before);
  assert.deepEqual(plain(sorting.display(world, level, failures).hintGroups), [0]);
});

test('teacher result speech follows the real wait and points only at an earned image, then handoff resets', async () => {
  const lesson = JSON.parse(await readFile(new URL('lesson.json', sourceRoot), 'utf8'));
  for (const [key, target] of [['keep-two-views-of-one-leaf', '#earned-first-photo'], ['move-leaves-by-outline', '#earned-leaf']]) {
    const scene = lesson.scenes.find(scene => scene.key === key), actions = scene.script;
    assert.equal(scene.gameAudioVersion, 2);
    const wait = actions.findIndex(action => action.waitForDemoResult);
    assert.deepEqual(actions[0], { setState: { demo: true, level: 1, pause: true } });
    assert.deepEqual(actions[wait], { setState: { pause: false }, waitForDemoResult: true });
    assert.deepEqual(actions[wait + 1], { highlight: target });
    const handoff = actions.findIndex(action => action.setState?.demo === false);
    assert.ok(handoff > wait + 2); assert.deepEqual(actions[handoff].setState, { demo: false, level: 1 });
    for (const reference of Object.values(scene.gameAudio)) assert.ok(reference.startsWith(scene.key + '-'));
  }
});
