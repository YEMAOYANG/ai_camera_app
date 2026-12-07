import fs from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';

const file = (name) => fs.readFileSync(new URL(name, import.meta.url), 'utf8');
const lesson = JSON.parse(file('../lesson.json'));
const catalog = JSON.parse(file('../../../kit/game_templates/catalog.json'));
function readGame(page, kind) {
  const template = catalog.templates.find(row => row.id === kind);
  assert.ok(template.versions.some(version => version.status === '可用' && version.ownerApprovedOn));
  let config;
  const K = {gameTemplates:{},ready(){},game(){}};
  const Classic = {
    validToken: token => /^[\w-]+$/.test(token),
    create(settings,mechanic) {
      config = settings;
      config.levels.forEach((level,index) => mechanic.validate(level,index));
      return {draw(){}};
    },
  };
  const context=vm.createContext({K,Classic});
  vm.runInContext(file(`../../../kit/game_templates/${kind}.js`),context);
  vm.runInContext(file(`../pages/${page}.js`),context);
  return JSON.parse(JSON.stringify(config));
}

test('每一关滑动可完成，字片组合对应五四版课文', () => {
  const cfg = readGame('make-word-cards','slideMerge');
  assert.deepEqual(cfg.levels.map(stage=>stage.targets.length),[1,3,4]);
  const merged = new Set(cfg.levels.flatMap(level => level.pairs.map(pair => pair.join(':'))));
  for (const pair of ['sun:moon:bright','field:force:man','person:person:follow','small:big:sharp','tree:tree:grove','small:soil:dust']) {
    assert.ok(merged.has(pair));
  }
  const fields = /__IMG:(.+)__/.exec(cfg.art.icons.bright);
  assert.equal(lesson.images[fields[1]].glyph.groups[0].cells[0].glyph,'明');
});

test('图片猜字使用正确对应的字义图和贴近该字的读题口令', () => {
  const cfg=readGame('find-word-picture','wordBubbles');
  const scene=lesson.scenes.find(row=>row.page==='find-word-picture');
  for (const [index,level] of cfg.levels.entries()) {
    for (const [round,choice] of level.rounds.entries()) {
      const cue=cfg.cues[index].steps[round];
      assert.equal(cue,'guess-'+choice.target);
      assert.ok(scene.gameAudio[cue]);
      const media=/__IMG:(.+)__/.exec(cfg.art.icons[choice.target]);
      assert.ok(lesson.images[media[1]]);
    }
  }
});
