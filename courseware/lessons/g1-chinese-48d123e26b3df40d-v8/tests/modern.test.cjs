const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const lesson = JSON.parse(fs.readFileSync(path.join(root, 'lesson.json')));
function config(page, template) {
  let found;
  const K = {ready(){}, game(){}, gameTemplates: {[template](value){found=value;return {};}}};
  vm.runInNewContext(fs.readFileSync(path.join(root,'pages',page+'.js'),'utf8'), {K});
  return found;
}
test('every pushed glyph has exactly one meaning-compatible dock in each level', () => {
  const game = config('modern-p05','sortingDepot');
  const meanings = {bao:'full',pao:'water',hug:'hand'};
  for (const level of game.levels) {
    for (const item of level.items) {
      assert.equal(item.group, meanings[item.token]);
      assert.equal(level.docks.filter(d => d.group===item.group).length,1);
      assert.ok(game.art.icons[item.token]);
      assert.ok(game.art.icons[item.group]);
    }
  }
});
test('every drifting-word round speaks the context matching its target', () => {
  const game=config('modern-p09','wordBubbles');
  for(const [index,level] of game.levels.entries()) {
    assert.equal(level.rounds.length,game.cues[index].steps.length);
    for(const [step,round] of level.rounds.entries()) {
      assert.equal(game.cues[index].steps[step],'word-'+round.target);
      assert.ok(round.cards.includes(round.target));
      assert.equal(new Set(round.cards).size,round.cards.length);
    }
  }
});
test('writing is observation only and dictionary examples never claim a real page number',()=>{
  assert.equal(lesson.scenes.find(s=>s.key==='p06').type,'slide');
  const dictionary=lesson.scenes.filter(s=>s.key.startsWith('p13')).flatMap(s=>s.script.map(b=>b.say||'')).join('');
  assert.match(dictionary,/不能当成你的字典页码/);
  assert.match(dictionary,/请家人陪你照课本的拼音查字典/);
  assert.match(dictionary,/那本字典的页码/);
  const pair=lesson.scenes.find(s=>s.key==='p12');
  assert.equal(pair.data.left_picture,'v6-read-quan');
  assert.equal(pair.data.right_picture,'v6-initial-letter');
  assert.equal(pair.data.right_picture_detail,'v6-case-pair');
  assert.ok(pair.script.some(b=>b.say?.includes('准，第三声')));
});
test('game cues belong to their game after an observed demonstration and handoff', () => {
  const ordinary = lesson.scenes.find(scene => scene.key === 'p10');
  for (const [key, count] of [['p05', 4], ['p09', 7]]) {
    const scene = lesson.scenes.find(item => item.key === key);
    const handoff = scene.script.findIndex(beat => beat.setState?.demo === false);
    const demonstration = scene.script.findIndex(beat => beat.waitForDemoResult === true);
    assert.ok(demonstration > 0 && handoff > demonstration);
    assert.equal(scene.gameAudioVersion, 2);
    assert.equal(Object.keys(scene.gameAudio).length, count);
    for (const id of Object.values(scene.gameAudio)) {
      assert.ok(id.startsWith(`${key}-`));
      const index = Number(id.slice(key.length + 1)) - 1;
      const text = scene.script[index]?.say;
      assert.ok(index > handoff && text);
      assert.ok(ordinary.script.every(beat => beat.say !== text));
    }
  }
});
