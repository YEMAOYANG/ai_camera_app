function identifyOrdinalActionButton(id,icon){
 const button=K.$('.arc-key[data-arc-input="action"]');
 if(!button)return null;
 button.id=id;
 if(icon)button.innerHTML=icon;
 return button;
}
function ordinalExitDisplay(world,board){
 if(!Array.isArray(world?.map))return null;
 const row=world.map.findIndex(cells=>cells.includes('E'));
 if(row<0)return null;
 const column=world.map[row].indexOf('E'),scale=board.width/1280;
 const center={x:board.left+(world.ox+(column+.5)*67)*scale,y:board.top+(world.oy+(row+.5)*67)*scale};
 const size=Math.max(24,96*scale);
 return {column,row,box:{left:center.x-size/2,top:center.y-size/2,width:size,height:size}};
}
function ordinalNativeLayout(width,height,board,utilities,inputs){
 if(width>800||board.width>=400||!utilities.length||!inputs.length)return null;
 const left=Math.max(4,...utilities.map(r=>r.left+r.width))+6;
 const right=Math.min(width-4,...inputs.map(r=>r.left))-6;
 const rowHeight=Math.min(42,board.top-4,height-board.top-board.height-4);
 if(right-left<220||rowHeight<28)return null;
 const sideWidth=Math.min(52,board.left-left-6);
 return {top:{left,top:2,width:right-left,height:rowHeight},
  bottom:{left,top:height-rowHeight-2,width:right-left,height:rowHeight},
  side:sideWidth>=44?{left,top:board.top+(board.height-52)/2,width:sideWidth,height:52}:null};
}
let lastNativeLayout=null;
function readOrdinalNativeLayout(){
 if(typeof document==='undefined'||typeof innerWidth==='undefined')return null;
 const board=K.stage().getBoundingClientRect();
 const rects=selector=>Array.from(document.querySelectorAll(selector)).map(n=>n.getBoundingClientRect()).filter(r=>r.width>0&&r.height>0);
 const layout=ordinalNativeLayout(innerWidth,innerHeight,board,rects('.arc-music,.arc-voice'),rects('.arc-key[data-arc-input]'));
 if(layout)lastNativeLayout={width:innerWidth,height:innerHeight,layout};
 else if(!lastNativeLayout||lastNativeLayout.width!==innerWidth||lastNativeLayout.height!==innerHeight||board.width>=400)lastNativeLayout=null;
 return lastNativeLayout?.layout||null;
}
function placeOrdinalView(node,box){
 if(typeof document==='undefined'||!node)return;
 const key=box?JSON.stringify(box):'stage';
 if(node.dataset.nativeBox===key)return;
 if(box){
  if(node.parentElement!==document.body)document.body.appendChild(node);
  node.classList.add('native-ordinal-view');
  Object.assign(node.style,{position:'fixed',left:box.left+'px',top:box.top+'px',width:box.width+'px',height:box.height+'px'});
 }else{
  if(node.parentElement!==K.stage())K.stage().appendChild(node);
  node.classList.remove('native-ordinal-view');
  for(const property of ['position','left','top','width','height'])node.style.removeProperty(property);
 }
 node.dataset.nativeBox=key;
}

const INSTRUMENTS = ['drum','trumpet','piano','harp','tambourine'];
const IDS = ['A','B','C','D','F'];
const ART = {A:'__IMG:drum-detail__',B:'__IMG:trumpet-detail__',C:'__IMG:piano-detail__',D:'__IMG:harp-detail__',F:'__IMG:tambourine-detail__'};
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
const strip=K.$('#museum-windows'),direction=K.$('#maze-direction'),bubble=K.$('#maze-bubble'),exitFlag=K.$('#maze-exit-flag');
for (const node of [strip,direction,bubble,exitFlag]) if(node)K.stage().appendChild(node);
strip.innerHTML=INSTRUMENTS.map((name,i)=>'<span class="museum-window" data-position="'+i+'"><img id="museum-picture-'+IDS[i]+'" src="'+ART[IDS[i]]+'" alt="'+['大鼓','小号','钢琴','竖琴','铃鼓'][i]+'"></span>').join('');
const activity=K.gameTemplates.bubbleMaze({art:{backdrop:'__IMG:sound-gallery-room__',sticker:'__IMG:drum__',frames:['__IMG:cart-idle__','__IMG:cart-parcel__'],icons:ART},levels:MAZE_LEVELS,cues:MAZE_CUES,voiceLead:true,stepVoiceLead:true,doneText:'展窗都点亮了'});
async function bootMuseumMaze(){
 await Promise.all(Array.from(strip.querySelectorAll('img')).map(im=>im.decode()));
 const originalDraw=activity.draw;
 activity.draw=function(g,c){
  originalDraw(g,c);
  const playing=['play','between'].includes(g.state),w=g.data.w,l=g.data.level;
  const layout=readOrdinalNativeLayout();
  placeOrdinalView(strip,layout?.top);placeOrdinalView(direction,layout?.bottom);
  strip.hidden=direction.hidden=bubble.hidden=!playing;
  if(exitFlag){
   const board=typeof document==='undefined'?null:K.stage().getBoundingClientRect();
   const exit=playing&&w&&board?ordinalExitDisplay(w,board):null;
   exitFlag.hidden=!exit;
   if(exit){placeOrdinalView(exitFlag,exit.box);exitFlag.dataset.column=String(exit.column);exitFlag.dataset.row=String(exit.row);}
  }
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
 identifyOrdinalActionButton('maze-action');
 game.follow('#maze-bubble',()=>{
  const w=game.data.w;
  return w?{x:w.ox+6*67,y:w.oy+2*67,w:67,h:67}:null;
 });
}
bootMuseumMaze().catch(error=>{K.errs.push(String(error));K.say('图片还没准备好，请重新打开这一页。');});
