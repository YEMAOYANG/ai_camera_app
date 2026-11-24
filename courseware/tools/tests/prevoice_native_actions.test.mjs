import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {validateTrustedPointerTrace,validatePlayerCapture,nativeFingerprint} from '../prevoice_native_preview.mjs';

const down={type:'pointerdown',trusted:true,pointerType:'touch',ms:10};
const up={type:'pointerup',trusted:true,pointerType:'touch',ms:100};
const trace=[{trusted:true,down,up}];

test('a player trace requires observed trusted touch down and up, not dispatched events',()=>{
  assert.deepEqual(validateTrustedPointerTrace([down,up]),{down,up});
  for(const events of [[down], [{...down,trusted:false},up], [down,{...up,pointerType:'mouse'}],
    [{...down,ms:200},up]]) assert.throws(()=>validateTrustedPointerTrace(events));
});

test('two-error evidence reads the actual status misses and cannot be supplied by a claimed score',()=>{
  assert.deepEqual(validatePlayerCapture('after-two-errors',{status:{auto:false,misses:2}},trace),
    {failures:2,failureSource:'K.game.status().misses'});
  assert.throws(()=>validatePlayerCapture('after-two-errors',{status:{auto:false,misses:1},failures:2},trace));
  assert.throws(()=>validatePlayerCapture('after-two-errors',{status:{auto:false,misses:2}},[]));
  assert.throws(()=>validatePlayerCapture('player-result',{status:{auto:true,misses:2}},trace));
  assert.throws(()=>validatePlayerCapture('player-result',{status:{auto:false,misses:0}},[{trusted:true,down:{trusted:false},up}]));
  assert.deepEqual(validatePlayerCapture('player-initial',{status:{auto:false,misses:0}},[]),
    {failures:0,failureSource:'K.game.status().misses'});
});

test('runtime identity binds actual health and HTML bytes and fails closed without a build',async()=>{
  const health=Buffer.from('{"status":"ok"}\n');
  const html=Buffer.from('<script>self.__next_f.push([1,"\\\"b\\\":\\\"real-build\\\""])</script>');
  const calls=[];
  const mock=async(url,options)=>{
    calls.push({url,redirect:options.redirect});
    return new Response(url.endsWith('/api/health')?health:html);
  };
  const fingerprint=await nativeFingerprint('http://127.0.0.1:3100','tbpub_fixture',mock);
  assert.equal(fingerprint.buildId,'real-build');
  assert.equal(fingerprint.healthSha256,createHash('sha256').update(health).digest('hex'));
  assert.equal(fingerprint.htmlSha256,createHash('sha256').update(html).digest('hex'));
  assert.deepEqual(calls.map(c=>c.redirect),['error','error']);
  await assert.rejects(nativeFingerprint('http://127.0.0.1:3100','tbpub_fixture',async()=>new Response('no build')));
  await assert.rejects(nativeFingerprint('http://127.0.0.1:3100','tbpub_fixture',async()=>new Response('unavailable',{status:503})));
});
