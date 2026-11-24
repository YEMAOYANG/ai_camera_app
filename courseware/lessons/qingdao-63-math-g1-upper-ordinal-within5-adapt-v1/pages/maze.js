const INSTRUMENTS = ['drum','trumpet','piano','harp','tambourine'];
const IDS = ['A','B','C','D','F'];
const ART = {A:'__IMG:drum__',B:'__IMG:trumpet__',C:'__IMG:piano__',D:'__IMG:harp__',F:'__IMG:tambourine__'};
const MAZE_LEVELS = [
 {map:['#############','#S.........E#','#.....+.....#','#.A.B.C.D.F.#','#...........#','#############'],route:['B','D','A','F','C'],step:.34,listenOnly:true},
 {map:['#############','#S.........E#','#.....+.....#','#.A.B.C.D.F.#','#...........#','#############'],route:['D','B','F','A','C'],step:.30,listenOnly:true},
 {map:['#############','#S.........E#','#.....+.....#','#.A.B.C.D.F.#','#...........#','#############'],route:['C','F','B','D','A'],step:.27,listenOnly:true,patrols:[{y:4,from:2,to:10,speed:.85}]}
];
const MAZE_CUES = [
 {steps:['m11','m12','m13','m14','m15','exit'],goal:'m11',hint:'hint',hint2:'hint2',praise:'praise'},
 {steps:['m21','m22','m23','m24','m25','exit'],goal:'m21',hint:'hint',hint2:'hint2',praise:'praise'},
 {steps:['m31','m32','m33','m34','m35','exit'],goal:'m31',hint:'hint',hint2:'hint2',praise:'praise'}
];
K.ready({title:'展窗点灯小车',sub:'听顺序开小车，点亮五扇窗，再去出口。'});
const strip=K.$('#museum-windows'),direction=K.$('#maze-direction'),bubble=K.$('#maze-bubble');
for (const node of [strip,direction,bubble]) K.stage().appendChild(node);
strip.innerHTML=INSTRUMENTS.map((name,i)=>'<span class="museum-window" data-position="'+i+'"><img src="'+ART[IDS[i]]+'" alt="'+['大鼓','小号','钢琴','竖琴','铃鼓'][i]+'"></span>').join('');
const activity=K.gameTemplates.bubbleMaze({art:{backdrop:'__IMG:sound-gallery-room__',sticker:'__IMG:drum__',frames:['__IMG:cart-idle__','__IMG:cart-parcel__'],icons:ART},levels:MAZE_LEVELS,cues:MAZE_CUES,voiceLead:true,stepVoiceLead:true,doneText:'展窗都点亮了'});
async function bootMuseumMaze(){
 await Promise.all(Array.from(strip.querySelectorAll('img')).map(im=>im.decode()));
 const originalDraw=activity.draw;
 activity.draw=function(g,c){
  originalDraw(g,c);
  const playing=g.state==='play',w=g.data.w,l=g.data.level;
  strip.hidden=direction.hidden=bubble.hidden=!playing;
  if(!playing||!w)return;
  const accepted=new Set(l.route.slice(0,w.i));
  Array.from(strip.children).forEach((node,i)=>{
   node.dataset.lit=String(accepted.has(IDS[i]));
   node.dataset.target=String(w.help&&IDS[i]===l.route[w.i]);
  });
  strip.dataset.accepted=String(w.i);strip.dataset.level=String(g.level+1);
  const reverse=g.level===1;
  direction.innerHTML='<svg viewBox="0 0 676 24" aria-hidden="true"><path d="'+(reverse?'M650 12H20L42 3M20 12L42 21':'M20 12H650L628 3M650 12L628 21')+'" fill="none" stroke="#198d8b" stroke-width="6"/></svg>';
  direction.setAttribute('aria-label',reverse?'从右往左数':'从左往右数');
  for(let i=0;i<IDS.length;i++){
   const x=w.ox+(2+i*2+.5)*67,y=w.oy+3.5*67,im=K.$('img',strip.children[i]);
   c.save();c.fillStyle=w.help&&IDS[i]===l.route[w.i]?'#ffcf66':accepted.has(IDS[i])?'#ffda8b':'#fff9e9';K.draw.rr(c,x-31,y-32,62,64,8);c.fill();
   const k=Math.min(54/im.naturalWidth,56/im.naturalHeight);c.drawImage(im,x-im.naturalWidth*k/2,y-im.naturalHeight*k/2,im.naturalWidth*k,im.naturalHeight*k);c.restore();
  }
 };
 const game=K.game(activity);
 game.follow('#maze-bubble',()=>{
  const w=game.data.w;
  return w?{x:w.ox+6*67,y:w.oy+2*67,w:67,h:67}:null;
 });
}
bootMuseumMaze().catch(error=>{K.errs.push(String(error));K.say('图片还没准备好，请重新打开这一页。');});
