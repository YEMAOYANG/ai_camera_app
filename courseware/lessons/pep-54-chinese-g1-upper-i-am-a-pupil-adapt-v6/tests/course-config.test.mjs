import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import vm from 'node:vm';

const source = new URL('../', import.meta.url);
const lesson = JSON.parse(readFileSync(new URL('lesson.json', source), 'utf8'));
const catalog = JSON.parse(readFileSync(new URL('../../../kit/game_templates/catalog.json', import.meta.url), 'utf8'));

function readGame(scene) {
  let selected;
  const options = {};
  function template(templateId, config) {
    options.templateId = templateId;
    return config;
  }
  const K = {
    ready() {},
    $() { return {}; },

    game(config) { selected = config; },
    gameTemplates: {
      bubbleMaze: config => template('bubbleMaze', config),
      sortingDepot: config => template('sortingDepot', config),
    },
  };
  const script = readFileSync(new URL(`pages/${scene.page}.js`, source), 'utf8');
  vm.runInNewContext(script, {K});
  assert.ok(selected);
  return {config: selected, templateId: options.templateId, script};
}

test('both approved games bind exact registered assets and dedicated spoken cues', () => {
  for (const scene of lesson.scenes.filter(scene => scene.type === 'interactive')) {
    const {config, templateId, script} = readGame(scene);
    const template = catalog.templates.find(template => template.id === templateId);
    assert.equal(template.versions[0].status, '可用');
    assert.ok(template.versions[0].ownerApprovedOn);
    assert.equal(config.levels.length, 3);
    assert.ok(config.levels[0].step > config.levels.at(-1).step);
    for (const [, image] of script.matchAll(/__IMG:([^_]+)__/g)) {
      assert.ok(lesson.images[image], image);
    }
    const usedCues = config.cues.flatMap(({goal, hint, hint2, praise, steps}) =>
      [goal, hint, hint2, praise, ...(steps || [])]);
    for (const cue of new Set(usedCues)) {
      const actionId = scene.gameAudio[cue];
      assert.ok(actionId?.startsWith(`${scene.key}-`), cue);
      const index = Number(actionId.slice(scene.key.length + 1)) - 1;
      assert.ok(scene.script[index]?.say, actionId);
      assert.ok(index > scene.script.findIndex(action => action.setState?.demo === false), actionId);
    }
  }
});

test('the listening route requires all three illustrated school stages in chronological order', () => {
  const scene = lesson.scenes.find(scene => scene.page === 'school-route');
  const {config} = readGame(scene);
  assert.equal(config.voiceLead, true);
  assert.equal(config.stepVoiceLead, true);
  for (const stage of config.levels) {
    assert.equal(stage.route.join(''), 'ABC');
    const map = stage.map.join('');
    for (const symbol of 'SABCE') assert.equal(map.split(symbol).length - 1, 1, symbol);
  }
});

test('every sorting level supplies the matching number of learning and work destinations', () => {
  const scene = lesson.scenes.find(scene => scene.page === 'school-photos');
  const {config} = readGame(scene);
  for (const level of config.levels) {
    for (const group of ['learn', 'work']) {
      const items = level.items.filter(item => item.group === group);
      assert.ok(items.length > 0);
      assert.equal(items.length, level.docks.filter(dock => dock.group === group).length);
    }
  }
});

test('the exact shared game engines validate all six maps and solve each route', () => {
  const kit = new URL('../../../kit/game_templates/', import.meta.url);
  for (const [engine, page] of [['bubbleMaze.js', 'school-route.js'], ['sortingDepot.js', 'school-photos.js']]) {
    let activity;
    const context = vm.createContext({
      Image: class {},
      K: {game(value) { activity = value; }, ready() {}, $() { return {}; }},
    });
    for (const url of [new URL('classic.js', kit), new URL(engine, kit), new URL(`pages/${page}`, source)]) {
      vm.runInContext(readFileSync(url, 'utf8'), context);
    }
    assert.equal(activity.levels, 3);
  }
});

test('the compact flag mirrors only one current real exit and carries no earned state', () => {
  const scene = lesson.scenes.find(item => item.page === 'school-route');
  const {script} = readGame(scene);
  const K = {ready() {}, game() {}, gameTemplates: {bubbleMaze: options => options}};
  const context = vm.createContext({K});
  vm.runInContext(script, context);
  const result = vm.runInContext(`JSON.stringify([
    routeExitCard({map: ['..', '.E'], ox: 100, oy: 60}, 'mirror'),
    routeExitCard({map: ['..', '..'], ox: 100, oy: 60}, 'mirror'),
    routeExitCard({map: ['E.', '.E'], ox: 100, oy: 60}, 'mirror')])`, context);
  assert.deepEqual(JSON.parse(result), [
    {id: 'exit', src: 'mirror', diagram: true, x: 200.5, y: 160.5}, null, null,
  ]);
});
