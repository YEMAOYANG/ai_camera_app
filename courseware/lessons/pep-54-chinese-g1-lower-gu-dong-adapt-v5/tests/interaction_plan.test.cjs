const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const test=require('node:test');
const root=path.join(__dirname,'..');
const plan=require('../qa-interaction-plan.json');

function execute(template,page,recipe) {
  let activity;
  const strip={replaceChildren(){}};
  const K={gameTemplates:{},ready(){},stage:()=>({append(){}}),$:()=>strip,
    game(value){activity=value;}};
  const bot=(...keys)=>({press:key=>keys.includes(key),held:key=>keys.includes(key)});
  const Classic={bot,create:(config,rules)=>({config,rules,draw(){}}),ease:(_,next)=>next,
    validToken:value=>typeof value==='string'&&Boolean(value)};
  const context=vm.createContext({K,Classic,document:{createElement:()=>({})}});
  for(const filename of [`../../kit/game_templates/${template}.js`,`pages/${page}.js`])
    vm.runInContext(fs.readFileSync(path.join(root,filename),'utf8'),context);
  const {rules,config}=activity,level=config.levels[0];rules.validate(level,0);
  const world=rules.reset(level);let correct=0,failures=0;
  const fb={award(){correct++;},lost(){rules.adapt(world,++failures);},fx(){},move(){},
    drop(){},jump(){},resetCheckpoint(){correct=failures=0;}};
  const snapshots=[];
  const tick=(input,ms)=>{
    const frames=Math.ceil(ms/(1000/60));
    for(let i=0;i<frames;i++) rules.update(world,level,
      {press:key=>i===0&&input===key,held:key=>input===key},1/60,fb);
  };
  for(const [index,step] of recipe.steps.entries()){
    tick(step.input,step.holdMs);tick(null,step.settleMs);
    snapshots.push({afterStep:index+1,correct,failures,world:JSON.parse(JSON.stringify(world))});
  }
  return snapshots;
}

test('the actual bounded maze recipe produces two misses, then a real bubble opening and first earned picture',()=>{
  const recipe=plan.scenes[0],rows=execute('bubbleMaze','order-the-frames',recipe);
  assert.equal(rows[3].failures,2);assert.equal(rows[3].correct,0);
  assert.equal(rows[3].world.help,true);assert.equal(rows[6].world.map[1][2],'+');
  assert.equal(rows[7].world.map[1][2],'.');assert.equal(rows[7].correct,0);
  assert.equal(rows[9].correct,1);assert.equal(rows[9].world.i,1);
});

test('the actual depot recipe keeps both wrong placements unawarded and public undo recovers a real matching placement',()=>{
  const rows=execute('sortingDepot','sort-the-clues',plan.scenes[1]);
  assert.equal(rows[18].failures,1);assert.equal(rows[18].correct,0);
  assert.equal(rows[18].world.help,false);
  assert.equal(rows[19].failures,2);assert.equal(rows[19].correct,0);
  assert.equal(rows[19].world.help,true);assert.equal(rows[19].world.wrongGroup,'heard');
  assert.notDeepEqual(rows[20].world.state,rows[19].world.state,'the first public undo actually changes the prior work');
  assert.equal(rows[25].correct,1);assert.equal(rows[25].world.state.items[0],-22);
  assert.equal(rows[25].world.state.items[1],26);
});
