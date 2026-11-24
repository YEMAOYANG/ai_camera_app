import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

function source(width,height){
  const page=vm.createContext({innerWidth:width,innerHeight:height,K:{ready(){},game(){},onState(){},gameTemplates:{orchardCatch:()=>({})}}});
  vm.runInContext(fs.readFileSync(new URL('../pages/catch-the-shoes.js',import.meta.url),'utf8'),page);return page;
}
function game(){return {auto:true,autoLoop:true,level:0,state:'play',paused:true,
  data:{w:{index:0,fill:[0,0],side:0,delay:0},level:{capacity:[2,1],batches:[[2,0],[1,2]]},progress:0}};}

for(const [width,height,board] of [
  [448,192,{left:118,top:36.375,width:212,height:119.25}],
  [640,360,{left:0,top:0,width:640,height:360}],
  [1000,563,{left:0,top:.25,width:1000,height:562.5}],
  [1280,720,{left:0,top:0,width:1280,height:720}]
])test('the real first bunch points to its exact landing through c5/c9 and retains it after c13: '+width+'x'+height,()=>{
  const page=source(width,height),g=game(),first=page.shoreCatchView(g,null);
  const target=page.shoreWorldBox(board,{left:295,top:222,width:110,height:74});
  const guide=page.shoreLandingGuide(g,first,board,target);
  assert.equal(guide.landing,350);assert.equal(guide.sourceIndex,0);
  assert.equal(guide.mark.width,108*board.width/1280);
  assert.ok(Math.abs(guide.arrow.from.x-(target.left+target.width/2))<1e-8);
  assert.ok(Math.abs(guide.arrow.to.x-(board.left+350*board.width/1280))<1e-8);
  assert.ok(guide.arrow.from.y>target.top+target.height&&guide.arrow.to.y<guide.mark.top);
  assert.ok(guide.arrow.to.y-guide.arrow.from.y>=8);
  // c6/c8 only change teacher highlights; neither can change physical target.
  assert.deepEqual(JSON.parse(JSON.stringify(page.shoreLandingGuide(g,first,board,target))),JSON.parse(JSON.stringify(guide)));
  g.paused=false;
  assert.equal(page.shoreLandingGuide(g,first,board,target).arrow,null);
  g.data.w.index=1;g.data.w.fill=[2,0];g.data.progress=1;g.state='between';
  const result=page.shoreCatchView(g,first.history);
  assert.equal(result.result.quantity,2);assert.equal(result.fill[0],2);
  assert.equal(result.sourceIndex,0);assert.equal(result.landing,350,'the next batch is right930 and must not move this first-result line');
  const nextTarget=page.shoreWorldBox(board,{left:875,top:222,width:110,height:74});
  const after=page.shoreLandingGuide(g,result,board,nextTarget);
  assert.equal(after.phase,'result');assert.equal(after.landing,350);assert.equal(after.arrow,null);
  assert.deepEqual(JSON.parse(JSON.stringify(after.mark)),JSON.parse(JSON.stringify(guide.mark)));
});

test('a new teacher world, child, later level, or unobserved catch cannot retain the old first result',()=>{
  const page=source(448,192),board={left:118,top:36.375,width:212,height:119.25},g=game();
  const first=page.shoreCatchView(g,null);
  for(const changes of [{auto:false},{autoLoop:false},{level:1}]){
    assert.equal(page.shoreLandingGuide({...g,...changes},first,board,{left:170,top:70,width:18,height:12}),null);
  }
  g.data.w.index=1;g.data.progress=1;g.state='between';
  const notCaught=page.shoreCatchView(g,first.history);
  assert.equal(notCaught.result,null);
  assert.equal(page.shoreLandingGuide(g,notCaught,board,null),null);
  const fresh=game(),view=page.shoreCatchView(fresh,first.history);
  assert.equal(view.result,null);assert.equal(view.landing,350);
});

test('prepare requires the actual visible target and never fabricates a path from a missing or invalid box',()=>{
  const page=source(448,192),g=game(),view=page.shoreCatchView(g,null),board={left:118,top:36.375,width:212,height:119.25};
  for(const box of [null,{left:170,top:70,width:0,height:12},{left:-1,top:70,width:18,height:12},{left:170,top:120,width:18,height:12}]){
    assert.equal(page.shoreLandingGuide(g,view,board,box),null);
  }
});

test('the mark cannot paint over the real trolley or basket, and does not change horizontal span',()=>{
  const page=source(448,192),board={left:118,top:36.375,width:212,height:119.25};
  const mark=page.shoreLandingMark(board,350),player=page.shoreWorldBox(board,{left:250,top:458,width:200,height:126});
  const calls=[],c={save(){},restore(){},beginPath(){},rect(...p){calls.push(['rect',...p]);},clip(mode){calls.push(['clip',mode]);},fillRect(...p){calls.push(['fill',...p]);}};
  assert.equal(page.shorePaintLanding(c,board,mark,player),true);
  assert.deepEqual(calls.find(row=>row[0]==='clip'),['clip','evenodd']);
  const fills=calls.filter(row=>row[0]==='fill');assert.ok(Math.abs(fills[1][3]-108)<1e-8);
  const hole=calls.filter(row=>row[0]==='rect')[1];
  for(const [actual,expected] of hole.slice(1).map((value,i)=>[value,[250,458,200,126][i]]))assert.ok(Math.abs(actual-expected)<1e-8);
});
