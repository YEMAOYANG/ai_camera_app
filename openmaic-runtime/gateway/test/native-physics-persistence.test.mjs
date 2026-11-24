import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {transientNativePhysics} from '../src/native-physics-layout.mjs';
import {bindTextbookActivityPersistence, injectRuntimeActivityBindings} from '../src/server.mjs';

const sha = value => createHash('sha256').update(value).digest('hex');
const html = '<script data-mira-vendor="phaser-4.2.1">vendor</script>'
  + '<script>W.MiraPhaser = function (spec) { g = K.game(gameOptions); }</script>';

function fixture(source = html) {
  const classroomId = 'tbpub_' + 'a'.repeat(24);
  const scene = {id:'game',stageId:classroomId,order:1,type:'interactive',content:{type:'interactive',html:source}};
  const descriptor = {sceneId:scene.id,sceneIndex:0,contentSha256:sha(source)};
  const runtime = {purpose:'fixed_textbook',classroomId,learningSessionId:'learning',
    releaseSha256:'b'.repeat(64),activityPersistence:[descriptor]};
  const manifest = {ok:true,schemaVersion:'mira.textbook.activity-state.v1',classroomId,
    learningSessionId:runtime.learningSessionId,releaseSha256:runtime.releaseSha256,activities:[descriptor]};
  return {scene,runtime,manifest};
}

test('transient physics pages take the recorded timeline without claiming a restore API', () => {
  const {scene,runtime,manifest} = fixture();
  const original = scene.content.html;
  bindTextbookActivityPersistence(scene,runtime);
  assert.equal(Object.hasOwn(scene,'miraActivityPersistence'),false);
  assert.equal(Object.hasOwn(scene,'miraStudentActivityControls'),false);
  const payload = {classroom:{id:runtime.classroomId,stage:{id:runtime.classroomId},scenes:[scene]}};
  const result = JSON.parse(injectRuntimeActivityBindings(Buffer.from(JSON.stringify(payload)),runtime,manifest));
  assert.equal(Object.hasOwn(result.classroom.scenes[0],'miraActivityPersistence'),false);
  assert.equal(result.classroom.scenes[0].content.html,original);
  manifest.activities[0].contentSha256 = 'c'.repeat(64);
  assert.throws(() => injectRuntimeActivityBindings(Buffer.from(JSON.stringify(payload)),runtime,manifest));
});

test('checkpoint owners and other widgets retain the existing restore binding', () => {
  for (const source of [html+'miraActivityCheckpoint',html.replace('g = K.game(gameOptions);','otherGame();'),'<script>K.game({})</script>']) {
    assert.equal(transientNativePhysics(source),false);
    const {scene,runtime,manifest}=fixture(source);
    bindTextbookActivityPersistence(scene,runtime);
    assert.equal(scene.miraActivityPersistence.contentSha256,sha(source));
    const result=JSON.parse(injectRuntimeActivityBindings(Buffer.from(JSON.stringify({classroom:{
      id:runtime.classroomId,stage:{id:runtime.classroomId},scenes:[scene]}})),runtime,manifest));
    assert.deepEqual(result.classroom.scenes[0].miraActivityPersistence,scene.miraActivityPersistence);
  }
});
