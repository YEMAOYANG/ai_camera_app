import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

function lesson(page, template) {
  let captured;
  const context = vm.createContext({ Image: class { naturalWidth=680; naturalHeight=325; }, Map,
    Classic: { box() {}, center() {}, sprite() {}, token() {}, validToken: value=>typeof value==='string',
      ease: (_from,to)=>to, bot: key=>({press:k=>k===key,held:k=>k===key}),
      create(config,model) { config.levels.forEach(model.validate); captured={config,model}; return {draw(){},update(){}}; } },
    K: { ready(){}, $$:()=>[], gameTemplates:{}, game:()=>({follow(){}}) } });
  vm.runInContext(readFileSync(new URL(`../../../kit/game_templates/${template}.js`,import.meta.url),'utf8'),context);
  vm.runInContext(readFileSync(new URL(`../pages/${page}.js`,import.meta.url),'utf8'),context);
  return {context,...captured};
}
const delivery=lesson('deliver-the-group','listenDelivery');
const sorting=lesson('sort-one-or-many','sortingDepot');
const input=key=>({press:value=>value===key,held:()=>false});
const feedback={fx(){},drop(){},award(){},lost(){},move(){},resetCheckpoint(){}};
const controls=[[6,44],[6,100],[338,72],[394,72],[338,16],[338,128],[394,16]]
  .map(([left,top])=>({left,top,width:48,height:48}));

test('delivery inspection follows the actual car bay, including a wrong colored card',()=>{
  const level=delivery.config.levels[0],w=delivery.model.reset(level);
  const g={data:{w,level}};
  assert.equal(delivery.context.deliveryPictureView(g).station.id,'white2');
  assert.equal(delivery.context.deliveryPictureView(g).alternate.id,'brown2');
  w.col=2;
  assert.equal(delivery.context.deliveryPictureView(g).station.id,'brown2');
  delivery.model.update(w,level,input('action'),0,feedback);
  assert.equal(delivery.context.deliveryPictureView(g).carried,null,'a wrong pickup cannot manufacture carried art');
  w.row=2;
  assert.equal(delivery.context.deliveryPictureView(g).station,null);
});

test('real delivery pickup and reset drive the carried picture without reading the expected answer',()=>{
  const level=delivery.config.levels[0],w=delivery.model.reset(level);
  const g={data:{w,level}};
  delivery.model.update(w,level,input('action'),0,feedback);
  assert.equal(w.carried,'white2');
  assert.equal(delivery.context.deliveryPictureView(g).carried,'white2');
  assert.equal(delivery.context.deliveryPictureView(g).station,null);
  g.data.w=delivery.model.reset(level);
  assert.equal(delivery.context.deliveryPictureView(g).carried,null);
  assert.equal(delivery.context.deliveryPictureView(g).station.id,'white2');
});

test('sorting first success is the actual parked card; a new room clears that result',()=>{
  const level=sorting.config.levels[0],w=sorting.model.reset(level);
  const g={data:{w,level}};
  assert.equal(sorting.context.sortingPictureView(g).token,'one-monkey');
  assert.equal(sorting.context.sortingPictureView(g).parked,false);
  assert.equal(sorting.context.sortingPictureView(g).group,null,'the inspector does not disclose a destination before a push');
  sorting.model.update(w,level,input('right'),0,feedback);
  assert.ok(w.state.items[0]<0);
  assert.equal(sorting.context.sortingPictureView(g).parked,true);
  assert.equal(sorting.context.sortingPictureView(g).group,'one');
  g.data.w=sorting.model.reset(level);
  assert.equal(sorting.context.sortingPictureView(g).parked,false);
});

test('sorting a real wrong-category push cannot display a successful result',()=>{
  const level=sorting.config.levels[0];
  const w=sorting.model.reset(level),g={data:{w,level}};
  // Walk above the first single-animal card, then try pushing it down into
  // the many-animal dock in this lesson's actual, unchanged first room.
  for(const key of ['up','right','down'])sorting.model.update(w,level,input(key),1,feedback);
  assert.equal(w.wrongGroup,'one');
  assert.equal(sorting.context.sortingPictureView(g).parked,false);
  assert.equal(sorting.context.sortingPictureView(g).group,null);
});

test('both pictures fit beside the real board and all seven Native controls',()=>{
  for(const [context,fn] of [[delivery.context,'deliveryPictureLayout'],[sorting.context,'sortingPictureLayout']]){
    const layout=context[fn](58,160,448,192,controls);
    assert.ok(layout);
    assert.equal(layout[0].width,96);assert.equal(layout[1].height,88);
    assert.equal(context[fn](58,153,448,192,controls),null);
    assert.equal(context[fn](58,160,448,187,controls),null);
    assert.equal(context[fn](58,160,448,192,controls.slice(1)),null);
    for(let index=0;index<controls.length;index++){
      const covered=controls.map((c,i)=>i===index?{...c,left:60,top:110}:c);
      assert.equal(context[fn](58,160,448,192,covered),null);
    }
  }
});

test('the highlight paint cannot intrude into a control or escape the parent clip',()=>{
  for(const [context,fn] of [[delivery.context,'deliveryPictureLayout'],[sorting.context,'sortingPictureLayout']]){
    const near=controls.map((box,index)=>index===0?{...box,width:50}:box);
    assert.equal(context[fn](58,160,448,192,near),null,'an unscaled outline needs its own clearance');
    assert.equal(context[fn](58,156,448,192,controls),null,'the map must remain clear of the outer paint');
    assert.equal(context[fn](58,160,448,190,controls),null,'an unclipped canvas does not prove its outline fits');
    assert.ok(context[fn](58,160,448,192,controls));
  }
});
