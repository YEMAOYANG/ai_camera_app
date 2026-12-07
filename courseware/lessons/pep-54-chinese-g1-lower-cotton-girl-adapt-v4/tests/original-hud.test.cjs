const assert=require('node:assert/strict');
const test=require('node:test');
const p=require('../pages/presentation.js');
test('actual HUD nodes keep their text, marker identity and hidden lifecycle',()=>{
 const markers=[1,2,3].map(n=>({textContent:String(n),className:'arc-node',style:{}}));
 const score={textContent:'1500 / ×4',hidden:false,style:{},children:[]};
 const route={hidden:true,style:{},children:markers};const moved=[];
 const doc={body:{append(node){node.parentNode=this;moved.push(node);}}};
 p.placeHud({score,route},doc,62,44);
 assert.deepEqual(moved,[score,route]);assert.equal(score.textContent,'1500 / ×4');assert.equal(route.children,markers);assert.equal(route.hidden,true);assert.equal(score.hidden,false);
 assert.deepEqual(markers.map(x=>x.textContent),['1','2','3']);assert.equal(score.style.fontSize,'12px');
});
test('minimum HUD paint remains clear of actual controls and all candidate pictures',()=>{
 const controls=[{x:6,y:44,w:48,h:48},{x:6,y:100,w:48,h:48},...[16,72,128].flatMap(y=>[{x:338,y,w:48,h:48},{x:394,y,w:48,h:48}])];
 const hud=p.hudLayout(62,44);
 for(const [n,docks] of [[2,2],[3,3],[4,4],[5,0]]){
  const b=p.layout(448,192,controls,n,docks);
  for(const h of [hud.score,hud.route])for(const box of [...controls,...b.top,...b.bottom,b.player,b.record,b.goal])assert.equal(p.intersects(h,box),false);
 }
 assert.throws(()=>p.hudLayout(10,4),/no clear lane/);
});
test('teacher result keeps its HUD lane after the actual controls become hidden',()=>{
 const b=p.layout(448,192,[],5,0);assert.equal(b.player.x,62);
 const h=p.hudLayout(b.player.x,192);
 for(const hud of [h.score,h.route])for(const figure of [...b.top,b.player,b.record,b.goal])assert.equal(p.intersects(hud,figure),false);
});
