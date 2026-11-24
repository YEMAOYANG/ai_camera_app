import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {withoutRegisteredVendorBodies} from './courseware-vendor-assets.mjs';
import {enumerateSnapshotAssets} from './course-archive-assets.mjs';

const sha=value=>createHash('sha256').update(value).digest('hex');
const body='/* library https://example.org */const texture="data:image/png;base64,AA";';
const known={items:[{id:'test',sha256:sha(body),byteSize:Buffer.byteLength(body)}]};
const open='<script data-mira-vendor="test" data-sha256="'+sha(body)+'">';

test('only the exact registered script body is omitted from the discovery copy',()=>{
  const html=open+body+'</script><img src="https://outside.example/lesson.png">';
  assert.equal(withoutRegisteredVendorBodies(html,known),open+'</script><img src="https://outside.example/lesson.png">');
  assert.equal(withoutRegisteredVendorBodies('<script>'+body+'</script>',known),'<script>'+body+'</script>');
  for(const changed of [open+body+'fetch("https://evil.invalid")</script>',
    open.replace(sha(body),'0'.repeat(64))+body+'</script>',
    open.replace('>',' src="https://evil.invalid/lib.js">')+body+'</script>',
    open.replace('>',' data-mira-vendor="test">')+body+'</script>']){
    assert.throws(()=>withoutRegisteredVendorBodies(changed,known),/vendor_script_invalid/);
  }
});

test('real pinned Phaser is retained in the original while lesson assets remain discoverable',()=>{
  const vendor=readFileSync(new URL('../../courseware/kit/phaser_preview/node_modules/phaser/dist/phaser.min.js',import.meta.url),'utf8')
    .replace(/<\/(script|body)/gi,(_,name)=>'<\\/'+name);
  const media='/api/classroom-media/room/media/rabbit.png';
  const html='<script data-mira-vendor="phaser-4.2.1" data-sha256="'+sha(vendor)+'">'+vendor+'</script>'
    +'<img src="'+media+'"><script>const external="https://outside.example/lesson.png";</script>';
  const snapshot={stage:{id:'room'},scenes:[{id:'game',stageId:'room',type:'interactive',content:{type:'interactive',html},actions:[]}]};
  const before=JSON.stringify(snapshot);
  const assets=enumerateSnapshotAssets(snapshot);
  assert.ok(assets.some(item=>item.ref===media&&item.status==='already_collected'));
  assert.ok(assets.some(item=>item.ref==='https://outside.example/lesson.png'&&item.status==='unresolved'));
  assert.ok(!assets.some(item=>['https://phaser.io/','file://','blob:'].includes(item.ref)));
  assert.equal(JSON.stringify(snapshot),before);
});
