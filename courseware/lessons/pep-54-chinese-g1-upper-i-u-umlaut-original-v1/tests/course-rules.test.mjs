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

function load(page, template) {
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

test('each listening round has a unique contour corresponding to its pronounced tone', () => {
  const {config} = load(...games[0]);
  const contour = {1:'flat', 2:'rise', 3:'dip', 4:'fall'};
  for (const level of config.levels) for (const round of level.rounds) {
    const target = '__IMG:contour-' + contour[round.target.at(-1)] + '__';
    assert.equal(config.art.icons[round.target], target);
    assert.equal(round.cards.filter(card => config.art.icons[card] === target).length, 1);
  }
});

test('each depot card has as many matching docks as its visible base letter requires', () => {
  const {config} = load(...games[1]);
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
