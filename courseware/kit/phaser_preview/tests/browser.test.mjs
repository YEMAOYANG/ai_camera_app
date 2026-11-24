import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../../../../',import.meta.url));
const require=createRequire(path.join(root,'student-web/package.json'));
const {chromium}=require('playwright');
const compile=String.raw`
import json,sys
from pathlib import Path
from PIL import Image
from courseware.tools.phaser_bundle import widget_source
from courseware.kit.page import page
directory=Path(sys.argv[1]);mode=sys.argv[2];pairs=json.loads(sys.argv[3])
art=directory/'fixture.png';Image.new('RGBA',(4,4),(32,86,57,255)).save(art)
assets={k:'fixture' for k in ['background','rabbit','boat','glider','buoy','sticker']}
levels=[{'left':a,'right':b,'obstacles':index} for index,(a,b) in enumerate(pairs)]
spec={'mode':mode,'levels':levels,'demonstration':{'left':7,'right':5},'assets':assets,
 'title':'Test','introduction':'Test','dockLabel':'10','firstPhase':'10','secondPhase':'remaining',
 'firstMiss':'Look again','secondMiss':'Make ten','doneTitle':'Done','doneText':'Done'}
html,css,script,_=widget_source(spec,{'fixture':{}})
document=page('Test',html,css,script).replace('__IMG:fixture__',art.as_uri())
target=directory/(mode+'.html');target.write_text(document);print(target.as_uri())
`;

test('real Phaser loading, distinct tokens, demo credit, recovery and complete rounds', {timeout:300000}, async () => {
  assert.ok(process.env.MIRA_TASK_TMPDIR,'Run through tools/task_tmp.py');
  const directory=await mkdtemp(path.join(process.env.MIRA_TASK_TMPDIR,'phaser-browser-'));
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try {
    for(const pairs of [[[7,6],[8,5],[6,7]],[[5,8],[9,5],[8,6]]]) {
      for(const mode of ['ferry','arc']) {
        const url=execFileSync(path.join(root,'backend/.venv/bin/python'),['-c',compile,directory,mode,JSON.stringify(pairs)],{cwd:root,encoding:'utf8'}).trim();
        const page=await browser.newPage({viewport:{width:1280,height:720}});
        const errors=[];page.on('pageerror',error=>errors.push(error.message));
        await page.goto(url);
        await page.waitForFunction(()=>window.K?.game?.current?.data.canvasReady);
        await page.locator('#start-btn').click();
        await page.evaluate(()=>K.onState({demo:true,level:1,pause:true}));
        await page.waitForTimeout(100);
        const anchors=await page.evaluate(()=>({goal:K.pos(document.querySelector('#phaser-goal')),
          origin:K.pos(document.querySelector('#phaser-origin'))}));
        const contains=(rect,point)=>point.x>=rect.x&&point.x<=rect.x+rect.w
          &&point.y>=rect.y&&point.y<=rect.y+rect.h;
        assert.ok(contains(anchors.goal,{x:640,y:124}),'Teacher goal must cover the actual equation');
        const initial=await page.evaluate(()=>K.game.current.data);
        assert.equal(initial.sum,12);
        assert.equal(initial.total,0);
        if(mode==='ferry') {
          assert.equal(initial.supplied.length,5);
          assert.equal(new Set(initial.supplied.map(p=>p.x+','+p.y)).size,5);
          assert.ok(initial.supplied.every(p=>contains(anchors.origin,p)),'Teacher source anchor must cover every waiting rabbit');
        }
        await page.evaluate(()=>K.onState({demo:true,level:1,pause:false}));
        await page.waitForFunction(()=>K.log.includes('demo:action:1'),null,{timeout:20000});
        const demo=await page.evaluate(()=>({data:K.game.current.data,stars:K.game.current.stars}));
        assert.equal(demo.data.total,0);assert.equal(demo.data.progress,0);assert.deepEqual(demo.stars,[]);
        if(mode==='ferry') {
          assert.deepEqual(demo.data.result,{frame:10,remaining:2,total:12});
          assert.equal(demo.data.cargo,0,'Delivered rabbits must leave the boat');
          assert.equal(demo.data.supplied.length,2);
        }
        else assert.equal(demo.data.result.landed,10);
        await page.evaluate(()=>K.onState({demo:false,level:1,pause:false}));
        assert.equal(await page.evaluate(()=>K.game.current.data.sum),pairs[0][0]+pairs[0][1]);
        if(mode==='ferry') {
          // Leave the controller bank through its open water before testing
          // horizontal travel; the new bank must stop the boat hiding below it.
          await page.locator('[data-phaser-direction="up"]').hover();
          await page.mouse.down();await page.waitForTimeout(650);await page.mouse.up();
          const x=await page.evaluate(()=>K.game.current.data.position.x);
          const button=page.locator('[data-phaser-direction="left"]');
          await button.hover();await page.mouse.down();await page.waitForTimeout(300);await page.mouse.up();
          assert.ok(await page.evaluate(()=>K.game.current.data.position.x)<x-50,'Held public direction must move the actual physics body');
        } else {
          await page.locator('[data-phaser-action]').click();
          await page.waitForFunction(()=>K.game.status().misses===1,null,{timeout:5000});
          assert.equal(await page.evaluate(()=>K.game.current.data.total),0);
          assert.deepEqual(await page.evaluate(()=>K.game.current.stars),[]);
        }
        for(let round=0;round<2;round++) {
          if(round===0)await page.evaluate(()=>{K.game.current.setAuto(true,false);K.game.current.start(0);});
          else await page.locator('#btn-again').click();
          await page.waitForFunction(()=>K.game.status().state==='done',null,{timeout:25000});
          const result=await page.evaluate(()=>({status:K.game.status(),errors:K.errs,score:K.game.current.score.total}));
          assert.equal(result.status.stars.length,3);assert.ok(result.score>0);assert.deepEqual(result.errors,[]);
        }
        assert.deepEqual(errors,[]);await page.close();
      }
    }
  } finally {await browser.close();await rm(directory,{recursive:true,force:true});}
});
