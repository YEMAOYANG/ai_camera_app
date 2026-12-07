const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

function loadGame(template, page) {
  const source = path.resolve(__dirname, '..');
  const kit = path.resolve(source, '../../kit/game_templates');
  let game;
  const K = { gameTemplates: {}, ready() {}, game(config) { game = config; } };
  const Classic = {
    ease: (value, target, dt, rate = 14) => target + (value - target) * Math.exp(-dt * rate),
    validToken: value => typeof value === 'string' || Number.isInteger(value),
    bot: (...keys) => ({ held: key => keys.includes(key), press: key => keys.includes(key) }),
    create(config, mechanic) {
      config.levels.forEach(mechanic.validate);
      return { config, mechanic };
    },
  };
  vm.runInNewContext(fs.readFileSync(path.join(kit, template + '.js'), 'utf8') + '\n' +
    fs.readFileSync(path.join(source, 'pages', page + '.js'), 'utf8'), { K, Classic });
  return game;
}

const depot=loadGame('sortingDepot','p03');
const snake=loadGame('compareSnake','p05');
const geometry=require('../asset-source/geometry.json');

test('compare real inside coverage rather than longest edge or a gap', () => {
  assert.equal(geometry.areasForAuthorValidation['lawn-open'],null);
  assert.equal(geometry.areasForAuthorValidation['lawn-reference'],4);
  for (const {items} of depot.config.levels) {
    for (const {token,group} of items) {
      const area=geometry.areasForAuthorValidation[token];
      assert.equal(group,area>4?'larger':'revise');
    }
  }
});

test('every route length follows exact geometry, with the same two endpoints', () => {
  for (const [name,points] of Object.entries(geometry.routePaths)) {
    assert.deepEqual(points[0],[0,0]);
    assert.deepEqual(points.at(-1),[3,4]);
    const length=points.slice(1).reduce((sum,p,i)=>sum+Math.hypot(p[0]-points[i][0],p[1]-points[i][1]),0);
    assert.equal(geometry.routeLengthsForAuthorValidation[name],length);
    assert.equal(snake.config.art.icons[length],`__IMG:${name}__`);
  }
});

test('same certified rules clear all six levels twice and reject a wrong length', () => {
  for(const {config,mechanic} of [depot,snake]) {
    const ignore=()=>{};
    for(const level of config.levels) {
      for(let repeat=0;repeat<2;repeat++) {
        let progress=0;const w=mechanic.reset(level);
        const feedback={move:ignore,fx:ignore,drop:ignore,jump:ignore,award:()=>{progress++;},
          lost:()=>assert.fail('wrong stock pilot decision')};
        for(let tick=0;tick<9000 && progress<mechanic.goal(level);tick++){
          mechanic.update(w,level,mechanic.pilot(w,level,1/60),1/60,feedback);
        }
        assert.equal(progress,mechanic.goal(level));
      }
    }
  }
  const level=snake.config.levels[0],w=snake.mechanic.reset(level);
  const blank=()=>{};let miss=0;
  const feedback={move:blank,fx:blank,award:()=>assert.fail('equal length counted as shorter'),lost:()=>{miss++}};
  const step=dir=>snake.mechanic.update(w,level,{press:k=>k===dir,held:k=>k===dir},.8,feedback);
  step('up');
  assert.equal(miss,1);
  assert.equal(w.round,0);
  assert.equal(w.ref,9);
});
