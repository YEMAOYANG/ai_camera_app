import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import vm from 'node:vm';

const read=name=>readFileSync(new URL(name,import.meta.url),'utf8');
const geometry=JSON.parse(execFileSync(process.execPath,
  [fileURLToPath(new URL('../art-source/plane-diagrams.mjs',import.meta.url)),'--describe'],{encoding:'utf8'}));
const dt=1/60;
const epsilon=1e-8;

function signedArea(polygon){
  return polygon.reduce((sum,p,i)=>{
    const q=polygon[(i+1)%polygon.length];
    return sum+p[0]*q[1]-p[1]*q[0];
  },0)/2;
}

function overlap(subject,boundary){
  const boundaryOrder=signedArea(boundary)>0?boundary:[...boundary].reverse();
  let points=subject;
  for(const [index,a] of boundaryOrder.entries()){
    const b=boundaryOrder[(index+1)%boundaryOrder.length];
    const side=p=>(b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]);
    const next=[];
    for(const [i,q] of points.entries()){
      const p=points[(i+points.length-1)%points.length];
      const from=side(p),to=side(q);
      if((from>=-epsilon)!==(to>=-epsilon)){
        const t=from/(from-to);
        next.push([p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t]);
      }
      if(to>=-epsilon)next.push(q);
    }
    points=next;
  }
  return Math.abs(signedArea(points));
}

function partition(outline,parts){
  for(const [i,part] of parts.entries()){
    const area=Math.abs(signedArea(part));
    assert.ok(Math.abs(area-overlap(part,outline))<epsilon);
    for(const other of parts.slice(i+1))assert.ok(overlap(part,other)<epsilon);
  }
  const total=parts.reduce((sum,p)=>sum+Math.abs(signedArea(p)),0);
  assert.ok(Math.abs(total-Math.abs(signedArea(outline)))<epsilon);
}

function game(page,template){
  let options;
  const K={ready(){},$(){return {style:{},addEventListener(){}};},draw:{rr(){}},
    game(value){options=value;}};
  const scope=vm.createContext({K,Image:class {complete=true;naturalWidth=220;},
    capture:(config,rules)=>({config,rules})});
  vm.runInContext(read('../../../kit/game_templates/classic.js')+'\nClassic.create = capture;',scope);
  vm.runInContext(read('../../../kit/game_templates/'+template+'.js'),scope);
  vm.runInContext(read('../pages/'+page+'.js'),scope);
  return options;
}

function feedback(){
  const f={hits:[],misses:[],move(){},drop(){},jump(){},fx(){}};
  f.award=(x,y)=>f.hits.push([x,y]);
  f.lost=(x,y)=>f.misses.push([x,y]);
  return f;
}

function pilot({rules},level){
  rules.validate(level);
  const world=rules.reset(level);
  const result=feedback();
  for(let frame=0;frame<7200&&result.hits.length<rules.goal(level);frame++){
    rules.update(world,level,rules.pilot(world,level,dt),dt,result);
  }
  assert.equal(result.hits.length,rules.goal(level));
  assert.deepEqual(result.misses,[]);
  return {world,result};
}

function tryWithoutAiming(rules,level){
  const world=rules.reset(level);
  const result=feedback();
  for(let frame=0;frame<62;frame++){
    rules.update(world,level,{held:()=>false,press:key=>frame===0&&key==='action'},dt,result);
  }
  assert.deepEqual([result.hits.length,result.misses.length,world.help],[0,1,false]);
}

test('教学图和补形题内每片都在目标轮廓内，片间不重叠且面积恰好覆盖',()=>{
  for(const {outline,parts} of Object.values(geometry.samples))partition(outline,parts);
  for(const {outline,given,patch} of Object.values(geometry.patchSets))partition(outline,[...given,patch]);
  const {outline,given,patch}=geometry.quizTri;
  partition(outline,[...given,patch]);
});

test('三张方片的两份简图保留各块位置与整边接缝',()=>{
  const {corner,row}=geometry.recordedDesigns;
  for(const design of [corner,row]){
    assert.equal(new Set(design.cells.map(([x,y])=>`${x},${y}`)).size,3);
    assert.equal(design.parts.length,3);
    let shared=0;
    for(const [i,[x,y]] of design.cells.entries()){
      assert.deepEqual(design.parts[i],[[x,y],[x+1,y],[x+1,y+1],[x,y+1]]);
      for(const [xx,yy] of design.cells.slice(i+1))if(Math.abs(x-xx)+Math.abs(y-yy)===1)shared++;
    }
    assert.equal(shared,2);
  }
  assert.deepEqual(corner.cells,[[0,0],[0,1],[1,1]]);
  assert.deepEqual(row.cells,[[0,0],[1,0],[2,0]]);
});

test('拼桥按当前方向与格位补上，三关都走真实旋转和落下规则',()=>{
  const spec=game('replace-the-tile','shapeBridge');
  assert.deepEqual(Array.from(spec.config.levels,level=>level.slots.length),[2,2,3]);
  for(const [index,level] of spec.config.levels.entries()){
    const {world,result}=pilot(spec,level);
    assert.equal(world.filled.size,level.slots.length);
    if(index===0)assert.deepEqual(result.hits[0],[673,413]);
  }
  tryWithoutAiming(spec.rules,spec.config.levels[0]);
});

test('弹珠命中的是对应边长和朝向的缺口，保留实际完成图',()=>{
  const spec=game('matching-missing-piece','magnetMarbles');
  assert.deepEqual(Array.from(spec.config.levels,level=>level.queue.length),[2,2,3]);
  for(const [index,level] of spec.config.levels.entries()){
    for(const value of level.queue){
      const key=value.slice(2);
      assert.ok(geometry.patchSets[key]);
      assert.deepEqual(Array.from(level.pairs.filter(p=>p[0]===value),p=>p[1]),['g-'+key]);
    }
    assert.equal(spec.config.cues[index].steps.length,level.queue.length);
    const {world}=pilot(spec,level);
    assert.equal(world.targets.filter(t=>t.used).length,level.queue.length);
  }
  tryWithoutAiming(spec.rules,spec.config.levels[0]);
  const rendered=[];
  const context={fill(){},drawImage(p){rendered.push(p.src);}};
  spec.drawTop({auto:true,state:'between',data:{level:spec.config.levels[0],progress:1}},context);
  assert.deepEqual(rendered,['__IMG:filled-narrow__']);
});

test('拼桥的首个演示动作真实使用右移并落在教师指的空位', () => {
  const { config, rules } = game('replace-the-tile', 'shapeBridge');
  const level = config.levels[0];
  const world = rules.reset(level);
  const result = feedback();
  const inputs = [];
  for (let frame = 0; frame < 120 && result.hits.length === 0; frame++) {
    const next = rules.pilot(world, level, dt);
    for (const key of ['left', 'right', 'up', 'action']) {
      if ((next.held(key) || next.press(key)) && inputs.at(-1) !== key) inputs.push(key);
    }
    rules.update(world, level, next, dt, result);
  }
  assert.deepEqual(inputs, ['right', 'action']);
  assert.deepEqual(result.hits, [[673, 413]]);
  assert.deepEqual([...world.filled], [0]);
  assert.match(read('../pages/replace-the-tile.html'), /id="bridge-demo-slot"[^>]+left:607px;top:380px;width:132px;height:66px/);
});

test('两个游戏只演示首个结果，接手复位后才登记同页专音', () => {
  const lesson = JSON.parse(read('../lesson.json'));
  const games = lesson.scenes.filter((scene) => scene.type === 'interactive');
  assert.equal(games.length, 2);
  let registered = 0;
  for (const scene of games) {
    assert.equal(scene.gameAudioVersion, 2);
    assert.deepEqual(scene.script[0], { setState: { demo: true, level: 1, pause: true } });
    const waits = scene.script.filter((step) => step.waitForDemoResult);
    assert.deepEqual(waits, [{ setState: { pause: false }, waitForDemoResult: true }]);
    const handoffIndex = scene.script.findIndex((step) => step.setState?.demo === false);
    assert.ok(handoffIndex > scene.script.indexOf(waits[0]));
    assert.deepEqual(scene.script[handoffIndex].setState, { demo: false, level: 1, pause: false });
    for (const id of Object.values(scene.gameAudio)) {
      assert.match(id, new RegExp(`^${scene.key}-[1-9][0-9]*$`));
      const beat = Number(id.split('-').at(-1)) - 1;
      assert.ok(beat > handoffIndex && typeof scene.script[beat].say === 'string');
      registered++;
    }
  }
  assert.equal(registered, 14);
});

test('小兔的两个动作帧保留原图内容且四角透明', async () => {
  const require = createRequire(new URL('../../../../student-web/package.json', import.meta.url));
  const sharp = require('sharp');
  for (const name of ['rabbit-ready', 'rabbit-hop']) {
    const original = fileURLToPath(new URL(`../assets/${name}.png`, import.meta.url));
    const cutout = fileURLToPath(new URL(`../assets/${name}-cutout.png`, import.meta.url));
    const { data, info } = await sharp(cutout).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const old = await sharp(original).removeAlpha().raw().toBuffer();
    const pixel = (x, y) => (y * info.width + x) * 4;
    assert.equal(info.channels, 4);
    for (const x of [0, info.width - 1]) {
      for (const y of [0, info.height - 1]) assert.equal(data[pixel(x, y) + 3], 0);
    }
    const inside = pixel(234, 175);
    assert.equal(data[inside + 3], 255);
    assert.deepEqual(data.slice(inside, inside + 3), old.slice(inside / 4 * 3, inside / 4 * 3 + 3));
  }
});
