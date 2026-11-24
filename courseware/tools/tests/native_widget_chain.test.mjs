import test from 'node:test';
import assert from 'node:assert/strict';
import {checkRenderChain} from '../prevoice_native_preview.mjs';

test('custom native proof requires both exact hashes and cannot bypass Classic rails', () => {
  const expected = {sceneId:'scene-game',fixtureSha:'fixture',contentSha:'content',nativeWidget:true};
  const markers = {iframeTitle:'Interactive Scene scene-game',iframePatch:true,storageShim:true,rails:0,
    nativeWidgetBinding:{fixtureSha:'fixture',contentSha:'content'}};
  assert.equal(checkRenderChain(markers,expected),true);
  for (const changed of [{rails:1},{iframePatch:false},{storageShim:false},
    {nativeWidgetBinding:{fixtureSha:'different',contentSha:'content'}},
    {nativeWidgetBinding:{fixtureSha:'fixture',contentSha:'different'}}]) {
    assert.equal(checkRenderChain({...markers,...changed},expected),false);
  }
  assert.equal(checkRenderChain(markers,{...expected,nativeWidget:false}),false);
});
