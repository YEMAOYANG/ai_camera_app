import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';

const root=new URL('../',import.meta.url);
const maze=fs.readFileSync(new URL('pages/take-the-number-cards.js',root),'utf8');
const delivery=fs.readFileSync(new URL('pages/deliver-by-number.js',root),'utf8');
const publicModels=vm.runInNewContext(maze.slice(0,maze.indexOf('const rwMazeLevels'))+'\n'+delivery.slice(0,delivery.indexOf('const rwDeliveryLevels'))+'\n({rwTakenCards,rwMazeNeighbor,rwDeliveryPublic,rwMazeBoxes,rwDeliveryBoxes,rwOverlaysClear})');
test('lazy finish and level-card overlays that do not yet exist cannot hide the teaching pictures',()=>{
  const root={getElementById:id=>id==='ready'?{classList:{contains:name=>name==='gone'}}:null};
  assert.equal(publicModels.rwOverlaysClear(root),true);
});
test('an existing visible start, finish or level overlay still hides the teaching pictures',()=>{
  for(const visible of ['ready','finish','gcard']){
    const root={getElementById:id=>({classList:{contains:name=>name==='gone'&&id!==visible}})};
    assert.equal(publicModels.rwOverlaysClear(root),false);
  }
});
test('an empty maze board never reads or prints the future route',()=>{
  const level={get route(){throw new Error('future answer read');}};
  assert.equal(publicModels.rwTakenCards({data:{w:{i:0},level}}).length,0);
});
test('only actually acquired cards appear and a handoff reset clears them',()=>{
  const level={route:new Proxy(['3','0'],{get(target,key){if(key==='1')throw new Error('uncollected card read');return target[key];}})};
  assert.deepEqual([...publicModels.rwTakenCards({data:{w:{i:1},level}})],['3']);
  assert.deepEqual([...publicModels.rwTakenCards({data:{w:{i:0},level}})],[]);
});
test('the magnified maze card is the actual public neighbor even if it is wrong',()=>{
  const world={map:[['.','0','.'],['.','.','.']],x:0,y:0,dir:'right'};
  const game={data:{w:world,get level(){throw new Error('hidden route read');}}};
  assert.equal(publicModels.rwMazeNeighbor(game),'0');
  world.dir='down';assert.equal(publicModels.rwMazeNeighbor(game),null);
  world.x=1;assert.equal(publicModels.rwMazeNeighbor(game),'0');
});
test('delivery uses current station and actual cargo without looking at orders',()=>{
  const world={row:4,col:4,goods:new Map([['p31',4],['p32',1]]),recipients:new Map([['n31',6]]),carried:null,
    get order(){throw new Error('hidden answer read');}};
  const game={data:{w:world,get level(){throw new Error('hidden order read');}}};
  assert.equal(publicModels.rwDeliveryPublic(game).nearby,'p31');
  assert.equal(publicModels.rwDeliveryPublic(game).carried,null);
  world.row=2;world.carried='p31';
  assert.equal(publicModels.rwDeliveryPublic(game).nearby,null);
  assert.equal(publicModels.rwDeliveryPublic(game).carried,'p31');
  world.row=4;world.col=4;world.carried=null;
  assert.equal(publicModels.rwDeliveryPublic(game).carried,null);
});
test('the compact knowledge panels use the physical board frame, not a fixed 640 canvas',()=>{
  const board={left:118,top:30,width:212,height:119.25,right:330};
  const mazeBoxes=publicModels.rwMazeBoxes(board,448,192,58);
  assert.equal(mazeBoxes.places.width,212);
  assert.ok(mazeBoxes.quantity.left+mazeBoxes.quantity.width<board.left);
  const deliveryBoxes=publicModels.rwDeliveryBoxes(board,448,192,58);
  assert.ok(deliveryBoxes.carried.left>board.right);
  assert.ok(deliveryBoxes.carried.left+deliveryBoxes.carried.width<=448);
});
test('a completed delivery remains visible but a new handoff cannot inherit it',()=>{
  const world={row:0,col:6,goods:new Map([['p31',4]]),recipients:new Map([['n31',6]]),carried:null,delivered:new Map()};
  const game={data:{w:world}};
  assert.equal(publicModels.rwDeliveryPublic(game).delivered,null);
  world.delivered.set('n31','p31');
  assert.equal(publicModels.rwDeliveryPublic(game).delivered.parcel,'p31');
  assert.equal(publicModels.rwDeliveryPublic(game).delivered.recipient,'n31');
  world.row=2;
  assert.equal(publicModels.rwDeliveryPublic(game).delivered.parcel,'p31');
  game.data.w={row:4,col:4,goods:world.goods,recipients:world.recipients,carried:null,delivered:new Map()};
  assert.equal(publicModels.rwDeliveryPublic(game).delivered,null);
});

function mechanics(filename,entry){
  const context={K:{gameTemplates:{}},Classic:{box(){},text(){},ease:(x,t)=>t,center:(x,y,w,h)=>({x,y,w,h}),
    bot:(...keys)=>({held:k=>keys.includes(k),press:k=>keys.includes(k)}),sprite(){},token(){},
    validToken:v=>typeof v==='string'&&/^[a-zA-Z0-9-]+$/.test(v),
    create:(config,mechanic)=>{config.levels.forEach(mechanic.validate);return {config,mechanic};}}};
  vm.runInNewContext(fs.readFileSync(new URL('../../../kit/game_templates/'+filename,import.meta.url),'utf8'),context);
  return context.K.gameTemplates[entry];
}
function levels(code,name,end){
  return vm.runInNewContext(code.slice(code.indexOf('const '+name),code.indexOf(end))+'\n'+name);
}
test('both exact configurations satisfy the actual approved template validators',()=>{
  const a=levels(maze,'rwMazeLevels','const rwCounterPictures');
  const b=levels(delivery,'rwDeliveryLevels','const rwDeliveryPictures');
  assert.equal(mechanics('bubbleMaze.js','bubbleMaze')({levels:a}).config.levels.length,5);
  assert.equal(mechanics('listenDelivery.js','listenDelivery')({levels:b}).config.levels.length,3);
});
test('the real delivery mechanic can finish every authored order using its own pilot',()=>{
  const b=levels(delivery,'rwDeliveryLevels','const rwDeliveryPictures');
  const {mechanic}=mechanics('listenDelivery.js','listenDelivery')({levels:b});
  for(const level of b){
    const world=mechanic.reset(level);let won=0;
    const feedback={fx(){},move(){},jump(){},drop(){},lost(){},award(){won++;}};
    for(let frame=0;frame<18000&&won<level.orders.length*2;frame++){
      mechanic.update(world,level,mechanic.pilot(world,level,1/60),1/60,feedback);
    }
    assert.equal(won,level.orders.length*2);
    assert.equal(world.order,level.orders.length);
  }
});
