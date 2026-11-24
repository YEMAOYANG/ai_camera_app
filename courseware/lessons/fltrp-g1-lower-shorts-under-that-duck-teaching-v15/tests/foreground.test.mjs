import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

function load(name){
  const context=vm.createContext({K:{ready(){},game(){},gameTemplates:{orchardCatch(){return {};},listenDelivery(){return {};}},onState(){}},console});
  vm.runInContext(fs.readFileSync(new URL('../pages/'+name+'.js',import.meta.url),'utf8'),context);
  return context;
}
const catchPage=load('catch-the-shoes'),delivery=load('deliver-to-owners');
const rect=(left,top,width=48,height=48)=>({left,top,width,height,right:left+width,bottom:top+height});
const utilities=[rect(6,44),rect(6,100)];
const catchControls=[...utilities,rect(338,72),rect(394,72),rect(394,16)];
const deliveryControls=[...utilities,rect(338,72),rect(394,72),rect(338,16),rect(338,128),rect(394,16)];
const board={left:118,top:36.375,width:212,height:119.25};
for(const [kind,page,controls,width] of [['catch',catchPage,catchControls,64],['delivery',delivery,deliveryControls,96]]){
  test(kind+' pictures fit physical minimum and avoid every actual control',()=>{
    const result=page.shoreLayout(kind,board,448,192,controls);assert.equal(result.width,width);assert.equal(result.left,58);
    for(const picture of result.boxes)for(const button of controls)assert.equal(page.shoreOverlaps(picture,button),false);
    assert.equal(result.boxes[1].top+result.boxes[1].height,188);
  });
  test(kind+' rejects missing controls and clipped physical height',()=>{
    assert.equal(page.shoreLayout(kind,board,448,192,controls.slice(1)),null);
    assert.equal(page.shoreLayout(kind,board,448,187,controls),null);
    assert.equal(page.shoreLayout(kind,board,419,192,controls),null);
  });
  test(kind+' independently rejects intersection with any of its controls',()=>{
    controls.forEach((_,i)=>{const altered=controls.map((r,j)=>j===i?rect(59,5):r);assert.equal(page.shoreLayout(kind,board,448,192,altered),null,'control '+i);});
  });
}
function catchGame(){return {auto:true,level:0,state:'play',data:{w:{index:0,fill:[0,0],side:0,delay:0},level:{capacity:[2,1],batches:[[2,0],[1,2]]},progress:0}};}
test('catch result requires actual index, progress and basket increment',()=>{
  const game=catchGame(),initial=catchPage.shoreCatchView(game,null);assert.equal(initial.quantity,2);assert.equal(initial.result,null);
  game.state='between';game.data.w.index=1;game.data.w.fill=[2,0];game.data.progress=1;
  const result=catchPage.shoreCatchView(game,initial.history);assert.equal(result.quantity,2);assert.equal(result.result.quantity,2);assert.equal(result.side,0);
  assert.equal(result.fill[0],2);
});
test('miss cannot fabricate a catch or paired basket',()=>{
  const game=catchGame(),initial=catchPage.shoreCatchView(game,null);game.data.w.delay=.65;
  const miss=catchPage.shoreCatchView(game,initial.history);assert.equal(miss.result,null);assert.equal(miss.fill[0],0);
});
test('fresh world and in-world checkpoint reset clear the previous pair',()=>{
  const game=catchGame(),first=catchPage.shoreCatchView(game,null);game.data.w.index=1;game.data.w.fill=[2,0];game.data.progress=1;game.data.w.delay=.65;
  const won=catchPage.shoreCatchView(game,first.history);assert.ok(won.result);
  game.data.w.index=0;game.data.w.fill=[0,0];game.data.progress=0;game.data.w.delay=1.15;
  assert.equal(catchPage.shoreCatchView(game,won.history).result,null);
  assert.equal(catchPage.shoreCatchView(catchGame(),won.history).result,null);
});
function vanGame(auto=false,level=0){return {auto,level,state:'play',data:{w:{col:4,row:4,carried:null,order:0,goods:new Map([['under',3],['beside',4],['navy',7]]),heading:'up'},level:{orders:[['under','nina']]}}};}
test('child magnifier shows the actual nearby public station, not the answer',()=>{
  const view=delivery.shoreDeliveryView(vanGame());assert.equal(view.station.key,'beside');assert.equal(view.carried,null);
});
test('only the real first teacher demonstration may point to its authored target',()=>{
  assert.equal(delivery.shoreDeliveryView(vanGame(true,0)).station.key,'under');
  assert.equal(delivery.shoreDeliveryView(vanGame(true,1)).station.key,'beside');
});
test('carried display reads actual pickup and clears on fresh handoff',()=>{
  const game=vanGame();game.data.w.carried='navy';game.data.w.row=2;
  const view=delivery.shoreDeliveryView(game);assert.equal(view.carried,'navy');assert.equal(view.station,null);
  assert.equal(delivery.shoreDeliveryView(vanGame()).carried,null);
});
test('decode waits for every picture and rejects failed pixels',async()=>{
  let release;const pending=new Promise(r=>{release=r;});let done=false;
  const waiting=delivery.shoreDecode([{decode:()=>pending,complete:true,naturalWidth:32,naturalHeight:32}]).then(()=>{done=true;});
  await Promise.resolve();assert.equal(done,false);release();await waiting;assert.equal(done,true);
  await assert.rejects(delivery.shoreDecode([{decode:async()=>{},complete:true,naturalWidth:0,naturalHeight:32}]));
});
test('paint confirmation detects cleared pixels independently of layout/cache',()=>{
  for(const page of [catchPage,delivery]){
    assert.equal(page.shoreOpaquePixels(new Uint8ClampedArray(128*4)),0);
    assert.equal(page.shoreOpaquePixels(new Uint8ClampedArray([255,90,20,0,255,90,20,31])),0);
    assert.equal(page.shoreOpaquePixels(new Uint8ClampedArray([255,90,20,32,20,90,80,255])),2);
  }
});
