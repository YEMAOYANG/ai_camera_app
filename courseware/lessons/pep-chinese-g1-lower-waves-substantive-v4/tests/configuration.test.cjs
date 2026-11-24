const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../../../..');
const source = path.resolve(__dirname, '..');
function load(page, template) {
  const config = JSON.parse(fs.readFileSync(path.join(source, 'pages', page+'.config.json')));
  let spec;
  const context = {K:{gameTemplates:{}}, Classic:{
    ease(a,b){return b;}, // Visual interpolation only; no rule-state effect.
    create(c,s){spec=s; return s;}, bot(...keys){return keys;},
    validToken(v){return typeof v==='string' && /^[A-Za-z0-9_-]+$/.test(v);}
  }};
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(root,'courseware/kit/game_templates',template+'.js'),'utf8'),context);
  context.K.gameTemplates[template](config);
  return {config,spec};
}
for(const [page,template] of [['shore-route','bubbleMaze'],['capacity-depot','sortingDepot']]) {
  test(page+' uses the approved unmodified rules and completes all levels twice in VM',()=>{
    const {config,spec}=load(page,template);
    assert.equal(config.levels.length,3);
    for(let round=0;round<2;round++) for(const [index,level] of config.levels.entries()) {
      spec.validate(level,index);
      const state=spec.reset(level); let awards=0,misses=0;
      const fb = new Proxy({}, {get(_,key){return ()=>{if(key==='award')awards++; if(key==='lost')misses++;};}});
      for(let tick=0;tick<30000 && awards<spec.goal(level);tick++) {
        const keys=spec.pilot(state,level);
        spec.update(state,level,{press:k=>keys.includes(k),held:k=>keys.includes(k)},1/30,fb);
      }
      assert.equal(awards,spec.goal(level),page+' round '+round+' level '+index);
      assert.equal(misses,0);
    }
  });
}
test('maze early exit is reachable but not on any planned ordered path',()=>{
  const {config}=load('shore-route','bubbleMaze');
  for(const l of config.levels) {
    const cols=l.map[0].length,flat=l.map.join('');
    let start=flat.indexOf('S');
    for(const target of [...l.route,'E']) {
      const q=[[start,[]]],seen=new Set([start]);let found;
      for(let i=0;i<q.length;i++) {
        const [p,route]=q[i];if(flat[p]===target){found=route;start=p;break;}
        for(const off of [1,cols,-1,-cols]) {
          const n=p+off,v=flat[n];
          if(n<0||n>=flat.length||v==='#'||seen.has(n)||(l.route.includes(v)&&v!==target))continue;
          seen.add(n);q.push([n,[...route,n]]);
        }
      }
      assert.ok(found);if(target!=='E')assert.ok(!found.some(n=>flat[n]==='E'));
    }
    // Early exit is a real child choice, reachable without collecting any token.
    const exit=flat.indexOf('E'),q=[flat.indexOf('S')],seen=new Set(q);
    for(let i=0;i<q.length;i++)for(const off of [1,cols,-1,-cols]){
      const n=q[i]+off,v=flat[n];if(n<0||n>=flat.length||v==='#'||l.route.includes(v)||seen.has(n))continue;seen.add(n);q.push(n);
    }
    assert.ok(seen.has(exit));
  }
});
test('the fourth revision retains the same scenes and original picture quizzes',()=>{
 const old=JSON.parse(fs.readFileSync(path.join(root,'courseware/lessons/pep-chinese-g1-lower-waves-substantive-v3-teaching-bound/lesson.json')));
 const current=JSON.parse(fs.readFileSync(path.join(source,'lesson.json')));
 const revised=new Set(['laugh-and-read','support','gifts','capacity-depot','write-child','retell']);
 assert.deepEqual(current.scenes.map(scene=>scene.key),old.scenes.map(scene=>scene.key));
 for(const s of old.scenes.filter(s=>!revised.has(s.key)))assert.deepEqual(current.scenes.find(x=>x.key===s.key),s);
 for(const s of current.scenes.filter(s=>s.type==='interactive')) {
   assert.equal(s.script.filter(x=>x.highlight).length,3);
   assert.ok(s.script.filter(x=>x.say).reduce((n,x)=>n+x.say.length,0)>=90);
   for(const id of Object.values(s.gameAudio)) {
     const index=Number(id.slice(id.lastIndexOf('-')+1));assert.ok(s.script[index-1].say);
   }
 }
});

for(const [page,template] of [['shore-route','bubbleMaze'],['capacity-depot','sortingDepot']]) {
 test(page+' teacher demonstrates exactly one move before the first award',()=>{
   const {config,spec}=load(page,template);
   const level=config.levels[0];
   spec.validate(level,0);
   const state=spec.reset(level);
   let moves=0;
   let awards=0;
   const feedback=new Proxy({}, {get(_,key){return ()=>{
     if(key==='move')moves++;
     if(key==='award')awards++;
   };}});
   const buttons=spec.pilot(state,level);
   assert.deepEqual(buttons,['right']);
   spec.update(state,level,{press:key=>buttons.includes(key),held:key=>buttons.includes(key)},1/60,feedback);
   assert.equal(moves,1);
   assert.equal(awards,1);
 });
}

test('entering the reachable early maze exit is a mistake, never an award',()=>{
 const {config,spec}=load('shore-route','bubbleMaze');
 for(const l of config.levels) {
  spec.validate(l,0);const w=spec.reset(l);const flat=l.map.join(''),cols=l.map[0].length,exit=flat.indexOf('E');
  w.x=exit%cols-1;w.y=Math.floor(exit/cols);w.hold=0;let awards=0,lost=0;
  const fb=new Proxy({}, {get(_,k){return ()=>{if(k==='award')awards++;if(k==='lost')lost++;};}});
  spec.update(w,l,{press:k=>k==='right',held:()=>false},1/30,fb);
  assert.equal(awards,0);assert.equal(lost,1);assert.equal(w.i,0);
 }
});
