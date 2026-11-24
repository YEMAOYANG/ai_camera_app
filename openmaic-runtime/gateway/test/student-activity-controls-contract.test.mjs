// Exercise the existing private binding function without opening any listener.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import vm from 'node:vm';
import { test } from 'node:test';

const source = readFileSync(new URL('../src/server.mjs', import.meta.url), 'utf8');
const allowlist = source.match(/const STUDENT_ACTIVITY_CONTROLS_V1_TEMPLATES = new Set\(\[[\s\S]*?\]\);/);
const start = source.indexOf('function bindTextbookStudentActivityControls(');
const end = source.indexOf('/** Bind only the authenticated release', start);
assert.ok(allowlist && start >= 0 && end > start, 'real source boundary changed');
const scope = vm.createContext({ createHash });
vm.runInContext(allowlist[0] + '\n' + source.slice(start, end) + '\nglobalThis.bind = bindTextbookStudentActivityControls;', scope);
function fixture(template='shadowStage') {
  const classroomId='tbpub_'+'a'.repeat(24),html='<canvas>reviewed game</canvas>';
  const scene={id:'scene-play',stageId:classroomId,type:'interactive',content:{type:'interactive',html}};
  const row={sceneId:scene.id,template,version:1,contentSha256:createHash('sha256').update(html).digest('hex')};
  const runtime={purpose:'fixed_textbook',classroomId,releaseSha256:'b'.repeat(64),
    studentActivityControls:{schemaVersion:'mira.textbook.student-activity-controls.v1',scenes:[row]}};
  return {scene,row,runtime};
}
test('approved shadowStage v1 binds the same descriptor and never rewrites HTML',()=>{
  const {scene,row,runtime}=fixture(),html=scene.content.html;
  scope.bind(scene,runtime,[scene]);
  assert.deepEqual(JSON.parse(JSON.stringify(scene.miraStudentActivityControls)),{
    schemaVersion:runtime.studentActivityControls.schemaVersion,releaseSha256:runtime.releaseSha256,
    contentSha256:row.contentSha256,template:'shadowStage',version:1});
  assert.equal(scene.content.html,html);
});
test('new approval preserves trusted source digest and closed-version boundaries',()=>{
  for(const mutate of [({row})=>row.version=2,({row})=>row.template='unknownTemplate',
    ({row})=>row.contentSha256='c'.repeat(64),({runtime})=>runtime.releaseSha256='not-a-hash',
    ({runtime})=>runtime.purpose='conversation_probe',({runtime})=>runtime.studentActivityControls.schemaVersion='wrong',
    ({scene})=>scene.miraPageSummary=true,({scene})=>scene.miraActivity={id:'native'}]) {
    const value=fixture();value.scene.miraStudentActivityControls={forged:true};mutate(value);
    scope.bind(value.scene,value.runtime,[value.scene]);
    assert.equal(Object.hasOwn(value.scene,'miraStudentActivityControls'),false);
  }
});
test('previous controls and duplicate-row rejection remain unchanged',()=>{
  for(const template of ['sortingDepot','shutterScout','shapeBridge','magnetMarbles']) {
    const {scene,runtime}=fixture(template);scope.bind(scene,runtime,[scene]);
    assert.equal(scene.miraStudentActivityControls.template,template);
  }
  const {scene,row,runtime}=fixture();runtime.studentActivityControls.scenes.push({...row});
  scope.bind(scene,runtime,[scene]);assert.equal(Object.hasOwn(scene,'miraStudentActivityControls'),false);
});
