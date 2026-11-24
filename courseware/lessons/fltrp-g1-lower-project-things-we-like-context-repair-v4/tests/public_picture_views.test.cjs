const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
function load(template, page, sourceRoot = root) {
  let activity;
  const K = { gameTemplates: {}, ready() {}, stage: () => ({ append() {} }), $() {}, onState() {},
    game(value) { activity = value; } };
  const Classic = { center: (x, y, w, h) => ({ x: x-w/2, y: y-h/2, w, h }),
    create: (config, rules) => ({ config, rules }), ease: (_, next) => next,
    bot: (...keys) => ({ press: key => keys.includes(key), held: key => keys.includes(key) }),
    validToken: value => typeof value === 'string' && value.length > 0 };
  const context = vm.createContext({ K, Classic });
  vm.runInContext(fs.readFileSync(path.resolve(root, '../../kit/game_templates', template+'.js'), 'utf8'), context);
  vm.runInContext(fs.readFileSync(path.join(sourceRoot, 'pages', page+'.js'), 'utf8'), context);
  const name = template==='sortingDepot'?'projectSortPictures':'projectSurveyPictures';
  return { ...activity, project: vm.runInContext(`typeof ${name} === 'function' ? ${name} : undefined`, context),
    bot:Classic.bot, setState:state=>K.onState(state) };
}
function start(game, index = 0) {
  const level = game.config.levels[index]; game.rules.validate(level, index);
  return { data: { level, w: game.rules.reset(level), progress: 0 }, auto: false, state: 'play' };
}
const clone = value => JSON.parse(JSON.stringify(value));

test('approved geometry stays intact and the child gets a distinct recorded first order', () => {
  const parent = path.join(root, '..', 'fltrp-g1-lower-project-things-we-like-teaching-v4');
  for (const [template, page] of [['sortingDepot','sort-the-stalls'], ['listenDelivery','deliver-the-survey']]) {
    const current = load(template, page), old = load(template, page, parent);
    const levels=clone(old.config.levels), cues=clone(old.config.cues);
    if(template==='listenDelivery'){
      levels[0].orders=[['kites','no']];
      cues[0].steps=['survey-kites','reply-no'];cues[0].goal='survey-kites';
    }
    assert.deepEqual(clone(current.config.levels), levels);
    assert.deepEqual(clone(current.config.cues), cues);
  }
});

test('the stall view follows nearby public pieces and samples without selecting matching groups', () => {
  const game = load('sortingDepot', 'sort-the-stalls'), state = start(game);
  const before = clone(state.data.w);
  assert.deepEqual(Array.from(game.project(state, null).panels, p => p.token), ['rabbits','animals']);
  state.data.w.state = { p: 26, items: [19,27] };
  assert.deepEqual(Array.from(game.project(state, null).panels, p => p.token), ['football','sports']);
  state.data.w.state = { p: 18, items: [19,27] };
  const changed = { ...state.data.level, docks: [
    {x:5,y:3,sample:'animals',group:'animals'}, {x:5,y:2,sample:'sports',group:'sports'} ] };
  const view = game.project({ ...state, data: { ...state.data, level: changed } }, null);
  assert.deepEqual(Array.from(view.panels, p => p.token), ['rabbits','sports']);
  assert.deepEqual(clone(state.data.w), before);
});

test('only an observed real parking changes the stall view to an accepted result', () => {
  const game = load('sortingDepot', 'sort-the-stalls'), state = start(game);
  state.data.w.state = { p: 19, items: [20,27] };
  const previous = game.project(state, null).history;
  state.data.progress = 1;
  assert.ok(game.project(state, previous).panels.every(p => !p.accepted));
  state.data.w.state = { p: 20, items: [-22,27] };
  const result = game.project(state, previous);
  assert.deepEqual(Array.from(result.panels, p => p.token), ['rabbits','animals']);
  assert.ok(result.panels.every(p => p.accepted));
  const fresh = start(game);
  assert.ok(game.project(fresh, result.history).panels.every(p => !p.accepted));
});

test('the survey view uses the actual nearby station, not the requested order', () => {
  const game = load('listenDelivery', 'deliver-the-survey'), state = start(game);
  state.data.level = new Proxy(state.data.level, {get(target, key) {
    if (key === 'orders') throw new Error('private order must not drive the picture view');
    return target[key];
  }});
  const view = game.project(state, null);
  assert.deepEqual(Array.from(view.panels, p => p.token), ['kites','yes']);
  state.data.w.col = 2;
  assert.equal(game.project(state, null).panels[0].token, 'swimming');
  state.data.w.col = 6;
  assert.equal(game.project(state, null).panels[1].token, 'no');
});

test('pickup and delivery pictures require actual carried and delivered state', () => {
  const game = load('listenDelivery', 'deliver-the-survey');game.setState({demo:true});
  const state = start(game);
  let previous = game.project(state, null).history;
  state.data.progress = 1;
  assert.ok(game.project(state, previous).panels.every(p => !p.accepted));
  state.data.w.col = 2; state.data.w.carried = 'swimming';
  const pickup = game.project(state, previous);
  assert.equal(pickup.panels[0].token, 'swimming');
  assert.equal(pickup.panels[0].accepted, true);
  previous = pickup.history;
  state.data.w.col = 3; state.data.w.row = 0; state.data.w.carried = null;
  state.data.w.order = 1; state.data.progress = 2;
  assert.ok(game.project(state, previous).panels.every(p => !p.accepted));
  state.data.w.delivered.set('yes', 'swimming');
  const delivery = game.project(state, previous);
  assert.deepEqual(Array.from(delivery.panels, p => p.token), ['swimming','yes']);
  assert.ok(delivery.panels.every(p => p.accepted));
  const reset = game.project(start(game), delivery.history);
  assert.deepEqual(Array.from(reset.panels, p => p.token), ['kites','yes']);
  assert.ok(reset.panels.every(p => !p.accepted));
});

test('native teacher and child states switch both the noun and reply before reset', () => {
  const game=load('listenDelivery','deliver-the-survey');
  for(const [demo,item,answer] of [[true,'swimming','yes'],[false,'kites','no'],[true,'swimming','yes']]){
    game.setState({demo,level:1,pause:true});
    assert.deepEqual(clone(game.config.levels[0].orders),[[item,answer]]);
    assert.deepEqual(clone(game.config.cues[0].steps),['survey-'+item,'reply-'+answer]);
    const state=start(game);assert.equal(state.data.progress,0);assert.equal(state.data.w.carried,null);
  }
});

test('gold dock guidance appears only after two actual rejected pushes', () => {
  const game=load('sortingDepot','sort-the-stalls'),state=start(game);state.data.failures=0;
  const {w,level}=state.data;
  const feedback={award(){state.data.progress++;},lost(){state.data.failures++;game.rules.adapt(w,state.data.failures);},move(){},fx(){},drop(){},resetCheckpoint(){}};
  const route=['up','right','right','down','down','left','right','up','up','left','left','down','right','up','right','down','left','down','right'];
  for(const key of route)game.rules.update(w,level,game.bot(key),.35,feedback);
  assert.equal(state.data.failures,1);assert.equal(w.help,false);
  assert.ok(game.project(state,null).panels.every(p=>!p.hint));
  game.rules.update(w,level,game.bot('right'),.35,feedback);
  assert.equal(state.data.failures,2);assert.equal(w.help,true);assert.equal(state.data.progress,0);
  const view=game.project(state,null),dock=view.panels[1];
  assert.equal(dock.token,'animals');assert.equal(dock.hint,true);assert.match(dock.label,/亮起/);
  assert.ok(view.panels.every(p=>!p.accepted));
  assert.ok(game.project(start(game),view.history).panels.every(p=>!p.hint));
});

test('a visible teacher anchor selects its pictured physical station without a rule lookup', () => {
  const game = load('listenDelivery', 'deliver-the-survey'), state = start(game);
  const point = { x: 253+2.5*86, y: 149+4.5*86 };
  assert.equal(game.project(state, null, {cardPoint:point}).panels[0].token, 'swimming');
  assert.equal(state.data.w.carried, null);
  assert.equal(state.data.progress, 0);
});
