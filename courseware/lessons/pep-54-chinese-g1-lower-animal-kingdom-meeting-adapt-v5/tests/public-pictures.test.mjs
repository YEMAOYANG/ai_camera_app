import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

function helpers(page) {
  const source=fs.readFileSync(new URL('../pages/'+page+'.js',import.meta.url),'utf8');
  const scope={};vm.createContext(scope);vm.runInContext(source.slice(0,source.indexOf('const config =')),scope);return scope;
}
const hop=helpers('hop-through-the-story'),depot=helpers('sort-announcements');
const plain=value=>JSON.parse(JSON.stringify(value));

test('hop magnifies physically nearby public pictures without reading the correct route',()=>{
  const start=[146,486,112,'start'],a=[315,487,112,'A'],b=[497,473,106,'B'],wrong=[44,484,82,'E'];
  const level={platforms:[start,a,b,wrong],get route(){throw new Error('hidden answer accessed');}};
  const world={x:202,checkpoint:start};
  assert.deepEqual(plain(hop.meetingHopPublic(world,level,0)).map(p=>p[3]),['E','A','B']);
  world.x=371;world.checkpoint=a;
  assert.equal(hop.meetingHopPublic(world,level,1).includes(a),true);
  // A handoff uses the actual clean world. It does not carry the prior result.
  assert.deepEqual(plain(hop.meetingHopPublic({x:202,checkpoint:start},level,0)),plain(level.platforms.filter(p=>p[3]!=='start').sort((x,y)=>x[0]-y[0])));
});

test('depot result picture follows actual parked items, not a score or planned route',()=>{
  const level={map:['########','#......#','#.S....#','#......#','########'],items:[{token:'missing-day',group:'day'},{token:'missing-time',group:'time'}],docks:[{x:5,y:2,sample:'day',group:'day'},{x:5,y:3,sample:'time',group:'time'}]};
  const world={state:{p:18,items:[19,27]},help:false,wrongGroup:'day'};
  let view=depot.meetingDepotPublic(world,level);
  assert.equal(view.items.every(i=>!i.parked),true);assert.equal(view.docks.some(d=>d.help),false);
  world.state={p:20,items:[-22,27]};view=depot.meetingDepotPublic(world,level);
  assert.equal(view.items[0].token,'missing-day');assert.equal(view.items[0].parked,true);assert.equal(view.docks[0].parked,true);
  world.state={p:18,items:[19,27]};view=depot.meetingDepotPublic(world,level);
  assert.equal(view.items.some(i=>i.parked),false);assert.equal(view.docks.some(d=>d.parked),false);
  world.help=true;view=depot.meetingDepotPublic(world,level);
  assert.deepEqual(plain(view.docks).map(d=>d.help),[true,false]);
});

test('minimum physical panels stay between utilities, canvas and control strips',()=>{
  const board={left:118,top:36.375,width:212,height:119.25};
  for(const count of [2,3]){
    const boxes=hop.meetingInsetBoxes(board,448,192,54,count);
    assert.ok(boxes.side.left>54);assert.ok(boxes.side.left+boxes.side.width<board.left);
    assert.ok(boxes.side.top>=0);assert.ok(boxes.side.top+boxes.side.height<=192);
    assert.ok(boxes.docks.top+boxes.docks.height<board.top);
    assert.equal(boxes.docks.left+boxes.docks.width,330);assert.ok(boxes.docks.left+boxes.docks.width<338);
    assert.ok(boxes.cell>=40);
  }
  assert.equal(hop.meetingInsetBoxes({left:50,top:20,width:212},320,192,54,3),null);
  assert.equal(hop.meetingInsetBoxes({left:0,top:0,width:1280},1280,720,54,3),null);
});

test('optional overlay absence is clear; a real overlay remains blocking',()=>{
  assert.equal(hop.meetingOverlaysClear({getElementById:()=>null}),true);
  assert.equal(hop.meetingOverlaysClear({getElementById:id=>id==='ready'?{classList:{contains:()=>false}}:null}),false);
});

test('wide teacher anchors project the real picture box without changing world geometry',()=>{
  assert.deepEqual(plain(hop.meetingWorldBox({left:100,top:50,width:640},315,487,112,53)),{left:257.5,top:293.5,width:56,height:26.5});
});

test('nearby candidates have equal distinct picture-to-world colors, never a route-based color',()=>{
  const colors=['A','B','C','D','E','F','G','H','I'].map(hop.meetingHopColor);
  assert.equal(new Set(colors).size,9);
  assert.equal(hop.meetingHopColor('A'),hop.meetingHopColor('A'));
  for(const color of colors)assert.match(color,/^#[0-9a-f]{6}$/);
});
