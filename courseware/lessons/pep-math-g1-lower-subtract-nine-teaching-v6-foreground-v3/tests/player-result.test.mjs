import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';

const node={style:{},addEventListener(){}};
const page=vm.createContext({Image:class{},K:{ready(){},$:()=>node,$$:()=>[],onState(){},game(){},gameTemplates:{fallingTiles:()=>({})}}});
vm.runInContext(fs.readFileSync(new URL('../pages/match-the-remainder.js',import.meta.url),'utf8'),page);
const rect=(left,top,width=48,height=48)=>({left,top,width,height});
const controls=[rect(6,44),rect(6,100),rect(338,72),rect(394,72),rect(338,128),rect(394,16)];
function layout(teacher=false,buttons=controls){return page.fallingForegroundLayout(58,294,159.9,290.4,448,192,teacher,!teacher,buttons);}
test('child proof uses the left lower slot, clear of all six controls',()=>{
  const result=layout();assert.equal(result.result.left,58);assert.equal(result.result.top,98);
  assert.equal(result.result.width,96);assert.equal(result.result.height,90);
});
test('teacher keeps right result referent only while controls are actually hidden',()=>{
  const result=layout(true,[]);assert.equal(result.result.left,294);assert.equal(result.result.top,51);
  assert.equal(layout(true,controls),null);
});
test('every actual control and clipped geometry can independently block the layout',()=>{
  controls.forEach((_,i)=>assert.equal(layout(false,controls.map((r,j)=>i===j?rect(60,100):r)),null));
  assert.equal(layout(false,controls.slice(1)),null);
  assert.equal(page.fallingForegroundLayout(58,294,159.9,290.4,448,187,false,true,controls),null);
});
function sample(){return {game:{auto:false,data:{w:{}}},view:{active:'n-13',neighbor:'r-4',result:null,history:{pair:null}}};}
test('the pre-start draw may have no world and no previous history',()=>{
  const result=page.fallingResultPresentation({auto:false,data:{}},{active:null,neighbor:null,result:null,history:null},null,0);
  assert.equal(result.result,null);assert.equal(result.playerProof,false);
});
test('a miss or an unobserved match cannot manufacture a player proof',()=>{
  const {game,view}=sample();const result=page.fallingResultPresentation(game,view,null,0);assert.equal(result.result,null);assert.equal(result.neighbor,'r-4');
});
test('a real pair remains as its matching question/result until the next real input',()=>{
  const {game,view}=sample();const pair={question:'n-11',result:'r-2'};view.history.pair=pair;view.result='r-2';
  const won=page.fallingResultPresentation(game,view,null,1);assert.equal(won.active,'n-11');assert.equal(won.result,'r-2');assert.equal(won.neighbor,null);
  const retained=page.fallingResultPresentation(game,view,won.history,1);assert.equal(retained.result,'r-2');
  const next=page.fallingResultPresentation(game,view,retained.history,2);assert.equal(next.active,'n-13');assert.equal(next.result,null);assert.equal(next.neighbor,'r-4');
});
test('a second actual match creates a new proof after the first was consumed',()=>{
  const {game,view}=sample();view.history.pair={question:'n-11',result:'r-2'};const first=page.fallingResultPresentation(game,view,null,1);
  const next=page.fallingResultPresentation(game,view,first.history,2);view.history.pair={question:'n-13',result:'r-4'};
  const second=page.fallingResultPresentation(game,view,next.history,2);assert.equal(second.result,'r-4');assert.equal(second.active,'n-13');
});
test('world reset clears a child proof and does not select a new answer',()=>{
  const {game,view}=sample();view.history.pair={question:'n-11',result:'r-2'};const won=page.fallingResultPresentation(game,view,null,1);
  game.data.w={};view.history.pair=null;view.result=null;view.active='n-11';view.neighbor='r-4';
  const reset=page.fallingResultPresentation(game,view,won.history,1);assert.equal(reset.result,null);assert.equal(reset.neighbor,'r-4');
});
test('teacher presentation ignores child proof state and retains the authored result',()=>{
  const {game,view}=sample();game.auto=true;view.history.pair={question:'n-11',result:'r-2'};view.result='r-2';
  const result=page.fallingResultPresentation(game,view,null,0);assert.equal(result.playerProof,false);assert.equal(result.result,'r-2');
});
test('music and replay activation do not consume a completed pair',()=>{
  const utility={closest:selector=>selector==='[data-game-native-space]'?{}:null};
  const button={closest:selector=>selector==='[data-arc-input]'?{}:null};
  for(const target of [utility]){
    assert.equal(page.fallingChangesGame({type:'pointerdown',isTrusted:true,target}),false);
    assert.equal(page.fallingChangesGame({type:'keydown',key:' ',isTrusted:true,target}),false);
  }
  assert.equal(page.fallingChangesGame({type:'pointerdown',isTrusted:true,target:button}),true);
  assert.equal(page.fallingChangesGame({type:'keydown',key:'ArrowLeft',isTrusted:true,target:utility}),true);
  assert.equal(page.fallingChangesGame({type:'pointerdown',isTrusted:false,target:button}),false);
});
test('a wrong next placement shows its current question, not the preceding result question',()=>{
  const world={board:Array.from({length:7},()=>Array(6).fill(null)),x:3,i:1,delay:.4};world.board[6][3]='r-4';world.board[5][3]='n-13';
  const game={auto:false,state:'play',data:{w:world,level:{pieces:['n-11','n-13']},progress:1,failures:1}};
  const old={world,counts:{'r-4':1},index:1,progress:1,active:'n-13',pair:{question:'n-11',result:'r-2',failures:0}};
  const view=page.fallingLampView(game,old);assert.equal(view.active,'n-13');assert.equal(view.neighbor,'r-4');
});
