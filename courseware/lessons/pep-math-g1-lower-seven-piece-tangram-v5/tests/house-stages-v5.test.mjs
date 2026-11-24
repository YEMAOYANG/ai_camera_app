import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const read=name=>JSON.parse(execFileSync(process.execPath,[fileURLToPath(new URL('../art-source/'+name,import.meta.url)),'--describe'],{encoding:'utf8'}));
const original=read('tangram-diagrams.mjs');
const stages=read('house-stages-v5.mjs');
test('the demonstrated wall and roof use the unchanged pieces of the final house',()=>{
  assert.deepEqual(stages['house-wall-step'].map(p=>p.id),['a','b']);
  assert.deepEqual(stages['house-roof-step'].map(p=>p.id),['a','b','m']);
  for(const parts of Object.values(stages))for(const part of parts)
    assert.deepEqual(part,original.house.find(p=>p.id===part.id));
});
test('both large triangles share their whole longest edge; the medium roof meets the wall top',()=>{
  const [a,b,m]=stages['house-roof-step'];
  const has=(p,v)=>p.poly.some(q=>q[0]===v[0]&&q[1]===v[1]);
  for(const p of [a,b])for(const v of [[0,2],[2,0]])assert.ok(has(p,v));
  assert.ok(has(a,[0,0])&&has(a,[2,0]));
  assert.ok(has(m,[0,0])&&has(m,[2,0])&&has(m,[1,-1]));
});
