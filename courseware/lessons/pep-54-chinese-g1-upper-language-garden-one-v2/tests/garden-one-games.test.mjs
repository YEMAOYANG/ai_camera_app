import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const lesson = JSON.parse(read('../lesson.json'));
const brief = JSON.parse(read('../brief.json'));
const catalog = JSON.parse(read('../../../kit/game_templates/catalog.json'));

function loadGame(template) {
  const declaration = brief.games.find((row) => row.template === template);
  const version = catalog.templates.find((row) => row.id === template).versions.find((row) => row.version === declaration.version);
  assert.equal(version.status, '可用');
  assert.equal(version.ownerApprovedOn, declaration.ownerApprovedOn);
  assert.equal(version.entryPoint, declaration.entryPoint);
  const scene = lesson.scenes.find((row) => row.page === declaration.page);
  let captured;
  const context = vm.createContext({
    K: {ready() {}, $() {return {addEventListener() {}};}, gameTemplates: {}, game(conf) {captured=conf;}},
    Classic: {
      validToken: (t) => typeof t === 'string' && t.length > 0,
      create(config, implementation) {
        config.levels.forEach(implementation.validate);
        return config;
      },
    }
  });
  vm.runInContext(read('../../../kit/game_templates/' + template + '.js'), context);
  vm.runInContext(read('../pages/' + scene.page + '.js'), context);
  return {scene,config:captured};
}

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
