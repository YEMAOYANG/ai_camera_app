import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

function fixture(game={auto:true,autoLoop:true,level:0,state:'play',paused:true}){
  let now=0,next=0;
  const timers=new Map(),events=new Map(),documentEvents=new Map(),delegated=[],states=[];
  const elements=new Map(['#shore-catch-falling','#shore-catch-basket','#game-player'].map(id=>{
    const classes=new Set();
    return [id,{offsetWidth:64,classList:{add:value=>classes.add(value),remove:value=>classes.delete(value),contains:value=>classes.has(value)}}];
  }));
  const clock={setTimeout(fn,delay){const id=++next;timers.set(id,{at:now+delay,fn});return id;},clearTimeout(id){timers.delete(id);}};
  const K={ready(){},game(){},onState(state,content){states.push({state,content});},
    gameTemplates:{orchardCatch:()=>({}),listenDelivery:()=>({})},
    $$(selector){return selector==='.teach-hl'?[...elements.values()].filter(e=>e.classList.contains('teach-hl')):[elements.get(selector)].filter(Boolean);},
    highlight(selector){delegated.push(selector);for(const e of this.$$(selector)){e.classList.add('teach-hl');clock.setTimeout(()=>e.classList.remove('teach-hl'),3600);}}};
  K.game.current=game;
  const document={hidden:false,addEventListener(type,fn){documentEvents.set(type,fn);}};
  const context=vm.createContext({K,document,...clock,addEventListener(type,fn){events.set(type,fn);}});
  vm.runInContext(fs.readFileSync(new URL('../pages/catch-the-shoes.js',import.meta.url),'utf8'),context);
  function advance(ms){
    const until=now+ms;
    while(true){const due=[...timers].filter(([,t])=>t.at<=until).sort((a,b)=>a[1].at-b[1].at)[0];if(!due)break;now=due[1].at;timers.delete(due[0]);due[1].fn();}
    now=until;
  }
  return {K,game,document,events,documentEvents,delegated,states,advance,
    lit:id=>elements.get(id).classList.contains('teach-hl')};
}

test('original teacher highlight survives the full 4.4s clip and ends on the next authored target',()=>{
  const f=fixture();f.K.highlight('#shore-catch-falling');
  f.advance(3600);assert.equal(f.lit('#shore-catch-falling'),true);
  f.advance(800);assert.equal(f.lit('#shore-catch-falling'),true);
  assert.deepEqual(f.delegated,[]);
  f.K.highlight('#shore-catch-basket');
  assert.equal(f.lit('#shore-catch-falling'),false);
  assert.equal(f.lit('#shore-catch-basket'),true);
  assert.deepEqual(f.delegated,['#shore-catch-basket']);
  f.advance(3600);assert.equal(f.lit('#shore-catch-basket'),false);
});

for(const state of [{pause:false},{demo:false,pause:false,level:1},{demo:true,pause:true,level:1}]){
  test('original state command releases the held target: '+JSON.stringify(state),()=>{
    const f=fixture(),content={original:true};f.K.highlight('#shore-catch-falling');
    f.K.onState(state,content);
    assert.equal(f.lit('#shore-catch-falling'),false);
    assert.equal(f.states.length,1);assert.equal(f.states[0].state,state);assert.equal(f.states[0].content,content);
    f.advance(4400);assert.equal(f.lit('#shore-catch-falling'),false);
  });
}

for(const changes of [{auto:false},{autoLoop:false},{level:1},{state:'between'},{paused:false}]){
  test('ordinary expiry is preserved outside the prepared first teacher example: '+JSON.stringify(changes),()=>{
    const f=fixture({auto:true,autoLoop:true,level:0,state:'play',paused:true,...changes});
    f.K.highlight('#shore-catch-falling');f.advance(3599);assert.equal(f.lit('#shore-catch-falling'),true);
    f.advance(1);assert.equal(f.lit('#shore-catch-falling'),false);
  });
}

test('an old ordinary expiry cannot remove a later teacher highlight',()=>{
  const f=fixture({auto:false,autoLoop:false,level:0,state:'play',paused:false});
  f.K.highlight('#shore-catch-falling');f.advance(1000);
  Object.assign(f.game,{auto:true,autoLoop:true,paused:true});f.K.highlight('#shore-catch-falling');
  f.advance(4400);assert.equal(f.lit('#shore-catch-falling'),true);
  f.K.highlight('#game-player');assert.equal(f.lit('#shore-catch-falling'),false);
});

test('leaving the page or hiding its document removes the held target',()=>{
  for(const hidden of [false,true]){
    const f=fixture();f.K.highlight('#shore-catch-falling');
    if(hidden){f.document.hidden=true;f.documentEvents.get('visibilitychange')();}else f.events.get('pagehide')();
    assert.equal(f.lit('#shore-catch-falling'),false);f.advance(4400);assert.equal(f.lit('#shore-catch-falling'),false);
  }
});
