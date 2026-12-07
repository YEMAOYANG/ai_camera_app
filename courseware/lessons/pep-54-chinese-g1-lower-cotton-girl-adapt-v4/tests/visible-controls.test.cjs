const assert=require('node:assert/strict');
const test=require('node:test');
const p=require('../pages/presentation.js');
function button(rect,style={},parent=null){return {parentElement:parent,style:{display:'block',visibility:'visible',opacity:'1',pointerEvents:'auto',...style},getBoundingClientRect:()=>({...rect,left:rect.x,top:rect.y,right:rect.x+rect.width,bottom:rect.y+rect.height})};}
const win={innerWidth:448,innerHeight:192,getComputedStyle:n=>n.style};
test('hidden ready button keeps its BCR but does not block current destination figures',()=>{
 const hidden={parentElement:null,style:{display:'flex',visibility:'hidden',opacity:'0',pointerEvents:'none'}};
 const start=button({x:190,y:132,width:70,height:40},{},hidden);
 const actual=button({x:338,y:128,width:48,height:48});
 const list=p.visibleControls({querySelectorAll:()=>[start,actual]},win);assert.deepEqual(list,[{x:338,y:128,w:48,h:48}]);
 assert.doesNotThrow(()=>p.layout(448,192,list,2,2));
 assert.throws(()=>p.layout(448,192,[...list,{x:190,y:132,w:70,h:40}],2,2),/overlap/);
});
test('a real dimmed control remains protected; noninteractive zero opacity and offscreen nodes do not',()=>{
 const real=button({x:6,y:100,width:48,height:48},{opacity:'.45'});
 const zero=button({x:190,y:132,width:70,height:40},{opacity:'0',pointerEvents:'none'});
 const offscreen=button({x:500,y:100,width:48,height:48});
 assert.deepEqual(p.visibleControls({querySelectorAll:()=>[real,zero,offscreen]},win),[{x:6,y:100,w:48,h:48}]);
});
test('transparent pointer-active controls retain their real hit area',()=>{
 const transparent=button({x:190,y:132,width:70,height:40},{opacity:'0',pointerEvents:'auto'});
 assert.deepEqual(p.controlPresence(transparent,win),{painted:false,hitbox:true});
 const list=p.visibleControls({querySelectorAll:()=>[transparent]},win);
 assert.deepEqual(list,[{x:190,y:132,w:70,h:40}]);
 assert.throws(()=>p.layout(448,192,list,2,2),/overlap/);
});
test('ancestor display none rejects a retained child rectangle',()=>{
 const parent={parentElement:null,style:{display:'none',visibility:'visible',opacity:'1',pointerEvents:'auto'}};
 const child=button({x:190,y:132,width:70,height:40},{},parent);
 assert.deepEqual(p.controlPresence(child,win),{painted:false,hitbox:false});
});
