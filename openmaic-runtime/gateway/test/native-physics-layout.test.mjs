import test from 'node:test';
import assert from 'node:assert/strict';
import {nativePhysicsLayout, injectNativePhysicsLayout} from '../src/native-physics-layout.mjs';

test('layout opt-in is inert for other games and restores only attributes it owns', () => {
  const element = () => ({attributes:new Map(),hasAttribute(n){return this.attributes.has(n);},
    setAttribute(n,v){this.attributes.set(n,v);},removeAttribute(n){this.attributes.delete(n);},
    getBoundingClientRect(){return {width:480,height:220};}});
  const shell=element(),chat=element(),frame=element();
  let source='K.game=function';
  frame.getAttribute=()=>source;
  shell.querySelectorAll=()=>[frame];shell.querySelector=()=>chat;
  chat.parentElement=shell;
  const document={documentElement:element(),querySelector:selector=>selector.includes('chrome')?chat:shell,querySelectorAll:()=>[frame]};
  let changed;
  class Observer {constructor(callback){changed=callback;}observe(){}disconnect(){}}
  const stop=nativePhysicsLayout(document,fn=>fn(),Observer);
  assert.equal(shell.hasAttribute('data-mira-short-game-layout'),false);
  // Preserve a marker the native runtime already owns.
  shell.setAttribute('data-mira-compact-student-game','existing');
  source='W.MiraPhaser = function (spec) K.game=function';changed();
  assert.equal(shell.hasAttribute('data-mira-short-game-layout'),true);
  assert.equal(chat.hasAttribute('data-mira-short-game-chat'),true);
  source='K.game=function';changed();
  assert.equal(shell.hasAttribute('data-mira-short-game-layout'),false);
  assert.equal(chat.hasAttribute('data-mira-short-game-chat'),false);
  assert.equal(shell.attributes.get('data-mira-compact-student-game'),'existing');
  stop();
});

test('document adapter is idempotent and does not corrupt non-HTML payloads', () => {
  const html='<!doctype html><body><main>课堂</main></body>';
  const adapted=injectNativePhysicsLayout(html);
  assert.match(adapted,/id="mira-native-physics-layout"/);
  assert.equal(injectNativePhysicsLayout(adapted),adapted);
  assert.equal(injectNativePhysicsLayout('classroom document'),'classroom document');
  assert.ok(adapted.endsWith('</body>'));
});
