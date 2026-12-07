const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = path.resolve(__dirname, '..');
const kit = path.resolve(source, '../../kit/game_templates');
const lesson = require('../lesson.json');
const noOp = () => {};
const dt = 1 / 60;

function loadRecipe(scene, template) {
  let recipe;
  const K = {
    gameTemplates: {},
    ready: noOp,
    game: (configuration) => { recipe = configuration; },
  };
  const Classic = {
    create: (config, mechanic) => ({ config, ...mechanic }),
    clamp: (value, minimum, maximum) => Math.max(minimum, Math.min(maximum, value)),
    ease: (value, target, time, speed = 14) => target + (value - target) * Math.exp(-speed * time),
    validToken: (value) => typeof value === 'string' && value.length > 0,
    match: (a, b, level) => level.pairs.some(([left, right]) => left === a && right === b),
    bot: (...keys) => ({ press: (key) => keys.includes(key), held: (key) => keys.includes(key) }),
  };
  const context = vm.createContext({ K, Classic });
  vm.runInContext(fs.readFileSync(path.join(kit, template + '.js'), 'utf8'), context);
  vm.runInContext(fs.readFileSync(path.join(source, 'pages', scene + '.js'), 'utf8'), context);
  return recipe;
}

for (const [page, template] of [
  ['marble-gallery', 'magnetMarbles'],
  ['trail-delivery', 'listenDelivery'],
]) {
  test(page + ' uses registered image and voice cues, then each level can finish twice', () => {
    const recipe = loadRecipe(page, template);
    const scene = lesson.scenes.find(({ key }) => key === page);
    assert.equal(recipe.config.levels.length, 3);
    assert.equal(recipe.config.voiceLead, true);
    assert.equal(scene.gameAudioVersion, 2);
    for (const cue of recipe.config.cues) {
      for (const key of [cue.goal, cue.hint, cue.hint2, cue.praise, ...(cue.steps || [])]) {
        const action = scene.script.find((entry, index) => scene.gameAudio[key] === page + '-' + (index + 1));
        assert.equal(typeof action?.say, 'string', key);
      }
    }
    for (const image of Object.values(recipe.config.art.icons)) {
      const key = /^__IMG:([^_]+)__$/.exec(image)?.[1];
      assert.ok(lesson.images[key], image);
    }
    for (const level of recipe.config.levels) {
      recipe.validate(level);
      for (let run = 0; run < 2; run++) {
        const world = recipe.reset(level);
        const goal = recipe.goal(level);
        let awards = 0;
        let misses = 0;
        const feedback = {
          award: () => { awards++; },
          lost: () => recipe.adapt(world, ++misses),
          move: noOp, fx: noOp, drop: noOp, jump: noOp,
        };
        for (let frame = 0; frame < 3900 && awards < goal; frame++) {
          recipe.update(world, level, recipe.pilot(world, level, dt), dt, feedback);
        }
        assert.equal(awards, goal);
      }
    }
  });
}
