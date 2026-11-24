const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const test=require('node:test');
const source=path.resolve(__dirname,'..');
const assets=JSON.parse(readFileSync(path.join(source,'asset-sources.json'),'utf8')).assets;

function load(name){
  const K={ready(){},stage:()=>({append(){}}),$:()=>({}),game(){},onState:state=>state,
    gameTemplates:{sortingDepot:()=>({draw(){}}),magnetMarbles:()=>({draw(){}})}};
  const context=vm.createContext({K,module:{exports:{}},console});
  vm.runInContext(readFileSync(path.join(source,'pages',name+'.js'),'utf8'),context);
  return {...context.module.exports,K};
}

// An independent search applies the public movement and mathematical-category
// rules. It does not call the template's solver or a course-supplied solution.
function canFinish(level){
  const cols=level.map[0].length,floor=level.map.join(''),dock=new Map(level.docks.map(d=>[d.y*cols+d.x,d]));
  const groups=level.items.map(i=>assets[i.token].meaning.group),start={p:floor.indexOf('S'),items:level.items.map(i=>i.y*cols+i.x)};
  const distance=(a,b)=>Math.abs(a%cols-b%cols)+Math.abs(Math.floor(a/cols)-Math.floor(b/cols));
  const score=(s,cost)=>cost+3*s.items.reduce((sum,p,i)=>p<0?sum:sum+Math.min(...[...dock].filter(([,d])=>d.group===groups[i]).map(([q])=>distance(p,q))),0);
  const queue=new Map(),seen=new Set();
  function put(s,cost){const key=s.p+':'+s.items.join(',');if(seen.has(key))return;seen.add(key);const rank=score(s,cost);if(!queue.has(rank))queue.set(rank,[]);queue.get(rank).push({s,cost});}
  put(start,0);
  for(let n=0;queue.size&&n<100000;n++){
    const best=Math.min(...queue.keys()),bucket=queue.get(best),{s,cost}=bucket.pop();if(!bucket.length)queue.delete(best);
    if(s.items.every(p=>p<0))return true;
    for(const [dx,dy]of [[-1,0],[1,0],[0,-1],[0,1]]){
      const step=p=>{const x=p%cols+dx,y=Math.floor(p/cols)+dy;return x<0||x>=cols||y<0||y>=level.map.length?-1:y*cols+x;};
      const at=step(s.p);if(at<0||floor[at]==='#'||dock.has(at))continue;
      const index=s.items.indexOf(at);if(index<0){put({p:at,items:s.items},cost+1);continue;}
      const end=step(at),target=dock.get(end);
      if(end<0||floor[end]==='#'||s.items.includes(end)||s.items.includes(-1-end)||target&&target.group!==groups[index])continue;
      const items=s.items.slice();items[index]=target?-1-end:end;put({p:at,items},cost+1);
    }
  }
  return false;
}

test('each classification token and dock represents its actual unknown, and every level is solvable',()=>{
  const {config}=load('sort-the-unknown');
  for(const level of config.levels){
    for(const item of level.items)assert.equal(assets[item.token].meaning.group,item.group);
    for(const dock of level.docks)assert.equal(assets[dock.sample].meaning.group,dock.group);
    assert.equal(canFinish(level),true);
  }
});

test('teacher/child changes replace mathematical data without changing approved movement groups',()=>{
  const {config,K}=load('sort-the-unknown'),groups=config.levels[0].items.map(i=>i.group).join(',');
  K.onState({demo:true});assert.equal(config.levels[0].items[0].token,'sort-whole-1');
  K.onState({demo:false});assert.equal(config.levels[0].items[0].token,'sort-whole-2');
  assert.equal(config.levels[0].items.map(i=>i.group).join(','),groups);
});

test('nearby classification views do not choose a mathematically matching dock on the player’s behalf',()=>{
  const {config,projectSortRelations}=load('sort-the-unknown');
  const level={...config.levels[0],docks:[{x:5,y:3,sample:'dock-whole',group:'whole'},{x:5,y:2,sample:'dock-gap',group:'gap'}]};
  const world={state:{p:20,items:[20,27]},ox:0,oy:0,s:40};
  const view=projectSortRelations({data:{w:world,level,progress:0}});
  assert.equal(view.panels[0].token,'sort-whole-2');assert.equal(view.panels[1].token,'dock-gap');
  assert.equal(view.panels.some(p=>p.accepted),false);
});

test('a successful real park is retained for confirmation and a new world clears it',()=>{
  const {config,projectSortRelations}=load('sort-the-unknown'),level=config.levels[0];
  const world={state:{p:18,items:[19,27]},ox:0,oy:0,s:40},game={data:{w:world,level,progress:0}};
  const before=projectSortRelations(game);
  world.state={p:20,items:[-22,27]};game.data.progress=1;
  const result=projectSortRelations(game,before.history);assert.equal(result.panels.every(p=>p.accepted),true);
  game.data={w:{...world,state:{p:18,items:[19,27]}},level,progress:0};
  assert.equal(projectSortRelations(game,result.history).panels.some(p=>p.accepted),false);
});

test('each marble question has exactly one unused quantity target, including the teacher alternative',()=>{
  const {config,K,relationAnswers}=load('aim-at-the-needed-count');
  for(const level of config.levels){
    for(const question of level.queue){
      const expected=assets[question].meaning.answer;assert.equal(relationAnswers[question],expected);
      assert.equal(level.targets.filter(t=>level.matches(question,t.value)).length,1);
    }
  }
  K.onState({demo:true});assert.equal(config.levels[0].queue[0],'teacher-14-minus-6');
  assert.equal(config.levels[0].targets.filter(t=>config.levels[0].matches(config.levels[0].queue[0],t.value))[0].value,14-6);
  K.onState({demo:false});assert.equal(config.levels[0].queue[0],'child-11-plus-4');
  assert.equal(config.levels[0].targets.filter(t=>config.levels[0].matches(config.levels[0].queue[0],t.value))[0].value,11+4);
});

test('marble foreground follows actual aim, then an actual used hit, then clears at handoff',()=>{
  const {config,K,projectMarbleRelations}=load('aim-at-the-needed-count');K.onState({demo:true});
  const level=config.levels[0],world={x:640,y:534,vx:0,vy:0,angle:0,air:false,i:0,time:0,delay:0,targets:level.targets.map(t=>({...t,used:false}))};
  const game={auto:false,state:'play',data:{w:world,level,progress:0}},before=projectMarbleRelations(game);
  assert.equal(before.panels[0].token,'teacher-14-minus-6');assert.equal(before.panels[1].token,'15');
  const pointed=projectMarbleRelations(game,before.history,{x:400,y:229});assert.equal(pointed.panels[1].token,'8');
  world.targets[0].used=true;world.locked=world.targets[0];world.i=1;world.delay=.32;game.data.progress=1;
  const hit=projectMarbleRelations(game,before.history);assert.equal(hit.panels[0].token,'teacher-14-minus-6');assert.equal(hit.panels[1].token,'8');assert.equal(hit.panels.every(p=>p.accepted),true);
  K.onState({demo:false});game.data={w:{...world,i:0,locked:null,delay:0,targets:level.targets.map(t=>({...t,used:false}))},level,progress:0};
  const reset=projectMarbleRelations(game,hit.history);assert.equal(reset.panels[0].token,'child-11-plus-4');assert.equal(reset.panels.some(p=>p.accepted),false);
});
