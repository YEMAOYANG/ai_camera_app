import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

function page(name) {
  const context=vm.createContext({K:{ready(){},gameTemplates:{sortingDepot:()=>({}),shutterScout:()=>({})},
    game:()=>({follow(){}}),$:()=>({})}});
  vm.runInContext(readFileSync(new URL('../pages/'+name+'.js',import.meta.url),'utf8'),context);
  return context;
}
const plain=value=>JSON.parse(JSON.stringify(value));
const overlaps=(a,b)=>Math.min(a.left+a.width,b.left+b.width)>Math.max(a.left,b.left)
  && Math.min(a.top+a.height,b.top+b.height)>Math.max(a.top,b.top);

test('enlargements fit blank regions and leave the board and all controls uncovered',()=>{
  const c=page('sort-parts'),board={left:118,top:36.375,width:212,height:119.25};
  const controls=[{left:6,top:44,width:48,height:48},{left:6,top:100,width:48,height:48},
    ...[16,72,128].flatMap(top=>[338,394].map(left=>({left,top,width:48,height:48})))];
  const space=c.pencilCompactSpace(board,58,448,192);
  for(const count of [2,3,4]){
    const boxes=[...c.pencilPictureRows(space.side,count+1),...c.pencilPictureColumns(space.head,count)];
    for(const box of boxes){
      assert(box.left>=0&&box.top>=0&&box.left+box.width<=448&&box.top+box.height<=192);
      assert(box.width>=30&&box.height>=30);
      assert(!overlaps(box,board));assert(controls.every(control=>!overlaps(box,control)));
    }
  }
  assert.equal(c.pencilCompactSpace({left:0,top:0,width:640,height:360},0,640,360),null);
  assert.equal(c.pencilCompactSpace({...board,left:70},58,448,192),null);
});

test('material pictures read public tokens and positions without category answers or routes',()=>{
  const c=page('sort-parts');
  const hidden=()=>{throw new Error('hidden answer or route read');};
  const item={token:'part-tall'},dock={sample:'use-tall',x:5,y:2};
  Object.defineProperty(item,'group',{get:hidden});Object.defineProperty(dock,'group',{get:hidden});
  const world={state:{items:[19]}};Object.defineProperty(world,'route',{get:hidden});
  const game={data:{level:{map:['########'],items:[item],docks:[dock]},w:world}};
  const initial=plain(c.pencilSortPictureModel(game));
  assert.deepEqual(initial,{parts:[{token:'part-tall',docked:false}],purposes:[{token:'use-tall',docked:false}]});
  assert.deepEqual(world.state.items,[19]);
  world.state.items=[-22];
  const accepted=plain(c.pencilSortPictureModel(game));
  assert.equal(accepted.parts[0].docked,true);assert.equal(accepted.purposes[0].docked,true);
  world.state.items=[19];
  assert.deepEqual(plain(c.pencilSortPictureModel(game)),initial);
});

test('photo copies come from actual paint calls, with no saved picture before a hit',()=>{
  const c=page('take-two-views'),calls=[];
  const original=function(...args){calls.push({receiver:this,args});};
  const context={drawImage:original};
  const goal={src:'goal'},live={src:'live'},saved={src:'saved'},unknown={src:'background'};
  const known=new Set(['goal','live','saved']);
  const game={};Object.defineProperty(game,'data',{get(){throw new Error('world or shots read');}});
  const draw=(_,ctx)=>{ctx.drawImage(goal,600,100,80,60);ctx.drawImage(unknown,0,0,1280,720);ctx.drawImage(live,600,300,100,70);};
  const initial=plain(c.pencilCollectPhotoPaint(draw,game,context,known));
  assert.deepEqual(initial,{live:'live',goal:'goal',saved:[]});
  assert.equal(context.drawImage,original);assert.equal(calls.length,3);
  assert(calls.every(call=>call.receiver===context));
  const result=plain(c.pencilCollectPhotoPaint((g,ctx)=>{draw(g,ctx);ctx.drawImage(saved,471,521,82,82);},game,context,known));
  assert.deepEqual(result,{live:'live',goal:'goal',saved:['saved']});
  assert.deepEqual(plain(c.pencilCollectPhotoPaint(draw,game,context,known)),initial);
});

test('photo observation restores the original renderer even when painting fails',()=>{
  const c=page('take-two-views'),original=()=>{},context={drawImage:original};
  assert.throws(()=>c.pencilCollectPhotoPaint(()=>{throw new Error('paint failed');},{},context,new Set()),/paint failed/);
  assert.equal(context.drawImage,original);
});

test('actual approved sprites retain their public positions through canvas transforms',()=>{
  const c=page('take-two-views');
  vm.runInContext(readFileSync(new URL('../../../../courseware/kit/game_templates/classic.js',import.meta.url),'utf8'),c);
  const sprite=vm.runInContext('Classic.sprite',c),stack=[],calls=[];
  let transform={a:2.25,b:0,c:0,d:2.25,e:7,f:11};
  const context={
    getTransform:()=>({...transform}),
    save(){stack.push({...transform});},
    restore(){transform=stack.pop();},
    translate(x,y){transform.e+=transform.a*x+transform.c*y;transform.f+=transform.b*x+transform.d*y;},
    rotate(angle){assert.equal(angle,0);},
    drawImage(...args){calls.push(args);},
  };
  const image=src=>({src,complete:true,naturalWidth:720,naturalHeight:460});
  const live=image('live'),goal=image('goal'),saved=image('saved');
  const known=new Set(['live','goal','saved']),game={};
  Object.defineProperty(game,'data',{get(){throw new Error('world or shots read');}});
  const draw=(_,ctx)=>{sprite(ctx,live,640,338,164,144);sprite(ctx,goal,640,126,78,61);};
  assert.deepEqual(plain(c.pencilCollectPhotoPaint(draw,game,context,known)),{live:'live',goal:'goal',saved:[]});
  assert.deepEqual(plain(c.pencilCollectPhotoPaint((g,ctx)=>{
    draw(g,ctx);sprite(ctx,saved,516,565,82,82);
  },game,context,known)),{live:'live',goal:'goal',saved:['saved']});
  assert.equal(calls.length,5);
  assert.deepEqual(transform,{a:2.25,b:0,c:0,d:2.25,e:7,f:11});
  assert.equal(stack.length,0);
});
