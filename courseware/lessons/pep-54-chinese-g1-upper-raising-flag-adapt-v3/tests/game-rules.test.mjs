import assert from 'node:assert/strict';
import fs from 'node:fs';
import {test} from 'node:test';
import vm from 'node:vm';

const lesson = JSON.parse(fs.readFileSync(new URL('../lesson.json', import.meta.url)));
const catalog = JSON.parse(fs.readFileSync(new URL('../../../kit/game_templates/catalog.json', import.meta.url)));

function loadGame(page, template) {
  const row = catalog.templates.find(item => item.id === template);
  assert.ok(row.versions.some(version => version.status === '可用' && version.ownerApprovedOn));
  let captured;
  const K = {
    gameTemplates: {},
    ready() {},
    game() {},
  };
  const Classic = {
    validToken: token => /^[\w-]+$/.test(token),
    create(config, mechanic) {
      captured = config;
      for (const [index, level] of config.levels.entries()) mechanic.validate(level, index);
      return {draw() {}};
    },
  };
  const context = vm.createContext({K, Classic});
  const registered = new URL(`../../../kit/game_templates/${template}.js`, import.meta.url);
  vm.runInContext(fs.readFileSync(registered, 'utf8'), context);
  const script = new URL(`../pages/${page}.js`, import.meta.url);
  vm.runInContext(fs.readFileSync(script, 'utf8'), context);
  assert.ok(captured);
  assert.equal(captured.levels.length, 3);
  return JSON.parse(JSON.stringify(captured));
}

test('分类依据是字的外框，托盘总能容纳正确组别', () => {
  const config = loadGame('frame-sort', 'sortingDepot');
  const enclosed = new Set(['country', 'return']);
  for (const level of config.levels) {
    for (const item of level.items) assert.equal(item.group === 'frame', enclosed.has(item.token));
    for (const dock of level.docks) assert.equal(dock.group === 'frame', enclosed.has(dock.sample));
    assert.equal(
      level.items.filter(item => item.group === 'frame').length,
      level.docks.filter(dock => dock.group === 'frame').length,
    );
  }
});

test('横斜钩按相同顺序拼接，图标和提示均在本课登记', () => {
  const config = loadGame('stroke-maze', 'bubbleMaze');
  const game = lesson.scenes.find(scene => scene.key === 'stroke-maze');
  for (const level of config.levels) assert.deepEqual(level.route, ['A', 'B', 'C']);
  assert.deepEqual(config.cues[0].steps, ['maze-across', 'maze-down', 'maze-hook', 'maze-exit']);
  for (const key of config.cues[0].steps) assert.ok(game.gameAudio[key]);
  for (const reference of Object.values(config.art.icons)) {
    const match = /^__IMG:(.+)__$/.exec(reference);
    assert.ok(lesson.images[match[1]]);
  }
});
