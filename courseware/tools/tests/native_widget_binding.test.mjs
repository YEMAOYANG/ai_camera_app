import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {nativeWidgetBinding} from '../prepublish_gateway_preview.mjs';

test('native measurements bind immutable released HTML without claiming Classic certification', () => {
  const html='W.MiraPhaser = function (spec) K.game=function';
  const scene={id:'game',type:'interactive',content:{type:'interactive',html}};
  const release={sha256:'a'.repeat(64),classroom:{scenes:[scene]}};
  const before=JSON.stringify(release);
  const binding=nativeWidgetBinding(release,'game');
  assert.equal(binding.schemaVersion,'mira.native-physics-playback-binding.v1');
  assert.equal(binding.contentSha256,createHash('sha256').update(html).digest('hex'));
  assert.equal(binding.template,undefined);
  assert.equal(JSON.stringify(release),before);
  assert.equal(nativeWidgetBinding(release,'absent'),undefined);
  assert.equal(nativeWidgetBinding({...release,sha256:'invalid'},'game'),undefined);
  scene.content.html='K.game=function';
  assert.equal(nativeWidgetBinding(release,'game'),undefined);
});
