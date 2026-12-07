const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const source = path.resolve(__dirname, '..');
const kit = path.resolve(source, '../../kit/game_templates');
const read = file => fs.readFileSync(file, 'utf8');
const lesson = JSON.parse(read(path.join(source, 'lesson.json')));

function readApprovedConfig(template, page, extra = {}) {
  const K = { gameTemplates: {}, ready() {}, game(config) { this.config = config; } };
  const validToken = value => typeof value === 'string' || Number.isInteger(value);
  const Classic = {
    validToken,
    clamp: (value, min, max) => Math.max(min, Math.min(max, value)),
    ease: (value, next, dt, rate) => next + (value-next)*Math.exp(-dt*rate),
    bot: (...keys) => ({ held: key => keys.includes(key), press: key => keys.includes(key) }),
    match(a, b, level) { return level.pairs.some(([left, right]) => a === left && b === right); },
    create(config, definition) {
      config.levels.forEach(definition.validate);
      config.testMechanic = definition;
      config.draw = () => {};
      config.reset = (game, index) => { const level = config.levels[index]; game.data = { level, w: definition.reset(level) }; };
      return config;
    },
  };
  const context = vm.createContext({ K, Classic, ...extra });
  vm.runInContext(read(path.join(kit, template + '.js')), context);
  vm.runInContext(read(path.join(source, 'pages', page + '.js')), context);
  return K.config;
}

test('three target configurations use the same dot-to-number quantity', () => {
  const config = readApprovedConfig('magnetMarbles', 'p03');
  assert.equal(config.levels.length, 3);
  for (const level of config.levels) {
    for (const id of level.queue) {
      const quantity = Number(id.slice(1));
      assert.ok(level.targets.some(target => target.value === quantity));
      assert.equal(level.pairs.find(pair => pair[0] === id)[1], quantity);
    }
  }
});

test('three ordered routes match the spoken starting side and untouched positions', () => {
  const config = readApprovedConfig('bubbleMaze', 'p05');
  const scene = lesson.scenes.find(scene => scene.key === 'p05');
  assert.equal(config.levels.length, 3);
  config.levels.forEach((level, i) => {
    const cells = Array.from(level.map[2]).filter(c => /[1-5]/.test(c));
    const expected = i === 1 ? cells.reverse() : cells;
    config.cues[i].steps.forEach((id, index) => {
      const ordinal = Number(id.split('-').at(-1));
      assert.equal(level.route[index], expected[ordinal - 1]);
      const beat = Number(scene.gameAudio[id].split('-').at(-1));
      assert.match(scene.script[beat - 1].say, /开始数/);
    });
  });
});

test('stock mechanics and pilots complete all six configurations twice with a fresh world', () => {
  for (const [template, page] of [['magnetMarbles', 'p03'], ['bubbleMaze', 'p05']]) {
    const { levels, testMechanic: mechanic } = readApprovedConfig(template, page);
    for (const level of levels) {
      for (let attempt = 0; attempt < 2; attempt++) {
        const world = mechanic.reset(level);
        let awarded = 0;
        let misses = 0;
        const noEffect = () => {};
        const feedback = { fx: noEffect, move: noEffect, jump: noEffect, drop: noEffect,
          award: () => awarded++, lost: () => misses++ };
        const dt = 1 / 60;
        for (let frame = 0; frame < 9000 && awarded < mechanic.goal(level); frame++) {
          mechanic.update(world, level, mechanic.pilot(world, level, dt), dt, feedback);
        }
        assert.equal(awarded, mechanic.goal(level), template);
        assert.equal(misses, 0, template);
      }
    }
  }
});

test('collected wagon tokens never remove or reorder physical ordinal references', () => {
  function element(tag) {
    return { tag, style: {}, dataset: {}, children: [],
      append(child) { this.children.push(child); },
      replaceChildren(...children) { this.children = children; },
      setAttribute() {} };
  }
  const body = element('body');
  const config = readApprovedConfig('bubbleMaze', 'p05', {document: {body, createElement: element}});
  const game = {state:'play', level:0, canvas:{getBoundingClientRect:() => ({left:118, top:36, width:212})}};
  config.reset(game, 0);
  config.draw(game, {});
  const reference = body.children[0];
  const images = () => reference.children.filter(item => item.tag === 'img');
  assert.equal(images().length, 5);
  const places = images();
  game.data.w.map[2].fill('.', 2, 7);
  game.data.w.i = 5;
  config.draw(game, {});
  assert.deepEqual(images(), places);
  assert.equal(reference.children[0].tag, 'span');
  assert.match(reference.style.cssText, /pointer-events:none/);
  game.level = 1;
  config.reset(game, 1);
  config.draw(game, {});
  assert.equal(reference.children.at(-1).tag, 'span');
  assert.deepEqual(images().map(item => item.src), [5,4,3,2,1].map(n => `__IMG:wagon-${n}__`));
  game.state = 'ready';
  config.draw(game, {});
  assert.equal(reference.hidden, true);
});

test('compact count rail follows only the live source token and hides when unavailable', () => {
  const body = { children: [], append(child) { this.children.push(child); } };
  const document = { body, createElement: tag => ({ tag, dataset: {}, style: {} }) };
  const config = readApprovedConfig('magnetMarbles', 'p03', {document, innerHeight:192});
  const world = { i:0, delay:0 };
  const game = { state:'play', data:{ level:config.levels[1], w:world },
    canvas:{ getBoundingClientRect: () => ({ left:118, bottom:155.625, width:212 }) } };
  config.draw(game, {});
  const [rail] = body.children;
  assert.equal(rail.src, '__IMG:dots-1__');
  assert.equal(rail.hidden, false);
  assert.match(rail.style.cssText, /pointer-events:none/);
  world.delay = .32;
  world.i = 1;
  config.draw(game, {});
  assert.equal(rail.hidden, true);
  world.delay = 0;
  config.draw(game, {});
  assert.equal(rail.src, '__IMG:dots-5__');
  assert.equal(rail.hidden, false);
  world.i = 2;
  config.draw(game, {});
  assert.equal(rail.hidden, true);
  assert.equal(body.children.length, 1);
});

test('guided demo leaves a distinct second decision in the same approved learner world', () => {
  const actions = {
    magnetMarbles: [['action',60,1050],['left',420,70],['action',60,1100]],
    bubbleMaze: [['right',60,260],['right',60,260],['down',60,260],['up',60,260],
      ['right',60,260],['right',60,260],['down',60,420]],
  };
  for (const [template,page,first,second,firstCompleteStep] of
    [['magnetMarbles','p03','D3','D2',0], ['bubbleMaze','p05','2','4',2]]) {
    const config = readApprovedConfig(template, page);
    const mechanic = config.testMechanic, level = config.levels[0];
    const teacher = {auto:true,autoLoop:true}, learner = {auto:false,autoLoop:false};
    config.reset(teacher,0);
    config.reset(learner,0);
    assert.equal(teacher.data.level,learner.data.level);
    assert.deepEqual(teacher.data.w,learner.data.w);
    const tasks = level.queue ?? level.route;
    assert.deepEqual(Array.from(tasks).slice(0,2),[first,second]);
    const dt = 1/60;
    let awards=0,misses=0;
    const silent=()=>{};
    const feedback={ fx:silent, move:silent, jump:silent, drop:silent, award:()=>awards++, lost:()=>misses++ };
    const advance = (key, ms, insistHeld) => {
      for (let i=0; i<Math.round(ms/(1000*dt)); i++) {
        const input = { press:k=>k===key && i===0, held:k=>k===key && insistHeld };
        mechanic.update(learner.data.w,level,input,dt,feedback);
      }
    };
    actions[template].forEach(([key,held,pause],i)=>{
      advance(key,held,true);
      advance('',pause,false);
      if (i===firstCompleteStep) assert.equal(awards,1);
    });
    assert.equal(awards,2);
    assert.equal(misses,0);
  }
});
