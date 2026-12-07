const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const manuscript = JSON.parse(readFileSync(path.join(root,'manuscript.json')));
const lesson = JSON.parse(readFileSync(path.join(root,'lesson.json')));
const stock = path.resolve(root, '../../kit/game_templates');

function load(page, template) {
  let registered = false;
  const browserGlobals = {
    K: { ready() {}, game() { registered = true; } },
    Image: class {},
    document: { querySelector() { return {querySelector() { return {}; }}; } }
  };
  const code = [path.join(stock,'classic.js'),path.join(stock,template+'.js'),
    path.join(root,'pages',page+'.js')].map(p=>readFileSync(p,'utf8')).join('\n');
  const context = vm.createContext(browserGlobals);
  vm.runInContext(code,context);
  assert.ok(registered);
  return JSON.parse(vm.runInContext('JSON.stringify(config)',context));
}

test('both approved template constructors admit all six levels and correct cue bindings',()=>{
  for (const [id, page, template] of [['p04','station-maze','bubbleMaze'],['p05','beat-counts','magnetMarbles']]) {
    const config=load(page,template);
    const scene=lesson.scenes.find(entry=>entry.key===id);
    for(const [i,level] of config.levels.entries()){
      const [initial, first, second]=level.timeline;
      const beforeFinal=initial+first, final=beforeFinal+second;
      assert.ok([initial,beforeFinal,final].every(n=>n>=0&&n<=10));
      if(id==='p04'){
        assert.deepEqual(level.outcomes,[beforeFinal,final]);
        assert.ok(level.listenOnly);
      }else{
        assert.deepEqual(level.pairs, [['first','count-'+beforeFinal],['second','count-'+final]]);
        for(const [,answer] of level.pairs)assert.equal(level.targets.filter(target=>target.value===answer).length,1);
      }
      for(const [role,cue] of Object.entries(manuscript.games[id].levels[i].cues)){
        assert.equal(config.cues[i][role],cue.id);
        const position=Number(scene.gameAudio[cue.id].split('-')[1])-1;
        assert.equal(scene.script[position].say,cue.text);
      }
    }
  }
});
