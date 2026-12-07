import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const source=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const repo=path.resolve(source,'../../..');
const lesson=JSON.parse(fs.readFileSync(path.join(source,'lesson.json'),'utf8'));
const bot=(...keys)=>({press:key=>keys.includes(key),held:key=>keys.includes(key)});
function mechanic(page,template){
 let saved;
 const K={gameTemplates:{},ready(){},game(o){saved=o;return {};},$$(){return []}};
 const Classic={create:(_config,m)=>m,bot,clamp:(x,a,b)=>Math.max(a,Math.min(b,x)),ease:(x,t,dt,s)=>t+(x-t)*Math.exp(-dt*s),center:(x,y,w,h)=>({x:x-w/2,y:y-h/2,w,h}),validToken:x=>typeof x==='string'&&!!x,box(){},text(){},sprite(){},token(){}};
 const context=vm.createContext({K,Classic});
 vm.runInContext(fs.readFileSync(path.join(repo,'courseware/kit/game_templates',template+'.js'),'utf8'),context);
 vm.runInContext(fs.readFileSync(path.join(source,'pages',page+'.js'),'utf8'),context);
 return {rules:saved,levels:vm.runInContext('reviewLevels',context),cues:vm.runInContext('reviewCues',context)};
}
for(const [page,template] of [['feature-bubbles','wordBubbles'],['picture-route','bubbleMaze']]){
 test(page+': every configured level clears through the approved mechanic',()=>{
  const {rules,levels}=mechanic(page,template);
  for(const level of levels){
   (rules.validate||(()=>{}))(level);const world=rules.reset(level);let awards=0,misses=0;
   const feedback={award(){awards++;},lost(){rules.adapt(world,++misses);},move(){},fx(){},drop(){},jump(){}};
   for(let n=0;n<20000&&awards<rules.goal(level);n++)rules.update(world,level,rules.pilot(world,level),1/60,feedback);
   assert.equal(awards,rules.goal(level));assert.ok(misses<6,'pilot repeatedly failed knowledge path');
  }
 });
 test(page+': cue sequence has one original recording per scored step',()=>{
  const {levels,cues}=mechanic(page,template),scene=lesson.scenes.find(x=>x.key===page);
  assert.equal(cues.length,levels.length);
  levels.forEach((level,i)=>{
   assert.equal(cues[i].steps.length,level.rounds?.length??level.route.length+1);
   for(const key of [cues[i].goal,...cues[i].steps,cues[i].hint,cues[i].hint2,cues[i].praise]){
    assert.ok(scene.gameAudio[key]);const n=Number(scene.gameAudio[key].split('-').at(-1));assert.equal(typeof scene.script[n-1]?.say,'string');
   }
  });
 });
 test(page+': teacher result speech cannot precede its true demo wait and handoff clears progress',()=>{
  const scene=lesson.scenes.find(x=>x.key===page),actions=scene.script;
  const hold=actions.findIndex(x=>x.setState?.demo===true&&x.setState.pause===true);
  const run=actions.findIndex(x=>x.waitForDemoResult===true&&x.setState.pause===false);
  const result=actions.findIndex(x=>x.highlight==='#review-earned');
  const handoff=actions.findIndex(x=>x.setState?.demo===false);
  assert.ok(hold>=0&&hold<run&&run<result&&result<handoff);
  assert.equal(actions[handoff].setState.level,1);assert.equal(actions[handoff].setState.pause,false);
 });
}
test('feature miss does not advance knowledge progress and second miss enables existing help',()=>{
 const {rules,levels}=mechanic('feature-bubbles','wordBubbles');const level={...levels[0],drift:0};const world=rules.reset(level);let misses=0,awards=0;
 const fb={award(){awards++;},lost(){rules.adapt(world,++misses);},move(){},fx(){},drop(){}};
 for(let k=0;k<2;k++){rules.update(world,level,bot('action'),1/60,fb);for(let n=0;n<50;n++)rules.update(world,level,bot(),1/60,fb);}
 assert.equal(awards,0);assert.equal(world.round,0);assert.equal(misses,2);assert.equal(world.help,true);
});
test('each quiz has one answer and correct-option position is balanced',()=>{
 const q=lesson.scenes.find(x=>x.type==='quiz').questions,counts={};
 assert.equal(q.length,6);
 for(const x of q){assert.equal(x.answer.length,1);assert.ok(x.options[x.answer[0]]);counts[x.answer[0]]=(counts[x.answer[0]]||0)+1;assert.ok(x.skill&&x.analysis);for(const v of Object.values(x.options))assert.equal(v.visual.kind,'asset');}
 assert.ok(Math.max(...Object.values(counts))<=q.length/2);
});
