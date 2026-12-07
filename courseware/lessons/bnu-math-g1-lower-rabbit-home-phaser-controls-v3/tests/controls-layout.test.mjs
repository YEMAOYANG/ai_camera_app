import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';

const source = new URL('../', import.meta.url);
const original = new URL('../../bnu-math-g1-lower-rabbit-home-phaser-v1/', import.meta.url);
const read = (base, file) => readFileSync(new URL(file, base), 'utf8');
const plain = value => JSON.parse(JSON.stringify(value));

function fixture() {
  let World, allocated = 0, colliders = 0;
  const controlRects = [...Array.from({length:4},(_,i)=>({x:50+i*96,y:558,w:84,h:84})),
    {x:1144,y:558,w:84,h:84},{x:1178,y:18,w:84,h:84}];
  const elements = controlRects.map(rect => ({
    isConnected: true, hidden: false, shown: true, disabled: false,
    rect,
    getClientRects() {return this.shown ? [{}] : [];},
    checkVisibility() {return this.shown && !this.hidden;}
  }));
  const gameState = {follow() {},stars:[],score:{total:0}};
  const K = {pos: element => ({...element.rect}), game: () => gameState, ready() {}};
  const window = {K, addEventListener() {}, Phaser: {Scene: class {}, Game: class {
    constructor(options) {World = options.scene;}
  }}};
  const document = {createElement: () => ({style: {}}), documentElement: {dataset: {}, style: {setProperty() {}}},
    querySelectorAll: selector => selector.includes('.g-replay-cue') ? elements : [],
    querySelector: () => null, addEventListener() {}};
  const runtime = read(source, 'pages/ferry.js').split('\nMiraPhaser(')[0];
  vm.runInNewContext(runtime, {window, document, Map, Set, console});
  window.MiraPhaser({mode: 'ferry', levels: [{}], assets: {sticker: 'unused-in-pure-fixture'}});
  const scene = new World();
  scene.groups = {left:7,right:6,needed:3,remainder:3,total:13};
  scene.actor = {x: 850, y: 574, body: {width: 88, height: 54, halfWidth: 44, halfHeight: 27}};
  scene.visual = {x: 850, y: 561, displayWidth: 178, displayHeight: 123,
    visible: true, active: true, flipX: false,setPosition(x,y){Object.assign(this,{x,y});return this;}};
  scene.cargoSprites = []; scene.cargoLabel = {visible: false,setPosition(x,y){Object.assign(this,{x,y});return this;}};
  scene.controlGuards = new Map(); scene.bodyObjects = [];
  scene.add = {rectangle(x, y, w, h) {
    allocated++;
    return {x, y, displayWidth: w, displayHeight: h, destroyed: false,
      setPosition(x, y) {Object.assign(this, {x, y}); return this;},
      setDisplaySize(w, h) {Object.assign(this, {displayWidth: w, displayHeight: h}); return this;},
      destroy() {this.destroyed = true; this.body.enable = false;}};
  }};
  scene.physics = {add: {
    existing(object) {object.body = {enable: true, writes: 0, updateFromGameObject() {this.writes++;}};},
    collider() {colliders++; return {active: true};}
  }, world: {colliders: {destroy() {}}}};
  scene.layer = scene.countLayer = {removeAll() {}}; scene.paint = {clear() {}};
  return {scene, elements, gameState, geometry: window.MiraPhaser.controlGeometry,
    counts: () => ({allocated, colliders})};
}

test('rabbit-controls-bank: normal bank shrinks; minimum bank follows the actual play inset and ink', () => {
  const {scene, elements} = fixture();
  for (const side of [84, 168.75]) {
    elements[0].rect = {x: 50, y: 642 - side, w: side, h: side};
    scene.syncControlGuards();
    const r = scene.controlGuards.get(elements[0])[0].bounds;
    if(side===84) assert.ok(r.y > 530, 'the old y=440 wall must not survive at normal size');
    else assert.ok(r.y > 457 && r.y < 474, 'only the actual visible boat overhang may extend above the minimum control');
    assert.ok(r.w < 270, 'each guard follows one button, not the old 728-wide bank');
    assert.equal(scene.actor.body.width, 88); assert.equal(scene.actor.body.height, 54);
  }
});

test('rabbit-controls-bank: protection stops visible boat ink exactly at a button edge', () => {
  const {scene, elements, geometry} = fixture();
  const button = elements[0].rect;
  const ink = geometry.inkBounds(scene.visual, [240, 240, 11, 15, 240, 229]);
  const body = {x: 806, y: 547, w: 88, h: 54};
  const guard = geometry.guardRect(button, body, ink);
  const actorCentreAtContact = guard.y - body.h / 2;
  const visibleBottomOffset = ink.y + ink.h - scene.actor.y;
  assert.ok(Math.abs(actorCentreAtContact + visibleBottomOffset - button.y) < 1e-9);
  const actorCentreAtRight = guard.x + guard.w + body.w / 2;
  const visibleLeftOffset = ink.x - scene.actor.x;
  assert.ok(Math.abs(actorCentreAtRight + visibleLeftOffset - button.x - button.w) < 1e-9);
});

test('rabbit-controls-bank: maximum real cargo has separate bounded guards and return disables them', () => {
  const {scene, elements, geometry, counts} = fixture();
  scene.syncControlGuards(); assert.deepEqual(counts(), {allocated:6,colliders:6});
  const max = Math.max(...JSON.parse(read(source,'games.json')).ferry.levels.map(x=>x.right));
  scene.cargoSprites = Array.from({length:max},(_,i)=>({x:850+(i%2?30:-30),
    y:574-44-Math.floor(i/2)*55,displayWidth:60,displayHeight:74,visible:true,active:true,flipX:false}));
  scene.cargoLabel = {visible:true,getBounds:()=>({x:930,y:491,width:40,height:56})};
  scene.syncControlGuards();
  const guards=scene.controlGuards.get(elements[0]);
  assert.equal(guards.length,max+2);
  const body={x:806,y:547,w:88,h:54};
  const parts=[geometry.inkBounds(scene.visual,[240,240,11,15,240,229]),
    ...scene.cargoSprites.map(x=>geometry.inkBounds(x,[160,175,21,1,136,169])),{x:930,y:491,w:40,h:56}];
  guards.forEach((g,i)=>assert.deepEqual(plain(g.bounds),plain(geometry.guardRect(elements[0].rect,body,parts[i]))));
  for(let i=0;i<240;i++)scene.syncControlGuards();
  assert.deepEqual(counts(),{allocated:6*(max+2),colliders:6*(max+2)});
  scene.cargoSprites=[];scene.cargoLabel.visible=false;scene.syncControlGuards();
  assert.ok([...scene.controlGuards.values()].every(rows=>rows[0].object.body.enable &&
    rows.slice(1).every(g=>!g.object.body.enable&&!g.collider.active)));
  for(let i=0;i<240;i++)scene.syncControlGuards();
  assert.deepEqual(counts(),{allocated:6*(max+2),colliders:6*(max+2)});
});

test('rabbit-controls-bank: resize updates existing bodies without body/collider leaks', () => {
  const {scene, elements, counts} = fixture();
  scene.syncControlGuards();
  const first = scene.controlGuards.get(elements[0])[0]; const oldBounds = {...first.bounds};
  for (let i = 0; i < 240; i++) scene.syncControlGuards();
  assert.deepEqual(counts(), {allocated: 6, colliders: 6});
  assert.equal(first.object.body.writes, 1);
  elements[0].rect = {x: 50, y: 473.25, w: 168.75, h: 168.75};
  scene.syncControlGuards();
  assert.equal(scene.controlGuards.get(elements[0])[0], first);
  assert.notDeepEqual(first.bounds, oldBounds); assert.equal(first.object.body.writes, 2);
  assert.deepEqual(counts(), {allocated: 6, colliders: 6});
});

test('rabbit-controls-bank: hidden/removed UI disables its guard; disabled visible UI still protects art', () => {
  const {scene, elements} = fixture(); scene.syncControlGuards();
  const guard = scene.controlGuards.get(elements[0])[0];
  elements[0].disabled = true; scene.syncControlGuards(); assert.equal(guard.object.body.enable, true);
  elements[0].shown = false; scene.syncControlGuards();
  assert.equal(guard.object.body.enable, false); assert.equal(guard.collider.active, false); assert.equal(guard.bounds, null);
  elements[0].shown = true; scene.syncControlGuards(); assert.equal(guard.object.body.enable, true);
  elements.shift(); scene.syncControlGuards(); assert.equal(guard.object.body.enable, false);
});

test('rabbit-controls-bank: restart destroys old guards and reuses only the new level set', () => {
  const {scene, counts} = fixture(); scene.syncControlGuards();
  const old = [...scene.controlGuards.values()].flat(); scene.clearLevel();
  assert.equal(scene.controlGuards, null); assert.ok(old.every(g => g.object.destroyed && !g.object.body.enable));
  scene.controlGuards = new Map(); scene.syncControlGuards();
  assert.deepEqual(counts(), {allocated: 12, colliders: 12});
  assert.ok([...scene.controlGuards.values()].flat().every(g => !old.some(p => p.object === g.object)));
});

test('rabbit-controls-bank: flipped boat bounds reflect actual alpha crop; hidden art adds no wall', () => {
  const {scene, geometry} = fixture();
  const frame = [240, 240, 11, 15, 240, 229];
  const a = geometry.inkBounds(scene.visual, frame); scene.visual.flipX = true;
  const b = geometry.inkBounds(scene.visual, frame);
  assert.equal(a.w, b.w); assert.ok(a.x > b.x);
  scene.visual.visible = false; assert.equal(geometry.inkBounds(scene.visual, frame), null);
  const body = {x: 0, y: 0, w: 88, h: 54}, ui = {x: 26, y: 616, w: 84, h: 84};
  assert.deepEqual(plain(geometry.guardRect(ui, body, body)), ui);
  assert.equal(geometry.guardRect(null, body, body), null);
});

test('rabbit-controls-dock: separated boat and high label do not form an invisible corner wall', () => {
  const {geometry}=fixture(),ui={x:1059.25,y:473.25,w:168.75,h:168.75};
  const intersects=(a,b)=>a.x+a.w>b.x&&a.x<b.x+b.w&&a.y+a.h>b.y&&a.y<b.y+b.h;
  const body={x:904,y:404,w:88,h:54};
  const boat=geometry.inkBounds({x:948,y:418,displayWidth:178,displayHeight:123,visible:true,active:true},[240,240,11,15,240,229]);
  const label={x:1028,y:348,w:40,h:56};
  const union={x:Math.min(body.x,boat.x,label.x),y:Math.min(body.y,boat.y,label.y)};
  union.w=Math.max(body.x+body.w,boat.x+boat.w,label.x+label.w)-union.x;
  union.h=Math.max(body.y+body.h,boat.y+boat.h,label.y+label.h)-union.y;
  assert.equal(intersects(body,geometry.guardRect(ui,body,union)),true,'negative control: the old union blocks safe water');
  for(const part of [boat,label]) {
    assert.equal(intersects(part,ui),false);
    assert.equal(intersects(body,geometry.guardRect(ui,body,part)),false,'no actual part overlaps this button');
  }
  // The original 75-radius dock must be reachable before the count touches UI.
  const dockBody={x:901,y:459,w:88,h:54}; // actor (945,486), distance 74 from dock
  const shifted=[boat,label].map(p=>({...p,x:p.x-3,y:p.y+55}));
  assert.ok(Math.hypot(945-945,486-560)<75);
  assert.ok(shifted.every(p=>!intersects(dockBody,geometry.guardRect(ui,dockBody,p))));
});

test('rabbit-controls-parts: a body hits each UI guard exactly when its visible part hits UI', () => {
  const {geometry}=fixture(),ui={x:1059.25,y:473.25,w:168.75,h:168.75};
  const intersects=(a,b)=>a.x+a.w>b.x&&a.x<b.x+b.w&&a.y+a.h>b.y&&a.y<b.y+b.h;
  const offsets=[{x:-80.8416666667,y:-66.8125,w:169.8416666667,h:109.675},
    {x:80,y:-83,w:40,h:56},{x:-52.125,y:-244.577142857,w:43.125,h:71.04}];
  for(let x=750;x<1250;x+=17)for(let y=180;y<720;y+=19)for(const a of offsets) {
    const body={x:x-44,y:y-27,w:88,h:54},part={...a,x:x+a.x,y:y+a.y};
    assert.equal(intersects(body,geometry.guardRect(ui,body,part)),intersects(part,ui),JSON.stringify({x,y,a}));
  }
});

test('rabbit-controls-parts: hidden UI disables every allocated part and restart clears all maximum-cargo bodies', () => {
  const {scene,elements,counts}=fixture();
  scene.cargoSprites=Array.from({length:7},()=>({...scene.visual,displayWidth:60,displayHeight:74}));
  scene.cargoLabel={visible:true,getBounds:()=>({x:930,y:491,width:40,height:56})};
  scene.syncControlGuards();assert.deepEqual(counts(),{allocated:54,colliders:54});
  elements[0].shown=false;scene.syncControlGuards();
  assert.ok(scene.controlGuards.get(elements[0]).every(g=>!g.object.body.enable&&!g.collider.active));
  const old=[...scene.controlGuards.values()].flat();scene.clearLevel();
  assert.ok(old.every(g=>g.object.destroyed&&!g.object.body.enable));
  assert.equal(scene.controlGuards,null);
});

test('rabbit-controls-facts: return pose and published UI counts follow live objects without driving the game', () => {
  const {scene,gameState}=fixture();
  scene.cargo=[{},{},{},{}];
  scene.cargoSprites=scene.cargo.map(()=>({x:0,y:0,displayWidth:60,displayHeight:74,visible:true,active:true,
    setPosition(x,y){Object.assign(this,{x,y});return this;}}));
  scene.tokens=Array.from({length:6},(_,i)=>({active:i<2,x:i,y:0}));
  scene.syncControlGuards();scene.publish();
  assert.equal(gameState.data.w.cargo,4);assert.equal(gameState.data.w.supplied,2);
  assert.equal(gameState.data.w.bodyWidth,88);assert.equal(gameState.data.w.bodyHeight,54);
  gameState.data.w.cargo=99;scene.publish();assert.equal(gameState.data.w.cargo,4);
  assert.equal(scene.cargo.length,4,'observer facts cannot change the real cargo');
  scene.actor.x=610;scene.actor.y=380;scene.cargo=[];scene.cargoSprites=[];scene.cargoLabel.visible=false;
  scene.positionFerryArt();scene.syncControlGuards();scene.publish();
  assert.deepEqual([scene.visual.x,scene.visual.y],[610,367]);
  assert.equal(gameState.data.w.cargo,0);assert.equal(gameState.data.w.positionX,610);
  assert.equal(gameState.data.w.uiActiveGuards,6);
});

test('rabbit-controls-content: only the authorized whole-boat instruction changes; knowledge, art and rules remain original', () => {
  const oldText='接多了，就回左岸，点弯箭头放回。';
  const newText='接多了，先回左岸，点弯箭头，把船上的兔子都放回，再重新接。';
  const lesson=read(source,'lesson.json');
  assert.equal(lesson.split(newText).length-1,1);
  assert.equal(lesson.replace(newText,oldText),read(original,'lesson.json'));
  for (const name of ['games.json', 'official-notes.json', 'asset-provenance.json', 'diagram-provenance.json']) {
    assert.equal(read(source, name), read(original, name), name);
  }
  for (const game of ['ferry', 'glider']) {
    const a = read(source, `pages/${game}.js`), b = read(original, `pages/${game}.js`);
    assert.equal(a.split('\nMiraPhaser(')[1], b.split('\nMiraPhaser(')[1], `${game} configuration`);
    assert.equal(a.split('/* Phaser owns')[0], b.split('/* Phaser owns')[0], `${game} math rules`);
    for (const [start, end] of [['      fire() {', '      land(value) {'], ['      land(value) {', '      readyShot() {'],
      ['      readyShot() {', '      aimInput(input) {'], ['      aimInput(input) {', '      complete() {'],
      ['      autopilot(current) {', '      draw(current, ctx) {'],
      ["    for (const button of document.querySelectorAll('[data-phaser-direction]'))", '    return W.MiraPhaser.current;']]) {
      assert.equal(a.slice(a.indexOf(start), a.indexOf(end)), b.slice(b.indexOf(start), b.indexOf(end)), start);
    }
    assert.equal(read(source, `pages/${game}.html`), read(original, `pages/${game}.html`), 'vendor and controls HTML');
  }
});
