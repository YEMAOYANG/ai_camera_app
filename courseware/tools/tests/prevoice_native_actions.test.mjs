import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {classicNextLevelButton,validateTrustedPointerTrace,validatePlayerCapture,nativeFingerprint} from '../prevoice_native_preview.mjs';
import {browserFixtureOptions,launchBrowserFixture} from './browser_test_support.mjs';
import {chromium} from '../../../student-web/node_modules/playwright/index.mjs';

const down={type:'pointerdown',trusted:true,pointerType:'touch',ms:10};
const up={type:'pointerup',trusted:true,pointerType:'touch',ms:100};
const trace=[{trusted:true,down,up}];

test('the public result locator follows the original button to its marked compact position',
  browserFixtureOptions(), async t => {
    const browser = await launchBrowserFixture(chromium, {channel:'chrome'});
    t.after(() => browser.close());
    const page = await browser.newPage();
    await page.setContent('<div id="gcard"><button id="g-next">Next</button></div>');
    const button = page.locator(classicNextLevelButton);
    assert.equal(await button.count(), 1);
    await page.evaluate(() => document.body.append(document.querySelector('#g-next')));
    assert.equal(await button.count(), 0);
    await page.locator('#g-next').evaluate(el => el.setAttribute('data-mira-student-activity-card-action', 'narrow'));
    assert.equal(await button.count(), 1);
    await page.locator('#g-next').evaluate(el => {
      const match = el.cloneNode(true);
      document.querySelector('#gcard').append(match);
    });
    assert.equal(await button.count(), 2);
  });

test('later-level visuals require a trusted stock transition to the exact fresh level', () => {
  const status = { auto: false, state: 'play', level: 3, levelMisses: 0, misses: 2 };
  const state = { status, progress: 0 };
  const transition = { ...trace[0], input: 'next-level',
    before: { status: { state: 'between', level: 2 } }, after: { status } };
  assert.equal(validatePlayerCapture('level-3-initial', state, [transition]).failures, 2);
  assert.throws(() => validatePlayerCapture('level-2-initial', state, [transition]), /trusted entry/);
  assert.throws(() => validatePlayerCapture('level-3-initial', state, [{ ...transition, input:'right' }]), /trusted entry/);
  assert.throws(() => validatePlayerCapture('level-3-initial', { ...state, progress: 1 }, [transition]), /trusted entry/);
});

test('the typed result requires a completed live platform route before reset', () => {
  const state = {status:{auto:false,state:'between',level:1,misses:2},progress:3,
    levelCompletion:{template:'platformHop',version:1,routeLength:3,routeIndex:3}};
  assert.equal(validatePlayerCapture('level-complete',state,trace).failures,2);
  assert.throws(()=>validatePlayerCapture('level-complete',{...state,progress:2},trace),/route goal/);
  assert.throws(()=>validatePlayerCapture('level-complete',
    {...state,status:{...state.status,state:'play'}},trace),/route goal/);
});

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
