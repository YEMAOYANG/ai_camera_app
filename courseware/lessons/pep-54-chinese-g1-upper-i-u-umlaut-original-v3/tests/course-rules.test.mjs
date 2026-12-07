import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import vm from 'node:vm';

const root = new URL('../', import.meta.url);
const kit = new URL('../../../kit/game_templates/', import.meta.url);
const json = (directory, name) => JSON.parse(readFileSync(new URL(name, directory), 'utf8'));
const lesson = json(root, 'lesson.json');
const catalog = json(kit, 'catalog.json');
const games = [
  ['listen-contour', 'wordBubbles', 'listen_match'],
  ['letter-depot', 'sortingDepot', 'classification'],
];

function load(page, template, railProbe) {
  const context = vm.createContext({
    Image: class {},
    K: {ready() {}, game(activity) { context.activity = activity; }},
  });
  for (const file of [new URL('classic.js', kit), new URL(template + '.js', kit), new URL('pages/' + page + '.js', root)]) {
    vm.runInContext(readFileSync(file, 'utf8'), context);
  }
  return {
    activity: context.activity,
    config: vm.runInContext('config', context),
    scene: lesson.scenes.find(item => item.page === page),
    rail: railProbe ? JSON.parse(vm.runInContext('JSON.stringify(' + railProbe + ')', context)) : undefined,
  };
}

test('approved matching and sorting engines validate all six levels', () => {
  for (const [page, template, rule] of games) {
    const approved = catalog.templates.find(item => item.id === template);
    assert.ok(approved.knowledgeRules.includes(rule));
    assert.equal(approved.versions[0].status, '可用');
    assert.equal(load(page, template).activity.levels, 3);
  }
});

test('contour reading rail uses actual caught token, not the next round answer', () => {
  const {rail} = load(...games[0].slice(0, 2),
    "contourRailRows(config, {round:1,t:0,caught:{token:'i1',x:490}}, config.levels[0])");
  assert.deepEqual(rail[0].map(card => card.src), ['__IMG:contour-flat__', '__IMG:contour-fall__']);
  assert.deepEqual(rail[1], [{id: 'caught', src: '__IMG:contour-flat__', x: 490, y: 357, earned: true}]);
});

test('depot reading rail follows the parked cell and preserves the other letter’s accent', () => {
  const {rail} = load(...games[1].slice(0, 2),
    'depotRailRows(config, {ox:10,oy:20,s:20,state:{items:[-22,27]}}, config.levels[0])');
  assert.equal(rail[0][0].x, rail[1][0].x);
  assert.equal(rail[0][0].y, rail[1][0].y);
  assert.equal(rail[0][0].earned, true);
  assert.equal(rail[1][0].earned, true);
  assert.equal(rail[0][1].src, '__IMG:g-umlaut3__');
  assert.equal(rail[0][1].earned, false);
});

test('each listening round has a unique contour corresponding to its pronounced tone', () => {
  const {config} = load(...games[0].slice(0, 2));
  const contour = {1:'flat', 2:'rise', 3:'dip', 4:'fall'};
  for (const level of config.levels) for (const round of level.rounds) {
    const target = '__IMG:contour-' + contour[round.target.at(-1)] + '__';
    assert.equal(config.art.icons[round.target], target);
    assert.equal(round.cards.filter(card => config.art.icons[card] === target).length, 1);
  }
});

test('each depot card has as many matching docks as its visible base letter requires', () => {
  const {config} = load(...games[1].slice(0, 2));
  for (const {items, docks} of config.levels) {
    for (const {group, token} of items) {
      assert.equal(token.slice(0, -1), group);
      assert.equal(items.filter(item => item.group === group).length, docks.filter(dock => dock.group === group).length);
    }
    for (const dock of docks) assert.equal(dock.sample, dock.group);
  }
});

test('game narration resolves to exact authored speech and PNGs have declared IDs', () => {
  for (const [page, template] of games) {
    const {config, scene} = load(page, template);
    for (const cue of config.cues) for (const key of [cue.goal, cue.hint, cue.hint2, cue.praise, ...(cue.steps || [])]) {
      const speech = scene.gameAudio[key];
      assert.ok(speech, key);
      assert.ok(scene.script[Number(speech.split('-').at(-1)) - 1].say, speech);
    }
    for (const value of [...Object.values(config.art.icons), ...config.art.frames, config.art.sticker, config.art.backdrop]) {
      assert.ok(lesson.images[value.match(/^__IMG:(.+)__$/)[1]], value);
    }
  }
});
