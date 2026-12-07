const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function helpers(page) {
  const source = fs.readFileSync(path.join(__dirname, '../pages', page + '.js'), 'utf8');
  const context = vm.createContext({});
  vm.runInContext(source.slice(source.indexOf('// Read-only picture views')) +
    '\nglobalThis.state = gudongFigureState; globalThis.layout = gudongFigureLayout;', context);
  return context;
}

const maze = helpers('order-the-frames');
const depot = helpers('sort-the-clues');
const plain = value => JSON.parse(JSON.stringify(value));
const map = ['#########', '#S.A...E#', '#..#.#..#', '#B...C..#', '#########'];
const mazeGame = () => ({state:'play', auto:false, autoLoop:false, data:{progress:0, failures:0,
  level:{map, route:['A','B','C']}, w:{map:map.map(row=>row.split('')), i:0,
    ox:338.5, oy:180, vx:1, vy:1, dir:'right', pew:0, help:false}}});
const depotGame = () => ({state:'play', auto:false, autoLoop:false, data:{progress:0, failures:0,
  level:{map:['########','#......#','#.S....#','#......#','########'],
    items:[{token:'rabbit',group:'heard'},{token:'monkey',group:'told'}],
    docks:[{x:5,y:2,sample:'heard',group:'heard'},{x:5,y:3,sample:'told',group:'told'}]},
  w:{state:{p:18,items:[19,27]}, ox:264, oy:107, s:94, pulse:0, help:false, wrongGroup:null}}});

test('maze figures follow only the remaining public world cells, without revealing route order',()=>{
  const game = mazeGame(), before = plain(game);
  assert.deepEqual(plain(maze.state(game,'maze').choices.map(row=>row.token)), ['B','A','C']);
  assert.equal(maze.state(game,'maze').earned, null);
  assert.deepEqual(game, before);
  game.data.w.i=1; game.data.progress=1; game.data.w.map[1][3]='.';
  game.auto=game.autoLoop=true; game.state='between';
  const result=maze.state(game,'maze');
  assert.equal(result.earned,'A'); assert.equal(result.teacherResult,true);
  assert.deepEqual(plain(result.choices.map(row=>row.token)),['B','C']);
  assert.equal(maze.state(mazeGame(),'maze').earned,null);
});

test('depot enlarges the nearest available piece and all still-public dock categories',()=>{
  const game=depotGame(), before=plain(game);
  let result=depot.state(game,'depot');
  assert.deepEqual(plain(result.choices.map(row=>row.token)),['rabbit','heard','told']);
  assert.equal(result.earned,null); assert.deepEqual(game,before);
  game.data.w.state.p=26;
  result=depot.state(game,'depot');
  assert.deepEqual(plain(result.choices.map(row=>row.token)),['monkey','heard','told']);
  assert.ok(result.choices.every(row=>!row.hint));
});

test('depot result is the actual parked item and its actual matching dock; handoff clears it',()=>{
  const game=depotGame();
  game.auto=game.autoLoop=true; game.state='between'; game.data.progress=1;
  game.data.w.state={p:20,items:[-22,27]};
  const before=plain(game), result=depot.state(game,'depot');
  assert.equal(result.earned,'rabbit'); assert.equal(result.earnedDock,'heard');
  assert.equal(result.teacherResult,true); assert.deepEqual(game,before);
  assert.equal(depot.state(depotGame(),'depot').earned,null);
  game.data.w.state.items[0]=-30;
  assert.equal(depot.state(game,'depot'),null,'a piece at a conflicting category is never presented as success');
});

test('only two real misses can expose the existing wrong-group hint',()=>{
  const game=depotGame(); game.data.w.help=true; game.data.w.wrongGroup='heard';
  game.data.failures=1;
  assert.ok(depot.state(game,'depot').choices.every(row=>!row.hint));
  game.data.failures=2;
  assert.equal(depot.state(game,'depot').choices.find(row=>row.token==='heard').hint,true);
  assert.equal(depot.state(game,'depot').choices.find(row=>row.token==='told').hint,false);
});

test('physical figures stay between the actual rails at the recorded minimum viewport',()=>{
  const board={left:118,top:36.375,width:212,height:119.25,bottom:155.625,right:330};
  const buttons=[{left:6,right:54,width:48},{left:338,right:386,width:48},{left:394,right:442,width:48}];
  for (const [api,game,kind] of [[maze,mazeGame(),'maze'],[depot,depotGame(),'depot']]) {
    const layout=api.layout(board,{width:448,height:192},buttons,api.state(game,kind));
    assert.ok(layout.gallery.cardWidth>=60 && layout.gallery.h>=44);
    for (const box of [layout.gallery,layout.hero,layout.side,layout.hud].filter(Boolean)) {
      assert.ok(box.x>=54 && box.x+box.w<=338);
      assert.ok(box.y>=0 && box.y+box.h<=192);
    }
  }
});

test('ready/finish or malformed world never inherits a stale teaching figure',()=>{
  for (const api of [maze,depot]) {
    assert.equal(api.state({state:'ready',data:{}},'maze'),null);
    assert.equal(api.state({state:'win',data:{}},'depot'),null);
  }
  const game=mazeGame(); game.data.w.i=-1;
  assert.equal(maze.state(game,'maze'),null);
  const other=depotGame(); other.data.w.state.items=[];
  assert.equal(depot.state(other,'depot'),null);
});
