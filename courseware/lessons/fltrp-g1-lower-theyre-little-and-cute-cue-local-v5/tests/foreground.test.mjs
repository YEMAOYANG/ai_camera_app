import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const prior = path.resolve(root, '../fltrp-g1-lower-theyre-little-and-cute');

function load(directory, page, expose = false) {
  const nodes = new Map();
  class Element {
    constructor() {
      this.style = {}; this.attrs = {}; this.children = [];
      this.classList = {contains: name => name === 'gone', add() {}, remove() {}};
    }
    append(...children) { for (const child of children) { child.parentElement = this; this.children.push(child); } }
    getAttribute(key) { return this.attrs[key] ?? null; }
    setAttribute(key, value) { this.attrs[key] = value; }
    getBoundingClientRect() {
      const left = parseFloat(this.style.left) || 0, top = parseFloat(this.style.top) || 0;
      const width = parseFloat(this.style.width) || 0, height = parseFloat(this.style.height) || 0;
      return {left, top, width, height, right:left + width, bottom:top + height};
    }
  }
  const parent = new Element();
  const get = id => {
    if (!nodes.has(id)) { const element = new Element(); parent.append(element); nodes.set(id, element); }
    return nodes.get(id);
  };
  const document = {body:new Element(), head:new Element(), createElement:() => new Element(),
    getElementById:get, querySelectorAll:() => [{getBoundingClientRect:() => ({right:58,width:50,height:48})}]};
  let config, options;
  const template = supplied => { config = supplied; return {draw() {}}; };
  const K = {ready() {}, gameTemplates:{wordBubbles:template,bubbleMaze:template},
    game: supplied => { options = supplied; return {follow(id) { get(id.slice(1)); }}; },
    stage:() => ({getBoundingClientRect:() => ({left:118,top:36,width:212,height:119.25})}),
    $:selector => get(selector.slice(1)), $$:() => [], pos:() => null};
  const context = vm.createContext({K,document,innerWidth:448,innerHeight:192,
    Image:class {naturalWidth=516;naturalHeight=330;complete=true;}});
  const code = fs.readFileSync(path.join(directory, 'pages', page + '.js'), 'utf8');
  vm.runInContext(code + (expose ? '\nglobalThis.result = {publicCards, publicCardState};' : ''), context);
  return {config, options, result:context.result};
}

const fixtures = {
  'listen-for-traits': () => ({data:{progress:0,level:{rounds:[{cards:['horses-little','horses-big']} ]},
    w:{round:0,caught:null}}}),
  'route-to-the-exhibit': () => ({data:{progress:0,level:{cards:['B','A'],route:['A','B']},w:{i:0}}})
};
for (const [page, fixture] of Object.entries(fixtures)) {
  test(page + ': retains every original game rule, picture and recorded cue configuration', () => {
    assert.equal(JSON.stringify(load(root,page).config), JSON.stringify(load(prior,page).config));
  });
  test(page + ': exposes every public choice without reading the stored answer', () => {
    const loaded = load(root,page,true), frame = fixture();
    if (frame.data.level.rounds) Object.defineProperty(frame.data.level.rounds[0], 'target', {
      get() { throw new Error('Display attempted to read the hidden target'); }
    });
    loaded.options.drawTop(frame);
    assert.equal(loaded.result.publicCards.filter(item => !item.card.hidden).length, 2);
    assert.ok(loaded.result.publicCards.every(item => item.caught.hidden));
  });
  test(page + ': result appears after a genuine state change and clears on reset', () => {
    const loaded = load(root,page,true), frame = fixture();
    loaded.options.drawTop(frame);
    if (page === 'listen-for-traits') {
      frame.data.progress = 1; frame.data.w.caught = {token:'horses-little'};
    } else { frame.data.w.i = 1; frame.data.progress = 1; }
    loaded.options.drawTop(frame);
    assert.equal(loaded.result.publicCards.filter(item => !item.caught.hidden).length, 1);
    loaded.options.drawTop(fixture());
    assert.ok(loaded.result.publicCards.every(item => item.caught.hidden));
  });
  test(page + ': compact public pictures stay between utilities and board', () => {
    const loaded = load(root,page,true);
    loaded.options.drawTop(fixture());
    for (const item of loaded.result.publicCards.filter(item => !item.card.hidden)) {
      const box = item.card.getBoundingClientRect();
      assert.ok(box.left >= 62 && box.right <= 115 && box.width >= 48);
      assert.ok(box.top >= 0 && box.bottom <= 192);
    }
  });
}
test('dedicated game operations leave ordinary slides; both demonstrations wait for real results', () => {
  const lesson = JSON.parse(fs.readFileSync(path.join(root,'lesson.json')));
  const slides = lesson.scenes.filter(scene => scene.type === 'slide');
  const ordinary = slides.flatMap(scene => (scene.script || []).map(beat => beat.say || ''));
  for (const operation of ['小艇','再吹泡泡','把车开到','Go to the flag.','展位找到了']) {
    assert.ok(ordinary.every(text => !text.includes(operation)), operation);
  }
  for (const scene of lesson.scenes.filter(scene => scene.type === 'interactive')) {
    assert.equal(scene.gameAudioVersion, 2);
    assert.equal(scene.script.filter(beat => beat.waitForDemoResult === true).length, 1);
    assert.ok(scene.script.some(beat => beat.setState?.demo === false));
  }
});
