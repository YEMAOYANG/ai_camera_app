import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

function load(name) {
  const template = () => ({draw() {}});
  const context = vm.createContext({K: {
    ready() {}, game() {}, gameTemplates: {wordBubbles: template, magnetMarbles: template},
  }});
  vm.runInContext(readFileSync(new URL('../pages/' + name + '.js', import.meta.url), 'utf8'), context);
  return expression => JSON.parse(vm.runInContext('JSON.stringify(' + expression + ')', context));
}

test('bubble rail shows current choices in authored order, without the answer or prior result', () => {
  const read = load('listen-tails');
  const [cards, extra] = read("readingRows({round:0,t:0,caught:{token:'contrast-front'}}, config.levels[0])");
  assert.deepEqual(cards.map(card => card.src), ['__IMG:an__', '__IMG:ang__']);
  assert.ok(cards.every(card => !card.earned));
  assert.deepEqual(extra, []);
});

test('marble rail only shows unused targets and the currently visible queue token', () => {
  const read = load('find-tail');
  const base = 'targets:config.levels[0].targets.map((t,i)=>({...t,used:i===0})), x:640,y:534,time:0,i:0';
  const [cards, current] = read('readingRows({' + base + ',delay:0},config.levels[0])');
  assert.deepEqual(cards.map(card => card.src), ['__IMG:ang__', '__IMG:eng__']);
  assert.ok(cards.every(card => !card.earned));
  assert.equal(current[0].src, '__IMG:gang1__');
  assert.deepEqual(read('readingRows({' + base + ',delay:.2},config.levels[0])')[1], []);
});
