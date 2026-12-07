import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const lesson = JSON.parse(read('../lesson.json'));
const brief = JSON.parse(read('../brief.json'));
const catalog = JSON.parse(read('../../../kit/game_templates/catalog.json'));

function loadGame(template, compactView) {
  const declaration = brief.games.find((row) => row.template === template);
  const version = catalog.templates.find((row) => row.id === template).versions.find((row) => row.version === declaration.version);
  assert.equal(version.status, '可用');
  assert.equal(version.ownerApprovedOn, declaration.ownerApprovedOn);
  assert.equal(version.entryPoint, declaration.entryPoint);
  const scene = lesson.scenes.find((row) => row.page === declaration.page);
  let captured;
  const context = vm.createContext({
    K: {ready() {}, $(selector) {return ['#snow-count-detail', '#post-station-detail'].includes(selector) ? compactView :
      {addEventListener() {}};}, gameTemplates: {}, game(conf) {captured=conf;}},
    ...(compactView && {document: {body: {append() {}}},
      window: {innerWidth: 448, innerHeight: 192}}),
    Classic: {
      validToken: (t) => typeof t === 'string' && t.length > 0,
      create(config, implementation) {
        config.levels.forEach(implementation.validate);
        return {...config, draw() {}};
      },
    }
  });
  vm.runInContext(read('../../../kit/game_templates/' + template + '.js'), context);
  vm.runInContext(read('../pages/' + scene.page + '.js'), context);
  return {scene,config:captured};
}

test('compact rail mirrors each live option without consulting the correct answer', () => {
  const pins = [];
  const wire = {clearRect() {pins.length = 0;}, beginPath() {}, moveTo() {},
    lineTo(x, y) {pins.push([x, y]);}, stroke() {}};
  const cards = Array.from({length: 3}, () => ({
    style: {}, getAttribute(name) {return this[name];},
  }));
  const rail = {querySelector() {return {getContext() {return wire;}};},
    querySelectorAll() {return cards;}};
  const {config} = loadGame('wordBubbles', rail);
  const board = {left: 118, top: 36, width: 212, height: 120};
  const level = config.levels[1];
  const game = {state: 'play', data: {level, w: {round: 0, t: 0}},
    canvas: {getBoundingClientRect() {return board;}}};
  config.draw(game);
  const firstPositions = pins.map((point) => point[0]);
  assert.ok(firstPositions[0] < firstPositions[1] && firstPositions[1] < firstPositions[2]);
  assert.deepEqual(cards.map((card) => card.src), ['__IMG:snow-9__', '__IMG:snow-8__', '__IMG:snow-7__']);
  assert.ok(cards.every((card) => !card.hidden));
  game.data.w.t = 1;
  config.draw(game);
  assert.notDeepEqual(pins.map((point) => point[0]), firstPositions);
  game.data.level = config.levels[0];
  config.draw(game);
  assert.deepEqual(cards.map((card) => card.hidden), [false, false, true]);
  game.state = 'done';
  config.draw(game);
  assert.equal(rail.hidden, true);
});

test('bubble levels always make exact snowflake count determine the match', () => {
  const {scene,config} = loadGame('wordBubbles');
  assert.equal(config.voiceLead, true);
  assert.equal(config.stepVoiceLead, true);
  const playable = new Set();
  for (const [index,level] of config.levels.entries()) {
    for (const [i,round] of level.rounds.entries()) {
      assert.equal(round.cards.filter((k) => k === round.target).length,1);
      assert.equal(config.cues[index].steps[i],'count-' + round.target);
      assert.ok(scene.gameAudio[config.cues[index].steps[i]]);
      playable.add(round.target);
    }
  }
  assert.deepEqual([...playable].sort(),['eight','nine','seven','six','ten']);
});

test('post levels preserve the authorized sequential take-and-deliver operations', () => {
  const {scene,config} = loadGame('listenDelivery');
  assert.equal(config.voiceLead,true);
  assert.equal(config.stepVoiceLead,true);
  const place = {pencil:'pencilcase',book:'shelf',ruler:'tray'};
  assert.deepEqual(Array.from(config.levels,l=>l.orders.length),[1,2,3]);
  for (const [index,level] of config.levels.entries()) {
    const expected = Array.from(level.orders).flatMap(([item,destination])=>{
      assert.equal(destination,place[item]);
      return ['post-pick-'+item,'post-drop-'+item];
    });
    assert.deepEqual(Array.from(config.cues[index].steps),expected);
    for(const cue of expected) assert.ok(scene.gameAudio[cue]);
  }
});

test('compact post rail shows all stations in board order on both sides', () => {
  const wire = {clearRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}};
  const cards = Array.from({length: 6}, () => ({
    style: {}, getAttribute(name) {return this[name];},
  }));
  const rail = {querySelector() {return {getContext() {return wire;}};},
    querySelectorAll() {return cards;}};
  const {config} = loadGame('listenDelivery', rail);
  const game = {state: 'play', data: {level: config.levels[0]},
    canvas: {getBoundingClientRect() {return {left: 118, top: 36, width: 212, height: 120};}}};
  config.draw(game);
  assert.deepEqual(cards.filter((card) => !card.hidden).map((card) => card.src),
    ['__IMG:shelf__','__IMG:pencilcase__','__IMG:pencil__','__IMG:book__']);
  game.data.level = config.levels[2];
  config.draw(game);
  assert.ok(cards.every((card) => !card.hidden));
  assert.deepEqual(cards.map((card) => card.src),
    ['__IMG:tray__','__IMG:pencilcase__','__IMG:shelf__','__IMG:pencil__','__IMG:book__','__IMG:ruler__']);
});

test('each interaction waits for one first result and isolates local cue recordings', () => {
  for (const scene of lesson.scenes.filter((row)=>row.type==='interactive')) {
    assert.equal(scene.gameAudioVersion,2);
    assert.equal(scene.script.filter((a)=>a.waitForDemoResult === true).length,1);
    const first=scene.script.findIndex(a=>a.waitForDemoResult === true);
    const next=scene.script.findIndex(a=>a.setState?.demo===false);
    assert.ok(first>=0 && first<next);
    for (const id of Object.values(scene.gameAudio)) {
      assert.match(id,new RegExp('^'+scene.key+'-'));
      assert.ok(scene.script[Number(id.split('-').at(-1))-1]?.say);
    }
  }
});
