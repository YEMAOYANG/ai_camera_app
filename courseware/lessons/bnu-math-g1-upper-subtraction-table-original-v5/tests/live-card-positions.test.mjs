import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

function visibleCards(page, template, data) {
  const src = fs.readFileSync(new URL(`../pages/${page}.js`, import.meta.url), 'utf8');
  const K = {ready() {},game() {},gameTemplates:{[template]:() => ({})}};
  const runtime = vm.createContext({K, game:{data}});
  vm.runInContext(src, runtime);
  return JSON.parse(vm.runInContext('JSON.stringify(visibleBoardCards(game))', runtime));
}

test('depot draws only a parked item and removes its occupied sample from the ledger', () => {
  const width = 8, parked = 2*width+5;
  const cards = visibleCards('sort-depot','sortingDepot',{
    level:{map:['########'],items:[{token:'eq-7-4'},{token:'eq-7-3'}],
      docks:[{x:5,y:2,sample:'eq-8-5'},{x:5,y:3,sample:'eq-8-4'}]},
    w:{ox:0,oy:0,s:60,state:{items:[-1-parked,3*width+3]}},
  });
  assert.deepEqual(cards.map(x => x.key), ['item-0','item-1','dock-1']);
  assert.deepEqual(cards[0],{x:330,y:150,asset:'__IMG:eq-7-4__',band:'bottom',key:'item-0'});
});

test('maze renders remaining cards in their exact board coordinates regardless of current route step', () => {
  const w={ox:13,oy:21,i:1,help:true,map:[['.','C'],['B','.']]};
  const a=visibleCards('order-maze','bubbleMaze',{level:{route:['A','B','C']},w});
  const b=visibleCards('order-maze','bubbleMaze',{level:{route:['C','A','B']},w:{...w,i:2,help:false}});
  assert.deepEqual(a,b);
  assert.deepEqual(a.map(({key,x,y})=>[key,x,y]),[['C',113.5,54.5],['B',46.5,121.5]]);
});
