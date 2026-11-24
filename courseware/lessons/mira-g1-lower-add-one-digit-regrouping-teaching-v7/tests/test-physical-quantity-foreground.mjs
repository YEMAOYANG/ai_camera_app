import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const templates=fileURLToPath(new URL('../../../kit/game_templates/',import.meta.url));
function setup(template,page){
  const body={children:[],appendChild(node){node.parentElement=this;this.children.push(node);}},scaled={};
  // The shared compact renderer uses two utility buttons on the left and
  // five directional/action slots in two columns on the right at 448×192.
  const controls=[[6,44],[6,100],[338,72],[394,72],[338,16],[338,128],[394,16]]
    .map(([x,top])=>({offsetWidth:48,getBoundingClientRect:()=>({x,left:x,right:x+48,width:48,top,bottom:top+48})}));
  const document={body,defaultView:{innerWidth:448,innerHeight:192},querySelectorAll:()=>controls};
  const nodes=new Map();
  const K={ready(){},$(selector){
    if(!nodes.has(selector))nodes.set(selector,{style:{},ownerDocument:document,parentElement:scaled,classList:{add(){},remove(){}}});
    return nodes.get(selector);
  },$$:()=>[],el:()=>({style:{}}),onState(){},game(data){this.built=data;return {follow(){}};}};
  class Image{constructor(){this.complete=true;this.naturalWidth=1;}}
  const context=vm.createContext({K,Image});
  vm.runInContext(fs.readFileSync(templates+'classic.js','utf8'),context);
  vm.runInContext('Classic.create=(cfg,model)=>({cfg,model})',context);
  vm.runInContext(fs.readFileSync(templates+template+'.js','utf8'),context);
  vm.runInContext(fs.readFileSync(root+'pages/'+page+'.js','utf8'),context);
  const canvas={getBoundingClientRect:()=>({left:118,top:36.375,width:212,height:119.25})};
  const call=(expression,...args)=>{context.args=args;return vm.runInContext(expression+'(...args)',context);};
  return {...K.built,K,context,nodes,body,canvas,call};
}
const feedback=()=>({award(){},lost(){},move(){},drop(){},fx(){},resetCheckpoint(){}});
const screen={drawImage(){}};
function withinMinimum(node,minimumWidth=94){
  assert(node.parentElement.children.includes(node));
  assert(parseFloat(node.style.width)>=minimumWidth,'quantity diagram retains its real CSS pixel width');
  assert(parseFloat(node.style.left)>=0);
  assert(parseFloat(node.style.top)>=0);
  assert(parseFloat(node.style.left)+parseFloat(node.style.width)<=448);
  assert(parseFloat(node.style.top)+parseFloat(node.style.height)<=192);
  assert.match(node.innerHTML,/font-size="(?:1[2-9]|20)"/);
}

test('teacher commands precede a real first-result wait and result references follow it',()=>{
  const lesson=JSON.parse(fs.readFileSync(root+'lesson.json'));
  for(const key of ['pair-loose-bookmarks','deliver-regrouped-bookmarks']){
    const s=lesson.scenes.find(s=>s.key===key),wait=s.script.findIndex(a=>a.waitForDemoResult);
    assert(wait>0);assert.equal(s.script[wait].setState.pause,false);
    assert.equal(typeof s.script[wait-1].say,'string');
    assert.match(s.script[wait+1].highlight,/-proof-foreground$/);
    const handoff=s.script.findIndex(a=>a.setState?.demo===false);
    assert(handoff>wait);
    assert.equal(s.script[handoff].setState.level,1);
    assert.equal(s.gameAudioVersion,2);
  }
});

test('falling tiles show exact current inputs and the accepted exchange outside the scaled frame',()=>{
  const b=setup('fallingTiles','pair-loose-bookmarks'),level=b.cfg.levels[0],w=b.model.reset(level);
  const g={state:'play',autoLoop:true,canvas:b.canvas,data:{level,w,progress:0}};
  b.drawTop(g,screen);
  const source=b.nodes.get('#loose-input-foreground'),proof=b.nodes.get('#loose-proof-foreground');
  withinMinimum(source);assert.equal(source.parentElement,b.body);assert.equal(proof.hidden,true);
  assert.match(source.innerHTML,/data-units="6"/);assert.match(source.innerHTML,/data-units="5"/);
  b.model.update(w,level,{held:k=>k==='left',press:k=>k==='left'},.04,feedback());
  b.model.update(w,level,{held:k=>k==='action',press:k=>k==='action'},.04,feedback());
  g.data.progress=w.i;b.drawTop(g,screen);
  assert.equal(w.i,1);withinMinimum(proof,60);assert.equal(proof.hidden,false);
  assert.equal((proof.innerHTML.match(/data-bookmark="1"/g)||[]).length,11);
  assert.equal((proof.innerHTML.match(/data-ten="1"/g)||[]).length,1);
  assert.match(proof.innerHTML,/11 = 10 \+ 1/);
  const fresh=b.model.reset(level);g.autoLoop=false;g.data={level,w:fresh,progress:0};b.drawTop(g,screen);
  assert.equal(proof.hidden,true);assert.match(source.innerHTML,/data-units="6"/);
});

test('every delivery result counts original packs, one new pack and loose pieces once',()=>{
  const b=setup('sortingDepot','deliver-regrouped-bookmarks');
  for(const level of b.cfg.levels){
    b.model.validate(level,0);
    const w=b.model.reset(level),g={state:'play',autoLoop:true,canvas:b.canvas,data:{level,w}};
    for(let i=0;i<level.items.length;i++){
      const token=level.items[i].token,m=b.call('bookmarkDepotModel',token);
      const result=b.call('bookmarkDepotProofSvg',token,100);
      assert.equal(10*(m.tens+1)+m.left,m.total);
      assert.equal((result.markup.match(/data-ten="1"/g)||[]).length,m.tens+1);
      assert.equal((result.markup.match(/data-bookmark="1"/g)||[]).length,m.left);
      assert.equal(result.markup.includes(' + '),false);
      for(const part of ['original-tens','new-ten','remaining-ones'])assert(result.markup.includes('data-part="'+part+'"'));
      b.call('bookmarkDepotForeground',g,i,i);
      withinMinimum(b.nodes.get('#depot-order-foreground'));
      withinMinimum(b.nodes.get('#depot-proof-foreground'));
    }
  }
});

test('a wrong delivery has no result; successful result remains until a real reset',()=>{
  const b=setup('sortingDepot','deliver-regrouped-bookmarks'),level=b.cfg.levels[0];
  b.model.validate(level,0);const w=b.model.reset(level),g={state:'play',autoLoop:true,canvas:b.canvas,data:{level,w}};
  const input=key=>({held:k=>k===key,press:k=>k===key});
  b.model.update(w,level,input('right'),.35,feedback());b.drawTop(g,screen);
  assert.equal(b.nodes.get('#depot-proof-foreground').hidden,true);
  for(let i=0;i<1000&&w.state.items.every(p=>p>=0);i++)b.model.update(w,level,b.model.pilot(w,level),.04,feedback());
  b.drawTop(g,screen);const proof=b.nodes.get('#depot-proof-foreground');
  assert.equal(proof.hidden,false);assert.match(proof.innerHTML,/>43<\/text>/);
  assert.equal((proof.innerHTML.match(/data-ten="1"/g)||[]).length,4);
  assert.equal((proof.innerHTML.match(/data-bookmark="1"/g)||[]).length,3);
  b.drawTop(g,screen);assert.equal(proof.hidden,false);
  const docks=b.nodes.get('#depot-docks-foreground');assert.equal(docks.parentElement,b.body);
  assert.match(docks.innerHTML,/id="total-dock-43"/);assert.match(docks.innerHTML,/font-size="18"/);
  g.autoLoop=false;g.data={level,w:b.model.reset(level)};b.drawTop(g,screen);assert.equal(proof.hidden,true);
});

test('the teacher dock host exists before the first frame and contains no duplicate number',()=>{
  const html=fs.readFileSync(root+'pages/deliver-regrouped-bookmarks.html','utf8');
  assert.match(html,/<span id="first-total-dock-foreground"[^>]* hidden><\/span>/);
  const lesson=JSON.parse(fs.readFileSync(root+'lesson.json'));
  const actions=lesson.scenes.find(s=>s.key==='deliver-regrouped-bookmarks').script;
  assert(actions.some(a=>a.highlight==='#first-total-dock-foreground'));
});

test('the stable empty host follows the current real dock across every level and hides outside play',()=>{
  const b=setup('sortingDepot','deliver-regrouped-bookmarks');
  for(const level of b.cfg.levels){
    b.model.validate(level,0);const g={state:'play',autoLoop:true,canvas:b.canvas,data:{level,w:b.model.reset(level)}};
    b.drawTop(g,screen);
    const target=b.nodes.get('#first-total-dock-foreground');
    for(const chosen of [0,1]){
      b.call('bookmarkDepotForeground',g,chosen,undefined);
      const total=level.items[chosen].group.slice(5);
      const rect=new RegExp('id="total-dock-'+total+'" data-total="'+total+'"><rect x="([^"]+)" y="([^"]+)" width="([^"]+)" height="([^"]+)"')
        .exec(b.nodes.get('#depot-docks-foreground').innerHTML);
      assert(rect);assert.equal(target.hidden,false);assert.equal(target.ariaLabel,'总数柜'+total);
      assert.equal(target.innerHTML,undefined);
      assert.deepEqual([target.style.left,target.style.top,target.style.width,target.style.height],rect.slice(1).map(value=>value+'px'));
    }
    g.state='done';b.drawTop(g,screen);assert.equal(target.hidden,true);
  }
});
