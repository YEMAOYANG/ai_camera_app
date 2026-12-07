import assert from 'node:assert/strict';
import {readFileSync, writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import path from 'node:path';
import {pathToFileURL, fileURLToPath} from 'node:url';
import test from 'node:test';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
const require = createRequire(path.join(root, 'student-web/package.json'));
const {chromium} = require('playwright');
const work = path.join(root, 'output/courseware-lessons/bnu-math-g1-lower-rabbit-home/phaser-controls-v3');
const prior = path.join(root, 'output/courseware-lessons/bnu-math-g1-lower-rabbit-home-phaser-v1/work');
const hash = raw => createHash('sha256').update(raw).digest('hex');
const overlap = (a, b) => Math.max(0, Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)) *
  Math.max(0, Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y));

test('rabbit-controls UI combination: compact normal / minimum size, real hit, resize and visible boat', {timeout: 120000}, async () => {
  assert.ok(process.env.MIRA_TASK_TMPDIR, 'Use tools/task_tmp.py under the current browser lease');
  const workspace = process.env.MIRA_TASK_TMPDIR;
  const report = {caseId: 'rabbit-controls-v2-ui-combination', pass: 'combination',
    build: hash(readFileSync(path.join(work, 'draft.json'))), input: 'trusted touch',
    configuration: {teacher: false, autopilot: false, qa: true, debug: false},
    actualStudentAcceptance: false, result: 'not-run', observations: [],
    untested: ['Replay is correctly hidden in an unvoiced source fixture; measure it in voiced Native formal',
      'Native/Student full parent chain (separate stock capture)', 'voiced formal playback']};
  const browser = await chromium.launch({channel: 'chrome', headless: true});
  try {
    const context = await browser.newContext({viewport: {width: 1280, height: 720}, hasTouch: true});
    const page = await context.newPage(), errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const cdp = await context.newCDPSession(page);
    async function press(selector, ms) {
      const target = page.locator(selector); await target.waitFor({state: 'visible'});
      await page.waitForFunction(s => !document.querySelector(s).disabled, selector);
      const r = await target.boundingBox();
      const point = {x: r.x+r.width/2, y: r.y+r.height/2};
      await cdp.send('Input.dispatchTouchEvent', {type:'touchStart', touchPoints:[point]});
      await new Promise(resolve => setTimeout(resolve, ms));
      await cdp.send('Input.dispatchTouchEvent', {type:'touchEnd', touchPoints:[]});
      await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    }
    async function load(directory, sid) {
      const body = JSON.parse(readFileSync(path.join(directory, 'draft.json'))).body;
      const scene = body.scenes.find(s => s.id === sid);
      const prefix = '/api/classroom-media/'+body.stage.id+'/media/';
      const html = scene.content.html.replaceAll(prefix, pathToFileURL(path.join(directory,'media')).href+'/');
      const file = path.join(workspace, path.basename(directory)+'-'+sid+'.html'); writeFileSync(file, html);
      await page.goto(pathToFileURL(file).href);
      await page.waitForFunction(() => window.K?.game?.current?.data.canvasReady);
      await page.locator('#start-btn').click();
      const handoff = scene.actions.findLast(a => a.type === 'widget_setState' && a.state?.demo === false);
      assert.ok(handoff); await page.evaluate(state => K.onState(state), handoff.state);
      await page.waitForFunction(() => K.game.status().auto === false && !K.game.current.inputBlocked());
      await page.evaluate(() => {
        window.__rabbitUiInputs = [];
        for (const type of ['pointerdown','pointerup']) document.addEventListener(type, e => {
          const button=e.target.closest?.('button'); if(button) __rabbitUiInputs.push({type, trusted:e.isTrusted,
            label:button.getAttribute('aria-label')||button.textContent, pointerType:e.pointerType});
        }, true);
      });
    }
    await load(prior, 'scene-ferry');
    const old = await page.locator('[data-phaser-direction="left"]').boundingBox();
    assert.equal(old.width, 168);
    await press('[data-phaser-direction="left"]', 700);
    const oldX = await page.evaluate(() => K.game.current.data.position.x);
    assert.ok(oldX >= 809, 'negative control still has its historical wide bank');
    report.negativeControl = {buttonWidth: old.width, oldActorX: oldX, sourceUnmodified: true};
    for (const sid of ['scene-ferry','scene-glider']) {
      await page.setViewportSize({width:1280,height:720}); await load(work, sid);
      for (const size of [{width:1280,height:720},{width:640,height:360},{width:448,height:192}]) {
        await page.setViewportSize(size);
        await page.evaluate(() => {K.onState({demo:false,level:1,pause:false});});
        await page.waitForFunction(() => !K.game.current.inputBlocked());
        await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
        const state = await page.evaluate(() => ({status:K.game.status(), data:K.game.current.data,
          scale:K.scale, buttons:[...document.querySelectorAll('.phaser-controls button,[data-phaser-action],.g-replay-cue')]
            .filter(b=>b.checkVisibility()).map(b=>{const r=b.getBoundingClientRect();return {
              label:b.getAttribute('aria-label')||b.textContent, x:r.x,y:r.y,w:r.width,h:r.height,
              hit:[.2,.5,.8].every(x=>[.2,.5,.8].every(y=>b.contains(document.elementFromPoint(r.x+r.width*x,r.y+r.height*y))))};})}));
        assert.equal(state.status.auto, false); assert.equal(state.data.progress, 0);
        assert.ok(state.buttons.length >= (sid==='scene-ferry'?5:3));
        for(const b of state.buttons) {
          assert.ok(b.w>=44 && b.h>=44 && b.hit && b.x>=0 && b.y>=0 && b.x+b.w<=size.width+.1 && b.y+b.h<=size.height+.1,
            JSON.stringify({sid,size,b}));
          if(size.width===1280) assert.ok(b.w<=84.1 && b.h<=84.1, 'normal controls must be half the old width');
        }
        for(let i=0;i<state.buttons.length;i++)for(let j=i+1;j<state.buttons.length;j++)assert.equal(overlap(state.buttons[i],state.buttons[j]),0,'controls overlap');
        const file=path.join(workspace,sid+'-'+size.width+'x'+size.height+'.png');await page.screenshot({path:file});
        report.observations.push({sceneId:sid,size,phase:'player-initial',state,screenshot:file,result:'pass'});
      }
      await page.setViewportSize({width:1280,height:720});
      await page.evaluate(() => K.onState({demo:false,level:1,pause:false}));
      await page.waitForFunction(() => !K.game.current.inputBlocked());
      if(sid==='scene-ferry') {
        await press('[data-phaser-direction="left"]', 1400);
        const current=await page.evaluate(() => ({position:K.game.current.data.position,scale:K.scale,
          buttons:[...document.querySelectorAll('.phaser-controls button,[data-phaser-action],.g-replay-cue')].filter(b=>b.checkVisibility()).map(b=>K.pos(b))}));
        assert.ok(current.position.x < 550,'boat can use the water formerly blocked by the invisible bank');
        const boat={x:current.position.x-89,y:current.position.y-74.5,w:178,h:123};
        assert.ok(current.buttons.every(b=>overlap(boat,b)<.1),'visible boat enters a control');
        await press('[data-phaser-direction="up"]', 800);await press('[data-phaser-direction="left"]', 600);
        const carried=await page.evaluate(() => K.game.current.data);assert.ok(carried.cargo>0,'real pickup required');
        const file=path.join(workspace,'scene-ferry-real-carried.png');await page.screenshot({path:file});
        report.observations.push({sceneId:sid,phase:'trusted-real-pickup',data:carried,screenshot:file,result:'pass'});
        // A labelled QA setup uses the lesson's own third level, not a score or
        // world injection. Every pickup/return below still uses public buttons.
        await page.setViewportSize({width:448,height:192});
        await page.evaluate(() => K.onState({demo:false,level:3,pause:false}));
        await page.waitForFunction(() => K.game.current.data.w?.cargo===0 && K.game.current.data.w.needed===4);
        await press('[data-phaser-direction="up"]',800);
        await press('[data-phaser-direction="left"]',1850);
        await press('[data-phaser-direction="down"]',320);
        await press('[data-phaser-direction="right"]',560);
        await page.waitForFunction(() => K.game.current.data.w.cargo===7,null,{timeout:3000});
        const maximum=await page.evaluate(() => K.game.current.data.w);
        assert.equal(maximum.supplied,0);assert.equal(maximum.uiGuardBodies,54);
        assert.deepEqual([maximum.bodyWidth,maximum.bodyHeight],[88,54]);
        await page.evaluate(() => new Promise(resolve => {let n=240;function frame(){if(--n===0)resolve();else requestAnimationFrame(frame);}requestAnimationFrame(frame);}));
        assert.equal(await page.evaluate(() => K.game.current.data.w.uiGuardBodies),54,'maximum cargo cannot allocate bodies each frame');
        const maximumFile=path.join(workspace,'scene-ferry-maximum-seven-qa.png');await page.screenshot({path:maximumFile});
        await press('[data-phaser-action]',90);
        const returned=await page.evaluate(() => K.game.current.data.w);
        assert.equal(returned.cargo,0);assert.equal(returned.supplied,7);assert.equal(returned.uiGuardBodies,54);
        assert.ok(returned.uiActiveGuards<=6,'return must deactivate every cargo/count guard');
        await page.evaluate(() => K.onState({demo:false,level:3,pause:false}));
        await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
        const restarted=await page.evaluate(() => K.game.current.data.w);
        assert.equal(restarted.uiGuardBodies,6);assert.equal(restarted.cargo,0);
        report.observations.push({sceneId:sid,phase:'maximum-cargo-return-restart-qa',
          configuration:{teacher:false,autopilot:false,qa:true,debug:true,level:3},
          maximum,returned,restarted,observedFrames:240,screenshot:maximumFile,result:'pass'});
      } else {
        const aim=await page.evaluate(() => K.game.current.data.aim);
        await press('[data-phaser-adjust="1"]',90);
        assert.equal(await page.evaluate(() => K.game.current.data.aim),aim+1);
      }
      const inputs=await page.evaluate(() => window.__rabbitUiInputs);
      assert.ok(inputs.length>=2 && inputs.every(i=>i.trusted && i.pointerType==='touch'));
      report.observations.push({sceneId:sid,phase:'public-touch',inputs,result:'pass'});
    }
    assert.deepEqual(errors,[]);report.result='pass';
  } catch(error) {report.result='fail';report.error=error.stack;throw error;}
  finally {
    await browser.close();report.ownedBrowserClosed=true;
    writeFileSync(path.join(workspace,'rabbit-controls-ui-combination.json'),JSON.stringify(report,null,2));
  }
});
